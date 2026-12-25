// The things he can find, as he sees them once he has picked them up (render/reveal.ts shows them, large, for a moment).
// On the ground every find is only a blinking light (`spark`): what it is, he learns by taking it.
// Models are at any handy size, facing +z: the reveal fits them to the picture.
import * as THREE from 'three';
import { blackCat } from '../actors/animals';
import { hat, KUBA, mesh, solid } from '../actors/wear';
import { motor } from './fan';
import { lang, tr } from '../systems/lang';

export interface Find {
  root: THREE.Object3D;
  /** its size in metres (the longest side), where that can't be measured at once: its file may still be on the way */
  size?: number;
  update?(t: number, dt: number): void;
}

const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
/** a wire or a rod bent through these points */
const wire = (points: THREE.Vector3[], r: number, mat: THREE.Material, n = 40) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), n, r, 10), mat);
const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0) => mesh(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
const rod = (r: number, len: number, mat: THREE.Material, x = 0, y = 0, z = 0, r2 = r) => mesh(new THREE.CylinderGeometry(r2, r, len, 24), mat, x, y, z);
const group = (...parts: THREE.Object3D[]) => { const g = new THREE.Group(); g.add(...parts); return g; };
const brass = () => solid(0xb98a3c, 0.32, 0.85);
const iron = () => solid(0x8a7f74, 0.5, 0.45);

// ---------- paper ----------

type Draw = (x: CanvasRenderingContext2D, w: number, h: number) => void;
const pictures = new Map<string, THREE.CanvasTexture>();
/** a drawn surface; drawn once and kept */
function picture(id: string, w: number, h: number, draw: Draw): THREE.CanvasTexture {
  let t = pictures.get(id);
  if (!t) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d')!, w, h);
    t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    pictures.set(id, t);
  }
  return t;
}

/** always the same "random" numbers, so a page looks the same every time */
const dice = (seed: number) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };

