// The player: a tired detective in a long open trench coat over a teal waistcoat, a fedora and a cane. The figure and
// its walking, running, standing and sitting are motion-captured (see people.ts); the cane strike, the dodge and
// the cigar are poses laid over them here.
import * as THREE from 'three';
import { Actor } from './people';
import { hat, mesh, solid } from './wear';

export type Pose = 'idle' | 'walk' | 'dodge' | 'attack' | 'sit';

/** seconds standing still (or sitting) before he lights a cigar */
export const SMOKE_AFTER = 7, SMOKE_AFTER_SEATED = 2;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const DOWN = V(0, -1, 0), SIDE = V(1, 0, 0);
const ease = (x: number) => { const k = THREE.MathUtils.clamp(x, 0, 1); return k * k * (3 - 2 * k); };

/** the strike, keyed over 0..1: where the upper arm, forearm and cane point (x: his left, z: ahead), and the turn of the chest */
const STRIKE: { t: number; upper: THREE.Vector3; fore: THREE.Vector3; cane: THREE.Vector3; twist: number }[] = [
  { t: 0, upper: V(-0.45, -0.85, 0.1), fore: V(-0.2, -0.7, 0.6), cane: V(0, -0.9, 0.4), twist: 0 },
  { t: 0.28, upper: V(-0.85, 0.3, -0.35), fore: V(-0.15, 0.9, -0.3), cane: V(0.25, 0.65, -0.7), twist: -0.7 },
  { t: 0.42, upper: V(-0.55, 0, 0.85), fore: V(-0.15, 0, 1), cane: V(-0.35, 0.1, 0.95), twist: 0.15 },
  { t: 0.56, upper: V(0.3, -0.35, 0.9), fore: V(0.75, -0.25, 0.6), cane: V(0.95, -0.2, 0.15), twist: 0.75 },
  { t: 1, upper: V(-0.2, -0.9, 0.3), fore: V(0.05, -0.75, 0.65), cane: V(0, -0.9, 0.4), twist: 0 },
];

export class Traveler {
  readonly root: THREE.Group;
  readonly actor = new Actor('traveler');
  private cane = new THREE.Group();
  private caneDir = V(0, -1, 0.2);
  private cigar = new THREE.Group();
  private ember: THREE.MeshBasicMaterial;
  /** world-space smoke; add to the scene next to `root` */
  readonly fx = new THREE.Group();
  private puffs: { m: THREE.Sprite; v: THREE.Vector3; age: number; life: number }[] = [];
  private puffTex: THREE.Texture;
  private still = 0;
  private smokeT = 0;
  private cigarOut = 0;
  /** 0..1 how far down onto the seat (sitting eases in and out) */
  private sitK = 0;
  private trailMat: THREE.MeshBasicMaterial;
  pose: Pose = 'idle';
  /** 0..1 progress through the current dodge or attack */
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
    this.cigar.visible = false;

