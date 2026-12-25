// After the last line of the ending: what he finished and what he didn't. The same list stands in the notebook from then on.
import type { Content } from '../content';
import { knownAs, pagesHeld } from '../content/collect';
import { sideCases } from '../systems/cases';
import type { GameState } from '../systems/state';
import { enButton, toggleEnglish } from './english';
import { esc } from './format';
import { tr } from '../systems/lang';

const STATE = { done: ['zamknięta', 'closed'], open: ['otwarta', 'still open'], unknown: ['nieodkryta', 'never found'] } as const;
const MARK = { done: '✓', open: '–', unknown: '·' } as const;

/** "${tr('Sprawy dodatkowe')} 3/11" and the list, as HTML */
export function sideCasesHtml(c: Content, state: Pick<GameState, 'check'>): string {
  const all = sideCases(c.quests, k => state.check(k));
  return `<h3>${tr('Sprawy dodatkowe')} <small lang="en">optional cases</small><small class="count">${all.filter(x => x.state === 'done').length}/${all.length}</small></h3>
    <ul class="side-cases">${all.map(({ q, state: s }) => `<li class="${s}"><i aria-hidden="true">${MARK[s]}</i><span>${esc(q.pl)} <small lang="en">${esc(q.en)}</small></span><em>${tr(STATE[s][0])} <small lang="en">${STATE[s][1]}</small></em></li>`).join('')}</ul>`;
}

/** over the white of the ending, until he goes on */
export function ending(host: HTMLElement, c: Content, state: GameState): Promise<void> {
  const el = document.createElement('div'), pages = c.secret?.pages.length ?? 0, held = pagesHeld(c, i => state.count(i)).length;
  const left = sideCases(c.quests, k => state.check(k)).some(x => x.state !== 'done') || held < pages;
  const row = (pl: string, en: string, n: number, of: number) => `<p>${esc(pl)} <small lang="en">${esc(en)}</small><b>${n}/${of}</b></p>`;
  const theory = c.exam?.theories?.find(t => state.has(t.flag));
  const diary = c.secret && knownAs(c.secret, k => state.check(k));
  el.className = 'ending';
  el.innerHTML = `<div class="ending-card" role="dialog" aria-label="${tr('Koniec')}">
    ${enButton()}<h2>Languageborne</h2><p class="sub">${tr('Sprawa zamknięta.')} <small lang="en">Case closed.</small></p>
    ${theory ? `<h3>${tr('Twoja teoria')} <small lang="en">what you wrote down on the roof</small><small class="count">${theory.right ? '✓' : '✗'}</small></h3>
    <p class="sub">${esc(tr('„…”').replace('…', theory.pl))} <small lang="en">${esc(theory.en)} ${theory.right ? 'You were right.' : 'Not quite.'}</small></p>` : ''}
    ${sideCasesHtml(c, state)}
    <div class="totals">${diary ? row(diary.pl, diary.en, held, pages) : ''}${row(tr('Nauczone słowa'), 'words learned', state.s.learned.length, c.vocab.words.length)}</div>
    <p class="sub">${left ? `${tr('Miasto nadal tam jest. Można do niego wrócić.')} <small lang="en">The city is still there. You can go back to it.</small>` : `${tr('Nic już nie zostało do znalezienia.')} <small lang="en">There is nothing left to find.</small>`}</p>
    <button type="button" class="ending-next">${tr('dalej')} <small lang="en">continue</small> ▸</button></div>`;
  host.append(el);
  return new Promise(resolve => {
    const shown = performance.now();
    const done = () => {
      // the press that hurried the last line of the story doesn't close this unseen
      if (performance.now() - shown < 900) return;
      removeEventListener('keydown', onKey, true);
      el.classList.add('out');
      setTimeout(() => el.remove(), 1000);
      resolve();
    };
    const onKey = (e: KeyboardEvent) => {
      if (!['Space', 'Enter', 'KeyE', 'KeyT', 'Escape', 'Tab'].includes(e.code)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      if (e.code === 'KeyT') toggleEnglish(); else if (e.code !== 'Tab') done();
    };
    addEventListener('keydown', onKey, true);
    el.querySelector<HTMLButtonElement>('.ending-next')!.onclick = done;
  });
}
