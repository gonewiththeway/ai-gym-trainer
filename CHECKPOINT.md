# CHECKPOINT

Last updated (UTC): 2026-12-29T14:08:30Z

## Current Status

- **Phase**: Squat MVP Verified & Committed (`40dd8b2`)
- **Verified Status**:
  - `npm run typecheck`: PASS (`tsc --noEmit`, exit 0)
  - `npm test`: PASS (`17/17` tests in `tests/squatAnalyzer.test.ts`)
  - `npm run build`: PASS (`vite build` in `1.34s`, `dist/assets/index-*.js` 164.52 kB / 51.66 kB gzip)
  - Live Browser UI Check (`http://127.0.0.1:5173`): PASS — zero JS exceptions, single-viewport `1280x712` layout with no overflow, verified `good-squat`, `forward-lean`, `knee-valgus`, and `shallow-squat` simulator scenarios with color-coded skeleton & live posture checks.
- **100% Local Pose Stack**: MediaPipe Pose Landmarker Lite (`public/models/pose_landmarker_lite.task`, 5.51 MB) + local WASM runtime (`public/wasm/`, 33 MB), populated locally via `npm run setup:assets` (ignored in git).

## Key Files

- [README.md](README.md) — macOS quickstart & overview
- [RUNBOOK.md](RUNBOOK.md) — exact setup, dev, test, and build commands
- [src/core/types.ts](src/core/types.ts) — shared landmark, exercise, and posture check types
- [src/core/geometry.ts](src/core/geometry.ts) — angle math and automatic front/side view detection
- [src/core/smoother.ts](src/core/smoother.ts) — EMA landmark smoother
- [src/core/squatAnalyzer.ts](src/core/squatAnalyzer.ts) — Squat state machine, framing guard, and 4 posture checks
- [src/core/simulator.ts](src/core/simulator.ts) — 6 animated 33-landmark pose scenarios
- [src/vision/poseDetector.ts](src/vision/poseDetector.ts) — 100% local MediaPipe `PoseLandmarker` wrapper (GPU with CPU fallback)
- [src/ui/skeletonRenderer.ts](src/ui/skeletonRenderer.ts) — canvas stage + severity-colored skeleton and angle callouts
- [src/main.ts](src/main.ts) — Webcam, Simulator, and Local Video orchestration
- [tests/squatAnalyzer.test.ts](tests/squatAnalyzer.test.ts) — 17 unit tests

## Reproduction / Verification Commands

```bash
npm install
npm run setup:assets
npm run typecheck && npm test && npm run build
npm run dev
```

## Known Limitations

- Currently focused exclusively on **Squat** exercise detection & posture correctness (by design for MVP).
- Real Mac webcam `getUserMedia` capture could not be physically tested inside the headless Linux VM; pose inference and UI pipeline were verified via 17 unit tests and live browser execution of the built-in 33-landmark simulator.
- `public/wasm/` and `public/models/` are gitignored; run `npm run setup:assets` once on a fresh clone on macOS.
