// Everything the save remembers, and the only place it changes. Scenes and UI call these methods; each change
// is reported (for the save, the stats and the HUD) through `onChange` and `onEvent`.
import type { Condition, Effect } from '../content/types';
import type { LbEvent } from '../platform/api';
import type { Kept } from './kept';
import { slowaWord } from './plural';
import { tr } from './lang';

export const MAX_HP = 100;
export const MAX_STAMINA = 100;
/** słowa lost when a language test is failed (never below zero) */
export const FAIL_COST = 3;

/** the coats he can be given, by item id; without one he wears his own */
export const COATS = ['czarny-plaszcz'];

export interface Echo { map: string; x: number; z: number; slowa: number }

/** the question (`at`), the line that led to it, and where the talk would begin otherwise: once that changes, it begins there */
export interface Resume { at: string; line?: string; entry: string }

export interface SaveState {
  /** 3: the silent city (no occupier; words come back with the story). Older saves start over. */
  version: 3;
  map: string;
  /** where you stand (restored on load) */
  pos: { x: number; z: number; facing: number };
  /** where you last rested (a lost fight starts again at the map's beginning, not here) */
  checkpoint: { map: string; id: string; x: number; z: number } | null;
  slowa: number;
  flags: string[];
  items: Record<string, number>;
  /** words seen in dialogue (met) and passed in a test (learned) */
  met: string[];
  learned: string[];
  /** your dropped słowa, waiting where you fell */
  echo: Echo | null;
  deaths: number;
  /** tests passed (ids), for the journal */
  passed: string[];
  /** "map:id" of things smashed and pickups taken: they stay that way */
  broken: string[];
  taken: string[];
  /** words the player clicked to keep (systems/kept); missing in saves from before there were any */
  words?: Kept[];
  /** talks he left at a question he got wrong, by dialogue id: they go on from there (systems/dialogue) */
  resume?: Record<string, Resume>;
  /** the coat he has on (an item id of COATS); missing: his own */
  coat?: string;
}

export function freshSave(map: string, x: number, z: number, facing = 0): SaveState {
  return {
    version: 3, map, pos: { x, z, facing }, checkpoint: null, slowa: 0, flags: [], items: {},
    met: [], learned: [], echo: null, deaths: 0, passed: [], broken: [], taken: [],
  };
}

/** a loaded save from an older build gets the fields it lacks */
export const SAVE_VERSION = 3;

export function migrate(raw: unknown, fallback: SaveState): SaveState {
  if (!raw || typeof raw !== 'object' || (raw as SaveState).version !== SAVE_VERSION) return fallback;
  return { ...fallback, ...(raw as SaveState) };
}

/** has this save been across the river already? Saves from before the tram ran walked there: for them it runs at once */
export const beenAcross = (s: Pick<SaveState, 'map' | 'flags' | 'taken' | 'broken'>) => {
  const far = ['praga', 'stare', 'defilad', 'palac'];
  return ['praga', 'apteka', 'pasmanteria', 'stare-miasto', 'kawiarnia', 'podwale', 'labirynt', 'plac-defilad', 'szatnia', 'palac'].includes(s.map) || s.flags.some(f => far.includes(f.split('.')[0]))
    || [...s.taken, ...s.broken].some(k => /^(praga|apteka|pasmanteria|stare-miasto|kawiarnia|podwale|labirynt|plac-defilad|szatnia|palac):/.test(k));
};

export class GameState {
  hp = MAX_HP;
  stamina = MAX_STAMINA;
  onChange: () => void = () => {};
  onEvent: (e: LbEvent) => void = () => {};
  /** HUD notices: "+15 słów", "Masz: bilet" */
  onNotice: (pl: string, en: string) => void = () => {};

  constructor(public s: SaveState) {}

  has(flag: string) { return this.s.flags.includes(flag); }
  count(item: string) { return this.s.items[item] ?? 0; }

  check(c?: Condition): boolean {
    if (!c) return true;
    return (c.flags ?? []).every(f => this.has(f))
      && !(c.notFlags ?? []).some(f => this.has(f))
      && (c.items ?? []).every(i => this.count(i) > 0)
      && this.s.slowa >= (c.slowa ?? 0);
  }

  set(flag: string) { if (!this.has(flag)) { this.s.flags.push(flag); this.onChange(); } }
  unset(flag: string) { this.s.flags = this.s.flags.filter(f => f !== flag); this.onChange(); }

  give(item: string, label?: string) {
    this.s.items[item] = this.count(item) + 1;
    if (label) this.onNotice(`${tr('Masz:')} ${label}`, `You got: ${label}`);
    this.onChange();
  }
  take(item: string) {
    if (this.count(item) > 0) this.s.items[item] = this.count(item) - 1;
    if (this.s.items[item] === 0) delete this.s.items[item];
    this.onChange();
  }

