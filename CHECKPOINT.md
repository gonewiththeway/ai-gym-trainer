# CHECKPOINT

Last updated (UTC): 2026-12-29T14:41:40Z

## Current Status

- **Phase**: Dual-Camera Fusion (Mac Front + iPhone Side) Verified & Committed (`5aabebd`)
- **Verified Status**:
  - `npm run typecheck`: PASS (`tsc --noEmit`, exit 0)
  - `npm test`: PASS (`24/24` tests in `tests/squatAnalyzer.test.ts` — 17 single-camera + 7 dual-camera fusion/fallback tests)
  - `npm run build`: PASS (`vite build` in `1.37s`, `dist/assets/index-*.js` 178.93 kB / 55.27 kB gzip)
  - Live Browser UI Check (`http://127.0.0.1:5173/?mode=simulate&layout=dual&scenario=dual-lean-and-valgus`): PASS — **0 console errors**, zero layout overflow at `1280x712`, verified simultaneous Front (`Knee Tracking` 58%) + Side (`Back / Torso Alignment` 58°) fault highlighting, `dual-good-squat` rep counting (`1 Total Reps`, `1 Good Posture`), and Dual Webcam controls.
- **100% Local Pose Stack**: MediaPipe Pose Landmarker Lite (`public/models/pose_landmarker_lite.task`, 5.51 MB) + local WASM runtime (`public/wasm/`, 33 MB), populated locally via `npm run setup:assets`. Dual-Camera mode runs two independent local `LocalPoseDetector` instances (one per video stream).

## Key Files

- [README.md](README.md) — macOS & iPhone Continuity Camera quickstart
- [RUNBOOK.md](RUNBOOK.md) — exact setup, dev, test, and build commands
- [src/core/types.ts](src/core/types.ts) — shared landmark, exercise, dual-camera fusion, and simulator types
- [src/core/geometry.ts](src/core/geometry.ts) — angle math and automatic front/side view detection
- [src/core/smoother.ts](src/core/smoother.ts) — EMA landmark smoother
- [src/core/squatAnalyzer.ts](src/core/squatAnalyzer.ts) — single-view `analyze` + dual-camera `analyzeDual` fusion engine
- [src/core/simulator.ts](src/core/simulator.ts) — 6 single-view + 4 synchronized dual-view pose scenarios
- [src/vision/poseDetector.ts](src/vision/poseDetector.ts) — 100% local MediaPipe `PoseLandmarker` wrapper (GPU with CPU fallback)
- [src/ui/skeletonRenderer.ts](src/ui/skeletonRenderer.ts) — single-view `renderPoseStage` + split-screen `renderDualPoseStage`
- [src/main.ts](src/main.ts) — Single/Dual Webcam (with Mac + iPhone Continuity Camera auto-detection), Simulator, and Local Video orchestration
- [tests/squatAnalyzer.test.ts](tests/squatAnalyzer.test.ts) — 24 unit tests

## Reproduction / Verification Commands

```bash
npm install
npm run setup:assets
npm run typecheck && npm test && npm run build
npm run dev
```

## Known Limitations

- Currently focused exclusively on **Squat** exercise detection & posture correctness (by design for MVP).
- Physical Mac + iPhone Continuity Camera capture could not be exercised inside the headless Linux VM; multi-stream fusion, fallback behavior, and split-screen rendering were verified via 24 unit tests and live browser Dual Simulator execution.
- `public/wasm/` and `public/models/` are gitignored; run `npm run setup:assets` once on a fresh clone on macOS.
