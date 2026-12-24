// Poses laid over the clips, shared by the traveler and the people of the city: kneeling to stroke an animal, and what somebody
// is busy with (a newspaper, knitting, a broom, a telephone, a plate of food). All points are in the figure's own space:
// x to their left, z ahead.
import * as THREE from 'three';
import { Actor } from './people';
import { cloth, mesh, solid } from './wear';
import type { Work } from './work';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SIDE = V(1, 0, 0), UP = V(0, 1, 0);
const ease = (x: number) => { const k = THREE.MathUtils.clamp(x, 0, 1); return k * k * (3 - 2 * k); };

/** down on one knee (`k` 0..1), the left hand going over the head at `at` and back again; `rest`: the right forearm lies on the knee */
export function kneelTo(a: Actor, at: THREE.Vector3, k: number, t: number, rest: boolean) {
  const e = ease(k), hand = ease(k * 2 - 1), low = THREE.MathUtils.clamp((0.75 - at.y) / 0.4, 0, 1);
  // the left knee goes to the ground, the right foot stays flat ahead
  const feet = { L: a.at('L_Foot'), R: a.at('R_Foot') };
  a.shift(0, -0.43 * e, -0.04 * e);
  a.turn('Spine', SIDE, (0.12 + 0.16 * low) * e);
  a.turn('Spine1', SIDE, (0.12 + 0.18 * low) * e);
  a.bend('R_Thigh', 'R_Calf', 'R_Foot', feet.R.lerp(V(-0.12, feet.R.y, 0.26), e), V(-0.15, 0.3, 1), e);
  a.bend('L_Thigh', 'L_Calf', 'L_Foot', feet.L.lerp(V(0.1, 0.13, -0.4), e), V(0.1, -0.6, 1), e);
  a.aim('R_Foot', 'R_Toe0', V(-0.15, -0.45, 1), e);
  a.aim('L_Foot', 'L_Toe0', V(0, -1, 0.35), e);
  a.turn('Neck', SIDE, 0.18 * e);
  // the palm lies on the head, slides back over it and comes round again
  const s = t * 3.4, to = at.clone().add(V(0.015, 0.045 + Math.max(0, -Math.cos(s)) * 0.035, -0.09 + Math.sin(s) * 0.05));
  a.reach('L', to, V(0.8, -0.4, -0.3), hand);
  a.aim('L_Hand', 'L_Finger2', V(-0.1, -0.3, 1), hand);
  if (rest) a.reach('R', a.at('R_Calf').add(V(0, 0.09, -0.02)), V(-1, -0.3, -0.2), e);
}

let print: THREE.Texture | null = null;
/** a page of a newspaper: a headline, columns of grey lines; nothing one could read */
function newsprint() {
  if (print) return print;
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = 256; c.height = 320;
  x.fillStyle = '#b8b2a2'; x.fillRect(0, 0, 256, 320);
  x.fillStyle = '#2c2a28'; x.fillRect(18, 18, 220, 26);
  x.fillStyle = '#77736a'; x.fillRect(130, 62, 108, 84);
  x.fillStyle = '#6b675e';
  for (let col = 0; col < 2; col++) for (let y = 62; y < 300; y += 9) if (!(col && y < 154)) x.fillRect(18 + col * 112, y, 92 + ((y * 7) % 14), 4);
  print = new THREE.CanvasTexture(c);
  print.colorSpace = THREE.SRGBColorSpace;
  return print;
}

