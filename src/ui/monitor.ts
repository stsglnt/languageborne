// Small sounds from somewhere just outside the city: a flat tone, a thump, a steady beep. Synthesised with
// WebAudio (no files), quiet, and silent if the browser hasn't allowed audio yet.

let ctx: AudioContext | null = null;
const audio = () => {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); return ctx; } catch { return null; }
};

function tone(freq: number, start: number, length: number, gain = 0.05, type: OscillatorType = 'sine') {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.02);
  g.gain.setValueAtTime(gain, t + length - 0.05);
  g.gain.linearRampToValueAtTime(0, t + length);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + length + 0.05);
}

/** one long, flat tone */
export const flatline = (seconds = 1.6) => tone(880, 0, seconds, 0.035);

/** a dull thump, low and short, like something pressing on a chest */
export function thump(at = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
  g.gain.setValueAtTime(0.22, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + 0.4);
}

/** the steady beep coming back: `n` short beeps at about 72 a minute */
export function beeps(n = 3, at = 0) {
  for (let i = 0; i < n; i++) tone(880, at + i * 0.83, 0.09, 0.03);
}
