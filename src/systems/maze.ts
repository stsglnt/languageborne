// The rules of the library behind the archive's door: there is no map of it and no right way. Only turns count, and after
// enough of them, whichever they were, the corridor ends where the map does.
export type Way = 'left' | 'right' | 'on';

/** turns until the corridor that leads out */
export const TURNS = 12;

/** the ways that go on from the end of a corridor: always one to a side; straight on now and then, but never twice running */
export function waysOn(rand: () => number, straightBefore: boolean): Way[] {
  const r = rand(), ways: Way[] = r < 0.5 ? ['left', 'right'] : r < 0.75 ? ['left'] : ['right'];
  if (!straightBefore && rand() < 0.4) ways.push('on');
  return ways;
}

/** how many turns he has made once he has gone that way */
export const turned = (turns: number, way: Way) => turns + (way === 'on' ? 0 : 1);
