// The notebook (notatnik): every word by topic. Learned words (passed in a test) are bright with a mark,
// words you have only met are dim, the rest are hidden so you can see how much is left.
import type { Content } from '../content';
import type { SaveState } from '../systems/state';
import type { Condition } from '../content/types';
import { esc } from './format';
import { slowaWord } from './hud';
import { itemName, keyKnown, knownAs, pagesHeld, secretComplete } from '../content/collect';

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
    // by level (A1, A2…), then by topic; a level shows once you've met one of its words
    const levels = [...new Set(this.c.vocab.words.map(w => w.level ?? ''))];
    const topics = levels.filter(l => l === levels[0] || this.c.vocab.words.some(w => w.level === l && (met.has(w.id) || learned.has(w.id)))).map(l => {
      const keys = [...new Set(this.c.vocab.words.filter(w => (w.level ?? '') === l).map(w => w.topic))];
      return (levels.length > 1 ? `<h2 class="level">${esc(l)}</h2>` : '') + keys.map(key => [key, this.c.vocab.topics[key]] as const).map(([key, t]) => {
      const words = this.c.vocab.words.filter(w => w.topic === key && (w.level ?? '') === l);
      const n = words.filter(w => learned.has(w.id)).length;
      return `<h3>${esc(t.pl)}<small>${n}/${words.length}</small></h3><ul>${words.map(w => {
        if (learned.has(w.id)) return `<li class="learned"><span class="pl">${esc(w.pl)}</span><span class="mark">✓</span> <span class="tr">${esc(w.en)}</span>${w.ex ? `<span class="ex">${esc(w.ex)} — ${esc(w.exEn ?? '')}</span>` : ''}</li>`;
        if (met.has(w.id)) return `<li class="met"><span class="pl">${esc(w.pl)}</span> <span class="tr">${esc(w.en)}</span></li>`;
        return '<li class="unknown"><span class="pl">· · ·</span></li>';
      }).join('')}</ul>`;
    }).join('');
    }).join('');
    // cases: open ones first, closed ones struck through
    const holds = (k: Condition = {}) => (k.flags ?? []).every(f => s.flags.includes(f)) && (k.notFlags ?? []).every(f => !s.flags.includes(f)) && (k.items ?? []).every(i => (s.items[i] ?? 0) > 0);
    const cases = this.c.quests.filter(q => holds(q.open) || holds(q.done)).map(q => ({ q, done: holds(q.done) })).sort((a, b) => Number(a.done) - Number(b.done));
    const casesHtml = cases.length ? `<h3>Sprawy</h3>${cases.map(({ q, done }) => {
      const now = (q.notes ?? []).filter(n => holds(n.when));
      const title = now.filter(n => n.pl).at(-1)?.pl ?? q.pl;
      return `<div class="case${done ? ' done' : ''}"><b>${esc(title)}</b><p>${esc(now.at(-1)?.note ?? q.note)}</p></div>`;
    }).join('')}` : '';
    // the diary pages, in story order (gaps stay as gaps), and the key's parts
    const has = (i: string) => s.items[i] ?? 0;
    const narrator = this.c.dialogues.get('narrator');
    const sec = this.c.secret, key = this.c.key;
    const held = sec ? pagesHeld(this.c, has) : [];
    const diaryHtml = sec && held.length ? `<h3>${esc(knownAs(sec, holds).pl)}<small>${held.length}/${sec.pages.length}</small></h3><div class="diary">${sec.pages.map((p, i) => {
      const n = narrator?.nodes[p];
      return has(p) && n ? `<div class="page"><span class="no">${i + 1}</span><p class="pl">${esc(n.say ?? '')}</p><p class="tr">${esc(n.en ?? '')}</p></div>` : `<div class="page missing"><span class="no">${i + 1}</span><p>· · ·</p></div>`;
    }).join('')}${secretComplete(this.c, has) && sec.complete && narrator?.nodes[sec.complete] ? `<div class="page whole"><p class="pl">${esc(narrator.nodes[sec.complete].say ?? '')}</p><p class="tr">${esc(narrator.nodes[sec.complete].en ?? '')}</p></div>` : ''}</div>` : '';
    const keyHtml = key && keyKnown(this.c, holds) && (has(key.item) || key.parts.some(has)) ? `<h3>${esc(itemName(this.c, key.item, holds))}<small>${has(key.item) ? '✓' : `${key.parts.filter(has).length}/${key.parts.length}`}</small></h3><div class="keyparts">${key.parts.map(p => `<span class="${has(p) || has(key.item) ? 'got' : ''}">${has(p) || has(key.item) ? esc(itemName(this.c, p, holds)) : '· · ·'}</span>`).join('')}</div>` : '';
    const items = Object.entries(s.items).map(([id, n]) => `${esc(itemName(this.c, id, holds))}${n > 1 ? ` ×${n}` : ''}`).join(', ') || '—';
    this.el.innerHTML = `<div class="journal-card">
      <button class="btn ghost close" data-close>zamknij</button>
      <h2>Notatnik</h2>
      <div class="stats"><span>Nauczone: <b>${s.learned.length}</b> / ${this.c.vocab.words.length}</span>
        <span>Sprawdziany: <b>${s.passed.length}</b></span>
        <span><b>${s.slowa}</b> ${slowaWord(s.slowa)}</span><span>Przedmioty: <b>${items}</b></span></div>
      ${casesHtml}${keyHtml}${diaryHtml}${topics}</div>`;
    this.el.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => this.close();
    this.el.hidden = false;
  }

  close() { this.el.hidden = true; }
}
