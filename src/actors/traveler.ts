// The player: a lone traveler in a long trench coat and a fedora, built from simple shapes so the silhouette
// reads from the isometric angle (wide hat brim, flared coat hem, long cane). Animation is procedural:
// idle (breathing, coat sway), walk (legs, arms, coat flare), dodge (low lunge with coat streaming back) and
// attack (wind-up, a cane swing with a light trail, recovery).
import * as THREE from 'three';
import { buildHead, type Head } from './face';

export type Pose = 'idle' | 'walk' | 'dodge' | 'attack';

const coatMat = new THREE.MeshStandardMaterial({ color: 0x9a7b55, roughness: 0.7, flatShading: true });
const coatDark = new THREE.MeshStandardMaterial({ color: 0x5e4a33, roughness: 0.8, flatShading: true });
const hatMat = new THREE.MeshStandardMaterial({ color: 0x1c1822, roughness: 0.6, flatShading: true });
const bandMat = new THREE.MeshStandardMaterial({ color: 0x8a3a2a, roughness: 0.5, flatShading: true });
const skinMat = new THREE.MeshStandardMaterial({ color: 0xb98a70, roughness: 0.7, flatShading: true });
const trouserMat = new THREE.MeshStandardMaterial({ color: 0x17141c, roughness: 0.8, flatShading: true });
const shoeMat = new THREE.MeshStandardMaterial({ color: 0x0b0a0e, roughness: 0.3, metalness: 0.3, flatShading: true });
const caneMat = new THREE.MeshStandardMaterial({ color: 0x101014, roughness: 0.25, metalness: 0.6, flatShading: true });

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** a pivot group at (x, y, z) holding `child` hung below it */
function pivot(x: number, y: number, z: number, ...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(...children);
  return g;
}

export class Traveler {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private hips: THREE.Group;
  private torso: THREE.Group;
  private legL: THREE.Group; private legR: THREE.Group;
  private armL: THREE.Group; private armR: THREE.Group;
  private skirt: THREE.Group;
  private head: THREE.Group;
  private face: Head;
  private trail: THREE.Mesh;
  private trailMat: THREE.MeshBasicMaterial;
  private t = 0;
  private walkPhase = 0;
  private walkAmt = 0;
  pose: Pose = 'idle';
  /** 0..1 progress through the current dodge or attack */
  action = 0;

