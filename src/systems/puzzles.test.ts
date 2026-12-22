import { describe, expect, it } from 'vitest';
import { content } from '../content';
import {
  alight, boardStart, boardTarget, candleWay, carved, cipherKey, closeness, powered, pull, quarter, reads, rotate, scramble, swap,
  tangled, touch, TUNED, whole, wired, type PuzzleDef,
} from './puzzles';

const all = [...content().puzzles.values()];
const of = <T extends PuzzleDef['type']>(t: T) => all.filter(p => p.type === t) as Extract<PuzzleDef, { type: T }>[];

describe('the shipped puzzles can be solved, and do not start solved', () => {
  it('has all nine', () => expect(all).toHaveLength(9));

  it('board: the levers, from the left, bring the word home', () => {
    for (const p of of('board')) {
      const n = p.ring.length, want = boardTarget(p);
      expect(want.every(i => i >= 0) && new Set(p.ring).size === n && p.pulls.length === p.word.length).toBe(true);
      let f = boardStart(p);
      expect(f).not.toEqual(want);
      for (let i = 0; i < f.length; i++) while (f[i] !== want[i]) f = pull(f, i, n);
      expect(f).toEqual(want);
    }
  });

  it('pieces: scrambled, every piece there once', () => {
    for (const p of of('pieces')) {
      const s = scramble(p.cols * p.rows, p.turn, p.seed);
      expect(whole(s)).toBe(false);
      expect(s.map(x => x.piece).sort((a, b) => a - b)).toEqual(s.map((_, i) => i));
      if (!p.turn) expect(s.every(x => x.turn === 0)).toBe(true);
    }
    expect(whole(swap(swap(scramble(4, false, 1), 0, 1), 0, 1))).toBe(whole(scramble(4, false, 1)));
    expect(whole([1, 2, 3].reduce(s => rotate(s, 0), [{ piece: 0, turn: 1 }]))).toBe(true);
  });

  it('candles: takes a few touches', () => {
    for (const p of of('candles')) {
      const way = candleWay(p.start)!;
      expect(way.length).toBeGreaterThanOrEqual(3);
      expect(way.reduce(touch, p.start).every(Boolean)).toBe(true);
    }
  });

  it('wave: starts far from tuned, and the ends of the position knob meet', () => {
    for (const p of of('wave')) {
      expect(closeness(p.start, p.target)).toBeLessThan(0.6);
      expect(closeness(p.target, p.target)).toBeGreaterThan(TUNED);
    }
    expect(closeness({ height: 0.5, width: 0.5, shift: 0 }, { height: 0.5, width: 0.5, shift: 1 })).toBe(1);
  });

  it('cipher: only the right setting reads the text', () => {
    for (const p of of('cipher')) {
      expect(cipherKey(p)).toBeGreaterThan(0);
      expect(carved(p)).not.toBe(p.text);
      expect([...p.alphabet].filter((_, i) => reads(p, i) === p.text)).toEqual([p.against]);
    }
  });

  it('wires: lamps at dead ends, all dark at first', () => {
    for (const p of of('wires')) {
      const g = wired(p.size, p.lamps, p.seed), t = tangled(g, p.seed);
      expect(g.lamps).toHaveLength(p.lamps);
      expect(powered(g).size).toBe(p.size * p.size);
      expect(alight(g)).toBe(true);
      expect(g.lamps.some(l => powered(t).has(l))).toBe(false);
      // every piece can be turned home
      expect(t.cells.every((m, i) => [0, 1, 2, 3].some(n => quarter(m, n) === g.cells[i]))).toBe(true);
    }
  });

  it('lock and rhythm stay within their dials and lamps', () => {
    for (const p of of('lock')) expect(p.answer.every(a => a >= 0 && a < p.dials.length)).toBe(true);
    for (const p of of('rhythm')) expect(p.sequence.every(l => l >= 0 && l < 4) && p.from < p.sequence.length).toBe(true);
  });
});
