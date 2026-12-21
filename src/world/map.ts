// A map is data (content/maps/<id>.yaml): its size, where the player starts, the props it is built from and
// trigger zones (camera moments now; doors, dialogue and boss arenas later). This turns one into a scene.
import * as THREE from 'three';
import type { Engine, LightAnchor } from '../render/engine';
import type { Occlusion } from '../render/occlusion';
import { Collision } from './collision';
import { buildProp, type PropDef } from './props';

export interface TriggerDef {
  id: string;
  /** [x, z] centre and radius in metres */
  at: [number, number];
  radius: number;
  kind: 'camera';
  /** camera: where to look (a far landmark) or nothing for a shot behind the player */
  lookAt?: [number, number, number];
  /** seconds to hold the shot before returning to the isometric view */
  hold?: number;
  /** fire only the first time (default true) */
  once?: boolean;
}

export interface MapDef {
  id: string;
  name: string;
  /** [width, depth] of the walkable diorama, centred on the origin */
  size: [number, number];
  spawn: { at: [number, number]; facing?: number };
  props: PropDef[];
  triggers?: TriggerDef[];
}

export interface LoadedMap {
  def: MapDef;
  root: THREE.Group;
  collision: Collision;
  anchors: LightAnchor[];
  update: (t: number, dt: number) => void;
  dispose: () => void;
}

export function loadMap(def: MapDef, engine: Engine, occlusion: Occlusion): LoadedMap {
  const root = new THREE.Group();
  root.name = def.id;
  const collision = new Collision();
  const [w, d] = def.size;
  collision.bounds = { minX: -w / 2 + 0.4, maxX: w / 2 - 0.4, minZ: -d / 2 + 0.4, maxZ: d / 2 - 0.4 };
  const anchors: LightAnchor[] = [];
  const updates: ((t: number, dt: number) => void)[] = [];
  for (const p of def.props) {
    const built = buildProp(p);
    root.add(built.root);
    collision.boxes.push(...built.colliders);
    anchors.push(...built.anchors);
    if (built.occluder) occlusion.add(built.root);
    if (built.update) updates.push(built.update);
  }
  engine.scene.add(root);
  engine.addAnchors(anchors);
  return {
    def, root, collision, anchors,
    update: (t, dt) => { for (const u of updates) u(t, dt); },
    dispose: () => {
      engine.scene.remove(root);
      engine.clearAnchors();
      occlusion.clear();
      root.traverse(o => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
      });
    },
  };
}
