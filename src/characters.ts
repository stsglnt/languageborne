// /characters/: a turntable of everyone in the game, to look at the models up close. Drag to orbit, scroll to zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Traveler, type Pose } from './actors/traveler';
import { person, guard, type Look } from './actors/models';
import { PASSERS } from './actors/people';
import { zoo } from './actors/animals';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1820);
const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
camera.position.set(0, 1.6, 4.2);
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1.0, 0);

scene.add(new THREE.HemisphereLight(0xc8c4d8, 0x302820, 1.2));
const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
key.position.set(3, 5, 4);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
Object.assign(key.shadow.camera, { left: -8, right: 8, top: 4, bottom: -2 });
key.shadow.bias = -0.0005;
key.shadow.normalBias = 0.03;
scene.add(key);
const rim = new THREE.DirectionalLight(0x7aa8ff, 1.4);
rim.position.set(-3, 3, -4);
scene.add(rim);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x2a2730, roughness: 0.9 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const traveler = new Traveler();
scene.add(traveler.root, traveler.fx);
type Npc = { look?: Look };
const maps = Object.values(import.meta.glob('../content/maps/*.yaml', { eager: true, import: 'default' })) as { npcs?: Npc[] }[];
const looks = maps.flatMap(m => m.npcs ?? []).flatMap(n => (n.look ? [n.look] : []));
for (const model of PASSERS) if (!looks.some(l => l.model === model)) looks.push({ model });
// townsfolk either side of the traveler, alternating left and right
const rigs = looks.map((l, i) => {
  const r = person(l);
  r.root.position.set((i % 2 ? -1 : 1) * 1.1 * Math.ceil((i + 1) / 2), 0, -0.4);
  scene.add(r.root);
  return r;
});
const silent = guard(), boss = guard(1.55, true);
silent.root.position.set(-1.2, 0, -2.5); boss.root.position.set(1.2, 0, -2.8);
scene.add(silent.root, boss.root);
// the animals, in front of everyone
const beasts = zoo();
beasts.forEach((a, i) => { a.root.position.set((i - 3) * 0.75, 0, 1.3); a.root.rotation.y = 0.9; scene.add(a.root); });
let beastSpeed = 0, beastSit = 0;
// for screenshots and debugging in the browser console
(window as unknown as { __c: unknown }).__c = { camera, controls, traveler, rigs, beasts, boss, scene, set beast([v, s]: [number, number]) { beastSpeed = v; beastSit = s; }, set pose(p: Pose) { pose = p; }, set hold(k: number | null) { hold = k; }, set crowd(v: number) { crowd = v; } };
let hold: number | null = null, crowd = 0;

const ui = document.getElementById('ui')!;
const poses: Pose[] = ['idle', 'walk', 'attack', 'sit'];
const lamp = document.createElement('button');
lamp.textContent = 'latarka';
lamp.onclick = () => lamp.classList.toggle('on', (traveler.torch.on = !traveler.torch.on));
let pose: Pose = 'idle';
for (const p of poses) {
  const b = document.createElement('button');
  b.textContent = p;
  b.onclick = () => { pose = p; ui.querySelectorAll('button').forEach(x => x !== lamp && x.classList.toggle('on', x === b)); };
  ui.append(b);
}

ui.append(lamp);

document.addEventListener('visibilitychange', () => clock.getDelta());
const clock = new THREE.Clock();
let t = 0;
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  t += dt;
  traveler.pose = pose;
  if (pose === 'attack') traveler.action = hold ?? (t % 1.2) / 1.2;
  traveler.update(dt, pose === 'walk' ? 3.6 : 0);
  for (const r of rigs) { r.root.position.z += crowd * dt; r.update(t, dt); }
  for (const a of beasts) a.update(t, dt, pose === 'walk' && !beastSpeed ? 0.9 : beastSpeed, pose === 'sit' ? 1 : beastSit);
  silent.update(t, dt); boss.update(t, dt);
  boss.charge(pose === 'attack' ? hold ?? (t % 1.2) / 1.2 : 0);
  const w = innerWidth, h = innerHeight;
  if (renderer.domElement.width !== Math.floor(w * renderer.getPixelRatio())) { renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  controls.update();
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
frame();
