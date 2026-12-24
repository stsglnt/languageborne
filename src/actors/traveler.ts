// The player: a tired detective in a long open trench coat over a teal waistcoat, a fedora, and a policeman's torch in
// his pocket. The figure and its walking, running, standing and sitting are motion-captured (see people.ts); drawing and
// holding the torch, the strike with it and the cigar are poses laid over them here.
import * as THREE from 'three';
import { Actor } from './people';
import { lightAt, setNear } from '../render/darkness';
import { Torch } from './torch';
import { FEDORA, hat, mesh, solid } from './wear';
import { kneelTo } from './poses';

export type Pose = 'idle' | 'walk' | 'attack' | 'sit';

/** seconds standing still (or sitting) before he lights a cigar */
export const SMOKE_AFTER = 7, SMOKE_AFTER_SEATED = 2;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const AHEAD = V(0, 0, 1), SIDE = V(1, 0, 0);
const ease = (x: number) => { const k = THREE.MathUtils.clamp(x, 0, 1); return k * k * (3 - 2 * k); };

/** the strike, keyed over 0..1: where the upper arm, forearm and torch point (x: his left, z: ahead), and the turn of the chest */
const STRIKE: { t: number; upper: THREE.Vector3; fore: THREE.Vector3; torch: THREE.Vector3; twist: number }[] = [
  { t: 0, upper: V(-0.45, -0.85, 0.1), fore: V(-0.2, -0.7, 0.6), torch: V(0, -0.2, 1), twist: 0 },
  { t: 0.28, upper: V(-0.85, 0.3, -0.35), fore: V(-0.15, 0.9, -0.3), torch: V(0.25, 0.65, -0.7), twist: -0.7 },
  { t: 0.42, upper: V(-0.55, 0, 0.85), fore: V(-0.15, 0, 1), torch: V(-0.35, 0.1, 0.95), twist: 0.15 },
  { t: 0.56, upper: V(0.3, -0.35, 0.9), fore: V(0.75, -0.25, 0.6), torch: V(0.95, -0.2, 0.15), twist: 0.75 },
  { t: 1, upper: V(-0.2, -0.9, 0.3), fore: V(0.05, -0.75, 0.65), torch: V(0, -0.2, 1), twist: 0 },
];

/** the coat dyed black while `on` is 1, its folds kept. The coat is the one olive cloth in his texture: greener than the
 *  trousers, shoes and skin, yellower than the shirt, darker than the brass buttons */
