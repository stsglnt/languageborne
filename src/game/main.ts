// Game entry (/play/). Connects (unless playing as a guest), loads the save, builds the world and runs the loop.
import '../ui/theme.css';
import './game.css';
import * as THREE from 'three';
import diorama from '../../content/maps/test-diorama.yaml';
import { Input } from '../input/input';
import { connect } from '../platform/api';
import { EventQueue, SaveSync } from '../platform/sync';
import { detectQuality, Engine } from '../render/engine';
import { Occlusion } from '../render/occlusion';
import { Rain } from '../render/rain';
import { loadMap, type MapDef } from '../world/map';
import { Player } from './player';

const params = new URLSearchParams(location.search);
const guest = params.has('guest');

async function boot() {
  const api = guest ? null : await connect();
  const saves = new SaveSync<Record<string, unknown>>(api);
  const events = new EventQueue(api);
  const state = (await saves.load()) ?? { region: 'centralna' };
  events.push({ kind: 'region', id: String(state.region ?? 'centralna') });

  // signs are drawn into canvases: their font must be ready first
  await Promise.all([document.fonts.load("600 64px 'Oswald'"), document.fonts.load("500 26px 'Space Grotesk'")]).catch(() => {});

  const engine = new Engine(document.getElementById('stage')!, detectQuality());
  const occlusion = new Occlusion();
  const map = loadMap(diorama as MapDef, engine, occlusion);
  const rain = new Rain(engine.quality === 'low' ? 1400 : 4200, engine.quality === 'low' ? 30 : 70);
  engine.scene.add(rain.object);
  const [mw, md] = map.def.size;
  rain.setArea(-mw / 2, mw / 2, -md / 2, md / 2);

  const player = new Player(map.collision);
  engine.scene.add(player.model.root);
  const [sx, sz] = map.def.spawn.at;
  player.place(sx, sz, map.def.spawn.facing ?? 0);
  engine.rig.focus.copy(player.pos);
  // a warm key light that follows the traveler, so he reads against the dark street
  const key = new THREE.PointLight(0xffd0a0, 14, 6, 1.6);
  engine.scene.add(key);

  const hud = document.getElementById('hud')!;
  const input = new Input(engine.renderer.domElement, hud);
  if (!input.touch) {
    const help = document.createElement('div');
    help.className = 'help';
    help.innerHTML = '<b>WASD</b> / klik — idź · <b>Spacja</b> — unik · <b>J</b> / PPM — atak · <b>C</b> — kamera';
    hud.append(help);
  }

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
    const intents = input.poll();
    const basis = engine.rig.groundBasis();
    const move = basis.up.clone().multiplyScalar(intents.stick.y).addScaledVector(basis.right, intents.stick.x);

    if (intents.walkTo && !engine.rig.thirdPerson) {
      const p = toGround(intents.walkTo);
      if (p) { player.walkTo(p); marker.position.set(p.x, 0.03, p.z); (marker.material as THREE.MeshBasicMaterial).opacity = 0.9; }
    }
    if (intents.dodge) player.dodge(move);
    if (intents.attack) player.attack(intents.attackAt ? toGround(intents.attackAt) ?? undefined : undefined);
    if (intents.camera) engine.rig.thirdPerson ? engine.rig.exitThirdPerson() : engine.rig.enterThirdPerson();
    input.consume();

    // camera moments
    for (const tr of map.def.triggers ?? []) {
      if ((tr.once ?? true) && fired.has(tr.id)) continue;
      if (Math.hypot(player.pos.x - tr.at[0], player.pos.z - tr.at[1]) > tr.radius) continue;
      fired.add(tr.id);
      engine.rig.enterThirdPerson({ lookAt: tr.lookAt ? new THREE.Vector3(...tr.lookAt) : undefined });
      shotTimer = tr.hold ?? 4;
    }
    if (shotTimer > 0 && (shotTimer -= dt) <= 0) engine.rig.exitThirdPerson();

    player.update(dt, move);
    key.position.set(player.pos.x + 1.2, 2.6, player.pos.z + 1.4);
    engine.rig.update(dt, player.pos, player.facing);
    const mm = marker.material as THREE.MeshBasicMaterial;
    mm.opacity = Math.max(0, mm.opacity - dt * 1.2);

    // keep the tilt-shift's sharp band on the player
    const sp = player.pos.clone().setY(1).project(engine.rig.active);
    engine.focusY = THREE.MathUtils.clamp((sp.y + 1) / 2, 0.15, 0.85);

    occlusion.update(dt, player.pos, engine.rig.active);
    rain.update(t, engine.rig.focus);
    map.update(t, dt);
    engine.render(dt, t);
  };
  engine.renderer.setAnimationLoop(frame);
  document.getElementById('boot')!.remove();
  saves.save(state);

  // for screenshots and debugging in the browser console
  (window as unknown as { __lb: unknown }).__lb = { engine, player, map };
}

void boot();
