# Character models

The people in `src/actors/people/*.glb` come from [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)
(MIT; licence in `public/models/LICENSE.txt`). They are already built: you only need this to add or change one.

1. In a scratch folder outside the repo: `npm i three @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer`,
   a Python with `pillow` and `numpy`, and a copy of these scripts.
2. Download the avatar's `Export/<Avatar>.fbx` and `Textures/*.tga` (no `*_specular`) into `av/<Avatar>/`.
3. `python textures.py av/<Avatar> tx/<name> '<options from cast.txt>'`, then `node build.mjs av/<Avatar> tx/<name> <name>.glb`.
4. Put the GLB in `src/actors/people/`, name it in a map's `look: { model: <name> }`, and add women to `WOMEN` in `people.ts`
   (they stand and walk with their own clips). Look at everyone at `/characters/`.

The traveler is `Medical_Male_01`: a lab coat turned trench coat. `REGIONS=regions.json node build.mjs av/Medical_Male_01 x x detective`
writes which triangles are coat, shirt, trousers and shoes; `textures.py` paints them (options
`{"size":1536,"head":1024,"nsize":1024,"beard":1,"regions":"regions.json","paint":{"coat":"#645639","trousers":"#4a3324","shoes":"#3a2014"}}`);
`node build.mjs … traveler.glb detective` drops the badge and lengthens the coat.
Last, `node knees.mjs traveler.glb clips-more.glb out.glb` (needs `sharp` too) takes out the bits of trouser that would push through the coat when he sits.

The motion-captured walks, idles, sitting and talking: `node clips.mjs <folder of clip fbx> all.glb`, then `node split.mjs all.glb <folder>`
makes `clips.glb` (what the traveler needs before the first picture) and `clips-more.glb` (the rest, loaded right after).
