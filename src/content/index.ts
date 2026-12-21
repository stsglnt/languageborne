// Loads every content file at build time (YAML → JSON by the Vite plugin) and indexes it by id.
import type { MapDef } from '../world/map';
import type { Dialogue, EnemyType, ItemDef, QuestDef, LangMeta, QuestData, Test, Vocab, Word } from './types';

const yaml = import.meta.glob<{ default: unknown }>('../../content/**/*.yaml', { eager: true });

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
  enemies: Map<string, EnemyType>;
  maps: Map<string, MapDef>;
  /** where a new game starts */
  startMap: string;
}

export function indexContent(lang = 'pl', level = 'a1'): Content {
  const base = `/locales/${lang}/`;
  const meta = files(base + 'meta.yaml')[0] as LangMeta;
  const vocab = files(`${base}${level}/vocab.yaml`)[0] as Vocab;
  const tests = (files(`${base}${level}/tests/`) as Test[][]).flat();
  const dialogues = files(`${base}${level}/dialogues/`) as Dialogue[];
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
    enemies: new Map(enemies.map(e => [e.id, e])),
    maps: new Map((files('/maps/') as MapDef[]).map(m => [m.id, m])),
    startMap: 'centralna',
  };
}

let cached: Content | null = null;
export const content = () => (cached ??= indexContent());
