// The optional cases, for the end of the game: which are closed, which are still open, which he never came across.
import type { Condition, QuestDef } from '../content/types';

export interface SideCase { q: QuestDef; state: 'done' | 'open' | 'unknown' }

/** every optional case, the closed ones first */
export function sideCases(quests: QuestDef[], holds: (k: Condition) => boolean): SideCase[] {
  const order = ['done', 'open', 'unknown'];
  return quests.filter(q => q.optional)
    .map((q): SideCase => ({ q, state: holds(q.done) ? 'done' : holds(q.open) ? 'open' : 'unknown' }))
    .sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state));
}
