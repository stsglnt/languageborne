// The street's own life, so the city isn't only people standing and waiting. Above ground: passers-by who stroll
// (some with a dog on a lead), some who walk off out of sight and others who come in from beyond it, cats that
// cross, sit, and stop to look at him when he comes near, and now and then a voice from a window. Underground (sky: none) people walk with somewhere
// to be: to a spot, where they stand a while, then on to the next; a few wait for the train, pacing the platform or
// leaning on one of its pillars. Rats instead of cats down there: only they
// run from him. Cats and dogs stay, and can be stroked (`pet`); a dog's owner stops for it.
// They have things to do, too: some sit on the benches with a newspaper or their knitting, some stop to read standing, two stand
// talking, somebody gets down on one knee to a cat or somebody's dog; and one or two walk off for good and are not seen again.
// Speak to a passer-by and they stop, turn to you, say one short line and walk on. The voices are lines from the traveler's own life, and rarely from a ward near
// by; they come through the same clarity as everything else (systems/aphasia), and never speak to him.
import * as THREE from 'three';
import { cat, dog, rat, type Animal } from '../actors/animals';
import { LEAN_GAP, person, type Look, type Rig } from '../actors/models';
import { PASSERS, WOMEN } from '../actors/people';
import type { Content } from '../content';
import type { VoiceLine } from '../content/types';
import { clarity } from '../systems/aphasia';
import type { GameState } from '../systems/state';
import type { Box, Collision } from '../world/collision';
import type { MapDef } from '../world/map';
import { tr } from '../systems/lang';

/** how often somebody he talks to with his torch on notices it */
export const NOTICE_TORCH = 0.55;
/** how often a passer-by says a once-only remark, while there is one left */
const ONCE_CHANCE = 0.25;

const pick = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];

/** passers-by draw from a shuffled deck of models, so the same face doesn't come round twice at once */
let deck: string[] = [];
function randomLook(): Look {
  if (!deck.length) deck = [...PASSERS].sort(() => Math.random() - 0.5);
  const model = deck.pop()!, woman = WOMEN.includes(model);
  return {
    model, height: 0.97 + Math.random() * 0.06, stoop: Math.random() < 0.15 ? 0.1 : 0, glasses: Math.random() < 0.2,
    // the hoodie and the woollen cap are part of their models
    hat: model === 'hoodie' || model === 'leszek' ? 'none' : pick<Look['hat']>(woman ? ['none', 'none', 'none', 'beret'] : ['none', 'none', 'cap', 'fedora']),
    hatColor: pick(['#2a2622', '#24282e', '#3a2a22', '#4a2a2e']),
    scarf: Math.random() < 0.35 ? pick(['#7a2a36', '#2a4a6a', '#a8884a', '#4a5a4a']) : undefined,
  };
}

/** how a walker spends their time: strolling about; leaving the screen and coming back in (above ground); going
 *  from spot to spot and standing (underground); pacing the platform, waiting for a train (underground) */
/** … or on their way out of the district, never to come back */
type Way = 'stroll' | 'leave' | 'commute' | 'pace' | 'gone';
/** taking the train: walking to the door and waiting beside it, stepping in, riding, stepping out */
interface Trip { stage: 'wait' | 'in' | 'aboard' | 'out'; path: THREE.Vector3[]; /** which door they got on at */ door?: number; train?: THREE.Object3D }
export interface Walker { trip?: Trip; rig: Rig; woman: boolean; pos: THREE.Vector3; to: THREE.Vector3; facing: number; speed: number; pause: number; dog?: Pet; heard: number[]; face?: number; /** has already stopped so he can greet the dog */ met?: boolean; /** has already met him with his torch on, and said something about it or not */ dazzled?: boolean; way: Way; post?: THREE.Vector3; atPost?: boolean;
  /** the pillar they are going to lean on, whether they lean already, and how much longer they talk while leaning */
  pillar?: Spot; leaning?: boolean; talkT?: number;
  look: Look;
  /** on a bench: which way it faces, how long they stay, and the room they take up */
  seat?: { facing: number; stay: number; box: Box };
  /** has a newspaper or a book with them, and reads when standing long enough */ reads?: boolean;
  /** talking with somebody: whom, for how long yet, who speaks and until when */
  chat?: { with: Walker; left: number; turn: number; first: boolean };
  /** stroking a cat or somebody's dog: which, from where, for how long; and how long until they feel like it again */
  petting?: { pet: Pet; at: THREE.Vector3; t: number; wait: number }; petCool: number }
interface Spot { at: THREE.Vector3; face: number }
/** beyond this from the traveler a walker is out of the iso view (it shows about ±8 m up and down, a bit more across) */
const OFF = 17;
export interface Pet { a: Animal; pos: THREE.Vector3; facing: number; lead?: THREE.Line; /** a dog: on its way to its owner's side, and how long it has stood */ going?: boolean; stood?: number; sitK: number;
  /** somebody strokes it: from where */ by?: THREE.Vector3 }
