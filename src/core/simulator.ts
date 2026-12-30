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
    exercise: 'squat',
    expectedStatus: 'good',
  },
  {
    id: 'forward-lean',
    name: 'Excessive Forward Lean',
    description: 'Torso pitches too far forward during descent.',
    view: 'side-right',
    exercise: 'squat',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'knee-valgus',
    name: 'Knee Valgus (Cave In)',
    description: 'Knees collapse inward relative to ankle stance width.',
    view: 'front',
    exercise: 'squat',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'shallow-squat',
    name: 'Shallow Squat',
    description: 'Reverses early well above parallel depth.',
    view: 'side-right',
    exercise: 'squat',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'uneven-hips',
    name: 'Uneven Hips & Shoulders',
    description: 'Noticeable lateral hip and shoulder tilt during the rep.',
    view: 'front',
    exercise: 'squat',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'standing-idle',
    name: 'Standing / Ready',
    description: 'Upright starting posture before beginning a rep.',
    view: 'front',
    exercise: 'standing',
    expectedStatus: 'ready',
  },
  {
    id: 'pushup-good',
    name: 'Good Push-up',
    description: 'Straight body line with full chest-to-floor elbow depth.',
    view: 'side-right',
    exercise: 'pushup',
    expectedStatus: 'good',
  },
  {
    id: 'pushup-hip-sag',
    name: 'Push-up: Hip Sag',
    description: 'Lower back and hips sag toward the floor during the push-up.',
    view: 'side-right',
    exercise: 'pushup',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'plank-good',
    name: 'Good Forearm Plank',
    description: 'Elbows stacked under shoulders with a straight, braced body line.',
    view: 'side-right',
    exercise: 'plank',
    expectedStatus: 'good',
  },
  {
    id: 'plank-hip-sag',
    name: 'Plank: Hip Sag',
    description: 'Hips drop below shoulder-ankle alignment during the plank hold.',
    view: 'side-right',
    exercise: 'plank',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'lunge-good',
    name: 'Good Split Lunge',
    description: 'Upright torso with 90° front and back knee depth in split stance.',
    view: 'side-right',
    exercise: 'lunge',
    expectedStatus: 'good',
  },
  {
    id: 'lunge-forward-lean',
    name: 'Lunge: Forward Lean',
    description: 'Excessive forward torso pitch while descending into a split lunge.',
    view: 'side-right',
    exercise: 'lunge',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'rdl-good',
    name: 'Good Romanian Deadlift',
    description: 'Clean hip hinge with soft knees and neutral flat back.',
    view: 'side-right',
    exercise: 'rdl',
    expectedStatus: 'good',
  },
  {
    id: 'rdl-rounded-back',
    name: 'RDL: Rounded Back',
    description: 'Upper back rounds forward during the hip hinge.',
    view: 'side-right',
    exercise: 'rdl',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'glute-bridge-good',
    name: 'Good Glute Bridge',
    description: 'Full hip extension to a clean shoulder-hip-knee line.',
    view: 'side-right',
    exercise: 'glute-bridge',
    expectedStatus: 'good',
  },
  {
    id: 'glute-bridge-low-hips',
    name: 'Glute Bridge: Low Hips',
    description: 'Hips stop short of full lockout extension at the top.',
    view: 'side-right',
    exercise: 'glute-bridge',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'row-good',
    name: 'Good Bent-Over Row',
    description: 'Solid 45° hinge with full elbow pull past the ribs.',
    view: 'side-right',
    exercise: 'bent-over-row',
    expectedStatus: 'good',
  },
  {
    id: 'row-upright-torso',
    name: 'Row: Torso Too Upright',
    description: 'Torso rises too upright instead of holding the bent-over hinge.',
    view: 'side-right',
    exercise: 'bent-over-row',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'press-good',
    name: 'Good Overhead Press',
    description: 'Braced upright torso pressing dumbbells to full overhead lockout.',
    view: 'side-right',
    exercise: 'overhead-press',
    expectedStatus: 'good',
  },
  {
    id: 'press-back-lean',
    name: 'Overhead Press: Back Lean',
    description: 'Excessive backward torso lean while pressing overhead.',
    view: 'side-right',
    exercise: 'overhead-press',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'lateral-raise-good',
    name: 'Good Lateral Raise',
    description: 'Controlled raise to shoulder height with relaxed traps.',
    view: 'front',
    exercise: 'lateral-raise',
    expectedStatus: 'good',
  },
  {
    id: 'lateral-raise-shrug',
    name: 'Lateral Raise: Shoulder Shrug',
    description: 'Shoulders shrug upward toward the ears during the raise.',
    view: 'front',
    exercise: 'lateral-raise',
    expectedStatus: 'needs-fix',
  },
  {
    id: 'bicep-curl-good',
    name: 'Good Bicep Curl',
    description: 'Elbows pinned at sides with full curl range of motion.',
    view: 'side-right',
    exercise: 'bicep-curl',
    expectedStatus: 'good',
  },
  {
    id: 'bicep-curl-elbow-swing',
    name: 'Bicep Curl: Elbow Swing',
    description: 'Elbows drift forward during the curl instead of staying pinned.',
    view: 'side-right',
    exercise: 'bicep-curl',
    expectedStatus: 'needs-fix',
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

  const tiltProgress = isShallow ? Math.min(1, activeS * 1.35) : activeS;
  const tiltDeg = isUneven ? 18 * tiltProgress : 0;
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

function solveTwoLinkIK(
  a: { x: number; y: number },
  b: { x: number; y: number },
  len1: number,
  len2: number,
  bendSign: 1 | -1
): { x: number; y: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.max(0.01, Math.min(len1 + len2 - 0.001, Math.hypot(dx, dy)));
  const ux = dx / dist;
  const uy = dy / dist;

  const along = (len1 * len1 - len2 * len2 + dist * dist) / (2 * dist);
  const hSq = Math.max(0, len1 * len1 - along * along);
  const h = Math.sqrt(hSq);

  const px = -uy * bendSign;
  const py = ux * bendSign;

  return {
    x: a.x + ux * along + px * h,
    y: a.y + uy * along + py * h,
  };
}

function generateProneSideRightPose(
  variant: 'pushup-good' | 'pushup-hip-sag' | 'plank-good' | 'plank-hip-sag',
  s: number,
  timeSec: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const isPlank = variant === 'plank-good' || variant === 'plank-hip-sag';
  const isSag = variant === 'pushup-hip-sag' || variant === 'plank-hip-sag';

  const rightZ = -0.08;
  const leftZ = 0.08;
  const dxLeft = -0.015;
  const dyLeft = -0.005;

  const rightAnkle = { x: 0.18, y: isPlank ? 0.78 : 0.76 };
  let rightShoulder: { x: number; y: number };
  let rightElbow: { x: number; y: number };
  let rightWrist: { x: number; y: number };

  if (isPlank) {
    const breathe = 0.002 * Math.sin(timeSec * 2.2);
    rightElbow = { x: 0.71, y: 0.79 };
    rightWrist = { x: 0.83, y: 0.79 };
    rightShoulder = { x: 0.71, y: 0.62 + breathe };
  } else {
    rightWrist = { x: 0.73, y: 0.78 };
    rightShoulder = {
      x: lerp(0.71, 0.74, s),
      y: lerp(0.512, 0.6, s),
    };
    // bendSign = 1 -> (-uy, ux) points backward (-x) since shoulder->wrist has uy > 0
    rightElbow = solveTwoLinkIK(rightShoulder, rightWrist, 0.135, 0.135, 1);
  }

  const bodyDx = rightShoulder.x - rightAnkle.x;
  const bodyDy = rightShoulder.y - rightAnkle.y;
  const bodyLen = Math.max(0.01, Math.hypot(bodyDx, bodyDy));
  // Upward (negative y) and downward (positive y) unit perpendiculars to ankle->shoulder
  const upPerp = { x: bodyDy / bodyLen, y: -bodyDx / bodyLen };
  const downPerp = { x: -bodyDy / bodyLen, y: bodyDx / bodyLen };

  const hipBase = {
    x: lerp(rightAnkle.x, rightShoulder.x, 0.54),
    y: lerp(rightAnkle.y, rightShoulder.y, 0.54),
  };

  const hipOffset = isSag ? (isPlank ? 0.095 : 0.105) : -0.011;
  const rightHip =
    hipOffset >= 0
      ? {
          x: hipBase.x + downPerp.x * hipOffset,
          y: hipBase.y + downPerp.y * hipOffset,
        }
      : {
          x: hipBase.x + upPerp.x * Math.abs(hipOffset),
          y: hipBase.y + upPerp.y * Math.abs(hipOffset),
        };

  const kneeBase = {
    x: lerp(rightAnkle.x, rightHip.x, 0.5),
    y: lerp(rightAnkle.y, rightHip.y, 0.5),
  };
  const rightKnee = {
    x: kneeBase.x + upPerp.x * 0.004,
    y: kneeBase.y + upPerp.y * 0.004,
  };

  // Right side limbs
  setLm(pose, POSE_LANDMARKS.RIGHT_ANKLE, rightAnkle.x, rightAnkle.y, rightZ);
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_HEEL,
    rightAnkle.x - 0.02,
    rightAnkle.y - 0.02,
    rightZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    rightAnkle.x + 0.01,
    rightAnkle.y + 0.035,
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
  setLm(pose, POSE_LANDMARKS.RIGHT_ELBOW, rightElbow.x, rightElbow.y, rightZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_WRIST, rightWrist.x, rightWrist.y, rightZ);
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_INDEX,
    rightWrist.x + 0.025,
    rightWrist.y + 0.005,
    rightZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_PINKY,
    rightWrist.x + 0.02,
    rightWrist.y + 0.008,
    rightZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_THUMB,
    rightWrist.x + 0.018,
    rightWrist.y - 0.004,
    rightZ
  );

  // Left side limbs (farther from camera)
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
    rightAnkle.x - 0.02 + dxLeft,
    rightAnkle.y - 0.02 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    rightAnkle.x + 0.01 + dxLeft,
    rightAnkle.y + 0.035 + dyLeft,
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
    rightElbow.x + dxLeft,
    rightElbow.y + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_WRIST,
    rightWrist.x + dxLeft,
    rightWrist.y + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_INDEX,
    rightWrist.x + 0.025 + dxLeft,
    rightWrist.y + 0.005 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_PINKY,
    rightWrist.x + 0.02 + dxLeft,
    rightWrist.y + 0.008 + dyLeft,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_THUMB,
    rightWrist.x + 0.018 + dxLeft,
    rightWrist.y - 0.004 + dyLeft,
    leftZ
  );

  // Head aligned neutrally along torso direction
  const torsoDx = rightShoulder.x - rightHip.x;
  const torsoDy = rightShoulder.y - rightHip.y;
  const torsoLen = Math.max(0.01, Math.hypot(torsoDx, torsoDy));
  const dirX = torsoDx / torsoLen;
  const dirY = torsoDy / torsoLen;

  const headCenter = {
    x: rightShoulder.x + dirX * 0.078,
    y: rightShoulder.y + dirY * 0.078,
  };
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EAR,
    headCenter.x + upPerp.x * 0.012,
    headCenter.y + upPerp.y * 0.012,
    -0.05
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EAR,
    headCenter.x + upPerp.x * 0.012 + dxLeft,
    headCenter.y + upPerp.y * 0.012 + dyLeft,
    0.04
  );
  setLm(
    pose,
    POSE_LANDMARKS.NOSE,
    headCenter.x + dirX * 0.02 + downPerp.x * 0.018,
    headCenter.y + dirY * 0.02 + downPerp.y * 0.018,
    -0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE,
    headCenter.x + dirX * 0.018,
    headCenter.y + dirY * 0.018,
    -0.03
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE_INNER,
    headCenter.x + dirX * 0.018,
    headCenter.y + dirY * 0.018,
    -0.025
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE_OUTER,
    headCenter.x + dirX * 0.015,
    headCenter.y + dirY * 0.015,
    -0.035
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE,
    headCenter.x + dirX * 0.015,
    headCenter.y + dirY * 0.015,
    0.01
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE_INNER,
    headCenter.x + dirX * 0.015,
    headCenter.y + dirY * 0.015,
    0.005
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE_OUTER,
    headCenter.x + dirX * 0.012,
    headCenter.y + dirY * 0.012,
    0.015
  );
  setLm(
    pose,
    POSE_LANDMARKS.MOUTH_RIGHT,
    headCenter.x + dirX * 0.01 + downPerp.x * 0.024,
    headCenter.y + dirY * 0.01 + downPerp.y * 0.024,
    -0.025
  );
  setLm(
    pose,
    POSE_LANDMARKS.MOUTH_LEFT,
    headCenter.x + dirX * 0.01 + downPerp.x * 0.024,
    headCenter.y + dirY * 0.01 + downPerp.y * 0.024,
    0.01
  );

  return pose;
}

