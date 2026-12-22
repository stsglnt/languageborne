import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CameraRig } from './camera';

const P = new THREE.Vector3(3, 0, -2), FACING = 0.7;
const run = (r: CameraRig, secs: number, facing: number, seated: boolean, each: () => void = () => {}) => { for (let t = 0; t < secs; t += 1 / 60) { r.update(1 / 60, P, facing, seated); each(); } };
/** how much he looks into the lens: 1 straight into it, -1 the lens is behind him */
const face = (r: CameraRig, facing: number) => {
  const d = r.persp.position.clone().sub(P).setY(0).normalize();
  return d.x * Math.sin(facing) + d.z * Math.cos(facing);
};

describe('the close view', () => {
  it('stands behind him, and before him while he sits', () => {
    const r = new CameraRig();
    r.resize(1000, 800);
    r.enterThirdPerson();
    run(r, 5, FACING, false);
    expect(face(r, FACING)).toBeLessThan(-0.95);
    run(r, 5, FACING, true);
    expect(face(r, FACING)).toBeGreaterThan(0.9);
    run(r, 5, FACING, false);
    expect(face(r, FACING)).toBeLessThan(-0.95);
  });

  it('keeps one way for walking while it swings round', () => {
    const r = new CameraRig();
    r.resize(1000, 800);
    r.enterThirdPerson();
    run(r, 5, FACING, true);
    let last = r.groundBasis().up;
    expect(last.x * Math.sin(FACING) + last.z * Math.cos(FACING)).toBeGreaterThan(0.99);
    run(r, 6, FACING, false, () => { const up = r.groundBasis().up; expect(up.dot(last)).toBeGreaterThan(0.998); last = up; });
    expect(last.x * Math.sin(FACING) + last.z * Math.cos(FACING)).toBeGreaterThan(0.99);
  });

  it('comes closer, or to the side, when something is in the way', () => {
    const r = new CameraRig();
    r.resize(1000, 800);
    // a wall 2.5 m ahead of the seat
    r.blocked = (_x1, _z1, x2, z2) => (x2 - P.x) * Math.sin(FACING) + (z2 - P.z) * Math.cos(FACING) > 2.5;
    r.enterThirdPerson();
    run(r, 6, FACING, true);
    const d = r.persp.position.clone().sub(P);
    expect(d.x * Math.sin(FACING) + d.z * Math.cos(FACING)).toBeLessThan(2.5);
    expect(face(r, FACING)).toBeGreaterThan(0.5);
  });

  it('leaves a scene\'s own shot alone', () => {
    const a = new CameraRig(), b = new CameraRig(), shot = { lookAt: new THREE.Vector3(8, 16, -8) };
    for (const [r, seated] of [[a, true], [b, false]] as const) { r.resize(1000, 800); r.enterThirdPerson(shot); run(r, 5, FACING, seated); }
    expect(a.persp.position.distanceTo(b.persp.position)).toBeLessThan(1e-6);
  });
});
