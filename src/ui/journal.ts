// The notebook (notatnik): every word by topic. Learned words (passed in a test) are bright with a mark,
// words you have only met are dim, the rest are hidden so you can see how much is left. On top, the words the player kept.
import type { Content } from '../content';
import { COATS, GameState, type SaveState } from '../systems/state';
import { sideCasesHtml } from './ending';
import type { Condition } from '../content/types';
import { enButton } from './english';
import { esc } from './format';
import { kept } from './words';
import { same } from '../systems/kept';
import { slowaWord } from './hud';
import { itemName, keyKnown, knownAs, pagesByPlace, pagesHeld, placeOf, secretComplete } from '../content/collect';
import { tr } from '../systems/lang';

export class Journal {
  private el: HTMLDivElement;
  /** he changes his coat (none: his own) */
  onCoat: (coat?: string) => void = () => {};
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
        if (learned.has(w.id)) return `<li class="learned"><span class="pl">${esc(w.pl)}</span><span class="mark">✓</span> <span class="tr" lang="en">${esc(w.en)}</span>${w.ex ? `<span class="ex">${esc(w.ex)} <span lang="en">— ${esc(w.exEn ?? '')}</span></span>` : ''}</li>`;
        if (met.has(w.id)) return `<li class="met"><span class="pl">${esc(w.pl)}</span> <span class="tr" lang="en">${esc(w.en)}</span></li>`;
        return '<li class="unknown"><span class="pl">· · ·</span></li>';
      }).join('')}</ul>`;
    }).join('');
    }).join('');
    // cases: open ones first, closed ones struck through
    const holds = (k: Condition = {}) => (k.flags ?? []).every(f => s.flags.includes(f)) && (k.notFlags ?? []).every(f => !s.flags.includes(f)) && (k.items ?? []).every(i => (s.items[i] ?? 0) > 0);
    const cases = this.c.quests.filter(q => holds(q.open) || holds(q.done)).map(q => ({ q, done: holds(q.done) })).sort((a, b) => Number(a.done) - Number(b.done));
    const casesHtml = cases.length ? `<h3>${tr('Sprawy')}</h3>${cases.map(({ q, done }) => {
      const now = (q.notes ?? []).filter(n => holds(n.when));
      const title = now.filter(n => n.pl).at(-1)?.pl ?? q.pl;
      return `<div class="case${done ? ' done' : ''}"><b>${esc(title)}</b><p>${esc(now.at(-1)?.note ?? q.note)}</p></div>`;
    }).join('')}` : '';
    // the diary pages, in story order (gaps stay as gaps), and the key's parts
    const has = (i: string) => s.items[i] ?? 0;
    const narrator = this.c.dialogues.get('narrator');
    const sec = this.c.secret, key = this.c.key;
    const held = sec ? pagesHeld(this.c, has) : [];
    // how many pages, and from where: near the top, so it is plain which ones are still out there
    const pagesHtml = sec && held.length ? `<section class="tally"><h3>${esc(knownAs(sec, holds).pl)} <small lang="en">${esc(knownAs(sec, holds).en)}</small><b>${held.length} / ${sec.pages.length}</b></h3><ul>${pagesByPlace(this.c, has).map(({ place, pages }) => {
      const n = pages.filter(p => p.got).length;
      return `<li class="${n === pages.length ? 'all' : ''}"><span>${esc(place)}</span><span class="nos">${pages.map(p => `<i class="${p.got ? 'got' : ''}" aria-label="${tr('kartka')} ${p.no}: ${p.got ? tr('jest') : tr('brakuje')}">${p.no}</i>`).join('')}</span><em>${n === pages.length ? '✓' : `${tr('brakuje:')} ${pages.length - n} <small lang="en">missing</small>`}</em></li>`;
    }).join('')}</ul></section>` : '';
    const diaryHtml = sec && held.length ? `<h3>${esc(knownAs(sec, holds).pl)}<small>${held.length}/${sec.pages.length}</small></h3><div class="diary">${sec.pages.map((p, i) => {
      const n = narrator?.nodes[p];
      return has(p) && n ? `<div class="page"><span class="no">${i + 1}</span><p class="place">${esc(placeOf(this.c, p) ?? '')}</p><p class="pl">${esc(n.say ?? '')}</p><p class="tr" lang="en">${esc(n.en ?? '')}</p></div>` : `<div class="page missing"><span class="no">${i + 1}</span><p class="place">${esc(placeOf(this.c, p) ?? '')}</p><p class="gap">· · ·</p></div>`;
    }).join('')}${secretComplete(this.c, has) && sec.complete && narrator?.nodes[sec.complete] ? `<div class="page whole"><p class="pl">${esc(narrator.nodes[sec.complete].say ?? '')}</p><p class="tr" lang="en">${esc(narrator.nodes[sec.complete].en ?? '')}</p></div>` : ''}</div>` : '';
    const keyHtml = key && keyKnown(this.c, holds) && (has(key.item) || key.parts.some(has)) ? `<h3>${esc(itemName(this.c, key.item, holds))}<small>${has(key.item) ? '✓' : `${key.parts.filter(has).length}/${key.parts.length}`}</small></h3><div class="keyparts">${key.parts.map(p => `<span class="${has(p) || has(key.item) ? 'got' : ''}">${has(p) || has(key.item) ? esc(itemName(this.c, p, holds)) : '· · ·'}</span>`).join('')}</div>` : '';
    const items = Object.entries(s.items).filter(([id]) => !sec?.pages.includes(id)).map(([id, n]) => `${esc(itemName(this.c, id, holds))}${n > 1 ? ` ×${n}` : ''}`).join(', ') || '—';
    // a second coat, once he has one; and after the ending, what he finished and what not
    const coats = COATS.filter(has);
    const coatsHtml = coats.length ? `<h3>${tr('Płaszcz')} <small lang="en">coat</small></h3><div class="coats">${['', ...coats].map(id => `<button type="button" data-coat="${id}" aria-pressed="${(s.coat ?? '') === id}">${id ? esc(itemName(this.c, id, holds)) : tr('mój stary płaszcz')} <small lang="en">${id ? esc(this.c.items.get(id)?.en ?? '') : 'my old coat'}</small></button>`).join('')}</div>` : '';
    const sideHtml = s.flags.includes('palac.awake') ? sideCasesHtml(this.c, new GameState(s)) : '';
    this.el.innerHTML = `<div class="journal-card" tabindex="-1">
      <button class="btn ghost close" data-close>${tr('zamknij')}</button>
      ${enButton()}<h2>${tr('Notatnik')}</h2>
      <div class="stats"><span>${tr('Nauczone:')} <b>${s.learned.length}</b> / ${this.c.vocab.words.length}</span>
        <span>${tr('Sprawdziany:')} <b>${s.passed.length}</b></span>
        <span><b>${s.slowa}</b> ${slowaWord(s.slowa)}</span><span>${tr('Przedmioty:')} <b>${items}</b></span></div>
      ${pagesHtml}${coatsHtml}<section data-mine></section>${sideHtml}${casesHtml}${keyHtml}${diaryHtml}${topics}</div>`;
    this.mine();
    const buttons = this.el.querySelectorAll<HTMLButtonElement>('[data-coat]');
    buttons.forEach(b => { b.onclick = () => { this.onCoat(b.dataset.coat || undefined); buttons.forEach(x => x.setAttribute('aria-pressed', String(x === b))); }; });
    this.el.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => this.close();
    this.el.hidden = false;
    // the arrow keys and Page Down turn the notebook, too
    this.el.querySelector<HTMLElement>('.journal-card')!.focus({ preventScroll: true });
  }

  /** the words the player clicked in a line: the sentence each stood in, and its English on a press */
  private mine() {
    const host = this.el.querySelector<HTMLElement>('[data-mine]')!;
    const bold = (say: string, w: string) => { const at = say.search(new RegExp(`(?<!\\p{L})${w}(?!\\p{L})`, 'iu')); return at < 0 ? esc(say) : `${esc(say.slice(0, at))}<b>${esc(say.slice(at, at + w.length))}</b>${esc(say.slice(at + w.length))}`; };
    host.innerHTML = `<h3>${tr('Moje słowa')} <small lang="en">my words</small><small>${kept.list.length}</small></h3>
      <p class="tip">${kept.list.length ? `${tr('Dotknij słowa, żeby zobaczyć tłumaczenie.')} <span lang="en">Press a word to see the English.</span>` : `${tr('Kliknij słowo w rozmowie, a zapisze się tutaj.')} <span lang="en">Click a word in a conversation and it is kept here.</span>`}</p>
      <ul class="mine">${kept.list.map((k, i) => {
        const known = this.c.vocab.words.find(v => same(v.pl) === same(k.w));
        return `<li data-i="${i}"><span class="pl">${esc(k.w)}</span><span class="say">${bold(k.say, k.w)}</span><span class="tr" lang="en">${known ? `<b>${esc(known.en)}</b> · ` : ''}${esc(k.en)}</span><button data-drop aria-label="${tr('Skreśl:')} ${esc(k.w)}">✕</button></li>`;
      }).join('')}</ul>`;
    host.querySelectorAll<HTMLLIElement>('li').forEach(li => {
      li.onclick = e => {
        if ((e.target as Element).closest('[data-drop]')) { kept.remove(kept.list[Number(li.dataset.i)].w); this.mine(); } else li.classList.toggle('peek');
      };
    });
  }

  close() { this.el.hidden = true; }
}
