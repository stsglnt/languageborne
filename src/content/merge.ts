// Dialogues with the same id in several files (the narrator: one file per level) become one dialogue.
// A node id may appear only once across them; repeats are reported.
import type { Dialogue } from './types';

export function mergeDialogues(list: Dialogue[]): { dialogues: Dialogue[]; repeated: string[] } {
  const byId = new Map<string, Dialogue>(), repeated: string[] = [];
  for (const d of list) {
    const have = byId.get(d.id);
    if (!have) { byId.set(d.id, { ...d, nodes: { ...d.nodes } }); continue; }
    for (const [k, n] of Object.entries(d.nodes)) {
      if (k in have.nodes) repeated.push(`${d.id}:${k}`);
      have.nodes[k] = n;
    }
  }
  return { dialogues: [...byId.values()], repeated };
}
