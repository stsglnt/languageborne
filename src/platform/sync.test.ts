import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mine, newer, SaveSync, saveIn, withSave, type Doc } from './sync';
import { duration, ago, esc } from '../ui/format';

describe('newer save wins', () => {
  const a = { state: 'local', updatedAt: 10 }, b = { state: 'server', updatedAt: 20 };
  it('picks the more recent copy', () => {
    expect(newer(a, b)?.state).toBe('server');
    expect(newer({ ...a, updatedAt: 30 }, b)?.state).toBe('local');
  });
  it('server wins a tie and either alone is used', () => {
    expect(newer({ ...a, updatedAt: 20 }, b)?.state).toBe('server');
    expect(newer(a, null)?.state).toBe('local');
    expect(newer(null, b)?.state).toBe('server');
    expect(newer(null, null)).toBeNull();
  });
});

describe('whose save this browser holds', () => {
  const s = { state: 'x', updatedAt: 1 };
  it("is never handed to another account", () => {
    expect(mine({ ...s, owner: 'a' }, 'b')).toBeNull();
    expect(mine({ ...s, owner: 'a' }, 'a')?.state).toBe('x');
  });
  it("a guest's save goes to whoever signs in, and a guest can go on with it", () => {
    expect(mine(s, 'b')?.state).toBe('x');
    expect(mine({ ...s, owner: 'a' }, null)?.state).toBe('x');
  });
});

describe('one document, a save for each language', () => {
  const pl = { state: { version: 2, map: 'praga' }, updatedAt: 100 }, fr = { state: { version: 2, map: 'centralna' }, updatedAt: 200 };
  const asBefore: Doc = { state: pl.state, updatedAt: 100 };

  it('who plays only in Polish has the plain save he always had', () => {
    expect(withSave(null, 'pl', pl)).toEqual(asBefore);
    expect(withSave(asBefore, 'pl', { state: { version: 2, map: 'hotel' }, updatedAt: 150 })).toEqual({ state: { version: 2, map: 'hotel' }, updatedAt: 150 });
    expect(saveIn(asBefore, 'pl')).toEqual(pl);
    expect(saveIn(asBefore, 'fr')).toBeNull();
  });
  it('writing one never touches the other', () => {
    const both = withSave(asBefore, 'fr', fr);
    expect(saveIn(both, 'pl')).toEqual(pl);
    expect(saveIn(both, 'fr')).toEqual(fr);
    const later = withSave(both, 'pl', { state: { version: 2, map: 'palac' }, updatedAt: 300 });
    expect(saveIn(later, 'fr')).toEqual(fr);
    expect(saveIn(later, 'pl')).toEqual({ state: { version: 2, map: 'palac' }, updatedAt: 300 });
    expect(saveIn(withSave(null, 'fr', fr), 'pl')).toBeNull();
  });
  it('the Polish save is where an older copy of the game looks for it, and what that one writes counts', () => {
    const both = withSave(asBefore, 'fr', fr);
    expect(both.state).toMatchObject(pl.state);
    const old: Doc = { state: { ...both.state, map: 'hotel' }, updatedAt: 400 };
    expect(saveIn<{ map: string }>(old, 'pl')).toMatchObject({ state: { map: 'hotel' }, updatedAt: 400 });
    expect(saveIn(old, 'fr')).toEqual(fr);
  });
  it('never sends the server a time older than its own', () => expect(withSave({ state: pl.state, updatedAt: 500 }, 'fr', fr).updatedAt).toBe(500));

  describe('on the server', () => {
    beforeEach(() => {
      const kept = new Map<string, string>();
      vi.stubGlobal('addEventListener', () => {});
      vi.stubGlobal('window', { setTimeout: () => 1 });
      vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    });
    afterEach(() => void vi.unstubAllGlobals());
    const server = (doc: Doc | null) => {
      const s = { doc, up: true, userId: 'a',
        async loadSave() { return s.doc; },
        async peekSave() { return s.up ? s.doc : undefined; },
        async writeSave(state: unknown, updatedAt: number) { s.doc = { state: state as Doc['state'], updatedAt }; return true; } };
      return s;
    };
    it('a new French game leaves the Polish one alone', async () => {
      const s = server(asBefore), sync = new SaveSync<object>(s, 'fr');
      sync.save({ version: 2, map: 'centralna' });   // (a new game is not loaded first)
      await sync.flush(true);
      expect(saveIn(s.doc, 'pl')).toEqual(pl);
      expect(saveIn(s.doc, 'fr')?.state).toEqual({ version: 2, map: 'centralna' });
    });
    it('nothing is written while the server does not say what it has', async () => {
      const s = server(asBefore), sync = new SaveSync<object>(s, 'fr');
      s.up = false;
      sync.save({ version: 2, map: 'centralna' });
      await sync.flush();
      expect(s.doc).toEqual(asBefore);
      s.up = true;
      await sync.flush();
      expect(saveIn(s.doc, 'pl')).toEqual(pl);
      expect(saveIn(s.doc, 'fr')).not.toBeNull();
    });
  });
});

describe('format', () => {
  it('durations and ages', () => {
    expect(duration(59)).toBe('0 min');
    expect(duration(4020)).toBe('1 h 07 min');
    expect(ago(new Date(Date.now() - 3 * 60000).toISOString())).toBe('3 min ago');
    expect(ago(null)).toBe('—');
  });
  it('escapes html', () => expect(esc('<a href="x">')).toBe('&lt;a href=&quot;x&quot;&gt;'));
});
