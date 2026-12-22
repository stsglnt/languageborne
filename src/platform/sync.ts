// Saving and stats reporting.
// The save is always kept in this browser and, when signed in, on the server too; on start the newer copy wins.
// Stats events are batched and sent every 15 s, and right away when the tab is hidden.
import type { Api, LbEvent } from './api';

const LOCAL_KEY = 'lb-save-v2';
// saves from before the world changed are dropped, so everyone starts at the beginning again
try { localStorage.removeItem('lb-save-v1'); } catch { /* ok */ }

/** forget this browser's save (the landing page's "Nowa gra") */
export function clearLocal() { try { localStorage.removeItem(LOCAL_KEY); } catch { /* ok */ } }
const FLUSH_MS = 15_000;
const WRITE_MS = 4_000;
const MAX_BATCH = 50;

/** `owner`: the account this browser's copy belongs to; none for a guest's */
export interface Stored<T> { state: T; updatedAt: number; owner?: string }

export function readLocal<T>(): Stored<T> | null {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as Stored<T>) : null;
  } catch { return null; }
}

function writeLocal<T>(s: Stored<T>) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(s)); } catch { /* private window or full: the server copy still works */ }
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

export class SaveSync<T> {
  private pending: Stored<T> | null = null;
  private timer: number | null = null;

  constructor(private api: Api | null) {
    addEventListener('visibilitychange', () => { if (document.hidden) void this.flush(); });
  }

  async load(): Promise<T | null> {
    const server = this.api ? await this.api.loadSave() as Stored<T> | null : null;
    return newer(mine(readLocal<T>(), this.api?.userId ?? null), server)?.state ?? null;
  }

  /** store now locally; send to the server a few seconds later (coalescing rapid changes) */
  save(state: T) {
    const s = { state, updatedAt: Date.now() };
    // played on after signing out, it is still that account's save
    writeLocal({ ...s, owner: this.api?.userId ?? readLocal<T>()?.owner });
    if (!this.api) return;
    this.pending = s;
    if (this.timer === null) this.timer = window.setTimeout(() => void this.flush(), WRITE_MS);
  }

  async flush() {
    if (this.timer !== null) { clearTimeout(this.timer); this.timer = null; }
    const s = this.pending;
    this.pending = null;
    if (s && this.api && !(await this.api.writeSave(s.state, s.updatedAt))) this.pending ??= s; // retry with the next save
  }
}

export class EventQueue {
  private queue: LbEvent[] = [];
  private playFrom = performance.now();

  constructor(private api: Api | null, private lang = 'pl', private level = 'A1') {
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
