// The rules of the puzzles you inspect (docs/puzzles.md), as plain functions with no screen: what a move does, when
// it is solved, how it is scrambled so that it can always be solved.
import type { Condition, Effect } from '../content/types';

interface PuzzleBase {
  id: string;
  /** what it is, over the puzzle */
  title: string; en: string;
  /** a line written on the thing itself: the clue */
  clue?: string; clueEn?: string;
  /** a nudge, then a clearer pointer; never the answer itself */
  hints: { pl: string; en: string }[];
  /** set when solved */
  flag: string;
  /** already past what it opens (an older save): counts as solved when any of these holds */
  past?: Condition[];
  /** what it gives; words in `learn` are shown on cards, items by name */
  reward: Effect[];
  /** narrator node read afterwards */
  after?: string;
}
/** dials that carry words */
export interface LockPuzzle extends PuzzleBase { type: 'lock'; dials: string[]; answer: number[] }
/** letter flaps; a lever turns its own flap and the next one */
export interface BoardPuzzle extends PuzzleBase { type: 'board'; ring: string; word: string; pulls: number[]; done: string }
/** a picture in pieces: turn (`turn: true`) and swap them */
export interface PiecesPuzzle extends PuzzleBase { type: 'pieces'; picture: 'tram-map' | 'skyline'; cols: number; rows: number; turn: boolean; seed: number }
/** touching a candle changes it and its neighbours */
export interface CandlesPuzzle extends PuzzleBase { type: 'candles'; start: number[] }
/** three knobs (0..1): height, width, position */
export interface WavePuzzle extends PuzzleBase { type: 'wave'; target: Wave; start: Wave; voice: string; voiceEn: string }
/** a letter wheel: the inner ring's A set against `against` reads `text` */
export interface CipherPuzzle extends PuzzleBase { type: 'cipher'; alphabet: string; text: string; textEn: string; against: string }
/** wires on a grid, from a plug to the lamps */
export interface WiresPuzzle extends PuzzleBase { type: 'wires'; size: number; seed: number; lamps: number }
/** repeat what the lamps do */
export interface RhythmPuzzle extends PuzzleBase { type: 'rhythm'; sequence: number[]; from: number }
export type PuzzleDef = LockPuzzle | BoardPuzzle | PiecesPuzzle | CandlesPuzzle | WavePuzzle | CipherPuzzle | WiresPuzzle | RhythmPuzzle;

export const mod = (a: number, n: number) => ((a % n) + n) % n;

