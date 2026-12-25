// Another language over the Polish game. The story (who stands where, what leads to what, flags, tests' places) is written
// once, in Polish; a language brings only its words: content/locales/<lang>/
//   strings.yaml               Polish text → its own, for everything shared: interface, maps, quests, enemies
//   puzzles.yaml               by puzzle id: the fields that change
//   <level>/dialogues.yaml     by dialogue and node id: the line, or { say, en, choices, learn }
//   <level>/tests.yaml, vocab.yaml, voices.yaml, exam.yaml: its own, whole (same test and word ids as the Polish)
// What is missing is reported by `npm run check` and stays Polish, so a new Polish scene never breaks another language.
import type { PuzzleDef } from '../systems/puzzles';
import type { MapDef } from '../world/map';
import type { Content } from './index';
import type { Dialogue, EnemyType, ExamDef, LangMeta, Test, Vocab, Voices, Word } from './types';

/** a node's words: only the line, or more. `choices`: in the order of the Polish ones; `en` where the translation differs, too */
export type NodeWords = string | { say?: string; en?: string; choices?: (string | { pl: string; en: string })[]; learn?: string[] };
export interface Pack {
  meta: LangMeta;
  strings: Record<string, string>;
  puzzles: Record<string, Partial<Record<string, unknown>>>;
  levels: { dialogues: Record<string, Record<string, NodeWords>>; tests: Test[]; vocab: Vocab }[];
  voices?: Voices;
  exam?: ExamDef;
}

/** every level's words as one list, each tagged with its level */
export function joinVocab(lang: string, levels: Vocab[]): Vocab {
  return { lang, level: levels[0]?.level ?? 'A1', topics: Object.assign({}, ...levels.map(v => v.topics)), words: levels.flatMap(v => v.words.map((w): Word => ({ ...w, level: v.level }))) };
}

/** the fields of shared content that are read by the player (never ids, colours or model names) */
const TEXT = new Set(['pl', 'en', 'name', 'text', 'lines', 'signs', 'from', 'note', 'title']);
/** …and what looks like one of them but isn't: the `note` of a pickup names a narrator node, `from` may be a map */
const isId = (key: string, s: string) => (key === 'note' || key === 'from') && /^[a-z0-9.-]+$/.test(s);

/** what the English translations of the Polish game call by a Polish name, and are called something else here */
const ENGLISH: [RegExp, string][] = [
  [/\bPani (?=\p{Lu})/gu, 'Madame '], [/\bPan (?=\p{Lu})/gu, 'Monsieur '], [/\bsłowa\b/g, 'words'], [/\bPolish\b/g, 'French'],
  [/Węgiel/g, 'Charbon'], [/LEKSYKON/g, 'LEXIQUE'], [/Warszawa Centralna/g, 'Warsaw Central'],
];
const english = (s: string) => ENGLISH.reduce((t, [from, to]) => t.replace(from, to), s);

/** French sets a space before ? ! ; : and inside « »: it must never break there */
const FRENCH = (s: string) => s.replace(/ ([?!;:»])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/(\d) (?=(?:h|heures?|euros?|zlotys?|%)\b)/g, '$1\u00a0');

function walk<T>(x: T, text: (s: string, key: string) => string, key = ''): T {
  if (typeof x === 'string') return text(x, key) as T;
  if (Array.isArray(x)) return x.map(y => walk(y, text, key)) as T;
  if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, walk(v, text, k)])) as T;
  return x;
}

