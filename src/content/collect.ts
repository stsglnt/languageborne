// The things collected across the whole journey: the translator's diary pages and the parts of the Palace key.
import type { Content } from './index';

type Has = (item: string) => number;
type C = Pick<Content, 'items' | 'secret' | 'key'>;

/** how many of a set you'd hold once `id` is in hand too */
const tally = (set: string[], id: string, has: Has) => set.filter(p => p === id || has(p) > 0).length;

/** the name shown when an item is given; pages and key parts carry their count ("kartka z dziennika (3/8)") */
export function itemLabel(c: C, id: string, has: Has): string {
  const name = c.items.get(id)?.pl ?? id;
  if (c.secret?.pages.includes(id)) return `${name} (${tally(c.secret.pages, id, has)}/${c.secret.pages.length})`;
  if (c.key?.parts.includes(id)) return `${name} (${tally(c.key.parts, id, has)}/${c.key.parts.length})`;
  return name;
}

/** pages held, in story order */
export const pagesHeld = (c: C, has: Has) => (c.secret?.pages ?? []).filter(p => has(p) > 0);
export const secretComplete = (c: C, has: Has) => !!c.secret && c.secret.pages.every(p => has(p) > 0);
