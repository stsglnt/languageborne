// Game entry (/play/). Connects (unless playing as a guest), loads the save, builds the world and runs the loop.
import './game.css';
import * as THREE from 'three';
import { audio } from '../audio/audio';
import { loadContent } from '../content';
import { Input } from '../input/input';
import { connect } from '../platform/api';
import { clearLocal, EventQueue, SaveSync } from '../platform/sync';
import { detectQuality, Engine } from '../render/engine';
import { lightAt, setDark } from '../render/darkness';
import { Occlusion } from '../render/occlusion';
import { movePuddles, setPuddles } from '../render/puddles';
import { Rain } from '../render/rain';
import { Reveal } from '../render/reveal';
import { clarityOf, setClarity } from '../systems/aphasia';
import { beenAcross, freshSave, GameState, migrate, type SaveState } from '../systems/state';
import { DialogueBox } from '../ui/dialogue';
import { Hud } from '../ui/hud';
import { PuzzleWindow } from '../ui/puzzle/window';
import { Journal } from '../ui/journal';
import { Settings } from '../ui/settings';
import { AdminTravel } from '../ui/admintravel';
import { startGrain } from '../ui/grain';
import { prologue } from '../ui/prologue';
import { ending } from '../ui/ending';
import { sheet } from '../ui/sheet';
import { kept } from '../ui/words';
import { beeps, flatline } from '../ui/monitor';
import { runExam } from '../systems/exam';
import type { IntroDef, MazeDef, TramDef } from '../world/map';
import { BEAT, type Colossus } from '../world/colossus';
import type { Carriage } from '../world/models';
import { find } from '../world/finds';
import { prefetch, preload } from '../actors/people';
import { settled } from '../platform/files';
import { inArea } from '../world/collision';
import { beside, stopsOf, type Place } from '../world/places';
import { Arrival } from './arrival';
import { Departure } from './departure';
import type { Loading } from './boot';
import { Maze } from './maze';
import { Player } from './player';
import { TramRide } from './tramride';
import { Vigil } from './vigil';
import { Ward } from './ward';
import { World } from './world';
import { tr } from '../systems/lang';

const params = new URLSearchParams(location.search);
const guest = params.has('guest');
/** from how far away (m) a house lets him see who stands behind it */
const FIND = 17;

