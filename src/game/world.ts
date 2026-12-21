// One loaded map with everyone in it: townsfolk, enemies, gates, checkpoints and your dropped words.
// It runs the rules that need several of those at once: talking, resting, hits both ways, dying and respawning.
import * as THREE from 'three';
import { person, type Rig } from '../actors/models';
import type { Content } from '../content';
import type { Engine } from '../render/engine';
import type { Occlusion } from '../render/occlusion';
import { Enemy, makeEnemy, PLAYER_DAMAGE, STAMINA } from '../systems/combat';
import { runDialogue } from '../systems/dialogue';
import { MAX_HP, MAX_STAMINA, type GameState } from '../systems/state';
import type { DialogueBox } from '../ui/dialogue';
import type { Hud } from '../ui/hud';
import { loadMap, type CheckpointDef, type Gate, type LoadedMap, type MapDef, type NpcDef } from '../world/map';
import type { Player } from './player';

const TALK_RANGE = 1.9, REST_RANGE = 2.4, GATE_RANGE = 2.4, ECHO_RANGE = 1.1;

interface Npc { def: NpcDef; rig: Rig; pos: THREE.Vector3 }

export class World {
  readonly map: LoadedMap;
  readonly enemies: Enemy[] = [];
  readonly npcs: Npc[] = [];
  private echo: THREE.Group;
  private sinceSpend = 99;
  busy = false;
  dead = false;
  /** called when the save should be written now (rest, death, important changes) */
  onSave: () => void = () => {};

  constructor(
    def: MapDef, private engine: Engine, occlusion: Occlusion, private c: Content,
    private state: GameState, private player: Player, private ui: { dialogue: DialogueBox; hud: Hud },
  ) {
    this.map = loadMap(def, engine, occlusion);
    for (const n of def.npcs ?? []) {
      const rig = person(n.look);
      const pos = new THREE.Vector3(n.at[0], 0, n.at[1]);
      rig.root.position.copy(pos);
      rig.root.rotation.y = n.facing ?? 0;
      this.map.root.add(rig.root);
      this.map.collision.boxes.push({ minX: pos.x - 0.3, maxX: pos.x + 0.3, minZ: pos.z - 0.3, maxZ: pos.z + 0.3 });
      this.npcs.push({ def: n, rig, pos });
    }
    for (const s of def.enemies ?? []) {
      const e = makeEnemy(s, c.enemies);
      if (s.boss?.flag && state.has(s.boss.flag)) e.phase = 'dead';
      this.enemies.push(e);
      this.map.root.add(...e.object);
    }
    this.echo = makeEcho();
    this.map.root.add(this.echo);
    for (const g of this.map.gates) if (state.check(g.requires)) this.openGate(g, true);

    player.canAct = what => {
      if (this.busy || this.dead) return false;
      const ok = state.spend(what === 'dodge' ? STAMINA.dodge : STAMINA.attack);
      if (ok) this.sinceSpend = 0;
      return ok;
    };
    player.onStrike = at => this.playerStrike(at);
  }

  get id() { return this.map.def.id; }

  // ---------- gates ----------
  private openGate(g: Gate, instant = false) {
    g.open = true;
    this.map.collision.boxes = this.map.collision.boxes.filter(b => !g.colliders.includes(b));
    const arm = g.root.userData.arm as THREE.Object3D | undefined;
    const lamp = g.root.userData.lamp as THREE.Mesh | undefined;
    if (lamp) (lamp.material as THREE.MeshBasicMaterial).color.setRGB(0.2, 2, 0.8);
    if (!arm) { g.root.visible = false; return; }
    if (instant) { arm.rotation.z = 1.35; return; }
    const t0 = performance.now();
    const lift = () => { const k = Math.min(1, (performance.now() - t0) / 900); arm.rotation.z = 1.35 * (1 - (1 - k) ** 3); if (k < 1) requestAnimationFrame(lift); };
    lift();
  }

