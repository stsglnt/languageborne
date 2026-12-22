// Camera rig: a fixed, angled orthographic "diorama" view, and a low third-person view behind the player for
// set moments (boss arenas, reveals). The blend is a dolly zoom: at the iso end a perspective camera with a
// tiny field of view looks like the orthographic one, so we swap cameras there invisibly and then widen the lens
// while swinging down behind the player.
import * as THREE from 'three';

export const ISO_YAW = Math.PI / 4;            // camera sits at +x +z, looking toward -x -z
export const ISO_PITCH = THREE.MathUtils.degToRad(35);
const ISO_DIST = 70;                            // distance of the orthographic camera (only depth range matters)
const FOV_ISO = 1.5;                            // degrees: a perspective camera this narrow reads as orthographic
const FOV_TP = 52;
const TP_DIST = 5.8;
const TP_HEIGHT = 0.75;                          // camera height above the player's head
const BLEND_SECONDS = 2.6;

export interface ThirdPersonShot {
  /** world yaw the camera looks along (radians, 0 = toward -z); default: the player's facing */
  yaw?: number;
  /** extra distance and height for big subjects (e.g. a distant boss) */
  dist?: number;
  height?: number;
  /** where to look, if not at the player (e.g. a boss in the distance) */
  lookAt?: THREE.Vector3;
}

const isoDir = new THREE.Vector3(
  Math.cos(ISO_PITCH) * Math.sin(ISO_YAW), Math.sin(ISO_PITCH), Math.cos(ISO_PITCH) * Math.cos(ISO_YAW),
).normalize();

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** smootherstep: starts and lands softer than smoothstep, so the swing never feels like a jolt */
const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

export class CameraRig {
  readonly iso: THREE.OrthographicCamera;
  readonly persp: THREE.PerspectiveCamera;
  /** world point the iso view centres on (follows the player smoothly) */
  readonly focus = new THREE.Vector3();
  /** half the visible height of the iso view, in metres */
  halfHeight = 7.6;
  /** 0 = isometric, 1 = third person */
  blend = 0;
  private goal = 0;
  /** a scene's own camera: while set, nothing else moves the view */
  cut: { pos: THREE.Vector3; target: THREE.Vector3; fov: number; roll: number } | null = null;
  /** the third-person yaw, eased toward where it should look so turning never snaps */
  private tpYaw: number | null = null;
  private shot: ThirdPersonShot = {};
  private aspect = 1;
  /** distance from camera to what it looks at this frame (fog follows it) */
  distance = ISO_DIST;

