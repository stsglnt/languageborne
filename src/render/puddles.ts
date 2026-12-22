// Puddles: rain water standing on the ground in shallow pools, placed by a noise over the map, so nothing about them is
// stored. How many is up to the map (`puddles:` in content/maps/*.yaml). They are dark and smooth, and the lamps and the
// neon lie on them softly; where it rains, drops ring on them.
// Like darkness.ts this changes three's own shaders: import it before any lit material is drawn (render/engine does).
import * as THREE from 'three';

/** how much of the ground they take (0..1), whether it rains on them, the time */
const pools = new Float32Array(4);

for (const k of ['standard', 'physical'] as const) (THREE.ShaderLib[k].uniforms as Record<string, THREE.IUniform>).pools = { value: pools };
const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
chunk.lights_pars_begin = `
#ifdef PUDDLES
uniform vec4 pools;
float poolWater = 0.0;
float poolHash( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float poolNoise( vec2 p ) {
  vec2 i = floor( p ), f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( poolHash( i ), poolHash( i + vec2( 1.0, 0.0 ) ), f.x ), mix( poolHash( i + vec2( 0.0, 1.0 ) ), poolHash( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
#endif
` + chunk.lights_pars_begin;
chunk.normal_fragment_maps += `
#ifdef PUDDLES
if ( pools.x > 0.0 && ( vec4( normal, 0.0 ) * viewMatrix ).y > 0.9 ) {
  vec2 q = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xz;
  float hollow = poolNoise( q * 0.38 + 11.3 ) * 0.62 + poolNoise( q * 1.05 + 4.1 ) * 0.28 + poolNoise( q * 3.1 ) * 0.1;
  float edge = 0.86 - pools.x * 0.5;
  float damp = smoothstep( edge - 0.12, edge, hollow ), water = smoothstep( edge, edge + 0.025, hollow );
  diffuseColor.rgb *= 1.0 - 0.3 * damp - 0.3 * water;
  // the stone between them is duller, so the lamps shine in the water and not all over the street
  roughnessFactor = mix( max( roughnessFactor, mix( 0.62, 0.42, damp ) ), 0.27, water );
  poolWater = water;
  #ifdef USE_FOG
    totalEmissiveRadiance += fogColor * 0.9 * water; // the murky sky in them
  #endif
  metalnessFactor = mix( metalnessFactor, 0.0, water );
  // the water is never quite still
  vec2 lean = vec2( poolNoise( q * 2.3 + pools.z * 0.25 ), poolNoise( q * 2.3 + 40.0 - pools.z * 0.22 ) ) * 0.05 - 0.025;
  if ( pools.y > 0.0 && water > 0.0 ) {
    // a drop somewhere in every cell now and then, and the ring it makes
    vec2 cell = floor( q * 1.8 ), own = vec2( poolHash( cell ), poolHash( cell + 7.7 ) );
    float t = pools.z * ( 0.8 + own.x * 0.5 ) + own.y * 9.0, life = fract( t );
    vec2 d = fract( q * 1.8 ) - 0.3 - 0.4 * vec2( poolHash( cell + floor( t ) ), poolHash( cell - floor( t ) ) );
    float far = length( d );
    lean += d / max( far, 0.01 ) * sin( ( far - life * 0.35 ) * 60.0 ) * ( 1.0 - smoothstep( 0.0, 0.07, abs( far - life * 0.35 ) ) ) * ( 1.0 - life ) * 0.2;
  }
  normal = normalize( mix( normal, ( viewMatrix * vec4( lean.x, 1.0, lean.y, 0.0 ) ).xyz, water ) );
}
#endif
`;
chunk.lights_fragment_end += `
#ifdef PUDDLES
if ( pools.x > 0.0 ) {
  // a wide soft shine instead of a white-hot spot
  vec3 shine = reflectedLight.directSpecular * ( 1.0 + poolWater * 3.0 );
  reflectedLight.directSpecular = shine / ( 1.0 + max( shine.r, max( shine.g, shine.b ) ) * mix( 2.4, 1.5, poolWater ) );
}
#endif
`;

/** the puddles of the map that is loaded now */
export function setPuddles(amount = 0, rain = false) { pools[0] = amount; pools[1] = rain ? 1 : 0; }
export function movePuddles(t: number) { pools[2] = t % 3600; }

/** water may stand on this material (the ground) */
export function pooled<T extends THREE.MeshStandardMaterial>(m: T): T { m.defines!.PUDDLES = ''; return m; }
