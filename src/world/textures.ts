// Canvas-drawn textures: windows for housing blocks, neon lettering, propaganda screens. All procedural.
import * as THREE from 'three';

export const NEON: Record<string, number> = { magenta: 0xff3fb4, cyan: 0x3ef0ff, amber: 0xffb347, red: 0xff4a5a, white: 0xe8f0ff, violet: 0x9a6bff };
export const neonColor = (c: string | undefined, fallback = 'cyan') => NEON[c ?? fallback] ?? new THREE.Color(c ?? fallback).getHex();

/** a small seeded random generator, so the same map always looks the same */
export function rng(seed: number) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}

function texture(c: HTMLCanvasElement, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** facade of a concrete housing block: base colour map + emissive map of lit windows */
export function windowsTexture(cols: number, floors: number, seed: number, lit = 0.32, warmth: 'warm' | 'cool' | 'mixed' = 'mixed') {
  const cw = 32, ch = 40;
  const [c, g] = canvas(cols * cw, floors * ch);
  const [e, ge] = canvas(cols * cw, floors * ch);
  const r = rng(seed);
  g.fillStyle = '#5a5268'; g.fillRect(0, 0, c.width, c.height);
  // concrete panels
  for (let f = 0; f < floors; f++) {
    g.fillStyle = f % 2 ? '#4c4558' : '#433d4e';
    g.fillRect(0, f * ch + ch - 6, c.width, 6);
  }
  ge.fillStyle = '#000'; ge.fillRect(0, 0, e.width, e.height);
  const warm = ['#ffcf7a', '#ffb347', '#ffd9a0', '#ff9f5a'];
  const cool = ['#9fd8ff', '#6fa8ff', '#c0e8ff'];
  for (let f = 0; f < floors; f++) for (let x = 0; x < cols; x++) {
    const wx = x * cw + 7, wy = f * ch + 9, ww = cw - 14, wh = ch - 18;
    g.fillStyle = '#0e0b14'; g.fillRect(wx, wy, ww, wh);
    if (r() < lit) {
      const pal = warmth === 'warm' ? warm : warmth === 'cool' ? cool : r() < 0.7 ? warm : cool;
      const col = pal[Math.floor(r() * pal.length)];
      g.fillStyle = col; g.fillRect(wx, wy, ww, wh);
      ge.fillStyle = col; ge.globalAlpha = 0.55 + r() * 0.45; ge.fillRect(wx, wy, ww, wh); ge.globalAlpha = 1;
      // a curtain or a silhouette now and then
      if (r() < 0.3) { ge.fillStyle = 'rgba(0,0,0,0.6)'; ge.fillRect(wx + ww * 0.55, wy, ww * 0.45, wh); }
    }
  }
  const map = texture(c), emissive = texture(e);
  for (const t of [map, emissive]) { t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; }
  return { map, emissive };
}

/** neon lettering on black: use as both map and emissive map */
export function neonText(text: string, color: number, opts: { font?: string; width?: number; height?: number; border?: boolean } = {}) {
  const w = opts.width ?? 512, h = opts.height ?? 128;
  const [c, g] = canvas(w, h);
  g.fillStyle = '#05030a'; g.fillRect(0, 0, w, h);
  const hex = '#' + color.toString(16).padStart(6, '0');
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let size = h * 0.62;
  g.font = `600 ${size}px ${opts.font ?? 'Oswald'}, 'Arial Narrow', sans-serif`;
  while (g.measureText(text).width > w * 0.9 && size > 8) { size -= 2; g.font = `600 ${size}px ${opts.font ?? 'Oswald'}, 'Arial Narrow', sans-serif`; }
  g.shadowColor = hex; g.shadowBlur = h * 0.12;
  g.fillStyle = hex;
  g.fillText(text, w / 2, h / 2 + size * 0.04);
  g.shadowBlur = 0;
  g.fillStyle = '#ffffff'; g.globalAlpha = 0.55;
  g.fillText(text, w / 2, h / 2 + size * 0.04);
  g.globalAlpha = 1;
  if (opts.border) { g.strokeStyle = hex; g.lineWidth = h * 0.05; g.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12); }
  return texture(c);
}

/** LEKSYKON's propaganda screen; call draw(i) to show the i-th line */
export function propagandaScreen(lines: string[]) {
  const [c, g] = canvas(512, 288);
  const tex = texture(c);
  const draw = (i: number, glitch = 0) => {
    g.fillStyle = '#04060c'; g.fillRect(0, 0, 512, 288);
    // scanlines
    g.fillStyle = 'rgba(62,240,255,0.05)';
    for (let y = 0; y < 288; y += 4) g.fillRect(0, y, 512, 1);
    g.fillStyle = '#ff3fb4'; g.font = "600 26px Oswald, 'Arial Narrow', sans-serif"; g.textAlign = 'left';
    g.fillText('LEKSYKON // KOMUNIKAT', 24, 44);
    g.fillStyle = '#3ef0ff'; g.font = "600 46px Oswald, 'Arial Narrow', sans-serif";
    const words = lines[i % lines.length].split(' ');
    let line = '', y = 120;
    for (const w of words) {
      if (g.measureText(line + w).width > 460) { g.fillText(line, 24 + (glitch ? (Math.random() - 0.5) * 12 : 0), y); line = ''; y += 54; }
      line += w + ' ';
    }
    g.fillText(line, 24, y);
    if (glitch) { g.fillStyle = 'rgba(255,63,180,0.35)'; g.fillRect(0, Math.random() * 288, 512, 10 + Math.random() * 20); }
    tex.needsUpdate = true;
  };
  draw(0);
  return { tex, draw };
}

/** square ceramic tiles with grout lines, a little uneven in tone (metro walls, columns, floors); repeat it */
export function tileTexture(base: string, grout: string, seed: number, cells = 8, jitter = 0.06) {
  const s = 256, step = s / cells;
  const [c, g] = canvas(s, s);
  const r = rng(seed);
  const col = new THREE.Color(base);
  for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) {
    const k = 1 + (r() - 0.5) * jitter * 2;
    g.fillStyle = `#${col.clone().multiplyScalar(k).getHexString()}`;
    g.fillRect(x * step, y * step, step, step);
  }
  g.strokeStyle = grout; g.lineWidth = 3;
  for (let i = 0; i <= cells; i++) {
    g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, s); g.stroke();
    g.beginPath(); g.moveTo(0, i * step); g.lineTo(s, i * step); g.stroke();
  }
  // grime collecting low down and in corners
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(20,16,12,${r() * 0.08})`; g.beginPath(); g.arc(r() * s, r() * s, 6 + r() * 30, 0, Math.PI * 2); g.fill(); }
  const t = texture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
