# PostureCheck (`ai-gym-trainer`)

A **100% local** Mac-friendly browser app that uses your Mac camera — and optionally your **iPhone via Continuity Camera** at the same time — to capture body pose and evaluate **Squat posture correctness** in real time.

No cloud uploads, no external API calls at runtime — MediaPipe Pose Landmarker (`.task` model + WASM runtime) runs completely locally on your machine.

## Single-Camera & Dual-Camera Fusion (Mac + iPhone)

- **1 Camera Mode**: Auto-detects whether you're facing the camera (`Front View`) or standing sideways (`Left Side` / `Right Side`).
- **2 Cameras Mode (`Mac Front + iPhone Side`)**: Opens your MacBook camera and your iPhone Continuity Camera simultaneously and fuses both views for maximum accuracy:
  - **Mac (Front View)**: Measures **Knee Tracking (Valgus)** and **Hip & Shoulder Level** symmetry.
  - **iPhone (Side View)**: Measures **Back / Torso Alignment** (forward lean), **Squat Depth** (parallel hip-to-knee depth), and rep phase.
  - Automatically detects and pre-selects your Mac camera for Front and your iPhone camera for Side, with one-click **Swap** and **Refresh** buttons.

## Quick Start on macOS

```bash
git clone https://github.com/gonewiththeway/ai-gym-trainer.git
cd ai-gym-trainer
npm install
npm run setup:assets
npm run dev
```

Open the local URL printed by Vite (default `http://127.0.0.1:5173`) in Chrome or Safari on your Mac:
- **Single Camera**: Click **Start Mac Camera**.
- **Dual Camera (Mac + iPhone)**:
  1. Make sure your iPhone and Mac are signed into the same Apple ID with Wi-Fi + Bluetooth on (or connected via USB cable), and prop your iPhone up sideways (90° to your squat stance) with the screen locked so macOS **Continuity Camera** exposes it.
  2. Click **2 Cameras (Mac + iPhone)**, verify **Front** (Mac) and **Side (iPhone)** dropdowns (click **Refresh** if your iPhone just woke up), and click **Start Dual Cameras**.
- **Simulator**: Click **Simulator** (supports both **1 Camera** and **2 Cameras** split-view scenarios) to test posture detection immediately without cameras.
- **Local Video**: Click **Local Video** and pick any `.mp4`, `.mov`, or `.webm` clip from your Mac.

## Development & Verification

See [RUNBOOK.md](RUNBOOK.md) for exact build, typecheck, and test commands, and [CHECKPOINT.md](CHECKPOINT.md) / [LEDGER.md](LEDGER.md) for current project state.