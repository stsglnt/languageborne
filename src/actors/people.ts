// The people: sculpted, textured, motion-captured. Models and clips are Microsoft Rocketbox avatars (MIT licence),
// made small by scripts/characters. Every model shares one skeleton (Root, Pelvis, Spine… Head, L_/R_ limbs and
// fingers) in one rest pose, so any clip fits anyone and poses can be laid over the clips by naming a bone.
// An Actor exists at once and appears when its file has arrived; files are fetched once and shared.
import { hairline, MOP } from './wear';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { file, release, track } from '../platform/files';

const urls = import.meta.glob('./people/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const urlOf = (id: string) => urls[`./people/${id}.glb`];

export const WOMEN = ['kiosk', 'krysia', 'ola', 'lis', 'kasia', 'basia', 'halina', 'zosia', 'marta', 'brown', 'knit'];
/** who walks the streets without a name */
export const PASSERS = ['clerk', 'sweater', 'argyle', 'hoodie', 'bogdan', 'tadeusz', 'leszek', 'brown', 'knit', 'marta', 'ola', 'lis'];

export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
interface Model { scene: THREE.Group; clips: Map<string, THREE.AnimationClip>; hip: number; more: Promise<void> }
/** a GLB from its bytes (the loading screen may already have them on the way) */
const parse = (url: string) => track(file(url).then(b => loader.parseAsync(b, '')).finally(() => release(url)));
/** the motion comes in two files: his standing, walking and running; and everything else (the women's, sitting, talking) */
const motion = new Map<string, Promise<THREE.AnimationClip[]>>();
function clipsOf(name: 'clips' | 'clips-more') {
  let p = motion.get(name);
  if (!p) { p = parse(urlOf(name)).then(g => g.animations); p.catch(() => motion.delete(name)); motion.set(name, p); }
  return p;
}
const models = new Map<string, Promise<Model>>();

function model(id: string): Promise<Model> {
  let p = models.get(id);
  if (!p) {
    if (!urlOf(id)) return Promise.reject(new Error(`no character model "${id}"`));
    p = track(Promise.all([parse(urlOf(id)), clipsOf('clips')]).then(async ([g, first]) => {
      const hip = g.scene.getObjectByName('Root')!.position.y;
      g.scene.traverse(o => {
        const m = o as THREE.SkinnedMesh;
        if (!m.isSkinnedMesh) return;
        m.castShadow = m.receiveShadow = true;
        const mat = m.material as THREE.MeshStandardMaterial;
        for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 4;
        // a little light of their own, so faces and clothes still read in the dark streets
        mat.emissiveMap = mat.map;
        mat.emissive.setScalar(FILL);
        soften(mat);
      });
      // the hips' path is stored in hip heights: scale it to this body
      const own = new Map<string, THREE.AnimationClip>();
      const add = (clips: THREE.AnimationClip[]) => clips.forEach(c => {
        const k = c.clone();
        const t = k.tracks.find(t => t.name === 'Root.position');
        if (t) t.values = t.values.map(v => v * hip);
        own.set(c.name, k);
      });
      add(first);
      const more = clipsOf('clips-more').then(add);
      // women stand and walk with clips from the second file; men can start without it
      if (WOMEN.includes(id)) await more; else more.catch(e => console.warn(e));
      return { scene: g.scene as THREE.Group, clips: own, hip, more };
    }));
    // a failed download may be tried again
    p.catch(() => models.delete(id));
    models.set(id, p);
  }
  return p;
}

/** fetch models ahead of time; resolves when they are ready (or have failed: the game goes on without them) */
export const preload = (ids: string[]) => Promise.all(ids.map(id => model(id).catch(e => console.warn(e)))).then(() => {});

/** only download them (at low priority), so they are at hand when their district is entered */
export function prefetch(ids: string[]) {
  for (const id of ids) if (urlOf(id) && !models.has(id)) void fetch(urlOf(id), { priority: 'low' }).then(r => r.arrayBuffer()).catch(() => {});
}

/** how much of their own colour people give off */
export const FILL = 0.16;

/** a soft shoulder on how bright a person gets: beside a kiosk lamp faces and shirts stay readable instead of burning
 *  out and blooming */
export function soften(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      float lit = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      if (lit > 0.4) outgoingLight *= (0.4 + 0.32 * (1.0 - exp(-(lit - 0.4) / 0.6))) / lit;
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'person';
}

/** ground speed each walking clip was captured at (m/s), and where in the cycle the left foot is furthest forward */
const GAIT: Record<string, { speed: number; lead: number }> = {
  'm.walk': { speed: 1.01, lead: 0.67 }, 'f.walk': { speed: 1.21, lead: 0.25 },
  'm.stride': { speed: 1.5, lead: 0.72 }, 'm.run': { speed: 3.07, lead: 0.25 },
};

/** the chair the seated clip was captured on, and the hips of the man who sat there (a smaller body sinks lower) */
const CHAIR = { seat: 0.45, hip: 0.895 };

export interface Dye { from: 'violet' | 'dark'; to: string }

/** see ActorOptions.dye */
function dye(m: THREE.MeshStandardMaterial, d: Dye) {
  const before = m.onBeforeCompile, to = { value: new THREE.Color(d.to) };
  // which of the texture's colours are the cloth, and how light its folds are
  const [cloth, fold] = d.from === 'violet'
    ? ['smoothstep(0.004, 0.02, min(diffuseColor.r, diffuseColor.b) - diffuseColor.g)', '0.45 + 6.0 * l']
    : ['1.0 - smoothstep(0.05, 0.12, l)', '0.62 + 5.0 * l'];
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.dyeTo = to;
    sh.fragmentShader = 'uniform vec3 dyeTo;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      { float l = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)); diffuseColor.rgb = mix(diffuseColor.rgb, dyeTo * min(1.15, ${fold}), ${cloth}); }`);
  };
  m.customProgramCacheKey = () => `person-${d.from}`;
}

