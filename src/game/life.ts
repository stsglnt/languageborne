// The street's own life, so the city isn't only people standing and waiting: passers-by who walk from one end
// to the other (some with a dog on a lead), cats that cross, sit and bolt, and now and then a voice from a window.
// Speak to a passer-by and they stop, turn to you, say one short line and walk on. The voices are lines from the traveler's own life, and rarely from a ward near
// by; they come through the same clarity as everything else (systems/aphasia), and never speak to him.
import * as THREE from 'three';
import { cat, dog, type Animal } from '../actors/animals';
import { person, type Look, type Rig } from '../actors/models';
import type { Content } from '../content';
import type { VoiceLine } from '../content/types';
import { clarity } from '../systems/aphasia';
import type { Collision } from '../world/collision';
import type { MapDef } from '../world/map';

const COATS = ['#3a3f48', '#4a3a32', '#2e3a34', '#5a4a3a', '#3a3046', '#6a6058', '#24282e', '#5a2e2e'];
const HATS: Look['hat'][] = ['none', 'none', 'cap', 'beret', 'scarf', 'hood', 'fedora', 'kerchief'];
const HAIR = ['#2a2020', '#4a3020', '#8a7a68', '#1a1414', '#b0a090', '#6a4028'];
const SKIN = ['#c49478', '#d8b090', '#a87858', '#e0bfa0', '#8a5a40'];
const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

function randomLook(): Look {
  const skirt = Math.random() < 0.4;
  return {
    coat: pick(COATS), hat: pick(HATS), hair: pick(HAIR), skin: pick(SKIN), long: Math.random() < 0.7,
    skirt: skirt ? pick(['#3a2a2a', '#2a2a3a', '#4a3a2a']) : undefined, age: Math.random(),
    stoop: Math.random() < 0.2 ? 0.12 : 0, height: 0.94 + Math.random() * 0.1, glasses: Math.random() < 0.25,
    scarf: Math.random() < 0.3 ? pick(['#8a2a3a', '#2a4a6a', '#c8a050']) : undefined,
  };
}

interface Walker { rig: Rig; pos: THREE.Vector3; to: THREE.Vector3; facing: number; speed: number; phase: number; pause: number; dog?: Pet; heard: number[]; face?: number }
interface Pet { a: Animal; pos: THREE.Vector3; facing: number; phase: number; lead?: THREE.Line }
interface Cat extends Pet { to: THREE.Vector3; rest: number; sitK: number }

export class Life {
  readonly root = new THREE.Group();
  private walkers: Walker[] = [];
  private cats: Cat[] = [];
  private nextVoice = 25 + Math.random() * 30;
  private x0: number; private x1: number; private z0: number; private z1: number;

