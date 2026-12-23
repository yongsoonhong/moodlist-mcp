// Choose the best upload of a song from YouTube search results.
const TOKENS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{N}]+/gu;

const LATIN_UNWANTED = [
  'cover', 'covers', 'karaoke', 'live', 'remix', 'remixed', 'extended', 'nightcore', 'slowed', 'sped up', '8d', 'loop', 'reaction',
  'instrumental', 'tutorial', 'mashup', 'playlist', 'full album', 'mix',
];
const CJK_UNWANTED = ['翻唱', '现场', '現場', '伴奏', '合集', '串烧', '串燒', '歌ってみた', 'カラオケ', '커버', '노래방'];

export function normalize(text) {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/['’]/g, '')
    // Split where CJK meets other letters so "告白气球official" still matches.
    .match(TOKENS)
    ?.join(' ') ?? '';
}

export const songKey = ({ title, artist }) => `${normalize(artist)}|${normalize(title)}`;

// Share of the wanted words (or CJK characters) that appear in the text.
function overlap(wanted, text) {
  const want = normalize(wanted).split(' ').filter(Boolean);
  if (!want.length) return 0;
  // Each word counts as often as it appears, so "1/1" does not match "2/1".
  const have = normalize(text).split(' ');
  const hits = want.filter((w) => {
    const i = have.indexOf(w);
    if (i >= 0) have.splice(i, 1);
    return i >= 0;
  });
  return hits.length / want.length;
}

const withoutBrackets = (s) => s.replace(/[(（[【].*?[)）\]】]/g, ' ').trim() || s;

function unwanted(videoTitle, song) {
  const text = ` ${normalize(videoTitle)} `;
  const asked = ` ${normalize(`${song.title} ${song.artist}`)} `;
  const latin = LATIN_UNWANTED.filter((w) => text.includes(` ${w} `) && !asked.includes(` ${w} `));
  const cjk = CJK_UNWANTED.filter((w) => {
    const n = ` ${normalize(w)} `;
    return text.includes(n) && !asked.includes(n);
  });
  return latin.length + cjk.length > 0;
}

export function score(song, video) {
  const titleMatch = overlap(withoutBrackets(song.title), video.title);
  const artistMatch = Math.max(overlap(song.artist, video.channel), overlap(song.artist, video.title));
  const variant = unwanted(video.title, song);
  let points = titleMatch * 40 + artistMatch * 30;
  const label = / - Topic$/.test(video.channel);
  if (label) points += 25; // Label-supplied audio: what YouTube Music itself plays.
  else if (/vevo|official/i.test(video.channel) || overlap(song.artist, video.channel) >= 0.5) points += 10;
  else points -= 15; // Probably a re-upload by a fan.
  if (variant) points -= 40;
  else if (/\bedit\b/i.test(video.title) && !/\bedit\b/i.test(song.title)) points -= 20;
  if (video.seconds < 60 || (video.seconds > 900 && !label)) points -= 60;
  return { points, titleMatch, sure: titleMatch >= 0.6 && artistMatch >= 0.5 && !variant };
}

export function pickBest(song, videos) {
  let best = null;
  for (const video of videos) {
    const s = score(song, video);
    if (s.titleMatch < 0.6 || s.points < 30) continue;
    if (!best || s.points > best.points) best = { ...video, points: s.points, sure: s.sure };
  }
  if (!best) return null;
  const { points, ...pick } = best;
  return pick;
}

