// The close-up: a puzzle fills the screen (docs/puzzles.md). This draws the frame, the clue, the hints and, once it is
// solved, the words it gives back. The puzzles themselves are in `views`, their rules in systems/puzzles.
// Nothing can be lost here: no timer, no cost, and it stays as it was left until he goes to another district.
import { audio } from '../../audio/audio';
import type { Content } from '../../content';
import type { PuzzleDef } from '../../systems/puzzles';
import { esc } from '../format';
import { views } from './views';
import './puzzle.css';

/** what a puzzle gets to work with */
export interface Table {
  host: HTMLElement;
  /** as it was left */
  saved: unknown;
  keep(state: unknown): void;
  solved(): void;
}
export interface View {
  /** put it right (he gave up); then calls `solved` */
  solve(): void;
  /** true: the key was for the puzzle */
  key?(e: KeyboardEvent): boolean;
  dispose?(): void;
}

const HOW: Record<PuzzleDef['type'], [string, string]> = {
  lock: ['Ustaw cztery słowa.', 'Set the four words.'],
  board: ['Pociągnij dźwignie.', 'Pull the levers.'],
  pieces: ['Przeciągnij, żeby zamienić.', 'Drag to swap.'],
  candles: ['Zapal wszystkie.', 'Light them all.'],
  wave: ['Ustaw jasną falę na ciemnej.', 'Lay the bright wave over the dark one.'],
  cipher: ['Obróć mniejsze koło.', 'Turn the inner wheel.'],
  wires: ['Obracaj przewody. Zapal trzy lampy.', 'Turn the wires. Light the three lamps.'],
  rhythm: ['Popatrz i powtórz.', 'Watch, then repeat.'],
};

export class PuzzleWindow {
  private el = document.createElement('div');
  private left = new Map<string, unknown>();
  private hinted = new Map<string, number>();
  isOpen = false;

  constructor(host: HTMLElement, private c: Content) {
    this.el.className = 'pz';
    this.el.hidden = true;
    host.append(this.el);
  }

  /** another district: the puzzles there start fresh */
  forget() { this.left.clear(); this.hinted.clear(); }

  /** true once solved, false when he walks away */
  open(p: PuzzleDef): Promise<boolean> {
    this.isOpen = true;
    this.el.hidden = false;
    const how = p.type === 'pieces' && p.turn ? ['Dotknij, żeby obrócić. Przeciągnij, żeby zamienić.', 'Tap to turn. Drag to swap.'] : HOW[p.type];
    this.el.innerHTML = `
      <section class="pz-card pz-${p.type}" role="dialog" aria-modal="true" aria-label="${esc(p.title)}">
        <header><h2>${esc(p.title)} <small lang="en">${esc(p.en)}</small></h2><button class="pz-x" data-x aria-label="Zamknij (Esc)">✕</button></header>
        ${p.clue ? `<p class="pz-clue">${esc(p.clue)} <small lang="en">${esc(p.clueEn ?? '')}</small></p>` : ''}
        <div class="pz-host" data-host></div>
        <div class="pz-hints" data-hints aria-live="polite"></div>
        <footer><span class="pz-how">${esc(how[0])} <small lang="en">${esc(how[1])}</small></span><button class="pz-hint" data-hint></button></footer>
      </section>`;
    const $ = <T extends HTMLElement>(s: string) => this.el.querySelector<T>(s)!;
    return new Promise(resolve => {
      let over = false;
      const finish = (ok: boolean) => {
        removeEventListener('keydown', onKey, true);
        view.dispose?.();
        this.isOpen = false;
        this.el.hidden = true;
        this.el.innerHTML = '';
        resolve(ok);
      };
      const solved = () => {
        if (over) return;
        over = true;
        this.left.delete(p.id);
        $('[data-host]').classList.add('done');
        $('.pz-card').classList.add('done');
        audio.play('good');
        setTimeout(() => this.reward(p, () => finish(true)), 1300);
      };
      const hints = () => {
        const n = this.hinted.get(p.id) ?? 0;
        $('[data-hints]').innerHTML = p.hints.slice(0, n).map(h => `<p>${esc(h.pl)} <small lang="en">${esc(h.en)}</small></p>`).join('');
        $('[data-hint]').innerHTML = n < p.hints.length ? 'podpowiedź <small lang="en">hint</small>' : 'rozwiąż za mnie <small lang="en">solve it for me</small>';
      };
      const onKey = (e: KeyboardEvent) => {
        // nothing behind the puzzle hears the keys
        e.stopPropagation();
        if (over) return;
        if (e.code === 'Escape') { e.preventDefault(); finish(false); return; }
        if (view.key?.(e)) e.preventDefault();
      };
      const host = $('[data-host]');
      const view = views[p.type](p as never, { host, saved: this.left.get(p.id), keep: s => { this.left.set(p.id, s); }, solved });
      $('[data-x]').onclick = () => { if (!over) finish(false); };
      $('[data-hint]').onclick = () => {
        if (over) return;
        const n = this.hinted.get(p.id) ?? 0;
        audio.play('type');
        if (n < p.hints.length) { this.hinted.set(p.id, n + 1); hints(); } else view.solve();
      };
      hints();
      addEventListener('keydown', onKey, true);
      host.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true, focusVisible: false } as FocusOptions);
    });
  }

  /** the words come back one by one; a click or a key goes on */
  private reward(p: PuzzleDef, then: () => void) {
    const words = p.reward.flatMap(e => e.learn ?? []).map(id => this.c.words.get(id)!);
    const items = p.reward.flatMap(e => (e.give ? [this.c.items.get(e.give)!] : []));
    // a thing matters more than the words that came with it
    const cards = (items.length ? items : words).map(x => ({ pl: x.pl, en: x.en }));
    this.el.innerHTML = `<section class="pz-found" role="dialog" aria-modal="true">
      <h2>${items.length ? 'Znalezione' : 'Znalezione słowa'} <small lang="en">${items.length ? 'found' : 'words found'}</small></h2>
      <div class="pz-cards">${cards.map((w, i) => `<div class="pz-word" style="--i:${i}"><b>${esc(w.pl)}</b><span lang="en">${esc(w.en)}</span></div>`).join('')}</div>
      <button class="btn primary" data-go>dalej</button></section>`;
    cards.forEach((_, i) => setTimeout(() => audio.play('type'), 250 + i * 420));
    let gone = false;
    const go = () => { if (gone) return; gone = true; removeEventListener('keydown', onKey, true); audio.play('tick'); then(); };
    const onKey = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (!e.repeat && ['Space', 'Enter', 'NumpadEnter', 'KeyE', 'Escape'].includes(e.code)) { e.preventDefault(); go(); }
    };
    // (a moment, so the last move of the puzzle doesn't close it)
    setTimeout(() => { addEventListener('keydown', onKey, true); this.el.querySelector<HTMLElement>('[data-go]')!.onclick = go; }, 350);
  }
}
