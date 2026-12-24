// The optional cases and the way back to the first platform (docs/story-twist.md, 11), played through.
import { describe, expect, it } from 'vitest';
import { indexContent } from '../content';
import type { Condition } from '../content/types';
import { sideCases } from './cases';
import { runDialogue, type DialogueUI } from './dialogue';
import { freshSave, GameState } from './state';

const c = indexContent(), maps = [...c.maps.values()];

function play(choice = 0) {
  const g = new GameState(freshSave('centralna', 0, 0)), tests: Record<string, boolean> = {};
  const ui: DialogueUI = {
    async line() { /* read */ }, async picture() { /* seen */ }, async choose(o) { return Math.min(choice, o.length - 1); }, async test(t) { return tests[t.id] ?? true; }, close() { /* ok */ },
  };
  const talk = (id: string, at?: string) => runDialogue(c.dialogues.get(id)!, ui, g, c, x => x, at);
  return { g, tests, talk, async find() { const p = c.maps.get('stare-miasto')!.pickups!.find(x => x.id === 'zegarek')!; expect(g.check(p.when)).toBe(true); g.give(p.item!); await talk('narrator', p.note); } };
}
const there = (g: GameState) => c.maps.get('centralna')!.npcs!.some(n => n.id === 'bronislaw' && g.check(n.when));

describe('the stopped watch', () => {
  const quest = c.quests.find(q => q.id === 'zegarek')!;

  it('is asked about underground, found in the Old Town, read on the square and given back underground', async () => {
    const p = play(), { g } = p;
    await p.talk('bronislaw');
    // he only tells his story: no case opens, the player has to remember him
    expect(g.check(quest.open)).toBe(false);
    expect(await p.talk('bronislaw')).toEqual(['begin', 'again']);
    await p.find();
    expect(g.check(quest.open)).toBe(true);
    g.set('defilad.wieslaw-asked');
    expect(await p.talk('wieslaw')).toEqual(['begin', 'watch-dark', 'missing']);
    g.set('defilad.fuses-done');
    expect(await p.talk('wieslaw')).toContain('watch-end');
    expect(await p.talk('wieslaw')).toEqual(['begin', 'missing']);
    expect(await p.talk('feliks')).toContain('watch');
    expect(await p.talk('feliks')).toContain('hello');
    expect(await p.talk('bronislaw')).toEqual(expect.arrayContaining(['q-inside', 'q-time', 'coat', 'worn']));
    expect(g.count('zegarek')).toBe(0);
    expect(g.coat).toBe('czarny-plaszcz');
    expect(g.check(quest.done)).toBe(true);
    // he has gone home
    expect(there(g)).toBe(false);
  });

  it('can be given back without the locksmith, by somebody who never spoke to its owner', async () => {
    const p = play(1);
    await p.find();
    expect(there(p.g)).toBe(true);
    expect(await p.talk('bronislaw')).toContain('inside');
    expect(p.g.count('czarny-plaszcz')).toBe(1);
    // "later": he keeps his own on, and can change any time
    expect(p.g.coat).toBeUndefined();
    p.g.wear('czarny-plaszcz');
    expect(p.g.coat).toBe('czarny-plaszcz');
    p.g.wear();
    expect(p.g.coat).toBeUndefined();
  });

  it('is read by the locksmith after the key is made, too', async () => {
    const p = play();
    await p.find();
    for (const f of ['defilad.wieslaw-asked', 'defilad.fuses-done', 'defilad.key-made']) p.g.set(f);
    expect(await p.talk('wieslaw')).toContain('watch-end');
    expect(await p.talk('wieslaw')).toEqual(['begin', 'again']);
  });

  it('never takes the watch for a wrong answer', async () => {
    const p = play(1);
    await p.find();
    p.tests['zegarek-godzina'] = false;
    await p.talk('bronislaw');
    expect([p.g.count('zegarek'), p.g.count('czarny-plaszcz')]).toEqual([1, 0]);
  });

  it('a coat he was not given cannot be worn', () => {
    const { g } = play();
    g.wear('czarny-plaszcz');
    expect(g.coat).toBeUndefined();
  });
});

describe('optional cases', () => {
  it('are counted for the ending: closed, still open, never found', () => {
    const { g } = play(), at = (id: string) => sideCases(c.quests, k => g.check(k)).find(x => x.q.id === id)!.state;
    expect(at('zegarek')).toBe('unknown');
    g.give('zegarek');
    expect(at('zegarek')).toBe('open');
    g.take('zegarek'); g.set('centralna.watch-done');
    expect(at('zegarek')).toBe('done');
    expect(sideCases(c.quests, k => g.check(k))[0].q.id).toBe('zegarek');
  });

  it('are never in the way of the story', () => {
    const optional = new Set(c.quests.filter(q => q.optional).flatMap(q => q.done.flags ?? []));
    expect(optional.size).toBeGreaterThan(5);
    const needs: (Condition | undefined)[] = [
      ...maps.flatMap(m => [...(m.exits ?? []), ...(m.trams ?? [])].map(e => e.requires)),
      // (Pan Zenon's storeroom is a side room)
      ...maps.flatMap(m => m.props.filter(p => p.id !== 'storeroom-door').map(p => p.requires)),
      ...maps.flatMap(m => (m.enemies ?? []).map(e => e.boss?.peace?.requires)),
      ...c.quests.filter(q => !q.optional).map(q => q.done),
    ];
    expect(needs.flatMap(k => k?.flags ?? []).filter(f => optional.has(f))).toEqual([]);
  });
});
