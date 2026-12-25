// The language being learned: chosen on the start screen, kept in this browser, and named in the address of the game
// (/play/?lang=fr), so a reload stays in it whatever another tab does. Polish is the game's own language: it is what stands
// in the code and in the shared content (maps, quests, puzzles). Another language lies over it (content/adapt.ts), and the
// fixed texts of the interface go through `tr`, which gives Polish back as it is.
export const LANGS = ['pl', 'fr'] as const;
export type Lang = (typeof LANGS)[number];
const KEY = 'lb-lang';
const isLang = (x: unknown): x is Lang => LANGS.includes(x as Lang);

function chosen(): Lang {
  try {
    const asked = new URLSearchParams(location.search).get('lang');
    if (isLang(asked)) return asked;
    const kept = localStorage.getItem(KEY);
    if (isLang(kept)) return kept;
  } catch { /* no browser, or a private window */ }
  return 'pl';
}

/** the language of this page */
export const lang: Lang = chosen();
export function rememberLang(l: Lang) { try { localStorage.setItem(KEY, l); } catch { /* ok */ } }
/** what this browser keeps for a language; Polish keeps the names it always had */
export const keyFor = (key: string, l: Lang = lang) => (l === 'pl' ? key : `${key}-${l}`);

let strings: Record<string, string> = {};
export function setStrings(s: Record<string, string>) { strings = s; }
/** a fixed text of the interface, given in Polish, in the language being learned */
export const tr = (pl: string): string => strings[pl] ?? pl;
