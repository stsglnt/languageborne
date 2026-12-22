// The traveler's torch: the long, heavy, black aluminium kind policemen carry. The model points along +z with the lens
// ahead; the light and its visible beam live in world space and follow the lens wherever the hand takes it.
import * as THREE from 'three';
import { mesh, solid } from './wear';

const REACH = 15, ANGLE = 0.44;

export class Torch {
  /** the thing itself, origin where the hand holds it */
  readonly model = new THREE.Group();
  /** the light, in world space: add it to the scene */
  readonly light = new THREE.Group();
  /** switched on; the light only shows while it is also in his hand */
  on = false;
  private spot: THREE.SpotLight;
  private beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private lens: THREE.MeshBasicMaterial;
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
    this.beam = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { k: { value: 0 }, len: { value: len } },
      vertexShader: `varying float along; varying float high; varying vec3 n; varying vec3 eye; uniform float len;
        void main() { along = position.z / len; high = (modelMatrix * vec4(position, 1.0)).y; vec4 p = modelViewMatrix * vec4(position, 1.0); n = normalMatrix * normal;
          eye = isOrthographic ? vec3(0.0, 0.0, 1.0) : -p.xyz; gl_Position = projectionMatrix * p; }`,
      fragmentShader: `varying float along; varying float high; varying vec3 n; varying vec3 eye; uniform float k;
        void main() { float side = pow(abs(dot(normalize(n), normalize(eye))), 1.6); float a = pow(1.0 - clamp(along, 0.0, 1.0), 2.2) * side * smoothstep(0.0, 0.6, high);
          gl_FragColor = vec4(vec3(1.0, 0.9, 0.7) * a * k, 1.0); }`,
    }));
    this.beam.frustumCulled = false;
    this.beam.visible = false;
    this.light.add(this.spot, this.spot.target, this.beam);
  }

  /** follow the hand; `held`: it is out of the pocket; `dark`: 0 in full light … 1 in a dark place, where the beam shows best */
  update(dt: number, held: boolean, dark: number) {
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
    this.spot.position.copy(at);
    this.spot.target.position.copy(to);
    this.beam.position.copy(at);
    this.beam.lookAt(to);
  }
}
