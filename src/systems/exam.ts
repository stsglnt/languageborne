// The last boss: the talk by the hospital bed (content/locales/<lang>/<level>/exam.yaml). Every wrong answer is a slip, and
// what people say comes apart a little more (never what leads into a question); one slip too many and he is lost. The screen is behind DialogueUI and the
// hooks, so this runs in tests without a browser.
import type { Content } from '../content';
import type { ExamDef, ExamLine } from '../content/types';
import { garble } from './aphasia';
import { wordsIn, type DialogueUI } from './dialogue';
import type { GameState } from './state';

export interface ExamRun {
  /** how many wrong answers he survives */
  mercy: number;
  /** 0 the first time, then one more for every new try: other versions of the questions, and nothing told twice */
  attempt: number;
  names: (id: string) => string;
  /** somebody begins to speak, or (null) has finished */
  speaks?: (by: string | null) => void;
  slipped?: (slips: number) => void;
}

/** how clear people's words still are after so many slips */
export const clarityAfter = (exam: ExamDef, slips: number) => (slips ? exam.clarity[Math.min(slips, exam.clarity.length) - 1] : 1);

/** true: awake; false: lost */
export async function runExam(exam: ExamDef, ui: DialogueUI, state: GameState, c: Content, run: ExamRun): Promise<boolean> {
  let slips = 0;
  /** his father has spoken to him (on a new try he long has) */
  let dad = run.attempt > 0;
  const say = async (lines: ExamLine[] = [], whole = false) => {
    for (const l of lines) {
      if (!state.check(l.when)) continue;
      const clear = whole ? 1 : clarityAfter(exam, slips);
      dad ||= l.by === 'tata';
      if (clear === 1) state.meet(wordsIn(l.pl, c));
      run.speaks?.(l.by);
      // his own thoughts stay whole; once others' words are mostly gone there is nothing left to translate
      if (l.by === 'narrator') await ui.line('', l.pl, l.en);
      else await ui.line(run.names(l.by), garble(l.pl, clear, 'exam'), clear < 0.5 ? '' : l.en);
      run.speaks?.(null);
    }
  };
  for (const [i, s] of exam.steps.entries()) {
    if (s.once && run.attempt) continue;
    // what leads into a question is part of it: always spelled right, however many slips
    await say(s.lines, s.whole || !!s.tests);
    if (!s.tests) continue;
    const next = exam.steps[i + 1], leads = !!next?.tests && !next.lines;
    const t = c.tests.get(s.tests[run.attempt % s.tests.length])!;
    // (the name is the one thing he cannot do without: it is asked until he says it, or is lost)
    for (;;) {
      const ok = await ui.test(t);
      state.testResult(t.id, ok, t.words ?? []);
      // (once he has said the name, every word is whole again)
      if (ok) { if (s.must) run.slipped?.(0); await say(s.right, s.must || leads); break; }
      slips++;
      run.slipped?.(slips);
      if (slips > run.mercy) { ui.close(); return false; }
      const words = dad ? exam.slip : exam.early;
      await say([words[Math.min(slips, words.length) - 1]]);
      if (!s.must) break;
    }
  }
  ui.close();
  return true;
}
