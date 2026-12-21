// Procedural models for everyone who isn't the player: townsfolk (no markers or icons: you find people by
// walking up to them), LEKSYKON's patrol drones and its corrupted guards.
import * as THREE from 'three';
import { buildHead } from './face';

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true, ...extra });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export interface Look {
  coat?: string;
  skin?: string;
  hair?: string;
  /** what's on the head */
  hat?: 'none' | 'cap' | 'beret' | 'scarf' | 'hood' | 'kerchief';
  /** what they carry or wear on top: an apron */
  apron?: string;
  /** a long coat (true) or a short jacket */
  long?: boolean;
  /** slight stoop for older people */
  stoop?: number;
  height?: number;
  /** face: 0 young … 1 old, stubble 0..1, a beard, wire glasses */
  age?: number;
  stubble?: number;
  beard?: boolean;
  glasses?: boolean;
}

export interface Rig { root: THREE.Group; body: THREE.Group; head: THREE.Group; update(t: number, dt: number): void }

/** a townsperson; `look` varies coat, hair and headwear so each one is recognisable */
export function person(look: Look = {}): Rig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const coat = std(new THREE.Color(look.coat ?? '#4a5560').getHex());
  const hair = std(new THREE.Color(look.hair ?? '#2a2020').getHex());
  const dark = std(0x18151d);
  const long = look.long ?? true;
  body.add(mesh(new THREE.BoxGeometry(0.14, 0.82, 0.16), dark, -0.1, 0.41, 0), mesh(new THREE.BoxGeometry(0.14, 0.82, 0.16), dark, 0.1, 0.41, 0));
  const torso = mesh(new THREE.CylinderGeometry(0.23, long ? 0.36 : 0.26, long ? 1.0 : 0.7, 7), coat, 0, long ? 1.12 : 1.27, 0);
  torso.scale.z = 0.78;
  body.add(torso);
  for (const x of [-0.29, 0.29]) {
    const arm = mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.6, 6), coat, x, 1.28, 0);
    arm.rotation.z = x > 0 ? -0.08 : 0.08;
    body.add(arm);
  }
  const head = new THREE.Group();
  head.position.y = 1.72;
  const hat = look.hat ?? 'none';
  const seed = Math.random() * 10;
  const face = buildHead({
    skin: look.skin ?? '#c49478', hair: look.hair ?? '#2a2020', hairTop: hat === 'none' || hat === 'scarf',
    age: look.age ?? (look.stoop ? 0.8 : 0.35), stubble: look.stubble ?? 0.2, beard: look.beard, glasses: look.glasses, seed,
  });
  head.add(face.group);
  if (hat === 'cap') { head.add(mesh(new THREE.CylinderGeometry(0.125, 0.13, 0.08, 10), hair, 0, 0.105, -0.005)); head.add(mesh(new THREE.BoxGeometry(0.15, 0.015, 0.09), hair, 0, 0.075, 0.12)); }
  if (hat === 'beret') { const b = mesh(new THREE.CylinderGeometry(0.16, 0.13, 0.06, 10), hair, 0.02, 0.11, 0); b.rotation.z = 0.15; head.add(b); }
  if (hat === 'scarf') body.add(mesh(new THREE.CylinderGeometry(0.15, 0.2, 0.14, 8), std(0x8a2a3a), 0, 1.58, 0));
  if (hat === 'kerchief') {
    // a headscarf tied at the back of the neck
    const cloth = std(new THREE.Color(look.hair ?? '#7a3a3a').getHex());
    const k = mesh(new THREE.SphereGeometry(0.138, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), cloth, 0, 0.01, -0.01);
    k.scale.set(0.92, 1.1, 1);
    k.rotation.x = -0.25;
    head.add(k);
    const knot = mesh(new THREE.ConeGeometry(0.05, 0.1, 4), cloth, 0, -0.08, -0.12);
    knot.rotation.x = 0.5;
    head.add(knot);
  }
  if (look.apron) {
    const a = mesh(new THREE.BoxGeometry(0.34, 0.6, 0.02), std(new THREE.Color(look.apron).getHex()), 0, 1.05, 0.25);
    a.rotation.x = -0.12;
    body.add(a);
  }
  if (hat === 'hood') { const hd = mesh(new THREE.SphereGeometry(0.17, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), coat, 0, 0.0, -0.02); head.add(hd); }
  body.add(head);
  body.rotation.x = look.stoop ?? 0;
  body.scale.setScalar(look.height ?? 1);
  root.add(body);
  return {
    root, body, head,
    update(t) {
      face.update(t);
      // breathing and a slow weight shift
      body.position.y = Math.sin(t * 1.6 + seed) * 0.008;
      body.rotation.z = Math.sin(t * 0.45 + seed) * 0.025;
      head.rotation.y = Math.sin(t * 0.3 + seed) * 0.25;
    },
  };
}

