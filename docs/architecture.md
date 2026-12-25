# Languageborne: architecture plan (for review before the build)

Status: approved with one change (2026-12-21): Languageborne lives in its own repo (option B). The shared FastAPI server stays in the Pythonborne repo and gets the Languageborne endpoints there.

## 1. What Pythonborne already has (and what we reuse)

| Piece | Where in Pythonborne | Reuse for Languageborne? |
|---|---|---|
| Google sign-in via Supabase (PKCE), JWT verified by the API against Supabase's JWKS | `client/src/platform.ts`, `server/app/auth.py` | **Yes, as is.** Same Supabase project, same Google OAuth client, same `players` table. One account works in both games. |
| Player model (`players`: id = Supabase user id, email, last_seen_at) | `server/app/models.py` | **Yes, shared.** |
| Save storage (`saves`, one row per player) | `server/app/routers/me.py` | **No, it's Pythonborne's slot.** Languageborne gets its own table `lb_saves`, so the two saves can never overwrite each other. |
| Event log (`events`, append-only) | `models.Event` | **Yes.** Languageborne writes events with `kind` prefixed `lb.` (e.g. `lb.test`, `lb.death`). |
| Owner-only admin (`/v1/admin/players`, `OWNER_EMAIL` + verified Google) | `server/app/routers/admin.py`, `client/src/ui/admin.ts` | **Yes.** Same `require_owner` guard, plus a new `/v1/admin/lb` endpoint for Languageborne stats. |
| Guests ping | `routers/guests.py` | Not in the slice (see decision 4). |
| Co-op, leaderboard, echoes, Study Quest | | **Not included**, as you asked. |
| Hosting: Cloudflare Pages (client) + Render free plan (API) + Supabase (DB, auth) | `DEPLOY.md` | **Yes.** A second Cloudflare Pages project for the new domain, and the **same** Render service and Supabase project. |
| Phaser 2D engine, game code, content pipeline | `client/src/...` | **No.** Languageborne is a 3D isometric diorama, so it uses three.js. Same toolchain (TypeScript, Vite, Vitest). |

## 2. How to split shared and separate parts

### Chosen: separate repo for the game, shared backend (option B)

```
~/MyProjects/Languageborne/        NEW repo (stsglnt/languageborne): the game
  src/  content/  public/  scripts/  README.md
~/MyProjects/pythonborne/          existing repo: the shared API gains Languageborne routes
  server/app/routers/lb.py         NEW: Languageborne save + events + stats
  server/app/routers/admin.py      + GET /v1/admin/lb
  server/alembic/versions/0009_languageborne.py   NEW: additive tables only
```

- Languageborne deploys as its own Cloudflare Pages project from its own repo, so its pushes never rebuild Pythonborne.
- The shared API stays one Render service (one cold start, one auth implementation, one admin guard). Backend features for Languageborne are a PR in the Pythonborne repo, merged **before** the frontend PR that needs them. `docs/API.md` there documents the `/v1/lb/*` contract.
- The sign-in helper (Supabase PKCE + bearer calls, about 80 lines) is copied into Languageborne (`src/platform/`), not shared as a package: too small to be worth a package, and Pythonborne's client stays untouched.

### How Pythonborne stays safe
- Migrations are **additive only** (new `lb_*` tables). RLS on, no policies.
- The Languageborne router is a separate module. Pythonborne endpoints and response shapes don't change.
- Every server PR runs Pythonborne's full check list from `AGENTS.md`.
- Settings: the API allows this site through `languageborne_origins` in Pythonborne's `server/app/config.py`; the live build's public settings are in `.env.production`. In Supabase, redirect URLs must include `https://languageborne.pages.dev/` and `http://localhost:5174/`.

## 3. Backend additions (server, Python)

New tables (migration `0009_languageborne`):