export interface ActorOptions {
  /** multiplies the clothes and skin: darkens someone into a shadow, or tells two people in one model apart */
  tint?: THREE.ColorRepresentation;
  /** clothes in another colour: the model's violet cloth, or its dark cloth, becomes `to`, its folds kept */
  dye?: Dye;
  /** own copies of the materials, so this one can glow */
  ownMaterials?: boolean;
  /** 1 = as sculpted */
  height?: number;
  /** a bent back, radians */
  stoop?: number;
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion();

/** heads with the hair pressed under a hat, by model */
const tucked = new Map<string, THREE.BufferGeometry>();

export class Actor {
  readonly root = new THREE.Group();
  /** the figure itself, inside `root`: lean it, lift it, lay it down */
  readonly body = new THREE.Group();
  ready = false;
  readonly female: boolean;
  materials: THREE.MeshStandardMaterial[] = [];
  /** height of the hips when standing */
  hip = 0.9;
  private bones = new Map<string, THREE.Bone>();
  private mixer!: THREE.AnimationMixer;
  private acts = new Map<string, THREE.AnimationAction>();
  private weights = new Map<string, number>();
  private cycle = Math.random();
  private headRest = new THREE.Matrix4();
  private restP = new Map<string, THREE.Vector3>();
  private restQ = new Map<string, THREE.Quaternion>();
  /** what the clips set on the bones that a pose then changed: put back before the clips run again */
  private clean = new Map<THREE.Bone, [THREE.Quaternion, THREE.Vector3]>();
  private queue: (() => void)[] = [];

  constructor(readonly id: string, private o: ActorOptions = {}) {
    this.female = WOMEN.includes(id);
    this.root.add(this.body);
    this.body.scale.setScalar(o.height ?? 1);
    model(id).then(m => this.build(m)).catch(e => console.warn(e));
  }

  /** run now, or as soon as the model is here */
  whenReady(fn: () => void) { if (this.ready) fn(); else this.queue.push(fn); }

