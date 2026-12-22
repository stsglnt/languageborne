// Dark places: boxes on a map (`dark:` in content/maps/*.yaml; reach past the walls, it gets dark from the edge inward) where the lamps, the sky and the neon don't reach.
// Every lit material dims what falls inside such a box, except the light of spotlights, and the only spotlight in
// the game is the traveler's torch. So a dark room is black from outside, and the torch really shows what's in it.
// Import this before any lit material is drawn (render/engine does).
import * as THREE from 'three';

export interface DarkDef {
  /** [x, z] centre and [width, depth] in metres */
  at: [number, number];
  size: [number, number];
  /** how much of the usual light is left in there: 0 pitch black … 1 (default 0.06) */
  level?: number;
  /** metres from the edge inward over which it gets dark (default 0.9) */
  fade?: number;
}

export const MAX_DARK = 6;
// plain typed arrays: three.js hands these to every material as they are, so changing them here changes them everywhere
const box = new Float32Array(MAX_DARK * 4), look = new Float32Array(MAX_DARK * 4);
/** the traveler: x, z, how far round him it isn't quite dark, and how light it is there */
const near = new Float32Array([0, 0, 1, 0]);

for (const k of ['standard', 'physical', 'lambert', 'phong', 'toon'] as const) {
  const u = THREE.ShaderLib[k].uniforms as Record<string, THREE.IUniform>;
  u.darkBox = { value: box };
  u.darkLook = { value: look };
  u.darkNear = { value: near };
}
const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
const patch = (name: string, at: string, code: string) => {
  if (!chunk[name].includes(at)) throw new Error(`three.js changed ${name}: darkness needs a look`);
  chunk[name] = chunk[name].replace(at, code + at);
};
chunk.lights_pars_begin = `uniform vec4 darkBox[${MAX_DARK}];\nuniform vec4 darkLook[${MAX_DARK}];\nuniform vec4 darkNear;\n` + chunk.lights_pars_begin;
// a lamp too far away to reach a spot is not worked out there: with nine of them that is most of the work, and nothing looks different
{
  const [near, far] = chunk.lights_fragment_begin.split('#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )'), call = 'RE_Direct( directLight,';
  if (!far || near.split(call).length !== 3) throw new Error('three.js changed lights_fragment_begin: lamps need a look');
  chunk.lights_fragment_begin = near.replaceAll(call, 'if ( directLight.visible ) ' + call) + '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )' + far;
}
patch('lights_fragment_begin', '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', 'vec3 torchD = reflectedLight.directDiffuse, torchS = reflectedLight.directSpecular;\n');
patch('lights_fragment_begin', '#if ( NUM_SUN_LIGHTS > 0 ) && defined( RE_Direct )', 'torchD = reflectedLight.directDiffuse - torchD; torchS = ( reflectedLight.directSpecular - torchS ) * 0.12;\nreflectedLight.directSpecular -= torchS * 7.333; // wet ground would throw the whole beam back into the camera\n');
chunk.lights_fragment_end += `
{
  vec3 darkAt = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
  float lampK = 1.0;
  for ( int i = 0; i < ${MAX_DARK}; i ++ ) {
    vec2 inside = darkBox[ i ].zw - abs( darkAt.xz - darkBox[ i ].xy );
    lampK = min( lampK, mix( 1.0, darkLook[ i ].x, smoothstep( 0.0, darkLook[ i ].y, min( inside.x, inside.y ) ) ) );
  }
  lampK = max( lampK, darkNear.w * ( 1.0 - smoothstep( 0.3, 1.0, distance( darkAt.xz, darkNear.xy ) / darkNear.z ) ) );
  // rooftops above a dark alley stay as they were
  lampK = mix( lampK, 1.0, smoothstep( 5.5, 7.5, darkAt.y ) );
  reflectedLight.directDiffuse = torchD + ( reflectedLight.directDiffuse - torchD ) * lampK;
  reflectedLight.directSpecular = torchS + ( reflectedLight.directSpecular - torchS ) * lampK;
  reflectedLight.indirectDiffuse *= lampK;
  reflectedLight.indirectSpecular *= lampK;
  totalEmissiveRadiance *= max( lampK, 0.12 );
}
`;

/** the dark places of the map that is loaded now */
export function setDark(list: DarkDef[] = []) {
  if (list.length > MAX_DARK) console.warn(`only ${MAX_DARK} dark places per map are drawn`);
  for (let i = 0; i < MAX_DARK; i++) {
    const d = list[i];
    // an unused box has a negative size: nothing is ever inside it
    box.set(d ? [d.at[0], d.at[1], d.size[0] / 2, d.size[1] / 2] : [0, 0, -1, -1], i * 4);
    look.set([d?.level ?? 0.06, d?.fade ?? 0.9, 0, 0], i * 4);
  }
}
setDark();

/** he can just be made out in the dark, and better by the light his torch throws back */
export function setNear(x: number, z: number, lit: number) {
  near.set([x, z, THREE.MathUtils.lerp(1.6, 3.2, lit), THREE.MathUtils.lerp(0.38, 0.6, lit)]);
}

/** how much of the usual light there is at a spot: 1 out in the open, near 0 deep in a dark place */
export function lightAt(x: number, z: number): number {
  let k = 1;
  for (let i = 0; i < MAX_DARK; i++) {
    const o = i * 4, inside = Math.min(box[o + 2] - Math.abs(x - box[o]), box[o + 3] - Math.abs(z - box[o + 1]));
    k = Math.min(k, THREE.MathUtils.lerp(1, look[o], THREE.MathUtils.smoothstep(inside, 0, look[o + 1])));
  }
  return k;
}