function generateLungeSideRightPose(
  variant: 'lunge-good' | 'lunge-forward-lean',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const rightZ = -0.08;
  const leftZ = 0.08;
  const dxLeft = -0.015;
  const dyLeft = -0.005;

  const thighLen = 0.22;
  const shinLen = 0.22;
  const torsoLen = 0.25;

  // Split stance: right leg forward, left leg back
  const rightAnkle = { x: 0.65, y: 0.87 };
  const leftAnkle = { x: 0.31, y: 0.87 };

  // Hip lowers straight down between front & back ankles:
  // s=0 -> front knee ~170°, s=1 -> front knee ~90°
  const rightHip = {
    x: 0.48,
    y: lerp(0.466, 0.609, s),
  };
  const leftHip = {
    x: rightHip.x + dxLeft,
    y: rightHip.y + dyLeft,
  };

  // Front knee bends forward (+x, -y relative to hip->rightAnkle => bendSign = -1)
  const rightKnee = solveTwoLinkIK(rightHip, rightAnkle, thighLen, shinLen, -1);
  // Back knee bends downward (+x, +y relative to hip->leftAnkle => bendSign = -1)
  const leftKnee = solveTwoLinkIK(leftHip, leftAnkle, thighLen, shinLen, -1);

  const maxTorsoDeg = variant === 'lunge-forward-lean' ? 45 : 10;
  const torsoRad = degToRad(lerp(5, maxTorsoDeg, s));

  const rightShoulder = {
    x: rightHip.x + torsoLen * Math.sin(torsoRad),
    y: rightHip.y - torsoLen * Math.cos(torsoRad),
  };
  const leftShoulder = {
    x: rightShoulder.x + dxLeft,
    y: rightShoulder.y + dyLeft,
  };

  // Front leg (RIGHT)
  setLm(pose, POSE_LANDMARKS.RIGHT_ANKLE, rightAnkle.x, rightAnkle.y, rightZ);
  setLm(pose, POSE_LANDMARKS.RIGHT_HEEL, rightAnkle.x - 0.025, 0.9, rightZ);
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    rightAnkle.x + 0.065,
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

  // Back leg (LEFT)
  setLm(pose, POSE_LANDMARKS.LEFT_ANKLE, leftAnkle.x, leftAnkle.y, leftZ);
  setLm(pose, POSE_LANDMARKS.LEFT_HEEL, leftAnkle.x - 0.025, 0.855, leftZ);
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    leftAnkle.x + 0.055,
    0.9,
    leftZ
  );
  setLm(pose, POSE_LANDMARKS.LEFT_KNEE, leftKnee.x, leftKnee.y, leftZ);
  setLm(pose, POSE_LANDMARKS.LEFT_HIP, leftHip.x, leftHip.y, leftZ);
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_SHOULDER,
    leftShoulder.x,
    leftShoulder.y,
    leftZ
  );

  // Arms held comfortably near sides / slightly forward for balance
  const elbowDx = 0.02;
  const elbowDy = 0.12;
  const wristDx = 0.05;
  const wristDy = 0.21;
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    rightShoulder.x + elbowDx,
    rightShoulder.y + elbowDy,
    rightZ - 0.01
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    rightShoulder.x + wristDx,
    rightShoulder.y + wristDy,
    rightZ - 0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_INDEX,
    rightShoulder.x + wristDx + 0.015,
    rightShoulder.y + wristDy + 0.015,
    rightZ - 0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_PINKY,
    rightShoulder.x + wristDx + 0.01,
    rightShoulder.y + wristDy + 0.02,
    rightZ - 0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_THUMB,
    rightShoulder.x + wristDx + 0.018,
    rightShoulder.y + wristDy + 0.005,
    rightZ - 0.02
  );

  setLm(
    pose,
    POSE_LANDMARKS.LEFT_ELBOW,
    leftShoulder.x + elbowDx,
    leftShoulder.y + elbowDy,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_WRIST,
    leftShoulder.x + wristDx,
    leftShoulder.y + wristDy,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_INDEX,
    leftShoulder.x + wristDx + 0.015,
    leftShoulder.y + wristDy + 0.015,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_PINKY,
    leftShoulder.x + wristDx + 0.01,
    leftShoulder.y + wristDy + 0.02,
    leftZ
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_THUMB,
    leftShoulder.x + wristDx + 0.018,
    leftShoulder.y + wristDy + 0.005,
    leftZ
  );

  // Head facing right (+x)
  const headX = rightShoulder.x + 0.03 * Math.sin(torsoRad) + 0.015;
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

