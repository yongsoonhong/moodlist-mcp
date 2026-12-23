// An in-memory YouTube, used through the same fetch interface as the real one.
export function fakeYouTube(library, { failInsertAfter = Infinity, searchLimit = Infinity, channel = true } = {}) {
  const state = { playlists: [], items: [], searches: 0, inserts: 0, log: [] };
  const json = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status });
  const fail = (status, reason) => json({ error: { message: reason, errors: [{ reason }] } }, status);
  const fetchFn = async (input, init) => {
    const url = new URL(input);
    const what = url.pathname.split('/').pop();
    const p = url.searchParams;
    state.log.push(`${init.method} ${what}`);
    if (what === 'channels') return json(channel ? { items: [{ id: 'UC1', snippet: { title: 'My channel' } }] } : {});
    if (what === 'search') {
      if (++state.searches > searchLimit) return fail(403, 'quotaExceeded');
      const hits = library.filter((v) => p.get('q').includes(v.title));
      return json({ items: hits.map((v) => ({ id: { videoId: v.id } })) });
    }
    if (what === 'videos') {
      const ids = p.get('id').split(',');
      return json({
        items: library.filter((v) => ids.includes(v.id)).map((v) => ({
          id: v.id,
          snippet: { title: v.title, channelTitle: v.channel },
          contentDetails: { duration: 'PT3M30S' },
        })),
      });
    }
    if (what === 'playlists') {
      const body = JSON.parse(init.body);
      state.playlists.push(body);
      return json({ id: `PL${state.playlists.length}` });
    }
    if (init.method === 'POST') {
      if (++state.inserts > failInsertAfter) return fail(403, 'quotaExceeded');
      const { snippet } = JSON.parse(init.body);
      const id = `item${state.inserts}`;
      state.items.push({ id, snippet: { ...snippet, title: library.find((v) => v.id === snippet.resourceId.videoId).title } });
      return json({ id });
    }
    if (init.method === 'DELETE') {
      state.items = state.items.filter((i) => i.id !== p.get('id'));
      return json(null, 204);
    }
    return json({ items: state.items.filter((i) => i.snippet.playlistId === p.get('playlistId')) });
  };
  return { state, fetchFn };
}
