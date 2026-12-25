// The minimal HUD: health and stamina, the słowa count, short notices, a quiet "talk" prompt, the hit flash
// and the death screen. Kept small so the diorama stays the picture.
import { slowaWord } from '../systems/plural';
import './hud.css';
import { esc } from './format';
import { clarity, garble } from '../systems/aphasia';
import { beeps, flatline, thump } from './monitor';
import { lang, tr } from '../systems/lang';

export { slowaWord } from '../systems/plural';

export class Hud {
  private root: HTMLDivElement;
  private hp: HTMLElement; private hpLag: HTMLElement; private st: HTMLElement;
  private slowa: HTMLElement;
  private notices: HTMLElement;
  private prompt: HTMLElement;
  private flashEl: HTMLElement;
  private deathEl: HTMLElement;
  private voiceEl: HTMLElement;
  private voiceT = 0;
  private eventEl: HTMLElement;
  private thoughtEl: HTMLElement;
  private thoughtT = 0;
  private eventT = 0;
  private foundEl: HTMLElement;
  private lag = 1;

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hudbar';
    this.root.innerHTML = `
      <div class="bars">
        <div class="gauge"><div class="bar hp"><i class="lag"></i><i class="fill"></i></div><span>${tr('zdrowie')} <small lang="en">health</small></span></div>
        <div class="gauge"><div class="bar st"><i class="fill"></i></div><span>${tr('kondycja')} <small lang="en">stamina</small></span></div>
        <div class="slowa"><span class="gem">◆</span><b>0</b> <span>${slowaWord(0)}</span></div>
      </div>`;
    host.append(this.root);
    this.hp = this.root.querySelector('.hp .fill')!;
    this.hpLag = this.root.querySelector('.hp .lag')!;
    this.st = this.root.querySelector('.st .fill')!;
    this.slowa = this.root.querySelector('.slowa')!;
    this.notices = el(host, 'notices');
    this.voiceEl = el(host, 'voice');
    this.eventEl = el(host, 'event');
    this.thoughtEl = el(host, 'musing');
    this.foundEl = el(host, 'found');
    this.prompt = el(host, 'prompt');
    // (on the way down: the row may be written anew before the finger is up)
    this.prompt.addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-k]');
      if (!b || !this.prompt.classList.contains('on') || e.button) return;
      e.preventDefault(); e.stopPropagation();
      this.onAction(Number(b.dataset.k));
    });
    this.flashEl = el(host, 'hitflash');
    this.deathEl = el(host, 'death');
    this.bossEl = el(host, 'bossbar');
    this.bossEl.innerHTML = '<span></span><div class="bar"><i class="lag"></i><i class="fill"></i></div>';
  }

  private bossEl: HTMLDivElement;
  private bossLag = 1;
  /** the boss's name and health along the bottom while it fights you; null hides it */
  setBoss(name: string | null, k = 0, dt = 0) {
    this.bossEl.classList.toggle('on', !!name);
    if (!name) { this.bossLag = 1; return; }
    const label = this.bossEl.querySelector('span')!;
    if (label.textContent !== name) label.textContent = name;
    this.bossLag = this.bossLag > k ? Math.max(k, this.bossLag - dt * 0.4) : k;
    this.bossEl.querySelector<HTMLElement>('.fill')!.style.transform = `scaleX(${Math.max(0, k)})`;
    this.bossEl.querySelector<HTMLElement>('.lag')!.style.transform = `scaleX(${Math.max(0, this.bossLag)})`;
  }

  update(dt: number, hp: number, stamina: number, slowa: number) {
    const h = Math.max(0, hp / 100);
    this.lag = this.lag > h ? Math.max(h, this.lag - dt * 0.5) : h;
    this.hp.style.transform = `scaleX(${h})`;
    this.hpLag.style.transform = `scaleX(${this.lag})`;
    this.st.style.transform = `scaleX(${Math.max(0, stamina / 100)})`;
    this.st.parentElement!.classList.toggle('empty', stamina <= 0);
    const b = this.slowa.querySelector('b')!;
    if (b.textContent !== String(slowa)) { b.textContent = String(slowa); this.slowa.querySelector('span:last-child')!.textContent = slowaWord(slowa); }
  }

  notice(pl: string, en: string) {
    const n = document.createElement('div');
    n.className = 'notice';
    n.textContent = pl;
    n.lang = lang;
    void en;
    this.notices.append(n);
    setTimeout(() => n.classList.add('out'), 2600);
    setTimeout(() => n.remove(), 3200);
  }

  /** something happened by itself, somewhere: set apart from both notices and talk, and longer on the screen */
  event(pl: string, en: string) {
    this.eventEl.innerHTML = `<span lang="${lang}">${esc(pl)}</span><em lang="en">${esc(en)}</em>`;
    this.eventEl.classList.add('on');
    clearTimeout(this.eventT);
    this.eventT = window.setTimeout(() => this.eventEl.classList.remove('on'), 5000);
  }

  /** what he has just picked up: its name under the thing itself (render/reveal); null takes it away */
  found(name: { pl: string; en: string } | null) {
    if (name) this.foundEl.innerHTML = `<span lang="${lang}">${esc(name.pl[0].toUpperCase() + name.pl.slice(1))}</span><em lang="en">${esc(name.en)}</em>`;
    this.foundEl.classList.toggle('on', !!name);
  }

  /** someone's voice from a window (or behind a wall), not to him: as much of it as he can make out */
  voice(from: string, pl: string, en: string, clear = false) {
    const c = clear ? 1 : clarity();
    this.voiceEl.innerHTML = `<small>${esc(from)}</small><span lang="${lang}">${esc(garble(pl, c, 'voice'))}</span>${c >= 0.5 ? `<em lang="en">${esc(en)}</em>` : ''}`;
    this.voiceEl.classList.add('on');
    clearTimeout(this.voiceT);
    this.voiceT = window.setTimeout(() => this.voiceEl.classList.remove('on'), 5200);
  }

  /** what he thinks while he walks on: it stays as long as it takes to read */
  thought(pl: string, en: string) {
    this.thoughtEl.innerHTML = `<span lang="${lang}">${esc(pl)}</span><em lang="en">${esc(en)}</em>`;
    this.thoughtEl.classList.add('on');
    clearTimeout(this.thoughtT);
    this.thoughtT = window.setTimeout(() => this.thoughtEl.classList.remove('on'), 3200 + pl.length * 60);
  }
  hushThought() { clearTimeout(this.thoughtT); this.thoughtEl.classList.remove('on'); }

  /** one of the things to do in the prompt was clicked or tapped */
  onAction: (k: number) => void = () => {};
  private shown = '';

  /** a quiet hint at the bottom when something can be used, or else `idle`. Where there are several things to do they stand
   *  side by side, the one E does brighter: Q goes through them (said on a line below), and each can be clicked. With `touch` there are no keys
   *  to name, and one thing alone needs no hint (that is what the button is for) */
  setPrompt(p: { actions: string[]; at: number; hit: string | null } | null, touch: boolean, idle: string | null) {
    const many = !!p && p.actions.length > 1;
    const html = many
      ? `${!touch && p.hit ? `<span>${esc(p.hit)}</span>` : ''}${p.actions.map((a, k) => `<button type="button" tabindex="-1" data-k="${k}"${k === p.at ? ' class="now"' : ''}>${k === p.at && !touch ? 'E · ' : ''}${esc(a)}</button>`).join('')}${touch ? '' : `<span class="more">Q · ${tr('zmień')}</span>`}`
      : touch ? '' : esc(p ? [p.hit, p.actions.length ? `E · ${p.actions[0]}` : null].filter(Boolean).join('   ') : idle ?? '');
    if (html !== this.shown) { this.shown = html; if (html) this.prompt.innerHTML = html; }
    this.prompt.classList.toggle('on', !!html);
    this.prompt.classList.toggle('many', many);
  }

  hit() {
    this.flashEl.classList.remove('on');
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('on');
  }

  /** the death screen; resolves when it has faded to black (respawn happens behind it). Before the black, a white
   *  light, too bright, a flat tone and a thump; as the world grows clearer, a voice in it grows clearer too */
  async death(): Promise<void> {
    const c = clarity();
    const voice = c >= 0.3 ? `<i>${esc(garble(tr('…tracimy go… raz, dwa, trzy… jest. Jest rytm.'), c, 'death'))}</i>` : '';
    this.deathEl.innerHTML = `<div class="lamp"></div><div><b>${tr('Zamilkłeś.')}</b>${voice}</div>`;
    this.deathEl.classList.add('on', 'white');
    flatline(1.4);
    thump(1.25);
    beeps(2, 1.9);
    await new Promise(r => setTimeout(r, 650));
    this.deathEl.classList.remove('white');
    await new Promise(r => setTimeout(r, 1950 + (voice ? 900 : 0)));
  }
  clearDeath() { this.deathEl.classList.remove('on'); }

  setVisible(v: boolean) { this.root.style.visibility = v ? '' : 'hidden'; }
}

function el(host: HTMLElement, cls: string): HTMLDivElement {
  const d = document.createElement('div');
  d.className = cls;
  host.append(d);
  return d;
}