  constructor(private def: MapDef, private c: Content, private collision: Collision, private say: (from: string, pl: string, en: string) => void) {
    const [cx, cz] = def.center ?? [0, 0];
    this.x0 = cx - def.size[0] / 2 + 1; this.x1 = cx + def.size[0] / 2 - 1;
    this.z0 = cz - def.size[1] / 2 + 1; this.z1 = cz + def.size[1] / 2 - 1;
    const life = def.life ?? {};
    const people = life.people ?? 3, dogs = Math.min(life.dogs ?? 1, people), cats = life.cats ?? 1;
    for (let i = 0; i < people; i++) {
      const start = this.free(this.anchor());
      if (!start) continue;
      const rig = person(randomLook());
      const w: Walker = { rig, pos: start.clone(), to: start.clone(), facing: 0, speed: 0.9 + Math.random() * 0.5, phase: Math.random() * 6, pause: Math.random() * 3, heard: [] };
      this.root.add(rig.root);
      if (i < dogs) {
        const a = dog();
        const lead = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x2a1a12 }));
        lead.frustumCulled = false;
        w.dog = { a, pos: start.clone(), facing: 0, phase: 0, lead };
        this.root.add(a.root, lead);
      }
      this.walkers.push(w);
    }
    for (let i = 0; i < cats; i++) {
      const start = this.free(this.anchor());
      if (!start) continue;
      const a = cat();
      this.cats.push({ a, pos: start.clone(), to: start.clone(), facing: 0, phase: 0, rest: Math.random() * 4, sitK: 0 });
      this.root.add(a.root);
    }
  }

  /** places people already are: the spawn, the rest spots and the townsfolk (all known to be walkable) */
  private anchor(): [number, number] {
    const spots: [number, number][] = [this.def.spawn.at, ...(this.def.checkpoints ?? []).map(c => c.at), ...(this.def.npcs ?? []).map(n => n.at)];
    return pick(spots);
  }

  /** a free spot near a known walkable one */
  private free([x, z]: [number, number]): THREE.Vector3 | null {
    for (let i = 0; i < 20; i++) {
      const px = x + (Math.random() - 0.5) * 6, pz = z + (Math.random() - 0.5) * 6;
      if (!this.collision.blocked(px, pz, 0.4) && !this.collision.lineBlocked(x, z, px, pz)) return new THREE.Vector3(px, 0, pz);
    }
    return this.collision.blocked(x, z, 0.4) ? null : new THREE.Vector3(x, 0, z);
  }

  /** somewhere in the map you can walk to in a straight line from `from`, at least `min` metres away;
   *  passers-by like going past the traveler, so a target beyond him is tried first */
  private target(from: THREE.Vector3, min: number, max: number, player?: THREE.Vector3): THREE.Vector3 | null {
    for (let i = 0; i < 24; i++) {
      let x: number, z: number;
      if (player && i < 8) {
        const d = player.clone().sub(from).setY(0);
        const len = d.length();
        if (len < 1 || len > 14) continue;
        d.normalize();
        const side = (Math.random() - 0.5) * 3;
        x = player.x + d.x * (3 + Math.random() * 6) - d.z * side; z = player.z + d.z * (3 + Math.random() * 6) + d.x * side;
      } else {
        const a = Math.random() * Math.PI * 2, r = min + Math.random() * (max - min);
        x = from.x + Math.cos(a) * r; z = from.z + Math.sin(a) * r;
      }
      if (x < this.x0 || x > this.x1 || z < this.z0 || z > this.z1) continue;
      if (Math.hypot(x - from.x, z - from.z) < min) continue;
      if (this.collision.blocked(x, z, 0.4) || this.collision.lineBlocked(from.x, from.z, x, z)) continue;
      return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  update(dt: number, t: number, player: THREE.Vector3, quiet: boolean) {
    for (const w of this.walkers) this.walk(w, dt, t, player);
    for (const k of this.cats) this.prowl(k, dt, t, player);
    if (this.def.life?.voices === false || !this.c.voices || quiet) return;
    this.nextVoice -= dt;
    if (this.nextVoice <= 0) { this.nextVoice = 40 + Math.random() * 55; this.voice(); }
  }

  private turn(from: number, dir: THREE.Vector3, k: number) {
    const goal = Math.atan2(dir.x, dir.z);
    return from + Math.atan2(Math.sin(goal - from), Math.cos(goal - from)) * k;
  }

  private walk(w: Walker, dt: number, t: number, player: THREE.Vector3) {
    w.rig.update(t, dt);
    const d = w.to.clone().sub(w.pos).setY(0);
    let moving = 0;
    if (w.pause > 0) { w.pause -= dt; if (w.face !== undefined) w.facing += Math.atan2(Math.sin(w.face - w.facing), Math.cos(w.face - w.facing)) * Math.min(1, dt * 8); if (w.pause <= 0) w.face = undefined; }
    else if (d.length() < 0.3) {
      w.pause = Math.random() < 0.4 ? 1 + Math.random() * 3 : 0;
      w.to = this.target(w.pos, 5, 16, Math.random() < 0.5 ? player : undefined) ?? w.pos.clone();
    } else {
      d.normalize();
      const [nx, nz] = this.collision.move(w.pos.x, w.pos.z, d.x * w.speed * dt, d.z * w.speed * dt, 0.3);
      if (Math.hypot(nx - w.pos.x, nz - w.pos.z) < w.speed * dt * 0.3) w.to.copy(w.pos); // stuck: choose again
      w.pos.set(nx, 0, nz);
      w.facing = this.turn(w.facing, d, Math.min(1, dt * 6));
      moving = 1;
    }
    w.phase += dt * (2.2 + w.speed * 1.55) * moving;
    w.rig.root.position.copy(w.pos);
    w.rig.root.rotation.y = w.facing;
    w.rig.stride?.(w.phase, moving);
    if (w.dog) {
      // the dog trots a little ahead and to the side, sniffing about, on its lead
      const p = w.dog;
      const side = new THREE.Vector3(Math.cos(w.facing), 0, -Math.sin(w.facing));
      const ahead = new THREE.Vector3(Math.sin(w.facing), 0, Math.cos(w.facing));
      const goal = w.pos.clone().addScaledVector(ahead, 0.9).addScaledVector(side, 0.55 + Math.sin(t * 0.7) * 0.3);
      const to = goal.sub(p.pos).setY(0);
      const run = Math.min(1, to.length() * 1.5);
      if (to.length() > 0.05) { p.pos.addScaledVector(to, Math.min(1, dt * 3)); p.facing = this.turn(p.facing, to, Math.min(1, dt * 5)); }
      p.phase += dt * 11 * run;
      p.a.root.position.copy(p.pos);
      p.a.root.rotation.y = p.facing;
      p.a.stride(p.phase, run);
      p.a.update(t);
      const hand = w.pos.clone().addScaledVector(side, 0.28).setY(0.95);
      const collar = p.a.collar.getWorldPosition(new THREE.Vector3());
      p.lead!.geometry.setFromPoints([hand, collar]);
    }
  }

  private prowl(k: Cat, dt: number, t: number, player: THREE.Vector3) {
    k.a.update(t);
    const near = Math.hypot(player.x - k.pos.x, player.z - k.pos.z);
    let run = 0, speed = 0.7;
    if (near < 1.8 && k.rest > 0) { k.rest = 0; k.to = this.target(k.pos, 4, 9) ?? k.pos.clone(); } // startled: off it goes
    if (k.rest > 0) { k.rest -= dt; k.sitK = Math.min(1, k.sitK + dt * 2); }
    else {
      const d = k.to.clone().sub(k.pos).setY(0);
      if (d.length() < 0.2) { k.rest = 3 + Math.random() * 7; k.to = this.target(k.pos, 3, 10) ?? k.pos.clone(); }
      else {
        if (near < 3) speed = 2.6;
        d.normalize();
        const [nx, nz] = this.collision.move(k.pos.x, k.pos.z, d.x * speed * dt, d.z * speed * dt, 0.2);
        if (Math.hypot(nx - k.pos.x, nz - k.pos.z) < speed * dt * 0.3) k.to.copy(k.pos);
        k.pos.set(nx, 0, nz);
        k.facing = this.turn(k.facing, d, Math.min(1, dt * 8));
        run = Math.min(1, speed / 1.5);
        k.sitK = Math.max(0, k.sitK - dt * 4);
      }
    }
    k.phase += dt * (6 + speed * 5) * (run > 0 ? 1 : 0);
    k.a.root.position.copy(k.pos);
    k.a.root.rotation.y = k.facing;
    k.a.stride(k.phase, run);
    if (k.sitK > 0) k.a.sit(k.sitK);
  }

  /** a voice from a window: mostly his own life, rarely a ward near by; only what the current clarity lets through */
  private voice() {
    const v = this.c.voices!, c = clarity();
    const ok = (l: VoiceLine) => c >= (l.min ?? 0);
    const pool = Math.random() < 0.18 && v.hospital.some(ok) ? v.hospital.filter(ok) : v.family.filter(ok);
    if (!pool.length) return;
    const line = pick(pool);
    this.say(this.def.env?.sky === 'none' ? 'zza ściany' : 'z okna', line.pl, line.en);
  }

  /** the passer-by within `range` of the traveler, if any */
  near(player: THREE.Vector3, range: number): Walker | null {
    let best: Walker | null = null, bd = range;
    for (const w of this.walkers) { const d = Math.hypot(w.pos.x - player.x, w.pos.z - player.z); if (d < bd) { bd = d; best = w; } }
    return best;
  }

  /** spoken to: they stop and turn to the traveler, say one line (not the same twice in a row) and walk on */
  greet(w: Walker, player: THREE.Vector3) {
    w.to.copy(w.pos);
    w.pause = 2.6;
    w.face = Math.atan2(player.x - w.pos.x, player.z - w.pos.z);
    const v = this.c.voices, c = clarity();
    const pool = [...(v?.passers ?? []), ...(w.dog ? v?.dog ?? [] : [])].filter(l => c >= (l.min ?? 0));
    if (!pool.length) return;
    const fresh = pool.map((_, i) => i).filter(i => !w.heard.includes(i));
    const i = pick(fresh.length ? fresh : pool.map((_, k) => k));
    w.heard = fresh.length ? [...w.heard, i] : [i];
    this.say('przechodzień', pool[i].pl, pool[i].en);
  }

  dispose() { this.root.removeFromParent(); }
}
