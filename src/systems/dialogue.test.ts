import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import type { Test } from '../content/types';
import { AGAIN, runDialogue, wordsIn, type DialogueUI } from './dialogue';
import { tramSpeed } from '../game/tramspeed';
import { beenAcross, freshSave, GameState } from './state';

const c = indexContent();

function scriptedUI(answers: Record<string, boolean>): DialogueUI & { lines: string[] } {
  const lines: string[] = [];
  return {
    lines,
    async line(_s, pl) { lines.push(pl); },
    async picture(_i, pl) { lines.push(pl); },
    // (after a wrong answer he leaves: the same answers would only be wrong again)
    async choose(o) { return o === AGAIN ? 1 : 0; },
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
    expect(ui2.lines).toHaveLength(2);
    expect(ui2.lines[0]).toMatch(/odpocząć/);
    expect(ui2.lines[1]).toMatch(/Odważny/);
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

describe('a mistake', () => {
  const d = c.dialogues.get('kiosk-keeper')!, names = (id: string) => id;
  /** wrong the first `times` times at `test`; after a mistake he tries again (0) or leaves (1) */
  const clumsy = (test: string, times: number, then: 0 | 1) => {
    const ui = scriptedUI({}), asked: string[] = [];
    return Object.assign(ui, { asked, async choose(o: unknown) { return o === AGAIN ? then : 0; }, async test(t: Test) { asked.push(t.id); return t.id !== test || times-- <= 0; } });
  };

  it('is put right at the same question', async () => {
    const g = new GameState(freshSave('t', 0, 0)), ui = clumsy('intro-not-from-here', 2, 0);
    await runDialogue(d, ui, g, c, names);
    expect(ui.asked).toEqual(['greet-reply', 'intro-not-from-here', 'intro-not-from-here', 'intro-not-from-here', 'greet-thank-you']);
    expect(g.count('bilet')).toBe(1);
    expect(g.s.resume).toEqual({});
  });

  it('is where the talk goes on when he comes back, also from a save', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    await runDialogue(d, clumsy('intro-not-from-here', 1, 1), g, c, names);
    const later = new GameState(JSON.parse(JSON.stringify(g.s))), ui = clumsy('', 0, 0);
    await runDialogue(d, ui, later, c, names);
    expect(ui.asked).toEqual(['intro-not-from-here', 'greet-thank-you']);
    expect(later.count('bilet')).toBe(1);
  });

  it('is forgotten once the talk would begin elsewhere', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    await runDialogue(d, clumsy('intro-not-from-here', 1, 1), g, c, names);
    g.set('centralna.met-kiosk');
    const ui = clumsy('', 0, 0);
    await runDialogue(d, ui, g, c, names);
    expect(ui.asked).toEqual([]);
  });

  it('never ends the Voice, and the drip stand stays what it is', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    await runDialogue(c.dialogues.get('glos')!, clumsy('glos-tongue', 1, 1), g, c, names);
    expect(g.has('palac.stand-seen')).toBe(true);
    const ui = clumsy('', 0, 0);
    await runDialogue(c.dialogues.get('glos')!, ui, g, c, names);
    expect(ui.asked).toEqual(['glos-tongue', 'glos-give']);
    expect(g.has('palac.glos-restored')).toBe(true);
  });
});

describe('what is said and what is only thought', () => {
  it('nobody announces that something opened: the game tells it apart from the talk', () => {
    for (const d of c.dialogues.values()) for (const [id, n] of Object.entries(d.nodes)) expect(n.say ?? '', `${d.id}:${id}`).not.toMatch(/coś się otworzyło/);
  });
  it('being handed something is his own thought', () => {
    const talk = c.dialogues.get('kiosk-keeper')!.nodes;
    expect(talk.gift.next).toBe('got-ticket');
    expect(talk['got-ticket'].by).toBe('narrator');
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
    expect(path).toContain('open');
    expect(path.at(-1)).toBe('again'); // then he tells you about Marek's notebook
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
    expect(path).toContain('open-soft');
    expect(g.has('centralna.zenon-done')).toBe(true);
  });
});

