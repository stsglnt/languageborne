import { describe, expect, it } from 'vitest';
import { around, KeptWords, sentences } from './kept';

const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe('kept words', () => {
  it('keeps a word once, newest first, and lets it go again', () => {
    const store = memory(), k = new KeptWords(store);
    k.add({ w: 'List', say: 'List przyszedł.', en: 'A letter came.' });
    k.add({ w: 'list', say: '', en: '' });
    k.add({ w: 'miasto', say: '', en: '' });
    expect(k.list.map(x => x.w)).toEqual(['miasto', 'List']);
    expect(new KeptWords(store).has('LIST')).toBe(true);
    k.remove('LIST');
    expect(new KeptWords(store).list.map(x => x.w)).toEqual(['miasto']);
  });
  it('takes the list of a save, but an older save without one takes nothing away', () => {
    const k = new KeptWords(memory());
    k.add({ w: 'dom', say: '', en: '' });
    k.adopt(undefined);
    expect(k.has('dom')).toBe(true);
    k.adopt([]);
    expect(k.has('dom')).toBe(false);
  });
  it('finds the sentence around a word and its translation', () => {
    expect(sentences('Ja… ja jestem. „Przyjedź.” Tak!')).toEqual(['Ja… ja jestem.', '„Przyjedź.”', 'Tak!']);
    const pl = 'Tu pada. Tu zawsze pada. Tak.', en = 'It rains here. It always rains here. Yes.';
    expect(around(pl, en, pl.indexOf('zawsze'))).toEqual({ say: 'Tu zawsze pada.', en: 'It always rains here.' });
    expect(around('„Przyjedź. Miasto milczy.”', '“Come. The city is silent.”', 12)).toEqual({ say: 'Miasto milczy.', en: 'The city is silent.' });
    expect(around(pl, 'One sentence.', 0)).toEqual({ say: pl, en: 'One sentence.' });
  });
});
