# CHECKPOINT

Last updated (UTC): 2026-12-30T15:10:45Z

## Current Status

- **Phase**: Open-Source (MIT) & Vercel-Ready Release Verified & Committed (`48c7a39`)
- **Verified Status**:
  - `npm run typecheck`: PASS (`tsc --noEmit`, exit 0)
  - `npm test`: PASS (`56/56` tests across 4 files: `squatAnalyzer.test.ts` 25, `multiExercise.test.ts` 11, `fullBodyExercises.test.ts` 15, `localStore.test.ts` 5)
  - `npm run build`: PASS (`prebuild` copied 6 WASM files + verified `pose_landmarker_lite.task`, `vite build` 1.54s, `dist/models/` & `dist/wasm/` verified)
  - **Open-Source & Privacy Audit**: Zero personal data/secrets in repo; MIT `LICENSE` added; dependencies verified MIT (`vite`, `vitest`) and Apache-2.0 (`@mediapipe/tasks-vision`, `typescript`).

## Key Files

- [README.md](README.md) — full-body exercise list, macOS + iPhone Continuity Camera quickstart
- [RUNBOOK.md](RUNBOOK.md) — exact setup, dev, test, and build commands
- [src/core/types.ts](src/core/types.ts) — shared types for all 10 exercises, rep logs, saved sets, and programs
- [src/core/exerciseCatalog.ts](src/core/exerciseCatalog.ts) — body-part & equipment catalog for all 10 home-gym exercises
- [src/core/multiExerciseAnalyzer.ts](src/core/multiExerciseAnalyzer.ts) — all 10 exercise analyzers + 24-frame sliding-window Auto-Detector with mid-rep lock & 1.5s grace period
- [src/core/simulator.ts](src/core/simulator.ts) — 24 single-view + 4 dual-view pose scenarios
- [src/storage/localStore.ts](src/storage/localStore.ts) — 100% local `localStorage` Workout History & Custom Exercise Programs
- [src/ui/snapshotManager.ts](src/ui/snapshotManager.ts) — bad-rep snapshots & complete per-rep log tracking
- [src/ui/voiceCoach.ts](src/ui/voiceCoach.ts) — local Web Speech API coaching cues for all 10 exercises
- [src/ui/skeletonRenderer.ts](src/ui/skeletonRenderer.ts) — single & dual skeleton stage renderer with exercise-specific angle pills
- [src/main.ts](src/main.ts) — full app orchestration (Webcam, Dual-Cam, Simulator, History, Programs, Program Runner)

## Reproduction / Verification Commands

```bash
npm install
npm run setup:assets
npm run typecheck && npm test && npm run build
npm run dev
```

## Known Limitations

- `public/wasm/` and `public/models/` are gitignored; run `npm run setup:assets` once on a fresh clone.
- Workout History and Custom Programs are stored in browser `localStorage` (100% local to that browser profile on your Mac).
