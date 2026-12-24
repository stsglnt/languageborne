// Tilt-shift depth of field: a band of the screen around the player stays sharp, and the image blurs toward
// the top and bottom, which is what makes a real scene look like a small model. Run twice (horizontal, then
// vertical). The second pass also adds a soft vignette and a little film grain.
import * as THREE from 'three';

export const TiltShiftShader = {
  name: 'TiltShiftShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    dir: { value: new THREE.Vector2(1, 0) },
    focusY: { value: 0.45 },
    band: { value: 0.16 },
    maxBlur: { value: 2.6 },
    strength: { value: 1 },
    vignette: { value: 0 },
    time: { value: 0 },
    /** 0 … 1: the picture bends, and a second one, larger and redder, comes and goes over it */
    dream: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution, dir;
    uniform float focusY, band, maxBlur, strength, vignette, time, dream;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 at = vUv + dream * 0.0045 * vec2(sin(vUv.y * 9.0 + time * 1.3), cos(vUv.x * 7.0 + time * 1.1));
      float d = abs(vUv.y - focusY);
      float amount = smoothstep(band, band + 0.38, d) * maxBlur * strength;
      vec2 stepUv = dir / resolution * amount * (resolution.y / 1080.0) * 1.6;
      vec4 c = texture2D(tDiffuse, at) * 0.2270270270;
      c += texture2D(tDiffuse, at + stepUv * 1.3846153846) * 0.3162162162;
      c += texture2D(tDiffuse, at - stepUv * 1.3846153846) * 0.3162162162;
      c += texture2D(tDiffuse, at + stepUv * 3.2307692308) * 0.0702702703;
      c += texture2D(tDiffuse, at - stepUv * 3.2307692308) * 0.0702702703;
      if (vignette > 0.5) {
        if (dream > 0.0) {
          vec2 far = at - 0.5;
          float swell = 0.5 + 0.5 * sin(time * 0.9);
          vec4 ghost = texture2D(tDiffuse, 0.5 + far * (0.96 - 0.05 * swell * dream));
          c.rgb = mix(c.rgb, max(c.rgb, ghost.rgb * vec3(1.15, 0.8, 0.75)), 0.6 * dream * (0.35 + 0.65 * swell));
          c.r = mix(c.r, texture2D(tDiffuse, at + far * 0.014 * dream).r, 0.7);
        }
        vec2 q = vUv - 0.5;
        c.rgb *= mix(1.0, smoothstep(0.85, 0.25, length(q * vec2(1.0, 1.15))), 0.55);
        c.rgb += (hash(vUv * resolution + fract(time) * 100.0) - 0.5) * 0.025;
      }
      gl_FragColor = c;
    }
  `,
};
