# SIXER

A timed reverse-trivia cricket game: 6 balls, 25 seconds per prompt, where obvious answers score singles and deep cricket lore clears the rope for six.

![SIXER Gameplay](docs/demo.gif)

## Scoring Tiers

- **0 Runs (`Clean Bowled`):** Timeout or left ball.
- **1 Run (`Tap & Run`):** Immediate household names.
- **2 Runs (`Quick Double`):** Mainstream international picks.
- **3 Runs (`All-Run Three`):** Solid cricket-fan knowledge.
- **4 Runs (`Vintage Cut`):** Niche, era-specific, or lesser-cited picks.
- **6 Runs (`Out of the Park`):** Ultra-obscure deep trivia.

## Architecture

- **C++20 / WebAssembly Core (`cpp/`):** Owns all game state, deterministic date-seeded Daily Over selection (`SplitMix64` / `FNV-1a`), and multi-stage entity resolution. Normalizes Unicode/punctuation, guards ambiguous surnames, and runs Lowrance-Wagner Damerau-Levenshtein fuzzy lookup over a **BK-Tree** index. Compiled via Emscripten (`embind`) to `src/wasm/sixer_engine.js` and `src/wasm/sixer_engine.wasm` (tracked in repo for zero-setup JS builds).
- **Thin Presentation Layer (`src/`):** React 19, TypeScript, Tailwind CSS v4, Framer Motion, Web Audio API synthesis (`sound.ts`), and an interactive 2.5D HTML5 Canvas + SVG stadium (`StadiumCanvas.tsx`) wired through `src/engine/wasmBridge.ts`.
- **Audited Data (`src/data/`):** Curated `entities.json` and `questions.json` loaded dynamically into the C++ engine at startup.

## Local Development

```bash
# Install frontend dependencies
npm install

# Validate cricket JSON schema, tier calibration, and entity links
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
