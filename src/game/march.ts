// The Silent on parade: blocks of men in black coats who march to and fro (`marches` on a map). They want nothing from him.
// They stop as one when he stands in their way, and every head turns after him when he comes near.
// One man is animated for a whole block and all the others are drawn from his bones: perfect step costs next to nothing.
import * as THREE from 'three';
import { audio } from '../audio/audio';
import { Actor } from '../actors/people';
import { silentHead, SILENT_TINT } from '../actors/models';
import { Drill, lengthOf, widthOf, type MarchDef } from '../systems/march';
import type { Box, Collision } from '../world/collision';

/** metres from the block's edge at which they notice him; how far they turn their heads (radians) */
const NOTICE = 4.5, TURN_HEAD = 1.15;
/** metres at which their boots can no longer be heard */
const HEARD = 24;

class Block {
  readonly root = new THREE.Group();
  readonly drill: Drill;
  /** nobody walks through them */
  private box: Box = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, low: true };
  private man = new Actor('traveler', { tint: SILENT_TINT, ownMaterials: true });
  private glow = new THREE.MeshBasicMaterial();
  private figures: THREE.SkinnedMesh[][] = [];
  private worn: { from: THREE.Mesh; all: THREE.InstancedMesh }[] = [];
  private gaze = 0;
  private stare = 0;
  private foot = 0;
  private eyes: THREE.Object3D[] = [];
  private side = new THREE.Vector3();
  private m = new THREE.Matrix4();
  private spots: THREE.Matrix4[];

  constructor(def: MarchDef, collision: Collision) {
    this.drill = new Drill(def);
    this.spots = this.drill.places.map(() => new THREE.Matrix4());
    collision.boxes.push(this.box);
    this.settle();
    const { man, root } = this;
    root.add(man.root);
    const head = silentHead(man, this.glow);
    this.eyes = head[0].children;
    man.whenReady(() => {
      // he himself is never seen, only his bones are used
      man.body.visible = false;
      const skins: THREE.SkinnedMesh[] = [];
      man.body.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) skins.push(o as THREE.SkinnedMesh); });
      // (lashes and loose hair don't show under the hats)
      for (const s of skins.filter(s => (s.material as THREE.Material).name !== 'opacity')) {
        this.figures.push(this.spots.map(() => {
          const f = new THREE.SkinnedMesh(s.geometry, s.material);
          f.bindMode = THREE.DetachedBindMode;
          f.bind(s.skeleton, s.bindMatrix);
          // the bones stand at the origin: what they give is already the place inside the figure
          f.bindMatrixInverse.identity();
          f.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.25);
          f.matrixAutoUpdate = false;
          f.castShadow = f.receiveShadow = true;
          root.add(f);
          return f;
        }));
      }
      for (const thing of head) thing.traverse(o => {
        const from = o as THREE.Mesh;
        if (!from.isMesh) return;
        const all = new THREE.InstancedMesh(from.geometry, from.material, this.spots.length);
        all.frustumCulled = false;
        all.castShadow = from.castShadow;
        this.worn.push({ from, all });
        root.add(all);
      });
    });
  }

  /** the ground they take up now, and where each of them stands */
  private settle() {
    const { drill: d, box } = this, x = Math.abs(Math.sin(d.yaw)) > 0.7 || d.def.from[1] === d.def.to[1];
    const w = (x ? lengthOf(d.def) : widthOf(d.def)) / 2, h = (x ? widthOf(d.def) : lengthOf(d.def)) / 2;
    box.minX = d.x - w; box.maxX = d.x + w; box.minZ = d.z - h; box.maxZ = d.z + h;
    this.spots.forEach((m, i) => { const [px, pz] = d.at(i); m.makeRotationY(d.yaw).setPosition(px, 0, pz); });
  }

  distance(p: THREE.Vector3) { const b = this.box; return Math.hypot(Math.max(b.minX - p.x, 0, p.x - b.maxX), Math.max(b.minZ - p.z, 0, p.z - b.maxZ)); }

  update(dt: number, him: THREE.Vector3, people: [number, number][], quiet: boolean) {
    const { drill: d, man } = this, going = d.speed > 0.4;
    d.update(dt, people);
    this.settle();
    man.update(dt, d.speed);
    if (!man.ready) return;

    // every head follows him, all by the same angle
    const far = this.distance(him), sees = far < NOTICE, k = 1 - Math.exp(-dt * 4);
    const to = Math.atan2(him.x - d.x, him.z - d.z) - d.yaw, angle = Math.atan2(Math.sin(to), Math.cos(to));
    this.gaze += ((sees && Math.abs(angle) < 2.3 ? THREE.MathUtils.clamp(angle, -TURN_HEAD, TURN_HEAD) : 0) - this.gaze) * k;
    this.stare += ((sees ? (d.held ? 1 : 0.45) : 0) - this.stare) * k;
    this.glow.color.setRGB(1, 0.16, 0.25).multiplyScalar(2 + this.stare * 3);
    man.root.updateWorldMatrix(true, true);
    man.turn('Neck', Actor.Y, this.gaze * 0.4);
    man.turn('Head', Actor.Y, this.gaze * 0.6);
    // chins up: from above, the brims would hide the eyes
    const up = Math.min(1, this.stare * 1.6);
    man.turn('Head', this.side.set(Math.cos(this.gaze), 0, -Math.sin(this.gaze)), -0.42 * up);
    for (const e of this.eyes) e.scale.setScalar(1 + 0.9 * up);
    man.root.updateMatrixWorld(true);

    for (const row of this.figures) row.forEach((f, i) => { f.matrix.copy(this.spots[i]); f.matrixWorldNeedsUpdate = true; });
    for (const { from, all } of this.worn) {
      this.spots.forEach((m, i) => all.setMatrixAt(i, this.m.multiplyMatrices(m, from.matrixWorld)));
      all.instanceMatrix.needsUpdate = true;
    }

    // all the boots come down at once, and once more when they halt
    const level = Math.max(0, 1 - far / HEARD) ** 1.5 * (quiet ? 0.35 : 1), foot = Math.floor(man.step * 2);
    if (level > 0.02 && ((going && foot !== this.foot) || (going && d.speed <= 0.4))) audio.play('march', level);
    this.foot = foot;
  }
}

export class Marches {
  readonly root = new THREE.Group();
  private blocks: Block[];

  constructor(defs: MarchDef[], collision: Collision, light: boolean) {
    // a weaker device gets shorter columns
    this.blocks = defs.map(d => new Block(light ? { ...d, ranks: Math.max(2, Math.ceil(d.ranks / 2)) } : d, collision));
    this.root.add(...this.blocks.map(b => b.root));
  }

  /** is this spot under their boots, or about to be? Then other people wait */
  taken(p: THREE.Vector3) { return this.blocks.some(b => b.distance(p) < 0.4); }

  /** `people`: everybody they stop for, him included */
  update(dt: number, him: THREE.Vector3, people: THREE.Vector3[], quiet: boolean) {
    const at = people.map((p): [number, number] => [p.x, p.z]);
    for (const b of this.blocks) b.update(dt, him, at, quiet);
  }
}
