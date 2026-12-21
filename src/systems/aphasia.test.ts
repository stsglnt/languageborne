import { describe, expect, it } from 'vitest';
import { clarityOf, forgotten, garble, jargon, paraphasia } from './aphasia';

const SIGN = 'WYJŚCIE DO MIASTA. Peron 2, tor 4.';
const LINE = 'Dzień dobry. Rzadko ktoś tu jeszcze mówi po polsku.';

describe('garble', () => {
  it('leaves text alone at full clarity', () => {
    expect(garble(LINE, 1)).toBe(LINE);
  });

  it('is deterministic', () => {
    expect(garble(LINE, 0.2, 'x')).toBe(garble(LINE, 0.2, 'x'));
  });

  it('breaks most words at low clarity', () => {
    const a = LINE.match(/\p{L}+/gu)!, b = garble(LINE, 0.05).match(/\p{L}+/gu)!;
    expect(b.length).toBe(a.length);
    expect(a.filter((w, i) => w === b[i]).length).toBeLessThan(3);
  });

  it('keeps numbers, punctuation and casing', () => {
    const g = garble(SIGN, 0.1);
    expect(g).toMatch(/\. \S+ 2, \S+ 4\.$/);
    expect(g.split(' ')[0]).toBe(g.split(' ')[0].toUpperCase());
  });

  it('a word right at some clarity stays right above it', () => {
    const words = (s: string) => s.match(/\p{L}+/gu)!;
    const truth = words(LINE);
    for (let c = 0; c < 1; c += 0.05) {
      const now = words(garble(LINE, c)), later = words(garble(LINE, c + 0.05));
      now.forEach((w, i) => { if (w === truth[i]) expect(later[i]).toBe(truth[i]); });
    }
  });

  it('is nearly right near the end', () => {
    const a = LINE.match(/\p{L}+/gu)!, b = garble(LINE, 0.88).match(/\p{L}+/gu)!;
    expect(a.filter((w, i) => w !== b[i]).length).toBeLessThanOrEqual(2);
  });
});

describe('slips', () => {
  it('jargon is a non-word of similar length', () => {
    const j = jargon('dworzec', 7);
    expect(j).not.toBe('dworzec');
    expect(Math.abs(j.length - 7)).toBeLessThanOrEqual(1);
  });
  it('a paraphasia changes the word a little', () => {
    for (let s = 0; s < 20; s++) {
      const p = paraphasia('bilet', s);
      expect(p).not.toBe('bilet');
      expect(Math.abs(p.length - 5)).toBeLessThanOrEqual(1);
    }
  });
  it('the forgotten keep coming back to one word', () => {
    expect(forgotten('Bilet. Proszę pokazać bilet.').toLowerCase().match(/pokazać/g)!.length).toBeGreaterThan(1);
  });
});

describe('clarityOf', () => {
  const rec = { start: 0.1, flags: ['a', 'b', 'c'] };
  it('rises with flags', () => {
    expect(clarityOf(() => false, rec)).toBeCloseTo(0.1);
    expect(clarityOf(f => f === 'a', rec)).toBeCloseTo(0.4);
    expect(clarityOf(() => true, rec)).toBe(1);
    expect(clarityOf(() => false)).toBe(1);
  });
});
