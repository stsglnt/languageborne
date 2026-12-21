import { describe, expect, it } from 'vitest';
import type { LbEvent } from '../platform/api';
import { freshSave, GameState, migrate } from './state';

const make = () => {
  const events: LbEvent[] = [];
  const g = new GameState(freshSave('test', 0, 0));
  g.onEvent = e => events.push(e);
  return { g, events };
};

describe('game state', () => {
  it('checks conditions on flags and items', () => {
    const { g } = make();
    expect(g.check({ flags: ['a'] })).toBe(false);
    g.set('a');
    g.give('key');
    expect(g.check({ flags: ['a'], items: ['key'] })).toBe(true);
    expect(g.check({ notFlags: ['a'] })).toBe(false);
    g.take('key');
    expect(g.check({ items: ['key'] })).toBe(false);
  });

  it('applies dialogue effects', () => {
    const { g, events } = make();
    g.apply([{ set: 'door' }, { give: 'bilet' }, { slowa: 15 }, { learn: ['bilet'] }]);
    expect(g.has('door')).toBe(true);
    expect(g.count('bilet')).toBe(1);
    expect(g.s.slowa).toBe(15);
    expect(g.s.learned).toEqual(['bilet']);
    expect(events).toContainEqual({ kind: 'word', id: 'bilet' });
  });

  it('a failed test costs a few słowa, never below zero, and reports the result', () => {
    const { g, events } = make();
    g.s.slowa = 2;
    g.testResult('t1', false, ['tak']);
    expect(g.s.slowa).toBe(0);
    expect(g.s.met).toContain('tak');
    expect(g.s.learned).not.toContain('tak');
    g.testResult('t1', true, ['tak']);
    expect(g.s.learned).toContain('tak');
    expect(events.filter(e => e.kind === 'test')).toEqual([{ kind: 'test', id: 't1', ok: false }, { kind: 'test', id: 't1', ok: true }]);
  });

  it('death drops słowa as an echo; dying again replaces it; picking it up restores it', () => {
    const { g } = make();
    g.s.slowa = 40;
    g.die('m', 3, 4);
    expect(g.s.slowa).toBe(0);
    expect(g.s.echo).toEqual({ map: 'm', x: 3, z: 4, slowa: 40 });
    g.s.slowa = 5;
    g.die('m', 1, 1);
    expect(g.s.echo?.slowa).toBe(5); // the first 40 are gone
    expect(g.recoverEcho()).toBe(5);
    expect(g.s.slowa).toBe(5);
    expect(g.s.echo).toBeNull();
    expect(g.s.deaths).toBe(2);
  });

  it('migrates unknown saves to a fresh one', () => {
    const fb = freshSave('m', 1, 2);
    expect(migrate(null, fb)).toBe(fb);
    expect(migrate({ version: 3, slowa: 9 }, fb).slowa).toBe(9);
    expect(migrate({ version: 3, slowa: 9 }, fb).flags).toEqual([]);
    // a save from the old world (the occupier's, or older) starts over
    expect(migrate({ version: 2, slowa: 9, flags: ['x'] }, fb)).toBe(fb);
  });
});

describe('broken and taken things', () => {
  it('are remembered once and survive a save round trip', () => {
    const g = new GameState(freshSave('m', 0, 0));
    let changes = 0;
    g.onChange = () => { changes++; };
    g.mark('broken', 'm:crate-1');
    g.mark('broken', 'm:crate-1');
    g.mark('taken', 'm:stash');
    expect(changes).toBe(2);
    const back = migrate(JSON.parse(JSON.stringify(g.s)), freshSave('m', 0, 0));
    expect(back.broken).toEqual(['m:crate-1']);
    expect(back.taken).toEqual(['m:stash']);
    // an old save without the fields gets empty lists
    const old = { ...g.s } as Partial<typeof g.s>;
    delete old.broken;
    expect(migrate(old, freshSave('m', 0, 0)).broken).toEqual([]);
  });
});
