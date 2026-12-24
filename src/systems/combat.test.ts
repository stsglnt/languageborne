import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { indexContent } from '../content';
import { Collision, territoryOf } from '../world/collision';
import { makeEnemy } from './combat';

const c = indexContent();

/** run an enemy for `secs` with the player standing still at `at`; count its strikes */
function strikes(type: string, at: THREE.Vector3, secs: number) {
  const e = makeEnemy({ id: 'x', type, at: [0, 0] }, c.enemies);
  const col = new Collision();
  let n = 0;
  for (let t = 0; t < secs; t += 1 / 60) { e.update(1 / 60, t, at, true, col); if (e.struck) n++; }
  return n;
}

describe('enemy strikes', () => {
  it('a guard never strikes: only bosses fight', () => {
    expect(strikes('guard', new THREE.Vector3(0, 0, 1.2), 5)).toBe(0);
    expect(strikes('guard-elite', new THREE.Vector3(0, 0, 1.2), 5)).toBe(0);
  });

  it('no more than one of the Silent walks a district', () => {
    for (const m of c.maps.values()) expect((m.enemies ?? []).filter(e => !c.enemies.get(e.type)!.boss).length, m.id).toBeLessThanOrEqual(1);
  });

  it('a guard cannot be hurt', () => {
    const e = makeEnemy({ id: 'x', type: 'guard', at: [0, 0] }, c.enemies);
    expect(e.hurt(999, new THREE.Vector3(0, 0, 1))).toBe(false);
    expect(e.alive).toBe(true);
  });

  it('a guard whose ground you walk into strikes, and can be beaten', () => {
    const e = makeEnemy({ id: 'x', type: 'guard', at: [0, 0] }, c.enemies), col = new Collision(), at = new THREE.Vector3(0, 0, 1.2);
    e.hostile = true;
    let n = 0;
    for (let t = 0; t < 3; t += 1 / 60) { e.update(1 / 60, t, at, true, col); if (e.struck) n++; }
    expect(n).toBeGreaterThan(0);
    expect(e.hurt(999, at)).toBe(true);
    e.reset();
    expect(e.harmless).toBe(true);
  });

  it('hitting a boss provokes it until it loses you; a pause does not calm it', () => {
    const e = makeEnemy({ id: 'x', type: 'station-guard', at: [0, 0] }, c.enemies), col = new Collision(), at = new THREE.Vector3(0, 0, 2);
    e.hurt(1, at);
    expect(e.provoked).toBe(true);
    e.update(1 / 60, 0, at, false, col);
    expect(e.provoked).toBe(true);
    e.update(1 / 60, 0, at, true, col);
    e.update(1 / 60, 0, new THREE.Vector3(0, 0, 60), true, col);
    expect(e.provoked).toBe(false);
  });

  it('the Voice leaves you alone by the lift and at the lamps, until you come near or hit it', () => {
    const roof = c.maps.get('palac')!, col = new Collision(), spawn = roof.enemies!.find(e => e.id === 'glos')!;
    const run = (e: ReturnType<typeof makeEnemy>, x: number, z: number, secs: number) => { for (let t = 0; t < secs; t += 1 / 60) e.update(1 / 60, t, new THREE.Vector3(x, 0, z), true, col); };
    for (const [x, z] of [roof.spawn.at, roof.inspect![0].at, [2.75, 7.2]]) {
      const e = makeEnemy(spawn, c.enemies);
      run(e, x, z, 60);
      expect(e.engaged).toBe(false);
      e.hurt(1, new THREE.Vector3(x, 0, z));
      run(e, x, z, 1);
      expect(e.engaged).toBe(true);
    }
    const e = makeEnemy(spawn, c.enemies);
    run(e, 0, 1.4, 1);
    expect(e.engaged).toBe(true);
    // once awake it does not give up just because you step back to the lift
    run(e, ...(roof.spawn.at as [number, number]), 1);
    expect(e.engaged).toBe(true);
  });

  it('the station boss chains up to three swings in a row', () => {
    // wind-up 1.15, then two quick follow-ups (0.63 each) with 0.18 strikes between: three within 3 s
    expect(strikes('station-guard', new THREE.Vector3(0, 0, 1.5), 3)).toBe(3);
  });
});

describe('walls hide the player', () => {
  const wall = { minX: -6, maxX: 1, minZ: 2, maxZ: 2.4 };
  const boss = () => makeEnemy({ id: 'x', type: 'station-guard', at: [0, 0] }, c.enemies);
  /** run it with the player where `at` says for `secs`; count the wind-ups */
  const run = (e: ReturnType<typeof boss>, col: Collision, at: THREE.Vector3, secs: number) => {
    let n = 0;
    for (let t = 0; t < secs; t += 1 / 60) { e.update(1 / 60, t, at, true, col); if (e.windingUp) n++; }
    return n;
  };

  it('behind a wall it neither notices nor swings', () => {
    const col = new Collision(), e = boss();
    // (closed all round, so its own strolling cannot open the view)
    col.boxes = [{ ...wall, minX: -20, maxX: 20 }];
    expect(run(e, col, new THREE.Vector3(0, 0, 3), 12)).toBe(0);
    expect(e.engaged).toBe(false);
  });
  it('over a waist-high thing it does see', () => {
    const col = new Collision(), e = boss();
    col.boxes = [{ ...wall, minX: -20, maxX: 20, low: true }];
    run(e, col, new THREE.Vector3(0, 0, 4), 0.5);
    expect(e.engaged).toBe(true);
  });
  it('loses you behind a wall, gives up, and goes back home round the corner', () => {
    const col = new Collision(), e = boss();
    run(e, col, new THREE.Vector3(3, 0, 5), 1.5);
    expect(e.engaged).toBe(true);
    // now a wall stands between them
    col.boxes = [{ minX: -20, maxX: 20, minZ: 4, maxZ: 4.4 }];
    expect(run(e, col, new THREE.Vector3(3, 0, 6.5), 6)).toBe(0);
    expect(e.engaged).toBe(false);
    run(e, col, new THREE.Vector3(3, 0, 40), 12);
    expect(Math.hypot(e.pos.x, e.pos.z)).toBeLessThan(3.5);
  });
});