export interface EnemyRig extends Rig {
  /** 0..1: how charged the attack is (the telegraph glow) */
  charge(k: number): void;
  /** brief white flash when hit */
  flash(k: number): void;
  /** fall apart / switch off */
  die(k: number): void;
}

/** a patrol drone: a dark octahedron with a red eye and a spinning rotor ring; hovers */
export function drone(): EnemyRig {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const shell = std(0x2a2d3a, { metalness: 0.6, roughness: 0.35 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a40).multiplyScalar(2) });
  const core = mesh(new THREE.OctahedronGeometry(0.34, 0), shell);
  core.scale.set(1, 0.7, 1);
  const eye = mesh(new THREE.SphereGeometry(0.09, 8, 6), eyeMat, 0, 0, 0.27);
  const ring = mesh(new THREE.TorusGeometry(0.5, 0.03, 4, 18), shell);
  ring.rotation.x = Math.PI / 2;
  const fins = [0, 1, 2, 3].map(i => { const f = mesh(new THREE.BoxGeometry(0.5, 0.02, 0.08), shell); f.rotation.y = (i * Math.PI) / 2; return f; });
  head.add(eye);
  body.add(core, head, ring, ...fins);
  body.position.y = 1.6;
  root.add(body);
  const seed = Math.random() * 10;
  let flashK = 0;
  return {
    root, body, head,
    update(t, dt) {
      body.position.y = 1.6 + Math.sin(t * 2.2 + seed) * 0.12;
      ring.rotation.z += dt * 9;
      fins.forEach((f, i) => { f.rotation.y = t * 9 + (i * Math.PI) / 2; });
      shell.emissive.setRGB(flashK, flashK, flashK);
    },
    charge(k) { eyeMat.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 + k * 4); eye.scale.setScalar(1 + k * 0.8); },
    flash(k) { flashK = k; },
    die(k) { body.position.y = 1.6 * (1 - k) + 0.25 * k; body.rotation.z = k * 1.2; eyeMat.color.setRGB(0.3, 0.05, 0.08).multiplyScalar(1 - k * 0.8); },
  };
}

