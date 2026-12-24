// The traveler's torch: the long, heavy, black aluminium kind policemen carry. The model points along +z with the lens
// ahead; the light and its visible beam live in world space and follow the lens wherever the hand takes it.
import * as THREE from 'three';
import type { Collision } from '../world/collision';
import { mesh, solid } from './wear';

const REACH = 15, ANGLE = 0.44;
/** the light starts at least this far (m) before a wall */
const GAP = 0.06;

export class Torch {
  /** the thing itself, origin where the hand holds it */
  readonly model = new THREE.Group();
  /** the light, in world space: add it to the scene */
  readonly light = new THREE.Group();
  /** switched on; the light only shows while it is also in his hand */
  on = false;
  /** what stops its light */
  walls: Collision | null = null;
  private spot: THREE.SpotLight;
  private beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private lens: THREE.MeshBasicMaterial;
  private glass: THREE.Mesh;
  /** how bright it is right now, 0..1 */
  glow = 0;

  constructor() {
    const black = solid(0x0e0f12, 0.38, 0.75), rough = solid(0x17181b, 0.7, 0.5), steel = solid(0x8a8c90, 0.25, 0.9);
    const part = (r1: number, r2: number, len: number, z: number, m: THREE.Material) => {
      const p = mesh(new THREE.CylinderGeometry(r1, r2, len, 20), m, 0, 0, z);
      p.rotation.x = Math.PI / 2;
      this.model.add(p);
      return p;
    };
    part(0.0175, 0.0175, 0.25, 0.045, black);       // the barrel
    part(0.0185, 0.0185, 0.13, 0.0, rough);         // the knurled grip
    part(0.0195, 0.0195, 0.022, -0.088, black);     // the tail cap
    part(0.0178, 0.0178, 0.004, -0.074, steel);
    part(0.029, 0.0185, 0.045, 0.19, black);        // the head flares
    part(0.03, 0.03, 0.036, 0.23, black);
    part(0.031, 0.031, 0.005, 0.247, steel);
    this.model.add(mesh(new THREE.BoxGeometry(0.012, 0.006, 0.018), steel, 0, 0.0185, 0.085)); // the switch, under the thumb
    this.lens = new THREE.MeshBasicMaterial({ color: 0x20221f, toneMapped: false });
    const lens = new THREE.Mesh(new THREE.CircleGeometry(0.026, 24), this.lens);
    lens.position.z = 0.2505;
    this.glass = lens;
    this.model.add(lens);

    // always in the scene, only its strength changes: adding a light would make every shader compile again
    this.spot = new THREE.SpotLight(0xffecc8, 0, REACH, ANGLE, 0.6, 0.3);
    this.spot.castShadow = !matchMedia('(pointer: coarse)').matches;
    this.spot.shadow.mapSize.set(1024, 1024);
    this.spot.shadow.camera.near = 0.15;
    this.spot.shadow.bias = -0.002;
    this.spot.shadow.normalBias = 0.02;
    this.spot.shadow.autoUpdate = false;
    this.spot.shadow.needsUpdate = true;

    // the beam in the damp air: brightest at the lens, gone after a few metres, soft at its sides
    const len = 5.5, geo = new THREE.CylinderGeometry(0.028, Math.tan(ANGLE * 0.8) * len, len, 40, 1, true).translate(0, -len / 2, 0).rotateX(-Math.PI / 2);
    // how far along each side of it gets before a wall
    geo.setAttribute('reach', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(1), 1).setUsage(THREE.DynamicDrawUsage));
    this.beam = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { k: { value: 0 }, len: { value: len } },
      vertexShader: `attribute float reach; varying float stop; varying float along; varying float high; varying vec3 n; varying vec3 eye; uniform float len;
        void main() { stop = reach; along = position.z / len; high = (modelMatrix * vec4(position, 1.0)).y; vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal;
          eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : -p.xyz; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying float stop; varying float along; varying float high; varying vec3 n; varying vec3 eye; uniform float k;
        void main() { float side = pow(abs(dot(normalize(n), normalize(eye))), 1.6); float a = pow(1.0 - clamp(along, 0.0, 1.0), 2.2) * side * smoothstep(0.0, 0.6, high) * (stop < 1.0 ? 1.0 - smoothstep(stop - 0.02, stop, along) : 1.0);
          gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * a * k, 1.0); }`,
    }));
    this.beam.frustumCulled = false;
    this.beam.visible = false;
    this.light.add(this.spot, this.spot.target, this.beam);
  }

  /** follow the hand; `from`: where he stands; `held`: it is out of the pocket; `dark`: 0 in full light … 1 in a dark place, where the beam shows best */
  update(dt: number, from: THREE.Vector3, held: boolean, dark: number) {
    const lit = this.on && held;
    this.glow += ((lit ? 1 : 0) - this.glow) * (1 - Math.exp(-dt * 30));
    if (this.glow < 0.01) this.glow = 0;
    this.spot.intensity = this.glow * 38;
    this.spot.shadow.autoUpdate = this.glow > 0;
    this.beam.visible = this.glow > 0;
    this.beam.material.uniforms.k.value = this.glow * THREE.MathUtils.lerp(0.13, 0.24, dark);
    this.lens.color.setRGB(1, 0.92, 0.75).multiplyScalar(0.12 + this.glow * 5);
    if (!this.glow) return;
    this.model.updateWorldMatrix(true, false);
    const at = this.model.localToWorld(new THREE.Vector3(0, 0, 0.27)), to = this.model.localToWorld(new THREE.Vector3(0, 0, 1.27));
    // close to a wall his hand reaches into it: the light stays on his side
    const far = Math.hypot(at.x - from.x, at.z - from.z), free = this.walls?.lightReach(from.x, from.z, at.x, at.z) ?? 1;
    if (free < 1) {
      const back = new THREE.Vector3(from.x - at.x, 0, from.z - at.z).multiplyScalar(1 - Math.max(0, free - GAP / far));
      at.add(back); to.add(back);
    }
    // (then its own head is in front of the light, and must not darken it)
    for (const p of this.model.children) p.castShadow = free === 1 && p !== this.glass;
    this.spot.position.copy(at);
    this.spot.target.position.copy(to);
    this.beam.position.copy(at);
    this.beam.lookAt(to);
    this.beam.updateMatrixWorld();
    const { position, reach } = this.beam.geometry.attributes, half = position.count / 2, end = new THREE.Vector3();
    // (the far ring is the second half of the points, each behind its partner in the near one)
    for (let i = 0; i < half; i++) {
      this.beam.localToWorld(end.fromBufferAttribute(position, half + i));
      const r = this.walls?.lightReach(at.x, at.z, end.x, end.z) ?? 1;
      reach.setX(i, r); reach.setX(half + i, r);
    }
    reach.needsUpdate = true;
  }
}