| Table | Columns | Purpose |
|---|---|---|
| `lb_saves` | player_id (PK, FK players), data JSONB, client_updated_at, updated_at | Languageborne save: position, checkpoint, flags, inventory, journal, dropped words. Same last-writer-wins rule as `saves`. |
| `lb_stats` | player_id (PK), lang (`pl`), level (`A1`), words_learned, tests_passed, tests_failed, deaths, seconds_played, bosses_beaten, region, first_seen, last_seen | One row per player per language, updated by the server from events. Admin reads it without scanning events. |

Endpoints (all behind the existing `current_player`):
- `GET/PUT /v1/lb/me/save`: the same contract as `/v1/me/save`, on `lb_saves`.
- `POST /v1/lb/me/events`: a batch of up to 50 `{kind, data, at}` items, for example `test {id, ok}`, `word {id}`, `death`, `boss {id}` and `play {seconds}` (a heartbeat, capped per batch). The server appends them to `events` (`lb.*`) and updates `lb_stats`. Counters are computed by the server, not sent as totals, so a bad client can't write arbitrary numbers. `words_learned` counts distinct word ids.
- `GET /v1/lb/me/stats`: the player's own stats (shown in the journal).
- `GET /v1/admin/lb` (owner only): for every player who has played Languageborne, their email, first and last seen, sign-ins, and the stats above.

Tests are added to `server/tests/test_lb.py`, covering the save, events, stats, the 404 on the admin endpoint for non-owners, and that Pythonborne's save is never touched.

## 4. Frontend (Languageborne, `languageborne/`)

