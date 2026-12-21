// Rain: thousands of streaks animated entirely on the GPU in a box that follows the camera's focus, plus
// ripples blooming on the ground. Nothing is updated per drop on the CPU.
import * as THREE from 'three';

const SIZE = 34, HEIGHT = 22;

export class Rain {
  readonly object = new THREE.Group();
  private uniforms = {
    time: { value: 0 },
    center: { value: new THREE.Vector3() },
    size: { value: SIZE },
    height: { value: HEIGHT },
    // ripples only land on the diorama: [minX, maxX, minZ, maxZ]
    area: { value: new THREE.Vector4(-1e4, 1e4, -1e4, 1e4) },
  };

  constructor(count: number, ripples: number) {
    // streaks: two vertices per drop, the same seed; the top vertex sits a streak-length above the bottom one
    const pos = new Float32Array(count * 2 * 3);
    const seed = new Float32Array(count * 2 * 3);
    for (let i = 0; i < count; i++) {
      const s = [Math.random(), Math.random(), Math.random()];
      for (let k = 0; k < 2; k++) {
        seed.set(s, (i * 2 + k) * 3);
        pos.set([0, k, 0], (i * 2 + k) * 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
    const streaks = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 seed;
        uniform float time, size, height;
        uniform vec3 center;
        varying float vAlpha;
        void main() {
          float speed = 16.0 + seed.z * 8.0;
          float y = mod(seed.y * height - time * speed, height);
          // drops fall at a slight slant (wind)
          vec3 p = vec3(seed.x * size, y, fract(seed.z * 7.13 + seed.x * 3.1) * size);
          p.x = mod(p.x - center.x + y * 0.12, size) + center.x - size * 0.5;
          p.z = mod(p.z - center.z, size) + center.z - size * 0.5;
          p.y += position.y * (0.45 + seed.z * 0.35);
          p.x += position.y * 0.06;
          vAlpha = 0.1 + seed.x * 0.18;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() { gl_FragColor = vec4(0.72, 0.8, 1.0, vAlpha); }`,
    }));
    streaks.frustumCulled = false;
    this.object.add(streaks);

    // ripples: flat rings on the ground that grow and fade, each on its own clock
    const ring = new THREE.RingGeometry(0.75, 1, 20);
    ring.rotateX(-Math.PI / 2);
    const inst = new THREE.InstancedBufferGeometry().copy(ring as unknown as THREE.InstancedBufferGeometry);
    inst.instanceCount = ripples;
    const rs = new Float32Array(ripples * 3);
    for (let i = 0; i < rs.length; i++) rs[i] = Math.random();
    inst.setAttribute('seed', new THREE.InstancedBufferAttribute(rs, 3));
    const ripplesMesh = new THREE.Mesh(inst, new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec3 seed;
        uniform float time, size;
        uniform vec3 center;
        uniform vec4 area;
        varying float vAlpha;
        void main() {
          float life = fract(time * (0.9 + seed.z * 0.6) + seed.y);
          float cycle = floor(time * (0.9 + seed.z * 0.6) + seed.y);
          // a new spot each cycle
          vec2 spot = fract(seed.xy * 13.7 + cycle * vec2(0.618, 0.382)) * size * 0.8;
          vec3 base = vec3(mod(spot.x - center.x, size * 0.8) + center.x - size * 0.4, 0.02, mod(spot.y - center.z, size * 0.8) + center.z - size * 0.4);
          float r = 0.05 + life * 0.28;
          bool inside = base.x > area.x && base.x < area.y && base.z > area.z && base.z < area.w;
          vAlpha = inside ? (1.0 - life) * 0.16 : 0.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(base + position * r, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vAlpha;
        void main() { gl_FragColor = vec4(0.75, 0.85, 1.0, vAlpha); }`,
    }));
    ripplesMesh.frustumCulled = false;
    this.object.add(ripplesMesh);
  }

  /** where ripples may appear (the walkable diorama) */
  setArea(minX: number, maxX: number, minZ: number, maxZ: number) { this.uniforms.area.value.set(minX, maxX, minZ, maxZ); }

  update(t: number, center: THREE.Vector3) {
    this.uniforms.time.value = t;
    this.uniforms.center.value.copy(center);
  }
}
