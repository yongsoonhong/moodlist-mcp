import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pickBest, songKey } from '../src/pick.js';

const v = (videoId, title, channel, seconds = 220) => ({ videoId, title, channel, seconds });

test('prefers label audio over covers, live versions and long loops', () => {
  const pick = pickBest({ title: 'Harbor Lights', artist: 'The Lanterns' }, [
    v('loop', 'The Lanterns - Harbor Lights (1 hour loop)', 'Loops', 3600),
    v('live', 'The Lanterns - Harbor Lights (Live)', 'The Lanterns'),
    v('cover', 'Harbor Lights - The Lanterns (cover)', 'Someone'),
    v('topic', 'Harbor Lights', 'The Lanterns - Topic'),
  ]);
  assert.equal(pick.videoId, 'topic');
  assert.equal(pick.sure, true);
});

test('prefers the original over remixes, extended cuts and re-uploads', () => {
  const song = { title: 'Harbor Lights', artist: 'The Lanterns' };
  const original = v('mv', 'The Lanterns - Harbor Lights', 'The Lanterns');
  for (const other of [
    v('x', 'Harbor Lights (Remixed by Someone)', 'The Lanterns - Topic'),
    v('x', 'Harbor Lights (Extended)', 'The Lanterns - Topic'),
    v('x', 'The Lanterns - Harbor Lights [HQ]', 'musicfan99'),
  ]) {
    assert.equal(pickBest(song, [other, original]).videoId, 'mv');
  }
});

test('keeps a version the user asked for', () => {
  const pick = pickBest({ title: 'Harbor Lights (Live)', artist: 'The Lanterns' }, [
    v('live', 'The Lanterns - Harbor Lights (Live)', 'The Lanterns'),
  ]);
  assert.equal(pick.sure, true);
});

test('matches across simplified and traditional Chinese', () => {
  const pick = pickBest({ title: '告白气球', artist: '周杰伦' }, [v('a', '周杰倫 Jay Chou【告白氣球】Official MV', '周杰倫 Jay Chou')]);
  assert.equal(pick.videoId, 'a');
  assert.equal(pick.sure, true);
});

test('flags an unmatched artist and rejects another song', () => {
  assert.equal(pickBest({ title: 'Harbor Lights', artist: 'Someone Else' }, [v('a', 'Harbor Lights', 'The Lanterns - Topic')]).sure, false);
  assert.equal(pickBest({ title: 'Harbor Lights', artist: 'The Lanterns' }, [v('b', 'Cold Rain', 'The Lanterns - Topic')]), null);
});

test('rejects Chinese covers', () => {
  assert.equal(pickBest({ title: '海边的灯', artist: '灯笼乐队' }, [v('a', '海边的灯 翻唱', '路人')]), null);
});

test('tells apart titles that differ in one number', () => {
  const song = { title: '1/1', artist: 'The Lanterns' };
  assert.equal(pickBest(song, [v('no', '2/1', 'The Lanterns - Topic'), v('yes', '1/1', 'The Lanterns - Topic', 1040)]).videoId, 'yes');
});

test('song key ignores case and punctuation', () => {
  assert.equal(songKey({ title: "Don't Stop!", artist: 'ABC' }), songKey({ title: 'dont stop', artist: 'abc' }));
});
