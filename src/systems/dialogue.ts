// Walks a dialogue graph from content/. The UI is behind a small interface, so the runner is tested without
// a browser. Words in every Polish line the player reads are marked as "met" in the journal.
import type { Content } from '../content';
import type { Dialogue, Test } from '../content/types';
import { normalize } from './grading';
import type { GameState } from './state';
import { itemLabel } from '../content/collect';

export interface DialogueUI {
  line(speaker: string, pl: string, en: string, script?: 'garbled'): Promise<void>;
  /** a comic page, full screen, until it is turned */
  picture(image: string, pl: string, en: string): Promise<void>;
  choose(options: { pl: string; en: string }[]): Promise<number>;
  /** runs a test, returns whether it was passed */
  test(test: Test): Promise<boolean>;
  close(): void;
}

/** vocabulary ids whose Polish form appears in a line (so reading counts as meeting the word) */
export function wordsIn(line: string, c: Content): string[] {
  const text = ` ${normalize(line)} `;
  const out: string[] = [];
  for (const w of c.words.values()) {
    const form = normalize(w.pl);
    if (form.length > 1 && text.includes(` ${form} `)) out.push(w.id);
  }
  return out;
}

export async function runDialogue(d: Dialogue, ui: DialogueUI, state: GameState, c: Content, names: (id: string) => string, start = d.start): Promise<string[]> {
  const visited: string[] = [];
  let id: string | undefined = start;
  const label = (item: string) => itemLabel(c, item, i => state.count(i), k => state.check(k));
  for (let steps = 0; id && steps < 200; steps++) {
    const n: Dialogue['nodes'][string] | undefined = d.nodes[id];
    if (!n) throw new Error(`dialogue ${d.id}: no node "${id}"`);
    visited.push(id);
    if (n.branch) { id = n.branch.find(b => state.check(b.when))?.next; continue; }
    state.apply(n.effects, label);
    if (n.say) {
      if (n.script !== 'garbled') state.meet(wordsIn(n.say, c));
      if (n.image) await ui.picture(n.image, n.say, n.en ?? '');
      else await ui.line(names(n.by ?? d.speaker), n.say, n.en ?? '', n.script);
    }
    if (n.test) {
      const t = c.tests.get(n.test);
      if (!t) throw new Error(`dialogue ${d.id}: no test "${n.test}"`);
      const ok = await ui.test(t);
      state.testResult(t.id, ok, t.words ?? []);
      id = ok ? n.pass : n.fail;
      continue;
    }
    if (n.choices) {
      const open = n.choices.filter(ch => state.check(ch.when));
      const pick = await ui.choose(open.map(({ pl, en }) => ({ pl, en })));
      id = open[pick]?.next;
      continue;
    }
    if (n.end) break;
    id = n.next;
  }
  ui.close();
  return visited;
}
