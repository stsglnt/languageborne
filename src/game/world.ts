// One loaded map with everyone in it: townsfolk, enemies, gates, checkpoints and your dropped words.
// It runs the rules that need several of those at once: talking, resting, hits both ways, dying and respawning.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import { person, terminal, type Rig } from '../actors/models';
import { fan, loudness, motor, type FanRig } from '../world/fan';
import { hat, KUBA } from '../actors/wear';
import type { Content } from '../content';
import type { Dialogue } from '../content/types';
import type { Engine } from '../render/engine';
import type { Occlusion } from '../render/occlusion';
import { Enemy, makeEnemy, PLAYER_DAMAGE, STAMINA } from '../systems/combat';
import { itemLabel, secretComplete } from '../content/collect';
import { runDialogue, wordsIn } from '../systems/dialogue';
import { MAX_HP, MAX_STAMINA, type GameState } from '../systems/state';
import type { DialogueBox } from '../ui/dialogue';
import type { Hud } from '../ui/hud';
import { loadMap, type Breakable, type CheckpointDef, type Gate, type GroundDef, type InspectDef, type LoadedMap, type MapDef, type NpcDef, type PickupDef, type TurnbackDef } from '../world/map';
import { Collision, freeSpot, inArea, territoryOf, type Box } from '../world/collision';
import { bottle, type PropDef } from '../world/props';
import type { Player } from './player';
import { Life, NOTICE_TORCH, type Pet } from './life';
import { Trains } from './trains';
import { Waitress } from './waitress';
import type { PuzzleWindow } from '../ui/puzzle/window';

const TALK_RANGE = 1.9, REST_RANGE = 1.6, GATE_RANGE = 2.4, ECHO_RANGE = 1.1, BENCH_RANGE = 1.3, INSPECT_RANGE = 1.6, PET_RANGE = 1.7, TRAM_RANGE = 1.5, SIGHT_RANGE = 5;
/** metres a second, for people going somewhere */
const NPC_PACE = 1.35;

/** `path`: on the way somewhere, and nobody to talk to until they are there */
interface Npc { def: NpcDef; rig: Rig; pos: THREE.Vector3; glasses?: boolean; box?: Box; path?: THREE.Vector3[] }
interface Pickup { def: PickupDef; root: THREE.Group }
interface Spot { def: InspectDef; glint: THREE.Mesh }
interface Shard { mesh: THREE.Mesh; vel: THREE.Vector3; spin: THREE.Vector3; life: number }

const PICKUP_RANGE = 0.9;

const HIT_PROMPT = 'R / prawy klik · uderz';

export class World {
  readonly map: LoadedMap;
  readonly enemies: Enemy[] = [];
  readonly npcs: Npc[] = [];
  private echo: THREE.Group;
  private pickups: Pickup[] = [];
  /** things to look at closely, until they are solved */
  private spots: Spot[] = [];
  private shards: Shard[] = [];
  private sinceSpend = 99;
  busy = false;
  /** settings or the notebook are open: nobody may use that to hit him */
  paused = false;
  dead = false;
  /** passers-by, dogs, cats and voices from windows */
  private life: Life;
  /** the train that comes and goes, where there is one */
  readonly trains: Trains | null = null;
  /** whoever brings the food, where some is served */
  private waitress: Waitress | null = null;
  /** walking through an exit */
  onTravel: (map: string, x: number, z: number, facing: number) => void = () => {};
  /** getting on the train by its door `k` */
  onRide: (k: number) => void = () => {};
  /** getting on the tram, once it runs */
  onTram: () => void = () => {};
  /** no exits for a moment after arriving, so you don't bounce straight back */
  private arriveT = 1;
  /** narration zones already spoken on this visit */
  private told = new Set<string>();
  /** whom he has talked to with his torch on during this visit (dialogue ids), and whether they noticed */
  private dazzled = new Map<string, boolean>();
  private lockedT = 0;
  /** called when the save should be written now (rest, death, important changes) */
  onSave: () => void = () => {};

  constructor(
    def: MapDef, private engine: Engine, occlusion: Occlusion, private c: Content,
    private state: GameState, private player: Player, private ui: { dialogue: DialogueBox; hud: Hud; puzzle: PuzzleWindow },
  ) {
    this.map = loadMap(def, engine, occlusion);
    this.life = new Life(def, c, this.map.collision, (from, pl, en, clear) => this.ui.hud.voice(from, pl, en, clear), state);
    const train = def.timetable && this.map.named.get(def.timetable.prop);
    if (train) this.trains = new Trains(engine, this.life, train, train.userData.carriage, def.timetable!);
    for (const n of def.npcs ?? []) {
      if (!state.check(n.when)) continue;
      const rig = n.kind === 'terminal' ? terminal() : n.kind === 'fan' ? fan() : person(n.look ?? { model: 'clerk' }, n.seat, n.busy);
      const pos = new THREE.Vector3(n.at[0], 0, n.at[1]);
      rig.root.position.copy(pos);
      rig.root.rotation.y = n.facing ?? 0;
      this.map.root.add(rig.root);
      // (someone who sits takes up the space in front of the seat too: their legs)
      const fx = n.seat ? Math.sin(n.facing ?? 0) * 0.45 : 0, fz = n.seat ? Math.cos(n.facing ?? 0) * 0.45 : 0;
      const box: Box = { minX: pos.x - 0.3 + Math.min(0, fx), maxX: pos.x + 0.3 + Math.max(0, fx), minZ: pos.z - 0.3 + Math.min(0, fz), maxZ: pos.z + 0.3 + Math.max(0, fz), low: true };
      const npc: Npc = { def: n, rig, pos, box };
      this.npcs.push(npc);
      if (n.arrives && !state.has(n.arrives.flag)) {
        npc.path = [...n.arrives.path, n.at].map(([x, z]) => new THREE.Vector3(x, 0, z));
        pos.copy(npc.path.shift()!);
        rig.root.position.copy(pos);
      } else this.map.collision.boxes.push(box);
    }
    const v = def.service, cook = v && this.npcs.find(n => n.def.id === v.by), meal = v && this.map.named.get(v.meal), out = v && def.exits?.find(e => e.id === v.door);
    if (v && cook && meal && out) this.waitress = new Waitress(v, cook, meal, this.map.benches, out.at, v.treat && this.map.named.get(v.treat.meal), player, state, l => ui.hud.voice(cook.def.name, l.pl, l.en, true), () => void this.eat(v.eat));
    for (const s of def.enemies ?? []) {
      const e = makeEnemy(s, c.enemies, territoryOf(s, def.grounds));
      this.enemies.push(e);
      this.map.root.add(...e.object);
      if (s.boss?.peace && state.has(s.boss.peace.restored)) e.spare(true);
      else if (s.boss?.flag && state.has(s.boss.flag)) e.phase = 'dead';
    }
    this.echo = makeEcho();
    this.map.root.add(this.echo);
    this.map.root.add(this.life.root);
    for (const g of this.map.gates) if (this.unlocked(g)) this.openGate(g, true);
    for (const b of this.map.breakables) if (state.marked('broken', this.key(b.def.id!))) this.removeBreakable(b);
    for (const p of def.pickups ?? []) {
      if (state.marked('taken', this.key(p.id))) continue;
      const root = this.c.secret?.pages.includes(p.item ?? '') ? makePage() : this.c.key?.parts.includes(p.item ?? '') ? makeKeyPart() : p.look === 'hat' ? makeHat() : p.look === 'bottle' ? makeBottle() : p.look === 'letter' ? makePage() : p.look === 'motor' ? makeMotor() : p.look === 'wool' ? makeWool() : p.look === 'umbrella' ? makeUmbrella() : makeParcel();
      root.position.set(p.at[0], 0, p.at[1]);
      this.map.root.add(root);
      this.pickups.push({ def: p, root });
    }

    ui.puzzle.forget();
    for (const i of def.inspect ?? []) {
      if (state.has(c.puzzles.get(i.puzzle)!.flag)) { this.mend(i); continue; }
      const glint = makeGlint();
      glint.position.set(i.at[0], i.h ?? 1.3, i.at[1]);
      this.map.root.add(glint);
      this.spots.push({ def: i, glint });
    }

    player.canAct = () => {
      if (this.busy || this.dead) return false;
      const ok = state.spend(STAMINA.attack);
      if (ok) this.sinceSpend = 0;
      return ok;
    };
    player.onStrike = at => this.playerStrike(at);
  }

