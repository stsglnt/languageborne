// The things collected across the whole journey: the translator's diary pages and the parts of the Palace key.
import type { Content } from './index';
import type { Condition, KnownAs } from './types';

type Has = (item: string) => number;
type Check = (c?: Condition) => boolean;
type C = Pick<Content, 'items' | 'secret' | 'key'>;

/** how many of a set you'd hold once `id` is in hand too */
const tally = (set: string[], id: string, has: Has) => set.filter(p => p === id || has(p) > 0).length;

/** what he calls it, with what he knows by now */
export function knownAs<T extends { pl: string; en: string; names?: KnownAs[] }>(d: T, check: Check): { pl: string; en: string } {
  return [...(d.names ?? [])].reverse().find(n => check(n.when)) ?? d;
}
export const itemName = (c: Pick<C, 'items'>, id: string, check: Check) => { const d = c.items.get(id); return d ? knownAs(d, check).pl : id; };
/** does he know that the key's parts belong together? */
export const keyKnown = (c: Pick<C, 'key'>, check: Check) => !!c.key && (!c.key.known || c.key.known.some(k => check(k)));

/** the name shown when an item is given; pages and key parts carry their count ("kartka z dziennika (3/8)") */
export function itemLabel(c: C, id: string, has: Has, check: Check): string {
  const name = itemName(c, id, check);
  if (c.secret?.pages.includes(id)) return `${name} (${tally(c.secret.pages, id, has)}/${c.secret.pages.length})`;
  if (c.key?.parts.includes(id) && keyKnown(c, check)) return `${name} (${tally(c.key.parts, id, has)}/${c.key.parts.length})`;
  return name;
}

/** the words under a thing he has just found, in both languages (`has`: before it is in his hands) */
export function foundName(c: C, id: string, has: Has, check: Check): { pl: string; en: string } {
  const d = c.items.get(id);
  return { pl: itemLabel(c, id, has, check), en: d ? knownAs(d, check).en : id };
}

/** pages held, in story order */
export const pagesHeld = (c: C, has: Has) => (c.secret?.pages ?? []).filter(p => has(p) > 0);
export const secretComplete = (c: C, has: Has) => !!c.secret && c.secret.pages.every(p => has(p) > 0);
