// The player can always go back: whatever way led to a place, a way back is open from there, with nothing more asked for.
import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import type { Condition } from '../content/types';
import { freshSave, GameState } from './state';

const c = indexContent();
interface Way { from: string; to: string; requires?: Condition; spawn: [number, number] }
const ways: Way[] = [...c.maps.values()].flatMap(m => [...(m.exits ?? []), ...(m.trams ?? []), ...(m.maze ? [m.maze, m.maze.back] : [])].map((e: { to: string; spawn: [number, number]; requires?: Condition }) => ({ from: m.id, to: e.to, requires: e.requires, spawn: e.spawn })));

/** what must have been done to stand in each place at all: all that the way there from the station asked for */
const opened = new Map<string, Condition[]>([['centralna', []]]);
for (const [at, asked] of opened) for (const w of ways) if (w.from === at && !opened.has(w.to)) opened.set(w.to, w.requires ? [...asked, w.requires] : asked);

describe('going back', () => {
  it.each(ways.map(w => [`${w.from} → ${w.to}`, w] as const))('%s can be undone', (_, w) => {
    const g = new GameState(freshSave(w.to, ...w.spawn));
    for (const k of [...opened.get(w.from)!, ...(w.requires ? [w.requires] : [])]) {
      for (const f of k.flags ?? []) g.set(f);
      for (const i of k.items ?? []) g.give(i);
    }
    // (not always by the same door: out of the library he falls onto the square, and takes the tram back)
    const seen = new Set([w.to]);
    for (const at of seen) for (const b of ways) if (b.from === at && g.check(b.requires)) seen.add(b.to);
    expect([...seen]).toContain(w.from);
  });

  it('every district is joined to the station, there and back', () => {
    const reach = (step: (w: Way) => [string, string]) => {
      const seen = new Set(['centralna']);
      for (let n = -1; n !== seen.size;) { n = seen.size; for (const w of ways) { const [a, b] = step(w); if (seen.has(a)) seen.add(b); } }
      return seen;
    };
    // (the hospital is no place in the city: only the ending goes there)
    const all = [...c.maps.keys()].filter(id => id !== 'szpital').sort();
    expect([...reach(w => [w.from, w.to])].sort()).toEqual(all);
    expect([...reach(w => [w.to, w.from])].sort()).toEqual(all);
  });
});
