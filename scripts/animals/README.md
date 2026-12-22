# Animal models

`src/actors/animals/*.glb` are already built: you only need this to add or change one. Licences are in `public/models/LICENSE.txt`.

| Model | Source | Licence |
|---|---|---|
| `beagle`, `shepherd` | [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), `Assets/Animals/Dog_*` | MIT |
| `cat` | [3d modelling my cat: Fripouille](https://sketchfab.com/3d-models/3d-modelling-my-cat-fripouille-0ab14bf98e754f8d90fe1bf1c84ca66c) by guillaume bolis | CC BY 4.0 |
| `rat` | [Street Rat](https://polyhaven.com/a/street_rat) by Sean Buckley, Poly Haven | CC0 |

1. In a scratch folder outside the repo, install what `scripts/characters/README.md` lists, and copy both script folders there side by side.
2. `python textures.py <colour> <normal or -> tx/<name> <size> [<eye image>]`
3. `node build.mjs <beagle|shepherd|cat|rat> <model file> tx/<name> <name>.glb`

All four get the same joints, whose axes are the world's in the rest pose. The rat came without a skeleton, so its joints and skin
are made in `build.mjs`. None has clips: `src/actors/animals.ts` solves the legs. Look at them at `/characters/`.
