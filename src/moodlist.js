// What the tools do, independent of MCP.
import { pickBest, songKey } from './pick.js';
import { playlistUrl } from './youtube.js';

export function playlistId(input) {
  const id = /[?&]list=([\w-]+)/.exec(input)?.[1] ?? input.trim();
  if (!/^[\w-]+$/.test(id)) throw new Error('That is not a playlist link or ID.');
  // Music album/browse links prefix the playlist ID with VL.
  return id.startsWith('VLPL') ? id.slice(2) : id;
}

const label = (s) => `${s.artist} - ${s.title}`;

export class Moodlist {
  constructor(youtube, store) {
    this.yt = youtube;
    this.store = store;
  }

  async findSongs(songs) {
    const found = [];
    const missing = [];
    let stopped = null;
    const seen = new Set();
    for (const song of songs) {
      if (stopped) {
        missing.push({ song: label(song), why: 'not searched' });
        continue;
      }
      try {
        const pick = await this.find(song);
        if (pick.why) missing.push({ song: label(song), ...pick });
        else if (seen.has(pick.videoId)) missing.push({ song: label(song), why: 'duplicate' });
        else {
          seen.add(pick.videoId);
          found.push({ song: label(song), ...pick });
        }
      } catch (err) {
        if (!err.quota) throw err;
        stopped = 'YouTube quota or rate limit reached while searching. The daily quota resets at midnight Pacific Time.';
        missing.push({ song: label(song), why: 'not searched' });
      }
    }
    return { found, missing, stopped };
  }

  async find(song) {
    if (song.video_id) {
      const [video] = await this.yt.videos([song.video_id]);
      return video ? { ...video, sure: true } : { why: 'video unavailable' };
    }
    const key = songKey(song);
    const cached = this.store.cacheGet(key);
    if (cached) return cached;
    const videos = await this.yt.search(`${song.artist} ${song.title}`);
    const pick = pickBest(song, videos);
    if (!pick) {
      return {
        why: 'no good match',
        closest: videos.slice(0, 3).map((v) => ({ video_id: v.videoId, title: v.title, channel: v.channel })),
      };
    }
    if (pick.sure) this.store.cacheSet(key, pick);
    return pick;
  }

  async addFound(id, { found, missing, stopped }) {
    const added = [];
    for (const [i, f] of found.entries()) {
      try {
        const item_id = await this.yt.addVideo(id, f.videoId);
        added.push({
          song: f.song,
          video: f.title,
          channel: f.channel,
          video_id: f.videoId,
          item_id,
          ...(!f.sure && { check: 'Moodlist (not YouTube) is unsure about this match' }),
        });
      } catch (err) {
        if (err.quota) {
          stopped = `YouTube quota or rate limit reached while adding songs: ${err.message}`;
          missing.push(...found.slice(i).map((x) => ({ song: x.song, why: 'not added', video_id: x.videoId })));
          break;
        }
        missing.push({ song: f.song, why: `not added: ${err.message}`, video_id: f.videoId });
      }
    }
    return { playlist_id: id, url: playlistUrl(id), added, missing, ...(stopped && { stopped }), usage: this.usage() };
  }

  async create({ title, description = '', songs, privacy = 'private' }) {
    const your_channel = await this.yt.requireChannel();
    // Search first, so a failed search never leaves an empty playlist behind.
    const result = await this.findSongs(songs);
    if (!result.found.length) {
      return { created: false, ...(result.stopped && { stopped: result.stopped }), missing: result.missing, usage: this.usage() };
    }
    const id = await this.yt.createPlaylist({ title, description, privacy });
    return { created: true, privacy, your_channel, ...(await this.addFound(id, result)) };
  }

  async add({ playlist, songs }) {
    const id = playlistId(playlist);
    const present = new Set((await this.yt.playlistItems(id)).map((i) => i.video_id));
    const result = await this.findSongs(songs);
    result.missing.push(
      ...result.found.filter((f) => present.has(f.videoId)).map((f) => ({ song: f.song, why: 'already in the playlist' })),
    );
    result.found = result.found.filter((f) => !present.has(f.videoId));
    return this.addFound(id, result);
  }

  async remove({ playlist, item_ids }) {
    const id = playlistId(playlist);
    const items = new Map((await this.yt.playlistItems(id)).map((i) => [i.item_id, i]));
    const unknown = item_ids.filter((x) => !items.has(x));
    if (unknown.length) throw new Error(`Not in this playlist, nothing removed: ${unknown.join(', ')}`);
    const removed = [];
    for (const itemId of new Set(item_ids)) {
      try {
        await this.yt.removeItem(itemId);
        removed.push(items.get(itemId).title);
      } catch (err) {
        return { url: playlistUrl(id), removed, stopped: err.message, usage: this.usage() };
      }
    }
    return { url: playlistUrl(id), removed, usage: this.usage() };
  }

  async show({ playlist }) {
    const id = playlistId(playlist);
    return { playlist_id: id, url: playlistUrl(id), items: await this.yt.playlistItems(id) };
  }

  usage() {
    const { searches, units } = this.store.usage();
    return `today (local estimate): ${searches}/100 searches, ${units}/10000 units`;
  }
}
