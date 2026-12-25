// Checks content for mistakes the game would only show at runtime: duplicate ids, references to tests, words,
// flags, items, dialogue nodes or enemy types that don't exist, unreachable dialogue nodes, and Polish text
// that looks like it lost its diacritics. Used by `npm run check` and the tests.
import { laneOf } from '../systems/march';
import { COATS } from '../systems/state';
import { normalize } from '../systems/grading';
import type { Content } from './index';
import type { Condition, DialogueNode, Effect } from './types';
import type { MapDef } from '../world/map';
import { inArea, territoryOf } from '../world/collision';
import { WORK } from '../actors/work';

export interface Problem { where: string; msg: string; warn?: boolean }

/** words that are almost always a missing diacritic when written without one (not real words on their own) */
const SUSPECT = new Map(Object.entries({
  dziekuje: 'dziękuję', prosze: 'proszę', poprosze: 'poproszę', dzien: 'dzień', jestes: 'jesteś', stad: 'stąd',
  ktos: 'ktoś', sie: 'się', zle: 'źle', jezyk: 'język', pociag: 'pociąg', wejscie: 'wejście', wyjscie: 'wyjście',
  moge: 'mogę', czesc: 'cześć', wieczor: 'wieczór', dzis: 'dziś', szesc: 'sześć',
  dziewiec: 'dziewięć', dziesiec: 'dziesięć', zolty: 'żółty',
}));

export function polishLooksWrong(text: string): string | null {
  for (const w of text.toLowerCase().split(/[^a-ząćęłńóśźż]+/)) {
    const fix = SUSPECT.get(w);
    if (fix) return `“${w}” — did you mean “${fix}”?`;
  }
  return null;
}

/** what stands as a tall box; anything else is low, thin or open enough to see somebody behind it. The FADING ones let him see
 *  through them (render/occlusion.ts), unless they say `occlude: false` */
const TALL = ['block', 'wall', 'tilewall', 'pillar', 'townhouse', 'tram', 'locker', 'bookshelf', 'lostshelf', 'yarnshelf'];
const FADING = ['block', 'wall', 'tilewall', 'pillar', 'townhouse', 'tram'];
/** the tall thing between the camera (which looks from +x +z, 35° down) and somebody whose shoulders are at `y`, if any */
export function hiddenBy(m: MapDef, [x, z]: [number, number], y: number) {
  return m.props.find(p => {
    if (!TALL.includes(p.kind) || !p.size || p.size[2] === undefined || (FADING.includes(p.kind) && p.occlude !== false)) return false;
    const turned = Math.abs(Math.sin(((p.rot ?? 0) * Math.PI) / 180)) > 0.7, w = (turned ? p.size[1] : p.size[0]) / 2, d = (turned ? p.size[0] : p.size[1]) / 2;
    // along the ray (x + k, z + k): where it goes in and out of the box
    const into = Math.max(p.at[0] - w - x, p.at[1] - d - z, 0.05), out = Math.min(p.at[0] + w - x, p.at[1] + d - z);
    const lift = p.at[2] ?? 0;
    return into < out && y + into * RISE < lift + p.size[2] && y + out * RISE > lift;
  });
}
/** how much a ray to the camera climbs for every metre in x (and in z) */
const RISE = Math.SQRT2 * Math.tan((35 * Math.PI) / 180);

/** what one walks on */
const GROUND = ['slab', 'floor', 'road', 'tracks', 'water', 'rug'];

function within(m: MapDef, p: [number, number]) {
  const [cx, cz] = m.center ?? [0, 0];
  return Math.abs(p[0] - cx) <= m.size[0] / 2 && Math.abs(p[1] - cz) <= m.size[1] / 2;
}

