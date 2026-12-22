// How a new game opens after the comic: the last train. He sits in the carriage while the tunnel's lamps go by, then the
// train comes out of the tunnel and stops at the platform, its doors slide open and he steps out. Somebody who waited
// there steps in, and from then on the train keeps its own time (trains.ts).
import * as THREE from 'three';
import { audio } from '../audio/audio';
import type { Engine, LightAnchor } from '../render/engine';
import { Collision } from '../world/collision';
import type { IntroDef } from '../world/map';
import type { Carriage } from '../world/models';
import type { Player } from './player';
import type { Trains } from './trains';

const RIDE = 7;          // seconds inside, in the tunnel
const SPEED = 14;        // metres a second in the tunnel
const LAMPS = 12;        // metres between two tunnel lamps
const DOORS = 1.1;       // seconds for the doors
/** where he sits in the carriage, and which way: [x, z, facing], the seat's height above the platform */
const SEAT = { x: -1.4, z: -1.1, facing: 0, h: 0.42 };

const { clamp, lerp, smoothstep } = THREE.MathUtils;

export class Arrival {
  private t = 0;
  private endX: number;
  private z: number;
  private k: number;
  private doorX: number;
  private stage: 'ride' | 'station' | 'doors' | 'out' | 'done' = 'ride';
  private tunnel = new THREE.Group();
  private lamp: LightAnchor;
  private clack = 0;
  private walls: Collision;
  private finish!: () => void;
  readonly over = new Promise<void>(r => { this.finish = r; });

  constructor(private engine: Engine, private player: Player, private train: THREE.Object3D, private car: Carriage, private intro: IntroDef, private touch: number, private trains: Trains | null = null) {
    this.endX = train.position.x;
    this.z = train.position.z;
    // the door nearest to where he steps out
    const want = intro.door[0] - this.endX;
    this.k = car.doors.reduce((b, x, i) => (Math.abs(x - want) < Math.abs(car.doors[b] - want) ? i : b), 0);
    this.doorX = this.endX + car.doors[this.k];
    this.walls = player.collision;
    // he walks out of a train that is solid to everyone else
    player.collision = new Collision();
    this.lamp = { pos: new THREE.Vector3(), color: 0xdfe9ff, intensity: 5, distance: 9 };
    engine.addAnchors([this.lamp]);
    this.buildTunnel();
    trains?.hold(this.k);
    audio.play('ride');
    this.update(0);
  }