  constructor() {
    this.iso = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, ISO_DIST * 2 + 60);
    this.persp = new THREE.PerspectiveCamera(FOV_TP, 1, 0.1, 400);
  }

  get active(): THREE.Camera { return this.cut || this.blend > 0.0001 ? this.persp : this.iso; }
  get thirdPerson(): boolean { return this.goal === 1; }

  resize(w: number, h: number) {
    this.aspect = w / h;
    // keep at least ~11 m across on narrow (portrait) screens
    this.halfHeight = Math.max(7.6, 5.6 / this.aspect);
    const hh = this.halfHeight, hw = hh * this.aspect;
    Object.assign(this.iso, { left: -hw, right: hw, top: hh, bottom: -hh });
    this.iso.updateProjectionMatrix();
    this.persp.aspect = this.aspect;
    this.persp.updateProjectionMatrix();
  }

  enterThirdPerson(shot: ThirdPersonShot = {}) { this.shot = shot; this.goal = 1; if (this.blend <= 0.0001) this.tpYaw = null; }
  exitThirdPerson() { this.goal = 0; }

  /** move toward the goal and place the active camera; `player` is the player's feet, `facing` their yaw */
  update(dt: number, player: THREE.Vector3, facing: number) {
    // the iso view trails the player a little
    this.focus.lerp(player, 1 - Math.exp(-dt * 4));
    if (this.cut) {
      const c = this.cut;
      // upright screens see less to the sides: a wider lens
      this.persp.fov = this.aspect < 1 ? Math.min(80, c.fov * 1.4) : c.fov;
      this.persp.near = 0.05;
      this.persp.far = 300;
      this.persp.updateProjectionMatrix();
      this.persp.position.copy(c.pos);
      this.persp.lookAt(c.target);
      this.persp.rotateZ(c.roll);
      this.distance = c.pos.distanceTo(c.target);
      return;
    }
    const step = dt / BLEND_SECONDS;
    this.blend = this.goal > this.blend ? Math.min(this.goal, this.blend + step) : Math.max(this.goal, this.blend - step);

    if (this.blend <= 0.0001) {
      this.iso.position.copy(this.focus).addScaledVector(isoDir, ISO_DIST);
      this.iso.lookAt(this.focus);
      this.distance = ISO_DIST;
      return;
    }

    const e = smooth(this.blend);
    // third-person end: behind the player, looking where they face (or at the shot's subject)
    const head = player.clone().add(new THREE.Vector3(0, 1.45, 0));
    const look = this.shot.lookAt;
    const wantYaw = look ? Math.atan2(look.x - player.x, look.z - player.z) : (this.shot.yaw ?? facing);
    if (this.tpYaw === null) this.tpYaw = wantYaw;
    this.tpYaw += wrap(wantYaw - this.tpYaw) * (1 - Math.exp(-dt * 2.2));
    const yaw = this.tpYaw;
    const forward = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const tpPos = head.clone().addScaledVector(forward, -(this.shot.dist ?? (look ? TP_DIST + 2 : TP_DIST))).add(new THREE.Vector3(0, (look ? 0.1 : TP_HEIGHT) + (this.shot.height ?? 0), 0));
    // looking at a landmark: aim between the player and it, so both stay in frame (the player low, the landmark high)
    const tpTarget = look ? head.clone().lerp(look, 0.3) : head.clone().addScaledVector(forward, 3).add(new THREE.Vector3(0, 0.2, 0));
    const tpDir = tpPos.clone().sub(tpTarget);
    const tpDist = tpDir.length();
    tpDir.divideScalar(tpDist);

    const fov = Math.exp(THREE.MathUtils.lerp(Math.log(FOV_ISO), Math.log(this.shot.lookAt ? 58 : FOV_TP), e));
    const isoDist = this.halfHeight / Math.tan(THREE.MathUtils.degToRad(FOV_ISO) / 2);
    const dist = Math.exp(THREE.MathUtils.lerp(Math.log(isoDist), Math.log(tpDist), e));
    // swing around the player along the shorter arc, angle by angle (a straight lerp of the two directions
    // passes near zero when they point apart, which made the camera whip sideways halfway through)
    const isoYaw = Math.atan2(isoDir.x, isoDir.z), isoPitch = Math.asin(isoDir.y);
    const tYaw = Math.atan2(tpDir.x, tpDir.z), tPitch = Math.asin(THREE.MathUtils.clamp(tpDir.y, -1, 1));
    const yawNow = isoYaw + wrap(tYaw - isoYaw) * e, pitchNow = THREE.MathUtils.lerp(isoPitch, tPitch, e);
    const dir = new THREE.Vector3(Math.cos(pitchNow) * Math.sin(yawNow), Math.sin(pitchNow), Math.cos(pitchNow) * Math.cos(yawNow));
    const target = new THREE.Vector3().copy(this.focus).lerp(tpTarget, e);
    const pos = target.clone().addScaledVector(dir, dist);

    this.persp.fov = fov;
    this.persp.near = Math.max(0.1, dist * 0.02);
    this.persp.far = dist + 260;
    this.persp.updateProjectionMatrix();
    this.persp.position.copy(pos);
    this.persp.lookAt(target);
    this.distance = pos.distanceTo(target);
  }

  /** a world direction for "screen up" and "screen right" on the ground plane, for WASD and the touch stick */
  groundBasis(): { up: THREE.Vector3; right: THREE.Vector3 } {
    const fwd = new THREE.Vector3();
    this.active.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 1e-6) fwd.set(-1, 0, -1);
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    return { up: fwd, right };
  }
}
