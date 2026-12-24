// The ride on a tram (`trams` on a map): Pan Bogdan's over the bridge, and the depot's, which nobody drives. It pulls away from the stop, he sits by the window, and the bridge goes
// by: the giant beside him in the glass, what is said on the way, then the far end in the fog. While somebody speaks the
// tram crawls, so nobody has to read in a hurry. Where it goes is another map: main.ts travels there once it is dark.
import * as THREE from 'three';
import { person } from '../actors/models';
import { audio } from '../audio/audio';
import type { Engine, LightAnchor } from '../render/engine';
import type { TramDef } from '../world/map';
import type { PropDef } from '../world/props';
import { CAB, FLOOR, openTram, ROWS, SEAT_H, SEAT_Z } from '../world/tram';
import type { Player } from './player';
import { FAST, tramSpeed } from './tramspeed';

/** metres: how far it is watched from the street, how far he is then seen from the front, and again after the wide view */
const STREET = 13, FACE = 10, AFTER = 4.5;

const { clamp, lerp } = THREE.MathUtils;

export class TramRide {
  private t = 0;
  private x: number;
  private readonly from: number;
  private readonly z: number;
  private readonly dir: 1 | -1;
  private v = 0;
  private clack = 0;
  private body: THREE.Group;
  private driver: ReturnType<typeof person> | null;
  private inside: LightAnchor;
  private beam: LightAnchor;
  private lines: TramDef['lines'];
  private talking = false;
  private now: ReturnType<TramRide['view']> = 'street';
  private done = false;
  skipped = false;
  private finish!: () => void;
  readonly over = new Promise<void>(r => { this.finish = r; });

  /** `tell` reads a narrator node and resolves once it has been read */
  constructor(private engine: Engine, private player: Player, map: THREE.Object3D, prop: PropDef, parked: THREE.Object3D, look: Parameters<typeof person>[0] | null, private def: TramDef, private tell: (node: string) => Promise<void>) {
    this.x = this.from = prop.at[0];
    this.z = prop.at[1];
    this.dir = def.end > this.x ? 1 : -1;
    this.lines = [...def.lines];
    const [len, wid, h] = prop.size ?? [9, 2.3, 2.9];
    // the closed one makes room for the one that can be looked into
    parked.visible = false;
    for (const l of (parked.userData.lights ?? []) as LightAnchor[]) l.intensity = 0;
    this.body = openTram(len, wid, h);
    this.body.rotation.y = this.dir > 0 ? 0 : Math.PI;
    this.driver = look && person(look, SEAT_H);
    if (this.driver) {
      this.driver.root.position.set(len / 2 - CAB, FLOOR, 0);
      this.driver.root.rotation.y = Math.PI / 2;
      this.body.add(this.driver.root);
    }
    map.add(this.body);
    this.inside = { pos: new THREE.Vector3(), color: 0xffcf8a, intensity: 0.22, distance: 7 };
    this.beam = { pos: new THREE.Vector3(), color: 0xfff0d0, intensity: 3, distance: 11 };
    engine.addAnchors([this.inside, this.beam]);
    // no cigar in the tram
    player.model.maySmoke = false;
    audio.play('doors');
    this.place();
  }

  /** once a frame, after the player has moved and before the camera does */
  update(dt: number) {
    this.t += dt;
    this.driver?.update(this.t, dt);
    if (this.t > 1.2) {
      if (this.v === 0 && this.x === this.from) audio.play('depart');
      const left = Math.abs(this.def.end - this.x);
      this.v = tramSpeed(this.v, dt, left, this.talking);
      this.x += this.dir * this.v * dt;
      if ((this.clack -= dt * this.v) <= 0) { this.clack = 5.5; if (this.v > 0.8) audio.play('clack', 0.7); }
      const next = this.lines[0];
      if (!this.done && !this.talking && next && this.dir * (this.x - next.x) >= 0) {
        this.lines.shift();
        this.talking = true;
        void this.tell(next.node).finally(() => { this.talking = false; });
      }
      // (it goes dark while the tram still rolls)
      if (!this.done && !this.talking && !this.lines.length && left < 6) this.end();
    }
    this.place();
  }

  private place() {
    const { x, z, dir, player, engine: { rig } } = this;
    const k = clamp(this.v / FAST, 0, 1), sway = (Math.sin(this.t * 2.3) * 0.012 + Math.sin(this.t * 6.1) * 0.004) * k;
    this.body.position.set(x, 0, z);
    this.body.rotation.x = sway * 0.5;
    // by the window on the north side, looking ahead
    const seat = [x + dir * ROWS[2], z - SEAT_Z] as const;
    player.sit([...seat], (dir * Math.PI) / 2, SEAT_H);
    player.model.root.position.y = FLOOR;
    rig.focus.copy(player.pos);
    this.inside.pos.set(x, 1.95, z + 0.1);
    this.beam.pos.set(x + dir * 7, 1.3, z);
    this.engine.relight();
    this.shot(sway);
  }

  /** which view this place on the way calls for */
  private view(): 'street' | 'face' | 'window' | 'aside' | 'driver' {
    const { x, dir, def: { wide } } = this, gone = Math.abs(x - this.from), at = (d: number) => dir * (x - d) >= 0;
    if (gone < STREET) return 'street';
    if (gone < STREET + FACE) return 'face';
    if (!wide || at(wide[1] + dir * AFTER)) return 'driver';
    return at(wide[1]) ? 'face' : at(wide[0]) ? 'aside' : 'window';
  }

  private shot(sway: number) {
    const { x, z, dir, from, def: { wide }, engine: { rig } } = this, V = (a: number, y: number, c: number) => new THREE.Vector3(a, y, c);
    const set = (pos: THREE.Vector3, target: THREE.Vector3, fov: number, roll = 0) => { rig.cut = { pos, target, fov, roll }; };
    // a view stays until what is being said in it has been read (only the street is left behind)
    if (!this.talking || this.now === 'street') this.now = this.view();
    // from the street, as it comes past
    if (this.now === 'street') set(V(from + dir * 14, 1.5, z + 3.4), V(x + dir * 3, 1.65, z), 46);
    // from the front, him by the window
    else if (this.now === 'face') set(V(x + dir * 2.75, 1.95, z + 0.2), V(x + dir * 0.5, 1.6 - sway, z - 0.62), 50, sway);
    else if (this.now === 'window') set(V(x - dir * 1.35, 2.12, z + 0.72), V(x + dir * 1.6, 2.0 - sway, z - 0.95), 52, sway);
    // the whole tram on the bridge, and what stands beyond it
    else if (this.now === 'aside') set(V(x + 15, lerp(4.6, 5.4, clamp((x - wide![0]) / (wide![1] - wide![0]), 0, 1)), z + 17), V(x - 8, 8.5, z - 4), 52);
    // over the driver's shoulder, the bridge coming out of the fog
    else set(V(x + dir * 1.1, 2.1, z + 0.42), V(x + dir * 5, 1.75 - sway, z - 0.1), 50, sway);
  }

  private end() {
    if (this.done) return;
    this.done = true;
    this.finish();
  }

  skip() { this.skipped = true; this.end(); }

  /** the screen is dark: the camera is free again (the map it ran on is about to go) */
  leave() {
    this.engine.rig.cut = null;
    this.engine.dropAnchor(this.inside);
    this.engine.dropAnchor(this.beam);
    this.player.stand();
  }
}
