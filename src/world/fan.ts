// The loud ventilator on a wall and the motors that go into it: the thing itself (you talk to it like a machine), the motor
// lying about as a find, and how loud it is from where he stands.
import * as THREE from 'three';
import type { Rig } from '../actors/models';
import { mesh, solid } from '../actors/wear';

/** from how far away (m) it can still be heard */
const HEARD = 15;
/** 0..1: how loud it is at this distance */
export const loudness = (distance: number) => Math.max(0, 1 - distance / HEARD) ** 1.7;

export interface FanRig extends Rig { quiet(on: boolean): void }

/** an air-conditioning unit on brackets, its grille ahead (+z); it shakes and rattles until it is `quiet` */
export function fan(): FanRig {
  const root = new THREE.Group(), box = new THREE.Group(), blades = new THREE.Group();
  const shell = solid(0x8d8f8a, 0.6, 0.2), dark = solid(0x17181c, 0.8), steel = solid(0x54575c, 0.45, 0.6), rust = solid(0x6a4028, 0.95);
  const Y = 1.62;
  box.position.y = Y;
  box.add(mesh(new THREE.BoxGeometry(1.15, 0.86, 0.42), shell), mesh(new THREE.CircleGeometry(0.35, 32), dark, -0.14, 0, 0.212));
  for (let i = 0; i < 5; i++) {
    const b = mesh(new THREE.BoxGeometry(0.13, 0.3, 0.008), steel, 0, 0.17, 0), arm = new THREE.Group();
    b.rotation.y = 0.5; arm.add(b); arm.rotation.z = (i / 5) * Math.PI * 2; blades.add(arm);
  }
  blades.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.03, 16).rotateX(Math.PI / 2), dark));
  blades.position.set(-0.14, 0, 0.235);
  box.add(blades);
  for (const r of [0.12, 0.2, 0.28, 0.36]) box.add(mesh(new THREE.TorusGeometry(r, 0.007, 6, 40), steel, -0.14, 0, 0.27));
  for (const a of [0, Math.PI / 2]) { const bar = mesh(new THREE.BoxGeometry(0.72, 0.012, 0.012), steel, -0.14, 0, 0.272); bar.rotation.z = a + 0.785; box.add(bar); }
  // the hatch to the motor, louvres above it, and what the rain has done
  box.add(mesh(new THREE.BoxGeometry(0.24, 0.34, 0.012), steel, 0.4, -0.16, 0.214), mesh(new THREE.BoxGeometry(0.5, 0.03, 0.014), rust, -0.1, -0.41, 0.212), mesh(new THREE.BoxGeometry(0.03, 0.2, 0.012), rust, 0.25, -0.33, 0.213));
  for (let i = 0; i < 4; i++) box.add(mesh(new THREE.BoxGeometry(0.22, 0.018, 0.014), dark, 0.4, 0.14 + i * 0.06, 0.214));
  const lamp = new THREE.MeshBasicMaterial({ color: 0xff3020 });
  box.add(mesh(new THREE.SphereGeometry(0.018, 10, 8), lamp, 0.48, 0.38, 0.215));
  for (const x of [-0.42, 0.42]) root.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.5), steel, x, Y - 0.46, 0), mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), steel, x, Y - 0.65, -0.22));
  root.add(mesh(new THREE.CylinderGeometry(0.02, 0.02, Y - 0.35, 8), steel, 0.52, (Y - 0.35) / 2, -0.18), box);
  let calm = 0, goal = 0, spin = 0;
  return {
    root,
    quiet(on) { goal = on ? 1 : 0; if (on) lamp.color.set(0x50e080); },
    update(t, dt) {
      calm += (goal - calm) * Math.min(1, dt * 1.2);
      const k = 1 - calm;
      // worn out it races, stumbles and shakes the whole box; new, it turns slowly
      spin -= dt * (2.2 + k * (24 + 9 * Math.sin(t * 5.3)));
      blades.rotation.z = spin;
      const jolt = (Math.sin(t * 5.3) > 0.8 ? 2.4 : 1) * k;
      box.position.set(Math.sin(t * 71) * 0.006 * jolt, Y + Math.sin(t * 93) * 0.007 * jolt, 0);
      box.rotation.z = Math.sin(t * 61) * 0.007 * jolt;
    },
  };
}

/** an electric motor on its foot, ribbed, its shaft to one side */
export function motor(size = 1, color = 0x3c6a72): THREE.Group {
  const g = new THREE.Group(), paint = solid(color, 0.55, 0.25), steel = solid(0x9a9da2, 0.3, 0.8), copper = solid(0xb0672e, 0.4, 0.7);
  const lying = (r: number, len: number, m: THREE.Material, x: number) => mesh(new THREE.CylinderGeometry(r, r, len, 22).rotateZ(Math.PI / 2), m, x, 0.13, 0);
  g.add(lying(0.095, 0.2, paint, 0), lying(0.07, 0.05, copper, -0.12), lying(0.016, 0.12, steel, 0.16), mesh(new THREE.BoxGeometry(0.17, 0.035, 0.17), paint, 0, 0.018, 0), mesh(new THREE.BoxGeometry(0.09, 0.05, 0.07), solid(0x1c1d20, 0.6), 0, 0.235, 0));
  for (let i = 0; i < 5; i++) g.add(lying(0.107, 0.008, paint, -0.07 + i * 0.035));
  g.scale.setScalar(size);
  return g;
}
