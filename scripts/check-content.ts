// npm run check: load every content file the way the game does and report mistakes.
// Exits with 1 on errors; warnings are printed but don't fail.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';
import type { Content } from '../src/content';
import type { Dialogue, EnemyType, LangMeta, QuestData, Test, Vocab } from '../src/content/types';
import { validate } from '../src/content/validate';
import type { MapDef } from '../src/world/map';

const root = join(import.meta.dirname, '..', 'content');
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.yaml') ? [p] : []; });
const load = (p: string) => {
  try { return parse(readFileSync(p, 'utf8')); } catch (e) { console.error(`✗ ${relative(root, p)}: ${(e as Error).message}`); process.exit(1); }
};
const all = walk(root).sort();
const under = (dir: string) => all.filter(p => p.startsWith(join(root, dir)));

let failed = false;
const maps = under('maps').map(p => load(p) as MapDef);
for (const lang of readdirSync(join(root, 'locales'))) {
  for (const level of readdirSync(join(root, 'locales', lang)).filter(l => statSync(join(root, 'locales', lang, l)).isDirectory())) {
    const base = `locales/${lang}/${level}`;
    const vocab = load(join(root, base, 'vocab.yaml')) as Vocab;
    const tests = under(`${base}/tests`).flatMap(p => load(p) as Test[]);
    const dialogues = under(`${base}/dialogues`).map(p => load(p) as Dialogue[] | Dialogue).flat();
    const quests = load(join(root, 'quests.yaml')) as QuestData;
    const c: Content = {
      meta: load(join(root, 'locales', lang, 'meta.yaml')) as LangMeta,
      vocab,
      words: new Map(vocab.words.map(w => [w.id, w])),
      tests: new Map(tests.map(t => [t.id, t])),
      dialogues: new Map(dialogues.map(d => [d.id, d])),
      items: new Map(quests.items.map(i => [i.id, i])),
      flags: quests.flags,
      quests: quests.quests ?? [],
      enemies: new Map((load(join(root, 'enemies.yaml')) as EnemyType[]).map(e => [e.id, e])),
      maps: new Map(maps.map(m => [m.id, m])),
      startMap: 'centralna',
    };
    // test ids must be unique across files too (the Map above would hide duplicates)
    const ids = tests.map(t => t.id);
    const problems = validate(c, maps);
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) problems.push({ where: 'tests', msg: `duplicate id "${id}"` });
    const errors = problems.filter(p => !p.warn), warns = problems.filter(p => p.warn);
    for (const p of warns) console.warn(`! ${base} · ${p.where}: ${p.msg}`);
    for (const p of errors) console.error(`✗ ${base} · ${p.where}: ${p.msg}`);
    console.log(`${errors.length ? '✗' : '✓'} ${base}: ${vocab.words.length} words, ${tests.length} tests, ${dialogues.length} dialogues, ${maps.length} maps — ${errors.length} errors, ${warns.length} warnings`);
    if (errors.length) failed = true;
  }
}
process.exit(failed ? 1 : 0);
