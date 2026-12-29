import { lerp } from './geometry';
import {
  DualPoseFrame,
  DualSimulatorScenario,
  DualSimulatorScenarioId,
  NormalizedLandmark,
  POSE_LANDMARKS,
  SimulatorScenario,
  SimulatorScenarioId,
} from './types';

export const SIMULATOR_SCENARIOS: SimulatorScenario[] = [
  {
    id: 'good-squat',
    name: 'Good Squat',
    description: 'Balanced parallel depth with upright braced torso.',
    view: 'side-right',
    expectedStatus: 'good',
  },
  {
    id: 'forward-lean',
    name: 'Excessive Forward Lean',
    description: 'Torso pitches too far forward during descent.',
    view: 'side-right',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'knee-valgus',
    name: 'Knee Valgus (Cave In)',
    description: 'Knees collapse inward relative to ankle stance width.',
    view: 'front',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'shallow-squat',
    name: 'Shallow Squat',
    description: 'Reverses early well above parallel depth.',
    view: 'side-right',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'uneven-hips',
    name: 'Uneven Hips & Shoulders',
    description: 'Noticeable lateral hip and shoulder tilt during the rep.',
    view: 'front',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'standing-idle',
    name: 'Standing / Ready',
    description: 'Upright starting posture before beginning a rep.',
    view: 'front',
    expectedStatus: 'ready',
  },
];

export const DUAL_SIMULATOR_SCENARIOS: DualSimulatorScenario[] = [
  {
    id: 'dual-good-squat',
    name: 'Dual: Good Squat',
    description:
      'Front and side views synchronized on a balanced parallel squat.',
    expectedStatus: 'good',
  },
  {
    id: 'dual-lean-and-valgus',
    name: 'Dual: Forward Lean + Knee Valgus',
    description:
      'Side view shows excessive forward lean while front view shows knees caving inward.',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'dual-shallow-and-tilt',
    name: 'Dual: Shallow Depth + Uneven Hips',
    description:
      'Side view shows shallow squat depth while front view shows lateral hip and shoulder tilt.',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'dual-standing-idle',
    name: 'Dual: Standing / Idle',
    description: 'Both front and side views standing upright ready to squat.',
    expectedStatus: 'ready',
  },
];

const SQUAT_PERIOD_SEC = 3.0;
const DEFAULT_VISIBILITY = 0.97;

/**
 * Smooth periodic squat progress in [0, 1] over a 3.0s cycle:
 * 0.00-0.10: brief stand (0)
 * 0.10-0.45: smooth descend (0 -> 1)
 * 0.45-0.55: brief bottom hold (1)
 * 0.55-0.90: smooth ascend (1 -> 0)
 * 0.90-1.00: brief stand (0)
 */
function squatProgress(timeSec: number): number {
  const normalized =
    (((timeSec % SQUAT_PERIOD_SEC) + SQUAT_PERIOD_SEC) % SQUAT_PERIOD_SEC) /
    SQUAT_PERIOD_SEC;

  if (normalized < 0.1) {
    return 0;
  }
  if (normalized < 0.45) {
    const u = (normalized - 0.1) / 0.35;
    return 0.5 * (1 - Math.cos(Math.PI * u));
  }
  if (normalized < 0.55) {
    return 1;
  }
  if (normalized < 0.9) {
    const u = (normalized - 0.55) / 0.35;
    return 0.5 * (1 + Math.cos(Math.PI * u));
  }
  return 0;
}

function createEmptyPose(): NormalizedLandmark[] {
  return Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: DEFAULT_VISIBILITY,
  }));
}

function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function setLm(
  pose: NormalizedLandmark[],
  index: number,
  x: number,
  y: number,
  z: number,
  visibility = DEFAULT_VISIBILITY
): void {
  pose[index] = { x, y, z, visibility };
}

