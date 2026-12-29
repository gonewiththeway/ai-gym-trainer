import { clamp, lerp } from './geometry';
import { NormalizedLandmark } from './types';

export class LandmarkSmoother {
  private readonly alpha: number;
  private previous: NormalizedLandmark[] | null = null;

  constructor(alpha = 0.45) {
    this.alpha = clamp(alpha, 0.01, 1);
  }

  smooth(landmarks: NormalizedLandmark[]): NormalizedLandmark[] {
    if (!this.previous || this.previous.length !== landmarks.length) {
      this.previous = landmarks.map((lm) => ({ ...lm }));
      return this.previous.map((lm) => ({ ...lm }));
    }

    const smoothed: NormalizedLandmark[] = landmarks.map((curr, i) => {
      const prev = this.previous![i];
      const hasVisibility =
        curr.visibility !== undefined || prev.visibility !== undefined;
      return {
        x: lerp(prev.x, curr.x, this.alpha),
        y: lerp(prev.y, curr.y, this.alpha),
        z: lerp(prev.z, curr.z, this.alpha),
        visibility: hasVisibility
          ? lerp(prev.visibility ?? 1, curr.visibility ?? 1, this.alpha)
          : undefined,
      };
    });

    this.previous = smoothed.map((lm) => ({ ...lm }));
    return smoothed;
  }

  reset(): void {
    this.previous = null;
  }
}
