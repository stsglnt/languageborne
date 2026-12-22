// Turns the dogs, the cat and the rat into small GLBs on one shared skeleton. See README.md here.
// usage: node build.mjs <beagle|shepherd|cat|rat> <model file> <texture folder> <out.glb>
// Every joint keeps the world's axes in the rest pose (x left, y up, z forward), so the game can pose any of them by plain angles.
import { avatar, THREE } from '../characters/lib.mjs';
import fs from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { weld, meshopt, dedup, prune, simplify } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';

const [kind, file, tex, out] = process.argv.slice(2);
/** joint: parent. Legs are F(ront)/B(ack) + L/R; Toe is where the foot meets the ground */
const TREE = {
  Root: null, Spine: 'Root', Chest: 'Spine', Neck: 'Chest', Head: 'Neck', EarL: 'Head', EarR: 'Head',
  Tail: 'Root', Tail1: 'Tail', Tail2: 'Tail1', Tail3: 'Tail2',
};
for (const s of 'LR') {
  Object.assign(TREE, { [`F${s}_Scap`]: 'Chest', [`F${s}_Upper`]: `F${s}_Scap`, [`F${s}_Lower`]: `F${s}_Upper`, [`F${s}_Foot`]: `F${s}_Lower`, [`F${s}_Toe`]: `F${s}_Foot` });
  Object.assign(TREE, { [`B${s}_Upper`]: 'Root', [`B${s}_Lower`]: `B${s}_Upper`, [`B${s}_Foot`]: `B${s}_Lower`, [`B${s}_Toe`]: `B${s}_Foot` });
}
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

/** each source gives: J (joint → place), parts [{ mat, V: [{p,n,uv,w: Map}], T: [[a,b,c]] }] */
const src = { beagle: rocketbox, shepherd: rocketbox, cat, rat };
const { J, parts } = await src[kind]();

function rocketbox() {
  const A = avatar(file), at = new Map();
  const clean = n => n.replace(/^(beagle|dog)_/, '');
  A.g.traverse(o => { if (o.isBone) at.set(clean(o.name), o.getWorldPosition(new THREE.Vector3()).multiplyScalar(0.01).toArray()); });
  // our joint: [where it is, bones it takes the skin of]
  const M = {
    Root: ['Pelvis', 'Bip01'], Spine: ['Spine1', 'Spine'], Chest: ['Spine2'], Neck: ['Neck1', 'Neck', 'Neck2'], Head: ['Head', 'Xtra_Mouth', 'Xtra_Eye_L', 'Xtra_Eye_R'],
    EarL: ['Ear_L'], EarR: ['Ear_R', 'EarR'], Tail: ['Tail'], Tail1: ['Tail1'], Tail2: ['Tail2'], Tail3: ['Tail3'],
  };
  for (const s of 'LR') Object.assign(M, {
    [`F${s}_Scap`]: [`${s}_Clavicle`], [`F${s}_Upper`]: [`${s}_UpperArm`], [`F${s}_Lower`]: [`${s}_Forearm`], [`F${s}_Foot`]: [`${s}_Hand`], [`F${s}_Toe`]: [`${s}_Finger0`],
    [`B${s}_Upper`]: [`${s}_Thigh`], [`B${s}_Lower`]: [`${s}_Calf`], [`B${s}_Foot`]: [`${s}_Foot`], [`B${s}_Toe`]: [`${s}_Toe0`],
  });
  const J = {}, to = {};
  for (const [k, names] of Object.entries(M)) { J[k] = at.get(names.find(n => at.has(n))); names.forEach(n => { to[n] = k; }); }
  const V = A.V.map(v => { const w = new Map(); for (const [n, q] of v.w) { const k = to[clean(n)]; if (!k) throw new Error(`bone ${n}`); w.set(k, (w.get(k) ?? 0) + q); } return { ...v, uv: [v.uv[0], 1 - v.uv[1]], w }; });
  return { J, parts: [{ mat: 'coat', V, T: A.T.map(t => t.v) }] };
}

async function read() {
  const d = await io.read(file), out = [];
  for (const n of d.getRoot().listNodes()) {
    if (!n.getMesh()) continue;
    for (const p of n.getMesh().listPrimitives()) {
      const g = k => p.getAttribute(k), I = p.getIndices(), V = [];
      for (let i = 0; i < g('POSITION').getCount(); i++) V.push({ p: g('POSITION').getElement(i, []), n: g('NORMAL').getElement(i, []), uv: g('TEXCOORD_0').getElement(i, []), j: g('JOINTS_0')?.getElement(i, []), jw: g('WEIGHTS_0')?.getElement(i, []) });
      const ix = I ? [...I.getArray()] : V.map((_, i) => i), T = [];
      for (let i = 0; i < ix.length; i += 3) T.push(ix.slice(i, i + 3));
      out.push({ mat: p.getMaterial().getName(), V, T });
    }
  }
  return { d, out };
}

