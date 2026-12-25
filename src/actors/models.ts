// Everyone who isn't the player: townsfolk (no markers or icons: you find people by walking up to them), the Silent
// who wander the streets, the bosses, and the terminal that talks. The people are sculpted models (people.ts) with
// hats, scarves and glasses on top (wear.ts).
import * as THREE from 'three';
import { Actor, type ActorOptions } from './people';
import { kneelTo, toolFor, work } from './poses';
import { WORK, type Work } from './work';
import { FEDORA, cloth, glasses, hat, mesh as put, scarf, solid, type HatKind } from './wear';

const std = (color: number, extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

export interface Look {
  /** a model in src/actors/people */
  model: string;
  /** what's on the head */
  hat?: HatKind;
  hatColor?: string;
  /** a scarf round the neck in this colour */
  scarf?: string;
  glasses?: boolean;
  /** slight stoop for older people */
  stoop?: number;
  /** 1 = as sculpted */
  height?: number;
  /** multiplies the clothes' colours, to tell two people in one model apart */
  tint?: string;
  /** a younger child than the model: how much larger the head is for the body (see people.ts) */
  young?: number;
  /** dark clothes in this colour instead (see people.ts) */
  dye?: string;
  /** a red knitted glove, on this hand only (docs/story-twist.md, 10) */
  glove?: 'L' | 'R';
}

export interface Rig {
  root: THREE.Group;
  /** call every frame; people walk by themselves when `root` moves */
  update(t: number, dt: number): void;
  /** talking with their hands; someone who sits only turns the head `toward` you (radians from straight ahead) */
  talk?(on: boolean, toward?: number): void;
  /** lean back on the wall or pillar behind them, or stand up straight again */
  lean?(on: boolean): void;
  /** carry something in front of them with both hands; null: hands free again */
  carry?(thing: THREE.Object3D | null): void;
  /** take up what they are busy with (a newspaper), or put it away */
  work?(on: boolean): void;
  /** down on one knee to stroke an animal, by the top of its head; null: up again */
  pet?(crown: THREE.Object3D | null): void;
  /** put the glasses on, or take them off */
  glasses?(on: boolean): void;
}

/** ground speed read off how far the root moved, smoothed; jumps (arriving, respawning) don't count */
function pace(root: THREE.Group) {
  const last = new THREE.Vector3(NaN, 0, 0);
  let v = 0;
  return (dt: number) => {
    const d = Math.hypot(root.position.x - last.x, root.position.z - last.z);
    last.copy(root.position);
    const now = Number.isFinite(d) && d < 1 && dt > 0 ? d / dt : 0;
    v += (now - v) * (1 - Math.exp(-dt * 10));
    return v < 0.03 ? 0 : v;
  };
}

function wearGlasses(a: Actor): THREE.Group {
  const g = glasses(), k = a.headScale;
  g.scale.setScalar(k);
  a.wear('Head', g, 0.1 * k, 0.118 * k);
  return g;
}

/** the red glove: a knitted shell over the back of the hand and every finger, and a ribbed cuff */
function wearGlove(a: Actor, side: 'L' | 'R') {
  const red = cloth('#b3202c', 0.95), hand = `${side}_Hand`;
  a.sleeve(hand, `${side}_Finger2`, 0.043, red, 1.05);
  a.sleeve(`${side}_Forearm`, hand, 0.04, red, 0.2, 0.84);
  for (const f of ['1', '2', '3', '4']) {
    a.sleeve(`${side}_Finger${f}`, `${side}_Finger${f}1`, 0.0145, red, 1.1);
    a.sleeve(`${side}_Finger${f}1`, `${side}_Finger${f}2`, 0.0135, red, 1.9);
  }
}

function dress(a: Actor, look: Look) {
  a.whenReady(() => {
    const k = a.headScale;
    if (look.hat && look.hat !== 'none') {
      const h = hat(look.hat, look.hatColor ?? '#2a2622');
      h.scale.setScalar(k * (a.female ? 1.04 : 1));
      a.wear('Head', h, 0.08 * k, a.female ? 0 : 0.012);
      if (look.hat === 'fedora') a.tuckHair(FEDORA, 0.08 * k, a.female ? 0 : 0.012, h.scale.x);
    }
    if (look.glove) wearGlove(a, look.glove);
    if (look.scarf) { const s = scarf(look.scarf); s.scale.setScalar(a.female ? 0.88 : 1); a.wear('Neck', s, 0.01, 0.01); }
  });
}

/** how far someone who sits or leans looks round to you */
const TURN_HEAD = 1.15;
/** hands held this much higher in the lap: a skirt is thicker than trousers, and a child's knees stay up on the chair */
const LAP: Record<string, number> = { halina: 0.06, kuba: 0.05 };
/** someone leaning stands with their heels this far from the wall */
export const LEAN_GAP = 0.32;

/** what somebody is busy with while nobody talks to them: leaning on what is behind them, or painting at an easel in front */
export type Busy = 'lean' | 'paint' | Work;
const isWork = (b?: Busy): b is Work => !!b && b in WORK;

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** back against the wall, hands at rest, and (`foot`) one sole up on the wall; `k` eases in and out */
function leanBack(a: Actor, k: number, foot: boolean) {
  const tall = a.at('Head').y / 1.6, tilt = 0.13 * k;
  a.body.rotation.x = -tilt;
  a.root.updateWorldMatrix(true, true);
  // the soles stay on the floor, the head looks level
  for (const s of ['L', 'R']) a.turn(`${s}_Foot`, Actor.X, tilt);
  a.turn('Neck', Actor.X, tilt * 1.2);
  if (foot) {
    a.bend('R_Thigh', 'R_Calf', 'R_Foot', v(-0.1, 0.42 * tall, -LEAN_GAP + 0.13), v(-0.15, 0.2, 1), k);
    a.turn('R_Foot', Actor.X, 0.5 * k);
  }
  // hands: a man's in his pockets, a woman's folded before her
  for (const s of ['L', 'R'] as const) {
    const out = s === 'L' ? 1 : -1, hip = a.at(`${s}_Thigh`);
    const to = a.female ? v(out * 0.075, hip.y + 0.02 + out * 0.012, hip.z + 0.2) : v(hip.x + out * 0.085, hip.y + 0.03, hip.z + 0.05);
    a.reach(s, to, v(out * 0.8, -0.3, -1), k);
    a.aim(`${s}_Hand`, `${s}_Finger2`, a.female ? v(-out * 0.75, -0.6, 0.25) : v(-out * 0.15, -1, 0.25), k);
    a.grip(s, (a.female ? 0.35 : 0.2) * k);
  }
}

/** a brush in the right hand, a few strokes on the canvas ahead, now and then a pause to look */
function paintOn(a: Actor, brush: THREE.Object3D, t: number, k: number) {
  const c = t % 9, stroke = THREE.MathUtils.smoothstep(c, 0, 0.8) * (1 - THREE.MathUtils.smoothstep(c, 6, 7)), chest = a.at('Spine2');
  const at = v(-0.12 + 0.1 * Math.sin(t * 1.9) + 0.06 * Math.sin(t * 0.7), chest.y - 0.02 + 0.07 * Math.sin(t * 1.3), chest.z + 0.42);
  a.reach('R', a.at('R_Hand').lerp(at, 0.35 + 0.65 * stroke), v(-0.7, -1, 0), k);
  a.grip('R', 0.6 * k);
  brush.position.copy(a.at('R_Hand')).lerp(a.at('R_Finger2'), 0.9);
  brush.quaternion.setFromUnitVectors(v(0, 0, 1), v(0.15, 0.25, 1).normalize());
  brush.visible = a.ready;
}

/** a townsperson; with `seat` (its height in metres) they sit */
export function person(look: Look, seat = 0, busy?: Busy): Rig {
  const a = new Actor(look.model, { height: look.height, stoop: look.stoop, tint: look.tint, dye: look.dye, young: look.young });
  dress(a, look);
  const speed = pace(a.root);
  let brush: THREE.Group | null = null;
  if (busy === 'paint') {
    brush = new THREE.Group();
    const handle = put(new THREE.CylinderGeometry(0.004, 0.006, 0.2, 8), solid(0x8a5a2a, 0.6), 0, 0, 0.03), hair = put(new THREE.ConeGeometry(0.008, 0.03, 8), solid(0x8a2a2a, 0.9), 0, 0, 0.145);
    handle.rotation.x = hair.rotation.x = Math.PI / 2;
    brush.add(handle, hair);
    brush.visible = false;
    a.root.add(brush);
  }
  // a newspaper, knitting, a broom…: in their hands unless they talk or put it away
  const job = isWork(busy) ? busy : null, tool = job ? toolFor(job, a.female) : null, phase = Math.random() * 30;
  if (tool) a.root.add(tool);
  let working = true, jobK = 1;
  const doJob = (t: number, dt: number, still: boolean) => {
    if (!job || !tool) return;
    jobK = THREE.MathUtils.clamp(jobK + (working && still && !talking ? dt : -dt) * 2, 0, 1);
    work(a, job, tool, t + phase, THREE.MathUtils.smoothstep(jobK, 0, 1), !!seat);
  };
  let crown: THREE.Object3D | null = null, petK = 0, petT = 0;
  const petAt = v(0.05, 0.5, 0.55);
  let load: THREE.Object3D | null = null, loadK = 0;
  let leaning = busy === 'lean', leanK = leaning ? 1 : 0, workK = 1;
  // the old keep both feet on the ground
  const foot = !look.stoop && Math.random() < 0.6;
  /** look round at whoever is speaking, without getting up */
  const lookRound = (dt: number) => {
    turned += ((talking ? toward : 0) - turned) * (1 - Math.exp(-dt * 4));
    a.turn('Spine2', Actor.Y, turned * 0.25);
    a.turn('Neck', Actor.Y, turned * 0.35);
    a.turn('Head', Actor.Y, turned * 0.4);
  };
  let talking = false, toward = 0, turned = 0, specs: THREE.Group | null = null, wanted = !!look.glasses;
  const rig: Rig = {
    root: a.root,
    update(t, dt) {
      const pace = speed(dt);
      if (seat) {
        a.update(dt, 0, 'sit');
        a.root.updateWorldMatrix(true, false);
        a.settle(seat);
        if (LAP[look.model]) for (const s of ['L', 'R'] as const) a.reach(s, a.at(`${s}_Hand`).add(v(0, LAP[look.model], 0.02)), v(s === 'L' ? 1 : -1, -0.6, -0.4), a.weight('sit'));
        if (a.ready) doJob(t, dt, true);
        lookRound(dt);
        return;
      }
      leanK = THREE.MathUtils.clamp(leanK + (leaning ? dt : -dt) * 1.6, 0, 1);
      a.update(dt, pace, talking && pace < 0.1 && !leanK ? 'talk' : 'none');
      if (!a.ready) return;
      a.root.updateWorldMatrix(true, false);
      if (leanK) { leanBack(a, THREE.MathUtils.smoothstep(leanK, 0, 1), foot); lookRound(dt); } else a.body.rotation.x = 0;
      loadK = THREE.MathUtils.clamp(loadK + (load ? dt : -dt) * 3, 0, 1);
      if (loadK) {
        const chest = a.at('Spine2'), k = THREE.MathUtils.smoothstep(loadK, 0, 1);
        for (const s of ['L', 'R'] as const) { const x = s === 'L' ? 1 : -1; a.reach(s, v(x * 0.15, chest.y - 0.2, chest.z + 0.3), v(x * 0.6, -1, -0.3), k); a.grip(s, 0.4 * k); }
        load?.position.copy(a.at('L_Finger2')).lerp(a.at('R_Finger2'), 0.5).add(v(0, 0.02, 0.03));
      }
      doJob(t, dt, pace < 0.1);
      petK = THREE.MathUtils.clamp(petK + (crown ? dt : -dt) * 1.7, 0, 1);
      if (petK) {
        petT += dt;
        if (crown) petAt.lerp(a.root.worldToLocal(crown.getWorldPosition(v(0, 0, 0))), petT < 0.1 ? 1 : 1 - Math.exp(-dt * 10));
        kneelTo(a, petAt, petK, petT, true);
      } else petT = 0;
      if (brush) {
        workK = THREE.MathUtils.clamp(workK + (talking ? -dt : dt) * 1.8, 0, 1);
        paintOn(a, brush, t, THREE.MathUtils.smoothstep(workK, 0, 1));
      }
    },
    lean(on) { leaning = on; },
    work(on) { working = on; },
    pet(at) { crown = at; },
    talk(on, to = 0) { talking = on; toward = THREE.MathUtils.clamp(to, -TURN_HEAD, TURN_HEAD); },
    carry(thing) {
      if (load && load !== thing && load.parent === a.root) load.removeFromParent();
      load = thing;
      if (thing) { thing.rotation.set(0, Math.PI, 0); a.root.add(thing); }
    },
    glasses(on) {
      wanted = on;
      a.whenReady(() => { if (wanted) specs ??= wearGlasses(a); if (specs) specs.visible = wanted; });
    },
  };
  if (wanted) rig.glasses!(true);
  return rig;
}

export interface EnemyRig extends Rig {
  /** 0..1: how charged the attack is (the telegraph glow) */
  charge(k: number): void;
  /** brief white flash when hit */
  flash(k: number): void;
  /** fall apart / switch off */
  die(k: number): void;
  /** optional: talked down, not beaten: the rig goes quiet but stays */
  calm?(): void;
}

export const SILENT_TINT = '#34343c';
/** what one of the Silent has for a face: two red lights under a black hat */
export function silentHead(a: Actor, glow: THREE.Material): THREE.Object3D[] {
  const eyes = redEyes(glow), h = hat('fedora', '#0c0b10', '#0c0b10');
  a.wear('Head', eyes, 0.1, 0.108);
  a.wear('Head', h, 0.078, 0.008);
  a.tuckHair(FEDORA, 0.078, 0.008);
  return [eyes, h];
}
function redEyes(glow: THREE.Material) {
  const eyes = new THREE.Group();
  for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.013, 14, 10), glow); e.position.x = s * 0.032; eyes.add(e); }
  return eyes;
}

