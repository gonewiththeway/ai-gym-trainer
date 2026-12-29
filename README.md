# PostureCheck (`ai-gym-trainer`)

A **100% local** Mac-friendly browser app that uses your Mac camera (or a local video / built-in simulator) to capture body pose and evaluate **Squat posture correctness** in real time.

No cloud uploads, no external API calls at runtime — MediaPipe Pose Landmarker (`.task` model + WASM runtime) runs completely locally on your machine.

## What It Checks (MVP: Squat)

- **Exercise Detection**: Distinguishes `Standing / Ready` vs `Squat` (with `Standing`, `Descending`, `Bottom`, and `Ascending` phases) and automatically detects camera angle (`Front View`, `Left Side`, or `Right Side`).
- **Back / Torso Alignment**: Flags excessive forward torso lean.
- **Squat Depth**: Verifies hip-to-knee parallel depth at the bottom of the rep (flags shallow squats).
- **Knee Tracking**: Detects inward knee collapse (valgus) in front view.
- **Hip & Shoulder Level**: Flags uneven/tilted hips or shoulders in front view.
- **Framing Guard**: Prompts you to step back if key joints are out of frame so you don't get false posture alerts.

## Quick Start on macOS

```bash
npm install
npm run setup:assets
npm run dev
```

Open the local URL shown in your terminal (default `http://127.0.0.1:5173`) in Chrome or Safari on your Mac:
- **Webcam**: Click **Start Mac Camera** to analyze your squats live.
- **Simulator**: Click **Simulator** to test 6 built-in animated posture scenarios (`Good Squat`, `Excessive Forward Lean`, `Knee Valgus`, `Shallow Squat`, `Uneven Hips`, `Standing / Idle`) without a camera.
- **Local Video**: Click **Local Video** and pick any `.mp4`, `.mov`, or `.webm` clip from your Mac.

## Development & Verification

See [RUNBOOK.md](RUNBOOK.md) for exact build, typecheck, and test commands, and [CHECKPOINT.md](CHECKPOINT.md) / [LEDGER.md](LEDGER.md) for current project state.