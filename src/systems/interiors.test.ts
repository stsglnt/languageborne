// The rooms behind the doors and the second mystery (docs/story-twist.md, 10), played through with every test passed.
import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import { runDialogue, type DialogueUI } from './dialogue';
import { freshSave, GameState } from './state';

const c = indexContent(), maps = [...c.maps.values()];

function play() {
  const g = new GameState(freshSave('centralna', 0, 0)), tests: Record<string, boolean> = {};
  const ui: DialogueUI = {
    async line() { /* read */ }, async picture() { /* seen */ }, async choose() { return 0; }, async test(t) { return tests[t.id] ?? true; }, close() { /* ok */ },
  };
  return {
    g, tests,
    talk: (id: string) => runDialogue(c.dialogues.get(id)!, ui, g, c, x => x),
    /** picks something up, if it lies there by now */
    async find(map: string, id: string) {
      const p = c.maps.get(map)!.pickups!.find(x => x.id === id)!;
      expect(g.check(p.when), `${id} lies on ${map}`).toBe(true);
      g.give(p.item!);
      await runDialogue(c.dialogues.get('narrator')!, ui, g, c, x => x, p.note);
    },
    /** the maps where Pani Róża can be met now */
    roza: () => maps.filter(m => m.npcs?.some(n => n.id === 'roza' && g.check(n.when))).map(m => m.id),
  };
}

async function clues(p: ReturnType<typeof play>) {
  await p.talk('waclaw'); await p.talk('feliks'); await p.find('rzeczy-znalezione', 'parasol'); await p.talk('waclaw'); await p.talk('feliks');
  await p.talk('olek'); await p.talk('hubert'); await p.talk('olek'); await p.talk('hubert');
  await p.talk('teresa'); await p.find('praga', 'klebek'); await p.talk('teresa');
}

describe('the second mystery', () => {
  it('leads from the station to the Palace, one world after another', async () => {
    const p = play(), { g } = p;
    expect(p.roza()).toEqual(expect.arrayContaining(['rzeczy-znalezione']));
    await p.talk('roza');
    expect(p.roza()).toEqual(['hotel']);
    await p.talk('roza-hotel');
    await clues(p);
    g.set('srodmiescie.tram-ridden');
    expect(p.roza()).toEqual(['praga']);
    await p.talk('roza-praga');
    g.set('praga.radio-on');
    expect(p.roza()).toEqual(['kawiarnia']);
    await p.talk('roza-kawiarnia');
    await p.talk('olgierd'); await p.talk('konstanty'); await p.find('stare-miasto', 'strona'); await p.talk('konstanty'); await p.find('kawiarnia', 'list');
    // she won't have the letter before the other glove is found
    await p.talk('roza-kawiarnia');
    expect(g.count('list-edmunda')).toBe(1);
    g.set('stare.archive-down');
    expect(p.roza()).toEqual(['plac-defilad']);
    await p.talk('lucja'); await p.talk('edmund'); await p.talk('lucja'); await p.talk('edmund');
    expect(g.count('numerek')).toBe(1);
    await p.talk('roza-plac');
    expect(p.roza()).toEqual(['szatnia']);
    await p.talk('roza-szatnia');
    expect(g.has('roza.done')).toBe(true);
    // nothing that was only borrowed stays in his pockets
    for (const i of ['parasol', 'klucz-szesc', 'welna', 'strona', 'list-edmunda', 'plaszcz', 'numerek']) expect(g.count(i), i).toBe(0);
    for (const q of c.quests.filter(q => ['parasol', 'pokoj', 'klebek', 'zdanie', 'plaszcz', 'rekawiczka'].includes(q.id))) expect(g.check(q.done), q.id).toBe(true);
  });

  it('Pan Edmund keeps quiet until every piece is found', async () => {
    const p = play();
    await p.talk('lucja'); await p.talk('edmund'); await p.talk('lucja');
    expect(await p.talk('edmund')).toContain('reserved');
    p.g.give('list-edmunda');
    expect(await p.talk('edmund')).toContain('half');
    await clues(p);
    expect(await p.talk('edmund')).toContain('token');
  });

  it('a wrong answer never locks a room for good', async () => {
    const p = play();
    p.tests['hotel-pokoj'] = false;
    await p.talk('olek'); await p.talk('hubert');
    expect(p.g.count('klucz-szesc')).toBe(0);
    delete p.tests['hotel-pokoj'];
    await p.talk('hubert');
    expect(p.g.count('klucz-szesc')).toBe(1);
  });

  it('is never needed: nothing in the main story asks for it', () => {
    const own = /^(roza\.|centralna\.umbrella|srodmiescie\.room|praga\.wool|stare\.(waiter|page|photo)|defilad\.coat)/;
    const main = [...(c.recovery?.flags ?? []), ...maps.flatMap(m => [...(m.exits ?? []), ...(m.trams ?? []), ...m.props].flatMap(e => e.requires?.flags ?? []))];
    expect(main.filter(f => own.test(f))).toEqual([]);
  });

  it('every world has a room to go into, and each has a door back', () => {
    const inside = (id: string) => c.maps.get(id)!.env?.sky === 'none' && id !== 'centralna';
    for (const id of ['centralna', 'srodmiescie', 'praga', 'stare-miasto', 'plac-defilad']) {
      const rooms = c.maps.get(id)!.exits!.map(e => e.to).filter(inside);
      expect(rooms.length, id).toBeGreaterThan(0);
      for (const r of rooms) expect(c.maps.get(r)!.exits!.some(e => e.to === id), `${r} leads back to ${id}`).toBe(true);
    }
  });
});

describe('the loud ventilator', () => {
  const ready = async (words: number) => {
    const p = play();
    p.g.s.slowa = words;
    await p.talk('jola'); await p.talk('wentylator');
    return p;
  };
  const finish = async (p: ReturnType<typeof play>) => {
    await p.talk('wentylator'); await p.talk('jola');
    expect(p.g.has('srodmiescie.fan-done')).toBe(true);
    expect(p.g.count('silnik')).toBe(0);
  };

  it('a motor can be bought, and then the thrown away one is gone', async () => {
    const p = await ready(100);
    await p.talk('zygmunt');
    expect(p.g.count('silnik')).toBe(1);
    expect(p.g.s.slowa).toBe(70);
    await expect(p.find('srodmiescie', 'motor-yard')).rejects.toThrow();
    await finish(p);
  });

  it('or found for nothing by somebody without any słowa', async () => {
    const p = await ready(0);
    expect(await p.talk('zygmunt')).toEqual(expect.arrayContaining(['haggle', 'broke']));
    expect(p.g.count('silnik')).toBe(0);
    await p.find('srodmiescie', 'motor-yard');
    expect(await p.talk('zygmunt')).toContain('have');
    await finish(p);
  });

  it('a wrong first step only hurts: the motor is kept', async () => {
    const p = await ready(100);
    await p.talk('zygmunt');
    p.tests['wentylator-najpierw'] = false;
    expect(await p.talk('wentylator')).toContain('ouch');
    expect(p.g.count('silnik')).toBe(1);
    delete p.tests['wentylator-najpierw'];
    await finish(p);
  });
});
