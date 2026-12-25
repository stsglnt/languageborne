// The hospital room, from his pillow: the camera, the light that goes as he slips, the beep that slows with it, and the
// dark he falls into when he is lost. The questions themselves are in systems/exam.ts.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import type { Engine } from '../render/engine';
import { BEAT } from '../world/colossus';
import { tr } from '../systems/lang';
import './ward.css';

const EYE = new THREE.Vector3(0.02, 1.2, 2.55), LOOK = new THREE.Vector3(0.1, 1.0, -1.2);

export class Ward {
  private shade = document.createElement('div');
  private t = 0;
  private next = 0;
  /** 0 clear … 1 gone, and where it is going */
  private k = 0;
  private goal = 0;
  private cut = { pos: EYE.clone(), target: LOOK.clone(), fov: 52, roll: 0 };

  constructor(private engine: Engine) {
    this.shade.className = 'ward-shade';
    document.body.append(this.shade);
    engine.rig.cut = this.cut;
  }

  /** his eyes go to whoever speaks: a little on a wide screen, all the way where only one of them fits */
  private turn = 0;
  private toward = 0;
  look(x: number) { this.toward = x; }

  /** `k` 0 clear … 1 gone */
  slip(k: number) { this.goal = k; }

  update(dt: number) {
    this.t += dt;
    this.k += (this.goal - this.k) * (1 - Math.exp(-dt * 1.6));
    // he breathes; the further he slips, the lower his eyes sink and the more the room swims
    const { pos, target } = this.cut, k = this.k, tall = THREE.MathUtils.clamp(1.5 - innerWidth / innerHeight, 0, 1);
    this.turn += (this.toward * (0.12 + 0.88 * tall) - this.turn) * (1 - Math.exp(-dt * 2.2));
    pos.copy(EYE);
    pos.y += Math.sin(this.t * 1.1) * 0.006 - k * 0.12;
    target.copy(LOOK);
    target.x += this.turn;
    target.y += k * 0.35 - tall * 0.25;
    target.x += Math.sin(this.t * 0.5) * 0.12 * k;
    this.cut.roll = Math.sin(this.t * 0.37) * 0.06 * k;
    this.shade.style.setProperty('--k', k.toFixed(3));
    if (this.t >= this.next) { this.next = this.t + BEAT * (1 + k * 1.1); audio.play('beep', 0.45); }
  }

  /** out of the dark there are two ways: once more, or back to the city */
  static ask(): Promise<'again' | 'city'> {
    const el = document.createElement('div');
    el.className = 'ward-ask';
    el.innerHTML = `<button data-k="again">${tr('Spróbuj jeszcze raz')}<small lang="en">Try again</small></button><button data-k="city">${tr('Wróć do miasta')}<small lang="en">Back to the city, to practise</small></button>`;
    document.body.append(el);
    const all = [...el.querySelectorAll<HTMLButtonElement>('button')];
    setTimeout(() => all[0].focus(), 50);
    return new Promise(done => {
      const onKey = (e: KeyboardEvent) => {
        if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.code)) { e.preventDefault(); all[all.indexOf(document.activeElement as HTMLButtonElement) === 0 ? 1 : 0].focus(); }
        e.stopPropagation();
      };
      addEventListener('keydown', onKey, true);
      all.forEach(b => { b.onclick = () => { removeEventListener('keydown', onKey, true); audio.play('tick'); el.remove(); done(b.dataset.k as 'again' | 'city'); }; });
    });
  }

  leave() {
    this.shade.remove();
    const { rig } = this.engine;
    rig.cut = null;
    rig.exitThirdPerson();
    rig.blend = 0;
  }
}
