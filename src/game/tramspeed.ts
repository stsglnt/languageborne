// How fast Pan Bogdan's tram goes (metres a second).
export const FAST = 6.5;
const CRAWL = 0.8, PULL = 1.3, BRAKE = 2.2;

/** how fast the tram goes next: easing toward what is wanted, and always able to stop by `left` metres from here */
export function tramSpeed(v: number, dt: number, left: number, talking: boolean): number {
  const want = Math.min(talking ? CRAWL : FAST, Math.sqrt(2 * BRAKE * Math.max(0, left)));
  return want > v ? Math.min(want, v + PULL * dt) : Math.max(want, v - BRAKE * 1.6 * dt);
}
