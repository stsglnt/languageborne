// What people wear and carry on top of their models: hats, a knitted scarf, glasses, and the cloth and leather they are
// made of. Hats are built round the middle of the skull, facing +z, for a grown man's head.
import * as THREE from 'three';

// ---------- materials ----------

/** a faint woven texture, shared by every cloth material as a bump map */
let weave: THREE.Texture | null = null;
function weaveTex(): THREE.Texture {
  if (weave) return weave;
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    // a diagonal twill plus noise
    const i = (y * 64 + x) * 4;
    data.fill(128 + 50 * Math.sin((x + y) * 1.6) + (Math.random() - 0.5) * 60, i, i + 3);
    data[i + 3] = 255;
  }
  weave = new THREE.DataTexture(data, 64, 64);
  weave.magFilter = THREE.LinearFilter;
  weave.minFilter = THREE.LinearMipmapLinearFilter;
  weave.generateMipmaps = weave.needsUpdate = true;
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

export type HatKind = 'none' | 'fedora' | 'cap' | 'beret' | 'scarf' | 'hood' | 'kerchief' | 'bobble';
/** the yellow of Kuba's hat: nothing else in the story has it (docs/story-twist.md, 9) */
export const KUBA = '#d9a30f';

/** a lathe from a 2-D (radius, height) profile */
const lathe = (pts: [number, number][], segs = 28) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segs);

/** a surface over a grid of `rows` × `cols` points going once round the head (column 0 and the last one meet at the back) */
function round(rows: number, cols: number, at: (v: number, a: number) => [number, number, number]): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [], w = cols + 1;
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) {
    pos.push(...at(i / rows, (j / cols) * Math.PI * 2 - Math.PI));
    uv.push((j / cols) * 3, i / rows);
  }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const k = i * w + j; idx.push(k, k + 1, k + w + 1, k, k + w + 1, k + w); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // no seam at the back
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i <= rows; i++) {
    const l = i * w, r = l + cols, v = new THREE.Vector3(n.getX(l) + n.getX(r), n.getY(l) + n.getY(r), n.getZ(l) + n.getZ(r)).normalize();
    n.setXYZ(l, v.x, v.y, v.z); n.setXYZ(r, v.x, v.y, v.z);
  }
  return g;
}

/** a fedora's opening (half its width and length), how far above the hat's origin it sits, and how high there is room inside, under the crease */
export const FEDORA = { rx: 0.107, rz: 0.12, base: 0.04, room: 0.066 };

/** the same of the bobble hat */
export const BOBBLE = { rx: 0.107, rz: 0.123, base: 0.03, room: 0.1 };

/** a boy's hair as a shell round the skull: half its width, height and length, above the same origin as a hat's */
export const MOP = { rx: 0.092, ry: 0.126, rz: 0.112 };
/** how high the boy's hair ends, `a` round the head from the front: over the brow, clear of the ears, down to the nape */
export function hairline(a: number) {
  const front = Math.max(0, Math.cos(a)), back = Math.max(0, -Math.cos(a)), side = Math.abs(Math.sin(a));
  return 0.044 * front ** 1.3 + 0.004 * side ** 8 - 0.075 * back ** 0.7;
}

/** a boy's short dark hair, uncombed: strands from the crown, a fringe pushed to one side.
 *  Worn like a hat, over a head whose own hair is cut away (Actor.cropHair) */
export function boyHair(color: string): THREE.Group {
  const ROWS = 48, COLS = 260, pos: number[] = [], col: number[] = [], idx: number[] = [], w = COLS + 1, base = new THREE.Color(color), c = new THREE.Color();
  const noise = (a: number, f: number, s: number) => Math.sin(a * f + s) * Math.sin(a * Math.round(f * 0.61 + 1) - s * 2.3);
  for (let i = 0; i <= ROWS; i++) for (let j = 0; j <= COLS; j++) {
    const v = i / ROWS, a = (j / COLS) * Math.PI * 2;
    // strands swirl out from the crown and lean to one side; they end in uneven tufts
    const s = a + 0.55 * (1 - v), strand = (0.0022 * Math.sin(s * 41) + 0.003 * noise(s, 19, 2) + 0.0045 * noise(s, 8, 5)) * THREE.MathUtils.smoothstep(v, 0.02, 0.4);
    const end = hairline(a) + 0.009 * noise(a, 11, 1) + 0.005 * noise(a, 27, 4), up = Math.cos(v * Math.PI / 2), y = end + (MOP.ry - end) * up;
    const h = Math.min(1, Math.max(0, y / MOP.ry)), skull = Math.sqrt(Math.max(0, 1 - h * h)), neck = y < 0 ? 1 + y * 3 : 1, tip = v > 0.93 ? (1 - v) / 0.07 : 1;
    const out = 0.004 * tip + strand * (0.35 + 0.65 * v) * tip + 0.004 * Math.max(0, Math.cos(a)) * v;
    pos.push(Math.sin(a) * (MOP.rx * skull * neck + out), y + (strand + 0.004) * up, Math.cos(a) * (MOP.rz * skull * neck + out));
    c.copy(base).multiplyScalar(Math.max(0.45, 0.85 + 60 * strand + 0.2 * up));
    col.push(c.r, c.g, c.b);
    if (i < ROWS && j < COLS) { const k = i * w + j; idx.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const out = new THREE.Group();
  out.add(mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide })));
  return out;
}

/** a felt fedora: a crown that narrows upward, creased along the top like a drop and pinched at the front, a broad ribbon
 *  with a flat bow, and a brim snapped down over the eyes and up at the back */