interface Cat extends Pet { to: THREE.Vector3; rest: number; rat: boolean }
/** how near he comes before a cat stops to look at him, and a dog's owner stops for him */
const NOTICE = 2.2;

export class Life {
  readonly root = new THREE.Group();
  private walkers: Walker[] = [];
  private cats: Cat[] = [];
  private nextVoice = 25 + Math.random() * 30;
  private x0: number; private x1: number; private z0: number; private z1: number;
  private under: boolean;
  /** underground: spots people walk to and stand at; and spots along the platform edge, facing the track */
  private posts: THREE.Vector3[] = [];
  private platform: Spot[] = [];
  /** underground: where one can lean on a platform pillar, looking at the track */
  private pillars: Spot[] = [];

  constructor(private def: MapDef, private c: Content, private collision: Collision, private say: (from: string, pl: string, en: string, clear?: boolean) => void,
    private state: Pick<GameState, 'has' | 'set'>) {
    const [cx, cz] = def.center ?? [0, 0];
    this.x0 = cx - def.size[0] / 2 + 1; this.x1 = cx + def.size[0] / 2 - 1;
    this.z0 = cz - def.size[1] / 2 + 1; this.z1 = cz + def.size[1] / 2 - 1;
    const life = def.life ?? {};
    this.under = def.env?.sky === 'none';
    if (this.under) this.findPosts();
    const people = life.people ?? 5, dogs = this.under ? 0 : Math.min(life.dogs ?? 1, people);
    const cats = this.under ? 0 : life.cats ?? 1, rats = this.under ? life.rats ?? 3 : 0;
    for (let i = 0; i < people; i++) {
      const start = this.free(this.anchor());
      if (!start) continue;
      const reads = i >= dogs && i % 2 === 0, look = randomLook(), rig = person(look, 0, reads ? 'read' : undefined);
      rig.work?.(false);
      // (the first has the dog; the fourth is only passing through: once out of sight they are gone)
      const way: Way = this.under ? (i % 2 === 1 && this.platform.length ? 'pace' : i === 4 ? 'gone' : 'commute') : (i % 4 === 3 ? 'gone' : i % 4 === 1 ? 'leave' : 'stroll');
      const speed = way === 'pace' ? 0.55 + Math.random() * 0.2 : way === 'commute' ? 1.25 + Math.random() * 0.3 : 0.9 + Math.random() * 0.5;
      const w: Walker = { rig, woman: WOMEN.includes(look.model), pos: start.clone(), to: start.clone(), facing: Math.random() * 6, speed, pause: Math.random() * 3, heard: [], way, look, reads, petCool: 8 + Math.random() * 25 };
      if (way === 'pace') { const p = pick(this.platform); w.post = p.at.clone(); w.pos.copy(p.at); w.to.copy(p.at); w.facing = p.face; }
      // some have been waiting for a while already
      const pillar = way === 'pace' ? this.freePillar() : undefined;
      if (pillar) { w.pillar = pillar; w.pos.copy(pillar.at); w.to.copy(pillar.at); w.facing = pillar.face; this.leanOn(w); }
      this.root.add(rig.root);
      if (i < dogs) {
        const a = dog();
        const lead = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x2a1a12 }));
        lead.frustumCulled = false;
        w.dog = { a, pos: start.clone(), facing: 0, sitK: 0, lead };
        this.root.add(a.root, lead);
      }
      this.walkers.push(w);
    }
    this.seatSome(life.sitters ?? (people ? 1 : 0));
    if (life.chats ?? people > 2) this.startChat();
    for (let i = 0; i < cats + rats; i++) {
      const start = this.free(this.anchor());
      if (!start) continue;
      const a = i < cats ? cat() : rat();
      this.cats.push({ a, pos: start.clone(), to: start.clone(), facing: 0, rest: Math.random() * 4, sitK: 0, rat: i >= cats });
      this.root.add(a.root);
    }
  }

  /** people on benches nobody else needs: not beside where somebody sits already, nor where he sits down to rest */
  private seatSome(n: number) {
    const taken = [...(this.def.npcs ?? []).filter(x => x.seat).map(x => x.at), ...(this.def.checkpoints ?? []).flatMap(c => (c.seat ? [c.seat.at] : []))];
    const free: { x: number; z: number; facing: number }[] = [];
    for (const b of this.def.props ?? []) {
      if (b.kind !== 'bench') continue;
      const facing = ((b.rot ?? 0) * Math.PI) / 180, half = (b.size?.[0] ?? 1.8) / 2 - 0.45;
      for (const o of [-half, half]) {
        const x = b.at[0] + Math.cos(facing) * o - Math.sin(facing) * 0.05, z = b.at[1] - Math.sin(facing) * o - Math.cos(facing) * 0.05;
        if (taken.every(t => Math.hypot(t[0] - x, t[1] - z) > 0.85)) free.push({ x, z, facing });
      }
    }
    for (let i = 0; i < n && free.length; i++) {
      const at = free.splice(Math.floor(Math.random() * free.length), 1)[0];
      const look = randomLook(), woman = WOMEN.includes(look.model);
      const rig = person({ ...look, hat: look.hat }, 0.45, Math.random() < 0.75 ? (woman && Math.random() < 0.5 ? 'knit' : 'read') : undefined);
      const pos = new THREE.Vector3(at.x, 0, at.z), fx = Math.sin(at.facing) * 0.45, fz = Math.cos(at.facing) * 0.45;
      const box: Box = { minX: pos.x - 0.3 + Math.min(0, fx), maxX: pos.x + 0.3 + Math.max(0, fx), minZ: pos.z - 0.3 + Math.min(0, fz), maxZ: pos.z + 0.3 + Math.max(0, fz), low: true };
      this.collision.boxes.push(box);
      rig.root.position.copy(pos);
      rig.root.rotation.y = at.facing;
      this.root.add(rig.root);
      this.walkers.push({ rig, woman, look, pos, to: pos.clone(), facing: at.facing, speed: 0.9 + Math.random() * 0.4, pause: 0, heard: [], way: 'gone', petCool: 1e9, seat: { facing: at.facing, stay: 70 + Math.random() * 160, box } });
    }
  }
  /** where passers-by sit, so he sits down beside them and not in their lap */
  get seats() { return this.walkers.filter(w => w.seat).map(w => w.pos); }

  /** two who know each other have met in the street */
  private startChat() {
    const [a, b] = this.walkers.filter(w => !w.dog && !w.seat && !w.pillar && w.way !== 'pace' && w.way !== 'gone');
    if (!a || !b) return;
    for (let i = 0; i < 12; i++) {
      const at = this.free(this.anchor());
      if (!at) continue;
      const turn = Math.random() * Math.PI * 2, x = at.x + Math.sin(turn) * 1.05, z = at.z + Math.cos(turn) * 1.05;
      if (this.collision.blocked(x, z, 0.4) || (this.def.npcs ?? []).some(n => Math.hypot(n.at[0] - at.x, n.at[1] - at.z) < 2.6 || Math.hypot(n.at[0] - x, n.at[1] - z) < 2.6)) continue;
      const left = 45 + Math.random() * 90;
      a.pos.copy(at); b.pos.set(x, 0, z);
      a.facing = turn; b.facing = turn + Math.PI;
      for (const [w, other] of [[a, b], [b, a]]) { w.to.copy(w.pos); w.pause = 0; w.chat = { with: other, left, turn: 0, first: w === a }; }
      return;
    }
  }
  private talkOn(w: Walker, dt: number, player: THREE.Vector3) {
    const c = w.chat!, o = c.with;
    // he has said something to one of them: they look at him while they answer
    const at = w.talkT ? player : o.pos, goal = Math.atan2(at.x - w.pos.x, at.z - w.pos.z);
    w.facing += Math.atan2(Math.sin(goal - w.facing), Math.cos(goal - w.facing)) * Math.min(1, dt * 6);
    if (c.first && !w.talkT && !o.talkT && (c.turn -= dt) <= 0) {
      c.turn = 2.5 + Math.random() * 4;
      const me = Math.random() < 0.5;
      w.rig.talk?.(me); o.rig.talk?.(!me);
    }
    if ((c.left -= dt) > 0 || w.talkT) return;
    for (const x of [w, o]) { x.chat = undefined; x.rig.talk?.(false); x.pause = 0.6; x.to.copy(x.pos); }
    // one of them had to be somewhere else (and comes by again: the street must not run empty)
    o.way = this.under ? 'commute' : 'leave';
  }

  /** an animal near by that nobody strokes: somebody with time goes up to it */
  private fancy(w: Walker, dt: number) {
    if (w.dog || w.way === 'pace' || w.way === 'gone' || (w.petCool -= dt) > 0) return;
    w.petCool = 3;
    const pet = this.pets().find(p => p.by === undefined && p.pos.distanceTo(w.pos) < 4.5 && !this.collision.lineBlocked(w.pos.x, w.pos.z, p.pos.x, p.pos.z));
    if (!pet) return;
    const at = pet.pos.clone().add(w.pos.clone().sub(pet.pos).setY(0).normalize().multiplyScalar(pet.a.room));
    if (this.collision.blocked(at.x, at.z, 0.3)) return;
    w.petting = { pet, at, t: 5 + Math.random() * 4, wait: 5 };
    w.rig.work?.(false);
    pet.by = w.pos;
  }
  private strokeIt(w: Walker, dt: number) {
    const s = w.petting!, d = s.at.clone().sub(w.pos).setY(0), far = d.length();
    if (far > 0.08 && s.wait > 0) {
      s.wait -= dt;
      const [nx, nz] = this.collision.move(w.pos.x, w.pos.z, (d.x / far) * Math.min(far, w.speed * dt), (d.z / far) * Math.min(far, w.speed * dt), 0.3);
      w.pos.set(nx, 0, nz);
      w.facing = this.turn(w.facing, d, Math.min(1, dt * 8));
      return;
    }
    const reached = s.pet.pos.distanceTo(w.pos) < s.pet.a.room + 0.35;
    w.facing = this.turn(w.facing, s.pet.pos.clone().sub(w.pos), Math.min(1, dt * 8));
    s.t -= dt;
    w.rig.pet?.(reached && s.t > 0.7 ? s.pet.a.crown : null);
    if (s.t > 0 && reached) return;
    w.rig.pet?.(null);
    if (s.pet.by === w.pos) s.pet.by = undefined;
    w.petting = undefined;
    w.petCool = 45 + Math.random() * 60;
    w.pause = 0.8;
    w.to.copy(w.pos);
  }

  /** off the bench: the same person on their feet */
  private getUp(w: Walker) {
    const { root } = w.rig, box = w.seat!.box;
    this.collision.boxes = this.collision.boxes.filter(b => b !== box);
    w.rig = person(w.look);
    // a step clear of the bench
    w.pos.add(new THREE.Vector3(Math.sin(w.facing), 0, Math.cos(w.facing)).multiplyScalar(0.55));
    w.to.copy(w.pos);
    w.pause = 0.5;
    w.seat = undefined;
    root.removeFromParent();
    this.root.add(w.rig.root);
  }

  /** underground: a handful of spots to walk to (near the places people already are), and the platform edge */
  private findPosts() {
    for (let i = 0; i < 10; i++) { const p = this.free(this.anchor()); if (p) this.posts.push(p); }
    for (const pr of this.def.props ?? []) {
      if (pr.kind !== 'trackbed') continue;
      const [tx, tz] = pr.at, [w, d] = pr.size ?? [10, 6];
      // the platform is on the side of the trackbed the map's middle is on
      const side = Math.sign(((this.def.center ?? [0, 0])[1]) - tz) || 1;
      const z = tz + side * (d / 2 + 1.3), face = side > 0 ? Math.PI : 0;
      for (let x = tx - w / 2 + 2; x < tx + w / 2 - 2; x += 2.5)
        if (!this.collision.blocked(x, z, 0.45)) this.platform.push({ at: new THREE.Vector3(x, 0, z), face });
      for (const p of this.def.props) {
        if (p.kind !== 'pillar' || Math.abs(p.at[1] - z) > 4 || Math.abs(p.at[0] - tx) > w / 2) continue;
        const at = new THREE.Vector3(p.at[0], 0, p.at[1] - side * ((p.size?.[0] ?? 0.8) / 2 + LEAN_GAP));
        if (!this.collision.blocked(at.x, at.z, 0.28)) this.pillars.push({ at, face });
      }
    }
  }

  /** a pillar nobody leans on or is on the way to */
  private freePillar(from?: THREE.Vector3): Spot | undefined {
    const free = this.pillars.filter(p => !this.walkers.some(w => w.pillar === p) && (!from || !this.collision.lineBlocked(from.x, from.z, p.at.x, p.at.z)));
    return free.length ? pick(free) : undefined;
  }
  private leanOn(w: Walker) {
    w.leaning = true;
    w.face = w.pillar!.face;
    w.pause = 14 + Math.random() * 26;
    w.rig.lean?.(true);
  }

  /** a walkable spot out of the traveler's sight that has a straight way to `to` */
  private offscreen(player: THREE.Vector3, to: THREE.Vector3): THREE.Vector3 | null {
    for (let i = 0; i < 40; i++) {
      const x = this.x0 + Math.random() * (this.x1 - this.x0), z = this.z0 + Math.random() * (this.z1 - this.z0);
      if (Math.hypot(x - player.x, z - player.z) < OFF + 1) continue;
      if (this.collision.blocked(x, z, 0.4) || this.collision.lineBlocked(x, z, to.x, to.z)) continue;
      return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  /** what a walker does on reaching where they were going */
  private arrive(w: Walker, player: THREE.Vector3) {
    const far = (p: THREE.Vector3) => Math.hypot(p.x - player.x, p.z - player.z) > OFF;
    switch (w.way) {
      case 'stroll':
        w.pause = w.reads && Math.random() < 0.5 ? 9 + Math.random() * 14 : Math.random() < 0.4 ? 1 + Math.random() * 3 : 0;
        w.to = this.target(w.pos, 5, 16, Math.random() < 0.5 ? player : undefined) ?? w.pos.clone();
        break;
      case 'gone':
      case 'leave': {
        if (w.way === 'gone' && far(w.pos)) { this.lost.push(w); return; }
        if (far(w.pos)) {
          // gone out of sight: come back in from somewhere else, heading into the traveler's part of the street
          for (let i = 0; i < 12; i++) {
            const a = Math.random() * Math.PI * 2, r = 2 + Math.random() * 7;
            const goal = new THREE.Vector3(player.x + Math.cos(a) * r, 0, player.z + Math.sin(a) * r);
            if (this.collision.blocked(goal.x, goal.z, 0.4) || this.crowds(goal.x, goal.z)) continue;
            const from = this.offscreen(player, goal);
            if (!from) continue;
            w.pos.copy(from); w.to = goal; w.pause = 2 + Math.random() * 6;
            if (w.dog) w.dog.pos.copy(from);
            return;
          }
        }
        // walk off: somewhere out of sight, in a straight line
        for (let i = 0; i < 30; i++) {
          const x = this.x0 + Math.random() * (this.x1 - this.x0), z = this.z0 + Math.random() * (this.z1 - this.z0);
          if (Math.hypot(x - player.x, z - player.z) < OFF + 2 || this.collision.blocked(x, z, 0.4) || this.collision.lineBlocked(w.pos.x, w.pos.z, x, z)) continue;
          w.to = new THREE.Vector3(x, 0, z);
          return;
        }
        w.to = this.target(w.pos, 6, 20) ?? w.pos.clone();
        break;
      }
      case 'commute': {
        // stand a while where they came to, then on to another spot they can walk straight to
        w.pause = 5 + Math.random() * 14;
        const next = this.posts.filter(p => p.distanceTo(w.pos) > 4 && !this.collision.lineBlocked(w.pos.x, w.pos.z, p.x, p.z));
        w.to = next.length ? pick(next).clone() : this.target(w.pos, 4, 12) ?? w.pos.clone();
        break;
      }
      case 'pace': {
        // a few steps along the platform and back, stopping to look down the track
        if (w.pillar) { this.leanOn(w); break; }
        const post = w.post!;
        const spot = this.platform.find(p => p.at.distanceTo(post) < 0.1);
        if (w.atPost === false || w.pos.distanceTo(post) > 0.5) { w.to = post.clone(); w.atPost = true; w.pause = 0.8 + Math.random() * 2; break; }
        w.pause = 2 + Math.random() * 5;
        w.face = spot?.face;
        if (Math.random() < 0.3 && (w.pillar = this.freePillar(w.pos))) { w.to = w.pillar.at.clone(); break; }
        if (Math.random() < 0.15 && this.platform.length > 1) { const p = pick(this.platform); w.post = p.at.clone(); w.to = p.at.clone(); break; }
        const dx = (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random() * 1.8);
        const x = post.x + dx;
        if (!this.collision.blocked(x, post.z, 0.4) && !this.collision.lineBlocked(post.x, post.z, x, post.z)) { w.to = new THREE.Vector3(x, 0, post.z); w.atPost = false; }
        break;
      }
    }
  }

  /** places people already are: the spawn, the rest spots and the townsfolk (all known to be walkable) */
  private anchor(): [number, number] {
    const spots: [number, number][] = [this.def.spawn.at, ...(this.def.checkpoints ?? []).map(c => c.at), ...(this.def.npcs ?? []).map(n => n.at)];
    return pick(spots);
  }

  /** right in front of one of the townsfolk: nobody stops there, they would hide them */
  private crowds(x: number, z: number): boolean {
    return (this.def.npcs ?? []).some(n => Math.hypot(n.at[0] - x, n.at[1] - z) < 1.8);
  }

  /** a free spot near a known walkable one */
  private free([x, z]: [number, number]): THREE.Vector3 | null {
    for (let i = 0; i < 20; i++) {
      const px = x + (Math.random() - 0.5) * 6, pz = z + (Math.random() - 0.5) * 6;
      if (!this.collision.blocked(px, pz, 0.4) && !this.crowds(px, pz) && !this.collision.lineBlocked(x, z, px, pz)) return new THREE.Vector3(px, 0, pz);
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
      if (this.collision.blocked(x, z, 0.4) || this.crowds(x, z) || this.collision.lineBlocked(from.x, from.z, x, z)) continue;
      return new THREE.Vector3(x, 0, z);
    }
    return null;
  }

  /** out of sight and not coming back */
  private lost: Walker[] = [];

  update(dt: number, t: number, player: THREE.Vector3, quiet: boolean) {
    for (const w of this.walkers) this.walk(w, dt, t, player);
    if (this.lost.length) {
      for (const w of this.lost) { w.rig.root.removeFromParent(); w.dog?.a.root.removeFromParent(); w.dog?.lead?.removeFromParent(); }
      this.walkers = this.walkers.filter(w => !this.lost.includes(w));
      this.lost = [];
    }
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
    if (w.talkT && (w.talkT -= dt) <= 0) { w.talkT = 0; w.rig.talk?.(false); }
    // enough of leaning: up straight first, then off
    if (w.leaning && w.pause - dt <= 0) { w.leaning = false; w.pillar = undefined; w.rig.lean?.(false); w.pause = 0.8; }
    if (w.trip) { this.go(w, w.trip, dt); return; }
    if (w.seat) {
      // enough: up and away, unless he is right there (that would look as if they ran from him)
      if ((w.seat.stay -= dt) <= 0 && w.pos.distanceTo(player) > 3 && !w.talkT) this.getUp(w);
      return;
    }
    if (w.chat || w.petting) {
      if (w.chat) this.talkOn(w, dt, player); else this.strokeIt(w, dt);
      w.rig.root.position.copy(w.pos);
      w.rig.root.rotation.y = w.facing;
      return;
    }
    if (!w.leaning) this.fancy(w, dt);
    if (w.reads) w.rig.work?.(w.pause > 1.5 && !w.leaning);
    if (w.dog) {
      const near = Math.hypot(w.dog.pos.x - player.x, w.dog.pos.z - player.z);
      if (near < NOTICE && !w.met) { w.met = true; w.pause = Math.max(w.pause, 4); w.face = Math.atan2(player.x - w.pos.x, player.z - w.pos.z); }
      else if (near > 6) w.met = false;
      if (w.dog.by) w.pause = Math.max(w.pause, 1.2);
    }
    const d = w.to.clone().sub(w.pos).setY(0);
    if (w.pause > 0) { w.pause -= dt; if (w.pause <= 0) w.rig.talk?.(false); if (w.face !== undefined) w.facing += Math.atan2(Math.sin(w.face - w.facing), Math.cos(w.face - w.facing)) * Math.min(1, dt * 8); if (w.pause <= 0) w.face = undefined; }
    else if (d.length() < 0.3) this.arrive(w, player);
    else {
      d.normalize();
      const [nx, nz] = this.collision.move(w.pos.x, w.pos.z, d.x * w.speed * dt, d.z * w.speed * dt, 0.3);
      if (Math.hypot(nx - w.pos.x, nz - w.pos.z) < w.speed * dt * 0.3) w.to.copy(w.pos); // stuck: choose again
      w.pos.set(nx, 0, nz);
      w.facing = this.turn(w.facing, d, Math.min(1, dt * 6));
    }
    w.rig.root.position.copy(w.pos);
    w.rig.root.rotation.y = w.facing;
    if (w.dog) {
      // the dog trots a little ahead and to the side, sniffing about, on its lead
      const p = w.dog;
      const side = new THREE.Vector3(Math.cos(w.facing), 0, -Math.sin(w.facing));
      const ahead = new THREE.Vector3(Math.sin(w.facing), 0, Math.cos(w.facing));
      const goal = w.pos.clone().addScaledVector(ahead, 0.9).addScaledVector(side, 0.55 + Math.sin(t * 0.7) * 0.3);
      const to = goal.sub(p.pos).setY(0), far = p.by ? 0 : to.length();
      // it stands until its owner has moved off, then catches up; left standing long enough, it sits down
      if (far > 0.45) p.going = true; else if (far < 0.12) p.going = false;
      let speed = 0;
      if (p.going) {
        speed = Math.min(far * 3, 3.2);
        p.pos.addScaledVector(to.normalize(), Math.min(far, speed * dt));
        p.facing = this.turn(p.facing, to, Math.min(1, dt * 5));
      }
      p.stood = p.going ? 0 : (p.stood ?? 0) + dt;
      if (p.by) speed = this.greetHand(p, p.by, dt);
      p.a.joy = THREE.MathUtils.clamp(p.a.joy + (p.by ? dt : -dt) * 2, 0, 1);
      p.sitK = THREE.MathUtils.clamp(p.sitK + (p.stood > 2.5 || (p.by && !speed) ? dt * 1.4 : -dt * 3), 0, 1);
      p.a.root.position.copy(p.pos);
      p.a.root.rotation.y = p.facing;
      p.a.update(t, dt, speed, p.sitK);
      const hand = w.pos.clone().addScaledVector(side, 0.28).setY(0.95);
      const collar = p.a.collar.getWorldPosition(new THREE.Vector3());
      p.lead!.geometry.setFromPoints([hand, collar]);
    }
  }

  // ---------- the train ----------
  /** somebody from the platform goes to stand beside the train's door (`now`: is there already) and looks at the track */
  waitAt(doorX: number, trainZ: number, now = false): Walker | null {
    const at = new THREE.Vector3(doorX - 1.5, 0, trainZ + 2.6);
    const can = this.walkers.filter(w => !w.trip && !w.seat && !w.chat && !w.petting && (now || !this.collision.lineBlocked(w.pos.x, w.pos.z, at.x, at.z)));
    // those who wait for a train anyway come first, and of them the nearest
    const w = can.sort((a, b) => Number(b.way === 'pace') - Number(a.way === 'pace') || a.pos.distanceTo(at) - b.pos.distanceTo(at))[0];
    if (!w) return null;
    // (up from the pillar first)
    w.pause = w.leaning && !now ? 0.8 : 0;
    w.leaning = false; w.pillar = undefined; w.face = undefined;
    w.rig.lean?.(false);
    w.rig.talk?.(false);
    w.trip = { stage: 'wait', path: now ? [] : [at] };
    if (now) { w.pos.copy(at); w.facing = Math.PI; }
    return w;
  }
  /** beside the door already? */
  waiting(w: Walker) { return w.trip?.stage === 'wait' && !w.trip.path.length; }
  /** through the open door and a step aside; from then on they ride along */
  board(w: Walker, train: THREE.Object3D, doorX: number, trainZ: number, door: number) {
    w.trip = { stage: 'in', door, train, path: [new THREE.Vector3(doorX, 0, trainZ + 2.1), new THREE.Vector3(doorX, 0, trainZ + 0.1), new THREE.Vector3(doorX + 1, 0, trainZ)] };
  }
  /** those inside the train */
  get riders() { return this.walkers.filter(w => w.trip?.stage === 'aboard'); }
  /** those inside move along to its far end, out of the way of the traveler's seat */
  stow() { this.riders.forEach((w, i) => { w.rig.root.position.x = 5 + i * 0.8; }); }
  /** the train has moved: whoever is inside is seen while they are between the two tunnels */
  ride(trainX: number, mouth: number, exit: number) {
    for (const w of this.riders) { w.pos.x = trainX + w.rig.root.position.x; w.rig.root.visible = w.pos.x > mouth + 0.3 && w.pos.x < exit - 0.3; }
  }
  /** out of the train and on along the platform */
  alight(w: Walker, doorX: number, trainZ: number) {
    this.root.add(w.rig.root);
    w.rig.root.visible = true;
    w.trip = { stage: 'out', path: [new THREE.Vector3(doorX, 0, trainZ + 0.1), new THREE.Vector3(doorX + 0.3, 0, trainZ + 3)] };
  }
  /** no train for them this time */
  giveUp(w: Walker) {
    w.trip = undefined;
    w.to.copy(w.pos);
    w.pause = 0;
    if (w.way !== 'pace' || !this.platform.length) return;
    w.post = this.platform.reduce((a, b) => (b.at.distanceTo(w.pos) < a.at.distanceTo(w.pos) ? b : a)).at.clone();
    w.atPost = undefined;
  }
  private go(w: Walker, trip: Trip, dt: number) {
    const next = trip.path[0];
    if (w.pause > 0) w.pause -= dt;
    else if (next) {
      const d = next.clone().sub(w.pos).setY(0), far = d.length(), step = 1.25 * dt;
      if (far <= Math.max(step, 0.05)) trip.path.shift();
      else {
        d.divideScalar(far);
        // the train is solid to everyone but those who get on and off
        if (trip.stage === 'wait') [w.pos.x, w.pos.z] = this.collision.move(w.pos.x, w.pos.z, d.x * step, d.z * step, 0.3);
        else w.pos.addScaledVector(d, step);
        w.facing = this.turn(w.facing, d, Math.min(1, dt * 8));
      }
    } else if (trip.stage === 'in') {
      trip.stage = 'aboard';
      trip.train!.add(w.rig.root);
    } else if (trip.stage === 'out') this.giveUp(w);
    else {
      const face = trip.stage === 'aboard' ? 0 : Math.PI;
      w.facing += Math.atan2(Math.sin(face - w.facing), Math.cos(face - w.facing)) * Math.min(1, dt * 5);
    }
    w.rig.root.position.copy(w.pos);
    if (trip.stage === 'aboard') w.rig.root.position.sub(trip.train!.position);
    w.rig.root.rotation.y = w.facing;
  }

  private prowl(k: Cat, dt: number, t: number, player: THREE.Vector3) {
    const near = Math.hypot(player.x - k.pos.x, player.z - k.pos.z);
    let run = 0, speed = 0.7; // run: how fast it really goes
    k.a.joy = THREE.MathUtils.clamp(k.a.joy + (k.by ? dt : -dt) * 2, 0, 1);
    if (k.rat && near < 1.8 && k.rest > 0) { k.rest = 0; k.to = this.target(k.pos, 4, 9) ?? k.pos.clone(); } // startled: off it goes
    // a cat isn't afraid of him: it turns to him, sits down and waits
    if (!k.rat && (k.by || near < NOTICE)) {
      run = this.greetHand(k, k.by ?? player, dt);
      k.rest = Math.max(k.rest, 2);
      k.sitK = THREE.MathUtils.clamp(k.sitK + (run ? -dt * 4 : dt * 2), 0, 1);
    } else if (k.rest > 0) { k.rest -= dt; k.sitK = Math.min(1, k.sitK + dt * 2); }
    else {
      const d = k.to.clone().sub(k.pos).setY(0);
      if (d.length() < 0.2) { k.rest = 3 + Math.random() * 7; k.to = this.target(k.pos, 3, 10) ?? k.pos.clone(); }
      else {
        if (k.rat && near < 3) speed = 2.6;
        d.normalize();
        const [nx, nz] = this.collision.move(k.pos.x, k.pos.z, d.x * speed * dt, d.z * speed * dt, 0.2);
        if (Math.hypot(nx - k.pos.x, nz - k.pos.z) < speed * dt * 0.3) k.to.copy(k.pos);
        k.pos.set(nx, 0, nz);
        k.facing = this.turn(k.facing, d, Math.min(1, dt * 8));
        run = speed;
        k.sitK = Math.max(0, k.sitK - dt * 4);
      }
    }
    k.a.root.position.copy(k.pos);
    k.a.root.rotation.y = k.facing;
    k.a.update(t, dt, run, k.sitK);
  }

  /** a voice from a window: mostly his own life, rarely a ward near by; only what the current clarity lets through */
  private voice() {
    const v = this.c.voices!, c = clarity();
    const ok = (l: VoiceLine) => c >= (l.min ?? 0);
    const pool = Math.random() < 0.18 && v.hospital.some(ok) ? v.hospital.filter(ok) : v.family.filter(ok);
    if (!pool.length) return;
    const line = pick(pool);
    this.say(this.def.env?.sky === 'none' ? tr('zza ściany') : tr('z okna'), line.pl, line.en);
  }

  /** it turns on the spot to whoever is there; how fast its feet go meanwhile */
  private greetHand(p: Pet, at: THREE.Vector3, dt: number) {
    const to = at.clone().sub(p.pos).setY(0), goal = Math.atan2(to.x, to.z);
    if (Math.abs(Math.atan2(Math.sin(goal - p.facing), Math.cos(goal - p.facing))) < 0.12) return 0;
    p.facing = this.turn(p.facing, to, Math.min(1, dt * 5));
    return 0.35;
  }

  private pets(): Pet[] { return [...this.cats.filter(k => !k.rat), ...this.walkers.flatMap(w => (w.dog && !w.trip ? [w.dog] : []))]; }
  /** the cat or dog within `range` of the traveler, if any (and nobody else strokes it just now) */
  nearPet(player: THREE.Vector3, range: number): Pet | null {
    let best: Pet | null = null, bd = range;
    for (const p of this.pets().filter(p => !p.by || p.by === player)) { const d = Math.hypot(p.pos.x - player.x, p.pos.z - player.z); if (d < bd) { bd = d; best = p; } }
    return best;
  }
  /** what is heard while it is stroked: a cat purrs, a dog's owner says something */
  petted(p: Pet) {
    const dog = this.walkers.some(w => w.dog === p), pool = (dog ? this.c.voices?.pet?.dog : this.c.voices?.pet?.cat) ?? [];
    if (pool.length) { const l = pick(pool); this.say(tr(dog ? 'przechodzień' : 'kot'), l.pl, l.en, !dog); }
    return dog ? 'dog' as const : 'cat' as const;
  }

  /** where the passers-by are */
  get people() { return this.walkers.filter(w => w.trip?.stage !== 'aboard').map(w => w.pos); }

  /** the passer-by within `range` of the traveler, if any */
  near(player: THREE.Vector3, range: number): Walker | null {
    let best: Walker | null = null, bd = range;
    for (const w of this.walkers) { if (w.trip) continue; const d = Math.hypot(w.pos.x - player.x, w.pos.z - player.z); if (d < bd) { bd = d; best = w; } }
    return best;
  }

  /** spoken to: they stop and turn to the traveler, say one line (not the same twice in a row; the first time he comes
   *  with his `torch` on, perhaps about that) and walk on */
  greet(w: Walker, player: THREE.Vector3, torch = false) {
    const to = Math.atan2(player.x - w.pos.x, player.z - w.pos.z);
    if (w.leaning || w.seat || w.chat || w.petting) {
      // they stay as they are and only look round
      w.pause = Math.max(w.pause, 3.4);
      w.talkT = 2.6;
      w.rig.talk?.(true, Math.atan2(Math.sin(to - w.facing), Math.cos(to - w.facing)));
    } else {
      w.pillar = undefined;
      w.to.copy(w.pos);
      w.pause = 2.6;
      w.rig.talk?.(true);
      w.face = to;
    }
    const v = this.c.voices, c = clarity();
    if (torch && !w.dazzled && v?.torch?.passers.length) {
      w.dazzled = true;
      if (Math.random() < NOTICE_TORCH) {
        const l = pick(v.torch.passers);
        this.say(tr('przechodzień'), l.pl, l.en);
        return;
      }
    }
    const once = (v?.once ?? []).filter(l => c >= (l.min ?? 0) && !this.state.has(l.flag));
    if (once.length && Math.random() < ONCE_CHANCE) {
      const l = pick(once);
      this.state.set(l.flag);
      this.say(tr('przechodzień'), w.woman ? l.woman ?? l.pl : l.pl, l.en);
      return;
    }
    const pool = [...(v?.passers ?? []), ...(w.dog ? v?.dog ?? [] : [])].filter(l => c >= (l.min ?? 0));
    if (!pool.length) return;
    const fresh = pool.map((_, i) => i).filter(i => !w.heard.includes(i));
    const i = pick(fresh.length ? fresh : pool.map((_, k) => k));
    w.heard = fresh.length ? [...w.heard, i] : [i];
    this.say(tr('przechodzień'), pool[i].pl, pool[i].en);
  }

  dispose() { this.root.removeFromParent(); }
}