  /** the street without its passers-by, while the tram runs through it */
  clearStreet() { this.life.root.visible = false; }

  get id() { return this.map.def.id; }
  dispose() { this.map.dispose(); this.ui.hud.setBoss(null); }
  private key(id: string) { return `${this.id}:${id}`; }

  // ---------- breakables and finds ----------
  private removeBreakable(b: Breakable) {
    this.map.collision.boxes = this.map.collision.boxes.filter(x => !b.colliders.includes(x));
    b.root.visible = false;
    b.hp = 0;
  }

  private hitBreakable(b: Breakable) {
    b.hp -= 1;
    b.shake = 0.25;
    if (b.hp > 0) { audio.play('hit', 0.6); return; }
    audio.play('break');
    this.shatter(b.root);
    this.removeBreakable(b);
    this.state.mark('broken', this.key(b.def.id!));
    if (b.def.breakable?.drop) this.state.addSlowa(b.def.breakable.drop);
  }

  /** splinters fly out from what broke */
  private shatter(root: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(root);
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a4130, roughness: 0.9, flatShading: true, transparent: true });
    const n = Math.min(18, 8 + Math.round(size.x * size.y * 4));
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06 + Math.random() * 0.12, 0.04 + Math.random() * 0.06, 0.18 + Math.random() * 0.3), mat);
      m.position.set(mid.x + (Math.random() - 0.5) * size.x, box.min.y + Math.random() * size.y, mid.z + (Math.random() - 0.5) * size.z);
      m.castShadow = true;
      const out = m.position.clone().sub(this.player.pos).setY(0).normalize();
      const vel = out.multiplyScalar(1.5 + Math.random() * 2.5).add(new THREE.Vector3((Math.random() - 0.5) * 2, 2 + Math.random() * 3, (Math.random() - 0.5) * 2));
      this.map.root.add(m);
      this.shards.push({ mesh: m, vel, spin: new THREE.Vector3(Math.random() * 12, Math.random() * 12, Math.random() * 12), life: 1.6 + Math.random() * 0.6 });
    }
  }

  private updateShards(dt: number) {
    for (const s of this.shards) {
      s.life -= dt;
      s.vel.y -= 14 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      if (s.mesh.position.y < 0.03) { s.mesh.position.y = 0.03; s.vel.multiplyScalar(0.4); s.vel.y = Math.abs(s.vel.y) * 0.3; s.spin.multiplyScalar(0.5); }
      s.mesh.rotation.x += s.spin.x * dt; s.mesh.rotation.y += s.spin.y * dt; s.mesh.rotation.z += s.spin.z * dt;
      (s.mesh.material as THREE.MeshStandardMaterial).opacity = Math.min(1, s.life * 2);
      if (s.life <= 0) { this.map.root.remove(s.mesh); s.mesh.geometry.dispose(); }
    }
    this.shards = this.shards.filter(s => s.life > 0);
  }

  private async takePickup(p: Pickup) {
    this.pickups = this.pickups.filter(x => x !== p);
    this.map.root.remove(p.root);
    const d = p.def;
    audio.play('pickup');
    this.state.mark('taken', this.key(d.id));
    if (d.slowa) this.state.addSlowa(d.slowa);
    if (d.item) this.state.give(d.item, itemLabel(this.c, d.item, i => this.state.count(i), k => this.state.check(k)));
    if (d.meet?.length) this.state.meet(d.meet);
    this.onSave();
    if (d.note && !this.busy) {
      this.busy = true;
      this.player.walkTo(null);
      try { await this.narrate(d.note); } finally { this.busy = false; }
    }
    await this.revealSecret();
  }

  /** the last diary page found: the narrator reads what they add up to (once) */
  private async revealSecret() {
    const done = this.c.secret?.complete;
    if (!done || this.state.marked('taken', 'secret:' + done) || !secretComplete(this.c, i => this.state.count(i))) return;
    if (this.busy) { setTimeout(() => void this.revealSecret(), 400); return; }
    this.state.mark('taken', 'secret:' + done);
    this.onSave();
    this.busy = true;
    this.player.walkTo(null);
    try { await this.narrate(done); } finally { this.busy = false; }
  }

  // ---------- gates ----------
  private openGate(g: Gate, instant = false) {
    g.open = true;
    // a prop that only changes how it looks (the mast going quiet): it keeps its colliders
    const quiet = g.root.userData.quiet as (() => void) | undefined;
    if (!instant) audio.play('gate');
    if (quiet) { quiet(); return; }
    this.map.collision.boxes = this.map.collision.boxes.filter(b => !g.colliders.includes(b));
    const arm = g.root.userData.arm as THREE.Object3D | undefined;
    const lamp = g.root.userData.lamp as THREE.Mesh | undefined;
    if (lamp) (lamp.material as THREE.MeshBasicMaterial).color.setRGB(0.2, 2, 0.8);
    const fold = g.root.userData.fold as THREE.Object3D | undefined;
    if (fold) {
      // a grille folds up against its left post
      if (instant) { fold.scale.x = 0.08; return; }
      const t0 = performance.now();
      const slide = () => { const k = Math.min(1, (performance.now() - t0) / 1100); fold.scale.x = 1 - 0.92 * (1 - (1 - k) ** 3); if (k < 1) requestAnimationFrame(slide); };
      slide();
      return;
    }
    if (!arm) { g.root.visible = false; return; }
    if (instant) { arm.rotation.z = 1.35; return; }
    const t0 = performance.now();
    const lift = () => { const k = Math.min(1, (performance.now() - t0) / 900); arm.rotation.z = 1.35 * (1 - (1 - k) ** 3); if (k < 1) requestAnimationFrame(lift); };
    lift();
  }

  /** open for good: by itself once its condition holds, or because someone opened it by hand (`opens`) */
  private unlocked(g: Gate) { return g.def.opens ? this.state.has(g.def.opens) : this.state.check(g.requires); }

  /** what opened by itself, told once nobody is talking: it is no part of what they say */
  private opened: Gate[] = [];

  /** can he see it for himself: right by him, or in the picture? */
  private inSight(g: Gate) {
    const [x, z] = g.def.at;
    if (Math.hypot(x - this.player.pos.x, z - this.player.pos.z) < SIGHT_RANGE) return true;
    const p = new THREE.Vector3(x, 1, z).project(this.engine.rig.active);
    return Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && Math.abs(p.z) < 1;
  }

  /** a sign says that something opened, but only if it opened out of his sight */
  private tellOpened() {
    if (!this.opened.length || this.ui.dialogue.open) return;
    if (this.opened.some(g => !this.inSight(g))) this.ui.hud.event('Gdzieś coś się otworzyło.', 'Somewhere, something opened.');
    this.opened = [];
  }

  private refreshGates() {
    for (const g of this.map.gates) if (!g.open && this.unlocked(g)) {
      const passage = !g.root.userData.quiet && !g.def.opens;
      this.openGate(g);
      if (passage) this.opened.push(g);
    }
  }

  // ---------- interaction ----------
  private nearest<T>(list: T[], pos: (x: T) => THREE.Vector3 | [number, number], range: number): T | null {
    let best: T | null = null, bd = range;
    for (const x of list) {
      const p = pos(x);
      const [px, pz] = Array.isArray(p) ? p : [p.x, p.z];
      const d = Math.hypot(px - this.player.pos.x, pz - this.player.pos.z);
      if (d < bd) { bd = d; best = x; }
    }
    return best;
  }

  /** the place along a bench (or a gate) nearest to him: not over its ends, and not in anybody's lap */
  private spotOn(b: PropDef): [number, number] {
    const a = ((b.rot ?? 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), half = Math.max(0, (b.size?.[0] ?? (b.kind === 'chair' ? 0.4 : 1.8)) / 2 - 0.4);
    const on = (x: number, z: number) => (x - b.at[0]) * c - (z - b.at[1]) * s;
    const seated = this.npcs.filter(n => n.def.seat && Math.hypot(n.pos.x - b.at[0], n.pos.z - b.at[1]) < half + 0.4).map(n => on(n.pos.x, n.pos.z));
    for (const p of this.life.seats) if (Math.hypot(p.x - b.at[0], p.z - b.at[1]) < half + 0.4) seated.push(on(p.x, p.z));
    const along = freeSpot(THREE.MathUtils.clamp(on(this.player.pos.x, this.player.pos.z), -half, half), half, seated);
    return [b.at[0] + along * c, b.at[1] - along * s];
  }

  /** put the glasses on whoever has theirs back */
  private refreshGlasses() {
    for (const n of this.npcs) {
      const g = n.def.glasses;
      if (!g) continue;
      const item = this.map.def.pickups?.find(p => p.id === g.pickup)?.item;
      const back = this.state.has(g.flag) || (this.state.marked('taken', this.key(g.pickup)) && !!item && !this.state.count(item));
      if (back !== n.glasses) { n.glasses = back; n.rig.glasses?.(back); }
    }
  }

  /** the thing itself changes once its puzzle is solved: the locker opens, the lamps light */
  private mend(i: InspectDef) { for (const id of [i.puzzle, i.powers]) if (id) (this.map.named.get(id)?.userData.mended as (() => void) | undefined)?.(); }

  /** a bench to rest on: he has to be at the seat itself, not just near what stands beside it */
  private restSpot() { return this.nearest(this.map.def.checkpoints ?? [], c => c.seat?.at ?? c.at, REST_RANGE); }

  /** something to look at closely within reach */
  private spot() { return this.nearest(this.spots.filter(s => this.state.check(s.def.when)), s => s.def.at, INSPECT_RANGE); }

  private async inspect(s: Spot) {
    const p = this.c.puzzles.get(s.def.puzzle)!;
    const thing = this.map.named.get(p.id)?.position;
    this.player.facing = Math.atan2((thing?.x ?? s.def.at[0]) - this.player.pos.x, (thing?.z ?? s.def.at[1]) - this.player.pos.z);
    audio.play('page');
    if (!(await this.ui.puzzle.open(p))) return;
    this.spots = this.spots.filter(x => x !== s);
    this.map.root.remove(s.glint);
    this.mend(s.def);
    this.state.set(p.flag);
    this.state.apply(p.reward, i => itemLabel(this.c, i, x => this.state.count(x), k => this.state.check(k)));
    this.refreshGates();
    this.onSave();
    if (p.after) await this.narrate(p.after);
  }

  /** a boss that will listen instead of fight right now */
  private peaceful(e: Enemy) {
    const p = e.spawn.boss?.peace;
    return !!p && !e.spared && e.alive && !e.provoked && this.state.check(p.requires);
  }

  /** a gate that is still shut stands between them: he is on the side where he may be, so nobody comes for him */
  private behindGate(e: Enemy) {
    this.shut.boxes = this.map.gates.filter(g => !g.open && !g.root.userData.quiet).flatMap(g => g.colliders);
    return this.shut.lineBlocked(e.pos.x, e.pos.z, this.player.pos.x, this.player.pos.z);
  }
  private shut = new Collision();

  /** does it stand guard over a ground he may not enter yet? */
  private guards(e: Enemy) {
    const g = this.map.def.grounds?.find(g => g === e.territory);
    return !!g && !this.state.check(g.allowed);
  }

  /** somewhere he shouldn't be yet */
  private trespass(): GroundDef | undefined {
    const { x, z } = this.player.pos;
    return this.map.def.grounds?.find(g => inArea(g, x, z) && !this.state.check(g.allowed));
  }

  private target(): { kind: 'npc'; npc: Npc } | { kind: 'inspect'; spot: Spot } | { kind: 'enemy'; enemy: Enemy } | { kind: 'rest'; cp: CheckpointDef } | { kind: 'gate'; gate: Gate } | { kind: 'bench'; bench: PropDef } | { kind: 'passer' } | { kind: 'pet'; pet: Pet } | { kind: 'train'; door: number } | { kind: 'tram' } | null {
    const npc = this.nearest(this.npcs.filter(n => !n.path && !(this.waitress?.away && n.def.id === this.map.def.service!.by)), n => n.pos, TALK_RANGE);
    // whichever is nearer: the person, or the thing beside them
    const spot = this.spot(), far = (x: number, z: number) => Math.hypot(x - this.player.pos.x, z - this.player.pos.z);
    if (spot && (!npc || far(...spot.def.at) < far(npc.pos.x, npc.pos.z))) return { kind: 'inspect', spot };
    // beside someone who sits: the free place, if he stands nearer to it than to them (once he sits there, they can talk)
    if (npc?.def.seat && !this.player.seated) {
      const near = far(npc.pos.x, npc.pos.z), cp = this.restSpot(), bench = this.nearest(this.map.benches, b => this.spotOn(b), BENCH_RANGE);
      if (cp?.seat && far(...cp.seat.at) < near) return { kind: 'rest', cp };
      if (!cp && bench && far(...this.spotOn(bench)) < near) return { kind: 'bench', bench };
    }
    // an animal, when it is nearer than anybody to talk to
    const passer = this.life.near(this.player.pos, TALK_RANGE), pet = this.player.seated ? null : this.life.nearPet(this.player.pos, PET_RANGE);
    // a tram that is ready to go, when its door is nearer than anybody: a cat sitting beside it mustn't keep him from getting on
    const tram = this.map.def.tram, door = tram && !this.player.seated ? far(...tram.door) : Infinity;
    if (door < TRAM_RANGE && this.tramRuns && [npc?.pos, passer?.pos, pet?.pos].every(p => !p || door < far(p.x, p.z))) return { kind: 'tram' };
    if (pet && [npc?.pos, passer?.pos].every(p => !p || far(pet.pos.x, pet.pos.z) < far(p.x, p.z))) return { kind: 'pet', pet };
    if (npc) return { kind: 'npc', npc };
    if (passer) return { kind: 'passer' };
    const train = this.player.seated ? null : this.trains?.doorFor(this.player.pos) ?? null;
    if (train !== null) return { kind: 'train', door: train };
    if (door < TRAM_RANGE) return { kind: 'tram' };
    const enemy = this.nearest(this.enemies.filter(e => e.spared || this.peaceful(e)), e => e.pos, TALK_RANGE + 0.6);
    if (enemy) return { kind: 'enemy', enemy };
    const cp = this.restSpot();
    if (cp) return { kind: 'rest', cp };
    const bench = this.nearest(this.map.benches, b => this.spotOn(b), BENCH_RANGE);
    if (bench) return { kind: 'bench', bench };
    const gate = this.nearest(this.map.gates.filter(g => !g.open && g.def.locked), g => this.spotOn(g.def), GATE_RANGE);
    if (gate) return { kind: 'gate', gate };
    return null;
  }

  /** something in reach of a blow: a hostile that has noticed him, or (`things`) a crate or planks that would break */
  private strikeable(things: boolean) {
    const { x, z } = this.player.pos;
    if (!things) return this.enemies.some(e => e.alive && !e.harmless && !e.spared && e.engaged && !this.peaceful(e) && Math.hypot(e.pos.x - x, e.pos.z - z) < 5 && !this.map.collision.lineBlocked(x, z, e.pos.x, e.pos.z, true));
    return this.map.breakables.some(b => b.hp > 0 && b.colliders.some(c => Math.hypot(Math.max(c.minX - x, 0, x - c.maxX), Math.max(c.minZ - z, 0, z - c.maxZ)) < 1.5));
  }

  /** the quiet prompt at the bottom (desktop); touch players have the Mów button */
  promptText(): string | null {
    if (this.busy || this.dead) return null;
    const t = this.target();
    const hit = this.strikeable(false) || (!t && this.strikeable(true)) ? HIT_PROMPT : null;
    if (!t) return hit;
    return (hit ? `${hit}   ` : '') + (t.kind === 'bench' ? (this.player.seated ? 'E · wstań' : 'E · usiądź') : t.kind === 'pet' ? 'E · pogłaszcz' : t.kind === 'train' || (t.kind === 'tram' && this.tramRuns) ? 'E · wsiądź' : t.kind === 'tram' ? 'E · sprawdź' : t.kind === 'inspect' ? 'E · zbadaj' : t.kind === 'rest' ? 'E · odpocznij' : t.kind === 'npc' || t.kind === 'enemy' || t.kind === 'passer' ? 'E · …' : this.canOpen(t.gate) ? 'E · otwórz' : 'E · sprawdź');
  }

  /** does a wall, or somebody on their feet, stand between two points? (for the camera) */
  inTheWay(x1: number, z1: number, x2: number, z2: number): boolean {
    if (this.map.collision.lineBlocked(x1, z1, x2, z2, true)) return true;
    const line = new THREE.Line3(new THREE.Vector3(x1, 0, z1), new THREE.Vector3(x2, 0, z2)), near = new THREE.Vector3();
    const people = [...this.life.people, ...this.npcs.filter(n => !n.def.seat).map(n => n.pos), ...this.enemies.filter(e => e.phase !== 'dead').map(e => e.pos)];
    return people.some(p => line.closestPointToPoint(p, true, near).distanceTo(p) < 0.5);
  }

  private get tramRuns() { return this.state.check(this.map.def.tram?.requires); }

  /** a way he won't go: he stops, says why, and walks back out of it */
  private async turnBack(b: TurnbackDef) {
    const { player } = this;
    this.busy = true;
    player.walkTo(null);
    try {
      await this.narrate(b.node);
      this.onSave();
      const to = new THREE.Vector3(b.to[0], 0, b.to[1]);
      player.walkTo(to);
      for (let i = 0; i < 100 && player.pos.distanceTo(to) > 0.3; i++) await new Promise(r => setTimeout(r, 50));
      player.walkTo(null);
      if (inArea(b, player.pos.x, player.pos.z)) player.place(...b.to, player.facing);
    } finally { this.busy = false; }
  }

  private canOpen(g: Gate) { return !!g.def.opens && this.state.check(g.requires); }

  /** where those he can talk to are, within `range` of him */
  peopleNear(range: number) { return this.npcs.filter(n => n.pos.distanceTo(this.player.pos) < range).map(n => n.pos); }

  async interact() {
    if (this.busy || this.dead) return;
    const t = this.target();
    if (!t) return;
    if (t.kind === 'passer') {
      // a quick word in passing: no dialogue box, they answer and walk on
      const w = this.life.near(this.player.pos, TALK_RANGE);
      if (w) { this.player.facing = Math.atan2(w.pos.x - this.player.pos.x, w.pos.z - this.player.pos.z); this.life.greet(w, this.player.pos, this.player.model.torch.on); }
      return;
    }
    if (t.kind === 'pet') { await this.stroke(t.pet); return; }
    if (t.kind === 'train') { this.onRide(t.door); return; }
    if (t.kind === 'tram' && this.tramRuns) { this.onTram(); return; }
    if (t.kind === 'bench') {
      // just a seat: resting (which saves, heals and brings the Silent back) is for the checkpoints
      if (this.player.seated) { this.player.stand(); return; }
      const [x, z] = this.spotOn(t.bench);
      this.player.sit([x, z], ((t.bench.rot ?? 0) * Math.PI) / 180, 0.45);
      if (this.waitress?.servedAt(t.bench)) await this.eat(this.map.def.service!.eat);
      return;
    }
    if (t.kind === 'gate' && this.canOpen(t.gate)) {
      this.player.walkTo(null);
      this.player.facing = Math.atan2(t.gate.def.at[0] - this.player.pos.x, t.gate.def.at[1] - this.player.pos.z);
      this.state.set(t.gate.def.opens!);
      this.refreshGates();
      // let it be seen opening before an exit right behind it takes him
      this.arriveT = Math.max(this.arriveT, 1.4);
      this.onSave();
      return;
    }
    this.busy = true;
    this.player.walkTo(null);
    try {
      if (t.kind === 'npc') {
        // they turn to you; whoever sits or leans stays as they are and only looks round
        const n = t.npc, settled = !!n.def.seat || n.def.busy === 'lean' || n.def.kind === 'fan', to = Math.atan2(this.player.pos.x - n.pos.x, this.player.pos.z - n.pos.z);
        if (!settled) n.rig.root.rotation.y = to;
        if (!this.player.seated) this.player.facing = to + Math.PI;
        const d = this.c.dialogues.get(n.def.dialogue), round = to - (n.def.facing ?? 0);
        n.rig.talk?.(true, Math.atan2(Math.sin(round), Math.cos(round)));
        try { if (d) await this.byTorchlight(d, n.def.name, false, () => runDialogue(d, this.ui.dialogue, this.state, this.c, id => this.name(id))); }
        finally { n.rig.talk?.(false); if (n.def.busy) n.rig.root.rotation.y = n.def.facing ?? 0; }
        this.refreshGates();
        this.onSave();
        this.busy = false;
        await this.revealSecret();
      } else if (t.kind === 'inspect') {
        await this.inspect(t.spot);
        this.busy = false;
        await this.revealSecret();
      } else if (t.kind === 'enemy') {
        const e = t.enemy, p = e.spawn.boss!.peace!;
        e.facing = Math.atan2(this.player.pos.x - e.pos.x, this.player.pos.z - e.pos.z);
        this.player.facing = Math.atan2(e.pos.x - this.player.pos.x, e.pos.z - this.player.pos.z);
        const d = this.c.dialogues.get(p.dialogue);
        e.talk(true);
        try { if (d) await this.byTorchlight(d, this.name(e.spawn.id), !this.state.has(p.restored), () => runDialogue(d, this.ui.dialogue, this.state, this.c, id => this.name(id))); }
        finally { e.talk(false); }
        // (once he remembers he turns back into himself while still speaking: see update)
        this.refreshGates();
        this.onSave();
      } else if (t.kind === 'rest') {
        this.rest(t.cp);
        const seat = t.cp.seat;
        if (seat) this.player.sit(seat.at, seat.facing, seat.h ?? 0.5);
        await this.narrate('rested');
      } else if (t.kind === 'tram') {
        if (this.map.def.tram!.locked) await this.narrate(this.map.def.tram!.locked);
      } else {
        await this.narrate(t.gate.def.locked!);
        // (without the right to, he may still have forced it)
        this.refreshGates();
        this.onSave();
      }
    } finally {
      this.busy = false;
    }
  }

  /** he talks to somebody with his torch on: some notice and say something about it (once a visit): he puts it out, and
   *  switches it on again when they have finished. The others don't mind, and it stays on. Whoever has lost their words says it `garbled` */
  private async byTorchlight(d: Dialogue, name: string, garbled: boolean, talk: () => Promise<unknown>) {
    const { torch } = this.player.model, lines = [this.c.voices?.torch?.people[d.id] ?? []].flat();
    if (!torch.on || !lines.length) { await talk(); return; }
    const first = !this.dazzled.has(d.id);
    if (first) this.dazzled.set(d.id, Math.random() < NOTICE_TORCH);
    if (!this.dazzled.get(d.id)) { await talk(); return; }
    if (first) {
      const line = lines[Math.floor(Math.random() * lines.length)];
      if (!garbled) this.state.meet(wordsIn(line.pl, this.c));
      await this.ui.dialogue.line(name, line.pl, line.en, garbled ? 'garbled' : undefined);
    }
    this.player.switchTorch();
    try { await talk(); } finally { if (!torch.on && !this.player.seated) this.player.switchTorch(); }
  }

  /** he goes up to a cat or a dog, gets down on one knee and strokes it a while; it holds still for him */
  private async stroke(p: Pet) {
    const { pos, model } = this.player, wait = (ms: number) => new Promise(r => setTimeout(r, ms));
    this.busy = true;
    p.by = pos;
    try {
      // at arm's length, on the side he comes from
      const away = pos.clone().sub(p.pos).setY(0);
      if (away.lengthSq() < 0.01) away.set(0, 0, 1);
      const spot = p.pos.clone().addScaledVector(away.normalize(), p.a.room);
      this.player.walkTo(spot);
      for (let i = 0; i < 40 && Math.hypot(pos.x - spot.x, pos.z - spot.z) > 0.2 && !this.dead; i++) await wait(50);
      this.player.walkTo(null);
      if (this.dead) return;
      this.player.facing = Math.atan2(p.pos.x - pos.x, p.pos.z - pos.z);
      if (!this.map.collision.blocked(spot.x, spot.z, 0.3)) this.player.settleAt = spot;
      model.petting = p.a.crown;
      await wait(700);
      audio.play(this.life.petted(p) === 'cat' ? 'purr' : 'pant');
      await wait(3600);
      model.petting = null;
      await wait(600);
    } finally { model.petting = null; this.player.settleAt = null; p.by = undefined; this.busy = false; }
  }

  /** the plate stands before him: a few bites, then what it does to him */
  private async eat(node: string) {
    this.busy = true;
    this.player.model.eating = true;
    try { await new Promise(r => setTimeout(r, 5200)); await this.narrate(node); } finally { this.busy = false; this.player.model.eating = false; }
    this.onSave();
  }

  private name(id: string): string {
    if (id === 'ty') return 'Ty';
    if (id === 'narrator') return '';
    if (id === 'dziennik') return 'Kartka z dziennika';
    if (id === 'list') return 'List';
    if (id === 'lekarka') return 'Głos lekarki';
    const e = this.enemies.find(x => x.spawn.id === id);
    const peace = e?.spawn.boss?.peace;
    if (e) return peace && this.state.has(peace.restored) ? peace.name : e.type.name;
    return this.npcs.find(n => n.def.id === id)?.def.name ?? id;
  }

  /** the narrator reads a node (also used by scenes such as the intro) */
  async narrate(node: string) {
    const d = this.c.dialogues.get('narrator');
    if (d?.nodes[node]) await runDialogue(d, this.ui.dialogue, this.state, this.c, id => this.name(id), node);
  }

  rest(cp: CheckpointDef) {
    audio.play('rest');
    this.state.rest(this.id, cp.id, cp.at[0], cp.at[1] + 1.2);
    this.resetEnemies();
    this.onSave();
  }

  private resetEnemies() {
    for (const e of this.enemies) {
      if (e.spared || (e.spawn.boss?.flag && this.state.has(e.spawn.boss.flag))) continue; // beaten or restored bosses stay so
      e.reset();
    }
  }

  // ---------- combat ----------
  private playerStrike(at: THREE.Vector3) {
    for (const b of this.map.breakables) {
      if (b.hp <= 0) continue;
      // close enough to any of its collider boxes
      const near = b.colliders.some(c => Math.hypot(Math.max(c.minX - at.x, 0, at.x - c.maxX), Math.max(c.minZ - at.z, 0, at.z - c.maxZ)) < 0.75);
      if (near) this.hitBreakable(b);
    }
    for (const e of this.enemies) {
      if (!e.alive || e.harmless || !e.within(this.player.pos)) continue;
      const r = e.type.model === 'boss-guard' ? 1.7 : e.type.model === 'herald' ? 2.4 : 1.25;
      if (Math.hypot(e.pos.x - at.x, e.pos.z - at.z) > r) continue;
      if (this.map.collision.lineBlocked(this.player.pos.x, this.player.pos.z, e.pos.x, e.pos.z, true)) continue;
      audio.play('hit');
      if (e.hurt(PLAYER_DAMAGE, this.player.pos)) this.defeated(e);
    }
  }

  private defeated(e: Enemy) {
    this.state.addSlowa(e.type.slowa);
    setTimeout(() => audio.play('coin'), 250);
    const b = e.spawn.boss;
    if (e.boss) this.state.onEvent({ kind: 'boss', id: e.spawn.id });
    if (b?.flag) this.state.set(b.flag);
    if (b?.drop) { this.state.give(b.drop, itemLabel(this.c, b.drop, i => this.state.count(i), k => this.state.check(k))); void this.revealSecret(); }
    if (b) { this.refreshGates(); this.onSave(); }
  }

  private async die() {
    this.dead = true;
    audio.play('death');
    this.player.walkTo(null);
    this.state.faint(this.id);
    this.player.model.root.rotation.z = 1.45;
    this.player.model.root.position.y = 0.25;
    await this.ui.hud.death();
    this.player.model.root.rotation.z = 0;
    this.player.model.root.position.y = 0;
    this.state.hp = MAX_HP;
    this.state.stamina = MAX_STAMINA;
    // back to where the location begins, wherever he fell
    const { at, facing } = this.map.def.spawn;
    this.player.place(...at, facing ?? 0);
    this.resetEnemies();
    this.engine.rig.focus.copy(this.player.pos);
    this.dead = false;
    this.ui.hud.clearDeath();
    this.onSave();
  }

  /** people going somewhere: out of the door once they have a reason to, or to where they stand from now on */
  private walkPeople(dt: number) {
    for (const n of [...this.npcs]) {
      const { leaves, arrives } = n.def;
      if (!n.path) {
        if (!leaves || this.busy || !this.state.check(leaves.when)) continue;
        this.map.collision.boxes = this.map.collision.boxes.filter(b => b !== n.box);
        // on their feet: the same person, no longer sitting
        const { root } = n.rig, up = person(n.def.look ?? { model: 'clerk' });
        up.root.position.copy(root.position);
        up.root.rotation.y = root.rotation.y;
        this.map.root.remove(root);
        this.map.root.add(up.root);
        n.rig = up;
        n.path = leaves.path.map(([x, z]) => new THREE.Vector3(x, 0, z));
      }
      const next = n.path[0], { root } = n.rig;
      if (next) {
        const d = next.clone().sub(n.pos).setY(0), far = d.length(), step = NPC_PACE * dt;
        // he stands in the way: they wait for him to move
        const him = this.player.pos.clone().sub(n.pos).setY(0);
        if (him.length() < 0.75 && him.dot(d) > 0) continue;
        if (far <= Math.max(step, 0.03)) { n.pos.copy(next); n.path.shift(); }
        else {
          n.pos.addScaledVector(d, step / far);
          const turn = Math.atan2(d.x, d.z) - root.rotation.y;
          root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
        }
        root.position.copy(n.pos);
        continue;
      }
      if (leaves) { this.map.root.remove(root); this.npcs.splice(this.npcs.indexOf(n), 1); continue; }
      n.path = undefined;
      root.rotation.y = n.def.facing ?? 0;
      if (n.box) this.map.collision.boxes.push(n.box);
      this.state.set(arrives!.flag);
      this.onSave();
    }
  }

  /** who has peace at last takes their hands off their ears; the ventilator hums by how near he is */
  private refreshCalm() {
    let level = 0, rough = 1;
    for (const n of this.npcs) {
      const calm = !!n.def.calm && this.state.check(n.def.calm);
      if (n.def.calm) n.rig.work?.(!calm);
      if (n.def.kind !== 'fan') continue;
      (n.rig as FanRig).quiet(calm);
      level = loudness(n.pos.distanceTo(this.player.pos)); rough = calm ? 0 : 1;
    }
    audio.setFan(level, rough);
  }

  // ---------- per frame ----------
  update(dt: number, t: number) {
    const s = this.state;
    this.sinceSpend += dt;
    this.refreshGates();
    this.tellOpened();
    this.refreshGlasses();
    this.refreshCalm();
    for (const p of this.map.sometimes) p.root.visible = this.state.check(p.when);
    if (this.sinceSpend > STAMINA.delay && !this.player.busy) s.stamina = Math.min(MAX_STAMINA, s.stamina + STAMINA.regen * dt);

    this.waitress?.update(dt, this.busy);
    this.walkPeople(dt);
    for (const n of this.npcs) n.rig.update(t, dt);
    this.trains?.update(dt, this.player.pos, this.busy || this.dead);
    this.life.update(dt, t, this.player.pos, this.busy || this.dead);
    // stepping where he shouldn't be yet: whoever stands guard there attacks, until he is out again (they never follow)
    const ground = this.trespass();
    if (ground?.warn && !this.busy && !this.dead && !this.told.has(ground.id)) {
      this.told.add(ground.id);
      this.busy = true;
      this.player.walkTo(null);
      void this.narrate(ground.warn).finally(() => { this.busy = false; });
    }
    if (!this.paused) for (const e of this.enemies) {
      if (!e.boss) e.hostile = this.guards(e) && e.watch(this.player.pos);
      const back = e.spawn.boss?.peace;
      if (back && !e.spared && s.has(back.restored)) { e.spare(); e.talk(this.busy); audio.play('rest'); this.state.onEvent({ kind: 'boss', id: e.spawn.id }); }
      e.update(dt, t, this.player.pos, !this.dead && !this.busy && !this.peaceful(e) && !this.behindGate(e), this.map.collision);
      if (e.windingUp) audio.play('windup', e.boss ? 1.6 : 1);
      const wall = () => this.map.collision.lineBlocked(e.pos.x, e.pos.z, this.player.pos.x, this.player.pos.z, true);
      if (e.struck && !this.dead && e.hits(this.player.pos) && !wall()) {
        s.hp -= e.type.damage;
        audio.play('hurt');
        this.ui.hud.hit();
        const away = this.player.pos.clone().sub(e.pos).setY(0).normalize().multiplyScalar(0.5);
        [this.player.pos.x, this.player.pos.z] = this.map.collision.move(this.player.pos.x, this.player.pos.z, away.x, away.z, 0.34);
        if (s.hp <= 0) void this.die();
      }
    }

    const back = this.map.def.turnback;
    if (back && !this.busy && !this.dead && inArea(back, this.player.pos.x, this.player.pos.z)) void this.turnBack(back);

    // a boss that has noticed you gets its bar; a narration zone speaks once per visit
    const boss = this.enemies.find(e => e.boss && e.engaged && !this.peaceful(e) && Math.hypot(e.pos.x - this.player.pos.x, e.pos.z - this.player.pos.z) < e.type.notice * 2.2);
    this.ui.hud.setBoss(boss && !this.dead ? boss.type.name : null, boss ? boss.hp / boss.type.hp : 0, dt);
    if (!this.busy && !this.dead) for (const tr of this.map.def.triggers ?? []) {
      if (tr.kind !== 'narrate' || this.told.has(tr.id) || !tr.node || (tr.when && !s.check(tr.when))) continue;
      if (Math.hypot(tr.at[0] - this.player.pos.x, tr.at[1] - this.player.pos.z) > tr.radius) continue;
      this.told.add(tr.id);
      this.busy = true;
      this.player.walkTo(null);
      void this.narrate(tr.node).finally(() => { this.busy = false; });
      break;
    }

    // your dropped words, waiting where you fell
    const echo = s.s.echo;
    this.echo.visible = !!echo && echo.map === this.id;
    if (echo && this.echo.visible) {
      this.echo.position.set(echo.x, 0, echo.z);
      this.echo.children[0].rotation.y = t * 1.5;
      this.echo.children[0].position.y = 0.9 + Math.sin(t * 2) * 0.12;
      if (!this.dead && Math.hypot(echo.x - this.player.pos.x, echo.z - this.player.pos.z) < ECHO_RANGE) { s.recoverEcho(); audio.play('pickup'); this.onSave(); }
    }
    // smashed things shake, splinters fall, finds bob and wait
    for (const b of this.map.breakables) {
      if (b.shake <= 0) continue;
      b.shake = Math.max(0, b.shake - dt);
      const k = b.shake * 0.35;
      b.root.rotation.z = Math.sin(t * 70) * k * 0.4;
      b.root.position.x = b.def.at[0] + Math.sin(t * 90) * k * 0.3;
    }
    this.updateShards(dt);
    for (const { def, glint } of this.spots) {
      glint.visible = s.check(def.when);
      const k = 0.5 + 0.5 * Math.sin(t * 2.4);
      glint.scale.setScalar(0.75 + 0.35 * k);
      glint.rotation.y = t * 0.9;
      glint.position.y = (def.h ?? 1.3) + 0.05 * k;
    }
    // exits to other maps
    this.arriveT = Math.max(0, this.arriveT - dt);
    this.lockedT = Math.max(0, this.lockedT - dt);
    if (!this.dead && !this.busy && this.arriveT <= 0) for (const ex of this.map.def.exits ?? []) {
      if (Math.hypot(ex.at[0] - this.player.pos.x, ex.at[1] - this.player.pos.z) > ex.radius) continue;
      if (ex.requires && !this.state.check(ex.requires)) {
        if (this.lockedT <= 0 && ex.locked) { this.lockedT = 4; this.busy = true; void this.narrate(ex.locked).finally(() => { this.busy = false; }); }
        continue;
      }
      this.arriveT = 99;
      this.onTravel(ex.to, ex.spawn[0], ex.spawn[1], ex.facing ?? 0);
      break;
    }
    for (const p of this.pickups) {
      if (!(p.root.visible = s.check(p.def.when))) continue;
      p.root.children[0].position.y = 0.55 + Math.sin(t * 2.2) * 0.07;
      p.root.children[0].rotation.y = t * 0.8;
      if (!this.dead && !this.busy && Math.hypot(p.def.at[0] - this.player.pos.x, p.def.at[1] - this.player.pos.z) < PICKUP_RANGE) void this.takePickup(p);
    }
    this.map.update(t, dt);
  }
}

