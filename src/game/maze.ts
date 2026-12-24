// The library behind the archive's door (`maze` on a map): corridors of books that are built as he walks. Behind him is
// never the one he came by, only another one, so there is no way back and no plan of it. He is seen from close behind all the way, and the further he
// gets the less the place holds still: the lens breathes, the picture swims, the shelves grow and move. After enough
// turns (systems/maze) a corridor ends where the map does. Below it lies the next district, small as a model, and he jumps.
import * as THREE from 'three';
import { person, type Rig } from '../actors/models';
import { audio } from '../audio/audio';
import type { Engine, LightAnchor } from '../render/engine';
import { turned, TURNS, waysOn, type Way } from '../systems/maze';
import type { Box, Collision } from '../world/collision';
import type { MazeDef } from '../world/map';
import { bookRows, buildProp, type PropDef } from '../world/props';
import type { Player } from './player';

/** half the width between the shelves, how deep they are, how high at first */
const H = 1.5, D = 0.4, TALL = 4.4;
/** he has gone down a corridor once he is this far in: then what was behind him is another one */
const IN = 3;
/** after so many turns somebody stands at the end */
const BOY = 8;
const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

interface Hall {
  /** which of DIRS it runs along, and where its middle begins */
  k: number; x: number; z: number; len: number;
  turns: number;
  /** straight on from the one before */
  on: boolean;
  /** what it ends in: ways on, or none: the edge of everything */
  ways: Way[];
  root: THREE.Group;
  walls: THREE.Group[];
  boxes: Box[];
  lamps: { anchor: LightAnchor; level: number; hang: THREE.Group }[];
  /** the dark in its far openings until what lies there is built */
  caps: THREE.Object3D[];
  next: Hall[];
}

export interface MazeHooks {
  /** he has turned for the `n`th time */
  turn: (n: number) => void;
  /** the boy at the end of a corridor calls him */
  call: () => void;
  /** he stands at the edge */
  edge: () => void;
}

export class Maze {
  private here: Hall;
  private t = 0;
  private yaw: number;
  private dist = 1;
  /** how far gone all of it is, 0..1, eased */
  private k = 0;
  private beat = 0;
  private boy: { rig: Rig; hall: Hall; seen: number } | null = null;
  private blink = 0;
  private atEdge = false;
  private left = false;
  private jump: { t: number; from: THREE.Vector3; dir: THREE.Vector3 } | null = null;
  private white: HTMLElement | null = null;
  /** light that goes with somebody: with the boy, then with him as he falls */
  private readonly glow: LightAnchor = { pos: new THREE.Vector3(), color: new THREE.Color(0xffe0b0), intensity: 0, distance: 7 };
  private finish!: () => void;
  /** he has fallen: the screen is white */
  readonly over = new Promise<void>(r => { this.finish = r; });
  private readonly city = new THREE.Group();
  private readonly shelves: THREE.Mesh[];
  private readonly wide: THREE.Mesh;
  private readonly mats: Record<'floor' | 'runner' | 'trim' | 'ceiling' | 'wood' | 'bulb' | 'dark', THREE.Material>;
  /** somebody whom moving pictures make ill gets the walk without the swaying */
  private readonly calm = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.15 : 1;
  private readonly cut = { pos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 60, roll: 0 };

