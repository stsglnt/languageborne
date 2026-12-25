// Keyboard, mouse and touch, turned into a few simple intentions the game reads every frame:
// a movement stick (screen space), "walk to this point", torch, attack and interact.
//  - keyboard: WASD / arrows to move, Space (held) to run, F to switch the torch, R to attack, E to talk, Q for another thing to do here
//  - mouse:    left click on the ground walks there; right click attacks toward the cursor
//  - touch:    a stick appears where the left thumb lands (pushed all the way: run); buttons on the right; tap the ground to walk
import { tr } from '../systems/lang';

export interface Intents {
  /** screen-space stick: x right, y up, length 0..1 */
  stick: { x: number; y: number };
  /** run instead of walking */
  run: boolean;
  /** a screen point (client px) that was clicked or tapped to walk to, consumed by the game */
  walkTo: { x: number; y: number } | null;
  /** a screen point to attack toward (right click), or null */
  attackAt: { x: number; y: number } | null;
  torch: boolean;
  attack: boolean;
  interact: boolean;
  /** several things to do here: on to the next */
  next: boolean;
  /** dev: toggles the third-person camera */
  camera: boolean;
}

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};

export class Input {
  readonly intents: Intents = { stick: { x: 0, y: 0 }, run: false, walkTo: null, attackAt: null, torch: false, attack: false, interact: false, next: false, camera: false };
  private held = new Set<string>();
  private touchStick: { id: number; x0: number; y0: number; x: number; y: number } | null = null;
  readonly touch = matchMedia('(pointer: coarse)').matches;
  private stickEl: HTMLDivElement;
  private knobEl: HTMLDivElement;
  /** while false (dialogue, menus) the game ignores movement */
  enabled = true;

  constructor(private surface: HTMLElement, hud: HTMLElement) {
    addEventListener('keydown', e => this.key(e, true));
    addEventListener('keyup', e => this.key(e, false));
    addEventListener('blur', () => this.held.clear());

    surface.addEventListener('contextmenu', e => e.preventDefault());
    surface.addEventListener('pointerdown', e => this.pointerDown(e));
    addEventListener('pointermove', e => this.pointerMove(e));
    addEventListener('pointerup', e => this.pointerUp(e));
    addEventListener('pointercancel', e => this.pointerUp(e));

    this.stickEl = document.createElement('div');
    this.stickEl.className = 'stick';
    this.knobEl = document.createElement('div');
    this.knobEl.className = 'knob';
    this.stickEl.append(this.knobEl);
    hud.append(this.stickEl);
    if (this.touch) this.buildButtons(hud);
  }

  private key(e: KeyboardEvent, down: boolean) {
    // a key let go is let go, wherever that happens (in a text field too); and while Cmd is down a Mac never says that
    // the other keys went up
    if (!down) { if (e.key === 'Meta') this.held.clear(); else this.held.delete(e.code); }
    if ((e.target as HTMLElement)?.closest?.('input, textarea')) return;
    // the browser's own shortcuts (Cmd+S, Ctrl+D…) are not for the game
    if (down && (e.metaKey || e.ctrlKey)) return;
    if (down && !e.repeat && this.enabled) {
      if (e.code === 'KeyF') this.intents.torch = true;
      if (e.code === 'KeyR') this.intents.attack = true;
      if (e.code === 'KeyE' || e.code === 'Enter') this.intents.interact = true;
      if (e.code === 'KeyQ') this.intents.next = true;
      if (e.code === 'KeyC') this.intents.camera = true;
    }
    if (e.code in KEYS || e.code === 'Space') e.preventDefault();
    if (down) this.held.add(e.code);
  }

  private pointerDown(e: PointerEvent) {
    if (!this.enabled) return;
    if (e.pointerType === 'touch') {
      // left 45% of the screen, lower 60%: that thumb drives the stick
      if (!this.touchStick && e.clientX < innerWidth * 0.45 && e.clientY > innerHeight * 0.4) {
        this.touchStick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
        this.showStick();
        return;
      }
      this.intents.walkTo = { x: e.clientX, y: e.clientY };
      return;
    }
    if (e.button === 0) this.intents.walkTo = { x: e.clientX, y: e.clientY };
    if (e.button === 2) { this.intents.attack = true; this.intents.attackAt = { x: e.clientX, y: e.clientY }; }
  }

  private pointerMove(e: PointerEvent) {
    const s = this.touchStick;
    if (!s || s.id !== e.pointerId) return;
    s.x = e.clientX; s.y = e.clientY;
    this.showStick();
  }

  private pointerUp(e: PointerEvent) {
    if (this.touchStick?.id === e.pointerId) { this.touchStick = null; this.stickEl.classList.remove('on'); }
  }

  private showStick() {
    const s = this.touchStick!;
    const R = 56;
    let dx = s.x - s.x0, dy = s.y - s.y0;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    this.stickEl.classList.add('on');
    this.stickEl.style.transform = `translate(${s.x0 - 64}px, ${s.y0 - 64}px)`;
    this.knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  private buildButtons(hud: HTMLElement) {
    const pad = document.createElement('div');
    pad.className = 'pad';
    const btn = (cls: string, label: string, fn: () => void) => {
      const b = document.createElement('button');
      b.className = 'padbtn ' + cls;
      b.innerHTML = label;
      b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); fn(); b.classList.add('hit'); });
      b.addEventListener('pointerup', () => b.classList.remove('hit'));
      b.addEventListener('pointerleave', () => b.classList.remove('hit'));
      pad.append(b);
    };
    btn('atk', `<small>${tr('cios')}</small>`, () => { this.intents.attack = true; });
    btn('torch', `<small>${tr('latarka')}</small>`, () => { this.intents.torch = true; });
    btn('talk', `<small>${tr('działaj')}</small>`, () => { this.intents.interact = true; });
    hud.append(pad);
  }

  /** read the stick for this frame (keys and touch combined) */
  poll(): Intents {
    let x = 0, y = 0, run = this.held.has('Space');
    for (const k of this.held) { const v = KEYS[k]; if (v) { x += v[0]; y += v[1]; } }
    const s = this.touchStick;
    if (s) {
      const dx = (s.x - s.x0) / 56, dy = -(s.y - s.y0) / 56;
      const m = Math.hypot(dx, dy);
      if (m > 0.95) run = true;
      if (m > 0.15) { x += dx / Math.max(1, m); y += dy / Math.max(1, m); }
    }
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    this.intents.run = run;
    this.intents.stick.x = this.enabled ? x : 0;
    this.intents.stick.y = this.enabled ? y : 0;
    return this.intents;
  }

  /** clear one-shot intents once the frame has used them */
  consume() {
    const i = this.intents;
    i.walkTo = null; i.attackAt = null; i.torch = false; i.attack = false; i.interact = false; i.next = false; i.camera = false;
  }
}
