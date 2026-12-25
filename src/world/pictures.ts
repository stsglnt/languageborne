import * as THREE from 'three';
// The two pictures that come in pieces (docs/puzzles.md): the torn tram map and the skyline on the book spines.
// Drawn once into a canvas; the puzzle window cuts it up, and the poster on the wall shows it torn.
import { tr } from '../systems/lang';
import { scramble } from '../systems/puzzles';

const cache = new Map<string, HTMLCanvasElement>();

export function picture(name: 'tram-map' | 'skyline'): HTMLCanvasElement {
  let c = cache.get(name);
  if (!c) { c = document.createElement('canvas'); (name === 'tram-map' ? tramMap : skyline)(c); cache.set(name, c); }
  return c;
}

/** an old map of the tram lines: a frame with letters and numbers, the river, the bridge */
function tramMap(c: HTMLCanvasElement) {
  c.width = 960; c.height = 720;
  const g = c.getContext('2d')!;
  g.fillStyle = '#d9cfb4'; g.fillRect(0, 0, 960, 720);
  // streets and blocks
  g.strokeStyle = 'rgba(90,78,58,.32)'; g.lineWidth = 3;
  for (let i = -6; i < 16; i++) {
    g.beginPath(); g.moveTo(40 + i * 86, 40); g.lineTo(200 + i * 86, 680); g.stroke();
    g.beginPath(); g.moveTo(40, 20 + i * 74); g.lineTo(920, i * 74 - 60); g.stroke();
  }
  g.fillStyle = 'rgba(106,122,82,.5)';
  g.beginPath(); g.ellipse(200, 180, 88, 52, -0.2, 0, 7); g.fill();
  g.beginPath(); g.ellipse(800, 560, 70, 58, 0.3, 0, 7); g.fill();
  // the river, from the top to the bottom
  const river = () => { g.beginPath(); g.moveTo(640, 20); g.bezierCurveTo(500, 210, 660, 330, 560, 470); g.bezierCurveTo(500, 560, 480, 620, 500, 710); g.stroke(); };
  g.strokeStyle = '#56707e'; g.lineWidth = 104; river();
  g.strokeStyle = '#6d8896'; g.lineWidth = 90; river();
  g.strokeStyle = 'rgba(225,232,228,.35)'; g.lineWidth = 3; g.setLineDash([26, 34]); river(); g.setLineDash([]);
  // the tram lines
  const line = (color: string, pts: number[][]) => { g.strokeStyle = color; g.lineWidth = 13; g.lineJoin = 'round'; g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  line('#3c5a48', [[110, 640], [230, 520], [230, 330], [330, 110], [440, 80]]);
  line('#b0372c', [[80, 400], [230, 400], [400, 360], [745, 360], [860, 250], [860, 120]]);
  // the bridge, and the one word that matters
  g.fillStyle = '#2a2621'; g.fillRect(478, 338, 230, 8); g.fillRect(478, 374, 230, 8);
  for (let x = 484; x < 708; x += 24) g.fillRect(x, 340, 5, 40);
  const stop = (x: number, y: number, name: string, dx = 18, dy = -16, size = 27) => {
    g.fillStyle = '#efe7d2'; g.strokeStyle = '#2a2621'; g.lineWidth = 5; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); g.stroke();
    g.font = `600 ${size}px Oswald, 'Arial Narrow', sans-serif`; g.lineWidth = 7; g.strokeStyle = '#d9cfb4'; g.fillStyle = '#2a2621';
    g.strokeText(tr(name), x + dx, y + dy); g.fillText(tr(name), x + dx, y + dy);
  };
  stop(230, 400, 'CENTRUM', -130, 46); stop(330, 110, 'RYNEK', 20, 36); stop(230, 520, 'HOTEL', 24, 12); stop(110, 640, 'DWORZEC', 24, 14);
  stop(745, 360, 'PRAGA', 20, 34); stop(860, 250, 'BAZAR', -112, 10); stop(860, 120, 'ZOO', -70, 10);
  g.font = "600 92px Oswald, 'Arial Narrow', sans-serif"; g.lineWidth = 14; g.strokeStyle = '#d9cfb4'; g.fillStyle = '#8f231a';
  g.strokeText(tr('MOST'), 498, 316); g.fillText(tr('MOST'), 498, 316);
  g.save(); g.translate(452, 628); g.rotate(-1.35); g.font = "italic 500 46px 'Cormorant Garamond', Georgia, serif"; g.fillStyle = '#e6ecea'; g.fillText(tr('rzeka Wisła'), -44, 62); g.restore();
  // a compass and the title
  g.strokeStyle = g.fillStyle = '#2a2621'; g.lineWidth = 3; g.beginPath(); g.arc(700, 600, 38, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(700, 552); g.lineTo(711, 600); g.lineTo(689, 600); g.fill();
  g.font = '600 24px Oswald, sans-serif'; g.fillText('N', 693, 546);
  // the frame, lettered along the top and numbered down the side
  g.lineWidth = 6; g.strokeRect(14, 14, 932, 692); g.lineWidth = 2; g.strokeRect(38, 38, 884, 644);
  g.fillStyle = '#d9cfb4';
  g.fillStyle = '#2a2621'; g.textAlign = 'center'; g.font = '600 34px Oswald, sans-serif';
  'ABCD'.split('').forEach((l, i) => { g.fillStyle = '#2a2621'; g.fillRect(96 + i * 240, 38, 48, 46); g.fillStyle = '#efe7d2'; g.fillText(l, 120 + i * 240, 74); });
  '123'.split('').forEach((l, i) => { g.fillStyle = '#2a2621'; g.fillRect(38, 98 + i * 240, 44, 46); g.fillStyle = '#efe7d2'; g.fillText(l, 60, 134 + i * 240); });
  // age
  for (const [x, y, r] of [[270, 610, 120], [840, 420, 90], [420, 160, 80]]) { const s = g.createRadialGradient(x, y, r * 0.4, x, y, r); s.addColorStop(0, 'rgba(110,80,40,.12)'); s.addColorStop(0.9, 'rgba(110,80,40,.2)'); s.addColorStop(1, 'rgba(110,80,40,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, r * 2, r * 2); }
}

/** the Old Town in one gold line, over nine books: the castle, houses, the Mermaid in the middle, a church, the walls */
function skyline(c: HTMLCanvasElement) {
  c.width = 1080; c.height = 560;
  const g = c.getContext('2d')!;
  const cloth = ['#4a2424', '#2c3a34', '#3c3324', '#28304a', '#532f22', '#23383c', '#43283a', '#36391f', '#4a3a28'];
  cloth.forEach((col, i) => {
    g.fillStyle = col; g.fillRect(i * 120, 0, 120, 560);
    const s = g.createLinearGradient(i * 120, 0, i * 120 + 120, 0);
    s.addColorStop(0, 'rgba(0,0,0,.55)'); s.addColorStop(0.22, 'rgba(255,240,210,.1)'); s.addColorStop(0.7, 'rgba(0,0,0,.05)'); s.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = s; g.fillRect(i * 120, 0, 120, 560);
    g.fillStyle = 'rgba(214,170,84,.55)'; for (const y of [34, 44, 500, 510]) g.fillRect(i * 120 + 6, y, 108, 3);
  });
  g.strokeStyle = '#e0b65c'; g.lineWidth = 6; g.lineJoin = 'round'; g.lineCap = 'round';
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6;
  const pts: [number, number][] = [
    // the castle and its clock tower
    [0, 390], [30, 390], [30, 330], [96, 330], [150, 330], [150, 210], [165, 190], [172, 120], [180, 190], [195, 210], [195, 330], [262, 330], [262, 300],
    // gabled houses
    [300, 246], [338, 300], [338, 340], [372, 340], [372, 280], [400, 280], [400, 262], [428, 262], [428, 280], [456, 280], [456, 400],
    // the Mermaid's plinth
    [492, 400], [492, 372], [588, 372], [588, 400], [628, 400], [628, 318],
    // a church with stepped gable, houses
    [652, 318], [652, 270], [676, 270], [676, 222], [700, 160], [724, 222], [724, 270], [748, 270], [748, 340], [786, 340], [822, 284], [858, 340],
    // the Barbakan
    [882, 340], [882, 296], [900, 296], [900, 316], [918, 316], [918, 296], [936, 296], [936, 250], [966, 206], [996, 250], [996, 296], [1014, 296], [1014, 316], [1032, 316], [1032, 296], [1050, 296], [1050, 390], [1080, 390],
  ];
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  // the Mermaid: tail, body, shield and a raised sword
  g.beginPath(); g.moveTo(512, 340); g.quadraticCurveTo(500, 366, 534, 368); g.quadraticCurveTo(570, 366, 552, 316); g.lineTo(546, 262); g.stroke();
  g.beginPath(); g.arc(546, 240, 17, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(550, 278); g.lineTo(578, 250); g.lineTo(590, 150); g.moveTo(568, 228); g.lineTo(598, 234); g.stroke();
  g.beginPath(); g.arc(516, 292, 23, 0, 7); g.stroke();
  // the clock says what every clock says
  g.lineWidth = 4; g.beginPath(); g.arc(172, 246, 16, 0, 7); g.moveTo(172, 246); g.lineTo(182, 250); g.moveTo(172, 246); g.lineTo(164, 234); g.stroke();
  // the ground line that ties them together
  g.lineWidth = 6; g.beginPath(); g.moveTo(0, 440); for (let x = 0; x <= 1080; x += 20) g.lineTo(x, 440 + 14 * Math.sin(x / 70)); g.stroke();
}

/** the poster as it hangs: torn and stuck back anyhow, or whole */
export function posterTexture(whole: boolean, cols = 4, rows = 3, seed = 11): HTMLCanvasElement {
  const src = picture('tram-map'), c = document.createElement('canvas');
  c.width = 480; c.height = 360;
  const g = c.getContext('2d')!, s = src.width / cols, d = c.width / cols;
  if (whole) { g.drawImage(src, 0, 0, 480, 360); return c; }
  scramble(cols * rows, true, seed).forEach((p, i) => {
    g.save(); g.translate((i % cols + 0.5) * d, (Math.floor(i / cols) + 0.5) * d); g.rotate((p.turn * Math.PI) / 2 + ((i * 37) % 7 - 3) * 0.012);
    g.drawImage(src, (p.piece % cols) * s, Math.floor(p.piece / cols) * s, s, s, -d / 2 + 2, -d / 2 + 2, d - 4, d - 4);
    g.restore();
  });
  return c;
}

/** what stands outside the hospital window: the Palace of Culture in grey morning rain; `draw` lets the drops run */
export function wardView(): { texture: THREE.CanvasTexture; draw: (t: number) => void } {
  const W = 1024, H = 624, c = document.createElement('canvas'), back = document.createElement('canvas');
  c.width = back.width = W; c.height = back.height = H;
  const b = back.getContext('2d')!, g = c.getContext('2d')!;
  const sky = b.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#8796a6'); sky.addColorStop(0.65, '#b9c2c6'); sky.addColorStop(1, '#cfcdc4');
  b.fillStyle = sky; b.fillRect(0, 0, W, H);
  // the city, two rows deep in the haze
  for (const [row, tone, low] of [[0, '#9aa5ad', 150], [1, '#7f8b95', 95]] as const) {
    b.fillStyle = tone;
    for (let x = -20, i = row * 7; x < W; i++) { const w = 50 + ((i * 37) % 60), h = low + ((i * 53) % 70); b.fillRect(x, H - h, w, h); x += w + 4; }
  }
  // the Palace: the wide foot with its wings, the tower stepping in, the clock's square, the spire
  const x = 330;
  b.fillStyle = '#5d6872';
  const tier = (w: number, top: number, bottom: number) => b.fillRect(x - w / 2, top, w, bottom - top);
  tier(300, 500, H); tier(230, 455, 500); tier(118, 235, 460); tier(92, 195, 240); tier(66, 160, 200); tier(42, 132, 165);
  for (const s of [-1, 1]) { b.fillRect(x + s * 128 - 17, 430, 34, 80); b.fillRect(x + s * 52 - 6, 212, 12, 30); }
  b.beginPath(); b.moveTo(x - 9, 134); b.lineTo(x, 28); b.lineTo(x + 9, 134); b.fill();
  b.fillStyle = 'rgba(40,48,56,.35)';
  for (let i = -4; i <= 4; i++) b.fillRect(x + i * 12 - 2, 250, 4, 200);
  b.fillStyle = '#c9c4b2'; b.beginPath(); b.arc(x, 180, 10, 0, 7); b.fill();
  b.fillStyle = '#d8483f'; b.beginPath(); b.arc(x, 28, 3.5, 0, 7); b.fill();
  const haze = b.createLinearGradient(0, 300, 0, H);
  haze.addColorStop(0, 'rgba(200,206,206,0)'); haze.addColorStop(1, 'rgba(200,206,206,.55)');
  b.fillStyle = haze; b.fillRect(0, 300, W, H - 300);
  const drops = Array.from({ length: 70 }, (_, i) => ({ x: (i * 397) % W, v: 26 + ((i * 71) % 90), o: (i * 211) % (H + 80), r: 1.6 + ((i * 13) % 20) / 10 }));
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  const draw = (t: number) => {
    g.drawImage(back, 0, 0);
    for (const d of drops) {
      const y = ((d.o + t * d.v) % (H + 80)) - 40, sway = d.x + Math.sin(y * 0.03 + d.o) * 4;
      g.strokeStyle = 'rgba(235,242,246,.28)'; g.lineWidth = d.r * 0.9;
      g.beginPath(); g.moveTo(sway, y - 34); g.lineTo(sway, y); g.stroke();
      g.fillStyle = 'rgba(245,250,252,.75)'; g.beginPath(); g.arc(sway, y, d.r, 0, 7); g.fill();
    }
    texture.needsUpdate = true;
  };
  draw(0);
  return { texture, draw };
}
