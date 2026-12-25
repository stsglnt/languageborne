import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import { Collision } from './collision';
import { beside, stopsOf } from './places';

describe('places for the admin panel', () => {
  const c = indexContent();
  const stops = stopsOf(c.maps, c.startMap, id => c.puzzles.get(id)!.title);

  it('has every map once, beginning where the game does', () => {
    expect(stops[0].map).toBe(c.startMap);
    expect(stops.map(s => s.map).sort()).toEqual([...c.maps.keys()].sort());
  });
  it('has everybody who stands on a map', () => {
    for (const s of stops) for (const n of c.maps.get(s.map)!.npcs ?? []) expect(s.places.some(p => p.name === n.name)).toBe(true);
  });
  it('puts him in front of somebody, facing them', () => {
    const [x, z, f] = beside({ name: '', at: [0, 0], facing: 0, off: 1.2 }, new Collision());
    expect([x, z]).toEqual([0, 1.2]);
    expect(Math.abs(f)).toBeCloseTo(Math.PI);
  });
  it('goes round a wall and keeps off a way out', () => {
    const k = new Collision();
    k.boxes = [{ minX: -3, maxX: 3, minZ: 0.5, maxZ: 0.8 }];
    const door = { id: 'd', at: [1.2, 0] as [number, number], radius: 0.6, to: 'x', spawn: [0, 0] as [number, number] };
    const [x, z] = beside({ name: '', at: [0, 0], facing: 0, off: 1.2 }, k, [door]);
    expect(z).toBeLessThan(0.5);
    expect(k.blocked(x, z, 0.36)).toBe(false);
    expect(Math.hypot(x - 1.2, z)).toBeGreaterThanOrEqual(1.1);
  });
});
