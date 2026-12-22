// Turns one Microsoft Rocketbox avatar (MIT) into a small game-ready GLB. See README.md here.
// usage: node build.mjs <avatar folder> <texture folder> <out.glb> [detective]
import { avatar, islands, THREE } from './lib.mjs';
import fs from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, meshopt, dedup, prune } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const [dir, tex, out, special] = process.argv.slice(2);
const name = dir.split('/').pop();
const A = avatar(`${dir}/${name}.fbx`);
const clean = n => n.replace(/^Bip\d\d_?/, '') || 'Root';

// ---- skeleton: body, fingers and toes; the face bones fold into the head
const KEEP = /^(Root|Pelvis|Spine\d?|Neck|Head|[LR]_(Clavicle|UpperArm|Forearm|Hand|Finger\d+|Thigh|Calf|Foot|Toe0))$/;
const bones = new Map();
A.g.traverse(o => { if (o.isBone && KEEP.test(clean(o.name)) && !bones.has(clean(o.name))) bones.set(clean(o.name), o); });
const owner = new Map();
A.g.traverse(o => { if (!o.isBone) return; let b = o; while (b && !bones.has(clean(b.name))) b = b.parent; owner.set(clean(o.name), b ? clean(b.name) : 'Root'); });
for (const v of A.V) {
  const m = new Map();
  for (const [n, w] of v.w) { const k = owner.get(clean(n)) ?? 'Root'; m.set(k, (m.get(k) ?? 0) + w); }
  const s = [...m.values()].reduce((a, b) => a + b, 0) || 1;
  v.w = [...m].map(([k, w]) => [k, w / s]);
}

