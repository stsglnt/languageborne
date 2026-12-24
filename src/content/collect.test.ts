import { describe, expect, it } from 'vitest';
import { itemLabel, itemName, keyKnown, pagesByPlace, pagesHeld, secretComplete } from './collect';
import { indexContent } from './index';
import { mergeDialogues } from './merge';
import type { Condition, ItemDef } from './types';

const items = new Map<string, ItemDef>([
  ['p1', { id: 'p1', pl: 'kartka', en: 'page' }], ['p2', { id: 'p2', pl: 'kartka', en: 'page' }],
  ['k1', { id: 'k1', pl: 'uchwyt', en: 'bow' }], ['k2', { id: 'k2', pl: 'trzon', en: 'shaft' }], ['x', { id: 'x', pl: 'bilet', en: 'ticket' }],
]);
const c = { items, secret: { pl: 'Dziennik', en: 'Diary', pages: ['p1', 'p2'] }, key: { item: 'k', parts: ['k1', 'k2'] } };

describe('collectibles', () => {
  it('labels pages and key parts with how many you will have', () => {
    const held: Record<string, number> = { p2: 1 };
    const has = (i: string) => held[i] ?? 0;
    expect(itemLabel(c, 'p1', has, () => true)).toBe('kartka (2/2)');
    expect(itemLabel(c, 'k1', has, () => true)).toBe('uchwyt (1/2)');
    expect(itemLabel(c, 'x', has, () => true)).toBe('bilet');
  });
  it('names a thing only by what he has learned', () => {
    const cat: ItemDef = { id: 'kot', pl: 'czarny kot', en: 'a black cat', names: [{ when: { flags: ['asked'] }, pl: 'Węgiel', en: 'Węgiel' }] };
    const k = { ...c, items: new Map([...items, ['kot', cat] as const]), key: { ...c.key, known: [{ flags: ['smith'] }, { items: ['p1'] }] } };
    const knows = (...f: string[]) => (w?: Condition) => (w?.flags ?? []).every(x => f.includes(x)) && !w?.items;
    expect(itemName(k, 'kot', knows())).toBe('czarny kot');
    expect(itemName(k, 'kot', knows('asked'))).toBe('Węgiel');
    expect(keyKnown(k, knows())).toBe(false);
    expect(itemLabel(k, 'k1', () => 0, knows())).toBe('uchwyt');
    expect(itemLabel(k, 'k1', () => 0, knows('smith'))).toBe('uchwyt (1/2)');
  });
  it('keeps pages in story order and knows when the secret is whole', () => {
    expect(pagesHeld(c, i => (i === 'p2' ? 1 : 0))).toEqual(['p2']);
    expect(secretComplete(c, i => (i === 'p2' ? 1 : 0))).toBe(false);
    expect(secretComplete(c, () => 1)).toBe(true);
  });
  it('says which place each diary page is from, and which are missing', () => {
    const held = ['kartka-1', 'kartka-4'];
    expect(pagesByPlace(indexContent(), i => Number(held.includes(i))).map(g => [g.place, ...g.pages.map(p => (p.got ? p.no : -p.no))])).toEqual([
      ['Warszawa Centralna', 1], ['Śródmieście', -2], ['Praga', -3, 4], ['Stare Miasto', -5, -6], ['Plac Defilad', -7], ['Pałac · 30. piętro', -8],
    ]);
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
