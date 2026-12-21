import { describe, expect, it } from 'vitest';
import diorama from '../../content/maps/test-diorama.yaml';
import type { MapDef } from '../world/map';
import { indexContent } from './index';
import { polishLooksWrong, validate } from './validate';

const maps = [diorama as MapDef];

describe('content validation', () => {
  it('the shipped content has no errors', () => {
    const errors = validate(indexContent(), maps).filter(p => !p.warn);
    expect(errors).toEqual([]);
  });

  it('catches broken references', () => {
    const c = indexContent();
    const kiosk = structuredClone(c.dialogues.get('kiosk-keeper')!);
    kiosk.nodes.hello.next = 'nowhere';
    kiosk.nodes.gift.effects = [{ set: 'no.such.flag', give: 'no-item' }];
    const broken = { ...c, dialogues: new Map([...c.dialogues, ['kiosk-keeper', kiosk]]) };
    const msgs = validate(broken, maps).filter(p => !p.warn).map(p => p.msg);
    expect(msgs).toEqual(expect.arrayContaining(['no node "nowhere"', expect.stringContaining('unknown flag "no.such.flag"'), 'unknown item "no-item"']));
  });

  it('flags Polish that lost its diacritics', () => {
    expect(polishLooksWrong('Dziekuje bardzo')).toContain('dziękuję');
    expect(polishLooksWrong('Dziękuję bardzo')).toBeNull();
    expect(polishLooksWrong('jeśli pan chce')).toBeNull();
  });
});
