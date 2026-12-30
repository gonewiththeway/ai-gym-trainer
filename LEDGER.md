# LEDGER

Living task checklist for `ai-gym-trainer`.

## Completed Tasks

- [x] ~~Initialize 100% local Vite + TypeScript web app with bundled MediaPipe Pose Landmarker model & WASM assets~~ — `npm install && npm run setup:assets` copied 6 WASM files to `public/wasm/` and downloaded `pose_landmarker_lite.task` (5.51 MB) to `public/models/`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Implement core biomechanical geometry, landmark smoothing, and Squat exercise + posture analyzer~~ — implemented `src/core/types.ts`, `src/core/geometry.ts`, `src/core/smoother.ts`, `src/core/squatAnalyzer.ts`, and `src/core/simulator.ts`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Write comprehensive unit tests (`vitest`) covering good squat form, bad posture faults, view angles, visibility gating, and idle detection~~ — `npm test` passed 17/17 tests in `tests/squatAnalyzer.test.ts`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Build clean, simple macOS-friendly UI with Webcam mode, Simulator mode (good/bad form scenarios), Video File mode, and color-coded skeleton overlay~~ — implemented `index.html`, `src/style.css`, `src/vision/poseDetector.ts`, `src/ui/skeletonRenderer.ts`, `src/main.ts`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Verify TypeScript typecheck, unit tests, production build, and live browser UI end-to-end~~ — `npm run typecheck` (exit 0), `npm test` (17/17 passed), `npm run build` (`vite build` 1.34s), and live browser verification passed, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Implement Dual-Camera Fusion (`analyzeDual`) combining Mac Front View (knee tracking + hip/shoulder symmetry) and iPhone Side View (torso lean + squat depth) + dual-view simulator & unit tests~~ — `npm test` passed 24/24 tests in `tests/squatAnalyzer.test.ts`, commit `5aabebd`, `2026-12-29T14:41:34Z`
- [x] ~~Add Dual-Camera UI with iPhone Continuity Camera auto-detection, dual `getUserMedia` streams, split Front+Side skeleton canvas, and Dual Simulator scenarios~~ — live browser verified with zero console errors, commit `5aabebd`, `2026-12-29T14:41:34Z`
- [x] ~~Add Push-up, Plank, and Lunge analyzers + Auto-Detection + Strictness (`Lenient / Standard / Strict`) + simulator scenarios & unit tests~~ — `npm test` passed 35/35 tests (`tests/squatAnalyzer.test.ts`: 24/24, `tests/multiExercise.test.ts`: 11/11), commit `b117e23`, `2026-12-30T04:31:50Z`
- [x] ~~Add Local Voice Feedback (Web Speech API), Bad-Rep Snapshot capture & lightbox, Strictness toggle, Exercise picker, and End-of-Set Summary modal~~ — implemented `src/ui/voiceCoach.ts`, `src/ui/snapshotManager.ts`, updated `index.html`, `src/style.css`, `src/ui/skeletonRenderer.ts`, and `src/main.ts`, commit `b117e23`, `2026-12-30T04:31:50Z`
- [x] ~~Verify typecheck, unit tests, production build, and live browser UI across all 5 features, then commit and push to GitHub~~ — `npm run typecheck` (exit 0), `npm test` (35/35 passed), `npm run build` (`vite build` 1.28s), and live browser verification across Push-up, Plank, Lunge, Bad-Rep Snapshot lightbox, End-of-Set Summary, Voice, and Strictness passed with 0 console errors, commit `b117e23`, `2026-12-30T04:31:50Z`

## Active Tasks

- (None — all 5 prioritized features implemented, verified, and pushed.)

## Blockers

- None.

## Discovered Tasks

- [x] ~~Fix `/favicon.ico` 404 console warning observed during live browser check~~ — added inline SVG favicon in `index.html`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Fix duplicate bad-rep snapshots per rep, raw exercise phase strings in summary pills, and right-sidebar `.checks-card` overlap when `#snapshot-strip` renders~~ — tracked `lastRepCountByExercise` per exercise, normalized canonical exercise names in `src/ui/snapshotManager.ts`, and set `.checks-card { flex: 1 0 auto }` in `src/style.css`, commit `b117e23`, `2026-12-30T04:31:50Z`
