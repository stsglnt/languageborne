// What stands on the far bank: a guard the height of a tower, a silhouette in the fog with one red line of a visor.
// It is the monitor beside his bed. Its light beats faintly at the pace of a heart, a little clearer on every map, and
// in the endings (game/vigil.ts) the body goes and the same red line turns out to be the trace on a small screen.
// Drawn without fog, so it shows through it.
import * as THREE from 'three';

/** seconds from one heartbeat to the next (about 72 a minute): the light, the mast and the beep all keep it */
export const BEAT = 0.83;
const bump = (ph: number, at: number, w: number) => Math.exp(-(((ph - at) / w) ** 2));

/** lub-dub, 0 to about 1: a sharp beat, a smaller one, then rest */
export function heartbeat(t: number): number {
  const ph = (t / BEAT) % 1;
  return bump(ph, 0.08, 0.05) + 0.5 * bump(ph, 0.28, 0.05);
}

/** one beat of a heart trace, `ph` in beats; the tall spike is where the beat begins (ph = 0) */
export function ecg(ph: number): number {
  const p = (((ph + 0.4) % 1) + 1) % 1;
  return 0.12 * bump(p, 0.2, 0.035) - 0.14 * bump(p, 0.365, 0.014) + bump(p, 0.4, 0.016) - 0.28 * bump(p, 0.44, 0.016) + 0.22 * bump(p, 0.68, 0.055);
}

const POINTS = 360;

/** a glowing line one unit wide, facing +z: flat it is the visor, with a pulse in it the trace on the monitor */
export class Trace {
  readonly mesh: THREE.Mesh;
  readonly mat = new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide });
  private pos = new THREE.BufferAttribute(new Float32Array(POINTS * 6), 3);

  constructor() {
    const g = new THREE.BufferGeometry(), index: number[] = [];
    for (let i = 0; i < POINTS - 1; i++) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', this.pos);
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.draw(0.15);
    this.light(1.4);
  }

  /** `beats`: how many have passed; the newest is at the right edge */
  draw(thick: number, height = 0, beats = 0) {
    const x = (i: number) => i / (POINTS - 1) - 0.5;
    const y = (i: number) => (height ? height * ecg(beats - (0.5 - x(i)) * 2.6) : 0);
    for (let i = 0; i < POINTS; i++) {
      // as thick along the steep strokes as along the flat ones
      const a = Math.max(0, i - 1), b = Math.min(POINTS - 1, i + 1), dx = x(b) - x(a), dy = y(b) - y(a), l = Math.hypot(dx, dy);
      const nx = (-dy / l) * thick / 2, ny = (dx / l) * thick / 2;
      this.pos.setXYZ(i * 2, x(i) + nx, y(i) + ny, 0);
      this.pos.setXYZ(i * 2 + 1, x(i) - nx, y(i) - ny, 0);
    }
    this.pos.needsUpdate = true;
  }

  light(power: number) { this.mat.color.setRGB(1, 0.055, 0.07).multiplyScalar(power); }
}