describe('the bridge: Pani Halina and the terminal', () => {
  const halina = c.dialogues.get('halina')!, terminal = c.dialogues.get('bridge-terminal')!;
  const names = (id: string) => id;

  it('the terminal stays shut until you know the code', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    g.set('srodmiescie.poster-done');
    const path = await runDialogue(terminal, scriptedUI({}), g, c, names);
    expect(path.at(-1)).toBe('blank');
    expect(g.has('srodmiescie.bridge-seen')).toBe(true);
    expect(g.has('srodmiescie.bridge-open')).toBe(false);
  });

  it('Halina gives the code for the password, then the terminal opens', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    g.set('srodmiescie.poster-done');
    const path = await runDialogue(halina, scriptedUI({}), g, c, names);
    expect(path.at(-1)).toBe('right');
    expect(g.has('srodmiescie.code-known')).toBe(true);
    const t = await runDialogue(terminal, scriptedUI({}), g, c, names);
    expect(t.at(-1)).toBe('open');
    expect(g.has('srodmiescie.bridge-open')).toBe(true);
  });

  it('a wrong countersign gets you nothing', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    g.set('srodmiescie.poster-done');
    const path = await runDialogue(halina, scriptedUI({ 'bridge-where': false }), g, c, names);
    expect(path.at(-1)).toBe('stranger');
    expect(g.has('srodmiescie.code-known')).toBe(false);
  });
});

describe('the tram to Praga', () => {
  const bogdan = c.dialogues.get('bogdan')!, narrator = c.dialogues.get('narrator')!;
  const names = (id: string) => id;
  const tram = c.maps.get('srodmiescie')!.trams![0];

  /** he has eaten, the cat is home, and he went to his tram */
  const atTram = () => {
    const g = new GameState(freshSave('t', 0, 0));
    for (const f of ['bar.bogdan-fed', 'srodmiescie.zosia-done', 'srodmiescie.bogdan-told', 'srodmiescie.bogdan-part', 'srodmiescie.bogdan-walks']) g.set(f);
    return g;
  };

  it('he goes to his tram only after a meal and with the cat home, in either order', async () => {
    const jadzia = c.dialogues.get('jadzia')!, treat = c.maps.get('bar-mleczny')!.service!.treat!;
    const talk = async (g: GameState) => (await runDialogue(bogdan, scriptedUI({}), g, c, names)).at(-1);
    const meal = async (g: GameState) => {
      await runDialogue(jadzia, scriptedUI({}), g, c, names);
      expect(g.has(treat.ordered)).toBe(true);
      g.unset(treat.ordered); g.set(treat.served); // (Pani Jadzia brings it)
    };
    const a = new GameState(freshSave('t', 0, 0));
    a.set('srodmiescie.bridge-refused');
    expect(await talk(a)).toBe('treat');
    expect(await talk(a)).toBe('waiting');
    await meal(a);
    expect(await talk(a)).toBe('full-cat');
    expect(a.has('srodmiescie.bogdan-walks')).toBe(false);
    a.set('srodmiescie.zosia-done');
    expect(await talk(a)).toBe('go');
    expect(a.has('srodmiescie.bogdan-walks')).toBe(true);
    expect(await talk(a)).toBe('tram-go');

    const b = new GameState(freshSave('t', 0, 0));
    b.set('srodmiescie.zosia-done');
    expect(await talk(b)).toBe('treat');
    expect(b.has('srodmiescie.bogdan-part')).toBe(true);
    expect(b.has('srodmiescie.bogdan-walks')).toBe(false);
    await meal(b);
    expect(await talk(b)).toBe('go');
  });

  it('he turns back from the bridge, Bogdan gets three words back, and the tram runs', async () => {
    const g = atTram();
    // before he has seen the bridge there is no talk of driving
    expect((await runDialogue(bogdan, scriptedUI({}), g, c, names)).at(-1)).toBe('at-tram');
    expect((await runDialogue(narrator, scriptedUI({}), g, c, names, 'bridge-walk')).at(-1)).toBe('bridge-better');
    expect(g.check(tram.requires)).toBe(false);
    expect((await runDialogue(bogdan, scriptedUI({}), g, c, names)).at(-1)).toBe('tram-go');
    expect(g.check(tram.requires)).toBe(true);
    expect(g.s.learned).toEqual(expect.arrayContaining(['hamulec', 'drzwi', 'jechac']));
    expect((await runDialogue(bogdan, scriptedUI({}), g, c, names))).toContain('ready');
    expect((await runDialogue(narrator, scriptedUI({}), g, c, names, 'bridge-walk')).at(-1)).toBe('bridge-tram');
  });

  it('a wrong word is asked again', async () => {
    const g = atTram();
    g.set('srodmiescie.bridge-refused');
    let tries = 0;
    const path = await runDialogue(bogdan, { ...scriptedUI({}), async test(t: Test) { return t.id !== 'tram-brake' || ++tries > 1; } }, g, c, names);
    expect(path).toContain('brake-no');
    expect(path.at(-1)).toBe('tram-go');
  });

  it('with the cat home and a meal inside him, he gives the brass ring first and then goes', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    g.set('bar.bogdan-fed');
    g.set('srodmiescie.zosia-done');
    const path = await runDialogue(bogdan, scriptedUI({}), g, c, names);
    expect(path).toContain('got-part');
    expect(path.at(-1)).toBe('go');
  });

  it('saves that have been across already find it running', () => {
    const s = freshSave('srodmiescie', 0, 0);
    expect(beenAcross(s)).toBe(false);
    expect(beenAcross({ ...s, flags: ['srodmiescie.bridge-open'] })).toBe(false);
    expect(beenAcross({ ...s, map: 'praga' })).toBe(true);
    expect(beenAcross({ ...s, flags: ['praga.ryszard-done'] })).toBe(true);
    expect(beenAcross({ ...s, taken: ['praga:page-market'] })).toBe(true);
  });

  it('the tram stops at the end of its way, however fast it came', () => {
    let v = 0, x = 0;
    for (let i = 0; i < 6000; i++) { v = tramSpeed(v, 1 / 60, 53 - x, i > 200 && i < 900); x += v / 60; }
    expect(x).toBeGreaterThan(52);
    expect(x).toBeLessThan(53.2);
  });
});

