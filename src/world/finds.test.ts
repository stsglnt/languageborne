import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import { foundName } from '../content/collect';
import { findIds } from './finds';

const c = indexContent(), maps = [...c.maps.values()];

describe('finds', () => {
  it('has something to show for everything he can find: on the ground, from a boss, in a puzzle', () => {
    const wanted = [
      ...maps.flatMap(m => (m.pickups ?? []).map(p => p.item ?? p.thing?.model)),
      ...maps.flatMap(m => (m.enemies ?? []).flatMap(e => e.boss?.drop ?? [])),
      ...[...c.puzzles.values()].flatMap(p => (p.reward ?? []).flatMap(e => e.give ?? [])),
    ];
    expect(wanted.length).toBeGreaterThan(20);
    expect(wanted.filter(id => !id || !findIds.includes(id))).toEqual([]);
  });

  it('names it in both languages, with what he knows by now', () => {
    expect(foundName(c, 'okulary', () => 0, () => false)).toEqual({ pl: 'okulary', en: 'glasses' });
    expect(foundName(c, 'kartka-2', i => Number(i === 'kartka-1'), () => false).pl).toBe('kartka z dziennika (2/8)');
    expect(foundName(c, 'kot', () => 0, () => true).pl).toBe('Węgiel');
  });
});