/** the monitor's face: a dark case, black glass, and the numbers Kasia's radio read out */
export function monitorFace(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 1040; c.height = 780;
  const g = c.getContext('2d')!;
  g.fillStyle = '#6b7076'; g.beginPath(); g.roundRect(4, 4, 1032, 772, 60); g.fill();
  g.fillStyle = '#32363b'; g.beginPath(); g.roundRect(14, 14, 1012, 752, 52); g.fill();
  g.fillStyle = '#050607'; g.beginPath(); g.roundRect(80, 90, 880, 590, 20); g.fill();
  g.strokeStyle = 'rgba(160,180,185,.13)'; g.lineWidth = 2;
  for (let x = 120; x < 960; x += 40) { g.beginPath(); g.moveTo(x, 90); g.lineTo(x, 480); g.stroke(); }
  for (let y = 120; y <= 480; y += 40) { g.beginPath(); g.moveTo(80, y); g.lineTo(960, y); g.stroke(); }
  g.fillStyle = '#ff5a60'; g.font = '700 150px "Courier Prime", monospace'; g.fillText('72', 120, 640);
  g.fillStyle = '#c9d2d2'; g.font = '700 92px "Courier Prime", monospace'; g.textAlign = 'right'; g.fillText('105/65', 920, 630);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class Colossus {
  /** the red line, one unit wide, with the monitor's case around it (unseen until `reveal`) */
  readonly eye = new THREE.Group();
  readonly trace = new Trace();
  /** a scene moves it: its own idle life stops */
  held = false;
  private head = new THREE.Group();
  /** in the order they go: arms, legs, shoulders, body, head */
  private parts: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; y: number }[] = [];
  private shell: THREE.MeshBasicMaterial[] = [];
  private lamp = new THREE.MeshBasicMaterial({ fog: false, transparent: true, opacity: 0 });
  private frame: THREE.Group | null = null;

  /** `pulse` 0..1: how clearly the light beats */
  constructor(root: THREE.Object3D, private h: number, color: string, private pulse: number) {
    const s = h / 2.1, body = new THREE.Group();
    const part = (into: THREE.Object3D, w: number, hh: number, d: number, x: number, y: number) => {
      const mat = new THREE.MeshBasicMaterial({ color, fog: false });
      const m = new THREE.Mesh(new THREE.BoxGeometry(w * s, hh * s, d * s), mat);
      m.position.set(x * s, (y + hh / 2) * s, 0);
      into.add(m);
      this.parts.push({ m, mat, y: m.position.y });
    };
    part(body, 0.18, 0.8, 0.2, -0.47, 0.85);
    part(body, 0.18, 0.8, 0.2, 0.47, 0.85);
    part(body, 0.2, 0.85, 0.22, -0.14, 0);
    part(body, 0.2, 0.85, 0.22, 0.14, 0);
    part(body, 0.95, 0.18, 0.5, 0, 1.55);
    part(body, 0.72, 0.8, 0.44, 0, 0.82);
    this.head.position.y = 1.72 * s;
    part(this.head, 0.36, 0.36, 0.38, 0, 0);
    this.eye.scale.setScalar(0.3 * s);
    this.eye.position.set(0, 0.1725 * s, 0.215 * s);
    this.eye.add(this.trace.mesh);
    this.head.add(this.eye);
    body.add(this.head);
    // hunched a little, as if listening
    body.rotation.x = 0.08;
    root.add(body);
  }

  update(t: number) {
    if (this.held) return;
    this.head.rotation.y = Math.sin(t * 0.07) * 0.5;
    this.trace.light(1.4 + Math.sin(t * 0.9) * 0.5 * (1 - this.pulse) + this.pulse * (heartbeat(t) * 1.8 - 0.5));
  }

  /** its head comes round to look straight ahead */
  face(dt: number) { this.head.rotation.y *= Math.exp(-dt * 1.6); }

  /** 0 whole … 1 only the light is left */
  dissolve(k: number) {
    const n = this.parts.length;
    this.parts.forEach(({ m, mat, y }, i) => {
      // each takes a third of the time, one after another
      const p = THREE.MathUtils.smoothstep(k, (i / (n - 1)) * 0.66, (i / (n - 1)) * 0.66 + 0.34);
      mat.transparent = p > 0;
      mat.opacity = 1 - p;
      m.position.y = y - p * this.h * 0.03;
      m.visible = p < 1;
    });
  }

  /** the case around the line, 0 unseen … 1; `beat` blinks its lamp */
  reveal(k: number, beat: number) {
    if (!this.frame) this.build();
    for (const m of this.shell) m.opacity = k;
    this.lamp.opacity = k;
    this.lamp.color.setRGB(1, 0.055, 0.07).multiplyScalar(0.35 + beat * 3);
  }

  private build() {
    const f = this.frame = new THREE.Group();
    const mat = (o: THREE.MeshBasicMaterialParameters) => { const m = new THREE.MeshBasicMaterial({ fog: false, transparent: true, opacity: 0, ...o }); this.shell.push(m); return m; };
    // the line runs across the upper part of the glass
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.93), mat({ map: monitorFace() }));
    face.position.set(0, -0.1, -0.02);
    const pole = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 3), mat({ color: 0x5a5f66 }));
    pole.position.set(0, -2, -0.03);
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.022, 20), this.lamp);
    lamp.position.set(0.5, 0.31, 0);
    f.add(pole, face, lamp);
    this.eye.add(f);
  }
}
