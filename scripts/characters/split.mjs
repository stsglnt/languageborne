// Splits the motion clips in two: what the traveler needs at once, and the rest. usage: node split.mjs <all.glb> <out dir>
import fs from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
const [src, dir] = process.argv.slice(2);
await MeshoptEncoder.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const FIRST = ['m.idle', 'm.walk', 'm.stride', 'm.run'], bytes = fs.readFileSync(src);
// data shared between clips stays: prune drops only what nothing uses
for (const [name, first] of [['clips', true], ['clips-more', false]]) {
  const doc = await io.readBinary(new Uint8Array(bytes));
  for (const a of doc.getRoot().listAnimations()) if (FIRST.includes(a.getName()) !== first) { a.listSamplers().forEach(s => s.dispose()); a.listChannels().forEach(c => c.dispose()); a.dispose(); }
  await doc.transform(prune({ keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(`${dir}/${name}.glb`, doc);
  console.log(name, doc.getRoot().listAnimations().map(a => a.getName()).join(' '), doc.getRoot().listNodes().length, 'nodes', Math.round(fs.statSync(`${dir}/${name}.glb`).size / 1024), 'KB');
}
