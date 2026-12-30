import {
  angleDeg,
  angleFromVerticalDeg,
  clamp,
  detectCameraView,
  distance2D,
  horizontalTiltDeg,
  lerp,
  midpoint,
} from './geometry';
import { LandmarkSmoother } from './smoother';
import { SquatPostureAnalyzer } from './squatAnalyzer';
import {
  CameraView,
  CheckSeverity,
  CheckSource,
  ExerciseSelection,
  ExerciseType,
  NormalizedLandmark,
  POSE_LANDMARKS,
  PostureAnalysis,
  PostureCheck,
  PostureMetrics,
  SquatPhase,
  StrictnessLevel,
} from './types';

export interface MultiExercisePostureAnalyzerOptions {
  smoothingAlpha?: number;
  strictness?: StrictnessLevel;
  selection?: ExerciseSelection;
}

type ActiveExercise = 'squat' | 'pushup' | 'plank' | 'lunge';

const LEFT_KEY_INDICES = [
  POSE_LANDMARKS.LEFT_SHOULDER,
  POSE_LANDMARKS.LEFT_HIP,
  POSE_LANDMARKS.LEFT_KNEE,
  POSE_LANDMARKS.LEFT_ANKLE,
] as const;

const RIGHT_KEY_INDICES = [
  POSE_LANDMARKS.RIGHT_SHOULDER,
  POSE_LANDMARKS.RIGHT_HIP,
  POSE_LANDMARKS.RIGHT_KNEE,
  POSE_LANDMARKS.RIGHT_ANKLE,
] as const;

const HYSTERESIS_FRAMES = 5;
const ELBOW_HISTORY_MAX = 36;

const SHALLOW_PUSHUP_ISSUE = 'Too shallow — lower chest toward floor';
const SHALLOW_LUNGE_ISSUE =
  'Lunge too shallow — lower back knee toward floor';

function getVisibility(lm: NormalizedLandmark): number {
  return lm.visibility ?? 1;
}

function isInFrame(lm: NormalizedLandmark): boolean {
  return lm.x >= -0.05 && lm.x <= 1.05 && lm.y >= -0.05 && lm.y <= 1.05;
}

function zeroMetrics(visibilityScore = 0): PostureMetrics {
  return {
    kneeAngleDeg: 0,
    torsoLeanDeg: 0,
    hipBelowKneeNorm: 0,
    kneeWidthRatio: 1,
    hipTiltDeg: 0,
    visibilityScore,
  };
}

function resolveSideView(
  landmarks: NormalizedLandmark[]
): 'side-left' | 'side-right' {
  const detected = detectCameraView(landmarks);
  if (detected === 'side-left' || detected === 'side-right') {
    return detected;
  }

  let leftVis = 0;
  for (const idx of LEFT_KEY_INDICES) {
    leftVis += getVisibility(landmarks[idx]);
  }
  let rightVis = 0;
  for (const idx of RIGHT_KEY_INDICES) {
    rightVis += getVisibility(landmarks[idx]);
  }

  return leftVis > rightVis ? 'side-left' : 'side-right';
}

function checkFraming(
  landmarks: NormalizedLandmark[],
  view: CameraView
): { ok: boolean; visibilityScore: number } {
  if (view === 'front') {
    let leftSum = 0;
    let rightSum = 0;
    let allJointsOk = true;

    for (const idx of LEFT_KEY_INDICES) {
      const lm = landmarks[idx];
      const v = getVisibility(lm);
      leftSum += v;
      if (v < 0.35 || !isInFrame(lm)) {
        allJointsOk = false;
      }
    }
    for (const idx of RIGHT_KEY_INDICES) {
      const lm = landmarks[idx];
      const v = getVisibility(lm);
      rightSum += v;
      if (v < 0.35 || !isInFrame(lm)) {
        allJointsOk = false;
      }
    }

    const leftAvg = leftSum / LEFT_KEY_INDICES.length;
    const rightAvg = rightSum / RIGHT_KEY_INDICES.length;
    const visibilityScore = (leftAvg + rightAvg) / 2;

    return {
      ok: allJointsOk && leftAvg >= 0.45 && rightAvg >= 0.45,
      visibilityScore,
    };
  }

  const activeIndices =
    view === 'side-left' ? LEFT_KEY_INDICES : RIGHT_KEY_INDICES;
  let sum = 0;
  let ok = true;

  for (const idx of activeIndices) {
    const lm = landmarks[idx];
    const v = getVisibility(lm);
    sum += v;
    if (v < 0.45 || !isInFrame(lm)) {
      ok = false;
    }
  }

  return {
    ok,
    visibilityScore: sum / activeIndices.length,
  };
}

function extractBodySideJoints(
  landmarks: NormalizedLandmark[],
  view: CameraView
) {
  if (view === 'front') {
    return {
      shoulder: midpoint(
        landmarks[POSE_LANDMARKS.LEFT_SHOULDER],
        landmarks[POSE_LANDMARKS.RIGHT_SHOULDER]
      ),
      elbow: midpoint(
        landmarks[POSE_LANDMARKS.LEFT_ELBOW],
        landmarks[POSE_LANDMARKS.RIGHT_ELBOW]
      ),
      wrist: midpoint(
        landmarks[POSE_LANDMARKS.LEFT_WRIST],
        landmarks[POSE_LANDMARKS.RIGHT_WRIST]
      ),
      hip: midpoint(
        landmarks[POSE_LANDMARKS.LEFT_HIP],
        landmarks[POSE_LANDMARKS.RIGHT_HIP]
      ),
      knee: midpoint(
        landmarks[POSE_LANDMARKS.LEFT_KNEE],
        landmarks[POSE_LANDMARKS.RIGHT_KNEE]
      ),
      ankle: midpoint(
        landmarks[POSE_LANDMARKS.LEFT_ANKLE],
        landmarks[POSE_LANDMARKS.RIGHT_ANKLE]
      ),
      ear: midpoint(
        landmarks[POSE_LANDMARKS.LEFT_EAR],
        landmarks[POSE_LANDMARKS.RIGHT_EAR]
      ),
    };
  }

  const isLeft = view === 'side-left';
  return {
    shoulder:
      landmarks[
        isLeft ? POSE_LANDMARKS.LEFT_SHOULDER : POSE_LANDMARKS.RIGHT_SHOULDER
      ],
    elbow:
      landmarks[
        isLeft ? POSE_LANDMARKS.LEFT_ELBOW : POSE_LANDMARKS.RIGHT_ELBOW
      ],
    wrist:
      landmarks[
        isLeft ? POSE_LANDMARKS.LEFT_WRIST : POSE_LANDMARKS.RIGHT_WRIST
      ],
    hip: landmarks[
      isLeft ? POSE_LANDMARKS.LEFT_HIP : POSE_LANDMARKS.RIGHT_HIP
    ],
    knee: landmarks[
      isLeft ? POSE_LANDMARKS.LEFT_KNEE : POSE_LANDMARKS.RIGHT_KNEE
    ],
    ankle:
      landmarks[
        isLeft ? POSE_LANDMARKS.LEFT_ANKLE : POSE_LANDMARKS.RIGHT_ANKLE
      ],
    ear: landmarks[
      isLeft ? POSE_LANDMARKS.LEFT_EAR : POSE_LANDMARKS.RIGHT_EAR
    ],
  };
}

function computeFrontHipTiltDeg(landmarks: NormalizedLandmark[]): number {
  const leftShoulder = landmarks[POSE_LANDMARKS.LEFT_SHOULDER];
  const rightShoulder = landmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
  const leftHip = landmarks[POSE_LANDMARKS.LEFT_HIP];
  const rightHip = landmarks[POSE_LANDMARKS.RIGHT_HIP];
  return Math.max(
    horizontalTiltDeg(leftHip, rightHip),
    horizontalTiltDeg(leftShoulder, rightShoulder) * 0.9
  );
}

