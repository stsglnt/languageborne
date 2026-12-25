import { describe, expect, it } from 'vitest';
import { Drill, laneOf, lengthOf, widthOf, type MarchDef } from './march';

const def: MarchDef = { id: 'm', from: [-6, 0], to: [6, 0], files: 3, ranks: 4 };
const run = (d: Drill, secs: number, people: [number, number][] = [], each?: () => void) => { for (let t = 0; t < secs; t += 1 / 60) { d.update(1 / 60, people); each?.(); } };

describe('marching blocks', () => {
  it('go to the end, turn about and come back, never off their lane', () => {
    const d = new Drill(def), lane = laneOf(def);
    let most = -99, least = 99;
    run(d, 14, [], () => { most = Math.max(most, d.x); });
    expect(most).toBeGreaterThan(5.9);
    run(d, 16, [], () => {
      least = Math.min(least, d.x);
      for (let i = 0; i < d.places.length; i++) { const [x, z] = d.at(i); expect(x >= lane.minX && x <= lane.maxX && z >= lane.minZ && z <= lane.maxZ).toBe(true); }
    });
    expect(least).toBeLessThan(-5.9);
  });

  it('stop before whoever stands in their way, and go on once they are gone', () => {
    const d = new Drill(def);
    run(d, 20, [[3, 0.5]]);
    expect(d.held).toBe(true);
    expect(d.speed).toBe(0);
    expect(3 - (d.x + lengthOf(def) / 2)).toBeGreaterThan(1);
    const x = d.x;
    run(d, 4);
    expect(d.x).toBeGreaterThan(x + 1);
  });

  it('take no notice of somebody beside or behind them', () => {
    const d = new Drill(def);
    run(d, 3, [[0, widthOf(def) / 2 + 1], [-9, 0]]);
    expect(d.held).toBe(false);
    expect(d.speed).toBeGreaterThan(1);
  });
});
