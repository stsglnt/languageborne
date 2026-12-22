// Enemies and hits. Every enemy attack is telegraphed: the enemy winds up (its eye or visor glows) while a red
// shape grows on the ground where the strike will land. Walk out of it in time. Beaten enemies drop słowa and stay down until you rest at a checkpoint.
import * as THREE from 'three';
import { guard, herald, type EnemyRig } from '../actors/models';
import type { EnemyType } from '../content/types';
import type { Collision } from '../world/collision';

export const PLAYER_DAMAGE = 14;
export const STAMINA = { attack: 18, regen: 34, delay: 0.55 };

/** seconds an enemy that lost sight of you goes on looking where it last saw you */
const SEARCH = 3.5;

type Phase = 'idle' | 'chase' | 'windup' | 'strike' | 'recover' | 'dead';

export interface EnemySpawn {
  id: string; type: string; at: [number, number]; facing?: number;
  boss?: {
    flag?: string; drop?: string;
    /** a way past without a fight: while `requires` holds it won't attack and you can talk to it (`dialogue`);
     *  once `restored` is set it stands down for good and goes by `name` */
    peace?: { requires: import('../content/types').Condition; dialogue: string; name: string; restored: string };
  };
}

export class Enemy {
  readonly rig: EnemyRig;
  readonly pos = new THREE.Vector3();
  facing = 0;
  hp: number;
  phase: Phase = 'idle';
  private t = 0;
  private deadT = 0;
  private flashT = 0;
  private target = new THREE.Vector3();
  private wander = 0;
  private decal: THREE.Mesh;
  private decalMat: THREE.MeshBasicMaterial;
  /** set when its strike lands this frame (the world applies damage) */
  struck = false;
  /** set when it starts winding up this frame (the world plays the telegraph sound) */
  windingUp = false;
  /** quick follow-up strikes left in this combo, and whether this wind-up is a quick one */
  private comboLeft = 0;
  private quick = false;
  /** where it last saw you, and how long ago */
  private seenAt = new THREE.Vector3();
  private unseen = 0;
  /** the way it came while chasing: it walks back along it, round the corners, when it gives up */
  private trail: THREE.Vector3[] = [];

