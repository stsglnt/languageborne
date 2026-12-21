// How broken the world's words are. One number, clarity (0..1), rises with the story; every sign, screen and
// spoken line goes through `garble` at that clarity. Low: fluent jargon (Polish-sounding non-words). Middle:
// paraphasias (swapped or slipped letters). High: correct. The output depends only on the text, clarity and salt,
// and a word that is right at some clarity stays right at every higher one, so text "settles" as you progress.
// (The player doesn't know why. See docs/story-twist.md.)

export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ONSETS = ['p', 'b', 't', 'd', 'k', 'g', 'm', 'n', 'w', 'r', 'l', 's', 'z', 'sz', 'cz', 'rz', 'ch', 'dz', 'ś', 'ć', 'ż', 'ł',
  'prz', 'tr', 'kr', 'gł', 'św', 'st', 'zw', 'wł', 'dr', 'pl', 'gr', 'szcz', 'ws', 'mn'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'y', 'a', 'e', 'o', 'ą', 'ę', 'ó', 'ie', 'ia', 'io'];
const NEAR: Record<string, string> = {
  b: 'p', p: 'b', d: 't', t: 'd', g: 'k', k: 'g', w: 'f', f: 'w', z: 's', s: 'z', l: 'ł', ł: 'l', m: 'n', n: 'm', r: 'l',
  c: 'cz', ś: 's', ć: 'c', ż: 'sz', a: 'o', o: 'a', e: 'y', y: 'e', i: 'e', u: 'ó', ó: 'u', ą: 'o', ę: 'e', h: 'ch', j: 'i', ń: 'n', ź: 'ż',
};

function casing(src: string, out: string) {
  if (src.length > 1 && src === src.toUpperCase() && src !== src.toLowerCase()) return out.toUpperCase();
  if (src[0] !== src[0].toLowerCase()) return out[0].toUpperCase() + out.slice(1);
  return out;
}

/** a Polish-sounding non-word about as long as `word` */
export function jargon(word: string, seed: number): string {
  const r = rng(seed);
  const n = Math.max(2, word.length);
  let out = r() < 0.5 ? word[0].toLowerCase() : '';
  while (out.length < n) {
    out += ONSETS[Math.floor(r() * ONSETS.length)] + VOWELS[Math.floor(r() * VOWELS.length)];
  }
  out = out.slice(0, n + (r() < 0.3 ? 1 : 0));
  return casing(word, out);
}

/** one slip: two neighbouring letters swapped, or one letter replaced by a near one */
export function paraphasia(word: string, seed: number): string {
  const r = rng(seed);
  const low = word.toLowerCase();
  const chars = [...low];
  if (chars.length >= 4 && r() < 0.55) {
    const i = 1 + Math.floor(r() * (chars.length - 2));
    if (chars[i] !== chars[i + 1]) {
      [chars[i], chars[i + 1]] = [chars[i + 1], chars[i]];
      return casing(word, chars.join(''));
    }
  }
  const spots = chars.map((ch, i) => (NEAR[ch] && i > 0 ? i : -1)).filter(i => i >= 0);
  const all = spots.length ? spots : chars.map((ch, i) => (NEAR[ch] ? i : -1)).filter(i => i >= 0);
  if (!all.length) return casing(word, low + low[low.length - 1]);
  const i = all[Math.floor(r() * all.length)];
  chars[i] = NEAR[chars[i]];
  return casing(word, chars.join(''));
}

const WORD = /\p{L}+/gu;

/** the clarity at which word number `i` of `text` comes right */
function cutoff(word: string, text: string, i: number, salt: string) {
  if (word.length <= 2) return 0.25;
  return 0.3 + 0.62 * ((hash(`${salt}|${text}|${i}`) % 1000) / 1000);
}

/** the text as a mind at this clarity reads it */
export function garble(text: string, c: number, salt = ''): string {
  if (c >= 1) return text;
  let i = 0;
  return text.replace(WORD, w => {
    const k = i++;
    const cut = cutoff(w, text, k, salt);
    if (c >= cut) return w;
    const seed = hash(`${salt}|${w}|${k}`);
    return c < cut - 0.3 ? jargon(w, seed) : paraphasia(w, seed);
  });
}

/** someone who has lost their words: fluent jargon, and one real word they keep coming back to */
export function forgotten(text: string, salt = ''): string {
  const words = text.match(WORD) ?? [];
  const stuck = words.filter(w => w.length > 3).sort((a, b) => b.length - a.length || a.localeCompare(b))[0];
  let i = 0;
  return text.replace(WORD, w => {
    const k = i++;
    if (stuck && (w === stuck || k % 3 === 1)) return casing(w, stuck.toLowerCase());
    return jargon(w, hash(`${salt}|${w}|${k}`));
  });
}

/** clarity from progress: `start`, plus an equal share for each recovery flag that is set */
export function clarityOf(has: (flag: string) => boolean, recovery?: { start: number; flags: string[] }): number {
  if (!recovery || !recovery.flags.length) return 1;
  const got = recovery.flags.filter(has).length;
  return Math.min(1, recovery.start + (1 - recovery.start) * (got / recovery.flags.length));
}

/** the clarity the world is drawn at right now (set by the game when progress changes) */
let current = 1;
export const clarity = () => current;
export function setClarity(c: number) { current = Math.max(0, Math.min(1, c)); }
