// The street's animals: two breeds of dog (often on a lead), cats in several coats, and underground rats.
// All four models share one skeleton (scripts/animals) whose joints keep the world's axes in the rest pose, and none has
// clips: the legs are solved in code. Each foot stands still on the ground while the body passes over it and then swings
// to its next place, so feet never slide at any speed: a four-beat walk when slow, a trot with diagonal pairs when fast.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { track } from '../platform/files';
import { FILL, loader, soften } from './people';

export interface Animal {
  root: THREE.Group;
  /** where a lead clips on (world position, for the line to the owner's hand) */
  collar: THREE.Object3D;
  /** the crown of its head: where a hand goes */
  crown: THREE.Object3D;
  /** how far from its middle someone kneels to stroke it (metres) */
  room: number;
  /** 0 … 1: being stroked, it holds still and pushes its head up into the hand, and a dog's tail goes faster */
  joy: number;
  /** `speed`: metres a second over the ground; `sit`: 0 standing … 1 sitting (a rat rears up to sniff) */
  update(t: number, dt: number, speed: number, sit?: number): void;
}

const urls = import.meta.glob('./animals/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
type Kind = 'beagle' | 'shepherd' | 'cat' | 'rat';
const models = new Map<Kind, Promise<THREE.Group>>();
function model(kind: Kind) {
  let p = models.get(kind);
  if (!p) {
    p = track(loader.loadAsync(urls[`./animals/${kind}.glb`]).then(g => g.scene));
    p.catch(() => models.delete(kind)); // a failed download may be tried again
    models.set(kind, p);
  }
  return p;
}

interface Build {
  /** how far the body leans back when sitting, how low the hips come (share of their height) */
  lean: number; drop: number;
  /** the front paws leave the ground when it "sits" */
  rears?: boolean;
  tail: 'wag' | 'sway' | 'drag';
  /** head up (+) or down (-) while moving */
  nose: number;
}
const BUILD: Record<Kind, Build> = {
  beagle: { lean: 0.62, drop: 0.52, tail: 'wag', nose: -0.1 },
  shepherd: { lean: 0.66, drop: 0.55, tail: 'wag', nose: -0.12 },
  cat: { lean: 0.8, drop: 0.6, tail: 'sway', nose: -0.12 },
  rat: { lean: 0.65, drop: -0.3, rears: true, tail: 'drag', nose: 0 },
};

/** the coat: colours the red and brown fur of the model and leaves its white alone */
function coat(m: THREE.MeshStandardMaterial, colour?: string) {
  soften(m);
  const soft = m.onBeforeCompile, c = new THREE.Color(colour ?? '#ffffff');
  m.onBeforeCompile = (sh, r) => {
    soft.call(m, sh, r);
    sh.uniforms.coat = { value: c };
    sh.uniforms.dye = { value: colour ? 1 : 0 };
    sh.uniforms.fill = { value: FILL };
    sh.fragmentShader = 'uniform vec3 coat; uniform float dye, fill;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float hi = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), lo = min(diffuseColor.r, min(diffuseColor.g, diffuseColor.b));
        float fur = dye * smoothstep(0.2, 0.42, (hi - lo) / max(hi, 0.001));
        diffuseColor.rgb = mix(diffuseColor.rgb, coat * dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 5.0, fur);`)
      // a little light of their own, as people have
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * fill;');
  };
  m.customProgramCacheKey = () => 'animal';
}

const LEGS = ['BL', 'FL', 'BR', 'FR'] as const;
/** where in the stride each foot lands: walking one after another, trotting in diagonal pairs */
const WALK = { BL: 0, FL: 0.25, BR: 0.5, FR: 0.75 }, TROT = { BL: 0, FR: 0, BR: 0.5, FL: 0.5 };
type P2 = { y: number; z: number };
interface Leg {
  id: typeof LEGS[number]; front: boolean;
  scap?: THREE.Object3D; upper: THREE.Object3D; lower: THREE.Object3D; foot: THREE.Object3D; toe: THREE.Object3D;
  /** at rest, in the animal's space */
  at: Record<'scap' | 'upper' | 'lower' | 'foot' | 'toe', P2>;
}
const ang = (a: P2, b: P2) => Math.atan2(b.y - a.y, b.z - a.z), dist = (a: P2, b: P2) => Math.hypot(b.y - a.y, b.z - a.z);
/** a turn by `r` about the x axis, the way three.js turns: y goes toward z */
const spin = (p: P2, o: P2, r: number): P2 => { const y = p.y - o.y, z = p.z - o.z, c = Math.cos(r), s = Math.sin(r); return { y: o.y + y * c - z * s, z: o.z + y * s + z * c }; };
const { lerp, clamp, smoothstep } = THREE.MathUtils;

class Beast implements Animal {
  readonly root = new THREE.Group();
  readonly collar = new THREE.Object3D();
  readonly crown = new THREE.Object3D();
  readonly room: number;
  joy = 0;
  private wag = 0;
  private b: Record<string, THREE.Object3D> = {};
  private legs: Leg[] = [];
  private rest!: { root: P2; chest: P2 };
  private hip = 0.3;
  private phase = Math.random();
  private v = 0;
  private seed = Math.random() * 10;
  private ready = false;

  constructor(private kind: Kind, private size: number, colour?: string) {
    // until the model is here the lead still needs somewhere to go
    this.collar.position.set(0, 0.35 * size, 0.2 * size);
    this.root.add(this.collar, this.crown);
    this.crown.position.set(0, 0.45 * size, 0.2 * size);
    this.room = { beagle: 0.72, shepherd: 0.95, cat: 0.66, rat: 0.6 }[kind] * size;
    model(kind).then(s => this.build(s, colour)).catch(e => console.warn(e));
  }

  private build(from: THREE.Group, colour?: string) {
    const s = clone(from) as THREE.Group;
    s.scale.setScalar(this.size);
    const at: Record<string, THREE.Vector3> = {};
    s.traverse(o => {
      if ((o as THREE.Bone).isBone) { this.b[o.name] = o; at[o.name] = o.position.clone().add(at[o.parent!.name] ?? new THREE.Vector3()); }
      const k = o as THREE.SkinnedMesh;
      if (!k.isSkinnedMesh) return;
      k.frustumCulled = false; // legs leave the rest pose's box
      k.castShadow = k.receiveShadow = true;
      const m = (k.material as THREE.MeshStandardMaterial).clone();
      if (m.map) m.map.anisotropy = 4;
      coat(m, m.name === 'eye' ? undefined : colour);
      k.material = m;
    });
    for (const id of LEGS) {
      const j = (n: string) => this.b[`${id}_${n}`], front = id[0] === 'F';
      this.legs.push({ id, front, scap: front ? j('Scap') : undefined, upper: j('Upper'), lower: j('Lower'), foot: j('Foot'), toe: j('Toe'),
        at: { scap: at[`${id}_Scap`] ?? at[`${id}_Upper`], upper: at[`${id}_Upper`], lower: at[`${id}_Lower`], foot: at[`${id}_Foot`], toe: at[`${id}_Toe`] } });
    }
    this.rest = { root: at.Root, chest: at.Chest };
    this.hip = at.BL_Upper.y;
    this.b.Neck.add(this.collar);
    this.collar.position.set(0, 0, 0);
    this.b.Head.add(this.crown);
    this.crown.position.set(0, { beagle: 0.05, shepherd: 0.08, cat: 0.05, rat: 0.02 }[this.kind], 0);
    this.root.add(s);
    this.ready = true;
  }

  update(t: number, dt: number, speed: number, sit = 0) {
    if (!this.ready) return;
    const { b, hip, rest } = this, o = BUILD[this.kind];
    this.v += (speed / this.size - this.v) * (1 - Math.exp(-dt * 10));
    const v = this.v, w = smoothstep(v, 0.03, 0.25) * (1 - sit);
    // longer strides when faster, up to what the legs can reach
    const fr = v / Math.sqrt(9.8 * hip), trot = smoothstep(fr, 0.55, 0.85), down = lerp(0.66, 0.42, trot) - smoothstep(fr, 1, 1.8) * 0.08;
    const stride = hip * clamp(1.1 + fr * 1.3, 1.1, 3.4);
    this.phase = (this.phase + dt * v / stride) % 1;
    const beat = this.phase * Math.PI * 4;

    // the body: hips low and back upright when sitting, a small bounce when moving
    const k = sit * sit * (3 - 2 * sit), lean = -o.lean * k + Math.sin(beat) * 0.02 * w;
    const root: P2 = { y: rest.root.y - hip * (o.drop * k + 0.05 * w) + Math.cos(beat + 0.8) * hip * lerp(0.012, 0.04, trot) * w, z: rest.root.z - hip * 0.12 * k * (o.rears ? 0 : 1) };
    root.y += Math.sin(t * 2.2 + this.seed) * hip * 0.004;
    b.Root.position.y = root.y; b.Root.position.z = root.z;
    b.Root.rotation.x = lean;
    b.Root.rotation.y = Math.sin(this.phase * Math.PI * 2) * 0.05 * w;
    b.Chest.rotation.y = -Math.sin(this.phase * Math.PI * 2) * 0.09 * w;
    b.Spine.rotation.x = 0; b.Chest.rotation.x = 0;
    /** where a point of the resting body is now */
    const now = (p: P2) => { const q = spin(p, rest.root, lean); return { y: q.y + root.y - rest.root.y, z: q.z + root.z - rest.root.z }; };

    for (const l of this.legs) {
      const a = l.at, off = lerp(WALK[l.id], (TROT[l.id] + (l.id === 'FL' ? 0 : l.id === 'FR' ? 1 : 0)), trot);
      const p = (this.phase + off) % 1, reach = stride * down;
      // the toe: carried back by the ground, then lifted and swung forward
      let fwd: number, up = 0, tip = 0, flat = 1;
      if (p < down) { const f = p / down; fwd = reach * (0.5 - f); tip = smoothstep(f, 0.7, 1) * 0.45; }
      else { const f = (p - down) / (1 - down), e = f * f * (3 - 2 * f); fwd = reach * (e - 0.5); up = Math.sin(f * Math.PI) * hip * lerp(0.13, 0.22, trot); tip = lerp(0.45, -0.1, e) + Math.sin(f * Math.PI) * (l.front ? 0.7 : 0.35); flat = 1 - Math.sin(f * Math.PI) * 0.8; }
      const toe: P2 = { y: a.toe.y + up * w, z: a.toe.z + fwd * w };
      let turn = tip * w;
      let base = lean;
      // the shoulder blade swings with the leg
      let hold = now(a.upper);
      if (l.scap) {
        const s = clamp(-fwd / hip * 0.3, -0.25, 0.25) * w;
        l.scap.rotation.x = s;
        const sc = now(a.scap);
        hold = spin(hold, sc, s);
        base += s;
      }
      if (k > 0) {
        if (l.front && o.rears) {
          // a rat's hands, tucked up under the chin
          const tuck = now({ y: a.toe.y + hip * 0.3, z: a.toe.z + hip * 0.05 });
          toe.y = lerp(toe.y, tuck.y, k); toe.z = lerp(toe.z, tuck.z, k); turn = lerp(turn, 0.5, k);
        } else if (l.front) toe.z = lerp(toe.z, hold.z + (a.toe.z - a.foot.z) + hip * 0.05, k);
        else if (!o.rears) {
          // the heel comes down flat beside the hip
          toe.z = lerp(toe.z, root.z + dist(a.foot, a.toe) * 0.95 + hip * 0.1, k);
          turn = lerp(turn, ang(a.toe, a.foot) - Math.PI + 0.22, k);
        }
      }
      // the wrist or heel stands on the toe
      const heel = spin({ y: toe.y + a.foot.y - a.toe.y, z: toe.z + a.foot.z - a.toe.z }, toe, turn);
      const L1 = dist(a.upper, a.lower), L2 = dist(a.lower, a.foot);
      let d = dist(hold, heel);
      const max = (L1 + L2) * 0.995, min = Math.abs(L1 - L2) * 1.05 + 1e-4;
      const to = ang(hold, heel);
      d = clamp(d, min, max);
      // which way the joint bends is how it is bent at rest
      const side = Math.sign(Math.sin(ang(a.upper, a.lower) - ang(a.upper, a.foot))) || 1;
      const a1 = to + side * Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
      const knee: P2 = { y: hold.y + Math.sin(a1) * L1, z: hold.z + Math.cos(a1) * L1 };
      const a2 = ang(knee, { y: hold.y + Math.sin(to) * d, z: hold.z + Math.cos(to) * d });
      // angles here run from z toward y; three.js turns about x from y toward z
      const r1 = ang(a.upper, a.lower) - a1, r2 = ang(a.lower, a.foot) - a2;
      l.upper.rotation.x = r1 - base;
      l.lower.rotation.x = r2 - r1;
      l.foot.rotation.x = turn - r2;
      // the toes stay flat on the ground while the heel lifts or lies down
      l.toe.rotation.x = -turn * lerp(flat, 1, k);
    }

    // the head looks about when standing, stays level when the back leans, nods a little in the walk
    const look = Math.sin(t * 0.5 + this.seed) * Math.sin(t * 0.23 + this.seed * 3), still = (1 - w) * (1 - this.joy), nudge = this.joy * (0.12 + Math.sin(t * 2.6) * 0.07);
    b.Neck.rotation.set(-nudge - lean * 0.45 - o.nose * w + Math.sin(beat + 1) * 0.04 * w, look * 0.35 * still, 0);
    b.Head.rotation.set(-lean * 0.55 + o.nose * 0.5 * w - nudge * 0.6 + (o.rears ? Math.sin(t * 11) * 0.04 * k : 0), look * 0.4 * still, look * 0.1 * still + this.joy * Math.sin(t * 1.7) * 0.12);
    const flop = Math.sin(beat + 2) * 0.12 * w;
    if (b.EarL && this.kind === 'beagle') { b.EarL.rotation.z = Math.abs(flop) + flop * 0.3; b.EarR.rotation.z = -Math.abs(flop) + flop * 0.3; }

    // the tail
    this.wag += dt * (9 + this.joy * 7);
    const tails = [b.Tail, b.Tail1, b.Tail2, b.Tail3];
    tails.forEach((x, i) => {
      const s = o.tail === 'wag' ? Math.sin(this.wag + this.seed - i * 0.5) * (0.22 + 0.06 * i) : Math.sin(t * 1.3 + this.seed - i * 0.8) * (0.1 + 0.08 * i) + (o.tail === 'drag' ? Math.sin(beat / 2 - i) * 0.1 * w : 0);
      x.rotation.y = s;
      if (this.kind === 'beagle') { x.rotation.y = 0; x.rotation.z = s; }
      // it lies on the ground when sitting; a cat carries it high when it walks
      x.rotation.x = i === 0 ? -lean : 0;
      if (this.kind === 'cat') { x.rotation.x += [0.45, 0.35, 0.1, -0.1][i] * w + [-0.25, 0.1, 0.35, 0.25][i] * k; x.rotation.y += [0, 0.35, 0.6, 0.6][i] * k; }
      if (this.kind === 'rat' && i === 0) x.rotation.x += 0.12 * k;
      if (this.kind === 'shepherd') x.rotation.x += [0.25, 0.2, 0.15, 0.1][i] * w + [0.35, 0.25, 0.15, 0.1][i] * k;
    });
  }
}

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const about = (x: number, by: number) => x * (1 + (Math.random() * 2 - 1) * by);

/** ginger as modelled, black, grey, and sand; all with the model's white socks and bib */
const CATS = [undefined, '#1c1a1c', '#66686e', '#c2a888'];

export const dog = (): Animal => (Math.random() < 0.5 ? new Beast('beagle', about(1, 0.08)) : new Beast('shepherd', about(0.85, 0.07)));
export const cat = (): Animal => new Beast('cat', about(1, 0.08), pick(CATS));
/** Zosia's cat, in the hand */
export const blackCat = (): Animal => new Beast('cat', 1, CATS[1]);
/** a station rat; it "sits" by rearing up to sniff */
export const rat = (): Animal => new Beast('rat', about(1, 0.12));

/** one of each, for the turntable at /characters/ */
export const zoo = (): Animal[] => [new Beast('beagle', 1), new Beast('shepherd', 0.85), ...CATS.map(c => new Beast('cat', 1, c)), new Beast('rat', 1)];
