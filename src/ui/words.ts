// Words you can click in a conversation: one click puts the word in the notebook with its sentence, another takes it out again.
import { audio } from '../audio/audio';
import { around, KeptWords, same } from '../systems/kept';
import { esc } from './format';
import { tr } from '../systems/lang';

const storage = () => { try { return localStorage; } catch { return null; } };
export const kept = new KeptWords(storage());

const WORD = /\p{L}[\p{L}\p{M}’'-]*/u;
const attrs = (w: string, at: number) => `data-word="${esc(w)}" data-at="${at}" class="word${kept.has(w) ? ' kept' : ''}"`;

/** a line with every word in it ready to be clicked */
export function clickable(line: string): string {
  let html = '', from = 0;
  for (const m of line.matchAll(new RegExp(WORD, 'gu'))) {
    html += `${esc(line.slice(from, m.index))}<span ${attrs(m[0], m.index)}>${esc(m[0])}</span>`;
    from = m.index + m[0].length;
  }
  return html + esc(line.slice(from));
}

/** a click that may have hit a word of this line; true if it did */
export function pressWord(target: EventTarget | null, pl: string, en: string): boolean {
  const el = (target as Element | null)?.closest?.<HTMLElement>('[data-word]');
  if (!el) return false;
  const w = el.dataset.word!, add = !kept.has(w);
  if (add) kept.add({ w, ...around(pl, en, Number(el.dataset.at)) }); else kept.remove(w);
  document.querySelectorAll<HTMLElement>('[data-word]').forEach(x => { if (same(x.dataset.word!) === same(w)) x.classList.toggle('kept', add); });
  audio.play('type');
  tell(el, w, add);
  return true;
}

let note: HTMLElement | null = null;
/** a slip over the word that says what happened to it */
function tell(over: HTMLElement, w: string, added: boolean) {
  note?.remove();
  const r = over.getBoundingClientRect(), el = note = document.createElement('div');
  el.className = 'word-note';
  el.setAttribute('role', 'status');
  el.innerHTML = `${added ? '✓' : '✕'} <b>${esc(w)}</b> ${added ? tr('w notatniku') : tr('skreślone')} <small lang="en">${added ? 'in your notebook' : 'taken out'}</small>`;
  document.body.append(el);
  const half = el.offsetWidth / 2 + 8;
  el.style.left = `${Math.min(innerWidth - half, Math.max(half, r.left + r.width / 2))}px`;
  el.style.top = `${r.top > 60 ? r.top - el.offsetHeight - 8 : r.bottom + 8}px`;
  setTimeout(() => el.remove(), 1700);
}