function generateSideRightPose(
  scenarioId: 'good-squat' | 'forward-lean' | 'shallow-squat',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();

  const shinLen = 0.21;
  const thighLen = 0.21;
  const torsoLen = 0.26;

  let maxShinDeg = 6;
  let maxThighBackDeg = 88;
  let maxTorsoDeg = 25;

  if (scenarioId === 'forward-lean') {
    maxShinDeg = 10;
    maxThighBackDeg = 80;
    maxTorsoDeg = 58;
  } else if (scenarioId === 'shallow-squat') {
    maxShinDeg = 12;
    maxThighBackDeg = 34;
    maxTorsoDeg = 20;
  }

  const shinRad = degToRad(lerp(3, maxShinDeg, s));
  const thighBackRad = degToRad(lerp(3, maxThighBackDeg, s));
  const torsoRad = degToRad(lerp(6, maxTorsoDeg, s));

  const rightAnkle = { x: 0.5, y: 0.87 };
  const rightKnee = {
    x: rightAnkle.x + shinLen * Math.sin(shinRad),
    y: rightAnkle.y - shinLen * Math.cos(shinRad),
  };
  const rightHip = {
    x: rightKnee.x - thighLen * Math.sin(thighBackRad),
    y: rightKnee.y - thighLen * Math.cos(thighBackRad),
  };
  const rightShoulder = {
    x: rightHip.x + torsoLen * Math.sin(torsoRad),
    y: rightHip.y - torsoLen * Math.cos(torsoRad),
  };

  // Right side (closer to camera -> negative z)
  const rightZ = -0.08;
  setLm(pose, POSE_LANDMARKS.RIGHT_ANKLE, rightAnkle.x, rightAnkle.y, rightZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_HEEL, rightAnkle.x - 0.03, 0.9, rightZ);
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    rightAnkle.x + 0.07,
    0.9,
    rightZ
  );
  setLm(pose, POSE_LANDMARKS.RIGHT_KNEE, rightKnee.x, rightKnee.y, rightZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_HIP, rightHip.x, rightHip.y, rightZ);
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_SHOULDER,
    rightShoulder.x,
    rightShoulder.y,
    rightZ
  );

  // Arm held slightly forward as squat descends for natural counterbalance
  const armReach = lerp(0.02, 0.14, s);
  const armDrop = lerp(0.11, 0.06, s);
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    rightShoulder.x + armReach * 0.55,
    rightShoulder.y + armDrop,
    rightZ - 0.01
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    rightShoulder.x + armReach,
    rightShoulder.y + armDrop * 0.85,
    rightZ - 0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_INDEX,
    rightShoulder.x + armReach + 0.02,
    rightShoulder.y + armDrop * 0.85,
    rightZ - 0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_PINKY,
    rightShoulder.x + armReach + 0.02,
    rightShoulder.y + armDrop * 0.9,
    rightZ - 0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_THUMB,
    rightShoulder.x + armReach + 0.015,
    rightShoulder.y + armDrop * 0.8,
    rightZ - 0.02
  );

  // Left side (farther from camera -> positive z, tiny 2D offset)
  const leftZ = 0.08;
  const dxLeft = -0.015;
  const dyLeft = -0.005;
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_ANKLE,
    rightAnkle.x + dxLeft,
    rightAnkle.y + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_HEEL,
    rightAnkle.x - 0.03 + dxLeft,
    0.9 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    rightAnkle.x + 0.07 + dxLeft,
    0.9 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_KNEE,
    rightKnee.x + dxLeft,
    rightKnee.y + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_HIP,
    rightHip.x + dxLeft,
    rightHip.y + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_SHOULDER,
    rightShoulder.x + dxLeft,
    rightShoulder.y + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_ELBOW,
    rightShoulder.x + armReach * 0.55 + dxLeft,
    rightShoulder.y + armDrop + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_WRIST,
    rightShoulder.x + armReach + dxLeft,
    rightShoulder.y + armDrop * 0.85 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_INDEX,
    rightShoulder.x + armReach + 0.02 + dxLeft,
    rightShoulder.y + armDrop * 0.85 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_PINKY,
    rightShoulder.x + armReach + 0.02 + dxLeft,
    rightShoulder.y + armDrop * 0.9 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_THUMB,
    rightShoulder.x + armReach + 0.015 + dxLeft,
    rightShoulder.y + armDrop * 0.8 + dyLeft,
    leftZ
  );

  // Head / face facing right (+x)
  const headX = rightShoulder.x + 0.03 * Math.sin(torsoRad) + 0.02;
  const headY = rightShoulder.y - 0.075;
  setLm(pose, POSE_LANDMARKS.NOSE, headX + 0.025, headY, -0.02);
  setLm(pose, POSE_LANDMARKS.RIGHT_EYE, headX + 0.018, headY - 0.012, -0.03);
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE_INNER,
    headX + 0.018,
    headY - 0.012,
    -0.025
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE_OUTER,
    headX + 0.015,
    headY - 0.012,
    -0.035
  );
  setLm(pose, POSE_LANDMARKS.LEFT_EYE, headX + 0.015, headY - 0.013, 0.01);
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE_INNER,
    headX + 0.015,
    headY - 0.013,
    0.005
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE_OUTER,
    headX + 0.012,
    headY - 0.013,
    0.015
  );
  setLm(pose, POSE_LANDMARKS.RIGHT_EAR, headX - 0.012, headY - 0.008, -0.05);
  setLm(pose, POSE_LANDMARKS.LEFT_EAR, headX - 0.015, headY - 0.01, 0.04);
  setLm(pose, POSE_LANDMARKS.MOUTH_RIGHT, headX + 0.018, headY + 0.014, -0.025);
  setLm(pose, POSE_LANDMARKS.MOUTH_LEFT, headX + 0.015, headY + 0.014, 0.01);

  return pose;
}