**Stack:** TypeScript, Vite, three.js (plus its examples' `EffectComposer`), and Vitest. There's no UI framework: the HUD and dialogue are plain DOM over the canvas, like Pythonborne's overlays. The fonts are self-hosted woff2 files with the Latin Extended subset, so Polish diacritics render: Oswald, Space Grotesk and Cormorant Garamond, all OFL.

**Repo:** `stsglnt/languageborne`, same toolchain versions as Pythonborne's client.

**Pages:** `/` is a landing page (title, short pitch, sign-in, "Play" and "Play as guest"). `/play` is the game. `/admin` is visible to the owner only.

**Engine modules:**
| Module | Does |
|---|---|
| `render/` | Renderer, a fixed orthographic iso camera (about 35° pitch, 45° yaw), and a third-person camera with a smooth blend between the two. Post-processing: tilt-shift DoF (a two-pass blur masked by screen Y and depth), bloom for the neon, and fog. Rain (instanced streaks plus a puddle-ripple decal), wet-ground reflections (roughness and env tricks, no SSR). `puddles.ts` lets water stand on the ground outdoors (a map's `puddles`, 0 to 1): dark smooth pools by a noise over the map, with a soft, capped shine from the lamps. `darkness.ts` makes a map's `dark` boxes places the lamps don't reach: every lit material dims there, except for the torch's own light (the game's only spotlight). |
| `render/occlusion` | Each frame, a ray from the camera to the player. Meshes tagged `occluder` that it hits fade to about 15% opacity, and fade back afterwards. |
| `world/` | Scenes built from data: a map file lists procedural props (building, tram, kiosk, platform, wall, stairs...) with position, size and colour, plus colliders, triggers, NPCs, enemies, checkpoints and doors. The props are procedural geometry (a low-poly or papercraft look) built in code. CC0 Kenney or KayKit models only if a prop really needs one. |
| `actors/` | People are sculpted, textured models with motion-captured walking, running, standing, sitting and talking (Microsoft Rocketbox, MIT, prepared by `scripts/characters`). `people.ts` loads them, blends the clips by ground speed and lets a pose be laid over them by naming a joint; `traveler.ts` adds the torch (`torch.ts`: a long police torch, in his pocket until it is switched on), the strike with it and the cigar; `models.ts` casts the townsfolk, the Silent and the bosses; `wear.ts` makes hats, scarves and glasses. `animals.ts` has dogs, cats and rats on one skeleton of their own, their legs solved in code so feet never slide (prepared by `scripts/animals`). Look at everyone at `/characters/`. |
| `game/boot.ts` | The first script of `/play/`, kept tiny. The loading screen (a turning ring) is plain HTML and CSS in `play/index.html`, so it moves before anything else arrives. `boot.ts` starts code, fonts, the traveler and his motion together and moves the line forward; `main.ts` then builds the world under the screen. Everyone else loads after the first picture, the next district's people while the screen is dark. `early()` in `vite.config.ts` names the first files in the HTML and lets the start screen fetch them ahead. The server's save is never timed out: starting from an older copy would overwrite a newer one. |
| `input/` | WASD or arrows, click or tap to move (navmesh grid plus A*), a virtual stick and buttons on touch, Space to run, F to switch the torch, R or right click to attack, E or tap on a person to talk. |
| `combat/` | Health, stamina (attacking costs it, it regenerates when you're idle), and enemy state machines (patrol → notice → telegraph with a glowing wind-up and a ground decal → strike → recover). Death drops your "słowa" (the currency and XP) at that spot as a glowing echo. You start again at the beginning of the location, enemies reset, and walking over the echo recovers the słowa. Dying again first loses them. |
| `dialogue/` | Runs a dialogue graph from data: lines (Polish, with a hint or translation on demand), choices, and tests (multiple choice, word order, typed answer with diacritic-tolerant grading that accepts `zolty` for `żółty` with a gentle nudge). A typed answer always shows its words in their base form (`use`, or `oneOf` when the word itself is the question), so nobody guesses which words are wanted; only a `secret` test shows none. A failed test has a soft cost: you lose a few słowa. Nobody starts a talk over for one mistake: a `retry` node offers the same question again, and if he leaves, the talk goes on from that question next time (`resume` in the save). It never hard-locks you. |
| `quests/` | Flags and items. Conditions are declared in data (`requires: { flags: [...], items: [...], notFlags: [...] }`) on doors, gates, NPC branches and boss spawns. He never names what he hasn't learned: an item's plain name is only what anyone can see, `names: [{ when, pl, en }]` replaces it once he's been told, a case's `notes` and narrator `branch` nodes do the same for what he writes and thinks, and a find made before its owner is met has its own dialogue path. Effects (`set`, `give`, `take`, `open`) are also declared in data. |
| `scenes/` | Map ↔ sub-area transitions with a short fade, and spawn points by id. |
| `save/` | The local save always, plus the server (`/v1/lb/me/save`) when signed in. Events are batched to `/v1/lb/me/events` every 15 s and when the page hides. |
| `ui/` | A dialogue box at the bottom (Cormorant Garamond for the Polish line, Space Grotesk for the hint), health and stamina bars, the słowa count, and a vocabulary journal (words met or learned, with translation and an example). |

**Performance:** target 60 fps on a mid-range laptop and 30 fps on a phone. Phones (and `?q=low`) skip the tilt-shift and antialiasing, run bloom at a third of the resolution, use 4 pooled neon lights instead of 8, a third of the rain, and cap the pixel ratio at 1.25. `?q=high` forces the full look.

## 5. Content and data (easy to edit and extend)

```
content/
  locales/pl/
    meta.yaml              language name, diacritics list for typed-answer tolerance
    a1/
      vocab.yaml           id, pl, en, part of speech, gender, example sentence, tags
      tests/*.yaml         reusable tests: type (choice | order | typed), prompt, answer(s), distractors, hint
      dialogues/*.yaml     NPC dialogue graphs referencing vocab and test ids
  maps/
    centralna.yaml         Map 1 (the start): layout, light and air (`env`), NPCs, enemies with the boss,
                           checkpoints, gates and grilles with conditions, pickups, triggers, exits
    srodmiescie.yaml       Map 2: the street, the embankment, the Vistula and the bridge
  quests.yaml              items, flags, and the cases shown in the notebook ("Sprawy")
```

- I chose YAML over JSON because it's friendlier for long Polish text and comments. It's converted to JSON at build time (a Vite plugin), so the browser ships no YAML parser.
- `npm run check-content` validates the schema, unique and stable ids, references (every test, word, flag and item referenced exists), unreachable dialogue nodes, and missing diacritics in known words (it flags `zolty` where `żółty` is expected).
- Every Polish line is A1, natural and checked for grammar and diacritics. I'll list every line in the PR so you can review the language.
- Adding A2 means adding `locales/pl/a2/`.

### Languages

The start screen asks which language to learn (`src/systems/lang.ts`; the game's address carries it: `/play/?lang=fr`). There are two: Polish and French, both A1–B2.

- **Polish is the base.** The maps, quests, puzzles and the shape of every dialogue exist once, with Polish words in them. Nothing in a Polish file knows about other languages.
- **Another language is an overlay** (`content/locales/fr/`, put on by `src/content/adapt.ts`, fetched only by who plays it). `dialogues.yaml`, `tests.yaml` and `vocab.yaml` give the words under the Polish ids; `strings.yaml` gives the fixed texts of the interface and the maps, with the Polish text as the key (`tr('…')` in the code); `puzzles.yaml`, `voices.yaml` and `exam.yaml` are the same for the puzzles, the garbled speech and the exam. A test keeps its id but may ask something else entirely: French has its own (articles, passé composé or imparfait, the conditional, the passive, agreement, the subjunctive).
- **Garbled signs and speech** follow the language's own spelling (`src/systems/aphasia.ts`).
- **Why French in Warsaw:** the family speaks it at home, and it is the language the book was read to him in. The passers-by wonder about it; the exam and the epilogue give the answer.
- **A new Polish line needs a French one.** `npm run check` lists what is missing, and `src/content/french.test.ts` fails until it is there (the game would show the Polish).
- **The comic** is one set of pictures, lettered in Polish. Another language's words lie over that lettering as text (`over` in `src/ui/sheet.ts`, the places in `game.css`): a new page needs a place there too.
- **Saves:** each language has its own. In the browser under its own key; on the server in the player's one document, the Polish save at the top as always and the others under `langs` (`src/platform/sync.ts`).
- **A third language:** its code in `LANGS`, a folder in `content/locales/`, a file like `src/content/fr.ts` in `packs.ts`, its garbling in `aphasia.ts`, and its texts on the start screen (`src/landing.ts`, `index.html`).


## 6. The slice: what you'll be able to play

> **Built so far** (the plan below came first; this is where it stands):
> - Map 1: the station with its platform, ticket hall, kiosk checkpoint and ticket gate. Pan Zenon's glasses case opens the storeroom off the platform. The duty officer ("Dyżurny Centralnej", a boss with combo swings) drops the key to the grille on the stairs.
> - Map 2: the street with its tram, milk bar and Palace, in fog. West of it are the embankment, the Vistula and the tram bridge. The bridge terminal's code opens the barrier, but he won't walk the bridge (`turnback` on the map): he looks for a tram driver. Pan Bogdan sits hungry in the milk bar; once you have ordered him a meal and Zosia has her cat back, he walks to his tram. There he gets three words back (hamulec, drzwi, and where to go) and his tram runs.
> - The world: a city that has forgotten its words, and a traveler who believes he was called there to find out why. The hidden story (a translator after a stroke, the game as his recovery) and how it is told are in `docs/story-twist.md`.
> - Words come back with the story: one number, clarity (`recovery` in `quests.yaml`), runs every sign, screen and spoken line through an aphasia filter (`src/systems/aphasia.ts`): jargon at first, then slipped letters, then clean Polish. People's lines settle into Polish as you read them; those who have lost their words speak `script: garbled`. Chalk (`kind: chalk`, `script: pl`) is always readable.
> - A new game opens with a typed prologue (a letter signed "L."), then the train pulls in and you step out (`intro` in a map file). Saves are version 3, so older ones start over.
> - Only bosses fight; everyone else in a coat wanders and stares. A lost boss fight restarts it. Passers-by, dogs, cats and voices from windows (`life:` on a map, `voices.yaml`). Cats and dogs aren't afraid of him: they turn to him and wait, and he can kneel and stroke them (`World.stroke`); only rats run.
> - Marek (the station boss) stands down when you read him his own notebook (`boss.peace` on a map enemy: while `requires` holds he won't attack and can be talked to; passing his tests sets `restored` and he gives the key, and he turns back into the person he was, `human`). Without the ticket or the notebook it is too early and he attacks; so he does if you hit him. The same goes for Henryk and Witold.
> - The Silent attack only where you shouldn't be yet (`grounds` on a map: a rectangle and the condition that makes it all right), and only while you are there: once you step out they break off, even mid-blow, and walk back to their post. Whoever stands guard has something to guard: the one under the Old Town's north wall keeps a page of words behind him (`wall-words`) and lets you be once you have it. A boss does the same at the edge of its `boss.arena`.
> - On Plac Defilad blocks of the Silent march to and fro (`marches` on a map: `from`, `to`, `files`, `ranks`; the drill is `systems/march.ts`, what is seen and heard `game/march.ts`). They are scenery, not enemies: they never attack, halt as one when somebody stands before them, and turn their heads after him. The rule of one wandering Silent to a district is about `enemies` and still holds. A block is drawn from one animated man's bones, so a big one is cheap; weak devices get half the rows.
> - Gates with `opens` are opened by hand (E) once `requires` holds. The ticket barrier can also be forced without a ticket.
> - The bridge code comes from Pani Halina by the river, for the society's password chalked on the hotel wall; the terminal only speaks glyphs.
> - Pani Krysia, the station cleaner, counts with you (numbers) and tells you how to get into the duty room. Pan Leszek at the street kiosk sells coffee (ordering, prices): the first cup is free, later ones cost six słowa, and coffee restores health (`heal` effect; conditions can ask for a number of słowa).
> - Rest spots have seats (`seat` on a checkpoint): resting sits the traveler down; moving gets him up. Standing still for a while, or sitting, he smokes a cigar (only outdoors: never where `sky` is none).
> - People have something to do: on a map `seat` puts someone on a bench (you can take the free place beside them and talk from there), `busy: lean` has them lean on what is behind them, `busy: paint` stands them at an easel. Down in the station people wait for the train, pacing the platform or leaning on its pillars. The traveler can get on it too while it stands (`game/departure.ts`): it always runs the same way, west to east, and only ever brings him back to the same station (`timetable` in the map file).
> - Pan Bogdan's tram (one of the `trams` on a map, `src/game/tramride.ts`, its inside in `src/world/tram.ts`) carries him between Śródmieście and Praga, both ways: `door`, `requires`, `end`, and `lines` said on the way. On the bridge the whole tram is seen from the side with the giant beyond it (`wide`). While a line is on the screen the tram crawls and the view stays. Saves that had already been across find it running (`beenAcross` in `systems/state.ts`). The depot's tram in Praga is another: no `driver`, so its cab is empty, and it goes to the Old Town and back. A third runs between `podwale`, the street behind the gateway in the Old Town's wall, and Plac Defilad.
> - The archive's own door leads into the library without a plan (`maze` on the map `labirynt`; `src/game/maze.ts`, its rules in `src/systems/maze.ts`). The corridors are built as he walks; there is no way back out, and whoever turns round finds another corridor there (which counts as no turn). The camera stays behind his shoulder, and the picture swims more with every turn (`engine.dream`, a uniform of the tilt-shift pass). His thoughts (`thoughts`, by the number of turns) don't stop him. After twelve turns the corridor ends where the map does. There the player is asked whether to jump (one answer, but it has to be given), and he comes out on Plac Defilad (`to`). A save made inside starts it again from the beginning. A way back may be a longer one: from the square it is the tram. Every way to a district has a way back that is open as soon as you have come through it (`src/systems/travel.test.ts`).
> - A saved game, and each district he travels to, stays behind the loading screen (or the dark) until every model has come, its shaders are ready and the picture runs smoothly (`settled` in `platform/files.ts`, `warm` in `render/engine.ts`). The engine also draws fewer pixels until pictures come quickly enough for the device, and remembers how many it managed (`watch`). Lamps out of reach of a spot are skipped in the shaders (`render/darkness.ts`).
> - People notice his torch: talk to someone with it on and about half of them (`NOTICE_TORCH`, rolled once a visit) say something about it first, each in their own way (`torch` in `voices.yaml`); he puts it out while they talk and switches it on again after (`World.byTorchlight`). The others don't notice, and it stays on. Passers-by may remark on it, too.
> - More on people: `glasses` on a map's person: they put them on once you have given them back.
> - The pharmacy in Praga (map `apteka`): Pan Ryszard coughs and can't leave his candles. Pani Wanda's labels have lost their letters, so she says where the syrup stands (in the corner, behind the chairs); he finds it, learns how to take it and tells Pan Ryszard (dialogues `ryszard`, `wanda`).
> - The milk bar on Śródmieście (map `bar-mleczny`), where Pan Bogdan sits (`service.treat`: a meal ordered for somebody else, brought to their chair; `when`, `leaves` and `arrives` on a map's person: when they are there, how they walk out, and how they walk in the first time). Pani Jadzia takes an order for naleśniki and kompot; sit at any table and she brings the plate (`service` on the map, `src/game/waitress.ts`), and he eats it. Get up or leave before it comes and she remarks on it.
> - Every district has a room to go into, with a quest of its own: `rzeczy-znalezione` (Centralna), `hotel` and `bar-mleczny` (Śródmieście), `pasmanteria` and `apteka` (Praga), `kawiarnia` (Stare Miasto), `szatnia` (Plac Defilad). Pani Róża's red glove runs through the new ones (`docs/story-twist.md`, 10).
> - The loud ventilator (Śródmieście, on the clinic's wall): an npc of kind `fan` (`world/fan.ts`), heard within 15 m (`audio.setFan`). Pani Jola holds her ears (`busy: ears`) until `calm` holds. Its motor is bought from Pan Zygmunt (30 słowa, 20 for whoever says it's too dear) or found for nothing in the yard. Mended, it breathes like somebody asleep: the ward again, never explained.
> - Finds: on the ground every pickup is the same blinking light. Taken, the thing itself comes up in the middle of the picture for about three seconds with its name in Polish and English (`render/reveal.ts`; Space, Enter, E or a click hurries it), and then its note is read. So do what a boss drops and what a puzzle gives. The models are in `world/finds.ts`, by item id; a pickup that is no item names its own (`thing: { model, pl, en }`). A test fails if anything that can be found has no model.
> - What people are busy with (`busy:` on an npc): `lean`, `paint`, `read`, `sweep`, `knit`, `eat`, `phone`, `pocket` (`actors/work.ts` says which can be done sitting; the poses are in `actors/poses.ts`). They stop while somebody talks to them. Passers-by read too, sit on free benches (`life.sitters`), stand talking in twos (`life.chats`), kneel to a cat or somebody's dog, and some walk off and never come back (way `gone`). Nobody a quest needs is a passer-by.
> - Optional cases: `optional: true` on a quest in `quests.yaml`. `systems/cases.ts` sorts them into closed, open and never found; `ui/ending.ts` shows the count after the epilogue, and the notebook does from then on (`palac.awake`).
> - Coats: the hero's own or the black one from the watch case (`docs/story-twist.md`, 11). `COATS` in `systems/state.ts` lists them, the dialogue effect `wear` or the notebook puts one on, and it is kept in the save (`coat`, absent = his own). The black one is his own model recoloured in the shader (`actors/traveler.ts`).
> - Nobody he can talk to is out of sight: a house fades for a person behind it within 17 m as it does for him (`render/occlusion.ts`), and the content check rejects an npc behind a tall thing that can't fade.

**Intro:** a train pulls into Warszawa Centralna. A short camera move, then control. Propaganda screens loop machine pidgin ("OBYWATEL. SŁOWO = ZBĘDNE. KONTYNUUJ.").

**Map 1, underground:** platforms, a tunnel, the ticket hall, a service corridor, and the neon kiosk (a checkpoint).
- NPCs with no markers: the kiosk keeper (greetings and introductions, gives the first words), a cleaner (numbers and counting), a stranded traveler (asking for directions; their quest opens the locked service room), and a vendor (ordering, prices, buying a ticket).
- The hidden area is the service room behind a locked door. Inside are a cache of słowa and a lore note.
- Enemies: 2 drone types and 1 guard type.
- The boss is a corrupted station guard ("Strażnik Peronu"). The camera blends into third person at the arena. Beating him drops the surface key.
- The surface stairs door needs that key.

**Map 2, Warsaw at night:** about 3× the mockup diorama.
- Landmarks: the Palace of Culture as a dark spire, the Vistula and a bridge, concrete blocks, a tram and tram stop (a checkpoint), and the milk bar "BAR MLECZNY „Pod Łabędziem”" with its shop.
- The bridge gate opens after a language test with its guardian (a mixed A1 test).
- Hidden entrance: behind the milk bar a sub-scene loads, holding a back room, a cook NPC and a quest item. A second hidden entrance, a sewer grate, is optional if time allows.
- The final boss is visible in the distance near the Palace: huge, glitching and half machine, with a short third-person reveal shot. It can't be fought in this slice.

## 7. PR plan (small and reviewable, each with screenshots at 1920×1080 and 375×812)

1. **Server (Pythonborne repo, branch `languageborne-api`):** the `lb_*` tables, routes, admin endpoint and tests. No frontend.
2. **Languageborne scaffold (new repo):** Vite, three.js, fonts, landing page, sign-in through `src/platform/`, saves and events wiring, `/admin` page, Cloudflare config. Shows an empty scene.
3. **Rendering core:** the iso camera, tilt-shift, rain, fog, neon, occlusion fade, the player with animations, input (keys, click and touch), and the third-person blend. Shown in a test diorama.
4. **Systems:** the dialogue engine and the three test types, quests and flags, checkpoints, combat and death drops, the journal, and the content validator.
5. **Map 1:** station content, NPCs and dialogues, enemies, the boss and key, the hidden service room, and the intro.
6. **Map 2:** the city, the bridge gate, the hidden milk-bar back room, and the distant boss reveal.
7. **Docs and polish:** README (run, deploy to the new domain, add content), DEPLOY.md and AGENTS.md sections for Languageborne, and a final screenshot pass.

## 8. Decisions for you (answer like "1. ok 2. change X")

1. **Repo split:** decided: separate repo for the game, shared API (option B).
2. **Domain:** which domain? I'll start on `languageborne.pages.dev`. Connecting your own domain is a Cloudflare dashboard step you do once you've bought it, and the README will cover it.
3. **Mockup source:** `art-mockups/source/` doesn't exist. Only the two built HTML files are in this folder, and their scene code is minified. I'll rebuild the look in readable code from the screenshots. Send the source if you have it and I'll reuse it.
4. **Guests:** can people play without signing in, saving locally only and not counted in the stats? I'd allow it, since the landing page converts better.
5. **Test answers in the browser:** A1 tests are graded in the browser, so the answers ship with the game. Pythonborne hides answers server-side, but the cheating risk is low here and it keeps the slice simple. OK?
6. **Commits:** the repo's `AGENTS.md` forbids AI attribution lines in commits and PRs. I'll follow that over my default.
