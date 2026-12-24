import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

describe('the talk box', () => {
  // the HUD once had a `.thought` of its own, unseen until it was switched on: his thoughts in the talk box went unseen
  // with it, and he stood still until somebody happened to press Space
  it('shares the names of its kinds with nothing on the HUD', () => {
    const kinds = [...new Set([...css('./dialogue.css').matchAll(/\.dlg\.([\w-]+)/g)].map(m => m[1]))];
    expect(kinds).toContain('thought');
    for (const f of ['./hud.css', '../game/game.css']) for (const k of kinds) expect(css(f), `${f} .${k}`).not.toMatch(new RegExp(`\\.${k}(?![\\w-])`));
  });
});