/** the thing in their hands; it is added to the figure's root and moved by `work` */
export function toolFor(kind: Work, female: boolean): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'read' && female) {
    // a book, open
    for (const s of [-1, 1]) {
      const page = mesh(new THREE.BoxGeometry(0.125, 0.17, 0.012), solid(0xb8b2a2, 0.9), s * 0.06, 0, 0), cover = mesh(new THREE.BoxGeometry(0.13, 0.18, 0.006), solid(0x4a2a2e, 0.7), s * 0.062, 0, 0.011);
      const half = new THREE.Group(); half.add(page, cover); half.rotation.y = s * 0.28; g.add(half);
    }
  } else if (kind === 'read') {
    const paper = new THREE.MeshStandardMaterial({ map: newsprint(), roughness: 0.95, side: THREE.DoubleSide });
    for (const s of [-1, 1]) { const half = new THREE.Group(), page = mesh(new THREE.PlaneGeometry(0.27, 0.36), paper, s * 0.135, 0, 0); half.add(page); half.rotation.y = s * 0.32; g.add(half); }
  } else if (kind === 'knit') {
    const wool = cloth('#8a93a0', 0.95, true), piece = mesh(new THREE.BoxGeometry(0.17, 0.2, 0.012), wool, 0, -0.11, 0.01);
    piece.rotation.x = 0.35;
    g.add(piece);
    for (const s of [-1, 1]) { const n = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.26, 6), solid(0xb0b2b8, 0.3, 0.7), s * 0.03, 0.02, 0.02); n.rotation.z = s * 1.05; n.name = 'needle'; g.add(n); }
  } else if (kind === 'sweep') {
    // along -y from the upper hand
    const stick = mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.25, 8), solid(0x7a5a34, 0.7), 0, -0.5, 0), head = mesh(new THREE.BoxGeometry(0.3, 0.05, 0.06), solid(0x4a3524, 0.8), 0, -1.13, 0), hair = mesh(new THREE.BoxGeometry(0.29, 0.1, 0.05), solid(0x6a5538, 1), 0, -1.2, 0);
    g.add(stick, head, hair);
  } else if (kind === 'ears') {
    // both hands are the tool
  } else if (kind === 'phone') {
    const black = solid(0x17171a, 0.35), bar = mesh(new THREE.CapsuleGeometry(0.014, 0.13, 4, 10), black);
    g.add(bar);
    for (const y of [-0.08, 0.08]) { const cup = mesh(new THREE.CylinderGeometry(0.026, 0.022, 0.03, 14), black, 0, y, 0.014); cup.rotation.x = Math.PI / 2; g.add(cup); }
  } else g.add(mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.17, 8), solid(0xa8aab0, 0.35)));
  g.visible = false;
  return g;
}

