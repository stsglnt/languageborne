// A shared, rigged human figure for the traveler and the townsfolk. Everything is procedural but smooth:
// the torso, coat, vest and limbs are swept "shells" (rings of vertices stacked up a profile, each ring with
// its own width, depth and an optional opening at the front), so a coat can hang open over a vest, a collar
// can turn up and a hem can flare. Shoes, hands with fingers, lapels, buttons, pockets, a belt and buckle,
// epaulettes and cuffs are small meshes on top. One `figure(outfit)` builds the whole body with named pivots
// (hips, knees, shoulders, elbows, the coat skirt, the head) so the same animation code drives anyone;
// townsfolk differ by colours, coat length, a skirt or trousers, and what they wear on their head.
import * as THREE from 'three';

// ---------- materials ----------

/** a faint woven texture, shared by every cloth material as a bump map */
let weave: THREE.Texture | null = null;
function weaveTex(): THREE.Texture {
  if (weave) return weave;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    // a diagonal twill plus noise
    const v = 128 + 50 * Math.sin((x + y) * 1.6) + (Math.random() - 0.5) * 60;
    const i = (y * 64 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  weave = new THREE.CanvasTexture(c);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(6, 6);
  return weave;
}

const cache = new Map<string, THREE.MeshStandardMaterial>();
/** cloth: matte, smooth-shaded, with the weave bump; shared per colour */
export function cloth(color: THREE.ColorRepresentation, rough = 0.85, double = false): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color);
  const key = `c${c.getHexString()}${rough}${double}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, bumpMap: weaveTex(), bumpScale: 0.6, side: double ? THREE.DoubleSide : THREE.FrontSide });
    cache.set(key, m);
  }
  return m;
}
/** leather, metal, skin: no weave */
export function solid(color: THREE.ColorRepresentation, rough = 0.5, metal = 0): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color);
  const key = `s${c.getHexString()}${rough}${metal}`;
  let m = cache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); cache.set(key, m); }
  return m;
}
const darker = (c: THREE.ColorRepresentation, k = 0.62) => new THREE.Color(c).multiplyScalar(k);

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
export function pivot(x: number, y: number, z: number, ...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (children.length) g.add(...children);
  return g;
}

// ---------- geometry ----------

/** one ring of a shell: height, radius, width/depth scale, a forward offset and the front opening (radians) */
export interface Ring { y: number; r: number; sx?: number; sz?: number; dz?: number; gap?: number }

/**
 * a surface swept through rings from bottom to top. `gap` leaves the front open (an unbuttoned coat);
 * angle 0 is +z, the way the figure faces. With `capTop`/`capBottom` the ends are closed to a point.
 */
export function shell(rings: Ring[], segs = 20): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  rings.forEach((rg, i) => {
    const gap = rg.gap ?? 0;
    for (let j = 0; j <= segs; j++) {
      const a = gap / 2 + (j / segs) * (Math.PI * 2 - gap);
      pos.push(Math.sin(a) * rg.r * (rg.sx ?? 1), rg.y, Math.cos(a) * rg.r * (rg.sz ?? 1) + (rg.dz ?? 0));
      uv.push(j / segs, i / (rings.length - 1));
    }
  });
  const w = segs + 1;
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segs; j++) {
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a rounded, tapered limb hanging down from its joint: radius r0 at the top, r1 at the bottom, `len` long */
export function limb(len: number, r0: number, r1: number, bulge = 1.04, sz = 1): THREE.BufferGeometry {
  const rm = ((r0 + r1) / 2) * bulge;
  return shell([
    { y: -len - r1 * 0.75, r: 0.001, sz },
    { y: -len - r1 * 0.5, r: r1 * 0.75, sz },
    { y: -len, r: r1, sz },
    { y: -len * 0.7, r: (rm + r1) / 2 * 1.02, sz },
    { y: -len * 0.4, r: rm, sz },
    { y: -len * 0.12, r: (rm + r0) / 2, sz },
    { y: 0, r: r0, sz },
    { y: r0 * 0.5, r: r0 * 0.75, sz },
    { y: r0 * 0.75, r: 0.001, sz },
  ], 20);
}

/** a shoe from the ankle down: a rounded upper on a sole with a heel; the toe points +z */
export function shoe(color: THREE.ColorRepresentation): THREE.Group {
  const g = new THREE.Group();
  const upperGeo = new THREE.SphereGeometry(1, 22, 14);
  const p = upperGeo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const toe = Math.max(0, v.z);
    // long and low; the toe end flatter, the heel rounder, the sole flat
    let y = v.y * (0.055 - 0.022 * toe);
    if (y < -0.012) y = -0.012;
    p.setXYZ(i, v.x * (0.05 - 0.008 * Math.max(0, -v.z)), y, v.z * 0.13 + 0.035);
  }
  upperGeo.computeVertexNormals();
  const leather = solid(color, 0.38, 0.05);
  g.add(mesh(upperGeo, leather, 0, -0.045, 0));
  // the ankle opening and a tongue
  const collar = mesh(new THREE.CylinderGeometry(0.046, 0.052, 0.04, 14), leather, 0, -0.03, -0.01);
  g.add(collar);
  const tongue = mesh(new THREE.BoxGeometry(0.04, 0.012, 0.07), solid(darker(color, 0.85), 0.5), 0, -0.012, 0.045);
  tongue.rotation.x = 0.35;
  g.add(tongue);
  // laces: three bars across the instep
  const lace = solid(darker(color, 0.5), 0.7);
  for (let i = 0; i < 3; i++) {
    const l = mesh(new THREE.BoxGeometry(0.042, 0.004, 0.006), lace, 0, -0.008 - i * 0.008, 0.035 + i * 0.02);
    l.rotation.x = 0.35;
    g.add(l);
  }
  // a sole a little wider than the upper, and a heel block
  const soleShape = new THREE.Shape();
  soleShape.absellipse(0, 0, 0.053, 0.135, 0, Math.PI * 2, false, 0);
  const sole = mesh(new THREE.ExtrudeGeometry(soleShape, { depth: 0.012, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 2, curveSegments: 20 }), solid(0x18120e, 0.8), 0, -0.057, 0.035);
  sole.rotation.x = Math.PI / 2;
  g.add(sole);
  g.add(mesh(new THREE.BoxGeometry(0.075, 0.025, 0.06), solid(0x18120e, 0.8), 0, -0.07, -0.065));
  return g;
}

/** a hand hanging from the wrist: palm, four fingers and a thumb; `side` -1 left, 1 right; `curl` 0 open … 1 fist */
export function hand(skin: THREE.Material, side: number, curl = 0.35): THREE.Group {
  const g = new THREE.Group();
  const palm = mesh(new THREE.SphereGeometry(1, 14, 10), skin, 0, -0.045, 0);
  palm.scale.set(0.022, 0.045, 0.04);
  g.add(palm);
  for (let i = 0; i < 4; i++) {
    const z = 0.026 - i * 0.017;
    const len = [0.036, 0.04, 0.038, 0.03][i];
    const base = pivot(-side * 0.002, -0.082, z);
    const f1 = mesh(new THREE.CapsuleGeometry(0.0085, len * 0.55, 3, 8), skin, 0, -len * 0.3, 0);
    const tip = pivot(0, -len * 0.6, 0, mesh(new THREE.CapsuleGeometry(0.0075, len * 0.4, 3, 8), skin, 0, -len * 0.22, 0));
    base.add(f1, tip);
    // fingers curl toward the palm side (towards the body: -side in x)
    base.rotation.z = -side * curl * 0.9;
    tip.rotation.z = -side * curl * 1.1;
    g.add(base);
  }
  const thumb = pivot(-side * 0.008, -0.035, 0.036, mesh(new THREE.CapsuleGeometry(0.01, 0.03, 3, 8), skin, 0, -0.022, 0));
  thumb.rotation.x = 0.5;
  thumb.rotation.z = -side * 0.35;
  g.add(thumb);
  return g;
}

const discGeo = new THREE.CylinderGeometry(1, 1, 1, 12);
/** a coat button facing +z */
export function button(mat: THREE.Material, r = 0.012): THREE.Mesh {
  const b = mesh(discGeo, mat);
  b.scale.set(r, 0.006, r);
  b.rotation.x = Math.PI / 2;
  return b;
}

/** a flat piece of cloth from a 2-D outline (a lapel, a pocket flap), extruded a little with soft edges */
function patch(points: [number, number][], depth: number, mat: THREE.Material): THREE.Mesh {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.003, bevelSegments: 2 });
  return mesh(geo, mat);
}

// ---------- the figure ----------

export interface Outfit {
  skin: string;
  coat: string;
  /** collar, lapels, belt, cuffs: defaults to a darker coat colour */
  trim?: string;
  /** 'trench' (to the knee, belted, open over a vest), 'long' (closed overcoat), 'jacket' (to the hip) */
  cut?: 'trench' | 'long' | 'jacket';
  vest?: string;
  shirt?: string;
  tie?: string;
  trousers?: string;
  /** a skirt to below the knee instead of trousers (stockinged legs) */
  skirt?: string;
  shoes?: string;
  apron?: string;
  scarf?: string;
  /** chest and shoulder width, 1 = the traveler */
  build?: number;
}

export interface Figure {
  /** moves as a whole: bob, lean, sit */
  body: THREE.Group;
  hips: THREE.Group;
  legL: THREE.Group; legR: THREE.Group;
  kneeL: THREE.Group; kneeR: THREE.Group;
  torso: THREE.Group;
  armL: THREE.Group; armR: THREE.Group;
  elbowL: THREE.Group; elbowR: THREE.Group;
  handL: THREE.Group; handR: THREE.Group;
  /** the coat below the waist (swings, flares, drapes when sitting) */
  skirt: THREE.Group;
  /** pivot at the base of the neck (y 1.62); the skull's centre is 0.1 above it */
  head: THREE.Group;
}

/** heights: hips 0.9, waist 0.98, shoulders 1.52, neck pivot 1.62 */
export function figure(o: Outfit): Figure {
  const bw = o.build ?? 1;
  const cut = o.cut ?? 'long';
  const coat = cloth(o.coat, 0.85, true);
  const trimC = o.trim ?? `#${darker(o.coat).getHexString()}`;
  const trim = cloth(trimC, 0.8, true);
  const skin = solid(o.skin, 0.62);
  const legCloth = cloth(o.skirt ? darker(o.skin, 0.55) : o.trousers ?? '#2a2420', o.skirt ? 0.5 : 0.9);
  const shoeC = o.shoes ?? '#2a1a12';
  const btn = solid(0x1a1410, 0.4, 0.2);

  // ---- legs: a thigh from the hip, a shin from the knee, the shoe at the ankle
  const leg = (side: number) => {
    const shin = mesh(limb(0.4, 0.058, 0.045, 1.08, 1.05), legCloth, 0, 0, 0);
    const parts: THREE.Object3D[] = [shin];
    if (!o.skirt) {
      // a trouser cuff breaking over the shoe
      const cuff = mesh(shell([{ y: -0.41, r: 0.058 }, { y: -0.36, r: 0.054 }], 14), legCloth);
      parts.push(cuff);
    }
    const foot = shoe(shoeC);
    foot.position.set(0, -0.4, 0.0);
    parts.push(foot);
    const knee = pivot(0, -0.43, 0, ...parts);
    const thigh = mesh(limb(0.43, 0.082, 0.06, 1.06, 1.05), legCloth);
    const hip = pivot(side * 0.105, 0.9, 0, thigh, knee);
    return { hip, knee };
  };
  const L = leg(-1), R = leg(1);
  const pelvis = mesh(shell([
    { y: 0.78, r: 0.001, sx: 1.25, sz: 0.85 },
    { y: 0.8, r: 0.12, sx: 1.25, sz: 0.85 },
    { y: 0.9, r: 0.17, sx: 1.2, sz: 0.82 },
    { y: 1.0, r: 0.17, sx: 1.15, sz: 0.78 },
  ], 18), legCloth);
  const hips = pivot(0, 0, 0, L.hip, R.hip, pelvis);

  // ---- torso: shirt, vest, then the coat over them
  const torso = new THREE.Group();
  const chest = (r: number, gapTop: number, gapLow: number, from = 0.92, gapMid = (gapLow + gapTop) / 2) => shell([
    { y: from, r: 0.175 * r, sx: 1.18 * bw, sz: 0.78, gap: gapLow },
    { y: 1.05, r: 0.17 * r, sx: 1.18 * bw, sz: 0.78, gap: gapLow },
    { y: 1.2, r: 0.178 * r, sx: 1.22 * bw, sz: 0.8, dz: 0.005, gap: gapMid },
    { y: 1.34, r: 0.188 * r, sx: 1.27 * bw, sz: 0.8, dz: 0.01, gap: gapTop * 0.9 },
    { y: 1.45, r: 0.182 * r, sx: 1.3 * bw, sz: 0.74, dz: 0.005, gap: gapTop },
    { y: 1.51, r: 0.16 * r, sx: 1.3 * bw, sz: 0.72, gap: gapTop * 0.9 },
    { y: 1.555, r: 0.115 * r, sx: 1.3 * bw, sz: 0.8, dz: -0.005, gap: gapTop * 0.7 },
    { y: 1.59, r: 0.072 * r, sx: 1.1, sz: 1, dz: -0.01, gap: gapTop * 0.5 },
  ], 26);
  // the shirt only shows at the neck
  torso.add(mesh(chest(0.94, 0, 0, 1.25), cloth(o.shirt ?? '#d8d2c4', 0.8)));
  const shirtCollar = mesh(shell([{ y: 1.555, r: 0.07, sz: 1.05, gap: 0.5 }, { y: 1.6, r: 0.074, sz: 1.08, gap: 0.9 }], 16), cloth(o.shirt ?? '#d8d2c4', 0.8, true));
  torso.add(shirtCollar);
  if (o.tie) {
    const tie = patch([[0, 0], [0.018, -0.03], [0.026, -0.27], [0, -0.3], [-0.026, -0.27], [-0.018, -0.03]], 0.006, cloth(o.tie, 0.5));
    tie.position.set(0, 1.56, 0.12);
    tie.rotation.x = -0.18;
    torso.add(tie);
    torso.add(mesh(new THREE.SphereGeometry(0.016, 10, 8), cloth(o.tie, 0.5), 0, 1.555, 0.115));
  }
  if (o.vest) {
    const vestMat = cloth(o.vest, 0.7);
    const vest = mesh(shell([
      { y: 0.9, r: 0.178, sx: 1.19 * bw, sz: 0.79, dz: 0.004 },
      { y: 1.05, r: 0.173, sx: 1.19 * bw, sz: 0.79, dz: 0.004 },
      { y: 1.2, r: 0.181, sx: 1.23 * bw, sz: 0.81, dz: 0.008, gap: 0.0 },
      { y: 1.34, r: 0.19, sx: 1.28 * bw, sz: 0.81, dz: 0.012, gap: 0.55 },
      { y: 1.45, r: 0.184, sx: 1.31 * bw, sz: 0.75, dz: 0.006, gap: 1.1 },
      { y: 1.51, r: 0.162, sx: 1.31 * bw, sz: 0.73, gap: 1.3 },
    ], 26), vestMat);
    torso.add(vest);
    // vest buttons down the front and two welt pockets
    for (let i = 0; i < 4; i++) { const b = button(solid(0xc8b07a, 0.35, 0.7), 0.007); b.position.set(0, 1.22 - i * 0.065, 0.147 + 0.004 * (i < 1 ? 1 : 0)); torso.add(b); }
    // a pocket-watch chain looped from a button to the pocket
    const chain = mesh(new THREE.TorusGeometry(0.05, 0.0025, 6, 20, Math.PI), solid(0xc8a860, 0.3, 0.9), 0.05, 1.08, 0.142);
    chain.rotation.set(-0.1, 0.25, Math.PI);
    torso.add(chain);
  }

  const gapTop = cut === 'trench' ? 1.0 : cut === 'jacket' ? 0.75 : 0.55;
  const gapLow = cut === 'trench' ? 0.4 : cut === 'jacket' ? 0.08 : 0.0;
  torso.add(mesh(chest(1.06, gapTop, gapLow, 0.92, cut === 'trench' ? (gapLow + gapTop) / 2 : gapLow), coat));
  // lapels lying on the chest either side of the opening, notched at the top
  for (const sx of [-1, 1]) {
    const lap = patch(cut === 'jacket'
      ? [[0, 0], [0.05, 0.02], [0.065, 0.11], [0.04, 0.14], [0.03, 0.13], [0.006, 0.17]]
      : [[0, 0], [0.065, 0.04], [0.09, 0.16], [0.06, 0.19], [0.045, 0.175], [0.012, 0.23]], 0.008, trim);
    lap.scale.x = sx;
    lap.position.set(sx * 0.045, cut === 'jacket' ? 1.33 : 1.27, 0.155);
    lap.rotation.set(-0.18, sx * 0.38, sx * 0.05);
    torso.add(lap);
  }
  // the collar, turned up at the back
  const ch = cut === 'trench' ? 1 : 0.55;
  const collarG = mesh(shell([
    { y: 1.55, r: 0.1, sx: 1.25, sz: 0.95, dz: -0.01, gap: 1.6 },
    { y: 1.55 + 0.06 * ch, r: 0.108, sx: 1.25, sz: 0.95, dz: -0.015, gap: 1.9 },
    { y: 1.55 + 0.12 * ch, r: 0.118 + 0.02 * (1 - ch), sx: 1.25, sz: 0.98, dz: -0.02, gap: 2.2 },
  ], 24), trim);
  torso.add(collarG);
  // coat buttons: double-breasted for the trench, a single row otherwise
  const rows = cut === 'trench' ? [-1, 1] : [0];
  const btnN = cut === 'jacket' ? 3 : 4;
  for (const sx of rows) for (let i = 0; i < btnN; i++) {
    const b = button(btn, 0.011);
    const x = cut === 'trench' ? sx * 0.11 : 0.0;
    b.position.set(x, 1.32 - i * 0.1, cut === 'trench' ? 0.14 : 0.152);
    b.rotation.y = cut === 'trench' ? sx * 0.5 : 0;
    if (!(cut === 'trench' && i > 1)) torso.add(b);
  }
  if (cut === 'trench') {
    // epaulettes, buttoned at the collar end
    for (const sx of [-1, 1]) {
      const ep = mesh(new THREE.BoxGeometry(0.1, 0.01, 0.05), trim, sx * 0.15 * bw, 1.53, 0);
      ep.rotation.z = sx * -0.5;
      torso.add(ep);
      const eb = button(btn, 0.008);
      eb.rotation.set(0, 0, 0);
      eb.rotation.x = 0;
      eb.position.set(sx * 0.11 * bw, 1.56, 0.0);
      torso.add(eb);
    }
  }
  if (o.scarf) {
    const sc = cloth(o.scarf, 0.95);
    torso.add(mesh(new THREE.TorusGeometry(0.1, 0.035, 10, 20), sc, 0, 1.6, 0).rotateX(Math.PI / 2 - 0.15));
    const tail = mesh(new THREE.BoxGeometry(0.07, 0.3, 0.02), sc, 0.06, 1.42, 0.17);
    tail.rotation.set(-0.2, 0, 0.12);
    torso.add(tail);
  }

  // ---- arms: shoulder → elbow → wrist; sleeves with a cuff, the hand below
  const arm = (side: number) => {
    const upper = mesh(limb(0.31, 0.066, 0.058, 1.05), coat, 0, 0, 0);
    const delt = mesh(new THREE.SphereGeometry(0.074, 20, 14), coat, -side * 0.012, -0.005, 0);
    delt.scale.set(1.05, 0.85, 1);
    const fore = mesh(limb(0.27, 0.06, 0.056, 1.02), coat);
    const cuff = mesh(shell([{ y: -0.29, r: 0.062 }, { y: -0.23, r: 0.064 }], 14), trim);
    const h = hand(skin, side);
    h.position.set(0, -0.29, 0);
    const elbow = pivot(0, -0.33, 0, fore, cuff, h);
    if (cut === 'trench') {
      // a cuff strap
      const strap = mesh(new THREE.BoxGeometry(0.02, 0.012, 0.135), trim, side * 0.06, -0.25, 0);
      elbow.add(strap);
    }
    const shoulder = pivot(side * 0.235 * bw, 1.49, 0, delt, upper, elbow);
    return { shoulder, elbow, hand: h };
  };
  const AL = arm(-1), AR = arm(1);
  torso.add(AL.shoulder, AR.shoulder);

  const head = pivot(0, 1.62, 0);
  torso.add(head);

  // ---- below the waist: the coat skirt (or a skirt / apron for the jacket cut)
  const skirt = pivot(0, 0.98, 0);
  const hemLen = cut === 'jacket' ? 0.22 : 0.8;
  const hemR = cut === 'jacket' ? 0.205 : 0.36;
  const skirtGap = cut === 'trench' ? 0.42 : cut === 'jacket' ? 0.08 : 0.16;
  skirt.add(mesh(shell([
    { y: -hemLen, r: hemR, sx: 1.12, sz: 0.86, gap: skirtGap * 1.6 },
    { y: -hemLen * 0.6, r: (hemR + 0.2) / 2 + 0.02, sx: 1.15, sz: 0.82, gap: skirtGap * 1.25 },
    { y: -hemLen * 0.25, r: 0.2, sx: 1.18, sz: 0.8, gap: skirtGap },
    { y: 0.02, r: 0.186, sx: 1.18 * bw, sz: 0.79, gap: skirtGap },
  ], 26), coat));
  if (cut !== 'jacket') {
    // flap pockets on the hips and a back vent seam
    for (const sx of [-1, 1]) {
      const fl = patch([[-0.065, 0], [0.065, 0], [0.06, -0.05], [-0.06, -0.05]], 0.006, coat);
      fl.position.set(sx * 0.18, -0.18, 0.12);
      fl.rotation.set(-0.12, sx * 0.62, 0);
      skirt.add(fl);
    }
    skirt.add(mesh(new THREE.BoxGeometry(0.008, hemLen * 0.55, 0.012), solid(darker(o.coat, 0.4), 0.9), 0, -hemLen * 0.72, -0.255));
  }
  // the belt at the waist, with a buckle at the front
  if (cut === 'trench') {
    const belt = mesh(shell([{ y: 0.95, r: 0.2, sx: 1.18 * bw, sz: 0.8, gap: 0.4 }, { y: 1.01, r: 0.2, sx: 1.18 * bw, sz: 0.8, gap: 0.4 }], 26), trim);
    torso.add(belt);
    // loose belt ends hanging at the sides
    for (const sx of [-1, 1]) {
      const end = mesh(new THREE.BoxGeometry(0.045, 0.22, 0.01), trim, sx * 0.1, 0.87, 0.16);
      end.rotation.set(-0.15, sx * 0.3, sx * 0.08);
      torso.add(end);
    }
    const buckle = mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 4), solid(0xb89a5a, 0.3, 0.8), -0.1, 0.98, 0.162);
    buckle.rotation.z = Math.PI / 4;
    buckle.scale.set(1.3, 1, 1);
    torso.add(buckle);
  }
  if (o.skirt) {
    skirt.add(mesh(shell([
      { y: -0.66, r: 0.3, sx: 1.1, sz: 0.9 },
      { y: -0.3, r: cut === 'jacket' ? 0.24 : 0.22, sx: 1.1, sz: 0.82 },
      { y: 0.0, r: cut === 'jacket' ? 0.18 : 0.15, sx: 1.1, sz: 0.8 },
    ], 22), cloth(o.skirt, 0.9, true)));
  }
  if (o.apron) {
    const ap = cloth(o.apron, 0.9, true);
    const a = mesh(shell([
      { y: -0.45, r: 0.27, sx: 1.2, sz: 0.96, gap: Math.PI * 1.15 },
      { y: -0.2, r: 0.23, sx: 1.2, sz: 0.92, gap: Math.PI * 1.2 },
      { y: 0.0, r: 0.208, sx: 1.22, sz: 0.86, gap: Math.PI * 1.25 },
      { y: 0.35, r: 0.212, sx: 1.27, sz: 0.86, gap: Math.PI * 1.5 },
    ], 12), ap);
    // a shell's gap is centred at the front; turn it round so the cloth is the front
    a.rotation.y = Math.PI;
    a.position.y = 0;
    skirt.add(a);
    const pocket = patch([[-0.08, 0], [0.08, 0], [0.075, -0.09], [-0.075, -0.09]], 0.004, cloth(darker(o.apron, 0.85), 0.9));
    pocket.position.set(0, -0.22, 0.222);
    pocket.rotation.x = -0.12;
    skirt.add(pocket);
    torso.add(mesh(new THREE.TorusGeometry(0.2, 0.008, 4, 24, Math.PI), ap, 0, 0.985, 0).rotateX(Math.PI / 2).rotateZ(Math.PI));
  }

  const body = new THREE.Group();
  body.add(hips, skirt, torso);
  body.traverse(m => { if ((m as THREE.Mesh).isMesh) (m as THREE.Mesh).castShadow = true; });
  return {
    body, hips, legL: L.hip, legR: R.hip, kneeL: L.knee, kneeR: R.knee, torso,
    armL: AL.shoulder, armR: AR.shoulder, elbowL: AL.elbow, elbowR: AR.elbow, handL: AL.hand, handR: AR.hand,
    skirt, head,
  };
}

