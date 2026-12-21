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
  it('a guard swings once, then recovers', () => {
    // wind-up 0.95 + strike 0.18 + recover 1.1: one strike in the first two seconds
    expect(strikes('guard', new THREE.Vector3(0, 0, 1.2), 2)).toBe(1);
  });

  it('the station boss chains up to three swings in a row', () => {
    // wind-up 1.15, then two quick follow-ups (0.63 each) with 0.18 strikes between: three within 3 s
    expect(strikes('station-guard', new THREE.Vector3(0, 0, 1.5), 3)).toBe(3);
  });

  it('a watcher drone never strikes', () => {
    expect(strikes('drone', new THREE.Vector3(0, 0, 2), 5)).toBe(0);
  });
});
