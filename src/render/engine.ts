// Renderer, scene-wide lighting and the post-processing chain (tilt-shift depth of field, neon bloom, vignette).
// Neon lights come from a fixed pool of point lights moved to the light sources nearest the player, so the
// number of lights (and with it the shaders) never changes while you walk around.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { CameraRig } from './camera';
import './darkness';
import './puddles';
import { TiltShiftShader } from './tiltshift';

export type Quality = 'high' | 'low';

/** a place a coloured light should be when the player is near (a neon sign, a kiosk window, a lamp) */
export interface LightAnchor { pos: THREE.Vector3; color: THREE.ColorRepresentation; intensity: number; distance: number }

export function detectQuality(): Quality {
  const q = new URLSearchParams(location.search).get('q');
  if (q === 'low' || q === 'high') return q;
  return matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600 ? 'low' : 'high';
}

/** a map's light and air (the `env` block in content/maps/*.yaml); colours are CSS strings */
export interface EnvDef {
  /** background gradient top to bottom, or 'none' for black (underground) */
  sky?: string[] | 'none';
  /** fog colour and where it starts and closes, in metres past the camera's focus */
  fog?: { color: string; near: number; far: number };
  ambient?: { sky: string; ground: string; intensity: number };
  /** the one shadow-casting light: the moon outside, the ceiling lights below */
  key?: { color: string; intensity: number };
  reflections?: number;
  exposure?: number;
  rain?: boolean;
  /** rain water standing on the ground: 0 (default) none … 1 half of it */
  puddles?: number;
}

