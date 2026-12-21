# Languageborne

A noir, isometric souls-like for learning languages. First slice: Polish, A1, Warszawa Centralna and Warsaw at night.
Shares accounts, sign-in and the API with Pythonborne (`stsglnt/pythonborne`, `server/`). See `docs/architecture.md`.

## Run locally

```bash
npm ci
npm run dev            # http://localhost:5174 (local mode: no sign-in, saves stay in this browser)
```

With the shared API: run the Pythonborne server (`cd ../pythonborne/server && uvicorn app.main:app --reload`),
copy `.env.example` to `.env.local` and fill in the publishable Supabase key.

## Checks (all must pass before a commit)

```bash
npm run typecheck && npm test && npm run check && npm run build
```

Deploying, adding content and the full guide come with the later PRs (see `docs/architecture.md`, section 7).
