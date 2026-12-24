// What he has just picked up, large in the middle of the picture for a moment: a small scene of its own with its own lights,
// drawn over the finished picture, while everything behind it goes darker. The words under it are the HUD's (ui/hud: found).
import * as THREE from 'three';
import type { Find } from '../world/finds';
import type { Engine } from './engine';

/** seconds: it comes, stays, goes; nothing skips it before SKIP */
const IN = 0.5, STAY = 2.4, OUT = 0.35, SKIP = 0.45;
/** high above any map: up here no dark place reaches it (render/darkness) */
const Y = 100;

export class Reveal {
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 30);
  private stand = new THREE.Group();
  private veil: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private now: { find: Find; t: number; done: () => void } | null = null;

  constructor(private engine: Engine) {
    const plane = (stops: [number, string][], blending: THREE.Blending, z: number) => {
      const c = document.createElement('canvas'), x = c.getContext('2d')!, g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
      c.width = c.height = 128;
      for (const [at, col] of stops) g.addColorStop(at, col);
      x.fillStyle = g; x.fillRect(0, 0, 128, 128);
      // (not `transparent`: three draws those after everything solid, so they would lie over the find and not behind it)
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), blending, depthTest: false, depthWrite: false, toneMapped: false }));
      m.position.set(0, Y, z);
      m.renderOrder = z;
      return m;
    };
    this.veil = plane([[0, 'rgba(0,0,0,.94)'], [0.5, 'rgba(0,0,0,.86)'], [1, 'rgba(0,0,0,.55)']], THREE.CustomBlending, -4);
    this.halo = plane([[0, 'rgba(255,214,160,.17)'], [0.5, 'rgba(255,190,130,.05)'], [1, 'rgba(255,190,130,0)']], THREE.AdditiveBlending, -3);
    this.halo.scale.setScalar(4.2);
    const lamp = (color: number, k: number, x: number, y: number, z: number) => { const l = new THREE.DirectionalLight(color, k); l.position.set(x, Y + y, z); l.target.position.set(0, Y, 0); this.scene.add(l, l.target); };
    lamp(0xffe6c4, 3.8, -2.5, 3, 4); // a warm lamp over his shoulder
    lamp(0x9db8ff, 2.6, 3, 1.5, -2.5); // the cold street behind it
    this.scene.add(new THREE.HemisphereLight(0xcfd4e8, 0x4a3a30, 1.1), this.veil, this.halo, this.stand);
    this.scene.environment = engine.scene.environment;
    this.scene.environmentIntensity = 1.3;
    this.stand.position.y = Y;
    engine.overlay = dt => this.draw(dt);
  }

  /** shows it and takes it away again; resolves when it is gone. A key, a click or a touch hurries it */
  async show(find: Find): Promise<void> {
    const box = new THREE.Box3().setFromObject(find.root), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    // flat and long things may be a little larger than round ones
    const longest = find.size ?? Math.max(size.x, size.y, size.z), k = 1.25 / Math.max(longest, 0.001);
    if (find.size) mid.set(0, find.size * 0.42, 0);
    const fit = new THREE.Group();
    fit.scale.setScalar(k);
    fit.position.copy(mid).multiplyScalar(-k);
    fit.add(find.root);
    this.stand.clear();
    this.stand.add(fit);
    this.aim();
    // its shaders first, so that it doesn't stutter in
    await Promise.race([this.engine.renderer.compileAsync(this.scene, this.camera).catch(() => {}), new Promise(r => setTimeout(r, 600))]);
    await new Promise<void>(done => {
      const hurry = () => { if (this.now && this.now.t > SKIP) this.now.t = Math.max(this.now.t, IN + STAY); };
      const onKey = (e: KeyboardEvent) => { if (e.repeat || !['Space', 'Enter', 'KeyE', 'NumpadEnter'].includes(e.code)) return; e.preventDefault(); e.stopPropagation(); hurry(); };
      addEventListener('keydown', onKey, true);
      addEventListener('pointerdown', hurry);
      this.now = { find, t: 0, done: () => { removeEventListener('keydown', onKey, true); removeEventListener('pointerdown', hurry); done(); } };
    });
    this.stand.clear();
    fit.traverse(o => { if (!find.size) (o as THREE.Mesh).geometry?.dispose(); });
  }

  /** seconds until it starts to go: how long the words under it stay */
  static readonly SECONDS = IN + STAY;

  private aim() {
    const a = innerWidth / innerHeight;
    this.camera.aspect = a;
    // on an upright phone the picture is narrow: further away, so that it still fits; a little above the middle, over its name
    const d = a < 0.8 ? 4.6 / Math.max(a / 0.8, 0.5) : 4.6;
    this.camera.position.set(0, Y - 0.16 * (d / 4.6), d);
    this.camera.updateProjectionMatrix();
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(14)) * (d + 4) * 1.05;
    this.veil.scale.set(Math.max(h * a, h), h * 1.1, 1);
  }

  private draw(dt: number) {
    const n = this.now;
    if (!n) return;
    n.t += dt;
    if (n.t >= IN + STAY + OUT) { this.now = null; n.done(); return; }
    const come = 1 - (1 - Math.min(1, n.t / IN)) ** 3, go = THREE.MathUtils.clamp((n.t - IN - STAY) / OUT, 0, 1), k = come * (1 - go * go);
    this.veil.material.opacity = k;
    this.halo.material.opacity = k;
    // it turns towards you, then sways, so its face is always seen
    this.stand.scale.setScalar(Math.max(0.001, 0.55 * come + 0.45 * k));
    this.stand.position.y = Y - (1 - come) * 0.25 + go * 0.12 + Math.sin(n.t * 1.7) * 0.015;
    this.stand.rotation.set(0.12, -(1 - come) * 2.4 + Math.sin((n.t - IN) * 1.25) * 0.5, 0);
    n.find.update?.(n.t, dt);
    this.aim();
    const { renderer } = this.engine, exposure = renderer.toneMappingExposure;
    renderer.toneMappingExposure = 1.05;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = true;
    renderer.toneMappingExposure = exposure;
  }
}
