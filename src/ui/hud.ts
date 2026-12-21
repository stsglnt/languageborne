// The minimal HUD: health and stamina, the słowa count, short notices, a quiet "talk" prompt, the hit flash
// and the death screen. Kept small so the diorama stays the picture.
import { slowaWord } from '../systems/plural';
import './hud.css';
import { esc } from './format';
import { clarity, garble } from '../systems/aphasia';
import { beeps, flatline, thump } from './monitor';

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
  private lag = 1;
  onJournal: () => void = () => {};
  onSound: () => void = () => {};
  private soundBtn: HTMLButtonElement;

  /** the sound toggle reads what you'd hear: "dźwięk" when on, struck through when muted */
  setSound(on: boolean) {
    this.soundBtn.classList.toggle('off', !on);
    this.soundBtn.setAttribute('aria-pressed', String(on));
  }

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hudbar';
    this.root.innerHTML = `
      <div class="bars">
        <div class="bar hp"><i class="lag"></i><i class="fill"></i></div>
        <div class="bar st"><i class="fill"></i></div>
        <div class="slowa"><span class="gem">◆</span><b>0</b> <span>słów</span></div>
      </div>
      <div class="hud-btns"><button class="journal-btn" data-sound title="M">dźwięk</button><button class="journal-btn" data-journal title="Tab">notatnik</button></div>`;
    host.append(this.root);
    this.hp = this.root.querySelector('.hp .fill')!;
    this.hpLag = this.root.querySelector('.hp .lag')!;
    this.st = this.root.querySelector('.st .fill')!;
    this.slowa = this.root.querySelector('.slowa')!;
    this.root.querySelector<HTMLButtonElement>('[data-journal]')!.onclick = () => this.onJournal();
    this.soundBtn = this.root.querySelector<HTMLButtonElement>('[data-sound]')!;
    this.soundBtn.onclick = () => this.onSound();
    this.notices = el(host, 'notices');
    this.voiceEl = el(host, 'voice');
    this.prompt = el(host, 'prompt');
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
    n.lang = 'pl';
    void en;
    this.notices.append(n);
    setTimeout(() => n.classList.add('out'), 2600);
    setTimeout(() => n.remove(), 3200);
  }

  /** someone's voice from a window (or behind a wall), not to him: as much of it as he can make out */
  voice(from: string, pl: string, en: string) {
    const c = clarity();
    this.voiceEl.innerHTML = `<small>${esc(from)}</small><span lang="pl">${esc(garble(pl, c, 'voice'))}</span>${c >= 0.5 ? `<em>${esc(en)}</em>` : ''}`;
    this.voiceEl.classList.add('on');
    clearTimeout(this.voiceT);
    this.voiceT = window.setTimeout(() => this.voiceEl.classList.remove('on'), 5200);
  }

  /** a quiet hint at the bottom when something can be used; null hides it */
  setPrompt(text: string | null) {
    this.prompt.textContent = text ?? '';
    this.prompt.classList.toggle('on', !!text);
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
    const voice = c >= 0.3 ? `<i>${esc(garble('…tracimy go… raz, dwa, trzy… jest. Jest rytm.', c, 'death'))}</i>` : '';
    this.deathEl.innerHTML = `<div class="lamp"></div><div><b>Zamilkłeś.</b>${voice}</div>`;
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
