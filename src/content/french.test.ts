// The French game: the Polish one with French words over it. What is not said in French, what cannot be answered, and whether
// anything Polish was touched.
import { beforeAll, describe, expect, it } from 'vitest';
import { adapt } from './adapt';
import fr from './fr';
import { indexContent, type Content } from './index';
import { validate } from './validate';
import { gradeOrder, gradeTyped, tiles } from '../systems/grading';
import { boardStart, boardTarget, cipherKey, pull, reads, type PuzzleDef } from '../systems/puzzles';
import { formsOf, wordsIn } from '../systems/dialogue';
import { garble, setVoice } from '../systems/aphasia';

const pl = indexContent(), before = JSON.stringify([...pl.maps, ...pl.dialogues, ...pl.tests, ...pl.items, ...pl.puzzles, pl.quests, pl.vocab, pl.voices, pl.exam]);
const missing: string[] = [];
let c: Content;
beforeAll(() => { c = adapt(pl, fr, (where, s) => missing.push(`${where}: ${s}`)); });
const source = Object.entries(import.meta.glob<string>(['../**/*.ts', '!../**/*.test.ts'], { eager: true, query: '?raw', import: 'default' }));

describe('the French game', () => {
  it('says everything the Polish one says, and leaves that one as it is', () => {
    expect(missing).toEqual([]);
    expect(validate(c, [...c.maps.values()]).filter(p => !p.warn)).toEqual([]);
    expect([...c.words.keys()].filter(id => !pl.words.has(id))).toEqual(['voila']);
    expect([...pl.words.keys()].filter(id => !c.words.has(id))).toEqual([]);
    expect(JSON.stringify([...pl.maps, ...pl.dialogues, ...pl.tests, ...pl.items, ...pl.puzzles, pl.quests, pl.vocab, pl.voices, pl.exam])).toBe(before);
  });

  it('says when something is missing', () => {
    const told: string[] = [];
    adapt(pl, { ...fr, strings: {}, levels: fr.levels.slice(1) }, where => told.push(where));
    expect(told.some(w => w.startsWith('map '))).toBe(true);
    expect(told.some(w => w.startsWith('dialogue '))).toBe(true);
    expect(told.some(w => w.startsWith('test '))).toBe(true);
  });

  it('has every fixed text of the interface', () => {
    const asked = source.flatMap(([, s]) => [...s.matchAll(/\b(?:tr|two)\((?:\w+ \? )?(['"`])((?:(?!\1).)*)\1/g)].map(m => m[2]));
    // (and whatever has a Polish letter in it, wherever it stands: it may get to tr() by another way)
    const other = source.filter(([f]) => /^\.\.\/(ui|game|world)\//.test(f)).flatMap(([, s]) => s.split('\n').map(l => l.replace(/(^|\s)\/\/.*$/, '').replace(/^\s*\/?\*.*$/, '')))
      .flatMap(l => [...l.matchAll(/'([^'`$]*[ąćęłńśźżĄĆĘŁŃŚŹŻ][^'`$]*)'/g)].map(m => m[1])).filter(s => !['aą', 'AĄBCĆDEĘFGHIJKLŁMNŃOÓPRSŚTUWYZŹŻ', '10,00 zł'].includes(s));
    expect([...new Set(other)].filter(s => fr.strings[s] === undefined)).toEqual([]);
    expect(asked.length).toBeGreaterThan(80);
    expect([...new Set(asked)].filter(s => fr.strings[s] === undefined)).toEqual([]);
  });

  it('keeps the same walk through every dialogue', () => {
    const shape = (x: Content) => [...x.dialogues].map(([id, d]) => [id, d.start, Object.entries(d.nodes).map(([n, v]) => [n, v.next, v.test, v.pass, v.fail, v.end, v.choices?.map(o => o.next), (v.effects ?? []).filter(e => !e.learn)])]);
    expect(shape(c)).toEqual(shape(pl));
  });

  it('has no Polish left in it', () => {
    const names = /Śródmieście|Wiesław|Wacław|Bronisław|Józef|Róża|Łucja|Puławska|Mokotów|Paweł|kubuś|Gdańsk|Kraków/g;
    const left: string[] = [];
    const look = (x: unknown, where: string) => {
      if (typeof x === 'string') { if (/[ąćęłńóśźż]/i.test(x.replace(names, ''))) left.push(`${where}: ${x}`); } else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) if (!['en', 'exEn', 'hint', 'explain'].includes(k)) look(v, `${where}.${k}`);
    };
    look([...c.dialogues.values()].map(d => Object.entries(d.nodes).map(([n, v]) => [`${d.id}:${n}`, v.say, v.choices?.map(o => o.pl)])), 'dialogue');
    for (const [k, v] of Object.entries({ tests: [...c.tests.values()], vocab: c.vocab, voices: c.voices, exam: c.exam, quests: c.quests, items: [...c.items.values()], puzzles: [...c.puzzles.values()], maps: [...c.maps.values()] })) look(v, k);
    expect(left).toEqual([]);
  });
});

describe('the French exercises', () => {
  it('take each of their own answers, and those without accents', () => {
    const d = c.meta.diacritics;
    for (const t of c.tests.values()) {
      if (t.type === 'typed') for (const a of t.answers) {
        expect(gradeTyped(a, t.answers, d).ok).toBe(true);
        expect(gradeTyped([...a].map(x => d[x] ?? x).join(''), t.answers, d).ok).toBe(true);
      }
      if (t.type === 'order') for (const a of [t.answer, ...(t.also ?? [])]) {
        expect(gradeOrder(tiles(a), t.answer, t.also).ok, a).toBe(true);
        // punctuation that stands alone would be a tile of its own
        expect(tiles(a).every(x => /[\p{L}\d]/u.test(x)), a).toBe(true);
      }
      if (t.type === 'choice') expect(new Set(t.options).size).toBe(t.options.length);
    }
  });

  it('find their words in a line, with or without the article', () => {
    expect(formsOf('la gare / les gares', 'fr')).toContain('gare');
    expect(wordsIn('Je suis à la gare.', c)).toContain('dworzec');
    expect(wordsIn("Vous avez l'antenne ?", c)).toContain('antena');
  });

  it('break like French, never like Polish', () => {
    setVoice('fr');
    try {
      for (const t of ['Bonjour, monsieur. Où est la gare ?', 'VARSOVIE-CENTRALE', 'Les garçons ont oublié les mots.']) for (let k = 0; k < 40; k++) expect(garble(t, k / 60, String(k))).not.toMatch(/[ąćęłńśźż]|sz|cz/i);
    } finally { setVoice('pl'); }
  });
});

it('the French board and wheel can be solved', () => {
  const of = <T extends PuzzleDef['type']>(t: T) => [...c.puzzles.values()].filter(p => p.type === t) as Extract<PuzzleDef, { type: T }>[];
  for (const p of of('board')) {
    const n = p.ring.length, want = boardTarget(p);
    expect(want.every(i => i >= 0) && new Set(p.ring).size === n && p.pulls.length === p.word.length).toBe(true);
    let f = boardStart(p);
    for (let i = 0; i < f.length; i++) { expect(f).not.toEqual(want); while (f[i] !== want[i]) f = pull(f, i, n); }
    expect(f).toEqual(want);
  }
  for (const p of of('cipher')) {
    expect(cipherKey(p)).toBeGreaterThan(0);
    expect([...p.alphabet].filter((_, i) => reads(p, i) === p.text)).toEqual([p.against]);
  }
});
