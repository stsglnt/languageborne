// Samples Rocketbox motion-capture clips into one small GLB: rotations for the shared skeleton, and the hips' path
// in place (forward travel taken out), in units of hip height so it fits any body. usage: node clips.mjs <fbx dir> <out.glb>
import { load, THREE } from './lib.mjs';
import fs from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { resample, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const [dir, out] = process.argv.slice(2);
// name: file, frames per second, seconds to keep (0 = all)
const CLIPS = {
  'm.idle': ['m_idle_neutral_01', 15], 'f.idle': ['f_idle_neutral_01', 15],
  'm.walk': ['m_walk_neutral_01', 30], 'f.walk': ['f_walk_neutral_01', 30], 'm.stride': ['m_walk_fast_01', 30],
  'm.run': ['m_run_neutral', 30], 'm.sit': ['m_sit_chair_idle_neutral_01', 10], 'm.talk': ['m_gestic_talk_neutral_01', 12], 'f.talk': ['f_gestic_talk_neutral_01', 12],
};
const clean = n => n.replace(/^Bip\d\d_?/, '') || 'Root';
const KEEP = /^(Root|Pelvis|Spine\d?|Neck|Head|[LR]_(Clavicle|UpperArm|Forearm|Hand|Finger\d+|Thigh|Calf|Foot|Toe0))$/;
const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene(), nodes = new Map(), info = {};
for (const [id, [file, fps]] of Object.entries(CLIPS)) {
  const g = load(`${dir}/${file}.fbx`), a = g.animations[0], mix = new THREE.AnimationMixer(g);
  mix.clipAction(a).play();
  const bones = []; g.traverse(o => { if (o.isBone && KEEP.test(clean(o.name))) bones.push(o); });
  const help = g.getObjectByName('MotionExtractionHelper');
  const n = Math.max(2, Math.round(a.duration * fps) + 1), times = new Float32Array(n), rot = new Map(bones.map(b => [b, new Float32Array(n * 4)])), pos = new Float32Array(n * 3);
  let z0 = 0, z1 = 0; const q = new THREE.Quaternion(), last = new Map(), p = new THREE.Vector3(), h = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const t = Math.min(a.duration * 0.9999, i / (n - 1) * a.duration); times[i] = i / (n - 1) * a.duration;
    mix.setTime(t); g.updateMatrixWorld(true);
    for (const b of bones) { q.copy(b.quaternion); const l = last.get(b); if (l && l.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); last.set(b, q.clone()); rot.get(b).set(q.toArray(), i * 4); }
    bones[0].getWorldPosition(p); if (help) help.getWorldPosition(h); if (i === 0) z0 = h.z; z1 = h.z;
    pos.set([p.x - h.x, p.y, p.z - h.z].map(x => x / 89.5), i * 3);
  }
  const an = doc.createAnimation(id), acc = (ty, ar) => doc.createAccessor().setType(ty).setArray(ar).setBuffer(buf), T = acc('SCALAR', times);
  const node = k => { if (!nodes.has(k)) { nodes.set(k, doc.createNode(k)); scene.addChild(nodes.get(k)); } return nodes.get(k); };
  const ch = (k, path, ty, ar) => { const s = doc.createAnimationSampler().setInput(T).setOutput(acc(ty, ar)).setInterpolation('LINEAR'); an.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node(k)).setTargetPath(path).setSampler(s)); };
  for (const [b, r] of rot) ch(clean(b.name), 'rotation', 'VEC4', r);
  ch('Root', 'translation', 'VEC3', pos);
  info[id] = { seconds: +a.duration.toFixed(3), speed: +((z1 - z0) / 100 / a.duration).toFixed(2) };
}
await MeshoptEncoder.ready;
await doc.transform(resample({ tolerance: 1e-3 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder }).write(out, doc);
console.log(info, Math.round(fs.statSync(out).size / 1024), 'KB');
