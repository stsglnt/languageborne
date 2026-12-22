# The carriage, the bench and smaller things

`src/world/models/*.glb` are already built: you only need this to change one. Licences are in `public/models/LICENSE.txt`.

| Model | Source | Licence |
|---|---|---|
| `train` | [Subway Car](https://sketchfab.com/3d-models/subway-car-abc21eee368448a4884376ef1fc444fa) by james_phan (GLB, also in the Objaverse dataset) | CC BY 4.0 |
| `bench` | [Modular Street Seating](https://polyhaven.com/a/modular_street_seating), Poly Haven (glTF, 1k) | CC0 |
| `crate` | [Wooden Crate 01](https://polyhaven.com/a/wooden_crate_01), Poly Haven | CC0 |
| `lantern` | [Street Lamp 01](https://polyhaven.com/a/street_lamp_01), Poly Haven | CC0 |
| `radio`, `microphone` | [Vintage Radio Transceiver](https://polyhaven.com/a/vintage_radio_transceiver), Poly Haven | CC0 |
| `desk` | [Metal Office Desk](https://polyhaven.com/a/metal_office_desk), Poly Haven | CC0 |
| `fuses` | [Power Box 01](https://polyhaven.com/a/power_box_01), Poly Haven | CC0 |
| `table`, `chair` | [Painted Wooden Table](https://polyhaven.com/a/painted_wooden_table), [Painted Wooden Chair 01](https://polyhaven.com/a/painted_wooden_chair_01), Poly Haven | CC0 |

1. In a scratch folder outside the repo: `npm i @gltf-transform/core @gltf-transform/functions @gltf-transform/extensions meshoptimizer sharp`, and copy `build.mjs` there.
2. `node build.mjs train <subway car.glb> train.glb` or `node build.mjs bench <modular_street_seating_1k.gltf> bench.glb`
3. The smaller things: `node small.mjs <crate|lantern|radio|microphone|desk|fuses|table|chair> <file_1k.gltf> <out.glb>`

The game side is `src/world/models.ts` (the doors, the carriage's light) and `src/game/arrival.ts` (the opening scene).
