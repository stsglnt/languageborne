// Game entry (/play/). Connects (unless playing as a guest), loads the save, then starts the world.
// This first version only shows an empty isometric stage: the rendering core comes in the next PR.
import '../ui/theme.css';
import './game.css';
import * as THREE from 'three';
import { connect } from '../platform/api';
import { EventQueue, SaveSync } from '../platform/sync';

const guest = new URLSearchParams(location.search).has('guest');

async function boot() {
  const api = guest ? null : await connect();
  const saves = new SaveSync<Record<string, unknown>>(api);
  const events = new EventQueue(api);
  const state = (await saves.load()) ?? { region: 'centralna' };
  events.push({ kind: 'region', id: String(state.region ?? 'centralna') });

  const stage = document.getElementById('stage')!;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  stage.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0810);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  cam.position.set(20, 20, 20);
  cam.lookAt(0, 0, 0);
  scene.add(new THREE.HemisphereLight(0x8070c0, 0x100818, 1.2));
  const ground = new THREE.Mesh(new THREE.BoxGeometry(12, 1, 12), new THREE.MeshStandardMaterial({ color: 0x1c1726, roughness: 0.8 }));
  ground.position.y = -0.5;
  scene.add(ground);
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight);
    const aspect = innerWidth / innerHeight, h = 10;
    Object.assign(cam, { left: -h * aspect, right: h * aspect, top: h, bottom: -h });
    cam.updateProjectionMatrix();
  };
  resize();
  addEventListener('resize', resize);
  renderer.setAnimationLoop(() => renderer.render(scene, cam));
  document.getElementById('boot')!.remove();
  saves.save(state);
}

void boot();
