import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { NormalizedLandmark } from '../core/types';

const LOCAL_WASM_BASE_PATH = '/wasm';
const LOCAL_MODEL_ASSET_PATH = '/models/pose_landmarker_lite.task';

export type DetectorDelegate = 'GPU' | 'CPU';

export class LocalPoseDetector {
  private landmarker: PoseLandmarker | null = null;
  private initPromise: Promise<void> | null = null;
  private lastTimestampMs = -1;
  private activeDelegate: DetectorDelegate | null = null;
  private disposed = false;

  async init(): Promise<void> {
    if (this.landmarker) {
      return;
    }
    if (this.initPromise) {
      return this.initPromise;
    }

    this.disposed = false;
    this.initPromise = this.createLandmarker().catch((err) => {
      this.initPromise = null;
      throw err;
    });

    return this.initPromise;
  }

  private async createLandmarker(): Promise<void> {
    const visionFileset = await FilesetResolver.forVisionTasks(LOCAL_WASM_BASE_PATH);
    if (this.disposed) {
      return;
    }

    const baseOptionsConfig = {
      modelAssetPath: LOCAL_MODEL_ASSET_PATH,
    };

    const commonOptions = {
      runningMode: 'VIDEO' as const,
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    };

    try {
      const gpuLandmarker = await PoseLandmarker.createFromOptions(visionFileset, {
        ...commonOptions,
        baseOptions: {
          ...baseOptionsConfig,
          delegate: 'GPU',
        },
      });
      if (this.disposed) {
        gpuLandmarker.close();
        return;
      }
      this.landmarker = gpuLandmarker;
      this.activeDelegate = 'GPU';
    } catch {
      if (this.disposed) {
        return;
      }
      const cpuLandmarker = await PoseLandmarker.createFromOptions(visionFileset, {
        ...commonOptions,
        baseOptions: {
          ...baseOptionsConfig,
          delegate: 'CPU',
        },
      });
      if (this.disposed) {
        cpuLandmarker.close();
        return;
      }
      this.landmarker = cpuLandmarker;
      this.activeDelegate = 'CPU';
    }
  }

  isReady(): boolean {
    return this.landmarker !== null;
  }

  getDelegate(): DetectorDelegate | null {
    return this.activeDelegate;
  }

  detect(video: HTMLVideoElement, timestampMs: number): NormalizedLandmark[] | null {
    if (!this.landmarker) {
      return null;
    }
    if (
      video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
      video.videoWidth === 0 ||
      video.videoHeight === 0
    ) {
      return null;
    }

    const numericTs = Number.isFinite(timestampMs) ? timestampMs : performance.now();
    const safeTimestamp =
      numericTs > this.lastTimestampMs ? numericTs : this.lastTimestampMs + 1;
    this.lastTimestampMs = safeTimestamp;

    try {
      const result = this.landmarker.detectForVideo(video, safeTimestamp);
      const primaryPose = result?.landmarks?.[0];
      if (!primaryPose || primaryPose.length === 0) {
        return null;
      }

      return primaryPose.map((lm) => ({
        x: lm.x,
        y: lm.y,
        z: lm.z,
        visibility: lm.visibility,
      }));
    } catch {
      return null;
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.landmarker) {
      try {
        this.landmarker.close();
      } catch {
        // Ignore cleanup error if already closed
      }
      this.landmarker = null;
    }
    this.initPromise = null;
    this.activeDelegate = null;
    this.lastTimestampMs = -1;
  }
}