async function cat() {
  const { d, out } = await read(), skin = d.getRoot().listSkins()[0], joints = skin.listJoints(), ib = skin.getInverseBindMatrices();
  // where the joints were when the skin was bound (the file's own pose is another one)
  const at = joints.map((j, i) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(ib.getElement(i, [])).invert())), name = joints.map(j => j.getName().replace(/_\d+$/, ''));
  const body = out.find(p => p.mat === 'SHD_frip'), eyes = out.find(p => p.mat === 'SHD_eye');
  // the file lost how the body sits on its skeleton: it is mirrored and at another scale. Fit x, y, z = -k·x+a, -k·y+b, -k·z+c
  // so that the skin of each long bone lies round the middle of that bone
  const rows = [], rhs = [];
  joints.forEach((j, i) => {
    const kid = joints.findIndex(k => k.getParentNode() === j);
    if (kid < 0 || i < 2 || /_end/.test(joints[kid].getName())) return;
    const c = new THREE.Vector3(); let s = 0;
    for (const v of body.V) v.j.forEach((q, k) => { if (q === i && v.jw[k] > 0) { c.addScaledVector(new THREE.Vector3(...v.p), v.jw[k]); s += v.jw[k]; } });
    if (s < 5) return;
    c.divideScalar(s); const m = at[i].clone().add(at[kid]).multiplyScalar(0.5);
    rows.push([-c.x, 1, 0, 0], [-c.y, 0, 1, 0], [-c.z, 0, 0, 1]); rhs.push(m.x, m.y, m.z);
  });
  const [k, a, b, c] = solve(rows, rhs);
  console.log('fit', { k, a, b, c }, 'left over', Math.sqrt(rows.reduce((q, r, i) => q + (r[0] * k + r[1] * a + r[2] * b + r[3] * c - rhs[i]) ** 2, 0) / rows.length).toFixed(3));
  // turn to face +z, feet on the ground, 27 cm at the shoulder
  const fwd = at[name.indexOf('Bone.003')].clone().sub(at[name.indexOf('Bone')]).setY(0).normalize(), left = new THREE.Vector3(0, 1, 0).cross(fwd);
  let low = Infinity; for (const v of body.V) low = Math.min(low, -k * v.p[1] + b);
  const mid = at[name.indexOf('Bone.001')].clone().setY(low), S = 0.27 / (at[name.indexOf('Bone.015')].y - low);
  const turn = v => new THREE.Vector3(v.dot(left), v.y, v.dot(fwd)), place = v => turn(v.clone().sub(mid)).multiplyScalar(S).toArray();
  const bone = {
    Bone: 'Root', 'Bone.001': 'Spine', 'Bone.002': 'Chest', 'Bone.003': 'Neck', 'Bone.004': 'Head', 'Bone.005': 'Tail', 'Bone.006': 'Tail1', 'Bone.007': 'Tail1', 'Bone.008': 'Tail2', 'Bone.009': 'Tail2', 'Bone.010': 'Tail3', _rootJoint: 'Root',
  };
  const legs = { 15: ['F', ['Scap', 'Upper', 'Lower', 'Foot'], 18], 19: ['F', ['Scap', 'Upper', 'Lower', 'Foot'], 22], 11: ['B', ['Upper', 'Lower', 'Foot', 'Toe'], 14], 23: ['B', ['Upper', 'Lower', 'Foot', 'Toe'], 26] };
  const J = {};
  for (const [first, [f, segs, last]] of Object.entries(legs)) {
    const s = turn(at[name.indexOf(`Bone.0${first}`)].clone().sub(mid)).x > 0 ? 'L' : 'R';
    segs.forEach((g, i) => { bone[`Bone.0${+first + i}`] = `${f}${s}_${g}`; });
    if (f === 'F') J[`F${s}_Toe`] = place(at[name.indexOf(`Bone.0${last}`)]).map((x, i) => [x, 0.006, x + 0.03][i]);
  }
  name.forEach((n, i) => { const b = bone[n]; if (b && !J[b] && n !== '_rootJoint') J[b] = place(at[i]); });
  J.EarL = J.EarR = J.Head; // no ears of their own
  const norm = v => turn(new THREE.Vector3(...v).negate()).normalize().toArray();
  const V = body.V.map(v => { const w = new Map(); v.j.forEach((q, i) => { if (v.jw[i] > 0) { const b = bone[name[q].replace('_end', '')]; w.set(b, (w.get(b) ?? 0) + v.jw[i]); } }); return { p: place(new THREE.Vector3(-k * v.p[0] + a, -k * v.p[1] + b, -k * v.p[2] + c)), n: norm(v.n), uv: v.uv, w }; });
  // the eyes did keep their place, but for the fit's last centimetre
  const E = eyes.V.map(v => ({ p: place(new THREE.Vector3(...v.p)).map((x, i) => x + [0, -0.012, -0.009][i]), n: turn(new THREE.Vector3(...v.n)).normalize().toArray(), uv: v.uv, w: new Map([['Head', 1]]) }));
  return { J, parts: [{ mat: 'coat', V, T: body.T }, { mat: 'eye', V: E, T: eyes.T, keep: 0.3 }] };
}