/** a small cold spark: something here is worth a closer look */
function makeGlint(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xdfeaff).multiplyScalar(1.8) }));
  m.geometry.scale(0.6, 1.5, 0.6);
  return m;
}

/** a small wrapped parcel with a warm glow under it: something someone hid */
function makeParcel(): THREE.Group {
  const g = new THREE.Group();
  const parcel = new THREE.Group();
  const paper = new THREE.MeshStandardMaterial({ color: 0xc9a36a, roughness: 0.8, flatShading: true, emissive: 0x3a2208 });
  const string = new THREE.MeshBasicMaterial({ color: 0x2a1a10 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.26), paper);
  body.castShadow = true;
  parcel.add(body, new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.21, 0.025), string), new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.21, 0.28), string));
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.03;
  g.add(parcel, glow);
  return g;
}

/** a child's knitted hat, yellow in a grey city */
function makeHat(): THREE.Group {
  const g = new THREE.Group(), it = new THREE.Group(), h = hat('bobble', KUBA);
  h.scale.multiplyScalar(1.35);
  h.position.y = -0.1;
  it.add(h);
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = 128;
  const soft = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  soft.addColorStop(0, '#fff'); soft.addColorStop(0.35, '#666'); soft.addColorStop(1, '#000');
  x.fillStyle = soft; x.fillRect(0, 0, 128, 128);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.8, 32), new THREE.MeshBasicMaterial({ color: 0xffc93a, map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03;
  g.add(it, glow);
  return g;
}

/** a brown medicine bottle with a warm glow under it */
function makeBottle(): THREE.Group {
  const g = new THREE.Group(), it = bottle(0x7a3a14);
  it.scale.setScalar(1.7);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.5, 24), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03;
  g.add(it, glow);
  return g;
}