/** old paper; `torn`: its lower and right edges are ragged (what is torn off is cut away) */
function paper(x: CanvasRenderingContext2D, w: number, h: number, color: string, seed: number, torn = false) {
  const r = dice(seed);
  x.beginPath();
  if (torn) {
    x.moveTo(6, 6); x.lineTo(w * 0.86, 4);
    for (let i = 0; i <= 26; i++) x.lineTo(w * (0.91 + 0.03 * Math.sin(i * 0.5 + seed)) + r() * 22, 4 + (h * 0.9 * i) / 26);
    for (let i = 0; i <= 22; i++) x.lineTo(w * (0.93 - (0.92 * i) / 22), h * (0.93 + 0.018 * Math.sin(i * 0.7)) + r() * 20);
  } else x.rect(0, 0, w, h);
  x.closePath(); x.clip();
  x.fillStyle = color; x.fillRect(0, 0, w, h);
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(90,60,30,${r() * 0.06})`; x.fillRect(r() * w, r() * h, 1 + r() * 5, 1 + r() * 3); }
  const g = x.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.75);
  g.addColorStop(0, 'rgba(110,75,35,0)'); g.addColorStop(1, 'rgba(110,75,35,.35)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
}

/** lines of handwriting nobody could read from here */
function scrawl(x: CanvasRenderingContext2D, left: number, top: number, width: number, lines: number, step: number, seed: number, ink = 'rgba(30,38,66,.85)') {
  const r = dice(seed);
  x.strokeStyle = ink; x.lineWidth = 2.4; x.lineCap = x.lineJoin = 'round';
  for (let l = 0; l < lines; l++) {
    let px = left, y = top + l * step;
    const end = left + width * (l === lines - 1 ? 0.55 : 0.86 + r() * 0.14);
    while (px < end) {
      const word = Math.min(end, px + 30 + r() * 70);
      x.beginPath(); x.moveTo(px, y);
      for (; px < word; px += 7) { const tall = r() < 0.2 ? 2.1 : 1; x.quadraticCurveTo(px + 2, y - step * 0.3 * tall * (0.6 + r() * 0.4), px + 7, y + (r() - 0.5) * 3); }
      x.stroke();
      px += 13;
    }
  }
}

/** a sheet with the picture on it, gently curled; as wide as the picture says */
function sheet(map: THREE.Texture, h = 0.3, curl = 0.05, back?: THREE.Texture): THREE.Group {
  const { width, height } = map.image as HTMLCanvasElement, w = (h * width) / height;
  const geo = new THREE.PlaneGeometry(w, h, 14, 18), p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const a = p.getX(i) / w, b = p.getY(i) / h;
    p.setZ(i, (a * a * 0.8 + Math.max(0, b * a + 0.05) * 0.9 - Math.sin(b * 3) * 0.12) * curl);
  }
  geo.computeVertexNormals();
  const side = (t: THREE.Texture, s: THREE.Side) => mesh(geo, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, side: s, alphaTest: 0.5 }));
  return group(side(map, THREE.FrontSide), side(back ?? map, THREE.BackSide));
}

/** a page torn out of a ruled diary; `day` as it is dated */
function diaryPage(n: number, day: number): Find {
  const map = picture(`diary${n}`, 512, 700, (x, w, h) => {
    paper(x, w, h, '#e2d8bd', 40 + n * 7, true);
    x.strokeStyle = 'rgba(80,100,140,.28)'; x.lineWidth = 1.5;
    for (let y = 128; y < h; y += 40) { x.beginPath(); x.moveTo(0, y); x.lineTo(w, y); x.stroke(); }
    x.strokeStyle = 'rgba(176,55,44,.45)'; x.beginPath(); x.moveTo(64, 0); x.lineTo(64, h); x.stroke();
    x.fillStyle = '#1e2642'; x.font = "italic 500 52px 'Cormorant Garamond', Georgia, serif";
    x.fillText(`${tr('Dzień')} ${day}${lang === 'pl' ? '.' : ''}`, 84, 84);
    scrawl(x, 84, 164, 340, 11, 40, 91 + n * 13);
  });
  return { root: sheet(map) };
}

function handwritten(id: string, seed: number, o: { color?: string; lines?: number; wet?: boolean; torn?: boolean } = {}): Find {
  const map = picture(id, 512, 660, (x, w, h) => {
    paper(x, w, h, o.color ?? '#e8e0ca', seed, o.torn);
    scrawl(x, 58, 100, 390, o.lines ?? 12, 42, seed + 5);
    if (!o.wet) return;
    // the rain has been over it: the ink runs, all but one sentence
    const r = dice(seed);
    for (let i = 0; i < 46; i++) {
      const px = r() * w, py = r() * h, s = 26 + r() * 60;
      if (Math.abs(py - 310) < 40) continue;
      const g = x.createRadialGradient(px, py, 0, px, py, s);
      g.addColorStop(0, 'rgba(120,130,150,.5)'); g.addColorStop(0.8, 'rgba(150,152,155,.32)'); g.addColorStop(1, 'rgba(90,96,120,0)');
      x.fillStyle = g; x.fillRect(px - s, py - s, s * 2, s * 2);
    }
  });
  return { root: sheet(map, 0.3, o.wet ? 0.09 : 0.05) };
}

/** a sealed envelope that came open long ago: "Dla Róży" */
function envelope(): Find {
  const front = picture('envelope', 700, 460, (x, w, h) => {
    paper(x, w, h, '#d9cba8', 77);
    x.fillStyle = '#2a2430'; x.textAlign = 'center'; x.font = "italic 500 92px 'Cormorant Garamond', Georgia, serif";
    x.fillText(tr('Dla Róży'), w / 2, h * 0.58);
  });
  const back = picture('envelope-back', 700, 460, (x, w, h) => {
    paper(x, w, h, '#d2c39e', 78);
    x.strokeStyle = 'rgba(80,55,25,.6)'; x.lineWidth = 4;
    x.beginPath(); x.moveTo(0, 0); x.lineTo(w / 2, h * 0.6); x.lineTo(w, 0); x.moveTo(0, h); x.lineTo(w * 0.42, h * 0.5); x.moveTo(w, h); x.lineTo(w * 0.58, h * 0.5); x.stroke();
  });
  const side = (t: THREE.Texture) => new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }), edge = solid(0xb8a980, 0.95);
  return { root: mesh(new THREE.BoxGeometry(0.34, 0.223, 0.006), [edge, edge, edge, edge, side(front), side(back)] as unknown as THREE.Material) };
}

function receipt(): Find {
  const map = picture('receipt', 300, 620, (x, w, h) => {
    paper(x, w, h, '#e6e0d0', 12);
    x.fillStyle = '#33303a'; x.textAlign = 'center'; x.font = "700 40px 'Courier Prime', monospace";
    x.fillText(tr('PARAGON'), w / 2, 76);
    x.font = "400 28px 'Courier Prime', monospace";
    x.fillText('- - - - - - - -', w / 2, 122); x.fillText('- - - - - - - -', w / 2, 400);
    x.textAlign = 'left'; x.fillText(tr('BILET'), 30, 184); x.fillText(tr('SUMA'), 30, 356);
    x.textAlign = 'right'; x.fillText('10,00', w - 30, 184); x.fillText('10,00 zł', w - 30, 356);
    for (let i = 0, px = 50; px < w - 50; i++) { const b = 2 + ((i * 7) % 5); x.fillRect(px, 450, b, 84); px += b + 3 + ((i * 3) % 4); }
  });
  return { root: sheet(map, 0.34, 0.12) };
}

function leaflets(): Find {
  const map = picture('leaflet', 512, 700, (x, w, h) => {
    paper(x, w, h, '#d8d2c0', 31);
    x.fillStyle = '#a5342a'; x.fillRect(0, 0, w, 120); x.fillRect(0, h - 46, w, 46);
    x.textAlign = 'center'; x.fillStyle = '#efe8d6'; x.font = "600 62px 'Oswald', sans-serif"; x.fillText(tr('UWAGA!'), w / 2, 84);
    x.fillStyle = '#1c1a17'; x.font = "600 58px 'Oswald', sans-serif";
    ['KAŻDA', 'MINUTA', 'JEST WAŻNA.'].forEach((s, i) => x.fillText(tr(s), w / 2, 240 + i * 82));
    x.fillStyle = '#a5342a'; x.fillText(tr('NIE CZEKAJ.'), w / 2, 540);
  });
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) { const s = sheet(map, 0.3, 0.02); s.position.set((i - 2) * 0.012, 0, -i * 0.006); s.rotation.z = (2 - i) * 0.09; g.add(s); }
  return { root: g };
}

// ---------- books ----------

/** a book, shut, with its pages showing on three sides; `band`: the strap that holds it */
function book(id: string, w: number, h: number, d: number, cover: Draw, leather: number, band?: number): THREE.Group {
  const front = picture(id, 512, Math.round((512 * h) / w), cover), hide = solid(leather, 0.75), leaves = solid(0xd8ceb2, 0.95);
  const face = new THREE.MeshStandardMaterial({ map: front, roughness: 0.75 });
  const g = group(box(w - 0.012, h - 0.014, d - 0.008, leaves, 0.002), box(0.008, h, d, hide, -w / 2 + 0.004));
  g.add(mesh(new THREE.BoxGeometry(w, h, 0.005), [hide, hide, hide, hide, face, hide] as unknown as THREE.Material, 0, 0, d / 2), box(w, h, 0.005, hide, 0, 0, -d / 2));
  // the edges of the leaves, as fine lines
  for (let i = 1; i < 5; i++) g.add(box(w - 0.0112, h - 0.0132, 0.0006, solid(0xa89c7c, 0.95), 0.002, 0, -d / 2 + (d * i) / 5));
  if (band) g.add(box(0.012, h + 0.004, d + 0.009, solid(band, 0.6), w * 0.33));
  return g;
}

const notebook = (): Find => {
  const g = book('notebook', 0.2, 0.28, 0.032, (x, w, h) => {
    x.fillStyle = '#1d2430'; x.fillRect(0, 0, w, h);
    const r = dice(5);
    for (let i = 0; i < 900; i++) { x.fillStyle = `rgba(150,160,180,${r() * 0.09})`; x.fillRect(r() * w, r() * h, 1 + r() * 6, 1 + r() * 2); }
    x.fillStyle = '#d8ceb2'; x.fillRect(96, 150, w - 230, 130);
    x.fillStyle = '#1c1a17'; x.font = "700 54px 'Courier Prime', monospace"; x.textAlign = 'center'; x.fillText('MAREK', 96 + (w - 230) / 2, 234);
  }, 0x1d2430, 0x7a2a22);
  // a pencil in its spine
  const pencil = group(rod(0.005, 0.2, solid(0xb8892c, 0.5)), rod(0.005, 0.016, solid(0xd8b890, 0.9), 0, 0.108, 0, 0.0012), rod(0.0052, 0.012, solid(0x9a3a30, 0.8), 0, -0.106));
  pencil.position.set(-0.107, 0.01, 0.006);
  g.add(pencil);
  return { root: g };
};

const guidebook = (): Find => ({ root: book('guide', 0.2, 0.29, 0.036, (x, w, h) => {
  paper(x, w, h, '#8f2f26', 63);
  x.strokeStyle = '#d9bd78'; x.lineWidth = 5; x.strokeRect(34, 34, w - 68, h - 68);
  x.fillStyle = '#d9bd78'; x.textAlign = 'center'; x.font = "600 82px 'Oswald', sans-serif"; x.fillText(tr('WARSZAWA'), w / 2, 170);
  x.font = "italic 500 50px 'Cormorant Garamond', Georgia, serif"; x.fillText(tr('przewodnik'), w / 2, 236);
  // the Palace, in a few strokes
  for (const [bw, y0, y1] of [[210, 640, 560], [120, 560, 450], [70, 450, 370], [34, 370, 320], [7, 320, 268]]) x.fillRect(w / 2 - bw / 2, y1, bw, y0 - y1);
}, 0x74251e) });

// ---------- things ----------

/** round wire glasses, one lens cracked */
function spectacles(): Find {
  const g = new THREE.Group(), gold = solid(0xc2a45c, 0.3, 0.75), pad = solid(0xd8c8b0, 0.3), crack = new THREE.MeshBasicMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0.8 });
  const lens = new THREE.MeshStandardMaterial({ color: 0xc8dce4, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false });
  for (const s of [-1, 1]) {
    const x = s * 0.034;
    g.add(mesh(new THREE.TorusGeometry(0.024, 0.0014, 14, 64), gold, x), mesh(new THREE.CircleGeometry(0.0236, 48), lens, x));
    // hinge, then the arm back to the ear and round behind it
    g.add(box(0.005, 0.004, 0.004, gold, s * 0.06, 0.006, -0.001));
    g.add(wire([v(s * 0.062, 0.006, -0.001), v(s * 0.065, 0.006, -0.03), v(s * 0.064, 0.004, -0.085), v(s * 0.062, -0.006, -0.104), v(s * 0.06, -0.024, -0.112)], 0.0011, gold));
    const nose = mesh(new THREE.SphereGeometry(0.0034, 14, 10), pad, s * 0.0095, -0.005, -0.006);
    nose.scale.set(0.5, 1.2, 0.9);
    g.add(nose, wire([v(s * 0.0105, 0.002, 0), v(s * 0.0085, 0, -0.005), v(s * 0.0095, -0.004, -0.006)], 0.0005, gold, 12));
  }
  g.add(wire([v(-0.0105, 0.004), v(0, 0.0085, 0.001), v(0.0105, 0.004)], 0.0013, gold, 20));
  for (const [a, far] of [[0.3, 0.023], [1.5, 0.022], [2.5, 0.017], [3.7, 0.0225], [5.2, 0.021]]) {
    const at = v(0.04, 0.005, 0.0004), to = v(0.034 + Math.cos(a) * far, Math.sin(a) * far, 0.0004), mid = at.clone().lerp(to, 0.5).add(v(Math.sin(a * 5) * 0.0015, Math.cos(a * 3) * 0.0015));
    g.add(wire([at, mid, to], 0.00022, crack, 8));
  }
  return { root: g };
}

/** a heavy old key with a clover bow */
function oldKey(): Find {
  const g = new THREE.Group(), m = iron();
  for (const [x, y] of [[-0.03, 0.115], [0.03, 0.115], [0, 0.162]]) g.add(mesh(new THREE.TorusGeometry(0.024, 0.0075, 14, 40), m, x, y));
  g.add(rod(0.0095, 0.25, m, 0, -0.03), mesh(new THREE.SphereGeometry(0.009, 18, 12), m, 0, -0.156));
  for (const y of [0.086, 0.072, -0.07]) g.add(mesh(new THREE.TorusGeometry(0.0115, 0.0042, 10, 28).rotateX(Math.PI / 2), m, 0, y));
  // the bit, with its cuts
  g.add(box(0.03, 0.062, 0.009, m, 0.022, -0.115), box(0.018, 0.018, 0.009, m, 0.045, -0.093), box(0.018, 0.012, 0.009, m, 0.045, -0.117), box(0.018, 0.01, 0.009, m, 0.045, -0.141));
  g.rotation.z = -0.55;
  return { root: group(g) };
}

/** the Palace key's bit: a small toothed plate */
function keyPlate(): Find {
  const m = brass(), s = new THREE.Shape();
  s.moveTo(-0.05, 0.06); s.lineTo(0.03, 0.06);
  for (const [x, y] of [[0.03, 0.044], [0.058, 0.044], [0.058, 0.026], [0.03, 0.026], [0.03, 0.01], [0.07, 0.01], [0.07, -0.012], [0.03, -0.012], [0.03, -0.028], [0.05, -0.028], [0.05, -0.044], [0.03, -0.044], [0.03, -0.06], [-0.05, -0.06]]) s.lineTo(x, y);
  s.closePath();
  const hole = new THREE.Path(); hole.absarc(-0.022, 0, 0.013, 0, Math.PI * 2, true); s.holes.push(hole);
  const plate = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: true, bevelSize: 0.0018, bevelThickness: 0.0018, bevelSegments: 3, curveSegments: 28 }), m, 0, 0, -0.005);
  const g = group(plate, mesh(new THREE.TorusGeometry(0.0165, 0.0026, 10, 36), m, -0.022, 0, 0.007));
  for (const y of [0.042, -0.042]) g.add(mesh(new THREE.SphereGeometry(0.0045, 14, 10), m, -0.036, y, 0.0065));
  return { root: g };
}
/** an indoor aerial: two rods of telescoping steel, one of them bent */
function antenna(): Find {
  const g = new THREE.Group(), steel = solid(0xb4b8bc, 0.22, 0.95), black = solid(0x17181b, 0.55);
  const base = mesh(new THREE.SphereGeometry(0.055, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), black); base.scale.y = 0.6;
  g.add(base, rod(0.057, 0.008, black, 0, -0.004), mesh(new THREE.SphereGeometry(0.013, 20, 14), steel, 0, 0.036));
  for (const s of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.y = 0.04; arm.rotation.z = -s * 0.5;
    arm.add(rod(0.0055, 0.13, steel, 0, 0.065), rod(0.0042, 0.12, steel, 0, 0.19));
    if (s < 0) arm.add(rod(0.003, 0.11, steel, 0, 0.305), mesh(new THREE.SphereGeometry(0.0065, 16, 12), steel, 0, 0.363));
    else { const top = group(rod(0.003, 0.11, steel, 0, 0.055), mesh(new THREE.SphereGeometry(0.0065, 16, 12), steel, 0, 0.113)); top.position.y = 0.25; top.rotation.z = -0.65; arm.add(top); }
    g.add(arm);
  }
  g.add(wire([v(0, 0, -0.05), v(0.03, -0.004, -0.085), v(0.1, -0.005, -0.07), v(0.12, -0.005, 0.0)], 0.003, black));
  return { root: g };
}

/** a ball of red wool, wound this way and that, its thread hanging out */
function wool(): Find {
  const g = new THREE.Group(), red = solid(0xb3202c, 1), dark = solid(0x861722, 1), r = dice(8);
  g.add(mesh(new THREE.SphereGeometry(0.117, 32, 22), dark));
  // bundles of threads side by side, as it is wound
  for (let b = 0; b < 11; b++) {
    const turn = new THREE.Euler(r() * 6.3, r() * 6.3, r() * 6.3);
    for (let i = -3; i <= 3; i++) {
      const off = i * 0.0125, ring = mesh(new THREE.TorusGeometry(Math.sqrt(0.119 ** 2 - off * off) + b * 0.0003, 0.0058, 7, 56), i % 2 ? red : dark), h = group(ring);
      ring.position.z = off; h.rotation.copy(turn); g.add(h);
    }
  }
  g.add(wire([v(0.06, -0.1, 0.05), v(0.11, -0.125, 0.09), v(0.17, -0.12, 0.05), v(0.2, -0.13, 0.1), v(0.26, -0.125, 0.08)], 0.005, red, 60));
  return { root: g };
}

/** a long black umbrella, rolled and buttoned */
function umbrella(): Find {
  const g = new THREE.Group(), black = solid(0x24242c, 0.55), wood = solid(0x7a4522, 0.35), steel = solid(0xa8abb0, 0.25, 0.9);
  // folds wound round the stick
  const geo = new THREE.CylinderGeometry(0.05, 0.013, 0.62, 72, 30), p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.14 * ((((a + p.getY(i) * 3.4) / (Math.PI * 2)) * 8 % 1 + 1) % 1); p.setX(i, x * k); p.setZ(i, z * k); }
  geo.computeVertexNormals();
  g.add(mesh(geo, black), rod(0.007, 0.12, steel, 0, -0.35, 0), rod(0.0085, 0.16, wood, 0, 0.38), mesh(new THREE.TorusGeometry(0.05, 0.004, 8, 40).rotateX(Math.PI / 2), black, 0, 0.12), mesh(new THREE.SphereGeometry(0.007, 14, 10), steel, 0.012, 0.12, 0.05));
  g.add(wire([v(0, 0.44), v(0, 0.5), v(0.018, 0.545), v(0.055, 0.555), v(0.085, 0.53), v(0.09, 0.49)], 0.0115, wood, 50), mesh(new THREE.TorusGeometry(0.0105, 0.003, 10, 28).rotateX(Math.PI / 2), steel, 0, 0.44));
  g.rotation.z = -0.6;
  return { root: group(g) };
}

/** cough syrup in brown glass; he can't get the letters on its label to stand still */
function syrup(): Find {
  const glass = new THREE.MeshStandardMaterial({ color: 0x7a3410, roughness: 0.12, metalness: 0.1, emissive: 0x3a1404, emissiveIntensity: 0.5 }), white = solid(0xdcd8cc, 0.6);
  const label = picture('syrup', 1024, 300, (x, w, h) => {
    x.fillStyle = '#e2d8bc'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#7a2a22'; x.fillRect(0, 0, w, 26); x.fillRect(0, h - 26, w, 26);
    const r = dice(3);
    x.textAlign = 'center';
    const line = (text: string, size: number, y: number, step: number) => [...text].forEach((ch, i) => { x.save(); x.translate(w / 2 + (i - (text.length - 1) / 2) * step, y + (r() - 0.5) * size * 0.4); x.rotate((r() - 0.5) * 0.8); x.font = `600 ${size}px 'Oswald', sans-serif`; x.fillText(ch, 0, 0); x.restore(); });
    x.fillStyle = '#1c1a17'; line(tr('SYROP'), 104, 158, 66); line(tr('NA KASZEL'), 48, 236, 32);
  });
  const outline = [[0, 0], [0.034, 0], [0.038, 0.004], [0.038, 0.088], [0.034, 0.1], [0.02, 0.112], [0.0155, 0.118], [0.0155, 0.136]].map(([x, y]) => new THREE.Vector2(x, y));
  const g = group(mesh(new THREE.LatheGeometry(outline, 56), glass), rod(0.019, 0.026, white, 0, 0.146));
  for (let i = 0; i < 32; i++) { const a = (i / 32) * Math.PI * 2; g.add(box(0.0014, 0.022, 0.0014, white, Math.cos(a) * 0.019, 0.146, Math.sin(a) * 0.019)); }
  g.add(mesh(new THREE.CylinderGeometry(0.0385, 0.0385, 0.054, 56, 1, true, -Math.PI * 0.75, Math.PI * 1.5), new THREE.MeshStandardMaterial({ map: label, roughness: 0.85 }), 0, 0.045));
  return { root: g };
}

/** the old motor, its number on a plate */
function numbered(): Find {
  const g = group(motor(1)), plate = picture('eight', 128, 128, (x) => { x.fillStyle = '#c8c2b0'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#1c1a17'; x.font = "600 108px 'Oswald', sans-serif"; x.textAlign = 'center'; x.fillText('8', 64, 104); });
  g.add(mesh(new THREE.BoxGeometry(0.062, 0.062, 0.004), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.6 }), 0, 0.13, 0.109));
  return { root: g };
}

function bobbleHat(): Find {
  const h = hat('bobble', KUBA);
  h.rotation.x = 0.12;
  return { root: group(h) };
}

/** Węgiel: he sits and looks at you */
function cat(): Find {
  const a = blackCat();
  let dyed = false;
  return { root: a.root, size: 0.62, update(t, dt) {
    a.update(t, dt, 0, 1);
    // the model's bib and socks are white; he is black all over, but for his eyes
    if (!dyed) a.root.traverse(o => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m && m.name !== 'eye') { m.color.set(0x38363c); dyed = true; } });
  } };
}

/** a parcel in brown paper, tied up with string */
function parcel(): Find {
  const kraft = new THREE.MeshStandardMaterial({ map: picture('kraft', 256, 256, (x, w, h) => paper(x, w, h, '#b48a55', 21)), roughness: 0.9 }), string = solid(0xdccfae, 0.95);
  const g = group(mesh(new THREE.BoxGeometry(0.34, 0.2, 0.26, 1, 1, 1), kraft));
  for (const [w, h, d, x, y, z] of [[0.007, 0.007, 0.27, 0, 0.103, 0], [0.007, 0.007, 0.27, 0, -0.103, 0], [0.007, 0.21, 0.007, 0, 0, 0.133], [0.007, 0.21, 0.007, 0, 0, -0.133], [0.35, 0.007, 0.007, 0, 0.103, 0], [0.35, 0.007, 0.007, 0, -0.103, 0], [0.007, 0.21, 0.007, 0.173, 0, 0], [0.007, 0.21, 0.007, -0.173, 0, 0]]) g.add(box(w, h, d, string, x, y, z));
  for (const s of [-1, 1]) g.add(wire([v(0, 0.108), v(s * 0.03, 0.135, 0.02), v(s * 0.062, 0.128, 0.03), v(s * 0.045, 0.11, 0.02), v(0, 0.108)], 0.0035, string), wire([v(0, 0.108), v(s * 0.025, 0.112, -0.03), v(s * 0.05, 0.107, -0.06)], 0.0035, string));
  g.add(mesh(new THREE.SphereGeometry(0.009, 14, 10), string, 0, 0.109));
  g.rotation.set(0.38, 0.5, 0);
  return { root: group(g) };
}

/** a stump of chalk, worn down at one end, and a broken piece */
function chalk(): Find {
  const white = solid(0xe9e6dc, 1), g = group(rod(0.017, 0.15, white, 0, 0, 0, 0.0155));
  const tip = mesh(new THREE.SphereGeometry(0.0155, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), white, 0, 0.075); tip.scale.y = 0.45; tip.rotation.z = 0.25;
  const bit = rod(0.0165, 0.035, white, 0.05, -0.05, 0.01); bit.rotation.set(0.6, 0, 1.1);
  g.add(tip, bit);
  g.rotation.z = -0.8;
  return { root: group(g) };
}

/** the railwayman's watch, open at the dial: it stopped at 14:37. A bow for a chain, and no chain */
function watch(): Find {
  const silver = solid(0xb4b7bd, 0.28, 0.85), dial = picture('dial', 512, 512, (x, w) => {
    const c = w / 2;
    x.fillStyle = '#e9e3d2'; x.fillRect(0, 0, w, w);
    x.strokeStyle = x.fillStyle = '#1c1a17'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, r = i % 5 ? 226 : 216; x.lineWidth = i % 5 ? 2 : 6; x.beginPath(); x.moveTo(c + Math.sin(a) * r, c - Math.cos(a) * r); x.lineTo(c + Math.sin(a) * 236, c - Math.cos(a) * 236); x.stroke(); }
    x.font = "600 50px 'Oswald', sans-serif";
    for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; x.fillText(String(i), c + Math.sin(a) * 180, c - Math.cos(a) * 180 + 3); }
    const hand = (a: number, len: number, wide: number) => { x.save(); x.translate(c, c); x.rotate(a); x.beginPath(); x.moveTo(-wide, 26); x.lineTo(-wide * 0.6, -len); x.lineTo(0, -len - 20); x.lineTo(wide * 0.6, -len); x.lineTo(wide, 26); x.fill(); x.restore(); };
    hand(((2 + 37 / 60) / 12) * Math.PI * 2, 104, 9); hand((37 / 60) * Math.PI * 2, 168, 6);
    x.beginPath(); x.arc(c, c, 13, 0, Math.PI * 2); x.fill();
  });
  const profile = [[0, -0.007], [0.018, -0.0065], [0.0235, -0.003], [0.025, 0.001], [0.0245, 0.004], [0.0225, 0.0055], [0.0218, 0.0045]].map(([x, y]) => new THREE.Vector2(x, y));
  const face = mesh(new THREE.CircleGeometry(0.0222, 64), new THREE.MeshStandardMaterial({ map: dial, roughness: 0.5 }), 0, 0, 0.0043);
  const g = group(mesh(new THREE.LatheGeometry(profile, 72).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xb4b7bd, roughness: 0.28, metalness: 0.85, side: THREE.DoubleSide })), face);
  g.add(rod(0.0032, 0.007, silver, 0, 0.028), rod(0.0046, 0.005, silver, 0, 0.0335), mesh(new THREE.TorusGeometry(0.0085, 0.0013, 10, 36), silver, 0, 0.0405));
  g.rotation.set(-0.12, 0.25, 0.1);
  return { root: group(g) };
}

/** by item id; the finds that are no item (a few words and something to read) name theirs on the map (`thing:`) */
const MODELS: Record<string, () => Find> = {
  zegarek: watch, okulary: spectacles, klucz: oldKey, syrop: syrup, 'notes-marka': notebook, kot: cat, antena: antenna, czapka: bobbleHat, parasol: umbrella, silnik: numbered, welna: wool,
  strona: () => handwritten('wet', 55, { color: '#cfcab8', wet: true }),
  'list-edmunda': envelope,
  'klucz-pioro': keyPlate,
  ...Object.fromEntries([[1, 1], [2, 3], [3, 6], [4, 10], [5, 15], [8, 41]].map(([n, day]) => [`kartka-${n}`, () => diaryPage(n, day)])),
  kreda: chalk, paczka: parcel, paragon: receipt, ulotki: leaflets, przewodnik: guidebook,
  list: () => handwritten('letter', 17, { lines: 13 }),
  karteczka: () => handwritten('note', 29, { color: '#e6d98f', lines: 7, torn: true }),
};
export const findIds = Object.keys(MODELS);
export const find = (id: string): Find | null => MODELS[id]?.() ?? null;

// ---------- on the ground ----------

const soft = (stops: [number, string][]) => (x: CanvasRenderingContext2D, w: number) => {
  const g = x.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  for (const [at, c] of stops) g.addColorStop(at, c);
  x.fillStyle = g; x.fillRect(0, 0, w, w);
};

export interface Spark { root: THREE.Group; update(t: number): void }

/** something lies there: a small light just above the ground that blinks. It never tells what it is */
export function spark(seed = 0): Spark {
  const glow = picture('glow', 128, 128, soft([[0, '#fff'], [0.18, '#8a8a8a'], [0.5, '#1c1c1c'], [1, '#000']]));
  const star = picture('star', 128, 128, (x, w) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, w, w);
    x.globalCompositeOperation = 'lighter';
    for (const [sx, sy] of [[1, 0.045], [0.045, 1]]) { x.save(); x.translate(w / 2, w / 2); x.scale(sx, sy); const g = x.createRadialGradient(0, 0, 0, 0, 0, w / 2); g.addColorStop(0, '#fff'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(-w / 2 / sx, -w / 2 / sy, w / sx, w / sy); x.restore(); }
  });
  const light = (map: THREE.Texture, color: number, k = 1) => ({ map, color: new THREE.Color(color).multiplyScalar(k), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const core = new THREE.Sprite(new THREE.SpriteMaterial(light(glow, 0xffe8c0, 1.6))), rays = new THREE.Sprite(new THREE.SpriteMaterial(light(star, 0xfff6e4, 1.8)));
  const pool = new THREE.Mesh(new THREE.CircleGeometry(0.85, 32), new THREE.MeshBasicMaterial(light(glow, 0xffd9a0)));
  pool.rotation.x = -Math.PI / 2; pool.position.y = 0.03;
  core.position.y = rays.position.y = 0.28;
  const root = group(core, rays, pool) as THREE.Group;
  return {
    root,
    update(t) {
      // a slow breath, and a quick flash at the top of it
      const p = (t * 0.55 + seed) % 1, breath = 0.5 - 0.5 * Math.cos(p * Math.PI * 2), flash = Math.max(0, 1 - Math.abs(p - 0.5) * 9);
      core.scale.setScalar(0.5 + 0.25 * breath + 0.2 * flash);
      core.material.opacity = 0.45 + 0.55 * breath;
      rays.scale.setScalar(0.5 + 0.45 * breath + 0.75 * flash);
      rays.material.opacity = 0.25 + 0.35 * breath + 0.4 * flash;
      rays.material.rotation = 0.18 * Math.sin(t * 0.7 + seed * 6);
      (pool.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.35 * breath;
    },
  };
}