/** the rat has no skeleton: joints are placed by hand (metres in its own file: y, z, and x for the legs) */
async function rat() {
  const { out } = await read(), S = 2.7, P = {
    Root: [0.019, -0.018], Spine: [0.02, -0.008], Chest: [0.018, 0.004], Neck: [0.0175, 0.0145], Head: [0.0165, 0.021],
    Tail: [0.012, -0.036], Tail1: [0.0075, -0.05], Tail2: [0.0045, -0.068], Tail3: [0.002, -0.088],
  }, J = {};
  for (const [k, [y, z]] of Object.entries(P)) J[k] = [0, y, z];
  for (const [s, x] of [['L', 1], ['R', -1]]) {
    const leg = (f, o) => { for (const [k, [lx, y, z]] of Object.entries(o)) J[`${f}${s}_${k}`] = [lx * x, y, z]; };
    leg('F', { Scap: [0.006, 0.02, 0.008], Upper: [0.007, 0.0145, 0.0125], Lower: [0.0085, 0.0085, 0.006], Foot: [0.0085, 0.003, 0.0125], Toe: [0.0085, 0.0008, 0.02] });
    leg('B', { Upper: [0.009, 0.0165, -0.0185], Lower: [0.011, 0.01, -0.0125], Foot: [0.0095, 0.0032, -0.0215], Toe: [0.0095, 0.0008, -0.0125] });
  }
  J.EarL = J.EarR = J.Head;
  const { V, T } = out[0];
  // skin: near a bone means moved by it; legs only pull what hangs below the belly or lies on their own side
  const seg = Object.entries(TREE).filter(([k]) => !/Ear|Toe/.test(k)).flatMap(([k]) => {
    const kids = Object.entries(TREE).filter(([c, p]) => p === k && !/Ear/.test(c) && (k !== 'Root' && k !== 'Chest' || !/_|Tail/.test(c)));
    const end = kids[0] ? J[kids[0][0]] : k === 'Head' ? [0, 0.0115, 0.041] : [0, 0.0003, -0.111];
    return [{ k, a: new THREE.Vector3(...J[k]), b: new THREE.Vector3(...end) }];
  });
  const line = new THREE.Line3(), q = new THREE.Vector3(), v3 = new THREE.Vector3();
  const id = new Map(), of = V.map(v => { const k = v.p.map(x => Math.round(x * 1e6)).join(); if (!id.has(k)) id.set(k, id.size); return id.get(k); });
  const W = [], near = Array.from({ length: id.size }, () => new Set());
  V.forEach((v, i) => {
    if (W[of[i]]) return;
    const w = new Map(), [x, y, z] = v.p;
    for (const s of seg) {
      line.set(s.a, s.b).closestPointToPoint(v3.set(x, y, z), true, q);
      let d = q.distanceTo(v3);
      if (s.k[2] === '_') {
        if ((s.k[1] === 'L') !== x > 0) continue;
        const low = THREE.MathUtils.smoothstep(y, 0.006, 0.02);
        d = d * (1 + low * 2) + low * 0.002;
      } else { const r = /Tail/.test(s.k) ? 0.002 : 0.011; d = Math.max(0.0005, d - r) + 0.0012; if (y < 0.0065 && z > -0.03 && z < 0.024 && Math.abs(x) > 0.003) d += 0.02; }
      if (/Tail/.test(s.k) && z > -0.03) d += 0.02;
      w.set(s.k, 1 / d ** 4);
    }
    W[of[i]] = norm1(w);
  });
  for (const t of T) for (let i = 0; i < 3; i++) { near[of[t[i]]].add(of[t[(i + 1) % 3]]); near[of[t[(i + 1) % 3]]].add(of[t[i]]); }
  for (let r = 0; r < 14; r++) {
    const was = W.slice();
    near.forEach((ns, i) => { const m = new Map(was[i]); for (const n of ns) for (const [k, q] of was[n]) m.set(k, (m.get(k) ?? 0) + q / ns.size); W[i] = norm1(m); });
  }
  for (const k in J) J[k] = J[k].map(x => x * S);
  return { J, parts: [{ mat: 'coat', V: V.map((v, i) => ({ ...v, p: v.p.map(x => x * S), w: W[of[i]] })), T, keep: 0.09 }] };
}

