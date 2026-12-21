// Player movement and actions: walk (keys, stick or click-to-move), a dodge with invulnerable frames, and a
// light attack. Stamina, damage and enemies come with the combat systems; the hooks are here.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import { Traveler } from '../actors/traveler';
import type { Collision } from '../world/collision';

export const WALK_SPEED = 3.6;
const RADIUS = 0.34;
const DODGE_TIME = 0.46, DODGE_DIST = 3.3, IFRAMES: [number, number] = [0.06, 0.34];
const ATTACK_TIME = 0.62, ATTACK_LUNGE = 0.45;

export class Player {
  readonly model = new Traveler();
  readonly pos = new THREE.Vector3();
  facing = 0;
  speed = 0;
  private moveTarget: THREE.Vector3 | null = null;
  private actionT = 0;
  private actionDir = new THREE.Vector3();
  /** true while dodge i-frames are active */
  invulnerable = false;
  /** fired once at the moment the swing connects (combat hooks in here) */
  onStrike?: (at: THREE.Vector3, facing: number) => void;
  /** asked before an action starts; return false to refuse (e.g. not enough stamina) */
  canAct: (what: 'dodge' | 'attack') => boolean = () => true;

  constructor(public collision: Collision) {}

  get busy() { return this.model.pose === 'dodge' || this.model.pose === 'attack'; }

  /** where he sits (on a rest spot's seat) and where he steps to when he gets up */
  private seat: { x: number; z: number; facing: number; stand: [number, number] } | null = null;
  get seated() { return !!this.seat; }

  /** sit down on a seat: `at` [x, z], facing the way the seat faces, `h` the seat's height */
  sit(at: [number, number], facing: number, h: number) {
    const fx = Math.sin(facing), fz = Math.cos(facing);
    this.seat = { x: at[0], z: at[1], facing, stand: [at[0] + fx * 0.65, at[1] + fz * 0.65] };
    this.place(at[0], at[1], facing);
    this.model.seatH = h;
    this.model.pose = 'sit';
  }

  /** get up and step off the seat */
  stand() {
    if (!this.seat) return;
    const s = this.seat;
    this.seat = null;
    this.place(s.stand[0], s.stand[1], s.facing);
    this.model.pose = 'idle';
  }

  place(x: number, z: number, facing = 0) {
    this.pos.set(x, 0, z);
    this.facing = facing;
    this.moveTarget = null;
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = facing;
  }

  walkTo(p: THREE.Vector3 | null) { this.moveTarget = p ? p.clone().setY(0) : null; }

  dodge(dir: THREE.Vector3) {
    if (this.seat) { this.stand(); return false; }
    if (this.busy || !this.canAct('dodge')) return false;
    // dodge the way you're moving, or backward if standing still
    this.actionDir.copy(dir.lengthSq() > 0.01 ? dir : new THREE.Vector3(-Math.sin(this.facing), 0, -Math.cos(this.facing))).setY(0).normalize();
    if (dir.lengthSq() > 0.01) this.facing = Math.atan2(this.actionDir.x, this.actionDir.z);
    this.start('dodge');
    return true;
  }

  attack(toward?: THREE.Vector3) {
    if (this.seat) { this.stand(); return false; }
    if (this.busy || !this.canAct('attack')) return false;
    if (toward) {
      const d = toward.clone().sub(this.pos);
      if (d.lengthSq() > 0.01) this.facing = Math.atan2(d.x, d.z);
    }
    this.actionDir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    this.start('attack');
    return true;
  }

  private start(p: 'dodge' | 'attack') {
    this.model.pose = p;
    audio.play(p === 'dodge' ? 'dodge' : 'swing');
    this.model.action = 0;
    this.actionT = 0;
    this.moveTarget = null;
  }

  /** `move` is the wanted direction on the ground, length 0..1 */
  update(dt: number, move: THREE.Vector3) {
    // seated: stay put until you move (any direction or a click somewhere gets him up)
    if (this.seat) {
      if (move.lengthSq() > 0.0004 || this.moveTarget) { const to = this.moveTarget; this.stand(); this.moveTarget = to; }
      else { this.speed = 0; this.model.update(dt, 0); return; }
    }
    let dx = 0, dz = 0;
    const pose = this.model.pose;
    if (pose === 'dodge' || pose === 'attack') {
      const dur = pose === 'dodge' ? DODGE_TIME : ATTACK_TIME;
      const before = this.actionT / dur;
      this.actionT += dt;
      const p = Math.min(1, this.actionT / dur);
      this.model.action = p;
      // distance covered: fast start, soft finish (ease-out)
      const ease = (x: number) => 1 - (1 - x) * (1 - x);
      const dist = pose === 'dodge' ? DODGE_DIST : ATTACK_LUNGE * THREE.MathUtils.clamp((p - 0.25) / 0.35, 0, 1);
      const step = pose === 'dodge' ? dist * (ease(p) - ease(Math.min(1, before))) : dist - ATTACK_LUNGE * THREE.MathUtils.clamp((before - 0.25) / 0.35, 0, 1);
      dx = this.actionDir.x * step; dz = this.actionDir.z * step;
      this.invulnerable = pose === 'dodge' && p >= IFRAMES[0] / dur && p <= IFRAMES[1] / dur;
      if (pose === 'attack' && before < 0.42 && p >= 0.42) {
        this.onStrike?.(this.pos.clone().addScaledVector(this.actionDir, 1.1), this.facing);
      }
      if (p >= 1) { this.model.pose = 'idle'; this.invulnerable = false; }
      this.speed = Math.hypot(dx, dz) / Math.max(dt, 1e-4);
    } else {
      let want = move.clone();
      if (want.lengthSq() > 0.0004) this.moveTarget = null;
      else if (this.moveTarget) {
        const to = this.moveTarget.clone().sub(this.pos);
        const d = to.length();
        if (d < 0.15) this.moveTarget = null;
        else want = to.divideScalar(d).multiplyScalar(Math.min(1, d / 0.6 + 0.3));
      }
      const mag = Math.min(1, want.length());
      if (mag > 0.02) {
        const dir = want.normalize();
        dx = dir.x * WALK_SPEED * mag * dt;
        dz = dir.z * WALK_SPEED * mag * dt;
        const goal = Math.atan2(dir.x, dir.z);
        let diff = goal - this.facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.facing += diff * Math.min(1, dt * 12);
      }
      this.model.pose = mag > 0.02 ? 'walk' : 'idle';
    }
    const [nx, nz] = this.collision.move(this.pos.x, this.pos.z, dx, dz, RADIUS);
    const moved = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    if (pose !== 'dodge' && pose !== 'attack') {
      this.speed = moved / Math.max(dt, 1e-4);
      // walked into a wall while clicking somewhere: give up on that target
      if (this.moveTarget && moved < 0.002) this.moveTarget = null;
    }
    this.pos.set(nx, 0, nz);
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.facing;
    this.model.update(dt, this.speed);
  }
}
