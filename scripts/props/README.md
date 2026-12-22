# The carriage and the bench

`src/world/models/*.glb` are already built: you only need this to change one. Licences are in `public/models/LICENSE.txt`.

| Model | Source | Licence |
|---|---|---|
| `train` | [Subway Car](https://sketchfab.com/3d-models/subway-car-abc21eee368448a4884376ef1fc444fa) by james_phan (GLB, also in the Objaverse dataset) | CC BY 4.0 |
| `bench` | [Modular Street Seating](https://polyhaven.com/a/modular_street_seating), Poly Haven (glTF, 1k) | CC0 |

1. In a scratch folder outside the repo: `npm i @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp`, and copy `build.mjs` there.
2. `node build.mjs train <subway car.glb> train.glb` or `node build.mjs bench <modular_street_seating_1k.gltf> bench.glb`

The game side is `src/world/models.ts` (the doors, the carriage's light) and `src/game/arrival.ts` (the opening scene).