function norm1(m, n = 99) { const l = [...m].sort((a, b) => b[1] - a[1]).slice(0, n), s = l.reduce((a, b) => a + b[1], 0) || 1; return new Map(l.map(([k, w]) => [k, w / s])); }
function solve(A, b) {
  const n = A[0].length, M = Array.from({ length: n }, (_, i) => [...Array.from({ length: n }, (_, j) => A.reduce((s, r) => s + r[i] * r[j], 0)), A.reduce((s, r, q) => s + r[i] * b[q], 0)]);
  for (let i = 0; i < n; i++) for (let r = 0; r < n; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let c = i; c <= n; c++) M[r][c] -= f * M[i][c]; }
  return M.map((r, i) => r[n] / r[i]);
}

// ---- write
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene();
doc.createExtension(EXTTextureWebP).setRequired(true);
const order = Object.keys(TREE), nodes = {}, inv = [];
for (const k of order) {
  const p = TREE[k], n = nodes[k] = doc.createNode(k).setTranslation(J[k].map((x, i) => x - (p ? J[p][i] : 0)));
  if (p) nodes[p].addChild(n); else scene.addChild(n);
  inv.push(...new THREE.Matrix4().makeTranslation(-J[k][0], -J[k][1], -J[k][2]).elements);
}
const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
const skin = doc.createSkin().setSkeleton(nodes.Root).setInverseBindMatrices(acc('MAT4', new Float32Array(inv)));
order.forEach(k => skin.addJoint(nodes[k]));
const img = n => { const f = `${tex}/${n}.webp`; return fs.existsSync(f) ? doc.createTexture(n).setImage(fs.readFileSync(f)).setMimeType('image/webp') : null; };
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
let tris = 0;
const mesh = doc.createMesh('body');
for (const { mat, V, T, keep } of parts) {
  // whatever mirroring the file went through: triangles wind outward and normals agree with them
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), a = new THREE.Vector3(), mid = V.reduce((m, v) => m.add(e1.fromArray(v.p)), new THREE.Vector3()).divideScalar(V.length);
  let vol = 0, agree = 0;
  for (const t of T) { a.fromArray(V[t[0]].p); e1.fromArray(V[t[1]].p).sub(a); e2.fromArray(V[t[2]].p).sub(a); const f = e1.clone().cross(e2); vol += f.dot(a.sub(mid)); agree += f.dot(e2.fromArray(V[t[0]].n)); }
  if (vol < 0) for (const t of T) t.reverse();
  if (vol * agree < 0) for (const v of V) v.n = v.n.map(x => -x);
  const n = V.length, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), ji = new Uint8Array(n * 4), jw = new Float32Array(n * 4);
  V.forEach((v, i) => {
    pos.set(v.p, i * 3); nor.set(v.n, i * 3); uv.set(v.uv, i * 2);
    [...norm1(v.w, 4)].forEach(([b, w], q) => { ji[i * 4 + q] = order.indexOf(b); jw[i * 4 + q] = w; });
  });
  const m = doc.createMaterial(mat).setBaseColorTexture(img(`${mat}_color`)).setMetallicFactor(0).setRoughnessFactor(mat === 'eye' ? 0.25 : 0.85);
  const nm = img(`${mat}_normal`); if (nm) m.setNormalTexture(nm);
  mesh.addPrimitive(doc.createPrimitive().setMaterial(m).setIndices(acc('SCALAR', new Uint32Array(T.flat())))
    .setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', nor)).setAttribute('TEXCOORD_0', acc('VEC2', uv)).setAttribute('JOINTS_0', acc('VEC4', ji)).setAttribute('WEIGHTS_0', acc('VEC4', jw)));
  if (keep) { await doc.transform(weld()); const { simplifyPrimitive } = await import('@gltf-transform/functions'); simplifyPrimitive(mesh.listPrimitives().at(-1), { simplifier: MeshoptSimplifier, ratio: keep, error: 0.02 }); }
}
scene.addChild(doc.createNode('skin').setMesh(mesh).setSkin(skin));
await doc.transform(weld(), dedup(), prune({ keepLeaves: true }));
for (const p of mesh.listPrimitives()) tris += p.getIndices().getCount() / 3;
await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(out, doc);
console.log(kind, 'tris', tris, 'KB', Math.round(fs.statSync(out).size / 1024));
for (const k of ['Root', 'Head', 'FL_Upper', 'FL_Foot', 'FL_Toe', 'BL_Upper', 'BL_Toe', 'Tail3']) console.log(' ', k, J[k].map(x => x.toFixed(3)).join(' '));
