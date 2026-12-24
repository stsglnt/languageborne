// A map is data (content/maps/<id>.yaml): its size, where the player starts, the props it is built from and
// trigger zones (camera moments now; doors, dialogue and boss arenas later). This turns one into a scene.
import * as THREE from 'three';
import type { Engine, EnvDef, LightAnchor } from '../render/engine';
import type { DarkDef } from '../render/darkness';
import type { Occlusion } from '../render/occlusion';
import type { Condition } from '../content/types';
import type { EnemySpawn } from '../systems/combat';
import type { Busy, Look } from '../actors/models';
import { Collision, type Box } from './collision';
import { buildProp, type PropDef } from './props';

export interface TriggerDef {
  id: string;
  /** [x, z] centre and radius in metres */
  at: [number, number];
  radius: number;
  /** camera: a cinematic shot; narrate: the narrator reads `node` (once per visit) */
  kind: 'camera' | 'narrate';
  node?: string;
  /** only while this holds */
  when?: Condition;
  /** camera: where to look (a far landmark) or nothing for a shot behind the player */
  lookAt?: [number, number, number];
  /** seconds to hold the shot before returning to the isometric view */
  hold?: number;
  /** fire only the first time (default true) */
  once?: boolean;
}

export interface MapDef {
  id: string;
  name: string;
  /** [width, depth] of the walkable diorama, centred on the origin */
  size: [number, number];
  /** the middle of the map's area (default [0, 0]): `size` spreads around it */
  center?: [number, number];
  spawn: { at: [number, number]; facing?: number };
  props: PropDef[];
  triggers?: TriggerDef[];
  /** people you can talk to: no markers, you find them by walking up */
  npcs?: NpcDef[];
  enemies?: EnemySpawn[];
  /** neon kiosks and tram stops: rest, respawn, enemies reset */
  checkpoints?: CheckpointDef[];
  /** things lying around to find, often behind something breakable */
  pickups?: PickupDef[];
  /** things to look at closely: a puzzle opens (content/puzzles.yaml) */
  inspect?: InspectDef[];
  /** light and air: sky, fog, ambient light, rain */
  env?: EnvDef;
  /** places the lamps don't reach, for the torch (at most MAX_DARK) */
  dark?: DarkDef[];
  /** where you may not be yet */
  grounds?: GroundDef[];
  /** ways to other maps (stairs, doors); walking into one travels */
  exits?: ExitDef[];
  /** how a new game opens on this map: the prologue over black, then a prop (the train) pulls in and you step out */
  intro?: IntroDef;
  /** a train that leaves now and then and comes back */
  timetable?: TimetableDef;
  /** trams that take you to another map */
  trams?: TramDef[];
  /** a place without a plan, built as he walks (game/maze.ts) */
  maze?: MazeDef;
  /** a way he won't go: he says why and walks back */
  turnback?: TurnbackDef;
  /** somebody who brings what you ordered to your table */
  service?: ServiceDef;
  /** the street's own life: passers-by, dogs on leads and cats (above ground), rats (underground, where `sky` is none), and
   *  voices now and then (from windows, or from behind a wall underground). `sitters`: people on free benches; `chats`: two of the
   *  passers-by stand talking. Defaults: 5 people, 1 dog, 1 cat, 1 sitter, a chat, voices on. */
  life?: { people?: number; sitters?: number; chats?: boolean; dogs?: number; cats?: number; rats?: number; voices?: boolean };
}

export interface ServiceDef {
  /** who serves (a person on this map), and the plate (a prop by id, `shown` once served) */
  by: string;
  meal: string;
  /** flags: ordered and not brought yet; on the table; he walked out on it */
  ordered: string;
  served: string;
  left: string;
  /** seconds he sits before she sets off, and her way from behind the counter to the room: [x, z] each */
  wait: number;
  path: [number, number][];
  /** the way out (an exit by id) */
  door: string;
  /** narrator node read while he eats */
  eat: string;
  /** a meal ordered for somebody else: flags (ordered; before them), the plate (a prop by id), their chair, what she says */
  treat?: { ordered: string; served: string; meal: string; chair: [number, number]; line: { pl: string; en: string } };
  /** what she says: putting it down; he got up; he is leaving; he is back */
  lines: Record<'here' | 'up' | 'door' | 'back', { pl: string; en: string }>;
}

