import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const publicWasmDir = path.join(rootDir, 'public', 'wasm');
const publicModelsDir = path.join(rootDir, 'public', 'models');
const sourceWasmDir = path.join(
  rootDir,
  'node_modules',
  '@mediapipe',
  'tasks-vision',
  'wasm'
);

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const MODEL_PATH = path.join(publicModelsDir, 'pose_landmarker_lite.task');

async function copyWasmAssets() {
  if (!fs.existsSync(sourceWasmDir)) {
    throw new Error(
      `MediaPipe WASM directory not found at ${sourceWasmDir}. Run "npm install" first.`
    );
  }
  fs.mkdirSync(publicWasmDir, { recursive: true });
  const files = fs.readdirSync(sourceWasmDir);
  for (const file of files) {
    const src = path.join(sourceWasmDir, file);
    const dest = path.join(publicWasmDir, file);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, dest);
    }
  }
  console.log(`Copied ${files.length} MediaPipe WASM files to public/wasm/`);
}

async function downloadModel() {
  fs.mkdirSync(publicModelsDir, { recursive: true });
  if (fs.existsSync(MODEL_PATH) && fs.statSync(MODEL_PATH).size > 1_000_000) {
    console.log(`Model already present at ${MODEL_PATH}`);
    return;
  }

  console.log(`Downloading Pose Landmarker Lite model to ${MODEL_PATH}...`);
  const res = await fetch(MODEL_URL);
  if (!res.ok) {
    throw new Error(`Failed to download model (${res.status} ${res.statusText})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(MODEL_PATH, buffer);
  console.log(
    `Downloaded pose_landmarker_lite.task (${(buffer.length / (1024 * 1024)).toFixed(2)} MB)`
  );
}

async function main() {
  await copyWasmAssets();
  try {
    await downloadModel();
  } catch (err) {
    console.warn(
      `Warning: Could not download pose_landmarker_lite.task automatically (${err instanceof Error ? err.message : String(err)}).`
    );
    console.warn(
      `If running offline on your Mac, download it once from:\n  ${MODEL_URL}\nand place it at:\n  public/models/pose_landmarker_lite.task`
    );
    process.exitCode = 1;
  }
}

main();