  private build(m: Model) {
    const s = clone(m.scene) as THREE.Group;
    const own = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    s.updateMatrixWorld(true);
    s.traverse(o => {
      if ((o as THREE.Bone).isBone) {
        this.bones.set(o.name, o as THREE.Bone);
        if (o.name === 'Head') this.headRest.copy(o.matrixWorld);
        this.restP.set(o.name, o.getWorldPosition(new THREE.Vector3()));
        this.restQ.set(o.name, o.getWorldQuaternion(new THREE.Quaternion()));
      }
      const k = o as THREE.SkinnedMesh;
      if (!k.isSkinnedMesh) return;
      // limbs leave the rest pose's box: cull by a sphere round the whole person instead
      k.frustumCulled = false;
      if (this.o.tint || this.o.ownMaterials || this.o.dye) {
        const from = k.material as THREE.MeshStandardMaterial;
        if (!own.has(from)) { const c = from.clone(); if (this.o.tint) c.color.multiply(new THREE.Color(this.o.tint)); if (this.o.ownMaterials) { c.emissiveMap = null; c.emissive.setScalar(0); } soften(c); if (this.o.dye && !['head', 'opacity'].includes(c.name)) dye(c, this.o.dye); own.set(from, c); }
        k.material = own.get(from)!;
      }
      this.materials.push(k.material as THREE.MeshStandardMaterial);
    });
    this.hip = m.hip;
    this.mixer = new THREE.AnimationMixer(s);
    const g = this.female ? 'f' : 'm';
    const slots = { idle: `${g}.idle`, walk: `${g}.walk`, stride: 'm.stride', run: 'm.run', sit: 'm.sit', talk: `${g}.talk` };
    const add = () => { for (const [slot, name] of Object.entries(slots)) {
      const clip = m.clips.get(name);
      if (!clip || this.acts.has(slot)) continue;
      const a = this.mixer.clipAction(clip);
      a.play();
      a.setEffectiveWeight(slot === 'idle' ? 1 : 0);
      this.weights.set(slot, slot === 'idle' ? 1 : 0);
      // nobody breathes in step
      a.time = Math.random() * a.getClip().duration;
      this.acts.set(slot, a);
    } };
    add();
    // sitting and talking may arrive a little later
    m.more.then(add, () => {});
    this.body.add(s);
    this.ready = true;
    this.queue.forEach(f => f());
    this.queue = [];
  }

  /**
   * advance the clips: standing, walking and running are blended by ground speed (feet keep pace with the ground),
   * and `sit`/`talk` take over smoothly
   */
  update(dt: number, speed: number, act: 'none' | 'sit' | 'talk' = 'none') {
    if (!this.ready) return;
    // not here yet: stand meanwhile
    if (act !== 'none' && !this.acts.has(act)) act = 'none';
    for (const [b, [q, p]] of this.clean) { b.quaternion.copy(q); b.position.copy(p); }
    this.clean.clear();

    const v = speed / (this.o.height ?? 1) / (this.hip / 0.9);
    const move = act === 'none' ? THREE.MathUtils.smoothstep(v, 0.05, 0.5) : 0;
    const fast = this.female ? THREE.MathUtils.smoothstep(v, 1.9, 2.8) : THREE.MathUtils.smoothstep(v, 1.8, 2.8);
    const brisk = this.female ? 0 : THREE.MathUtils.smoothstep(v, 1.0, 1.5) * (1 - fast);
    const want: Record<string, number> = {
      idle: act === 'none' ? 1 - move : 0, talk: act === 'talk' ? 1 : 0, sit: act === 'sit' ? 1 : 0,
      run: move * fast, stride: move * brisk, walk: move * (1 - fast - brisk),
    };
    const k = 1 - Math.exp(-dt * 9);
    let len = 0, sum = 0;
    for (const [slot, a] of this.acts) {
      const w = this.weights.get(slot)! + (want[slot] - this.weights.get(slot)!) * k;
      this.weights.set(slot, w);
      a.setEffectiveWeight(w < 0.002 ? 0 : w);
      const gait = GAIT[a.getClip().name];
      if (gait) { len += w * gait.speed * a.getClip().duration; sum += w; }
    }
    // all gaits share one cycle, so blending from a walk into a run never crosses the legs
    if (sum > 0.001) this.cycle = (this.cycle + dt * Math.max(v, 0.3) / (len / sum)) % 1;
    for (const a of this.acts.values()) {
      const gait = GAIT[a.getClip().name];
      if (gait) { a.timeScale = 0; a.time = ((this.cycle + gait.lead) % 1) * a.getClip().duration; }
    }
    this.mixer.update(dt);
    if (this.o.stoop) { this.turn('Spine1', X, this.o.stoop * 1.3); this.turn('Neck', X, -this.o.stoop * 0.7); }
  }