export interface MazeDef {
  /** where he comes out once he has jumped, and the narrator node read there */
  to: string;
  spawn: [number, number];
  facing?: number;
  landed: string;
  /** the door he came in by, for as long as he has not turned a corner */
  back: { to: string; spawn: [number, number]; facing?: number };
  /** what he thinks as he walks, after so many turns: narrator nodes (only `say` and `en` are used: he doesn't stop for them) */
  thoughts: Record<number, string>;
  /** the sign on the books at the end of a corridor, by how many turns he has made */
  signs: string[];
  /** narrator node read at the edge, before he jumps */
  edge: string;
  /** set once he has jumped */
  flag: string;
  /** who stands at the end of a corridor and is gone, and what they call */
  boy?: Look;
  call?: { from: string; pl: string; en: string };
}

export interface TramDef {
  /** the tram (a prop by id, along x) and who drives it (a person on this map; without one it finds its own way) */
  prop: string;
  driver?: string;
  /** where you stand to get on */
  door: [number, number];
  /** it runs once this holds; until then trying the door reads the narrator node `locked` */
  requires?: Condition;
  locked?: string;
  /** x where the ride ends, in the dark; it decides which way the tram goes */
  end: number;
  /** between these two x, in the order it passes them, the whole tram is seen from the side; before them, the window is */
  wide?: [number, number];
  /** what is said on the way: narrator nodes, each once the tram has come to `x` (in the order it passes them) */
  lines: { x: number; node: string; when?: Condition }[];
  /** flag set after a ride */
  ridden?: string;
  /** the map it goes to and where you get off */
  to: string;
  spawn: [number, number];
  facing?: number;
}

/** a rectangle he turns back from: the narrator node he thinks, and where he walks back to */
export interface TurnbackDef { at: [number, number]; size: [number, number]; node: string; to: [number, number] }

export interface TimetableDef {
  /** the train (a prop by id) */
  prop: string;
  /** x of the tunnel's mouth, west of the platform, where it comes in; and of the one in the east, where it leaves.
   *  It always runs the same way */
  mouth: number;
  exit: number;
  /** seconds between two trains, and how long one stands once its doors are shut: [least, most] */
  away: [number, number];
  stands: [number, number];
  /** narrator node read when he has taken the train and it has brought him back here */
  back: string;
}

export interface IntroDef {
  /** narrator nodes typed over black, one after another */
  prologue: string[];
  /** optional comic pages (image paths under public/), one per prologue node: shown instead of the typed lines,
   *  the node's `say` is the Polish lettered in the art, its `en` goes beneath */
  comic?: string[];
  /** the prop (by id) that arrives along x: the ride ends in the tunnel at `from`, then it pulls in over `seconds` */
  prop: string;
  from: number;
  seconds: number;
  /** the door you come out of (the nearest one opens) and the step you take onto the platform */
  door: [number, number];
  step: [number, number];
  /** narrator node read once you're out */
  node?: string;
}

/** a place (a rectangle on the ground) you have no business in until `allowed` holds: the Silent who stand in it attack
 *  instead of staring, and let you go as soon as you are out of it. (Bosses have a rule of their own, `boss.peace.requires`,
 *  and a territory of their own, `boss.arena`.) */
export interface GroundDef {
  id: string;
  at: [number, number];
  size: [number, number];
  allowed: Condition;
  /** narrator node read the first time you step in on a visit */
  warn?: string;
}

export interface ExitDef {
  id: string;
  at: [number, number];
  radius: number;
  /** the map it leads to and where you arrive there */
  to: string;
  spawn: [number, number];
  facing?: number;
  requires?: Condition;
  /** narrator node read when it's still shut */
  locked?: string;
}

export interface PickupDef {
  id: string;
  at: [number, number];
  slowa?: number;
  item?: string;
  /** words this find shows you (they appear in the journal as met) */
  meet?: string[];
  /** narrator node read out when you pick it up (a note, a scribble) */
  note?: string;
  /** it isn't there until this holds */
  when?: Condition;
  /** what he is shown when he takes it, if it is no `item`: a model of world/finds.ts and its name. (On the ground every find is just a light) */
  thing?: { model: string; pl: string; en: string };
}

export interface InspectDef {
  /** where he stands to look at it, more or less */
  at: [number, number];
  /** the glint that marks it: height in metres (default 1.3) */
  h?: number;
  puzzle: string;
  /** another prop that changes with it once solved: a dark booth gets its light back */
  powers?: string;
  /** only once this holds */
  when?: Condition;
}