function fedora(color: string, band: string): THREE.Group {
  const { smoothstep, lerp } = THREE.MathUtils, h = new THREE.Group(), felt = cloth(color, 0.92, true), silk = solid(band, 0.55);
  // the opening goes over the hair, just above the brows and ears
  const { rx: RX, rz: RZ } = FEDORA, WALL = 0.56, SHOULDER = 0.74;
  /** the crown's outline: how far out and how high at `v` (0 at the brim … 1 in the middle of the top) */
  const crown = (v: number, a: number, puff = 0): [number, number, number] => {
    const front = Math.cos(a), high = 0.108 + 0.007 * front;
    let r: number, y: number;
    if (v < WALL) { const k = v / WALL; r = 1 - 0.17 * k ** 1.25; y = high * 0.86 * k; }
    else if (v < SHOULDER) { const k = ((v - WALL) / (SHOULDER - WALL)) * (Math.PI / 2); r = 0.83 - 0.15 * (1 - Math.cos(k)); y = high * (0.86 + 0.14 * Math.sin(k)); }
    else { r = 0.68 * (1 - (v - SHOULDER) / (1 - SHOULDER)); y = high; }
    // two thumbs' worth of pinch either side of the front
    const pinch = Math.exp(-(((Math.abs(a) - 0.72) / 0.3) ** 2)) * smoothstep(y, 0.035, 0.095) * smoothstep(r, 0.2, 0.7);
    r *= 1 - 0.15 * pinch;
    const x = Math.sin(a) * (RX * r + puff), z = front * (RZ * r + puff);
    // the crease: narrow at the front, wide and round at the back
    const along = z / (RZ * 0.83), wide = lerp(0.052, 0.02, smoothstep(along, -0.7, 0.9));
    y -= 0.032 * Math.exp(-((x / wide) ** 2)) * smoothstep(v, WALL + 0.06, SHOULDER + 0.06) * smoothstep(along, -0.95, -0.35);
    return [x, y, z];
  };
  h.add(mesh(round(26, 72, crown), felt));
  const wall = (y: number) => WALL * (y / 0.093);
  h.add(mesh(round(3, 72, (v, a) => crown(wall(0.001 + v * 0.03), a, 0.0014)), silk));
  // a flat bow on his left: two loops and the knot over them
  const bow = new THREE.Group();
  for (const s of [-1, 1]) { const loop = mesh(new THREE.BoxGeometry(0.004, 0.024, 0.024), silk, 0, 0, s * 0.013); loop.rotation.y = s * 0.12; bow.add(loop); }
  bow.add(mesh(new THREE.BoxGeometry(0.0065, 0.027, 0.009), silk));
  bow.position.set(RX * 0.985, 0.0165, -0.004);
  bow.rotation.z = 0.1;
  h.add(bow);
  // the brim, felt on both sides with a turned edge
  const brim = (r: number, a: number, lift: number): [number, number, number] => {
    const f = Math.cos(a), out = 0.057 + 0.006 * f * f, k = r ** 1.5;
    const snap = f > 0 ? -0.017 * smoothstep(f, 0.1, 0.95) : 0.02 * smoothstep(-f, 0.1, 0.95), side = 0.01 * Math.sin(a) ** 2;
    return [Math.sin(a) * (RX * 0.99 + out * r), lift + k * (snap + side), f * (RZ * 0.99 + out * r)];
  };
  // round the rim: out along the top, back along the underside
  h.add(mesh(round(18, 72, (v, a) => (v < 0.5 ? brim(1 - v * 2, a, 0.0016 - 0.0016 * (1 - v * 2) ** 12) : brim(v * 2 - 1, a, -0.0016 + 0.0016 * (v * 2 - 1) ** 12))), felt));
  // worn low in front and a touch to one side
  h.position.y = FEDORA.base;
  h.rotation.set(-0.075, 0, 0.04);
  return h;
}

export function hat(kind: HatKind, color: string, band = '#6a2a22'): THREE.Group {
  const g = new THREE.Group();
  const felt = solid(color, 0.75);
  felt.side = THREE.DoubleSide;
  if (kind === 'fedora') {
    g.add(fedora(color, band));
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
  } else if (kind === 'bobble') {
    // a knitted hat: ribs running up to the crown, a thick turned-up edge, a woollen pompom
    const wool = cloth(color, 0.95, true), RIBS = 30;
    const rib = (a: number, deep: number) => 1 + deep * Math.abs(Math.sin((a * RIBS) / 2));
    g.add(mesh(round(18, 180, (v, a) => { const k = v * Math.PI / 2, r = Math.cos(k) ** 0.8 * rib(a, 0.07 * (1 - v * 0.8)); return [Math.sin(a) * 0.119 * r, 0.03 + 0.135 * Math.sin(k), Math.cos(a) * 0.137 * r]; }), wool));
    g.add(mesh(round(10, 180, (v, a) => { const k = v * Math.PI * 2, r = rib(a, 0.06); return [Math.sin(a) * (0.121 + 0.011 * Math.cos(k)) * r, 0.032 + 0.026 * Math.sin(k), Math.cos(a) * (0.139 + 0.011 * Math.cos(k)) * r]; }), wool));
    const pom = new THREE.SphereGeometry(0.043, 40, 28), p = pom.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      // tufts: the same point always gets the same length, so the ball stays closed
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = Math.sin(x * 420 + y * 260) * Math.sin(z * 390 - y * 310), k = 1 + 0.12 * n;
      p.setXYZ(i, x * k, y * k, z * k);
    }
    pom.computeVertexNormals();
    g.add(mesh(pom, wool, 0, 0.196, 0));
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
