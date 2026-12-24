import { describe, expect, it } from 'vitest';
import { Collision, freeSpot } from './collision';

describe('collision', () => {
  const c = new Collision();
  c.boxes = [{ minX: 0, maxX: 2, minZ: -5, maxZ: 5 }];
  c.bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

  it('stops at a wall', () => {
    const [x] = c.move(-2, 0, 3, 0, 0.4);
    expect(x).toBeCloseTo(-0.4, 3);
  });
  it('slides along a wall', () => {
    const [x, z] = c.move(-0.5, 0, 1, 1, 0.4);
    expect(x).toBeLessThanOrEqual(-0.4 + 1e-6);
    expect(z).toBeCloseTo(1, 3);
  });
  it('a fast move does not tunnel through', () => {
    const [x] = c.move(-1, 0, 6, 0, 0.4);
    expect(x).toBeLessThan(0);
  });
  it('stays inside the bounds', () => {
    const [x, z] = c.move(9, 9, 5, 5, 0.4);
    expect(x).toBeCloseTo(9.6); expect(z).toBeCloseTo(9.6);
  });
  it('reports blocked spots', () => {
    expect(c.blocked(1, 0, 0.3)).toBe(true);
    expect(c.blocked(-1, 0, 0.3)).toBe(false);
  });
});

describe('line of sight', () => {
  it('is blocked by a wall between two points and clear around it', () => {
    const c = new Collision();
    c.boxes.push({ minX: -0.2, maxX: 0.2, minZ: -2, maxZ: 2 });
    expect(c.lineBlocked(-1, 0, 1, 0)).toBe(true);
    expect(c.lineBlocked(-1, 3, 1, 3)).toBe(false);
    expect(c.lineBlocked(-1, 0, -0.5, 0)).toBe(false);
    expect(c.lineBlocked(0, -3, 0, 3)).toBe(true);
  });
  it('stops light where the wall begins, not at low things or the box it starts in', () => {
    const c = new Collision();
    c.boxes.push({ minX: 1, maxX: 1.4, minZ: -2, maxZ: 2 }, { minX: 0.4, maxX: 0.6, minZ: -2, maxZ: 2, low: true });
    expect(c.lightReach(0, 0, 4, 0)).toBeCloseTo(0.25);
    expect(c.lightReach(0, 3, 4, 3)).toBe(1);
    expect(c.lightReach(0, 0, 0.9, 0)).toBe(1);
    expect(c.lightReach(1.2, 0, 4, 0)).toBe(1);
    // the front wall of a room, drawn low
    c.boxes.push({ minX: -1.2, maxX: -1, minZ: -2, maxZ: 2, low: true, cut: true });
    expect(c.lightReach(0, 0, -4, 0)).toBeCloseTo(0.25);
  });
  it('lets a blow over a low barrier, but nobody through it', () => {
    const c = new Collision();
    c.boxes.push({ minX: -0.2, maxX: 0.2, minZ: -2, maxZ: 2, low: true });
    expect(c.lineBlocked(-1, 0, 1, 0)).toBe(true);
    expect(c.lineBlocked(-1, 0, 1, 0, true)).toBe(false);
    expect(c.move(-1, 0, 2, 0, 0.4)[0]).toBeLessThan(0);
  });
});

describe('a place on a bench', () => {
  it('is where you want it when nobody sits there', () => {
    expect(freeSpot(0.2, 0.5, [])).toBe(0.2);
  });
  it('is never in anybody\'s lap', () => {
    for (const taken of [-0.42, 0, 0.42]) for (let want = -0.5; want <= 0.5; want += 0.1) {
      const at = freeSpot(want, 0.5, [taken]);
      if (!taken) { expect(at).toBeNull(); continue; }
      expect(Math.abs(at!)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(at! - taken)).toBeGreaterThanOrEqual(0.79);
    }
  });
  it('is nowhere when the chair is taken, or both ends of the bench are', () => {
    expect(freeSpot(0, 0, [0])).toBeNull();
    expect(freeSpot(0, 0, [0.02])).toBeNull();
    expect(freeSpot(0.1, 0.5, [-0.45, 0.45])).toBeNull();
  });
});
