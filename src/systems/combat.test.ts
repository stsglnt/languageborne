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

  it('the station boss chains up to three swings in a row', () => {
    // wind-up 1.15, then two quick follow-ups (0.63 each) with 0.18 strikes between: three within 3 s
    expect(strikes('station-guard', new THREE.Vector3(0, 0, 1.5), 3)).toBe(3);
  });

  it('a watcher drone never strikes', () => {
    expect(strikes('drone', new THREE.Vector3(0, 0, 2), 5)).toBe(0);
  });
});