/** one of the Silent: a long black coat and a hat, no face to speak of but two red lights; `station` dresses him as the
 *  old station's duty officer, gone wrong (the boss): a uniform, a peaked cap and a baton */
export function guard(scale = 1, station = false): EnemyRig {
  const opt: ActorOptions = { height: scale, ownMaterials: true, tint: station ? '#6a6f86' : SILENT_TINT };
  const a = new Actor(station ? 'officer' : 'traveler', opt);
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a40).multiplyScalar(2) });
  const baton = new THREE.Group();
  if (!station) silentHead(a, glow);
  else {
    a.wear('Head', redEyes(glow), 0.1, 0.108);
    baton.add(put(new THREE.CylinderGeometry(0.017, 0.02, 0.62, 16), solid(0x111116, 0.3, 0.6), 0, -0.26, 0), put(new THREE.SphereGeometry(0.03, 16, 12), glow, 0, -0.58, 0));
    baton.visible = false;
    a.body.add(baton);
    a.whenReady(() => { baton.visible = true; });
  }
  const speed = pace(a.root);
  const UPPER = new THREE.Vector3(-0.6, 0.75, 0.05), FORE = new THREE.Vector3(0.05, 0.95, -0.35), REST = new THREE.Vector3(-0.1, -0.85, 0.5), RAISED = new THREE.Vector3(0.1, 0.5, -0.85);
  const DOWN = new THREE.Vector3(0, -1, 0), dir = new THREE.Vector3();
  let flashK = 0, chargeK = 0, deadK = 0, calm = false;
  const light = (k: number) => glow.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 + k * 4);
  return {
    root: a.root,
    update(t, dt) {
      const v = speed(dt);
      a.root.updateWorldMatrix(true, false);
      a.update(dt, deadK > 0 ? 0 : v);
      // (when one of the Silent only stares, chargeK is a faint glow in the eyes, not a raised arm)
      if (a.ready && !station) {
        const k = Math.max(0, chargeK - 0.3) * 1.4 * (1 - deadK);
        a.aim('R_UpperArm', 'R_Forearm', UPPER, k);
        a.aim('R_Forearm', 'R_Hand', FORE, k);
      }
      if (station && a.ready) {
        const k = Math.min(1, chargeK * 1.4) * (1 - deadK);
        a.turn('Spine1', Actor.Y, -0.4 * k);
        a.aim('R_UpperArm', 'R_Forearm', UPPER, k);
        a.aim('R_Forearm', 'R_Hand', FORE, k);
        a.grip('R', 0.75);
        baton.position.copy(a.at('R_Hand')).lerp(a.at('R_Finger2'), 0.85).divideScalar(scale);
        baton.quaternion.setFromUnitVectors(DOWN, dir.copy(REST).lerp(RAISED, k).normalize());
        // his eyes stutter, like a broken signal
        if (deadK === 0 && !calm) { if (Math.sin(t * 13) > 0.93) glow.color.setRGB(0.1, 0.02, 0.03); else light(chargeK); }
      }
      if (deadK > 0) { a.turn('Spine1', new THREE.Vector3(1, 0, 0), 0.4 * deadK); a.turn('Neck', new THREE.Vector3(1, 0, 0), 0.5 * deadK); }
      for (const m of a.materials) m.emissive.setRGB(flashK, flashK, flashK);
    },
    charge(k) { chargeK = k; if (!calm) light(k); },
    flash(k) { flashK = k; },
    calm() { calm = true; glow.color.setRGB(1, 0.7, 0.35).multiplyScalar(0.8); },
    die(k) {
      deadK = k;
      a.body.rotation.x = -k * k * 1.5; a.body.position.y = k * 0.12;
      light(0).multiplyScalar(1 - k * 0.95);
    },
  };
}

