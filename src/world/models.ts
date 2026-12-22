// Ready-made models for the maps (scripts/props; licences in public/models/LICENSE.txt): the bench and the carriage.
// A prop exists at once and its model appears when the file has arrived; files are fetched once and shared.
import * as THREE from 'three';
import { loader } from '../actors/people';
import { file, release } from '../platform/files';

const urls = import.meta.glob('./models/*.glb', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const models = new Map<string, Promise<THREE.Group>>();

function model(name: 'bench' | 'train'): Promise<THREE.Group> {
  let p = models.get(name);
  if (!p) {
    const url = urls[`./models/${name}.glb`];
    p = file(url).then(b => loader.parseAsync(b, '')).finally(() => release(url)).then(g => {
      g.scene.traverse(o => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        const mat = m.material as THREE.MeshStandardMaterial;
        m.receiveShadow = true;
        m.castShadow = !mat.transparent;
        for (const t of [mat.map, mat.normalMap]) if (t) t.anisotropy = 4;
      });
      return g.scene as THREE.Group;
    });
    p.catch(() => models.delete(name)); // a failed download may be tried again
    models.set(name, p);
  }
  return p;
}

/** a bench 1.8 m long, facing +z; `length` stretches it */
export function bench(host: THREE.Group, length: number) {
  model('bench').then(m => { const b = m.clone(); b.scale.x = length / 1.8; host.add(b); }).catch(e => console.warn(e));
}

/** The metro carriage along x, its doors on +z, its floor at the platform's height. What the arrival moves is here. */
export class Carriage {
  /** resolves true once the model stands there, false if it could not be fetched */
  readonly ready: Promise<boolean>;
  /** the platform doors' middles, along the carriage */
  readonly doors = [-8.08, -2.7, 2.67, 8.02];
  private leaves = new Map<string, THREE.Object3D>();
  /** light of their own that the things inside have (its lamps are not real lights) */
  private lit = { value: 0.3 };
  /** nothing west of this is drawn: the train comes out of the tunnel's mouth, not through the wall */
  private mouth = { value: -1e4 };
  private lamps: THREE.MeshStandardMaterial | null = null;

  constructor(readonly root: THREE.Group, tint: THREE.ColorRepresentation) {
    const dark = this.patch(new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.8, metalness: 0.3 }));
    const steel = this.patch(new THREE.MeshStandardMaterial({ color: 0x4a4d55, roughness: 0.4, metalness: 0.7 }));
    const part = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); root.add(o); return o; };
    // what the model lacks: the frame underneath, two bogies, wheels
    part(new THREE.BoxGeometry(21, 0.3, 2.2), dark, 0, -0.26, 0);
    for (const x of [-7.6, 7.6]) {
      part(new THREE.BoxGeometry(3, 0.3, 1.9), dark, x, -0.55, 0);
      for (const dx of [-1, 1]) for (const z of [-0.72, 0.72]) part(new THREE.CylinderGeometry(0.4, 0.4, 0.12, 20), steel, x + dx, -0.6, z).rotation.x = Math.PI / 2;
    }
    this.ready = model('train').then(m => {
      const car = m.clone();
      const own = new Map<THREE.Material, THREE.MeshStandardMaterial>();
      car.traverse(o => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const from = mesh.material as THREE.MeshStandardMaterial;
        let mat = own.get(from);
        if (!mat) {
          mat = this.patch(from.clone(), !['outside', 'glass'].includes(from.name));
          if (from.name === 'outside' || from.name === 'door') mat.color.set(tint);
          if (from.name === 'inside') { this.lamps = mat; mat.emissiveIntensity = 0.6; }
          own.set(from, mat);
        }
        mesh.material = mat;
      });
      for (const k of this.doors.keys()) for (const s of ['l', 'r']) { const leaf = car.getObjectByName(`door-${k}-${s}`); if (leaf) this.leaves.set(k + s, leaf); }
      root.add(car);
      return true;
    }).catch(e => { console.warn(e); return false; });
  }

  private patch<T extends THREE.MeshStandardMaterial>(m: T, inside = false): T {
    m.onBeforeCompile = sh => {
      sh.uniforms.mouth = this.mouth;
      sh.uniforms.lit = this.lit;
      sh.fragmentShader = 'uniform float mouth, lit;\n' + sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          if ( ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).x < mouth ) discard;`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>' + (inside ? '\ntotalEmissiveRadiance += diffuseColor.rgb * lit;' : ''));
    };
    m.customProgramCacheKey = () => (inside ? 'carriage-in' : 'carriage');
    return m;
  }

  /** open a door: 0 shut … 1 open. The leaves come out a little and slide along the side */
  door(k: number, open: number) {
    for (const [s, dir] of [['l', -1], ['r', 1]] as const) {
      const leaf = this.leaves.get(k + s);
      if (leaf) leaf.position.set(this.doors[k] + dir * 0.55 * open, leaf.position.y, 0.05 * Math.min(1, open * 8));
    }
  }
  /** how bright it is inside (1 = as usual) */
  light(k: number) { this.lit.value = 0.3 * k; if (this.lamps) this.lamps.emissiveIntensity = 0.6 * k; }
  /** hide what is still west of the tunnel's mouth at x; null shows everything */
  tunnel(x: number | null) { this.mouth.value = x ?? -1e4; }
}