// ---------- headwear (all relative to the skull's centre) ----------

export type HatKind = 'none' | 'fedora' | 'cap' | 'beret' | 'scarf' | 'hood' | 'kerchief';

/** a lathe from a 2-D (radius, height) profile */
const lathe = (pts: [number, number][], segs = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);

export function hat(kind: HatKind, color: string, band = '#6a2a22'): THREE.Group {
  const g = new THREE.Group();
  const felt = solid(color, 0.75);
  felt.side = THREE.DoubleSide;
  if (kind === 'fedora') {
    // brim curled up at the sides and down at front and back, a crown pinched at the front with a centre dent
    const brimGeo = lathe([[0.125, 0.0], [0.18, -0.003], [0.23, 0.0], [0.252, 0.01], [0.254, 0.017], [0.248, 0.019], [0.22, 0.007], [0.17, 0.006], [0.125, 0.012]], 40);
    const p = brimGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z);
      const edge = THREE.MathUtils.smoothstep(r, 0.15, 0.255);
      // sides up, front and back down (snap brim)
      p.setY(i, p.getY(i) + edge * (0.018 * Math.sin(a) ** 2 - (Math.cos(a) > 0 ? 0.03 : -0.008) * Math.cos(a) ** 2));
      p.setZ(i, z * 1.08);
    }
    brimGeo.computeVertexNormals();
    g.add(mesh(brimGeo, felt, 0, 0.07, 0));
    const crownGeo = lathe([[0.128, 0], [0.135, 0.06], [0.13, 0.12], [0.11, 0.155], [0.06, 0.165], [0.0, 0.15]], 32);
    const q = crownGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i), y = q.getY(i), z = q.getZ(i), a = Math.atan2(x, z);
      const up = THREE.MathUtils.smoothstep(y, 0.05, 0.16);
      // pinch: the front narrows near the top; a teardrop dent along the crown
      const front = Math.max(0, Math.cos(a));
      q.setX(i, x * (1 - 0.32 * up * front ** 2));
      q.setY(i, y - 0.035 * Math.exp(-(x * x) / 0.002) * up * (z < 0.08 ? 1 : 0.4));
      q.setZ(i, z * 1.12);
    }
    crownGeo.computeVertexNormals();
    g.add(mesh(crownGeo, felt, 0, 0.07, 0));
    const b = mesh(lathe([[0.137, 0], [0.139, 0.035]], 32), solid(band, 0.5), 0, 0.075, 0);
    b.scale.z = 1.12;
    g.add(b);
    const bow = mesh(new THREE.BoxGeometry(0.012, 0.03, 0.04), solid(band, 0.5), -0.138, 0.092, -0.01);
    g.add(bow);
  } else if (kind === 'cap') {
    // a flat cap: a soft crown pulled forward over a short peak
    const crown = mesh(new THREE.SphereGeometry(0.132, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), felt, 0, 0.045, 0.01);
    crown.scale.set(1.02, 0.75, 1.15);
    crown.rotation.x = 0.12;
    g.add(crown);
    const peak = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 20, 1, false, -Math.PI / 2, Math.PI), felt, 0, 0.055, 0.1);
    peak.rotation.x = 0.2;
    peak.scale.z = 0.7;
    g.add(peak);
    g.add(mesh(new THREE.SphereGeometry(0.012, 8, 6), felt, 0, 0.142, 0.03));
  } else if (kind === 'beret') {
    const b = mesh(new THREE.SphereGeometry(0.16, 22, 12), felt, 0.025, 0.085, -0.01);
    b.scale.set(1, 0.3, 1);
    b.rotation.z = 0.18;
    g.add(b);
    g.add(mesh(new THREE.TorusGeometry(0.118, 0.012, 6, 24), felt, 0.005, 0.06, 0).rotateX(Math.PI / 2 - 0.05));
    g.add(mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.02, 6), felt, 0.03, 0.135, 0));
  } else if (kind === 'kerchief') {
    // a headscarf tied at the back of the neck
    const k = mesh(new THREE.SphereGeometry(0.138, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), cloth(color, 0.9, true), 0, 0.01, -0.01);
    k.scale.set(0.95, 1.12, 1.03);
    k.rotation.x = -0.32;
    g.add(k);
    const knot = mesh(new THREE.SphereGeometry(0.028, 10, 8), cloth(color, 0.9), 0, -0.07, -0.12);
    g.add(knot);
    for (const s of [-1, 1]) {
      const tail = mesh(new THREE.ConeGeometry(0.03, 0.1, 6), cloth(color, 0.9), s * 0.025, -0.11, -0.12);
      tail.rotation.set(0.3, 0, Math.PI + s * 0.3);
      g.add(tail);
    }
  } else if (kind === 'hood') {
    g.add(mesh(new THREE.SphereGeometry(0.165, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), cloth(color, 0.9, true), 0, 0, -0.025));
  }
  return g;
}
