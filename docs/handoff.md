# Handoff: animals, then loading

Written 2026-12-22, after the new characters went live (commit `2b8119a`). Delete this file once both tasks are done.

Stan asked for two things next:

1. **Animals** that match the new people. The dogs, cats and rats are still made of boxes.
2. **An animation while the game loads**, with the game **split into lazily loaded chunks where possible**.

His bar for the characters was "almost as in normal non browser game", smooth. He asked for free three.js models to be reused.

## Where things stand

- People are done: Microsoft Rocketbox models (MIT), one shared skeleton, motion-captured clips. The build steps are in
  `scripts/characters/README.md`, the runtime in `src/actors/people.ts`.
- `main` is the live site: Cloudflare Pages builds it to https://languageborne.pages.dev. Stan wants every change live, not just previewed.
- Three untracked PNGs in the repo root are Stan's. They are not part of any commit so far.

## 1. Animals

Done 2026-12-22: `scripts/animals/README.md`, `src/actors/animals.ts`.

## 2. Loading

**Measured on the live site** on 2026-12-22: guest, first district, about 6 s after opening, sizes as transferred.

| What | KB | Blocks the first frame? |
|---|---|---|
| JavaScript (three.js 178, game and all its content 84, rest 20) | 282 | yes |
| Fonts | 159 | three of the faces are waited for |
| `traveler.glb` 433 and `clips.glb` 484 | 917 | yes |
| 7 other people | 2,255 | no, they appear as they arrive |
| Music | 2,197 | no, it starts after the world is up |

So the game waits for about **1.35 MB**, not for everything. All the people together are 8 MB, but each is already its own file, fetched only when needed.

**The wait that is probably worst is not file size.** In `boot()` (`src/game/main.ts`), signed-in players wait for `saves.load()`, which asks the server
for the save. The server sleeps when idle, and the comment in `src/platform/api.ts` says the first call can take up to a minute. There is no
timeout, and the models only start downloading after it returns. This comes from reading the code; it was not timed.

**The screen now.** `play/index.html` has a static `#boot` ("Warszawa Centralna, noc." / "Ładowanie…"), styled in `src/game/game.css` and removed at the end
of `boot()`. `travel()` between districts is a black fade of fixed length: it neither preloads nor waits, so people can pop in afterwards.

**Suggested order**

1. Start `preload(['traveler'])` and the fonts at the top of `boot()`, alongside the save. Small change, helps every signed-in player.
2. The animation. Put it in `play/index.html` with inline CSS so it shows before any script or stylesheet arrives. CSS `transform`/`opacity`
   animations keep moving while the main thread builds the world. The game opens with a train arriving at night, which is a natural theme.
   Respect `prefers-reduced-motion`.
3. Honest progress: `preload` reports nothing today. Count finished files, or use the loader's progress events. While waiting for the server, say so.
4. On `travel()`, preload the next district's people while the screen is black, with an upper limit on the wait. The list is `npcs[].look.model`, as in `boot()`.
5. Splitting further. The best candidates are `clips.glb` (sitting and talking are not needed for the first frame) and the traveler's textures.
   The content is all in the 84 KB game chunk, so splitting it by district gains little. three.js is needed at once.

**Trap.** Don't simply put a timeout on the server save. If it fails, `load()` uses this browser's copy or a new game, and `boot()` saves right after
starting, with the current time. That would overwrite newer progress from another device. Starting early needs a rule for the late answer first.

**Also seen once:** a dev load took about 5 s after the files had arrived; a clean reload took 0.4 s. Not explained. Building the world and compiling
shaders happen before `#boot` is removed, so watch that part too.

## Checking and shipping

- Before a commit: `npm run typecheck`, `npm test`, `npm run check`, `npm run build`. They are independent and can run at the same time.
- Dev server: `languageborne` in `.claude/launch.json`, port 5174. `/play/?guest` skips sign-in; `/play/?guest&new` also ignores the save.
- Test loading on a **production build with a throttled network and an empty cache**; the dev server hides the problem.
- Speed to hold: about 22–26 ms a frame on Stan's Mac, of which people cost 1–2 ms.
- `git fetch` before pushing: several sessions use this repo. A push with large binaries failed with HTTP 400, and the `rtk` wrapper hid it by printing
  "Everything up-to-date". This worked: `rtk proxy git -c http.postBuffer=52428800 push origin HEAD:refs/heads/main`. Then check that the live site has changed.

## Not checked, and small leftovers from the characters

- Never tried on a real phone, for looks, speed or loading.
- Praga, Stare Miasto, Plac Defilad and the roof boss were not looked at in-game with the new people.
- A little hair pokes through the kiosk lady's beret. The Voice on the roof is still an abstract shape.
- Stan's reference detective (Tripo3D) needs an account to download. If he supplies the GLB and its licence allows it, it could be tried on this skeleton.