export function adapt(base: Content, raw: Pack, missing: (where: string, pl: string) => void = () => {}): Content {
  const code = raw.meta.code;
  // (strings.yaml is looked up by its Polish side, which stays as it is)
  const set = code === 'fr' ? FRENCH : (s: string) => s;
  const own = <T>(x: T): T => walk(x, (s, k) => (['en', 'exEn', 'hint', 'explain'].includes(k) ? s : set(s)));
  const strings = Object.fromEntries(Object.entries(raw.strings).map(([k, v]) => [k, set(v)]));

  // (the comic is lettered in the language: its pages are in a folder of their own)
  const comic = (s: string) => s.replace('/comic/', `/comic/${code}/`);

  const shared = <T>(x: T, where: string): T => walk(x, (s, key) => {
    if (key === 'comic') return comic(s);
    if (!TEXT.has(key) || isId(key, s)) return s;
    if (key === 'en') return strings[s] ?? english(s);
    if (strings[s] !== undefined) return strings[s];
    if (/\p{L}/u.test(s)) missing(where, s);
    return s;
  });

  const lines = new Map<string, Record<string, NodeWords>>();
  for (const l of raw.levels) for (const [id, nodes] of Object.entries(l.dialogues)) {
    const have = lines.get(id) ?? {};
    for (const [n, v] of Object.entries(nodes)) {
      if (n in have) missing(`dialogue ${id}:${n}`, 'given twice');
      if (!base.dialogues.get(id)?.nodes[n]) missing(`dialogue ${id}:${n}`, 'no such node in the Polish');
      have[n] = v;
    }
    lines.set(id, have);
  }
  const dialogues = new Map([...base.dialogues].map(([id, d]) => {
    const words = lines.get(id) ?? {};
    const nodes = Object.fromEntries(Object.entries(d.nodes).map(([nid, n]) => {
      const w = words[nid], o = typeof w === 'string' ? { say: w } : w ?? {}, where = `dialogue ${id}:${nid}`;
      if (n.say && !o.say) missing(where, n.say);
      const out = { ...n };
      if (n.image) out.image = comic(n.image);
      if (n.say) { out.say = set(o.say ?? n.say); out.en = o.en ?? english(n.en ?? ''); }
      if (n.choices) out.choices = n.choices.map((c, i) => {
        const t = o.choices?.[i];
        if (!t) missing(`${where} choice ${i + 1}`, c.pl);
        return { ...c, pl: set((typeof t === 'string' ? t : t?.pl) ?? c.pl), en: (typeof t === 'object' ? t.en : undefined) ?? english(c.en) };
      });
      if (o.choices && o.choices.length !== n.choices?.length) missing(where, `${o.choices.length} choices for ${n.choices?.length ?? 0}`);
      if (o.learn) out.effects = [...(n.effects ?? []).filter(e => !e.learn), { learn: o.learn }];
      return [nid, out];
    }));
    return [id, { ...d, nodes } as Dialogue];
  }));

  const puzzles = new Map([...base.puzzles].map(([id, p]) => {
    const w = raw.puzzles[id];
    if (!w) missing(`puzzle ${id}`, p.title);
    return [id, { ...p, en: english(p.en), ...own(w ?? {}) } as PuzzleDef];
  }));
  for (const id of Object.keys(raw.puzzles)) if (!base.puzzles.has(id)) missing(`puzzle ${id}`, 'no such puzzle in the Polish');

  const vocab = own(joinVocab(code, raw.levels.map(l => l.vocab)));
  const tests = raw.levels.flatMap(l => own(l.tests));
  for (const id of base.tests.keys()) if (!tests.some(t => t.id === id)) missing(`test ${id}`, 'no such test');
  return {
    ...base,
    meta: raw.meta, vocab, dialogues, puzzles,
    words: new Map(vocab.words.map(w => [w.id, w])),
    tests: new Map(tests.map(t => [t.id, t])),
    items: new Map([...base.items].map(([k, v]) => [k, shared(v, `item ${k}`)])),
    quests: shared(base.quests, 'quests'),
    secret: shared(base.secret, 'secret'),
    enemies: new Map([...base.enemies].map(([k, v]) => [k, shared(v, `enemy ${k}`) as EnemyType])),
    maps: new Map([...base.maps].map(([k, v]) => [k, shared(v, `map ${k}`) as MapDef])),
    voices: own(raw.voices),
    exam: own(raw.exam),
    strings,
  };
}
