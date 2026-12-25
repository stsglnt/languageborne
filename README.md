# Languageborne

A noir, isometric souls-like for learning languages. Polish or French, A1–B2, in Warsaw at night: the start screen asks which.
Shares accounts, sign-in and the API with Pythonborne (`stsglnt/pythonborne`, `server/`). See `docs/architecture.md`.

## Run locally

```bash
npm ci
npm run dev            # http://localhost:5174 (local mode: no sign-in, saves stay in this browser)
```

With the shared API: run the Pythonborne server (`cd ../pythonborne/server && uvicorn app.main:app --reload`),
copy `.env.example` to `.env.local` and fill in the publishable Supabase key.

## Controls

- **Keyboard:** WASD or arrows to walk, Space (held) to run, F to switch the torch on or off, R to attack (with the torch), E to talk, sit on a bench, rest at a kiosk or check a locked door, Tab for the notebook (words and cases), M to mute, Esc for the settings (sound, keys, new game), C to toggle the third-person camera (testing).
- **Admin** (under the settings button; only the owner's account, and local development): jump to any map, person, puzzle or boss. From the first jump nothing is saved; "Back to my save" reloads the real one.
- **Dialogue:** Space, Enter, E or a click continues; T or the EN button shows the English line; 1–3 pick an answer; in word-order tests the number keys pick tiles and Backspace takes the last one back.
- **Mouse:** left click on the ground walks there, right click attacks toward the cursor.
- **Words:** English is off until you press "en" (or T while somebody talks); it then stays on everywhere until you press it again. Click a word in a conversation to keep it in the notebook ("Moje słowa") with its sentence; click it again to take it out.
- **Touch:** a stick appears under your left thumb (push it all the way to run), buttons on the right (cios, latarka, mów), tap the ground to walk; the notebook is behind "ustawienia".
- `?q=low` / `?q=high` forces the graphics quality, `?guest=1` plays without signing in, `?new=1` starts from a fresh save.

## Checks (all must pass before a commit)

```bash
npm run typecheck && npm test && npm run check && npm run build
```

`npm run check` validates `content/`: unique ids, every reference (tests, words, flags, items, dialogue nodes, enemy types, narrator lines), unreachable dialogue nodes, lines missing their English, and Polish that looks like it lost its diacritics (warnings).

Deploying, adding content and the full guide come with the later PRs (see `docs/architecture.md`, section 7).
