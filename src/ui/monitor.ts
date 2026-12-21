// Small sounds from somewhere just outside the city: a flat tone, a thump, a steady beep. They go through the
// game's audio (so the mute button and the levels apply); see `flatline`, `thump` and `beep` in audio/audio.ts.
import { audio } from '../audio/audio';

const later = (s: number, f: () => void) => (s > 0 ? setTimeout(f, s * 1000) : f());

/** one long, flat tone (`seconds` scales its length around 1.6 s) */
export const flatline = (seconds = 1.6) => audio.play('flatline', seconds / 1.6);

/** a dull thump, `at` seconds from now */
export const thump = (at = 0) => later(at, () => audio.play('thump'));

/** the steady beep coming back: `n` short beeps at about 72 a minute, starting `at` seconds from now */
export function beeps(n = 3, at = 0) {
  for (let i = 0; i < n; i++) later(at + i * 0.83, () => audio.play('beep'));
}