type FrontPoseVariant =
  | 'knee-valgus'
  | 'uneven-hips'
  | 'standing-idle'
  | 'good-squat-front'
  | 'shallow-uneven-front';

function generateFrontPose(
  scenarioId: FrontPoseVariant,
  s: number,
  timeSec: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const cx = 0.5;

  const isValgus = scenarioId === 'knee-valgus';
  const isUneven =
    scenarioId === 'uneven-hips' || scenarioId === 'shallow-uneven-front';
  const isIdle = scenarioId === 'standing-idle';
  const isShallow = scenarioId === 'shallow-uneven-front';

  const activeS = isIdle ? 0 : s;
  const depthS = isShallow ? activeS * 0.35 : activeS;
  const breathOffset = isIdle ? 0.002 * Math.sin(timeSec * 2.0) : 0;

  const ankleY = 0.87;
  const kneeY = 0.67;
  const ankleHalfW = isValgus ? 0.115 : 0.1;
  const hipHalfW = isValgus ? 0.045 : 0.065;
  const shoulderHalfW = 0.105;

  const kneeHalfW = isValgus
    ? lerp(ankleHalfW, ankleHalfW * 0.58, activeS)
    : ankleHalfW;

  const hipBaseY = lerp(0.46, 0.675, depthS);
  const torsoHeight = lerp(0.26, 0.24, depthS);
  const shoulderBaseY = hipBaseY - torsoHeight + breathOffset;

  const tiltDeg = isUneven ? 11 * activeS : 0;
  const tiltRad = degToRad(tiltDeg);
  const hipTiltDy = Math.tan(tiltRad) * hipHalfW;
  const shoulderTiltDy = Math.tan(tiltRad) * shoulderHalfW;

  const shoulderZ = -0.1 * depthS;
  const hipZ = 0.02 * depthS;
  const kneeZ = -0.1 * depthS;

  // Ankles & Feet
  setLm(pose, POSE_LANDMARKS.LEFT_ANKLE, cx + ankleHalfW, ankleY, 0);
  setLm(pose, POSE_LANDMARKS.RIGHT_ANKLE, cx - ankleHalfW, ankleY, 0);
  setLm(pose, POSE_LANDMARKS.LEFT_HEEL, cx + ankleHalfW - 0.01, 0.9, 0.03);
  setLm(pose, POSE_LANDMARKS.RIGHT_HEEL, cx - ankleHalfW + 0.01, 0.9, 0.03);
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    cx + ankleHalfW + 0.02,
    0.9,
    -0.06
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    cx - ankleHalfW - 0.02,
    0.9,
    -0.06
  );

  // Knees
  setLm(pose, POSE_LANDMARKS.LEFT_KNEE, cx + kneeHalfW, kneeY, kneeZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_KNEE, cx - kneeHalfW, kneeY, kneeZ);

  // Hips
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_HIP,
    cx + hipHalfW,
    hipBaseY + hipTiltDy,
    hipZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_HIP,
    cx - hipHalfW,
    hipBaseY - hipTiltDy,
    hipZ
  );

  // Shoulders
  const leftShoulderY = shoulderBaseY + shoulderTiltDy;
  const rightShoulderY = shoulderBaseY - shoulderTiltDy;
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_SHOULDER,
    cx + shoulderHalfW,
    leftShoulderY,
    shoulderZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_SHOULDER,
    cx - shoulderHalfW,
    rightShoulderY,
    shoulderZ
  );

  // Arms
  const elbowDrop = lerp(0.11, 0.07, depthS);
  const wristDrop = lerp(0.21, 0.1, depthS);
  const armFlare = lerp(0.03, 0.01, depthS);
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_ELBOW,
    cx + shoulderHalfW + armFlare,
    leftShoulderY + elbowDrop,
    shoulderZ - 0.04 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    cx - shoulderHalfW - armFlare,
    rightShoulderY + elbowDrop,
    shoulderZ - 0.04 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_WRIST,
    cx + shoulderHalfW + armFlare * 0.5,
    leftShoulderY + wristDrop,
    shoulderZ - 0.1 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    cx - shoulderHalfW - armFlare * 0.5,
    rightShoulderY + wristDrop,
    shoulderZ - 0.1 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_INDEX,
    cx + shoulderHalfW + armFlare * 0.5,
    leftShoulderY + wristDrop + 0.02,
    shoulderZ - 0.1 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_INDEX,
    cx - shoulderHalfW - armFlare * 0.5,
    rightShoulderY + wristDrop + 0.02,
    shoulderZ - 0.1 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_PINKY,
    cx + shoulderHalfW + armFlare * 0.5 + 0.01,
    leftShoulderY + wristDrop + 0.02,
    shoulderZ - 0.1 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_PINKY,
    cx - shoulderHalfW - armFlare * 0.5 - 0.01,
    rightShoulderY + wristDrop + 0.02,
    shoulderZ - 0.1 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_THUMB,
    cx + shoulderHalfW + armFlare * 0.5 - 0.01,
    leftShoulderY + wristDrop + 0.01,
    shoulderZ - 0.1 * depthS
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_THUMB,
    cx - shoulderHalfW - armFlare * 0.5 + 0.01,
    rightShoulderY + wristDrop + 0.01,
    shoulderZ - 0.1 * depthS
  );

  // Head / Face centered above shoulders
  const headY = shoulderBaseY - 0.08;
  const headZ = shoulderZ - 0.02;
  setLm(pose, POSE_LANDMARKS.NOSE, cx, headY, headZ - 0.02);
  setLm(pose, POSE_LANDMARKS.LEFT_EYE_INNER, cx + 0.01, headY - 0.012, headZ);
  setLm(pose, POSE_LANDMARKS.LEFT_EYE, cx + 0.018, headY - 0.012, headZ);
  setLm(pose, POSE_LANDMARKS.LEFT_EYE_OUTER, cx + 0.026, headY - 0.012, headZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_EYE_INNER, cx - 0.01, headY - 0.012, headZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_EYE, cx - 0.018, headY - 0.012, headZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_EYE_OUTER, cx - 0.026, headY - 0.012, headZ);
  setLm(pose, POSE_LANDMARKS.LEFT_EAR, cx + 0.042, headY - 0.005, headZ + 0.02);
  setLm(pose, POSE_LANDMARKS.RIGHT_EAR, cx - 0.042, headY - 0.005, headZ + 0.02);
  setLm(pose, POSE_LANDMARKS.MOUTH_LEFT, cx + 0.012, headY + 0.016, headZ);
  setLm(pose, POSE_LANDMARKS.MOUTH_RIGHT, cx - 0.012, headY + 0.016, headZ);

  return pose;
}

