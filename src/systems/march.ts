// A block of marchers drilling to and fro on one straight line: they march, halt as one, turn about and march back. They
// never walk into anybody: whoever stands before the front rank stops the whole block until they are out of the way.

/** a block of the Silent marching between two points (its middle), along x or along z */
export interface MarchDef {
  id: string;
  from: [number, number];
  to: [number, number];
  /** how many abreast, and how many rows behind each other */
  files: number;
  ranks: number;
  /** metres a second (default 1.25) */
  pace?: number;
  /** where on the way it is when he arrives, 0..1 (default 0) */
  start?: number;
}

/** metres between two abreast, between two rows, and the room a man takes on each side */
const FILE = 0.95, RANK = 1.2, SHOULDER = 0.35;
/** how far before the front rank somebody stops them, and seconds until they go on once the way is clear */
const HALT = 1.7, RESUME = 1.2;
const BRAKE = 3, GATHER = 1.4;
/** at the end of the line: standing, turning about, standing again */
const STAND = 1.6, TURN = 1.1, READY = 0.7;

export const lengthOf = (d: MarchDef) => (d.ranks - 1) * RANK + 2 * SHOULDER;
export const widthOf = (d: MarchDef) => (d.files - 1) * FILE + 2 * SHOULDER;
/** all the ground a block ever covers */
export function laneOf(d: MarchDef) {
  const along = lengthOf(d) / 2, across = widthOf(d) / 2, x = Math.abs(d.to[0] - d.from[0]) > Math.abs(d.to[1] - d.from[1]);
  const w = x ? along : across, h = x ? across : along;
  return { minX: Math.min(d.from[0], d.to[0]) - w, maxX: Math.max(d.from[0], d.to[0]) + w, minZ: Math.min(d.from[1], d.to[1]) - h, maxZ: Math.max(d.from[1], d.to[1]) + h };
}

export class Drill {
  /** the middle of the block, the way each of them faces, and how fast they go */
  x: number; z: number; yaw: number;
  speed = 0;
  /** somebody stands in their way */
  held = false;
  /** each one's place in the block: across, along */
  readonly places: [number, number][] = [];
  private way: number;
  private dir = 1;
  private s: number;
  private stage: 'march' | 'stand' | 'turn' | 'ready' = 'march';
  private t = 0;
  private wait = 0;
  private ux: number; private uz: number;
  private base: number;

  constructor(readonly def: MarchDef) {
    const dx = def.to[0] - def.from[0], dz = def.to[1] - def.from[1];
    this.way = Math.hypot(dx, dz);
    this.ux = dx / this.way; this.uz = dz / this.way;
    this.base = this.yaw = Math.atan2(dx, dz);
    this.s = this.way * (def.start ?? 0);
    this.x = def.from[0] + this.ux * this.s; this.z = def.from[1] + this.uz * this.s;
    for (let r = 0; r < def.ranks; r++) for (let f = 0; f < def.files; f++) this.places.push([(f - (def.files - 1) / 2) * FILE, (r - (def.ranks - 1) / 2) * RANK]);
  }

  /** where the one at `places[i]` stands (they turn on the spot, so the last row becomes the first) */
  at(i: number): [number, number] {
    const [a, b] = this.places[i];
    return [this.x + this.uz * a + this.ux * b, this.z - this.ux * a + this.uz * b];
  }

  private before([x, z]: [number, number]) {
    const dx = x - this.x, dz = z - this.z, along = (dx * this.ux + dz * this.uz) * this.dir, across = Math.abs(dx * this.uz - dz * this.ux);
    return along > 0 && along < lengthOf(this.def) / 2 + HALT && across < widthOf(this.def) / 2 + 0.45;
  }

  update(dt: number, people: [number, number][]) {
    this.t += dt;
    this.held = this.stage === 'march' && people.some(p => this.before(p));
    if (this.held) this.wait = RESUME; else this.wait = Math.max(0, this.wait - dt);
    if (this.stage === 'march') {
      const left = this.dir > 0 ? this.way - this.s : this.s;
      const want = this.wait > 0 ? 0 : Math.min(this.def.pace ?? 1.25, Math.sqrt(2 * BRAKE * left));
      this.speed = want < this.speed ? Math.max(want, this.speed - BRAKE * 1.5 * dt) : Math.min(want, this.speed + GATHER * dt);
      const step = Math.min(left, this.speed * dt);
      this.s += step * this.dir;
      if (left - step < 0.01) this.to('stand');
    } else if (this.stage === 'stand') { if (this.t > STAND) this.to('turn'); }
    else if (this.stage === 'turn') { if (this.t > TURN) { this.dir = -this.dir; this.to('ready'); } }
    else if (this.t > READY) this.to('march');
    const k = this.stage === 'turn' ? Math.min(1, this.t / TURN) : 0;
    this.yaw = this.base + (this.dir < 0 ? Math.PI : 0) + Math.PI * k * k * (3 - 2 * k);
    this.x = this.def.from[0] + this.ux * this.s; this.z = this.def.from[1] + this.uz * this.s;
  }
  private to(stage: Drill['stage']) { this.stage = stage; this.t = 0; if (stage !== 'march') this.speed = 0; }
}