function rng(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- the departures board ----------
export const boardTarget = (p: BoardPuzzle) => [...p.word].map(l => p.ring.indexOf(l));
export function pull(flaps: number[], lever: number, ring: number, by = 1): number[] {
  return flaps.map((f, i) => (i === lever || i === lever + 1 ? mod(f + by, ring) : f));
}
/** the word with each lever pulled back `pulls` times: pulling them again brings it home */
export const boardStart = (p: BoardPuzzle) => p.pulls.reduce((f, n, i) => pull(f, i, p.ring.length, -n), boardTarget(p));

// ---------- a picture in pieces ----------
/** at each place: which piece lies there and how many quarter turns it is off */
export interface Piece { piece: number; turn: number }
export function scramble(n: number, turn: boolean, seed: number): Piece[] {
  const r = rng(seed), a = Array.from({ length: n }, (_, piece) => ({ piece, turn: turn && r() < 0.6 ? 1 + Math.floor(r() * 3) : 0 }));
  for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export const swap = (s: Piece[], a: number, b: number) => s.map((p, i) => (i === a ? s[b] : i === b ? s[a] : p));
export const rotate = (s: Piece[], at: number) => s.map((p, i) => (i === at ? { ...p, turn: (p.turn + 1) % 4 } : p));
export const whole = (s: Piece[]) => s.every((p, i) => p.piece === i && p.turn === 0);

// ---------- candles ----------
export const touch = (c: number[], at: number) => c.map((x, i) => (Math.abs(i - at) <= 1 ? 1 - x : x));
/** the fewest touches that light them all, or null (the tests ask it whether a start can be solved) */
export function candleWay(c: number[]): number[] | null {
  let best: number[] | null = null;
  for (let m = 0; m < 1 << c.length; m++) {
    const way = c.map((_, i) => i).filter(i => m & (1 << i));
    if ((!best || way.length < best.length) && way.reduce(touch, c).every(Boolean)) best = way;
  }
  return best;
}

// ---------- the radio ----------
export interface Wave { height: number; width: number; shift: number }
/** height, how wide one wave is, and how far to the right it stands (in cycles): each knob does what it says */
export const waveAt = (w: Wave, x: number) => (0.18 + 0.72 * w.height) * Math.sin(2 * Math.PI * ((4.5 - 3 * w.width) * x - w.shift));
/** 0 (nothing alike) .. 1 (the same) */
export function closeness(a: Wave, b: Wave): number {
  const d = Math.abs(a.shift - b.shift) % 1;
  const off = Math.hypot(a.height - b.height, (a.width - b.width) * 1.4, Math.min(d, 1 - d) * 1.6);
  return Math.max(0, 1 - off);
}
export const TUNED = 0.94;

// ---------- the letter wheel ----------
export const cipherKey = (p: CipherPuzzle) => p.alphabet.indexOf(p.against);
const shiftText = (text: string, abc: string, by: number) => [...text].map(l => { const i = abc.indexOf(l); return i < 0 ? l : abc[mod(i + by, abc.length)]; }).join('');
/** what is carved in the stone */
export const carved = (p: CipherPuzzle) => shiftText(p.text, p.alphabet, cipherKey(p));
/** what it reads with the inner A against the outer letter number `at` */
export const reads = (p: CipherPuzzle, at: number) => shiftText(carved(p), p.alphabet, -at);

// ---------- wires ----------
/** sides a piece connects: up 1, right 2, down 4, left 8 */
export interface Grid { size: number; cells: number[]; plug: number; lamps: number[] }
const SIDES = [[0, -1], [1, 0], [0, 1], [-1, 0]];
export const quarter = (m: number, n = 1) => { for (let i = 0; i < mod(n, 4); i++) m = ((m << 1) | (m >> 3)) & 15; return m; };
const next = (size: number, i: number, side: number) => {
  const x = (i % size) + SIDES[side][0], y = Math.floor(i / size) + SIDES[side][1];
  return x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x;
};
/** wires that all join up: a random tree over the whole grid, the lamps at dead ends far from the plug */
export function wired(size: number, lamps: number, seed: number): Grid {
  const r = rng(seed), cells = Array<number>(size * size).fill(0), plug = Math.floor(size / 2) * size, far = new Map([[plug, 0]]);
  // grows from its newest end, and now and then from anywhere: long runs with a few branches
  const live = [plug];
  while (live.length) {
    const k = r() < 0.7 ? live.length - 1 : Math.floor(r() * live.length), at = live[k];
    const open = [0, 1, 2, 3].filter(s => { const n = next(size, at, s); return n >= 0 && !far.has(n); });
    if (!open.length) { live.splice(k, 1); continue; }
    const s = open[Math.floor(r() * open.length)], n = next(size, at, s);
    cells[at] |= 1 << s; cells[n] |= 1 << ((s + 2) % 4);
    far.set(n, far.get(at)! + 1);
    live.push(n);
  }
  const ends = cells.map((_, i) => i).filter(i => i !== plug && [1, 2, 4, 8].includes(cells[i])).sort((a, b) => far.get(b)! - far.get(a)!);
  return { size, cells, plug, lamps: ends.slice(0, lamps) };
}
export function powered(g: Grid): Set<number> {
  const on = new Set([g.plug]), todo = [g.plug];
  while (todo.length) {
    const i = todo.pop()!;
    for (let s = 0; s < 4; s++) {
      const n = next(g.size, i, s);
      if (n < 0 || on.has(n) || !(g.cells[i] & (1 << s)) || !(g.cells[n] & (1 << ((s + 2) % 4)))) continue;
      on.add(n); todo.push(n);
    }
  }
  return on;
}
export const alight = (g: Grid) => { const on = powered(g); return g.lamps.every(l => on.has(l)); };
/** the same wires turned any way, with every lamp dark */
export function tangled(g: Grid, seed: number): Grid {
  const r = rng(seed + 7);
  for (;;) { const t = { ...g, cells: g.cells.map(m => quarter(m, Math.floor(r() * 4))) }; if (!t.lamps.some(l => powered(t).has(l))) return t; }
}
