// Procedural low-poly props. Every map is a list of these (content/maps/*.yaml): kind, position, size,
// rotation and a few options. Each builder returns the object plus what the game needs from it: colliders
// (boxes on the ground plane), light anchors for the neon light pool, whether it fades when it hides the
// player, and an optional per-frame update (flicker, screens, moving beams).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { LightAnchor } from '../render/engine';
import { pooled } from '../render/puddles';
import type { Box } from './collision';
import { clarity, garble } from '../systems/aphasia';
import { lang, tr } from '../systems/lang';
import { BEAT, Colossus, heartbeat, monitorFace, Trace } from './colossus';
import { bench, Carriage, thing } from './models';
import { posterTexture, wardView } from './pictures';
import { hat, KUBA } from '../actors/wear';
import { motor } from './fan';
import { bannerTexture, chalkText, neonColor, neonText, propagandaScreen, rng, tileTexture, windowsTexture } from './textures';

/** public signs are Polish, read through the traveler's mind at the current clarity (see systems/aphasia);
 *  `script: pl` keeps a sign whole: words he never lost */
const say = (def: PropDef, text: string) => (def.script === 'pl' ? text : garble(text, clarity(), def.id ?? text));

export interface PropDef {
  kind: string;
  /** [x, z] or [x, z, y] in metres; y is the height of the prop's base */
  at: [number, number] | [number, number, number];
  /** kind-specific: usually [width, depth, height] */
  size?: number[];
  /** degrees around the vertical axis */
  rot?: number;
  color?: string;
  glow?: string;
  text?: string;
  lines?: string[];
  seed?: number;
  id?: string;
  /** false: never fades out even if it covers the player */
  occlude?: boolean;
  /** false: no collider */
  solid?: boolean;
  /** a booth without power until the puzzle that names it (`powers`) is solved */
  dark?: boolean;
  /** the giant: how clearly its light beats like a heart, 0..1 */
  pulse?: number;
  /** a screen: how bright the light it throws is (default 4) */
  light?: number;
  /** can be smashed with attacks: `hits` blows (default 2), `drop` słowa when it breaks. Needs an `id`. */
  breakable?: { hits?: number; drop?: number };
  /** a gate: stays shut until this holds (see Gate in map.ts) */
  requires?: import('../content/types').Condition;
  /** a gate you open by hand: once `requires` holds, trying it sets this flag, and the flag is what opens it (without
   *  `opens` a gate opens by itself as soon as `requires` holds) */
  opens?: string;
  /** seen only while this holds (a plate of food once it is ordered) */
  shown?: import('../content/types').Condition;
  /** pl: this sign is always readable (chalk-like, his own words); default: drawn through the current clarity */
  script?: 'pl';
  /** chalk: draw the society's swan above the words */
  mark?: 'swan';
  /** narrator line (node id in dialogues/narrator.yaml) when you try a shut gate */
  locked?: string;
}

export interface BuiltProp {
  root: THREE.Object3D;
  colliders: Box[];
  anchors: LightAnchor[];
  occluder: boolean;
  update?: (t: number, dt: number) => void;
}

// ---------- shared materials ----------
const flat = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.05, flatShading: true, ...extra });
const M = {
  concrete: flat(0x4a4356),
  concreteDark: flat(0x2e2838),
  wetGround: pooled(new THREE.MeshStandardMaterial({ color: 0x2a2434, roughness: 0.3, metalness: 0.3 })),
  asphalt: pooled(new THREE.MeshStandardMaterial({ color: 0x1b1822, roughness: 0.18, metalness: 0.45 })),
  soil: flat(0x3a2a2a),
  rock: flat(0x241c28),
  metal: new THREE.MeshStandardMaterial({ color: 0x55586a, roughness: 0.35, metalness: 0.8, flatShading: true }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x222531, roughness: 0.5, metalness: 0.6, flatShading: true }),
  wood: flat(0x5a4130),
  woodDark: flat(0x3a2a22),
  paint: (c: number) => flat(c, { roughness: 0.55 }),
  glow: (c: number, power = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(power), toneMapped: true, fog: true }),
};

function box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function rotatedBox(cx: number, cz: number, w: number, d: number, rotDeg: number): Box {
  const quarter = Math.round((((rotDeg % 360) + 360) % 360) / 90) % 2 === 1;
  const hw = (quarter ? d : w) / 2, hd = (quarter ? w : d) / 2;
  return { minX: cx - hw, maxX: cx + hw, minZ: cz - hd, maxZ: cz + hd };
}

/** a local point of a prop, turned into world space */
function local(def: PropDef, x: number, y: number, z: number): THREE.Vector3 {
  const r = THREE.MathUtils.degToRad(def.rot ?? 0);
  const [ax, az, ay = 0] = def.at;
  return new THREE.Vector3(ax + x * Math.cos(r) + z * Math.sin(r), ay + y, az - x * Math.sin(r) + z * Math.cos(r));
}

/** cloth hanging from `top`, `long` metres down: an open tube, `w` and `d` its half width and depth from top (0) to hem (1) */
function hungCloth(g: THREE.Group, top: number, long: number, w: (v: number) => number, d: (v: number) => number, folds: number, m: THREE.Material, x = 0, z = 0.15, tilt = 0) {
  const N = 72, R = 30, pos: number[] = [], ix: number[] = [];
  for (let j = 0; j <= R; j++) for (let i = 0; i <= N; i++) {
    const v = j / R, a = i / N * Math.PI * 2, f = 1 + folds * v * Math.sin(a * 7 + v * 2) + folds * 0.5 * v * Math.sin(a * 11 - 1);
    pos.push(Math.sin(a) * w(v) * f, -v * long + 0.006 * Math.sin(a * 5) * v, Math.cos(a) * d(v) * f);
    if (j < R && i < N) { const p = j * (N + 1) + i; ix.push(p, p + N + 1, p + 1, p + 1, p + N + 1, p + N + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(ix); geo.computeVertexNormals();
  const o = new THREE.Mesh(geo, m); o.position.set(x, top, z); o.rotation.z = tilt; o.castShadow = o.receiveShadow = true; g.add(o);
}
type HungArgs = [top: number, long: number, w: (v: number) => number, d: (v: number) => number, folds: number, m: THREE.Material, x?: number, z?: number, tilt?: number];

// ---------- builders ----------
type Builder = (def: PropDef, g: THREE.Group) => Omit<BuiltProp, 'root'>;

const BOTTLE = new THREE.CylinderGeometry(0.036, 0.038, 0.11, 14), NECK = new THREE.CylinderGeometry(0.015, 0.022, 0.03, 12), CAP = new THREE.CylinderGeometry(0.02, 0.02, 0.022, 12), LABEL = new THREE.CylinderGeometry(0.0385, 0.0395, 0.05, 14, 1, true, -1.1, 2.2);

/** a medicine bottle standing on its base: tinted glass, a white cap, a pale label (its front on +z) */
export function bottle(color: number): THREE.Group {
  const g = new THREE.Group(), glass = new THREE.MeshStandardMaterial({ color, roughness: 0.15, emissive: color, emissiveIntensity: 0.18 });
  const part = (geo: THREE.BufferGeometry, mat: THREE.Material, y: number) => { const m = new THREE.Mesh(geo.clone(), mat); m.position.y = y; g.add(m); return m; };
  part(BOTTLE, glass, 0.055).castShadow = true;
  part(NECK, glass, 0.123);
  part(CAP, M.paint(0xd8d4c8), 0.147);
  part(LABEL, M.paint(0xd8ceb0), 0.055);
  return g;
}

/** rows of books `w` wide on `rows` boards, `h` high in all, their backs to +z: one mesh, however many books */
export function bookRows(w: number, h: number, d: number, rows: number, seed: number): THREE.Mesh {
  const r = rng(seed), gap = h / rows, parts: THREE.BufferGeometry[] = [], c = new THREE.Color();
  const add = (bw: number, bh: number, bd: number, x: number, y: number, z: number, color: number, tilt = 0) => {
    const b = new THREE.BoxGeometry(bw, bh, bd).rotateZ(tilt).translate(x, y + bh / 2, z), n = b.attributes.position.count;
    c.set(color);
    b.setAttribute('color', new THREE.BufferAttribute(new Float32Array(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat()), 3));
    parts.push(b);
  };
  add(w, h, 0.04, 0, 0, -d / 2 + 0.02, 0x2a1c16);
  for (let k = 0; k <= rows; k++) add(w, 0.05, d, 0, Math.min(h - 0.05, k * gap), 0, 0x5a4130);
  for (let k = 0; k < rows; k++) for (let x = -w / 2 + 0.03; x < w / 2 - 0.14;) {
    const t = 0.05 + r() * 0.07;
    if (r() > 0.07) add(t, gap * (0.58 + r() * 0.27), d * 0.7, x + t / 2, k * gap + 0.05, d * (0.05 + r() * 0.08), BOOKS[Math.floor(r() * BOOKS.length)], r() < 0.08 ? 0.14 : 0);
    x += t + 0.008;
  }
  const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true, emissive: 0x2a1606, emissiveIntensity: 0.6 }));
  parts.forEach(b => b.dispose());
  m.receiveShadow = true;
  return m;
}
const BOOKS = [0x6a2c2a, 0x34504a, 0x6a5630, 0x34426a, 0x7a4228, 0x9a8450, 0x5a344c, 0xb8a888];

