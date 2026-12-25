// Saving and stats reporting.
// The save is always kept in this browser and, when signed in, on the server too; on start the newer copy wins.
// Every language has a save of its own. In the browser each has its own key; the server keeps one document for a player, with the
// Polish save at its top (as it always was) and the others under `langs`: writing one never touches another.
// Stats events are batched and sent every 15 s, and right away when the tab is hidden.
import { keyFor, lang as current, LANGS, type Lang } from '../systems/lang';
import type { Api, LbEvent } from './api';

const LOCAL_KEY = 'lb-save-v2';
// saves from before the world changed are dropped, so everyone starts at the beginning again
try { localStorage.removeItem('lb-save-v1'); } catch { /* ok */ }

/** forget this browser's save (the landing page's "Nowa gra") */
export function clearLocal(l: Lang = current) { try { localStorage.removeItem(keyFor(LOCAL_KEY, l)); } catch { /* ok */ } }
const FLUSH_MS = 15_000;
const WRITE_MS = 4_000;
const MAX_BATCH = 50;
/** how long what is known of the server's document may be relied on: another device may be playing the other language */
const DOC_MS = 60_000;

/** `owner`: the account this browser's copy belongs to; none for a guest's */
export interface Stored<T> { state: T; updatedAt: number; owner?: string }

export function readLocal<T>(l: Lang = current): Stored<T> | null {
  try {
    const raw = localStorage.getItem(keyFor(LOCAL_KEY, l));
    return raw ? (JSON.parse(raw) as Stored<T>) : null;
  } catch { return null; }
}

function writeLocal<T>(s: Stored<T>, l: Lang) {
  try { localStorage.setItem(keyFor(LOCAL_KEY, l), JSON.stringify(s)); } catch { /* private window or full: the server copy still works */ }
}

/** this browser's copy, unless it belongs to another account (a guest's copy goes to whoever signs in first) */
export function mine<T>(local: Stored<T> | null, account: string | null): Stored<T> | null {
  return local?.owner && account && local.owner !== account ? null : local;
}

/** the newer of the two copies (server wins a tie, so a second device catches up) */
export function newer<T>(local: Stored<T> | null, server: Stored<T> | null): Stored<T> | null {
  if (!local) return server;
  if (!server) return local;
  return server.updatedAt >= local.updatedAt ? server : local;
}

/** the one document the server keeps for a player */
export interface Doc { state: Record<string, unknown>; updatedAt: number }
/** `sent`: the document's time when it was written with this in it; `pl`: when the Polish save in it was last written */
interface Others { sent: number; pl: number; saves: Partial<Record<Lang, Stored<unknown>>> }
const othersOf = (doc: Doc | null) => (doc?.state.langs as Others | undefined);

/** one language's save out of the document */
export function saveIn<T>(doc: Doc | null, l: Lang): Stored<T> | null {
  if (!doc) return null;
  const langs = othersOf(doc);
  if (l !== 'pl') return (langs?.saves?.[l] as Stored<T> | undefined) ?? null;
  const { langs: _, ...state } = doc.state;
  // (a document with nothing but another language in it)
  if (!('version' in state)) return null;
  // a game from before there were languages carries `langs` along as it found it: then the document's own time is the Polish one's
  return { state: state as T, updatedAt: langs && langs.sent === doc.updatedAt ? langs.pl : doc.updatedAt };
}

/** the document with one language's save put in, the others as they were */
export function withSave<T>(doc: Doc | null, l: Lang, s: Stored<T>): Doc {
  const pl = l === 'pl' ? s : saveIn<Record<string, unknown>>(doc, 'pl');
  const saves: Others['saves'] = { ...othersOf(doc)?.saves };
  if (l !== 'pl') saves[l] = { state: s.state, updatedAt: s.updatedAt };
  // (the server takes nothing older than what it has)
  const updatedAt = Math.max(s.updatedAt, doc?.updatedAt ?? 0);
  const { langs: _, ...top } = (pl?.state ?? {}) as Record<string, unknown>;
  // who has only ever played in Polish has the plain save he always had
  return Object.keys(saves).length ? { state: { ...top, langs: { sent: updatedAt, pl: pl?.updatedAt ?? 0, saves } satisfies Others }, updatedAt } : { state: top, updatedAt };
}

