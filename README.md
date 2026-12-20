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

## What's New in SIXER v3

- **Past Daily Overs Archive (Streak-Safe):** Replay missed Daily Overs (`2026-12-01` through yesterday, with curated lineups flagged) in Practice mode with saved per-day progress while leaving your live Daily Streak untouched.
- **Endless Nets Difficulty & Topic Packs:** Pair **Powerplay** (`30s`), **ODI** (`25s`), or **Test Match** (`15s`) pace with category filters (**All**, **Players**, **Records & ICC**, **Grounds**, **Teams**, **Coaches**), carried cleanly into `?challenge=` 1v1 links and Party rooms.
- **Smarter In-Over Batting UX:** Live **Used** entity chips track already-played names during the over, and spoiler-safe surname disambiguation lets you pick ambiguous players (e.g., `"Sharma"`) in one click.
- **Daily Global Leaderboard & Broadcast PNG Scorecards:** Compare today's Daily Over against global players (`Better than X%` percentile + Top 10 board via Supabase RPC) and download a `1200×675` PNG scorecard from the innings summary.
- **Party Mode Rematch & Squad Answer Reveal:** No-login 2–6 player Supabase Realtime rooms (`?room=CODE`) keep picks spoiler-free mid-over, reveal everyone's named answers per ball on the final Scorecard, and support one-click Host Rematches.
- **6-Run Vault & Career Match Log:** Collect unlocked `Out of the Park` (`+6`) deep cuts in your **6-Run Vault** and review your last 20 overs in the **Career Scorecard**, backed by an installable PWA with network-first `.dat` updates (`public/sw.js`).
- **Core Game Mechanics:** Date-keyed daily lineup (`data-src/daily_overs.json`) with deterministic C++20 PRNG fallback + 7-day rolling lookback exclusion, and 1 tactical **DRS Review** per over (**Third Umpire Hint** or **Free Hit +10s**, capped at 4 runs).

## Architecture

- **C++20 / WebAssembly Core (`cpp/`):** Owns all game state, curated Daily Over / PRNG over selection (`SplitMix64` / `FNV-1a`), difficulty- and category-scoped matching, BK-Tree fuzzy resolution (Lowrance–Wagner Damerau–Levenshtein), index-time name/venue variants, spoiler-safe `AMBIGUOUS` candidate lists, DRS hints, and in-Wasm ChaCha20 + HMAC-SHA256 + GZIP unpacking of `public/data/sixer.dat`. Compiled via Emscripten (`embind`) to committed `src/wasm/sixer_engine.js` and `src/wasm/sixer_engine.wasm`.
- **Thin Presentation Layer (`src/`):** React 19, TypeScript, Tailwind CSS v4, Framer Motion, Web Audio API synthesis (`sound.ts`), interactive 2.5D HTML5 Canvas + SVG stadium (`StadiumCanvas.tsx`), offscreen Canvas PNG scorecard exporter (`scorecardImage.ts`), and optional `@supabase/supabase-js` realtime/RPC layer.
- **Anti-Spoiler Obfuscated Cricket Data (`data-src/` → `public/data/sixer.dat`):** Plaintext `entities.json`, `questions.json` (215 verified questions), and `daily_overs.json` live locally in gitignored `data-src/` (see `data-src.example/` for schema) and are validated, gzipped, authenticated (`HMAC-SHA256`), and obfuscated (`SXR2` ChaCha20) into committed `public/data/sixer.dat` via `npm run pack:data`. This serves as transport compression and anti-spoiler obfuscation so casual source/network inspection does not reveal answers—not client-side DRM against memory inspection.

## GitHub Pages + Optional Supabase Setup

1. **GitHub Pages Deployment:** Configured via `.github/workflows/deploy.yml` with relative Vite `base: './'` so `/Sixer/` assets, `.wasm`, `?challenge=`, `?room=`, `manifest.json`, and `sw.js` resolve cleanly. CI runs schema validation, native C++20 unit tests (`npm run test:cpp`), `tsc && vite build`, and Chromium Playwright smoke tests (`npm run test:e2e`) before deploying.
2. **Optional Supabase Features & Friendly-Trust Model (Multiplayer, Daily Leaderboard & Missing-Answer Reports):**
   - **Friendly-Trust Security Model:** SIXER runs **accountless** with no user accounts or JWT authentication. Daily Standings (`COMMUNITY DAILY STANDINGS — FRIENDLY TRUST`) and Party Rooms (`Friendly-Trust honor mode`) assume friendly play while enforcing anonymous Supabase schema bounds (`record_daily_score` score range `6*sixes <= total_runs <= 24 + 2*sixes`, per-device rate limits, and client-side host/presence/slot guards in `PartyRoomStateTracker`). Do not treat public leaderboards or Realtime rooms as cheat-proof ranked ladders.
   - Run `supabase/schema.sql` in your Supabase project's **SQL Editor** to create `public.answer_picks`, `public.daily_scores`, `public.missing_answer_reports`, `public.rate_limit_buckets`, and the RPCs (`record_answer_pick`, `record_daily_score`, `get_daily_leaderboard`, `submit_missing_answer_report`).
   - Enable Realtime in your Supabase project settings.
   - Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env` locally (see `.env.example`) or as GitHub Actions Repository Variables for CI builds. Single-player, Daily Archive, and Super Over 1v1 work cleanly even without these variables.

## Local Development

```bash
# Install frontend dependencies
npm install

# Validate local data-src/ JSON schema, subset rules, manifest & pack public/data/sixer.dat
npm run pack:data

# Validate dataset integrity & committed docs/pool-manifest.json checksums (runs in CI when data-src/ is absent)
npm run validate:data

# Compile and run native C++20 engine unit tests (requires g++ or clang++)
npm run test:cpp

# Rebuild WebAssembly artifacts from C++ (requires activated emsdk)
npm run build:wasm

# Type-check and build production bundle
npm run build

# Run headless Chromium E2E smoke tests against dist/ (requires Playwright Chromium)
npx playwright install chromium
npm run test:e2e

# Start Vite dev server
npm run dev
```
