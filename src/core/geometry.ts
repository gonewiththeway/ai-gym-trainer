import { CameraView, NormalizedLandmark, POSE_LANDMARKS } from './types';

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function distance2D(a: NormalizedLandmark, b: NormalizedLandmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function midpoint(
  a: NormalizedLandmark,
  b: NormalizedLandmark
): NormalizedLandmark {
  const hasVisibility =
    a.visibility !== undefined || b.visibility !== undefined;
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
    visibility: hasVisibility
      ? ((a.visibility ?? 1) + (b.visibility ?? 1)) / 2
      : undefined,
  };
}

/**
 * Angle at vertex `b` in degrees (0-180) using 2D (x, y) coordinates.
 */
export function angleDeg(
  a: NormalizedLandmark,
  b: NormalizedLandmark,
  c: NormalizedLandmark
): number {
  const bax = a.x - b.x;
  const bay = a.y - b.y;
  const bcx = c.x - b.x;
  const bcy = c.y - b.y;

  const magBA = Math.hypot(bax, bay);
  const magBC = Math.hypot(bcx, bcy);
  if (magBA < 1e-6 || magBC < 1e-6) {
    return 0;
  }

  const cosTheta = clamp((bax * bcx + bay * bcy) / (magBA * magBC), -1, 1);
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

/**
 * Angle in degrees between vector `bottom -> top` and straight up `(0, -1)`
 * in normalized image coordinates (where y increases downward).
 */
export function angleFromVerticalDeg(
  bottom: NormalizedLandmark,
  top: NormalizedLandmark
): number {
  const dx = top.x - bottom.x;
  const dy = top.y - bottom.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) {
    return 0;
  }

  // Dot product with straight up (0, -1) is -dy.
  const cosTheta = clamp(-dy / len, -1, 1);
  return (Math.acos(cosTheta) * 180) / Math.PI;
}

/**
 * Absolute tilt angle from horizontal in degrees (0 = perfectly level).
 */
export function horizontalTiltDeg(
  left: NormalizedLandmark,
  right: NormalizedLandmark
): number {
  const dx = Math.abs(right.x - left.x);
  const dy = Math.abs(right.y - left.y);
  if (dx < 1e-6 && dy < 1e-6) {
    return 0;
  }
  return (Math.atan2(dy, Math.max(dx, 1e-6)) * 180) / Math.PI;
}

const LEFT_BODY_INDICES = [
  POSE_LANDMARKS.LEFT_SHOULDER,
  POSE_LANDMARKS.LEFT_HIP,
  POSE_LANDMARKS.LEFT_KNEE,
  POSE_LANDMARKS.LEFT_ANKLE,
] as const;

const RIGHT_BODY_INDICES = [
  POSE_LANDMARKS.RIGHT_SHOULDER,
  POSE_LANDMARKS.RIGHT_HIP,
  POSE_LANDMARKS.RIGHT_KNEE,
  POSE_LANDMARKS.RIGHT_ANKLE,
] as const;

function averageVisibility(
  landmarks: NormalizedLandmark[],
  indices: readonly number[]
): number {
  let sum = 0;
  for (const idx of indices) {
    sum += landmarks[idx]?.visibility ?? 1;
  }
  return sum / indices.length;
}

function averageZ(
  landmarks: NormalizedLandmark[],
  indices: readonly number[]
): number {
  let sum = 0;
  for (const idx of indices) {
    sum += landmarks[idx]?.z ?? 0;
  }
  return sum / indices.length;
}

export function detectCameraView(landmarks: NormalizedLandmark[]): CameraView {
  const leftShoulder = landmarks[POSE_LANDMARKS.LEFT_SHOULDER];
  const rightShoulder = landmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
  const leftHip = landmarks[POSE_LANDMARKS.LEFT_HIP];
  const rightHip = landmarks[POSE_LANDMARKS.RIGHT_HIP];

  const shoulderMid = midpoint(leftShoulder, rightShoulder);
  const hipMid = midpoint(leftHip, rightHip);
  const torsoHeight = distance2D(shoulderMid, hipMid);

  const shoulderSpreadRatio =
    Math.abs(leftShoulder.x - rightShoulder.x) / Math.max(torsoHeight, 0.05);

  if (shoulderSpreadRatio < 0.42) {
    const leftVis = averageVisibility(landmarks, LEFT_BODY_INDICES);
    const rightVis = averageVisibility(landmarks, RIGHT_BODY_INDICES);

    if (Math.abs(leftVis - rightVis) > 0.03) {
      return leftVis > rightVis ? 'side-left' : 'side-right';
    }

    const leftZ = averageZ(landmarks, LEFT_BODY_INDICES);
    const rightZ = averageZ(landmarks, RIGHT_BODY_INDICES);
    return leftZ < rightZ ? 'side-left' : 'side-right';
  }

  return 'front';
}
