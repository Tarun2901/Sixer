# SIXER

A timed reverse-trivia cricket game: 6 balls per over, where obvious household names score singles and deep cricket lore clears the rope for six.

**Play Live:** [tarun2901.github.io/Sixer](https://tarun2901.github.io/Sixer/)

![SIXER Gameplay](docs/gameplay.png)

## Scoring Tiers

- **0 Runs (`Clean Bowled`):** Timeout or left ball.
- **1 Run (`Tap & Run`):** Immediate household names.
- **2 Runs (`Quick Double`):** Mainstream international picks.
- **3 Runs (`All-Run Three`):** Solid cricket-fan knowledge.
- **4 Runs (`Vintage Cut`):** Niche, era-specific, or lesser-cited picks.
- **6 Runs (`Out of the Park`):** Ultra-obscure deep trivia.

## What's New in SIXER v2

- **Novel Daily Over Schedule:** Date-keyed daily lineup (`data-src/daily_overs.json` packed into `public/data/sixer.dat`) with automatic deterministic PRNG fallback in C++20 for unmapped dates.
- **Endless Nets Difficulty Modes:** Choose between **Powerplay** (`30s`, easy pool, generous BK-Tree tolerance), **ODI** (`25s`, balanced pool, standard tolerance), and **Test Match** (`15s`, hard pool, strict BK-Tree tolerance).
- **DRS Lifelines:** 1 tactical DRS Review per over offering **Third Umpire Hint** (`4`/`6`-run clue) or **Free Hit (+10s)** timer boost.
- **Super Over 1v1 Async Challenges:** Share `?challenge=` links preserving your exact seeded 6-ball over and compare ball-by-ball scores with a WIN / LOSS / TIE banner.
- **Live Multiplayer Party Rooms & Community Rarity % (Optional Supabase):** No-login 2-6 player rooms via Supabase Realtime Broadcast/Presence (`?room=CODE`) plus live `Picked by X% of players` stats via Postgres RPC (`supabase/schema.sql`). Works 100% offline with graceful fallback when unconfigured.
- **Career Stats & PWA Installability:** Local browser persistence (`localStorage` + `sixer_device_id` UUID, zero IP caching) for Overs Played, Batting Average, Career Strike Rate, Total Sixes, and Daily Streak, plus installable PWA manifest and service worker.

## Architecture

- **C++20 / WebAssembly Core (`cpp/`):** Owns all game state, curated Daily Over / PRNG over selection (`SplitMix64` / `FNV-1a`), difficulty-scaled BK-Tree fuzzy resolution (Lowrance-Wagner Damerau-Levenshtein), DRS hints, and in-Wasm ChaCha20 decryption of `public/data/sixer.dat`. Compiled via Emscripten (`embind`) to committed `src/wasm/sixer_engine.js` and `src/wasm/sixer_engine.wasm`.
- **Thin Presentation Layer (`src/`):** React 19, TypeScript, Tailwind CSS v4, Framer Motion, Web Audio API synthesis (`sound.ts`), interactive 2.5D HTML5 Canvas + SVG stadium (`StadiumCanvas.tsx`), and optional `@supabase/supabase-js` realtime/RPC layer.
- **Encrypted Cricket Data (`data-src/` → `public/data/sixer.dat`):** Plaintext `entities.json`, `questions.json` (200+ questions), and `daily_overs.json` live locally in gitignored `data-src/` (see `data-src.example/` for schema) and are validated and ChaCha20-encrypted into committed `public/data/sixer.dat` via `npm run pack:data` so plaintext answers never appear in Git or browser JS bundles.

## GitHub Pages + Optional Supabase Setup

1. **GitHub Pages Deployment:** Configured via `.github/workflows/deploy.yml` with relative Vite `base: './'` so `/Sixer/` assets, `.wasm`, `?challenge=`, `?room=`, `manifest.json`, and `sw.js` resolve cleanly without root path assumptions.
2. **Optional Supabase Features (Multiplayer & Rarity %):**
   - Run `supabase/schema.sql` in your Supabase project's **SQL Editor** to create `public.answer_picks` and `record_answer_pick(p_question_id, p_entity_id)`.
   - Enable Realtime in your Supabase project settings.
   - Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` locally (see `.env.example`) or as GitHub Actions Repository Variables for CI builds. Single-player and Super Over 1v1 work cleanly even without these variables.

## Local Development

```bash
# Install frontend dependencies
npm install

# Validate local data-src/ JSON schema and pack encrypted public/data/sixer.dat
npm run pack:data

# Validate cricket JSON schema alone (skips gracefully in CI when data-src/ is absent)
npm run validate:data

# Compile and run native C++20 engine unit tests (requires g++ or clang++)
npm run test:cpp

# Rebuild WebAssembly artifacts from C++ (requires activated emsdk)
npm run build:wasm

# Type-check and build production bundle
npm run build

# Start Vite dev server
npm run dev
```
