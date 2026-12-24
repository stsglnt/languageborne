// Player movement and actions: walk (keys, stick or click-to-move), a strike with the torch, and switching it on and off. Stamina, damage and enemies come with the combat systems; the hooks are here.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import { Traveler } from '../actors/traveler';
import type { Collision } from '../world/collision';

export const WALK_SPEED = 1.75, RUN_SPEED = 3.7;
const RADIUS = 0.34;
const ATTACK_TIME = 0.62, ATTACK_LUNGE = 0.45;

export class Player {
  readonly model = new Traveler();
  readonly pos = new THREE.Vector3();
  facing = 0;
  speed = 0;
  /** the pace he is at, easing between a walk and a run */
  private pace = WALK_SPEED;
  private moveTarget: THREE.Vector3 | null = null;
  private actionT = 0;
  private actionDir = new THREE.Vector3();
  /** fired once at the moment the swing connects (combat hooks in here) */
  onStrike?: (at: THREE.Vector3, facing: number) => void;
  /** asked before an action starts; return false to refuse (e.g. not enough stamina) */
  canAct: () => boolean = () => true;

  constructor(public collision: Collision) {}

  get busy() { return this.model.pose === 'attack'; }

  /** where he sits (on a rest spot's seat) and where he steps to when he gets up */
  private seat: { x: number; z: number; facing: number; stand: [number, number] } | null = null;
  get seated() { return !!this.seat; }

  /** sit down on a seat: `at` [x, z], facing the way the seat faces, `h` the seat's height */
  sit(at: [number, number], facing: number, h: number) {
    const fx = Math.sin(facing), fz = Math.cos(facing);
    this.place(at[0], at[1], facing);
    this.seat = { x: at[0], z: at[1], facing, stand: [at[0] + fx * 0.65, at[1] + fz * 0.65] };
    this.model.seatH = h;
    // both hands free: the torch goes off and back into his pocket
    if (this.model.torch.on) this.switchTorch();
    this.model.pose = 'sit';
  }

  /** get up and step off the seat */
  stand() {
    if (!this.seat) return;
    this.place(...this.seat.stand, this.seat.facing);
  }

  place(x: number, z: number, facing = 0) {
    this.pos.set(x, 0, z);
    this.facing = facing;
    this.moveTarget = null;
    // wherever he is put, he is on his feet there
    if (this.seat) { this.seat = null; this.model.pose = 'idle'; }
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = facing;
  }

  /** the last few centimetres to an exact place, while he bends down */
  settleAt: THREE.Vector3 | null = null;

  walkTo(p: THREE.Vector3 | null) { this.moveTarget = p ? p.clone().setY(0) : null; }

  /** the torch on or off (he takes it out of his pocket, or puts it back) */
  switchTorch() {
    const t = this.model.torch;
    t.on = !t.on;
    audio.play('switch');
  }

  attack(toward?: THREE.Vector3) {
    if (this.seat) { this.stand(); return false; }
    if (this.busy || !this.canAct()) return false;
    if (toward) {
      const d = toward.clone().sub(this.pos);
      if (d.lengthSq() > 0.01) this.facing = Math.atan2(d.x, d.z);
    }
    this.actionDir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    this.start();
    return true;
  }

  private start() {
    this.model.pose = 'attack';
    audio.play('swing');
    this.model.action = 0;
    this.actionT = 0;
    this.moveTarget = null;
  }

  /** `move` is the wanted direction on the ground, length 0..1; he walks unless told to `run` */
  update(dt: number, move: THREE.Vector3, run = false) {
    this.model.torch.walls = this.collision;
    this.pace += ((run ? RUN_SPEED : WALK_SPEED) - this.pace) * (1 - Math.exp(-dt * 8));
    // seated: stay put until you move (any direction or a click somewhere gets him up)
    if (this.seat) {
      if (move.lengthSq() > 0.0004 || this.moveTarget) { const to = this.moveTarget; this.stand(); this.moveTarget = to; }
      else { this.speed = 0; this.model.update(dt, 0); return; }
    }
    let dx = 0, dz = 0;
    const pose = this.model.pose;
    if (pose === 'attack') {
      const before = this.actionT / ATTACK_TIME;
      this.actionT += dt;
      const p = Math.min(1, this.actionT / ATTACK_TIME);
      this.model.action = p;
      // a short step into the blow
      const lunge = (x: number) => ATTACK_LUNGE * THREE.MathUtils.clamp((x - 0.25) / 0.35, 0, 1);
      const step = lunge(p) - lunge(before);
      dx = this.actionDir.x * step; dz = this.actionDir.z * step;
      if (before < 0.42 && p >= 0.42) this.onStrike?.(this.pos.clone().addScaledVector(this.actionDir, 1.1), this.facing);
      if (p >= 1) this.model.pose = 'idle';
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
        dx = dir.x * this.pace * mag * dt;
        dz = dir.z * this.pace * mag * dt;
        const goal = Math.atan2(dir.x, dir.z);
        let diff = goal - this.facing;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        this.facing += diff * Math.min(1, dt * 12);
      }
      this.model.pose = mag > 0.02 ? 'walk' : 'idle';
    }
    const [nx, nz] = this.collision.move(this.pos.x, this.pos.z, dx, dz, RADIUS);
    const moved = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    if (pose !== 'attack') {
      this.speed = moved / Math.max(dt, 1e-4);
      // walked into a wall while clicking somewhere: give up on that target
      if (this.moveTarget && moved < 0.002) this.moveTarget = null;
    }
    this.pos.set(nx, 0, nz);
    if (this.settleAt) this.pos.lerp(this.settleAt, 1 - Math.exp(-dt * 6));
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.facing;
    this.model.update(dt, this.speed);
  }
}
