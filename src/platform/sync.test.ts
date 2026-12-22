import { describe, expect, it } from 'vitest';
import { mine, newer } from './sync';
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

describe('format', () => {
  it('durations and ages', () => {
    expect(duration(59)).toBe('0 min');
    expect(duration(4020)).toBe('1 h 07 min');
    expect(ago(new Date(Date.now() - 3 * 60000).toISOString())).toBe('3 min ago');
    expect(ago(null)).toBe('—');
  });
  it('escapes html', () => expect(esc('<a href="x">')).toBe('&lt;a href=&quot;x&quot;&gt;'));
});
