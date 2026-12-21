// Game entry (/play/). Connects (unless playing as a guest), loads the save, builds the world and runs the loop.
import '../ui/theme.css';
import './game.css';
import * as THREE from 'three';
import diorama from '../../content/maps/test-diorama.yaml';
import { content } from '../content';
import { Input } from '../input/input';
import { connect } from '../platform/api';
import { EventQueue, SaveSync } from '../platform/sync';
import { detectQuality, Engine } from '../render/engine';
import { Occlusion } from '../render/occlusion';
import { Rain } from '../render/rain';
import { freshSave, GameState, migrate, type SaveState } from '../systems/state';
import { DialogueBox } from '../ui/dialogue';
import { Hud } from '../ui/hud';
import { Journal } from '../ui/journal';
import type { MapDef } from '../world/map';
import { Player } from './player';
import { World } from './world';

const params = new URLSearchParams(location.search);
const guest = params.has('guest');

async function boot() {
  const c = content();
  const mapDef = diorama as MapDef;
  const api = guest ? null : await connect();
  const saves = new SaveSync<SaveState>(api);
  const events = new EventQueue(api, c.meta.code, c.vocab.level);
  const fresh = freshSave(mapDef.id, ...mapDef.spawn.at, mapDef.spawn.facing ?? 0);
  const state = new GameState(params.has('new') ? fresh : migrate(await saves.load(), fresh));
  state.onEvent = e => events.push(e);
  events.push({ kind: 'region', id: state.s.map });

  // signs are drawn into canvases: their font must be ready first
  await Promise.all([document.fonts.load("600 64px 'Oswald'"), document.fonts.load("500 26px 'Space Grotesk'"), document.fonts.load("500 30px 'Cormorant Garamond'")]).catch(() => {});

  const engine = new Engine(document.getElementById('stage')!, detectQuality());
  const occlusion = new Occlusion();
  const hudEl = document.getElementById('hud')!;
  const hud = new Hud(hudEl);
  const dialogue = new DialogueBox(hudEl, c);
  const journal = new Journal(hudEl, c);
  state.onNotice = (pl, en) => hud.notice(pl, en);

  const player = new Player(null!);
  const world = new World(mapDef, engine, occlusion, c, state, player, { dialogue, hud });
  player.collision = world.map.collision;
  engine.scene.add(player.model.root);
  const { pos } = state.s;
  player.place(pos.x, pos.z, pos.facing);
  engine.rig.focus.copy(player.pos);

  const rain = new Rain(engine.quality === 'low' ? 1400 : 4200, engine.quality === 'low' ? 30 : 70);
  engine.scene.add(rain.object);
  const [mw, md] = mapDef.size;
  rain.setArea(-mw / 2, mw / 2, -md / 2, md / 2);

  // saving: what changed is written at once locally and a few seconds later to the server
  const snapshot = (): SaveState => ({ ...state.s, map: world.id, pos: { x: player.pos.x, z: player.pos.z, facing: player.facing } });
  const save = () => saves.save(snapshot());
  let dirty = false, saveTimer = 0;
  world.onSave = save;
  state.onChange = () => { dirty = true; };

  const input = new Input(engine.renderer.domElement, hudEl);
  if (!input.touch) {
    const help = document.createElement('div');
    help.className = 'help';
    help.innerHTML = '<b>WASD</b> / klik — idź · <b>Spacja</b> — unik · <b>J</b> / PPM — atak · <b>E</b> — mów · <b>Tab</b> — dziennik';
    hudEl.append(help);
    setTimeout(() => help.classList.add('fade'), 12000);
  }
  hud.onJournal = () => journal.toggle(snapshot());
  addEventListener('keydown', e => {
    if (dialogue.open) return;
    if (e.code === 'Tab') { e.preventDefault(); journal.toggle(snapshot()); }
    if (e.code === 'Escape') journal.close();
  });

  // a key light that follows the traveler, so he reads against the dark street
  const key = new THREE.PointLight(0xffd0a0, 14, 6, 1.6);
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

  const fired = new Set<string>();
  let shotTimer = 0;
  const clock = new THREE.Clock();
  let t = 0;

  const frame = () => {
    const dt = Math.min(clock.getDelta(), 1 / 20);
    t += dt;
    const blocked = world.busy || world.dead || journal.open;
    input.enabled = !blocked;
    hudEl.classList.toggle('ui-open', blocked);
    const intents = input.poll();
    const basis = engine.rig.groundBasis();
    const move = basis.up.clone().multiplyScalar(intents.stick.y).addScaledVector(basis.right, intents.stick.x);

    if (!blocked) {
      if (intents.walkTo && !engine.rig.thirdPerson) {
        const p = toGround(intents.walkTo);
        if (p) { player.walkTo(p); marker.position.set(p.x, 0.03, p.z); (marker.material as THREE.MeshBasicMaterial).opacity = 0.9; }
      }
      if (intents.dodge) player.dodge(move);
      if (intents.attack) player.attack(intents.attackAt ? toGround(intents.attackAt) ?? undefined : undefined);
      if (intents.interact) void world.interact();
      if (intents.camera) engine.rig.thirdPerson ? engine.rig.exitThirdPerson() : engine.rig.enterThirdPerson();
    }
    input.consume();

    // camera moments
    for (const tr of mapDef.triggers ?? []) {
      if ((tr.once ?? true) && fired.has(tr.id)) continue;
      if (Math.hypot(player.pos.x - tr.at[0], player.pos.z - tr.at[1]) > tr.radius) continue;
      fired.add(tr.id);
      engine.rig.enterThirdPerson({ lookAt: tr.lookAt ? new THREE.Vector3(...tr.lookAt) : undefined });
      shotTimer = tr.hold ?? 4;
    }
    if (shotTimer > 0 && (shotTimer -= dt) <= 0) engine.rig.exitThirdPerson();

    if (!world.dead) player.update(dt, blocked ? new THREE.Vector3() : move);
    world.update(dt, t);
    key.position.set(player.pos.x + 1.2, 2.6, player.pos.z + 1.4);
    engine.rig.update(dt, player.pos, player.facing);
    const mm = marker.material as THREE.MeshBasicMaterial;
    mm.opacity = Math.max(0, mm.opacity - dt * 1.2);

    hud.update(dt, state.hp, state.stamina, state.s.slowa);
    hud.setPrompt(input.touch || dialogue.open ? null : world.promptText());

    // keep the tilt-shift's sharp band on the player
    const sp = player.pos.clone().setY(1).project(engine.rig.active);
    engine.focusY = THREE.MathUtils.clamp((sp.y + 1) / 2, 0.15, 0.85);

    occlusion.update(dt, player.pos, engine.rig.active);
    rain.update(t, engine.rig.focus);
    engine.render(dt, t);

    // save changes at most once a second, and your position every 10 s
    saveTimer += dt;
    if ((dirty && saveTimer > 1) || saveTimer > 10) { dirty = false; saveTimer = 0; save(); }
  };
  engine.renderer.setAnimationLoop(frame);
  document.getElementById('boot')!.remove();
  save();

  // for screenshots and debugging in the browser console
  (window as unknown as { __lb: unknown }).__lb = { engine, player, world, state, dialogue };
}

void boot();
