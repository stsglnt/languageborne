// Loads every content file at build time (YAML → JSON by the Vite plugin) and indexes it by id.
import type { MapDef } from '../world/map';
import type { Dialogue, EnemyType, ItemDef, KeyDef, QuestDef, LangMeta, QuestData, SecretDef, Test, Vocab, Word, RecoveryDef, Voices, ExamDef } from './types';
import { mergeDialogues } from './merge';
import { adapt } from './adapt';
import { packs } from './packs';
import { lang, setStrings, type Lang } from '../systems/lang';
import { setVoice } from '../systems/aphasia';
import type { PuzzleDef } from '../systems/puzzles';

// (the Polish and what all languages share; the others come only when they are played: packs.ts)
const yaml = import.meta.glob<{ default: unknown }>(['../../content/*.yaml', '../../content/maps/*.yaml', '../../content/locales/pl/**/*.yaml'], { eager: true });

function files(prefix: string): unknown[] {
  return Object.entries(yaml).filter(([p]) => p.includes(prefix)).sort(([a], [b]) => a.localeCompare(b)).map(([, m]) => m.default);
}

export interface Content {
  meta: LangMeta;
  vocab: Vocab;
  words: Map<string, Word>;
  tests: Map<string, Test>;
  dialogues: Map<string, Dialogue>;
  items: Map<string, ItemDef>;
  flags: Record<string, string>;
  /** cases shown in the notebook */
  quests: QuestDef[];
  /** the diary pages and the key in parts (quests.yaml) */
  secret?: SecretDef;
  key?: KeyDef;
  /** how broken the world's words are as the story goes (quests.yaml) */
  recovery?: RecoveryDef;
  /** voices from windows (locales/<lang>/voices.yaml) */
  voices?: Voices;
  /** the last boss: the talk by the hospital bed (the last level's exam.yaml) */
  exam?: ExamDef;
  /** things to inspect (puzzles.yaml); where they stand is on the maps */
  puzzles: Map<string, PuzzleDef>;
  enemies: Map<string, EnemyType>;
  maps: Map<string, MapDef>;
  /** where a new game starts */
  startMap: string;
  /** the interface in another language, by its Polish text (adapt.ts); none for Polish */
  strings?: Record<string, string>;
}

/** the level folders of a language in order (a1, a2, …): the journey goes through them one after another */
export function levelsOf(lang = 'pl'): string[] {
  const re = new RegExp(`/locales/${lang}/([a-z]\\d)/vocab\\.yaml$`);
  return [...new Set(Object.keys(yaml).flatMap(p => { const m = p.match(re); return m ? [m[1]] : []; }))].sort();
}

/** everything for one language: every level's words, tests and dialogues together, each word tagged with its level */
export function indexContent(lang = 'pl'): Content {
  const base = `/locales/${lang}/`;
  const meta = files(base + 'meta.yaml')[0] as LangMeta;
  const levels = levelsOf(lang).map(l => files(`${base}${l}/vocab.yaml`)[0] as Vocab);
  const vocab: Vocab = {
    lang, level: levels[0]?.level ?? 'A1',
    topics: Object.assign({}, ...levels.map(v => v.topics)),
    words: levels.flatMap(v => v.words.map(w => ({ ...w, level: v.level }))),
  };
  // every level's tests and dialogues (content/locales/<lang>/<level>/tests|dialogues/*.yaml)
  const under = (kind: string) => Object.entries(yaml).filter(([p]) => p.includes(base) && p.includes(`/${kind}/`))
    .sort(([x], [y]) => x.localeCompare(y)).map(([, m]) => m.default);
  const tests = (under('tests') as Test[][]).flat();
  const { dialogues } = mergeDialogues((under('dialogues') as (Dialogue | Dialogue[])[]).flat());
  const quests = files('/quests.yaml')[0] as QuestData;
  const enemies = files('/enemies.yaml')[0] as EnemyType[];
  return {
    meta, vocab,
    words: new Map(vocab.words.map(w => [w.id, w])),
    tests: new Map(tests.map(t => [t.id, t])),
    dialogues: new Map(dialogues.map(d => [d.id, d])),
    items: new Map(quests.items.map(i => [i.id, i])),
    flags: quests.flags,
    quests: quests.quests ?? [],
    secret: quests.secret,
    key: quests.key,
    recovery: quests.recovery,
    voices: files(base + 'voices.yaml')[0] as Voices | undefined,
    exam: (Object.entries(yaml).find(([p]) => p.includes(base) && p.endsWith('/exam.yaml'))?.[1].default as ExamDef | undefined),
    puzzles: new Map((files('/puzzles.yaml')[0] as PuzzleDef[]).map(p => [p.id, p])),
    enemies: new Map(enemies.map(e => [e.id, e])),
    maps: new Map((files('/maps/') as MapDef[]).map(m => [m.id, m])),
    startMap: 'centralna',
  };
}

let cached: Content | null = null;
/** the game's content in the language that was loaded, Polish unless `loadContent` has brought another */
export const content = () => (cached ??= indexContent());

/** fetches the words of the language being learned and lays them over the Polish game */
export async function loadContent(l: Lang = lang): Promise<Content> {
  if (l === 'pl') return content();
  const { default: pack } = await packs[l]();
  cached = adapt(indexContent(), pack);
  setStrings(cached.strings ?? {});
  setVoice(l);
  return cached;
}
