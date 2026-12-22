// How each puzzle looks and is worked by hand: mouse, touch or keys. What a move does is in systems/puzzles.
import { audio } from '../../audio/audio';
import { garble } from '../../systems/aphasia';
import {
  alight, boardStart, boardTarget, candleWay, carved, cipherKey, closeness, mod, powered, pull, quarter, reads, rotate, scramble, swap,
  tangled, touch, TUNED, waveAt, whole, wired, type Piece, type PuzzleDef, type Wave,
} from '../../systems/puzzles';
import { picture } from '../../world/pictures';
import { esc } from '../format';
import type { Table, View } from './window';

type Of<T extends PuzzleDef['type']> = Extract<PuzzleDef, { type: T }>;
type Views = { [T in PuzzleDef['type']]: (p: Of<T>, t: Table) => View };

const all = <T extends HTMLElement>(host: HTMLElement, s: string) => [...host.querySelectorAll<T>(s)];
const same = (a: number[], b: number[]) => a.every((x, i) => x === b[i]);

/** the arrow keys walk over a grid of buttons */
function arrows(e: KeyboardEvent, list: HTMLElement[], cols: number): boolean {
  const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.code];
  if (by === undefined) return false;
  const at = list.indexOf(document.activeElement as HTMLElement), to = at < 0 ? 0 : at + by;
  if (at >= 0 && Math.abs(by) === 1 && Math.floor(to / cols) !== Math.floor(at / cols)) return true;
  list[to]?.focus();
  return true;
}

