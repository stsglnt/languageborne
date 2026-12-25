// The owner's Admin button: goes straight to any map, or to somebody or something on it, to try it out.
// (Only for the owner's account and in local development: game/main.ts.) From the first jump nothing is saved.
import type { Place, Stop } from '../world/places';

export class AdminTravel {
  private btn = document.createElement('button');
  private el = document.createElement('div');
  onOpen: () => void = () => {};
  onGo: (map: string, place?: Place) => void = () => {};
  /** back to the real save */
  onEnd: () => void = () => {};
  get open() { return !this.el.hidden; }

  constructor(host: HTMLElement, private stops: Stop[]) {
    this.btn.className = 'settings-btn admin-btn';
    this.btn.textContent = 'admin';
    this.btn.onclick = () => { this.btn.blur(); this.el.hidden = false; this.onOpen(); };
    this.el.className = 'settings admin-travel';
    this.el.hidden = true;
    this.el.addEventListener('pointerdown', e => { if (e.target === this.el) this.close(); });
    host.append(this.btn, this.el);
    this.draw(false);
  }

  /** the panel says whether this is a test already */
  testing() { this.btn.textContent = 'admin · not saving'; this.draw(true); }
  close() { this.el.hidden = true; (document.activeElement as HTMLElement | null)?.blur?.(); }

  private draw(testing: boolean) {
    const card = document.createElement('div');
    card.className = 'settings-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-label', 'Admin');
    const button = (text: string, cls: string, act: () => void) => {
      const b = document.createElement('button');
      b.textContent = text;
      b.className = cls;
      b.onclick = act;
      return b;
    };
    const title = document.createElement('h2'), note = document.createElement('p');
    title.textContent = 'Admin: go to';
    note.textContent = testing ? 'You are testing: nothing is saved.' : 'After the first jump nothing is saved, so your own progress stays as it is.';
    card.append(button('close', 'close', () => this.close()), title, note);
    if (testing) card.append(button('Back to my save', 'end', () => this.onEnd()));
    for (const s of this.stops) {
      const row = document.createElement('section');
      row.append(button(s.name, 'map', () => this.onGo(s.map)), ...s.places.map(p => button(p.name, 'place', () => this.onGo(s.map, p))));
      card.append(row);
    }
    this.el.replaceChildren(card);
  }
}
