// Ground-plane collision: the world is boxes (x/z), actors are circles. Movement is resolved one axis at a
// time, so you slide along walls instead of sticking to them.

/** `low`: waist high (a boom barrier, a bench, a crate): it stops you walking, but blows and looks go over it.
 *  `cut`: the front wall of a room, drawn low so one can see in: to light it is a whole wall */
export interface Box { minX: number; maxX: number; minZ: number; maxZ: number; low?: boolean; cut?: boolean }

function overlaps(b: Box, x: number, z: number, r: number): boolean {
  const cx = Math.max(b.minX, Math.min(x, b.maxX));
  const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
  const dx = x - cx, dz = z - cz;
  return dx * dx + dz * dz < r * r;
}

/** where along the segment from (x, z) by (dx, dz) it enters a box, 0..1 (0: it starts inside); null if it misses */
function entry(b: Box, x: number, z: number, dx: number, dz: number): number | null {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[x, dx, b.minX, b.maxX], [z, dz, b.minZ, b.maxZ]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return null; continue; }
    let a = (lo - p) / d, c = (hi - p) / d;
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return null;
  }
  return t0;
}

/** push a circle at (x, z) out of one box along the shortest way */
function pushOut(b: Box, x: number, z: number, r: number): [number, number] {
  const cx = Math.max(b.minX, Math.min(x, b.maxX));
  const cz = Math.max(b.minZ, Math.min(z, b.maxZ));
  let dx = x - cx, dz = z - cz;
  const d = Math.hypot(dx, dz);
  if (d > 1e-6) return [cx + (dx / d) * r, cz + (dz / d) * r];
  // centre inside the box: leave by the nearest side
  const left = x - b.minX, right = b.maxX - x, top = z - b.minZ, bottom = b.maxZ - z;
  const m = Math.min(left, right, top, bottom);
  if (m === left) dx = b.minX - r - x; else if (m === right) dx = b.maxX + r - x; else dx = 0;
  if (m === top) dz = b.minZ - r - z; else if (m === bottom) dz = b.maxZ + r - z; else dz = 0;
  return [x + dx, z + dz];
}

/** how much room somebody takes on a bench */
const ELBOWS = 0.8;
/** the place on a bench nearest to `want` (metres from its middle, at most `half`) that keeps clear of who sits there already;
 *  null when there is no room left */
export function freeSpot(want: number, half: number, taken: number[]): number | null {
  const free = (x: number) => Math.abs(x) <= half + 1e-6 && taken.every(t => Math.abs(x - t) >= ELBOWS - 1e-6);
  const tries = [want, -half, half, ...taken.flatMap(t => [t - ELBOWS, t + ELBOWS])].filter(free);
  return tries.length ? tries.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a)) : null;
}

export class Collision {
  boxes: Box[] = [];
  /** walkable area; actors are kept inside it */
  bounds: Box = { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 };

  /** does a wall or prop stand between two points? (slab test of the segment against each box)
   *  With `over`, low things don't count: that is what a blow and a look ask. */
  lineBlocked(x1: number, z1: number, x2: number, z2: number, over = false): boolean {
    return this.boxes.some(b => !(over && b.low) && entry(b, x1, z1, x2 - x1, z2 - z1) !== null);
  }

  /** how far light gets from one point toward another before a wall stops it, 0..1 (1: all the way). Low things don't
   *  stop it, nor does a box it starts in. */
  lightReach(x1: number, z1: number, x2: number, z2: number): number {
    let t = 1;
    for (const b of this.boxes) if (!b.low || b.cut) t = Math.min(t, entry(b, x1, z1, x2 - x1, z2 - z1) || 1);
    return t;
  }

  blocked(x: number, z: number, r: number): boolean {
    return this.boxes.some(b => overlaps(b, x, z, r));
  }

  /** move a circle by (dx, dz) and return where it ends up */
  move(x: number, z: number, dx: number, dz: number, r: number): [number, number] {
    // small steps so a fast move doesn't tunnel through thin walls
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
    for (let i = 0; i < steps; i++) {
      x += dx / steps;
      for (const b of this.boxes) if (overlaps(b, x, z, r)) [x, z] = pushOut(b, x, z, r);
      z += dz / steps;
      for (const b of this.boxes) if (overlaps(b, x, z, r)) [x, z] = pushOut(b, x, z, r);
    }
    const B = this.bounds;
    return [Math.max(B.minX + r, Math.min(B.maxX - r, x)), Math.max(B.minZ + r, Math.min(B.maxZ - r, z))];
  }
}

/** a rectangle on the ground: [x, z] centre and [width, depth] */
export interface Area { at: [number, number]; size: [number, number] }
/** is a point inside, at least `margin` metres from the edge? */
export const inArea = (a: Area, x: number, z: number, margin = 0) =>
  Math.abs(x - a.at[0]) <= a.size[0] / 2 - margin && Math.abs(z - a.at[1]) <= a.size[1] / 2 - margin;

/** what an enemy guards: a boss its arena, anyone else the ground (`grounds` on a map) their post stands in */
export const territoryOf = <T extends Area>(spawn: { at: [number, number]; boss?: { arena?: Area } }, grounds: T[] = []): Area | null =>
  spawn.boss?.arena ?? grounds.find(g => inArea(g, ...spawn.at)) ?? null;
