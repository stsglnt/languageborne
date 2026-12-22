// The first script of /play/, kept tiny. The loading screen is already moving (it is plain HTML and CSS in
// play/index.html); this starts everything the first picture needs at the same time, moves the train's line forward
// as it arrives, and then hands over to the game.
import traveler from '../actors/people/traveler.glb?url';
import clips from '../actors/people/clips.glb?url';
import { file } from '../platform/files';

const screen = document.getElementById('boot')!, say = screen.querySelector<HTMLElement>('.say')!, en = screen.querySelector<HTMLElement>('.en')!;
// what each part weighs in the wait, roughly its size in KB
const parts = { game: 290, traveler: 433, clips: 91, fonts: 110, save: 30, world: 120 };
type Part = keyof typeof parts;
const done: Record<Part, number> = { game: 0, traveler: 0, clips: 0, fonts: 0, save: 0, world: 0 };
const total = Object.values(parts).reduce((a, b) => a + b);
const part = (p: Part) => (k: number) => {
  done[p] = Math.max(done[p], k);
  const sum = (Object.keys(parts) as Part[]).reduce((a, q) => a + parts[q] * done[q], 0);
  screen.style.setProperty('--line', String(sum / total));
};
const after = <T>(p: Part, x: Promise<T>) => { void x.then(() => part(p)(1), () => {}); return x; };

export interface Loading {
  fonts: Promise<unknown>;
  /** what is being waited for, in Polish and English */
  say(pl: string, en: string): void;
  /** the save has been read */
  saved(): void;
  /** how much of the first place has arrived, 0..1 */
  world(k: number): void;
  /** the first picture is on the screen: the loading screen may go */
  shown(): void;
}

const loading: Loading = {
  // signs are drawn into canvases: their fonts must be ready before the world is built
  fonts: after('fonts', import('../ui/theme.css').then(() => Promise.all(['600 64px Oswald', "400 26px 'Courier Prime'", "500 30px 'Cormorant Garamond'"].map(f => document.fonts.load(f, 'aą')))).catch(() => {})),
  say(pl, e) { say.textContent = pl; en.textContent = e; },
  saved() { part('save')(1); },
  world: k => part('world')(k * 0.9),
  shown() {
    part('world')(1);
    screen.classList.add('out');
    setTimeout(() => screen.remove(), 900);
  },
};

// the people loader takes these two up from here; if one fails it tries again itself
after('traveler', file(traveler, part('traveler'))).catch(() => {});
after('clips', file(clips, part('clips'))).catch(() => {});

after('game', import('./main')).then(m => m.boot(loading)).catch(e => {
  console.error(e);
  (window as unknown as { stuck(): void }).stuck();
});
