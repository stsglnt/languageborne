// The comic pages (the opening, and what comes back to him later): one panel at a time over black, the Polish lettered in the art, the English beneath.
// A click or Space/Enter/E turns the page; Escape skips the rest.
import { audio } from '../audio/audio';

export function comic(host: HTMLElement, pages: { image: string; pl: string; en: string }[]): Promise<void> {
  const el = document.createElement('div');
  el.className = 'comic';
  el.innerHTML = '<figure class="comic-page"><img alt=""><figcaption></figcaption></figure><span class="comic-count"></span><span class="prologue-next">▸</span>';
  host.append(el);
  const img = el.querySelector<HTMLImageElement>('img')!, cap = el.querySelector<HTMLElement>('figcaption')!;
  const count = el.querySelector<HTMLElement>('.comic-count')!, page = el.querySelector<HTMLElement>('.comic-page')!;
  // load every page up front so turning never shows an empty frame
  for (const p of pages) { const pre = new Image(); pre.src = p.image; }
  return new Promise(resolve => {
    let i = -1, done = false, busy = false;
    const show = () => {
      const p = pages[i];
      page.classList.remove('on');
      busy = true;
      setTimeout(() => {
        img.src = p.image;
        img.alt = p.pl;
        cap.textContent = p.en;
        count.textContent = pages.length > 1 ? `${i + 1} / ${pages.length}` : '';
        page.classList.add('on');
        audio.play('type', 0.5);
        // the key that brought the page up, pressed once more, doesn't turn it unseen
        setTimeout(() => { busy = false; }, 500);
      }, i === 0 ? 50 : 380);
    };
    const finish = () => {
      if (done) return;
      done = true;
      removeEventListener('keydown', onKey, true);
      el.removeEventListener('pointerdown', next);
      el.classList.add('out');
      setTimeout(() => el.remove(), 1600);
      resolve();
    };
    function next() {
      if (done || busy) return;
      i++;
      if (i >= pages.length) finish(); else show();
    }
    const onKey = (e: KeyboardEvent) => {
      if (!['Space', 'Enter', 'KeyE', 'Escape', 'ArrowRight'].includes(e.code)) return;
      e.preventDefault(); e.stopPropagation();
      if (e.code === 'Escape') finish(); else next();
    };
    addEventListener('keydown', onKey, true);
    el.addEventListener('pointerdown', next);
    if (pages.length) next(); else finish();
  });
}
