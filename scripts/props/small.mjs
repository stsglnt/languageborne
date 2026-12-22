// Ready-made things from Poly Haven, made small: chosen parts joined into one mesh per material, fewer triangles, WebP textures.
//   node small.mjs <crate|lantern|radio|microphone|desk|fuses|table|chair> <file.gltf> <out.glb>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, flatten, join, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const KIND = {
  // keep: which nodes; loose: drop parts of the mesh that reach further than this from the middle (along x); tris: how many triangles to aim for; tex: colour texture size, small: the other textures'
  // (crates come in many sizes: without the rope handles and the latch, which would be stretched)
  crate: { keep: /^(?!.*latch).*$/, loose: 0.358, tris: 700, tex: 512, small: 256 },
  lantern: { tris: 2200, tex: 512, small: 256 },
  radio: { keep: /^(?!.*(cables|morse|antenna$)).*$/, tris: 4200, tex: 512, small: 512 },
  microphone: { keep: /microphone$/, tris: 900, tex: 256, small: 256 },
  desk: { keep: /^(?!.*tray).*$/, tris: 1800, tex: 512, small: 256 },
  fuses: { tris: 2600, tex: 512, small: 256 },
  table: { tris: 600, tex: 512, small: 256 },
  chair: { tris: 724, tex: 256, small: 256, stain: [0.3, 0.13, 0.07] }, // (white paint, stained dark)
};
const [what, from, to] = process.argv.slice(2), k = KIND[what];
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(from), root = doc.getRoot();
for (const n of root.listNodes()) if (n.getMesh() && k.keep && !k.keep.test(n.getName())) n.dispose();
for (const m of root.listMaterials()) { m.setOcclusionTexture(null); if (k.stain) m.setBaseColorFactor([...k.stain, 1]); }
const count = () => root.listMeshes().reduce((s, m) => s + m.listPrimitives().reduce((t, p) => t + p.getIndices().getCount() / 3, 0), 0);
await doc.transform(prune(), dedup(), flatten(), join({ keepNamed: false }), weld());
if (k.loose) for (const m of root.listMeshes()) for (const p of m.listPrimitives()) {
  // parts that hang together, by the corners they share
  const P = p.getAttribute('POSITION'), I = [...p.getIndices().getArray()], ids = new Map(), up = [];
  const id = i => { const key = P.getElement(i, []).map(x => x.toFixed(4)).join(); if (!ids.has(key)) { ids.set(key, up.length); up.push(up.length); } return ids.get(key); };
  const top = a => { while (up[a] !== a) a = up[a] = up[up[a]]; return a; };
  for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [0, 1, 2].map(j => top(id(I[i + j]))); up[a] = b; up[top(b)] = top(c); }
  const far = new Set(I.filter(i => Math.abs(P.getElement(i, [])[0]) > k.loose).map(i => top(id(i))));
  p.getIndices().setArray(new Uint32Array(I.filter((_, n) => !far.has(top(id(I[n - (n % 3)]))))));
}
const before = count();
await doc.transform(simplify({ simplifier: MeshoptSimplifier, ratio: k.tris / before, error: 0.02 }));
console.log(what, before, '→', count(), 'triangles');
await doc.transform(
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [k.tex, k.tex], quality: 82, slots: /baseColor/ }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [k.small, k.small], quality: 80, slots: /normal|metallic/ }),
  prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
await io.write(to, doc);