export function generateSimulatedPose(
  scenarioId: SimulatorScenarioId,
  timeSec: number
): NormalizedLandmark[] {
  const s = squatProgress(timeSec);

  switch (scenarioId) {
    case 'good-squat':
    case 'forward-lean':
    case 'shallow-squat':
      return generateSideRightPose(scenarioId, s);
    case 'knee-valgus':
    case 'uneven-hips':
    case 'standing-idle':
      return generateFrontPose(scenarioId, s, timeSec);
  }
}

export function generateDualSimulatedPose(
  scenarioId: DualSimulatorScenarioId,
  timeSec: number
): DualPoseFrame {
  const s = squatProgress(timeSec);

  switch (scenarioId) {
    case 'dual-good-squat':
      return {
        front: generateFrontPose('good-squat-front', s, timeSec),
        side: generateSideRightPose('good-squat', s),
      };
    case 'dual-lean-and-valgus':
      return {
        front: generateFrontPose('knee-valgus', s, timeSec),
        side: generateSideRightPose('forward-lean', s),
      };
    case 'dual-shallow-and-tilt':
      return {
        front: generateFrontPose('shallow-uneven-front', s, timeSec),
        side: generateSideRightPose('shallow-squat', s),
      };
    case 'dual-standing-idle':
      return {
        front: generateFrontPose('standing-idle', s, timeSec),
        side: generateSideRightPose('good-squat', 0),
      };
  }
}
