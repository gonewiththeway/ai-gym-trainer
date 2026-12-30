# CHECKPOINT

Last updated (UTC): 2026-12-30T04:32:00Z

## Current Status

- **Phase**: 5-Feature Release Verified & Committed (`b117e23`)
- **Features Included**:
  1. **Local Voice Feedback** (`src/ui/voiceCoach.ts`, Web Speech API with smart cooldowns + `#btn-voice` toggle)
  2. **Bad-Rep Snapshot** (`src/ui/snapshotManager.ts`, worst-frame canvas capture per flawed rep + clickable `#snapshot-strip` & `#snapshot-modal` lightbox)
  3. **4 Core Exercises + Auto-Detection** (`src/core/multiExerciseAnalyzer.ts`: Squat, Push-up, Plank with hold timer, Lunge, single & dual-camera fusion + `#exercise-select`)
  4. **Strictness Toggle** (`Lenient` / `Standard` / `Strict` threshold scaling across all 4 exercises)
  5. **Simple End-of-Set Summary** (`#summary-modal`: exercises, duration, reps/hold, good-form %, top 1–2 form fixes, bad-rep snapshot gallery, Start New Set)
- **Verified Status**:
  - `npm run typecheck`: PASS (`tsc --noEmit`, exit 0)
  - `npm test`: PASS (`35/35` tests across `tests/squatAnalyzer.test.ts` and `tests/multiExercise.test.ts`)
  - `npm run build`: PASS (`vite build` in `1.28s`, `dist/assets/index-*.js` 227.45 kB / 67.82 kB gzip)
  - Live Browser UI Check (`http://127.0.0.1:5173`): PASS — **0 console errors**, verified Push-up auto-detect + hip-sag snapshot lightbox, End-of-Set Summary + reset, Plank auto-detect + hold timer, Lunge auto-detect + reps, Voice toggle, and Strictness toggle.

## Key Files

- [README.md](README.md) — macOS & iPhone Continuity Camera quickstart
- [RUNBOOK.md](RUNBOOK.md) — exact setup, dev, test, and build commands
- [src/core/types.ts](src/core/types.ts) — shared types for all 4 exercises, strictness, snapshots, and summary
- [src/core/squatAnalyzer.ts](src/core/squatAnalyzer.ts) — Squat analyzer with single/dual fusion & strictness scaling
- [src/core/multiExerciseAnalyzer.ts](src/core/multiExerciseAnalyzer.ts) — Push-up, Plank, Lunge, and Auto-Detection engine
- [src/core/simulator.ts](src/core/simulator.ts) — 12 single-view + 4 dual-view pose scenarios
- [src/ui/voiceCoach.ts](src/ui/voiceCoach.ts) — 100% local Web Speech API voice coaching
- [src/ui/snapshotManager.ts](src/ui/snapshotManager.ts) — bad-rep worst-frame capture & set summary aggregation
- [src/ui/skeletonRenderer.ts](src/ui/skeletonRenderer.ts) — single & dual skeleton stage renderer
- [src/main.ts](src/main.ts) — full app orchestration
- [tests/squatAnalyzer.test.ts](tests/squatAnalyzer.test.ts) & [tests/multiExercise.test.ts](tests/multiExercise.test.ts) — 35 unit tests

## Reproduction / Verification Commands

```bash
npm install
npm run setup:assets
npm run typecheck && npm test && npm run build
npm run dev
```

## Known Limitations

- `public/wasm/` and `public/models/` are gitignored; run `npm run setup:assets` once on a fresh clone.
- Voice output uses the browser's local `speechSynthesis` API (no-op in headless environments; requires user interaction in some Safari configurations).
