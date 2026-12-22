// The giant's last scene, on the Palace roof, before the white of either ending.
// It opens out of the light (or the dark) the last line left, on him at the rail, facing it.
// Awake: its body goes piece by piece until only the red line is left; the line starts to beat, comes close, and is the
// trace on a small monitor standing next to him. Only beaten: it keeps its shape, and its light stops beating.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import type { Engine } from '../render/engine';
import { flatline } from '../ui/monitor';
import { BEAT, type Colossus } from '../world/colossus';
import type { Player } from './player';

/** seconds at which each part begins */
const SHOT = 1.4, GO = 4.2, ALONE = 9, COME = 10, NEAR = 13.6, WHITE = 17, END = 18.4;
const FLAT = 4.2, FLAT_WHITE = 6.6, FLAT_END = 8;
/** where he stands for it: at the rail on the giant's side */
const RAIL = { x: -2.6, z: -8.7 };

const { lerp, smoothstep } = THREE.MathUtils;
/** between two sizes or distances so that it looks even */
const zoom = (a: number, b: number, k: number) => Math.exp(lerp(Math.log(a), Math.log(b), k));

export class Vigil {
  /** screen height (0..1) the lens keeps sharp; null: on the traveler */
  focusY: number | null = null;
  private t = 0;
  private beats = 0;
  private flatOn = false;
  private from: { pos: THREE.Vector3; dir: THREE.Vector3 } | null = null;
  private start: { dir: THREE.Vector3; dist: number; size: number; q: THREE.Quaternion } | null = null;
  private light = document.createElement('div');
  private finish!: () => void;
  private done = false;
  readonly over = new Promise<void>(r => { this.finish = r; });

  constructor(private engine: Engine, private player: Player, private giant: Colossus, private awake: boolean) {
    giant.held = true;
    this.light.className = awake ? 'whiteout' : 'whiteout dark';
    document.body.append(this.light);
    // (measured, so that the change of class is seen as one)
    void this.light.offsetWidth;
    this.light.classList.add('on');
  }

  /** once a frame, before the camera moves */
  update(dt: number) {
    if (this.done) return;
    const t = (this.t += dt), { giant } = this;
    giant.face(dt);
    if (t < SHOT) return;
    if (!this.from) this.stage();
    this.shot(t);
    if (!this.awake) {
      // the beat stops; a hard, even light
      const flat = smoothstep(t, FLAT - 0.2, FLAT);
      giant.trace.light(lerp(1.4 + this.beat() * 1.6, 3, flat));
      if (t >= FLAT && !this.flatOn) { this.flatOn = true; flatline(3.6); }
      if (t >= FLAT_WHITE) { this.light.classList.remove('dark'); this.light.classList.add('on'); }
      if (t >= FLAT_END) this.end();
      return;
    }
    // the beep and the light are one thing
    const n = Math.floor(t / BEAT), struck = n > this.beats;
    this.beats = n;
    if (struck && t > GO) audio.play('beep', t > COME ? 1 : 0.6);
    giant.trace.light(lerp(0.9, 1.9, smoothstep(t, COME, NEAR)) + this.beat() * lerp(2, 0.9, smoothstep(t, COME, NEAR)));
    giant.dissolve(smoothstep(t, GO, ALONE));
    if (t >= COME) this.come(t);
    if (t >= WHITE) this.light.classList.add('on');
    // ends on a beat, so the beeps under the white carry on from it
    if (t >= END && struck) this.end();
  }

  /** 1 as a beat strikes, then falling away */
  private beat() { return Math.exp(-((this.t / BEAT) % 1) * 5); }

  /** he is at the rail, the camera behind his shoulder, the giant before them */
  private stage() {
    const eye = this.giant.eye.getWorldPosition(new THREE.Vector3());
    const yaw = Math.atan2(eye.x - RAIL.x, eye.z - RAIL.z);
    this.player.place(RAIL.x, RAIL.z, yaw);
    const ahead = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), right = new THREE.Vector3(-ahead.z, 0, ahead.x);
    const pos = new THREE.Vector3(RAIL.x, 1.5, RAIL.z).addScaledVector(ahead, -3.6).addScaledVector(right, 0.75);
    this.from = { pos, dir: eye.sub(pos).normalize().add(new THREE.Vector3(0, -0.07, 0)).normalize() };
    this.engine.rig.focus.copy(this.player.pos);
    this.light.classList.remove('on');
  }

  private shot(t: number) {
    const { pos, dir } = this.from!;
    this.engine.rig.cut = { pos, target: pos.clone().addScaledVector(dir, 10), fov: lerp(50, 43, smoothstep(t, SHOT, COME)), roll: 0 };
    this.focusY = 0.5;
  }

  private come(t: number) {
    const { giant: { eye, trace }, engine: { rig } } = this, { pos, dir } = this.from!;
    if (!this.start) {
      // the line leaves the face it was on
      this.engine.scene.attach(eye);
      const d = eye.position.clone().sub(pos);
      this.start = { dist: d.length(), dir: d.normalize(), size: eye.scale.x, q: eye.quaternion.clone() };
    }
    const s = this.start, k = smoothstep(t, COME, NEAR), narrow = innerWidth < innerHeight;
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize(), up = new THREE.Vector3().crossVectors(right, dir);
    // beside him: he stays in the picture on the left (a narrow screen has room only for the monitor)
    const to = dir.clone().addScaledVector(right, narrow ? 0 : 0.2).addScaledVector(up, 0.06).normalize();
    eye.position.copy(pos).addScaledVector(s.dir.clone().lerp(to, k).normalize(), zoom(s.dist, 1.5, k));
    eye.scale.setScalar(zoom(s.size, narrow ? 0.38 : 0.56, k));
    eye.quaternion.slerpQuaternions(s.q, rig.persp.quaternion, k);
    trace.draw(lerp(0.15, 0.016, k), 0.2 * smoothstep(t, NEAR - 1.4, NEAR), t / BEAT);
    this.giant.reveal(smoothstep(t, NEAR - 0.9, NEAR + 0.5), this.beat());
  }

  /** straight to the white */
  skip() { this.light.classList.remove('dark'); this.light.classList.add('on'); this.end(); }

  private end() {
    if (this.done) return;
    this.done = true;
    this.finish();
  }

  /** the white screen is up: everything behind it goes back to how the game needs it */
  leave() {
    const { rig } = this.engine;
    rig.cut = null;
    rig.exitThirdPerson();
    rig.blend = 0;
    if (this.awake) this.giant.eye.removeFromParent();
    else this.giant.held = false;
    this.light.remove();
  }
}
