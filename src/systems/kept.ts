// The words the player picks out for themselves by clicking them in a line: no part of the game, only for learning.
// Each is kept with the sentence it stood in. They live in this browser and travel with the save; a new game keeps them.
import { keyFor } from './lang';

export interface Kept { w: string; say: string; en: string }

const KEY = keyFor('lb-words'), MAX = 300;
export const same = (w: string) => w.toLocaleLowerCase('pl');

/** a passage cut into sentences ("Ja… ja jestem" is one) */
export const sentences = (s: string) => s.replace(/([.!?…](?:[”"’]|\s?»)?)\s+(?=[\p{Lu}„“"«–\d])/gu, '$1\n').split('\n');

/** a sentence cut out of a longer quotation has only one of its marks: it goes */
const unquoted = (s: string) => s.replace(/^(?:[„“"]|«\s?)|(?:[”"]|\s?»)$/gu, '');

/** the sentence around position `at` of a line, with its translation (the whole passage where the two don't pair up) */
export function around(pl: string, en: string, at: number): { say: string; en: string } {
  const a = sentences(pl), b = sentences(en);
  if (a.length !== b.length) return { say: pl, en };
  let from = 0;
  for (let i = 0; i < a.length; i++) {
    from = pl.indexOf(a[i], from) + a[i].length;
    if (at < from) return { say: unquoted(a[i]), en: unquoted(b[i]) };
  }
  return { say: pl, en };
}

export class KeptWords {
  list: Kept[] = [];
  onChange: () => void = () => {};

  constructor(private store: Pick<Storage, 'getItem' | 'setItem'> | null) {
    try { const raw = JSON.parse(store?.getItem(KEY) ?? '[]'); if (Array.isArray(raw)) this.list = raw; } catch { /* unreadable: start empty */ }
  }

  /** the save's own list counts (it may come from another device); a save without one leaves this browser's */
  adopt(list?: Kept[]) { if (list) { this.list = list; this.write(); } }

  has(w: string) { return this.list.some(k => same(k.w) === same(w)); }

  /** newest first; the oldest go once there are too many */
  add(k: Kept) { if (!this.has(k.w)) this.set([k, ...this.list].slice(0, MAX)); }
  remove(w: string) { this.set(this.list.filter(k => same(k.w) !== same(w))); }

  private set(list: Kept[]) { this.list = list; this.write(); this.onChange(); }
  private write() { try { this.store?.setItem(KEY, JSON.stringify(this.list)); } catch { /* the save still has them */ } }
}
