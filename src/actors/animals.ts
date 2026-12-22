// Small low-poly animals for the streets: a dog (often on a lead), a cat, and underground a rat. Each has four legs on pivots that
// swing with `stride`, a tail and a head that turns; `sit` folds the back legs (cats sit a lot).
import * as THREE from 'three';
import { cloth, mesh, pivot } from './wear';

export interface Animal {
  root: THREE.Group;
  /** where a lead clips on (world position, for the line to the owner's hand) */
  collar: THREE.Object3D;
  /** legs swing with phase; w 0 (standing) … 1 (trotting) */
  stride(phase: number, w: number): void;
  /** 0 standing … 1 sitting */
  sit(k: number): void;
  update(t: number): void;
}

const box = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) =>
  mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z);

function quadruped(o: { len: number; height: number; width: number; head: number; fur: string; dark: string; ears: 'up' | 'down' | 'round'; tail: 'up' | 'wag' | 'long' }): Animal {
  const root = new THREE.Group();
  const fur = cloth(o.fur, 0.95), dark = cloth(o.dark, 0.95);
  const eye = new THREE.MeshBasicMaterial({ color: 0x1a1408 });
  const legH = o.height * 0.55;
  const body = new THREE.Group();
  body.position.y = legH;
  root.add(body);
  body.add(box(o.width, o.height * 0.45, o.len, fur, 0, o.height * 0.12, 0));
  // legs: pivots at the hips and shoulders, the paw a darker block
  const leg = (x: number, z: number) => {
    const p = pivot(x, 0, z, box(o.width * 0.22, legH, o.width * 0.22, fur, 0, -legH / 2, 0), box(o.width * 0.24, legH * 0.16, o.width * 0.3, dark, 0, -legH + legH * 0.08, 0.01));
    body.add(p);
    return p;
  };
  const fl = leg(-o.width * 0.32, o.len * 0.38), fr = leg(o.width * 0.32, o.len * 0.38);
  const bl = leg(-o.width * 0.32, -o.len * 0.38), br = leg(o.width * 0.32, -o.len * 0.38);
  // the head on a neck pivot
  const neck = new THREE.Group();
  neck.position.set(0, o.height * 0.3, o.len * 0.5);
  body.add(neck);
  const h = o.head;
  neck.add(box(h, h * 0.85, h, fur, 0, h * 0.35, h * 0.3));
  neck.add(box(h * 0.5, h * 0.4, h * 0.55, dark, 0, h * 0.18, h * 0.95));
  neck.add(box(h * 0.12, h * 0.12, h * 0.05, eye, -h * 0.26, h * 0.5, h * 0.8), box(h * 0.12, h * 0.12, h * 0.05, eye, h * 0.26, h * 0.5, h * 0.8));
  for (const s of [-1, 1]) {
    const ear = o.ears === 'up'
      ? mesh(new THREE.ConeGeometry(h * 0.2, h * 0.42, 4), dark, s * h * 0.3, h * 0.95, h * 0.2)
      : o.ears === 'round'
        ? mesh(new THREE.CylinderGeometry(h * 0.22, h * 0.22, h * 0.06, 8), dark, s * h * 0.38, h * 0.85, h * 0.1).rotateX(Math.PI / 2)
        : box(h * 0.18, h * 0.5, h * 0.3, dark, s * h * 0.55, h * 0.45, h * 0.2);
    neck.add(ear);
  }
  const collar = new THREE.Object3D();
  collar.position.set(0, h * 0.1, h * 0.1);
  neck.add(collar);
  // the tail
  const tail = new THREE.Group();
  tail.position.set(0, o.height * 0.25, -o.len * 0.5);
  const tl = o.tail === 'long' ? o.len * 1.1 : o.len * 0.55, tw = o.tail === 'long' ? o.width * 0.1 : o.width * 0.14;
  tail.add(box(tw, tw, tl, o.tail === 'long' ? dark : fur, 0, 0, -tl / 2));
  tail.rotation.x = o.tail === 'up' ? -1.1 : o.tail === 'long' ? 0.12 : -0.5;
  body.add(tail);
  let sitK = 0;
  const seed = Math.random() * 10;
  return {
    root, collar,
    stride(ph, w) {
      const s = Math.sin(ph) * 0.6 * w;
      fl.rotation.x = s; br.rotation.x = s;
      fr.rotation.x = -s; bl.rotation.x = -s * (1 - sitK);
      body.position.y = legH + Math.abs(Math.cos(ph)) * 0.02 * w;
    },
    sit(k) {
      sitK = k;
      body.rotation.x = -0.55 * k;
      body.position.y = legH - legH * 0.35 * k;
      bl.rotation.x = br.rotation.x = 1.3 * k;
      fl.rotation.x = fr.rotation.x = 0.5 * k;
    },
    update(t) {
      neck.rotation.y = Math.sin(t * 0.5 + seed) * 0.35;
      tail.rotation.y = o.tail === 'wag' ? Math.sin(t * 9 + seed) * 0.6 : Math.sin(t * 1.2 + seed) * 0.25;
    },
  };
}

const DOG_COATS = [['#8a6a48', '#3a2a1e'], ['#2a2624', '#141210'], ['#c8b89a', '#6a5a48'], ['#6a4030', '#2a1a14']];
const CAT_COATS = [['#1a1818', '#0c0a0a'], ['#b07a48', '#6a4428'], ['#8a8a8e', '#4a4a4e'], ['#e8e2d6', '#9a948a']];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

export function dog(): Animal {
  const [fur, dark] = pick(DOG_COATS);
  const s = 0.8 + Math.random() * 0.5;
  return quadruped({ len: 0.62 * s, height: 0.5 * s, width: 0.24 * s, head: 0.2 * s, fur, dark, ears: Math.random() < 0.5 ? 'up' : 'down', tail: 'wag' });
}

/** a station rat: low, grey-brown, round ears and a long bare tail; it "sits" by rearing up to sniff */
export function rat(): Animal {
  const [fur, dark] = pick([['#4a4440', '#7a6a66'], ['#3a3430', '#6a5a58'], ['#5a5048', '#8a7470']]);
  return quadruped({ len: 0.24, height: 0.11, width: 0.09, head: 0.075, fur, dark, ears: 'round', tail: 'long' });
}

export function cat(): Animal {
  const [fur, dark] = pick(CAT_COATS);
  return quadruped({ len: 0.38, height: 0.27, width: 0.15, head: 0.13, fur, dark, ears: 'up', tail: 'up' });
}