export interface NpcDef {
  id: string;
  /** shown above their lines in the dialogue box */
  name: string;
  at: [number, number];
  facing?: number;
  look?: Look;
  /** they sit: `at` is their place on a bench or another seat this high (metres), and `facing` the way it faces */
  seat?: number;
  /** what they are at while nobody talks to them: `lean` on the wall or pillar right behind them (heels 0.32 m from it),
   *  `paint` at an easel in front of them, `read`, `sweep`, be on the `phone` or hold their `ears`; on a seat they may `read`, `knit`, `eat` or be on the `phone` */
  busy?: Busy;
  /** glasses they put on once they have them back: the `pickup` of this map you found them in is no longer in your
   *  pocket, or this flag is set */
  glasses?: { pickup: string; flag: string };
  /** once this holds they have no more reason for being `busy` (and a `fan` runs quietly) */
  calm?: Condition;
  /** not a person: a machine you talk to (the bridge terminal, a ventilator on a wall) */
  kind?: 'person' | 'terminal' | 'fan';
  /** they are here only if this holds when he arrives on the map */
  when?: Condition;
  /** once this holds they get up and walk out along `path`: [x, z] each, the last one the door */
  leaves?: { when: Condition; path: [number, number][] };
  /** the first time (until `flag`) they come walking along `path` to where they stand */
  arrives?: { path: [number, number][]; flag: string };
  /** the dialogue id they start; dialogues branch on flags themselves */
  dialogue: string;
}

export interface CheckpointDef {
  id: string; at: [number, number]; name: string;
  /** where you sit when you rest here: [x, z], the way the seat faces (radians, 0 = +z), the seat's height */
  seat?: { at: [number, number]; facing: number; h?: number };
}

/** a prop that blocks the way until a condition holds (a gate, a barrier, a locked door) */
export interface Gate { def: PropDef; root: THREE.Object3D; colliders: Box[]; requires: Condition; open: boolean }

/** a prop you can smash (crates, boarded gaps) */
export interface Breakable { def: PropDef; root: THREE.Object3D; colliders: Box[]; hp: number; shake: number }

export interface LoadedMap {
  def: MapDef;
  root: THREE.Group;
  collision: Collision;
  anchors: LightAnchor[];
  gates: Gate[];
  breakables: Breakable[];
  /** benches and chairs: anyone may sit on one */
  benches: PropDef[];
  /** props seen only while something holds (`shown`) */
  sometimes: { root: THREE.Object3D; when: Condition }[];
  /** props that have an id, for scenes that move them (the intro train) */
  named: Map<string, THREE.Object3D>;
  update: (t: number, dt: number) => void;
  dispose: () => void;
}

export function loadMap(def: MapDef, engine: Engine, occlusion: Occlusion): LoadedMap {
  const root = new THREE.Group();
  root.name = def.id;
  const collision = new Collision();
  const [w, d] = def.size, [cx, cz] = def.center ?? [0, 0];
  collision.bounds = { minX: cx - w / 2 + 0.4, maxX: cx + w / 2 - 0.4, minZ: cz - d / 2 + 0.4, maxZ: cz + d / 2 - 0.4 };
  const anchors: LightAnchor[] = [];
  const updates: ((t: number, dt: number) => void)[] = [];
  const gates: Gate[] = [];
  const breakables: Breakable[] = [];
  const benches = def.props.filter(p => ['bench', 'chair', 'armchair'].includes(p.kind));
  const sometimes: LoadedMap['sometimes'] = [];
  const named = new Map<string, THREE.Object3D>();
  for (const p of def.props) {
    const built = buildProp(p);
    if (p.requires) gates.push({ def: p, root: built.root, colliders: built.colliders, requires: p.requires, open: false });
    if (p.breakable) breakables.push({ def: p, root: built.root, colliders: built.colliders, hp: p.breakable.hits ?? 2, shake: 0 });
    root.add(built.root);
    // what barely reaches the waist hides nobody
    const top = new THREE.Box3().setFromObject(built.root);
    if (!top.isEmpty() && top.max.y < 1) for (const b of built.colliders) b.low = true;
    if (p.id) named.set(p.id, built.root);
    if (p.shown) { sometimes.push({ root: built.root, when: p.shown }); built.root.visible = false; }
    collision.boxes.push(...built.colliders);
    anchors.push(...built.anchors);
    if (built.occluder) occlusion.add(built.root);
    if (built.update) updates.push(built.update);
  }
  engine.scene.add(root);
  engine.addAnchors(anchors);
  return {
    def, root, collision, anchors, gates, breakables, benches, sometimes, named,
    update: (t, dt) => { for (const u of updates) u(t, dt); },
    dispose: () => {
      engine.scene.remove(root);
      engine.clearAnchors();
      occlusion.clear();
      root.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    },
  };
}
