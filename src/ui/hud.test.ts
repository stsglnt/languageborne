import { describe, expect, it } from 'vitest';
import { slowaWord } from './hud';

describe('Polish plural of słowo', () => {
  it.each([[0, 'słów'], [1, 'słowo'], [2, 'słowa'], [4, 'słowa'], [5, 'słów'], [12, 'słów'], [14, 'słów'], [22, 'słowa'], [25, 'słów'], [104, 'słowa'], [112, 'słów']])('%i → %s', (n, w) => {
    expect(slowaWord(n)).toBe(w);
  });
});