describe("Pan Ryszard's cough", () => {
  it('from the shrine to the pharmacy and back', async () => {
    const ryszard = c.dialogues.get('ryszard')!, wanda = c.dialogues.get('wanda')!, names = (id: string) => id;
    const g = new GameState(freshSave('t', 0, 0));
    const talk = async (d: typeof ryszard) => (await runDialogue(d, scriptedUI({}), g, c, names)).at(-1);
    g.set('praga.ryszard-done'); g.set('praga.ryszard-part');
    expect(await talk(wanda)).toBe('nothing');
    expect(await talk(ryszard)).toBe('cough-yes');
    expect(await talk(ryszard)).toBe('cough-waiting');
    expect(await talk(wanda)).toBe('look');
    const p = c.maps.get('apteka')!.pickups![0];
    expect(g.check(p.when)).toBe(true);
    g.give(p.item!, 'syrop');
    await runDialogue(c.dialogues.get('narrator')!, scriptedUI({}), g, c, names, p.note);
    expect(await talk(ryszard)).toBe('how-much');
    expect(await talk(wanda)).toBe('free');
    expect(await talk(ryszard)).toBe('syrup-bed');
    expect(g.count('syrop')).toBe(0);
    expect(g.has('praga.syrup-done')).toBe(true);
    expect(await talk(ryszard)).toBe('again');
    expect(await talk(wanda)).toBe('again');
  });
});

describe('the ticket barrier', () => {
  const d = c.dialogues.get('narrator')!;
  const pick = async (n: number) => {
    const g = new GameState(freshSave('t', 0, 0));
    await runDialogue(d, { ...scriptedUI({}), async choose() { return n; } }, g, c, id => id, 'gate-locked');
    return g;
  };
  it('stays shut when you go for a ticket, opens when you force it', async () => {
    expect((await pick(0)).has('centralna.gate-open')).toBe(false);
    expect((await pick(1)).has('centralna.gate-open')).toBe(true);
  });
  it('Marek listens only to someone with a ticket and his notebook', () => {
    const peace = c.maps.get('centralna')!.enemies!.find(e => e.id === 'dyzurny')!.boss!.peace!;
    const g = new GameState(freshSave('t', 0, 0));
    g.give('notes-marka');
    expect(g.check(peace.requires)).toBe(false);
    g.give('bilet');
    expect(g.check(peace.requires)).toBe(true);
  });
});

