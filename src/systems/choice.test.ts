import { describe, expect, it } from 'vitest';
import { Choice } from './choice';

describe('several things to do in one place', () => {
  it('does what the game proposes until he picks something', () => {
    const c = new Choice<string>();
    expect(c.at(['talk', 'sit'], 'sit')).toBe(1);
    expect(c.at(['talk', 'sit'], 'talk')).toBe(0);
    expect(c.at([], null)).toBe(-1);
  });
  it('toggles between two and goes round three', () => {
    const c = new Choice<string>(), two = ['talk', 'sit'], three = ['talk', 'sit', 'pet'], seen: number[] = [];
    c.next(two, 'talk'); expect(c.at(two, 'talk')).toBe(1);
    c.next(two, 'talk'); expect(c.at(two, 'talk')).toBe(0);
    for (let i = 0; i < 3; i++) { c.next(three, 'talk'); seen.push(c.at(three, 'talk')); }
    expect(seen).toEqual([1, 2, 0]);
  });
  it('keeps what he picked while it is in reach, whatever the game would propose, and forgets it after', () => {
    const c = new Choice<string>();
    c.next(['talk', 'sit'], 'talk');
    expect(c.at(['talk', 'sit', 'pet'], 'pet')).toBe(1);
    expect(c.at(['talk'], 'talk')).toBe(0);
    expect(c.at(['talk', 'sit'], 'talk')).toBe(0);
  });
});
