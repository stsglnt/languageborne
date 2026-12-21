import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import type { Test } from '../content/types';
import { runDialogue, wordsIn, type DialogueUI } from './dialogue';
import { freshSave, GameState } from './state';

const c = indexContent();

function scriptedUI(answers: Record<string, boolean>): DialogueUI & { lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    async line(_s, pl) { lines.push(pl); },
    async choose() { return 0; },
    async test(t: Test) { return answers[t.id] ?? true; },
    close() {},
  };
}

describe('kiosk keeper dialogue', () => {
  const d = c.dialogues.get('kiosk-keeper')!;
  const names = (id: string) => id;

  it('passing every test gives the ticket', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const ui = scriptedUI({});
    await runDialogue(d, ui, g, c, names);
    expect(g.count('bilet')).toBe(1);
    expect(g.has('centralna.met-kiosk')).toBe(true);
    expect(g.s.slowa).toBe(15);
    expect(g.s.learned).toEqual(expect.arrayContaining(['dzien-dobry', 'jestem', 'stad', 'dziekuje', 'bilet']));
    // the second visit takes the short branch
    const ui2 = scriptedUI({});
    await runDialogue(d, ui2, g, c, names);
    expect(ui2.lines).toHaveLength(1);
    expect(ui2.lines[0]).toMatch(/odpocząć/);
  });

  it('failing the first test ends the talk without rewards', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const path = await runDialogue(d, scriptedUI({ 'greet-reply': false }), g, c, names);
    expect(path.at(-1)).toBe('fail');
    expect(g.has('centralna.met-kiosk')).toBe(false);
    expect(g.count('bilet')).toBe(0);
  });

  it('failing the last test still keeps the ticket (soft cost only)', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const path = await runDialogue(d, scriptedUI({ 'greet-thank-you': false }), g, c, names);
    expect(path.at(-1)).toBe('bye-soft');
    expect(g.count('bilet')).toBe(1);
    expect(g.s.slowa).toBe(12);
  });
});

describe('words in a line', () => {
  it('finds vocabulary, including multi-word phrases', () => {
    expect(wordsIn('Dzień dobry. Gdzie jest peron?', c)).toEqual(expect.arrayContaining(['dzien-dobry', 'gdzie', 'peron']));
    expect(wordsIn('Nie jestem stąd.', c)).toEqual(expect.arrayContaining(['nie', 'jestem', 'stad']));
  });
});

describe('Pan Zenon and the storeroom', () => {
  const d = c.dialogues.get('zenon')!;
  const names = (id: string) => id;

  it('asks for his glasses, then opens the storeroom when you bring them', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    await runDialogue(d, scriptedUI({}), g, c, names);
    expect(g.has('centralna.zenon-asked')).toBe(true);
    expect(g.has('centralna.zenon-done')).toBe(false);
    // without the glasses he only reminds you
    const remind = await runDialogue(d, scriptedUI({}), g, c, names);
    expect(remind.at(-1)).toBe('remind');
    g.give('okulary', 'okulary');
    const path = await runDialogue(d, scriptedUI({}), g, c, names);
    expect(path.at(-1)).toBe('open');
    expect(g.has('centralna.zenon-done')).toBe(true);
    expect(g.count('okulary')).toBe(0);
    expect(g.s.slowa).toBe(20);
  });

  it('still opens it when you answer wrong (a soft cost)', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    g.set('centralna.zenon-asked');
    g.give('okulary', 'okulary');
    const path = await runDialogue(d, scriptedUI({ 'zenon-give': false, 'zenon-where': false }), g, c, names);
    expect(path).toContain('thanks-soft');
    expect(path.at(-1)).toBe('open-soft');
    expect(g.has('centralna.zenon-done')).toBe(true);
  });
});

describe('the bridge terminal', () => {
  const d = c.dialogues.get('bridge-terminal')!;
  const names = (id: string) => id;

  it('opens the bridge after the code and the question', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const path = await runDialogue(d, scriptedUI({}), g, c, names);
    expect(path.at(-1)).toBe('open');
    expect(g.has('srodmiescie.bridge-open')).toBe(true);
  });

  it('refuses a wrong code and keeps the bridge shut', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const path = await runDialogue(d, scriptedUI({ 'bridge-code': false }), g, c, names);
    expect(path.at(-1)).toBe('denied');
    expect(g.has('srodmiescie.bridge-seen')).toBe(true);
    expect(g.has('srodmiescie.bridge-open')).toBe(false);
  });
});
