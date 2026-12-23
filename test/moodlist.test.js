import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Auth, parseClient } from '../src/auth.js';
import { Moodlist, playlistId } from '../src/moodlist.js';
import { buildServer } from '../src/server.js';
import { CACHE_TTL, Store } from '../src/store.js';
import { YouTube, seconds } from '../src/youtube.js';
import { fakeYouTube } from './fake.js';

const library = ['One', 'Two', 'Three'].map((n, i) => ({ id: `video-0000${i}`, title: `Song ${n}`, channel: 'Band - Topic' }));
const songs = library.map((v) => ({ title: v.title, artist: 'Band' }));

function setup(t, options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moodlist-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new Store(dir);
  const fake = fakeYouTube(library, options);
  const youtube = new YouTube({ auth: { accessToken: async () => 'token' }, store, fetchFn: fake.fetchFn, retryMs: 0 });
  return { store, youtube, moodlist: new Moodlist(youtube, store), ...fake };
}

test('creates a private playlist in order and counts quota', async (t) => {
  const { moodlist, state, store } = setup(t);
  const r = await moodlist.create({ title: 'Focus', songs });
  assert.equal(r.url, 'https://music.youtube.com/playlist?list=PL1');
  assert.deepEqual(r.added.map((a) => a.video), ['Song One', 'Song Two', 'Song Three']);
  assert.equal(state.playlists[0].status.privacyStatus, 'private');
  assert.deepEqual([store.usage().searches, store.usage().units], [3, 204]);
});

test('a repeated song uses the cache', async (t) => {
  const { moodlist, state } = setup(t);
  await moodlist.create({ title: 'A', songs });
  await moodlist.create({ title: 'B', songs });
  assert.equal(state.searches, 3);
});

test('creates nothing when no song is found', async (t) => {
  const { moodlist, state } = setup(t);
  const r = await moodlist.create({ title: 'X', songs: [{ title: 'Nope', artist: 'Nobody' }] });
  assert.equal(r.created, false);
  assert.equal(state.playlists.length, 0);
});

test('explains a missing channel before spending searches', async (t) => {
  const { moodlist, state } = setup(t, { channel: false });
  await assert.rejects(moodlist.create({ title: 'X', songs }), /no YouTube channel/);
  assert.equal(state.searches, 0);
});

test('reports what is left when quota runs out', async (t) => {
  const a = await setup(t, { searchLimit: 1 }).moodlist.create({ title: 'X', songs });
  assert.equal(a.added.length, 1);
  assert.deepEqual(a.missing.map((m) => m.why), ['not searched', 'not searched']);
  const b = await setup(t, { failInsertAfter: 2 }).moodlist.create({ title: 'X', songs });
  assert.equal(b.added.length, 2);
  assert.equal(b.missing[0].why, 'not added');
  assert.ok(b.stopped);
});

test('add skips songs already there; remove checks every id first', async (t) => {
  const { moodlist, state } = setup(t);
  const { url, added } = await moodlist.create({ title: 'X', songs: songs.slice(0, 2) });
  const more = await moodlist.add({ playlist: url, songs });
  assert.deepEqual(more.added.map((a) => a.video), ['Song Three']);
  await assert.rejects(moodlist.remove({ playlist: url, item_ids: [added[0].item_id, 'bogus'] }), /nothing removed/);
  assert.equal(state.items.length, 3);
  assert.deepEqual((await moodlist.remove({ playlist: url, item_ids: [added[0].item_id] })).removed, ['Song One']);
  assert.equal(state.items.length, 2);
});

test('works through MCP', async (t) => {
  const { moodlist, youtube } = setup(t);
  const server = buildServer({ moodlist, youtube, auth: { status: () => 'signed_in' } });
  const client = new Client({ name: 'test', version: '0' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(() => client.close());
  assert.equal((await client.listTools()).tools.length, 6);
  const r = await client.callTool({ name: 'create_playlist', arguments: { title: 'Focus', songs } });
  const made = JSON.parse(r.content[0].text);
  assert.deepEqual([made.source, made.your_channel, made.added.length], ['YouTube', 'My channel', 3]);
  assert.equal((await client.callTool({ name: 'create_playlist', arguments: { title: 'Focus', songs: [] } })).isError, true);
});

test('login checks state, uses PKCE and saves the token; refresh keeps the refresh token', async (t) => {
  const { store } = setup(t);
  store.write('client_secret.json', { installed: { client_id: 'id', client_secret: 'test-value' } });
  const sent = [];
  const auth = new Auth(store, async (_url, init) => {
    sent.push(Object.fromEntries(init.body));
    return Response.json(sent.length === 1 ? { access_token: 'a1', refresh_token: 'r1', expires_in: 1 } : { access_token: 'a2', expires_in: 3600 });
  });
  let visit;
  await auth.login((href) => {
    const u = new URL(href).searchParams;
    assert.equal(u.get('code_challenge_method'), 'S256');
    visit = (async () => {
      assert.equal((await fetch(`${u.get('redirect_uri')}/?code=x&state=wrong`)).status, 404);
      assert.equal((await fetch(`${u.get('redirect_uri')}/?code=good&state=${u.get('state')}`)).status, 200);
    })();
  });
  await visit;
  assert.equal(sent[0].code, 'good');
  assert.ok(sent[0].code_verifier);
  assert.equal(await auth.accessToken(), 'a2');
  assert.equal(store.read('token.json').refresh_token, 'r1');
});

test('logout revokes and deletes data, even offline; lost access deletes it too', async (t) => {
  const { store } = setup(t);
  const fill = () => {
    store.write('client_secret.json', { installed: { client_id: 'id', client_secret: 'test-value' } });
    store.write('token.json', { access_token: 'a', refresh_token: 'r', expires_at: 0 });
    store.cacheSet('k', { videoId: 'x' });
  };
  const gone = () => assert.deepEqual([store.read('token.json'), store.read('cache.json')], [null, null]);
  fill();
  let sent;
  assert.equal(await new Auth(store, async (url, init) => ((sent = [url, init.body.get('token')]), new Response('{}'))).logout(), true);
  assert.deepEqual(sent, ['https://oauth2.googleapis.com/revoke', 'r']);
  gone();
  fill();
  assert.equal(await new Auth(store, async () => { throw new Error('offline'); }).logout(), false);
  gone();
  fill();
  const refused = new Auth(store, async () => Response.json({ error: 'invalid_grant' }, { status: 400 }));
  await assert.rejects(refused.accessToken(), /expired or was revoked/);
  gone();
});

test('old cache entries are deleted at start', (t) => {
  const { store } = setup(t);
  store.write('cache.json', { old: { savedAt: 0, pick: {} }, fresh: { savedAt: CACHE_TTL, pick: {} } });
  store.purgeCache(CACHE_TTL + 1);
  assert.deepEqual(Object.keys(store.read('cache.json')), ['fresh']);
});

test('small helpers', (t) => {
  assert.equal(playlistId('https://music.youtube.com/playlist?list=PLabc_-1&si=x'), 'PLabc_-1');
  assert.throws(() => playlistId('https://example.com/'));
  assert.equal(seconds('PT1H2M3S'), 3723);
  assert.throws(() => parseClient({ web: {} }), /Desktop app/);
  const { store } = setup(t);
  store.cacheSet('k', { videoId: 'x' }, 0);
  assert.ok(store.cacheGet('k', CACHE_TTL - 1));
  assert.equal(store.cacheGet('k', CACHE_TTL), null);
});