describe('Marek, the duty officer', () => {
  const d = c.dialogues.get('marek')!;
  const names = (id: string) => id;

  it('reading him his notebook brings him back and he gives the key', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const path = await runDialogue(d, scriptedUI({}), g, c, names);
    expect(path.slice(-3)).toEqual(['restored', 'got-key', 'rumour']);
    expect(g.has('centralna.marek-restored')).toBe(true);
    expect(g.has('centralna.boss-down')).toBe(true);
    expect(g.count('klucz')).toBe(1);
  });

  it('a wrong reading loses him for now (try again later)', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const path = await runDialogue(d, scriptedUI({ 'marek-platform': false }), g, c, names);
    expect(path.at(-1)).toBe('lost');
    expect(g.has('centralna.marek-restored')).toBe(false);
    expect(g.count('klucz')).toBe(0);
  });
});

describe('Pani Krysia and Pan Leszek', () => {
  const names = (id: string) => id;

  it('counting with the cleaner pays and gives her tip', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const path = await runDialogue(c.dialogues.get('cleaner')!, scriptedUI({}), g, c, names);
    expect(path.slice(-5)).toEqual(['thanks', 'room', 'tickets', 'tickets-me', 'tickets-sure']);
    expect(g.has('centralna.cleaner-done')).toBe(true);
    expect(g.has('centralna.tickets-denied')).toBe(true);
    expect(g.s.slowa).toBe(25);
  });

  it('the first coffee is free and heals; later ones cost six słowa', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    g.hp = 10;
    await runDialogue(c.dialogues.get('vendor')!, scriptedUI({}), g, c, names);
    expect(g.hp).toBeGreaterThan(10);
    expect(g.s.slowa).toBe(10);
    g.hp = 10;
    // again: the first choice is "a coffee, please" (only shown with 6 słowa)
    const path = await runDialogue(c.dialogues.get('vendor')!, scriptedUI({}), g, c, names);
    expect(path).toContain('pay');
    expect(g.s.slowa).toBe(4);
    expect(g.hp).toBeGreaterThan(10);
  });
});

describe('the fruit stalls of the Old Town, and the one who guards a page of words', () => {
  const names = (id: string) => id, map = c.maps.get('stare-miasto')!;
  const talk = (id: string, g: GameState) => runDialogue(c.dialogues.get(id)!, scriptedUI({}), g, c, names);

  it('somebody sells at every stall', () => {
    for (const s of map.props.filter(p => p.kind === 'stall')) expect(map.npcs!.some(n => Math.hypot(n.at[0] - s.at[0], n.at[1] - s.at[1]) < 2.2), `stall at ${s.at}`).toBe(true);
  });
  it('the first apple is free and heals; later ones cost four słowa', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    g.hp = 10;
    expect(await talk('mirka', g)).toContain('give');
    expect(g.hp).toBeGreaterThan(10);
    expect(g.s.slowa).toBe(20);
    expect(await talk('mirka', g)).toContain('pay');
    expect(g.s.slowa).toBe(16);
  });
  it('he guards the page until it is taken, even once Marta trusts you; then he lets you be', async () => {
    const g = new GameState(freshSave('t', 0, 0)), ground = map.grounds!.find(x => x.id === 'wall-north')!;
    const page = map.pickups!.find(p => p.id === 'wall-words')!, guard = map.enemies!.find(e => e.id === 'heavy-wall')!;
    for (const at of [page.at, guard.at]) for (const i of [0, 1]) expect(Math.abs(at[i] - ground.at[i])).toBeLessThan(ground.size[i] / 2);
    expect(page.at[0]).toBeLessThan(guard.at[0]);
    g.set('stare.marta-done');
    expect(g.check(ground.allowed)).toBe(false);
    expect((await talk('jozef', g)).at(-1)).toBe('tip');
    await runDialogue(c.dialogues.get('narrator')!, scriptedUI({}), g, c, names, page.note);
    expect(g.check(ground.allowed)).toBe(true);
    expect((await talk('jozef', g)).at(-1)).toBe('found');
  });
});

