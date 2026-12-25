// The comic. The opening is one paper page: each press inks in the next panel, and the ones before it stay. What comes back
// to him later is a single panel in the dark. The words are lettered in the art (each language
// has its own pages); the English
// lies over the picture in a caption box, only while "en" is on.
// A click or Space/Enter/E goes on, T is the English, Escape skips the rest.
import { audio } from '../audio/audio';
import { enButton, toggleEnglish } from './english';
import { esc } from './format';
import { tr } from '../systems/lang';

export interface Panel { image: string; pl: string; en: string }

/** pictures lettered at the foot, not at the top: the English goes just above that */
const LOW = /\/(2|cows|seat)\.jpg$/;

export function sheet(host: HTMLElement, panels: Panel[]): Promise<void> {
  const el = document.createElement('div');
  el.className = panels.length > 1 ? 'sheet' : 'sheet one';
  el.innerHTML = `<div class="sheet-page">${panels.map(p => `
    <figure class="${LOW.test(p.image) ? 'low' : ''}" aria-hidden="true"><div class="sheet-art"><img src="${esc(p.image)}" alt="${esc(p.pl)}"></div>
      <figcaption lang="en">${esc(p.en)}</figcaption></figure>`).join('')}</div>
    <div class="sheet-foot">${enButton()}<button type="button" class="sheet-next" tabindex="-1">${tr('dalej')} <small lang="en">next</small> <i>▸</i></button></div>`;
  host.append(el);
  const figures = [...el.querySelectorAll('figure')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return new Promise(resolve => {
    let i = -1, done = false, busy = false;
    const finish = () => {
      if (done) return;
      done = true;
      removeEventListener('keydown', onKey, true);
      el.removeEventListener('click', next);
      el.classList.add('out');
      setTimeout(() => el.remove(), 1600);
      resolve();
    };
    const next = () => {
      if (done || busy) return;
      i++;
      if (i >= figures.length) { finish(); return; }
      // the key that brought a panel up, pressed once more, doesn't bring the next one unseen
      busy = true;
      setTimeout(() => { busy = false; }, 700);
      const figure = figures[i];
      requestAnimationFrame(() => {
        figure.classList.add('on');
        figure.removeAttribute('aria-hidden');
        // where the whole page doesn't fit, it moves up to the new panel
        if (i > 0) figure.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
        audio.play('type', 0.5);
      });
    };
    const onKey = (e: KeyboardEvent) => {
      if (!['Space', 'Enter', 'KeyE', 'KeyT', 'Escape', 'ArrowRight'].includes(e.code)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.repeat) return;
      if (e.code === 'Escape') finish(); else if (e.code === 'KeyT') toggleEnglish(); else next();
    };
    addEventListener('keydown', onKey, true);
    // (a click, not a pointerdown: on a phone a finger may move the page)
    el.addEventListener('click', next);
    next();
  });
}