/** builds the game and shows its first picture; `loading` is the screen that is up meanwhile (boot.ts) */
export async function boot(loading: Loading) {
  // the traveler is built while the save and the fonts are on their way
  const here = preload(['traveler']);
  startGrain(document.getElementById('grain') as HTMLCanvasElement);
  const c = await loadContent();
  const api = guest ? null : await connect();
  const saves = new SaveSync<SaveState>(api);
  const events = new EventQueue(api, c.meta.code, c.vocab.level);
  const start = c.maps.get(c.startMap)!;
  const fresh = () => freshSave(start.id, ...start.spawn.at, start.spawn.facing ?? 0);
  const blank = fresh();
  // the server sleeps when nobody plays. There is no giving up on it: starting from an older copy would overwrite the newer one
  const asleep = api && !params.has('new') ? setTimeout(() => loading.say(tr('Budzę serwer z twoim zapisem. To może potrwać minutę…'), 'Waking the server that keeps your save. This can take a minute…'), 4000) : 0;
  let loaded = params.has('new') ? blank : migrate(await saves.load(), blank);
  clearTimeout(asleep);
  // reloading the page must not start over again
  if (params.has('new')) { params.delete('new'); history.replaceState(null, '', location.pathname + (params.size ? `?${params}` : '')); }
  loading.saved();
  /** nothing saved yet: the game opens with the arrival */
  const newGame = loaded === blank;
  // saves from before a map existed (or after one was renamed) start over at the station, keeping what was learned
  if (!c.maps.has(loaded.map)) loaded = { ...loaded, map: start.id, pos: { x: start.spawn.at[0], z: start.spawn.at[1], facing: start.spawn.facing ?? 0 }, checkpoint: null, echo: null };
  if (loaded.checkpoint && !c.maps.has(loaded.checkpoint.map)) loaded.checkpoint = null;
  const state = new GameState(loaded);
  kept.adopt(loaded.words);
  /** the owner jumped somewhere with the Admin button: from then on neither the save nor the stats hear of anything */
  let testing = false;
  state.onEvent = e => { if (!testing) events.push(e); };
  // an older save that is already past what a puzzle opens is never sent back to it
  for (const p of c.puzzles.values()) if (!state.has(p.flag) && p.past?.some(k => state.check(k))) state.set(p.flag);
  // (nor to the tram that now runs to where it already is)
  if (!state.has('srodmiescie.tram-runs') && beenAcross(state.s)) state.set('srodmiescie.tram-runs');
  // (and whoever drives it has long left the milk bar)
  if (state.has('srodmiescie.tram-runs')) { state.set('srodmiescie.bogdan-walks'); state.set('srodmiescie.bogdan-at-tram'); }
  // whoever woke up before there was an exam by the bed has been through the ending: nobody examines them again
  if (state.has('palac.awake') || (state.has('palac.glos-restored') && state.marked('taken', 'epilogue'))) { state.set('palac.awake'); state.set('palac.exam-passed'); }
  // how clear the world's words are follows the story (signs are drawn at it when a map is built)
  // (by the bed he hears people as they are: there only the exam breaks their words)
  let inWard = state.s.map === 'szpital';
  const updateClarity = () => setClarity(inWard ? 1 : clarityOf(f => state.has(f), c.recovery));
  updateClarity();

  // signs are drawn into canvases: their font must be ready first
  // a new game opens with the comic: its first page is part of the wait (but not for ever)
  const first = newGame ? start.intro?.comic?.[0] : undefined;
  const cover = first ? Object.assign(new Image(), { src: first }) : null;
  const page = cover && Promise.race([cover.decode().catch(() => {}), new Promise(r => setTimeout(r, 8000))]);
  await loading.fonts;

  // the people of the first map: the game waits only for the traveler
  const peopleOf = (id: string) => [...new Set([...(c.maps.get(id)?.npcs ?? []).map(n => n.look), ...(c.maps.get(id)?.enemies ?? []).map(e => e.boss?.peace?.human), c.maps.get(id)?.maze?.boy].flatMap(l => (l ? [l.model] : [])))];
  await here;
  // everyone else waits until the first picture has all it needs, so they don't slow it down
  void (page ?? Promise.resolve()).then(() => preload(peopleOf(loaded.map)));

  const engine = new Engine(document.getElementById('stage')!, detectQuality());
  const reveal = new Reveal(engine);
  const occlusion = new Occlusion();
  const hudEl = document.getElementById('hud')!;
  const hud = new Hud(hudEl);
  const dialogue = new DialogueBox(hudEl, c);
  const puzzle = new PuzzleWindow(hudEl, c);
  const journal = new Journal(hudEl, c);
  state.onNotice = (pl, en) => hud.notice(pl, en);
  const fade = document.createElement('div');
  fade.className = 'fade';
  document.body.append(fade);

  const player = new Player(null!);
  engine.scene.add(player.model.root, player.model.fx);
  const rain = new Rain(engine.quality === 'low' ? 1400 : 4200, engine.quality === 'low' ? 30 : 70);
  engine.scene.add(rain.object);

  // saving: what changed is written at once locally and a few seconds later to the server
  let world!: World;
  const snapshot = (): SaveState => ({ ...state.s, map: world.id, pos: { x: player.pos.x, z: player.pos.z, facing: player.facing }, words: kept.list });
  /** a new game was asked for: nothing of this one may be written any more */
  let leaving = false;
  const save = () => { if (!leaving && !testing) saves.save(snapshot()); };
  let dirty = false, saveTimer = 0, traveling = false, cinematic = false;
  const dress = () => { player.model.black = state.coat === 'czarny-plaszcz'; };
  dress();
  state.onChange = () => { dirty = true; updateClarity(); dress(); };
  journal.onCoat = coat => { state.wear(coat); audio.play('page'); save(); };
  // (in a moving train it waits, like every other save)
  kept.onChange = () => { if (arrival || departure || tram || ward) dirty = true; else save(); };
  const fired = new Set<string>();

  /** waits until the engine has found how sharp a picture this device can draw quickly (or `cap` ms have gone by) */
  const smooth = (cap: number) => new Promise<void>(done => {
    const from = performance.now();
    const next = () => { if (engine.steady || performance.now() - from > cap) done(); else requestAnimationFrame(next); };
    requestAnimationFrame(next);
  });

  /** the props that make the district a model of itself, seen from far above */
  const MODEL = ['slab', 'floor', 'spire', 'wall', 'doors', 'pillar', 'lamp', 'tram', 'tracks', 'stop', 'kiosk', 'bench', 'block'];
  let maze: Maze | null = null;

  const enter = (id: string, x?: number, z?: number, facing?: number) => {
    maze?.leave();
    maze = null;
    world?.dispose();
    const def = c.maps.get(id) ?? start;
    engine.setEnv(def.env);
    // he only smokes under the open sky
    player.model.maySmoke = def.env?.sky !== 'none';
    setDark(def.dark);
    rain.object.visible = !!def.env?.rain;
    setPuddles(def.env?.puddles, def.env?.rain);
    audio.setRain(!!def.env?.rain);
    audio.setFan(0, 1);
    const [cx, cz] = def.center ?? [0, 0];
    rain.setArea(cx - def.size[0] / 2, cx + def.size[0] / 2, cz - def.size[1] / 2, cz + def.size[1] / 2);
    world = new World(def, engine, occlusion, c, state, player, { dialogue, hud, puzzle, reveal });
    world.onSave = save;
    world.onRide = k => void ride(k);
    world.onTram = ride => void tramRide(ride);
    world.onTravel = (to, tx, tz, tf) => void travel(to, tx, tz, tf);
    player.collision = world.map.collision;
    engine.rig.blocked = (x1, z1, x2, z2) => world.inTheWay(x1, z1, x2, z2);
    player.place(x ?? def.spawn.at[0], z ?? def.spawn.at[1], facing ?? def.spawn.facing ?? 0);
    // saved where he no longer goes
    if (def.turnback && inArea(def.turnback, player.pos.x, player.pos.z)) player.place(...def.turnback.to, Math.PI / 2);
    if (def.maze) {
      const m = def.maze, think = (node?: string) => { const n = node && c.dialogues.get('narrator')?.nodes[node]; if (n) hud.thought(n.say ?? '', n.en ?? ''); };
      maze = new Maze(engine, player, world.map.root, world.map.collision, m, (c.maps.get(m.to)?.props ?? []).filter(p => MODEL.includes(p.kind)), {
        turn: n => think(m.thoughts[n]),
        call: () => { if (m.call) hud.voice(m.call.from, m.call.pl, m.call.en, true); },
        edge: () => void leap(m),
      });
    }
    engine.rig.focus.copy(player.pos);
    fired.clear();
    state.s.map = def.id;
    if (!testing) events.push({ kind: 'region', id: def.id });
  };
  const putBy = (place: Place) => {
    player.place(...beside(place, world.map.collision, world.map.def.exits));
    engine.rig.focus.copy(player.pos);
  };
  const travel = async (to: string, x: number, z: number, facing: number, place?: Place) => {
    if (traveling) return;
    traveling = true;
    // nothing reaches him here any more: struck down on the way out, he would wake up at this map's beginning on the next one
    world.busy = true;
    player.walkTo(null);
    audio.play('travel');
    fade.classList.add('on');
    // the next district's people are fetched while the screen goes dark; a slow connection isn't waited for much longer
    const people = preload(peopleOf(to));
    await new Promise(r => setTimeout(r, 650));
    fade.classList.add('wait');
    await Promise.race([people, new Promise(r => setTimeout(r, 5000))]);
    enter(to, x, z, facing);
    if (place) putBy(place);
    save();
    // it stays dark until everything is there and runs smoothly; nobody does anything meanwhile
    world.busy = true;
    await settled(20000);
    await engine.warm();
    engine.steady = false;
    await smooth(3000);
    world.busy = false;
    fade.classList.remove('wait');
    fade.classList.remove('on');
    traveling = false;
  };
  enter(state.s.map, state.s.pos.x, state.s.pos.z, state.s.pos.facing);

  const input = new Input(engine.renderer.domElement, hudEl);
  const settings = new Settings(hudEl, input.touch);
  settings.onOpen = () => audio.play('page');
  settings.onMute = () => audio.toggleMute();
  settings.onVolume = (kind, v) => audio.setVolume(kind, v);
  settings.onJournal = () => { audio.play('page'); journal.show(snapshot()); };
  // like "Nowa gra" on the start screen: this browser's copy goes, and the page opens from the comic again
  settings.onNew = () => {
    leaving = true;
    clearLocal();
    const q = new URLSearchParams(location.search);
    q.set('new', '1');
    location.href = `${location.pathname}?${q}`;
  };
  settings.setVolumes(audio.volume);
  settings.setSound(!audio.muted);
  audio.onMute = m => settings.setSound(!m);
  let admin: AdminTravel | null = null;
  const addAdmin = () => {
    admin = new AdminTravel(hudEl, stopsOf(c.maps, c.startMap, id => c.puzzles.get(id)?.title ?? id));
    admin.onOpen = () => audio.play('page');
    // the page opens again from the save as it was before the first jump
    admin.onEnd = () => location.reload();
    admin.onGo = async (map, place) => {
      admin!.close();
      if (world.busy || world.dead || traveling || cinematic) return;
      if (!testing) { save(); testing = true; admin!.testing(); }
      if (engine.rig.thirdPerson) engine.rig.exitThirdPerson();
      // on this map already: no need to build it again (its name does that)
      if (place && world.id === map) { putBy(place); return; }
      const { at, facing } = c.maps.get(map)!.spawn;
      await travel(map, ...at, facing ?? 0, place);
      // there is nothing to walk about in by the bed: the exam begins
      if (map === 'szpital') await bedside();
    };
  };
  if (import.meta.env.DEV) addAdmin();
  else void api?.me().then(me => { if (me?.is_owner) addAdmin(); });
  addEventListener('keydown', e => {
    if (e.code === 'KeyM' && !(e.target instanceof HTMLInputElement && e.target.type !== 'range')) audio.toggleMute();
    // Escape always closes the settings, also when a talk or a scene began behind them
    if (e.code === 'Escape' && settings.open) { settings.close(); return; }
    if (e.code === 'Escape' && admin?.open) { admin.close(); return; }
    if (dialogue.open || puzzle.isOpen || cinematic || admin?.open) return;
    if (e.code === 'Tab' && !settings.open) { e.preventDefault(); audio.play('page'); journal.toggle(snapshot()); }
    if (e.code === 'Escape') { if (journal.open) journal.close(); else settings.toggle(); }
  });

  // a key light that follows the traveler, so he reads against the dark street
  const key = new THREE.PointLight(0xffd8b4, 5.5, 6, 1.6);
  engine.scene.add(key);
  // a ring on the ground where you clicked
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 24), new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0, depthWrite: false }));
  marker.rotation.x = -Math.PI / 2;
  engine.scene.add(marker);

  const ray = new THREE.Raycaster();
  const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const toGround = (p: { x: number; y: number }): THREE.Vector3 | null => {
    ray.setFromCamera(new THREE.Vector2((p.x / innerWidth) * 2 - 1, -(p.y / innerHeight) * 2 + 1), engine.rig.active);
    return ray.ray.intersectPlane(ground, new THREE.Vector3());
  };

  hud.onAction = k => { if (input.enabled) world.doAction(k); };
  let shotTimer = 0, stepT = 0;
  /** the comic or the typed lines cover everything */
  let reading = false;
  let arrival: Arrival | null = null;
  let departure: Departure | null = null;
  let vigil: Vigil | null = null;
  let tram: TramRide | null = null;
  let ward: Ward | null = null;
  const clock = new THREE.Clock();
  let t = 0;

  const frame = () => {
    const dt = Math.min(clock.getDelta(), 1 / 20);
    t += dt;
    const blocked = world.busy || world.dead || journal.open || settings.open || !!admin?.open || traveling || cinematic;
    input.enabled = !blocked;
    hudEl.classList.toggle('ui-open', blocked);
    // he stands still while he reads: a walk to where he clicked must not go on behind the notebook
    if ((journal.open || settings.open || admin?.open) && !cinematic) player.walkTo(null);
    const intents = input.poll();
    const basis = engine.rig.groundBasis();
    const move = maze ? maze.steer(intents.stick) : basis.up.clone().multiplyScalar(intents.stick.y).addScaledVector(basis.right, intents.stick.x);

    if (!blocked) {
      if (intents.walkTo && !engine.rig.thirdPerson) {
        const p = toGround(intents.walkTo);
        if (p) { player.walkTo(p); marker.position.set(p.x, 0.03, p.z); (marker.material as THREE.MeshBasicMaterial).opacity = 0.9; }
      }
      if (intents.torch) player.switchTorch();
      if (intents.attack) player.attack(intents.attackAt ? toGround(intents.attackAt) ?? undefined : undefined);
      if (intents.next) world.nextAction();
      if (intents.interact) void world.interact();
      if (intents.camera) engine.rig.thirdPerson ? engine.rig.exitThirdPerson() : engine.rig.enterThirdPerson();
    }
    input.consume();

    // camera moments
    for (const tr of world.map.def.triggers ?? []) {
      if (tr.kind !== 'camera' || (tr.when && !state.check(tr.when))) continue;
      if ((tr.once ?? true) && fired.has(tr.id)) continue;
      if (Math.hypot(player.pos.x - tr.at[0], player.pos.z - tr.at[1]) > tr.radius) continue;
      fired.add(tr.id);
      engine.rig.enterThirdPerson({ lookAt: tr.lookAt ? new THREE.Vector3(...tr.lookAt) : undefined });
      shotTimer = tr.hold ?? 4;
    }
    if (shotTimer > 0 && (shotTimer -= dt) <= 0) engine.rig.exitThirdPerson();

    if (!world.dead) player.update(dt, blocked ? new THREE.Vector3() : move, intents.run);
    departure?.update(dt);
    arrival?.update(dt);
    vigil?.update(dt);
    tram?.update(dt);
    ward?.update(dt);
    maze?.update(dt);
    // footsteps on the wet street, quicker the faster he walks
    if (player.model.pose === 'walk' && player.speed > 0.4 && player.model.root.visible) {
      stepT -= dt * player.speed;
      if (stepT <= 0) { stepT = player.speed > 2.6 ? 1.25 : 0.78; audio.play('step'); }
    } else stepT = 0.3;
    audio.duck(dialogue.open || journal.open || puzzle.isOpen);
    world.paused = journal.open || settings.open || !!admin?.open;
    world.update(dt, t);
    // (in the dark it fades with every other lamp: see render/darkness)
    key.position.set(player.pos.x + 1.2, 2.6, player.pos.z + 1.4);
    engine.rig.update(dt, player.pos, player.facing, player.seated);
    const mm = marker.material as THREE.MeshBasicMaterial;
    mm.opacity = Math.max(0, mm.opacity - dt * 1.2);

    // the Voice is silent, talked down or beaten: the roof gives way to the hospital bed
    if (!cinematic && !traveling && !world.busy && !world.dead && world.id === 'palac' && !state.has('palac.exam-passed')
      && (state.has('palac.exam-open') || state.has('palac.glos-restored'))) void wake();

    hud.update(dt, state.hp, state.stamina, state.s.slowa);
    const dark = !blocked && !player.model.torch.on && lightAt(player.pos.x, player.pos.z) < 0.5;
    hud.setPrompt(dialogue.open || blocked ? null : world.prompt(), input.touch, dark ? `F · ${tr('latarka')}` : null);

    // keep the tilt-shift's sharp band on the player
    const sp = player.pos.clone().setY(1).project(engine.rig.active);
    engine.focusY = vigil?.focusY ?? (ward ? 0.52 : null) ?? THREE.MathUtils.clamp((sp.y + 1) / 2, 0.15, 0.85);

    occlusion.update(dt, player.pos, engine.rig.active, engine.rig.thirdPerson ? [] : world.peopleNear(FIND));
    movePuddles(t);
    rain.update(t, engine.rig.focus);
    // a puzzle covers the whole screen: the picture behind it stays as it was, and the device is left to the puzzle
    // (and so does the opening comic)
    if (!puzzle.isOpen && !reading) engine.render(dt, t);

    // save changes at most once a second, and your position every 10 s
    saveTimer += dt;
    // (not from inside a moving train: he would wake up in the tunnel)
    if (!arrival && !departure && !tram && !ward && ((dirty && saveTimer > 1) || saveTimer > 10)) { dirty = false; saveTimer = 0; save(); }
  };
  await page;
  // the first picture is drawn under the loading screen (every shader is compiled there), then the screen goes
  // a saved game starts only when everybody and everything is there and it runs smoothly; a new one has the comic to read meanwhile
  if (!newGame) { await settled(60000, k => loading.world(k)); world.busy = true; }
  await engine.warm();
  frame();
  engine.renderer.setAnimationLoop(frame);
  if (!newGame) { await smooth(6000); world.busy = false; }
  else void settled(60000).then(() => engine.warm());
  requestAnimationFrame(() => requestAnimationFrame(() => { loading.shown(); cover?.remove(); }));
  // sound comes last, after the world is up: nothing is fetched before this
  audio.attach();
  save();
  if (newGame && world.map.def.intro) void arrive(world.map.def.intro);
  // the page was closed at the bedside: he is still lying there (or has woken up since)
  else if (world.id === 'szpital') { if (state.has('palac.exam-passed')) void home(); else void bedside(); }

  /** plays a scene to its end, with a button (or Escape) to skip it */
  async function skippable(scene: { over: Promise<void>; skip: () => void }, where = '') {
    const skip = document.createElement('button');
    skip.className = `skip ${where}`.trim();
    skip.innerHTML = `${tr('pomiń')} <small lang="en">skip</small>`;
    skip.onclick = () => scene.skip();
    const onKey = (e: KeyboardEvent) => { if (e.code === 'Escape') { e.stopPropagation(); scene.skip(); } };
    addEventListener('keydown', onKey, true);
    document.body.append(skip);
    await scene.over;
    removeEventListener('keydown', onKey, true);
    skip.remove();
  }

  /** the arrival: the comic (or a few typed lines over black), then the last train pulls in and you step out of it */
  async function arrive(intro: IntroDef) {
    const train = world.map.named.get(intro.prop), car = train?.userData.carriage as Carriage | undefined;
    cinematic = true;
    world.busy = true;
    hud.setVisible(false);
    const narrator = c.dialogues.get('narrator')!;
    const opening = intro.prologue.map(id => ({ pl: narrator.nodes[id]?.say ?? '', en: narrator.nodes[id]?.en ?? '' }));
    const read = intro.comic?.length ? sheet(document.body, opening.map((l, k) => ({ ...l, image: intro.comic![k] }))) : prologue(document.body, opening);
    reading = true;
    void read.then(() => { reading = false; });
    const here = car && await Promise.all([Promise.race([car.ready, read.then(() => new Promise<boolean>(r => setTimeout(() => r(false), 6000)))]), read]).then(r => r[0]);
    await read;
    if (train && car && here) {
      arrival = new Arrival(engine, player, train, car, intro, train.position.x - 13.5, world.trains);
      await skippable(arrival);
      arrival = null;
    } else {
      // no carriage (a file that would not come): he is simply there
      player.place(intro.door[0], intro.door[1], 0);
      player.walkTo(new THREE.Vector3(intro.step[0], 0, intro.step[1]));
      await new Promise(r => setTimeout(r, 1300));
    }
    hud.setVisible(true);
    world.busy = false;
    cinematic = false;
    if (intro.node) { world.busy = true; await world.narrate(intro.node); world.busy = false; }
    save();
  }

  /** he takes the train: it leaves, there is the tunnel, and it comes in at this same station again */
  async function ride(k: number) {
    const { intro, timetable } = world.map.def, trains = world.trains, train = timetable && world.map.named.get(timetable.prop);
    if (!intro || !trains || !train || cinematic || traveling) return;
    const car = train.userData.carriage as Carriage;
    cinematic = true;
    world.busy = true;
    player.walkTo(null);
    if (engine.rig.thirdPerson) engine.rig.exitThirdPerson();
    hud.setVisible(false);
    departure = new Departure(engine, player, trains, car, k, train.position.z);
    await skippable(departure);
    fade.classList.add('on');
    await new Promise(r => setTimeout(r, 650));
    const { skipped } = departure;
    departure.end();
    departure = null;
    arrival = new Arrival(engine, player, train, car, intro, trains.mouth, trains);
    if (skipped) arrival.skip();
    fade.classList.remove('on');
    await skippable(arrival);
    arrival = null;
    hud.setVisible(true);
    await world.narrate(timetable.back);
    world.busy = false;
    cinematic = false;
    save();
  }

  /** the library's corridor has ended: what he thinks there, the jump, and the square he saw below him */
  async function leap(def: MazeDef) {
    const from = maze;
    if (!from || cinematic || traveling) return;
    cinematic = true;
    world.busy = true;
    hud.setVisible(false);
    hud.hushThought();
    await new Promise(r => setTimeout(r, 1600));
    await world.narrate(def.edge);
    from.leap();
    await from.over;
    state.set(def.flag);
    const white = from.leave();
    await travel(def.to, ...def.spawn, def.facing ?? 0);
    world.busy = true;
    // it was white, and it is the square
    white?.classList.remove('on');
    await new Promise(r => setTimeout(r, 1500));
    white?.remove();
    hud.setVisible(true);
    await world.narrate(def.landed);
    world.busy = false;
    cinematic = false;
    save();
  }

  /** a tram to another map: Pan Bogdan's over the bridge, or the depot's to the Old Town */
  async function tramRide(ride: TramDef) {
    const { def } = world.map, prop = def.props.find(p => p.id === ride.prop), parked = world.map.named.get(ride.prop);
    const driver = world.npcs.find(n => n.def.id === ride.driver);
    if (!prop || !parked || (ride.driver && !driver) || cinematic || traveling) return;
    cinematic = true;
    world.busy = true;
    // to the door, and it goes dark
    player.walkTo(new THREE.Vector3(ride.door[0], 0, ride.door[1]));
    fade.classList.add('on');
    await new Promise(r => setTimeout(r, 750));
    player.walkTo(null);
    if (engine.rig.thirdPerson) engine.rig.exitThirdPerson();
    engine.rig.blend = 0;
    hud.setVisible(false);
    world.clearStreet();
    if (driver) driver.rig.root.visible = false;
    tram = new TramRide(engine, player, world.map.root, prop, parked, driver?.def.look ?? null, { ...ride, lines: ride.lines.filter(l => state.check(l.when)) }, node => world.narrate(node));
    await engine.warm();
    fade.classList.remove('on');
    await skippable(tram, 'high');
    if (tram.skipped) dialogue.hurry(true);
    fade.classList.add('on');
    await new Promise(r => setTimeout(r, 650));
    dialogue.hurry(false);
    if (ride.ridden) state.set(ride.ridden);
    tram.leave();
    tram = null;
    await travel(ride.to, ...ride.spawn, ride.facing ?? 0);
    hud.setVisible(true);
    cinematic = false;
    save();
  }

  const lines = (ids: string[]) => {
    const narrator = c.dialogues.get('narrator')!;
    return ids.filter(id => narrator.nodes[id]).map(id => ({ pl: narrator.nodes[id].say ?? '', en: narrator.nodes[id].en ?? '' }));
  };
  const nodesFrom = (prefix: string) => [...(c.dialogues.get('narrator')?.nodes ? Object.keys(c.dialogues.get('narrator')!.nodes) : [])].filter(id => id.startsWith(prefix)).sort((a, b) => Number(a.slice(prefix.length)) - Number(b.slice(prefix.length)));

  /** from the roof to the hospital bed: the giant turns out to be the monitor (once), then white, then the room */
  async function wake() {
    const giant = world.map.named.get('olbrzym')?.userData.colossus as Colossus | undefined;
    cinematic = true;
    world.busy = true;
    player.walkTo(null);
    audio.hush(true);
    hud.setVisible(false);
    const people = preload(peopleOf('szpital'));
    if (giant && !state.marked('taken', 'giant')) {
      state.mark('taken', 'giant');
      vigil = new Vigil(engine, player, giant, true);
      await skippable(vigil);
    }
    beeps(6, BEAT);
    // the room is set up behind the white
    const white = document.createElement('div');
    white.className = 'whiteout on';
    white.style.transition = 'none';
    document.body.append(white);
    const read = prologue(document.body, lines(nodesFrom('budzenie-')), { white: true });
    vigil?.leave();
    vigil = null;
    enter('szpital');
    ward = new Ward(engine);
    await Promise.all([read, Promise.race([people.then(() => settled(20000)), new Promise(r => setTimeout(r, 20000))]).then(() => engine.warm())]);
    white.style.transition = '';
    white.classList.remove('on');
    setTimeout(() => white.remove(), 1600);
    save();
    await bedside();
  }

  /** the exam, again and again until he is awake or goes back to the city */
  async function bedside() {
    const exam = c.exam!, whole = (c.secret?.pages ?? []).every(p => state.count(p) > 0), mercy = whole ? exam.pages : exam.mercy;
    const names: Record<string, string> = { lekarka: tr('Doktor Lis'), tata: tr('Tata'), kuba: 'Kuba' };
    inWard = true;
    updateClarity();
    cinematic = true;
    world.busy = true;
    audio.hush(true);
    hud.setVisible(false);
    player.model.root.visible = player.model.fx.visible = false;
    for (let attempt = 0; ; attempt++) {
      ward ??= new Ward(engine);
      const room = ward;
      const awake = await runExam(exam, dialogue, state, c, {
        mercy, attempt, names: id => names[id] ?? id,
        speaks: by => {
          for (const n of world.npcs) n.rig.talk?.(by === n.def.id, n.def.seat ? -0.2 : 0);
          if (by === 'lekarka') room.look(-0.45);
          else if (by === 'tata') room.look(1.05);
        },
        slipped: n => room.slip(n / (mercy + 1)),
      });
      if (awake) { state.set('palac.exam-passed'); break; }
      // lost: the dark, a flat tone, and somebody far away calling the name he could not find
      flatline(3);
      fade.classList.add('on');
      await new Promise(r => setTimeout(r, 900));
      ward.leave();
      ward = null;
      await prologue(document.body, exam.lost);
      const way = await Ward.ask();
      if (way === 'city') { await leaveBed('plac-defilad'); return; }
      ward = new Ward(engine);
      await new Promise(r => setTimeout(r, 300));
      fade.classList.remove('on');
    }
    ward?.slip(0);
    await new Promise(r => setTimeout(r, 900));
    await prologue(document.body, lines(nodesFrom('epilogue-')), { white: true });
    // nobody stands over the city any more
    state.set('palac.awake');
    await ending(document.body, c, state);
    await leaveBed('palac');
  }

  /** back into the city he made up: to the lift's door on the square, or (awake) to the roof */
  async function leaveBed(to: string) {
    fade.classList.add('on');
    await new Promise(r => setTimeout(r, 650));
    inWard = false;
    updateClarity();
    ward?.leave();
    ward = null;
    player.model.root.visible = player.model.fx.visible = true;
    const lift = c.maps.get('palac')!.exits!.find(e => e.to === 'plac-defilad')!, roof = c.maps.get('palac')!.spawn;
    if (to === 'palac') await travel(to, ...roof.at, roof.facing ?? 0); else await travel(to, ...lift.spawn, lift.facing ?? 0);
    hud.setVisible(true);
    audio.hush(false);
    world.busy = false;
    cinematic = false;
    save();
  }

  async function home() { cinematic = true; world.busy = true; state.set('palac.awake'); await leaveBed('palac'); }

  // for screenshots and debugging in the browser console
  (window as unknown as { __lb: unknown }).__lb = { engine, player, state, dialogue, hud, reveal, find, travel, audio, get arrival() { return arrival; }, get departure() { return departure; }, get vigil() { return vigil; }, get tram() { return tram; }, get maze() { return maze; }, get ward() { return ward; }, get world() { return world; } };
  // once things are quiet, the people of the districts next door are fetched ahead
  setTimeout(() => prefetch([...new Set([...(world.map.def.exits ?? []), ...(world.map.def.trams ?? []), ...(world.map.def.maze ? [world.map.def.maze] : [])].flatMap(e => peopleOf(e.to)))]), 12000);
}