function populateSideRightHead(
  pose: NormalizedLandmark[],
  shoulder: { x: number; y: number },
  hip: { x: number; y: number },
  roundAngleRad = 0
): void {
  const tdx = shoulder.x - hip.x;
  const tdy = shoulder.y - hip.y;
  const tlen = Math.max(0.01, Math.hypot(tdx, tdy));
  const dx = tdx / tlen;
  const dy = tdy / tlen;

  const hdx = dx * Math.cos(roundAngleRad) - dy * Math.sin(roundAngleRad);
  const hdy = dx * Math.sin(roundAngleRad) + dy * Math.cos(roundAngleRad);
  // Facing perpendicular (+x when upright): (-hdy, hdx)
  const fwdX = -hdy;
  const fwdY = hdx;

  const earX = shoulder.x + hdx * 0.075;
  const earY = shoulder.y + hdy * 0.075;

  setLm(pose, POSE_LANDMARKS.RIGHT_EAR, earX, earY, -0.05);
  setLm(pose, POSE_LANDMARKS.LEFT_EAR, earX - 0.012, earY - 0.004, 0.04);
  setLm(
    pose,
    POSE_LANDMARKS.NOSE,
    earX + fwdX * 0.036 + hdx * 0.008,
    earY + fwdY * 0.036 + hdy * 0.008,
    -0.02
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE,
    earX + fwdX * 0.026 + hdx * 0.014,
    earY + fwdY * 0.026 + hdy * 0.014,
    -0.03
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE_INNER,
    earX + fwdX * 0.026 + hdx * 0.014,
    earY + fwdY * 0.026 + hdy * 0.014,
    -0.025
  );
  setLm(
    pose,
    POSE_LANDMARKS.RIGHT_EYE_OUTER,
    earX + fwdX * 0.022 + hdx * 0.014,
    earY + fwdY * 0.022 + hdy * 0.014,
    -0.035
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE,
    earX + fwdX * 0.022 + hdx * 0.012,
    earY + fwdY * 0.022 + hdy * 0.012,
    0.01
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE_INNER,
    earX + fwdX * 0.022 + hdx * 0.012,
    earY + fwdY * 0.022 + hdy * 0.012,
    0.005
  );
  setLm(
    pose,
    POSE_LANDMARKS.LEFT_EYE_OUTER,
    earX + fwdX * 0.018 + hdx * 0.012,
    earY + fwdY * 0.018 + hdy * 0.012,
    0.015
  );
  setLm(
    pose,
    POSE_LANDMARKS.MOUTH_RIGHT,
    earX + fwdX * 0.028 - hdx * 0.012,
    earY + fwdY * 0.028 - hdy * 0.012,
    -0.025
  );
  setLm(
    pose,
    POSE_LANDMARKS.MOUTH_LEFT,
    earX + fwdX * 0.024 - hdx * 0.012,
    earY + fwdY * 0.024 - hdy * 0.012,
    0.01
  );
}

