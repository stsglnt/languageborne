import { describe, expect, it } from 'vitest';
import { gradeOrder, gradeTyped, normalize, shuffle, tiles } from './grading';

const PL = { ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' };

describe('typed answers', () => {
  it('ignores case, punctuation, quotes and spacing', () => {
    expect(normalize('  „Dziękuję  BARDZO!” ')).toBe('dziękuję bardzo');
    expect(gradeTyped('Dziękuję!', ['dziękuję'], PL)).toEqual({ ok: true, exact: true, expected: 'dziękuję' });
  });
  it('accepts any listed answer', () => {
    expect(gradeTyped('dzięki', ['dziękuję', 'dzięki'], PL).ok).toBe(true);
  });
  it('accepts missing diacritics but says so', () => {
    expect(gradeTyped('dziekuje', ['dziękuję'], PL)).toEqual({ ok: true, exact: false, expected: 'dziękuję' });
    expect(gradeTyped('zolty', ['żółty'], PL)).toMatchObject({ ok: true, exact: false });
  });
  it('rejects wrong or empty answers', () => {
    expect(gradeTyped('proszę', ['dziękuję'], PL).ok).toBe(false);
    expect(gradeTyped('   ', ['dziękuję'], PL).ok).toBe(false);
  });
});

describe('word order', () => {
  it('splits the sentence into tiles without the final full stop', () => {
    expect(tiles('Nie jestem stąd.')).toEqual(['Nie', 'jestem', 'stąd']);
  });
  it('grades the picked order', () => {
    expect(gradeOrder(['Nie', 'jestem', 'stąd'], 'Nie jestem stąd.').ok).toBe(true);
    expect(gradeOrder(['jestem', 'Nie', 'stąd'], 'Nie jestem stąd.').ok).toBe(false);
    expect(gradeOrder(['Nie', 'jestem'], 'Nie jestem stąd.').ok).toBe(false);
  });
});

describe('shuffle', () => {
  it('keeps every element', () => {
    const s = shuffle([1, 2, 3, 4, 5]);
    expect([...s].sort()).toEqual([1, 2, 3, 4, 5]);
  });
});

describe('gradeOrder alternatives', () => {
  it('accepts another word order listed in also', () => {
    const a = 'Wciąż mówimy po polsku i będziemy mówić jutro.';
    const also = ['Wciąż mówimy po polsku i jutro będziemy mówić.'];
    expect(gradeOrder('Wciąż mówimy po polsku i jutro będziemy mówić'.split(' '), a, also).ok).toBe(true);
    expect(gradeOrder('mówimy Wciąż po polsku i jutro będziemy mówić'.split(' '), a, also).ok).toBe(false);
  });
});