  /** `below`: the props of the district that lies under the edge */
  constructor(private engine: Engine, private player: Player, private root: THREE.Object3D, private collision: Collision, private def: MazeDef, below: PropDef[], private hooks: MazeHooks) {
    this.shelves = [0, 1, 2, 3, 4].map(i => bookRows(2, TALL, D, 10, 300 + i));
    this.wide = bookRows(2 * H + 0.1, TALL, D, 10, 320);
    const fog = engine.fog.color;
    this.mats = {
      floor: new THREE.MeshStandardMaterial({ map: planks(), roughness: 0.55 }),
      runner: new THREE.MeshStandardMaterial({ color: 0x5e1016, roughness: 0.95 }),
      trim: new THREE.MeshStandardMaterial({ color: 0x8a6a34, roughness: 0.8 }),
      ceiling: new THREE.MeshStandardMaterial({ color: 0x17100d, roughness: 1 }),
      wood: new THREE.MeshStandardMaterial({ color: 0x3a241a, roughness: 0.7, flatShading: true }),
      bulb: new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc070).multiplyScalar(2.4) }),
      dark: new THREE.MeshBasicMaterial({ color: fog.clone() }),
    };
    collision.bounds = { minX: -1e9, maxX: 1e9, minZ: -1e9, maxZ: 1e9 };

    for (const p of below) this.city.add(buildProp(p).root);
    this.city.scale.setScalar(0.6);
    this.city.visible = false;
    root.add(this.city);
    // (everything there will be to see is there from the start, out of sight, so nothing has to be made ready on the way)
    this.boy = def.boy ? { rig: person(def.boy), hall: null!, seen: 0 } : null;
    if (this.boy) { this.boy.rig.root.visible = false; root.add(this.boy.rig.root); }

    engine.addAnchors([this.glow]);
    this.here = this.build(0, 0, 0, 10, 0, false);
    this.grow(this.here);
    this.boxes();
    player.place(0, 2.4, 0);
    this.yaw = 0;
    engine.rig.cut = this.cut;
    audio.hush(true);
    this.shot(0);
  }

  // ---------- building ----------
  private build(k: number, x: number, z: number, len: number, turns: number, on: boolean): Hall {
    const root = new THREE.Group(), walls: THREE.Group[] = [], { mats } = this, tall = 1 + (turns / TURNS) * 0.54, top = TALL * tall;
    root.position.set(x, 0, z);
    root.rotation.y = (k * Math.PI) / 2;
    const out = turns >= TURNS, ways = out ? [] : waysOn(Math.random, on), end = out ? len : len + 2 * H;
    const hall: Hall = { k, x, z, len, turns, on, ways, root, walls, boxes: [], lamps: [], caps: [], next: [] };
    const shelf = (g: THREE.Object3D, w: 'one' | 'wide', sx: number, sz: number, rot: number) => {
      const m = (w === 'wide' ? this.wide : this.shelves[Math.floor(Math.random() * this.shelves.length)]).clone();
      m.position.set(sx, 0, sz); m.rotation.y = rot; m.scale.y = tall; g.add(m);
    };
    const bar = (w: number, h: number, d: number, bx: number, by: number, bz: number, mat = mats.wood) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(bx, by + h / 2, bz); root.add(m); return m;
    };
    // the shelves on both sides
    for (const s of [1, -1]) {
      const wall = new THREE.Group();
      wall.userData.side = s;
      for (let a = 1; a < len; a += 2) shelf(wall, 'one', s * (H + D / 2), a, (-s * Math.PI) / 2);
      walls.push(wall); root.add(wall);
      this.box(hall, s > 0 ? H : -H - D, s > 0 ? H + D : -H, 0, len);
    }
    // floor, the red runner down the middle, ceiling and its beams
    const plane = (w: number, d: number, px: number, py: number, pz: number, mat: THREE.Material, up = true) => {
      const geo = new THREE.PlaneGeometry(w, d), uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 2, (uv.getY(i) * d) / 2);
      const m = new THREE.Mesh(geo, mat); m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2; m.position.set(px, py, pz); m.receiveShadow = up; root.add(m);
    };
    plane(2 * H + 0.1, end, 0, 0, end / 2, mats.floor);
    plane(2 * H + 2 * D, end, 0, top, end / 2, mats.ceiling, false);
    const strip = (w: number, d: number, px: number, pz: number) => {
      const along = d > w;
      plane(w, d, px, 0.012, pz, mats.runner);
      for (const s of [1, -1]) plane(along ? 0.05 : w, along ? d : 0.05, px + (along ? s * (w / 2 - 0.09) : 0), 0.016, pz + (along ? 0 : s * (d / 2 - 0.09)), mats.trim);
    };
    const far = out ? len : ways.includes('on') ? end : len + H + 0.6;
    strip(1.2, far, 0, far / 2);
    for (let a = 2; a < end; a += 4) bar(2 * H + 2 * D, 0.16, 0.2, 0, top - 0.16, a);
    this.lamp(hall, 0, len / 2, top);

    if (out) { this.edge(hall, top); this.root.add(root); return hall; }

    // where it ends: posts at the corners, books where there is no way on, and the dark where there is one
    this.lamp(hall, 0, len + H, top);
    for (const s of [1, -1]) {
      for (const a of [len - D / 2, end + D / 2]) {
        bar(D + 0.08, top, D + 0.08, s * (H + D / 2), 0, a);
        this.box(hall, s * (H + D / 2) - D / 2, s * (H + D / 2) + D / 2, a - D / 2, a + D / 2);
      }
      if (ways.includes(s > 0 ? 'left' : 'right')) {
        strip(H - 0.6, 1.2, s * (H + 0.6) / 2, len + H);
        this.cap(hall, s * (H + 0.02), len + H, (-s * Math.PI) / 2, top);
      } else {
        shelf(root, 'wide', s * (H + D / 2), len + H, (-s * Math.PI) / 2);
        this.box(hall, s > 0 ? H : -H - D, s > 0 ? H + D : -H, len, end);
      }
    }
    if (ways.includes('on')) this.cap(hall, 0, end + 0.02, Math.PI, top);
    else {
      shelf(root, 'wide', 0, end + D / 2, Math.PI);
      this.box(hall, -H, H, end, end + D);
      const sign = this.def.signs[Math.min(turns, this.def.signs.length - 1)];
      if (sign) root.add(buildProp({ kind: 'neon', at: [0, end - 0.08, 2.55], rot: 180, size: [Math.min(2.7, 0.3 + sign.length * 0.17), 0.46], text: sign, script: 'pl', glow: turns > TURNS / 2 ? '#ff2a30' : 'amber', seed: turns }).root);
    }
    this.root.add(root);
    return hall;
  }

  private cap(h: Hall, x: number, z: number, rot: number, top: number) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * H + 0.1, top), this.mats.dark);
    m.position.set(x, top / 2, z); m.rotation.y = rot; h.root.add(m); h.caps.push(m);
  }

  private lamp(h: Hall, x: number, z: number, top: number) {
    const hang = new THREE.Group(), cord = new THREE.Mesh(new THREE.BoxGeometry(0.02, 1, 0.02), this.mats.wood), bulb = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), this.mats.bulb);
    cord.position.y = -0.5; bulb.position.y = -1.05;
    hang.add(cord, bulb); hang.position.set(x, top, z); h.root.add(hang);
    const [wx, wz] = this.at(h, x, z), sick = h.turns / TURNS;
    const anchor: LightAnchor = { pos: new THREE.Vector3(wx, top - 1.2, wz), color: new THREE.Color(0xffb060).lerp(new THREE.Color(0xff3a28), sick * 0.75), intensity: 7, distance: 10 };
    h.lamps.push({ anchor, level: 7, hang });
    this.engine.addAnchors([anchor]);
  }

  /** the end of everything: the shelves stop, a few boards stick out, and there is only sky */
  private edge(h: Hall, top: number) {
    const { mats } = this, { len, root } = h;
    for (const s of [1, -1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(D + 0.1, top, 0.3), mats.wood);
      post.position.set(s * (H + D / 2), top / 2, len + 0.1); root.add(post);
      this.box(h, s > 0 ? H : -H - D, s > 0 ? H + D : -H, len, len + 3);
    }
    for (let i = 0; i < 10; i++) {
      const long = 0.5 + Math.random() * 1.1, b = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.06, long), mats.wood);
      b.position.set(-H + 0.17 + i * 0.296, -0.035, len + long / 2); b.rotation.x = Math.random() * 0.05; root.add(b);
    }
    this.box(h, -H - D, H + D, len + 0.55, len + 3);
    // books that have drifted out and hang there
    for (let i = 0; i < 26; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.05 + Math.random() * 0.05, 0.3, 0.22), i % 3 ? mats.runner : mats.trim);
      b.position.set((Math.random() - 0.5) * 13, -5 + Math.random() * 11, len + 2.5 + Math.random() * 15);
      b.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); b.userData.drift = 0.2 + Math.random() * 0.5; root.add(b);
    }
  }

  /** a point of a corridor (to its left, along it) on the ground */
  private at(h: Hall, a: number, b: number): [number, number] {
    const [vx, vz] = DIRS[h.k], [lx, lz] = DIRS[(h.k + 1) % 4];
    return [h.x + lx * a + vx * b, h.z + lz * a + vz * b];
  }
  /** where he is in it: [to its left, along it] */
  private inside(h: Hall, x: number, z: number): [number, number] {
    const [vx, vz] = DIRS[h.k], [lx, lz] = DIRS[(h.k + 1) % 4], dx = x - h.x, dz = z - h.z;
    return [dx * lx + dz * lz, dx * vx + dz * vz];
  }
  private box(h: Hall, a0: number, a1: number, b0: number, b1: number) {
    const [x0, z0] = this.at(h, a0, b0), [x1, z1] = this.at(h, a1, b1);
    h.boxes.push({ minX: Math.min(x0, x1), maxX: Math.max(x0, x1), minZ: Math.min(z0, z1), maxZ: Math.max(z0, z1) });
  }

  /** what lies beyond the end of the corridor he is in */
  private grow(h: Hall) {
    for (const c of h.caps) { c.removeFromParent(); (c as THREE.Mesh).geometry.dispose(); }
    h.caps = [];
    h.next = h.ways.map(w => {
      const turns = turned(h.turns, w), len = turns >= TURNS ? 16 : turns === BOY && this.boy ? 14 : 8 + 2 * Math.floor(Math.random() * 3);
      const [x, z] = w === 'on' ? this.at(h, 0, h.len + 2 * H) : this.at(h, w === 'left' ? H : -H, h.len + H);
      return this.build((h.k + (w === 'on' ? 0 : w === 'left' ? 1 : 3)) % 4, x, z, len, turns, w === 'on');
    });
    // and behind him, where he came in: a corridor like all the others. Turning round is no turn, and never the way out
    h.next.push(this.build((h.k + 2) % 4, h.x, h.z, 8 + 2 * Math.floor(Math.random() * 3), Math.min(h.turns, TURNS - 1), true));
  }

  private drop(h: Hall) {
    for (const l of h.lamps) this.engine.dropAnchor(l.anchor);
    const shared = new Set([...this.shelves, this.wide].map(m => m.geometry));
    h.root.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g && !shared.has(g as THREE.BufferGeometry<THREE.NormalBufferAttributes>)) g.dispose(); });
    h.root.removeFromParent();
  }
  private boxes() { this.collision.boxes = [this.here, ...this.here.next].flatMap(h => h.boxes); }

  /** he has gone down `h`: all the rest is no longer there */
  private enter(h: Hall) {
    const old = this.here, more = h.turns > old.turns;
    for (const o of [old, ...old.next]) if (o !== h) this.drop(o);
    this.here = h;
    if (this.boy && this.boy.hall && this.boy.hall !== h) { this.boy.rig.root.removeFromParent(); this.boy = null; this.glow.intensity = 0; }
    this.grow(h);
    this.boxes();
    this.city.visible = h.turns >= TURNS;
    if (!more) return;
    audio.play('thump', 0.5);
    if (this.boy && h.turns === BOY) {
      const [x, z] = this.at(h, 0, h.len + H);
      this.boy.hall = h;
      this.boy.rig.root.position.set(x, 0, z);
      this.boy.rig.root.rotation.y = (h.k * Math.PI) / 2 + Math.PI;
      this.boy.rig.root.visible = true;
      const [gx, gz] = this.at(h, 0.5, h.len + H - 1.3);
      this.glow.pos.set(gx, 1.9, gz);
      this.glow.intensity = 5;
    }
    if (h.turns >= TURNS) {
      const [vx, vz] = DIRS[h.k], [x, z] = this.at(h, 0, h.len);
      this.city.position.set(x + vx * 84, -40, z + vz * 84);
      // the Palace on the far side
      this.city.rotation.y = Math.atan2(-vx, -vz);
    }
    this.hooks.turn(h.turns);
  }

  // ---------- walking ----------
  /** the way the keys (or the stick) send him. To a side or back means where that was when it was pressed: the view swings
   *  round behind him meanwhile, and he would walk in circles if it went on meaning the picture's side */
  steer(stick: { x: number; y: number }): THREE.Vector3 {
    const size = Math.hypot(stick.x, stick.y), angle = Math.atan2(stick.x, stick.y);
    if (size < 0.1) this.held = null;
    else if (Math.abs(angle) < 0.6) this.held = { angle, yaw: this.yaw, on: true };
    else if (!this.held || this.held.on || Math.abs(wrap(angle - this.held.angle)) > 0.4) this.held = { angle, yaw: this.yaw, on: false };
    const way = (this.held?.yaw ?? this.yaw) - angle;
    return new THREE.Vector3(Math.sin(way) * size, 0, Math.cos(way) * size);
  }
  private held: { angle: number; yaw: number; on: boolean } | null = null;

  /** once a frame, after he has moved and before the camera does */
  update(dt: number) {
    if (this.left) return;
    this.t += dt;
    if (this.jump) { this.fall(dt); return; }
    const { player: { pos }, here } = this, [, along] = this.inside(here, pos.x, pos.z);
    this.k += (Math.min(1, here.turns / TURNS) - this.k) * (1 - Math.exp(-dt * 0.5));

    if (!this.atEdge) {
      for (const h of here.next) {
        const [a, b] = this.inside(h, pos.x, pos.z);
        // (only once he and the camera both look down it, so nobody sees the rest change)
        if (Math.abs(a) < H && b > IN && Math.cos(this.yaw - (h.k * Math.PI) / 2) > 0.8) { this.enter(h); break; }
      }
      if (here.turns >= TURNS && along > here.len - 0.15) { this.atEdge = true; this.hooks.edge(); }
    }
    this.live(dt);
    // on the last stretch the dark lets go of the picture, and what is below gets its light
    const open = here.turns >= TURNS ? smoothstep(this.inside(this.here, pos.x, pos.z)[1], 1, here.len - 1) : 0;
    this.engine.setFog(lerp(-11, 20, open), lerp(12, 190, open * open));
    this.engine.moon.intensity = 1.6 * open;
    this.shot(dt);
  }

  /** nothing here holds quite still */
  private live(dt: number) {
    const { t, k } = this;
    this.blink = Math.max(0, this.blink - dt);
    for (const h of [this.here, ...this.here.next]) {
      for (const w of h.walls) w.position.x = w.userData.side * Math.sin(t * 0.9 + (w.userData.side as number)) * 0.07 * k * this.calm;
      h.lamps.forEach((l, i) => {
        l.hang.rotation.z = Math.sin(t * 1.3 + i * 2) * 0.05 * (1 + 3 * k * this.calm);
        // now and then one goes out for a moment, more often the further he is
        const out = this.blink > 0 || Math.sin(t * 7.3 + i * 5 + h.k * 3) * Math.sin(t * 2.9 + i) > 1.02 - k * 0.22;
        l.anchor.intensity = l.level * (out ? 0.08 : 1);
      });
      for (const o of h.root.children) if (o.userData.drift) { o.rotation.x += dt * o.userData.drift * 0.5; o.rotation.y += dt * o.userData.drift * 0.3; }
    }
    this.engine.relight();
    this.engine.dream = this.k * this.calm;
    audio.setDream(0.35 + 0.65 * k);
    // his heart, quicker and louder; at the very end something else keeps the time
    if (t >= this.beat) {
      this.beat = t + lerp(1.15, 0.62, k);
      audio.play('thump', 0.12 + 0.3 * k);
      if (this.here.turns >= TURNS - 1) audio.play('beep', 0.5);
    }
    const b = this.boy;
    if (b?.hall) {
      b.rig.update(t, dt);
      const d = b.rig.root.position.distanceTo(this.player.pos);
      if (!b.seen && d < 12.5) { b.seen = t; this.hooks.call(); }
      // the light fails for a moment, and nobody is there
      if (d < 6.5 || (b.seen && t - b.seen > 5)) { this.blink = 0.45; audio.play('switch', 0.8); b.rig.root.removeFromParent(); this.boy = null; this.glow.intensity = 0; }
    }
  }

  /** close behind his shoulder, never through a shelf */
  private shot(dt: number) {
    const { player, cut, t, k, calm } = this, { pos } = player;
    // the view settles straight down the way he is walking, and rather down an open one than into the books
    let aim = player.facing, least = 0.8;
    for (let i = 0; i < 4; i++) {
      const [vx, vz] = DIRS[i], off = Math.abs(wrap(player.facing - (i * Math.PI) / 2)) + (this.collision.lineBlocked(pos.x, pos.z, pos.x + vx * 3.2, pos.z + vz * 3.2) ? 0.35 : 0);
      if (off < least) { least = off; aim = (i * Math.PI) / 2; }
    }
    const turn = clamp(wrap(aim - this.yaw) * 3.2, -1.9, 1.9);
    this.yaw = wrap(this.yaw + turn * dt);
    const f = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = new THREE.Vector3(-f.z, 0, f.x);
    const want = this.atEdge ? 2.1 : 2.7;
    const room = (side: number) => {
      let free = 0.5;
      for (let d = 0.5; d <= want; d += 0.15) { if (this.collision.blocked(pos.x - f.x * d + r.x * side, pos.z - f.z * d + r.z * side, 0.22)) break; free = d; }
      return free;
    };
    // over whichever shoulder has the most room behind it
    let best = 0.35;
    for (const side of [0, -0.35, 0.7, -0.7]) if (room(side) > room(best) + 0.3) best = side;
    this.side += (best - this.side) * (1 - Math.exp(-dt * 4));
    const free = room(this.side);
    this.dist += (free - this.dist) * (free < this.dist ? 1 : 1 - Math.exp(-dt * 3));
    const down = this.atEdge ? this.look = Math.min(1, this.look + dt / 2.5) : 0, e = down * down * (3 - 2 * down);
    cut.pos.copy(pos).addScaledVector(f, -this.dist).addScaledVector(r, this.side);
    cut.pos.y = 1.85 + (2.7 - this.dist) * 0.12 + e * 0.5 + Math.sin(t * 1.7) * 0.03 * calm;
    cut.target.copy(pos).addScaledVector(f, 3).addScaledVector(r, this.side);
    cut.target.y = 1.45 - e * 2.3;
    const sway = k * calm;
    cut.fov = 60 + 6 * k + Math.sin(t * 0.55) * 9 * sway;
    cut.roll = (Math.sin(t * 0.43) * 0.09 + Math.sin(t * 1.1) * 0.025) * sway;
    this.engine.rig.focus.copy(pos);
  }
  private look = 0;
  /** how far to his right the lens is */
  private side = 0.35;

  // ---------- the edge ----------
  /** he takes the last step */
  leap() {
    const [vx, vz] = DIRS[this.here.k];
    this.jump = { t: 0, from: this.player.pos.clone(), dir: new THREE.Vector3(vx, 0, vz) };
    this.player.facing = Math.atan2(vx, vz);
    audio.play('swing', 0.8);
  }

  private fall(dt: number) {
    const j = this.jump!, { cut, player: { model }, calm } = this, t = (j.t += dt), air = Math.max(0, t - 0.25);
    const out = 2.6 * t + 5.5 * air * air, y = air < 0.01 ? 0 : 2.2 * air - 4.6 * air * air;
    const him = j.from.clone().addScaledVector(j.dir, out).setY(y);
    model.root.position.copy(him);
    // he tips forward until he falls head first
    model.root.rotation.set(smoothstep(air, 0.2, 1.7) * 1.9, Math.atan2(j.dir.x, j.dir.z), 0, 'YXZ');
    this.glow.pos.copy(him).addScaledVector(j.dir, -1.2).add(new THREE.Vector3(0.6, 1.8, 0));
    this.glow.intensity = 10;
    this.live(dt);
    // from the edge at first, then down after him
    const after = smoothstep(air, 0.35, 0.95), up = him.clone().addScaledVector(j.dir, -2.3).add(new THREE.Vector3(0, 2.7, 0));
    const stay = j.from.clone().addScaledVector(j.dir, -2.1).setY(2.35);
    cut.pos.lerpVectors(stay, up, after);
    cut.target.copy(him).lerp(this.city.position, 0.05 * after);
    cut.fov = lerp(66, 84, after);
    cut.roll = air * air * 0.09 * calm;
    this.engine.setFog(20, 190);
    this.engine.rig.focus.copy(him);
    if (t > 2.4 && !this.white) {
      this.white = document.createElement('div');
      this.white.className = 'whiteout';
      document.body.append(this.white);
      void this.white.offsetWidth;
      this.white.classList.add('on');
      audio.play('flatline', 0.8);
    }
    if (t > 3.9) { this.left = true; this.finish(); }
  }

  /** another map comes: everything of his goes back to how the game needs it. The white, if he fell, is the caller's to lift */
  leave(): HTMLElement | null {
    this.left = true;
    const { engine, player } = this;
    engine.rig.cut = null;
    engine.rig.exitThirdPerson();
    engine.rig.blend = 0;
    engine.dream = 0;
    player.model.root.rotation.set(0, player.facing, 0, 'XYZ');
    audio.setDream(0);
    audio.hush(false);
    return this.white;
  }
}

/** old boards, seen from above; one picture covers two metres */
function planks(): THREE.Texture {
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = c.height = 256;
  for (let i = 0; i < 7; i++) {
    const w = 256 / 7, cut = (i * 97) % 256;
    for (const [from, to] of [[0, cut], [cut, 256]]) {
      const l = 15 + ((i * 53 + from) % 9);
      x.fillStyle = `hsl(20 34% ${l}%)`; x.fillRect(i * w, from, w, to - from);
      x.fillStyle = '#0c0705'; x.fillRect(i * w, from, w, 2); x.fillRect(i * w, from, 1.6, to - from);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