/** a picture that takes longer than this (ms, the middle one of WATCH) is too slow: fewer pixels are drawn, down to LEAST per point; a device never seen before begins with FIRST */
const SLOW = 19, AIM = 15, WATCH = 20, LEAST = 0.8, FIRST = 1.5, KEY = 'lb-sharpness';

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly rig = new CameraRig();
  readonly fog: THREE.Fog;
  readonly moon: THREE.DirectionalLight;
  private composer: EffectComposer;
  private renderPass: RenderPass;
  private tiltH: ShaderPass | null = null;
  private tiltV: ShaderPass | null = null;
  private bloom: UnrealBloomPass;
  private pool: THREE.PointLight[] = [];
  private anchors: LightAnchor[] = [];
  private poolTimer = 0;
  private odd = false;
  private hemi: THREE.HemisphereLight;
  /** fog distances past the camera's focus, per map */
  private fogNear = -6;
  private fogFar = 46;
  /** screen height (0..1, bottom to top) the tilt-shift keeps sharp; follows the player */
  focusY = 0.45;
  /** draws over the finished picture (render/reveal) */
  overlay: ((dt: number) => void) | null = null;

  constructor(host: HTMLElement, readonly quality: Quality) {
    const low = quality === 'low';
    this.renderer = new THREE.WebGLRenderer({ antialias: !low, powerPreference: 'high-performance' });
    this.sharpest = Math.min(devicePixelRatio, low ? 1.25 : 2);
    // it starts a little above what this device managed last time, so it can get better again
    let last = 0;
    try { last = this.before = Number(localStorage.getItem(KEY)) || 0; } catch { /* ok */ }
    this.renderer.setPixelRatio(last > 0 ? Math.min(this.sharpest, Math.max(LEAST, last * 1.1)) : Math.min(this.sharpest, FIRST));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = low ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    host.appendChild(this.renderer.domElement);

    this.scene.background = skyGradient(['#07050d', '#130b22', '#3a1240', '#1a0b22']);
    this.fog = new THREE.Fog(0x1a1030, 60, 120);
    this.scene.fog = this.fog;

    // night sky light: cool from above, a faint violet bounce from the wet ground
    this.hemi = new THREE.HemisphereLight(0x7a70d0, 0x2a1634, 2.4);
    this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(0xa8b8ff, 1.5);
    this.moon.position.set(-14, 26, 8);
    this.moon.castShadow = true;
    this.moon.shadow.autoUpdate = false; // see render()
    this.moon.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    Object.assign(this.moon.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 80 });
    this.moon.shadow.bias = -0.0006;
    this.moon.shadow.normalBias = 0.03;
    this.scene.add(this.moon, this.moon.target);

    // reflections for wet surfaces: a tiny environment of neon panels in the dark
    this.scene.environment = neonEnvironment(this.renderer);
    this.scene.environmentIntensity = 0.8;

    for (let i = 0; i < (low ? 4 : 8); i++) {
      const l = new THREE.PointLight(0xffffff, 0, 8, 2);
      this.pool.push(l);
      this.scene.add(l);
    }

    this.composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.rig.iso);
    this.composer.addPass(this.renderPass);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), low ? 0.7 : 0.85, 0.55, 0.78);
    this.composer.addPass(this.bloom);
    if (!low) {
      this.tiltH = new ShaderPass(TiltShiftShader);
      this.tiltV = new ShaderPass(TiltShiftShader);
      this.tiltH.uniforms.dir.value.set(1, 0);
      this.tiltV.uniforms.dir.value.set(0, 1);
      this.tiltV.uniforms.vignette.value = 1;
      this.composer.addPass(this.tiltH);
      this.composer.addPass(this.tiltV);
    }
    this.composer.addPass(new OutputPass());

    this.resize();
    addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setSize(w, h);
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    const scale = this.quality === 'low' ? 0.35 : 0.5;
    this.bloom.resolution.set(w * scale, h * scale);
    this.rig.resize(w, h);
    for (const p of [this.tiltH, this.tiltV]) p?.uniforms.resolution.value.set(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
  }

  private sharpest: number;
  private times: number[] = [];
  private last = 0;
  /** what the last step down was meant to better: its ratio and time */
  private tried: { ratio: number; ms: number } | null = null;
  private settledFor = false;
  private good = 0;
  /** the sharpness it came to on the last visit */
  private before = 0;
  /** the picture is as sharp as the device manages: nothing about it changes just now */
  steady = false;

  private setRatio(r: number) { this.renderer.setPixelRatio(r); this.resize(); }

  private found() {
    if (this.steady) return;
    this.steady = true;
    try { localStorage.setItem(KEY, this.renderer.getPixelRatio().toFixed(2)); } catch { /* ok */ }
  }

  /** fewer pixels while pictures come too slowly; if that doesn't help (a browser held to 30 a second), back it goes */
  private watch() {
    const now = performance.now(), ms = now - this.last;
    this.last = now;
    if (this.settledFor || ms > 400) return;
    // (far too slow shows after a few already)
    const n = this.times.push(ms);
    if (n < WATCH && !(n >= 6 && this.times.every(x => x > SLOW * 1.6))) return;
    const mid = this.times.sort((a, b) => a - b)[n >> 1], ratio = this.renderer.getPixelRatio();
    this.times = [];
    if (this.tried && mid > this.tried.ms * 0.93) { this.settledFor = true; this.setRatio(this.tried.ratio); this.found(); return; }
    this.tried = null;
    if (mid <= SLOW || ratio <= LEAST) {
      // quick twice in a row: this is it
      if (++this.good >= 2) this.found();
      return;
    }
    this.good = 0;
    this.steady = false;
    this.tried = { ratio, ms: mid };
    // back to what it managed last time, or less if that is too much today
    this.setRatio(ratio > this.before && this.before ? this.before : Math.max(LEAST, ratio * THREE.MathUtils.clamp(Math.sqrt(AIM / mid), 0.6, 0.9)));
    this.last = 0;
  }

  /** the light and air of a map: underground halls, foggy streets, rainy outskirts */
  setEnv(env: EnvDef = {}) {
    const sky = env.sky ?? ['#07050d', '#130b22', '#3a1240', '#1a0b22'];
    this.scene.background = sky === 'none' ? new THREE.Color(env.fog?.color ?? '#050506') : skyGradient(sky);
    this.fog.color.set(env.fog?.color ?? '#1a1030');
    this.fogNear = env.fog?.near ?? -6;
    this.fogFar = env.fog?.far ?? 46;
    this.hemi.color.set(env.ambient?.sky ?? '#7a70d0');
    this.hemi.groundColor.set(env.ambient?.ground ?? '#2a1634');
    this.hemi.intensity = env.ambient?.intensity ?? 2.4;
    this.moon.color.set(env.key?.color ?? '#a8b8ff');
    this.moon.intensity = env.key?.intensity ?? 1.5;
    this.scene.environmentIntensity = env.reflections ?? 0.8;
    this.renderer.toneMappingExposure = env.exposure ?? 1.15;
  }

  /** where the fog starts and closes, past what the camera looks at (setEnv sets it for a whole map) */
  setFog(near: number, far: number) { this.fogNear = near; this.fogFar = far; }
  /** 0 awake … 1 the picture swims and doubles (game/maze) */
  dream = 0;

  addAnchors(list: LightAnchor[]) { this.anchors.push(...list); this.poolTimer = 0; }
  dropAnchor(a: LightAnchor) { this.anchors = this.anchors.filter(x => x !== a); this.poolTimer = 0; }
  /** a lamp has moved: place the lights anew this frame */
  relight() { this.poolTimer = 0; }
  clearAnchors() { this.anchors = []; this.poolTimer = 0; }

  /** move pooled lights to the anchors nearest the camera's focus (a few times a second) */
  private updatePool(dt: number) {
    this.poolTimer -= dt;
    if (this.poolTimer > 0) return;
    this.poolTimer = 0.25;
    const f = this.rig.focus;
    const near = [...this.anchors].sort((a, b) => a.pos.distanceToSquared(f) - b.pos.distanceToSquared(f)).slice(0, this.pool.length);
    this.pool.forEach((l, i) => {
      const a = near[i];
      if (!a) { l.intensity = 0; return; }
      l.position.copy(a.pos);
      l.color.set(a.color);
      l.intensity = a.intensity * 5; // anchors are written in friendly units; three's lights are physical
      l.distance = a.distance;
    });
  }

  /** get every shader and picture on the map ready for the graphics card now, so nothing stops the game later */
  async warm() {
    // (a shader is made for where it draws to: the first pass of the chain, not the screen)
    this.renderer.setRenderTarget(this.composer.readBuffer);
    const shaders = this.renderer.compileAsync(this.scene, this.rig.active);
    this.renderer.setRenderTarget(null);
    await Promise.race([shaders.catch(e => console.warn(e)), new Promise(r => setTimeout(r, 15000))]);
    const all = new Set<THREE.Texture>();
    this.scene.traverse(o => {
      const m = (o as THREE.Mesh).material;
      for (const mat of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(mat)) if (v instanceof THREE.Texture && v.image) all.add(v);
    });
    // a few at a time, so the loading screen keeps moving
    let from = performance.now();
    for (const t of all) {
      this.renderer.initTexture(t);
      if (performance.now() - from > 8) { await new Promise(r => setTimeout(r, 0)); from = performance.now(); }
    }
  }

  /** call once per frame after the camera rig has been updated */
  render(dt: number, time: number) {
    this.watch();
    this.updatePool(dt);
    const f = this.rig.focus;
    // shadows are drawn for every other picture: nobody here moves fast enough to tell
    this.moon.shadow.needsUpdate = this.odd = !this.odd;
    // the moon's shadow box follows the action
    this.moon.position.set(f.x - 14, 26, f.z + 8);
    this.moon.target.position.copy(f);
    // fog is measured from the camera, which sits much further away in the iso view
    const d = this.rig.distance;
    const tp = this.rig.cut ? 1 : this.rig.blend;
    this.fog.near = d + THREE.MathUtils.lerp(this.fogNear, this.fogNear + 10, tp);
    this.fog.far = d + THREE.MathUtils.lerp(this.fogFar, this.fogFar * 1.5, tp);
    this.renderPass.camera = this.rig.active;
    for (const p of [this.tiltH, this.tiltV]) {
      if (!p) continue;
      p.uniforms.focusY.value = this.focusY;
      // the third-person view keeps a softer, real-lens depth of field
      p.uniforms.strength.value = THREE.MathUtils.lerp(1, 0.45, tp);
      p.uniforms.time.value = time;
      p.uniforms.dream.value = this.dream;
    }
    this.composer.render(dt);
    this.overlay?.(dt);
  }
}

/** a small neon-lit room baked into an environment map, so wet surfaces pick up magenta, cyan and amber */
function neonEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const env = new THREE.Scene();
  env.background = new THREE.Color(0x07050c);
  const panel = (color: number, w: number, h: number, pos: [number, number, number], intensity = 3) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0, 0);
    env.add(m);
  };
  panel(0xff3fb4, 6, 2, [8, 3, -4]);
  panel(0x3ef0ff, 5, 1.5, [-7, 2, 6]);
  panel(0xffb347, 3, 3, [2, 4, 9], 2.5);
  panel(0x6a5cff, 20, 4, [0, 12, 0], 0.6);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
  return tex;
}

/** the night sky: near black at the top, a magenta city glow toward the horizon (seen in third person;
 * behind the diorama it reads as a soft violet backdrop like the mockup) */
function skyGradient(stops: string[]): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 4; c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  stops.forEach((col, i) => grad.addColorStop(i / (stops.length - 1), col));
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
