// The milk bar's cook: you order at the counter and sit down, and after a moment she brings the plate to your table.
// Get up before it comes, or make for the door, and she has something to say about it.
import * as THREE from 'three';
import type { Rig } from '../actors/models';
import type { GameState } from '../systems/state';
import type { NpcDef, ServiceDef } from '../world/map';
import type { PropDef } from '../world/props';
import type { Player } from './player';

const PACE = 1.15;      // metres a second, with a full plate
const PLACE = 0.55;     // from a chair to the plate in front of it
const TABLE = 0.75;     // from a chair to the middle of its table
const BESIDE = 1.1;     // where she stands, from the middle of the table
const PUT = 0.6;        // seconds to set the plate down
/** this near the door he is on his way out; it counts only once he has been further in */
const DOOR = 2.2, INSIDE = 3;

type Line = keyof ServiceDef['lines'];
type At = [number, number];

export class Waitress {
  private stage: 'home' | 'out' | 'putting' | 'back' = 'home';
  private path: THREE.Vector3[] = [];
  private home: THREE.Vector3;
  private t = 0;
  /** where he sits (or sat a moment ago), and the chair the plate stands at */
  private seat: PropDef | null = null;
  private plateAt: PropDef | null;
  private plate: THREE.Object3D;
  private from = new THREE.Vector3();
  private inside = false;
  private warned = false;

  constructor(
    private def: ServiceDef, private npc: { def: NpcDef; rig: Rig; pos: THREE.Vector3 }, private meal: THREE.Object3D, private chairs: PropDef[], private door: At,
    private player: Player, private state: GameState, private say: (line: Line) => void, private eat: () => void,
  ) {
    this.home = npc.pos.clone();
    this.plate = meal.clone();
    this.plate.visible = true;
    this.plateAt = this.chairAt(meal.position.x, meal.position.z, 0.8);
    if (state.has(def.left)) { state.unset(def.left); if (state.has(def.ordered)) say('back'); }
  }

  /** she is on her feet between the tables: no talking to her now */
  get away() { return this.stage !== 'home'; }
  /** does his plate stand at this chair? */
  servedAt(chair: PropDef) { return this.state.has(this.def.served) && chair === this.plateAt; }

  private chairAt(x: number, z: number, range: number): PropDef | null {
    const far = (c: PropDef) => Math.hypot(c.at[0] - x, c.at[1] - z);
    const c = this.chairs.reduce<PropDef | null>((a, b) => (!a || far(b) < far(a) ? b : a), null);
    return c && far(c) < range ? c : null;
  }
  /** a point `d` metres in front of a chair */
  private before(c: PropDef, d: number, y = 0) {
    const a = ((c.rot ?? 0) * Math.PI) / 180;
    return new THREE.Vector3(c.at[0] + Math.sin(a) * d, y, c.at[1] + Math.cos(a) * d);
  }
  private get way() { return this.def.path.map(([x, z]) => new THREE.Vector3(x, 0, z)); }

  /** `quiet`: somebody is speaking; she waits with the plate until they are done */
  update(dt: number, quiet: boolean) {
    const { state, def, npc, player } = this, ordered = state.has(def.ordered);
    const seat = player.seated ? this.chairAt(player.pos.x, player.pos.z, 0.6) : null;
    if (seat && !this.seat) { this.t = 0; this.warned = false; if (state.has(def.left)) state.unset(def.left); }
    // up again before the food has come
    if (!seat && this.seat && ordered) {
      this.say('up');
      if (this.stage === 'out') this.goBack();
    }
    this.seat = seat;

    const toDoor = Math.hypot(player.pos.x - this.door[0], player.pos.z - this.door[1]);
    if (toDoor > INSIDE) this.inside = true;
    if (this.inside && toDoor < DOOR && !this.warned && (ordered || state.has(def.served))) {
      this.warned = true;
      this.say('door');
      state.set(def.left);
    }

    if (this.stage === 'home') {
      if (!ordered || !seat || quiet) return;
      if ((this.t += dt) < def.wait) return;
      const middle = this.before(seat, TABLE), way = this.way, last = way[way.length - 1];
      middle.x += last.x > middle.x ? BESIDE : -BESIDE;
      this.path = [...way, middle];
      this.stage = 'out';
      npc.rig.carry?.(this.plate);
    } else if (this.stage === 'putting') {
      this.t += dt;
      const k = Math.min(1, this.t / PUT), to = this.before(this.plateAt!, PLACE, this.meal.position.y);
      this.plate.position.lerpVectors(this.from, to, k * k * (3 - 2 * k));
      if (k < 1 || quiet) return;
      this.plate.removeFromParent();
      this.meal.position.copy(to);
      this.meal.rotation.y = this.plate.rotation.y;
      state.unset(def.ordered);
      state.set(def.served);
      this.goBack();
      // (up again at the last moment: it stays there for him)
      if (seat) { this.say('here'); this.eat(); }
    } else if (this.walk(dt)) {
      if (this.stage === 'out') this.putDown();
      else { this.stage = 'home'; this.t = 0; npc.rig.carry?.(null); npc.rig.root.rotation.y = npc.def.facing ?? 0; }
    }
  }

  private putDown() {
    this.plateAt = this.seat;
    this.plate.getWorldPosition(this.from);
    this.npc.rig.carry?.(null);
    this.meal.parent!.add(this.plate);
    this.plate.position.copy(this.from);
    this.plate.rotation.set(0, ((this.plateAt!.rot ?? 0) * Math.PI) / 180 + Math.PI, 0);
    const c = this.before(this.plateAt!, TABLE);
    this.npc.rig.root.rotation.y = Math.atan2(c.x - this.npc.pos.x, c.z - this.npc.pos.z);
    this.stage = 'putting';
    this.t = 0;
  }

  /** home the way she came, from wherever she is */
  private goBack() {
    const way = this.way;
    // (what she has not walked past yet is no part of the way back)
    const left = this.stage === 'out' ? Math.max(0, this.path.length - 1) : 0;
    this.path = [...way.slice(0, way.length - left).reverse(), this.home.clone()];
    this.stage = 'back';
  }

  /** a step along the path; true once she is there */
  private walk(dt: number): boolean {
    const { pos, rig } = this.npc, next = this.path[0];
    if (!next) return true;
    const d = next.clone().sub(pos).setY(0), far = d.length(), step = PACE * dt;
    if (far <= Math.max(step, 0.03)) this.path.shift();
    else {
      pos.addScaledVector(d, step / far);
      const turn = Math.atan2(d.x, d.z) - rig.root.rotation.y;
      rig.root.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 8);
    }
    rig.root.position.copy(pos);
    return !this.path.length;
  }
}
