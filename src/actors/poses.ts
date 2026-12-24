// Poses laid over the clips, shared by the traveler and the people of the city: kneeling to stroke an animal, and what somebody
// is busy with (a newspaper, a manuscript, knitting, a broom, a telephone, a plate of food). All points are in the figure's own space:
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

let script: THREE.Texture | null = null;
/** a page written by hand: lines of ink, one crossed out, the lower half still empty */
function handwriting() {
  if (script) return script;
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  c.width = 256; c.height = 340;
  x.fillStyle = '#d2cab4'; x.fillRect(0, 0, 256, 340);
  x.strokeStyle = '#26304e'; x.lineWidth = 2;
  for (let row = 0; row < 7; row++) {
    const y = 34 + row * 20, end = row % 4 === 3 ? 150 : 232;
    x.beginPath();
    // words: a wavy line with gaps
    for (let px = 24, word = 0; px < end; word++) {
      const w = 16 + ((row * 13 + word * 29) % 30);
      x.moveTo(px, y);
      for (let i = 0; i <= w && px + i < end; i += 2) x.lineTo(px + i, y + Math.sin(i * 1.3 + word) * 3.5 - ((i + word) % 9 === 0 ? 5 : 0));
      px += w + 8;
    }
    x.stroke();
    if (row % 5 === 2) x.strokeRect(70, y - 1, 70, 1);
  }
  script = new THREE.CanvasTexture(c);
  script.colorSpace = THREE.SRGBColorSpace;
  return script;
}