function evaluateBodyLine(
  shoulder: NormalizedLandmark,
  hip: NormalizedLandmark,
  ankle: NormalizedLandmark,
  strictness: StrictnessLevel
): {
  bodyLineDeg: number;
  severity: CheckSeverity;
  isSag: boolean;
} {
  const bodyLineDeg = angleDeg(shoulder, hip, ankle);
  const dx = ankle.x - shoulder.x;
  let isSag = false;
  if (Math.abs(dx) > 0.05) {
    const t = clamp((hip.x - shoulder.x) / dx, 0, 1);
    const lineY = lerp(shoulder.y, ankle.y, t);
    isSag = hip.y > lineY;
  } else {
    isSag = hip.y > (shoulder.y + ankle.y) / 2;
  }

  let errorBelow = 158;
  let warnBelow = 166;
  if (strictness === 'lenient') {
    errorBelow -= 7;
    warnBelow -= 7;
  } else if (strictness === 'strict') {
    errorBelow += 6;
    warnBelow += 6;
  }

  let severity: CheckSeverity = 'ok';
  if (bodyLineDeg < errorBelow) {
    severity = 'error';
  } else if (bodyLineDeg < warnBelow) {
    severity = 'warn';
  }

  return { bodyLineDeg, severity, isSag };
}

function evaluateHeadAlignment(
  ear: NormalizedLandmark,
  shoulder: NormalizedLandmark,
  hip: NormalizedLandmark,
  strictness: StrictnessLevel,
  source?: CheckSource
): PostureCheck {
  const earVisible = getVisibility(ear) >= 0.35 && isInFrame(ear);
  const neckAngleDeg = earVisible ? angleDeg(ear, shoulder, hip) : 170;

  let errorBelow = 142;
  let warnBelow = 154;
  if (strictness === 'lenient') {
    errorBelow -= 8;
    warnBelow -= 8;
  } else if (strictness === 'strict') {
    errorBelow += 6;
    warnBelow += 6;
  }

  let status: CheckSeverity = 'ok';
  let message = 'Neutral neck alignment';
  if (neckAngleDeg < errorBelow) {
    status = 'error';
    message = 'Head dropping — keep neck neutral';
  } else if (neckAngleDeg < warnBelow) {
    status = 'warn';
    message = 'Align head with spine';
  }

  return {
    id: 'head-alignment',
    label: 'Neck Alignment',
    status,
    message,
    valueLabel: earVisible ? `${Math.round(neckAngleDeg)}°` : 'Neutral',
    affectedJoints: [
      POSE_LANDMARKS.LEFT_EAR,
      POSE_LANDMARKS.RIGHT_EAR,
      POSE_LANDMARKS.LEFT_SHOULDER,
      POSE_LANDMARKS.RIGHT_SHOULDER,
      POSE_LANDMARKS.LEFT_HIP,
      POSE_LANDMARKS.RIGHT_HIP,
    ],
    ...(source ? { source } : {}),
  };
}

function evaluateHipSymmetryCheck(
  hasCoronalView: boolean,
  hipTiltDeg: number,
  strictness: StrictnessLevel,
  label: string,
  source?: CheckSource
): PostureCheck {
  let warnDeg = 4.5;
  let errorDeg = 7;
  if (strictness === 'lenient') {
    warnDeg += 2.5;
    errorDeg += 2.5;
  } else if (strictness === 'strict') {
    warnDeg -= 1.5;
    errorDeg -= 1.5;
  }

  let status: CheckSeverity = 'ok';
  let message = 'Side view (symmetry best checked from front)';
  let valueLabel = 'Side view';

  if (hasCoronalView) {
    valueLabel = `${hipTiltDeg.toFixed(1)}°`;
    if (hipTiltDeg > errorDeg) {
      status = 'error';
      message = 'Hips uneven — keep pelvis level';
    } else if (hipTiltDeg > warnDeg) {
      status = 'warn';
      message = 'Slight pelvic tilt — stabilize hips';
    } else {
      status = 'ok';
      message = 'Hips level and stable';
    }
  }

  return {
    id: 'hip-symmetry',
    label,
    status,
    message,
    valueLabel,
    affectedJoints: [
      POSE_LANDMARKS.LEFT_SHOULDER,
      POSE_LANDMARKS.RIGHT_SHOULDER,
      POSE_LANDMARKS.LEFT_HIP,
      POSE_LANDMARKS.RIGHT_HIP,
    ],
    ...(source ? { source } : {}),
  };
}

// ---------------------------------------------------------------------------
// Push-up Analyzer
// ---------------------------------------------------------------------------

class PushupAnalyzer {
  private phase: SquatPhase = 'standing';
  private repCount = 0;
  private goodRepCount = 0;
  private lastRepVerdict: 'none' | 'good' | 'needs-fix' = 'none';
  private lastRepIssues: string[] = [];

  private minElbowAngleInRep = 180;
  private repIssues = new Set<string>();
  private prevElbowAngle: number | null = null;
  private reversalFrames = 0;

  reset(): void {
    this.phase = 'standing';
    this.repCount = 0;
    this.goodRepCount = 0;
    this.lastRepVerdict = 'none';
    this.lastRepIssues = [];
    this.minElbowAngleInRep = 180;
    this.repIssues.clear();
    this.prevElbowAngle = null;
    this.reversalFrames = 0;
  }

  getRepSummary() {
    return {
      phase: this.phase,
      repCount: this.repCount,
      goodRepCount: this.goodRepCount,
      lastRepVerdict: this.lastRepVerdict,
      lastRepIssues: [...this.lastRepIssues],
    };
  }