  weight(slot: string) { return this.weights.get(slot) ?? 0; }

  private touch(b: THREE.Bone) { if (!this.clean.has(b)) this.clean.set(b, [b.quaternion.clone(), b.position.clone()]); }

  /** a joint's place in the figure's own space (x: his left, z: forward) */
  at(bone: string, out = new THREE.Vector3()): THREE.Vector3 {
    const b = this.bones.get(bone);
    if (!b) return out.set(0, 1, 0);
    return this.root.worldToLocal(b.getWorldPosition(out));
  }

  /** point a limb (`bone` → `child`) along `dir` in the figure's own space, by weight `w` */
  aim(bone: string, child: string, dir: THREE.Vector3, w: number) {
    const b = this.bones.get(bone), c = this.bones.get(child);
    if (!b || !c || w <= 0) return;
    this.touch(b);
    b.updateWorldMatrix(true, false);
    b.getWorldQuaternion(q1);
    v1.copy(c.position).normalize().applyQuaternion(q1);
    v2.copy(dir).normalize().applyQuaternion(this.root.getWorldQuaternion(q3));
    q2.setFromUnitVectors(v1, v2).multiply(q1);
    b.parent!.getWorldQuaternion(q3).invert();
    b.quaternion.slerp(q3.multiply(q2), Math.min(1, w));
  }

  /** turn a joint about an axis of the figure's own space */
  turn(bone: string, axis: THREE.Vector3, angle: number) {
    const b = this.bones.get(bone);
    if (!b || !angle) return;
    this.touch(b);
    this.root.getWorldQuaternion(q3);
    v1.copy(axis).applyQuaternion(q3);
    q2.setFromAxisAngle(v1, angle);
    b.getWorldQuaternion(q1).premultiply(q2);
    b.parent!.getWorldQuaternion(q3).invert();
    b.quaternion.copy(q3.multiply(q1));
  }

  /** reach the hand to a point in the figure's own space, the elbow kept toward `pole` */
  reach(side: 'L' | 'R', target: THREE.Vector3, pole: THREE.Vector3, w: number) {
    this.bend(`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`, target, pole, w);
  }

  /** bring the end of a two-part limb to `target`, its middle joint kept toward `pole` */
  bend(upper: string, fore: string, end: string, target: THREE.Vector3, pole: THREE.Vector3, w: number) {
    if (!this.ready || w <= 0) return;
    const s = this.at(upper), e = this.at(fore), h = this.at(end);
    const a = s.distanceTo(e), b = e.distanceTo(h), d = target.clone().sub(s), l = Math.min(d.length(), (a + b) * 0.999);
    d.normalize();
    const x = (a * a - b * b + l * l) / (2 * l), y = Math.sqrt(Math.max(0, a * a - x * x));
    const up = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const elbow = s.clone().addScaledVector(d, x).addScaledVector(up, y);
    this.aim(upper, fore, elbow.clone().sub(s), w);
    this.aim(fore, end, s.clone().addScaledVector(d, l).sub(this.at(fore)), w);
  }

  /** seated (by weight `w`): rest on a seat `h` metres high, whatever the size of the body, with the feet left on the floor */
  settle(h: number, w = this.weight('sit')) {
    if (!this.ready || w < 0.01) return;
    const size = this.o.height ?? 1, lift = h - CHAIR.seat * (this.hip * size) / CHAIR.hip;
    const legs = (['L', 'R'] as const).map(s => ({ s, foot: this.at(`${s}_Foot`), knee: this.at(`${s}_Calf`), hip: this.at(`${s}_Thigh`), sole: this.bones.get(`${s}_Foot`)!.getWorldQuaternion(new THREE.Quaternion()) }));
    this.shift(0, (lift * w) / size, 0);
    for (const { s, foot, knee, hip, sole } of legs) {
      this.bend(`${s}_Thigh`, `${s}_Calf`, `${s}_Foot`, foot, knee.sub(hip.lerp(foot, 0.5)), 1);
      // the sole stays as flat as it was
      const b = this.bones.get(`${s}_Foot`)!;
      this.touch(b);
      b.parent!.getWorldQuaternion(q3).invert();
      b.quaternion.copy(q3.multiply(sole));
    }
  }

