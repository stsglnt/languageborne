// The traveler's knees push through his coat when he sits. This poses him with the seated clip and takes out the trouser
// triangles that are under the coat while he stands and outside it while he sits (nobody ever sees them where they belong).
//   node knees.mjs traveler.glb clips-more.glb out.glb
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import * as THREE from 'three';

const [from, clips, to] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(from), root = doc.getRoot(), sit = (await io.read(clips)).getRoot().listAnimations().find(a => a.getName() === 'm.sit');
const node = root.listNodes().find(n => n.getMesh() && n.getSkin()), skin = node.getSkin();
const prim = node.getMesh().listPrimitives().find(p => p.getMaterial().getName() === 'body');
const joints = skin.listJoints(), inv = skin.getInverseBindMatrices(), P = prim.getAttribute('POSITION'), J = prim.getAttribute('JOINTS_0'), W = prim.getAttribute('WEIGHTS_0'), U = prim.getAttribute('TEXCOORD_0');
const hip = joints.find(j => j.getName() === 'Root').getWorldTranslation()[1];

/** every vertex in the pose of the seated clip at `t` (null: as he stands in the model file) */
function pose(t) {
  const at = new Map();
  if (t !== null) for (const c of sit.listChannels()) {
    const s = c.getSampler(), T = s.getInput().getArray(), n = c.getTargetNode().getName(), move = c.getTargetPath() === 'translation';
    let i = 0; while (i < T.length - 1 && T[i + 1] < t) i++;
    const v = s.getOutput().getElement(i, []);
    at.set(n + (move ? 'T' : 'R'), move ? v.map(x => x * hip) : v);
  }
  const world = new Map();
  const mat = n => {
    if (world.has(n)) return world.get(n);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(...(at.get(n.getName() + 'T') ?? n.getTranslation())), new THREE.Quaternion(...(at.get(n.getName() + 'R') ?? n.getRotation())).normalize(), new THREE.Vector3(...n.getScale()));
    const p = n.getParentNode();
    if (p) m.premultiply(mat(p));
    world.set(n, m);
    return m;
  };
  const bone = joints.map((j, i) => new THREE.Matrix4().multiplyMatrices(mat(j), new THREE.Matrix4().fromArray(inv.getElement(i, []))));
  return Array.from({ length: P.getCount() }, (_, i) => {
    const v = new THREE.Vector3(...P.getElement(i, [])), j = J.getElement(i, []), w = W.getElement(i, []), sum = w.reduce((a, b) => a + b, 0), out = new THREE.Vector3();
    j.forEach((b, k) => { if (w[k]) out.addScaledVector(v.clone().applyMatrix4(bone[b]), w[k] / sum); });
    return out;
  });
}

// what is trousers and what is coat, by the colour painted there (textures.py): trousers are much redder than they are green
const img = await sharp(prim.getMaterial().getBaseColorTexture().getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const rg = (u, v) => { const x = Math.min(img.info.width - 1, Math.floor((u % 1) * img.info.width)), y = Math.min(img.info.height - 1, Math.floor((v % 1) * img.info.height)), o = (y * img.info.width + x) * 3; return img.data[o] / Math.max(1, img.data[o + 1]); };
const I = [...prim.getIndices().getArray()], tris = [];
for (let k = 0; k < I.length; k += 3) {
  const f = I.slice(k, k + 3), uv = f.map(i => U.getElement(i, []));
  tris.push({ f, leg: rg((uv[0][0] + uv[1][0] + uv[2][0]) / 3, (uv[0][1] + uv[1][1] + uv[2][1]) / 3) > 1.3 });
}
const legBones = new Set(joints.flatMap((j, i) => (/Thigh|Calf/.test(j.getName()) ? [i] : [])));
const onLeg = i => J.getElement(i, []).some((b, k) => legBones.has(b) && W.getElement(i, [])[k] > 0.3 * W.getElement(i, []).reduce((a, x) => a + x, 0));
const legs = tris.filter(t => t.leg && t.f.every(onLeg)), coat = tris.filter(t => !t.leg);
console.log(tris.length, 'triangles;', legs.length, 'of trouser legs,', coat.length, 'of the rest');

/** from how many of four points on the triangle is there coat within `reach`, along its normal (`side` 1) or behind it (-1)? */
function covered(v, t, side, reach) {
  const [a, b, c] = t.f.map(i => v[i]), mid = a.clone().add(b).add(c).divideScalar(3);
  const n = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize().multiplyScalar(side), hit = new THREE.Vector3();
  return [mid, ...[a, b, c].map(p => p.clone().lerp(mid, 0.15))].filter(p => {
    const ray = new THREE.Ray(p.addScaledVector(n, 1e-4), n);
    return coat.some(k => { const [x, y, z] = k.f.map(i => v[i]); return ray.intersectTriangle(x, y, z, false, hit) && hit.distanceTo(ray.origin) < reach; });
  }).length;
}
const stand = pose(null), end = Math.max(...sit.listSamplers().map(s => s.getInput().getMax([])[0])), seats = [0, 0.25, 0.5, 0.75, 0.99].map(k => pose(k * end));
const height = Math.max(...stand.map(p => p.y)) - Math.min(...stand.map(p => p.y));
const S = height / 1.8, hidden = legs.filter(t => covered(stand, t, 1, 0.12 * S) >= 2);
const gone = new Set(hidden.filter(t => seats.some(v => covered(v, t, -1, 0.08 * S) > 0 && covered(v, t, 1, 0.12 * S) < 4)));
// and the ones right beside them, whose corners would still show
const edge = new Set([...gone].flatMap(t => t.f.map(i => stand[i].toArray().map(x => x.toFixed(3)).join())));
for (const t of hidden) if (t.f.filter(i => edge.has(stand[i].toArray().map(x => x.toFixed(3)).join())).length > 1) gone.add(t);
console.log(gone.size, 'taken out; he is', height.toFixed(2), 'tall');
prim.getIndices().setArray(new Uint16Array(tris.filter(t => !gone.has(t)).flatMap(t => t.f)));
await doc.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(to, doc);