  private refreshGates() {
    for (const g of this.map.gates) if (!g.open && this.state.check(g.requires)) {
      this.openGate(g);
      this.ui.hud.notice('Przejście otwarte', 'The way is open');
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

  private target(): { kind: 'npc'; npc: Npc } | { kind: 'rest'; cp: CheckpointDef } | { kind: 'gate'; gate: Gate } | null {
    const npc = this.nearest(this.npcs, n => n.pos, TALK_RANGE);
    if (npc) return { kind: 'npc', npc };
    const cp = this.nearest(this.map.def.checkpoints ?? [], c => c.at, REST_RANGE);
    if (cp) return { kind: 'rest', cp };
    const gate = this.nearest(this.map.gates.filter(g => !g.open && g.def.locked), g => [g.def.at[0], g.def.at[1]] as [number, number], GATE_RANGE);
    if (gate) return { kind: 'gate', gate };
    return null;
  }

  /** the quiet prompt at the bottom (desktop); touch players have the Mów button */
  promptText(): string | null {
    if (this.busy || this.dead) return null;
    const t = this.target();
    if (!t) return null;
    return t.kind === 'rest' ? 'E · odpocznij' : t.kind === 'npc' ? 'E · …' : 'E · sprawdź';
  }

  async interact() {
    if (this.busy || this.dead) return;
    const t = this.target();
    if (!t) return;
    this.busy = true;
    this.player.walkTo(null);
    try {
      if (t.kind === 'npc') {
        // they turn to you
        const n = t.npc;
        n.rig.root.rotation.y = Math.atan2(this.player.pos.x - n.pos.x, this.player.pos.z - n.pos.z);
        this.player.facing = Math.atan2(n.pos.x - this.player.pos.x, n.pos.z - this.player.pos.z);
        const d = this.c.dialogues.get(n.def.dialogue);
        if (d) await runDialogue(d, this.ui.dialogue, this.state, this.c, id => this.name(id));
        this.refreshGates();
        this.onSave();
      } else if (t.kind === 'rest') {
        this.rest(t.cp);
        await this.narrate('rested');
      } else {
        await this.narrate(t.gate.def.locked!);
      }
    } finally {
      this.busy = false;
    }
  }

  private name(id: string): string {
    if (id === 'ty') return 'Ty';
    if (id === 'narrator') return '';
    return this.npcs.find(n => n.def.id === id)?.def.name ?? id;
  }

  private async narrate(node: string) {
    const d = this.c.dialogues.get('narrator');
    if (d?.nodes[node]) await runDialogue(d, this.ui.dialogue, this.state, this.c, id => this.name(id), node);
  }

  rest(cp: CheckpointDef) {
    this.state.rest(this.id, cp.id, cp.at[0], cp.at[1] + 1.2);
    this.resetEnemies();
    this.onSave();
  }

  private resetEnemies() {
    for (const e of this.enemies) {
      if (e.spawn.boss?.flag && this.state.has(e.spawn.boss.flag)) continue; // beaten bosses stay beaten
      e.reset();
    }
  }

  // ---------- combat ----------
  private playerStrike(at: THREE.Vector3) {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const r = e.type.model === 'boss-guard' ? 1.7 : 1.25;
      if (Math.hypot(e.pos.x - at.x, e.pos.z - at.z) > r) continue;
      if (e.hurt(PLAYER_DAMAGE, this.player.pos)) this.defeated(e);
    }
  }

  private defeated(e: Enemy) {
    this.state.addSlowa(e.type.slowa);
    const b = e.spawn.boss;
    if (e.boss) this.state.onEvent({ kind: 'boss', id: e.spawn.id });
    if (b?.flag) this.state.set(b.flag);
    if (b?.drop) this.state.give(b.drop, this.c.items.get(b.drop)?.pl ?? b.drop);
    if (b) { this.refreshGates(); this.onSave(); }
  }

  private async die() {
    this.dead = true;
    this.player.walkTo(null);
    this.state.die(this.id, this.player.pos.x, this.player.pos.z);
    this.player.model.root.rotation.z = 1.45;
    this.player.model.root.position.y = 0.25;
    await this.ui.hud.death();
    // respawn at the last checkpoint (or the map's start)
    const cp = this.state.s.checkpoint;
    const [x, z] = cp && cp.map === this.id ? [cp.x, cp.z] : this.map.def.spawn.at;
    this.player.model.root.rotation.z = 0;
    this.player.place(x, z, 0);
    this.state.hp = MAX_HP;
    this.state.stamina = MAX_STAMINA;
    this.resetEnemies();
    this.engine.rig.focus.copy(this.player.pos);
    this.dead = false;
    this.ui.hud.clearDeath();
    this.onSave();
  }

  // ---------- per frame ----------
  update(dt: number, t: number) {
    const s = this.state;
    this.sinceSpend += dt;
    this.refreshGates();
    if (this.sinceSpend > STAMINA.delay && !this.player.busy) s.stamina = Math.min(MAX_STAMINA, s.stamina + STAMINA.regen * dt);

    for (const n of this.npcs) n.rig.update(t, dt);
    for (const e of this.enemies) {
      e.update(dt, t, this.player.pos, !this.dead && !this.busy, this.map.collision);
      if (e.struck && !this.dead && e.hits(this.player.pos) && !this.player.invulnerable) {
        s.hp -= e.type.damage;
        this.ui.hud.hit();
        const away = this.player.pos.clone().sub(e.pos).setY(0).normalize().multiplyScalar(0.5);
        [this.player.pos.x, this.player.pos.z] = this.map.collision.move(this.player.pos.x, this.player.pos.z, away.x, away.z, 0.34);
        if (s.hp <= 0) void this.die();
      }
    }

    // your dropped words, waiting where you fell
    const echo = s.s.echo;
    this.echo.visible = !!echo && echo.map === this.id;
    if (echo && this.echo.visible) {
      this.echo.position.set(echo.x, 0, echo.z);
      this.echo.children[0].rotation.y = t * 1.5;
      this.echo.children[0].position.y = 0.9 + Math.sin(t * 2) * 0.12;
      if (!this.dead && Math.hypot(echo.x - this.player.pos.x, echo.z - this.player.pos.z) < ECHO_RANGE) { s.recoverEcho(); this.onSave(); }
    }
    this.map.update(t, dt);
  }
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