  analyzeFrame(
    sagittalLandmarks: NormalizedLandmark[],
    sagittalView: CameraView,
    coronalLandmarks: NormalizedLandmark[] | null,
    outputView: CameraView,
    visibilityScore: number,
    strictness: StrictnessLevel,
    defaultSource?: CheckSource,
    activeCameras?: { front: boolean; side: boolean }
  ): PostureAnalysis {
    const joints = extractBodySideJoints(sagittalLandmarks, sagittalView);
    const elbowAngleDeg = angleDeg(joints.shoulder, joints.elbow, joints.wrist);
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg = angleFromVerticalDeg(joints.hip, joints.shoulder);
    const torsoLen = Math.max(distance2D(joints.shoulder, joints.hip), 0.08);

    const { bodyLineDeg, severity: bodySeverity, isSag } = evaluateBodyLine(
      joints.shoulder,
      joints.hip,
      joints.ankle,
      strictness
    );

    const hipTiltDeg = coronalLandmarks
      ? computeFrontHipTiltDeg(coronalLandmarks)
      : 0;

    const metrics: PostureMetrics = {
      kneeAngleDeg,
      torsoLeanDeg,
      hipBelowKneeNorm: 0,
      kneeWidthRatio: 1,
      hipTiltDeg,
      visibilityScore,
      elbowAngleDeg,
      bodyLineDeg,
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(elbowAngleDeg, t.depthWarnMax);

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Body Alignment
    let bodyMessage = 'Straight body line';
    if (bodySeverity === 'error') {
      bodyMessage = isSag
        ? 'Hips sagging — brace your core'
        : 'Hips too high — lower into a straight line';
    } else if (bodySeverity === 'warn') {
      bodyMessage = isSag
        ? 'Hips dipping slightly — keep core tight'
        : 'Hips slightly high — flatten your back';
    }

    const bodyCheck: PostureCheck = {
      id: 'body-line',
      label: 'Body Alignment',
      status: bodySeverity,
      message: bodyMessage,
      valueLabel: `${Math.round(bodyLineDeg)}°`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_ANKLE,
        POSE_LANDMARKS.RIGHT_ANKLE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 2. Push-up Depth
    let depthStatus: CheckSeverity = 'ok';
    let depthMessage = 'Ready for next rep';
    let depthValueLabel = `${Math.round(elbowAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(SHALLOW_PUSHUP_ISSUE)) {
        depthStatus = 'error';
        depthMessage = SHALLOW_PUSHUP_ISSUE;
        depthValueLabel = `${Math.round(this.minElbowAngleInRep)}° min`;
      } else {
        depthStatus = 'ok';
        depthMessage = 'Ready for next rep';
      }
    } else if (this.phase === 'descending') {
      if (elbowAngleDeg <= t.depthOkMax) {
        depthStatus = 'ok';
        depthMessage = 'Good chest depth';
      } else {
        depthStatus = 'ok';
        depthMessage = 'Lowering...';
      }
    } else {
      depthValueLabel = `${Math.round(this.minElbowAngleInRep)}°`;
      const isActivelyDescending =
        this.phase === 'bottom' &&
        this.prevElbowAngle !== null &&
        elbowAngleDeg < this.prevElbowAngle - 0.5;

      if (this.minElbowAngleInRep <= t.depthOkMax) {
        depthStatus = 'ok';
        depthMessage = 'Good chest depth';
      } else if (isActivelyDescending) {
        depthStatus = 'ok';
        depthMessage = 'Lowering...';
      } else if (this.minElbowAngleInRep <= t.depthWarnMax) {
        depthStatus = 'warn';
        depthMessage = 'Lower slightly further';
      } else {
        depthStatus = 'error';
        depthMessage = SHALLOW_PUSHUP_ISSUE;
      }
    }

    const depthCheck: PostureCheck = {
      id: 'pushup-depth',
      label: 'Push-up Depth',
      status: depthStatus,
      message: depthMessage,
      valueLabel: depthValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_ELBOW,
        POSE_LANDMARKS.RIGHT_ELBOW,
        POSE_LANDMARKS.LEFT_WRIST,
        POSE_LANDMARKS.RIGHT_WRIST,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 3. Elbow Control
    const elbowCheck = this.evaluateElbowPosition(
      joints.shoulder,
      joints.wrist,
      torsoLen,
      coronalLandmarks,
      outputView,
      strictness,
      coronalSource ?? sagittalSource
    );

    // 4. Neck Alignment
    const headCheck = evaluateHeadAlignment(
      joints.ear,
      joints.shoulder,
      joints.hip,
      strictness,
      sagittalSource
    );

    const checks: PostureCheck[] = [
      bodyCheck,
      depthCheck,
      elbowCheck,
      headCheck,
    ];

    // Track active rep issues
    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'pushup-depth' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    } else if (
      this.repCount > 0 &&
      this.lastRepVerdict === 'needs-fix' &&
      bodyCheck.status === 'error'
    ) {
      // Keep flagging body-line if sagging while paused at top
    }

    const errorCheck = checks.find((c) => c.status === 'error');
    const warnCheck = checks.find((c) => c.status === 'warn');
    const flagged = errorCheck ?? warnCheck;

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Push-up';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready for Push-ups';
          primaryCue =
            'Brace your core in a straight line and lower your chest.';
        }
      } else {
        exerciseLabel = 'Push-up (Between Reps)';
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Focus on form for your next push-up.';
        } else {
          status = 'good';
          headline = 'Good Push-up!';
          primaryCue = 'Clean lockout — lower into your next rep when ready.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline = this.phase === 'bottom' ? 'Good Depth!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Strong bottom position — press straight up.'
          : this.phase === 'ascending'
            ? 'Drive through your palms and keep hips level.'
            : 'Control the descent with a braced core.';
    }

    this.prevElbowAngle = elbowAngleDeg;

    return {
      exercise: 'pushup',
      exerciseLabel,
      phase: this.phase,
      view: outputView,
      status,
      headline,
      primaryCue,
      checks,
      metrics,
      repCount: this.repCount,
      goodRepCount: this.goodRepCount,
      lastRepVerdict: this.lastRepVerdict,
      lastRepIssues: [...this.lastRepIssues],
      ...(activeCameras ? { activeCameras } : {}),
    };
  }

  private getThresholds(strictness: StrictnessLevel) {
    if (strictness === 'lenient') {
      return { depthOkMax: 110, depthWarnMax: 126 };
    }
    if (strictness === 'strict') {
      return { depthOkMax: 92, depthWarnMax: 108 };
    }
    return { depthOkMax: 100, depthWarnMax: 116 };
  }

  private updateStateMachine(
    elbowAngleDeg: number,
    depthWarnMax: number
  ): void {
    if (this.phase === 'standing') {
      if (elbowAngleDeg < 140) {
        this.phase = 'descending';
        this.minElbowAngleInRep = elbowAngleDeg;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.minElbowAngleInRep = Math.min(this.minElbowAngleInRep, elbowAngleDeg);

    if (this.phase === 'descending') {
      if (this.prevElbowAngle !== null) {
        if (elbowAngleDeg - this.prevElbowAngle > 0.8) {
          this.reversalFrames += 1;
        } else if (elbowAngleDeg < this.prevElbowAngle - 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (elbowAngleDeg <= 102) {
        this.phase = 'bottom';
      } else if (elbowAngleDeg < 136 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.minElbowAngleInRep < 136 &&
        elbowAngleDeg - this.minElbowAngleInRep > 4
      ) {
        this.phase = 'ascending';
      }

      if (elbowAngleDeg >= 148 && this.minElbowAngleInRep < 134) {
        this.completeRep(depthWarnMax);
      } else if (elbowAngleDeg >= 148) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (elbowAngleDeg >= 148) {
        if (this.minElbowAngleInRep < 134) {
          this.completeRep(depthWarnMax);
        } else {
          this.phase = 'standing';
        }
      } else if (elbowAngleDeg - this.minElbowAngleInRep > 4) {
        this.phase = 'ascending';
      }
      return;
    }

    // ascending
    if (elbowAngleDeg >= 148) {
      this.completeRep(depthWarnMax);
    } else if (elbowAngleDeg <= 102) {
      this.phase = 'bottom';
    }
  }

  private completeRep(depthWarnMax: number): void {
    this.repCount += 1;

    if (this.minElbowAngleInRep > depthWarnMax) {
      this.repIssues.add(SHALLOW_PUSHUP_ISSUE);
    }

    if (this.repIssues.size === 0) {
      this.goodRepCount += 1;
      this.lastRepVerdict = 'good';
      this.lastRepIssues = [];
    } else {
      this.lastRepVerdict = 'needs-fix';
      this.lastRepIssues = [...this.repIssues];
    }

    this.phase = 'standing';
    this.reversalFrames = 0;
  }

  private evaluateElbowPosition(
    shoulder: NormalizedLandmark,
    wrist: NormalizedLandmark,
    torsoLen: number,
    coronalLandmarks: NormalizedLandmark[] | null,
    outputView: CameraView,
    strictness: StrictnessLevel,
    source?: CheckSource
  ): PostureCheck {
    let status: CheckSeverity = 'ok';
    let message = 'Wrists stacked under shoulders';
    let valueLabel = 'Aligned';

    if (
      coronalLandmarks &&
      (outputView === 'front' || outputView === 'dual')
    ) {
      const lShoulder = coronalLandmarks[POSE_LANDMARKS.LEFT_SHOULDER];
      const rShoulder = coronalLandmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
      const lElbow = coronalLandmarks[POSE_LANDMARKS.LEFT_ELBOW];
      const rElbow = coronalLandmarks[POSE_LANDMARKS.RIGHT_ELBOW];
      const shoulderW = Math.max(Math.abs(lShoulder.x - rShoulder.x), 0.05);
      const flareRatio = Math.abs(lElbow.x - rElbow.x) / shoulderW;

      let warnRatio = 1.45;
      let errorRatio = 1.65;
      if (strictness === 'lenient') {
        warnRatio += 0.12;
        errorRatio += 0.12;
      } else if (strictness === 'strict') {
        warnRatio -= 0.1;
        errorRatio -= 0.1;
      }

      valueLabel = `${Math.round(flareRatio * 100)}%`;
      if (flareRatio > errorRatio) {
        status = 'error';
        message = 'Elbows flaring wide — tuck elbows at ~45°';
      } else if (flareRatio > warnRatio) {
        status = 'warn';
        message = 'Keep elbows slightly tucked';
      } else {
        status = 'ok';
        message = 'Elbows tucked cleanly';
      }
    } else {
      const driftRatio = Math.abs(shoulder.x - wrist.x) / torsoLen;
      let warnDrift = 0.45;
      let errorDrift = 0.65;
      if (strictness === 'lenient') {
        warnDrift += 0.1;
        errorDrift += 0.1;
      } else if (strictness === 'strict') {
        warnDrift -= 0.08;
        errorDrift -= 0.08;
      }

      valueLabel = `${Math.round(driftRatio * 100)}%`;
      if (driftRatio > errorDrift) {
        status = 'error';
        message = 'Hands too far from shoulders — stack wrists underneath';
      } else if (driftRatio > warnDrift) {
        status = 'warn';
        message = 'Align wrists closer under shoulders';
      }
    }

    return {
      id: 'elbow-position',
      label: 'Elbow Control',
      status,
      message,
      valueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_ELBOW,
        POSE_LANDMARKS.RIGHT_ELBOW,
        POSE_LANDMARKS.LEFT_WRIST,
        POSE_LANDMARKS.RIGHT_WRIST,
      ],
      ...(source ? { source } : {}),
    };
  }

  private headlineForCheck(check: PostureCheck): string {
    if (check.id === 'body-line') {
      return check.message.toLowerCase().includes('high')
        ? 'Lower Your Hips'
        : 'Brace Core — Fix Hip Sag';
    }
    if (check.id === 'pushup-depth') {
      return check.status === 'error'
        ? 'Push-up Too Shallow'
        : 'Lower Slightly Deeper';
    }
    if (check.id === 'elbow-position') {
      return 'Adjust Elbow / Hand Position';
    }
    if (check.id === 'head-alignment') {
      return 'Keep Neck Neutral';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Plank Analyzer
// ---------------------------------------------------------------------------

class PlankAnalyzer {
  private holdSeconds = 0;
  private goodHoldSeconds = 0;

  reset(): void {
    this.holdSeconds = 0;
    this.goodHoldSeconds = 0;
  }

  getHoldSummary() {
    return {
      holdSeconds: this.holdSeconds,
      goodHoldSeconds: this.goodHoldSeconds,
    };
  }

  analyzeFrame(
    sagittalLandmarks: NormalizedLandmark[],
    sagittalView: CameraView,
    coronalLandmarks: NormalizedLandmark[] | null,
    outputView: CameraView,
    visibilityScore: number,
    strictness: StrictnessLevel,
    dtSec: number,
    defaultSource?: CheckSource,
    activeCameras?: { front: boolean; side: boolean }
  ): PostureAnalysis {
    const joints = extractBodySideJoints(sagittalLandmarks, sagittalView);
    const elbowAngleDeg = angleDeg(joints.shoulder, joints.elbow, joints.wrist);
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg = angleFromVerticalDeg(joints.hip, joints.shoulder);
    const torsoLen = Math.max(distance2D(joints.shoulder, joints.hip), 0.08);

    const { bodyLineDeg, severity: bodySeverity, isSag } = evaluateBodyLine(
      joints.shoulder,
      joints.hip,
      joints.ankle,
      strictness
    );

    const hasCoronalView =
      coronalLandmarks !== null &&
      (outputView === 'front' || outputView === 'dual');
    const hipTiltDeg = coronalLandmarks
      ? computeFrontHipTiltDeg(coronalLandmarks)
      : 0;

    const metrics: PostureMetrics = {
      kneeAngleDeg,
      torsoLeanDeg,
      hipBelowKneeNorm: 0,
      kneeWidthRatio: 1,
      hipTiltDeg,
      visibilityScore,
      elbowAngleDeg,
      bodyLineDeg,
    };

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Body Line
    let bodyMessage = 'Straight plank alignment';
    if (bodySeverity === 'error') {
      bodyMessage = isSag
        ? 'Hips sagging — squeeze glutes and core'
        : 'Hips piking — drop hips in line with shoulders';
    } else if (bodySeverity === 'warn') {
      bodyMessage = isSag
        ? 'Hips dipping slightly — brace core'
        : 'Hips slightly high — flatten body line';
    }

    const bodyCheck: PostureCheck = {
      id: 'body-line',
      label: 'Body Line',
      status: bodySeverity,
      message: bodyMessage,
      valueLabel: `${Math.round(bodyLineDeg)}°`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_ANKLE,
        POSE_LANDMARKS.RIGHT_ANKLE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 2. Shoulder Stack
    const anchor = elbowAngleDeg < 130 ? joints.elbow : joints.wrist;
    const stackOffsetNorm = Math.abs(joints.shoulder.x - anchor.x) / torsoLen;

    let stackWarn = 0.25;
    let stackError = 0.4;
    if (strictness === 'lenient') {
      stackWarn += 0.08;
      stackError += 0.08;
    } else if (strictness === 'strict') {
      stackWarn -= 0.07;
      stackError -= 0.1;
    }

    let stackStatus: CheckSeverity = 'ok';
    let stackMessage = 'Shoulders stacked over elbows';
    if (stackOffsetNorm > stackError) {
      stackStatus = 'error';
      stackMessage = 'Shoulders not stacked over elbows — shift forward';
    } else if (stackOffsetNorm > stackWarn) {
      stackStatus = 'warn';
      stackMessage = 'Keep shoulders aligned over elbows';
    }

    const stackCheck: PostureCheck = {
      id: 'shoulder-stack',
      label: 'Shoulder Stack',
      status: stackStatus,
      message: stackMessage,
      valueLabel: `${Math.round(stackOffsetNorm * 100)}%`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_ELBOW,
        POSE_LANDMARKS.RIGHT_ELBOW,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 3. Neck Alignment
    const headCheck = evaluateHeadAlignment(
      joints.ear,
      joints.shoulder,
      joints.hip,
      strictness,
      sagittalSource
    );

    // 4. Hip Level
    const symmetryCheck = evaluateHipSymmetryCheck(
      hasCoronalView,
      hipTiltDeg,
      strictness,
      'Hip Level',
      coronalSource
    );

    const checks: PostureCheck[] = [
      bodyCheck,
      stackCheck,
      headCheck,
      symmetryCheck,
    ];

    const errorCheck = checks.find((c) => c.status === 'error');
    const warnCheck = checks.find((c) => c.status === 'warn');
    const flagged = errorCheck ?? warnCheck;

    const status: PostureAnalysis['status'] = flagged ? 'needs-fix' : 'good';
    const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    this.holdSeconds += safeDt;
    if (status === 'good') {
      this.goodHoldSeconds += safeDt;
    }

    const headline = flagged ? this.headlineForCheck(flagged) : 'Solid Plank Hold';
    const primaryCue = flagged
      ? flagged.message
      : 'Hold steady — ribs tucked, glutes and core engaged.';

    return {
      exercise: 'plank',
      exerciseLabel: 'Plank',
      phase: 'holding',
      view: outputView,
      status,
      headline,
      primaryCue,
      checks,
      metrics,
      repCount: 0,
      goodRepCount: 0,
      lastRepVerdict: 'none',
      lastRepIssues: [],
      holdSeconds: this.holdSeconds,
      goodHoldSeconds: this.goodHoldSeconds,
      ...(activeCameras ? { activeCameras } : {}),
    };
  }

  private headlineForCheck(check: PostureCheck): string {
    if (check.id === 'body-line') {
      return check.message.toLowerCase().includes('piking')
        ? 'Lower Your Hips'
        : 'Fix Hip Sag';
    }
    if (check.id === 'shoulder-stack') {
      return 'Stack Shoulders Over Elbows';
    }
    if (check.id === 'head-alignment') {
      return 'Keep Neck Neutral';
    }
    if (check.id === 'hip-symmetry') {
      return 'Level Your Hips';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Lunge Analyzer
// ---------------------------------------------------------------------------

class LungeAnalyzer {
  private phase: SquatPhase = 'standing';
  private repCount = 0;
  private goodRepCount = 0;
  private lastRepVerdict: 'none' | 'good' | 'needs-fix' = 'none';
  private lastRepIssues: string[] = [];

  private minFrontKneeAngleInRep = 180;
  private repIssues = new Set<string>();
  private prevFrontKneeAngle: number | null = null;
  private reversalFrames = 0;

  reset(): void {
    this.phase = 'standing';
    this.repCount = 0;
    this.goodRepCount = 0;
    this.lastRepVerdict = 'none';
    this.lastRepIssues = [];
    this.minFrontKneeAngleInRep = 180;
    this.repIssues.clear();
    this.prevFrontKneeAngle = null;
    this.reversalFrames = 0;
  }

  getRepSummary() {
    return {
      phase: this.phase,
      repCount: this.repCount,
      goodRepCount: this.goodRepCount,
      lastRepVerdict: this.lastRepVerdict,
      lastRepIssues: [...this.lastRepIssues],
    };
  }

  analyzeFrame(
    sagittalLandmarks: NormalizedLandmark[],
    sagittalView: CameraView,
    coronalLandmarks: NormalizedLandmark[] | null,
    outputView: CameraView,
    visibilityScore: number,
    strictness: StrictnessLevel,
    defaultSource?: CheckSource,
    activeCameras?: { front: boolean; side: boolean }
  ): PostureAnalysis {
    const leftHip = sagittalLandmarks[POSE_LANDMARKS.LEFT_HIP];
    const rightHip = sagittalLandmarks[POSE_LANDMARKS.RIGHT_HIP];
    const leftKnee = sagittalLandmarks[POSE_LANDMARKS.LEFT_KNEE];
    const rightKnee = sagittalLandmarks[POSE_LANDMARKS.RIGHT_KNEE];
    const leftAnkle = sagittalLandmarks[POSE_LANDMARKS.LEFT_ANKLE];
    const rightAnkle = sagittalLandmarks[POSE_LANDMARKS.RIGHT_ANKLE];
    const leftFoot = sagittalLandmarks[POSE_LANDMARKS.LEFT_FOOT_INDEX];
    const rightFoot = sagittalLandmarks[POSE_LANDMARKS.RIGHT_FOOT_INDEX];
    const leftHeel = sagittalLandmarks[POSE_LANDMARKS.LEFT_HEEL];
    const rightHeel = sagittalLandmarks[POSE_LANDMARKS.RIGHT_HEEL];
    const leftShoulder = sagittalLandmarks[POSE_LANDMARKS.LEFT_SHOULDER];
    const rightShoulder = sagittalLandmarks[POSE_LANDMARKS.RIGHT_SHOULDER];

    const leftKneeAngle = angleDeg(leftHip, leftKnee, leftAnkle);
    const rightKneeAngle = angleDeg(rightHip, rightKnee, rightAnkle);

    // Determine facing direction & front leg
    let facingSign: 1 | -1 = 1;
    let frontIsLeft: boolean;

    if (sagittalView === 'front') {
      frontIsLeft = leftKneeAngle <= rightKneeAngle;
    } else {
      const refFoot = sagittalView === 'side-left' ? leftFoot : rightFoot;
      const refHeel = sagittalView === 'side-left' ? leftHeel : rightHeel;
      facingSign = refFoot.x >= refHeel.x ? 1 : -1;
      frontIsLeft =
        facingSign === 1
          ? leftAnkle.x >= rightAnkle.x
          : leftAnkle.x <= rightAnkle.x;
    }

    const frontHip = frontIsLeft ? leftHip : rightHip;
    const frontKnee = frontIsLeft ? leftKnee : rightKnee;
    const frontAnkle = frontIsLeft ? leftAnkle : rightAnkle;
    const frontFoot = frontIsLeft ? leftFoot : rightFoot;
    const frontKneeAngle = frontIsLeft ? leftKneeAngle : rightKneeAngle;

    const shoulderMid = midpoint(leftShoulder, rightShoulder);
    const hipMid = midpoint(leftHip, rightHip);
    const torsoLeanDeg =
      sagittalView === 'front'
        ? Math.max(
            angleFromVerticalDeg(hipMid, shoulderMid),
            (Math.atan2(
              Math.abs(shoulderMid.z - hipMid.z),
              Math.max(hipMid.y - shoulderMid.y, 0.01)
            ) *
              180) /
              Math.PI
          )
        : angleFromVerticalDeg(
            sagittalView === 'side-left' ? leftHip : rightHip,
            sagittalView === 'side-left' ? leftShoulder : rightShoulder
          );

    const hipBelowKneeNorm = frontHip.y - frontKnee.y;
    const hasCoronalView =
      coronalLandmarks !== null &&
      (outputView === 'front' || outputView === 'dual');
    const hipTiltDeg = coronalLandmarks
      ? computeFrontHipTiltDeg(coronalLandmarks)
      : 0;

    const metrics: PostureMetrics = {
      kneeAngleDeg: frontKneeAngle,
      torsoLeanDeg,
      hipBelowKneeNorm,
      kneeWidthRatio: 1,
      hipTiltDeg,
      visibilityScore,
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(frontKneeAngle, t.depthWarnMax);

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Torso Upright
    let torsoStatus: CheckSeverity = 'ok';
    let torsoMessage = 'Torso upright and balanced';
    if (torsoLeanDeg > t.torsoErrorDeg) {
      torsoStatus = 'error';
      torsoMessage = 'Leaning too far forward — keep torso upright';
    } else if (torsoLeanDeg > t.torsoWarnDeg) {
      torsoStatus = 'warn';
      torsoMessage = 'Slight forward lean — keep chest tall';
    }

    const torsoCheck: PostureCheck = {
      id: 'torso-lean',
      label: 'Torso Upright',
      status: torsoStatus,
      message: torsoMessage,
      valueLabel: `${Math.round(torsoLeanDeg)}°`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 2. Lunge Depth
    let depthStatus: CheckSeverity = 'ok';
    let depthMessage = 'Ready for next rep';
    let depthValueLabel = `${Math.round(frontKneeAngle)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(SHALLOW_LUNGE_ISSUE)) {
        depthStatus = 'error';
        depthMessage = SHALLOW_LUNGE_ISSUE;
        depthValueLabel = `${Math.round(this.minFrontKneeAngleInRep)}° min`;
      }
    } else if (this.phase === 'descending') {
      if (frontKneeAngle <= t.depthOkMax) {
        depthStatus = 'ok';
        depthMessage = 'Good 90° lunge depth';
      } else {
        depthStatus = 'ok';
        depthMessage = 'Descending...';
      }
    } else {
      depthValueLabel = `${Math.round(this.minFrontKneeAngleInRep)}°`;
      const isActivelyDescending =
        this.phase === 'bottom' &&
        this.prevFrontKneeAngle !== null &&
        frontKneeAngle < this.prevFrontKneeAngle - 0.5;

      if (this.minFrontKneeAngleInRep <= t.depthOkMax) {
        depthStatus = 'ok';
        depthMessage = 'Good 90° lunge depth';
      } else if (isActivelyDescending) {
        depthStatus = 'ok';
        depthMessage = 'Descending...';
      } else if (this.minFrontKneeAngleInRep <= t.depthWarnMax) {
        depthStatus = 'warn';
        depthMessage = 'Drop back knee slightly lower';
      } else {
        depthStatus = 'error';
        depthMessage = SHALLOW_LUNGE_ISSUE;
      }
    }

    const depthCheck: PostureCheck = {
      id: 'lunge-depth',
      label: 'Lunge Depth',
      status: depthStatus,
      message: depthMessage,
      valueLabel: depthValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 3. Front Knee Stability
    const shinLen = Math.max(distance2D(frontKnee, frontAnkle), 0.08);
    const kneePastToeNorm =
      ((frontKnee.x - frontFoot.x) * facingSign) / shinLen;

    let kneeStatus: CheckSeverity = 'ok';
    let kneeMessage = 'Front knee stacked over ankle';
    let kneeValueLabel = `${Math.round(Math.max(0, kneePastToeNorm) * 100)}%`;

    if (sagittalView !== 'front') {
      if (kneePastToeNorm > t.kneeOverToeError) {
        kneeStatus = 'error';
        kneeMessage = 'Front knee shooting past toes — step slightly wider';
      } else if (kneePastToeNorm > t.kneeOverToeWarn) {
        kneeStatus = 'warn';
        kneeMessage = 'Keep front shin more vertical';
      }
    }

    if (
      coronalLandmarks &&
      (outputView === 'front' || outputView === 'dual') &&
      frontKneeAngle < 150
    ) {
      const cKnee =
        coronalLandmarks[
          frontIsLeft ? POSE_LANDMARKS.LEFT_KNEE : POSE_LANDMARKS.RIGHT_KNEE
        ];
      const cAnkle =
        coronalLandmarks[
          frontIsLeft ? POSE_LANDMARKS.LEFT_ANKLE : POSE_LANDMARKS.RIGHT_ANKLE
        ];
      const cHip =
        coronalLandmarks[
          frontIsLeft ? POSE_LANDMARKS.LEFT_HIP : POSE_LANDMARKS.RIGHT_HIP
        ];
      // Medially inward relative to hip-ankle line
      const hipMidX =
        (coronalLandmarks[POSE_LANDMARKS.LEFT_HIP].x +
          coronalLandmarks[POSE_LANDMARKS.RIGHT_HIP].x) /
        2;
      const expectedX = (cHip.x + cAnkle.x) / 2;
      const inwardSign = frontIsLeft ? -1 : 1; // left knee inward is toward center
      const medialShift =
        ((cKnee.x - expectedX) * Math.sign(hipMidX - cAnkle.x || inwardSign)) /
        shinLen;

      if (medialShift > t.kneeCaveError) {
        kneeStatus = 'error';
        kneeMessage = 'Front knee caving inward — press knee out over toes';
        kneeValueLabel = `${Math.round(medialShift * 100)}%`;
      } else if (kneeStatus === 'ok' && medialShift > t.kneeCaveWarn) {
        kneeStatus = 'warn';
        kneeMessage = 'Keep front knee aligned over toes';
        kneeValueLabel = `${Math.round(medialShift * 100)}%`;
      }
    }

    const kneeCheck: PostureCheck = {
      id: 'front-knee-track',
      label: 'Front Knee Stability',
      status: kneeStatus,
      message: kneeMessage,
      valueLabel: kneeValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
        POSE_LANDMARKS.LEFT_ANKLE,
        POSE_LANDMARKS.RIGHT_ANKLE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 4. Pelvis Level
    const symmetryCheck = evaluateHipSymmetryCheck(
      hasCoronalView,
      hipTiltDeg,
      strictness,
      'Pelvis Level',
      coronalSource
    );

    const checks: PostureCheck[] = [
      torsoCheck,
      depthCheck,
      kneeCheck,
      symmetryCheck,
    ];

    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'lunge-depth' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const errorCheck = checks.find((c) => c.status === 'error');
    const warnCheck = checks.find((c) => c.status === 'warn');
    const flagged = errorCheck ?? warnCheck;

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Lunge';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready to Lunge';
          primaryCue =
            'Keep your torso tall and lower your back knee toward the floor.';
        }
      } else {
        exerciseLabel = 'Lunge (Between Reps)';
        if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Keep torso upright on your next lunge.';
        } else if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'good';
          headline = 'Good Lunge!';
          primaryCue = 'Balanced form — lower into your next rep when ready.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline = this.phase === 'bottom' ? 'Good 90° Depth!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Great lunge depth — drive up through your front heel.'
          : this.phase === 'ascending'
            ? 'Drive up strong with torso upright.'
            : 'Control the drop — keep chest upright.';
    }

    this.prevFrontKneeAngle = frontKneeAngle;

    return {
      exercise: 'lunge',
      exerciseLabel,
      phase: this.phase,
      view: outputView,
      status,
      headline,
      primaryCue,
      checks,
      metrics,
      repCount: this.repCount,
      goodRepCount: this.goodRepCount,
      lastRepVerdict: this.lastRepVerdict,
      lastRepIssues: [...this.lastRepIssues],
      ...(activeCameras ? { activeCameras } : {}),
    };
  }