  /** move the hips by some metres (crouch, lunge, sit lower) */
  shift(x: number, y: number, z: number) {
    const b = this.bones.get('Root');
    if (!b) return;
    this.touch(b);
    b.position.x += x; b.position.y += y; b.position.z += z;
  }

  /** close a hand round something */
  grip(side: 'L' | 'R', k: number) {
    for (const n of ['1', '11', '12', '2', '21', '22', '3', '31', '32', '4', '41', '42']) {
      const b = this.bones.get(`${side}_Finger${n}`);
      if (!b) continue;
      this.touch(b);
      b.quaternion.multiply(q1.setFromAxisAngle(v1.set(0, 0, 1), k));
    }
  }

  /** put something on: `up` metres above the joint and `fwd` ahead of it, upright as the person stands in the rest pose */
  wear(bone: string, thing: THREE.Object3D, up = 0, fwd = 0) {
    this.whenReady(() => {
      const b = this.bones.get(bone)!;
      const inv = this.restQ.get(bone)!.clone().invert();
      thing.position.set(0, up, fwd).applyQuaternion(inv);
      thing.quaternion.premultiply(inv);
      b.add(thing);
    });
  }

  /** press the hair down so it stays inside a hat put on with `wear('Head', …, up, fwd)`: an opening `rx` × `rz` (half width
   *  and length) `base` above the hat's origin, narrowing upward, with `room` above it; `size` scales the hat */
  tuckHair(hat: { rx: number; rz: number; base: number; room: number }, up: number, fwd: number, size = 1) {
    this.whenReady(() => this.body.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !['head', 'opacity'].includes((m.material as THREE.Material).name)) return;
      const key = `${m.geometry.uuid}:${size}:${hat.rz}`;
      let g = tucked.get(key);
      if (!g) {
        g = m.geometry.clone();
        // from the file's numbers to the head's place in the rest pose, and back
        const head = this.bones.get('Head')!, there = this.headRest.clone().multiply(m.skeleton.boneInverses[m.skeleton.bones.indexOf(head)]).multiply(m.bindMatrix), back = there.clone().invert();
        const from = m.geometry.attributes.position, to = new Float32Array(from.count * 3), c = this.restP.get('Head')!, p = new THREE.Vector3();
        for (let i = 0; i < from.count; i++) {
          p.fromBufferAttribute(from, i).applyMatrix4(there);
          const h = (p.y - c.y - up) / size - hat.base, x = (p.x - c.x) / size, z = (p.z - c.z - fwd) / size;
          if (h > -0.012) {
            const room = 0.93 - 0.17 * THREE.MathUtils.clamp(h / 0.093, 0, 1), out = Math.hypot(x / hat.rx, z / hat.rz), k = out > room ? THREE.MathUtils.lerp(1, room / out, THREE.MathUtils.smoothstep(h, -0.012, 0.004)) : 1;
            p.set(c.x + x * k * size, c.y + up + (hat.base + Math.min(h, hat.room)) * size, c.z + fwd + z * k * size);
          }
          p.applyMatrix4(back).toArray(to, i * 3);
        }
        g.setAttribute('position', new THREE.BufferAttribute(to, 3));
        tucked.set(key, g);
      }
      m.geometry = g;
    }));
  }

  /** cut the hair away, to make room for `boyHair` worn `up` above the joint: a ponytail is drawn in to the nape, and all that
   *  is above the new hairline is pressed inside the skull */
  cropHair(up: number, size: number) {
    this.whenReady(() => this.body.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || !['head', 'opacity'].includes((m.material as THREE.Material).name)) return;
      const key = `${m.geometry.uuid}:crop`;
      let g = tucked.get(key);
      if (!g) {
        g = m.geometry.clone();
        const head = this.bones.get('Head')!, there = this.headRest.clone().multiply(m.skeleton.boneInverses[m.skeleton.bones.indexOf(head)]).multiply(m.bindMatrix), back = there.clone().invert();
        const from = m.geometry.attributes.position, to = new Float32Array(from.count * 3), c = this.restP.get('Head')!, p = new THREE.Vector3(), k = this.headScale;
        for (let i = 0; i < from.count; i++) {
          p.fromBufferAttribute(from, i).applyMatrix4(there);
          // (metres of a grown head) what stands out behind the skull, or behind the neck, is the ponytail: gone, into the head
          if (p.z < c.z - 0.125 * k || (p.y < c.y + 0.02 * k && p.z < c.z - 0.072 * k)) p.set(c.x, c.y + 0.02 * k, c.z);
          const x = p.x - c.x, y = p.y - c.y - up, z = p.z - c.z, over = y - hairline(Math.atan2(x, z)) * size;
          // loose strands (not the lashes) go altogether
          if ((m.material as THREE.Material).name === 'opacity' && (z < 0.03 * k || over > 0)) p.set(c.x, c.y + up, c.z);
          else if (over > 0) {
            const e = Math.hypot(x / MOP.rx, Math.max(0, y) / MOP.ry, z / MOP.rz) / size, f = e > 0.93 ? THREE.MathUtils.lerp(1, 0.93 / e, THREE.MathUtils.smoothstep(over, 0, 0.014)) : 1;
            p.set(c.x + x * f, c.y + up + y * f, c.z + z * f);
          }
          p.applyMatrix4(back).toArray(to, i * 3);
        }
        g.setAttribute('position', new THREE.BufferAttribute(to, 3));
        tucked.set(key, g);
      }
      m.geometry = g;
    }));
  }

  /** a loose shirt: the waist is filled out to the width of the chest and hips */
  loosen() {
    this.whenReady(() => this.body.traverse(o => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh || ['head', 'opacity'].includes((m.material as THREE.Material).name)) return;
      const key = `${m.geometry.uuid}:loose`;
      let g = tucked.get(key);
      if (!g) {
        g = m.geometry.clone();
        const head = this.bones.get('Head')!, there = this.headRest.clone().multiply(m.skeleton.boneInverses[m.skeleton.bones.indexOf(head)]).multiply(m.bindMatrix), back = there.clone().invert();
        const from = m.geometry.attributes.position, to = new Float32Array(from.count * 3), hips = this.restP.get('L_Thigh')!, chest = this.restP.get('Spine2')!, k = this.headScale, p = new THREE.Vector3();
        for (let i = 0; i < from.count; i++) {
          p.fromBufferAttribute(from, i).applyMatrix4(there);
          const v = (p.y - hips.y) / (chest.y - hips.y), x = p.x - chest.x, z = p.z - chest.z;
          if (v > 0.12 && v < 1.15 && Math.abs(x) < 0.17 * k) {
            const r = Math.hypot(x / (0.15 * k), z / (0.108 * k)), w = THREE.MathUtils.smoothstep(v, 0.12, 0.3) * (1 - THREE.MathUtils.smoothstep(v, 0.85, 1.15));
            if (r > 0.3 && r < 1) { const f = THREE.MathUtils.lerp(1, 1 / r, w); p.x = chest.x + x * f; p.z = chest.z + z * f; }
          }
          p.applyMatrix4(back).toArray(to, i * 3);
        }
        g.setAttribute('position', new THREE.BufferAttribute(to, 3));
        tucked.set(key, g);
      }
      m.geometry = g;
    }));
  }

  /** how tall the head is compared with a grown man's (hats are made for him) */
  get headScale() { return THREE.MathUtils.clamp((this.restP.get('Head')?.y ?? 1.587) / 1.587, 0.86, 1); }
  static readonly X = X;
  static readonly Y = Y;
}