const builders: Record<string, Builder> = {
  /** the diorama base: a thick slab with a wet top and earth layers on the sides */
  slab(def, g) {
    const [w, d, t = 2.2] = def.size ?? [24, 24];
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), M.wetGround);
    top.position.y = -0.15; top.receiveShadow = true;
    const curb = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.5, d + 0.1), M.concreteDark);
    curb.position.y = -0.55;
    const soil = new THREE.Mesh(new THREE.BoxGeometry(w - 0.05, t * 0.45, d - 0.05), M.soil);
    soil.position.y = -0.8 - (t * 0.45) / 2;
    const rock = new THREE.Mesh(new THREE.BoxGeometry(w - 0.2, t * 0.4, d - 0.2), M.rock);
    rock.position.y = -0.8 - t * 0.45 - (t * 0.4) / 2;
    g.add(top, curb, soil, rock);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a strip of wet asphalt with faded lane marks; size [length, width] along x before rotation */
  road(def, g) {
    const [len, wid] = def.size ?? [24, 6];
    const road = new THREE.Mesh(new THREE.PlaneGeometry(len, wid), M.asphalt);
    road.rotation.x = -Math.PI / 2; road.position.y = 0.012; road.receiveShadow = true;
    g.add(road);
    const dash = M.paint(0x8a8494);
    for (let x = -len / 2 + 1; x < len / 2 - 1; x += 3) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.12), dash);
      m.rotation.x = -Math.PI / 2; m.position.set(x + 0.7, 0.014, 0); m.receiveShadow = true;
      g.add(m);
    }
    return { colliders: [], anchors: [], occluder: false };
  },

  /** tram or rail tracks; size [length] along x */
  tracks(def, g) {
    const [len, gauge = 1.44] = def.size ?? [24];
    for (const z of [-gauge / 2, gauge / 2]) {
      const rail = box(len, 0.08, 0.08, M.metal, 0, 0, z);
      rail.castShadow = false;
      g.add(rail);
    }
    const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.22, 0.05, gauge + 0.6), M.wood, Math.floor(len / 0.8));
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < sleepers.count; i++) sleepers.setMatrixAt(i, m4.makeTranslation(-len / 2 + 0.4 + i * 0.8, 0.02, 0));
    sleepers.receiveShadow = true;
    g.add(sleepers);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a concrete housing block ("blok") with lit windows; size [width, depth, height] */
  block(def, g) {
    const [w, d, h] = def.size ?? [6, 5, 12];
    const seed = def.seed ?? Math.round(w * 13 + d * 7 + h * 3 + def.at[0] * 31 + def.at[1] * 17);
    const floorH = 2.6, colW = 1.6;
    const floors = Math.max(1, Math.round(h / floorH));
    const facade = (cols: number, s: number) => {
      const { map, emissive } = windowsTexture(cols, floors, s);
      return new THREE.MeshStandardMaterial({ map, emissiveMap: emissive, emissive: 0xffffff, emissiveIntensity: 1.4, roughness: 0.8, flatShading: true });
    };
    const fx = facade(Math.max(1, Math.round(w / colW)), seed), fz = facade(Math.max(1, Math.round(d / colW)), seed + 1);
    const fx2 = facade(Math.max(1, Math.round(w / colW)), seed + 2), fz2 = facade(Math.max(1, Math.round(d / colW)), seed + 3);
    const body = box(w, h, d, [fz, fz2, M.concreteDark, M.concreteDark, fx, fx2]);
    g.add(body);
    // roof clutter: a parapet, a lift housing, an antenna
    const r = rng(seed);
    g.add(box(w + 0.2, 0.35, d + 0.2, M.concreteDark, 0, h, 0));
    g.add(box(Math.min(2.2, w * 0.35), 1.4, Math.min(1.8, d * 0.35), M.concrete, (r() - 0.5) * w * 0.4, h + 0.35, (r() - 0.5) * d * 0.4));
    const ant = box(0.06, 2.4, 0.06, M.darkMetal, w * 0.3, h + 0.35, -d * 0.25);
    g.add(ant);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 4), M.glow(0xff2040, 3));
    tip.position.set(w * 0.3, h + 2.8, -d * 0.25);
    g.add(tip);
    const blink = r() * 6;
    return {
      colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)],
      anchors: [],
      occluder: def.occlude !== false,
      update: t => { tip.visible = Math.sin(t * 2 + blink) > -0.2; },
    };
  },

  /** a plain wall or pillar; size [width, depth, height] */
  wall(def, g) {
    const [w, d, h] = def.size ?? [4, 0.4, 3];
    const mat = def.color ? M.paint(new THREE.Color(def.color).getHex()) : M.concrete;
    g.add(box(w, h, d, mat));
    return { colliders: def.solid === false ? [] : [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), cut: h < 1 }], anchors: [], occluder: def.occlude !== false && h > 1.6 };
  },

  /** the neon kiosk: a checkpoint. Front faces +z before rotation */
  kiosk(def, g) {
    const [w, d, h] = def.size ?? [2.4, 1.8, 2.5];
    const glow = neonColor(def.glow, 'amber');
    g.add(box(w, h, d, M.paint(0x3a3047)));
    g.add(box(w + 0.5, 0.12, d + 0.7, M.darkMetal, 0, h, 0.2));
    // the lit counter window
    const win = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, h * 0.42), M.glow(0xffc070, 1.6));
    win.position.set(0, h * 0.48, d / 2 + 0.01);
    g.add(win);
    // shelves of goods behind the glass
    for (let i = 0; i < 5; i++) {
      const it = box(0.18, 0.22 + (i % 2) * 0.1, 0.05, M.paint([0x6a2b3a, 0x2b4a6a, 0x6a5a2b][i % 3]), -w * 0.32 + i * w * 0.16, h * 0.32, d / 2 + 0.03);
      it.castShadow = false;
      g.add(it);
    }
    g.add(box(w * 0.86, 0.08, 0.35, M.darkMetal, 0, h * 0.26, d / 2 + 0.17));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 0.42), new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? tr('KIOSK')), glow, { border: true }), toneMapped: false }));
    sign.position.set(0, h + 0.36, d / 2 + 0.36);
    g.add(sign);
    const light = { pos: local(def, 0, 1.6, d / 2 + 1.0), color: 0xffb060, intensity: 9, distance: 7 };
    if (def.dark) {
      const warm = win.material.color.clone();
      win.material.color.setRGB(0.035, 0.035, 0.05); sign.material.color.setScalar(0.12); light.intensity = 0;
      g.userData.mended = () => { win.material.color.copy(warm); sign.material.color.setScalar(1); light.intensity = 9; };
    }
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)],
      anchors: [light],
      occluder: false,
    };
  },

  /** an old two-tone tram; length along x */
  tram(def, g) {
    const [len, wid, h] = def.size ?? [9, 2.3, 2.9];
    const cream = M.paint(0xe2d3b4), red = M.paint(0xa8232e);
    g.add(box(len, h * 0.42, wid, red, 0, 0.35, 0));
    g.add(box(len, h * 0.12, wid, cream, 0, 0.35 + h * 0.42 + h * 0.3, 0));
    g.add(box(len - 0.2, 0.18, wid - 0.2, M.concreteDark, 0, 0.35 + h * 0.84, 0));
    // window band
    const band = new THREE.Mesh(new THREE.BoxGeometry(len - 0.1, h * 0.3, wid + 0.02), [
      M.glow(0xffd9a0, 1.3), M.glow(0xffd9a0, 1.3), cream, cream, M.glow(0xffcf8a, 1.1), M.glow(0xffcf8a, 1.1),
    ]);
    band.position.set(0, 0.35 + h * 0.42 + h * 0.15, 0);
    g.add(band);
    // pillars between windows
    for (let x = -len / 2 + 0.6; x <= len / 2 - 0.5; x += 1.15) {
      for (const z of [-wid / 2 - 0.02, wid / 2 + 0.02]) {
        const p = box(0.14, h * 0.3, 0.04, cream, x, 0.35 + h * 0.42, z);
        p.castShadow = false;
        g.add(p);
      }
    }
    // bogies and pantograph
    for (const x of [-len * 0.32, len * 0.32]) g.add(box(1.8, 0.35, wid * 0.8, M.darkMetal, x, 0, 0));
    const panto = new THREE.Group();
    panto.position.set(0, 0.35 + h * 0.84 + 0.18, 0);
    const a1 = box(0.05, 1.1, 0.05, M.darkMetal); a1.rotation.z = 0.6; panto.add(a1);
    const a2 = box(0.05, 1.1, 0.05, M.darkMetal, 0.5, 0.5); a2.rotation.z = -0.6; panto.add(a2);
    panto.add(box(1.2, 0.04, 0.5, M.darkMetal, 0.2, 0.95));
    g.add(panto);
    // a folding door at each end of both sides
    for (const x of [-len / 2 + 1.15, len / 2 - 1.15]) for (const z of [-1, 1]) {
      const d = box(0.92, h * 0.68, 0.05, M.darkMetal, x, 0.42, z * (wid / 2 + 0.02));
      d.castShadow = false;
      g.add(d);
      for (const s of [-1, 1]) { const w = box(0.34, h * 0.5, 0.02, M.glow(0xffcf8a, 1.1), x + s * 0.21, 0.72, z * (wid / 2 + 0.05)); w.castShadow = false; g.add(w); }
    }
    // it runs both ways: headlights and the route sign at either end
    const sign = new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? tr('CENTRUM')), 0xffb347), toneMapped: false });
    for (const s of [-1, 1]) {
      for (const z of [-0.7, 0.7]) {
        const l = new THREE.Mesh(new THREE.CircleGeometry(0.13, 8), M.glow(0xfff2d0, 3));
        l.position.set(s * (len / 2 + 0.01), 0.75, z); l.rotation.y = (s * Math.PI) / 2;
        g.add(l);
      }
      const route = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.3), sign);
      route.position.set(s * (len / 2 + 0.01), 0.35 + h * 0.8, 0); route.rotation.y = (s * Math.PI) / 2;
      g.add(route);
    }
    const lights = [{ pos: local(def, len / 2 + 1.5, 1, 0), color: 0xfff0d0, intensity: 6, distance: 8 }, { pos: local(def, 0, 2.2, wid / 2 + 1.2), color: 0xffcf8a, intensity: 3, distance: 5 }];
    g.userData.lights = lights;
    g.userData.faded = 0.07;
    return {
      colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], len, wid, def.rot ?? 0)],
      anchors: lights,
      occluder: def.occlude !== false,
    };
  },

  /** a street lamp; arm points +x before rotation */
  lamp(def, g) {
    const h = def.size?.[0] ?? 4.6;
    g.add(box(0.12, h, 0.12, M.darkMetal));
    g.add(box(1.1, 0.08, 0.1, M.darkMetal, 0.5, h - 0.1, 0));
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.25, 6, 1, true), M.darkMetal);
    head.position.set(1.0, h - 0.18, 0); g.add(head);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), M.glow(neonColor(def.glow, 'amber'), 3));
    bulb.position.set(1.0, h - 0.27, 0); g.add(bulb);
    return {
      colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], 0.3, 0.3, 0)],
      anchors: [{ pos: local(def, 1.0, h - 0.6, 0), color: neonColor(def.glow, 'amber'), intensity: 7, distance: 9 }],
      occluder: false,
    };
  },

  /** an old-style lantern on an iron post, for the Old Town */
  lantern(def, g) {
    const color = neonColor(def.glow, 'amber'), glass = M.glow(color, 1.5);
    glass.transparent = true; glass.opacity = 0.55;
    thing(g, 'lantern', [1.08, 1.08, 1.08], c => c.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh && /glass/.test((m.material as THREE.Material).name)) { m.material = glass; m.castShadow = false; } }));
    const flame = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), M.glow(color, 3.2));
    flame.scale.y = 1.4; flame.position.y = 3.55;
    g.add(flame);
    return {
      colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], 0.3, 0.3, 0)],
      anchors: [{ pos: local(def, 0, 3.3, 0), color, intensity: 7, distance: 9 }],
      occluder: false,
    };
  },

  /** a neon sign board; size [width, height]; faces +z before rotation; `at` y lifts it up a wall */
  neon(def, g) {
    const [w, h] = def.size ?? [3, 0.8];
    const color = neonColor(def.glow, 'magenta');
    const mat = new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? ''), color, { width: Math.round(256 * (w / h)), height: 256 }), toneMapped: false, transparent: false });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    sign.position.y = h / 2;
    g.add(sign);
    const back = box(w + 0.1, h + 0.1, 0.06, M.darkMetal, 0, -0.05, -0.05);
    back.castShadow = false;
    g.add(back);
    const seed = def.seed ?? 0;
    const flicker = rng(seed + 99);
    let off = 0;
    return {
      colliders: [],
      anchors: [{ pos: local(def, 0, h / 2, 1.1), color, intensity: 5, distance: 7 }],
      occluder: false,
      update: (_t, dt) => {
        // an occasional stutter, like a failing tube
        if (off > 0) { off -= dt; mat.color.setScalar(0.25); return; }
        mat.color.setScalar(1);
        if (flicker() < dt * 0.08) off = 0.05 + flicker() * 0.18;
      },
    };
  },

  /** a notice screen on a post or a wall; size [width, height] */
  screen(def, g) {
    const [w, h] = def.size ?? [2.4, 1.35];
    // a city notice board; its default lines are the quiet hours (nobody in the city wonders why)
    const lines = (def.lines ?? ['CISZA NOCNA', 'PROSIMY NIE ROZMAWIAĆ', 'DZIĘKUJEMY'].map(tr)).map(l => say(def, l));
    const { tex, draw } = propagandaScreen(lines, def.script === 'pl');
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
    const lift = def.at[2] === undefined ? 2.2 : 0;
    panel.position.y = lift + h / 2;
    g.add(panel);
    g.add(box(w + 0.16, h + 0.16, 0.1, M.darkMetal, 0, lift - 0.08, -0.07));
    if (lift) g.add(box(0.12, lift, 0.12, M.darkMetal, 0, 0, -0.1));
    let i = 0, next = 3, glitch = 0;
    return {
      colliders: lift && def.solid !== false ? [rotatedBox(def.at[0], def.at[1], 0.3, 0.3, 0)] : [],
      anchors: [{ pos: local(def, 0, lift + h / 2, 1.2), color: 0x3ef0ff, intensity: def.light ?? 4, distance: 6 }],
      occluder: false,
      update: (t, dt) => {
        if (glitch > 0) { glitch -= dt; draw(i, 1); if (glitch <= 0) draw(i); return; }
        if (t > next) { i++; next = t + 3.2; glitch = 0.25; }
      },
    };
  },

  /** the Palace of Culture as a huge dark stepped spire with cyan edges and two sweeping beams; size [scale] */
  spire(def, g) {
    const s = def.size?.[0] ?? 1;
    const edge = new THREE.LineBasicMaterial({ color: new THREE.Color(0x3ef0ff).multiplyScalar(1.6), transparent: true, opacity: 0.85 });
    const dark = flat(0x2a2338, { roughness: 0.9 });
    const tiers: [number, number][] = [[14, 6], [11, 6], [8.5, 7], [6.5, 6], [5, 6], [3.6, 5], [2.4, 4]];
    let y = 0;
    for (const [w, h] of tiers) {
      const geo = new THREE.BoxGeometry(w * s, h * s, w * s);
      const m = new THREE.Mesh(geo, dark);
      m.position.y = y + (h * s) / 2;
      m.castShadow = true; m.receiveShadow = true;
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo), edge);
      lines.position.copy(m.position);
      g.add(m, lines);
      // side wings on the lowest tiers
      if (w > 10) for (const sx of [-1, 1]) {
        const wing = box(w * 0.35 * s, h * 0.7 * s, w * 0.6 * s, dark, sx * (w * 0.62) * s, y, 0);
        g.add(wing);
      }
      y += h * s;
    }
    const needle = new THREE.Mesh(new THREE.ConeGeometry(0.6 * s, 14 * s, 6), dark);
    needle.position.y = y + 7 * s;
    g.add(needle, new THREE.LineSegments(new THREE.EdgesGeometry(needle.geometry), edge).translateY(y + 7 * s));
    // a crown of cyan light and two beams sweeping the clouds
    const crown = new THREE.Mesh(new THREE.TorusGeometry(1.3 * s, 0.12 * s, 6, 16), M.glow(0x3ef0ff, 3));
    crown.rotation.x = Math.PI / 2; crown.position.y = y + 1 * s;
    g.add(crown);
    // beams fade out along their length (per-vertex alpha), so they dissolve into the sky instead of ending
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x3ef0ff, vertexColors: true, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beams = new THREE.Group();
    beams.position.y = y + 1 * s;
    for (const a of [-0.35, 0.35]) {
      const geo = new THREE.ConeGeometry(4 * s, 70 * s, 16, 6, true);
      geo.translate(0, -35 * s, 0);
      const pos = geo.attributes.position;
      const rgba = new Float32Array(pos.count * 4);
      for (let i = 0; i < pos.count; i++) {
        const a = 1 + pos.getY(i) / (70 * s); // 1 at the tip, 0 at the far end
        rgba.set([1, 1, 1, a * a], i * 4);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
      const cone = new THREE.Mesh(geo, beamMat);
      cone.rotation.z = Math.PI + a;
      beams.add(cone);
    }
    g.add(beams);
    const base = 14 * s;
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], base * 1.5, base, def.rot ?? 0)],
      anchors: [],
      occluder: false,
      update: t => { beams.rotation.y = t * 0.15; beams.children.forEach((b, i) => { b.rotation.z = Math.PI + (i ? 0.35 : -0.35) + Math.sin(t * 0.4 + i) * 0.12; }); },
    };
  },

  /** a long black banner, its word down the middle and a red bar at the hem; size [width, height], and as a third number the
   *  height of the pole it hangs from (without one it hangs on a wall). Faces +z */
  banner(def, g) {
    const [w, h, pole] = def.size ?? [1.5, 5], text = say(def, def.text ?? tr('CISZA'));
    const geo = new THREE.PlaneGeometry(w, h, 6, 24), top = pole ? pole - 0.15 : h;
    geo.translate(0, -h / 2, 0);
    const cloth = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: bannerTexture(text, w / h), roughness: 0.95, side: THREE.DoubleSide }));
    cloth.position.set(pole ? w / 2 + 0.05 : 0, top, pole ? 0 : 0.12);
    cloth.castShadow = cloth.receiveShadow = true;
    g.add(cloth);
    if (pole) g.add(box(0.1, pole, 0.1, M.darkMetal), box(w + 0.15, 0.06, 0.06, M.darkMetal, w / 2, top - 0.03, 0));
    else g.add(box(w + 0.2, 0.08, 0.08, M.darkMetal, 0, top - 0.04, 0.12));
    const p = geo.attributes.position, seed = def.at[0] * 1.7 + def.at[1];
    return {
      colliders: pole && def.at[2] === undefined ? [rotatedBox(def.at[0], def.at[1], 0.25, 0.25, 0)] : [], anchors: [], occluder: !!pole,
      update: t => {
        // heavy cloth: it barely moves, and most at the hem
        for (let i = 0; i < p.count; i++) { const k = -p.getY(i) / h; p.setZ(i, k * 0.13 * Math.sin(t * 0.9 + seed + k * 4 + p.getX(i) * 1.5)); }
        p.needsUpdate = true;
      },
    };
  },

  /** a searchlight high up whose beam wanders over the ground; `at` [x, z, height], size [half the width and half the depth of
   *  what it sweeps, and how far in front of it (+z) the middle of that is] */
  searchlight(def, g) {
    const [sx, sz, ahead] = def.size ?? [8, 5, 14], y = def.at[2] ?? 9, R = 1.9, seed = def.seed ?? 0, color = new THREE.Color(def.glow ?? '#cfe0ff');
    const add = (opacity: number) => new THREE.MeshBasicMaterial({ color, vertexColors: true, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    // both fade: the beam toward the ground, the pool of light toward its edge
    const fade = (geo: THREE.BufferGeometry, k: (i: number) => number) => {
      const n = geo.attributes.position.count, rgba = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) rgba.set([1, 1, 1, k(i)], i * 4);
      return geo.setAttribute('color', new THREE.BufferAttribute(rgba, 4));
    };
    const cone = new THREE.CylinderGeometry(0.16, R, 1, 28, 6, true).translate(0, -0.5, 0), cy = cone.attributes.position;
    const beam = new THREE.Mesh(fade(cone, i => 0.12 + 0.88 * (1 + cy.getY(i)) ** 2), add(0.075));
    const ring = new THREE.RingGeometry(0, R * 1.15, 40, 8).rotateX(-Math.PI / 2), rp = ring.attributes.position;
    const pool = new THREE.Mesh(fade(ring, i => 1 - THREE.MathUtils.smoothstep(Math.hypot(rp.getX(i), rp.getZ(i)) / (R * 1.15), 0.4, 1)), add(0.16));
    const lamp = new THREE.Group(), glass = new THREE.Mesh(new THREE.CircleGeometry(0.24, 24).rotateX(Math.PI / 2).translate(0, -0.36, 0), M.glow(color.getHex(), 3));
    lamp.add(new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 0.7, 18), M.darkMetal), glass);
    g.add(beam, pool, lamp);
    const to = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0);
    return {
      colliders: [], anchors: [], occluder: false,
      update: t => {
        to.set(sx * Math.sin(t * 0.19 + seed), 0.05 - y, ahead + sz * Math.sin(t * 0.31 + seed * 2.3));
        pool.position.copy(to);
        const far = to.length();
        beam.scale.set(1, far, 1);
        beam.quaternion.setFromUnitVectors(down, to.divideScalar(far));
        lamp.quaternion.copy(beam.quaternion);
      },
    };
  },

  /** a tram stop shelter: a checkpoint in the city. Faces +z */
  stop(def, g) {
    const [w, d, h] = def.size ?? [3.4, 1.4, 2.5];
    const glass = new THREE.MeshStandardMaterial({ color: 0x3ef0ff, transparent: true, opacity: 0.16, roughness: 0.05, metalness: 0.2 });
    g.add(box(w, h, 0.06, glass, 0, 0, -d / 2));
    g.add(box(0.08, h, d, M.darkMetal, -w / 2, 0, 0), box(0.08, h, d, M.darkMetal, w / 2, 0, 0));
    g.add(box(w + 0.4, 0.12, d + 0.5, M.darkMetal, 0, h, 0.1));
    // the same bench as everywhere in the city, its back to the glass
    const seat = new THREE.Group();
    seat.position.z = -d / 2 + 0.4;
    bench(seat, 1.8);
    g.add(seat);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, 0.34), new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? tr('PRZYSTANEK')), 0x3ef0ff, { border: true }), toneMapped: false }));
    sign.position.set(0, h + 0.32, d / 2 + 0.35);
    g.add(sign);
    return {
      colliders: [rotatedBox(def.at[0], def.at[1] - d / 2 + 0.05, w, 0.3, def.rot ?? 0)],
      anchors: [{ pos: local(def, 0, 2, 0.8), color: 0x3ef0ff, intensity: 6, distance: 7 }],
      occluder: false,
    };
  },

  /** a street bench, wooden planks on iron legs; size [length] */
  bench(def, g) {
    const [w] = def.size ?? [1.8];
    bench(g, w);
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, 0.55, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** a cleaner's bucket with a mop leaning in it */
  bucket(def, g) {
    const tin = new THREE.MeshStandardMaterial({ color: 0x6a7480, roughness: 0.4, metalness: 0.6, flatShading: true });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.3, 10, 1, true), tin);
    b.position.y = 0.15;
    (b.material as THREE.Material).side = THREE.DoubleSide;
    const water = new THREE.Mesh(new THREE.CircleGeometry(0.15, 10), new THREE.MeshStandardMaterial({ color: 0x2a3a40, roughness: 0.1 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.24;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.008, 4, 12, Math.PI), tin);
    handle.position.y = 0.3;
    const stick = box(0.035, 1.3, 0.035, M.wood, 0.05, 0.1, 0);
    stick.rotation.z = -0.32;
    stick.position.x = 0.12;
    const mop = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.06, 0.18, 8), new THREE.MeshStandardMaterial({ color: 0xbab3a2, roughness: 1 }));
    mop.position.set(-0.02, 0.14, 0);
    g.add(b, water, handle, stick, mop);
    return { colliders: [rotatedBox(def.at[0], def.at[1], 0.4, 0.4, 0)], anchors: [], occluder: false };
  },

  /** a police-style barrier with a red light; size [width] */
  barrier(def, g) {
    const [w] = def.size ?? [2.4];
    g.add(box(w, 0.9, 0.25, M.paint(0x2a2a33)));
    const stripe = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.18), M.glow(0xff4a5a, 1.4));
    stripe.position.set(0, 0.7, 0.13);
    g.add(stripe);
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, 0.35, def.rot ?? 0)], anchors: [], occluder: false };
  },

  // ---------- underground: Warszawa Centralna ----------

  /** polished terrazzo floor on a thick concrete base; size [width, depth] */
  floor(def, g) {
    const [w, d, t = 2.2] = def.size ?? [24, 20];
    const map = tileTexture(def.color ?? '#6d6a62', '#3a3833', def.seed ?? 5, 4, 0.05);
    map.repeat.set(w / 2.4, d / 2.4);
    const top = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), pooled(new THREE.MeshStandardMaterial({ map, roughness: 0.32, metalness: 0.15 })));
    top.position.y = -0.15; top.receiveShadow = true;
    const base = new THREE.Mesh(new THREE.BoxGeometry(w - 0.05, t, d - 0.05), M.rock);
    base.position.y = -0.3 - t / 2;
    g.add(top, base);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** the sunken track bed beside a platform; size [length, width, depth, how far off the middle the rails lie]; the platform edge is on the +z side */
  trackbed(def, g) {
    const [len, wid, depth = 1.1, off = 0] = def.size ?? [30, 6];
    const pit = box(len, 0.3, wid, M.rock, 0, -depth - 0.3, 0);
    pit.receiveShadow = true;
    g.add(pit);
    // ballast, rails and a third rail
    g.add(box(len, 0.08, 2.6, flat(0x2b2724), 0, -depth, off));
    for (const z of [-0.72, 0.72]) g.add(box(len, 0.1, 0.08, M.metal, 0, -depth + 0.08, off + z));
    g.add(box(len, 0.12, 0.14, M.darkMetal, 0, -depth + 0.06, off - 1.5));
    // the platform's edge: a tiled face down to the bed, the white coping and the tactile yellow strip
    const faceMap = tileTexture('#8d8a80', '#3a3833', 12, 8);
    faceMap.repeat.set(len / 2, depth / 2);
    g.add(box(len, depth, 0.2, new THREE.MeshStandardMaterial({ map: faceMap, roughness: 0.5 }), 0, -depth, wid / 2 - 0.1));
    g.add(box(len, 0.06, 0.4, flat(0xcfc9bb), 0, -0.05, wid / 2 + 0.2));
    g.add(box(len, 0.02, 0.32, flat(0xd8b21e, { roughness: 0.6 }), 0, 0.005, wid / 2 + 0.68));
    // the far wall face down into the pit
    g.add(box(len, depth, 0.2, M.concreteDark, 0, -depth, -wid / 2 + 0.1));
    return { colliders: [rotatedBox(def.at[0], def.at[1], len, wid, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** a tiled wall with a coloured band, the classic metro look; size [width(x), depth(z), height] */
  tilewall(def, g) {
    const [w, d, h] = def.size ?? [6, 0.4, 4];
    const map = tileTexture(def.color ?? '#c9c2ad', '#6e685c', def.seed ?? 3, 8, 0.07);
    map.repeat.set(Math.max(w, d) / 1.6, h / 1.6);
    g.add(box(w, h, d, new THREE.MeshStandardMaterial({ map, roughness: 0.45, metalness: 0.05 })));
    const band = neonColor(def.glow, '#245a4a');
    const lw = w + 0.02, ld = d + 0.02;
    g.add(box(lw, 0.32, ld, flat(band, { roughness: 0.4 }), 0, 1.25, 0));
    g.add(box(lw, 0.22, ld, M.concreteDark, 0, 0, 0));
    return { colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)], anchors: [], occluder: def.occlude !== false && h > 1.6 };
  },

  /** a square tiled column; size [width, height] */
  pillar(def, g) {
    const [w, h] = def.size ?? [0.8, 4.2];
    const map = tileTexture(def.color ?? '#b9b19a', '#5d584d', def.seed ?? 9, 6, 0.08);
    map.repeat.set(1, h / 0.8);
    g.add(box(w, h, w, new THREE.MeshStandardMaterial({ map, roughness: 0.45 })));
    g.add(box(w + 0.08, 0.3, w + 0.08, M.concreteDark));
    g.add(box(w + 0.2, 0.25, w + 0.2, M.concreteDark, 0, h - 0.25));
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, w, 0)], anchors: [], occluder: def.occlude !== false };
  },

  /** a hanging fluorescent fixture; size [length]; `at` y is its height (default 3.6); `seed` makes some flicker */
  tube(def, g) {
    const len = def.size?.[0] ?? 2.4;
    const hy = def.at[2] === undefined ? 3.6 : 0;
    const color = neonColor(def.glow, '#dfeeff');
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(len, 0.07, 0.12), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.25) }));
    lamp.position.y = hy;
    g.add(lamp, box(len + 0.1, 0.06, 0.2, M.darkMetal, 0, hy + 0.05, 0));
    for (const x of [-len / 3, len / 3]) { const wire = box(0.015, 1.4, 0.015, M.darkMetal, x, hy + 0.1, 0); wire.castShadow = false; g.add(wire); }
    const flick = def.seed ? rng(def.seed) : null;
    let off = 0;
    const mat = lamp.material as THREE.MeshBasicMaterial;
    return {
      colliders: [],
      anchors: [{ pos: local(def, 0, hy - 0.4, 0), color, intensity: 5, distance: 8 }],
      occluder: false,
      update: flick ? (_t, dt) => {
        if (off > 0) { off -= dt; mat.color.setScalar(0.15); return; }
        mat.color.set(color).multiplyScalar(1.25);
        if (flick() < dt * 0.5) off = 0.04 + flick() * 0.25;
      } : undefined,
    };
  },

  /** a tunnel mouth: a dark arch in a wall; size [width, height]; faces +x before rotation */
  portal(def, g) {
    const [w, h] = def.size ?? [5, 3.6];
    const frame = flat(0x34302c);
    g.add(box(0.5, h, w + 1.4, frame, 0, -1.1, 0));
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.6, h - 0.6), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    hole.rotation.y = Math.PI / 2; hole.position.set(0.26, -1.1 + (h - 0.6) / 2, 0);
    g.add(hole);
    // two faint red signal lamps deep in the dark
    for (const z of [-0.5, 0.5]) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), M.glow(0xff2a20, 3)); l.position.set(0.3, 0.6, z); g.add(l); }
    return { colliders: [], anchors: [{ pos: local(def, 1, 0.4, 0), color: 0xff3020, intensity: 1.2, distance: 4 }], occluder: false };
  },

  /** a metro carriage standing at the platform, its doors on +z (`color` tints its steel); size [length, width] of what blocks the way */
  train(def, g) {
    const [len, wid] = def.size ?? [22.5, 3.1];
    g.userData.carriage = new Carriage(g, def.color ?? '#ffffff');
    const lights = [-1, 1].map(s => ({ pos: local(def, (s * len) / 4, 1.6, wid / 2 + 1), color: 0xdfe9ff, intensity: 1.4, distance: 6 }));
    g.userData.lights = lights;
    return {
      colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], len, wid, def.rot ?? 0)],
      anchors: lights,
      occluder: false,
    };
  },

  /** stairs climbing toward +x out of the station, with side walls and the cold street light at the top; size [run, width, rise] */
  stairs(def, g) {
    const [run, wid, rise] = def.size ?? [5, 2.6, 3];
    const n = Math.round(rise / 0.2);
    const stepMat = flat(0x77736a), nose = flat(0xb59a3a);
    for (let i = 0; i < n; i++) {
      const sy = (i + 1) * (rise / n), sx = -run / 2 + (i + 0.5) * (run / n);
      g.add(box(run / n + 0.01, sy, wid, stepMat, sx, 0, 0));
      g.add(box(0.06, 0.02, wid, nose, sx - run / n / 2 + 0.03, sy, 0));
    }
    const map = tileTexture('#c9c2ad', '#6e685c', 21, 8);
    map.repeat.set(run / 1.6, (rise + 1.6) / 1.6);
    const wallMat = new THREE.MeshStandardMaterial({ map, roughness: 0.45 });
    for (const z of [-wid / 2 - 0.15, wid / 2 + 0.15]) g.add(box(run, rise + 1.2, 0.3, wallMat, 0, 0, z));
    g.add(box(0.06, 0.06, wid - 0.4, M.metal, 0, rise + 0.9, 0));
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(wid, 2.4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x9fb4d8).multiplyScalar(1.6), transparent: true, opacity: 0.7, depthWrite: false }));
    glow.rotation.y = -Math.PI / 2; glow.position.set(run / 2 + 0.05, rise + 1.2, 0);
    g.add(glow);
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], run, wid + 0.6, def.rot ?? 0)],
      anchors: [{ pos: local(def, run / 2 - 0.5, rise + 1, 0), color: 0xa8bce0, intensity: 5, distance: 8 }],
      occluder: false,
    };
  },

  /** a metro entrance in the pavement: railings around a dark stairwell and an "M" sign; size [length(x), width(z)]; the way down opens to -x */
  entrance(def, g) {
    const [len, wid] = def.size ?? [4, 2.4];
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(len, wid), new THREE.MeshBasicMaterial({ color: 0x020203 }));
    hole.rotation.x = -Math.PI / 2; hole.position.y = 0.02;
    g.add(hole);
    // the first steps going down, catching a little light
    for (let i = 0; i < 4; i++) g.add(box(0.35, 0.02, wid - 0.2, flat(0x3c3a36), -len / 2 + 0.2 + i * 0.4, 0.015 - i * 0.004, 0));
    const rail = M.darkMetal;
    for (const z of [-wid / 2, wid / 2]) g.add(box(len, 0.06, 0.06, rail, 0, 1.0, z), box(len, 0.5, 0.12, flat(0x4a4642), 0, 0, z));
    g.add(box(0.12, 0.5, wid, flat(0x4a4642), len / 2, 0, 0), box(0.06, 0.06, wid, rail, len / 2, 1.0, 0));
    for (const x of [-len / 2, 0, len / 2]) for (const z of [-wid / 2, wid / 2]) g.add(box(0.05, 1.0, 0.05, rail, x, 0, z));
    // the sign on a post
    g.add(box(0.1, 2.8, 0.1, rail, len / 2 + 0.3, 0, wid / 2 + 0.2));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? tr('METRO')), 0xd23a2a, { width: 256, height: 256 }), toneMapped: false }));
    sign.position.set(len / 2 + 0.3, 3.1, wid / 2 + 0.26);
    g.add(sign);
    return {
      colliders: [rotatedBox(def.at[0] + 0.2, def.at[1] - wid / 2, len + 0.4, 0.2, def.rot ?? 0), rotatedBox(def.at[0] + 0.2, def.at[1] + wid / 2, len + 0.4, 0.2, def.rot ?? 0), rotatedBox(def.at[0] + len / 2, def.at[1], 0.2, wid, def.rot ?? 0)],
      anchors: [{ pos: local(def, len / 2 + 0.3, 2.6, wid / 2 + 0.8), color: 0xff4a3a, intensity: 2.5, distance: 5 }],
      occluder: false,
    };
  },

  /** boards nailed across a gap; size [width, height]; spans x */
  planks(def, g) {
    const [w, h] = def.size ?? [1.4, 2];
    g.add(box(0.12, h, 0.12, M.woodDark, -w / 2, 0, 0), box(0.12, h, 0.12, M.woodDark, w / 2, 0, 0));
    const n = Math.max(3, Math.round(h / 0.45));
    for (let i = 0; i < n; i++) {
      const b = box(w + 0.2, 0.2, 0.05, i % 2 ? M.wood : M.woodDark, 0, 0.15 + (i * (h - 0.4)) / (n - 1), 0.07);
      b.rotation.z = ((i * 37) % 7 - 3) * 0.035;
      g.add(b);
    }
    return { colliders: [rotatedBox(def.at[0], def.at[1], w + 0.2, 0.4, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** a striped boom barrier that lifts when opened; size [width]; the arm spans x */
  gate(def, g) {
    const [w] = def.size ?? [3];
    g.add(box(0.3, 1.1, 0.3, M.paint(0x2a2a33), -w / 2 - 0.15, 0, 0));
    const arm = new THREE.Group();
    arm.position.set(-w / 2, 0.95, 0);
    const stripes = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, 0.12), M.paint(0xd8d0c0));
    stripes.position.x = w / 2; stripes.castShadow = true;
    arm.add(stripes);
    for (let x = 0.25; x < w; x += 0.6) {
      const red = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.13, 0.13), M.paint(0xb3202e));
      red.position.x = x; arm.add(red);
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), M.glow(0xff2a40, 3));
    lamp.position.set(-w / 2 - 0.15, 1.2, 0);
    g.add(arm, lamp);
    g.userData.arm = arm;
    g.userData.lamp = lamp;
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w + 0.3, 0.5, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** a folding steel grille across a doorway or the foot of the stairs; size [width, height]; spans x.
   *  As a gate (with `requires`) it folds away to the left when it opens. */
  grille(def, g) {
    const [w, h = 2.6] = def.size ?? [2.4];
    const steel = M.darkMetal;
    for (const x of [-w / 2 - 0.08, w / 2 + 0.08]) g.add(box(0.14, h + 0.1, 0.18, steel, x, 0, 0));
    g.add(box(w + 0.3, 0.1, 0.18, steel, 0, h, 0));
    const fold = new THREE.Group();
    fold.position.x = -w / 2;
    const n = Math.round(w / 0.16);
    for (let i = 0; i <= n; i++) {
      const bar = box(0.03, h - 0.1, 0.03, M.metal, (i / n) * w, 0.05, 0);
      bar.castShadow = false;
      fold.add(bar);
      // the scissor lattice: short diagonals between bars
      if (i < n) for (let y = 0.4; y < h - 0.2; y += 0.55) {
        const d = box(0.02, 0.3, 0.02, M.metal, (i + 0.5) / n * w, y, 0);
        d.rotation.z = i % 2 ? 0.5 : -0.5; d.castShadow = false;
        fold.add(d);
      }
    }
    const lock = box(0.12, 0.16, 0.1, flat(0x6a5a2a, { metalness: 0.6 }), w, 1.05, 0.08);
    fold.add(lock);
    g.add(fold);
    g.userData.fold = fold;
    return { colliders: [rotatedBox(def.at[0], def.at[1], w + 0.3, 0.3, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** dark water far below the embankment; size [width, depth]; `at` y is the water level (default -2.4) */
  water(def, g) {
    const [w, d] = def.size ?? [20, 26];
    const y = def.at[2] === undefined ? -2.4 : 0;
    const mat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, roughness: 0.12, metalness: 0.55 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(w, d, 1, 1), mat);
    water.rotation.x = -Math.PI / 2; water.position.y = y;
    g.add(water);
    // a few long glints of distant lamps on the surface, drifting
    const glintMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xc9b48a).multiplyScalar(0.7), transparent: true, opacity: 0.25, depthWrite: false });
    const r = rng(def.seed ?? 17);
    const glints: THREE.Mesh[] = [];
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9 + r() * 2.2, 0.05), glintMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set((r() - 0.5) * w, y + 0.01, (r() - 0.5) * d);
      m.userData.v = 0.15 + r() * 0.25;
      g.add(m); glints.push(m);
    }
    return {
      colliders: [], anchors: [], occluder: false,
      update: (_t, dt) => { for (const m of glints) { m.position.z += m.userData.v * dt; if (m.position.z > d / 2) m.position.z -= d; } },
    };
  },

  /** a river bridge carrying a road and tram tracks; size [length(x), width(z)]; deck at ground level, piers to the water */
  bridge(def, g) {
    const [len, wid] = def.size ?? [20, 8];
    const deck = new THREE.Mesh(new THREE.BoxGeometry(len, 0.7, wid), M.concreteDark);
    deck.position.y = -0.35; deck.receiveShadow = true;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(len, wid - 1.6), M.asphalt);
    road.rotation.x = -Math.PI / 2; road.position.y = 0.012; road.receiveShadow = true;
    g.add(deck, road);
    // pavements on both sides
    for (const z of [-wid / 2 + 0.4, wid / 2 - 0.4]) g.add(box(len, 0.1, 0.8, M.concrete, 0, 0, z));
    // steel girders along the sides, riveted panels
    for (const z of [-wid / 2 - 0.15, wid / 2 + 0.15]) {
      g.add(box(len, 1.4, 0.3, flat(0x2b2f38, { metalness: 0.5, roughness: 0.6 }), 0, -1.6, z));
      for (let x = -len / 2 + 1; x < len / 2; x += 2) { const s = box(0.08, 1.3, 0.34, M.darkMetal, x, -1.55, z); s.castShadow = false; g.add(s); }
    }
    // piers
    for (let x = -len / 2 + len / 6; x < len / 2; x += len / 3) g.add(box(2, 6, wid - 1, flat(0x2a2730), x, -6.9, 0));
    return {
      colliders: [rotatedBox(def.at[0], def.at[1] - wid / 2 - 0.1, len, 0.3, def.rot ?? 0), rotatedBox(def.at[0], def.at[1] + wid / 2 + 0.1, len, 0.3, def.rot ?? 0)],
      anchors: [], occluder: false,
    };
  },

  /** an iron balustrade; size [length]; runs along x */
  railing(def, g) {
    const len = def.size?.[0] ?? 6;
    const iron = M.darkMetal;
    g.add(box(len, 0.06, 0.08, iron, 0, 1.05, 0), box(len, 0.05, 0.06, iron, 0, 0.12, 0), box(len, 0.22, 0.3, M.concreteDark, 0, 0, 0));
    const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.95, 0.035), iron, Math.max(1, Math.floor(len / 0.22)));
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < posts.count; i++) posts.setMatrixAt(i, m4.makeTranslation(-len / 2 + 0.11 + i * 0.22, 0.6, 0));
    g.add(posts);
    return { colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], len, 0.35, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** the giant on the far bank (see colossus.ts). size [height]; `pulse`: how clearly its light beats like a heart */
  colossus(def, g) {
    const giant = new Colossus(g, def.size?.[0] ?? 40, def.color ?? '#1d1b22', def.pulse ?? 0);
    g.userData.colossus = giant;
    return { colliders: [], anchors: [], occluder: false, update: t => giant.update(t) };
  },

  /** the society's chalk on a wall or a pillar, in Polish: clues, a password, the swan. size [width, height];
   *  faces +z before rotation; `at` y is the bottom edge's height (default 0.9) */
  chalk(def, g) {
    const [w, h] = def.size ?? [1.4, 0.8];
    const lift = def.at[2] === undefined ? 0.9 : 0;
    const map = chalkText(def.lines ?? (def.text ? [def.text] : []), { width: Math.round(256 * w), height: Math.round(256 * h), swan: def.mark === 'swan', seed: def.seed });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: new THREE.Color(0.85, 0.83, 0.78) }));
    m.position.set(0, lift + h / 2, 0.01);
    g.add(m);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a bazaar stall: a table of produce crates under a striped awning, lit by one bare bulb. size [width, depth]; faces +z */
  stall(def, g) {
    const [w, d] = def.size ?? [2.6, 1.4];
    const stripe = new THREE.Color(def.color ?? '#a8323a').getHex();
    // table and legs
    g.add(box(w, 0.06, d, M.wood, 0, 0.85, 0));
    for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) g.add(box(0.06, 0.85, 0.06, M.darkMetal, x, 0, z));
    // poles and a striped awning sloping toward the front
    for (const x of [-w / 2, w / 2]) g.add(box(0.06, 2.3, 0.06, M.darkMetal, x, 0, -d / 2), box(0.06, 2.0, 0.06, M.darkMetal, x, 0, d / 2 + 0.2));
    const n = Math.max(3, Math.round(w / 0.4));
    for (let i = 0; i < n; i++) {
      const strip = box(w / n, 0.04, d + 0.5, M.paint(i % 2 ? 0xd8cfbc : stripe), -w / 2 + (i + 0.5) * (w / n), 2.12, 0.1);
      strip.rotation.x = 0.22;
      g.add(strip);
    }
    // produce: crates with heaps of apples, potatoes, cabbages
    const r = rng(def.seed ?? 5);
    const colors = [0x9a2a24, 0x8a6a3a, 0x4a6a2a, 0xc08a2a, 0x6a2a4a];
    const fruit = new THREE.SphereGeometry(0.06, 8, 6), at = new THREE.Matrix4();
    for (let i = 0; i < Math.max(2, Math.floor(w / 0.6)); i++) {
      const x = -w / 2 + 0.35 + i * 0.6;
      g.add(box(0.5, 0.14, d * 0.7, M.woodDark, x, 0.91, -0.05));
      const mat = M.paint(colors[Math.floor(r() * colors.length)]);
      const heap = new THREE.InstancedMesh(fruit, mat, 14);
      for (let k = 0; k < 14; k++) heap.setMatrixAt(k, at.makeTranslation(x + (r() - 0.5) * 0.38, 1.08 + r() * 0.06, -0.05 + (r() - 0.5) * d * 0.55));
      heap.castShadow = true;
      g.add(heap);
    }
    // a price card and the bulb
    const card = box(0.22, 0.14, 0.01, M.paint(0xe8e0cc), w / 2 - 0.3, 1.05, d / 2 + 0.01);
    g.add(card);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), M.glow(0xffc070, 3));
    bulb.position.set(0, 1.85, 0.1);
    g.add(bulb);
    const flick = r() * 10;
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)],
      anchors: [{ pos: local(def, 0, 1.7, 0.6), color: 0xffb060, intensity: 6, distance: 5 }],
      occluder: false,
      update: t => { bulb.visible = Math.sin(t * 23 + flick) > -0.97; },
    };
  },

  /** an old army tent: canvas on a frame, its front (+z) tied open, a lamp hanging inside, planks on the ground, guy ropes.
   *  size [width, depth, ridge height]; `text` (words by line) is painted on the roof's +x side, which the camera sees */
  tent(def, g) {
    const [w, d, top] = def.size ?? [6.4, 3, 3.5], hw = w / 2, hd = d / 2, eave = top * 0.6;
    const r = rng(def.seed ?? 4), base = new THREE.Color(def.color ?? '#6b6a48');
    // weathered canvas: stains running down, seams, a patch
    const canvas = (lines: string[]) => {
      const c = document.createElement('canvas'), x = c.getContext('2d')!;
      c.width = c.height = 512;
      x.fillStyle = `#${base.getHexString()}`; x.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 70; i++) {
        const px = r() * 512, py = r() * 512, long = 60 + r() * 220, grad = x.createLinearGradient(0, py, 0, py + long);
        grad.addColorStop(0, `rgba(${r() < 0.6 ? '20,20,12' : '170,165,120'},${0.05 + r() * 0.1})`); grad.addColorStop(1, 'rgba(0,0,0,0)');
        x.fillStyle = grad; x.fillRect(px, py, 4 + r() * 34, long);
      }
      x.fillStyle = 'rgba(15,15,8,.4)';
      for (const sx of [170, 341]) x.fillRect(sx, 0, 3, 512);
      if (lines.length) {
        x.fillStyle = '#e6dcbc'; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = '700 150px Oswald, sans-serif';
        lines.forEach((l, i) => x.fillText(l, 256, 256 + (i - (lines.length - 1) / 2) * 175, 440));
        // the paint has worn off in places
        x.fillStyle = `#${base.getHexString()}`;
        for (let i = 0; i < 260; i++) x.fillRect(r() * 512, r() * 512, 1 + r() * 7, 1 + r() * 3);
      } else { x.fillStyle = 'rgba(150,140,100,.35)'; x.fillRect(215, 250, 90, 74); }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      return new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, side: THREE.DoubleSide });
    };
    /** a sheet of cloth: `at(u, v)` says where each point of it hangs, u to the right as you look at it, v down */
    const sheet = (mat: THREE.Material, at: (u: number, v: number) => [number, number, number], nu = 24, nv = 14) => {
      const geo = new THREE.PlaneGeometry(1, 1, nu, nv), pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...at(pos.getX(i) + 0.5, 0.5 - pos.getY(i)));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    };
    const cloth = canvas([]), painted = canvas(def.text ? say(def, def.text).split(' ') : []);
    const over = 0.16; // the roof hangs out past the walls
    for (const s of [1, -1]) {
      // the roof sags between ridge, eave and the frame's three hoops
      sheet(s > 0 ? painted : cloth, (u, v) => {
        const sag = Math.sin(v * Math.PI) * (0.05 + 0.08 * Math.abs(Math.sin(u * Math.PI * 2)));
        return [s * v * (hw + over), top - v * (top - eave) * (1 + over / hw) - sag, s * (0.5 - u) * (d + 0.3)];
      });
      // a scalloped edge under the eave
      sheet(cloth, (u, v) => [s * (hw + over + v * 0.02), eave - 0.09 - v * (0.13 + 0.07 * Math.abs(Math.sin(u * Math.PI * 7))), s * (0.5 - u) * (d + 0.3)], 56, 1);
      // the side: folds that widen toward the ground
      sheet(cloth, (u, v) => [s * (hw + v * 0.1 + v * 0.045 * Math.sin(u * 31)), eave * (1 - v), s * (0.5 - u) * d], 60, 6);
      // the front's flap, drawn aside and tied to the corner post
      sheet(cloth, (u, v) => {
        const y = top * 0.97 * (1 - v), roof = Math.min(hw, (hw * (top - y)) / (top - eave)), waist = 0.32 + 0.2 * Math.abs(y - 1.05);
        const inner = Math.max(roof * 0.8, hw - waist);
        return [s * (inner + (Math.max(roof, inner) - inner) * u), y, hd + 0.03 + 0.05 * Math.sin(u * 19) * Math.min(1, v * 2)];
      }, 22, 22);
      const tie = box(0.36, 0.05, 0.16, M.paint(0xb8a878), s * (hw - 0.16), 1.03, hd + 0.03);
      g.add(tie);
    }
    sheet(cloth, (u, v) => {
      const x = (0.5 - u) * w, y = (top - (Math.abs(x) / hw) * (top - eave)) * (1 - v);
      return [x, y, -hd - v * 0.08 - v * 0.04 * Math.sin(u * 40)];
    }, 60, 8);
    // the frame, and the ropes to their pegs
    const rod = (a: THREE.Vector3, b: THREE.Vector3, thick: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(thick, thick, a.distanceTo(b), 6), mat);
      m.position.copy(a).lerp(b, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      m.castShadow = true;
      g.add(m);
    };
    const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), rope = M.paint(0xa89a74);
    rod(v3(0, top - 0.05, -hd), v3(0, top - 0.05, hd + 0.1), 0.035, M.woodDark);
    for (const s of [1, -1]) for (const z of [-hd + 0.05, hd - 0.05]) {
      const x = s * (hw - 0.05);
      rod(v3(x, 0, z), v3(x, eave - 0.05, z), 0.035, M.woodDark);
      rod(v3(x, eave - 0.05, z), v3(0, top - 0.06, z), 0.03, M.woodDark);
      const peg = v3(s * (hw + 1.05), 0.06, z + Math.sign(z) * 0.45);
      rod(v3(s * (hw + over), eave - 0.09, z), peg, 0.012, rope);
      rod(peg.clone().setY(-0.02), v3(peg.x + s * 0.05, 0.2, peg.z), 0.025, M.wood);
    }
    // planks, so that nobody stands in the wet
    const n = Math.round(w / 0.4);
    for (let i = 0; i < n; i++) g.add(box(w / n - 0.03, 0.03, d - 0.1 + r() * 0.12, i % 3 ? M.wood : M.woodDark, -hw + (i + 0.5) * (w / n), 0, 0));
    // the lamp on its wire
    const lampY = top - 0.85;
    rod(v3(0, top - 0.08, 0), v3(0, lampY + 0.1, 0), 0.008, M.darkMetal);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.13, 14, 1, true), M.darkMetal);
    shade.position.y = lampY + 0.07;
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M.glow(0xffc070, 3));
    bulb.position.y = lampY;
    g.add(shade, bulb);
    const wall = (x: number, z: number, ww: number, dd: number) => { const p = local(def, x, 0, z); return rotatedBox(p.x, p.z, ww, dd, def.rot ?? 0); };
    return {
      colliders: def.solid === false ? [] : [wall(0, -hd, w + 0.2, 0.2), wall(-hw, 0, 0.24, d), wall(hw, 0, 0.24, d)],
      anchors: [{ pos: local(def, 0, lampY - 0.15, 0.2), color: 0xffb060, intensity: 9, distance: 8 }],
      occluder: def.occlude !== false,
    };
  },

  /** a courtyard shrine (kapliczka): a white pillar with a glazed niche, a small figure, candles and a low fence */
  shrine(def, g) {
    const plaster = M.paint(0xcfc6b4), roof = M.paint(0x3a4a3a);
    g.add(box(0.7, 1.4, 0.7, plaster, 0, 0, 0));
    g.add(box(0.8, 0.1, 0.8, plaster, 0, 1.4, 0));
    // the niche: dark back, glass front, a figure in blue and white
    g.add(box(0.6, 0.8, 0.6, M.paint(0x2a2430), 0, 1.5, 0));
    const fig = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.45, 10), M.paint(0x4a6a9a));
    fig.position.set(0, 1.75, 0.12);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), M.paint(0xe8dcc8));
    head.position.set(0, 2.02, 0.12);
    g.add(fig, head);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.008, 6, 16), M.glow(0xffd080, 2.4));
    halo.position.set(0, 2.05, 0.1);
    g.add(halo);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.7), new THREE.MeshStandardMaterial({ color: 0x9ab0c0, transparent: true, opacity: 0.18, roughness: 0.05 }));
    glass.position.set(0, 1.9, 0.305);
    g.add(glass);
    // a little pitched roof and a cross
    const r1 = box(0.85, 0.05, 0.9, roof, 0, 2.32, 0); r1.rotation.z = 0.5; r1.position.x = -0.18;
    const r2 = box(0.85, 0.05, 0.9, roof, 0, 2.32, 0); r2.rotation.z = -0.5; r2.position.x = 0.18;
    g.add(r1, r2, box(0.04, 0.35, 0.04, M.darkMetal, 0, 2.5, 0), box(0.18, 0.04, 0.04, M.darkMetal, 0, 2.7, 0));
    // candles in red glass on the ledge and on the ground, plastic flowers
    const candles: THREE.Mesh[] = [];
    for (const [x, y, z] of [-0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54].map((x, i) => [x, 0, 0.62 + 0.05 * (i % 2)] as const)) {
      g.add(box(0.07, 0.11, 0.07, M.paint(0x6a1a1a), x, y, z));
      const flame = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), M.glow(0xffa040, 3));
      flame.position.set(x, y + 0.14, z);
      g.add(flame);
      candles.push(flame);
    }
    for (const [x, c] of [[-0.15, 0xc0304a], [0.15, 0xe0c040]] as const) {
      const fl = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), M.paint(c));
      fl.position.set(x, 1.62, 0.3);
      g.add(fl);
    }
    // a low iron fence around it
    for (const [x, z, w, d] of [[0, 0.95, 1.6, 0.04], [-0.8, 0.45, 0.04, 1.0], [0.8, 0.45, 0.04, 1.0]] as const) g.add(box(w, 0.5, d, M.darkMetal, x, 0, z));
    const seed = (def.seed ?? 1) * 3.1;
    // seven candles, some of them out until he lights them (the puzzle `swieczki`)
    let all = false;
    g.userData.mended = () => { all = true; };
    return {
      colliders: [rotatedBox(def.at[0], def.at[1] + 0.3, 1.7, 1.4, def.rot ?? 0)],
      anchors: [{ pos: local(def, 0, 1.2, 1.0), color: 0xff9040, intensity: 6, distance: 6 }],
      occluder: false,
      update: t => { candles.forEach((c, i) => c.scale.setScalar(all || i === 1 || i === 4 || i === 5 ? 0.8 + 0.3 * Math.abs(Math.sin(t * 7 + i * 1.7 + seed)) : 0)); },
    };
  },

  /** a wooden crate; size [width, depth, height] */
  crate(def, g) {
    const [w, d, h] = def.size ?? [0.9, 0.9, 0.8];
    // (the model is 0.71 × 0.4 × 0.34 m)
    thing(g, 'crate', [w / 0.71, h / 0.34, d / 0.4]);
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), low: h < 1 }], anchors: [], occluder: false };
  },

  /** an old steel desk, its drawers toward +z; size [width, depth, height] */
  desk(def, g) {
    const [w, d, h] = def.size ?? [2, 0.93, 0.79];
    thing(g, 'desk', [w / 2, h / 0.79, d / 0.93]);
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** an old station booth, like the ticket windows (kasa) used to be: panelled wood below, glass above, an arched hatch over
   *  a stone ledge, loudspeakers on the roof frame. Open at the top and at the back (it stands against a wall), so whoever
   *  works inside is seen. Size [width, depth, height]; the hatch faces +z */
  booth(def, g) {
    const [w, d, h] = def.size ?? [2.4, 1.9, 2.5], sill = 1.02, frame: THREE.BufferGeometry[] = [], panel: THREE.BufferGeometry[] = [];
    const add = (list: THREE.BufferGeometry[], sx: number, sy: number, sz: number, x: number, y: number, z: number) => { list.push(new THREE.BoxGeometry(sx, sy, sz).translate(x, y + sy / 2, z)); };
    const F = d / 2, S = w / 2;
    // posts, and rails at the foot, the sill and the top
    for (const x of [-S, S]) for (const z of [-F, F]) add(frame, 0.085, h, 0.085, x, 0, z);
    for (const [y, t] of [[0, 0.14], [sill - 0.07, 0.07], [h - 0.1, 0.1]]) {
      add(frame, w, t, 0.08, 0, y, F);
      for (const x of [-S, S]) add(frame, 0.08, t, d, x, y, 0);
    }
    // the panelled lower half: a board with raised fields between slim stiles
    add(panel, w - 0.06, sill - 0.1, 0.04, 0, 0.05, F - 0.01);
    for (const x of [-S, S]) add(panel, 0.04, sill - 0.1, d - 0.06, x * 0.995, 0.05, 0);
    const n = 4, m = 3;
    for (let i = 0; i < n; i++) add(panel, w / n - 0.16, sill - 0.42, 0.03, -S + (w / n) * (i + 0.5), 0.24, F + 0.02);
    for (let i = 1; i < n; i++) add(frame, 0.05, sill - 0.15, 0.06, -S + (w / n) * i, 0.1, F);
    for (const s of [-1, 1]) for (let i = 0; i < m; i++) add(panel, 0.03, sill - 0.42, d / m - 0.16, s * (S + 0.015), 0.24, -F + (d / m) * (i + 0.5));
    // glazing bars: the hatch in the middle of the front, a pane either side; one bar on each flank
    const hw = 0.42, top = 1.72;
    for (const x of [-hw, hw]) add(frame, 0.035, h - sill - 0.1, 0.05, x, sill, F);
    add(frame, hw * 2, 0.05, 0.06, 0, top + 0.1, F);
    for (const s of [-1, 1]) { add(frame, 0.05, h - sill - 0.1, 0.05, s * S, sill, 0); add(frame, 0.05, 0.04, d, s * S, 1.9, 0); add(frame, S - hw, 0.04, 0.05, s * (S + hw) / 2, 1.9, F); }
    // the cornice, and the board for the sign
    add(frame, w + 0.24, 0.06, 0.24, 0, h, F); add(frame, w * 0.62, 0.36, 0.05, 0, h + 0.06, F + 0.04);
    for (const x of [-S, S]) add(frame, 0.2, 0.06, d + 0.12, x, h, 0);
    const wood = (list: THREE.BufferGeometry[], color: number) => { const o = new THREE.Mesh(mergeGeometries(list), new THREE.MeshStandardMaterial({ color, roughness: 0.42, metalness: 0.05 })); o.castShadow = o.receiveShadow = true; g.add(o); };
    wood(frame, 0x4a2a18); wood(panel, 0x6e4426);
    g.add(box(w * 0.62, 0.05, 0.34, flat(0xa8a196, { roughness: 0.35 }), 0, sill, F + 0.08));
    // glass, with the arch of the hatch left open and a brass rim round it
    const glass = new THREE.MeshStandardMaterial({ color: 0xbfd8d0, transparent: true, opacity: 0.1, roughness: 0.05, metalness: 0.2, side: THREE.DoubleSide, depthWrite: false });
    const pane = (gw: number, gh: number, x: number, y: number, z: number, turn = 0) => { const o = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), glass); o.position.set(x, y + gh / 2, z); o.rotation.y = turn; g.add(o); };
    for (const s of [-1, 1]) { pane(S - hw, h - sill - 0.1, s * (S + hw) / 2, sill, F); pane(d, h - sill - 0.1, s * S, sill, 0, Math.PI / 2); }
    pane(hw * 2, h - top - 0.2, 0, top + 0.1, F);
    const brass = new THREE.MeshStandardMaterial({ color: 0xb08a48, metalness: 0.8, roughness: 0.35 });
    const arch = new THREE.Mesh(new THREE.TorusGeometry(hw - 0.06, 0.02, 8, 28, Math.PI), brass);
    arch.position.set(0, top - hw + 0.12, F); g.add(arch);
    for (const x of [-1, 1]) g.add(box(0.04, top - hw + 0.12 - sill, 0.04, brass, x * (hw - 0.06), sill, F));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.58, 0.3), new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? tr('KASA')), neonColor(def.glow, 'amber'), { width: 512, height: 112 }), toneMapped: false }));
    sign.position.set(0, h + 0.24, F + 0.07); g.add(sign);
    // two horn loudspeakers, one for each side of the hall
    for (const s of [-1, 1]) {
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.03, 0.3, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0x8c8f88, metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide }));
      horn.castShadow = true;
      horn.position.set(s * (S - 0.12), h + 0.25, F - 0.12); horn.rotation.set(1.35, 0, s * -0.75);
      g.add(horn, box(0.05, 0.2, 0.05, M.darkMetal, s * (S - 0.12), h + 0.05, F - 0.2));
    }
    return {
      colliders: [{ ...rotatedBox(def.at[0], def.at[1], w + 0.1, d + 0.1, def.rot ?? 0), low: true }],
      anchors: [{ pos: local(def, 0, h - 0.2, 0.25), color: 0xffc890, intensity: 0.9, distance: 5 }],
      occluder: false,
    };
  },

  // ---------- the milk bar ----------
  /** a glazed wooden door with warm light behind it and a card in the window; faces +z. The way through is an exit on the map */
  shopdoor(def, g) {
    const [w, h] = def.size ?? [1, 2.15], wood = flat(0x5a2f22, { roughness: 0.5 });
    for (const x of [-w / 2, w / 2]) g.add(box(0.1, h + 0.1, 0.14, wood, x, 0, 0));
    g.add(box(w + 0.2, 0.12, 0.18, wood, 0, h, 0), box(w - 0.1, 0.85, 0.06, wood, 0, 0.02, 0), box(w - 0.1, 0.1, 0.06, wood, 0, h - 0.12, 0), box(0.05, h - 1, 0.06, wood, 0, 0.87, 0));
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, h - 1), M.glow(0xffc070, 0.95));
    pane.position.set(0, 0.87 + (h - 1) / 2, 0.005); g.add(pane);
    // a net curtain over the lower half of the glass, a brass handle, the card
    const net = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.12, (h - 1) * 0.5), new THREE.MeshBasicMaterial({ color: 0xe8d8b8, transparent: true, opacity: 0.55 }));
    net.position.set(0, 0.87 + (h - 1) * 0.25, 0.012); g.add(net);
    g.add(box(0.03, 0.16, 0.06, new THREE.MeshStandardMaterial({ color: 0xb08a48, metalness: 0.8, roughness: 0.35 }), w * 0.36, 0.92, 0.05));
    const card = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.17), new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? tr('OTWARTE')), 0xffe0b0, { width: 256, height: 96 }), toneMapped: false }));
    card.position.set(0, h - 0.36, 0.045); g.add(card);
    return { colliders: [], anchors: [{ pos: local(def, 0, 1.5, 0.8), color: 0xffb868, intensity: 1.1, distance: 4.5 }], occluder: false };
  },

  /** a serving counter: white tiles under a steel top; size [width, depth, height]; `seed` puts plates, a pot and a jar of kompot on it */
  counter(def, g) {
    const [w, d, h] = def.size ?? [4, 0.7, 1.02];
    const map = tileTexture('#dcd8ca', '#8d877a', def.seed ?? 6, 8, 0.05);
    map.repeat.set(Math.max(w, d) / 1.1, h / 1.1);
    g.add(box(w, h - 0.05, d, new THREE.MeshStandardMaterial({ map, roughness: 0.4 })), box(w + 0.06, 0.05, d + 0.08, M.metal, 0, h - 0.05, 0));
    if (def.seed) {
      const china = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.4 }), plates = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.115, 0.075, 0.018, 24), china, 9), at = new THREE.Matrix4();
      for (let i = 0; i < 9; i++) plates.setMatrixAt(i, at.makeTranslation(-w * 0.36, h + 0.01 + i * 0.016, 0));
      plates.castShadow = true; g.add(plates);
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.26, 28), new THREE.MeshStandardMaterial({ color: 0xa8aab0, metalness: 0.7, roughness: 0.35 }));
      pot.position.set(w * 0.2, h + 0.13, -0.05); pot.castShadow = true; g.add(pot);
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.34, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8e4e0, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }));
      const kompot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.25, 28), new THREE.MeshStandardMaterial({ color: 0x9a2430, roughness: 0.15, emissive: 0x3a0810 }));
      jar.position.set(w * 0.36, h + 0.17, 0); kompot.position.set(w * 0.36, h + 0.13, 0); g.add(kompot, jar);
    }
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** the letter board over a milk bar's counter: `lines` are "dish|price"; size [width, height]; faces +z */
  menuboard(def, g) {
    const [w, h] = def.size ?? [2.4, 1.2], c = document.createElement('canvas');
    c.width = 1024; c.height = Math.round((1024 * h) / w);
    const x = c.getContext('2d')!, lines = def.lines ?? [], row = c.height / (lines.length + 1.5);
    x.fillStyle = '#17191a'; x.fillRect(0, 0, c.width, c.height);
    x.strokeStyle = '#0d0e0f'; for (let y = 6; y < c.height; y += 9) { x.beginPath(); x.moveTo(0, y); x.lineTo(c.width, y); x.stroke(); }
    x.textBaseline = 'middle';
    x.fillStyle = '#e0b060'; x.font = `600 ${row * 0.66}px Oswald, sans-serif`; x.textAlign = 'center';
    x.fillText(say(def, def.text ?? tr('JADŁOSPIS')), c.width / 2, row * 0.75);
    x.fillStyle = '#f0ebdd'; x.font = `500 ${row * 0.6}px Oswald, sans-serif`;
    lines.forEach((l, i) => { const [dish, price = ''] = l.split('|'), y = row * (i + 1.85); x.textAlign = 'left'; x.fillText(say(def, dish), 56, y); x.textAlign = 'right'; x.fillText(price, c.width - 56, y); });
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, toneMapped: false, color: 0xd8d8d8 }));
    board.position.set(0, h / 2, 0.03);
    g.add(board, box(w + 0.1, h + 0.1, 0.04, M.wood, 0, -0.05, 0));
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a painted wooden table; size [width, depth, height] */
  table(def, g) {
    const [w, d, h] = def.size ?? [1.5, 0.85, 0.74];
    thing(g, 'table', [w / 2.4, h / 0.958, d / 1.137]);
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** a painted wooden chair, facing +z: anyone may sit on it */
  chair(def, g) {
    thing(g, 'chair');
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], 0.4, 0.4, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** a soft old armchair with a cushion, facing +z: anyone may sit in it; `color` its cloth */
  armchair(def, g) {
    const c = new THREE.Color(def.color ?? '#5a4650'), cloth = new THREE.MeshStandardMaterial({ color: c, roughness: 1 }), seat = new THREE.MeshStandardMaterial({ color: c.clone().multiplyScalar(1.25), roughness: 1 });
    const soft = (w: number, h: number, d: number, r: number, mat: THREE.Material, x: number, y: number, z: number, lean = 0) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat);
      m.position.set(x, y + h / 2, z); m.rotation.x = lean; m.castShadow = m.receiveShadow = true; g.add(m);
    };
    soft(0.78, 0.24, 0.7, 0.05, cloth, 0, 0.1, 0.02);
    soft(0.54, 0.14, 0.6, 0.06, seat, 0, 0.31, 0.08);
    soft(0.72, 0.78, 0.17, 0.08, cloth, 0, 0.26, -0.35, -0.12);
    for (const s of [-1, 1]) {
      soft(0.14, 0.5, 0.7, 0.065, cloth, s * 0.34, 0.1, 0.02);
      for (const z of [-0.26, 0.3]) g.add(box(0.05, 0.11, 0.05, M.woodDark, s * 0.32, 0, z));
    }
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], 0.8, 0.8, 0), low: true }], anchors: [], occluder: false };
  },

  /** a standing lamp with a cloth shade, for reading or needlework */
  floorlamp(def, g) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.5, 10), M.darkMetal), foot = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.03, 24), M.darkMetal);
    pole.position.y = 0.76; foot.position.y = 0.015; pole.castShadow = foot.castShadow = true;
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.21, 0.25, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0xc8a070, emissive: 0xffa858, emissiveIntensity: 0.3, roughness: 1, side: THREE.DoubleSide }));
    shade.position.y = 1.56;
    g.add(pole, foot, shade);
    return { colliders: [rotatedBox(def.at[0], def.at[1], 0.26, 0.26, 0)], anchors: [{ pos: local(def, 0, 1.75, 0.9), color: 0xffb468, intensity: 0.7, distance: 4.5 }], occluder: false };
  },

  /** a round woven rug; size [across] */
  rug(def, g) {
    const r = (def.size?.[0] ?? 2) / 2, base = new THREE.Color(def.color ?? '#6a4a50'), rings = 6;
    for (let i = 0; i < rings; i++) {
      const out = r * (1 - i / rings), m = new THREE.Mesh(new THREE.CylinderGeometry(out, out, 0.012 + i * 0.001, 48), new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(i % 2 ? 1.45 : 0.9), roughness: 1 }));
      m.position.y = 0.006 + i * 0.0005; m.receiveShadow = true; g.add(m);
    }
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a wicker basket of wool, two needles stuck in it (no red ball: the red one has run off) */
  woolbasket(def, g) {
    const side = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.24, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0x8a6a40, roughness: 1, side: THREE.DoubleSide })), rim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.016, 8, 28), M.wood);
    side.position.y = 0.12; rim.position.y = 0.24; rim.rotation.x = Math.PI / 2; side.castShadow = true;
    g.add(side, rim);
    [0x5a6a7a, 0x9a8f84, 0x4a6a54, 0x7a4a5a, 0x8a7a68, 0x6a5a7a].forEach((color, i) => {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 12), new THREE.MeshStandardMaterial({ color, roughness: 1 })), a = i * 1.257, k = i === 5 ? 0 : 0.115;
      b.position.set(Math.cos(a) * k, i === 5 ? 0.28 : 0.21, Math.sin(a) * k); b.castShadow = true; g.add(b);
    });
    for (const s of [-1, 1]) { const n = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.32, 6), M.metal); n.position.set(s * 0.04, 0.38, 0); n.rotation.z = s * 0.35; g.add(n); }
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], 0.4, 0.4, 0), low: true }], anchors: [], occluder: false };
  },

  /** a table with an old black sewing machine, cloth under its needle, and reels of thread; size [width, depth, height];
   *  whoever sews sits on +z */
  sewingtable(def, g) {
    const [w, d, h] = def.size ?? [1.4, 0.65, 0.74], black = new THREE.MeshStandardMaterial({ color: 0x141416, roughness: 0.25, metalness: 0.3 }), gold = new THREE.MeshStandardMaterial({ color: 0xb08a48, metalness: 0.8, roughness: 0.35 });
    thing(g, 'table', [w / 2.4, h / 0.958, d / 1.137]);
    g.add(box(0.46, 0.05, 0.19, M.wood, 0, h, 0), box(0.42, 0.03, 0.16, black, 0, h + 0.05, 0));
    g.add(box(0.08, 0.2, 0.09, black, 0.15, h + 0.08, 0), box(0.38, 0.07, 0.08, black, 0, h + 0.25, 0), box(0.065, 0.13, 0.085, black, -0.16, h + 0.17, 0));
    g.add(box(0.24, 0.012, 0.002, gold, 0, h + 0.28, 0.041), box(0.006, 0.09, 0.006, M.metal, -0.16, h + 0.085, 0));
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.013, 10, 24), gold); wheel.position.set(0.215, h + 0.27, 0); wheel.rotation.y = Math.PI / 2; g.add(wheel);
    // the piece being sewn runs under the needle and over the edge
    const piece = new THREE.MeshStandardMaterial({ color: def.color ?? '#5a6a7a', roughness: 1 });
    g.add(box(0.26, 0.006, 0.36, piece, -0.23, h + 0.081, 0.13), box(0.26, 0.24, 0.006, piece, -0.23, h - 0.155, 0.312));
    [0x7a4a5a, 0x4a6a54, 0x9a8f84, 0x3a4658].forEach((c, i) => { const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.05, 14), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 })); reel.position.set(0.36 + (i % 2) * 0.07, h + 0.025, -0.12 + i * 0.05); reel.castShadow = true; g.add(reel); });
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** a dressmaker's dummy on a wooden stand, a tape measure round its neck; `color` its cloth */
  dressform(def, g) {
    const body = new THREE.Mesh(new THREE.LatheGeometry([[0.001, 0.82], [0.16, 0.82], [0.185, 0.92], [0.17, 1.02], [0.125, 1.13], [0.15, 1.26], [0.165, 1.33], [0.14, 1.42], [0.06, 1.48], [0.05, 1.55], [0.001, 1.555]].map(([r, y]) => new THREE.Vector2(r, y)), 32), new THREE.MeshStandardMaterial({ color: def.color ?? '#a08c74', roughness: 1 }));
    body.scale.z = 0.72; body.castShadow = body.receiveShadow = true;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.8, 10), M.wood); pole.position.y = 0.43;
    g.add(body, pole, box(0.42, 0.035, 0.05, M.wood), box(0.05, 0.035, 0.42, M.wood));
    const tape = new THREE.MeshStandardMaterial({ color: 0xc8a840, roughness: 0.8 });
    for (const s of [-1, 1]) { const t = box(0.018, 0.34, 0.004, tape, s * 0.06, 1.12, 0.128); t.rotation.x = 0.03; g.add(t); }
    return { colliders: [rotatedBox(def.at[0], def.at[1], 0.36, 0.36, 0)], anchors: [], occluder: false };
  },

  /** rolls of cloth lying side by side, for a counter; `at` y is its height; size [width] */
  clothrolls(def, g) {
    const w = def.size?.[0] ?? 0.8, colors = [0x4a5a6a, 0x7a4a5a, 0x8a7a68, 0x4a6a54, 0x3a4658];
    colors.forEach((color, i) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, w, 20), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
      m.rotation.z = Math.PI / 2; m.position.set((i % 2) * 0.03, i < 3 ? 0.065 : 0.178, i < 3 ? (i - 1) * 0.132 : (i - 3.5) * 0.132); m.castShadow = m.receiveShadow = true; g.add(m);
    });
    return { colliders: [], anchors: [], occluder: false };
  },

  /** naleśniki on a plate and a glass of kompot; `at` y is the table's height; the eater sits on +z */
  meal(_def, g) {
    const china = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.4 }), dough = new THREE.MeshStandardMaterial({ color: 0xd8a24e, roughness: 0.75 }), brown = new THREE.MeshStandardMaterial({ color: 0xa8672a, roughness: 0.8 });
    const plate = new THREE.Mesh(new THREE.LatheGeometry([[0, 0.004], [0.08, 0.004], [0.13, 0.02], [0.132, 0.024], [0.08, 0.011], [0, 0.011]].map(([r, y]) => new THREE.Vector2(r, y)), 36), china);
    plate.receiveShadow = plate.castShadow = true;
    g.add(plate);
    // two rolled pancakes, browned in spots, a spoon of cream on top
    for (const s of [-1, 1]) {
      const roll = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.12, 6, 16), dough);
      roll.scale.y = 1; roll.rotation.set(0, s * 0.16, Math.PI / 2); roll.position.set(0, 0.031, s * 0.027); roll.castShadow = true;
      g.add(roll);
      for (const x of [-0.045, 0.005, 0.05]) { const spot = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), brown); spot.scale.set(1.2, 0.25, 0.8); spot.position.set(x, 0.0535, s * 0.027); g.add(spot); }
    }
    const cream = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 10), new THREE.MeshStandardMaterial({ color: 0xc8c2b4, roughness: 0.6 }));
    cream.scale.y = 0.5; cream.position.set(0.005, 0.058, 0); g.add(cream);
    g.add(box(0.012, 0.004, 0.17, M.metal, 0.17, 0, 0.01), box(0.024, 0.004, 0.05, M.metal, 0.17, 0, -0.09));
    const drink = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.027, 0.09, 20), new THREE.MeshStandardMaterial({ color: 0xa02a34, roughness: 0.12, emissive: 0x3a0810 }));
    drink.position.set(-0.17, 0.05, -0.09);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.03, 0.125, 20, 1, true), new THREE.MeshStandardMaterial({ color: 0xe0ece8, transparent: true, opacity: 0.3, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
    glass.position.set(-0.17, 0.064, -0.09);
    g.add(drink, glass);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a table microphone; `at` y is the table's height */
  microphone(_def, g) {
    thing(g, 'microphone', [1.25, 1.25, 1.25], c => c.position.set(-0.24, 0, -0.21));
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a painter's easel with a picture of the Market Square begun in two colours; the canvas faces +z */
  easel(def, g) {
    const leg = (x0: number, z0: number, x1: number, y1: number, z1: number) => {
      const from = new THREE.Vector3(x0, 0, z0), to = new THREE.Vector3(x1, y1, z1), m = box(0.035, from.distanceTo(to), 0.025, M.wood);
      m.position.copy(from).lerp(to, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize());
      g.add(m);
    };
    leg(-0.36, 0.1, -0.05, 1.75, -0.1); leg(0.36, 0.1, 0.05, 1.75, -0.1); leg(0, -0.5, 0, 1.7, -0.12);
    g.add(box(0.8, 0.035, 0.09, M.wood, 0, 0.74, 0.06), box(0.34, 0.03, 0.03, M.wood, 0, 1.38, -0.05));
    const c = document.createElement('canvas');
    c.width = 384; c.height = 288;
    const x = c.getContext('2d')!, r = rng(def.seed ?? 5);
    x.fillStyle = '#ded6c4'; x.fillRect(0, 0, 384, 288);
    const wash = (col: string, a: number) => { x.fillStyle = col; x.globalAlpha = a; };
    // the houses: some painted, the rest only drawn
    for (let i = 0; i < 7; i++) {
      const w = 48, left = 24 + i * w, top = 70 + r() * 28;
      if (i < 4) for (let k = 0; k < 5; k++) { wash(i % 2 ? '#8c4a34' : '#b98a3c', 0.35); x.fillRect(left + r() * 4, top + r() * 4, w - 5 - r() * 4, 212 - top); }
      x.globalAlpha = 0.75; x.strokeStyle = '#3c3228'; x.lineWidth = 1.6;
      x.beginPath(); x.moveTo(left, 214); x.lineTo(left, top); x.lineTo(left + w / 2, top - 26); x.lineTo(left + w, top); x.lineTo(left + w, 214); x.stroke();
      for (let f = 0; f < 4; f++) for (const q of [0.24, 0.6]) x.strokeRect(left + w * q, top + 14 + f * 27, 8, 14);
    }
    for (let k = 0; k < 60; k++) { wash('#8c4a34', 0.1); x.fillRect(r() * 340, 216 + r() * 50, 20 + r() * 40, 3 + r() * 4); }
    x.globalAlpha = 1;
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const edge = M.paint(0xd0c8b6), canvas = box(0.8, 0.6, 0.025, [edge, edge, edge, edge, new THREE.MeshStandardMaterial({ map, roughness: 0.95 }), edge], 0, 0.78, 0.035);
    canvas.rotation.x = -0.09;
    g.add(canvas);
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], 0.8, 0.5, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },

  /** a row of narrow Old Town houses, each its own colour, with gables, pitched roofs and lit windows;
   *  size [width, depth, height], facing +z; `seed` picks the colours */
  townhouse(def, g) {
    const [w, d, h] = def.size ?? [12, 6, 10];
    const r = rng(def.seed ?? 5);
    const colours = [0xc8a24a, 0xb0563a, 0x7a9a6a, 0xd8c8a0, 0x6a8aa8, 0xc87a5a, 0xa8506a, 0xe0b070];
    const n = Math.max(1, Math.round(w / 3.2)), hw = w / n;
    const lit = M.glow(0xffc070, 1.6), dark = M.paint(0x1c1a22), frame = M.paint(0xe8e0d0), tile = M.paint(0x6a2e22);
    const blinks: THREE.Mesh[] = [];
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + hw * (i + 0.5);
      const hh = h * (0.85 + r() * 0.25);
      const wall = M.paint(colours[Math.floor(r() * colours.length)]);
      g.add(box(hw - 0.04, hh, d, wall, x, 0, 0));
      g.add(box(hw, 0.18, 0.12, frame, x, hh * 0.18, d / 2));
      // a stepped gable (attic) on the front, and a steep tiled roof behind it
      for (let s = 0; s < 3; s++) g.add(box(hw * (0.9 - s * 0.28), 0.55, 0.3, wall, x, hh + s * 0.55, d / 2 - 0.15));
      const roof = box(hw - 0.1, 0.12, d * 0.62, tile, x, hh + 0.2, -d * 0.1);
      roof.rotation.x = -0.55;
      g.add(roof);
      // windows: three columns, a floor every 2.6 m; an arched door below
      const floors = Math.max(1, Math.floor((hh - 2.4) / 2.4));
      for (let f = 0; f < floors; f++) for (let c = -1; c <= 1; c++) {
        const on = r() < 0.45;
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.8), on ? lit : dark);
        win.position.set(x + c * hw * 0.28, 2.9 + f * 2.4, d / 2 + 0.01);
        g.add(win, box(0.52, 0.08, 0.1, frame, x + c * hw * 0.28, 2.42 + f * 2.4, d / 2));
        if (on && r() < 0.2) blinks.push(win);
      }
      // the two end houses show their side walls: give those windows too
      if (i === 0 || i === n - 1) {
        const side = i === 0 ? -1 : 1, cols = Math.max(1, Math.floor(d / 1.8));
        for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
          const on = r() < 0.4;
          const win = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.8), on ? lit : dark);
          win.rotation.y = side * Math.PI / 2;
          win.position.set(x + side * (hw / 2 - 0.01), 2.9 + f * 2.4, -d / 2 + (c + 0.5) * (d / cols));
          g.add(win);
        }
      }
      g.add(box(0.9, 1.7, 0.06, M.paint(0x3a2418), x, 0, d / 2 + 0.01));
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.06, 24, 1, false, Math.PI / 2, Math.PI), M.paint(0x3a2418));
      arch.rotation.x = Math.PI / 2;
      arch.position.set(x, 1.7, d / 2 + 0.01);
      g.add(arch);
    }
    const seed = (def.seed ?? 5) * 1.7;
    return {
      colliders: def.solid === false ? [] : [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)],
      anchors: [],
      occluder: def.occlude !== false,
      update: t => { blinks.forEach((b, i) => { b.visible = Math.sin(t * 0.7 + i * 2.3 + seed) > -0.6; }); },
    };
  },

  /** the Mermaid (Syrenka) of the Old Town square: a pedestal, a fish tail, a raised sword and a round shield */
  statue(def, g) {
    const s = def.size?.[0] ?? 1;
    const stone = M.paint(0x8a8478), bronze = new THREE.MeshStandardMaterial({ color: 0x3e6a5a, metalness: 0.55, roughness: 0.4, flatShading: true });
    g.add(box(1.6 * s, 0.4 * s, 1.6 * s, stone, 0, 0, 0), box(1.0 * s, 1.4 * s, 1.0 * s, stone, 0, 0.4 * s, 0), box(1.2 * s, 0.15 * s, 1.2 * s, stone, 0, 1.8 * s, 0));
    const fig = new THREE.Group();
    fig.position.y = 1.95 * s;
    fig.scale.setScalar(s);
    // the tail coils up from the base
    const tail = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.11, 8, 14, Math.PI * 1.5), bronze);
    tail.rotation.set(0, 0.4, 0); tail.position.set(0.05, 0.25, 0);
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.3, 4), bronze);
    fin.position.set(0.3, 0.35, -0.1); fin.rotation.z = -1.0;
    const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.5, 8), bronze);
    hips.position.set(-0.1, 0.65, 0.05); hips.rotation.z = 0.15;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.1, 0.45, 8), bronze);
    torso.position.set(-0.13, 1.08, 0.05);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), bronze);
    head.position.set(-0.14, 1.42, 0.06);
    const hair = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.3, 8), bronze);
    hair.position.set(-0.15, 1.3, -0.04); hair.rotation.x = 0.4;
    // right arm up with the sabre, left arm forward with the shield
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.5, 6), bronze);
    arm.position.set(0.05, 1.45, 0.05); arm.rotation.z = -0.5;
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.8, 0.015), bronze);
    sword.position.set(0.25, 1.95, 0.05); sword.rotation.z = -0.25;
    const shield = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.05, 14), bronze);
    shield.rotation.x = Math.PI / 2; shield.position.set(-0.3, 1.05, 0.28);
    fig.add(tail, fin, hips, torso, head, hair, arm, sword, shield);
    g.add(fig);
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], 1.6 * s, 1.6 * s, 0)],
      anchors: [{ pos: local(def, 0, 2.6 * s, 1.6 * s), color: 0xffd8a0, intensity: 5, distance: 7 }],
      occluder: false,
    };
  },

  /** the Palace's great bronze doors in a stone frame, an "A" over the lock; size [width, height].
   *  As a gate (with `requires`) they slide away to the left when they open. */
  doors(def, g) {
    const [w, h] = def.size ?? [4, 5.5];
    const stone = M.paint(0xb8ae98), bronze = new THREE.MeshStandardMaterial({ color: 0x6a5030, metalness: 0.75, roughness: 0.35, flatShading: true });
    for (const x of [-w / 2 - 0.5, w / 2 + 0.5]) g.add(box(0.9, h + 0.6, 0.9, stone, x, 0, 0));
    g.add(box(w + 2, 0.9, 1.0, stone, 0, h, 0), box(w + 2.6, 0.3, 1.2, stone, 0, h + 0.9, 0));
    const fold = new THREE.Group();
    fold.position.x = -w / 2;
    for (const x of [w / 4, (3 * w) / 4]) {
      fold.add(box(w / 2 - 0.04, h, 0.18, bronze, x, 0, 0));
      for (let y = 0.6; y < h - 0.4; y += 1.3) fold.add(box(w / 2 - 0.4, 0.9, 0.06, bronze, x, y, 0.1));
    }
    fold.add(box(0.12, 0.3, 0.1, flat(0xc8a050, { metalness: 0.9 }), w / 2, 1.3, 0.14));
    g.add(fold);
    g.userData.fold = fold;
    // the letter over the lock, faintly lit
    const a = new THREE.Group();
    const l1 = box(0.08, 0.6, 0.04, M.glow(0xffd070, 1.6), -0.13, 0, 0); l1.rotation.z = -0.35;
    const l2 = box(0.08, 0.6, 0.04, M.glow(0xffd070, 1.6), 0.13, 0, 0); l2.rotation.z = 0.35;
    a.add(l1, l2, box(0.24, 0.06, 0.04, M.glow(0xffd070, 1.6), 0, 0.2, 0));
    a.position.set(0, h + 0.15, 0.52);
    g.add(a);
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], w, 0.6, def.rot ?? 0)],
      anchors: [{ pos: local(def, 0, h + 0.5, 1.6), color: 0xffc070, intensity: 7, distance: 8 }],
      occluder: false,
    };
  },

  /** the mast on the Palace roof (people call it LEKSYKON's transmitter): red rings climb it and its tip beats like a
   *  heart, about 72 a minute (it's a monitor, as the roof finally shows); size [height] */
  mast(def, g) {
    const h = def.size?.[0] ?? 14;
    const steel = M.darkMetal, red = M.glow(0xff2a40, 2.6);
    const base = 1.6;
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, h, 5), steel);
      const top = 0.25;
      leg.position.set(sx * (base + top) / 2, h / 2, sz * (base + top) / 2);
      leg.rotation.set(sz * Math.atan((base - top) / 2 / h), 0, -sx * Math.atan((base - top) / 2 / h));
      g.add(leg);
    }
    for (let y = 1; y < h; y += 1.4) {
      const k = 1 - y / h, half = (0.25 + (base - 0.25) * k) / 2 + 0.02;
      for (const [w, dd, z, x] of [[half * 2, 0.05, half, 0], [half * 2, 0.05, -half, 0], [0.05, half * 2, 0, half], [0.05, half * 2, 0, -half]] as const) g.add(box(w, 0.05, dd, steel, x, y, z));
    }
    // a dish, a needle, and rings of red light rising up the mast
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 6, 0, Math.PI * 2, 0, 1.0), steel);
    dish.rotation.x = -1.2; dish.position.set(0, h * 0.62, 0.7);
    const needle = new THREE.Mesh(new THREE.ConeGeometry(0.08, 3, 5), steel);
    needle.position.y = h + 1.5;
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), red);
    tip.position.y = h + 3.1;
    g.add(dish, needle, tip);
    const rings = [0, 1, 2, 3].map(() => { const m = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 6, 24), red); m.rotation.x = Math.PI / 2; g.add(m); return m; });
    // when the Voice falls quiet (the prop's `requires` is met) the rings stop climbing and the tip goes warm
    let quiet = false;
    g.userData.quiet = () => { quiet = true; (tip.material as THREE.MeshBasicMaterial).color.setRGB(1, 0.7, 0.35); };
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], base + 0.6, base + 0.6, 0)],
      anchors: [{ pos: local(def, 0, h + 3, 0), color: 0xff2a40, intensity: 18, distance: 22 }],
      occluder: false,
      update: t => {
        rings.forEach((m, i) => {
          const k = ((t * 0.25 + i / rings.length) % 1);
          m.position.y = k * h;
          m.scale.setScalar(((0.25 + (base - 0.25) * (1 - k)) / 2 + 0.35) * (quiet ? 0 : 1));
          (m.material as THREE.MeshBasicMaterial).opacity = 1 - k;
        });
        const beat = heartbeat(t);
        tip.scale.setScalar(quiet ? 1 : 1 + 0.5 * beat);
      },
    };
  },

  /** what the mast is once he looks again: a drip stand. A steel pole on five wheels, a bag of clear fluid, and a drop
   *  falling at every other beat; size [height] */
  dripstand(def, g) {
    const h = def.size?.[0] ?? 6, steel = M.metal, r = h * 0.17;
    const tube = (pts: [number, number, number][], w: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), 32, w, 6), mat);
      g.add(m);
      return m;
    };
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      tube([[0, h * 0.06, 0], [x * 0.6, h * 0.045, z * 0.6], [x, h * 0.03, z]], h * 0.008, steel).castShadow = true;
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.018, h * 0.018, h * 0.014, 14), M.darkMetal);
      wheel.rotation.set(Math.PI / 2, 0, a);
      wheel.position.set(x, h * 0.018, z);
      g.add(wheel);
    }
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.008, h * 0.011, h * 0.94, 10), steel);
    pole.position.y = h * 0.51;
    pole.castShadow = true;
    g.add(pole);
    const reach = h * 0.11;
    for (const s of [-1, 1]) tube([[0, h * 0.97, 0], [s * reach * 0.7, h * 0.985, 0], [s * reach, h * 0.965, 0], [s * reach, h * 0.945, 0]], h * 0.006, steel);
    // the bag, lit from within a little; the chamber under it; the line that leaves for somewhere below
    const clear = (opacity: number) => new THREE.MeshBasicMaterial({ color: 0xc8dce2, transparent: true, opacity, depthWrite: false });
    const bag = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), clear(0.32));
    bag.scale.set(h * 0.062, h * 0.105, h * 0.026);
    bag.position.set(reach, h * 0.835, 0);
    const fluid = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58), clear(0.4));
    fluid.scale.copy(bag.scale).multiplyScalar(0.92);
    fluid.position.copy(bag.position);
    const chamber = new THREE.Mesh(new THREE.CylinderGeometry(h * 0.012, h * 0.012, h * 0.075, 12), clear(0.35));
    chamber.position.set(reach, h * 0.685, 0);
    const drop = new THREE.Mesh(new THREE.SphereGeometry(h * 0.0065, 10, 8), M.glow(0xd8f0ff, 2));
    drop.position.x = reach;
    g.add(bag, fluid, chamber, drop);
    tube([[reach, h * 0.65, 0], [reach * 1.1, h * 0.42, h * 0.03], [reach * 1.9, h * 0.2, h * 0.1], [reach * 2.6, h * 0.012, h * 0.2]], h * 0.0035, clear(0.5));
    return {
      colliders: [], anchors: [], occluder: false,
      update: t => {
        const k = (t / (BEAT * 2)) % 1;
        drop.scale.setScalar(Math.min(1, k * 3));
        drop.position.y = h * (0.716 - 0.058 * Math.max(0, (k - 0.6) / 0.4) ** 2);
      },
    };
  },
  // ---------- the hospital room (content/maps/szpital.yaml) ----------
  /** his bed, the pillow at +z: someone lies under the blanket, his feet toward the window */
  sickbed(_def, g) {
    const steel = M.metal, linen = new THREE.MeshStandardMaterial({ color: 0x9aa2a5, roughness: 0.95 }), wool = new THREE.MeshStandardMaterial({ color: 0x5f7680, roughness: 1 });
    g.add(box(0.96, 0.1, 2.1, steel, 0, 0.42, 0), box(0.94, 0.16, 2.06, linen, 0, 0.52, 0));
    for (const x of [-0.44, 0.44]) for (const z of [-0.98, 0.98]) g.add(box(0.05, 0.42, 0.05, steel, x, 0, z));
    // the rail at his feet
    for (const y of [0.62, 0.78, 0.94]) { const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.94, 12), steel); rail.rotation.z = Math.PI / 2; rail.position.set(0, y, -1.05); g.add(rail); }
    for (const x of [-0.47, 0.47]) { const post = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 12), steel); post.position.set(x, 0.67, -1.05); g.add(post); }
    // the blanket, over two legs and two feet
    const geo = new THREE.PlaneGeometry(1.06, 1.75, 60, 90).rotateX(-Math.PI / 2), p = geo.attributes.position as THREE.BufferAttribute;
    const lump = (x: number, z: number, cx: number, cz: number, w: number, l: number) => Math.exp(-(((x - cx) / w) ** 2) - ((z - cz) / l) ** 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), side = THREE.MathUtils.smoothstep(Math.abs(x), 0.42, 0.53);
      const legs = 0.09 * (Math.exp(-(((x + 0.13) / 0.1) ** 2)) + Math.exp(-(((x - 0.13) / 0.1) ** 2)));
      const feet = 0.075 * (lump(x, z, -0.12, -0.66, 0.095, 0.15) + lump(x, z, 0.12, -0.66, 0.095, 0.15)), folds = 0.007 * Math.sin(x * 21 + z * 9) + 0.005 * Math.sin(z * 31 - x * 12);
      p.setY(i, 0.705 + (legs + feet + folds) * (1 - side) - side * 0.22);
    }
    geo.computeVertexNormals();
    wool.side = THREE.DoubleSide;
    const blanket = new THREE.Mesh(geo, wool);
    blanket.position.z = -0.12;
    blanket.castShadow = blanket.receiveShadow = true;
    g.add(blanket);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a long black coat on a peg, on whatever is behind it; faces +z */
  hungcoat(_def, g) {
    const cloth = new THREE.MeshStandardMaterial({ color: 0x1b1c22, roughness: 0.9, side: THREE.DoubleSide }), lining = new THREE.MeshStandardMaterial({ color: 0x3a2a2c, roughness: 0.95, side: THREE.DoubleSide }), brass = new THREE.MeshStandardMaterial({ color: 0xb98a3c, roughness: 0.35, metalness: 0.8 });
    const ease = THREE.MathUtils.smoothstep, hung = (...a: HungArgs) => hungCloth(g, ...a);
    g.add(box(0.12, 0.05, 0.02, M.darkMetal, 0, 1.83, 0.01), box(0.02, 0.02, 0.1, M.darkMetal, 0, 1.845, 0.05));
    hung(1.82, 1.2, v => 0.06 + 0.15 * ease(v, 0, 0.13) + 0.05 * v, v => 0.035 + 0.05 * ease(v, 0, 0.2) + 0.02 * v, 0.1, cloth, 0, 0.11);
    hung(1.845, 0.1, v => 0.07 + 0.03 * v, v => 0.05 + 0.015 * v, 0.02, lining, 0, 0.11);
    for (const s of [-1, 1]) hung(1.7, 0.66, v => 0.055 - 0.008 * v, v => 0.058 - 0.01 * v, 0.06, cloth, s * 0.2, 0.12, s * 0.06);
    // two rows of railway buttons
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.013, 12, 8), brass); b.position.set(s * 0.05, 1.6 - i * 0.13, 0.205); g.add(b); }
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a coat stand with a child's jacket and his yellow hat on it, and his father's fedora; faces +z */
  coatstand(_def, g) {
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3324, roughness: 0.6 });
    const rod = (r: number, l: number, x: number, y: number, z: number, rx = 0, rz = 0) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 16), wood); m.position.set(x, y, z); m.rotation.set(rx, 0, rz); m.castShadow = true; g.add(m); };
    rod(0.022, 1.7, 0, 0.87, 0);
    rod(0.19, 0.035, 0, 0.018, 0);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.034, 20, 14), wood); knob.position.y = 1.74; g.add(knob);
    // four arms, each tipped up at the end
    for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { rod(0.012, 0.17, x * 0.08, 1.6, z * 0.08, z * 1.05, -x * 1.05); rod(0.012, 0.07, x * 0.155, 1.665, z * 0.155); }
    // the jacket hangs from the front arm by its loop: narrow at the collar, shoulders falling away, open folds at the hem
    const cloth = new THREE.MeshStandardMaterial({ color: 0x33475a, roughness: 0.95, side: THREE.DoubleSide }), lining = new THREE.MeshStandardMaterial({ color: 0x9a3b34, roughness: 0.95, side: THREE.DoubleSide });
    const hung = (...a: HungArgs) => hungCloth(g, ...a);
    const ease = THREE.MathUtils.smoothstep;
    hung(1.6, 0.56, v => 0.05 + 0.125 * ease(v, 0, 0.22) + 0.02 * v, v => 0.035 + 0.045 * ease(v, 0, 0.3), 0.09, cloth);
    hung(1.625, 0.09, v => 0.062 + 0.02 * v, v => 0.05 + 0.012 * v, 0.02, lining);
    for (const s of [-1, 1]) hung(1.5, 0.45, v => 0.045 - 0.008 * v, v => 0.05 - 0.01 * v, 0.06, cloth, s * 0.155, 0.15, s * 0.09);
    // the zip and two buttons of light on it
    g.add(box(0.012, 0.44, 0.008, M.metal, 0, 1.06, 0.236));
    // the hat, on the side arm nearer the bed
    const h = hat('bobble', KUBA);
    h.position.set(-0.165, 1.62, 0.01); h.rotation.set(0.12, 0.3, 0.22); h.scale.multiplyScalar(1.05);
    const his = hat('fedora', '#3b322b', '#17120f');
    his.position.set(0.17, 1.63, 0.01); his.rotation.set(0.1, -0.3, -0.24);
    g.add(h, his);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** the giant, as it really is: a small screen on a pole, one red line (see world/colossus) */
  monitor(_def, g) {
    const trace = new Trace(), it = new THREE.Group();
    g.add(box(0.05, 1.2, 0.05, M.metal), box(0.5, 0.04, 0.5, M.darkMetal), box(0.66, 0.5, 0.1, M.paint(0x6b7076), 0, 1.12, -0.06));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.93), new THREE.MeshBasicMaterial({ map: monitorFace(), fog: false }));
    face.position.set(0, -0.1, -0.02);
    it.add(face, trace.mesh);
    it.scale.setScalar(0.5);
    it.position.set(0, 1.42, 0.01);
    g.add(it);
    return { colliders: [], anchors: [], occluder: false, update: t => { trace.draw(0.016, 0.2, t / BEAT); trace.light(1 + heartbeat(t) * 0.7); } };
  },

  /** the window of the room: the Palace in the rain, early in the morning; size [width, height]; faces +z */
  wardwindow(def, g) {
    const [w, h] = def.size ?? [2.8, 1.7], view = wardView(), frame = M.paint(0x8d9694);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: view.texture, color: 0xb4b4b4, fog: false }));
    glass.position.y = h / 2;
    g.add(glass);
    for (const x of [-w / 2, 0, w / 2]) g.add(box(0.07, h, 0.08, frame, x, 0, 0.02));
    for (const y of [-0.035, h - 0.035]) g.add(box(w + 0.07, 0.07, 0.08, frame, 0, y, 0.02));
    g.add(box(w + 0.3, 0.05, 0.26, frame, 0, -0.09, 0.1));
    let next = 0;
    return { colliders: [], anchors: [], occluder: false, update: t => { if (t > next) { next = t + 0.05; view.draw(t); } } };
  },

  // ---------- things to inspect (content/puzzles.yaml). `mended`: how it looks once solved ----------
  /** a steel locker with a lock; size [width, depth, height]; faces +z */
  locker(def, g) {
    const [w, d, h] = def.size ?? [0.9, 0.55, 1.9], steel = M.paint(0x46524e);
    g.add(box(w, h, d - 0.04, M.paint(0x2c3432), 0, 0, -0.02));
    const door = new THREE.Group(), leaf = box(w - 0.06, h - 0.1, 0.04, steel, (w - 0.06) / 2, 0.05, 0);
    door.position.set(-w / 2 + 0.03, 0, d / 2 - 0.02);
    door.add(leaf);
    for (let i = 0; i < 4; i++) door.add(box(w * 0.45, 0.025, 0.05, M.darkMetal, w / 2 - 0.03, h - 0.35 - i * 0.07, 0));
    door.add(box(0.3, 0.12, 0.08, M.metal, w * 0.62, h * 0.52, 0.02));
    g.add(door);
    g.userData.mended = () => { door.rotation.y = -1.1; };
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** the torn tram map on a wall; size [width, height]; faces +z */
  poster(def, g) {
    const [w, h] = def.size ?? [1.5, 1.12];
    const tex = (whole: boolean) => { const t = new THREE.CanvasTexture(posterTexture(whole)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const mat = new THREE.MeshStandardMaterial({ map: tex(false), roughness: 0.9, transparent: true });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(0, h / 2, 0.02);
    g.add(m);
    g.userData.mended = () => { mat.map = tex(true); mat.needsUpdate = true; };
    return { colliders: [], anchors: [], occluder: false };
  },

  /** Kasia's radio: an old army transceiver with a microphone, a green light over its dial; stands on something */
  radio(_def, g) {
    thing(g, 'radio', [1.7, 1.7, 1.7]);
    const mat = M.glow(0x4ad080, 1.2);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), mat);
    eye.position.set(-0.17, 0.215, 0.215);
    g.add(eye);
    return { colliders: [], anchors: [], occluder: false, update: t => mat.color.setRGB(0.3, 0.85, 0.5).multiplyScalar(1.4 + 0.6 * Math.sin(t * 11) * Math.sin(t * 3.7)) };
  },

  /** shelves of books; size [width, depth, height]; faces +z */
  bookshelf(def, g) {
    const [w, d, h] = def.size ?? [1.8, 0.4, 2.1], r = rng(def.seed ?? 4);
    g.add(box(w, h, 0.05, M.woodDark, 0, 0, -d / 2 + 0.03));
    for (const x of [-w / 2 + 0.03, w / 2 - 0.03]) g.add(box(0.06, h, d, M.wood, x, 0, 0));
    const rows = 5, gap = h / rows, colors = [0x4a2424, 0x2c3a34, 0x3c3324, 0x28304a, 0x532f22, 0x6a5a3a, 0x43283a];
    for (let k = 0; k <= rows; k++) g.add(box(w, 0.04, d, M.wood, 0, Math.min(h - 0.04, k * gap), 0));
    for (let k = 0; k < rows; k++) for (let x = -w / 2 + 0.1; x < w / 2 - 0.12;) {
      const t = 0.05 + r() * 0.06, bh = gap * (0.6 + r() * 0.25);
      if (r() > 0.08) { const b = box(t, bh, d * 0.7, M.paint(colors[Math.floor(r() * colors.length)]), x + t / 2, k * gap + 0.04, 0); if (r() < 0.12) b.rotation.z = 0.16; g.add(b); }
      x += t + 0.008;
    }
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)], anchors: [{ pos: local(def, 0, h, 0.8), color: 0xffb060, intensity: 5, distance: 5 }], occluder: false };
  },

  /** a pharmacy cabinet, white, its open shelves full of bottles and boxes; size [width, depth, height]; faces +z */
  /** the front of the archive in the city wall, looking to +z: an open arched door in the middle with shelves going back
   *  behind it, and tall niches full of books on both sides. What is behind the front is only seen, not walked into */
  archive(def, g) {
    const [w, d, h] = def.size ?? [19, 3.4, 4.6], r = rng(def.seed ?? 3), T = 0.45;
    const brick = M.paint(0x7a3a2a), brickDark = M.paint(0x6a3024), stone = M.paint(0x9a8468);
    // [middle, width, foot, height to the top of the arch]
    const door = [0, 2.3, 0, 3.1], niches = [-8, -5.9, -4.1, -2.4, 2.4, 5.9, 8].map(x => [x, Math.abs(x) > 5 ? 1.5 : 1.15, 0.45, 3.0]).filter(([x, nw]) => Math.abs(x) + nw / 2 < w / 2 - 0.2);
    const arch = <P extends THREE.Path>(p: P, [x, aw, y, top]: number[], grow = 0) => {
      const a = aw / 2 + grow;
      p.moveTo(x - a, y); p.lineTo(x - a, top - aw / 2); p.absarc(x, top - aw / 2, a, Math.PI, 0, true); p.lineTo(x + a, y); p.closePath();
      return p;
    };
    const face = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => new THREE.Vector2(x, y)));
    // (a hole may not touch the edge)
    for (const o of [[door[0], door[1], 0.01, door[3]], ...niches]) face.holes.push(arch(new THREE.Path(), o));
    const front = new THREE.Mesh(new THREE.ExtrudeGeometry(face, { depth: T, bevelEnabled: false, curveSegments: 10 }), brick);
    front.position.z = -T; front.castShadow = front.receiveShadow = true;
    g.add(front);
    for (const o of [door, ...niches]) {
      const rim = arch(new THREE.Shape(), o, 0.14);
      rim.holes.push(arch(new THREE.Path(), [o[0], o[1], o[2] + 0.01, o[3]]));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(rim, { depth: 0.07, bevelEnabled: false, curveSegments: 10 }), o === door ? stone : brickDark);
      m.castShadow = true; g.add(m);
    }
    for (const [x, nw, y, top] of niches) {
      const books = bookRows(nw + 0.1, top - y, 0.34, 6, 11 + Math.round(x * 10) + 100);
      books.position.set(x, y, -T - 0.05); g.add(books, box(nw + 0.3, 0.1, 0.3, stone, x, y - 0.1, 0));
    }
    // bricks that stand out a little
    const loose: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 150; i++) {
      const x = (r() - 0.5) * (w - 0.4), y = 0.15 + Math.floor(r() * ((h - 0.4) / 0.14)) * 0.14;
      if ([door, ...niches].some(o => Math.abs(x - o[0]) < o[1] / 2 + 0.35 && y < o[3] + 0.3)) continue;
      loose.push(new THREE.BoxGeometry(0.3, 0.11, 0.05).translate(x, y, 0.005));
    }
    g.add(new THREE.Mesh(mergeGeometries(loose), brickDark));
    // the hall behind the door: boards, shelves on both sides and at the far end, a lamp
    const hall = door[1] + 0.5;
    g.add(box(hall + 0.6, 0.02, d, M.wood, 0, 0, -d / 2));
    for (const s of [-1, 1]) {
      const side = bookRows(d - T, 3.2, 0.34, 7, 40 + s);
      side.rotation.y = -s * Math.PI / 2; side.position.set(s * (hall / 2 + 0.1), 0.02, -(d + T) / 2); g.add(side);
    }
    const end = bookRows(hall + 0.4, 3.2, 0.34, 7, 57);
    end.position.set(0, 0.02, -d + 0.1); g.add(end);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10), M.glow(0xffb860, 2));
    lamp.position.set(0, 2.45, -1.5); g.add(lamp, box(0.02, h - 2.6, 0.02, M.darkMetal, 0, 2.55, -1.5));
    // flat roof, a cornice, battlements
    g.add(box(w, 0.16, d, brickDark, 0, h, -d / 2), box(w + 0.1, 0.18, T + 0.2, stone, 0, h, -T / 2));
    for (let x = -w / 2 + 0.45; x <= w / 2 - 0.4; x += 1.3) g.add(box(0.75, 0.6, T, brick, x, h + 0.18, -T / 2));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.72), new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text ?? tr('ARCHIWUM')), 0xffdca0, { width: 768, height: 184 }), toneMapped: false }));
    sign.position.set(0, 3.86, 0.09); g.add(sign, box(3.16, 0.86, 0.06, M.woodDark, 0, 3.43, 0.03));
    return {
      colliders: [],
      anchors: [
        { pos: local(def, 0, 2.3, 0.9), color: 0xffb060, intensity: 7, distance: 8 },
        ...[-5.5, 5.5].map(x => ({ pos: local(def, x, 2.6, 1.5), color: 0xffa858, intensity: 5, distance: 7 })),
      ],
      occluder: false,
    };
  },
  /** a stretch of the city wall with an open gateway in the middle, looking to +z; `text` over the arch; size [width, height].
   *  The way through is an exit on the map */
  gateway(def, g) {
    const [w, h] = def.size ?? [5, 4.2], T = 0.45, brick = M.paint(0x7a3a2a), stone = M.paint(0x9a8468), a = 1.3, top = 3.05;
    const arch = <P extends THREE.Path>(p: P, r: number, y: number) => { p.moveTo(-r, y); p.lineTo(-r, top - a); p.absarc(0, top - a, r, Math.PI, 0, true); p.lineTo(r, y); p.closePath(); return p; };
    const face = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => new THREE.Vector2(x, y)));
    face.holes.push(arch(new THREE.Path(), a, 0.01));
    const rim = arch(new THREE.Shape(), a + 0.18, 0);
    rim.holes.push(arch(new THREE.Path(), a, 0.01));
    const cut = (s: THREE.Shape, depth: number, m: THREE.Material, z: number) => { const x = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 12 }), m); x.position.z = z; x.castShadow = x.receiveShadow = true; g.add(x); };
    cut(face, T, brick, -T); cut(rim, 0.08, stone, 0);
    // the passage under the wall, and the night at its other end
    g.add(box(0.3, top, 2.6, brick, -a - 0.15, 0, -T - 1.3), box(0.3, top, 2.6, brick, a + 0.15, 0, -T - 1.3), box(2 * a + 0.6, 0.2, 2.6, brick, 0, top, -T - 1.3), box(2 * a, 0.02, 2.6 + T, M.rock, 0, 0, -T / 2 - 1.3));
    const night = new THREE.Mesh(new THREE.PlaneGeometry(2 * a, top), new THREE.MeshBasicMaterial({ color: 0x2c3444 }));
    night.position.set(0, top / 2, -T - 2.55); g.add(night);
    for (let x = -w / 2 + 0.45; x <= w / 2 - 0.4; x += 1.3) g.add(box(0.75, 0.6, T, brick, x, h, -T / 2));
    if (def.text) {
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.6), new THREE.MeshBasicMaterial({ map: neonText(say(def, def.text), 0xffdca0, { width: 768, height: 164 }), toneMapped: false }));
      sign.position.set(0, 3.68, 0.09); g.add(sign, box(2.94, 0.72, 0.06, M.woodDark, 0, 3.32, 0.03));
    }
    return { colliders: [], anchors: [{ pos: local(def, 0, 2.4, 1), color: 0xffb060, intensity: 6, distance: 8 }], occluder: false };
  },
  /** a post with a wooden finger board that points along +x; `text` is where to */
  signpost(def, g) {
    const c = document.createElement('canvas'), x = c.getContext('2d')!;
    c.width = 768; c.height = 176;
    x.fillStyle = '#e8dcc0'; x.fillRect(0, 0, 768, 176);
    x.fillStyle = '#2a1a14'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const text = say(def, def.text ?? '');
    let px = 112;
    do x.font = `600 ${px}px Oswald, sans-serif`; while (x.measureText(text).width > 640 && (px -= 4) > 20);
    x.fillText(text, 360, 94);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const L = 1.9, H = 0.44, tip = 0.28, y = 1.75;
    const board = (grow: number) => new THREE.Shape(([[-L / 2, -H / 2], [L / 2 - tip, -H / 2], [L / 2, 0], [L / 2 - tip, H / 2], [-L / 2, H / 2]] as const).map(([a, b]) => new THREE.Vector2(a + Math.sign(a) * grow, b + Math.sign(b) * grow)));
    const face = new THREE.ShapeGeometry(board(0)), uv = face.attributes.uv, at = face.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, at.getX(i) / L + 0.5, at.getY(i) / H + 0.5);
    const front = new THREE.Mesh(face, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35 }));
    front.position.set(0.3, y, 0.125);
    const back = new THREE.Mesh(new THREE.ExtrudeGeometry(board(0.04), { depth: 0.06, bevelEnabled: false }), M.woodDark);
    back.position.set(0.3, y, 0.06); back.castShadow = true;
    g.add(front, back, box(0.1, 2.15, 0.1, M.wood));
    return { colliders: [rotatedBox(def.at[0], def.at[1], 0.2, 0.2, 0)], anchors: [], occluder: false };
  },
  /** light that falls out of an open doorway along +z and breathes slowly: this way. `size` [width, length, height] */
  doorlight(def, g) {
    const [w, d, h] = def.size ?? [2.2, 3.2, 3], color = new THREE.Color(def.color ?? '#a8c8ff');
    const sheet = (wide: number, long: number, spread: number, strength: number) => {
      // bright at the door, nothing at the far end and at the sides
      const geo = new THREE.PlaneGeometry(1, 1, 12, 12), p = geo.attributes.position, col = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) * 2, v = p.getY(i) + 0.5, k = strength * (1 - v) ** 1.6 * (1 - Math.abs(u) ** 3);
        p.setXYZ(i, (u * wide * (1 + spread * v)) / 2, v * long, 0);
        col.set([color.r * k, color.g * k, color.b * k], i * 3);
      }
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    };
    const ground = sheet(w, d, 0.5, 0.85), glow = sheet(w * 0.96, h, 0, 0.75);
    ground.rotation.x = Math.PI / 2; ground.position.y = 0.03;
    glow.position.z = -0.5;
    g.add(ground, glow);
    const mats = [ground.material, glow.material];
    return { colliders: [], anchors: [], occluder: false, update: t => { for (const m of mats) m.opacity = 0.8 + 0.2 * Math.sin(t * 1.6); } };
  },
  /** books in piles on the ground, some fallen over: `size` is how far they spread */
  bookpile(def, g) {
    const [w, d] = def.size ?? [1.1, 0.8], r = rng(def.seed ?? 5), pages = M.paint(0xc8b890);
    for (let i = 0; i < Math.max(2, Math.round(w * d * 4)); i++) {
      const x = (r() - 0.5) * (w - 0.3), z = (r() - 0.5) * (d - 0.25), n = 2 + Math.floor(r() * 7);
      for (let k = 0, y = 0; k < n; k++) {
        const t = 0.04 + r() * 0.05, bw = 0.2 + r() * 0.09, b = new THREE.Group();
        b.add(box(bw, t, 0.3, M.paint(BOOKS[Math.floor(r() * BOOKS.length)])), box(bw - 0.01, t * 0.65, 0.31, pages, 0.012, t * 0.17, 0));
        b.position.set(x + (r() - 0.5) * 0.05, y, z + (r() - 0.5) * 0.05); b.rotation.y = r() * 0.9 - 0.45; g.add(b); y += t;
      }
    }
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), low: true }], anchors: [], occluder: false };
  },
  medshelf(def, g) {
    const [w, d, h] = def.size ?? [1.6, 0.36, 2], r = rng(def.seed ?? 5), white = M.paint(0x6f8a80), rows = 5, gap = (h - 0.1) / rows;
    g.add(box(w, h, 0.04, M.paint(0x3a4a45), 0, 0, -d / 2 + 0.02));
    for (const x of [-w / 2 + 0.025, w / 2 - 0.025]) g.add(box(0.05, h, d, white, x, 0, 0));
    for (let k = 0; k <= rows; k++) g.add(box(w, 0.035, d, white, 0, k * gap + 0.02, 0));
    const colors = [0x7a3a14, 0x7a3a14, 0x8a5a24, 0x3a6a8a, 0x5a7a3a, 0xb8b4a4];
    for (let k = 0; k < rows; k++) for (let x = -w / 2 + 0.12; x < w / 2 - 0.1; x += 0.13 + r() * 0.05) {
      const y = k * gap + 0.055;
      if (r() < 0.14) continue;
      if (r() < 0.25) { g.add(box(0.11, 0.1 + r() * 0.08, 0.12, M.paint([0xc9c4b4, 0x9ab4aa, 0xb86a5a][Math.floor(r() * 3)]), x, y, 0.02)); continue; }
      const b = bottle(colors[Math.floor(r() * colors.length)]);
      b.position.set(x, y, 0.02 + r() * 0.05); b.scale.setScalar(0.85 + r() * 0.4);
      g.add(b);
    }
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** shelves of what people have lost: suitcases, bags, umbrellas, hats, a clock; size [width, depth, height]; faces +z */
  lostshelf(def, g) {
    const [w, d, h] = def.size ?? [2.4, 0.5, 2.1], r = rng(def.seed ?? 3), rows = 4, gap = h / rows;
    for (const x of [-w / 2 + 0.03, 0, w / 2 - 0.03]) g.add(box(0.06, h, d, M.wood, x, 0, 0));
    for (let k = 0; k <= rows; k++) g.add(box(w, 0.04, d, M.wood, 0, Math.min(h - 0.04, k * gap), 0));
    g.add(box(w, h, 0.03, M.woodDark, 0, 0, -d / 2 + 0.02));
    const colors = [0x5a3424, 0x2e3a44, 0x4a4a3a, 0x6a2a2a, 0x3a2e3c, 0x7a6244];
    for (let k = 0; k < rows; k++) for (let x = -w / 2 + 0.12; x < w / 2 - 0.3;) {
      const c = M.paint(colors[Math.floor(r() * colors.length)]), kind = r(), y = k * gap + 0.04;
      if (kind < 0.45) {
        const sw = 0.34 + r() * 0.16, sh = gap * (0.5 + r() * 0.22);
        g.add(box(sw, sh, d * 0.55, c, x + sw / 2, y, 0.03), box(sw * 0.3, 0.025, 0.03, M.darkMetal, x + sw / 2, y + sh, 0.06));
        for (const o of [0.25, 0.75]) g.add(box(0.035, sh, d * 0.56, M.woodDark, x + sw * o, y, 0.032));
        x += sw + 0.05;
      } else if (kind < 0.65) {
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.012, 24), c), top = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.1, 20), c);
        brim.position.set(x + 0.16, y + 0.01, 0.04); top.position.set(x + 0.16, y + 0.06, 0.04); g.add(brim, top);
        x += 0.36;
      } else if (kind < 0.85) {
        for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.012, d * 0.9, 8), c); b.rotation.x = Math.PI / 2; b.position.set(x + 0.05 + i * 0.07, y + 0.03 + (i % 2) * 0.04, 0.02); g.add(b); }
        x += 0.28;
      } else x += 0.2;
      // a paper label on the edge of the shelf
      g.add(box(0.07, 0.035, 0.005, M.paint(0xb8b09a), x - 0.1, k * gap + 0.003, d / 2));
    }
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** a hotel's board of keys: hooks 1 to 9, a brass key on each; the seventh has a red thread; size [width, height]; faces +z */
  keyrack(def, g) {
    const [w, h] = def.size ?? [1.5, 1], brass = new THREE.MeshStandardMaterial({ color: 0xb08a48, metalness: 0.8, roughness: 0.35 });
    g.add(box(w, h, 0.05, M.woodDark, 0, 0, 0), box(w + 0.08, 0.05, 0.08, M.wood, 0, h, 0), box(w + 0.08, 0.05, 0.08, M.wood, 0, -0.05, 0));
    for (let i = 0; i < 9; i++) {
      const x = ((i % 3) - 1) * w * 0.31, y = h - 0.14 - Math.floor(i / 3) * h * 0.31, c = document.createElement('canvas'), q = c.getContext('2d')!;
      c.width = c.height = 64;
      q.fillStyle = '#c8bfa4'; q.fillRect(0, 0, 64, 64); q.fillStyle = '#2a2018'; q.font = '600 46px Oswald, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(String(i + 1), 32, 34);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 })); plate.position.set(x - 0.1, y, 0.03);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.006, 8, 18), brass); ring.position.set(x + 0.04, y - 0.03, 0.045);
      g.add(plate, ring, box(0.013, 0.11, 0.01, brass, x + 0.04, y - 0.165, 0.045), box(0.035, 0.022, 0.01, brass, x + 0.052, y - 0.16, 0.045));
      if (i === 6) g.add(box(0.012, 0.16, 0.012, M.paint(0xb3202c), x + 0.075, y - 0.17, 0.05));
    }
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a yarn shop's pigeonholes, full of balls of wool (none of them red: that one ran off); size [width, depth, height]; faces +z */
  yarnshelf(def, g) {
    const [w, d, h] = def.size ?? [2.4, 0.36, 2.1], r = rng(def.seed ?? 5), cols = Math.max(2, Math.round(w / 0.5)), rows = 5, cw = w / cols, gap = h / rows;
    g.add(box(w, h, 0.03, M.woodDark, 0, 0, -d / 2 + 0.02));
    for (let i = 0; i <= cols; i++) g.add(box(0.035, h, d, M.wood, -w / 2 + i * cw, 0, 0));
    for (let k = 0; k <= rows; k++) g.add(box(w, 0.035, d, M.wood, 0, Math.min(h - 0.035, k * gap), 0));
    const colors = [0x5a6a7a, 0x7a4a5a, 0x4a6a54, 0x8a7a68, 0x6a5a7a, 0x9a8f84, 0x3a4658, 0x8a6e34], ball = new THREE.SphereGeometry(0.075, 14, 10);
    for (let k = 0; k < rows; k++) for (let i = 0; i < cols; i++) {
      if (r() < 0.12) continue;
      const wool = new THREE.MeshStandardMaterial({ color: colors[Math.floor(r() * colors.length)], roughness: 1 }), n = 3 + Math.floor(r() * 4);
      const heap = new THREE.InstancedMesh(ball, wool, n), at = new THREE.Matrix4();
      for (let b = 0; b < n; b++) heap.setMatrixAt(b, at.makeTranslation(-w / 2 + (i + 0.5) * cw + ((b % 3) - 1) * cw * 0.27, k * gap + 0.11 + Math.floor(b / 3) * 0.12, 0.05));
      g.add(heap);
    }
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** a framed photograph: a couple dancing under paper lanterns, each with one red glove, the number seven on his back;
   *  size [width, height]; faces +z */
  photo(def, g) {
    const [w, h] = def.size ?? [0.8, 0.6], c = document.createElement('canvas'), x = c.getContext('2d')!;
    c.width = 512; c.height = 384;
    const sky = x.createLinearGradient(0, 0, 0, 384); sky.addColorStop(0, '#2c2620'); sky.addColorStop(1, '#8d7f68');
    x.fillStyle = sky; x.fillRect(0, 0, 512, 384);
    for (let i = 0; i < 9; i++) { x.fillStyle = 'rgba(232,214,178,0.8)'; x.beginPath(); x.ellipse(28 + i * 57, 42 + 14 * Math.sin(i * 1.4), 11, 14, 0, 0, 7); x.fill(); }
    x.fillStyle = '#5a4f40'; x.fillRect(0, 312, 512, 72);
    const limb = (color: string, wide: number, ...p: number[]) => { x.strokeStyle = color; x.lineWidth = wide; x.lineCap = x.lineJoin = 'round'; x.beginPath(); x.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) x.lineTo(p[i], p[i + 1]); x.stroke(); };
    // he, his back to us
    limb('#1d1a18', 26, 212, 230, 200, 330); limb('#1d1a18', 26, 232, 230, 244, 332);
    x.fillStyle = '#1d1a18'; x.beginPath(); x.roundRect(188, 130, 66, 112, 16); x.fill();
    limb('#1d1a18', 18, 194, 148, 160, 178, 148, 132); limb('#1d1a18', 18, 248, 150, 288, 178);
    x.fillStyle = '#b79b7c'; x.beginPath(); x.arc(221, 106, 21, 0, 7); x.fill(); x.fillStyle = '#17120f'; x.beginPath(); x.arc(221, 100, 22, Math.PI, 0); x.fill();
    x.fillStyle = '#e6dcc4'; x.fillRect(204, 160, 34, 40); x.fillStyle = '#17120f'; x.font = '700 36px Oswald, sans-serif'; x.textAlign = 'center'; x.fillText('7', 221, 193);
    // she, her skirt swinging
    x.fillStyle = '#cfc0a2'; x.beginPath(); x.moveTo(284, 150); x.lineTo(322, 150); x.lineTo(330, 212); x.quadraticCurveTo(392, 288, 380, 306); x.quadraticCurveTo(318, 322, 262, 300); x.quadraticCurveTo(280, 250, 280, 212); x.fill();
    limb('#b79b7c', 11, 300, 304, 294, 340); limb('#b79b7c', 11, 330, 306, 346, 336); limb('#b79b7c', 12, 318, 156, 352, 132, 372, 96);
    x.fillStyle = '#b79b7c'; x.beginPath(); x.arc(303, 122, 19, 0, 7); x.fill(); x.fillStyle = '#3a2418'; x.beginPath(); x.arc(307, 114, 21, Math.PI * 0.9, Math.PI * 2.1); x.fill();
    // the only colour somebody painted in
    for (const [gx, gy] of [[148, 128], [374, 92]]) { x.fillStyle = '#b3202c'; x.beginPath(); x.arc(gx, gy, 13, 0, 7); x.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25 }));
    pic.position.set(0, h / 2, 0.035);
    g.add(pic, box(w + 0.12, h + 0.12, 0.05, M.wood, 0, -0.06, 0));
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a cloakroom rail with coats on numbered hooks, one of them (`text`) always empty;
   *  size [width, height]; faces +z */
  coatrack(def, g) {
    const [w, h] = def.size ?? [4, 1.9], n = Math.max(3, Math.round(w / 0.32)), r = rng(def.seed ?? 7), empty = Number(def.text ?? 0);
    g.add(box(w, 0.045, 0.045, M.metal, 0, h, 0));
    for (const x of [-w / 2, w / 2]) g.add(box(0.05, h + 0.05, 0.05, M.metal, x, 0, 0), box(0.05, 0.04, 0.5, M.metal, x, 0, 0));
    const colors = [0x2a2e38, 0x3a322c, 0x1f2a3a, 0x4a443c, 0x30222a, 0x26342e, 0x55504a];
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + (i + 0.5) * (w / n), no = i + 1;
      const tag = new THREE.Mesh(new THREE.CircleGeometry(0.055, 20), new THREE.MeshBasicMaterial({ map: neonText(String(no), no === empty ? 0xff5a50 : 0xd8c8a0, { width: 64, height: 64 }), toneMapped: false }));
      tag.position.set(x, h + 0.1, 0.03); g.add(tag, box(0.02, 0.1, 0.02, M.darkMetal, x, h - 0.08, 0));
      if (no === empty || r() < 0.08) continue;
      // shoulders narrow, hem a little wider, hanging sideways on the rail
      const long = 0.95 + r() * 0.3, cloth = new THREE.MeshStandardMaterial({ color: colors[Math.floor(r() * colors.length)], roughness: 0.95 });
      const coat = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.17, long, 14, 1), cloth);
      coat.scale.set(0.62, 1, 1.5); coat.position.set(x, h - 0.12 - long / 2, 0); coat.rotation.y = (r() - 0.5) * 0.4;
      const yoke = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), cloth); yoke.scale.set(0.62, 0.7, 1.5); yoke.position.set(x, h - 0.12, 0); yoke.rotation.y = coat.rotation.y;
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, long * 0.5, 4, 10), cloth); arm.position.set(x, h - 0.42, 0.15); arm.rotation.x = -0.1;
      for (const m of [coat, yoke, arm]) { m.castShadow = m.receiveShadow = true; g.add(m); }
    }
    return { colliders: [rotatedBox(def.at[0], def.at[1], w, 0.45, def.rot ?? 0)], anchors: [], occluder: false };
  },

  /** two glasses of tea in metal holders, a pot between them; `at` y is the table's height; faces both sides of the table */
  teaset(_def, g) {
    const tin = new THREE.MeshStandardMaterial({ color: 0x9a9da4, metalness: 0.75, roughness: 0.35 }), tea = new THREE.MeshStandardMaterial({ color: 0x8a3a10, roughness: 0.1, emissive: 0x2a0e04 }), glass = new THREE.MeshStandardMaterial({ color: 0xe0ece8, transparent: true, opacity: 0.28, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }), china = new THREE.MeshStandardMaterial({ color: 0xa8a294, roughness: 0.4 });
    for (const s of [-1, 1]) {
      const at = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, dx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(s * 0.06 + dx, y, s * 0.2); o.castShadow = m !== glass; g.add(o); return o; };
      at(new THREE.CylinderGeometry(0.075, 0.055, 0.012, 24), china, 0.008);
      at(new THREE.CylinderGeometry(0.034, 0.03, 0.085, 18), tea, 0.06);
      at(new THREE.CylinderGeometry(0.038, 0.034, 0.12, 18, 1, true), glass, 0.075);
      at(new THREE.CylinderGeometry(0.041, 0.038, 0.05, 18, 1, true), tin, 0.042);
      at(new THREE.TorusGeometry(0.024, 0.005, 8, 16), tin, 0.05, 0.062);
    }
    const pot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 14), china); pot.scale.y = 0.85; pot.position.set(0.25, 0.066, 0); pot.castShadow = true;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), china); knob.position.set(0.25, 0.138, 0);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.018, 0.08, 10), china); spout.position.set(0.17, 0.09, 0); spout.rotation.z = 0.9;
    g.add(pot, knob, spout);
    return { colliders: [], anchors: [], occluder: false };
  },

  /** a small table with old motors for sale, each with its number on a card (`lines`); faces +z */
  motors(def, g) {
    const [w, d, h] = def.size ?? [1.5, 0.6, 0.78], names = def.lines ?? ['6', '8', '9'], paints = [0x7a4030, 0x3c6a72, 0x55603a];
    g.add(box(w, 0.05, d, M.wood, 0, h - 0.05, 0));
    for (const x of [-w / 2 + 0.05, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) g.add(box(0.05, h - 0.05, 0.05, M.woodDark, x, 0, z));
    names.forEach((n, i) => {
      const x = (i - (names.length - 1) / 2) * (w / names.length), m = motor(0.9 + i * 0.2, paints[i % paints.length]);
      m.position.set(x, h, -0.06);
      const c = document.createElement('canvas'), q = c.getContext('2d')!;
      c.width = c.height = 64; q.fillStyle = '#d8ceb0'; q.fillRect(0, 0, 64, 64); q.fillStyle = '#1c1814'; q.font = '700 50px Oswald, sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText(n, 32, 35);
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
      const card = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.17), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 })); card.position.set(x, h + 0.07, d / 2 - 0.05); card.rotation.x = -0.4;
      g.add(m, card);
    });
    return { colliders: [{ ...rotatedBox(def.at[0], def.at[1], w, d, def.rot ?? 0), low: true }], anchors: [{ pos: local(def, 0, h + 0.9, 0.5), color: 0xffc080, intensity: 1.6, distance: 3.5 }], occluder: false };
  },

  /** a medicine bottle; `at` y is the height of what it stands on; `color` tints the glass */
  bottle(def, g) {
    g.add(bottle(new THREE.Color(def.color ?? '#7a3a14').getHex()));
    return { colliders: [], anchors: [], occluder: false };
  },

  /** two stone rings with letters, set in a wall; size [across]; faces +z, `at` y is its middle */
  letterwheel(def, g) {
    const r = (def.size?.[0] ?? 1.5) / 2;
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const x = c.getContext('2d')!;
    x.translate(256, 256); x.fillStyle = '#5f5849'; x.beginPath(); x.arc(0, 0, 254, 0, 7); x.fill();
    x.strokeStyle = '#221d16'; x.lineWidth = 6; for (const q of [250, 188, 126]) { x.beginPath(); x.arc(0, 0, q, 0, 7); x.stroke(); }
    x.fillStyle = '#15110b'; x.textAlign = 'center'; x.textBaseline = 'middle';
    const ring = lang === 'fr' ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : 'AĄBCĆDEĘFGHIJKLŁMNŃOÓPRSŚTUWYZŹŻ';
    [...ring].forEach((l, i) => {
      for (const [q, size, off] of [[218, 34, 0], [156, 26, 5]]) { x.save(); x.rotate(((i + off) / ring.length) * Math.PI * 2); x.font = `600 ${size}px Oswald, sans-serif`; x.fillText(l, 0, -q); x.restore(); }
    });
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const stone = flat(0x5a5346), disc = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.12, 32), [stone, new THREE.MeshStandardMaterial({ map, roughness: 0.95 }), stone]);
    disc.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    g.add(disc);
    return { colliders: [], anchors: [{ pos: local(def, 0, 1.1, 1.9), color: 0xffc080, intensity: 2.4, distance: 5 }], occluder: false };
  },

  /** a fuse box on a post, its cover hanging open; faces +z */
  fusebox(def, g) {
    g.add(box(0.12, 1.1, 0.12, M.darkMetal, 0, 0, -0.04));
    thing(g, 'fuses', [1.6, 1.6, 1.6], c => c.position.set(0, 1.3, 0));
    const lamps = [-0.15, 0, 0.15].map(x => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.035, 10, 8), M.glow(0x3a1410, 1)); m.position.set(x, 1.715, 0); g.add(m); return m; });
    let lit = false;
    g.userData.mended = () => { lit = true; for (const m of lamps) (m.material as THREE.MeshBasicMaterial).color.setRGB(2.4, 1.7, 0.8); };
    const spark = lamps[1].material as THREE.MeshBasicMaterial;
    return {
      colliders: [rotatedBox(def.at[0], def.at[1], 0.6, 0.4, def.rot ?? 0)], anchors: [], occluder: false,
      update: t => { if (!lit) spark.color.setRGB(Math.sin(t * 23) * Math.sin(t * 1.3) > 0.7 ? 2.2 : 0.25, 0.1, 0.08); },
    };
  },

  /** four lamps in a steel panel; faces +z */
  lamppanel(def, g) {
    g.add(box(0.7, 0.5, 0.06, M.metal, 0, 0, 0));
    const lamps = [-0.24, -0.08, 0.08, 0.24].map(x => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), M.glow(0x203828, 1)); m.position.set(x, 0.28, 0.04); g.add(m); return m; });
    let done = false;
    g.userData.mended = () => { done = true; };
    return {
      colliders: [], anchors: [], occluder: false,
      update: t => lamps.forEach((m, i) => { const on = done || Math.floor(t / 0.83) % 6 === i; (m.material as THREE.MeshBasicMaterial).color.setRGB(on ? 0.5 : 0.1, on ? 2 : 0.25, on ? 1 : 0.15); }),
    };
  },
};

export const propKinds = Object.keys(builders);

export function buildProp(def: PropDef): BuiltProp {
  const b = builders[def.kind];
  if (!b) throw new Error(`unknown prop kind "${def.kind}"`);
  const g = new THREE.Group();
  const [x, z, y = 0] = def.at;
  g.position.set(x, y, z);
  g.rotation.y = THREE.MathUtils.degToRad(def.rot ?? 0);
  const out = b(def, g);
  g.userData.kind = def.kind;
  if (def.id) g.name = def.id;
  return { root: g, ...out };
}