export function validate(c: Content, maps: MapDef[]): Problem[] {
  const out: Problem[] = [];
  const err = (where: string, msg: string) => out.push({ where, msg });
  const warn = (where: string, msg: string) => out.push({ where, msg, warn: true });
  const pl = (where: string, text: string | undefined) => { const w = text && polishLooksWrong(text); if (w) warn(where, w); };

  // ids must be unique within each kind
  const dup = (kind: string, ids: string[]) => {
    const seen = new Set<string>();
    for (const id of ids) { if (seen.has(id)) err(kind, `duplicate id "${id}"`); seen.add(id); }
  };
  dup('vocab', c.vocab.words.map(w => w.id));
  dup('tests', [...c.tests.values()].map(t => t.id));
  dup('maps', maps.map(m => m.id));

  for (const w of c.vocab.words) {
    if (!c.vocab.topics[w.topic]) err(`word ${w.id}`, `unknown topic "${w.topic}"`);
    pl(`word ${w.id}`, w.pl);
    pl(`word ${w.id} example`, w.ex);
  }

  for (const t of c.tests.values()) {
    const where = `test ${t.id}`;
    for (const w of t.words ?? []) if (!c.words.has(w)) err(where, `unknown word "${w}"`);
    pl(where, t.prompt);
    if (t.type === 'choice') {
      if (t.options.length < 2) err(where, 'a choice test needs at least 2 options');
      if (new Set(t.options).size !== t.options.length) err(where, 'duplicate options');
      t.options.forEach(o => pl(where, o));
    }
    if (t.type === 'order') {
      if (!t.answer.trim().includes(' ')) err(where, 'an order test needs at least 2 words');
      pl(where, t.answer);
      const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\s]/gu, '').split(/\s+/).filter(Boolean).sort().join(' ');
      for (const a of t.also ?? []) {
        pl(where, a);
        if (key(a) !== key(t.answer)) err(where, `"${a}" must use the same words as the answer`);
      }
    }
    if (t.type === 'typed') {
      if (!t.answers.length) err(where, 'a typed test needs answers');
      t.answers.forEach(a => pl(where, a));
      [...(t.use ?? []), ...(t.oneOf ?? [])].forEach(w => pl(where, w));
      if (t.secret ? t.use || t.oneOf : !t.use?.length === !t.oneOf?.length) err(where, t.secret ? 'a secret test shows no words' : 'a typed test shows the words to answer with, in their base form: `use` (all of them) or `oneOf` (one of them)');
      if (t.oneOf?.length === 1) err(where, '`oneOf` needs at least 2 words');
      if (t.use && t.answers.some(a => normalize(a) === normalize(t.use!.join(' ')))) err(where, '`use` is the answer itself; put it among other words with `oneOf`');
    }
  }

  const flag = (where: string, f: string) => { if (!(f in c.flags)) err(where, `unknown flag "${f}" (declare it in quests.yaml)`); };
  const item = (where: string, i: string) => { if (!c.items.has(i)) err(where, `unknown item "${i}"`); };
  const cond = (where: string, k?: Condition) => {
    if (!k) return;
    k.flags?.forEach(f => flag(where, f));
    k.notFlags?.forEach(f => flag(where, f));
    k.items?.forEach(i => item(where, i));
  };
  const effect = (where: string, e: Effect) => {
    if (e.set) flag(where, e.set);
    if (e.unset) flag(where, e.unset);
    if (e.give) item(where, e.give);
    if (e.take) item(where, e.take);
    if (e.wear && !COATS.includes(e.wear)) err(where, `"${e.wear}" is no coat he can wear`);
    e.learn?.forEach(w => { if (!c.words.has(w)) err(where, `unknown word "${w}"`); });
  };

  // who can speak: people on the maps, and bosses that can be talked down
  const npcIds = new Set(maps.flatMap(m => [...(m.npcs ?? []).map(n => n.id), ...(m.enemies ?? []).filter(e => e.boss?.peace).map(e => e.id)]));
  for (const d of c.dialogues.values()) {
    const nodes = d.nodes;
    const ref = (where: string, id?: string) => { if (id && !nodes[id]) err(where, `no node "${id}"`); };
    if (d.speaker !== 'narrator' && !npcIds.has(d.speaker)) warn(`dialogue ${d.id}`, `speaker "${d.speaker}" is on no map yet`);
    if (d.start) ref(`dialogue ${d.id}`, d.start);
    for (const [id, n] of Object.entries(nodes) as [string, DialogueNode][]) {
      const where = `dialogue ${d.id}:${id}`;
      ref(where, n.next); ref(where, n.pass); ref(where, n.fail);
      n.choices?.forEach(ch => { ref(where, ch.next); cond(where, ch.when); pl(where, ch.pl); });
      n.branch?.forEach(b => { ref(where, b.next); cond(where, b.when); });
      n.effects?.forEach(e => effect(where, e));
      if (n.test && !c.tests.has(n.test)) err(where, `unknown test "${n.test}"`);
      if (n.test && (!n.pass || !n.fail)) err(where, 'a test node needs both pass and fail');
      // nobody goes through a whole talk again for one mistake
      const f = n.fail ? nodes[n.fail] : undefined;
      if (f?.end && !f.effects?.length && nodes[n.pass!] && !nodes[n.pass!].end) err(where, `a wrong answer ends the talk at "${n.fail}"; mark that node \`retry: true\` instead of \`end\``);
      if (n.ask && (!n.say || !n.choices?.length)) err(where, '`ask` needs a line and its choices');
      if (n.say && !n.en) err(where, 'a line needs its English translation (en)');
      if (n.script !== 'garbled') pl(where, n.say);
      const exits = !!(n.next || n.choices?.length || n.test || n.branch?.length || n.end || n.retry);
      if (!exits) warn(where, 'node has no way on; mark it `end: true` if the conversation ends here');
    }
    // nodes nobody can reach (the narrator's nodes are entry points of their own)
    if (d.id !== 'narrator') {
      const seen = new Set<string>();
      const stack = [d.start];
      while (stack.length) {
        const id = stack.pop()!;
        if (seen.has(id) || !nodes[id]) continue;
        seen.add(id);
        const n = nodes[id];
        stack.push(...[n.next, n.pass, n.fail].filter((x): x is string => !!x), ...(n.choices ?? []).map(x => x.next), ...(n.branch ?? []).map(x => x.next));
      }
      for (const id of Object.keys(nodes)) if (!seen.has(id)) warn(`dialogue ${d.id}:${id}`, 'unreachable node');
    }
  }

  for (const p of c.puzzles.values()) {
    const where = `puzzle ${p.id}`;
    flag(where, p.flag);
    p.past?.forEach(k => cond(where, k));
    p.reward.forEach(e => effect(where, e));
    if (p.hints.length < 2) err(where, 'needs two hints: a nudge and a clear pointer');
    p.hints.forEach(h => pl(where, h.pl));
    pl(where, p.title); pl(where, p.clue);
    if (p.after && !c.dialogues.get('narrator')?.nodes[p.after]) err(where, `no narrator node "${p.after}"`);
    const spots = maps.flatMap(m => (m.inspect ?? []).filter(i => i.puzzle === p.id)).length;
    if (spots !== 1) err(where, `stands in ${spots} places on the maps, not one`);
  }

  dup('quests', (c.quests ?? []).map(q => q.id));
  for (const q of c.quests ?? []) {
    cond(`quest ${q.id}`, q.open);
    cond(`quest ${q.id}`, q.done);
    pl(`quest ${q.id}`, q.note);
    for (const n of q.notes ?? []) { cond(`quest ${q.id} note`, n.when); pl(`quest ${q.id} note`, n.note); if (n.pl) pl(`quest ${q.id} note`, n.pl); }
  }
  for (const f of c.recovery?.flags ?? []) flag('recovery', f);
  for (const v of [...(c.voices?.family ?? []), ...(c.voices?.hospital ?? []), ...(c.voices?.passers ?? []), ...(c.voices?.dog ?? []), ...(c.voices?.pet?.dog ?? []), ...(c.voices?.pet?.cat ?? [])]) pl('voices', v.pl);

  for (const l of c.voices?.once ?? []) { flag('voices', l.flag); pl('voices', l.pl); pl('voices', l.woman); }

  // everyone one can walk up to with the torch on has something to say about it (a machine doesn't mind, nor does the Voice)
  if (c.voices?.torch) {
    const { people, passers } = c.voices.torch;
    for (const [id, l] of Object.entries(people)) {
      if (!c.dialogues.has(id)) err('voices torch', `unknown dialogue "${id}"`);
      if (![l].flat().length) err('voices torch', `"${id}" has no line`);
      for (const x of [l].flat()) {
        if (!x.en) err('voices torch', `"${id}" has no English`);
        pl('voices torch', x.pl);
      }
    }
    passers.forEach(l => pl('voices torch', l.pl));
    for (const m of maps) for (const n of m.npcs ?? []) if ((n.kind ?? 'person') === 'person' && !people[n.dialogue]) warn(`map ${m.id}`, `npc ${n.id} has nothing to say about the torch (voices.yaml, torch)`);
  }

  if (c.exam) {
    const { steps, early, slip, lost, clarity, mercy, pages, theories } = c.exam;
    for (const t of steps.flatMap(s => s.tests ?? [])) if (!c.tests.has(t)) err('exam', `unknown test "${t}"`);
    for (const l of [...steps.flatMap(s => [...(s.lines ?? []), ...(s.right ?? [])]), ...early, ...slip, ...lost]) { pl('exam', l.pl); cond('exam', l.when); if (!l.en) err('exam', `"${l.pl}" has no English`); }
    for (const t of theories ?? []) { flag('exam theories', t.flag); pl('exam theories', t.pl); }
    if (clarity.length < Math.max(mercy, pages) || slip.length < Math.max(mercy, pages)) err('exam', 'every mistake he survives needs its `clarity` and its `slip` line');
  }

  const narrator = c.dialogues.get('narrator');
  if (c.secret) {
    dup('secret pages', c.secret.pages);
    for (const p of c.secret.pages) {
      item('secret', p);
      if (!narrator?.nodes[p]) err('secret', `page "${p}" has no narrator node of the same id (its text)`);
    }
    if (c.secret.complete && !narrator?.nodes[c.secret.complete]) err('secret', `no narrator node "${c.secret.complete}"`);
    // every page must be findable somewhere: a pickup, a boss drop or a dialogue that gives it
    const given = new Set<string>();
    for (const m of maps) { m.pickups?.forEach(p => p.item && given.add(p.item)); m.enemies?.forEach(e => e.boss?.drop && given.add(e.boss.drop)); }
    for (const d of c.dialogues.values()) for (const n of Object.values(d.nodes)) n.effects?.forEach(e => e.give && given.add(e.give));
    for (const p of c.puzzles.values()) p.reward.forEach(e => e.give && given.add(e.give));
    for (const p of [...c.secret.pages, ...(c.key?.parts ?? []), ...(c.key ? [c.key.item] : [])]) if (!given.has(p)) err('secret', `"${p}" is never given (no pickup, drop or dialogue)`);
  }
  if (c.key) { item('key', c.key.item); c.key.parts.forEach(p => item('key', p)); c.key.known?.forEach(k => cond('key', k)); }
  // names he learns later
  for (const [where, d] of [...[...c.items.values()].map(i => [`item ${i.id}`, i] as const), ...(c.secret ? [['secret', c.secret] as const] : [])])
    for (const n of d.names ?? []) { cond(where, n.when); pl(where, n.pl); if (n.note) pl(where, n.note); if (!n.en) err(where, `"${n.pl}" has no English`); }
  const byId = new Map(maps.map(m => [m.id, m]));
  if (!byId.has(c.startMap)) err('maps', `the start map "${c.startMap}" doesn't exist`);
  for (const m of maps) {
    const where = `map ${m.id}`;
    const inside = (p: [number, number], what: string) => { if (!within(m, p)) err(where, `${what} at [${p}] is outside the map`); };
    inside(m.spawn.at, 'spawn');
    dup(`${where} npcs`, (m.npcs ?? []).map(n => n.id));
    dup(`${where} enemies`, (m.enemies ?? []).map(e => e.id));
    for (const n of m.npcs ?? []) {
      if (!c.dialogues.has(n.dialogue)) err(where, `npc ${n.id}: unknown dialogue "${n.dialogue}"`);
      inside(n.at, `npc ${n.id}`);
      if (n.seat !== undefined) {
        if ((n.kind ?? 'person') !== 'person') err(where, `npc ${n.id}: a ${n.kind} cannot sit`);
        if (!(n.seat >= 0.3 && n.seat <= 0.7)) err(where, `npc ${n.id}: a seat ${n.seat} m high is no seat`);
        // (a stop has a bench inside its shelter)
        if (!m.props.some(p => ['bench', 'stop', 'chair', 'armchair'].includes(p.kind) && Math.hypot(p.at[0] - n.at[0], p.at[1] - n.at[1]) < (p.size?.[0] ?? 1.8) / 2)) err(where, `npc ${n.id} sits at [${n.at}], where there is no bench`);
      }
      cond(`${where} npc ${n.id}`, n.when);
      cond(`${where} npc ${n.id}`, n.calm);
      if (n.leaves) { cond(`${where} npc ${n.id}`, n.leaves.when); n.leaves.path.forEach(p => inside(p, `npc ${n.id} leaving`)); }
      if (n.arrives) { flag(`${where} npc ${n.id}`, n.arrives.flag); n.arrives.path.forEach(p => inside(p, `npc ${n.id} arriving`)); }
      if (n.busy) {
        const can = n.busy === 'lean' || n.busy === 'paint' ? { sit: false, stand: true } : WORK[n.busy];
        if (!can) err(where, `npc ${n.id}: busy with "${n.busy}"?`);
        else if ((n.kind ?? 'person') !== 'person') err(where, `npc ${n.id}: a ${n.kind} is not busy`);
        else if (n.seat ? !can.sit : !can.stand) err(where, `npc ${n.id}: cannot ${n.busy} ${n.seat ? 'sitting down' : 'standing up'}`);
      }
      // (a place without a way out is a scene with a camera of its own: the ward)
      const wall = m.exits?.length && hiddenBy(m, n.at, n.seat ? 1.05 : 1.45);
      if (wall) err(where, `npc ${n.id} stands hidden behind the ${wall.kind} at [${wall.at}]: nobody will find them`);
      if (n.glasses) {
        flag(`${where} npc ${n.id}`, n.glasses.flag);
        if (!m.pickups?.some(p => p.id === n.glasses!.pickup && p.item)) err(where, `npc ${n.id}: no pickup "${n.glasses.pickup}" with an item on this map`);
      }
    }
    for (const e of m.enemies ?? []) {
      if (!c.enemies.has(e.type)) err(where, `enemy ${e.id}: unknown type "${e.type}"`);
      if (e.boss?.flag) flag(`${where} enemy ${e.id}`, e.boss.flag);
      if (e.boss?.drop) item(`${where} enemy ${e.id}`, e.boss.drop);
      if (c.enemies.get(e.type)?.boss) {
        const own = territoryOf(e, m.grounds);
        if (!own) err(where, `boss ${e.id} needs an \`arena\` (or a ground round its post): the place it fights for`);
        else if (!inArea(own, ...e.at, 1)) err(where, `boss ${e.id}: its post is not inside its arena`);
      }
      const peace = e.boss?.peace;
      if (peace) {
        cond(`${where} enemy ${e.id}`, peace.requires);
        flag(`${where} enemy ${e.id}`, peace.restored);
        if (!c.dialogues.has(peace.dialogue)) err(where, `enemy ${e.id}: unknown dialogue "${peace.dialogue}"`);
      }
      inside(e.at, `enemy ${e.id}`);
    }
    for (const cp of m.checkpoints ?? []) {
      inside(cp.at, `checkpoint ${cp.id}`);
      if (cp.seat) inside(cp.seat.at, `checkpoint ${cp.id} seat`);
    }
    if (m.service) {
      const v = m.service;
      [v.ordered, v.served, v.left].forEach(f => flag(`${where} service`, f));
      if (!m.npcs?.some(n => n.id === v.by)) err(where, `service: nobody called "${v.by}" here`);
      if (!m.props.some(p => p.id === v.meal)) err(where, `service: no prop with id "${v.meal}"`);
      if (!m.exits?.some(e => e.id === v.door)) err(where, `service: no exit "${v.door}"`);
      if (!narrator?.nodes[v.eat]) err(where, `service: no narrator node "${v.eat}"`);
      v.path.forEach(p => inside(p, 'service path'));
      if (v.treat) {
        const { ordered, served, meal, chair, line } = v.treat;
        [ordered, served].forEach(f => flag(`${where} service treat`, f));
        if (!m.props.some(p => p.id === meal)) err(where, `service treat: no prop with id "${meal}"`);
        if (!m.props.some(p => p.kind === 'chair' && Math.hypot(p.at[0] - chair[0], p.at[1] - chair[1]) < 0.6)) err(where, `service treat: no chair at [${chair}]`);
        pl(`${where} service treat`, line.pl);
      }
      Object.values(v.lines).forEach(l => pl(`${where} service`, l.pl));
    }
    if (m.timetable && !narrator?.nodes[m.timetable.back]) err(where, `timetable: no narrator node "${m.timetable.back}"`);
    if (m.intro) {
      for (const p of m.intro.prologue) if (!narrator?.nodes[p]) err(where, `intro: no narrator node "${p}"`);
      if (m.intro.comic && m.intro.comic.length !== m.intro.prologue.length) err(where, `intro: ${m.intro.comic.length} comic pages for ${m.intro.prologue.length} prologue lines`);
      if (m.intro.node && !narrator?.nodes[m.intro.node]) err(where, `intro: no narrator node "${m.intro.node}"`);
      if (!m.props.some(p => p.id === m.intro!.prop)) err(where, `intro: no prop with id "${m.intro.prop}"`);
      inside(m.intro.door, 'intro door');
      inside(m.intro.step, 'intro step');
    }
    for (const tr of m.triggers ?? []) {
      inside(tr.at, `trigger ${tr.id}`);
      cond(`${where} trigger ${tr.id}`, tr.when);
      if (tr.kind === 'narrate' && !(tr.node && narrator?.nodes[tr.node])) err(where, `trigger ${tr.id}: no narrator node "${tr.node}"`);
    }
    for (const ex of m.exits ?? []) {
      inside(ex.at, `exit ${ex.id}`);
      const to = byId.get(ex.to);
      if (!to) { err(where, `exit ${ex.id}: no map "${ex.to}"`); continue; }
      if (!within(to, ex.spawn)) err(where, `exit ${ex.id}: arrival [${ex.spawn}] is outside ${ex.to}`);
      cond(`${where} exit ${ex.id}`, ex.requires);
      if (ex.locked && !narrator?.nodes[ex.locked]) err(where, `exit ${ex.id}: no narrator node "${ex.locked}"`);
      // you arrive somewhere: it must not be inside one of that map's exits, or you'd bounce straight back
      for (const back of to.exits ?? []) if (Math.hypot(back.at[0] - ex.spawn[0], back.at[1] - ex.spawn[1]) <= back.radius) err(where, `exit ${ex.id}: arrival is inside ${ex.to}'s exit ${back.id}`);
    }
    if (m.maze) {
      const v = m.maze, at = `${where} maze`;
      for (const n of [v.landed, v.edge, ...Object.values(v.thoughts)]) if (!narrator?.nodes[n]) err(at, `no narrator node "${n}"`);
      flag(at, v.flag);
      const to = byId.get(v.to);
      if (!to) err(at, `no map "${v.to}"`);
      else if (!within(to, v.spawn)) err(at, `arrival [${v.spawn}] is outside ${v.to}`);
    }
    for (const v of m.trams ?? []) {
      const at = `${where} tram ${v.prop}`, prop = m.props.find(p => p.id === v.prop), to = byId.get(v.to);
      if (!prop) err(at, `no prop with id "${v.prop}"`);
      if (v.driver && !m.npcs?.some(n => n.id === v.driver && n.look)) err(at, `nobody called "${v.driver}" here to drive it`);
      inside(v.door, 'tram door');
      cond(at, v.requires);
      if (v.ridden) flag(at, v.ridden);
      if (v.locked && !narrator?.nodes[v.locked]) err(at, `no narrator node "${v.locked}"`);
      let last = prop?.at[0] ?? 0;
      const dir = Math.sign(v.end - last);
      for (const l of v.lines) {
        cond(at, l.when);
        if (!narrator?.nodes[l.node]) err(at, `no narrator node "${l.node}"`);
        if (dir * (l.x - last) < 0 || dir * (v.end - l.x) < 0) err(at, `"${l.node}" at ${l.x} is not on its way, or out of order`);
        last = l.x;
      }
      if (!to) err(at, `no map "${v.to}"`);
      else if (!within(to, v.spawn)) err(at, `arrival [${v.spawn}] is outside ${v.to}`);
    }
    dup(`${where} marches`, (m.marches ?? []).map(d => d.id));
    for (const d of m.marches ?? []) {
      const at = `${where} march ${d.id}`, lane = laneOf(d);
      if ((d.from[0] === d.to[0]) === (d.from[1] === d.to[1])) { err(at, 'marches along x or along z: `from` and `to` differ in exactly one of them'); continue; }
      inside([lane.minX, lane.minZ], `march ${d.id}`); inside([lane.maxX, lane.maxZ], `march ${d.id}`);
      // nobody stands, arrives or picks something up under their boots
      const near = ([x, z]: [number, number], room: number) => x > lane.minX - room && x < lane.maxX + room && z > lane.minZ - room && z < lane.maxZ + room;
      const spots: [string, [number, number]][] = [['the spawn', m.spawn.at], ...(m.npcs ?? []).map(n => [`npc ${n.id}`, n.at] as [string, [number, number]]), ...(m.enemies ?? []).map(e => [`enemy ${e.id}`, e.at] as [string, [number, number]]), ...(m.pickups ?? []).map(p => [`pickup ${p.id}`, p.at] as [string, [number, number]]), ...(m.checkpoints ?? []).map(p => [`checkpoint ${p.id}`, p.at] as [string, [number, number]]), ...(m.inspect ?? []).map(p => [`inspect ${p.puzzle}`, p.at] as [string, [number, number]]), ...(m.trams ?? []).map(p => ['the tram door', p.door] as [string, [number, number]])];
      for (const from of maps) for (const e of [...(from.exits ?? []), ...(from.trams ?? [])]) if (e.to === m.id) spots.push([`the arrival from ${from.id}`, e.spawn]);
      for (const [what, p] of spots) if (near(p, 0.5)) err(at, `${what} at [${p}] is in its way`);
      for (const p of m.props) if (!GROUND.includes(p.kind) && p.at[2] === undefined && near([p.at[0], p.at[1]], 0.1)) err(at, `the ${p.kind} at [${p.at}] is in its way`);
    }
    if (m.turnback) {
      if (!narrator?.nodes[m.turnback.node]) err(where, `turnback: no narrator node "${m.turnback.node}"`);
      inside(m.turnback.to, 'turnback');
      if (inArea(m.turnback, ...m.turnback.to)) err(where, 'turnback: he would walk back to where he turns back');
    }
    for (const i of m.inspect ?? []) {
      inside(i.at, `inspect ${i.puzzle}`);
      if (!c.puzzles.has(i.puzzle)) err(where, `inspect: unknown puzzle "${i.puzzle}"`);
      if (i.powers && !m.props.some(p => p.id === i.powers)) err(where, `inspect ${i.puzzle}: powers "${i.powers}", which isn't a prop here`);
      cond(`${where} inspect ${i.puzzle}`, i.when);
    }
    dup(`${where} pickups`, (m.pickups ?? []).map(p => p.id));
    for (const p of m.pickups ?? []) {
      inside(p.at, `pickup ${p.id}`);
      if (p.item) item(`${where} pickup ${p.id}`, p.item);
      else if (!p.thing?.pl || !p.thing.en) err(where, `pickup ${p.id}: neither an \`item\` nor a \`thing\` to show`);
      cond(`${where} pickup ${p.id}`, p.when);
      p.meet?.forEach(w => { if (!c.words.has(w)) err(where, `pickup ${p.id}: unknown word "${w}"`); });
      if (p.note && !narrator?.nodes[p.note]) err(where, `pickup ${p.id}: no narrator node "${p.note}"`);
    }
    const breakables = m.props.filter(p => p.breakable);
    breakables.forEach(p => { if (!p.id) err(where, `breakable ${p.kind} at [${p.at}] needs an id (to stay broken in the save)`); });
    dup(`${where} breakables`, breakables.flatMap(p => p.id ? [p.id] : []));
    dup(`${where} grounds`, (m.grounds ?? []).map(g => g.id));
    for (const g of m.grounds ?? []) {
      inside(g.at, `ground ${g.id}`);
      cond(`${where} ground ${g.id}`, g.allowed);
      if (g.warn && !narrator?.nodes[g.warn]) err(where, `ground ${g.id}: no narrator node "${g.warn}"`);
    }
    for (const p of m.props) {
      if (p.opens) {
        flag(`${where} ${p.kind} ${p.id ?? ''}`, p.opens);
        if (!p.requires || !p.locked) err(where, `${p.kind} ${p.id ?? ''}: \`opens\` needs \`requires\` and \`locked\``);
      }
      cond(`${where} ${p.kind}${p.id ? ' ' + p.id : ''}`, p.requires);
      cond(`${where} ${p.kind}`, p.shown);
      if (p.locked && !narrator?.nodes[p.locked]) err(where, `${p.kind} ${p.id ?? ''}: no narrator node "${p.locked}"`);
    }
  }
  return out;
}