// ---- the detective: name the garments, drop the doctor's badge, lengthen the coat to below the knee
if (special === 'detective') {
  const isl = islands(A, t => t.m.endsWith('_body'));
  const regions = { coat: [], shirt: [], trousers: [], shoes: [] };
  const drop = new Set(), coatT = [];
  for (const T of isl) {
    const lo = [9, 9, 9], hi = [-9, -9, -9]; let u0 = 9;
    for (const t of T) for (const k of t.v) { A.V[k].p.forEach((x, j) => { lo[j] = Math.min(lo[j], x); hi[j] = Math.max(hi[j], x); }); u0 = Math.min(u0, A.V[k].uv[0]); }
    const badge = T.length <= 30 && lo[0] > 0.07 && hi[0] < 0.17 && lo[1] > 1.2 && hi[1] < 1.36;
    const lining = lo[1] > 0.6 && hi[1] < 0.85;
    if (badge) { T.forEach(t => drop.add(t)); continue; }
    if (T.length > 700) continue; // hands
    const r = hi[1] < 0.12 ? 'shoes' : lo[1] < 0.1 ? 'trousers' : lo[1] > 1.0 && lo[0] > -0.1 && hi[0] < 0.1 && T.length > 80 && T.length < 100 ? 'shirt' : 'coat';
    regions[r].push(...T);
    if (r === 'coat') coatT.push(...T);
  }
  if (process.env.REGIONS) {
    const o = {};
    for (const k in regions) o[k] = regions[k].map(t => t.v.map(i => [...A.V[i].uv, ...A.V[i].p]));
    fs.writeFileSync(process.env.REGIONS, JSON.stringify(o));
    process.exit(0);
  }
  A.T = A.T.filter(t => !drop.has(t));
  // the hem is folded cloth (no open edge): take its outer line, ordered round the body from one front edge to the
  // other, and split each stretch in three so the new cloth can carry folds
  const seen = new Map();
  for (const t of coatT) for (const i of t.v) {
    const v = A.V[i], k = v.p.map(x => Math.round(x * 1000)).join();
    if (v.p[1] < 0.69 && v.n[1] > -0.15 && !seen.has(k)) seen.set(k, { ...v, a: (Math.atan2(v.p[0], v.p[2]) + Math.PI * 2) % (Math.PI * 2) });
  }
  const line = [...seen.values()].sort((p, q) => p.a - q.a), hem = [];
  const lerp = (p, q, f) => p.map((x, j) => x + (q[j] - x) * f);
  let prev = -1;
  for (let i = 0; i < line.length; i++) for (let j = 0; j < (i < line.length - 1 ? 3 : 1); j++) {
    const p = line[i], q = line[Math.min(i + 1, line.length - 1)], f = j / 3, m = new Map();
    for (const [n, w] of p.w) m.set(n, w * (1 - f)); for (const [n, w] of q.w) m.set(n, (m.get(n) ?? 0) + w * f);
    // at the side seams the texture jumps from the front panel to the back one: finish the panel, then start the next
    const seam = Math.hypot(p.uv[0] - q.uv[0], p.uv[1] - q.uv[1]) > 0.2;
    A.V.push({ p: lerp(p.p, q.p, f), n: lerp(p.n, q.n, f), uv: seam ? p.uv : lerp(p.uv, q.uv, f), w: [...m] });
    if (prev >= 0) hem.push([prev, A.V.length - 1]);
    prev = A.V.length - 1;
    if (seam && j === 2) { A.V.push({ ...q, w: q.w.map(x => [...x]) }); hem.push([prev, A.V.length - 1]); A.V[A.V.length - 1].uv = p.uv; prev = -1; }
  }
  const key = i => i;
  console.log('hem points', line.length);
  // (its texture is plain cloth from just above the hem; the back panel lies the other way up in the texture)
  const ROWS = 5, DROP = 0.27;
  const made = new Map();
  const row = (i, r) => {
    const k = `${key(i)}#${r}`;
    if (made.has(k)) return made.get(k);
    const v = A.V[i], f = r / ROWS;
    const c = Math.hypot(v.p[0], v.p[2]) || 1;
    // the cloth falls from the hem and flares a little; soft folds deepen toward the bottom
    const ang = Math.atan2(v.p[0], v.p[2]);
    const flare = 0.035 * f + 0.012 * f * Math.sin(ang * 9);
    const y0 = v.p[1], bottom = 0.67 - DROP;
    const p = [v.p[0] + v.p[0] / c * flare, y0 + (bottom - y0) * f, v.p[2] + v.p[2] / c * flare];
    // near the bottom less of the thigh's swing, so the coat trails rather than kicks
    const w = v.w.map(([n, q]) => [n, q * (1 - 0.3 * f)]);
    const pel = w.find(x => x[0] === 'Pelvis'); if (pel) pel[1] += 0.3 * f; else w.push(['Pelvis', 0.3 * f]);
    w.sort((a, b) => b[1] - a[1]); w.length = Math.min(4, w.length);
    const s = w.reduce((a, b) => a + b[1], 0); w.forEach(x => x[1] /= s);
    A.V.push({ p, n: [0, 0, 0], from: [v.n, f], uv: [v.uv[0], v.uv[1] + (v.uv[1] < 0.5 ? 1 : -1) * (0.03 + 0.04 * f)], w, ext: true });
    made.set(k, A.V.length - 1);
    return A.V.length - 1;
  };
  const N = new THREE.Vector3(), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), c3 = new THREE.Vector3();
  const add = (a, b, c) => {
    a3.fromArray(A.V[a].p); b3.fromArray(A.V[b].p).sub(a3); c3.fromArray(A.V[c].p).sub(a3); N.crossVectors(b3, c3);
    for (const i of [a, b, c]) if (A.V[i].ext) { A.V[i].n[0] += N.x; A.V[i].n[1] += N.y; A.V[i].n[2] += N.z; }
    A.T.push({ v: [a, b, c], m: coatT[0].m });
  };
  for (const [a, b] of hem) for (let r = 0; r < ROWS; r++) {
    const a0 = row(a, r), b0 = row(b, r), a1 = row(a, r + 1), b1 = row(b, r + 1);
    add(a0, a1, b0); add(b0, a1, b1);
  }
  for (const v of A.V) if (v.ext) { const l = Math.hypot(...v.n) || 1; v.n = v.n.map((x, j) => x / l * v.from[1] + v.from[0][j] * (1 - v.from[1])); }
}