    // the cane: a black shaft hanging from the grip along -y, silver collar and ferrule, a crook handle
    const black = solid(0x101014, 0.25, 0.6), silver = solid(0xb8b4aa, 0.25, 0.9);
    this.cane.add(
      mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.9, 14), black, 0, -0.43, 0),
      mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 14), silver, 0, -0.06, 0),
      mesh(new THREE.CylinderGeometry(0.011, 0.009, 0.04, 12), silver, 0, -0.88, 0),
    );
    const crook = mesh(new THREE.TorusGeometry(0.045, 0.011, 12, 22, Math.PI), black, 0, 0.02, 0.045);
    crook.rotation.y = Math.PI / 2;
    this.cane.add(crook);
    this.cane.visible = this.cigar.visible = false;
    this.root.add(this.cane, this.cigar);
    this.actor.whenReady(() => { this.cane.visible = true; });
    this.actor.wear('Head', hat('fedora', '#211c1c', '#4a2620'), 0.078, 0.008);

    // the strike's light trail: an arc shown during the swing
    this.trailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ef0ff).multiplyScalar(1.8), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    // flat on the ground plane the ring's angle -90° points along +z, the way he faces:
    // centre the arc there so the slash sweeps across the front of him
    const arc = Math.PI * 0.8;
    const trail = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.3, 32, 1, -Math.PI / 2 - arc / 2, arc), this.trailMat);
    trail.rotation.x = -Math.PI / 2;
    trail.position.y = 1.2;
    this.root.add(trail);
  }

  /** advance the animation; `speed` is ground speed in m/s */
  update(dt: number, speed: number) {
    const a = this.actor;
    this.root.updateWorldMatrix(true, false);
    a.update(dt, this.pose === 'walk' ? speed : 0, this.pose === 'sit' ? 'sit' : 'none');
    this.trailMat.opacity = Math.max(0, this.trailMat.opacity - dt * 5);

    // the seated clip was captured on a 45 cm chair: raise or lower the hips to this seat
    this.sitK = a.weight('sit');
    if (this.sitK > 0.01) a.shift(0, (this.seatH - 0.45) * this.sitK, 0);
    if (this.pose === 'dodge') this.dodgePose(this.action);

    a.grip('R', 0.75);
    // the cane's tip rests on the ground beside him; on the move it trails back, clear of his feet
    const hand = a.at('R_Hand'), move = THREE.MathUtils.smoothstep(speed, 0.2, 2.4) * (this.pose === 'walk' ? 1 : 0);
    const drop = THREE.MathUtils.clamp((hand.y - 0.09) / 0.9, 0.2, 0.98);
    const want = V(-0.12, -drop, Math.sqrt(1 - drop * drop)).lerp(V(-0.2, -0.78, -0.6), move);
    if (this.pose === 'dodge') want.set(-0.35, -0.25, -0.9);
    if (this.pose === 'attack') this.attackPose(this.action, want);
    this.caneDir.lerp(want.normalize(), this.pose === 'attack' ? 1 : 1 - Math.exp(-dt * 14)).normalize();
    this.cane.quaternion.setFromUnitVectors(DOWN, this.caneDir);
    // the grip is in the palm, between the wrist and the knuckles
    this.cane.position.copy(a.at('R_Hand')).lerp(a.at('R_Finger2'), 0.85);

    this.smoke(dt, speed);
  }

  /** after standing still a while he lights a cigar: hand to the mouth every few seconds, then smoke */
  private smoke(dt: number, speed: number) {
    const a = this.actor, seated = this.pose === 'sit';
    const quiet = (this.pose === 'idle' || seated) && speed < 0.05 && a.ready;
    this.still = quiet ? this.still + dt : 0;
    const lit = this.still > (seated ? SMOKE_AFTER_SEATED : SMOKE_AFTER);
    // keeps it a little while after moving off, then pockets it
    this.cigarOut = lit ? 3 : Math.max(0, this.cigarOut - dt);
    const holding = this.cigarOut > 0 && this.pose !== 'dodge' && this.pose !== 'attack';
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
      this.cigar.position.copy(fingers).lerp(mouth.add(V(0, 0, 0.02)), e);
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

  /** low lunge: the front knee drives forward, the back leg trails, the arms stream behind */
  private dodgePose(p: number) {
    const a = this.actor, k = Math.sin(Math.min(1, p) * Math.PI) ** 0.7;
    a.shift(0, -0.3 * k, 0);
    a.turn('Spine', SIDE, 0.35 * k);
    a.turn('Spine2', SIDE, 0.25 * k);
    a.turn('Head', SIDE, -0.35 * k);
    a.aim('L_Thigh', 'L_Calf', V(0.12, -0.4, 0.9), k); a.aim('L_Calf', 'L_Foot', V(0, -0.97, -0.2), k);
    a.aim('R_Thigh', 'R_Calf', V(-0.12, -0.75, -0.65), k); a.aim('R_Calf', 'R_Foot', V(0, -0.45, -0.9), k);
    a.aim('L_UpperArm', 'L_Forearm', V(0.45, -0.5, -0.7), k); a.aim('L_Forearm', 'L_Hand', V(0.2, -0.6, -0.6), k);
    a.aim('R_UpperArm', 'R_Forearm', V(-0.45, -0.5, -0.7), k); a.aim('R_Forearm', 'R_Hand', V(-0.2, -0.6, -0.6), k);
  }

  /** wind-up (0–0.28), swing across the front (0.28–0.56), recover; `cane` is where the cane was going to point */
  private attackPose(p: number, cane: THREE.Vector3) {
    const a = this.actor;
    const i = Math.max(1, STRIKE.findIndex(k => k.t >= p)), from = STRIKE[i - 1], to = STRIKE[i];
    const f = ease((p - from.t) / (to.t - from.t)), w = Math.min(ease(p / 0.14), ease((1 - p) / 0.3));
    const mix = (k: 'upper' | 'fore' | 'cane') => from[k].clone().normalize().lerp(to[k].clone().normalize(), f).normalize();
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
    cane.normalize().lerp(mix('cane'), w);
    if (p > 0.3 && p < 0.56) this.trailMat.opacity = 0.6;
  }
}
