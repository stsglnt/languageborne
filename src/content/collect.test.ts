import { describe, expect, it } from 'vitest';
import { itemLabel, pagesHeld, secretComplete } from './collect';
import { mergeDialogues } from './merge';
import type { ItemDef } from './types';

const items = new Map<string, ItemDef>([
  ['p1', { id: 'p1', pl: 'kartka', en: 'page' }], ['p2', { id: 'p2', pl: 'kartka', en: 'page' }],
  ['k1', { id: 'k1', pl: 'uchwyt', en: 'bow' }], ['k2', { id: 'k2', pl: 'trzon', en: 'shaft' }], ['x', { id: 'x', pl: 'bilet', en: 'ticket' }],
]);
const c = { items, secret: { pl: 'Dziennik', en: 'Diary', pages: ['p1', 'p2'] }, key: { item: 'k', parts: ['k1', 'k2'] } };

describe('collectibles', () => {
  it('labels pages and key parts with how many you will have', () => {
    const held: Record<string, number> = { p2: 1 };
    const has = (i: string) => held[i] ?? 0;
    expect(itemLabel(c, 'p1', has)).toBe('kartka (2/2)');
    expect(itemLabel(c, 'k1', has)).toBe('uchwyt (1/2)');
    expect(itemLabel(c, 'x', has)).toBe('bilet');
  });
  it('keeps pages in story order and knows when the secret is whole', () => {
    expect(pagesHeld(c, i => (i === 'p2' ? 1 : 0))).toEqual(['p2']);
    expect(secretComplete(c, i => (i === 'p2' ? 1 : 0))).toBe(false);
    expect(secretComplete(c, () => 1)).toBe(true);
  });
  it('merges same-id dialogues and reports repeated nodes', () => {
    const a = { id: 'narrator', speaker: 'narrator', start: 'a', nodes: { a: { say: 'A', end: true } } };
    const b = { id: 'narrator', speaker: 'narrator', start: 'b', nodes: { b: { say: 'B', end: true }, a: { say: 'A2', end: true } } };
    const { dialogues, repeated } = mergeDialogues([a, b]);
    expect(dialogues).toHaveLength(1);
    expect(Object.keys(dialogues[0].nodes)).toEqual(['a', 'b']);
    expect(dialogues[0].start).toBe('a');
    expect(repeated).toEqual(['narrator:a']);
  });
});
