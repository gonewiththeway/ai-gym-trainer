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
  TrackableExercise,
} from './types';

export interface MultiExercisePostureAnalyzerOptions {
  smoothingAlpha?: number;
  strictness?: StrictnessLevel;
  selection?: ExerciseSelection;
}

type ActiveExercise = TrackableExercise;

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

const HYSTERESIS_FRAMES = 4;
const FEATURE_WINDOW_MAX = 24;
const REP_GRACE_SEC = 1.5;

const SHALLOW_PUSHUP_ISSUE = 'Too shallow — lower chest toward floor';
const SHALLOW_LUNGE_ISSUE =
  'Lunge too shallow — lower back knee toward floor';
const SHALLOW_RDL_ISSUE = 'Hinge deeper — push hips further back';
const LOW_BRIDGE_ISSUE = 'Drive hips higher — squeeze glutes at top';
const SHALLOW_ROW_ISSUE = 'Pull elbows higher past your ribs';
const INCOMPLETE_PRESS_ISSUE = 'Press all the way up to full lockout';
const LOW_RAISE_ISSUE = 'Raise arms to shoulder height';
const SHALLOW_CURL_ISSUE = 'Curl higher toward shoulders';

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
    errorBelow -= 13;
    warnBelow -= 13;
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
    errorBelow -= 14;
    warnBelow -= 14;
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
  let warnDeg = 10.5;
  let errorDeg = 15.0;
  if (strictness === 'lenient') {
    warnDeg = 16.0;
    errorDeg = 22.0;
  } else if (strictness === 'strict') {
    warnDeg = 7.5;
    errorDeg = 11.0;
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
      return { depthOkMax: 116, depthWarnMax: 132 };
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
        warnRatio += 0.2;
        errorRatio += 0.2;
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
        warnDrift += 0.18;
        errorDrift += 0.18;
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
      stackWarn += 0.14;
      stackError += 0.14;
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
        torsoWarnDeg: 36,
        torsoErrorDeg: 48,
        depthOkMax: 122,
        depthWarnMax: 138,
        kneeOverToeWarn: 0.26,
        kneeOverToeError: 0.42,
        kneeCaveWarn: 0.25,
        kneeCaveError: 0.38,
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
// Shared Helpers for Upper/Full-Body Analyzers
// ---------------------------------------------------------------------------

function computeBilateralArmMetrics(
  landmarks: NormalizedLandmark[],
  view: CameraView
): {
  elbowAngleDeg: number;
  shoulderAngleDeg: number;
  wristAboveShoulder: boolean;
  upperArmSwingDeg: number;
} {
  if (view === 'front') {
    const lS = landmarks[POSE_LANDMARKS.LEFT_SHOULDER];
    const rS = landmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
    const lE = landmarks[POSE_LANDMARKS.LEFT_ELBOW];
    const rE = landmarks[POSE_LANDMARKS.RIGHT_ELBOW];
    const lW = landmarks[POSE_LANDMARKS.LEFT_WRIST];
    const rW = landmarks[POSE_LANDMARKS.RIGHT_WRIST];
    const lH = landmarks[POSE_LANDMARKS.LEFT_HIP];
    const rH = landmarks[POSE_LANDMARKS.RIGHT_HIP];

    const elbowAngleDeg = (angleDeg(lS, lE, lW) + angleDeg(rS, rE, rW)) / 2;
    const shoulderAngleDeg = (angleDeg(lH, lS, lW) + angleDeg(rH, rS, rW)) / 2;
    const wristAboveShoulder = lW.y < lS.y - 0.02 && rW.y < rS.y - 0.02;

    const lSwing =
      (Math.atan2(Math.max(0, lS.z - lE.z), Math.max(0.05, lE.y - lS.y)) *
        180) /
      Math.PI;
    const rSwing =
      (Math.atan2(Math.max(0, rS.z - rE.z), Math.max(0.05, rE.y - rS.y)) *
        180) /
      Math.PI;
    return {
      elbowAngleDeg,
      shoulderAngleDeg,
      wristAboveShoulder,
      upperArmSwingDeg: (lSwing + rSwing) / 2,
    };
  }

  const joints = extractBodySideJoints(landmarks, view);
  return {
    elbowAngleDeg: angleDeg(joints.shoulder, joints.elbow, joints.wrist),
    shoulderAngleDeg: angleDeg(joints.hip, joints.shoulder, joints.wrist),
    wristAboveShoulder: joints.wrist.y < joints.shoulder.y - 0.02,
    upperArmSwingDeg: angleFromVerticalDeg(joints.elbow, joints.shoulder),
  };
}

function evaluateBackFlatnessCheck(
  ear: NormalizedLandmark,
  shoulder: NormalizedLandmark,
  hip: NormalizedLandmark,
  okMinDeg: number,
  warnMinDeg: number,
  strictness: StrictnessLevel,
  source?: CheckSource
): PostureCheck {
  const earVisible = getVisibility(ear) >= 0.35 && isInFrame(ear);
  const spineAngleDeg = earVisible ? angleDeg(ear, shoulder, hip) : 170;

  let adjOk = okMinDeg;
  let adjWarn = warnMinDeg;
  if (strictness === 'lenient') {
    adjOk -= 14;
    adjWarn -= 14;
  } else if (strictness === 'strict') {
    adjOk += 6;
    adjWarn += 6;
  }

  let status: CheckSeverity = 'ok';
  let message = 'Neutral flat back';
  if (spineAngleDeg < adjWarn) {
    status = 'error';
    message = 'Back rounding — brace core and keep chest proud';
  } else if (spineAngleDeg < adjOk) {
    status = 'warn';
    message = 'Keep chest proud — avoid upper-back rounding';
  }

  return {
    id: 'back-flatness',
    label: 'Back Alignment',
    status,
    message,
    valueLabel: earVisible ? `${Math.round(spineAngleDeg)}°` : 'Neutral',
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

function evaluateArmSymmetryCheck(
  coronalLandmarks: NormalizedLandmark[] | null,
  hasCoronalView: boolean,
  strictness: StrictnessLevel,
  label: string,
  source?: CheckSource
): PostureCheck {
  let warnDeg = 7;
  let errorDeg = 12;
  if (strictness === 'lenient') {
    warnDeg += 6;
    errorDeg += 7;
  } else if (strictness === 'strict') {
    warnDeg -= 2;
    errorDeg -= 2;
  }

  let status: CheckSeverity = 'ok';
  let message = 'Side view (arm symmetry best checked from front)';
  let valueLabel = 'Side view';

  if (hasCoronalView && coronalLandmarks) {
    const lW = coronalLandmarks[POSE_LANDMARKS.LEFT_WRIST];
    const rW = coronalLandmarks[POSE_LANDMARKS.RIGHT_WRIST];
    const lE = coronalLandmarks[POSE_LANDMARKS.LEFT_ELBOW];
    const rE = coronalLandmarks[POSE_LANDMARKS.RIGHT_ELBOW];
    const tiltDeg = Math.max(
      horizontalTiltDeg(lW, rW),
      horizontalTiltDeg(lE, rE) * 0.9
    );
    valueLabel = `${tiltDeg.toFixed(1)}°`;
    if (tiltDeg > errorDeg) {
      status = 'error';
      message = 'Arms uneven — move both sides together';
    } else if (tiltDeg > warnDeg) {
      status = 'warn';
      message = 'Keep both arms level';
    } else {
      status = 'ok';
      message = 'Even left/right arm control';
    }
  }

  return {
    id: 'arm-symmetry',
    label,
    status,
    message,
    valueLabel,
    affectedJoints: [
      POSE_LANDMARKS.LEFT_ELBOW,
      POSE_LANDMARKS.RIGHT_ELBOW,
      POSE_LANDMARKS.LEFT_WRIST,
      POSE_LANDMARKS.RIGHT_WRIST,
    ],
    ...(source ? { source } : {}),
  };
}

// ---------------------------------------------------------------------------
// Romanian Deadlift (RDL) Analyzer
// ---------------------------------------------------------------------------

class RdlAnalyzer {
  private phase: SquatPhase = 'standing';
  private repCount = 0;
  private goodRepCount = 0;
  private lastRepVerdict: 'none' | 'good' | 'needs-fix' = 'none';
  private lastRepIssues: string[] = [];

  private minHipAngleInRep = 180;
  private repIssues = new Set<string>();
  private prevHipAngle: number | null = null;
  private reversalFrames = 0;

  reset(): void {
    this.phase = 'standing';
    this.repCount = 0;
    this.goodRepCount = 0;
    this.lastRepVerdict = 'none';
    this.lastRepIssues = [];
    this.minHipAngleInRep = 180;
    this.repIssues.clear();
    this.prevHipAngle = null;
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
    const hipAngleDeg = angleDeg(joints.shoulder, joints.hip, joints.knee);
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg = angleFromVerticalDeg(joints.hip, joints.shoulder);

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
      hipAngleDeg,
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(hipAngleDeg, t.depthWarnMax);

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Hip Hinge Depth
    let depthStatus: CheckSeverity = 'ok';
    let depthMessage = 'Ready for next rep';
    let depthValueLabel = `${Math.round(hipAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(SHALLOW_RDL_ISSUE)) {
        depthStatus = 'error';
        depthMessage = SHALLOW_RDL_ISSUE;
        depthValueLabel = `${Math.round(this.minHipAngleInRep)}° min`;
      }
    } else if (this.phase === 'descending') {
      depthMessage =
        hipAngleDeg <= t.depthOkMax ? 'Good hip hinge depth' : 'Hinging...';
    } else {
      depthValueLabel = `${Math.round(this.minHipAngleInRep)}°`;
      const isActivelyHinging =
        this.phase === 'bottom' &&
        this.prevHipAngle !== null &&
        hipAngleDeg < this.prevHipAngle - 0.5;

      if (this.minHipAngleInRep <= t.depthOkMax) {
        depthStatus = 'ok';
        depthMessage = 'Good hip hinge depth';
      } else if (isActivelyHinging) {
        depthStatus = 'ok';
        depthMessage = 'Hinging...';
      } else if (this.minHipAngleInRep <= t.depthWarnMax) {
        depthStatus = 'warn';
        depthMessage = 'Hinge slightly deeper';
      } else {
        depthStatus = 'error';
        depthMessage = SHALLOW_RDL_ISSUE;
      }
    }

    const hingeCheck: PostureCheck = {
      id: 'hinge-depth',
      label: 'Hip Hinge Depth',
      status: depthStatus,
      message: depthMessage,
      valueLabel: depthValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 2. Back Alignment
    const backCheck = evaluateBackFlatnessCheck(
      joints.ear,
      joints.shoulder,
      joints.hip,
      156,
      144,
      strictness,
      sagittalSource
    );

    // 3. Soft Knee Lock
    let kneeStatus: CheckSeverity = 'ok';
    let kneeMessage = 'Soft knee bend maintained';
    if (kneeAngleDeg < t.kneeErrorBelow) {
      kneeStatus = 'error';
      kneeMessage = 'Too much knee bend — hinge at hips, not a squat';
    } else if (kneeAngleDeg < t.kneeWarnBelow) {
      kneeStatus = 'warn';
      kneeMessage = 'Keep knees softer — less knee bend';
    }

    const kneeCheck: PostureCheck = {
      id: 'knee-alignment',
      label: 'Soft Knee Lock',
      status: kneeStatus,
      message: kneeMessage,
      valueLabel: `${Math.round(kneeAngleDeg)}°`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
        POSE_LANDMARKS.LEFT_ANKLE,
        POSE_LANDMARKS.RIGHT_ANKLE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 4. Hip Level
    const symmetryCheck = evaluateHipSymmetryCheck(
      hasCoronalView,
      hipTiltDeg,
      strictness,
      'Hip Level',
      coronalSource
    );

    const checks: PostureCheck[] = [
      hingeCheck,
      backCheck,
      kneeCheck,
      symmetryCheck,
    ];

    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'hinge-depth' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const flagged =
      checks.find((c) => c.status === 'error') ??
      checks.find((c) => c.status === 'warn');

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Romanian Deadlift (RDL)';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready for RDL';
          primaryCue = 'Soft knees, chest proud — push hips back to hinge.';
        }
      } else {
        exerciseLabel = 'Romanian Deadlift (RDL) (Between Reps)';
        if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Keep your back flat on the next RDL.';
        } else if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'good';
          headline = 'Good RDL!';
          primaryCue = 'Clean hip hinge — push hips back for your next rep.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline = this.phase === 'bottom' ? 'Good Hinge Depth!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Strong hamstring stretch — drive hips forward to stand.'
          : this.phase === 'ascending'
            ? 'Squeeze glutes as you stand tall.'
            : 'Shave the thighs with dumbbells and keep back flat.';
    }

    this.prevHipAngle = hipAngleDeg;

    return {
      exercise: 'rdl',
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
        depthOkMax: 128,
        depthWarnMax: 142,
        kneeWarnBelow: 132,
        kneeErrorBelow: 118,
      };
    }
    if (strictness === 'strict') {
      return {
        depthOkMax: 108,
        depthWarnMax: 124,
        kneeWarnBelow: 150,
        kneeErrorBelow: 138,
      };
    }
    return {
      depthOkMax: 115,
      depthWarnMax: 132,
      kneeWarnBelow: 145,
      kneeErrorBelow: 132,
    };
  }

  private updateStateMachine(hipAngleDeg: number, depthWarnMax: number): void {
    if (this.phase === 'standing') {
      if (hipAngleDeg < 148) {
        this.phase = 'descending';
        this.minHipAngleInRep = hipAngleDeg;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.minHipAngleInRep = Math.min(this.minHipAngleInRep, hipAngleDeg);

    if (this.phase === 'descending') {
      if (this.prevHipAngle !== null) {
        if (hipAngleDeg - this.prevHipAngle > 0.8) {
          this.reversalFrames += 1;
        } else if (hipAngleDeg < this.prevHipAngle - 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (hipAngleDeg <= 112) {
        this.phase = 'bottom';
      } else if (hipAngleDeg < 144 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.minHipAngleInRep < 144 &&
        hipAngleDeg - this.minHipAngleInRep > 4
      ) {
        this.phase = 'ascending';
      }

      if (hipAngleDeg >= 158 && this.minHipAngleInRep < 144) {
        this.completeRep(depthWarnMax);
      } else if (hipAngleDeg >= 158) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (hipAngleDeg >= 158) {
        if (this.minHipAngleInRep < 144) {
          this.completeRep(depthWarnMax);
        } else {
          this.phase = 'standing';
        }
      } else if (hipAngleDeg - this.minHipAngleInRep > 4) {
        this.phase = 'ascending';
      }
      return;
    }

    // ascending
    if (hipAngleDeg >= 158) {
      this.completeRep(depthWarnMax);
    } else if (hipAngleDeg <= 112) {
      this.phase = 'bottom';
    }
  }

  private completeRep(depthWarnMax: number): void {
    this.repCount += 1;
    if (this.minHipAngleInRep > depthWarnMax) {
      this.repIssues.add(SHALLOW_RDL_ISSUE);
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
    if (check.id === 'back-flatness') {
      return 'Keep Back Flat';
    }
    if (check.id === 'hinge-depth') {
      return 'Hinge Deeper at Hips';
    }
    if (check.id === 'knee-alignment') {
      return 'Reduce Knee Bend';
    }
    if (check.id === 'hip-symmetry') {
      return 'Level Your Hips';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Glute Bridge Analyzer
// ---------------------------------------------------------------------------

class GluteBridgeAnalyzer {
  private phase: SquatPhase = 'standing';
  private repCount = 0;
  private goodRepCount = 0;
  private lastRepVerdict: 'none' | 'good' | 'needs-fix' = 'none';
  private lastRepIssues: string[] = [];

  private maxHipAngleInRep = 0;
  private repIssues = new Set<string>();
  private prevHipAngle: number | null = null;
  private reversalFrames = 0;

  reset(): void {
    this.phase = 'standing';
    this.repCount = 0;
    this.goodRepCount = 0;
    this.lastRepVerdict = 'none';
    this.lastRepIssues = [];
    this.maxHipAngleInRep = 0;
    this.repIssues.clear();
    this.prevHipAngle = null;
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
    const hipAngleDeg = angleDeg(joints.shoulder, joints.hip, joints.knee);
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg = angleFromVerticalDeg(joints.hip, joints.shoulder);

    const dxLine = joints.knee.x - joints.shoulder.x;
    let hipAboveLine = 0;
    if (Math.abs(dxLine) > 0.05) {
      const tLine = clamp((joints.hip.x - joints.shoulder.x) / dxLine, 0, 1);
      const lineY = lerp(joints.shoulder.y, joints.knee.y, tLine);
      hipAboveLine = lineY - joints.hip.y;
    }

    const hasCoronalView =
      coronalLandmarks !== null &&
      (outputView === 'front' || outputView === 'dual');
    const hipTiltDeg = coronalLandmarks
      ? computeFrontHipTiltDeg(coronalLandmarks)
      : 0;

    let kneeWidthRatio = 1;
    if (hasCoronalView && coronalLandmarks) {
      const lK = coronalLandmarks[POSE_LANDMARKS.LEFT_KNEE];
      const rK = coronalLandmarks[POSE_LANDMARKS.RIGHT_KNEE];
      const lA = coronalLandmarks[POSE_LANDMARKS.LEFT_ANKLE];
      const rA = coronalLandmarks[POSE_LANDMARKS.RIGHT_ANKLE];
      kneeWidthRatio =
        Math.abs(lK.x - rK.x) / Math.max(Math.abs(lA.x - rA.x), 0.05);
    }

    const metrics: PostureMetrics = {
      kneeAngleDeg,
      torsoLeanDeg,
      hipBelowKneeNorm: 0,
      kneeWidthRatio,
      hipTiltDeg,
      visibilityScore,
      hipAngleDeg,
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(hipAngleDeg, t.extWarnMin);

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Hip Lockout
    let extStatus: CheckSeverity = 'ok';
    let extMessage = 'Ready for next rep';
    let extValueLabel = `${Math.round(hipAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(LOW_BRIDGE_ISSUE)) {
        extStatus = 'error';
        extMessage = LOW_BRIDGE_ISSUE;
        extValueLabel = `${Math.round(this.maxHipAngleInRep)}° peak`;
      }
    } else if (this.phase === 'ascending') {
      extMessage =
        hipAngleDeg >= t.extOkMin ? 'Full hip extension' : 'Driving hips up...';
    } else {
      extValueLabel = `${Math.round(this.maxHipAngleInRep)}°`;
      const isActivelyLifting =
        this.phase === 'bottom' &&
        this.prevHipAngle !== null &&
        hipAngleDeg > this.prevHipAngle + 0.5;

      if (this.maxHipAngleInRep >= t.extOkMin) {
        extStatus = 'ok';
        extMessage = 'Full hip extension';
      } else if (isActivelyLifting) {
        extStatus = 'ok';
        extMessage = 'Driving hips up...';
      } else if (this.maxHipAngleInRep >= t.extWarnMin) {
        extStatus = 'warn';
        extMessage = 'Drive hips slightly higher';
      } else {
        extStatus = 'error';
        extMessage = LOW_BRIDGE_ISSUE;
      }
    }

    const extCheck: PostureCheck = {
      id: 'hip-extension',
      label: 'Hip Lockout',
      status: extStatus,
      message: extMessage,
      valueLabel: extValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 2. Avoid Over-Arching
    let archStatus: CheckSeverity = 'ok';
    let archMessage = 'Clean shoulder-knee bridge line';
    if (hipAboveLine > t.archErrorAbove) {
      archStatus = 'error';
      archMessage = "Don't over-arch lower back";
    } else if (hipAboveLine > t.archWarnAbove) {
      archStatus = 'warn';
      archMessage = 'Keep ribs tucked — avoid flaring lower back';
    }

    const archCheck: PostureCheck = {
      id: 'body-line',
      label: 'Avoid Over-Arching',
      status: archStatus,
      message: archMessage,
      valueLabel:
        hipAboveLine > 0.01
          ? `+${Math.round(hipAboveLine * 100)}%`
          : 'Neutral',
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 3. Knee Stability
    let kneeStatus: CheckSeverity = 'ok';
    let kneeMessage = 'Side view (knee tracking best from front)';
    let kneeValueLabel = 'Side view';
    if (hasCoronalView) {
      kneeValueLabel = `${Math.round(kneeWidthRatio * 100)}%`;
      if (kneeWidthRatio < t.kneeErrorRatio) {
        kneeStatus = 'error';
        kneeMessage = 'Knees caving inward — press knees out';
      } else if (kneeWidthRatio < t.kneeWarnRatio) {
        kneeStatus = 'warn';
        kneeMessage = 'Keep knees aligned over ankles';
      } else {
        kneeMessage = 'Knees tracking steadily';
      }
    }

    const kneeCheck: PostureCheck = {
      id: 'knee-alignment',
      label: 'Knee Stability',
      status: kneeStatus,
      message: kneeMessage,
      valueLabel: kneeValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
        POSE_LANDMARKS.LEFT_ANKLE,
        POSE_LANDMARKS.RIGHT_ANKLE,
      ],
      ...(coronalSource ? { source: coronalSource } : {}),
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
      extCheck,
      archCheck,
      kneeCheck,
      symmetryCheck,
    ];

    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'hip-extension' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const flagged =
      checks.find((c) => c.status === 'error') ??
      checks.find((c) => c.status === 'warn');

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Glute Bridge';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready for Glute Bridge';
          primaryCue = 'Drive through your heels to lift hips to full lockout.';
        }
      } else {
        exerciseLabel = 'Glute Bridge (Between Reps)';
        if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Drive hips higher on your next bridge.';
        } else if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'good';
          headline = 'Good Glute Bridge!';
          primaryCue = 'Full lockout — lift into your next rep when ready.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline = this.phase === 'bottom' ? 'Full Hip Lockout!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Strong squeeze — lower hips with control.'
          : this.phase === 'ascending'
            ? 'Drive through heels and squeeze glutes.'
            : 'Control the descent back to the floor.';
    }

    this.prevHipAngle = hipAngleDeg;

    return {
      exercise: 'glute-bridge',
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
        extOkMin: 154,
        extWarnMin: 142,
        archWarnAbove: 0.065,
        archErrorAbove: 0.09,
        kneeWarnRatio: 0.68,
        kneeErrorRatio: 0.56,
      };
    }
    if (strictness === 'strict') {
      return {
        extOkMin: 172,
        extWarnMin: 162,
        archWarnAbove: 0.032,
        archErrorAbove: 0.048,
        kneeWarnRatio: 0.85,
        kneeErrorRatio: 0.75,
      };
    }
    return {
      extOkMin: 166,
      extWarnMin: 154,
      archWarnAbove: 0.042,
      archErrorAbove: 0.06,
      kneeWarnRatio: 0.78,
      kneeErrorRatio: 0.68,
    };
  }

  private updateStateMachine(hipAngleDeg: number, extWarnMin: number): void {
    if (this.phase === 'standing') {
      if (hipAngleDeg > 146) {
        this.phase = 'ascending';
        this.maxHipAngleInRep = hipAngleDeg;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.maxHipAngleInRep = Math.max(this.maxHipAngleInRep, hipAngleDeg);

    if (this.phase === 'ascending') {
      if (this.prevHipAngle !== null) {
        if (this.prevHipAngle - hipAngleDeg > 0.8) {
          this.reversalFrames += 1;
        } else if (hipAngleDeg > this.prevHipAngle + 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (hipAngleDeg >= 164) {
        this.phase = 'bottom';
      } else if (hipAngleDeg > 148 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.maxHipAngleInRep > 148 &&
        this.maxHipAngleInRep - hipAngleDeg > 4
      ) {
        this.phase = 'descending';
      }

      if (hipAngleDeg <= 140 && this.maxHipAngleInRep > 148) {
        this.completeRep(extWarnMin);
      } else if (hipAngleDeg <= 140) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (hipAngleDeg <= 140) {
        if (this.maxHipAngleInRep > 148) {
          this.completeRep(extWarnMin);
        } else {
          this.phase = 'standing';
        }
      } else if (this.maxHipAngleInRep - hipAngleDeg > 4) {
        this.phase = 'descending';
      }
      return;
    }

    // descending
    if (hipAngleDeg <= 140) {
      this.completeRep(extWarnMin);
    } else if (hipAngleDeg >= 164) {
      this.phase = 'bottom';
    }
  }

  private completeRep(extWarnMin: number): void {
    this.repCount += 1;
    if (this.maxHipAngleInRep < extWarnMin) {
      this.repIssues.add(LOW_BRIDGE_ISSUE);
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
    if (check.id === 'hip-extension') {
      return 'Drive Hips Higher';
    }
    if (check.id === 'body-line') {
      return 'Avoid Lower-Back Over-Arch';
    }
    if (check.id === 'knee-alignment') {
      return 'Keep Knees Aligned';
    }
    if (check.id === 'hip-symmetry') {
      return 'Level Your Pelvis';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Bent-Over Dumbbell Row Analyzer
// ---------------------------------------------------------------------------

class BentOverRowAnalyzer {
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
    const armMetrics = computeBilateralArmMetrics(
      sagittalLandmarks,
      sagittalView
    );
    const elbowAngleDeg = armMetrics.elbowAngleDeg;
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg = angleFromVerticalDeg(joints.hip, joints.shoulder);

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
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(elbowAngleDeg, t.pullWarnMax);

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Hinge Position
    let torsoStatus: CheckSeverity = 'ok';
    let torsoMessage = 'Solid bent-over hinge';
    if (torsoLeanDeg < t.uprightErrorDeg) {
      torsoStatus = 'error';
      torsoMessage = 'Hinge further forward — torso too upright';
    } else if (torsoLeanDeg < t.uprightWarnDeg) {
      torsoStatus = 'warn';
      torsoMessage = 'Hinge slightly further forward';
    } else if (torsoLeanDeg > t.horizWarnDeg) {
      torsoStatus = 'warn';
      torsoMessage = 'Torso very horizontal — brace lower back';
    } else if (torsoLeanDeg > t.horizSoftWarnDeg) {
      torsoStatus = 'warn';
      torsoMessage = 'Keep chest proud — brace lower back';
    }

    const torsoCheck: PostureCheck = {
      id: 'torso-lean',
      label: 'Hinge Position',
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

    // 2. Pull Range
    let pullStatus: CheckSeverity = 'ok';
    let pullMessage = 'Ready for next rep';
    let pullValueLabel = `${Math.round(elbowAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(SHALLOW_ROW_ISSUE)) {
        pullStatus = 'error';
        pullMessage = SHALLOW_ROW_ISSUE;
        pullValueLabel = `${Math.round(this.minElbowAngleInRep)}° min`;
      }
    } else if (this.phase === 'ascending') {
      pullMessage =
        elbowAngleDeg <= t.pullOkMax ? 'Full elbow pull' : 'Pulling...';
    } else {
      pullValueLabel = `${Math.round(this.minElbowAngleInRep)}°`;
      const isActivelyPulling =
        this.phase === 'bottom' &&
        this.prevElbowAngle !== null &&
        elbowAngleDeg < this.prevElbowAngle - 0.5;

      if (this.minElbowAngleInRep <= t.pullOkMax) {
        pullStatus = 'ok';
        pullMessage = 'Full elbow pull';
      } else if (isActivelyPulling) {
        pullStatus = 'ok';
        pullMessage = 'Pulling...';
      } else if (this.minElbowAngleInRep <= t.pullWarnMax) {
        pullStatus = 'warn';
        pullMessage = 'Pull elbows slightly higher';
      } else {
        pullStatus = 'error';
        pullMessage = SHALLOW_ROW_ISSUE;
      }
    }

    const pullCheck: PostureCheck = {
      id: 'row-pull',
      label: 'Pull Range',
      status: pullStatus,
      message: pullMessage,
      valueLabel: pullValueLabel,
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

    // 3. Back Alignment
    const backCheck = evaluateBackFlatnessCheck(
      joints.ear,
      joints.shoulder,
      joints.hip,
      152,
      140,
      strictness,
      sagittalSource
    );

    // 4. Pull Symmetry
    const symmetryCheck = evaluateArmSymmetryCheck(
      coronalLandmarks,
      hasCoronalView,
      strictness,
      'Pull Symmetry',
      coronalSource
    );

    const checks: PostureCheck[] = [
      torsoCheck,
      pullCheck,
      backCheck,
      symmetryCheck,
    ];

    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'row-pull' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const flagged =
      checks.find((c) => c.status === 'error') ??
      checks.find((c) => c.status === 'warn');

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Bent-Over Row';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready for Bent-Over Row';
          primaryCue = 'Hold 45° hinge and pull elbows back past your ribs.';
        }
      } else {
        exerciseLabel = 'Bent-Over Row (Between Reps)';
        if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Hold your hinge steady on the next rep.';
        } else if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'good';
          headline = 'Good Row!';
          primaryCue = 'Strong pull — extend arms and row again when ready.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline = this.phase === 'bottom' ? 'Strong Squeeze!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Elbows past ribs — lower weights under control.'
          : this.phase === 'ascending'
            ? 'Drive elbows back toward your hips.'
            : 'Lower smoothly without rounding your back.';
    }

    this.prevElbowAngle = elbowAngleDeg;

    return {
      exercise: 'bent-over-row',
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
        uprightErrorDeg: 14,
        uprightWarnDeg: 21,
        horizSoftWarnDeg: 76,
        horizWarnDeg: 84,
        pullOkMax: 112,
        pullWarnMax: 128,
      };
    }
    if (strictness === 'strict') {
      return {
        uprightErrorDeg: 28,
        uprightWarnDeg: 34,
        horizSoftWarnDeg: 64,
        horizWarnDeg: 70,
        pullOkMax: 90,
        pullWarnMax: 106,
      };
    }
    return {
      uprightErrorDeg: 24,
      uprightWarnDeg: 30,
      horizSoftWarnDeg: 68,
      horizWarnDeg: 74,
      pullOkMax: 98,
      pullWarnMax: 115,
    };
  }

  private updateStateMachine(
    elbowAngleDeg: number,
    pullWarnMax: number
  ): void {
    if (this.phase === 'standing') {
      if (elbowAngleDeg < 134) {
        this.phase = 'ascending';
        this.minElbowAngleInRep = elbowAngleDeg;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.minElbowAngleInRep = Math.min(this.minElbowAngleInRep, elbowAngleDeg);

    if (this.phase === 'ascending') {
      if (this.prevElbowAngle !== null) {
        if (elbowAngleDeg - this.prevElbowAngle > 0.8) {
          this.reversalFrames += 1;
        } else if (elbowAngleDeg < this.prevElbowAngle - 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (elbowAngleDeg <= 98) {
        this.phase = 'bottom';
      } else if (elbowAngleDeg < 130 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.minElbowAngleInRep < 130 &&
        elbowAngleDeg - this.minElbowAngleInRep > 4
      ) {
        this.phase = 'descending';
      }

      if (elbowAngleDeg >= 142 && this.minElbowAngleInRep < 130) {
        this.completeRep(pullWarnMax);
      } else if (elbowAngleDeg >= 142) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (elbowAngleDeg >= 142) {
        if (this.minElbowAngleInRep < 130) {
          this.completeRep(pullWarnMax);
        } else {
          this.phase = 'standing';
        }
      } else if (elbowAngleDeg - this.minElbowAngleInRep > 4) {
        this.phase = 'descending';
      }
      return;
    }

    // descending
    if (elbowAngleDeg >= 142) {
      this.completeRep(pullWarnMax);
    } else if (elbowAngleDeg <= 98) {
      this.phase = 'bottom';
    }
  }

  private completeRep(pullWarnMax: number): void {
    this.repCount += 1;
    if (this.minElbowAngleInRep > pullWarnMax) {
      this.repIssues.add(SHALLOW_ROW_ISSUE);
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
        ? 'Hinge Further Forward'
        : 'Adjust Torso Angle';
    }
    if (check.id === 'row-pull') {
      return 'Pull Elbows Higher';
    }
    if (check.id === 'back-flatness') {
      return 'Keep Back Flat';
    }
    if (check.id === 'arm-symmetry') {
      return 'Pull Evenly';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Dumbbell Overhead Press Analyzer
// ---------------------------------------------------------------------------

class OverheadPressAnalyzer {
  private phase: SquatPhase = 'standing';
  private repCount = 0;
  private goodRepCount = 0;
  private lastRepVerdict: 'none' | 'good' | 'needs-fix' = 'none';
  private lastRepIssues: string[] = [];

  private maxElbowAngleInRep = 0;
  private wristAboveShoulderInRep = false;
  private repIssues = new Set<string>();
  private prevElbowAngle: number | null = null;
  private reversalFrames = 0;

  reset(): void {
    this.phase = 'standing';
    this.repCount = 0;
    this.goodRepCount = 0;
    this.lastRepVerdict = 'none';
    this.lastRepIssues = [];
    this.maxElbowAngleInRep = 0;
    this.wristAboveShoulderInRep = false;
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
    const armMetrics = computeBilateralArmMetrics(
      sagittalLandmarks,
      sagittalView
    );
    const elbowAngleDeg = armMetrics.elbowAngleDeg;
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg =
      sagittalView === 'front'
        ? Math.max(
            angleFromVerticalDeg(joints.hip, joints.shoulder),
            (Math.atan2(
              Math.abs(joints.shoulder.z - joints.hip.z),
              Math.max(joints.hip.y - joints.shoulder.y, 0.01)
            ) *
              180) /
              Math.PI
          )
        : angleFromVerticalDeg(joints.hip, joints.shoulder);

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
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(
      elbowAngleDeg,
      armMetrics.wristAboveShoulder,
      t.lockWarnMin
    );

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Overhead Lockout
    let lockStatus: CheckSeverity = 'ok';
    let lockMessage = 'Ready to press';
    let lockValueLabel = `${Math.round(elbowAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(INCOMPLETE_PRESS_ISSUE)) {
        lockStatus = 'error';
        lockMessage = INCOMPLETE_PRESS_ISSUE;
        lockValueLabel = `${Math.round(this.maxElbowAngleInRep)}° peak`;
      }
    } else if (this.phase === 'ascending') {
      lockMessage =
        elbowAngleDeg >= t.lockOkMin && armMetrics.wristAboveShoulder
          ? 'Full overhead lockout'
          : 'Pressing overhead...';
    } else {
      lockValueLabel = `${Math.round(this.maxElbowAngleInRep)}°`;
      const isActivelyPressing =
        this.phase === 'bottom' &&
        this.prevElbowAngle !== null &&
        elbowAngleDeg > this.prevElbowAngle + 0.5;

      if (
        this.maxElbowAngleInRep >= t.lockOkMin &&
        this.wristAboveShoulderInRep
      ) {
        lockStatus = 'ok';
        lockMessage = 'Full overhead lockout';
      } else if (isActivelyPressing) {
        lockStatus = 'ok';
        lockMessage = 'Pressing overhead...';
      } else if (
        this.maxElbowAngleInRep >= t.lockWarnMin &&
        this.wristAboveShoulderInRep
      ) {
        lockStatus = 'warn';
        lockMessage = 'Press slightly higher to full lockout';
      } else {
        lockStatus = 'error';
        lockMessage = INCOMPLETE_PRESS_ISSUE;
      }
    }

    const lockoutCheck: PostureCheck = {
      id: 'press-lockout',
      label: 'Overhead Lockout',
      status: lockStatus,
      message: lockMessage,
      valueLabel: lockValueLabel,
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

    // 2. Core & Back Stability
    let torsoStatus: CheckSeverity = 'ok';
    let torsoMessage = 'Core braced and upright';
    if (torsoLeanDeg > t.leanErrorDeg) {
      torsoStatus = 'error';
      torsoMessage = "Don't lean back — brace core and ribs down";
    } else if (torsoLeanDeg > t.leanWarnDeg) {
      torsoStatus = 'warn';
      torsoMessage = 'Keep ribs down — slight torso lean';
    }

    const torsoCheck: PostureCheck = {
      id: 'torso-lean',
      label: 'Core & Back Stability',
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

    // 3. Even Press
    const symmetryCheck = evaluateArmSymmetryCheck(
      coronalLandmarks,
      hasCoronalView,
      strictness,
      'Even Press',
      coronalSource
    );

    // 4. Neck Neutral
    const headCheck = evaluateHeadAlignment(
      joints.ear,
      joints.shoulder,
      joints.hip,
      strictness,
      sagittalSource
    );

    const checks: PostureCheck[] = [
      lockoutCheck,
      torsoCheck,
      symmetryCheck,
      headCheck,
    ];

    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'press-lockout' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const flagged =
      checks.find((c) => c.status === 'error') ??
      checks.find((c) => c.status === 'warn');

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Overhead Press';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready for Overhead Press';
          primaryCue = 'Brace core and press dumbbells straight overhead.';
        }
      } else {
        exerciseLabel = 'Overhead Press (Between Reps)';
        if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Keep ribs down on your next press.';
        } else if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'good';
          headline = 'Good Overhead Press!';
          primaryCue = 'Clean lockout — press again when ready.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline = this.phase === 'bottom' ? 'Full Lockout!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Strong overhead stack — lower weights to shoulders.'
          : this.phase === 'ascending'
            ? 'Press straight up with core braced.'
            : 'Control dumbbells back down to shoulder height.';
    }

    this.prevElbowAngle = elbowAngleDeg;

    return {
      exercise: 'overhead-press',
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
        lockOkMin: 144,
        lockWarnMin: 130,
        leanWarnDeg: 20,
        leanErrorDeg: 28,
      };
    }
    if (strictness === 'strict') {
      return {
        lockOkMin: 165,
        lockWarnMin: 152,
        leanWarnDeg: 9,
        leanErrorDeg: 14,
      };
    }
    return {
      lockOkMin: 158,
      lockWarnMin: 144,
      leanWarnDeg: 12,
      leanErrorDeg: 18,
    };
  }

  private updateStateMachine(
    elbowAngleDeg: number,
    wristAboveShoulder: boolean,
    lockWarnMin: number
  ): void {
    if (this.phase === 'standing') {
      if (elbowAngleDeg > 120) {
        this.phase = 'ascending';
        this.maxElbowAngleInRep = elbowAngleDeg;
        this.wristAboveShoulderInRep = wristAboveShoulder;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.maxElbowAngleInRep = Math.max(this.maxElbowAngleInRep, elbowAngleDeg);
    if (wristAboveShoulder) {
      this.wristAboveShoulderInRep = true;
    }

    if (this.phase === 'ascending') {
      if (this.prevElbowAngle !== null) {
        if (this.prevElbowAngle - elbowAngleDeg > 0.8) {
          this.reversalFrames += 1;
        } else if (elbowAngleDeg > this.prevElbowAngle + 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (elbowAngleDeg >= 158) {
        this.phase = 'bottom';
      } else if (elbowAngleDeg > 128 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.maxElbowAngleInRep > 128 &&
        this.maxElbowAngleInRep - elbowAngleDeg > 4
      ) {
        this.phase = 'descending';
      }

      if (elbowAngleDeg <= 112 && this.maxElbowAngleInRep > 128) {
        this.completeRep(lockWarnMin);
      } else if (elbowAngleDeg <= 112) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (elbowAngleDeg <= 112) {
        if (this.maxElbowAngleInRep > 128) {
          this.completeRep(lockWarnMin);
        } else {
          this.phase = 'standing';
        }
      } else if (this.maxElbowAngleInRep - elbowAngleDeg > 4) {
        this.phase = 'descending';
      }
      return;
    }

    // descending
    if (elbowAngleDeg <= 112) {
      this.completeRep(lockWarnMin);
    } else if (elbowAngleDeg >= 158) {
      this.phase = 'bottom';
    }
  }

  private completeRep(lockWarnMin: number): void {
    this.repCount += 1;
    if (this.maxElbowAngleInRep < lockWarnMin || !this.wristAboveShoulderInRep) {
      this.repIssues.add(INCOMPLETE_PRESS_ISSUE);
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
      return 'Brace Core — Stop Leaning Back';
    }
    if (check.id === 'press-lockout') {
      return 'Press to Full Lockout';
    }
    if (check.id === 'arm-symmetry') {
      return 'Press Evenly';
    }
    if (check.id === 'head-alignment') {
      return 'Keep Neck Neutral';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Dumbbell Lateral Raise Analyzer
// ---------------------------------------------------------------------------

class LateralRaiseAnalyzer {
  private phase: SquatPhase = 'standing';
  private repCount = 0;
  private goodRepCount = 0;
  private lastRepVerdict: 'none' | 'good' | 'needs-fix' = 'none';
  private lastRepIssues: string[] = [];

  private maxShoulderAngleInRep = 0;
  private repIssues = new Set<string>();
  private prevShoulderAngle: number | null = null;
  private reversalFrames = 0;

  reset(): void {
    this.phase = 'standing';
    this.repCount = 0;
    this.goodRepCount = 0;
    this.lastRepVerdict = 'none';
    this.lastRepIssues = [];
    this.maxShoulderAngleInRep = 0;
    this.repIssues.clear();
    this.prevShoulderAngle = null;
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
    const armSourceLandmarks = coronalLandmarks ?? sagittalLandmarks;
    const armView: CameraView = coronalLandmarks ? 'front' : sagittalView;
    const armMetrics = computeBilateralArmMetrics(armSourceLandmarks, armView);

    const shoulderAngleDeg = armMetrics.shoulderAngleDeg;
    const elbowAngleDeg = armMetrics.elbowAngleDeg;
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg =
      sagittalView === 'front'
        ? Math.max(
            angleFromVerticalDeg(joints.hip, joints.shoulder),
            (Math.atan2(
              Math.abs(joints.shoulder.z - joints.hip.z),
              Math.max(joints.hip.y - joints.shoulder.y, 0.01)
            ) *
              180) /
              Math.PI
          )
        : angleFromVerticalDeg(joints.hip, joints.shoulder);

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
      shoulderAngleDeg,
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(shoulderAngleDeg, t.raiseErrorBelow);

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Raise Height
    let raiseStatus: CheckSeverity = 'ok';
    let raiseMessage = 'Ready to raise';
    let raiseValueLabel = `${Math.round(shoulderAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(LOW_RAISE_ISSUE)) {
        raiseStatus = 'error';
        raiseMessage = LOW_RAISE_ISSUE;
        raiseValueLabel = `${Math.round(this.maxShoulderAngleInRep)}° peak`;
      }
    } else if (this.phase === 'ascending') {
      raiseMessage =
        shoulderAngleDeg >= t.raiseOkMin
          ? 'Clean shoulder-height raise'
          : 'Raising arms...';
    } else {
      raiseValueLabel = `${Math.round(this.maxShoulderAngleInRep)}°`;
      const isActivelyRaising =
        this.phase === 'bottom' &&
        this.prevShoulderAngle !== null &&
        shoulderAngleDeg > this.prevShoulderAngle + 0.5;

      if (this.maxShoulderAngleInRep > t.raiseWarnAbove) {
        raiseStatus = 'warn';
        raiseMessage = 'Stop at shoulder height — avoid shrugging';
      } else if (this.maxShoulderAngleInRep >= t.raiseOkMin) {
        raiseStatus = 'ok';
        raiseMessage = 'Clean shoulder-height raise';
      } else if (isActivelyRaising) {
        raiseStatus = 'ok';
        raiseMessage = 'Raising arms...';
      } else if (this.maxShoulderAngleInRep >= t.raiseErrorBelow) {
        raiseStatus = 'warn';
        raiseMessage = 'Raise slightly higher to shoulder height';
      } else {
        raiseStatus = 'error';
        raiseMessage = LOW_RAISE_ISSUE;
      }
    }

    const raiseCheck: PostureCheck = {
      id: 'raise-height',
      label: 'Raise Height',
      status: raiseStatus,
      message: raiseMessage,
      valueLabel: raiseValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_WRIST,
        POSE_LANDMARKS.RIGHT_WRIST,
      ],
      ...(coronalSource ? { source: coronalSource } : {}),
    };

    // 2. No Swinging
    let torsoStatus: CheckSeverity = 'ok';
    let torsoMessage = 'Torso steady';
    if (torsoLeanDeg > t.leanErrorDeg) {
      torsoStatus = 'error';
      torsoMessage = 'Avoid swinging torso — use controlled tempo';
    } else if (torsoLeanDeg > t.leanWarnDeg) {
      torsoStatus = 'warn';
      torsoMessage = 'Keep torso steady — minimize swing';
    }

    const torsoCheck: PostureCheck = {
      id: 'torso-lean',
      label: 'No Swinging',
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

    // 3. Soft Elbow Form
    let elbowStatus: CheckSeverity = 'ok';
    let elbowMessage = 'Soft elbow bend';
    if (elbowAngleDeg < t.elbowWarnBelow) {
      elbowStatus = 'warn';
      elbowMessage = 'Keep arms longer with a slight elbow bend';
    }

    const elbowCheck: PostureCheck = {
      id: 'elbow-position',
      label: 'Soft Elbow Form',
      status: elbowStatus,
      message: elbowMessage,
      valueLabel: `${Math.round(elbowAngleDeg)}°`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_ELBOW,
        POSE_LANDMARKS.RIGHT_ELBOW,
        POSE_LANDMARKS.LEFT_WRIST,
        POSE_LANDMARKS.RIGHT_WRIST,
      ],
      ...(coronalSource ? { source: coronalSource } : {}),
    };

    // 4. Shoulder & Arm Level (shrug + wrist symmetry)
    const symCheck = this.evaluateShoulderAndArmLevel(
      coronalLandmarks ?? sagittalLandmarks,
      hasCoronalView,
      shoulderAngleDeg,
      t,
      coronalSource
    );

    const checks: PostureCheck[] = [
      raiseCheck,
      torsoCheck,
      elbowCheck,
      symCheck,
    ];

    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'raise-height' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const flagged =
      checks.find((c) => c.status === 'error') ??
      checks.find((c) => c.status === 'warn');

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Lateral Raise';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready for Lateral Raise';
          primaryCue =
            'Keep shoulders down and raise dumbbells out to shoulder height.';
        }
      } else {
        exerciseLabel = 'Lateral Raise (Between Reps)';
        if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Keep shoulders relaxed on your next rep.';
        } else if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'good';
          headline = 'Good Lateral Raise!';
          primaryCue = 'Clean shoulder-height raise — lift again when ready.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline =
        this.phase === 'bottom' ? 'Clean Shoulder Height!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Pause briefly — lower weights smoothly.'
          : this.phase === 'ascending'
            ? 'Lead with elbows, keep traps relaxed.'
            : 'Control the lowering back to your sides.';
    }

    this.prevShoulderAngle = shoulderAngleDeg;

    return {
      exercise: 'lateral-raise',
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

  private evaluateShoulderAndArmLevel(
    landmarks: NormalizedLandmark[],
    hasCoronalView: boolean,
    shoulderAngleDeg: number,
    t: ReturnType<LateralRaiseAnalyzer['getThresholds']>,
    source?: CheckSource
  ): PostureCheck {
    const lEar = landmarks[POSE_LANDMARKS.LEFT_EAR];
    const rEar = landmarks[POSE_LANDMARKS.RIGHT_EAR];
    const lS = landmarks[POSE_LANDMARKS.LEFT_SHOULDER];
    const rS = landmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
    const lH = landmarks[POSE_LANDMARKS.LEFT_HIP];
    const rH = landmarks[POSE_LANDMARKS.RIGHT_HIP];
    const lW = landmarks[POSE_LANDMARKS.LEFT_WRIST];
    const rW = landmarks[POSE_LANDMARKS.RIGHT_WRIST];

    const shoulderMid = midpoint(lS, rS);
    const hipMid = midpoint(lH, rH);
    const torsoLen = Math.max(distance2D(shoulderMid, hipMid), 0.08);

    const earVisible =
      (getVisibility(lEar) >= 0.35 && isInFrame(lEar)) ||
      (getVisibility(rEar) >= 0.35 && isInFrame(rEar));

    let minShoulderEarRatio = 1;
    if (earVisible) {
      const ratios: number[] = [];
      if (getVisibility(lEar) >= 0.35) {
        ratios.push((lS.y - lEar.y) / torsoLen);
      }
      if (getVisibility(rEar) >= 0.35) {
        ratios.push((rS.y - rEar.y) / torsoLen);
      }
      if (ratios.length > 0) {
        minShoulderEarRatio = Math.min(...ratios);
      }
    }

    let status: CheckSeverity = 'ok';
    let message = 'Shoulders down and level';
    let valueLabel = hasCoronalView ? 'Level' : 'Side view';

    if (earVisible && minShoulderEarRatio < t.shrugErrorRatio) {
      status = 'error';
      message = 'Stop shrugging — keep shoulders down away from ears';
      valueLabel = `${Math.round(minShoulderEarRatio * 100)}% neck`;
    } else if (earVisible && minShoulderEarRatio < t.shrugWarnRatio) {
      status = 'warn';
      message = 'Relax traps — keep shoulders depressed';
      valueLabel = `${Math.round(minShoulderEarRatio * 100)}% neck`;
    } else if (hasCoronalView && shoulderAngleDeg > 35) {
      const wristTiltDeg = horizontalTiltDeg(lW, rW);
      valueLabel = `${wristTiltDeg.toFixed(1)}°`;
      if (wristTiltDeg > t.tiltErrorDeg) {
        status = 'error';
        message = 'Arms uneven — raise both to shoulder height';
      } else if (wristTiltDeg > t.tiltWarnDeg) {
        status = 'warn';
        message = 'Keep both arms level';
      }
    }

    return {
      id: 'arm-symmetry',
      label: 'Shoulder & Arm Level',
      status,
      message,
      valueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_EAR,
        POSE_LANDMARKS.RIGHT_EAR,
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_WRIST,
        POSE_LANDMARKS.RIGHT_WRIST,
      ],
      ...(source ? { source } : {}),
    };
  }

  private getThresholds(strictness: StrictnessLevel) {
    if (strictness === 'lenient') {
      return {
        raiseOkMin: 62,
        raiseErrorBelow: 54,
        raiseWarnAbove: 126,
        leanWarnDeg: 23,
        leanErrorDeg: 32,
        elbowWarnBelow: 100,
        shrugWarnRatio: 0.18,
        shrugErrorRatio: 0.13,
        tiltWarnDeg: 13,
        tiltErrorDeg: 20,
      };
    }
    if (strictness === 'strict') {
      return {
        raiseOkMin: 80,
        raiseErrorBelow: 74,
        raiseWarnAbove: 105,
        leanWarnDeg: 11,
        leanErrorDeg: 17,
        elbowWarnBelow: 125,
        shrugWarnRatio: 0.27,
        shrugErrorRatio: 0.23,
        tiltWarnDeg: 5,
        tiltErrorDeg: 10,
      };
    }
    return {
      raiseOkMin: 75,
      raiseErrorBelow: 70,
      raiseWarnAbove: 112,
      leanWarnDeg: 14,
      leanErrorDeg: 20,
      elbowWarnBelow: 115,
      shrugWarnRatio: 0.24,
      shrugErrorRatio: 0.2,
      tiltWarnDeg: 7,
      tiltErrorDeg: 12,
    };
  }

  private updateStateMachine(
    shoulderAngleDeg: number,
    raiseErrorBelow: number
  ): void {
    if (this.phase === 'standing') {
      if (shoulderAngleDeg > 40) {
        this.phase = 'ascending';
        this.maxShoulderAngleInRep = shoulderAngleDeg;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.maxShoulderAngleInRep = Math.max(
      this.maxShoulderAngleInRep,
      shoulderAngleDeg
    );

    if (this.phase === 'ascending') {
      if (this.prevShoulderAngle !== null) {
        if (this.prevShoulderAngle - shoulderAngleDeg > 0.8) {
          this.reversalFrames += 1;
        } else if (shoulderAngleDeg > this.prevShoulderAngle + 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (shoulderAngleDeg >= 74) {
        this.phase = 'bottom';
      } else if (shoulderAngleDeg > 45 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.maxShoulderAngleInRep > 45 &&
        this.maxShoulderAngleInRep - shoulderAngleDeg > 4
      ) {
        this.phase = 'descending';
      }

      if (shoulderAngleDeg <= 32 && this.maxShoulderAngleInRep > 45) {
        this.completeRep(raiseErrorBelow);
      } else if (shoulderAngleDeg <= 32) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (shoulderAngleDeg <= 32) {
        if (this.maxShoulderAngleInRep > 45) {
          this.completeRep(raiseErrorBelow);
        } else {
          this.phase = 'standing';
        }
      } else if (this.maxShoulderAngleInRep - shoulderAngleDeg > 4) {
        this.phase = 'descending';
      }
      return;
    }

    // descending
    if (shoulderAngleDeg <= 32) {
      this.completeRep(raiseErrorBelow);
    } else if (shoulderAngleDeg >= 74) {
      this.phase = 'bottom';
    }
  }

  private completeRep(raiseErrorBelow: number): void {
    this.repCount += 1;
    if (this.maxShoulderAngleInRep < raiseErrorBelow) {
      this.repIssues.add(LOW_RAISE_ISSUE);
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
    if (check.id === 'arm-symmetry') {
      return check.message.toLowerCase().includes('shrug')
        ? 'Stop Shrugging Shoulders'
        : 'Raise Arms Evenly';
    }
    if (check.id === 'raise-height') {
      return check.status === 'error'
        ? 'Raise to Shoulder Height'
        : 'Lower Slightly from Shrug';
    }
    if (check.id === 'torso-lean') {
      return 'Stop Swinging Torso';
    }
    if (check.id === 'elbow-position') {
      return 'Soften Elbow Bend';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Dumbbell Bicep Curl Analyzer
// ---------------------------------------------------------------------------

class BicepCurlAnalyzer {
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
    const armMetrics = computeBilateralArmMetrics(
      sagittalLandmarks,
      sagittalView
    );
    const elbowAngleDeg = armMetrics.elbowAngleDeg;
    const upperArmSwingDeg = armMetrics.upperArmSwingDeg;
    const kneeAngleDeg = angleDeg(joints.hip, joints.knee, joints.ankle);
    const torsoLeanDeg =
      sagittalView === 'front'
        ? Math.max(
            angleFromVerticalDeg(joints.hip, joints.shoulder),
            (Math.atan2(
              Math.abs(joints.shoulder.z - joints.hip.z),
              Math.max(joints.hip.y - joints.shoulder.y, 0.01)
            ) *
              180) /
              Math.PI
          )
        : angleFromVerticalDeg(joints.hip, joints.shoulder);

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
    };

    const t = this.getThresholds(strictness);
    this.updateStateMachine(elbowAngleDeg, t.curlWarnMax);

    const sagittalSource: CheckSource | undefined =
      outputView === 'dual' ? 'side' : defaultSource;
    const coronalSource: CheckSource | undefined =
      outputView === 'dual' ? 'front' : defaultSource;

    // 1. Curl Range
    let curlStatus: CheckSeverity = 'ok';
    let curlMessage = 'Ready to curl';
    let curlValueLabel = `${Math.round(elbowAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(SHALLOW_CURL_ISSUE)) {
        curlStatus = 'error';
        curlMessage = SHALLOW_CURL_ISSUE;
        curlValueLabel = `${Math.round(this.minElbowAngleInRep)}° min`;
      }
    } else if (this.phase === 'ascending') {
      curlMessage =
        elbowAngleDeg <= t.curlOkMax ? 'Full bicep contraction' : 'Curling...';
    } else {
      curlValueLabel = `${Math.round(this.minElbowAngleInRep)}°`;
      const isActivelyCurling =
        this.phase === 'bottom' &&
        this.prevElbowAngle !== null &&
        elbowAngleDeg < this.prevElbowAngle - 0.5;

      if (this.minElbowAngleInRep <= t.curlOkMax) {
        curlStatus = 'ok';
        curlMessage = 'Full bicep contraction';
      } else if (isActivelyCurling) {
        curlStatus = 'ok';
        curlMessage = 'Curling...';
      } else if (this.minElbowAngleInRep <= t.curlWarnMax) {
        curlStatus = 'warn';
        curlMessage = 'Curl slightly higher';
      } else {
        curlStatus = 'error';
        curlMessage = SHALLOW_CURL_ISSUE;
      }
    }

    const curlCheck: PostureCheck = {
      id: 'curl-rom',
      label: 'Curl Range',
      status: curlStatus,
      message: curlMessage,
      valueLabel: curlValueLabel,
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

    // 2. Elbows Pinned
    let pinStatus: CheckSeverity = 'ok';
    let pinMessage = 'Elbows pinned at sides';
    if (upperArmSwingDeg > t.pinErrorDeg) {
      pinStatus = 'error';
      pinMessage = "Keep elbows pinned at your sides — don't swing";
    } else if (upperArmSwingDeg > t.pinWarnDeg) {
      pinStatus = 'warn';
      pinMessage = 'Keep elbows slightly tighter to sides';
    }

    const pinCheck: PostureCheck = {
      id: 'elbow-pin',
      label: 'Elbows Pinned',
      status: pinStatus,
      message: pinMessage,
      valueLabel: `${Math.round(upperArmSwingDeg)}°`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_ELBOW,
        POSE_LANDMARKS.RIGHT_ELBOW,
      ],
      ...(sagittalSource ? { source: sagittalSource } : {}),
    };

    // 3. No Momentum Swing
    let torsoStatus: CheckSeverity = 'ok';
    let torsoMessage = 'Torso steady';
    if (torsoLeanDeg > t.leanErrorDeg) {
      torsoStatus = 'error';
      torsoMessage = "Don't swing your back — brace core";
    } else if (torsoLeanDeg > t.leanWarnDeg) {
      torsoStatus = 'warn';
      torsoMessage = 'Keep torso upright and still';
    }

    const torsoCheck: PostureCheck = {
      id: 'torso-lean',
      label: 'No Momentum Swing',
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

    // 4. Even Curl
    const symmetryCheck = evaluateArmSymmetryCheck(
      coronalLandmarks,
      hasCoronalView,
      strictness,
      'Even Curl',
      coronalSource
    );

    const checks: PostureCheck[] = [
      curlCheck,
      pinCheck,
      torsoCheck,
      symmetryCheck,
    ];

    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'curl-rom' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const flagged =
      checks.find((c) => c.status === 'error') ??
      checks.find((c) => c.status === 'warn');

    let status: PostureAnalysis['status'];
    let headline: string;
    let primaryCue: string;
    let exerciseLabel = 'Bicep Curl';

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'ready';
          headline = 'Ready for Bicep Curl';
          primaryCue =
            'Pin elbows at your sides and curl dumbbells smoothly up.';
        }
      } else {
        exerciseLabel = 'Bicep Curl (Between Reps)';
        if (this.lastRepVerdict === 'needs-fix') {
          status = 'needs-fix';
          headline = 'Rep Needs Adjustment';
          primaryCue =
            this.lastRepIssues[0] ?? 'Keep elbows pinned on your next curl.';
        } else if (flagged) {
          status = 'needs-fix';
          headline = this.headlineForCheck(flagged);
          primaryCue = flagged.message;
        } else {
          status = 'good';
          headline = 'Good Bicep Curl!';
          primaryCue = 'Clean contraction — curl again when ready.';
        }
      }
    } else if (flagged) {
      status = 'needs-fix';
      headline = this.headlineForCheck(flagged);
      primaryCue = flagged.message;
    } else {
      status = 'good';
      headline = this.phase === 'bottom' ? 'Full Contraction!' : 'Good Form';
      primaryCue =
        this.phase === 'bottom'
          ? 'Squeeze biceps at top — lower under control.'
          : this.phase === 'ascending'
            ? 'Keep elbows pinned at your ribs as you curl.'
            : 'Lower smoothly to full arm extension.';
    }

    this.prevElbowAngle = elbowAngleDeg;

    return {
      exercise: 'bicep-curl',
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
        curlOkMax: 82,
        curlWarnMax: 104,
        pinWarnDeg: 24,
        pinErrorDeg: 33,
        leanWarnDeg: 23,
        leanErrorDeg: 32,
      };
    }
    if (strictness === 'strict') {
      return {
        curlOkMax: 60,
        curlWarnMax: 78,
        pinWarnDeg: 11,
        pinErrorDeg: 17,
        leanWarnDeg: 11,
        leanErrorDeg: 17,
      };
    }
    return {
      curlOkMax: 68,
      curlWarnMax: 88,
      pinWarnDeg: 15,
      pinErrorDeg: 22,
      leanWarnDeg: 14,
      leanErrorDeg: 20,
    };
  }

  private updateStateMachine(
    elbowAngleDeg: number,
    curlWarnMax: number
  ): void {
    if (this.phase === 'standing') {
      if (elbowAngleDeg < 132) {
        this.phase = 'ascending';
        this.minElbowAngleInRep = elbowAngleDeg;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    this.minElbowAngleInRep = Math.min(this.minElbowAngleInRep, elbowAngleDeg);

    if (this.phase === 'ascending') {
      if (this.prevElbowAngle !== null) {
        if (elbowAngleDeg - this.prevElbowAngle > 0.8) {
          this.reversalFrames += 1;
        } else if (elbowAngleDeg < this.prevElbowAngle - 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (elbowAngleDeg <= 68) {
        this.phase = 'bottom';
      } else if (elbowAngleDeg < 120 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.minElbowAngleInRep < 120 &&
        elbowAngleDeg - this.minElbowAngleInRep > 4
      ) {
        this.phase = 'descending';
      }

      if (elbowAngleDeg >= 142 && this.minElbowAngleInRep < 120) {
        this.completeRep(curlWarnMax);
      } else if (elbowAngleDeg >= 142) {
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (elbowAngleDeg >= 142) {
        if (this.minElbowAngleInRep < 120) {
          this.completeRep(curlWarnMax);
        } else {
          this.phase = 'standing';
        }
      } else if (elbowAngleDeg - this.minElbowAngleInRep > 4) {
        this.phase = 'descending';
      }
      return;
    }

    // descending
    if (elbowAngleDeg >= 142) {
      this.completeRep(curlWarnMax);
    } else if (elbowAngleDeg <= 68) {
      this.phase = 'bottom';
    }
  }

  private completeRep(curlWarnMax: number): void {
    this.repCount += 1;
    if (this.minElbowAngleInRep > curlWarnMax) {
      this.repIssues.add(SHALLOW_CURL_ISSUE);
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
    if (check.id === 'elbow-pin') {
      return 'Keep Elbows Pinned';
    }
    if (check.id === 'curl-rom') {
      return 'Curl Higher';
    }
    if (check.id === 'torso-lean') {
      return 'Stop Swinging Back';
    }
    if (check.id === 'arm-symmetry') {
      return 'Curl Evenly';
    }
    return 'Adjust Form';
  }
}

// ---------------------------------------------------------------------------
// Sliding-Window Motion Signature Feature
// ---------------------------------------------------------------------------

interface MotionFeatureFrame {
  kneeAngle: number;
  hipAngle: number;
  elbowAngle: number;
  shoulderAngle: number;
  torsoPitch: number;
  isSupine: boolean;
  isProne: boolean;
  isSplitStance: boolean;
  wristAboveShoulder: boolean;
  armAbductionRatio: number;
  vote: ActiveExercise;
}

// ---------------------------------------------------------------------------
// Multi-Exercise Posture Analyzer
// ---------------------------------------------------------------------------

export class MultiExercisePostureAnalyzer {
  private readonly squatAnalyzer: SquatPostureAnalyzer;
  private readonly pushupAnalyzer = new PushupAnalyzer();
  private readonly plankAnalyzer = new PlankAnalyzer();
  private readonly lungeAnalyzer = new LungeAnalyzer();
  private readonly rdlAnalyzer = new RdlAnalyzer();
  private readonly gluteBridgeAnalyzer = new GluteBridgeAnalyzer();
  private readonly bentOverRowAnalyzer = new BentOverRowAnalyzer();
  private readonly overheadPressAnalyzer = new OverheadPressAnalyzer();
  private readonly lateralRaiseAnalyzer = new LateralRaiseAnalyzer();
  private readonly bicepCurlAnalyzer = new BicepCurlAnalyzer();

  private readonly smoother: LandmarkSmoother;
  private readonly frontSmoother: LandmarkSmoother;
  private readonly sideSmoother: LandmarkSmoother;

  private strictness: StrictnessLevel;
  private selection: ExerciseSelection;

  private activeExercise: ActiveExercise = 'squat';
  private hasInitializedExercise = false;
  private candidateExercise: ActiveExercise | null = null;
  private candidateFrames = 0;
  private featureWindow: MotionFeatureFrame[] = [];
  private lastActivePhase: SquatPhase = 'standing';
  private lastActiveRepCount = 0;
  private repGraceRemainingSec = 0;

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
    this.candidateExercise = null;
    this.candidateFrames = 0;
    this.repGraceRemainingSec = 0;
    if (selection !== 'auto') {
      this.activeExercise = selection;
      this.hasInitializedExercise = true;
    } else {
      this.hasInitializedExercise = false;
    }
    this.syncTrackingFromActive();
  }

  getSelection(): ExerciseSelection {
    return this.selection;
  }

  reset(): void {
    this.squatAnalyzer.reset();
    this.pushupAnalyzer.reset();
    this.plankAnalyzer.reset();
    this.lungeAnalyzer.reset();
    this.rdlAnalyzer.reset();
    this.gluteBridgeAnalyzer.reset();
    this.bentOverRowAnalyzer.reset();
    this.overheadPressAnalyzer.reset();
    this.lateralRaiseAnalyzer.reset();
    this.bicepCurlAnalyzer.reset();
    this.smoother.reset();
    this.frontSmoother.reset();
    this.sideSmoother.reset();

    this.featureWindow = [];
    this.candidateExercise = null;
    this.candidateFrames = 0;
    this.lastActivePhase = 'standing';
    this.lastActiveRepCount = 0;
    this.repGraceRemainingSec = 0;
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
      this.featureWindow = [];
      if (this.selection === 'auto' && !this.hasInitializedExercise) {
        return {
          ...this.squatAnalyzer.analyze(landmarks),
          detectionConfidence: 0,
        };
      }
      if (this.activeExercise === 'squat') {
        return {
          ...this.squatAnalyzer.analyze(landmarks),
          detectionConfidence: this.computeDetectionConfidence(),
        };
      }
      return this.buildNoPersonResult('front');
    }

    const smoothed = this.smoother.smooth(landmarks);
    const view = detectCameraView(smoothed);
    const framing = checkFraming(smoothed, view);

    if (!framing.ok) {
      if (this.activeExercise === 'squat' && this.selection === 'squat') {
        return {
          ...this.squatAnalyzer.analyze(landmarks),
          detectionConfidence: 1,
        };
      }
      return this.buildAdjustFramingResult(view, framing.visibilityScore);
    }

    const target = this.resolveExercise(smoothed, view, dtSec);
    const confidence = this.computeDetectionConfidence();

    let result: PostureAnalysis;
    if (target === 'squat') {
      result = this.squatAnalyzer.analyze(landmarks);
    } else {
      result = this.dispatchNonSquat(
        target,
        smoothed,
        view,
        view === 'front' ? smoothed : null,
        view,
        framing.visibilityScore,
        dtSec
      );
    }

    this.recordPostAnalysisState(result);
    return {
      ...result,
      detectionConfidence: confidence,
    };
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
      this.featureWindow = [];
      if (this.activeExercise === 'squat') {
        return {
          ...this.squatAnalyzer.analyzeDual(frontLandmarks, sideLandmarks),
          detectionConfidence: this.computeDetectionConfidence(),
        };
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
        return {
          ...this.squatAnalyzer.analyzeDual(frontLandmarks, sideLandmarks),
          detectionConfidence: 1,
        };
      }
      return this.buildAdjustFramingResult('dual', visibilityScore, {
        front: false,
        side: false,
      });
    }

    // Determine active exercise using side landmarks primarily when available
    const orientLandmarks = sideOk && smoothedSide ? smoothedSide : smoothedFront!;
    const orientView = sideOk && sideView ? sideView : 'front';
    const target = this.resolveExercise(
      orientLandmarks,
      orientView,
      dtSec,
      frontOk ? smoothedFront : null
    );
    const confidence = this.computeDetectionConfidence();

    if (target === 'squat') {
      const result = this.squatAnalyzer.analyzeDual(
        frontLandmarks,
        sideLandmarks
      );
      this.recordPostAnalysisState(result);
      return {
        ...result,
        detectionConfidence: confidence,
      };
    }

    // Case C — Only Side framed
    if (!frontOk && sideOk && smoothedSide && sideView && sideFraming) {
      const activeCameras = { front: false, side: true };
      const result = this.dispatchNonSquat(
        target,
        smoothedSide,
        sideView,
        null,
        sideView,
        sideFraming.visibilityScore,
        dtSec,
        'side',
        activeCameras
      );
      this.recordPostAnalysisState(result);
      return {
        ...result,
        detectionConfidence: confidence,
      };
    }

    // Case D — Only Front framed
    if (frontOk && !sideOk && smoothedFront && frontFraming) {
      const activeCameras = { front: true, side: false };
      const result = this.dispatchNonSquat(
        target,
        smoothedFront,
        'front',
        smoothedFront,
        'front',
        frontFraming.visibilityScore,
        dtSec,
        'front',
        activeCameras
      );
      this.recordPostAnalysisState(result);
      return {
        ...result,
        detectionConfidence: confidence,
      };
    }

    // Case E — Both Front and Side framed (Dual-Camera Fusion)
    const visibilityScore =
      (frontFraming!.visibilityScore + sideFraming!.visibilityScore) / 2;
    const activeCameras = { front: true, side: true };
    const result = this.dispatchNonSquat(
      target,
      smoothedSide!,
      sideView!,
      smoothedFront!,
      'dual',
      visibilityScore,
      dtSec,
      undefined,
      activeCameras
    );
    this.recordPostAnalysisState(result);
    return {
      ...result,
      detectionConfidence: confidence,
    };
  }

  private dispatchNonSquat(
    target: Exclude<ActiveExercise, 'squat'>,
    sagittalLandmarks: NormalizedLandmark[],
    sagittalView: CameraView,
    coronalLandmarks: NormalizedLandmark[] | null,
    outputView: CameraView,
    visibilityScore: number,
    dtSec: number,
    defaultSource?: CheckSource,
    activeCameras?: { front: boolean; side: boolean }
  ): PostureAnalysis {
    switch (target) {
      case 'pushup':
        return this.pushupAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
      case 'plank':
        return this.plankAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          dtSec,
          defaultSource,
          activeCameras
        );
      case 'lunge':
        return this.lungeAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
      case 'rdl':
        return this.rdlAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
      case 'glute-bridge':
        return this.gluteBridgeAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
      case 'bent-over-row':
        return this.bentOverRowAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
      case 'overhead-press':
        return this.overheadPressAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
      case 'lateral-raise':
        return this.lateralRaiseAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
      case 'bicep-curl':
        return this.bicepCurlAnalyzer.analyzeFrame(
          sagittalLandmarks,
          sagittalView,
          coronalLandmarks,
          outputView,
          visibilityScore,
          this.strictness,
          defaultSource,
          activeCameras
        );
    }
  }

  private isMidRep(): boolean {
    return (
      this.lastActivePhase === 'descending' ||
      this.lastActivePhase === 'bottom' ||
      this.lastActivePhase === 'ascending'
    );
  }

  private recordPostAnalysisState(result: PostureAnalysis): void {
    const prevReps = this.lastActiveRepCount;
    this.lastActivePhase = result.phase;
    this.lastActiveRepCount = result.repCount;
    if (result.repCount > prevReps) {
      this.repGraceRemainingSec = REP_GRACE_SEC;
    }
  }

  private syncTrackingFromActive(): void {
    const summary = this.currentCountersSummary();
    this.lastActivePhase = summary.phase;
    this.lastActiveRepCount = summary.repCount;
  }

  private computeDetectionConfidence(): number {
    if (this.selection !== 'auto') {
      return 1.0;
    }
    if (this.featureWindow.length === 0) {
      return 0;
    }
    let matches = 0;
    for (const f of this.featureWindow) {
      if (f.vote === this.activeExercise) {
        matches += 1;
      }
    }
    const rawRatio = clamp(matches / this.featureWindow.length, 0, 1);
    if (this.isMidRep()) {
      return Math.max(rawRatio, 0.85);
    }
    if (this.repGraceRemainingSec > 0) {
      return Math.max(rawRatio, 0.65);
    }
    return rawRatio;
  }

  private resolveExercise(
    landmarks: NormalizedLandmark[],
    view: CameraView,
    dtSec: number,
    frontLandmarks: NormalizedLandmark[] | null = view === 'front'
      ? landmarks
      : null
  ): ActiveExercise {
    if (this.selection !== 'auto') {
      this.activeExercise = this.selection;
      return this.selection;
    }

    const safeDt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
    if (!this.isMidRep() && this.repGraceRemainingSec > 0) {
      this.repGraceRemainingSec = Math.max(
        0,
        this.repGraceRemainingSec - safeDt
      );
    }

    const candidate = this.classifyExercise(landmarks, view, frontLandmarks);

    if (!this.hasInitializedExercise) {
      this.activeExercise = candidate;
      this.hasInitializedExercise = true;
      this.candidateExercise = null;
      this.candidateFrames = 0;
      this.syncTrackingFromActive();
      return this.activeExercise;
    }

    // Mid-Rep Lock + Post-Rep Grace Period: never switch mid-rep or during 1.5s grace
    if (this.isMidRep() || this.repGraceRemainingSec > 0) {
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
        this.syncTrackingFromActive();
      }
    } else {
      this.candidateExercise = candidate;
      this.candidateFrames = 1;
    }

    return this.activeExercise;
  }

  private classifyExercise(
    landmarks: NormalizedLandmark[],
    view: CameraView,
    frontLandmarks: NormalizedLandmark[] | null
  ): ActiveExercise {
    const joints = extractBodySideJoints(landmarks, view);
    const torsoPitch = angleFromVerticalDeg(joints.hip, joints.shoulder);
    const bodyAxisAngle = angleFromVerticalDeg(joints.ankle, joints.shoulder);
    const horizontalSpan = Math.abs(joints.shoulder.x - joints.ankle.x);
    const verticalSpan = Math.abs(joints.shoulder.y - joints.ankle.y);

    const kneeAngle = angleDeg(joints.hip, joints.knee, joints.ankle);
    const hipAngle = angleDeg(joints.shoulder, joints.hip, joints.knee);
    const armLandmarks = frontLandmarks ?? landmarks;
    const armView: CameraView = frontLandmarks ? 'front' : view;
    const bilateralArm = computeBilateralArmMetrics(armLandmarks, armView);
    const sideArm = computeBilateralArmMetrics(landmarks, view);

    const elbowAngle =
      view === 'front' ? bilateralArm.elbowAngleDeg : sideArm.elbowAngleDeg;
    const shoulderAngle =
      frontLandmarks !== null
        ? bilateralArm.shoulderAngleDeg
        : sideArm.shoulderAngleDeg;
    const wristAboveShoulder =
      view === 'front'
        ? bilateralArm.wristAboveShoulder
        : sideArm.wristAboveShoulder;

    let armAbductionRatio = 1;
    if (frontLandmarks) {
      const lS = frontLandmarks[POSE_LANDMARKS.LEFT_SHOULDER];
      const rS = frontLandmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
      const lW = frontLandmarks[POSE_LANDMARKS.LEFT_WRIST];
      const rW = frontLandmarks[POSE_LANDMARKS.RIGHT_WRIST];
      armAbductionRatio =
        Math.abs(lW.x - rW.x) / Math.max(Math.abs(lS.x - rS.x), 0.05);
    }

    const isSupine =
      joints.shoulder.y > 0.62 &&
      joints.ankle.y > 0.62 &&
      joints.knee.y < joints.hip.y - 0.04 &&
      joints.knee.y < joints.shoulder.y - 0.04 &&
      horizontalSpan > verticalSpan * 0.9;

    const isProne =
      !isSupine &&
      (torsoPitch >= 52 || bodyAxisAngle >= 52) &&
      horizontalSpan > verticalSpan * 0.9;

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

    let isSplitStance = asymmetricKnees;
    if (!isSplitStance && (view === 'side-left' || view === 'side-right')) {
      const leftLegLen =
        distance2D(leftHip, leftKnee) + distance2D(leftKnee, leftAnkle);
      const rightLegLen =
        distance2D(rightHip, rightKnee) + distance2D(rightKnee, rightAnkle);
      const legLen = Math.max((leftLegLen + rightLegLen) / 2, 0.15);
      const ankleSepNorm = Math.abs(leftAnkle.x - rightAnkle.x) / legLen;
      const kneeSepX = Math.abs(leftKnee.x - rightKnee.x);
      isSplitStance = ankleSepNorm > 0.35 || kneeSepX > 0.14;
    }

    const prevElbows = this.featureWindow.map((f) => f.elbowAngle);
    const prevKnees = this.featureWindow.map((f) => f.kneeAngle);
    const prevHips = this.featureWindow.map((f) => f.hipAngle);

    const allElbows = [...prevElbows, elbowAngle];
    const allKnees = [...prevKnees, kneeAngle];
    const allHips = [...prevHips, hipAngle];

    const elbowRange = Math.max(...allElbows) - Math.min(...allElbows);
    const maxElbow = Math.max(...allElbows);
    const minElbow = Math.min(...allElbows);
    const kneeRange = Math.max(...allKnees) - Math.min(...allKnees);
    const hipRange = Math.max(...allHips) - Math.min(...allHips);
    const maxHip = Math.max(...allHips);

    let vote: ActiveExercise = 'squat';

    if (isSupine) {
      vote = 'glute-bridge';
    } else if (isProne) {
      const recent15Elbows = allElbows.slice(-15);
      const range15 =
        Math.max(...recent15Elbows) - Math.min(...recent15Elbows);
      const isBendingDownward =
        maxElbow > 135 && elbowAngle < maxElbow - 10 && elbowAngle < 145;

      if (
        elbowRange >= 18 ||
        isBendingDownward ||
        (this.activeExercise === 'pushup' && this.repGraceRemainingSec > 0)
      ) {
        vote = 'pushup';
      } else if (elbowAngle >= 65 && elbowAngle <= 115 && range15 < 16) {
        vote = 'plank';
      } else if (
        allElbows.length >= 18 &&
        elbowRange < 14 &&
        elbowAngle > 125
      ) {
        vote = 'plank';
      } else {
        vote = 'pushup';
      }
    } else if (torsoPitch >= 32 && torsoPitch < 68 && kneeAngle >= 135) {
      if (elbowRange >= 16 || elbowAngle < 125) {
        vote = 'bent-over-row';
      } else if (hipRange >= 15 || (maxHip >= 152 && hipAngle < 145)) {
        vote = 'rdl';
      } else if (hipAngle < 145 && elbowAngle >= 138) {
        vote = 'bent-over-row';
      } else {
        vote = 'rdl';
      }
    } else if (torsoPitch < 38) {
      const forearmHangingDown = joints.wrist.y > joints.elbow.y + 0.02;
      if (isSplitStance) {
        vote = 'lunge';
      } else if (kneeAngle < 148 || kneeRange >= 18) {
        vote = 'squat';
      } else if (
        torsoPitch >= 18 &&
        kneeAngle >= 135 &&
        forearmHangingDown &&
        hipAngle < 162 &&
        (elbowRange >= 12 || elbowAngle < 138 || hipAngle < 156)
      ) {
        vote = 'bent-over-row';
      } else if (
        shoulderAngle > 38 &&
        elbowAngle > 125 &&
        armAbductionRatio > 1.65 &&
        !wristAboveShoulder
      ) {
        vote = 'lateral-raise';
      } else if (
        armAbductionRatio > 2.1 &&
        shoulderAngle > 38 &&
        elbowAngle > 125
      ) {
        vote = 'lateral-raise';
      } else if (
        wristAboveShoulder ||
        (joints.wrist.y <= joints.shoulder.y + 0.02 &&
          joints.elbow.y < joints.shoulder.y + 0.08 &&
          elbowAngle >= 75 &&
          elbowAngle <= 125)
      ) {
        vote = 'overhead-press';
      } else if (
        elbowRange >= 18 &&
        maxElbow >= 135 &&
        minElbow < 130 &&
        joints.wrist.y >= joints.shoulder.y - 0.06
      ) {
        vote = 'bicep-curl';
      } else {
        vote = 'squat';
      }
    }

    this.featureWindow.push({
      kneeAngle,
      hipAngle,
      elbowAngle,
      shoulderAngle,
      torsoPitch,
      isSupine,
      isProne,
      isSplitStance,
      wristAboveShoulder,
      armAbductionRatio,
      vote,
    });
    if (this.featureWindow.length > FEATURE_WINDOW_MAX) {
      this.featureWindow.shift();
    }

    return vote;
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
      detectionConfidence: this.computeDetectionConfidence(),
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
      detectionConfidence: this.computeDetectionConfidence(),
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
    switch (this.activeExercise) {
      case 'pushup':
        return this.pushupAnalyzer.getRepSummary();
      case 'lunge':
        return this.lungeAnalyzer.getRepSummary();
      case 'rdl':
        return this.rdlAnalyzer.getRepSummary();
      case 'glute-bridge':
        return this.gluteBridgeAnalyzer.getRepSummary();
      case 'bent-over-row':
        return this.bentOverRowAnalyzer.getRepSummary();
      case 'overhead-press':
        return this.overheadPressAnalyzer.getRepSummary();
      case 'lateral-raise':
        return this.lateralRaiseAnalyzer.getRepSummary();
      case 'bicep-curl':
        return this.bicepCurlAnalyzer.getRepSummary();
      case 'plank': {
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
      case 'squat':
      default:
        return {
          phase: 'standing',
          repCount: 0,
          goodRepCount: 0,
          lastRepVerdict: 'none',
          lastRepIssues: [],
        };
    }
  }
}
