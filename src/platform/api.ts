// Sign-in and the shared API (the same Supabase project and FastAPI server as Pythonborne).
//  - api mode:   VITE_API_URL + Supabase settings are set: Google sign-in, saves and stats on the server
//  - local mode: nothing set (or playing as a guest): saves stay in this browser, no stats are sent
import type { Session, SupabaseClient } from '@supabase/supabase-js';

const env = import.meta.env as Record<string, string | undefined>;
export const API_URL = (env.VITE_API_URL ?? '').replace(/\/$/, '');
const SUPABASE_URL = env.VITE_SUPABASE_URL ?? '';
const SUPABASE_KEY = env.VITE_SUPABASE_ANON_KEY ?? '';
/** true when this build can sign in and talk to the server */
export const apiMode = !!(API_URL && SUPABASE_URL && SUPABASE_KEY);

export interface Me { player: { id: string; email: string; is_admin: boolean }; is_owner?: boolean }
export interface LbStats {
  lang: string; level: string; words_learned: number; tests_passed: number; tests_failed: number;
  deaths: number; bosses_beaten: number; seconds_played: number; region: string;
}
export interface AdminLbRow extends LbStats {
  email: string; first_seen: string | null; last_seen: string | null; last_sign_in: string | null; save_updated: string | null;
}
export interface AdminPlayer { guest?: boolean; email: string; handle: string; first_seen: string | null; last_seen: string | null; save_updated: string | null }
/** what the game reports; the server turns these into the stats (see docs/API.md in the Pythonborne repo) */
export type LbEvent =
  | { kind: 'test'; id: string; ok: boolean }
  | { kind: 'word'; id: string }
  | { kind: 'death'; id?: string }
  | { kind: 'boss'; id: string }
  | { kind: 'region'; id: string }
  | { kind: 'play'; seconds: number };

let supa: SupabaseClient | null = null;
async function supabase(): Promise<SupabaseClient> {
  if (!supa) {
    const { createClient } = await import('@supabase/supabase-js');
    supa = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, detectSessionInUrl: true, flowType: 'pkce' } });
  }
  return supa;
}

/** the current session, after finishing a Google redirect if the URL carries one */
export async function currentSession(): Promise<Session | null> {
  if (!apiMode) return null;
  const sb = await supabase();
  const { data } = await sb.auth.getSession();
  if (data.session && /[?&](code|error)=/.test(location.search)) history.replaceState(null, '', location.pathname);
  return data.session;
}

/** sends the browser to Google; it comes back to `returnTo` (default: this page) signed in */
export async function signInWithGoogle(returnTo = location.origin + location.pathname): Promise<void> {
  const sb = await supabase();
  await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnTo } });
}

export async function signOut(): Promise<void> {
  if (apiMode) await (await supabase()).auth.signOut();
}

/** a signed-in connection to the API; every method fails soft (null / false) when offline */
export class Api {
  constructor(private session: Session) {}

  get userId(): string { return this.session.user.id; }
  get email(): string | null { return this.session.user.email ?? null; }

  private async token(): Promise<string> {
    return (await (await supabase()).auth.getSession()).data.session?.access_token ?? this.session.access_token;
  }

  private async call(path: string, init: RequestInit = {}): Promise<Response> {
    return fetch(API_URL + path, {
      ...init,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await this.token()}`, ...(init.headers ?? {}) },
    });
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T | null> {
    try { const r = await this.call(path, init); return r.ok ? ((await r.json()) as T) : null; } catch { return null; }
  }

  /** the free server sleeps when idle: the first call can take up to a minute */
  me() { return this.json<Me>('/v1/me'); }

  async loadSave(): Promise<{ state: Record<string, unknown>; updatedAt: number } | null> {
    // "no save yet" (404) and "no answer" are different things: playing on from an older copy would overwrite the newer one,
    // so while the server is waking it is asked again, and after about two minutes the loading screen offers another try
    const until = Date.now() + 120_000;
    for (;;) {
      let r: Response | null = null;
      try { r = await this.call('/v1/lb/me/save', { signal: AbortSignal.timeout(75_000) }); } catch { /* asleep or offline */ }
      if (r?.status === 404) return null;
      if (r?.ok) {
        const d = (await r.json()) as { state: Record<string, unknown>; updated_at: number };
        return { state: d.state, updatedAt: d.updated_at };
      }
      if ((r && r.status < 500 && r.status !== 429) || Date.now() > until) throw new Error(`the save could not be read (${r?.status ?? 'no answer'})`);
      await new Promise(next => setTimeout(next, 3000));
    }
  }

  /** the save as it is now, asked once: null when there is none, undefined when there was no answer */
  async peekSave(): Promise<{ state: Record<string, unknown>; updatedAt: number } | null | undefined> {
    try {
      const r = await this.call('/v1/lb/me/save', { signal: AbortSignal.timeout(75_000) });
      if (r.status === 404) return null;
      if (!r.ok) return undefined;
      const d = (await r.json()) as { state: Record<string, unknown>; updated_at: number };
      return { state: d.state, updatedAt: d.updated_at };
    } catch { return undefined; }
  }

  async writeSave(state: unknown, updatedAt: number): Promise<boolean> {
    try { return (await this.call('/v1/lb/me/save', { method: 'PUT', body: JSON.stringify({ state, updated_at: updatedAt }) })).ok; } catch { return false; }
  }

  /** `keepalive` lets the last batch leave even while the tab is closing */
  async postEvents(lang: string, level: string, events: LbEvent[], keepalive = false): Promise<LbStats | null> {
    return this.json<LbStats>('/v1/lb/me/events', { method: 'POST', body: JSON.stringify({ lang, level, events }), keepalive });
  }

  myStats() { return this.json<LbStats[]>('/v1/lb/me/stats'); }
  adminLb() { return this.json<AdminLbRow[]>('/v1/admin/lb'); }
  adminPlayers() { return this.json<AdminPlayer[]>('/v1/admin/players'); }
}

/** the signed-in API, or null in local mode / when signed out */
export async function connect(): Promise<Api | null> {
  const s = await currentSession();
  return s ? new Api(s) : null;
}