  /** the coat he has on, if it is not his own */
  get coat() { const c = this.s.coat; return c && COATS.includes(c) && this.count(c) > 0 ? c : undefined; }
  /** puts on a coat he has been given, or (without one) his own again */
  wear(coat?: string) {
    if (coat && !(COATS.includes(coat) && this.count(coat) > 0)) return;
    this.s.coat = coat;
    this.onChange();
  }

  addSlowa(n: number) {
    if (!n) return;
    this.s.slowa = Math.max(0, this.s.slowa + n);
    this.onNotice(`${n > 0 ? '+' : '−'}${Math.abs(n)} ${slowaWord(n)}`, `${n > 0 ? '+' : '−'}${Math.abs(n)} words`);
    this.onChange();
  }

  /** remembers (or, without `r`, forgets) the question a talk goes on from */
  resumeAt(dialogue: string, r?: Resume) {
    if (!r && !this.s.resume?.[dialogue]) return;
    const { [dialogue]: _, ...rest } = this.s.resume ?? {};
    this.s.resume = r ? { ...rest, [dialogue]: r } : rest;
    this.onChange();
  }

  /** the player saw a word in a line or a test */
  /** smashed props and taken pickups, keyed "map:id" */
  marked(list: 'broken' | 'taken', key: string) { return this.s[list].includes(key); }
  mark(list: 'broken' | 'taken', key: string) {
    if (this.marked(list, key)) return;
    this.s[list].push(key);
    this.onChange();
  }

  meet(ids: string[]) {
    let changed = false;
    for (const id of ids) if (!this.s.met.includes(id)) { this.s.met.push(id); changed = true; }
    if (changed) this.onChange();
  }

  /** the player proved they know a word (passed a test with it, or was taught it) */
  learn(ids: string[]) {
    this.meet(ids);
    for (const id of ids) {
      if (this.s.learned.includes(id)) continue;
      this.s.learned.push(id);
      this.onEvent({ kind: 'word', id });
    }
    this.onChange();
  }

  testResult(id: string, ok: boolean, words: string[] = []) {
    this.onEvent({ kind: 'test', id, ok });
    if (ok) {
      if (!this.s.passed.includes(id)) this.s.passed.push(id);
      this.learn(words);
    } else {
      this.meet(words);
      if (this.s.slowa > 0) this.addSlowa(-Math.min(FAIL_COST, this.s.slowa));
    }
    this.onChange();
  }

  apply(effects: Effect[] = [], labels: (item: string) => string = i => i) {
    for (const e of effects) {
      if (e.set) this.set(e.set);
      if (e.unset) this.unset(e.unset);
      if (e.give) this.give(e.give, labels(e.give));
      if (e.take) this.take(e.take);
      if (e.wear) this.wear(e.wear);
      if (e.slowa) this.addSlowa(e.slowa);
      if (e.learn) this.learn(e.learn);
      if (e.heal) { this.hp = e.heal === true ? MAX_HP : Math.min(MAX_HP, this.hp + e.heal); this.onChange(); }
    }
  }

  /** stamina: spend if there is enough (actions can start at any positive stamina, souls-style) */
  spend(n: number): boolean {
    if (this.stamina <= 0) return false;
    this.stamina = Math.max(-10, this.stamina - n);
    return true;
  }

  /** dying drops your słowa where you fell; an older echo is lost for good */
  die(map: string, x: number, z: number) {
    this.s.deaths++;
    this.s.echo = this.s.slowa > 0 ? { map, x, z, slowa: this.s.slowa } : null;
    this.s.slowa = 0;
    this.onEvent({ kind: 'death', id: map });
    this.onChange();
  }

  /** a boss fight lost: the world goes white for a moment and the fight starts over. Nothing is dropped */
  faint(map: string) {
    this.s.deaths++;
    this.onEvent({ kind: 'death', id: map });
    this.onChange();
  }

  recoverEcho() {
    const e = this.s.echo;
    if (!e) return 0;
    this.s.echo = null;
    this.s.slowa += e.slowa;
    this.onNotice(`${tr('Odzyskane słowa:')} ${e.slowa}`, `Recovered words: ${e.slowa}`);
    this.onChange();
    return e.slowa;
  }

  rest(map: string, id: string, x: number, z: number) {
    this.hp = MAX_HP;
    this.stamina = MAX_STAMINA;
    this.s.checkpoint = { map, id, x, z };
    this.onChange();
  }
}