function blacken(m: THREE.MeshStandardMaterial, on: { value: number }) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    sh.uniforms.blackCoat = on;
    sh.fragmentShader = 'uniform float blackCoat;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 own = diffuseColor.rgb;
        float coatK = blackCoat * smoothstep(0.62, 0.68, own.g / max(own.r, 1e-4)) * (1.0 - smoothstep(0.86, 0.94, own.g / max(own.r, 1e-4)))
          * (1.0 - smoothstep(0.5, 0.6, own.b / max(own.r, 1e-4))) * (1.0 - smoothstep(0.24, 0.32, own.r));
        vec3 dyed = vec3(0.13, 0.14, 0.17) * (0.012 + dot(own, vec3(0.3, 0.6, 0.1)) * 1.4);
        diffuseColor.rgb = mix(own, dyed, coatK);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance = mix(totalEmissiveRadiance, dyed * 0.16, coatK);`);
  };
  m.customProgramCacheKey = () => 'person-coat';
  m.needsUpdate = true;
}

export class Traveler {
  readonly root: THREE.Group;
  readonly actor = new Actor('traveler');
  readonly torch = new Torch();
  private torchDir = V(0, -0.6, 0.8);
  /** 0 in the coat pocket … 1 held out ahead */
  private drawn = 0;
  private cigar = new THREE.Group();
  private ember: THREE.MeshBasicMaterial;
  /** world-space smoke; add to the scene next to `root` */
  readonly fx = new THREE.Group();
  private puffs: { m: THREE.Sprite; v: THREE.Vector3; age: number; life: number }[] = [];
  private puffTex: THREE.Texture;
  private still = 0;
  private smokeT = 0;
  private cigarOut = 0;
  /** he never lights one indoors */
  maySmoke = true;
  /** sitting at a plate: the fork goes between it and his mouth */
  eating = false;
  private eatK = 0;
  private eatT = 0;
  /** what he strokes, down on one knee: the top of an animal's head */
  petting: THREE.Object3D | null = null;
  private petK = 0;
  private petT = 0;
  private petAt = V(0.05, 0.5, 0.55);
  private fork = mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.17, 8), solid(0xa8aab0, 0.35), 0, 0, 0);
  pose: Pose = 'idle';
  /** the railwayman's black coat instead of his own */
  private coat = { value: 0 };
  set black(on: boolean) { this.coat.value = on ? 1 : 0; }
  get black() { return this.coat.value > 0; }
  /** 0..1 progress through the current attack */
  action = 0;
  /** height of the seat while sitting (the hips come down onto it) */
  seatH = 0.5;

  constructor() {
    this.root = this.actor.root;
    this.ember = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6a20).multiplyScalar(2), toneMapped: false });
    // a soft round puff for the smoke
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(220,220,225,0.55)');
    grd.addColorStop(0.5, 'rgba(200,200,210,0.22)');
    grd.addColorStop(1, 'rgba(200,200,210,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    this.puffTex = new THREE.CanvasTexture(c);

    // the cigar: held in the left hand, pointing along +z, an ember at its tip
    const cig = mesh(new THREE.CylinderGeometry(0.007, 0.008, 0.1, 12), solid(0x4a2e1c, 0.8), 0, 0, 0.03);
    cig.rotation.x = Math.PI / 2;
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), this.ember);
    ember.position.set(0, 0, 0.082);
    this.cigar.add(cig, ember);

    this.cigar.visible = this.torch.model.visible = false;
    this.fork.visible = false;
    this.root.add(this.torch.model, this.cigar, this.fork);
    this.fx.add(this.torch.light);
    this.actor.wear('Head', hat('fedora', '#3b322b', '#17120f'), 0.078, 0.008);
    this.actor.tuckHair(FEDORA, 0.078, 0.008);
    this.actor.whenReady(() => this.actor.materials.filter(m => m.name === 'body').forEach(m => blacken(m, this.coat)));
  }

  /** advance the animation; `speed` is ground speed in m/s */
  update(dt: number, speed: number) {
    const a = this.actor;
    this.root.updateWorldMatrix(true, false);
    a.update(dt, this.pose === 'walk' ? speed : 0, this.pose === 'sit' ? 'sit' : 'none');

    a.settle(this.seatH);
    this.kneel(dt);

    // drawn while it's on, and for a strike; otherwise it's in the coat pocket
    const striking = this.pose === 'attack', wanted = this.torch.on || striking;
    this.drawn = THREE.MathUtils.clamp(this.drawn + (wanted ? dt * (striking ? 9 : 3.4) : -dt * 2.6), 0, 1);
    const want = V(0, -0.4, 1).normalize();
    if (this.drawn > 0) {
      // first half: the hand goes to the pocket; second half: out and up in front of him, elbow by his side
      const reach = ease(this.drawn * 2), out = ease(this.drawn * 2 - 1);
      const hip = a.at('R_Thigh').add(V(-0.13, 0.02, 0.05));
      const sway = Math.sin(performance.now() / 1000 * 1.7) * 0.012;
      const ready = a.at('R_UpperArm').add(V(-0.05, -0.27 + sway, 0.31));
      a.reach('R', hip.lerp(ready, out), V(-0.5, -1, -0.5), reach);
      want.lerp(V(-0.1, -1, 0.25).normalize(), 1 - out).normalize();
    }
    a.grip('R', this.drawn > 0.3 ? 0.95 : 0.35);
    if (striking) this.attackPose(this.action, want);
    this.torchDir.lerp(want, striking ? 1 : 1 - Math.exp(-dt * 16)).normalize();
    const t = this.torch.model, held = this.drawn > 0.45 && a.ready;
    t.visible = held;
    t.quaternion.setFromUnitVectors(AHEAD, this.torchDir);
    // held in the palm, between the wrist and the knuckles
    t.position.copy(a.at('R_Hand')).lerp(a.at('R_Finger2'), 0.85);
    this.torch.update(dt, this.root.position, held && this.root.visible && (striking || this.drawn > 0.8), 1 - lightAt(this.root.position.x, this.root.position.z));
    setNear(this.root.position.x, this.root.position.z, this.torch.glow);

    this.eat(dt);
    this.smoke(dt, speed);
  }

  /** down on one knee before an animal, the left hand going over its head and back again */
  private kneel(dt: number) {
    const a = this.actor;
    this.petK = THREE.MathUtils.clamp(this.petK + (this.petting ? dt : -dt) * 1.7, 0, 1);
    if (!this.petK || !a.ready) { this.petT = 0; return; }
    this.petT += dt;
    if (this.petting) this.petAt.lerp(this.root.worldToLocal(this.petting.getWorldPosition(V(0, 0, 0))), this.petT < 0.1 ? 1 : 1 - Math.exp(-dt * 10));
    // the other forearm rests on the raised knee, unless it holds the torch
    kneelTo(a, this.petAt, this.petK, this.petT, !this.drawn);
  }

  /** a bite every three seconds: down to the plate, up to the mouth, chew; the other hand rests on the table */
  private eat(dt: number) {
    const a = this.actor;
    this.eatK = THREE.MathUtils.clamp(this.eatK + (this.eating && this.pose === 'sit' ? dt : -dt) * 2, 0, 1);
    this.fork.visible = this.eatK > 0.5 && a.ready;
    if (!this.eatK || !a.ready) { this.eatT = 0; return; }
    this.eatT += dt;
    const k = ease(this.eatK), c = this.eatT % 3, up = ease(c < 1.1 ? (c - 0.5) / 0.6 : 1 - (c - 1.7) / 0.7);
    a.turn('Neck', SIDE, 0.22 * k * (1 - up * 0.6));
    const mouth = this.mouth(), plate = V(0, 0.79, 0.52);
    a.reach('L', V(0.2, 0.8, 0.36), V(0.8, -0.8, -0.2), k);
    a.reach('R', V(-0.12, 0.9, 0.36).lerp(mouth.clone().add(V(-0.1, -0.1, 0.16)), up), V(-0.8, -0.8, 0), k);
    a.grip('R', 0.7 * k);
    // held in the fingers, its tip at the food or at the lips
    const hand = a.at('R_Finger11').lerp(a.at('R_Finger21'), 0.5), dir = plate.lerp(mouth, up).sub(hand).normalize();
    this.fork.position.copy(hand).addScaledVector(dir, 0.05);
    this.fork.quaternion.setFromUnitVectors(V(0, 1, 0), dir);
  }

  /** after standing still a while he lights a cigar: hand to the mouth every few seconds, then smoke */
  private smoke(dt: number, speed: number) {
    const a = this.actor, seated = this.pose === 'sit';
    const quiet = this.maySmoke && !this.petK && (this.pose === 'idle' || seated) && speed < 0.05 && a.ready;
    this.still = quiet ? this.still + dt : 0;
    const lit = this.still > (seated ? SMOKE_AFTER_SEATED : SMOKE_AFTER);
    // keeps it a little while after moving off, then pockets it
    this.cigarOut = !this.maySmoke || this.petK ? 0 : lit ? 3 : Math.max(0, this.cigarOut - dt);
    const holding = this.cigarOut > 0 && this.pose !== 'attack';
    this.cigar.visible = holding;
    if (!holding) this.smokeT = 0;
    else {
      // a 6 s cycle: raise (0–0.9), draw on it (0.9–1.8), lower (1.8–2.6), rest
      this.smokeT += dt;
      const c = lit ? this.smokeT % 6 : 5;
      const e = ease(c < 0.9 ? c / 0.9 : c < 1.8 ? 1 : c < 2.6 ? 1 - (c - 1.8) / 0.8 : 0);
      const mouth = this.mouth();
      // the wrist stops a hand's length short of the lips, the elbow low and a little out
      a.reach('L', mouth.clone().add(V(0.075, -0.1, 0.075)), V(0.45, -1, 0.1), e);
      a.aim('L_Hand', 'L_Finger2', mouth.clone().add(V(0.02, 0, 0.03)).sub(a.at('L_Hand')), e);
      const fingers = a.at('L_Finger11').lerp(a.at('L_Finger21'), 0.5);
      // (in his fingers all the way up; between the lips only once the hand is there)
      this.cigar.position.copy(fingers).lerp(mouth.add(V(0, 0, 0.02)), THREE.MathUtils.smoothstep(e, 0.85, 1));
      this.cigar.quaternion.setFromUnitVectors(V(0, 0, 1), V(0.15 * e, -0.25, 1).normalize());
      const drawing = c > 0.9 && c < 1.8;
      this.ember.color.setRGB(1, 0.42, 0.12).multiplyScalar(drawing ? 4 + Math.sin(this.smokeT * 30) * 0.6 : 1.6);
      // a thin thread from the tip all the time, and a breath of smoke after each draw
      if (Math.random() < dt * 5) this.emit(this.cigar.children[1].getWorldPosition(new THREE.Vector3()), 0.05, 1.6, 0.05);
      if (lit && c > 2.6 && c < 3.6 && Math.random() < dt * 14) this.emit(this.root.localToWorld(this.mouth()), 0.1, 2.2, 0.16);
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) { this.fx.remove(p.m); (p.m.material as THREE.Material).dispose(); this.puffs.splice(i, 1); continue; }
      p.m.position.addScaledVector(p.v, dt);
      p.v.x += (Math.random() - 0.5) * dt * 0.3;
      p.v.multiplyScalar(1 - dt * 0.6);
      p.v.y += dt * 0.08;
      p.m.scale.setScalar(p.m.userData.s * (1 + k * 3));
      (p.m.material as THREE.SpriteMaterial).opacity = (1 - k) * Math.min(1, k * 6) * p.m.userData.o;
    }
  }

  /** his lips, in his own space: they sit between the eyes and the base of the skull, on the face */
  private mouth() {
    const head = this.actor.at('Head'), neck = this.actor.at('Neck');
    // the head may be bent or turned a little: follow the line from the neck up
    const up = head.clone().sub(neck).normalize();
    return head.addScaledVector(up, 0.03).add(V(0, 0, 0.125));
  }

  private emit(at: THREE.Vector3, size: number, life: number, push: number) {
    if (this.puffs.length > 60) return;
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.puffTex, color: 0x7c7c86, transparent: true, depthWrite: false, opacity: 0 }));
    m.position.copy(at);
    m.userData.s = size;
    m.userData.o = push > 0.1 ? 0.55 : 0.35;
    m.scale.setScalar(size);
    const fwd = new THREE.Vector3(Math.sin(this.root.rotation.y), 0, Math.cos(this.root.rotation.y));
    this.fx.add(m);
    this.puffs.push({ m, v: fwd.multiplyScalar(push).add(new THREE.Vector3((Math.random() - 0.5) * 0.04, 0.12 + Math.random() * 0.05, (Math.random() - 0.5) * 0.04)), age: 0, life });
  }

  /** wind-up (0–0.28), swing across the front (0.28–0.56), recover; `torch` is where the torch was going to point */
  private attackPose(p: number, torch: THREE.Vector3) {
    const a = this.actor;
    const i = Math.max(1, STRIKE.findIndex(k => k.t >= p)), from = STRIKE[i - 1], to = STRIKE[i];
    const f = ease((p - from.t) / (to.t - from.t)), w = Math.min(ease(p / 0.14), ease((1 - p) / 0.3));
    const mix = (k: 'upper' | 'fore' | 'torch') => from[k].clone().normalize().lerp(to[k].clone().normalize(), f).normalize();
    const twist = THREE.MathUtils.lerp(from.twist, to.twist, f) * w;
    // the hips lead, the chest follows, the eyes stay on the target
    const lunge = ease((p - 0.2) / 0.2) * w;
    a.shift(0, -0.07 * lunge, 0.05 * lunge);
    a.turn('Spine', Actor.Y, twist * 0.3);
    a.turn('Spine1', Actor.Y, twist * 0.4);
    a.turn('Spine2', Actor.Y, twist * 0.3);
    a.turn('Spine1', SIDE, 0.18 * lunge);
    a.turn('Head', Actor.Y, -twist * 0.8);
    a.aim('L_Thigh', 'L_Calf', V(0.12, -0.88, 0.48), lunge); a.aim('L_Calf', 'L_Foot', V(0, -1, -0.02), lunge);
    a.aim('R_Thigh', 'R_Calf', V(-0.12, -0.93, -0.3), lunge); a.aim('R_Calf', 'R_Foot', V(0, -0.88, -0.45), lunge);
    a.aim('R_UpperArm', 'R_Forearm', mix('upper'), w);
    a.aim('R_Forearm', 'R_Hand', mix('fore'), w);
    // the off arm balances behind
    a.aim('L_UpperArm', 'L_Forearm', V(0.6, -0.75, -0.25), lunge * 0.8);
    torch.normalize().lerp(mix('torch'), w).normalize();
  }
}
