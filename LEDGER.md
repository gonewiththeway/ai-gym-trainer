# LEDGER

Living task checklist for `ai-gym-trainer`.

## Completed Tasks

- [x] ~~Initialize 100% local Vite + TypeScript web app with bundled MediaPipe Pose Landmarker model & WASM assets~~ — `npm install && npm run setup:assets` copied 6 WASM files to `public/wasm/` and downloaded `pose_landmarker_lite.task` (5.51 MB) to `public/models/`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Implement core biomechanical geometry, landmark smoothing, and Squat exercise + posture analyzer~~ — implemented `src/core/types.ts`, `src/core/geometry.ts`, `src/core/smoother.ts`, `src/core/squatAnalyzer.ts`, and `src/core/simulator.ts`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Write comprehensive unit tests (`vitest`) covering good squat form, bad posture faults, view angles, visibility gating, and idle detection~~ — `npm test` passed 17/17 tests in `tests/squatAnalyzer.test.ts`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Build clean, simple macOS-friendly UI with Webcam mode, Simulator mode (good/bad form scenarios), Video File mode, and color-coded skeleton overlay~~ — implemented `index.html`, `src/style.css`, `src/vision/poseDetector.ts`, `src/ui/skeletonRenderer.ts`, `src/main.ts`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Verify TypeScript typecheck, unit tests, production build, and live browser UI end-to-end~~ — `npm run typecheck` (exit 0), `npm test` (17/17 passed), `npm run build` (`vite build` 1.34s), and live browser verification across `good-squat`, `forward-lean`, `knee-valgus`, and `shallow-squat` passed, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Implement Dual-Camera Fusion (`analyzeDual`) combining Mac Front View (knee tracking + hip/shoulder symmetry) and iPhone Side View (torso lean + squat depth) + dual-view simulator & unit tests~~ — `npm test` passed 24/24 tests in `tests/squatAnalyzer.test.ts` (including 7 new dual-camera fusion & fallback tests), commit `5aabebd`, `2026-12-29T14:41:34Z`
- [x] ~~Add Dual-Camera UI with iPhone Continuity Camera auto-detection, dual `getUserMedia` streams, split Front+Side skeleton canvas, and Dual Simulator scenarios~~ — implemented `renderDualPoseStage`, `#layout-dual`, `#camera-side-select`, `#btn-swap-cameras`, `#btn-refresh-cameras`, `devicechange` auto-refresh, and `Front`/`Side` check source pills, commit `5aabebd`, `2026-12-29T14:41:34Z`
- [x] ~~Verify typecheck, unit tests, production build, and live browser Dual-Camera UI end-to-end, then commit and push to GitHub~~ — `npm run typecheck` (exit 0), `npm test` (24/24 passed), `npm run build` (`vite build` 1.37s), and live browser verification (`dual-lean-and-valgus`, `dual-good-squat`, Dual Webcam controls) passed with zero console errors, commit `5aabebd`, `2026-12-29T14:41:34Z`

## Active Tasks

- (None — Single-Camera and Dual-Camera Mac + iPhone Squat posture analysis complete.)

## Blockers

- None.

## Discovered Tasks

- [x] ~~Fix `/favicon.ico` 404 console warning observed during live browser check~~ — added inline SVG favicon in `index.html` and verified zero console errors in live browser check, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [ ] Add additional exercises (e.g. Push-up, Plank, Lunges) once Squat posture thresholds are validated on real Mac + iPhone footage
