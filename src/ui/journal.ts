// The vocabulary journal: every word by topic. Learned words (passed in a test) are bright with a mark,
// words you have only met are dim, the rest are hidden so you can see how much is left.
import type { Content } from '../content';
import type { SaveState } from '../systems/state';
import { esc } from './format';
import { slowaWord } from './hud';

export class Journal {
  private el: HTMLDivElement;
  get open() { return !this.el.hidden; }

  constructor(host: HTMLElement, private c: Content) {
    this.el = document.createElement('div');
    this.el.className = 'journal';
    this.el.hidden = true;
    host.append(this.el);
    this.el.addEventListener('click', e => { if (e.target === this.el) this.close(); });
  }

  toggle(s: SaveState) { if (this.open) this.close(); else this.show(s); }

  show(s: SaveState) {
    const learned = new Set(s.learned), met = new Set(s.met);
    const topics = Object.entries(this.c.vocab.topics).map(([key, t]) => {
      const words = this.c.vocab.words.filter(w => w.topic === key);
      const n = words.filter(w => learned.has(w.id)).length;
      return `<h3>${esc(t.pl)}<small>${esc(t.en)} · ${n}/${words.length}</small></h3><ul>${words.map(w => {
        if (learned.has(w.id)) return `<li class="learned"><span class="pl">${esc(w.pl)}</span><span class="mark">✓</span> <span class="tr">${esc(w.en)}</span>${w.ex ? `<span class="ex">${esc(w.ex)} — ${esc(w.exEn ?? '')}</span>` : ''}</li>`;
        if (met.has(w.id)) return `<li class="met"><span class="pl">${esc(w.pl)}</span> <span class="tr">${esc(w.en)}</span></li>`;
        return '<li class="unknown"><span class="pl">· · ·</span></li>';
      }).join('')}</ul>`;
    }).join('');
    const items = Object.entries(s.items).map(([id, n]) => `${esc(this.c.items.get(id)?.pl ?? id)}${n > 1 ? ` ×${n}` : ''}`).join(', ') || '—';
    this.el.innerHTML = `<div class="journal-card">
      <button class="btn ghost close" data-close>Zamknij ✕</button>
      <h2>DZIENNIK</h2>
      <div class="stats"><span>Nauczone · learned: <b>${s.learned.length}</b> / ${this.c.vocab.words.length}</span>
        <span>Sprawdziany · tests passed: <b>${s.passed.length}</b></span>
        <span><b>${s.slowa}</b> ${slowaWord(s.slowa)}</span><span>Przedmioty · items: <b>${items}</b></span></div>
      ${topics}</div>`;
    this.el.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => this.close();
    this.el.hidden = false;
  }

  close() { this.el.hidden = true; }
}