/** the warm light under a find */
function underglow(color = 0xffb347) {
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03;
  return glow;
}

/** an old electric motor somebody threw away */
function makeMotor(): THREE.Group {
  const g = new THREE.Group();
  g.add(motor(1.5), underglow());
  return g;
}

/** a ball of red wool with its thread hanging out */
function makeWool(): THREE.Group {
  const g = new THREE.Group(), it = new THREE.Group(), wool = new THREE.MeshStandardMaterial({ color: 0xb3202c, roughness: 1, emissive: 0x2a0508 });
  it.add(new THREE.Mesh(new THREE.SphereGeometry(0.12, 20, 14), wool));
  for (let i = 0; i < 9; i++) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.118, 0.008, 6, 32), wool); r.rotation.set(i * 1.1, i * 0.7, i * 0.4); it.add(r); }
  it.children.forEach(o => { o.castShadow = true; });
  g.add(it, underglow(0xff7060));
  return g;
}

/** a long black umbrella, rolled */
function makeUmbrella(): THREE.Group {
  const g = new THREE.Group(), it = new THREE.Group(), black = new THREE.MeshStandardMaterial({ color: 0x1c1c22, roughness: 0.8 }), wood = new THREE.MeshStandardMaterial({ color: 0x7a4a24, roughness: 0.5 });
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.014, 0.62, 14), black), stick = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.92, 8), wood), hook = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 18, Math.PI), wood);
  hook.position.set(0.045, 0.46, 0);
  it.add(roll, stick, hook);
  it.rotation.z = 0.25;
  it.children.forEach(o => { o.castShadow = true; });
  g.add(it, underglow());
  return g;
}

