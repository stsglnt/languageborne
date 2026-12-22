import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BEAT, Colossus, ecg, heartbeat } from './colossus';

describe('the giant', () => {
  const make = (pulse = 0.5) => { const root = new THREE.Group(); return { root, giant: new Colossus(root, 58, '#1d1b22', pulse) }; };

  it('beats about 72 times a minute, the trace spiking as each beat begins', () => {
    expect(60 / BEAT).toBeCloseTo(72, 0);
    expect(heartbeat(0.08 * BEAT)).toBeGreaterThan(heartbeat(0.7 * BEAT) + 0.8);
    for (const n of [0, 1, 7]) expect(ecg(n)).toBeGreaterThan(0.95);
    expect(Math.abs(ecg(3.5))).toBeLessThan(0.1);
  });
  it('loses its body and keeps its light', () => {
    const { root, giant } = make();
    giant.dissolve(1);
    const left: THREE.Object3D[] = [];
    root.traverse(o => { if ((o as THREE.Mesh).isMesh && o.visible) left.push(o); });
    expect(left).toEqual([giant.trace.mesh]);
    giant.dissolve(0);
    left.length = 0;
    root.traverse(o => { if ((o as THREE.Mesh).isMesh && o.visible) left.push(o); });
    expect(left).toHaveLength(8);
  });
  it('leaves its light to the scene that holds it', () => {
    const { giant } = make();
    giant.held = true;
    giant.trace.light(3);
    giant.update(12);
    expect(giant.trace.mat.color.r).toBeCloseTo(3);
  });
});
