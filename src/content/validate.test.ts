import { describe, expect, it } from 'vitest';
import { indexContent } from './index';
import { polishLooksWrong, validate } from './validate';

const maps = [...indexContent().maps.values()];

describe('content validation', () => {
  it('has every map, starting underground', () => {
    const c = indexContent();
    expect(c.startMap).toBe('centralna');
    expect([...c.maps.keys()].sort()).toEqual(['apteka', 'bar-mleczny', 'centralna', 'hotel', 'kawiarnia', 'labirynt', 'palac', 'pasmanteria', 'plac-defilad', 'podwale', 'praga', 'rzeczy-znalezione', 'srodmiescie', 'stare-miasto', 'szatnia', 'szpital']);
    expect(c.maps.get('centralna')!.env?.rain).toBe(false);
    expect(c.maps.get('srodmiescie')!.env?.rain).toBe(false);
    expect(c.maps.get('praga')!.env?.rain).toBe(true);
  });

  it('loads every level in order, A1 to B2', () => {
    const c = indexContent();
    const levels = [...new Set(c.vocab.words.map(w => w.level))];
    expect(levels).toEqual(['A1', 'A2', 'B1', 'B2']);
    expect(c.tests.has('glos-give') && c.tests.has('witold-memory')).toBe(true);
    expect(c.tests.has('ola-time') && c.tests.has('henryk-ticket')).toBe(true);
  });

  it('the shipped content has no errors', () => {
    const errors = validate(indexContent(), maps).filter(p => !p.warn);
    expect(errors).toEqual([]);
  });

  it('catches broken references', () => {
    const c = indexContent();
    const kiosk = structuredClone(c.dialogues.get('kiosk-keeper')!);
    kiosk.nodes.hello.next = 'nowhere';
    kiosk.nodes.gift.effects = [{ set: 'no.such.flag', give: 'no-item' }];
    const broken = { ...c, dialogues: new Map([...c.dialogues, ['kiosk-keeper', kiosk]]) };
    const msgs = validate(broken, maps).filter(p => !p.warn).map(p => p.msg);
    expect(msgs).toEqual(expect.arrayContaining(['no node "nowhere"', expect.stringContaining('unknown flag "no.such.flag"'), 'unknown item "no-item"']));
  });

  it('seats people only where there is a bench, and gives every boss an arena', () => {
    const c = indexContent(), map = structuredClone(c.maps.get('centralna')!);
    const zenon = map.npcs!.find(n => n.id === 'zenon')!;
    zenon.at = [0, 8];
    zenon.busy = 'lean';
    delete map.enemies!.find(e => e.boss)!.boss!.arena;
    const msgs = validate(c, [map, ...maps.filter(m => m.id !== map.id)]).filter(p => !p.warn).map(p => p.msg);
    expect(msgs).toEqual(expect.arrayContaining([expect.stringContaining('there is no bench'), expect.stringContaining('cannot lean sitting down'), expect.stringContaining('needs an `arena`')]));
  });

  it('keeps everybody he can talk to in sight', () => {
    const map = structuredClone(maps.find(m => m.id === 'hotel')!);
    map.props.push({ kind: 'wall', at: [3.3, -2.2], size: [2, 0.2, 2.5], occlude: false });
    const msgs = validate(indexContent(), [map]).filter(p => !p.warn).map(p => p.msg);
    expect(msgs).toEqual(expect.arrayContaining([expect.stringContaining('npc hubert stands hidden behind the wall')]));
  });

  it('needs ids on breakables and real narrator notes on pickups', () => {
    const map = structuredClone(maps[0]);
    map.props.push({ kind: 'crate', at: [0, 0], breakable: {} });
    map.pickups = [{ id: 'x', at: [0, 0], note: 'no-such-note' }];
    const msgs = validate(indexContent(), [map]).filter(p => !p.warn).map(p => p.msg);
    expect(msgs).toEqual(expect.arrayContaining([expect.stringContaining('needs an id'), 'pickup x: no narrator node "no-such-note"', expect.stringContaining('pickup x: neither')]));
  });

  it('wants the words of every typed answer shown, without giving the answer away', () => {
    const c = indexContent(), t = c.tests.get('marta-agree')!;
    const msgs = (over: object) => validate({ ...c, tests: new Map([...c.tests, [t.id, { ...t, ...over } as typeof t]]) }, maps).filter(p => !p.warn).map(p => p.msg);
    expect(msgs({})).toEqual([]);
    expect(msgs({ use: undefined })).toEqual([expect.stringContaining('base form')]);
    expect(msgs({ oneOf: ['a', 'b'] })).toEqual([expect.stringContaining('base form')]);
    expect(msgs({ use: ['zgadzam się'] })).toEqual([expect.stringContaining('the answer itself')]);
  });

  it('flags Polish that lost its diacritics', () => {
    expect(polishLooksWrong('Dziekuje bardzo')).toContain('dziękuję');
    expect(polishLooksWrong('Dziękuję bardzo')).toBeNull();
    expect(polishLooksWrong('jeśli pan chce')).toBeNull();
  });

  it('merges the narrator from every level and has every diary page', () => {
    const c = indexContent();
    const n = c.dialogues.get('narrator')!;
    expect(n.nodes['kartka-1'] && n.nodes['kartka-8'] && n.nodes['dziennik-caly']).toBeTruthy();
    expect(c.secret?.pages.length).toBe(8);
    expect(c.key?.parts).toEqual(['klucz-uchwyt', 'klucz-trzon', 'klucz-pioro']);
  });
});
