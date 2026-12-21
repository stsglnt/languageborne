/** escape text for innerHTML */
export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const parse = (iso: string) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z');

/** "3 min ago", "yesterday", "12 days ago" */
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return '—';
  const t = parse(iso);
  if (Number.isNaN(t)) return '—';
  const m = Math.max(0, Math.round((now - t) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? 'yesterday' : `${d} days ago`;
}

export function when(iso: string | null): string {
  if (!iso) return '—';
  const t = new Date(parse(iso));
  return Number.isNaN(t.getTime()) ? '—' : t.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** 0 → "0 min", 4000 → "1 h 07 min" */
export function duration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
}