/** a torn diary page, folded, glowing pale blue: part of the secret */
function makePage(): THREE.Group {
  const g = new THREE.Group(), page = new THREE.Group();
  const paper = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x30405a, flatShading: true });
  const a = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.34), paper), b = a.clone();
  a.rotation.y = 0.35; a.position.x = -0.06; b.rotation.y = -0.35; b.position.x = 0.06;
  const ink = new THREE.MeshBasicMaterial({ color: 0x24304a });
  for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.012), ink); l.position.set(0, 0.1 - i * 0.06, 0.002); a.add(l); }
  page.add(a, b);
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0x8ab8ff, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03;
  g.add(page, glow);
  return g;
}

/** a piece of an old brass key, glinting: part of the key to the Palace */
function makeKeyPart(): THREE.Group {
  const g = new THREE.Group(), part = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.85, roughness: 0.3, emissive: 0x3a2a08 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.09, 0.025, 6, 14), brass);
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.3, 6), brass);
  shaft.rotation.z = Math.PI / 2; shaft.position.x = 0.24;
  const bit = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.02), brass);
  bit.position.set(0.36, -0.05, 0);
  part.add(ring, shaft, bit);
  part.rotation.x = 0.4;
  const glow = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshBasicMaterial({ color: 0xffd070, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03;
  g.add(part, glow);
  return g;
}

/** a slowly turning amber crystal with a halo: the słowa you dropped */
function makeEcho(): THREE.Group {
  const g = new THREE.Group();
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb347).multiplyScalar(2.5) }));
  const halo = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.75, 24), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  g.add(gem, halo);
  g.visible = false;
  return g;
}