/** the Voice on the roof, the last boss: a tall hooded shape that hovers, a red ring for a face, glyph rings
 *  turning around it and two long arms of light */
export function herald(): EnemyRig {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const cloth = std(0x15131c, { roughness: 0.95, side: THREE.DoubleSide });
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a40).multiplyScalar(2) });
  const pale = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff6070), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const robe = mesh(new THREE.ConeGeometry(0.95, 3.0, 40, 6, true), cloth, 0, 1.5, 0);
  const chest = mesh(new THREE.CylinderGeometry(0.36, 0.55, 0.9, 36), cloth, 0, 2.7, 0);
  const hood = mesh(new THREE.SphereGeometry(0.42, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.62), cloth, 0, 0.05, -0.04);
  const void_ = mesh(new THREE.CircleGeometry(0.27, 40), new THREE.MeshBasicMaterial({ color: 0x050308 }), 0, -0.02, 0.33);
  const face = mesh(new THREE.TorusGeometry(0.17, 0.03, 12, 48), red, 0, -0.02, 0.35);
  const eye = mesh(new THREE.SphereGeometry(0.06, 20, 14), red, 0, -0.02, 0.36);
  head.position.y = 3.35;
  head.add(hood, void_, face, eye);
  const arms = [-1, 1].map(sx => {
    const a = new THREE.Group();
    a.position.set(sx * 0.5, 3.0, 0);
    a.add(mesh(new THREE.BoxGeometry(0.06, 1.7, 0.06), red, 0, -0.85, 0.1));
    a.rotation.z = sx * 0.35;
    body.add(a);
    return a;
  });
  const rings = [0, 1, 2].map(i => { const r = mesh(new THREE.TorusGeometry(1.1 + i * 0.35, 0.02, 8, 96), pale, 0, 1.4 + i * 0.7, 0); r.rotation.x = Math.PI / 2 + (i - 1) * 0.3; body.add(r); return r; });
  body.add(robe, chest, head);
  root.add(body);
  let flashK = 0, chargeK = 0, deadK = 0;
  return {
    root,
    update(t) {
      if (deadK === 0) body.position.y = 0.35 + Math.sin(t * 1.3) * 0.12;
      rings.forEach((r, i) => { r.rotation.z = t * (0.4 + i * 0.25) * (i % 2 ? -1 : 1); });
      eye.scale.setScalar(1 + chargeK * 1.6 + (Math.sin(t * 11) > 0.95 ? 0.6 : 0));
      cloth.emissive.setRGB(flashK, flashK * 0.9, flashK * 0.9);
    },
    charge(k) { chargeK = k; arms.forEach((a, i) => { a.rotation.x = -1.9 * k; a.rotation.z = (i ? 1 : -1) * (0.35 - 0.25 * k); }); red.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 + k * 4); },
    flash(k) { flashK = k; },
    calm() {
      // talked down: the red goes warm, the rings dim, the arms of light hang loose
      red.color.setRGB(1, 0.7, 0.35).multiplyScalar(1.2);
      pale.color.setRGB(1, 0.75, 0.45); pale.opacity = 0.18;
      arms.forEach((a, i) => { a.rotation.x = 0; a.rotation.z = (i ? 1 : -1) * 0.08; });
    },
    die(k) {
      deadK = k;
      body.position.y = 0.35 * (1 - k);
      body.scale.set(1, 1 - k * 0.85, 1);
      red.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 * (1 - k) + 0.05);
      pale.opacity = 0.55 * (1 - k);
      // when it falls quiet the light that is left turns warm, like the lamps in the windows below
      if (k > 0.9) red.color.setRGB(1, 0.7, 0.35).multiplyScalar(0.8);
    },
  };
}

/** a terminal on a post (the bridge's): you talk to it like a person, its screen is its face */
export function terminal(): Rig {
  const root = new THREE.Group(), body = new THREE.Group(), head = new THREE.Group();
  const metal = std(0x2a2d36, { metalness: 0.6, roughness: 0.4 });
  body.add(mesh(new THREE.BoxGeometry(0.22, 1.1, 0.22), metal, 0, 0.55, 0));
  head.position.y = 1.35;
  head.add(mesh(new THREE.BoxGeometry(0.62, 0.5, 0.2), metal, 0, 0, 0));
  const screenMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xb0372c).multiplyScalar(1.6) });
  const screen = mesh(new THREE.PlaneGeometry(0.5, 0.36), screenMat, 0, 0, 0.101);
  head.add(screen);
  body.add(head);
  root.add(body);
  return {
    root,
    // a slow pulse, and a scan line now and then
    update(t) { screenMat.color.setRGB(0.69, 0.22, 0.17).multiplyScalar(1.3 + 0.4 * Math.sin(t * 2) + (Math.sin(t * 7.3) > 0.97 ? 1.2 : 0)); },
  };
}