  constructor() {
    this.root.add(this.body);

    // legs: pivot at the hip, the leg hangs down
    const leg = () => pivot(0, 0, 0,
      mesh(new THREE.BoxGeometry(0.15, 0.82, 0.17), trouserMat, 0, -0.41, 0),
      mesh(new THREE.BoxGeometry(0.16, 0.1, 0.3), shoeMat, 0, -0.84, 0.05));
    this.legL = leg(); this.legL.position.set(-0.11, 0.9, 0);
    this.legR = leg(); this.legR.position.set(0.11, 0.9, 0);

    this.hips = pivot(0, 0, 0, this.legL, this.legR);

    // coat: upper body, then a flared skirt pivoting at the waist so it swings and flares
    const upper = mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.62, 7), coatMat, 0, 1.26, 0);
    upper.scale.z = 0.78;
    const belt = mesh(new THREE.CylinderGeometry(0.275, 0.275, 0.07, 7), coatDark, 0, 0.98, 0);
    belt.scale.z = 0.8;
    const skirtMesh = mesh(new THREE.CylinderGeometry(0.28, 0.42, 0.78, 8, 1, true), coatMat, 0, -0.39, 0);
    skirtMesh.scale.z = 0.82;
    (skirtMesh.material as THREE.Material).side = THREE.DoubleSide;
    // the back vent and lapels, darker, give the coat a front and a back
    const vent = mesh(new THREE.BoxGeometry(0.04, 0.6, 0.02), coatDark, 0, -0.42, -0.32);
    this.skirt = pivot(0, 0.98, 0, skirtMesh, vent);
    // a turned-up collar, open at the front so the face shows
    const collar = mesh(new THREE.CylinderGeometry(0.17, 0.25, 0.2, 10, 1, true, 0.75, Math.PI * 2 - 1.5), coatDark, 0, 1.6, -0.02);
    (collar.material as THREE.Material).side = THREE.DoubleSide;
    collar.scale.z = 0.8;
    const lapel = mesh(new THREE.BoxGeometry(0.2, 0.36, 0.03), coatDark, 0, 1.34, 0.2);
    lapel.rotation.x = -0.12;

    // arms: pivot at the shoulder
    const arm = (withCane: boolean) => {
      const parts: THREE.Object3D[] = [
        mesh(new THREE.CylinderGeometry(0.075, 0.085, 0.62, 6), coatMat, 0, -0.31, 0),
        mesh(new THREE.SphereGeometry(0.06, 6, 4), skinMat, 0, -0.66, 0.02),
      ];
      if (withCane) {
        const cane = new THREE.Group();
        cane.position.set(0, -0.66, 0.04);
        cane.add(mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.95, 5), caneMat, 0, -0.3, 0.12));
        const crook = mesh(new THREE.TorusGeometry(0.06, 0.018, 4, 8, Math.PI), caneMat, 0, 0.17, 0.15);
        crook.rotation.y = Math.PI / 2;
        cane.add(crook);
        cane.rotation.x = 0.35;
        parts.push(cane);
      }
      return pivot(0, 0, 0, ...parts);
    };
    this.armL = arm(false); this.armL.position.set(-0.3, 1.52, 0);
    this.armR = arm(true); this.armR.position.set(0.3, 1.52, 0);

    // head and fedora: a wide brim and a pinched crown make the shape you recognise at a glance;
    // under it a lean, stubbled face with heavy lids (see face.ts)
    this.face = buildHead({ skin: '#b98a70', hair: '#241c17', age: 0.45, stubble: 0.75, seed: 3 });
    const headMesh = this.face.group;
    headMesh.position.set(0, 0.1, 0.01);
    const brim = mesh(new THREE.CylinderGeometry(0.3, 0.31, 0.025, 12), hatMat, 0, 0.17, 0);
    brim.rotation.x = 0.06;
    const crown = mesh(new THREE.CylinderGeometry(0.135, 0.165, 0.17, 8), hatMat, 0, 0.27, 0);
    const pinch = mesh(new THREE.BoxGeometry(0.06, 0.02, 0.2), hatMat, 0, 0.36, -0.01);
    const band = mesh(new THREE.CylinderGeometry(0.168, 0.168, 0.04, 8), bandMat, 0, 0.205, 0);
    this.head = pivot(0, 1.62, 0, headMesh, brim, crown, pinch, band);

    this.torso = pivot(0, 0, 0, upper, belt, collar, lapel, this.armL, this.armR, this.head);
    this.body.add(this.hips, this.skirt, this.torso);

    // the attack's light trail: an arc shown during the swing
    this.trailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x3ef0ff).multiplyScalar(1.8), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending });
    // flat on the ground plane the ring's angle -90° points along +z, the way he faces:
    // centre the arc there so the slash sweeps across the front of him
    const arc = Math.PI * 0.8;
    this.trail = new THREE.Mesh(new THREE.RingGeometry(0.55, 1.2, 20, 1, -Math.PI / 2 - arc / 2, arc), this.trailMat);
    this.trail.rotation.x = -Math.PI / 2;
    this.trail.position.y = 1.0;
    this.root.add(this.trail);
  }

  /** advance the animation; `speed` is ground speed in m/s */
  update(dt: number, speed: number) {
    this.t += dt;
    const t = this.t;
    this.face.update(t);
    const target = this.pose === 'walk' ? Math.min(1, speed / 3.6) : 0;
    this.walkAmt += (target - this.walkAmt) * Math.min(1, dt * 10);
    this.walkPhase += dt * (2.2 + speed * 1.55);
    const w = this.walkAmt, s = Math.sin(this.walkPhase);

    // idle breathing and a slow coat sway are always there underneath
    const breath = Math.sin(t * 1.7) * 0.012;
    this.torso.scale.y = 1 + breath;
    this.torso.position.y = 0;
    this.head.rotation.y = Math.sin(t * 0.35) * 0.18 * (1 - w);

    this.legL.rotation.x = s * 0.62 * w;
    this.legR.rotation.x = -s * 0.62 * w;
    this.armL.rotation.x = -s * 0.42 * w;
    this.armR.rotation.x = s * 0.3 * w - 0.08;
    this.armL.rotation.z = 0.06; this.armR.rotation.z = -0.06;
    this.body.position.y = Math.abs(Math.cos(this.walkPhase)) * 0.045 * w;
    this.body.rotation.x = 0.06 * w;
    this.body.rotation.z = 0;
    this.torso.rotation.y = s * 0.08 * w;
    // the hem trails behind when walking, flutters a little, sways at rest
    this.skirt.rotation.x = -0.22 * w + Math.sin(this.walkPhase * 2) * 0.05 * w + Math.sin(t * 0.9) * 0.025;
    this.skirt.rotation.z = Math.sin(t * 0.7) * 0.03 * (1 - w);
    this.trailMat.opacity = Math.max(0, this.trailMat.opacity - dt * 5);

    if (this.pose === 'dodge') this.dodgePose(this.action);
    if (this.pose === 'attack') this.attackPose(this.action);
  }

  /** low lunge: crouch, lean into the move, the coat streams out behind */
  private dodgePose(p: number) {
    const k = Math.sin(Math.min(1, p) * Math.PI);
    this.body.position.y = -0.28 * k;
    this.body.rotation.x = 0.55 * k;
    this.legL.rotation.x = -0.9 * k;
    this.legR.rotation.x = 0.7 * k;
    this.armL.rotation.x = 0.6 * k;
    this.armR.rotation.x = 0.8 * k;
    this.skirt.rotation.x = -0.95 * k;
    this.head.rotation.y = 0;
  }

  /** wind-up (0–0.3), swing (0.3–0.55), recover */
  private attackPose(p: number) {
    const wind = Math.min(1, p / 0.3);
    const swing = THREE.MathUtils.clamp((p - 0.3) / 0.25, 0, 1);
    const rec = THREE.MathUtils.clamp((p - 0.55) / 0.45, 0, 1);
    const sw = swing * swing * (3 - 2 * swing);
    this.torso.rotation.y = (0.75 * wind - 1.5 * sw) * (1 - rec);
    this.armR.rotation.x = (-2.1 * wind + 2.2 * sw) * (1 - rec);
    this.armR.rotation.z = (-0.5 * wind - 0.4 * sw) * (1 - rec) - 0.06;
    this.body.rotation.x = (0.08 + 0.18 * sw) * (1 - rec);
    this.legL.rotation.x = -0.35 * sw * (1 - rec);
    this.legR.rotation.x = 0.25 * sw * (1 - rec);
    this.skirt.rotation.x = -0.3 * sw * (1 - rec);
    if (swing > 0 && swing < 1) this.trailMat.opacity = 0.75;
  }
}
