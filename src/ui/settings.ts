// Settings (ustawienia): the one button on the picture. Behind it the sound, the keys, the notebook and a new game.
import { enButton } from './english';
import { tr } from '../systems/lang';

const KEYS: [keys: string[], also: string, pl: string, en: string][] = [
  [['W', 'A', 'S', 'D'], 'klik', 'idź', 'walk'],
  [['Spacja'], 'trzymaj', 'biegnij', 'run'],
  [['R'], 'prawy klik', 'uderz', 'hit'],
  [['F'], '', 'latarka', 'torch'],
  [['E'], '', 'mów, zbadaj, usiądź', 'talk, inspect, sit'],
  [['Q'], '', 'inna czynność', 'another action'],
  [['Tab'], '', 'notatnik', 'notebook'],
  [['M'], '', 'wycisz', 'mute'],
  [['Esc'], '', 'ustawienia', 'settings'],
];
const two = (pl: string, en: string) => `${tr(pl)} <small lang="en">${en}</small>`;

export class Settings {
  private el = document.createElement('div');
  private muteBtn: HTMLButtonElement;
  private newBtn: HTMLButtonElement;
  private sure = false;
  onOpen: () => void = () => {};
  onVolume: (kind: 'music' | 'sfx', v: number) => void = () => {};
  onMute: () => void = () => {};
  onJournal: () => void = () => {};
  onNew: () => void = () => {};
  get open() { return !this.el.hidden; }

  constructor(host: HTMLElement, touch: boolean) {
    const btn = document.createElement('button');
    btn.className = 'settings-btn';
    btn.textContent = tr('ustawienia');
    // focus goes back to the game after each press, or the keys would go on working the panel
    btn.onclick = () => { this.toggle(); btn.blur(); };
    this.el.className = 'settings';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="settings-card" role="dialog" aria-label="${tr('Ustawienia')}">
      <button class="close" data-close>${two('zamknij', 'close')}</button>
      <h2>${two('Ustawienia', 'settings')}</h2>
      <label>${two('muzyka', 'music')}<input type="range" min="0" max="100" data-vol="music"></label>
      <label>${two('efekty', 'effects')}<input type="range" min="0" max="100" data-vol="sfx"></label>
      <button data-mute></button>
      <div class="lang">${tr('tłumaczenie')} / English ${enButton()}</div>
      ${touch ? '' : `<dl>${KEYS.map(([k, also, pl, en]) => `<dt>${k.map(x => `<kbd>${tr(x)}</kbd>`).join('')}${also ? `<i>/ ${tr(also)}</i>` : ''}</dt><dd>${two(pl, en)}</dd>`).join('')}</dl>`}
      <button data-journal>${two('notatnik', 'notebook')}</button>
      <button class="new" data-new></button>
    </div>`;
    host.append(btn, this.el);
    const get = (name: string) => this.el.querySelector<HTMLButtonElement>(`[data-${name}]`)!;
    this.muteBtn = get('mute');
    this.newBtn = get('new');
    get('close').onclick = () => this.close();
    get('journal').onclick = () => { this.close(); this.onJournal(); };
    this.muteBtn.onclick = () => { this.onMute(); this.muteBtn.blur(); };
    // starting over asks once more: the second press does it
    this.newBtn.onclick = () => { if (this.sure) this.onNew(); else this.ask(true); };
    this.el.querySelectorAll<HTMLInputElement>('[data-vol]').forEach(i => { i.oninput = () => this.onVolume(i.dataset.vol as 'music' | 'sfx', Number(i.value) / 100); });
    this.el.addEventListener('pointerdown', e => { if (e.target === this.el) this.close(); });
    this.ask(false);
  }

  private ask(sure: boolean) {
    this.sure = sure;
    this.newBtn.classList.toggle('sure', sure);
    this.newBtn.innerHTML = sure ? two('Na pewno? Wszystko od nowa', 'sure? your progress will be lost') : two('nowa gra', 'start new game');
  }
  toggle() { if (this.open) this.close(); else { this.ask(false); this.el.hidden = false; this.onOpen(); } }
  close() { this.el.hidden = true; (document.activeElement as HTMLElement | null)?.blur?.(); }
  setVolumes(v: { music: number; sfx: number }) {
    this.el.querySelectorAll<HTMLInputElement>('[data-vol]').forEach(i => { i.value = String(Math.round(v[i.dataset.vol as 'music' | 'sfx'] * 100)); });
  }
  setSound(on: boolean) { this.muteBtn.innerHTML = on ? two('wycisz', 'mute') : two('włącz dźwięk', 'unmute'); }
}