  constructor(readonly spawn: EnemySpawn, readonly type: EnemyType) {
    this.rig = type.model === 'boss-guard' ? guard(1.55, true) : type.model === 'herald' ? herald() : guard(1);
    this.hp = type.hp;
    // the telegraph: a sector in front (a swing)
    const geo = new THREE.RingGeometry(0.3, type.reach + 0.25, 24, 1, -Math.PI / 2 - 1.0, 2.0);
    // lying flat, the ring's -y becomes +z: the sector then points where the enemy faces
    geo.rotateX(-Math.PI / 2);
    this.decalMat = new THREE.MeshBasicMaterial({ color: 0xff2a40, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    this.decal = new THREE.Mesh(geo, this.decalMat);
    this.decal.position.y = 0.04;
    this.reset();
  }

  /** stood down for good (a boss you talked back to itself): no fighting, still standing */
  spared = false;
  get alive() { return this.phase !== 'dead' && !this.spared; }
  spare() { this.spared = true; this.phase = 'idle'; this.rig.charge(0); this.rig.calm?.(); this.decalMat.opacity = 0; }
  get boss() { return !!this.type.boss; }
  /** only bosses fight: everyone else in coats just walks the streets, stops and stares, and can't be hurt */
  get harmless() { return !this.type.boss; }
  /** a boss that has noticed you (for the health bar) */
  get engaged() { return this.alive && this.phase !== 'idle'; }
  get object(): THREE.Object3D[] { return [this.rig.root, this.decal]; }

  reset() {
    this.hp = this.type.hp;
    this.phase = 'idle';
    this.t = 0;
    this.deadT = 0;
    this.unseen = 0;
    this.trail = [];
    this.pos.set(this.spawn.at[0], 0, this.spawn.at[1]);
    this.facing = this.spawn.facing ?? 0;
    this.rig.die(0);
    this.rig.charge(0);
    this.rig.root.visible = true;
    this.decalMat.opacity = 0;
    this.sync();
  }

  private sync() {
    this.rig.root.position.copy(this.pos);
    this.rig.root.rotation.y = this.facing;
    if (this.phase !== 'strike' && this.phase !== 'windup') {
      this.decal.position.set(this.pos.x, 0.04, this.pos.z);
      this.decal.rotation.y = this.facing;
    }
  }

  /** where the strike lands, for the hit test */
  get strikePoint(): THREE.Vector3 {
    return this.pos.clone().add(new THREE.Vector3(Math.sin(this.facing), 0, Math.cos(this.facing)).multiplyScalar(this.type.reach * 0.6));
  }

  /** does a strike now hit something standing at p? */
  hits(p: THREE.Vector3): boolean {
    const d = p.clone().sub(this.pos);
    const dist = Math.hypot(d.x, d.z);
    if (dist > this.type.reach + 0.45) return false;
    const ang = Math.atan2(d.x, d.z) - this.facing;
    return Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))) < 1.05;
  }

  /** the player hit us; returns true when that blow was fatal */
  hurt(dmg: number, from: THREE.Vector3): boolean {
    if (!this.alive || this.harmless) return false;
    this.hp -= dmg;
    this.flashT = 0.12;
    const away = this.pos.clone().sub(from).setY(0).normalize().multiplyScalar(0.25);
    this.pos.add(away);
    // a blow gives away where you are
    this.seenAt.copy(from).setY(0);
    this.unseen = 0;
    if (this.phase === 'idle') this.phase = 'chase';
    if (this.hp <= 0) { this.phase = 'dead'; this.deadT = 0; this.decalMat.opacity = 0; return true; }
    return false;
  }

  update(dt: number, time: number, player: THREE.Vector3, playerAlive: boolean, collision: Collision) {
    this.struck = false;
    this.windingUp = false;
    this.rig.update(time, dt);
    this.flashT = Math.max(0, this.flashT - dt);
    this.rig.flash(this.flashT > 0 ? 0.8 : 0);
    if (this.spared) { this.decalMat.opacity = 0; return; }
    if (this.phase === 'dead') {
      this.deadT += dt;
      this.rig.die(Math.min(1, this.deadT / 0.6));
      if (this.deadT > 3 && !this.boss) this.rig.root.visible = false;
      return;
    }
    const T = this.type;
    const to = player.clone().sub(this.pos).setY(0);
    const dist = to.length();
    // walls hide you: it sees, turns to and swings at you only along a clear line (over waist-high things, not through walls)
    const sees = playerAlive && dist < T.notice * 1.8 && !collision.lineBlocked(this.pos.x, this.pos.z, player.x, player.z, true);
    if (sees) { this.seenAt.copy(player).setY(0); this.unseen = 0; } else this.unseen += dt;
    const face = (dir: THREE.Vector3, k: number) => {
      const goal = Math.atan2(dir.x, dir.z);
      const diff = Math.atan2(Math.sin(goal - this.facing), Math.cos(goal - this.facing));
      this.facing += diff * Math.min(1, dt * k);
    };
    let dx = 0, dz = 0;
    this.t += dt;
    switch (this.phase) {
      case 'idle': {
        // a slow patrol around home (the harmless ones wander wider, and stop to stare when you come close)
        const span = this.harmless ? 9 : 4;
        this.wander -= dt;
        if (this.wander <= 0) { this.wander = 2 + Math.random() * 3; this.target.set(this.spawn.at[0] + (Math.random() - 0.5) * span, 0, this.spawn.at[1] + (Math.random() - 0.5) * span); }
        const back = this.trail.at(-1);
        if (back) {
          if (Math.hypot(back.x - this.pos.x, back.z - this.pos.z) < 0.35) this.trail.pop();
          else this.target.copy(back);
          this.wander = 0.5;
        }
        const w = this.target.clone().sub(this.pos).setY(0);
        if (this.harmless && sees && dist < 3.2) { face(to, 3); this.rig.charge(0.25); break; }
        if (this.harmless) this.rig.charge(0);
        const pace = T.speed * (back ? 0.6 : 0.3) * dt;
        if (w.length() > 0.3) { w.normalize(); dx = w.x * pace; dz = w.z * pace; face(w, 4); }
        if (sees && dist < T.notice && !this.harmless) this.phase = 'chase';
        break;
      }
      case 'chase': {
        if (!playerAlive || dist > T.notice * 1.8 || this.unseen > SEARCH) { this.phase = 'idle'; this.wander = 0; this.rig.charge(0); break; }
        const last = this.trail.at(-1);
        if (!last || Math.hypot(last.x - this.pos.x, last.z - this.pos.z) > 0.6) this.trail.push(this.pos.clone());
        if (!sees) {
          // out of sight: on to where it last saw you, and a look around there
          const s = this.seenAt.clone().sub(this.pos).setY(0);
          if (s.length() > 0.3) { face(s, 8); s.normalize(); dx = s.x * T.speed * 0.8 * dt; dz = s.z * T.speed * 0.8 * dt; }
          else this.facing += Math.sin(this.unseen * 2.4) * dt * 1.6;
          break;
        }
        face(to, 8);
        if (dist > T.reach * 0.9) { const d = to.normalize(); dx = d.x * T.speed * dt; dz = d.z * T.speed * dt; }
        else { this.phase = 'windup'; this.windingUp = true; this.t = 0; this.target.copy(player); this.comboLeft = T.combo ?? 0; this.quick = false; }
        break;
      }
      case 'windup': {
        const k = Math.min(1, this.t / (this.quick ? T.windup * 0.55 : T.windup));
        // keep turning a little during the wind-up
        if (sees) face(to, 2.5);
        this.rig.charge(k);
        this.decal.position.copy(this.pos).setY(0.04);
        this.decal.rotation.y = this.facing;
        this.decalMat.opacity = 0.15 + 0.45 * k;
        if (k >= 1) { this.phase = 'strike'; this.t = 0; }
        break;
      }
      case 'strike': {
        if (this.t <= dt) {
          this.struck = true;
          this.decalMat.opacity = 0.9;
        }
        this.rig.charge(Math.max(0, 1 - this.t / 0.12));
        if (this.t > 0.18) {
          // a boss may swing again at once, faster, if you're still in reach
          if (this.comboLeft > 0 && sees && dist < T.reach * 1.4) { this.comboLeft--; this.quick = true; this.phase = 'windup'; this.t = 0; }
          else { this.phase = 'recover'; this.t = 0; }
        }
        break;
      }
      case 'recover': {
        this.decalMat.opacity = Math.max(0, this.decalMat.opacity - dt * 3);
        if (this.t > T.recover) this.phase = 'chase';
        break;
      }
    }
    if (dx || dz) {
      const r = T.model === 'boss-guard' ? 0.7 : T.model === 'herald' ? 1.0 : 0.4;
      [this.pos.x, this.pos.z] = collision.move(this.pos.x, this.pos.z, dx, dz, r);
    }
    this.sync();
  }
}

export function makeEnemy(spawn: EnemySpawn, types: Map<string, EnemyType>): Enemy {
  const t = types.get(spawn.type);
  if (!t) throw new Error(`unknown enemy type "${spawn.type}"`);
  return new Enemy(spawn, t);
}