/** a corrupted station guard: bulky coat, a glowing red visor, a baton */
/** LEKSYKON's guard; `station` dresses him as the old station's duty officer, gone wrong (the boss) */
export function guard(scale = 1, station = false): EnemyRig {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const coat = std(station ? 0x1c2533 : 0x23262f), armor = std(station ? 0x2b3140 : 0x3a3f4c, { metalness: 0.4, roughness: 0.45 });
  const visorMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a40).multiplyScalar(2) });
  body.add(mesh(new THREE.BoxGeometry(0.18, 0.85, 0.2), coat, -0.13, 0.42, 0), mesh(new THREE.BoxGeometry(0.18, 0.85, 0.2), coat, 0.13, 0.42, 0));
  const torso = mesh(new THREE.BoxGeometry(0.66, 0.78, 0.42), coat, 0, 1.25, 0);
  const plate = mesh(new THREE.BoxGeometry(0.6, 0.4, 0.06), armor, 0, 1.38, 0.23);
  const shoulders = mesh(new THREE.BoxGeometry(0.86, 0.16, 0.46), armor, 0, 1.6, 0);
  const helmet = mesh(new THREE.BoxGeometry(0.34, 0.34, 0.36), armor, 0, 0.12, 0);
  const visor = mesh(new THREE.BoxGeometry(0.3, 0.06, 0.02), visorMat, 0, 0.12, 0.19);
  head.position.y = 1.78;
  head.add(helmet, visor);
  if (station) {
    // a railwayman's peaked cap with a red band, worn over the helmet, and a long coat
    const cap = mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.14, 10), std(0x1a2230), 0, 0.33, 0);
    const band = mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.05, 10), std(0x8a2420), 0, 0.28, 0);
    const peak = mesh(new THREE.BoxGeometry(0.3, 0.03, 0.16), std(0x0e1118), 0, 0.27, 0.22);
    head.add(cap, band, peak);
    body.add(mesh(new THREE.BoxGeometry(0.7, 0.62, 0.44), coat, 0, 0.62, 0));
  }
  const armR = new THREE.Group();
  armR.position.set(0.42, 1.55, 0);
  armR.add(mesh(new THREE.BoxGeometry(0.16, 0.66, 0.18), coat, 0, -0.33, 0));
  const baton = mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.75, 6), std(0x111116, { metalness: 0.6 }), 0, -0.7, 0.25);
  baton.rotation.x = Math.PI / 2.4;
  const tip = mesh(new THREE.SphereGeometry(0.06, 6, 4), visorMat, 0, -0.62, 0.58);
  armR.add(baton, tip);
  const armL = mesh(new THREE.BoxGeometry(0.16, 0.66, 0.18), coat, -0.42, 1.22, 0);
  body.add(torso, plate, shoulders, head, armR, armL);
  body.scale.setScalar(scale);
  root.add(body);
  let flashK = 0, chargeK = 0, deadK = 0;
  return {
    root, body, head,
    update(t) {
      body.position.y = Math.sin(t * 1.4) * 0.01;
      // the boss's visor stutters, like a broken signal
      if (station && deadK === 0) {
        if (Math.sin(t * 13) > 0.93) visorMat.color.setRGB(0.1, 0.02, 0.03);
        else visorMat.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 + chargeK * 4);
      }
      for (const m of [coat, armor]) m.emissive.setRGB(flashK, flashK, flashK);
    },
    charge(k) { chargeK = k; armR.rotation.x = -2.3 * k; armR.rotation.z = 0.3 * k; visorMat.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 + k * 4); },
    flash(k) { flashK = k; },
    die(k) { deadK = k; body.rotation.x = -k * 1.45; body.position.y = -k * 0.2; visorMat.color.setRGB(0.3, 0.05, 0.08).multiplyScalar(1 - k * 0.8); },
  };
}

/** a LEKSYKON terminal on a post: you talk to it like a person, its screen is its face */
export function terminal(): Rig {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const metal = std(0x2a2d36, { metalness: 0.6, roughness: 0.4 });
  body.add(mesh(new THREE.BoxGeometry(0.22, 1.1, 0.22), metal, 0, 0.55, 0));
  head.position.y = 1.35;
  head.add(mesh(new THREE.BoxGeometry(0.62, 0.5, 0.2), metal, 0, 0, 0));
  const screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb0372c).multiplyScalar(1.6) });
  const screen = mesh(new THREE.PlaneGeometry(0.5, 0.36), screenMat, 0, 0, 0.101);
  head.add(screen);
  body.add(head);
  root.add(body);
  return {
    root, body, head,
    // a slow pulse, and a scan line now and then
    update(t) { screenMat.color.setRGB(0.69, 0.22, 0.17).multiplyScalar(1.3 + 0.4 * Math.sin(t * 2) + (Math.sin(t * 7.3) > 0.97 ? 1.2 : 0)); },
  };
}