/** of two documents (what is known here, what the server says) the newer save of each language */
function freshest(a: Doc | null, b: Doc | null): Doc | null {
  if (!a || !b) return a ?? b;
  let out = b.updatedAt >= a.updatedAt ? b : a;
  const other = out === b ? a : b;
  for (const l of LANGS) { const x = saveIn(other, l), y = saveIn(out, l); if (x && (!y || x.updatedAt > y.updatedAt)) out = withSave(out, l, x); }
  return out;
}

export class SaveSync<T> {
  private pending: Stored<T> | null = null;
  private timer: number | null = null;
  /** the server's document as last seen, and when; undefined: not asked yet */
  private doc: Doc | null | undefined;
  private seen = 0;

  constructor(private api: Pick<Api, 'loadSave' | 'peekSave' | 'writeSave' | 'userId'> | null, private lang: Lang = current) {
    addEventListener('visibilitychange', () => { if (document.hidden) void this.flush(true); });
  }

  async load(): Promise<T | null> {
    if (this.api) { this.doc = await this.api.loadSave(); this.seen = Date.now(); }
    return newer(mine(readLocal<T>(this.lang), this.api?.userId ?? null), saveIn<T>(this.doc ?? null, this.lang))?.state ?? null;
  }

  /** store now locally; send to the server a few seconds later (coalescing rapid changes) */
  save(state: T) {
    const s = { state, updatedAt: Date.now() };
    // played on after signing out, it is still that account's save
    writeLocal({ ...s, owner: this.api?.userId ?? readLocal<T>(this.lang)?.owner }, this.lang);
    if (!this.api) return;
    this.pending = s;
    if (this.timer === null) this.timer = window.setTimeout(() => void this.flush(), WRITE_MS);
  }

  /** `closing`: the page may be on its way out, there is no time to ask first (unless nothing is known yet) */
  async flush(closing = false) {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    const s = this.pending;
    this.pending = null;
    if (s && this.api && !(await this.write(s, closing))) this.pending ??= s; // retry with the next save
  }

  private async write(s: Stored<T>, closing: boolean): Promise<boolean> {
    // the other languages' saves go back as they are on the server now, not as they were when this page was opened
    if (this.doc === undefined || (!closing && Date.now() - this.seen > DOC_MS)) {
      const now = await this.api!.peekSave();
      if (now === undefined) return false;
      this.doc = freshest(this.doc ?? null, now);
      this.seen = Date.now();
    }
    // (somebody has played on further on another device)
    const there = saveIn<T>(this.doc, this.lang);
    if (there && there.updatedAt > s.updatedAt) return true;
    const doc = withSave(this.doc, this.lang, s);
    if (!(await this.api!.writeSave(doc.state, doc.updatedAt))) return false;
    this.doc = doc;
    return true;
  }
}

export class EventQueue {
  private queue: LbEvent[] = [];
  private playFrom = performance.now();

  constructor(private api: Api | null, private lang: string = current, private level = 'A1') {
    if (!api) return;
    window.setInterval(() => void this.flush(), FLUSH_MS);
    addEventListener('visibilitychange', () => {
      if (document.hidden) void this.flush(true);
      else this.playFrom = performance.now(); // time with the tab hidden is not play time
    });
  }

  push(e: LbEvent) { if (this.api) this.queue.push(e); }

  async flush(closing = false) {
    if (!this.api) return;
    const now = performance.now();
    const seconds = Math.round((now - this.playFrom) / 1000);
    this.playFrom = now;
    if (seconds > 0) this.queue.push({ kind: 'play', seconds: Math.min(seconds, 3600) });
    while (this.queue.length) {
      const batch = this.queue.splice(0, MAX_BATCH);
      const ok = await this.api.postEvents(this.lang, this.level, batch, closing);
      if (!ok) { this.queue.unshift(...batch.filter(e => e.kind !== 'play')); break; } // offline: keep and retry later
    }
  }
}
