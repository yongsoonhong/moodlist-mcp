// Thin client for the few YouTube Data API v3 calls this tool needs.
const BASE = 'https://www.googleapis.com/youtube/v3/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class ApiError extends Error {
  constructor(status, reason, message) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
  get quota() {
    return this.status === 429 || ['quotaExceeded', 'dailyLimitExceeded', 'rateLimitExceeded'].includes(this.reason);
  }
}

export class YouTube {
  constructor({ auth, store, fetchFn = fetch, retryMs = 1000 }) {
    Object.assign(this, { auth, store, fetch: fetchFn, retryMs });
  }

  async call(method, resource, params, { body, cost, retryOn = [] }) {
    const url = new URL(resource, BASE);
    for (const [k, v] of Object.entries(params)) if (v !== undefined) url.searchParams.set(k, v);
    let refreshed = false;
    for (let attempt = 0; ; ) {
      const token = await this.auth.accessToken({ force: refreshed });
      this.store.charge(cost);
      const res = await this.fetch(url, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body && { 'content-type': 'application/json' }) },
        body: body && JSON.stringify(body),
      });
      if (res.ok) return res.status === 204 ? null : res.json();
      if (res.status === 401 && !refreshed) {
        refreshed = true;
        continue;
      }
      const error = (await res.json().catch(() => ({}))).error;
      const failure = new ApiError(res.status, error?.errors?.[0]?.reason, error?.message || `YouTube returned ${res.status}`);
      if (failure.quota || !retryOn.includes(res.status) || attempt >= 3) throw failure;
      await sleep(this.retryMs * 2 ** attempt++);
    }
  }

  async search(q) {
    const r = await this.call(
      'GET',
      'search',
      { part: 'snippet', type: 'video', videoCategoryId: 10, maxResults: 10, q, regionCode: process.env.MOODLIST_REGION },
      { cost: { searches: 1 }, retryOn: [500, 503] },
    );
    return this.videos((r.items ?? []).map((i) => i.id.videoId));
  }

  async videos(ids) {
    if (!ids.length) return [];
    const r = await this.call(
      'GET',
      'videos',
      { part: 'snippet,contentDetails', id: ids.join(',') },
      { cost: { units: 1 }, retryOn: [500, 503] },
    );
    const byId = new Map((r.items ?? []).map((v) => [v.id, v]));
    return ids.filter((id) => byId.has(id)).map((id) => {
      const v = byId.get(id);
      return { videoId: id, title: v.snippet.title, channel: v.snippet.channelTitle, seconds: seconds(v.contentDetails?.duration) };
    });
  }

  // YouTube refuses playlists for accounts without a channel, with a bare "Unauthorized".
  async requireChannel() {
    const r = await this.call('GET', 'channels', { part: 'snippet', mine: true }, { cost: { units: 1 }, retryOn: [500, 503] });
    if (!r.items?.length) {
      throw new Error(
        'This Google account has no YouTube channel, and YouTube only allows playlists on accounts that have one. ' +
          'Create one at https://www.youtube.com/create_channel, or run "moodlist-mcp login" with another account.',
      );
    }
    return r.items[0].snippet.title;
  }

  async createPlaylist({ title, description, privacy }) {
    const r = await this.call(
      'POST',
      'playlists',
      { part: 'snippet,status' },
      { cost: { units: 50 }, body: { snippet: { title, description }, status: { privacyStatus: privacy } } },
    );
    return r.id;
  }

  async addVideo(playlistId, videoId) {
    // A new playlist can be briefly unknown (404) or busy (409) right after it is made.
    const r = await this.call(
      'POST',
      'playlistItems',
      { part: 'snippet' },
      {
        cost: { units: 50 },
        body: { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } },
        retryOn: [404, 409],
      },
    );
    return r.id;
  }

  async removeItem(itemId) {
    await this.call('DELETE', 'playlistItems', { id: itemId }, { cost: { units: 50 } });
  }

  async pages(resource, params) {
    const items = [];
    let pageToken;
    do {
      const r = await this.call('GET', resource, { ...params, maxResults: 50, pageToken }, { cost: { units: 1 }, retryOn: [500, 503] });
      items.push(...(r.items ?? []));
      pageToken = r.nextPageToken;
    } while (pageToken);
    return items;
  }

  async playlistItems(playlistId) {
    const items = await this.pages('playlistItems', { part: 'snippet', playlistId });
    return items.map((i) => ({
      item_id: i.id,
      video_id: i.snippet.resourceId.videoId,
      title: i.snippet.title,
      channel: i.snippet.videoOwnerChannelTitle,
    }));
  }

  async myPlaylists() {
    const items = await this.pages('playlists', { part: 'snippet,contentDetails,status', mine: true });
    return items.map((p) => ({
      playlist_id: p.id,
      title: p.snippet.title,
      songs: p.contentDetails.itemCount,
      privacy: p.status.privacyStatus,
      url: playlistUrl(p.id),
    }));
  }
}

export const playlistUrl = (id) => `https://music.youtube.com/playlist?list=${id}`;

export function seconds(iso = '') {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0;
}