/** the manuscript on the table, in the figure's own space: the middle of the page he writes on */
const PAGE = V(-0.08, 0.757, 0.51);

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
  } else if (kind === 'write') {
    // it stays on the table: the page he is at, the finished ones beside it, and the pen (moved by `work`)
    const inked = new THREE.MeshStandardMaterial({ map: handwriting(), roughness: 0.95 }), plain = solid(0xc4bca6, 0.95);
    const sheet = (x: number, y: number, z: number, turn: number, thick: number) => {
      const m = mesh(new THREE.BoxGeometry(0.21, thick, 0.29), plain, x, y, z);
      m.material = [plain, plain, inked, plain, plain, plain];
      // (the top of the page is away from him)
      m.rotation.y = Math.PI + turn;
      g.add(m);
    };
    sheet(PAGE.x, PAGE.y - 0.004, PAGE.z, 0.12, 0.006);
    sheet(0.36, PAGE.y + 0.008, 0.54, -0.1, 0.03);
    sheet(0.355, PAGE.y + 0.025, 0.545, 0.06, 0.004);
    const pen = new THREE.Group();
    // along +y from its nib
    pen.add(mesh(new THREE.CylinderGeometry(0.0055, 0.0045, 0.12, 10), solid(0x16161c, 0.3), 0, 0.078, 0), mesh(new THREE.ConeGeometry(0.0045, 0.02, 10).rotateX(Math.PI), solid(0xc8a050, 0.3, 0.8), 0, 0.01, 0));
    pen.name = 'pen';
    g.add(pen);
  } else if (kind === 'knit') {
    const wool = cloth('#8a93a0', 0.95, true), piece = mesh(new THREE.BoxGeometry(0.17, 0.2, 0.012), wool, 0, -0.11, 0.01);
    piece.rotation.x = 0.35;
    g.add(piece);
    for (const s of [-1, 1]) { const n = mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.26, 6), solid(0xb0b2b8, 0.3, 0.7), s * 0.03, 0.02, 0.02); n.rotation.z = s * 1.05; n.name = 'needle'; g.add(n); }
  } else if (kind === 'sweep') {
    // along -y from the upper hand
    const stick = mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.25, 8), solid(0x7a5a34, 0.7), 0, -0.5, 0), head = mesh(new THREE.BoxGeometry(0.3, 0.05, 0.06), solid(0x4a3524, 0.8), 0, -1.13, 0), hair = mesh(new THREE.BoxGeometry(0.29, 0.1, 0.05), solid(0x6a5538, 1), 0, -1.2, 0);
    g.add(stick, head, hair);
  } else if (kind === 'pocket') {
    // the end of a watch chain, hanging down from his fingers with nothing on it
    const steel = solid(0xb9bcc4, 0.3, 0.8), ring = new THREE.TorusGeometry(0.0055, 0.0014, 6, 12);
    for (let i = 0; i < 13; i++) { const l = mesh(ring, steel, 0, -0.008 * i, 0); l.rotation.y = i % 2 ? Math.PI / 2 : 0; g.add(l); }
    g.add(mesh(new THREE.TorusGeometry(0.011, 0.002, 8, 18), steel, 0, -0.115, 0));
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

/** line after line across the page, then a while with the pen in the air and his eyes off the paper; the other hand keeps the page still */
function write(a: Actor, tool: THREE.Object3D, t: number, k: number) {
  const LINE = 3.6, ROWS = 4, c = t % (LINE * ROWS + 4), think = THREE.MathUtils.smoothstep(c, LINE * ROWS, LINE * ROWS + 0.7) * (1 - THREE.MathUtils.smoothstep(c, LINE * ROWS + 3.2, LINE * ROWS + 4));
  // (his right is -x: he writes from his left to his right, toward -x, and quickly goes back for the next line)
  const row = Math.min(ROWS - 1, Math.floor(c / LINE)), p = c >= LINE * ROWS ? 1 : (c % LINE) / LINE, along = p < 0.88 ? p / 0.88 : 1 - ease((p - 0.88) / 0.12), up = Math.max(think * 0.05, p > 0.88 && p < 1 ? 0.012 : 0);
  const ink = p < 0.88 ? 1 - think : 0;
  const nib = V(PAGE.x + 0.075 - 0.15 * along, PAGE.y + 0.001 + up + Math.max(0, Math.sin(t * 17)) * 0.003 * ink, PAGE.z - 0.01 - 0.02 * row + Math.sin(t * 23) * 0.004 * ink);
  a.turn('Spine1', SIDE, 0.14 * k);
  a.turn('Neck', SIDE, (0.3 - 0.26 * think) * k);
  a.turn('Head', SIDE, (0.14 - 0.16 * think) * k);
  a.turn('Head', UP, (0.22 * think - 0.06 * (1 - think)) * k);
  a.reach('R', nib.clone().add(V(-0.05, 0.075, -0.1)), V(-1, -0.5, -0.3), k);
  a.aim('R_Hand', 'R_Finger2', V(0.3, -0.45, 1), k);
  a.grip('R', 0.6 * k);
  a.reach('L', V(PAGE.x + 0.21, PAGE.y + 0.045, PAGE.z - 0.05), V(1, -0.5, -0.3), k);
  a.aim('L_Hand', 'L_Finger2', V(-0.45, -0.12, 1), k);
  // in his fingers while he works; laid across the page when somebody talks to him
  const pen = tool.getObjectByName('pen')!, held = ease(k * 2 - 1), lean = a.at('R_Finger11').lerp(a.at('R_Finger2'), 0.5).sub(nib).normalize();
  pen.position.copy(V(PAGE.x - 0.02, PAGE.y + 0.006, PAGE.z - 0.05)).lerp(nib, held);
  pen.quaternion.setFromUnitVectors(UP, V(-0.9, 0, 0.45).normalize().lerp(lean, held).normalize());
}

/** at it, by weight `k`; when `k` falls (somebody talks to them) the hands sink and the head comes up */
export function work(a: Actor, kind: Work, tool: THREE.Object3D, t: number, k: number, seated: boolean) {
  // (what lies on a table stays there)
  tool.visible = a.ready && (k > 0.05 || kind === 'write');
  if (kind === 'write' && a.ready) write(a, tool, t, k);
  if (!a.ready || k <= 0) return;
  const chest = a.at('Spine2'), hands = (y: number, z: number, x: number, w = k) => { for (const s of ['L', 'R'] as const) { const o = s === 'L' ? 1 : -1; a.reach(s, V(o * x, chest.y + y, chest.z + z), V(o * 0.8, -1, -0.3), w); a.grip(s, 0.55 * k); } };
  if (kind === 'write') return;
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
  } else if (kind === 'pocket') {
    // the hand goes into the waistcoat pocket, brings out the chain, he looks at it a while and puts it back
    const c = t % 8, up = ease((c - 1.2) / 0.9) * (1 - ease((c - 5.2) / 0.9)), into = ease(c / 0.8) * (1 - ease((c - 6.6) / 0.9));
    const pocket = V(-0.09, chest.y - 0.24, chest.z + 0.15), shown = V(-0.05, chest.y - 0.1, chest.z + 0.3);
    a.turn('Neck', SIDE, 0.3 * up * k);
    a.turn('Head', SIDE, 0.12 * up * k);
    a.turn('Head', UP, Math.sin(t * 5) * 0.07 * up * ease((c - 3.6) / 0.4) * k);
    a.reach('R', pocket.lerp(shown, up), V(-1, -0.7, -0.2), into * k);
    a.grip('R', 0.6 * into * k);
    tool.visible = tool.visible && up > 0.25;
    tool.position.copy(a.at('R_Finger11')).lerp(a.at('R_Finger1'), 0.2);
    tool.rotation.set(Math.sin(t * 2.1) * 0.12, 0, Math.sin(t * 1.7) * 0.1);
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