describe('the roof', () => {
  const d = c.dialogues.get('glos')!;
  const names = (id: string) => id;

  it('answering the Voice opens the way to the bed, and gives nothing away yet', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const ui = scriptedUI({});
    const visited = await runDialogue(d, ui, g, c, names);
    expect(visited).toEqual(expect.arrayContaining(['mast', 'free', 'lights']));
    expect(g.has('palac.glos-restored')).toBe(true);
    expect(g.has('palac.exam-open')).toBe(true);
    expect(ui.lines.join(' ')).not.toMatch(/szpital|udar|Kub/);
  });

  it('beating the Voice opens it too', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    await runDialogue(c.dialogues.get('narrator')!, scriptedUI({}), g, c, names, 'koniec-walka');
    expect(g.has('palac.exam-open')).toBe(true);
  });

  it('a wrong answer to the Voice ends in its silence', async () => {
    const g = new GameState(freshSave('t', 0, 0));
    const visited = await runDialogue(d, scriptedUI({ 'glos-if': false }), g, c, () => '');
    expect(visited.at(-1)).toBe('silence');
    expect(g.has('palac.glos-restored')).toBe(false);
  });
});

describe('the boy in the yellow hat (docs/story-twist.md, 9)', () => {
  const names = (id: string) => id;
  const talk = async (id: string, flags: string[], items: string[] = [], start?: string) => {
    const g = new GameState(freshSave('t', 0, 0)), ui = scriptedUI({});
    flags.forEach(f => g.set(f)); items.forEach(i => g.give(i));
    return { path: await runDialogue(c.dialogues.get(id)!, ui, g, c, names, start), g, ui };
  };
  it('Zosia asks about his son once', async () => {
    const { path, g } = await talk('zosia', ['srodmiescie.zosia-done']);
    expect(path).toContain('son-me');
    expect(await runDialogue(c.dialogues.get('zosia')!, scriptedUI({}), g, c, names)).toContain('again');
  });
  it('Pani Basia asks for her hat, or says at once that the one he has is not hers', async () => {
    expect((await talk('basia', [])).path).toContain('hat-ask');
    expect((await talk('basia', [], ['czapka'])).path).toContain('hat-not');
    expect((await talk('basia', ['praga.basia-done', 'praga.hat-asked'], ['czapka'])).path).toContain('hat-not');
    expect((await talk('basia', ['praga.basia-done', 'praga.hat-asked'])).path).toContain('again');
  });
  it('the hat and the archive each bring back one page of the comic, on the only way on', async () => {
    const hat = await talk('narrator', [], [], 'hat-found'), seat = await talk('narrator', [], [], 'archive-lost');
    expect(hat.path).toEqual(['hat-found', 'hat-found-alone', 'flash-cows', 'cows-after']);
    expect(hat.g.has('praga.hat-found')).toBe(true);
    expect(seat.path).toContain('flash-seat');
    expect(c.maps.get('praga')!.trams!.find(t => t.to === 'stare-miasto')!.requires!.flags).toContain('praga.hat-found');
  });
  it('nobody says outright that he has a son called Kuba before the exam', () => {
    for (const d of c.dialogues.values()) for (const [id, n] of Object.entries(d.nodes)) if (!id.startsWith('epilogue')) expect(n.say ?? '', `${d.id}:${id}`).not.toMatch(/Mam syna|mój syn Kuba|pana syn Kuba/);
  });
});

