// What people wear and carry on top of their models: hats, a knitted scarf, glasses, and the cloth and leather they are
// made of. Hats are built round the middle of the skull, facing +z, for a grown man's head.
import * as THREE from 'three';

// ---------- materials ----------

/** a faint woven texture, shared by every cloth material as a bump map */
let weave: THREE.Texture | null = null;
function weaveTex(): THREE.Texture {
  if (weave) return weave;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    // a diagonal twill plus noise
    const v = 128 + 50 * Math.sin((x + y) * 1.6) + (Math.random() - 0.5) * 60;
    const i = (y * 64 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  weave = new THREE.CanvasTexture(c);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.repeat.set(6, 6);
  return weave;
}

const cache = new Map<string, THREE.MeshStandardMaterial>();
/** cloth: matte, smooth-shaded, with the weave bump; shared per colour */
export function cloth(color: THREE.ColorRepresentation, rough = 0.85, double = false): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color);
  const key = `c${c.getHexString()}${rough}${double}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, bumpMap: weaveTex(), bumpScale: 0.6, side: double ? THREE.DoubleSide : THREE.FrontSide });
    cache.set(key, m);
  }
  return m;
}
/** leather, metal, skin: no weave */
export function solid(color: THREE.ColorRepresentation, rough = 0.5, metal = 0): THREE.MeshStandardMaterial {
  const c = new THREE.Color(color);
  const key = `s${c.getHexString()}${rough}${metal}`;
  let m = cache.get(key);
  if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: rough, metalness: metal }); cache.set(key, m); }
  return m;
}
const darker = (c: THREE.ColorRepresentation, k = 0.62) => new THREE.Color(c).multiplyScalar(k);

export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
export function pivot(x: number, y: number, z: number, ...children: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (children.length) g.add(...children);
  return g;
}

// ---------- swept shapes (the animals' bodies and legs) ----------

/** one ring of a shell: height, radius, width/depth scale, a forward offset and the front opening (radians) */
export interface Ring { y: number; r: number; sx?: number; sz?: number; dz?: number; gap?: number }

/**
 * a surface swept through rings from bottom to top. `gap` leaves the front open (an unbuttoned coat);
 * angle 0 is +z, the way the figure faces. With `capTop`/`capBottom` the ends are closed to a point.
 */
export function shell(rings: Ring[], segs = 20): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  rings.forEach((rg, i) => {
    const gap = rg.gap ?? 0;
    for (let j = 0; j <= segs; j++) {
      const a = gap / 2 + (j / segs) * (Math.PI * 2 - gap);
      pos.push(Math.sin(a) * rg.r * (rg.sx ?? 1), rg.y, Math.cos(a) * rg.r * (rg.sz ?? 1) + (rg.dz ?? 0));
      uv.push(j / segs, i / (rings.length - 1));
    }
  });
  const w = segs + 1;
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segs; j++) {
    const a = i * w + j, b = a + 1, c = a + w, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** a rounded, tapered limb hanging down from its joint: radius r0 at the top, r1 at the bottom, `len` long */
export function limb(len: number, r0: number, r1: number, bulge = 1.04, sz = 1): THREE.BufferGeometry {
  const rm = ((r0 + r1) / 2) * bulge;
  return shell([
    { y: -len - r1 * 0.75, r: 0.001, sz },
    { y: -len - r1 * 0.5, r: r1 * 0.75, sz },
    { y: -len, r: r1, sz },
    { y: -len * 0.7, r: (rm + r1) / 2 * 1.02, sz },
    { y: -len * 0.4, r: rm, sz },
    { y: -len * 0.12, r: (rm + r0) / 2, sz },
    { y: 0, r: r0, sz },
    { y: r0 * 0.5, r: r0 * 0.75, sz },
    { y: r0 * 0.75, r: 0.001, sz },
  ], 20);
}

// ---------- headwear ----------

export type HatKind = 'none' | 'fedora' | 'cap' | 'beret' | 'scarf' | 'hood' | 'kerchief';

/** a lathe from a 2-D (radius, height) profile */
const lathe = (pts: [number, number][], segs = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);

export function hat(kind: HatKind, color: string, band = '#6a2a22'): THREE.Group {
  const g = new THREE.Group();
  const felt = solid(color, 0.75);
  felt.side = THREE.DoubleSide;
  if (kind === 'fedora') {
    // fitted to the skull (about 21 cm wide, 23 deep with the hair): the opening goes down over the hair to just above the
    // brows and ears, the crown clears the head by two fingers, and the brim is a hand's breadth, not a sombrero's
    const LONG = 1.08, h = new THREE.Group();
    const brimGeo = lathe([[0.108, 0], [0.13, -0.002], [0.15, -0.001], [0.166, 0.001], [0.171, 0.004], [0.166, 0.006], [0.15, 0.004], [0.13, 0.003], [0.108, 0.005]], 56);
    const p = brimGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z);
      const edge = THREE.MathUtils.smoothstep(r, 0.112, 0.175);
      // snap brim: down over the eyes, a little up at the sides and the back
      p.setY(i, p.getY(i) + edge * (0.012 * Math.sin(a) ** 2 + (Math.cos(a) > 0 ? -0.018 : 0.014) * Math.cos(a) ** 2));
      p.setZ(i, z * LONG);
    }
    brimGeo.computeVertexNormals();
    h.add(mesh(brimGeo, felt));
    const crownGeo = lathe([[0.112, 0], [0.1125, 0.03], [0.111, 0.055], [0.109, 0.08], [0.105, 0.1], [0.098, 0.115], [0.087, 0.125], [0.072, 0.13], [0.055, 0.131], [0.04, 0.131], [0.025, 0.131], [0.012, 0.131], [0, 0.131]], 56);
    const q = crownGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < q.count; i++) {
      const x = q.getX(i), y = q.getY(i), z = q.getZ(i), front = Math.max(0, z / 0.112);
      const up = THREE.MathUtils.smoothstep(y, 0.045, 0.131);
      // pinched at the front, a soft crease along the top, and the crown falls away toward the back
      q.setX(i, x * (1 - 0.3 * up * front));
      q.setY(i, y - up * (0.017 * Math.exp(-(x * x) / 0.0009) + 0.012 * THREE.MathUtils.smoothstep(-z, -0.03, 0.09)));
      q.setZ(i, z * LONG);
    }
    crownGeo.computeVertexNormals();
    h.add(mesh(crownGeo, felt));
    const b = mesh(lathe([[0.1135, 0.003], [0.114, 0.029]], 56), solid(band, 0.5));
    b.scale.z = LONG;
    h.add(b, mesh(new THREE.BoxGeometry(0.006, 0.024, 0.032), solid(band, 0.85), -0.115, 0.016, -0.008));
    // worn level with the brows, tipped a touch back so the eyes show
    h.position.y = 0.04;
    h.rotation.x = -0.07;
    g.add(h);
  } else if (kind === 'cap') {
    // a flat cap: a soft crown pulled forward over a short peak
    const geo = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      // full at the back, sloping down onto the peak in front
      p.setXYZ(i, x * 0.13, y * (0.128 - 0.03 * Math.max(0, z)), z * 0.152);
    }
    geo.computeVertexNormals();
    g.add(mesh(geo, felt, 0, 0.045, 0.004));
    const peak = mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.01, 32, 1, false, -Math.PI / 2, Math.PI), felt, 0, 0.05, 0.1);
    peak.rotation.x = 0.22;
    peak.scale.z = 0.85;
    g.add(peak, mesh(new THREE.SphereGeometry(0.011, 14, 10), felt, 0, 0.172, 0));
    // tipped back a little: the peak shades the eyes, it doesn't cover them (or the glasses)
    g.rotation.x = -0.2;
    g.position.y = 0.008;
  } else if (kind === 'beret') {
    const b = mesh(new THREE.SphereGeometry(0.16, 22, 12), felt, 0.02, 0.1, -0.006);
    b.scale.set(1.02, 0.43, 1.04); // (deep enough for the hair under it)
    b.rotation.z = 0.18;
    g.add(b);
    g.add(mesh(new THREE.TorusGeometry(0.118, 0.012, 6, 24), felt, 0.005, 0.06, 0).rotateX(Math.PI / 2 - 0.05));
    g.add(mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.02, 6), felt, 0.035, 0.172, 0));
  } else if (kind === 'kerchief') {
    // a headscarf drawn tight over the hair, from the hairline back and down behind the ears, tied at the nape
    const geo = new THREE.SphereGeometry(1, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), low = Math.max(0, 0.45 - y);
      // soft pleats gather toward the knot
      const pleat = 1 + 0.018 * Math.sin(Math.atan2(x, -z) * 14) * THREE.MathUtils.smoothstep(-z, 0.1, 0.9);
      p.setXYZ(i, x * 0.108 * pleat * (1 - low * 0.12), y * 0.118, z * 0.128 * pleat);
    }
    geo.computeVertexNormals();
    const k = mesh(geo, cloth(color, 0.9, true), 0, 0.025, -0.018);
    k.rotation.x = -0.5;
    g.add(k);
    g.add(mesh(new THREE.SphereGeometry(0.02, 18, 12), cloth(color, 0.9), 0, -0.085, -0.105));
    for (const s of [-1, 1]) {
      const tail = mesh(new THREE.ConeGeometry(0.022, 0.09, 14), cloth(color, 0.9), s * 0.02, -0.13, -0.11);
      tail.rotation.set(0.3, 0, Math.PI + s * 0.3);
      g.add(tail);
    }
  } else if (kind === 'hood') {
    g.add(mesh(new THREE.SphereGeometry(0.165, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.65), cloth(color, 0.9, true), 0, 0, -0.025));
  }
  if (kind !== 'kerchief' && kind !== 'fedora') g.scale.setScalar(0.9);
  const fitted = new THREE.Group();
  fitted.add(g);
  return fitted;
}

/** a knitted scarf wound round the neck, one end hanging in front; origin at the base of the neck */
export function scarf(color: string): THREE.Group {
  const g = new THREE.Group(), wool = cloth(color, 0.95);
  for (const [y, r, tilt] of [[0.0, 0.085, 0.3], [0.035, 0.078, 0.18]]) {
    const loop = mesh(new THREE.TorusGeometry(r, 0.03, 14, 36), wool, 0, y, 0.012);
    loop.scale.set(1.05, 1.15, 0.9);
    loop.rotation.x = Math.PI / 2 + tilt;
    g.add(loop);
  }
  const tail = mesh(new THREE.CapsuleGeometry(0.036, 0.2, 6, 14), wool, 0.045, -0.13, 0.125);
  tail.scale.z = 0.4;
  tail.rotation.set(-0.12, 0, 0.1);
  g.add(tail);
  return g;
}

/** round wire glasses; origin between the eyes, on the bridge of the nose */
export function glasses(): THREE.Group {
  const g = new THREE.Group(), wire = solid('#8a7a50', 0.3, 0.8);
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.TorusGeometry(0.021, 0.0016, 8, 28), wire, s * 0.032, 0, 0));
    const arm = mesh(new THREE.CylinderGeometry(0.0013, 0.0013, 0.1, 6), wire, s * 0.066, 0.004, -0.05);
    arm.rotation.set(Math.PI / 2, 0, s * -0.13);
    g.add(arm);
  }
  const bridge = mesh(new THREE.CylinderGeometry(0.0014, 0.0014, 0.022, 6), wire, 0, 0.004, 0.001);
  bridge.rotation.z = Math.PI / 2;
  g.add(bridge);
  return g;
}
