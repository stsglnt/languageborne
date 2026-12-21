// Procedural models for everyone who isn't the player: townsfolk (no markers or icons: you find people by
// walking up to them), the drones and the Silent who wander the streets.
import * as THREE from 'three';
import { buildHead } from './face';
import { figure, hat } from './body';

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
  hat?: 'none' | 'cap' | 'beret' | 'scarf' | 'hood' | 'kerchief' | 'fedora';
  /** the hat's colour (defaults to a dark shade of the coat; a kerchief defaults to the hair colour) */
  hatColor?: string;
  /** what they carry or wear on top: an apron */
  apron?: string;
  /** a long coat (true) or a short jacket */
  long?: boolean;
  /** a skirt in this colour instead of trousers */
  skirt?: string;
  trousers?: string;
  shoes?: string;
  vest?: string;
  tie?: string;
  shirt?: string;
  /** a scarf round the neck in this colour */
  scarf?: string;
  /** slight stoop for older people */
  stoop?: number;
  height?: number;
  /** shoulders: 1 average, less for slight people */
  build?: number;
  /** face: 0 young … 1 old, stubble 0..1, a beard, wire glasses */
  age?: number;
  stubble?: number;
  beard?: boolean;
  glasses?: boolean;
}

export interface Rig {
  root: THREE.Group; body: THREE.Group; head: THREE.Group; update(t: number, dt: number): void;
  /** townsfolk who walk (passers-by): legs and arms swing with phase, w 0 (standing) … 1 (walking); call after update */
  stride?(phase: number, w: number): void;
}

