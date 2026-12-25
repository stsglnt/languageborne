// Walks a dialogue graph from content/. The UI is behind a small interface, so the runner is tested without
// a browser. Words in every Polish line the player reads are marked as "met" in the journal.
import type { Content } from '../content';
import type { Dialogue, Test } from '../content/types';
import { normalize } from './grading';
import type { GameState } from './state';
import { itemLabel } from '../content/collect';
import { tr } from './lang';

export interface DialogueUI {
  line(speaker: string, pl: string, en: string, script?: 'garbled'): Promise<void>;
  /** a comic page, full screen, until it is turned */
  picture(image: string, pl: string, en: string): Promise<void>;
  /** `ask`: the question they answer, shown above them */
  choose(options: { pl: string; en: string }[], ask?: { pl: string; en: string }): Promise<number>;
  /** runs a test, returns whether it was passed */
  test(test: Test): Promise<boolean>;
  close(): void;
}

/** how a word may stand in a line. French words are listed with their article (la gare) and their other form (vieux / vieille):
 *  the line may have either, with another article or none */
export function formsOf(word: string, lang: string): string[] {
  if (lang !== 'fr') return [normalize(word)];
  return word.split(' / ').map(f => normalize(f).replace(/^(?:le|la|les|l|un|une|des|du) (?=\S{2})/, ''));
}

/** vocabulary ids whose Polish form appears in a line (so reading counts as meeting the word) */
export function wordsIn(line: string, c: Content): string[] {
  const text = ` ${normalize(line)} `;
  const out: string[] = [];
  for (const w of c.words.values()) if (formsOf(w.pl, c.meta.code).some(form => form.length > 1 && text.includes(` ${form} `))) out.push(w.id);
  return out;
}

/** after a wrong answer: the same question again, or later */
export const AGAIN = [
  { pl: 'Spróbuję jeszcze raz.', en: "I'll try again." },
  { pl: 'Wrócę później.', en: "I'll come back later." },
];

/** the first node a talk would really begin with now, past its branches */
function entryOf(d: Dialogue, state: GameState): string {
  let id = d.start;
  for (let i = 0; i < 20 && d.nodes[id]?.branch; i++) id = d.nodes[id].branch!.find(b => state.check(b.when))?.next ?? '';
  return id;
}

export async function runDialogue(d: Dialogue, ui: DialogueUI, state: GameState, c: Content, names: (id: string) => string, start = d.start): Promise<string[]> {
  const visited: string[] = [];
  let id: string | undefined = start;
  /** the question he was asked last, and the line that led to it */
  let asked: string | undefined, lead: string | undefined;
  // he left at a question he got wrong: the talk goes on from there, unless something has happened since
  const left = start === d.start ? state.s.resume?.[d.id] : undefined;
  if (left && d.nodes[left.at]?.test && left.entry === entryOf(d, state)) {
    id = asked = left.at;
    lead = left.line;
    const n = lead ? d.nodes[lead] : undefined;
    if (n?.say) await ui.line(names(n.by ?? d.speaker), n.say, n.en ?? '', n.script);
  }
  const label = (item: string) => itemLabel(c, item, i => state.count(i), k => state.check(k));
  for (let steps = 0; id && steps < 200; steps++) {
    const n: Dialogue['nodes'][string] | undefined = d.nodes[id];
    if (!n) throw new Error(`dialogue ${d.id}: no node "${id}"`);
    const before = visited.at(-1);
    visited.push(id);
    if (n.branch) { id = n.branch.find(b => state.check(b.when))?.next; continue; }
    state.apply(n.effects, label);
    if (n.say) {
      if (n.script !== 'garbled') state.meet(wordsIn(n.say, c));
      if (n.image) await ui.picture(n.image, n.say, n.en ?? '');
      else if (!n.ask) await ui.line(names(n.by ?? d.speaker), n.say, n.en ?? '', n.script);
    }
    if (n.test) {
      const t = c.tests.get(n.test);
      if (!t) throw new Error(`dialogue ${d.id}: no test "${n.test}"`);
      if (asked !== id) { asked = id; lead = before && d.nodes[before].say ? before : undefined; }
      const ok = await ui.test(t);
      state.testResult(t.id, ok, t.words ?? []);
      if (ok) state.resumeAt(d.id);
      id = ok ? n.pass : n.fail;
      continue;
    }
    if (n.choices) {
      const open = n.choices.filter(ch => state.check(ch.when));
      const pick = await ui.choose(open.map(({ pl, en }) => ({ pl, en })), n.ask && n.say ? { pl: n.say, en: n.en ?? '' } : undefined);
      id = open[pick]?.next;
      continue;
    }
    if (n.retry && asked) {
      state.resumeAt(d.id, { at: asked, line: lead, entry: entryOf(d, state) });
      if (await ui.choose(c.strings ? AGAIN.map(({ pl, en }) => ({ pl: tr(pl), en })) : AGAIN) !== 0) break;
      id = asked;
      continue;
    }
    if (n.end) break;
    id = n.next;
  }
  ui.close();
  return visited;
}
