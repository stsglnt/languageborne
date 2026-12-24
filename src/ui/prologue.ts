// The prologue: a few lines typed out over black, the traveler's own voice, each with its English beneath (while it is on).
// `white`: the same over white light (the endings), with the monitor's steady beep under it.
// A click or a key shows the whole line at once, or moves on to the next.
import { audio } from '../audio/audio';
import { enButton, toggleEnglish } from './english';

export function prologue(host: HTMLElement, lines: { pl: string; en: string }[], opts: { white?: boolean } = {}): Promise<void> {
  const el = document.createElement('div');
  el.className = opts.white ? 'prologue white' : 'prologue';
  el.innerHTML = `<div class="prologue-text"><p class="pl"></p><p class="en" lang="en"></p></div>${enButton()}<span class="prologue-next">▸</span>`;
  host.append(el);
  const pl = el.querySelector<HTMLElement>('.pl')!, en = el.querySelector<HTMLElement>('.en')!;
  return new Promise(resolve => {
    let i = 0, shown = 0, timer = 0, auto = 0, done = false;
    const show = () => {
      const line = lines[i];
      shown = 0;
      en.textContent = '';
      en.classList.remove('on');
      clearInterval(timer);
      timer = window.setInterval(() => {
        shown++;
        pl.textContent = line.pl.slice(0, shown);
        if (line.pl[shown - 1]?.trim()) audio.play('type', 0.7);
        if (shown >= line.pl.length) { clearInterval(timer); en.textContent = line.en; en.classList.add('on'); auto = window.setTimeout(next, 3200); }
      }, 42);
    };
    const finish = () => {
      if (done) return;
      done = true;
      clearInterval(timer);
      clearTimeout(auto);
      removeEventListener('keydown', onKey, true);
      el.removeEventListener('click', next);
      el.classList.add('out');
      setTimeout(() => el.remove(), 1600);
      resolve();
    };
    function next() {
      if (done) return;
      clearTimeout(auto);
      const line = lines[i];
      // first press completes the typing, the second moves on
      if (shown < line.pl.length) { clearInterval(timer); shown = line.pl.length; pl.textContent = line.pl; en.textContent = line.en; en.classList.add('on'); auto = window.setTimeout(next, 3200); return; }
      i++;
      if (i >= lines.length) finish(); else show();
    }
    const onKey = (e: KeyboardEvent) => { if (['Space', 'Enter', 'KeyE', 'KeyT', 'Escape'].includes(e.code)) { e.preventDefault(); e.stopPropagation(); if (e.repeat) return; if (e.code === 'Escape') finish(); else if (e.code === 'KeyT') toggleEnglish(); else next(); } };
    addEventListener('keydown', onKey, true);
    el.addEventListener('click', next);
    if (lines.length) show(); else finish();
  });
}
