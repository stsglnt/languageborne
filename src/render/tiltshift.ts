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
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 resolution, dir;
    uniform float focusY, band, maxBlur, strength, vignette, time;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      float d = abs(vUv.y - focusY);
      float amount = smoothstep(band, band + 0.38, d) * maxBlur * strength;
      vec2 stepUv = dir / resolution * amount * (resolution.y / 1080.0) * 1.6;
      vec4 c = texture2D(tDiffuse, vUv) * 0.2270270270;
      c += texture2D(tDiffuse, vUv + stepUv * 1.3846153846) * 0.3162162162;
      c += texture2D(tDiffuse, vUv - stepUv * 1.3846153846) * 0.3162162162;
      c += texture2D(tDiffuse, vUv + stepUv * 3.2307692308) * 0.0702702703;
      c += texture2D(tDiffuse, vUv - stepUv * 3.2307692308) * 0.0702702703;
      if (vignette > 0.5) {
        vec2 q = vUv - 0.5;
        c.rgb *= mix(1.0, smoothstep(0.85, 0.25, length(q * vec2(1.0, 1.15))), 0.55);
        c.rgb += (hash(vUv * resolution + fract(time) * 100.0) - 0.5) * 0.025;
      }
      gl_FragColor = c;
    }
  `,
};