function setSideRightAndLeftPair(
  pose: NormalizedLandmark[],
  rightIdx: number,
  leftIdx: number,
  pt: { x: number; y: number },
  dxLeft = -0.015,
  dyLeft = -0.005
): void {
  setLm(pose, rightIdx, pt.x, pt.y, -0.08);
  setLm(pose, leftIdx, pt.x + dxLeft, pt.y + dyLeft, 0.08);
}

function generateRdlSideRightPose(
  variant: 'rdl-good' | 'rdl-rounded-back',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const shinLen = 0.21;
  const thighLen = 0.21;
  const torsoLen = 0.26;

  const shinRad = degToRad(lerp(3, 5, s));
  const thighBackRad = degToRad(lerp(5, 20, s));
  const torsoRad = degToRad(lerp(6, 62, s));

  const ankle = { x: 0.48, y: 0.87 };
  const knee = {
    x: ankle.x + shinLen * Math.sin(shinRad),
    y: ankle.y - shinLen * Math.cos(shinRad),
  };
  const hip = {
    x: knee.x - thighLen * Math.sin(thighBackRad),
    y: knee.y - thighLen * Math.cos(thighBackRad),
  };
  const shoulder = {
    x: hip.x + torsoLen * Math.sin(torsoRad),
    y: hip.y - torsoLen * Math.cos(torsoRad),
  };
  const elbow = {
    x: shoulder.x + 0.012,
    y: shoulder.y + 0.115,
  };
  const wrist = {
    x: shoulder.x + 0.02,
    y: shoulder.y + 0.225,
  };

  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ANKLE,
    POSE_LANDMARKS.LEFT_ANKLE,
    ankle
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HEEL,
    POSE_LANDMARKS.LEFT_HEEL,
    { x: ankle.x - 0.03, y: 0.9 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    { x: ankle.x + 0.07, y: 0.9 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_KNEE,
    POSE_LANDMARKS.LEFT_KNEE,
    knee
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HIP,
    POSE_LANDMARKS.LEFT_HIP,
    hip
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_SHOULDER,
    POSE_LANDMARKS.LEFT_SHOULDER,
    shoulder
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    POSE_LANDMARKS.LEFT_ELBOW,
    elbow
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    POSE_LANDMARKS.LEFT_WRIST,
    wrist
  );

  const roundRad =
    variant === 'rdl-rounded-back' ? degToRad(lerp(0, 52, s)) : 0;
  populateSideRightHead(pose, shoulder, hip, roundRad);
  return pose;
}

function generateGluteBridgeSideRightPose(
  variant: 'glute-bridge-good' | 'glute-bridge-low-hips',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();

  const shoulder = { x: 0.26, y: 0.8 };
  const ankle = { x: 0.76, y: 0.82 };
  const knee = { x: 0.64, y: 0.65 };

  const targetHip =
    variant === 'glute-bridge-good'
      ? { x: 0.45, y: 0.725 }
      : { x: 0.455, y: 0.778 };
  const hip = {
    x: lerp(0.46, targetHip.x, s),
    y: lerp(0.82, targetHip.y, s),
  };

  const elbow = { x: 0.36, y: 0.81 };
  const wrist = { x: 0.46, y: 0.82 };

  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ANKLE,
    POSE_LANDMARKS.LEFT_ANKLE,
    ankle
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HEEL,
    POSE_LANDMARKS.LEFT_HEEL,
    { x: ankle.x - 0.02, y: 0.85 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    { x: ankle.x + 0.05, y: 0.85 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_KNEE,
    POSE_LANDMARKS.LEFT_KNEE,
    knee
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HIP,
    POSE_LANDMARKS.LEFT_HIP,
    hip
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_SHOULDER,
    POSE_LANDMARKS.LEFT_SHOULDER,
    shoulder
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    POSE_LANDMARKS.LEFT_ELBOW,
    elbow
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    POSE_LANDMARKS.LEFT_WRIST,
    wrist
  );

  setLm(pose, POSE_LANDMARKS.RIGHT_EAR, 0.19, 0.79, -0.05);
  setLm(pose, POSE_LANDMARKS.LEFT_EAR, 0.18, 0.785, 0.04);
  setLm(pose, POSE_LANDMARKS.NOSE, 0.18, 0.75, -0.02);
  setLm(pose, POSE_LANDMARKS.RIGHT_EYE, 0.185, 0.76, -0.03);
  setLm(pose, POSE_LANDMARKS.LEFT_EYE, 0.18, 0.76, 0.01);

  return pose;
}

function generateRowSideRightPose(
  variant: 'row-good' | 'row-upright-torso',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const shinLen = 0.21;
  const thighLen = 0.21;
  const torsoLen = 0.25;

  const shinRad = degToRad(5);
  const thighBackRad = degToRad(18);
  const torsoRad = degToRad(variant === 'row-good' ? 46 : 20);

  const ankle = { x: 0.48, y: 0.87 };
  const knee = {
    x: ankle.x + shinLen * Math.sin(shinRad),
    y: ankle.y - shinLen * Math.cos(shinRad),
  };
  const hip = {
    x: knee.x - thighLen * Math.sin(thighBackRad),
    y: knee.y - thighLen * Math.cos(thighBackRad),
  };
  const shoulder = {
    x: hip.x + torsoLen * Math.sin(torsoRad),
    y: hip.y - torsoLen * Math.cos(torsoRad),
  };

  const elbow = {
    x: shoulder.x + lerp(0.01, -0.1, s),
    y: shoulder.y + lerp(0.12, 0.01, s),
  };
  const wrist = {
    x: elbow.x + lerp(0.01, 0.04, s),
    y: elbow.y + 0.11,
  };

  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ANKLE,
    POSE_LANDMARKS.LEFT_ANKLE,
    ankle
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HEEL,
    POSE_LANDMARKS.LEFT_HEEL,
    { x: ankle.x - 0.03, y: 0.9 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    { x: ankle.x + 0.07, y: 0.9 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_KNEE,
    POSE_LANDMARKS.LEFT_KNEE,
    knee
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HIP,
    POSE_LANDMARKS.LEFT_HIP,
    hip
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_SHOULDER,
    POSE_LANDMARKS.LEFT_SHOULDER,
    shoulder
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    POSE_LANDMARKS.LEFT_ELBOW,
    elbow
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    POSE_LANDMARKS.LEFT_WRIST,
    wrist
  );

  populateSideRightHead(pose, shoulder, hip, 0);
  return pose;
}

function generatePressSideRightPose(
  variant: 'press-good' | 'press-back-lean',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const ankle = { x: 0.5, y: 0.88 };
  const knee = { x: 0.51, y: 0.69 };
  const hip = { x: 0.5, y: 0.5 };
  const torsoLen = 0.23;

  const torsoRad = degToRad(
    variant === 'press-good' ? lerp(4, 3, s) : lerp(-4, -24, s)
  );
  const shoulder = {
    x: hip.x + torsoLen * Math.sin(torsoRad),
    y: hip.y - torsoLen * Math.cos(torsoRad),
  };

  const elbow = {
    x: shoulder.x + lerp(0.09, 0.01, s),
    y: shoulder.y + lerp(0.03, -0.11, s),
  };
  const wrist = {
    x: shoulder.x + lerp(0.11, 0.01, s),
    y: shoulder.y + lerp(-0.07, -0.22, s),
  };

  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ANKLE,
    POSE_LANDMARKS.LEFT_ANKLE,
    ankle
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HEEL,
    POSE_LANDMARKS.LEFT_HEEL,
    { x: ankle.x - 0.03, y: 0.91 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    { x: ankle.x + 0.07, y: 0.91 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_KNEE,
    POSE_LANDMARKS.LEFT_KNEE,
    knee
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HIP,
    POSE_LANDMARKS.LEFT_HIP,
    hip
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_SHOULDER,
    POSE_LANDMARKS.LEFT_SHOULDER,
    shoulder
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    POSE_LANDMARKS.LEFT_ELBOW,
    elbow
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    POSE_LANDMARKS.LEFT_WRIST,
    wrist
  );

  populateSideRightHead(pose, shoulder, hip, 0);
  return pose;
}

function generateLateralRaiseFrontPose(
  variant: 'lateral-raise-good' | 'lateral-raise-shrug',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const cx = 0.5;
  const ankleY = 0.87;
  const kneeY = 0.67;
  const hipY = 0.47;
  const shoulderBaseY = 0.21;

  const shrugOffset = variant === 'lateral-raise-shrug' ? lerp(0, 0.055, s) : 0;
  const shoulderY = shoulderBaseY - shrugOffset;

  const ankleHalfW = 0.095;
  const hipHalfW = 0.065;
  const shoulderHalfW = 0.105;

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
  setLm(pose, POSE_LANDMARKS.LEFT_KNEE, cx + ankleHalfW, kneeY, 0);
  setLm(pose, POSE_LANDMARKS.RIGHT_KNEE, cx - ankleHalfW, kneeY, 0);
  setLm(pose, POSE_LANDMARKS.LEFT_HIP, cx + hipHalfW, hipY, 0);
  setLm(pose, POSE_LANDMARKS.RIGHT_HIP, cx - hipHalfW, hipY, 0);
  setLm(pose, POSE_LANDMARKS.LEFT_SHOULDER, cx + shoulderHalfW, shoulderY, 0);
  setLm(pose, POSE_LANDMARKS.RIGHT_SHOULDER, cx - shoulderHalfW, shoulderY, 0);

  const armAngle = degToRad(lerp(12, 80, s));
  const bendRad = 0.2;
  const upperLen = 0.11;
  const foreLen = 0.11;

  const lElbowX = cx + shoulderHalfW + upperLen * Math.sin(armAngle);
  const lElbowY = shoulderY + upperLen * Math.cos(armAngle);
  const rElbowX = cx - shoulderHalfW - upperLen * Math.sin(armAngle);
  const rElbowY = lElbowY;

  const lWristX = lElbowX + foreLen * Math.sin(armAngle + bendRad);
  const lWristY = lElbowY + foreLen * Math.cos(armAngle + bendRad);
  const rWristX = rElbowX - foreLen * Math.sin(armAngle + bendRad);
  const rWristY = lWristY;

  setLm(pose, POSE_LANDMARKS.LEFT_ELBOW, lElbowX, lElbowY, 0);
  setLm(pose, POSE_LANDMARKS.RIGHT_ELBOW, rElbowX, rElbowY, 0);
  setLm(pose, POSE_LANDMARKS.LEFT_WRIST, lWristX, lWristY, 0);
  setLm(pose, POSE_LANDMARKS.RIGHT_WRIST, rWristX, rWristY, 0);

  // Head remains fixed relative to neck base (shrug brings shoulders up toward ears)
  const headY = shoulderBaseY - 0.08;
  setLm(pose, POSE_LANDMARKS.NOSE, cx, headY, -0.02);
  setLm(pose, POSE_LANDMARKS.LEFT_EYE, cx + 0.018, headY - 0.012, 0);
  setLm(pose, POSE_LANDMARKS.RIGHT_EYE, cx - 0.018, headY - 0.012, 0);
  setLm(pose, POSE_LANDMARKS.LEFT_EAR, cx + 0.042, headY - 0.005, 0.02);
  setLm(pose, POSE_LANDMARKS.RIGHT_EAR, cx - 0.042, headY - 0.005, 0.02);

  return pose;
}

function generateBicepCurlSideRightPose(
  variant: 'bicep-curl-good' | 'bicep-curl-elbow-swing',
  s: number
): NormalizedLandmark[] {
  const pose = createEmptyPose();
  const ankle = { x: 0.5, y: 0.87 };
  const knee = { x: 0.51, y: 0.67 };
  const hip = { x: 0.5, y: 0.47 };
  const shoulder = { x: 0.51, y: 0.22 };

  const upperArmDeg =
    variant === 'bicep-curl-good' ? lerp(2, 6, s) : lerp(4, 34, s);
  const upperRad = degToRad(upperArmDeg);
  const upperLen = 0.13;
  const foreLen = 0.12;

  const elbow = {
    x: shoulder.x + upperLen * Math.sin(upperRad),
    y: shoulder.y + upperLen * Math.cos(upperRad),
  };
  const foreRad = upperRad + degToRad(lerp(16, 122, s));
  const wrist = {
    x: elbow.x + foreLen * Math.sin(foreRad),
    y: elbow.y + foreLen * Math.cos(foreRad),
  };

  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ANKLE,
    POSE_LANDMARKS.LEFT_ANKLE,
    ankle
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HEEL,
    POSE_LANDMARKS.LEFT_HEEL,
    { x: ankle.x - 0.03, y: 0.9 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_FOOT_INDEX,
    POSE_LANDMARKS.LEFT_FOOT_INDEX,
    { x: ankle.x + 0.07, y: 0.9 }
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_KNEE,
    POSE_LANDMARKS.LEFT_KNEE,
    knee
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_HIP,
    POSE_LANDMARKS.LEFT_HIP,
    hip
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_SHOULDER,
    POSE_LANDMARKS.LEFT_SHOULDER,
    shoulder
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_ELBOW,
    POSE_LANDMARKS.LEFT_ELBOW,
    elbow
  );
  setSideRightAndLeftPair(
    pose,
    POSE_LANDMARKS.RIGHT_WRIST,
    POSE_LANDMARKS.LEFT_WRIST,
    wrist
  );

  populateSideRightHead(pose, shoulder, hip, 0);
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
    case 'pushup-good':
    case 'pushup-hip-sag':
    case 'plank-good':
    case 'plank-hip-sag':
      return generateProneSideRightPose(scenarioId, s, timeSec);
    case 'lunge-good':
    case 'lunge-forward-lean':
      return generateLungeSideRightPose(scenarioId, s);
    case 'rdl-good':
    case 'rdl-rounded-back':
      return generateRdlSideRightPose(scenarioId, s);
    case 'glute-bridge-good':
    case 'glute-bridge-low-hips':
      return generateGluteBridgeSideRightPose(scenarioId, s);
    case 'row-good':
    case 'row-upright-torso':
      return generateRowSideRightPose(scenarioId, s);
    case 'press-good':
    case 'press-back-lean':
      return generatePressSideRightPose(scenarioId, s);
    case 'lateral-raise-good':
    case 'lateral-raise-shrug':
      return generateLateralRaiseFrontPose(scenarioId, s);
    case 'bicep-curl-good':
    case 'bicep-curl-elbow-swing':
      return generateBicepCurlSideRightPose(scenarioId, s);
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