describe('an enemy keeps to its territory', () => {
  const ground = { at: [0, 0] as [number, number], size: [12, 8] as [number, number] };
  const IN = new THREE.Vector3(0, 0, 3), OUT = new THREE.Vector3(0, 0, 4.2);
  const inside = (p: THREE.Vector3) => Math.abs(p.x) <= 6 && Math.abs(p.z) <= 4;
  /** the world's rule for ordinary ones: hostile while he is in their ground; bosses need no telling */
  const make = (type: string) => makeEnemy({ id: 'x', type, at: [0, 0] }, c.enemies, ground);
  const run = (e: ReturnType<typeof make>, at: THREE.Vector3, secs: number, each: () => void = () => {}) => {
    const col = new Collision();
    let hits = 0;
    for (let t = 0; t < secs; t += 1 / 60) {
      if (!e.boss) e.hostile = e.watch(at);
      e.update(1 / 60, t, at, true, col);
      if (e.struck) hits++;
      each();
    }
    return hits;
  };

  for (const type of ['guard', 'guard-elite', 'station-guard', 'glos']) describe(type, () => {
    it('leaving ends the chase at once, and it goes back to its post', () => {
      const e = make(type);
      run(e, new THREE.Vector3(4, 0, 3), 1.2);
      expect(e.engaged).toBe(true);
      run(e, new THREE.Vector3(4, 0, 4.2), 1 / 60);
      expect(e.engaged).toBe(false);
      expect(run(e, new THREE.Vector3(4, 0, 4.2), 15)).toBe(0);
      expect(Math.hypot(e.pos.x, e.pos.z)).toBeLessThan(3.5);
    });
    it('no blow lands once you are out, however far along it was', () => {
      // step out at every moment of the fight: chase, wind-up, strike, combo, recovery
      for (let secs = 0.1; secs < 5; secs += 0.13) {
        const e = make(type);
        run(e, IN, secs);
        expect(run(e, OUT, 3)).toBe(0);
        expect(e.engaged || e.provoked).toBe(false);
        expect((e.object[1] as unknown as { material: THREE.MeshBasicMaterial }).material.opacity).toBe(0);
      }
    });
    it('never sets foot outside, chasing or strolling', () => {
      const e = make(type), check = () => expect(inside(e.pos)).toBe(true);
      for (const at of [new THREE.Vector3(5.9, 0, 3.9), new THREE.Vector3(9, 0, 4.5), new THREE.Vector3(-5.9, 0, -3.9), new THREE.Vector3(-30, 0, 0)]) run(e, at, 8, check);
    });
    it('comes for you again when you step back in', () => {
      const e = make(type);
      run(e, IN, 1);
      run(e, OUT, 1);
      expect(run(e, IN, 5)).toBeGreaterThan(0);
    });
    it('does not waver while you stand on the border', () => {
      const e = make(type);
      let turns = 0, was = false;
      for (let i = 0; i < 200; i++) run(e, new THREE.Vector3(0, 0, i % 2 ? 3.95 : 4.05), 1 / 60, () => { if (e.engaged !== was) { turns++; was = e.engaged; } });
      expect(turns).toBeLessThanOrEqual(2);
    });
  });

  it('a boss cannot be hit from where it may not answer', () => {
    const e = make('station-guard');
    expect(e.hurt(1, OUT)).toBe(false);
    expect(e.hp).toBe(e.type.hp);
    e.hurt(1, IN);
    expect(e.hp).toBe(e.type.hp - 1);
  });

  it('every boss fights on, anywhere in its arena it could before', () => {
    let bosses = 0;
    for (const m of c.maps.values()) for (const s of m.enemies ?? []) {
      if (!c.enemies.get(s.type)!.boss) continue;
      bosses++;
      const own = territoryOf(s, m.grounds)!, col = new Collision();
      for (let i = 0; i < 24; i++) {
        // somebody who keeps moving round it, right up to the arena's edge
        const e = makeEnemy(s, c.enemies, own), at = new THREE.Vector3(s.at[0], 0, s.at[1]).add(new THREE.Vector3(Math.sin(i), 0, Math.cos(i)));
        let was = false;
        for (let t = 0; t < 20; t += 1 / 60) {
          at.x = THREE.MathUtils.clamp(at.x + Math.sin(i + t * 0.7) * 0.03, own.at[0] - own.size[0] / 2, own.at[0] + own.size[0] / 2);
          at.z = THREE.MathUtils.clamp(at.z + Math.cos(i + t * 0.7) * 0.03, own.at[1] - own.size[1] / 2, own.at[1] + own.size[1] / 2);
          e.update(1 / 60, t, at, true, col);
          // (it still loses sight of somebody who gets far enough away, as before)
          if (was && Math.hypot(at.x - e.pos.x, at.z - e.pos.z) < e.type.notice) expect(e.engaged).toBe(true);
          was = e.engaged;
        }
        expect(was).toBe(true);
      }
    }
    expect(bosses).toBe(4);
  });
});
