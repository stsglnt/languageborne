import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import type { Test } from '../content/types';
import type { DialogueUI } from './dialogue';
import { clarityAfter, runExam } from './exam';
import { gradeTyped } from './grading';
import { freshSave, GameState } from './state';

const c = indexContent(), exam = c.exam!;

/** answers `right` for each test, in order; everything after the list is right */
function play(answers: boolean[], attempt = 0, mercy = exam.mercy, flags: string[] = []) {
  const asked: string[] = [], said: [string, string, string][] = [], slips: number[] = [];
  let k = 0;
  const ui: DialogueUI = {
    async line(who, pl, en) { said.push([who, pl, en]); },
    async picture() {},
    async choose() { return 0; },
    async test(t: Test) { asked.push(t.id); return answers[k++] ?? true; },
    close() {},
  };
  const g = new GameState(freshSave('t', 0, 0));
  flags.forEach(f => g.set(f));
  return runExam(exam, ui, g, c, { mercy, attempt, names: i => i, slipped: n => slips.push(n) }).then(awake => ({ awake, asked, said, slips, g }));
}

describe('the exam by the bed', () => {
  it('asks who he is first and the name last', async () => {
    const r = await play([]);
    expect(r.awake).toBe(true);
    expect(r.asked.slice(0, 3)).toEqual(['lis-name', 'lis-where', 'lis-what']);
    expect(r.asked.at(-1)).toBe('exam-son');
    expect(r.asked).toHaveLength(12);
    expect(r.said.slice(-2).map(s => s[0])).toEqual(['kuba', 'tata']);
    expect(r.g.s.learned).toEqual(expect.arrayContaining(['szpital', 'udar']));
  });
  it('forgives three mistakes and not a fourth; one more with the whole diary', async () => {
    const no = (n: number) => Array(n).fill(false);
    expect((await play(no(3))).awake).toBe(true);
    const lost = await play(no(4));
    expect(lost.awake).toBe(false);
    expect(lost.asked).toHaveLength(4);
    expect((await play(no(4), 0, exam.pages)).awake).toBe(true);
    expect((await play(no(5), 0, exam.pages)).awake).toBe(false);
  });
  it('their words come apart with every mistake', async () => {
    const whole = (await play([])).said, broken = (await play([false, false, false])).said;
    // (what he says between two questions: about the German teacher)
    const chat = whole.find(s => s[2].includes('German teacher'))!;
    expect(broken.map(s => s[1])).not.toContain(chat[1]);
    expect(broken.some(s => s[0] === 'tata' && s[2] === '')).toBe(true);
    const ks = [0, 1, 2, 3, 4].map(n => clarityAfter(exam, n));
    expect([...ks].sort((a, b) => b - a)).toEqual(ks);
  });
  it('what leads into a question is never misspelled', async () => {
    const said = (await play([false, false, false])).said.map(s => s[1]);
    const leads = exam.steps.flatMap((s, i) => [...(s.tests ? s.lines ?? [] : []), ...(s.tests && exam.steps[i + 1]?.tests && !exam.steps[i + 1].lines ? s.right ?? [] : [])]);
    expect(leads.map(l => l.pl).join()).toContain('Tyle osób tu było');
    // (the first three were answered wrong, so nobody said what follows a right answer there)
    const unsaid = exam.steps.slice(0, 4).flatMap(s => s.right ?? []);
    for (const l of leads) if (!unsaid.includes(l)) expect(said).toContain(l.pl);
    const later = (await play([false, true, true])).said.map(s => s[1]);
    for (const l of exam.steps[2].right!) expect(later).toContain(l.pl);
  });
  it('his father says nothing before he is seen, and what happened reaches him whole', async () => {
    const { said } = await play([false, false, false]);
    const seen = said.findIndex(s => s[1].includes('Przy łóżku siedzi mężczyzna'));
    expect(said.findIndex(s => s[0] === 'tata')).toBeGreaterThan(seen);
    expect(said.map(s => s[1])).toContain('Synku? To ja, tata. Miałeś udar. Mama zadzwoniła po karetkę i przywieźli cię tutaj.');
  });
  it('a new try asks the other versions and does not tell the story again', async () => {
    const a = await play([]), b = await play([], 1);
    expect(b.asked).toHaveLength(a.asked.length);
    expect(b.asked.filter(t => !a.asked.includes(t))).toHaveLength(8);
    expect(b.said.map(s => s[1]).join()).not.toMatch(/Mama zadzwoniła/);
  });
  it('the name is asked until he says it', async () => {
    const r = await play([...Array(11).fill(true), false, false]);
    expect(r.awake).toBe(true);
    expect(r.asked.filter(t => t === 'exam-son')).toHaveLength(3);
    expect(r.said.at(-1)![1]).toBe('Tak. Tak, synku! Kochanie, chodź tu szybko! On mówi!');
  });
  it('nobody says his name in the room before he does, but the dark does', () => {
    const lines = exam.steps.flatMap(s => [...(s.lines ?? []), ...(s.must ? [] : s.right ?? [])]).concat(exam.slip, exam.early);
    for (const l of lines) expect(l.pl).not.toMatch(/Kub/);
    expect(exam.lost.map(l => l.pl).join()).toMatch(/Kuba/);
  });
  it('takes the name in any reasonable form', () => {
    const t = c.tests.get('exam-son')!;
    if (t.type !== 'typed') throw new Error('typed');
    for (const a of ['Kuba', 'kuba!', 'Jakub', 'Mam na imię Kuba.', 'kubus', 'Nazywam się Kuba Wolski']) expect(gradeTyped(a, t.answers, c.meta.diacritics).ok, a).toBe(true);
    for (const a of ['Adam', 'Adam Wolski', 'Wolski']) expect(gradeTyped(a, t.answers, c.meta.diacritics).ok, a).toBe(false);
  });
  it('the first question takes either name down and says of neither whether it is right', () => {
    const t = c.tests.get('lis-name')!;
    if (t.type !== 'typed') throw new Error('typed');
    for (const a of ['Adam Wolski', 'Kuba', 'Nazywam się Kuba Wolski']) expect(gradeTyped(a, t.answers, c.meta.diacritics).ok, a).toBe(true);
    expect(t.explain).toBeUndefined();
  });
  it('what he wrote down on the roof comes back to him, and only that; without it nothing is missing', async () => {
    const ink = async (flags: string[]) => (await play([], 0, exam.mercy, flags)).said.filter(s => s[1].startsWith('Zapisałem atramentem')).map(s => s[1]);
    const each = await Promise.all(exam.theories!.map(t => ink([t.flag])));
    expect(each.map(x => x.length)).toEqual([1, 1, 1]);
    expect(new Set(each.flat()).size).toBe(3);
    expect(await ink([])).toEqual([]);
    expect(exam.theories!.filter(t => t.right).map(t => t.flag)).toEqual(['teoria.chlopiec']);
  });
});
