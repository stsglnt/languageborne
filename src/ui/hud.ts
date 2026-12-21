// The minimal HUD: health and stamina, the słowa count, short notices, a quiet "talk" prompt, the hit flash
// and the death screen. Kept small so the diorama stays the picture.
import { slowaWord } from '../systems/plural';
import { esc } from './format';
import './hud.css';

export { slowaWord } from '../systems/plural';

export class Hud {
  private root: HTMLDivElement;
  private hp: HTMLElement; private hpLag: HTMLElement; private st: HTMLElement;
  private slowa: HTMLElement;
  private notices: HTMLElement;
  private prompt: HTMLElement;
  private flashEl: HTMLElement;
  private deathEl: HTMLElement;
  private lag = 1;
  onJournal: () => void = () => {};

  constructor(host: HTMLElement) {
    this.root = document.createElement('div');
    this.root.className = 'hudbar';
    this.root.innerHTML = `
      <div class="bars">
        <div class="bar hp"><i class="lag"></i><i class="fill"></i></div>
        <div class="bar st"><i class="fill"></i></div>
        <div class="slowa"><span class="gem">◆</span><b>0</b> <span>słów</span></div>
      </div>
      <button class="journal-btn" title="Dziennik · Journal (Tab)">Dziennik</button>`;
    host.append(this.root);
    this.hp = this.root.querySelector('.hp .fill')!;
    this.hpLag = this.root.querySelector('.hp .lag')!;
    this.st = this.root.querySelector('.st .fill')!;
    this.slowa = this.root.querySelector('.slowa')!;
    this.root.querySelector<HTMLButtonElement>('.journal-btn')!.onclick = () => this.onJournal();
    this.notices = el(host, 'notices');
    this.prompt = el(host, 'prompt');
    this.flashEl = el(host, 'hitflash');
    this.deathEl = el(host, 'death');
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
    n.innerHTML = `${esc(pl)}<small>${esc(en)}</small>`;
    this.notices.append(n);
    setTimeout(() => n.classList.add('out'), 2600);
    setTimeout(() => n.remove(), 3200);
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

  /** the death screen; resolves when it has faded to black (respawn happens behind it) */
  async death(): Promise<void> {
    this.deathEl.innerHTML = '<div><b>ZAMILKŁEŚ</b><small>You fell silent. Your words wait where you fell.</small></div>';
    this.deathEl.classList.add('on');
    await new Promise(r => setTimeout(r, 2600));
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
