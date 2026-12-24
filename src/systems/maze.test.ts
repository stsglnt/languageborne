import { describe, expect, it } from 'vitest';
import { turned, TURNS, waysOn, type Way } from './maze';

/** walks it with a way of choosing; how many corridors until the one that leads out */
const walk = (rand: () => number, pick: (ways: Way[]) => Way) => {
  let turns = 0, halls = 0, straight = false;
  while (turns < TURNS && halls < 100) { const w = pick(waysOn(rand, straight)); straight = w === 'on'; turns = turned(turns, w); halls++; }
  return halls;
};

describe('the library without a map', () => {
  it('is a long walk', () => expect(TURNS).toBeGreaterThanOrEqual(12));
  it('lets him out whichever way he goes, after twelve turns at least', () => {
    const picks: ((w: Way[]) => Way)[] = [w => w[0], w => w.at(-1)!, w => (w.includes('on') ? 'on' : w[0]), w => w[Math.floor(Math.random() * w.length)]];
    for (const pick of picks) for (let i = 0; i < 200; i++) {
      const halls = walk(Math.random, pick);
      expect(halls).toBeGreaterThanOrEqual(TURNS);
      expect(halls).toBeLessThanOrEqual(TURNS * 2);
    }
  });
});
