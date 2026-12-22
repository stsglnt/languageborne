import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { indexContent } from '../content';
import { Collision } from '../world/collision';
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
