// The metro at the platform: now and then it leaves through the tunnel ahead, and after a while it comes in again from the
// one behind, always the same way. Whoever rode along gets off, whoever waited gets on, the doors shut and it goes.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import type { Engine, LightAnchor } from '../render/engine';
import type { TimetableDef } from '../world/map';
import type { Carriage } from '../world/models';
import type { Life, Walker } from './life';

const DOORS = 1.1;      // seconds for the doors
const COMING = 5.5;     // seconds to pull in (the length of its sound)
const WAY = 25.7;       // metres it is seen to roll while pulling in
const START = 1.4;      // how hard it pulls away, m/s²
const REACH = 11.4;     // half its length: past the exit by this much, none of it is left to see
const BOARD = 1.8;      // metres from a door he can get in by
const PATIENCE = 12;    // seconds the doors wait for somebody still on the way to them

const { clamp, smoothstep, randFloat, randInt } = THREE.MathUtils;

export class Trains {
  private stage: 'held' | 'stands' | 'leaving' | 'away' | 'coming' | 'opening' | 'exchange' | 'closing' = 'stands';
  private t = 0;
  /** how long this stage lasts, where chance decides */
  private wait = randFloat(25, 45);
  private k = 1;
  private getsOn: Walker | null = null;
  private getsOff: Walker[] = [];
  private boarding = false;
  private endX: number;
  private z: number;
  private lamps: { a: LightAnchor; x: number; intensity: number }[];
  private there = false;

  constructor(private engine: Engine, private life: Life, private train: THREE.Object3D, private car: Carriage, private def: TimetableDef) {
    this.endX = train.position.x;
    this.z = train.position.z;
    this.lamps = ((train.userData.lights ?? []) as LightAnchor[]).map(a => ({ a, x: a.pos.x, intensity: a.intensity }));
    void car.ready.then(ok => { this.there = ok; });
  }

  get home() { return this.endX; }
  /** where nothing west of is drawn: the tunnel's mouth */
  get mouth() { return this.def.mouth; }
  /** and nothing east of: where it leaves */
  get exit() { return this.def.exit; }
  private set(stage: Trains['stage'], wait = 0) { this.stage = stage; this.t = 0; this.wait = wait; }

  /** the arrival moves the train itself; somebody already waits beside door `k` */
  hold(k: number) {
    this.k = k;
    this.set('held');
    // whoever rode along with him gets off after him
    this.getsOff = this.life.riders;
    this.life.stow();
    this.getsOn = this.life.waitAt(this.endX + this.car.doors[k], this.z, true);
  }
  /** the traveler is out and the door stands open: the one who waited steps in */
  release() {
    if (this.stage !== 'held') return;
    this.car.door(this.k, 1);
    for (const w of this.getsOff) this.life.alight(w, this.endX + this.car.doors[this.k], this.z);
    this.boarding = false;
    this.set('exchange');
  }

  /** the door the traveler could get in by from where he is; null when there is none, or somebody is in it */
  doorFor(p: THREE.Vector3): number | null {
    if (!this.there || (this.stage !== 'stands' && this.stage !== 'exchange')) return null;
    if (this.stage === 'exchange' && (this.getsOff.some(w => w.trip) || this.getsOn?.trip?.stage === 'in')) return null;
    const far = (k: number) => Math.hypot(this.endX + this.car.doors[k] - p.x, this.z + 2 - p.z);
    const k = this.stage === 'exchange' ? this.k : [...this.car.doors.keys()].reduce((a, b) => (far(b) < far(a) ? b : a));
    return far(k) < BOARD ? k : null;
  }
  /** he gets in: from now on departure.ts moves the train. Returns whether the door stands open already */
  take(): boolean {
    const open = this.stage === 'exchange';
    if (this.getsOn?.trip?.stage === 'wait') this.life.giveUp(this.getsOn);
    this.getsOn = null;
    this.set('held');
    return open;
  }
  /** a scene moves the train to x; whoever is inside is seen east of `mouth` */
  carry(x: number, mouth = -1e4, exit = 1e4) {
    this.train.position.x = x;
    this.life.ride(x, mouth, exit);
  }

  /** the train at x; its lamps and whoever is inside go with it */
  at(x: number) {
    this.train.position.x = x;
    for (const l of this.lamps) {
      l.a.pos.x = l.x + x - this.endX;
      l.a.intensity = this.train.visible && l.a.pos.x > this.mouth && l.a.pos.x < this.exit ? l.intensity : 0;
    }
    this.life.ride(x, this.mouth, this.exit);
    this.engine.relight();
  }

  /** `quiet`: somebody is speaking or a scene plays; no train starts or comes in then */
  update(dt: number, player: THREE.Vector3, quiet: boolean) {
    if (!this.there || this.stage === 'held') return;
    this.t += dt;
    const { t, car } = this;
    // heard all over the station, but less so further from the platform
    const level = clamp(1.1 - Math.hypot(player.x - clamp(player.x, this.endX - 11, this.endX + 11), player.z - this.z) / 20, 0.15, 1);
    switch (this.stage) {
      case 'stands':
        if (t < this.wait || quiet) return;
        car.tunnel(this.mouth, this.exit);
        audio.play('depart', level);
        return this.set('leaving');
      case 'leaving': {
        const x = this.endX + (START * t * t) / 2, gone = x - REACH > this.exit;
        if (gone) this.train.visible = false;
        this.at(x);
        if (gone) this.set('away', randFloat(...this.def.away));
        return;
      }
      case 'away':
        if (t < this.wait || quiet) return;
        this.getsOff = this.life.riders;
        this.k = this.getsOff[0]?.trip?.door ?? randInt(0, car.doors.length - 1);
        this.getsOn = this.life.waitAt(this.endX + car.doors[this.k], this.z);
        this.train.visible = true;
        this.at(this.endX - WAY);
        audio.play('train', level);
        return this.set('coming');
      case 'coming':
        this.at(this.endX - WAY * (1 - clamp(t / COMING, 0, 1)) ** 3);
        if (t < COMING + 0.7) return;
        car.tunnel(null);
        audio.play('doors', level);
        return this.set('opening');
      case 'opening':
        car.door(this.k, smoothstep(t, 0, DOORS));
        if (t < DOORS + 0.3) return;
        for (const w of this.getsOff) this.life.alight(w, this.endX + car.doors[this.k], this.z);
        this.boarding = false;
        return this.set('exchange');
      case 'exchange': {
        // first off, then on
        if (this.getsOff.some(w => w.trip)) return;
        const w = this.getsOn;
        if (w && !this.boarding) {
          if (this.life.waiting(w)) { this.boarding = true; this.life.board(w, this.train, this.endX + car.doors[this.k], this.z, this.k); }
          else if (t > PATIENCE) { this.life.giveUp(w); this.getsOn = null; }
          return;
        }
        if ((w && w.trip?.stage !== 'aboard') || t < 3) return;
        audio.play('doors', level);
        return this.set('closing');
      }
      case 'closing':
        car.door(this.k, 1 - smoothstep(t, 0, DOORS));
        if (t < DOORS) return;
        this.getsOn = null;
        this.getsOff = [];
        return this.set('stands', randFloat(...this.def.stands));
    }
  }
}
