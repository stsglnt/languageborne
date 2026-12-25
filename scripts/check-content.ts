// npm run check: load every content file the way the game does and report mistakes.
// Exits with 1 on errors; warnings are printed but don't fail.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from 'yaml';
import type { Content } from '../src/content';
import type { Dialogue, EnemyType, LangMeta, QuestData, Test, Vocab } from '../src/content/types';
import { adapt } from '../src/content/adapt';
import { packOf } from '../src/content/pack';
import { validate } from '../src/content/validate';
import { mergeDialogues } from '../src/content/merge';
import type { MapDef } from '../src/world/map';
import type { PuzzleDef } from '../src/systems/puzzles';

const root = join(import.meta.dirname, '..', 'content');
const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.yaml') ? [p] : []; });
const load = (p: string) => {
  try { return parse(readFileSync(p, 'utf8')); } catch (e) { console.error(`✗ ${relative(root, p)}: ${(e as Error).message}`); process.exit(1); }
};
const all = walk(root).sort();
const under = (dir: string) => all.filter(p => p.startsWith(join(root, dir)));

interface Problem { where: string; msg: string; warn?: boolean }
let failed = false;
const maps = under('maps').map(p => load(p) as MapDef);
let polish: Content;
// the Polish game, whole
{
  const lang = 'pl';
  // a language is played through all its levels in order, so they're checked together (A2 builds on A1's words)
  const levels = readdirSync(join(root, 'locales', lang)).filter(l => statSync(join(root, 'locales', lang, l)).isDirectory()).sort();
  const vocabs = levels.map(l => load(join(root, 'locales', lang, l, 'vocab.yaml')) as Vocab);
  const vocab: Vocab = { lang, level: vocabs[0].level, topics: Object.assign({}, ...vocabs.map(v => v.topics)), words: vocabs.flatMap(v => v.words.map(w => ({ ...w, level: v.level }))) };
  const tests = levels.flatMap(l => under(`locales/${lang}/${l}/tests`).flatMap(p => load(p) as Test[]));
  const { dialogues, repeated } = mergeDialogues(levels.flatMap(l => under(`locales/${lang}/${l}/dialogues`).map(p => load(p) as Dialogue[] | Dialogue).flat()));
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
    secret: quests.secret,
    key: quests.key,
    recovery: quests.recovery,
    voices: existsSync(join(root, 'locales', lang, 'voices.yaml')) ? load(join(root, 'locales', lang, 'voices.yaml')) as Content['voices'] : undefined,
    exam: levels.map(l => join(root, 'locales', lang, l, 'exam.yaml')).filter(existsSync).map(p => load(p) as Content['exam'])[0],
    puzzles: new Map((load(join(root, 'puzzles.yaml')) as PuzzleDef[]).map(p => [p.id, p])),
    enemies: new Map((load(join(root, 'enemies.yaml')) as EnemyType[]).map(e => [e.id, e])),
    maps: new Map(maps.map(m => [m.id, m])),
    startMap: 'centralna',
  };
  // ids must be unique across files and levels too (the Maps above would hide duplicates)
  const ids = tests.map(t => t.id), dids = dialogues.map(d => d.id);
  const problems = validate(c, maps);
  for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) problems.push({ where: 'tests', msg: `duplicate id "${id}"` });
  for (const id of new Set(dids.filter((x, i) => dids.indexOf(x) !== i))) problems.push({ where: 'dialogues', msg: `duplicate id "${id}"` });
  for (const k of repeated) problems.push({ where: 'dialogues', msg: `node "${k}" is defined in more than one file` });
  polish = c;
  report(lang, levels.map((l, i) => `${l}: ${vocabs[i].words.length} words`), c, problems);
}
// Every other language: its words laid over the Polish game (src/content/adapt.ts). What it hasn't said yet is a warning, and Polish in the game.
for (const lang of readdirSync(join(root, 'locales')).filter(l => l !== 'pl')) {
  const pack = packOf(Object.fromEntries(under(`locales/${lang}/`).map(p => [p, load(p)])));
  const lacking: Problem[] = [];
  const c = adapt(polish, pack, (where, pl) => lacking.push({ where, msg: `not in ${lang}: ${pl.slice(0, 90)}`, warn: true }));
  const problems = [...lacking, ...validate(c, [...c.maps.values()])];
  for (const [kind, ids] of [['test', pack.levels.flatMap(l => l.tests.map(t => t.id))], ['word', pack.levels.flatMap(l => l.vocab.words.map(w => w.id))]] as const) {
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) problems.push({ where: `${kind}s`, msg: `duplicate id "${id}"` });
  }
  report(lang, pack.levels.map(l => `${l.vocab.level.toLowerCase()}: ${l.vocab.words.length} words`), c, problems);
}

function report(lang: string, per: string[], c: Content, problems: Problem[]) {
  const errors = problems.filter(p => !p.warn), warns = problems.filter(p => p.warn);
  for (const p of warns) console.warn(`! ${lang} · ${p.where}: ${p.msg}`);
  for (const p of errors) console.error(`✗ ${lang} · ${p.where}: ${p.msg}`);
  console.log(`${errors.length ? '✗' : '✓'} ${lang}: ${per.join(', ')}, ${c.tests.size} tests, ${c.dialogues.size} dialogues, ${c.maps.size} maps — ${errors.length} errors, ${warns.length} warnings`);
  if (errors.length) failed = true;
}
process.exit(failed ? 1 : 0);
