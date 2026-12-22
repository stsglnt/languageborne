// The carriage and the bench, made small and ready to place: metres, y up, the floor (or the ground) at 0.
//   node build.mjs train <subway car.glb> train.glb
//   node build.mjs bench <modular_street_seating.gltf> bench.glb
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const [what, from, to] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const src = await io.read(from);
const out = new Document();
out.createExtension(EXTTextureWebP).setRequired(true);
const buffer = out.createBuffer(), scene = out.createScene();

/** a mesh node as plain triangles: positions and normals through `place` (a function on points), uvs as they are */
function triangles(node, place) {
  const M = node.getWorldMatrix(), tris = { p: [], n: [], uv: [], i: [] };
  const world = v => [0, 1, 2].map(k => M[k] * v[0] + M[4 + k] * v[1] + M[8 + k] * v[2] + M[12 + k]);
  for (const prim of node.getMesh().listPrimitives()) {
    const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0'), I = prim.getIndices(), base = tris.p.length;
    for (let i = 0; i < P.getCount(); i++) {
      const v = P.getElement(i, []), n = N.getElement(i, []);
      const a = place(world(v)), b = place(world(v.map((x, k) => x + n[k] * 0.01))), d = b.map((x, k) => x - a[k]), l = Math.hypot(...d) || 1;
      tris.p.push(a); tris.n.push(d.map(x => x / l)); tris.uv.push(U ? U.getElement(i, []) : [0, 0]);
    }
    for (let i = 0; i < I.getCount(); i++) tris.i.push(base + I.getScalar(i));
  }
  return tris;
}
/** the triangles for which `keep` holds (given their centre and normal) */
function pick(t, keep) {
  const i = [];
  for (let k = 0; k < t.i.length; k += 3) {
    const f = t.i.slice(k, k + 3), mid = [0, 1, 2].map(a => (t.p[f[0]][a] + t.p[f[1]][a] + t.p[f[2]][a]) / 3), n = [0, 1, 2].map(a => t.n[f[0]][a] + t.n[f[1]][a] + t.n[f[2]][a]);
    if (keep(mid, n)) i.push(...f);
  }
  return { ...t, i };
}
const join = list => list.reduce((a, t) => ({ p: [...a.p, ...t.p], n: [...a.n, ...t.n], uv: [...a.uv, ...t.uv], i: [...a.i, ...t.i.map(x => x + a.p.length)] }), { p: [], n: [], uv: [], i: [] });

function add(name, t, material, { ratio = 1, error = 0.01, at = [0, 0, 0] } = {}) {
  // same place, same uv, same direction: one vertex
  const seen = new Map(), P = [], N = [], U = [], I = [];
  for (const i of t.i) {
    const key = [...t.p[i].map(x => x.toFixed(4)), ...t.n[i].map(x => x.toFixed(1)), ...t.uv[i].map(x => x.toFixed(4))].join();
    if (!seen.has(key)) { seen.set(key, P.length / 3); P.push(...t.p[i].map((x, k) => x - at[k])); N.push(...t.n[i]); U.push(...t.uv[i]); }
    I.push(seen.get(key));
  }
  let index = new Uint32Array(I);
  if (ratio < 1) index = MeshoptSimplifier.simplify(index, new Float32Array(P), 3, Math.floor(I.length * ratio / 3) * 3, error, [])[0];
  const used = new Map(), p = [], n = [], u = [];
  const ix = [...index].map(i => { if (!used.has(i)) { used.set(i, p.length / 3); p.push(...P.slice(i * 3, i * 3 + 3)); n.push(...N.slice(i * 3, i * 3 + 3)); u.push(...U.slice(i * 2, i * 2 + 2)); } return used.get(i); });
  const acc = (type, a) => out.createAccessor().setType(type).setArray(a).setBuffer(buffer);
  const prim = out.createPrimitive().setMaterial(material).setIndices(acc('SCALAR', new Uint32Array(ix)))
    .setAttribute('POSITION', acc('VEC3', new Float32Array(p))).setAttribute('NORMAL', acc('VEC3', new Float32Array(n))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(u)));
  scene.addChild(out.createNode(name).setMesh(out.createMesh(name).addPrimitive(prim)).setTranslation(at));
  console.log(name.padEnd(12), I.length / 3, '→', ix.length / 3);
}
async function picture(tex, name, size, edit = s => s) {
  return out.createTexture(name).setMimeType('image/webp').setImage(new Uint8Array(await edit(sharp(tex.getImage()).resize(size, size)).webp({ quality: 82 }).toBuffer()));
}
const old = name => src.getRoot().listMaterials().find(m => m.getName() === name);
const node = name => src.getRoot().listNodes().find(n => n.getName() === name);