  /** dark walls close by with a rib and a lamp every so often: only there while he rides */
  private buildTunnel() {
    const x0 = this.intro.from - SPEED * RIDE - 30, x1 = this.intro.from + 30, len = x1 - x0, mid = (x0 + x1) / 2;
    const wall = new THREE.MeshStandardMaterial({ color: 0x24232a, roughness: 0.95 });
    const rib = new THREE.MeshStandardMaterial({ color: 0x3a3840, roughness: 0.9 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc478).multiplyScalar(2.2) });
    const many = (g: THREE.BufferGeometry, m: THREE.Material, step: number, z: number, y: number) => {
      const n = Math.floor(len / step), o = new THREE.InstancedMesh(g, m, n), at = new THREE.Matrix4();
      for (let i = 0; i < n; i++) o.setMatrixAt(i, at.makeTranslation(x0 + i * step, y, z));
      o.frustumCulled = false;
      this.tunnel.add(o);
    };
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(len, 5, 0.2), wall);
      w.position.set(mid, 1.2, this.z + s * 2.7);
      this.tunnel.add(w);
      many(new THREE.BoxGeometry(0.3, 5, 0.25), rib, 3, this.z + s * 2.55, 1.2);
      many(new THREE.BoxGeometry(0.7, 0.14, 0.1), glow, LAMPS, this.z + s * 2.4, 1.75);
    }
    this.train.parent!.add(this.tunnel);
  }

  private set(stage: Arrival['stage']) { this.stage = stage; this.t = 0; }

  /** once a frame, after the player has moved and before the camera does */
  update(dt: number): void {
    if (this.stage === 'done') return;
    this.t += dt;
    const { train, car, player } = this, rig = this.engine.rig, t = this.t;
    if (this.stage === 'ride') {
      const x = this.intro.from - SPEED * (RIDE - t);
      this.move(x);
      // each lamp's light runs through the carriage; one tube fails now and then
      const pass = Math.max(0, Math.cos(((x - this.intro.from) / LAMPS) * Math.PI * 2)) ** 6;
      const fail = Math.sin(t * 2.1) > 0.93 && Math.sin(t * 47) > 0 ? 0.35 : 1;
      car.light((0.4 + pass * 0.6) * fail);
      if ((this.clack -= dt) <= 0) { this.clack = 0.86; audio.play('clack'); }
      const sway = Math.sin(t * 2.7) * 0.012 + Math.sin(t * 7.3) * 0.004;
      player.sit([x + SEAT.x, this.z + SEAT.z], SEAT.facing, SEAT.h);
      const e = smoothstep(t, 0, RIDE);
      rig.cut = {
        pos: new THREE.Vector3(x + SEAT.x + lerp(3.4, 2.1, e), 1.6 + sway, this.z + lerp(0.6, 0.75, e)),
        target: new THREE.Vector3(x + SEAT.x, 1.02 - sway, this.z + SEAT.z + 0.12),
        fov: 46, roll: sway * 0.8,
      };
      if (t >= RIDE) {
        this.tunnel.removeFromParent();
        this.disposeTunnel();
        car.light(1);
        car.tunnel(this.touch);
        player.stand();
        audio.play('train');
        this.set('station');
        return this.update(0);
      }
    } else if (this.stage === 'station') {
      // fast out of the tunnel, creeping at the end
      const k = clamp(t / this.intro.seconds, 0, 1), way = Math.min(this.endX - this.intro.from, (SPEED * this.intro.seconds) / 3);
      const x = this.endX - way * (1 - k) ** 3;
      this.move(x, this.touch);
      player.place(x + car.doors[this.k], this.z + 0.15, 0);
      const front = x + 11.2, e = smoothstep(k, 0, 1);
      rig.cut = {
        pos: new THREE.Vector3(this.doorX + lerp(6.4, 3.4, e), lerp(1.25, 1.5, e), lerp(-5.2, -3.9, e)),
        target: new THREE.Vector3(lerp(Math.min(front, this.doorX) - 2, this.doorX - 0.6, e), 1.25, lerp(this.z, this.z + 1.5, e)),
        fov: 50, roll: 0,
      };
      if (t >= this.intro.seconds + 0.7) { audio.play('doors'); this.set('doors'); }
    } else if (this.stage === 'doors') {
      player.place(this.doorX, this.z + 0.15, 0);
      const k = clamp(t / DOORS, 0, 1);
      car.door(this.k, k * k * (3 - 2 * k));
      // from the platform, looking in at him; later this same view swings up to the usual one
      this.look();
      if (t > DOORS + 0.5) { player.walkTo(new THREE.Vector3(this.intro.step[0], 0, this.intro.step[1])); this.set('out'); }
    } else {
      const there = Math.hypot(player.pos.x - this.intro.step[0], player.pos.z - this.intro.step[1]) < 0.25;
      if (rig.thirdPerson && t > 1.1) rig.exitThirdPerson();
      // out of the doorway: whoever waits beside it may step in
      if (player.pos.z > this.z + 2.9) this.trains?.release();
      if ((there || t > 5) && rig.blend <= 0.0001) this.end();
    }
    this.lamp.intensity = this.stage === 'ride' ? 0.7 : this.stage === 'station' ? 3 : 1.2;
    this.lamp.pos.set(train.position.x + (this.stage === 'station' ? 12 : car.doors[this.k]), this.stage === 'ride' ? 1.3 : 1.7, this.z + (this.stage === 'ride' ? 0 : 1.9));
    if (rig.cut) rig.focus.copy(player.pos);
    this.engine.relight();
  }

  /** the train to x, with whoever else is in it */
  private move(x: number, mouth?: number) { if (this.trains) this.trains.carry(x, mouth); else this.train.position.x = x; }

  private look() {
    const rig = this.engine.rig;
    if (!rig.cut) return;
    rig.cut = null;
    rig.enterThirdPerson({ yaw: Math.PI, dist: 4.6, height: -0.35 });
    rig.blend = 1;
  }

  /** straight to the end: he stands on the platform, the train beside him is shut */
  skip() {
    if (this.stage === 'done') return;
    const rig = this.engine.rig;
    rig.cut = null;
    rig.exitThirdPerson();
    rig.blend = 0;
    this.tunnel.removeFromParent();
    this.disposeTunnel();
    if (this.player.seated) this.player.stand();
    this.end();
    this.player.place(this.intro.step[0], this.intro.step[1], 0);
    rig.focus.copy(this.player.pos);
  }

  private disposeTunnel() {
    this.tunnel.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    this.tunnel.clear();
  }

  private end() {
    this.stage = 'done';
    if (this.trains) this.trains.at(this.endX); else this.train.position.x = this.endX;
    this.car.light(1);
    this.car.tunnel(null);
    if (this.trains) this.trains.release(); else this.car.door(this.k, 0);
    this.player.collision = this.walls;
    this.engine.dropAnchor(this.lamp);
    this.finish();
  }
}