  private getThresholds(strictness: StrictnessLevel) {
    if (strictness === 'lenient') {
      return {
        torsoWarnDeg: 31,
        torsoErrorDeg: 41,
        depthOkMax: 118,
        depthWarnMax: 134,
        kneeOverToeWarn: 0.22,
        kneeOverToeError: 0.36,
        kneeCaveWarn: 0.22,
        kneeCaveError: 0.34,
      };
    }
    if (strictness === 'strict') {
      return {
        torsoWarnDeg: 18,
        torsoErrorDeg: 28,
        depthOkMax: 100,
        depthWarnMax: 116,
        kneeOverToeWarn: 0.1,
        kneeOverToeError: 0.22,
        kneeCaveWarn: 0.12,
        kneeCaveError: 0.22,
      };
    }
    return {
      torsoWarnDeg: 24,
      torsoErrorDeg: 34,
      depthOkMax: 108,
      depthWarnMax: 124,
      kneeOverToeWarn: 0.14,
      kneeOverToeError: 0.28,
      kneeCaveWarn: 0.16,
      kneeCaveError: 0.28,
    };
  }

  private updateStateMachine(
    frontKneeAngle: number,
    depthWarnMax: number
  ): void {
    if (this.phase === 'standing') {
      if (frontKneeAngle < 146) {
        this.phase = 'descending';
        this.minFrontKneeAngleInRep = frontKneeAngle;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.minFrontKneeAngleInRep = Math.min(
      this.minFrontKneeAngleInRep,
      frontKneeAngle
    );

    if (this.phase === 'descending') {
      if (this.prevFrontKneeAngle !== null) {
        if (frontKneeAngle - this.prevFrontKneeAngle > 0.8) {
          this.reversalFrames += 1;
        } else if (frontKneeAngle < this.prevFrontKneeAngle - 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (frontKneeAngle <= 108) {
        this.phase = 'bottom';
      } else if (frontKneeAngle < 140 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.minFrontKneeAngleInRep < 140 &&
        frontKneeAngle - this.minFrontKneeAngleInRep > 4
      ) {
        this.phase = 'ascending';
      }

      if (frontKneeAngle >= 156 && this.minFrontKneeAngleInRep < 140) {
        this.completeRep(depthWarnMax);
      } else if (frontKneeAngle >= 156) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (frontKneeAngle >= 156) {
        if (this.minFrontKneeAngleInRep < 140) {
          this.completeRep(depthWarnMax);
        } else {
          this.phase = 'standing';
        }
      } else if (frontKneeAngle - this.minFrontKneeAngleInRep > 4) {
        this.phase = 'ascending';
      }
      return;
    }

    // ascending
    if (frontKneeAngle >= 156) {
      this.completeRep(depthWarnMax);
    } else if (frontKneeAngle <= 108) {
      this.phase = 'bottom';
    }
  }

  private completeRep(depthWarnMax: number): void {
    this.repCount += 1;

    if (this.minFrontKneeAngleInRep > depthWarnMax) {
      this.repIssues.add(SHALLOW_LUNGE_ISSUE);
    }

    if (this.repIssues.size === 0) {
      this.goodRepCount += 1;
      this.lastRepVerdict = 'good';
      this.lastRepIssues = [];
    } else {
      this.lastRepVerdict = 'needs-fix';
      this.lastRepIssues = [...this.repIssues];
    }

    this.phase = 'standing';
    this.reversalFrames = 0;
  }

  private headlineForCheck(check: PostureCheck): string {
    if (check.id === 'torso-lean') {
      return check.status === 'error'
        ? 'Keep Torso Upright'
        : 'Lift Your Chest';
    }
    if (check.id === 'lunge-depth') {
      return check.status === 'error'
        ? 'Lunge Too Shallow'
        : 'Drop Slightly Lower';
    }
    if (check.id === 'front-knee-track') {
      return 'Stabilize Front Knee';
    }
    if (check.id === 'hip-symmetry') {
      return 'Level Your Pelvis';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Multi-Exercise Posture Analyzer
// ---------------------------------------------------------------------------

export class MultiExercisePostureAnalyzer {
  private readonly squatAnalyzer: SquatPostureAnalyzer;
  private readonly pushupAnalyzer = new PushupAnalyzer();
  private readonly plankAnalyzer = new PlankAnalyzer();
  private readonly lungeAnalyzer = new LungeAnalyzer();

  private readonly smoother: LandmarkSmoother;
  private readonly frontSmoother: LandmarkSmoother;
  private readonly sideSmoother: LandmarkSmoother;

  private strictness: StrictnessLevel;
  private selection: ExerciseSelection;

  private activeExercise: ActiveExercise = 'squat';
  private hasInitializedExercise = false;
  private candidateExercise: ActiveExercise | null = null;
  private candidateFrames = 0;
  private elbowHistory: number[] = [];

  constructor(options: MultiExercisePostureAnalyzerOptions = {}) {
    const alpha = options.smoothingAlpha ?? 0.45;
    this.strictness = options.strictness ?? 'standard';
    this.selection = options.selection ?? 'auto';
    if (this.selection !== 'auto') {
      this.activeExercise = this.selection;
      this.hasInitializedExercise = true;
    }

    this.squatAnalyzer = new SquatPostureAnalyzer({
      smoothingAlpha: alpha,
      strictness: this.strictness,
    });
    this.smoother = new LandmarkSmoother(alpha);
    this.frontSmoother = new LandmarkSmoother(alpha);
    this.sideSmoother = new LandmarkSmoother(alpha);
  }

  setStrictness(level: StrictnessLevel): void {
    this.strictness = level;
    this.squatAnalyzer.setStrictness(level);
  }

  getStrictness(): StrictnessLevel {
    return this.strictness;
  }

  setSelection(selection: ExerciseSelection): void {
    this.selection = selection;
    if (selection !== 'auto') {
      this.activeExercise = selection;
      this.hasInitializedExercise = true;
      this.candidateExercise = null;
      this.candidateFrames = 0;
    } else {
      this.hasInitializedExercise = false;
      this.candidateExercise = null;
      this.candidateFrames = 0;
    }
  }

  getSelection(): ExerciseSelection {
    return this.selection;
  }

  reset(): void {
    this.squatAnalyzer.reset();
    this.pushupAnalyzer.reset();
    this.plankAnalyzer.reset();
    this.lungeAnalyzer.reset();
    this.smoother.reset();
    this.frontSmoother.reset();
    this.sideSmoother.reset();

    this.elbowHistory = [];
    this.candidateExercise = null;
    this.candidateFrames = 0;
    if (this.selection !== 'auto') {
      this.activeExercise = this.selection;
      this.hasInitializedExercise = true;
    } else {
      this.activeExercise = 'squat';
      this.hasInitializedExercise = false;
    }
  }

  analyze(
    landmarks: NormalizedLandmark[] | null,
    dtSec = 1 / 30
  ): PostureAnalysis {
    if (!landmarks || landmarks.length < 33) {
      this.smoother.reset();
      this.elbowHistory = [];
      if (this.selection === 'auto' && !this.hasInitializedExercise) {
        return this.squatAnalyzer.analyze(landmarks);
      }
      if (this.activeExercise === 'squat') {
        return this.squatAnalyzer.analyze(landmarks);
      }
      return this.buildNoPersonResult('front');
    }

    const smoothed = this.smoother.smooth(landmarks);
    const view = detectCameraView(smoothed);
    const framing = checkFraming(smoothed, view);

    if (!framing.ok) {
      if (this.activeExercise === 'squat' && this.selection === 'squat') {
        return this.squatAnalyzer.analyze(landmarks);
      }
      return this.buildAdjustFramingResult(view, framing.visibilityScore);
    }

    const target = this.resolveExercise(smoothed, view);

    if (target === 'squat') {
      return this.squatAnalyzer.analyze(landmarks);
    }
    if (target === 'pushup') {
      return this.pushupAnalyzer.analyzeFrame(
        smoothed,
        view,
        view === 'front' ? smoothed : null,
        view,
        framing.visibilityScore,
        this.strictness
      );
    }
    if (target === 'plank') {
      return this.plankAnalyzer.analyzeFrame(
        smoothed,
        view,
        view === 'front' ? smoothed : null,
        view,
        framing.visibilityScore,
        this.strictness,
        dtSec
      );
    }

    return this.lungeAnalyzer.analyzeFrame(
      smoothed,
      view,
      view === 'front' ? smoothed : null,
      view,
      framing.visibilityScore,
      this.strictness
    );
  }

  analyzeDual(
    frontLandmarks: NormalizedLandmark[] | null,
    sideLandmarks: NormalizedLandmark[] | null,
    dtSec = 1 / 30
  ): PostureAnalysis {
    let smoothedFront: NormalizedLandmark[] | null = null;
    if (frontLandmarks && frontLandmarks.length >= 33) {
      smoothedFront = this.frontSmoother.smooth(frontLandmarks);
    } else {
      this.frontSmoother.reset();
    }

    let smoothedSide: NormalizedLandmark[] | null = null;
    if (sideLandmarks && sideLandmarks.length >= 33) {
      smoothedSide = this.sideSmoother.smooth(sideLandmarks);
    } else {
      this.sideSmoother.reset();
    }

    // Case A — Neither camera has landmarks
    if (!smoothedFront && !smoothedSide) {
      this.elbowHistory = [];
      if (this.activeExercise === 'squat') {
        return this.squatAnalyzer.analyzeDual(frontLandmarks, sideLandmarks);
      }
      return this.buildNoPersonResult('dual', { front: false, side: false });
    }

    const frontFraming = smoothedFront
      ? checkFraming(smoothedFront, 'front')
      : null;
    const sideView = smoothedSide ? resolveSideView(smoothedSide) : null;
    const sideFraming =
      smoothedSide && sideView ? checkFraming(smoothedSide, sideView) : null;

    const frontOk = Boolean(frontFraming?.ok);
    const sideOk = Boolean(sideFraming?.ok);

    // Case B — Neither camera framed
    if (!frontOk && !sideOk) {
      const visibilityScore =
        frontFraming && sideFraming
          ? (frontFraming.visibilityScore + sideFraming.visibilityScore) / 2
          : (frontFraming?.visibilityScore ?? sideFraming?.visibilityScore ?? 0);
      if (this.activeExercise === 'squat' && this.selection === 'squat') {
        return this.squatAnalyzer.analyzeDual(frontLandmarks, sideLandmarks);
      }
      return this.buildAdjustFramingResult('dual', visibilityScore, {
        front: false,
        side: false,
      });
    }

    // Determine active exercise using side landmarks primarily when available
    const orientLandmarks = sideOk && smoothedSide ? smoothedSide : smoothedFront!;
    const orientView = sideOk && sideView ? sideView : 'front';
    const target = this.resolveExercise(orientLandmarks, orientView);

    if (target === 'squat') {
      return this.squatAnalyzer.analyzeDual(frontLandmarks, sideLandmarks);
    }

    // Case C — Only Side framed
    if (!frontOk && sideOk && smoothedSide && sideView && sideFraming) {
      const activeCameras = { front: false, side: true };
      if (target === 'pushup') {
        return this.pushupAnalyzer.analyzeFrame(
          smoothedSide,
          sideView,
          null,
          sideView,
          sideFraming.visibilityScore,
          this.strictness,
          'side',
          activeCameras
        );
      }
      if (target === 'plank') {
        return this.plankAnalyzer.analyzeFrame(
          smoothedSide,
          sideView,
          null,
          sideView,
          sideFraming.visibilityScore,
          this.strictness,
          dtSec,
          'side',
          activeCameras
        );
      }
      return this.lungeAnalyzer.analyzeFrame(
        smoothedSide,
        sideView,
        null,
        sideView,
        sideFraming.visibilityScore,
        this.strictness,
        'side',
        activeCameras
      );
    }

    // Case D — Only Front framed
    if (frontOk && !sideOk && smoothedFront && frontFraming) {
      const activeCameras = { front: true, side: false };
      if (target === 'pushup') {
        return this.pushupAnalyzer.analyzeFrame(
          smoothedFront,
          'front',
          smoothedFront,
          'front',
          frontFraming.visibilityScore,
          this.strictness,
          'front',
          activeCameras
        );
      }
      if (target === 'plank') {
        return this.plankAnalyzer.analyzeFrame(
          smoothedFront,
          'front',
          smoothedFront,
          'front',
          frontFraming.visibilityScore,
          this.strictness,
          dtSec,
          'front',
          activeCameras
        );
      }
      return this.lungeAnalyzer.analyzeFrame(
        smoothedFront,
        'front',
        smoothedFront,
        'front',
        frontFraming.visibilityScore,
        this.strictness,
        'front',
        activeCameras
      );
    }

    // Case E — Both Front and Side framed (Dual-Camera Fusion)
    const visibilityScore =
      (frontFraming!.visibilityScore + sideFraming!.visibilityScore) / 2;
    const activeCameras = { front: true, side: true };

    if (target === 'pushup') {
      return this.pushupAnalyzer.analyzeFrame(
        smoothedSide!,
        sideView!,
        smoothedFront!,
        'dual',
        visibilityScore,
        this.strictness,
        undefined,
        activeCameras
      );
    }
    if (target === 'plank') {
      return this.plankAnalyzer.analyzeFrame(
        smoothedSide!,
        sideView!,
        smoothedFront!,
        'dual',
        visibilityScore,
        this.strictness,
        dtSec,
        undefined,
        activeCameras
      );
    }

    return this.lungeAnalyzer.analyzeFrame(
      smoothedSide!,
      sideView!,
      smoothedFront!,
      'dual',
      visibilityScore,
      this.strictness,
      undefined,
      activeCameras
    );
  }

  private resolveExercise(
    landmarks: NormalizedLandmark[],
    view: CameraView
  ): ActiveExercise {
    if (this.selection !== 'auto') {
      this.activeExercise = this.selection;
      return this.selection;
    }

    const candidate = this.classifyExercise(landmarks, view);

    if (!this.hasInitializedExercise) {
      this.activeExercise = candidate;
      this.hasInitializedExercise = true;
      this.candidateExercise = null;
      this.candidateFrames = 0;
      return this.activeExercise;
    }

    if (candidate === this.activeExercise) {
      this.candidateExercise = null;
      this.candidateFrames = 0;
    } else if (this.candidateExercise === candidate) {
      this.candidateFrames += 1;
      if (this.candidateFrames >= HYSTERESIS_FRAMES) {
        this.activeExercise = candidate;
        this.candidateExercise = null;
        this.candidateFrames = 0;
      }
    } else {
      this.candidateExercise = candidate;
      this.candidateFrames = 1;
    }

    return this.activeExercise;
  }

  private classifyExercise(
    landmarks: NormalizedLandmark[],
    view: CameraView
  ): ActiveExercise {
    const joints = extractBodySideJoints(landmarks, view);
    const torsoAngle = angleFromVerticalDeg(joints.hip, joints.shoulder);
    const bodyAxisAngle = angleFromVerticalDeg(joints.ankle, joints.shoulder);
    const horizontalSpan = Math.abs(joints.shoulder.x - joints.ankle.x);
    const verticalSpan = Math.abs(joints.shoulder.y - joints.ankle.y);

    const isProne =
      (torsoAngle >= 52 || bodyAxisAngle >= 52) &&
      horizontalSpan > verticalSpan * 0.9;

    const elbowAngle = angleDeg(joints.shoulder, joints.elbow, joints.wrist);
    this.elbowHistory.push(elbowAngle);
    if (this.elbowHistory.length > ELBOW_HISTORY_MAX) {
      this.elbowHistory.shift();
    }

    if (isProne) {
      const recent15 = this.elbowHistory.slice(-15);
      const min15 = Math.min(...recent15);
      const max15 = Math.max(...recent15);
      const range15 = max15 - min15;

      const minAll = Math.min(...this.elbowHistory);
      const maxAll = Math.max(...this.elbowHistory);
      const rangeAll = maxAll - minAll;

      const isBendingDownward =
        maxAll > 135 && elbowAngle < maxAll - 10 && elbowAngle < 145;

      if (rangeAll >= 18 || isBendingDownward) {
        return 'pushup';
      }
      if (elbowAngle >= 65 && elbowAngle <= 115 && range15 < 16) {
        return 'plank';
      }
      const straightPlankFrames =
        this.activeExercise === 'pushup' &&
        this.pushupAnalyzer.getRepSummary().repCount > 0
          ? 36
          : 25;
      if (
        this.elbowHistory.length >= straightPlankFrames &&
        rangeAll < 12 &&
        elbowAngle > 125
      ) {
        return 'plank';
      }
      return 'pushup';
    }

    // Upright orientation: Lunge vs Squat
    const leftHip = landmarks[POSE_LANDMARKS.LEFT_HIP];
    const rightHip = landmarks[POSE_LANDMARKS.RIGHT_HIP];
    const leftKnee = landmarks[POSE_LANDMARKS.LEFT_KNEE];
    const rightKnee = landmarks[POSE_LANDMARKS.RIGHT_KNEE];
    const leftAnkle = landmarks[POSE_LANDMARKS.LEFT_ANKLE];
    const rightAnkle = landmarks[POSE_LANDMARKS.RIGHT_ANKLE];

    const leftKneeAngle = angleDeg(leftHip, leftKnee, leftAnkle);
    const rightKneeAngle = angleDeg(rightHip, rightKnee, rightAnkle);
    const asymmetricKnees =
      Math.abs(leftKneeAngle - rightKneeAngle) > 18 &&
      Math.min(leftKneeAngle, rightKneeAngle) < 145;

    if (view === 'side-left' || view === 'side-right') {
      const leftLegLen =
        distance2D(leftHip, leftKnee) + distance2D(leftKnee, leftAnkle);
      const rightLegLen =
        distance2D(rightHip, rightKnee) + distance2D(rightKnee, rightAnkle);
      const legLen = Math.max((leftLegLen + rightLegLen) / 2, 0.15);

      const ankleSepNorm = Math.abs(leftAnkle.x - rightAnkle.x) / legLen;
      const kneeSepX = Math.abs(leftKnee.x - rightKnee.x);

      if (ankleSepNorm > 0.35 || asymmetricKnees || kneeSepX > 0.14) {
        return 'lunge';
      }
    } else if (asymmetricKnees) {
      return 'lunge';
    }

    return 'squat';
  }

  private buildNoPersonResult(
    view: CameraView,
    activeCameras?: { front: boolean; side: boolean }
  ): PostureAnalysis {
    const summary = this.currentCountersSummary();
    return {
      exercise: 'none' as ExerciseType,
      exerciseLabel: 'No Person',
      phase: summary.phase,
      view,
      status: 'no-person',
      headline: 'No Person Detected',
      primaryCue: 'Step into the camera view.',
      checks: [],
      metrics: zeroMetrics(0),
      repCount: summary.repCount,
      goodRepCount: summary.goodRepCount,
      lastRepVerdict: summary.lastRepVerdict,
      lastRepIssues: summary.lastRepIssues,
      ...(summary.holdSeconds !== undefined
        ? {
            holdSeconds: summary.holdSeconds,
            goodHoldSeconds: summary.goodHoldSeconds,
          }
        : {}),
      ...(activeCameras ? { activeCameras } : {}),
    };
  }

  private buildAdjustFramingResult(
    view: CameraView,
    visibilityScore: number,
    activeCameras?: { front: boolean; side: boolean }
  ): PostureAnalysis {
    const summary = this.currentCountersSummary();
    return {
      exercise: 'none' as ExerciseType,
      exerciseLabel: 'Adjust Framing',
      phase: summary.phase,
      view,
      status: 'adjust-framing',
      headline: 'Adjust Framing',
      primaryCue:
        'Step back so your full body (shoulders to ankles) is visible.',
      checks: [],
      metrics: zeroMetrics(visibilityScore),
      repCount: summary.repCount,
      goodRepCount: summary.goodRepCount,
      lastRepVerdict: summary.lastRepVerdict,
      lastRepIssues: summary.lastRepIssues,
      ...(summary.holdSeconds !== undefined
        ? {
            holdSeconds: summary.holdSeconds,
            goodHoldSeconds: summary.goodHoldSeconds,
          }
        : {}),
      ...(activeCameras ? { activeCameras } : {}),
    };
  }

  private currentCountersSummary(): {
    phase: SquatPhase;
    repCount: number;
    goodRepCount: number;
    lastRepVerdict: 'none' | 'good' | 'needs-fix';
    lastRepIssues: string[];
    holdSeconds?: number;
    goodHoldSeconds?: number;
  } {
    if (this.activeExercise === 'pushup') {
      return this.pushupAnalyzer.getRepSummary();
    }
    if (this.activeExercise === 'lunge') {
      return this.lungeAnalyzer.getRepSummary();
    }
    if (this.activeExercise === 'plank') {
      const hold = this.plankAnalyzer.getHoldSummary();
      return {
        phase: 'holding',
        repCount: 0,
        goodRepCount: 0,
        lastRepVerdict: 'none',
        lastRepIssues: [],
        holdSeconds: hold.holdSeconds,
        goodHoldSeconds: hold.goodHoldSeconds,
      };
    }
    return {
      phase: 'standing',
      repCount: 0,
      goodRepCount: 0,
      lastRepVerdict: 'none',
      lastRepIssues: [],
    };
  }
}
