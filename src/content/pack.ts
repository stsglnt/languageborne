// A language folder (content/locales/<lang>/) as one thing; the game and `npm run check` read it the same way.
import type { Pack } from './adapt';

/** `files`: what each file says, by its path */
export function packOf(files: Record<string, unknown>): Pack {
  const all = Object.entries(files).sort(([a], [b]) => a.localeCompare(b));
  const get = (end: string) => all.find(([p]) => p.endsWith(end))?.[1];
  const levels = [...new Set(all.flatMap(([p]) => p.match(/\/([a-z]\d)\/[a-z]+\.yaml$/)?.[1] ?? []))];
  return {
    meta: get('/meta.yaml'), strings: get('/strings.yaml'), puzzles: get('/puzzles.yaml'), voices: get('/voices.yaml'), exam: get('/exam.yaml'),
    levels: levels.map(l => ({ dialogues: get(`/${l}/dialogues.yaml`), tests: get(`/${l}/tests.yaml`), vocab: get(`/${l}/vocab.yaml`) })),
  } as Pack;
}
