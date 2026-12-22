// He gets on the train: the door opens, he steps in and sits down, the doors shut and it pulls away into the tunnel. Where it
// goes is arrival.ts again: there is only one station on this line.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import type { Engine } from '../render/engine';
import { Collision } from '../world/collision';
import type { Carriage } from '../world/models';
import type { Player } from './player';
import type { Trains } from './trains';

const DOORS = 1.1;      // seconds for the doors
const START = 1.4;      // how hard it pulls away, m/s²
const SEEN = 3.4;       // seconds it is watched leaving
/** the seat beside a door: metres along from the door's middle, and toward the far side; its height above the platform */
const SEAT = { x: 1.3, z: -1.1, h: 0.42 };

const { smoothstep } = THREE.MathUtils;

export class Departure {
  private t = 0;
  private stage: 'open' | 'in' | 'shut' | 'away' | 'done' = 'open';
  private walls: Collision;
  private way: THREE.Vector3[];
  private doorX: number;
  private seatX: number;
  skipped = false;
  private finish!: () => void;
  readonly over = new Promise<void>(r => { this.finish = r; });

  constructor(private engine: Engine, private player: Player, private trains: Trains, private car: Carriage, private k: number, private z: number) {
    this.doorX = trains.home + car.doors[k];
    // (past the last door there is no seat: the one before it)
    this.seatX = this.doorX + (k === car.doors.length - 1 ? -SEAT.x : SEAT.x);
    this.way = [[this.doorX, z + 2.2], [this.doorX, z], [this.seatX, z - 0.45]].map(([x, z]) => new THREE.Vector3(x, 0, z));
    // the train is solid to everyone else
    this.walls = player.collision;
    player.collision = new Collision();
    player.facing = Math.atan2(this.doorX - player.pos.x, z - player.pos.z);
    if (trains.take()) this.set('in'); else audio.play('doors');
  }

  private set(stage: Departure['stage']) { this.stage = stage; this.t = 0; }

  /** once a frame, after the player has moved */
  update(dt: number) {
    this.t += dt;
    const { t, player, car, k } = this;
    if (this.stage === 'open') {
      car.door(k, smoothstep(t, 0, DOORS));
      if (t > DOORS + 0.2) this.set('in');
    } else if (this.stage === 'in') {
      const next = this.way[0];
      if (next) {
        player.walkTo(next);
        if (Math.hypot(player.pos.x - next.x, player.pos.z - next.z) < 0.2 || t > 5) { this.way.shift(); this.t = 0; }
        return;
      }
      player.sit([this.seatX, this.z + SEAT.z], 0, SEAT.h);
      audio.play('doors');
      this.set('shut');
    } else if (this.stage === 'shut') {
      car.door(k, 1 - smoothstep(t, 0, DOORS));
      if (t < DOORS + 0.4) return;
      car.tunnel(this.trains.mouth, this.trains.exit);
      audio.play('depart');
      this.set('away');
    } else if (this.stage === 'away') {
      const gone = (START * t * t) / 2;
      this.trains.at(this.trains.home + gone);
      player.sit([this.seatX + gone, this.z + SEAT.z], 0, SEAT.h);
      player.model.root.visible = player.pos.x < this.trains.exit - 0.3;
      if (t > SEEN) this.finish();
    }
  }

  skip() { this.skipped = true; this.finish(); }

  /** the screen is dark: everything back where the arrival expects it */
  end() {
    this.stage = 'done';
    const { player, car } = this;
    player.walkTo(null);
    if (player.seated) player.stand();
    player.model.root.visible = true;
    player.collision = this.walls;
    car.door(this.k, 0);
    car.tunnel(null);
    this.trains.at(this.trains.home);
    this.engine.relight();
  }
}