/** at it, by weight `k`; when `k` falls (somebody talks to them) the hands sink and the head comes up */
export function work(a: Actor, kind: Work, tool: THREE.Object3D, t: number, k: number, seated: boolean) {
  tool.visible = a.ready && k > 0.05;
  if (!a.ready || k <= 0) return;
  const chest = a.at('Spine2'), hands = (y: number, z: number, x: number, w = k) => { for (const s of ['L', 'R'] as const) { const o = s === 'L' ? 1 : -1; a.reach(s, V(o * x, chest.y + y, chest.z + z), V(o * 0.8, -1, -0.3), w); a.grip(s, 0.55 * k); } };
  if (kind === 'read') {
    const wide = a.female ? 0.12 : 0.2, drop = seated ? -0.12 : -0.1;
    a.turn('Neck', SIDE, 0.2 * k);
    // the eyes go down the page and up again, and now and then a page is turned
    a.turn('Head', SIDE, (0.12 + 0.05 * Math.sin(t * 0.5)) * k);
    const turn = Math.max(0, Math.sin(t * 0.37) - 0.985) * 60;
    hands(drop + turn * 0.03, 0.27, wide - turn * 0.06);
    tool.position.copy(a.at('L_Finger2')).lerp(a.at('R_Finger2'), 0.5).add(V(0, 0.05, 0.015));
    tool.rotation.set(-0.5, 0, 0);
  } else if (kind === 'knit') {
    a.turn('Neck', SIDE, 0.32 * k);
    const c = Math.sin(t * 5.2);
    for (const s of ['L', 'R'] as const) { const o = s === 'L' ? 1 : -1; a.reach(s, V(o * (0.085 + 0.012 * c * o), chest.y - 0.2 + 0.014 * c * o, chest.z + 0.27), V(o, -0.7, -0.3), k); a.grip(s, 0.7 * k); }
    tool.position.copy(a.at('L_Finger2')).lerp(a.at('R_Finger2'), 0.5);
    tool.children.forEach((n, i) => { if (n.name === 'needle') n.rotation.x = 0.12 * Math.sin(t * 5.2 + i); });
  } else if (kind === 'sweep') {
    // long strokes across, and a pause to look at the floor
    const c = t % 11, go = THREE.MathUtils.smoothstep(c, 0, 1) * (1 - THREE.MathUtils.smoothstep(c, 8, 9)), sway = Math.sin(t * 2.3) * go;
    a.turn('Spine', SIDE, 0.12 * k);
    a.turn('Spine1', UP, sway * 0.16 * k);
    a.turn('Neck', SIDE, 0.22 * k);
    const top = V(-0.1, chest.y - 0.06, chest.z + 0.24), low = V(0.05 + sway * 0.13, chest.y - 0.38, chest.z + 0.33);
    a.reach('R', top, V(-1, -0.4, -0.2), k); a.reach('L', low, V(1, -0.5, -0.2), k);
    a.grip('R', 0.9 * k); a.grip('L', 0.9 * k);
    const from = a.at('R_Hand').lerp(a.at('R_Finger2'), 0.8), to = a.at('L_Hand').lerp(a.at('L_Finger2'), 0.8);
    tool.position.copy(from);
    tool.quaternion.setFromUnitVectors(V(0, -1, 0), to.sub(from).normalize());
    // the brush stays on the floor whatever the height of the hands
    const reach = from.y / Math.max(0.3, V(0, 1, 0).applyQuaternion(tool.quaternion).y);
    tool.scale.setScalar(THREE.MathUtils.clamp(reach / 1.25, 0.7, 1.3));
  } else if (kind === 'ears') {
    // palms pressed over the ears, shoulders up, the head shaken now and then
    a.turn('Neck', SIDE, 0.16 * k);
    a.turn('Head', UP, (Math.sin(t * 0.6) > 0.75 ? Math.sin(t * 7) * 0.12 : 0) * k);
    const head = a.at('Head');
    for (const s of ['L', 'R'] as const) {
      const o = s === 'L' ? 1 : -1;
      a.reach(s, head.clone().add(V(o * 0.13, -0.03, 0.02)), V(o, -0.5, 0.35), k);
      a.aim(`${s}_Hand`, `${s}_Finger2`, V(-o * 0.12, 1, -0.25), k);
    }
  } else if (kind === 'phone') {
    const ear = a.at('Head').add(V(-0.105, 0.03, 0.035));
    a.reach('R', ear.clone().add(V(-0.035, -0.09, 0.02)), V(-0.8, -1, 0.25), k);
    a.aim('R_Hand', 'R_Finger2', V(0.12, 1, 0), k);
    a.grip('R', 0.6 * k);
    a.turn('Head', V(0, 0, 1), -0.06 * k);
    tool.position.copy(ear);
    tool.rotation.set(0.25, 1.35, 0);
  } else {
    // a bite every three seconds, as the traveler eats
    const c = t % 3.4, up = ease(c < 1.1 ? (c - 0.5) / 0.6 : 1 - (c - 1.7) / 0.7), head = a.at('Head');
    a.turn('Neck', SIDE, 0.26 * k * (1 - up * 0.6));
    const mouth = head.clone().add(V(0, 0.02, 0.12)), plate = V(0, 0.79, 0.52);
    a.reach('L', V(0.2, 0.8, 0.36), V(0.8, -0.8, -0.2), k);
    a.reach('R', V(-0.12, 0.9, 0.36).lerp(mouth.clone().add(V(-0.1, -0.1, 0.16)), up), V(-0.8, -0.8, 0), k);
    a.grip('R', 0.7 * k);
    const hand = a.at('R_Finger11').lerp(a.at('R_Finger21'), 0.5), dir = plate.lerp(mouth, up).sub(hand).normalize();
    tool.position.copy(hand).addScaledVector(dir, 0.05);
    tool.quaternion.setFromUnitVectors(UP, dir);
  }
}