/** a townsperson: the same rigged figure as the traveler, dressed by `look` so each one is recognisable */
export function person(look: Look = {}): Rig {
  const root = new THREE.Group();
  const hatKind = look.hat ?? 'none';
  const coatC = look.coat ?? '#4a5560';
  const f = figure({
    skin: look.skin ?? '#c49478', coat: coatC, cut: look.long === false ? 'jacket' : 'long',
    skirt: look.skirt, trousers: look.trousers ?? '#26232a', shoes: look.shoes ?? '#1e1612',
    vest: look.vest, tie: look.tie, shirt: look.shirt, apron: look.apron,
    scarf: look.scarf ?? (hatKind === 'scarf' ? '#8a2a3a' : undefined), build: look.build ?? (look.skirt ? 0.9 : 1),
  });
  const { body, head } = f;
  const seed = Math.random() * 10;
  const face = buildHead({
    skin: look.skin ?? '#c49478', hair: look.hair ?? '#2a2020', hairTop: hatKind === 'none' || hatKind === 'scarf',
    age: look.age ?? (look.stoop ? 0.8 : 0.35), stubble: look.stubble ?? 0.2, beard: look.beard, glasses: look.glasses, seed,
  });
  const skull = new THREE.Group();
  skull.position.set(0, 0.1, 0.01);
  skull.add(face.group);
  if (hatKind !== 'none' && hatKind !== 'scarf') {
    const hc = look.hatColor ?? (hatKind === 'kerchief' ? look.hair ?? '#7a3a3a' : hatKind === 'hood' ? coatC : `#${new THREE.Color(coatC).multiplyScalar(0.55).getHexString()}`);
    skull.add(hat(hatKind, hc));
  }
  head.add(skull);
  // hands at rest: arms a little out from the coat, elbows soft
  f.armL.rotation.z = -0.12; f.armR.rotation.z = 0.12;
  f.elbowL.rotation.x = f.elbowR.rotation.x = -0.2;
  body.rotation.x = look.stoop ?? 0;
  body.scale.setScalar(look.height ?? 1);
  root.add(body);
  return {
    root, body, head,
    update(t) {
      face.update(t);
      // breathing and a slow weight shift; the arms drift with it, the head looks about
      body.position.y = Math.sin(t * 1.6 + seed) * 0.008;
      body.rotation.z = Math.sin(t * 0.45 + seed) * 0.025;
      f.torso.scale.y = 1 + Math.sin(t * 1.6 + seed) * 0.008;
      f.armL.rotation.x = Math.sin(t * 0.45 + seed) * 0.05;
      f.armR.rotation.x = -Math.sin(t * 0.45 + seed) * 0.05;
      f.skirt.rotation.z = Math.sin(t * 0.45 + seed) * 0.02;
      head.rotation.y = Math.sin(t * 0.3 + seed) * 0.25;
    },
    stride(ph, w) {
      const s = Math.sin(ph);
      f.legL.rotation.x = s * 0.55 * w;
      f.legR.rotation.x = -s * 0.55 * w;
      f.kneeL.rotation.x = Math.max(0, s) * 0.7 * w;
      f.kneeR.rotation.x = Math.max(0, -s) * 0.7 * w;
      f.armL.rotation.x += -s * 0.35 * w;
      f.armR.rotation.x += s * 0.35 * w;
      f.skirt.rotation.x = -Math.abs(s) * 0.08 * w;
      body.position.y += Math.abs(Math.cos(ph)) * 0.035 * w;
      if (w > 0.1) head.rotation.y *= 1 - w;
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
  /** optional: talked down, not beaten: the rig goes quiet but stays */
  calm?(): void;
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
/** one of the Silent (a guard's coat and cap); `station` dresses him as the old station's duty officer, gone wrong (the boss) */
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

/** the Voice on the roof, the last boss: a tall hooded shape that hovers, a red ring for a face, glyph rings
 *  turning around it and two long arms of light */
export function herald(): EnemyRig {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const cloth = std(0x15131c, { roughness: 0.95 });
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a40).multiplyScalar(2) });
  const pale = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6070), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const robe = mesh(new THREE.ConeGeometry(0.95, 3.0, 9, 1, true), cloth, 0, 1.5, 0);
  const chest = mesh(new THREE.CylinderGeometry(0.36, 0.55, 0.9, 9), cloth, 0, 2.7, 0);
  const hood = mesh(new THREE.SphereGeometry(0.42, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.62), cloth, 0, 0.05, -0.04);
  const void_ = mesh(new THREE.CircleGeometry(0.27, 16), new THREE.MeshBasicMaterial({ color: 0x050308 }), 0, -0.02, 0.33);
  const face = mesh(new THREE.TorusGeometry(0.17, 0.03, 6, 20), red, 0, -0.02, 0.35);
  const eye = mesh(new THREE.SphereGeometry(0.06, 8, 6), red, 0, -0.02, 0.36);
  head.position.y = 3.35;
  head.add(hood, void_, face, eye);
  const arms = [-1, 1].map(sx => {
    const a = new THREE.Group();
    a.position.set(sx * 0.5, 3.0, 0);
    a.add(mesh(new THREE.BoxGeometry(0.06, 1.7, 0.06), red, 0, -0.85, 0.1));
    a.rotation.z = sx * 0.35;
    body.add(a);
    return a;
  });
  const rings = [0, 1, 2].map(i => { const r = mesh(new THREE.TorusGeometry(1.1 + i * 0.35, 0.02, 4, 40), pale, 0, 1.4 + i * 0.7, 0); r.rotation.x = Math.PI / 2 + (i - 1) * 0.3; body.add(r); return r; });
  body.add(robe, chest, head);
  root.add(body);
  let flashK = 0, chargeK = 0, deadK = 0;
  return {
    root, body, head,
    update(t) {
      if (deadK === 0) body.position.y = 0.35 + Math.sin(t * 1.3) * 0.12;
      rings.forEach((r, i) => { r.rotation.z = t * (0.4 + i * 0.25) * (i % 2 ? -1 : 1); });
      eye.scale.setScalar(1 + chargeK * 1.6 + (Math.sin(t * 11) > 0.95 ? 0.6 : 0));
      cloth.emissive.setRGB(flashK, flashK * 0.9, flashK * 0.9);
    },
    charge(k) { chargeK = k; arms.forEach((a, i) => { a.rotation.x = -1.9 * k; a.rotation.z = (i ? 1 : -1) * (0.35 - 0.25 * k); }); red.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 + k * 4); },
    flash(k) { flashK = k; },
    calm() {
      // talked down: the red goes warm, the rings dim, the arms of light hang loose
      red.color.setRGB(1, 0.7, 0.35).multiplyScalar(1.2);
      pale.color.setRGB(1, 0.75, 0.45); pale.opacity = 0.18;
      arms.forEach((a, i) => { a.rotation.x = 0; a.rotation.z = (i ? 1 : -1) * 0.08; });
    },
    die(k) {
      deadK = k;
      body.position.y = 0.35 * (1 - k);
      body.scale.set(1, 1 - k * 0.85, 1);
      red.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 * (1 - k) + 0.05);
      pale.opacity = 0.55 * (1 - k);
      // when it falls quiet the light that is left turns warm, like the lamps in the windows below
      if (k > 0.9) red.color.setRGB(1, 0.7, 0.35).multiplyScalar(0.8);
    },
  };
}

/** a terminal on a post (the bridge's): you talk to it like a person, its screen is its face */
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