if (what === 'train') {
  // it lies along z with its doors on +x; here it lies along x with those doors on +z (the platform), a touch taller than it was
  const S = 0.0135, SY = 0.0142, place = ([x, y, z]) => [-(z - 184.7) * S, (y + 116.1) * SY, (x + 4.06) * S];
  const mat = async (name, from, { size = 512, normal = 0, rough = 0.6, metal = 0.1, blend = false, edit } = {}) => {
    const o = old(from), m = out.createMaterial(name).setRoughnessFactor(rough).setMetallicFactor(metal).setDoubleSided(true);
    if (o.getBaseColorTexture()) m.setBaseColorTexture(await picture(o.getBaseColorTexture(), name, size, edit));
    if (normal) m.setNormalTexture(await picture(o.getNormalTexture(), name + '-n', normal));
    if (blend) m.setAlphaMode('BLEND');
    return m;
  };
  const t = name => triangles(node(`body003_${name}_0`), place);
  const body = await mat('inside', 'Body', { size: 1024, normal: 1024, rough: 0.75 });
  const glow = await picture(old('Body').getEmissiveTexture(), 'lamps', 512);
  body.setEmissiveTexture(glow).setEmissiveFactor([1, 1, 1]);
  const outside = out.createMaterial('outside').setBaseColorTexture(body.getBaseColorTexture()).setNormalTexture(body.getNormalTexture()).setRoughnessFactor(0.45).setMetallicFactor(0.35).setDoubleSided(true);
  // inside: what faces the middle of the carriage
  const inner = ([, y, z], n) => (Math.abs(z) > 1.2 || y > 2.2 || y < 0.1 ? n[2] * -z + n[1] * (1.25 - y) > 0 : true);
  const shell = t('Body');
  add('outside', pick(shell, (c, n) => !inner(c, n)), outside, { ratio: 0.6, error: 0.004 });
  add('inside', pick(shell, inner), body, { ratio: 0.6, error: 0.004 });
  const seat = await mat('seat', 'side_chair', { rough: 0.6 }), seat2 = await mat('seat2', 'Vert_chair', { rough: 0.6 });
  add('seats', t('side_chair'), seat, { ratio: 0.2, error: 0.01 });
  add('seats-across', t('Vert_chair'), seat2, { ratio: 0.2, error: 0.01 });
  add('rails', t('rails'), await mat('rail', 'rails', { rough: 0.35, metal: 0.7 }), { ratio: 0.17, error: 0.01 });
  add('screens', t('guard'), out.createMaterial('screen').setBaseColorFactor([0.5, 0.55, 0.58, 0.28]).setAlphaMode('BLEND').setRoughnessFactor(0.2).setDoubleSided(true));
  add('glass', t('windows'), out.createMaterial('glass').setBaseColorFactor([0.16, 0.2, 0.24, 0.3]).setAlphaMode('BLEND').setRoughnessFactor(0.1).setMetallicFactor(0.2).setDoubleSided(true), { ratio: 0.5, error: 0.004 });
  add('vents', t('net'), out.createMaterial('vent').setBaseColorFactor([0.1, 0.1, 0.1, 1]).setRoughnessFactor(0.7).setDoubleSided(true), { ratio: 0.4, error: 0.01 });
  add('end-doors', t('front_door'), await mat('end-door', 'front_door', { size: 512 }));
  // the posters were for another city: here they are too faded to read
  add('posters', t('Advertisement_posters'), await mat('poster', 'Advertisement_posters', { size: 256, rough: 0.9, edit: s => s.blur(5).modulate({ saturation: 0.25, brightness: 0.75 }) }));
  // every leaf of the platform doors is its own node, so it can slide; the others stay shut
  const leaf = await mat('door', 'side_door', { size: 512, normal: 512, rough: 0.5, metal: 0.3 });
  const doors = t('side_door');
  add('doors-far', pick(doors, c => c[2] < 0), leaf, { ratio: 0.5, error: 0.006 });
  const mids = [-409.1, -12.8, 385, 783].map(z => -(z - 184.7) * S).sort((a, b) => a - b);
  mids.forEach((m, k) => {
    for (const side of [-1, 1]) add(`door-${k}-${side < 0 ? 'l' : 'r'}`, pick(doors, c => c[2] > 0 && Math.abs(c[0] - m) < 0.65 && Math.sign(c[0] - m) === side), leaf, { ratio: 0.5, error: 0.006, at: [m, 0, 0] });
  });
  console.log('doors at', mids.map(x => x.toFixed(2)).join());
} else {
  // one bench of the kit, 1.8 m long: the ends move closer together, only the planks and the bar get shorter (the kit's parts lie apart)
  const W = 1.8, mid = -1.16, k = 0.935;
  const name = n => 'modular_street_seating_' + n;
  const mat = async (n, rough) => out.createMaterial(n).setRoughnessFactor(1).setMetallicFactor(rough ? 1 : 0).setDoubleSided(false)
    .setBaseColorTexture(await picture(old(name(n)).getBaseColorTexture(), n, 512)).setNormalTexture(await picture(old(name(n)).getNormalTexture(), n + '-n', 512))
    .setMetallicRoughnessTexture(await picture(old(name(n)).getMetallicRoughnessTexture(), n + '-mr', 256));
  const iron = await mat('supports', true), arms = await mat('armrests', true), wood = await mat('timber', false);
  const boards = ([x, y, z]) => [(x - mid) * k, y, z];
  const move = (dx, dy = 0) => ([x, y, z]) => [x + dx, y + dy, z];
  const flip = t => ({ ...t, p: t.p.map(([x, y, z]) => [-x, y, z]), n: t.n.map(([x, y, z]) => [-x, y, z]), i: t.i.flatMap((_, i) => (i % 3 ? [] : [t.i[i], t.i[i + 2], t.i[i + 1]])) });
  const legs = triangles(node('legs_single'), move(-W / 2 + 2.295)), arm = triangles(node('arm_rest_01'), move(-W / 2 + 2.32, -0.1));
  const back = triangles(node('back_support_r'), move(-W / 2 + 2.23)), bar = triangles(node('crossbar'), boards);
  add('legs', join([legs, flip(legs)]), iron, { ratio: 0.35, error: 0.01 });
  add('arms', join([arm, flip(arm), back, flip(back), bar]), arms, { ratio: 0.6, error: 0.01 });
  add('planks', join([triangles(node('seat'), boards), triangles(node('seat_back'), boards)]), wood);
}
await out.transform(dedup(), prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(to, out);
