// Where the owner's Admin panel can put him (ui/admintravel): every map, and what stands on it worth a visit.
import type { Collision } from './collision';
import type { MapDef } from './map';

/** `off`: how far from `at` he is put (metres); without it he stands right there, turned to `facing` */
export interface Place { name: string; at: [number, number]; facing?: number; off?: number }
export interface Stop { map: string; name: string; places: Place[] }

/** the maps in the order the way leads through them; those no way leads to come last */
export function inOrder(maps: Map<string, MapDef>, from: string): MapDef[] {
  const seen = new Set([from]);
  for (const id of seen) {
    const m = maps.get(id);
    for (const to of [...(m?.exits ?? []).map(e => e.to), ...(m?.trams ?? []).map(t => t.to), ...(m?.maze ? [m.maze.to] : [])]) seen.add(to);
  }
  for (const id of maps.keys()) seen.add(id);
  return [...seen].flatMap(id => maps.get(id) ?? []);
}

export function stopsOf(maps: Map<string, MapDef>, from: string, puzzle: (id: string) => string): Stop[] {
  return inOrder(maps, from).map(m => ({
    map: m.id, name: m.name,
    places: [
      ...(m.checkpoints ?? []).map(k => ({ name: k.name, at: k.at, off: 1.2 })),
      ...(m.npcs ?? []).map(n => ({ name: n.name, at: n.at, facing: n.facing, off: 1.2 })),
      ...(m.inspect ?? []).map(i => ({ name: puzzle(i.puzzle), at: i.at, off: 0.6 })),
      // (far enough from a boss to look around first)
      ...(m.enemies ?? []).filter(e => e.boss).map(e => ({ name: `${e.boss!.peace?.name ?? e.id} (boss)`, at: e.at, facing: e.facing, off: 4 })),
    ],
  }));
}

const R = 0.36;
/** free ground beside a place, in front of it if there is room, clear of the ways out; and the way he faces there */
export function beside(p: Place, collision: Collision, exits: MapDef['exits'] = []): [x: number, z: number, facing: number] {
  const [px, pz] = p.at, front = p.facing ?? 0, b = collision.bounds;
  for (const off of p.off ? [p.off, p.off * 1.5, p.off * 2.2, p.off * 0.7] : [0])
    for (const turn of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.5, -2.5, Math.PI]) {
      const x = px + Math.sin(front + turn) * off, z = pz + Math.cos(front + turn) * off;
      if (x < b.minX + R || x > b.maxX - R || z < b.minZ + R || z > b.maxZ - R || collision.blocked(x, z, R)) continue;
      if (exits.some(e => Math.hypot(x - e.at[0], z - e.at[1]) < e.radius + 0.5)) continue;
      // not on the other side of a wall (low things, like a counter, may stand between)
      if (off && collision.lineBlocked(x, z, px + (x - px) * 0.3, pz + (z - pz) * 0.3, true)) continue;
      return [x, z, off ? Math.atan2(px - x, pz - z) : front];
    }
  return [...collision.move(px, pz, 0, 0, R), front];
}
