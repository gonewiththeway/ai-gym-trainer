# PostureCheck (`ai-gym-trainer`)

A **100% local** Mac-friendly browser app that uses your Mac camera — and optionally your **iPhone via Continuity Camera** at the same time — to track body pose and coach **real-time posture correctness** across **10 full-body home-gym exercises** (bodyweight + dumbbells).

Zero cloud uploads, zero accounts, zero external runtime API calls. Everything — MediaPipe Pose Landmarker, voice coaching, workout history, and custom exercise programs — runs and saves 100% locally on your Mac.

## Supported Full-Body Home-Gym Exercises (10)

- **Legs & Glutes**: Squat, Lunge, Romanian Deadlift (RDL), Glute Bridge
- **Chest**: Push-up
- **Back**: Bent-Over Dumbbell Row
- **Shoulders**: Dumbbell Overhead Press, Dumbbell Lateral Raise
- **Arms**: Dumbbell Bicep Curl
- **Core**: Plank (with live Hold Time / Good Hold timer)

## Key Features

- **Smart Exercise Auto-Detection + Body-Part Picker**: Sliding-window motion signature detector with mid-rep locking and top-of-rep grace period, plus manual selection grouped by body part.
- **Single-Camera & Dual-Camera Fusion (`Mac Front + iPhone Side`)**: Combines Front View (knee tracking, hip/arm symmetry) and Side View (torso lean, depth, back flatness) simultaneously via macOS Continuity Camera.
- **Local Voice Coaching**: Short spoken cues (`"Chest up"`, `"Go deeper"`, `"Keep elbows pinned"`, `"Good rep"`) via local macOS browser TTS.
- **Bad-Rep Snapshots**: Automatically captures the worst frame of each flawed rep with color-coded joints so you can review it after your set.
- **Strictness Toggle**: `Lenient` / `Standard` / `Strict` thresholds for different mobility levels.
- **Complete Rep Saving & Workout History**: Live previous-rep streak pills (`R1 ✓`, `R2 ✗`), End-of-Set Summary with top form fixes, and `localStorage` Workout History with expandable rep-by-rep logs.
- **Custom Exercise Programs**: 3 built-in home-gym starter programs (`Full Body Dumbbell`, `Bodyweight Express`, `Upper Body Dumbbells`), a Custom Program Builder, and a step-by-step **Program Runner** that auto-locks each exercise and auto-saves completed sets.

## Quick Start on macOS

```bash
git clone https://github.com/gonewiththeway/ai-gym-trainer.git
cd ai-gym-trainer
npm install
npm run setup:assets
npm run dev
```

Open the local URL printed by Vite (default `http://127.0.0.1:5173`) in Chrome or Safari on your Mac.

### iPhone Continuity Camera Tip (Dual-Camera Mode)
Sign both your Mac and iPhone into the same Apple ID with Wi-Fi and Bluetooth enabled, and lock your iPhone screen mounted sideways. If your iPhone doesn't appear in the camera list, connect it to your Mac with a USB cable, click **Refresh**, then disconnect the cable — it will continue working wirelessly.

## Deploy to Vercel (Free)

Connect this GitHub repository to Vercel (free Hobby plan). `npm run build` automatically runs `prebuild` (`scripts/setup-assets.mjs`) to bundle the MediaPipe WASM runtime and `pose_landmarker_lite.task` model into `dist/`. All video processing, voice coaching, rep history, and custom programs still run 100% locally in the browser with zero server uploads.

## Development & Verification

See [RUNBOOK.md](RUNBOOK.md) for exact build, typecheck, and test commands, and [CHECKPOINT.md](CHECKPOINT.md) / [LEDGER.md](LEDGER.md) for current project state.

## License

Released under the [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE). Uses Google MediaPipe Pose Landmarker (`@mediapipe/tasks-vision`) and TypeScript (Apache-2.0), plus Vite and Vitest (MIT).