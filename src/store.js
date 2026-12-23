// Small JSON files in the user's home folder (never in the project folder).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DAY = 24 * 60 * 60 * 1000;
export const CACHE_TTL = 30 * DAY; // YouTube API policy: refresh or delete stored API data within 30 days.

export class Store {
  constructor(dir = process.env.MOODLIST_HOME || path.join(os.homedir(), '.moodlist')) {
    this.dir = dir;
  }

  file(name) {
    return path.join(this.dir, name);
  }

  read(name, fallback = null) {
    try {
      return JSON.parse(fs.readFileSync(this.file(name), 'utf8'));
    } catch (err) {
      if (err.code === 'ENOENT') return fallback;
      if (err instanceof SyntaxError) throw new Error(`${this.file(name)} is not valid JSON.`);
      throw err;
    }
  }

  write(name, value) {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const tmp = this.file(`${name}.${process.pid}.tmp`);
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file(name));
  }

  cacheGet(key, now = Date.now()) {
    const hit = this.read('cache.json', {})[key];
    return hit && now - hit.savedAt < CACHE_TTL ? hit.pick : null;
  }

  cacheSet(key, pick, now = Date.now()) {
    const kept = Object.entries(this.read('cache.json', {})).filter(([, v]) => now - v.savedAt < CACHE_TTL);
    this.write('cache.json', { ...Object.fromEntries(kept), [key]: { savedAt: now, pick } });
  }

  // Run at every start, so nothing older than the limit is kept.
  purgeCache(now = Date.now()) {
    const all = Object.entries(this.read('cache.json', {}));
    const kept = all.filter(([, v]) => now - v.savedAt < CACHE_TTL);
    if (kept.length < all.length) this.write('cache.json', Object.fromEntries(kept));
  }

  // Removes the sign-in and stored YouTube data. The OAuth client file and quota count stay.
  forget() {
    for (const name of ['token.json', 'cache.json']) fs.rmSync(this.file(name), { force: true });
  }

  // Local estimate only: it cannot see other apps that use the same Google Cloud project.
  usage(now = new Date()) {
    // Google resets quota at midnight Pacific Time.
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(now);
    const saved = this.read('usage.json');
    return saved?.day === day ? saved : { day, searches: 0, units: 0 };
  }

  charge({ searches = 0, units = 0 }, now = new Date()) {
    const u = this.usage(now);
    this.write('usage.json', { ...u, searches: u.searches + searches, units: u.units + units });
  }
}