describe('the other side of the bed (docs/story-twist.md, 13)', () => {
  const names = (id: string) => id;
  const run = async (id: string, start?: string, choice = 0, g = new GameState(freshSave('t', 0, 0))) => {
    const ui = { ...scriptedUI({}), choose: async () => choice };
    return { path: await runDialogue(c.dialogues.get(id)!, ui, g, c, names, start), g };
  };
  it('he commits to one of three answers on the roof, once, before the Voice', async () => {
    const flags = c.exam!.theories!.map(t => t.flag);
    for (const k of [0, 1, 2]) {
      const { path, g } = await run('narrator', 'taras-arrive', k);
      expect(path).toContain('taras-who');
      expect(flags.filter(f => g.has(f))).toEqual([flags[k]]);
      expect(g.has('palac.voice-known')).toBe(true);
      expect((await run('narrator', 'taras-arrive', 0, g)).path).toEqual(['taras-arrive', 'taras-back']);
    }
  });
  it('the boy waits at the stop on the only street to the Palace, sits with him or not, and never says his name', async () => {
    const boy = c.maps.get('podwale')!.npcs!.find(n => n.id === 'chlopiec')!;
    expect(boy.look!.hat).toBeUndefined();
    for (const k of [0, 1]) {
      const { path, g } = await run('chlopiec', undefined, k);
      expect(path.includes('stay')).toBe(k === 0);
      expect(path.at(-1)).toBe('name');
      expect(g.has('podwale.boy-met')).toBe(true);
    }
    for (const n of Object.values(c.dialogues.get('chlopiec')!.nodes)) expect(n.say ?? '').not.toMatch(/Kub|szpital|łóżk|udar/);
  });
  it('the clues that it is the boy lie on the only way through: the ticket, the hat, the high window, the card', () => {
    const say = (d: string, n: string) => c.dialogues.get(d)!.nodes[n].say!;
    expect(say('kiosk-keeper', 'got-ticket')).toContain('ulgowy');
    expect(say('narrator', 'intro-arrive')).toContain('Kapelusz znowu spada mi na oczy');
    expect(say('narrator', 'echo-tickets')).toContain('wysoko');
    expect(say('witold', 'card')).toContain('Wolski J.');
  });
  it('nobody tells him he is right that he is Adam, or that he is a child, before the bed', () => {
    for (const d of c.dialogues.values()) for (const [id, n] of Object.entries(d.nodes)) {
      if (/^(epilogue|taras)/.test(id)) continue;
      expect(n.say ?? '', `${d.id}:${id}`).not.toMatch(/panie Adamie|Mam dziesięć lat|jesteś dzieckiem|Wolski A\./);
    }
  });
});

describe('missing words: a puzzle gives them back (content/puzzles.yaml)', () => {
  const talk = (id: string, flags: string[], items: string[] = []) => {
    const g = new GameState(freshSave('t', 0, 0));
    flags.forEach(f => g.set(f));
    items.forEach(i => g.give(i));
    return runDialogue(c.dialogues.get(id)!, scriptedUI({}), g, c, names).then(path => ({ path, g }));
  };
  const names = (id: string) => id;
  const parts = ['klucz-uchwyt', 'klucz-trzon', 'klucz-pioro'];
  // who, what must be true to get that far, the puzzle's flag, where it ends without it, and what is reached with it
  const gated: [string, string[], string[], string, string, string][] = [
    ['ola', [], [], 'centralna.board-done', 'missing-where', 'done'],
    ['ola', ['centralna.ola-asked'], [], 'centralna.board-done', 'missing-where', 'done'],
    ['halina', [], [], 'srodmiescie.poster-done', 'missing-where', 'right'],
    ['ryszard', [], [], 'praga.candles-done', 'missing-help', 'done'],
    ['kasia', ['praga.antenna-in'], [], 'praga.wave-found', 'hiss', 'on-air'],
    ['tadeusz', [], [], 'stare.shelf-done', 'missing-help', 'give'],
    ['marta', [], [], 'stare.wheel-done', 'missing-help', 'open'],
    ['wieslaw', [], parts, 'defilad.fuses-done', 'dark', 'done'],
  ];
  it.each(gated)('%s %j', async (id, flags, items, flag, stuck, through) => {
    expect((await talk(id, flags, items)).path.at(-1)).toBe(stuck);
    expect((await talk(id, [...flags, flag], items)).path).toContain(through);
  });

  it('Kasia takes the antenna once and leaves the tuning to him', async () => {
    const { path, g } = await talk('kasia', ['praga.kasia-asked'], ['antena']);
    expect(path.at(-1)).toBe('hiss');
    expect(g.count('antena')).toBe(0);
    expect(g.has('praga.antenna-in')).toBe(true);
  });

  it('older saves that are already past it are let through', async () => {
    const past: [string, string][] = [['ola', 'centralna.ola-done'], ['halina', 'srodmiescie.code-known'], ['ryszard', 'praga.ryszard-part'], ['kasia', 'praga.radio-on'], ['marta', 'stare.marta-done'], ['wieslaw', 'defilad.key-made']];
    for (const [id, flag] of past) expect((await talk(id, [flag, 'praga.ryszard-done', 'praga.syrup-done'])).path).toContain('again');
  });
});
