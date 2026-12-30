# LEDGER

Living task checklist for `ai-gym-trainer`.

## Completed Tasks

- [x] ~~Initialize 100% local Vite + TypeScript web app with bundled MediaPipe Pose Landmarker model & WASM assets~~ — `npm install && npm run setup:assets`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Implement core biomechanical geometry, landmark smoothing, and Squat exercise + posture analyzer~~ — `src/core/types.ts`, `geometry.ts`, `smoother.ts`, `squatAnalyzer.ts`, `simulator.ts`, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Build clean macOS-friendly UI with Webcam, Simulator, Video File, and color-coded skeleton overlay~~ — verified `17/17` tests & live browser, commit `40dd8b2`, `2026-12-29T14:08:13Z`
- [x] ~~Implement Dual-Camera Fusion (`Mac Front + iPhone Side Continuity Camera`) + dual simulator & split-screen renderer~~ — verified `24/24` tests & live browser, commit `5aabebd`, `2026-12-29T14:41:34Z`
- [x] ~~Add Voice Coach, Bad-Rep Snapshots, Push-up/Plank/Lunge auto-detect, Strictness toggle, and End-of-Set Summary~~ — verified `35/35` tests & live browser, commit `b117e23`, `2026-12-30T04:31:50Z`
- [x] ~~Expand to 10 full-body home-gym exercises (add RDL, Glute Bridge, Bent-Over Row, Overhead Press, Lateral Raise, Bicep Curl) + upgraded sliding-window Auto-Detector with mid-rep lock + simulator & unit tests~~ — `npm test` passed 55/55 tests (`tests/fullBodyExercises.test.ts` 15/15 including zero Push-up→Plank flicker), commit `8fa4219`, `2026-12-30T12:00:30Z`
- [x] ~~Add 100% local `localStorage` Workout History (complete rep-by-rep logs), live Previous Reps strip, and Custom Exercise Programs (3 starter programs + Custom Program Builder + Active Program Runner)~~ — implemented `src/storage/localStore.ts` (`tests/localStore.test.ts` 5/5), updated `snapshotManager.ts`, `voiceCoach.ts`, `skeletonRenderer.ts`, `index.html`, `style.css`, `main.ts`, commit `8fa4219`, `2026-12-30T12:00:30Z`
- [x] ~~Verify typecheck, unit tests, production build, and live browser UI across all 3 features, then commit and push to GitHub~~ — `npm run typecheck` (exit 0), `npm test` (55/55 passed), `npm run build` (`vite build` 1.65s), and live browser check (0 console errors) passed, commit `8fa4219`, `2026-12-30T12:00:30Z`
- [x] ~~Relax hip-tilt thresholds (`10.5°/15°` standard, `16°/22°` lenient), widen Lenient mode across all 10 exercises, add Continuity Camera USB tip tooltip, audit privacy & licenses, add MIT `LICENSE`, and add Vercel `prebuild` hook~~ — `npm run typecheck` (exit 0), `npm test` (56/56 passed), `npm run build` (auto-bundled `dist/models/` & `dist/wasm/` in 1.54s), commit `48c7a39`, `2026-12-30T15:10:41Z`

## Active Tasks

- (None — ready to open-source under MIT and deploy free on Vercel.)

## Blockers

- None.

## Discovered Tasks

- [x] ~~Fix `/favicon.ico` 404 console warning~~ — inline SVG favicon in `index.html`, commit `40dd8b2`
- [x] ~~Fix duplicate bad-rep snapshots per rep, raw exercise phase strings in summary pills, and right-sidebar `.checks-card` overlap~~ — fixed in `snapshotManager.ts` and `style.css`, commit `b117e23`
