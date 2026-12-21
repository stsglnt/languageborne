// A sculpted head with a face, shared by the traveler and the townsfolk. Everything is procedural:
// a sphere pushed into a skull (jaw, chin, cheekbones, eye sockets, a flatter back), shading painted
// into vertex colours (eye shadows, stubble, lips, warm cheeks), then features as small meshes: nose,
// brow ridge, eyebrows, ears, eyes with lids that blink, a mouth, short hair. The head's origin is the
// centre of the skull; +z is the way it faces. Sizes are in metres, for a head about 0.25 m tall.
import * as THREE from 'three';

export interface FaceLook {
  skin?: string;
  hair?: string;
  /** 0 young … 1 old: deeper sockets, lines, greyer brows */
  age?: number;
  /** stubble (0..1) or a full beard */
  stubble?: number;
  beard?: boolean;
  /** hair on top (false under a hat) */
  hairTop?: boolean;
  /** round wire glasses */
  glasses?: boolean;
  /** makes each face a little different: nose, jaw, brow, eye spacing */
  seed?: number;
}

export interface Head {
  group: THREE.Group;
  /** blinks and tiny eye movements */
  update(t: number): void;
}

const R = 0.12;
/** how far the upper lids hang over the eyes at rest (radians of tilt forward; higher is more closed, about 1.45 shut) */
const LID = 0.32;

function rand(seed: number) {
  let s = (seed * 9301 + 49297) % 233280;
  return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
}

/** smooth falloff around a point, for sculpting and painting */
const blob = (p: THREE.Vector3, c: [number, number, number], r: number) => {
  const d = Math.hypot(p.x - c[0], p.y - c[1], p.z - c[2]) / r;
  return d >= 1 ? 0 : (1 - d * d) ** 2;
};

