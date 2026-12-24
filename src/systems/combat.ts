// Enemies and hits. Every enemy attack is telegraphed: the enemy winds up (its eye or visor glows) while a red
// shape grows on the ground where the strike will land. Walk out of it in time. Beaten enemies drop słowa and stay down until you rest at a checkpoint.
import * as THREE from 'three';
import { guard, herald, person, type EnemyRig, type Look, type Rig } from '../actors/models';
import type { EnemyType } from '../content/types';
import { inArea, type Area, type Collision } from '../world/collision';

export const PLAYER_DAMAGE = 14;
export const STAMINA = { attack: 18, regen: 34, delay: 0.55 };

/** a boss is this much bigger than the person inside it, and turning back takes this many seconds */
const BOSS_SCALE = 1.55, TURN = 2.6;

/** seconds an enemy that lost sight of you goes on looking where it last saw you */
const SEARCH = 3.5;

/** once you have left its territory, how far back in you must step before it comes for you again */
const BORDER = 0.3;

type Phase = 'idle' | 'chase' | 'windup' | 'strike' | 'recover' | 'dead';

export interface EnemySpawn {
  id: string; type: string; at: [number, number]; facing?: number;
  boss?: {
    flag?: string; drop?: string;
    /** the ground it fights for, the whole of its arena: outside it a boss neither follows nor strikes (default: the
     *  map's ground its post stands in) */
    arena?: Area;
    /** it lets you be until you come this near (metres) or hit it (default: as far as it notices you) */
    wakes?: number;
    /** a way past without a fight: while `requires` holds it won't attack and you can talk to it (`dialogue`);
     *  once `restored` is set it stands down for good, goes by `name` and turns back into the person it was (`human`) */
    peace?: { requires: import('../content/types').Condition; dialogue: string; name: string; restored: string; human?: Look };
  };
}