export const views: Views = {
  lock(p, t) {
    const n = p.dials.length;
    let at = (t.saved as number[]) ?? p.answer.map(() => 0);
    t.host.innerHTML = `<div class="lock">${at.map((_, i) => `<div class="dial"><button data-i="${i}" data-by="-1" aria-label="${i + 1}: wstecz">▲</button><div class="drum" data-d="${i}" aria-live="polite"></div><button data-i="${i}" data-by="1" aria-label="${i + 1}: dalej">▼</button></div>`).join('')}</div>`;
    const draw = () => all(t.host, '[data-d]').forEach((d, i) => {
      d.innerHTML = `<i>${esc(p.dials[mod(at[i] - 1, n)])}</i><b>${esc(p.dials[at[i]])}</b><i>${esc(p.dials[mod(at[i] + 1, n)])}</i>`;
    });
    const set = (next: number[]) => { at = next; t.keep(at); draw(); if (same(at, p.answer)) { audio.play('gate'); t.solved(); } };
    all<HTMLButtonElement>(t.host, 'button').forEach(b => { b.onclick = () => { audio.play('click'); set(at.map((x, i) => (i === Number(b.dataset.i) ? mod(x + Number(b.dataset.by), n) : x))); }; });
    all(t.host, '.drum').forEach((d, i) => { d.onwheel = e => { e.preventDefault(); audio.play('click'); set(at.map((x, k) => (k === i ? mod(x + Math.sign(e.deltaY), n) : x))); }; });
    draw();
    return { solve: () => set([...p.answer]), key: e => arrows(e, all(t.host, 'button').sort((a, b) => Number(a.dataset.by) - Number(b.dataset.by)), at.length) };
  },

  board(p, t) {
    const want = boardTarget(p), n = p.ring.length;
    let f = (t.saved as number[]) ?? boardStart(p);
    t.host.innerHTML = `<div class="board"><div class="flaps">${f.map(() => '<span class="flap"></span>').join('')}</div><div class="levers">${f.map((_, i) => `<button data-i="${i}" aria-label="dźwignia ${i + 1}"><i></i></button>`).join('')}</div><div class="departs"></div></div>`;
    const flaps = all(t.host, '.flap');
    const draw = (from?: number[]) => flaps.forEach((el, i) => {
      if (from && from[i] === f[i]) return;
      el.textContent = p.ring[f[i]];
      el.classList.remove('turn'); void el.offsetWidth; if (from) el.classList.add('turn');
    });
    const done = () => { t.host.querySelector('.departs')!.textContent = p.done; for (let k = 0; k < 9; k++) setTimeout(() => audio.play('click', 0.8), k * 55); t.solved(); };
    all<HTMLButtonElement>(t.host, '[data-i]').forEach(b => {
      b.onclick = () => {
        const was = f;
        f = pull(f, Number(b.dataset.i), n);
        b.classList.remove('pull'); void b.offsetWidth; b.classList.add('pull');
        audio.play('switch'); t.keep(f); draw(was);
        if (same(f, want)) done();
      };
    });
    draw();
    return { solve: () => { const was = f; f = want; draw(was); done(); }, key: e => arrows(e, all(t.host, 'button'), f.length) };
  },

  pieces(p, t) {
    const n = p.cols * p.rows, src = picture(p.picture), url = src.toDataURL('image/jpeg', 0.9);
    let s = (t.saved as Piece[]) ?? scramble(n, p.turn, p.seed), held: number | null = null;
    t.host.innerHTML = `<div class="pieces ${p.picture}" style="--cols:${p.cols};aspect-ratio:${src.width}/${src.height};--ar:${src.width / src.height}">${s.map((_, i) => `<button data-i="${i}" aria-label="miejsce ${i + 1}"><i></i></button>`).join('')}</div>`;
    const spots = all<HTMLButtonElement>(t.host, '[data-i]');
    const pct = (k: number, of: number) => (of > 1 ? (k / (of - 1)) * 100 : 0);
    spots.forEach(b => { const i = b.firstElementChild as HTMLElement; i.style.backgroundImage = `url(${url})`; i.style.backgroundSize = `${p.cols * 100}% ${p.rows * 100}%`; });
    const draw = () => spots.forEach((b, i) => {
      const el = b.firstElementChild as HTMLElement, x = s[i];
      el.style.backgroundPosition = `${pct(x.piece % p.cols, p.cols)}% ${pct(Math.floor(x.piece / p.cols), p.rows)}%`;
      el.style.transform = x.turn ? `rotate(${x.turn * 90}deg)` : '';
      b.classList.toggle('held', held === i);
    });
    const set = (next: Piece[]) => { s = next; t.keep(s); draw(); if (whole(s)) t.solved(); };
    const turn = (i: number) => { if (p.turn) { audio.play('page', 0.7); set(rotate(s, i)); } };
    const trade = (a: number, b: number) => { audio.play(p.turn ? 'page' : 'tick'); set(swap(s, a, b)); };
    /** pick one up, put it where another lies (keys, or a tap on a shelf that has nothing to turn) */
    const pick = (i: number) => { if (held === null) { held = i; draw(); } else { const a = held; held = null; if (a !== i) trade(a, i); else draw(); } };
    spots.forEach((b, i) => {
      b.onpointerdown = e => {
        if (e.button) return;
        e.preventDefault(); b.focus({ preventScroll: true }); b.setPointerCapture(e.pointerId);
        const x0 = e.clientX, y0 = e.clientY, el = b.firstElementChild as HTMLElement;
        let moved = false;
        b.onpointermove = m => {
          const dx = m.clientX - x0, dy = m.clientY - y0;
          if (!moved && Math.hypot(dx, dy) < 8) return;
          moved = true; b.classList.add('drag'); el.style.translate = `${dx}px ${dy}px`;
        };
        const drop = (u: PointerEvent, ok: boolean) => {
          b.onpointermove = b.onpointerup = b.onpointercancel = null;
          b.classList.remove('drag'); el.style.translate = '';
          if (!ok) return;
          if (!moved) { if (p.turn) turn(i); else pick(i); return; }
          const to = spots.findIndex(o => { const r = o.getBoundingClientRect(); return u.clientX >= r.left && u.clientX < r.right && u.clientY >= r.top && u.clientY < r.bottom; });
          held = null;
          if (to >= 0 && to !== i) trade(i, to); else draw();
        };
        b.onpointerup = u => drop(u, true);
        b.onpointercancel = u => drop(u, false);
      };
    });
    draw();
    return {
      solve: () => { held = null; set(s.map((_, piece) => ({ piece, turn: 0 }))); },
      key: e => {
        const i = spots.indexOf(document.activeElement as HTMLButtonElement);
        if (i >= 0 && e.code === 'Space') { pick(i); return true; }
        if (i >= 0 && (e.code === 'Enter' || e.code === 'KeyR')) { if (p.turn) turn(i); else pick(i); return true; }
        return arrows(e, spots, p.cols);
      },
    };
  },

  candles(p, t) {
    let c = (t.saved as number[]) ?? [...p.start];
    t.host.innerHTML = `<div class="candles">${c.map((_, i) => `<button data-i="${i}" style="--d:${(i * 0.37) % 1}s;--h:${[92, 70, 104, 80, 98, 66, 88][i % 7]}px"><span class="flame"></span><span class="wick"></span><span class="wax"></span></button>`).join('')}</div>`;
    const list = all<HTMLButtonElement>(t.host, 'button');
    const draw = () => list.forEach((b, i) => { b.classList.toggle('lit', !!c[i]); b.setAttribute('aria-pressed', String(!!c[i])); b.setAttribute('aria-label', `świeczka ${i + 1}`); });
    const press = (i: number) => { c = touch(c, i); audio.play('match'); t.keep(c); draw(); if (c.every(Boolean)) t.solved(); };
    list.forEach((b, i) => { b.onclick = () => press(i); });
    draw();
    let timers: number[] = [];
    return {
      solve: () => { timers = (candleWay(c) ?? []).map((i, k) => window.setTimeout(() => press(i), k * 450)); },
      key: e => arrows(e, list, c.length),
      dispose: () => timers.forEach(clearTimeout),
    };
  },

  wave(p, t) {
    let w: Wave = (t.saved as Wave) ?? { ...p.start }, raf = 0, near = 0, hiss = 0, last = performance.now(), over = false;
    const knobs: [keyof Wave, string, string][] = [['width', 'szerokość', 'width'], ['height', 'wysokość', 'height'], ['shift', 'miejsce', 'position']];
    t.host.innerHTML = `<div class="radio"><canvas width="840" height="300"></canvas><p class="voice-line"><span></span><small lang="en"></small></p><div class="knobs">${knobs.map(([k, pl, en]) => `<label>${pl} <small lang="en">${en}</small><input type="range" min="0" max="1" step="0.01" data-k="${k}"></label>`).join('')}</div></div>`;
    const g = t.host.querySelector('canvas')!.getContext('2d')!, say = t.host.querySelector<HTMLElement>('.voice-line span')!, en = t.host.querySelector<HTMLElement>('.voice-line small')!;
    const inputs = all<HTMLInputElement>(t.host, 'input');
    const show = () => inputs.forEach(i => { i.value = String(w[i.dataset.k as keyof Wave]); });
    inputs.forEach(i => { i.oninput = () => { if (!over) { w = { ...w, [i.dataset.k!]: Number(i.value) }; t.keep(w); } }; });
    let spoken = '';
    const line = (of: Wave, color: string, width: number, noise: number, time: number) => {
      g.strokeStyle = color; g.lineWidth = width; g.beginPath();
      for (let x = 0; x <= 840; x += 4) { const y = 150 - 128 * waveAt(of, x / 840) + noise * 26 * Math.sin(x * 1.7 + time * 31) * Math.sin(x * 0.31 + time * 17); if (x) g.lineTo(x, y); else g.moveTo(x, y); }
      g.stroke();
    };
    const step = () => {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000), k = closeness(w, p.target);
      last = now;
      g.fillStyle = '#06130c'; g.fillRect(0, 0, 840, 300);
      g.strokeStyle = 'rgba(90,190,130,.13)'; g.lineWidth = 1;
      for (let x = 0; x <= 840; x += 60) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 300); g.stroke(); }
      for (let y = 30; y < 300; y += 60) { g.beginPath(); g.moveTo(0, y); g.lineTo(840, y); g.stroke(); }
      g.setLineDash([14, 9]); line(p.target, 'rgba(110,190,140,.55)', 9, 0, 0); g.setLineDash([]);
      g.shadowColor = '#7dffb0'; g.shadowBlur = 14; line(w, '#a6ffc8', 3.5, 1 - k, now / 1000); g.shadowBlur = 0;
      // the voice comes out of the hiss as the waves come together
      const text = k < 0.5 ? '…szszsz…' : garble(p.voice, over ? 1 : Math.min(1, (k - 0.5) / 0.44));
      if (text !== spoken) { spoken = text; say.textContent = text; en.textContent = k >= TUNED || over ? p.voiceEn : ''; }
      hiss -= dt;
      if (hiss <= 0) { hiss = 0.5; if (k < TUNED) audio.play('hiss', 1.2 - k); }
      near = k >= TUNED ? near + dt : 0;
      if (near > 0.7 && !over) { over = true; w = { ...p.target }; show(); t.solved(); }
      raf = requestAnimationFrame(step);
    };
    show(); step();
    return { solve: () => { w = { ...p.target }; show(); }, dispose: () => cancelAnimationFrame(raf) };
  },

  cipher(p, t) {
    const n = p.alphabet.length, key = cipherKey(p), deg = 360 / n;
    let at = (t.saved as number) ?? 0, timer = 0;
    const ring = (r: number, size: number) => [...p.alphabet].map((l, i) => `<text transform="rotate(${i * deg}) translate(0 ${-r})" font-size="${size}">${l}</text>`).join('');
    t.host.innerHTML = `<div class="wheel"><button data-by="-1" aria-label="w lewo">↺</button>
      <svg viewBox="-260 -260 520 520" role="img" aria-label="koło liter"><circle class="stone" r="254"/><circle class="stone in" r="186"/><g>${ring(216, 30)}</g>
      <g class="inner"><circle class="grab" r="184"/>${ring(152, 25)}<path class="mark" d="M0 -184 l-9 14 h18 z"/><circle class="hub" r="112"/></g></svg>
      <button data-by="1" aria-label="w prawo">↻</button></div>
      <div class="carved"><span>${esc(carved(p))}</span><b aria-live="polite"></b></div>`;
    const svg = t.host.querySelector('svg')!, inner = t.host.querySelector<SVGGElement>('.inner')!, out = t.host.querySelector<HTMLElement>('.carved b')!;
    const draw = () => { inner.style.transform = `rotate(${at * deg}deg)`; out.textContent = reads(p, at); };
    const set = (next: number) => {
      if (next === at) return;
      at = next; audio.play('click'); t.keep(at); draw();
      clearTimeout(timer);
      // it has to come to rest there: spinning past doesn't count
      if (mod(at, n) === key) timer = window.setTimeout(() => { audio.play('gate'); out.insertAdjacentHTML('afterend', `<small lang="en">${esc(p.textEn)}</small>`); t.solved(); }, 700);
    };
    all<HTMLButtonElement>(t.host, 'button').forEach(b => { b.onclick = () => set(at + Number(b.dataset.by)); });
    const angle = (e: PointerEvent) => { const r = svg.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI; };
    svg.onpointerdown = e => {
      svg.setPointerCapture(e.pointerId);
      let was = angle(e), sum = at * deg;
      svg.onpointermove = m => { const a = angle(m); sum += mod(a - was + 180, 360) - 180; was = a; set(Math.round(sum / deg)); };
      svg.onpointerup = svg.onpointercancel = () => { svg.onpointermove = null; };
    };
    draw();
    return {
      solve: () => { if (mod(at, n) !== key) set(at + mod(key - at, n)); },
      key: e => { const by = { ArrowLeft: -1, ArrowRight: 1 }[e.code]; if (by) set(at + by); return !!by; },
      dispose: () => clearTimeout(timer),
    };
  },

  wires(p, t) {
    const home = wired(p.size, p.lamps, p.seed), base = tangled(home, p.seed);
    let turns = (t.saved as number[]) ?? base.cells.map(() => 0);
    const grid = () => ({ ...base, cells: base.cells.map((m, i) => quarter(m, turns[i])) });
    const arm = ['M50 50V0', 'M50 50H100', 'M50 50V100', 'M50 50H0'];
    t.host.innerHTML = `<div class="wires" style="--cols:${p.size}">${base.cells.map((m, i) => `<button data-i="${i}" aria-label="przewód ${i + 1}"><svg viewBox="0 0 100 100"><g>${arm.filter((_, s) => m & (1 << s)).map(d => `<path class="under" d="${d}"/>`).join('')}${arm.filter((_, s) => m & (1 << s)).map(d => `<path class="wire" d="${d}"/>`).join('')}<circle class="joint" cx="50" cy="50" r="9"/></g>${
      i === base.plug ? '<g class="plug"><rect x="28" y="28" width="44" height="44" rx="6"/><path d="M54 33 42 53h9l-5 15 13-21h-9z"/></g>' : base.lamps.includes(i) ? '<g class="bulb"><circle cx="50" cy="50" r="25"/><path d="M41 57c0-9 4-13 4-13l5 7 5-7s4 4 4 13"/></g>' : ''}</svg></button>`).join('')}</div>`;
    const list = all<HTMLButtonElement>(t.host, 'button');
    let lit = -1;
    const draw = () => {
      const on = powered(grid());
      list.forEach((b, i) => { b.classList.toggle('on', on.has(i)); b.querySelector<SVGGElement>('g')!.style.transform = `rotate(${turns[i] * 90}deg)`; });
      const now = base.lamps.filter(l => on.has(l)).length;
      if (lit >= 0 && now > lit) audio.play('coin');
      lit = now;
    };
    const set = (next: number[]) => { turns = next; t.keep(turns); draw(); if (alight(grid())) t.solved(); };
    list.forEach((b, i) => { b.onclick = () => { audio.play('switch', 0.7); set(turns.map((x, k) => (k === i ? x + 1 : x))); }; });
    draw();
    return {
      solve: () => set(turns.map((x, i) => { while (quarter(base.cells[i], x) !== home.cells[i]) x++; return x; })),
      key: e => arrows(e, list, p.size),
    };
  },

  rhythm(p, t) {
    const NOTES = [392, 493.88, 587.33, 783.99], BEAT = 830;
    let round = (t.saved as number) ?? p.from, got = 0, listening = false, timers: number[] = [];
    const later = (ms: number, f: () => void) => { timers.push(window.setTimeout(f, ms)); };
    t.host.innerHTML = `<div class="rhythm"><div class="lamps">${NOTES.map((_, i) => `<button data-i="${i}"><i></i><b>${i + 1}</b></button>`).join('')}</div><div class="beats" aria-hidden="true"></div><button class="again" data-again>jeszcze raz <small lang="en">again</small></button></div>`;
    const lamps = all<HTMLButtonElement>(t.host, '[data-i]'), beats = t.host.querySelector<HTMLElement>('.beats')!;
    const flash = (i: number, ms = 420) => { lamps[i].classList.add('on'); audio.note(NOTES[i]); later(ms, () => lamps[i].classList.remove('on')); };
    const draw = () => { beats.innerHTML = p.sequence.map((_, i) => `<i class="${i < got ? 'got' : i < round ? 'now' : ''}"></i>`).join(''); t.host.firstElementChild!.classList.toggle('watch', !listening); };
    const play = (wait = 700) => {
      timers.forEach(clearTimeout); timers = [];
      lamps.forEach(l => l.classList.remove('on', 'wrong'));
      listening = false; got = 0; draw();
      p.sequence.slice(0, round).forEach((l, k) => later(wait + k * BEAT, () => flash(l)));
      later(wait + round * BEAT - 250, () => { listening = true; draw(); });
    };
    const press = (i: number) => {
      if (!listening) return;
      if (i !== p.sequence[got]) { listening = false; lamps[i].classList.add('wrong'); audio.play('bad', 0.5); draw(); later(900, () => play(500)); return; }
      flash(i, 260); got++; draw();
      if (got < round) return;
      listening = false;
      if (round >= p.sequence.length) { t.solved(); return; }
      round++; t.keep(round); later(700, () => play(400));
    };
    lamps.forEach((b, i) => { b.onclick = () => press(i); });
    t.host.querySelector<HTMLButtonElement>('[data-again]')!.onclick = () => play(300);
    play(1000);
    return {
      solve: () => { timers.forEach(clearTimeout); listening = false; got = round = p.sequence.length; draw(); lamps.forEach(l => l.classList.add('on')); t.solved(); },
      key: e => { const k = Number(e.key); if (k >= 1 && k <= 4) { if (!e.repeat) press(k - 1); return true; } return arrows(e, lamps, 4); },
      dispose: () => timers.forEach(clearTimeout),
    };
  },
};