export function buildHead(look: FaceLook = {}): Head {
  const r = rand(Math.floor((look.seed ?? 1) * 1000) + 7);
  const age = look.age ?? 0.3;
  const jaw = 0.85 + r() * 0.25;      // jaw width
  const noseL = 0.85 + r() * 0.4;     // nose length
  const eyeX = 0.04 + r() * 0.006;    // half the distance between the eyes
  const browH = r() * 0.008;

  const skin = new THREE.Color(look.skin ?? '#c49478');
  const hairC = new THREE.Color(look.hair ?? '#2a2020');
  const group = new THREE.Group();

  // the skull: a sphere pushed into shape
  const geo = new THREE.SphereGeometry(R, 32, 24);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const v = new THREE.Vector3();
  const stub = look.beard ? 1 : look.stubble ?? 0.5;
  const stubbleC = skin.clone().lerp(hairC, look.beard ? 0.9 : 0.62);
  const lipC = skin.clone().lerp(new THREE.Color('#8a4a48'), 0.55);
  const shadowC = skin.clone().multiplyScalar(0.4);
  const cheekC = skin.clone().lerp(new THREE.Color('#c0645a'), 0.22);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const y = v.y / R, front = Math.max(0, v.z / R);
    // taller than wide
    v.y *= 1.12;
    v.x *= 0.88;
    // the lower half narrows into a jaw and a chin
    if (y < 0) {
      const k = -y;
      v.x *= 1 - 0.32 * k * (1.2 - jaw * 0.4);
      v.z *= 1 - 0.1 * k;
      v.z += 0.012 * k * front;                          // chin forward
      v.y -= 0.018 * k * front;                          // chin down
    }
    // a flatter face and a rounder back of the head
    if (v.z > 0) v.z *= 0.92; else v.z *= 1.06;
    // cheekbones out, temples in
    v.x += Math.sign(v.x) * 0.007 * blob(v, [Math.sign(v.x) * 0.075, -0.01, 0.06], 0.05);
    v.x -= Math.sign(v.x) * 0.006 * blob(v, [Math.sign(v.x) * 0.1, 0.05, 0.03], 0.05);
    // eye sockets
    for (const sx of [-1, 1]) v.z -= (0.01 + age * 0.004) * blob(v, [sx * eyeX, 0.012, 0.1], 0.034);
    pos.setXYZ(i, v.x, v.y, v.z);

    // paint
    const c = skin.clone();
    const socket = Math.max(blob(v, [-eyeX, 0.012, 0.1], 0.04), blob(v, [eyeX, 0.012, 0.1], 0.04));
    c.lerp(shadowC, Math.min(1, socket * (0.8 + age * 0.4)));
    const cheek = Math.max(blob(v, [-0.06, -0.025, 0.085], 0.04), blob(v, [0.06, -0.025, 0.085], 0.04));
    c.lerp(cheekC, cheek * 0.6);
    // stubble: jaw, chin, upper lip; not on the cheeks above the jawline
    const jawZone = THREE.MathUtils.smoothstep(-v.y, 0.015, 0.06) * THREE.MathUtils.smoothstep(v.z, -0.02, 0.04);
    const lipZone = blob(v, [0, -0.045, 0.11], 0.035);
    c.lerp(stubbleC, Math.min(1, (jawZone + lipZone * 0.8) * stub) * 0.92);
    const lips = blob(v, [0, -0.06, 0.112], 0.022) * (1 - (look.beard ? 0.7 : 0));
    c.lerp(lipC, lips * 0.85);
    // the back and top under hair are darker (the hair shell covers most of it)
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });
  const skull = new THREE.Mesh(geo, skinMat);
  skull.castShadow = true;
  group.add(skull);

  const flatSkin = new THREE.MeshStandardMaterial({ color: skin, roughness: 0.6 });
  const shade = new THREE.MeshStandardMaterial({ color: skin.clone().multiplyScalar(0.8), roughness: 0.7 });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairC, roughness: 0.95, flatShading: true });
  /** a shell of hair over part of the skull, lumpy so it reads as hair and not a helmet */
  const hairShell = (rad: number, phiStart: number, phiLen: number, thetaLen: number, lump: number) => {
    const g = new THREE.SphereGeometry(rad, 22, 12, phiStart, phiLen, 0, thetaLen);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      // strands: ridges running front to back, plus a little noise
      const n = 1 + lump * (Math.sin(Math.atan2(v.x, v.y) * 22) * 0.5 + (r() - 0.5));
      p.setXYZ(i, v.x * n, v.y * n, v.z * n);
    }
    g.computeVertexNormals();
    return new THREE.Mesh(g, hairMat);
  };
  const browMat = new THREE.MeshStandardMaterial({ color: hairC.clone().lerp(new THREE.Color('#bdb6ad'), age * 0.7), roughness: 0.9 });
  const add = (m: THREE.Mesh, x: number, y: number, z: number) => { m.position.set(x, y, z); group.add(m); return m; };

  // nose: a bridge, a tip and the wings of the nostrils
  const bridge = add(new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.016, 0.05 * noseL, 6), flatSkin), 0, -0.005, 0.108);
  bridge.rotation.x = -0.35;
  add(new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), flatSkin), 0, -0.03 * noseL, 0.118 + 0.004 * noseL);
  for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), shade), sx * 0.011, -0.033 * noseL, 0.11);

  // brow ridge and eyebrows
  const ridge = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.07, 4, 8), flatSkin), 0, 0.028 + browH, 0.097);
  ridge.rotation.z = Math.PI / 2;
  ridge.scale.set(1, 1, 0.7);
  for (const sx of [-1, 1]) {
    const brow = add(new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.006, 0.008), browMat), sx * eyeX, 0.032 + browH, 0.105);
    brow.rotation.z = sx * -0.12;          // a little down at the outer ends: tired, not angry
    brow.rotation.y = sx * -0.35;          // follows the curve of the forehead
  }

  // eyes: white, iris, a lid that blinks and a glint that catches the light
  const white = new THREE.MeshStandardMaterial({ color: '#e6ded2', roughness: 0.3 });
  const iris = new THREE.MeshStandardMaterial({ color: '#2e2a26', roughness: 0.2 });
  const glintMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const lids: THREE.Mesh[] = [];
  const irises: THREE.Mesh[] = [];
  for (const sx of [-1, 1]) {
    const eye = add(new THREE.Mesh(new THREE.SphereGeometry(0.0105, 12, 10), white), sx * eyeX, 0.012, 0.092);
    eye.scale.set(1.3, 0.62, 0.6);
    const ir = add(new THREE.Mesh(new THREE.SphereGeometry(0.0062, 10, 8), iris), sx * eyeX, 0.011, 0.0965);
    ir.scale.set(1, 1, 0.5);
    irises.push(ir);
    add(new THREE.Mesh(new THREE.SphereGeometry(0.0012, 4, 3), glintMat), sx * eyeX + 0.0018, 0.0135, 0.0998);
    // the upper lid: half a shell that comes down over the eye; heavy lids for a tired detective
    const lid = add(new THREE.Mesh(new THREE.SphereGeometry(0.0122, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), shade), sx * eyeX, 0.012, 0.092);
    lid.scale.set(1.32, 0.75, 0.72);
    lid.rotation.x = LID;
    lids.push(lid);
    // a crease under the eye, deeper with age
    const bag = add(new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0018, 4, 10, Math.PI * 0.8), shade), sx * eyeX, 0.004, 0.1);
    bag.rotation.z = Math.PI + Math.PI * 0.1;
    bag.scale.set(1.2, 0.6 + age * 0.4, 1);
  }

  // mouth: a dark line with a slight downturn, and a lower lip
  const mouthMat = new THREE.MeshStandardMaterial({ color: '#3a2220', roughness: 0.8 });
  const mouth = add(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0022, 4, 12, Math.PI * 0.42), mouthMat), 0, -0.088, 0.1);
  mouth.rotation.z = Math.PI / 2 - Math.PI * 0.21;
  const lower = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.005, 0.02, 4, 8), new THREE.MeshStandardMaterial({ color: lipC, roughness: 0.5 })), 0, -0.067, 0.104);
  lower.rotation.z = Math.PI / 2;

  // ears
  for (const sx of [-1, 1]) {
    const ear = add(new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), flatSkin), sx * 0.104, 0.0, -0.005);
    ear.scale.set(0.35, 1, 0.7);
    ear.rotation.y = sx * 0.3;
    const inner = add(new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), shade), sx * 0.108, 0.0, 0.0);
    inner.scale.set(0.3, 1, 0.6);
  }

  // hair: the back and sides always (it shows under a hat brim), the top when bare-headed
  const back = add(hairShell(R * 1.03, Math.PI / 2 + 1.05, Math.PI * 2 - 2.1, Math.PI * 0.64, 0.02), 0, 0.006, -0.006);
  back.scale.set(0.9, 1.12, 0.98);
  for (const sx of [-1, 1]) {
    const burn = add(new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.04, 0.022), hairMat), sx * 0.1, 0.022, 0.03);
    burn.rotation.y = sx * 0.3;
  }
  if (look.hairTop) {
    // fitted to the skull, tilted back so the hairline sits high on the forehead and low at the nape
    const top = add(hairShell(R * 1.04, 0, Math.PI * 2, Math.PI * 0.46, 0.035), 0, 0.004, -0.008);
    top.scale.set(0.9, 1.13, 1.0);
    top.rotation.x = -0.32;
    if (age < 0.6) {
      // a side parting: a fringe swept across
      const fringe = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.012, 0.06, 4, 8), hairMat), 0.012, 0.088, 0.072);
      fringe.rotation.z = Math.PI / 2 - 0.25;
    } else {
      // older: hair pinned up in a bun at the back
      add(new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), hairMat), 0, 0.07, -0.1);
    }
  }
  if (look.beard) {
    const beard = add(new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), hairMat), 0, -0.05, 0.045);
    beard.scale.set(1.15, 1.1, 1);
  }
  if (look.glasses) {
    const wire = new THREE.MeshStandardMaterial({ color: '#b8a77a', roughness: 0.3, metalness: 0.8 });
    for (const sx of [-1, 1]) add(new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.0015, 4, 16), wire), sx * eyeX, 0.012, 0.114);
    const b = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0012, 0.0012, eyeX * 2 - 0.038, 4), wire), 0, 0.016, 0.116);
    b.rotation.z = Math.PI / 2;
  }

  // neck
  const neck = add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.058, 0.1, 10), flatSkin), 0, -0.135, -0.012);
  neck.castShadow = true;

  // a slow blink every few seconds, and eyes that drift a little
  let nextBlink = 1 + r() * 3, blinkAt = -1;
  return {
    group,
    update(t) {
      if (t > nextBlink) { blinkAt = t; nextBlink = t + 2.5 + r() * 4; }
      const b = blinkAt >= 0 ? Math.max(0, 1 - Math.abs(t - blinkAt - 0.07) / 0.07) : 0;
      for (const l of lids) l.rotation.x = LID + b * (1.45 - LID);
      const look = Math.sin(t * 0.37) * 0.0015;
      irises.forEach((ir, i) => { ir.position.x = (i ? 1 : -1) * eyeX + look; });
    },
  };
}