let glowTex: THREE.CanvasTexture | null = null;
/** a soft round pool of light */
function glowMap() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  f.addColorStop(0, '#fff'); f.addColorStop(0.35, '#777'); f.addColorStop(1, '#000');
  g.fillStyle = f;
  g.fillRect(0, 0, 128, 128);
  return (glowTex = new THREE.CanvasTexture(c));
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

  constructor(readonly spawn: EnemySpawn, readonly type: EnemyType, readonly territory: Area | null = null) {
    this.rig = type.model === 'boss-guard' ? guard(BOSS_SCALE, true) : type.model === 'herald' ? herald() : guard(1);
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
  /** the person it turns back into, and how far along that is (0..1) */
  private human: Rig | null = null;
  private turned = 0;
  private halo: THREE.Mesh | null = null;
  /** remembered who it is: stand down, and (if the map says who that was) become them: at once, or before your eyes */
  spare(instant = false) {
    if (this.spared) return;
    this.spared = true;
    this.phase = 'idle';
    this.provoked = false;
    this.rig.charge(0);
    this.rig.calm?.();
    this.decalMat.opacity = 0;
    const look = this.spawn.boss?.peace?.human;
    if (!look) return;
    this.human = person(look);
    this.human.root.visible = false;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.MeshBasicMaterial({ color: 0xffc070, map: glowMap(), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.halo.rotation.x = -Math.PI / 2;
    this.halo.position.set(this.pos.x, 0.05, this.pos.z);
    this.rig.root.parent?.add(this.human.root, this.halo);
    if (instant) this.turned = 1;
    this.turn(0);
  }
  /** the big shape shrinks to a person's size, whitens, and in the light the person takes its place */
  private turn(dt: number) {
    if (!this.human || !this.halo) return;
    this.turned = Math.min(1, this.turned + dt / TURN);
    const k = this.turned, shrink = THREE.MathUtils.smoothstep(k, 0, 0.6), glow = Math.sin(Math.PI * Math.min(1, k));
    this.rig.root.scale.setScalar(1 - (1 - 1 / BOSS_SCALE) * shrink);
    this.rig.flash(0.4 * THREE.MathUtils.smoothstep(k, 0.3, 0.6));
    this.rig.root.visible = k < 0.6;
    this.human.root.visible = k >= 0.6;
    this.human.root.position.copy(this.pos);
    this.human.root.rotation.y = this.facing;
    (this.halo.material as THREE.MeshBasicMaterial).opacity = 0.9 * glow;
    this.halo.scale.setScalar(0.5 + 0.7 * k);
    this.halo.visible = k < 1;
  }
  /** in a conversation it stands still and looks at you */
  held = false;
  talk(on: boolean) { this.held = on; this.human?.talk?.(on); }

  get boss() { return !!this.type.boss; }
  /** you hit it although it would have left you alone: it fights until it loses you or you leave its territory */
  provoked = false;
  /** you are somewhere it doesn't let you be (`grounds` on a map): the world sets this */
  hostile = false;
  /** bosses fight. Everyone else in a coat just walks the streets, stops and stares, and can't be hurt, unless you are
   *  where you shouldn't be yet */
  get harmless() { return !this.type.boss && !this.hostile; }
  /** a boss that has noticed you (for the health bar) */
  get engaged() { return this.alive && this.phase !== 'idle'; }
  /** you are in its territory (one without a territory is at home everywhere) */
  private intruded = false;
  /** is somebody at `p` in its territory? At the border it does not waver: out is out at once, in again takes a proper step */
  watch(p: THREE.Vector3): boolean {
    if (this.territory) this.intruded = inArea(this.territory, p.x, p.z, this.intruded ? 0 : BORDER);
    return !this.territory || this.intruded;
  }
  /** can a blow from `p` hurt it? Not from outside its territory, where it could not answer */
  within(p: THREE.Vector3): boolean { return !this.territory || inArea(this.territory, p.x, p.z); }
  /** its body's radius */
  private get girth() { return this.type.model === 'boss-guard' ? 0.7 : this.type.model === 'herald' ? 1.0 : 0.4; }
  /** keep a point of its own (where it stands, where it strolls to) inside its territory */
  private confine(p: THREE.Vector3) {
    if (!this.territory) return;
    const { at, size } = this.territory, w = Math.max(0, size[0] / 2 - this.girth), d = Math.max(0, size[1] / 2 - this.girth);
    p.x = THREE.MathUtils.clamp(p.x, at[0] - w, at[0] + w);
    p.z = THREE.MathUtils.clamp(p.z, at[1] - d, at[1] + d);
  }
  /** break off whatever it was doing to you; from here it walks home (`trail`) */
  private standDown() {
    this.phase = 'idle';
    this.provoked = this.quick = false;
    this.comboLeft = this.wander = this.t = 0;
    this.rig.charge(0);
    this.decalMat.opacity = 0;
  }

  get object(): THREE.Object3D[] { return [this.rig.root, this.decal]; }

  reset() {
    this.hp = this.type.hp;
    this.phase = 'idle';
    this.provoked = this.hostile = this.intruded = false;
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
    if (!this.alive || this.harmless || !this.within(from)) return false;
    this.intruded = true;
    this.hp -= dmg;
    if (this.boss) this.provoked = true;
    this.flashT = 0.12;
    const away = this.pos.clone().sub(from).setY(0).normalize().multiplyScalar(0.25);
    this.pos.add(away);
    this.confine(this.pos);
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
    if (this.spared) {
      this.decalMat.opacity = 0;
      this.rig.root.rotation.y = this.facing;
      this.turn(dt);
      this.human?.update(time, dt);
      return;
    }
    if (this.held) { this.sync(); return; }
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
    // you left its territory, or may be there now: it lets you go at once, even in the middle of a blow
    const here = this.watch(player);
    if (this.engaged && (!here || this.harmless)) this.standDown();
    let dx = 0, dz = 0;
    this.t += dt;
    switch (this.phase) {
      case 'idle': {
        // a slow patrol around home (the harmless ones stop to stare when you come close, and those with nothing to guard wander wider)
        const span = this.harmless && !this.territory ? 9 : 4;
        this.wander -= dt;
        if (this.wander <= 0) { this.wander = 2 + Math.random() * 3; this.target.set(this.spawn.at[0] + (Math.random() - 0.5) * span, 0, this.spawn.at[1] + (Math.random() - 0.5) * span); this.confine(this.target); }
        const back = this.trail.at(-1);
        if (back) {
          if (Math.hypot(back.x - this.pos.x, back.z - this.pos.z) < 0.35) this.trail.pop();
          else this.target.copy(back);
          this.wander = 0.5;
        }
        const w = this.target.clone().sub(this.pos).setY(0);
        if (this.harmless && !back && sees && dist < 3.2) { face(to, 3); this.rig.charge(0.25); break; }
        if (this.harmless) this.rig.charge(0);
        const pace = T.speed * (back ? 0.6 : 0.3) * dt;
        if (w.length() > 0.3) { w.normalize(); dx = w.x * pace; dz = w.z * pace; face(w, 4); }
        if (here && sees && dist < (this.spawn.boss?.wakes ?? T.notice) && !this.harmless) this.phase = 'chase';
        break;
      }
      case 'chase': {
        // it lost you: whatever you did to it is forgotten (a conversation or a menu only pauses it)
        if (playerAlive && (dist > T.notice * 1.8 || this.unseen > SEARCH)) this.provoked = false;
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
      [this.pos.x, this.pos.z] = collision.move(this.pos.x, this.pos.z, dx, dz, this.girth);
      this.confine(this.pos);
    }
    this.sync();
  }
}

export function makeEnemy(spawn: EnemySpawn, types: Map<string, EnemyType>, territory: Area | null = null): Enemy {
  const t = types.get(spawn.type);
  if (!t) throw new Error(`unknown enemy type "${spawn.type}"`);
  return new Enemy(spawn, t, territory);
}