// ---- write
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
doc.createExtension(EXTTextureWebP).setRequired(true);
const nodes = new Map(), inv = [];
for (const [n, b] of bones) {
  const node = doc.createNode(n); nodes.set(n, node);
  let p = b.parent; while (p && !(p.isBone && bones.has(clean(p.name)))) p = p.parent;
  const wb = new THREE.Matrix4().copy(b.matrixWorld), wp = p ? p.matrixWorld.clone() : new THREE.Matrix4();
  const l = wp.invert().multiply(wb), t = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  l.decompose(t, q, s);
  node.setTranslation(t.multiplyScalar(0.01).toArray()).setRotation(q.toArray());
  if (p) nodes.get(clean(p.name)).addChild(node); else scene.addChild(node);
  wb.decompose(t, q, s);
  inv.push(...new THREE.Matrix4().compose(t.multiplyScalar(0.01), q, new THREE.Vector3(1, 1, 1)).invert().elements);
}
const order = [...bones.keys()];
const skin = doc.createSkin().setSkeleton(nodes.get('Root')).setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(new Float32Array(inv)).setBuffer(buf));
order.forEach(n => skin.addJoint(nodes.get(n)));
const mesh = doc.createMesh('body');
const kinds = {};
for (const m of A.mats) kinds[m] = /equ|pistol|glasses/.test(m) ? null : /opacity/.test(m) ? 'opacity' : /head/.test(m) ? 'head' : /equ|pistol|glasses/.test(m) ? null : 'body';
const img = (k, srgb) => { const f = `${tex}/${k}.webp`; return fs.existsSync(f) ? doc.createTexture(k).setImage(fs.readFileSync(f)).setMimeType('image/webp') : null; };
for (const kind of ['body', 'head', 'opacity']) {
  const T = A.T.filter(t => kinds[t.m] === kind && (kind !== 'opacity' || !/glasses/.test(t.m)));
  if (!T.length) continue;
  const n = T.length * 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), ji = new Uint8Array(n * 4), jw = new Float32Array(n * 4);
  T.forEach((t, i) => t.v.forEach((k, j) => {
    const o = i * 3 + j, v = A.V[k];
    pos.set(v.p, o * 3); nor.set(v.n, o * 3); uv.set([v.uv[0], 1 - v.uv[1]], o * 2);
    v.w.forEach(([b, w], q) => { ji[o * 4 + q] = order.indexOf(b); jw[o * 4 + q] = w; });
  }));
  const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
  const mat = doc.createMaterial(kind).setBaseColorTexture(img(`${kind}_color`)).setMetallicFactor(0).setRoughnessFactor(kind === 'head' ? 0.62 : kind === 'opacity' ? 0.6 : 0.82);
  const nm = img(`${kind}_normal`); if (nm) mat.setNormalTexture(nm);
  if (kind === 'opacity') mat.setAlphaMode('MASK').setAlphaCutoff(0.42).setDoubleSided(true);
  if (kind === 'body' && special === 'detective') mat.setDoubleSided(true);
  mesh.addPrimitive(doc.createPrimitive().setMaterial(mat).setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nor)).setAttribute('TEXCOORD_0', acc('VEC2', uv)).setAttribute('JOINTS_0', acc('VEC4', ji)).setAttribute('WEIGHTS_0', acc('VEC4', jw)));
}
scene.addChild(doc.createNode('skin').setMesh(mesh).setSkin(skin));
await MeshoptEncoder.ready;
await doc.transform(weld(), dedup(), prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
await io.write(out, doc);
console.log(name, A.mats.join(','), 'tris', A.T.length, 'KB', Math.round(fs.statSync(out).size / 1024));
