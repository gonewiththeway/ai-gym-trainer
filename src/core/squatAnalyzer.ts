import {
  angleDeg,
  angleFromVerticalDeg,
  detectCameraView,
  horizontalTiltDeg,
  midpoint,
} from './geometry';
import { LandmarkSmoother } from './smoother';
import {
  CameraView,
  CheckSeverity,
  NormalizedLandmark,
  POSE_LANDMARKS,
  PostureAnalysis,
  PostureCheck,
  PostureMetrics,
  SquatPhase,
} from './types';

export interface SquatPostureAnalyzerOptions {
  smoothingAlpha?: number;
}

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

const SHALLOW_DEPTH_ISSUE =
  'Squat too shallow — lower hips toward knee level';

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

export class SquatPostureAnalyzer {
  private readonly smoother: LandmarkSmoother;

  private phase: SquatPhase = 'standing';
  private repCount = 0;
  private goodRepCount = 0;
  private lastRepVerdict: 'none' | 'good' | 'needs-fix' = 'none';
  private lastRepIssues: string[] = [];

  private minKneeAngleInRep = 180;
  private maxHipBelowKneeInRep = -1;
  private repIssues = new Set<string>();
  private prevKneeAngle: number | null = null;
  private reversalFrames = 0;

  constructor(options: SquatPostureAnalyzerOptions = {}) {
    this.smoother = new LandmarkSmoother(options.smoothingAlpha ?? 0.45);
  }

  reset(): void {
    this.smoother.reset();
    this.phase = 'standing';
    this.repCount = 0;
    this.goodRepCount = 0;
    this.lastRepVerdict = 'none';
    this.lastRepIssues = [];
    this.minKneeAngleInRep = 180;
    this.maxHipBelowKneeInRep = -1;
    this.repIssues.clear();
    this.prevKneeAngle = null;
    this.reversalFrames = 0;
  }

  analyze(landmarks: NormalizedLandmark[] | null): PostureAnalysis {
    if (!landmarks || landmarks.length < 33) {
      this.smoother.reset();
      this.prevKneeAngle = null;
      return {
        exercise: 'none',
        exerciseLabel: 'No Person',
        phase: 'standing',
        view: 'front',
        status: 'no-person',
        headline: 'No Person Detected',
        primaryCue: 'Step into the camera view.',
        checks: [],
        metrics: zeroMetrics(0),
        repCount: this.repCount,
        goodRepCount: this.goodRepCount,
        lastRepVerdict: this.lastRepVerdict,
        lastRepIssues: [...this.lastRepIssues],
      };
    }

    const smoothed = this.smoother.smooth(landmarks);
    const view = detectCameraView(smoothed);
    const framing = this.checkFraming(smoothed, view);

    if (!framing.ok) {
      this.prevKneeAngle = null;
      return {
        exercise: 'none',
        exerciseLabel: 'Adjust Framing',
        phase: this.phase,
        view,
        status: 'adjust-framing',
        headline: 'Adjust Framing',
        primaryCue:
          'Step back so your full body (shoulders to ankles) is visible.',
        checks: [],
        metrics: zeroMetrics(framing.visibilityScore),
        repCount: this.repCount,
        goodRepCount: this.goodRepCount,
        lastRepVerdict: this.lastRepVerdict,
        lastRepIssues: [...this.lastRepIssues],
      };
    }

    const metrics = this.computeMetrics(smoothed, view, framing.visibilityScore);
    this.updateStateMachine(metrics);

    const checks = this.evaluateChecks(metrics, view);

    // Record any active-rep form errors into repIssues.
    if (this.phase !== 'standing') {
      for (const check of checks) {
        if (check.id !== 'squat-depth' && check.status === 'error') {
          this.repIssues.add(check.message);
        }
      }
    }

    const { exercise, exerciseLabel, status, headline, primaryCue } =
      this.summarizeStatus(checks);

    this.prevKneeAngle = metrics.kneeAngleDeg;

    return {
      exercise,
      exerciseLabel,
      phase: this.phase,
      view,
      status,
      headline,
      primaryCue,
      checks,
      metrics,
      repCount: this.repCount,
      goodRepCount: this.goodRepCount,
      lastRepVerdict: this.lastRepVerdict,
      lastRepIssues: [...this.lastRepIssues],
    };
  }

  private checkFraming(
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

  private computeMetrics(
    landmarks: NormalizedLandmark[],
    view: CameraView,
    visibilityScore: number
  ): PostureMetrics {
    const leftShoulder = landmarks[POSE_LANDMARKS.LEFT_SHOULDER];
    const rightShoulder = landmarks[POSE_LANDMARKS.RIGHT_SHOULDER];
    const leftHip = landmarks[POSE_LANDMARKS.LEFT_HIP];
    const rightHip = landmarks[POSE_LANDMARKS.RIGHT_HIP];
    const leftKnee = landmarks[POSE_LANDMARKS.LEFT_KNEE];
    const rightKnee = landmarks[POSE_LANDMARKS.RIGHT_KNEE];
    const leftAnkle = landmarks[POSE_LANDMARKS.LEFT_ANKLE];
    const rightAnkle = landmarks[POSE_LANDMARKS.RIGHT_ANKLE];

    if (view === 'front') {
      const leftKneeAngle = angleDeg(leftHip, leftKnee, leftAnkle);
      const rightKneeAngle = angleDeg(rightHip, rightKnee, rightAnkle);
      const kneeAngleDeg = (leftKneeAngle + rightKneeAngle) / 2;

      const shoulderMid = midpoint(leftShoulder, rightShoulder);
      const hipMid = midpoint(leftHip, rightHip);
      const kneeMid = midpoint(leftKnee, rightKnee);

      const lateralLean = angleFromVerticalDeg(hipMid, shoulderMid);
      const forwardLean =
        (Math.atan2(
          Math.abs(shoulderMid.z - hipMid.z),
          Math.max(hipMid.y - shoulderMid.y, 0.01)
        ) *
          180) /
        Math.PI;
      const torsoLeanDeg = Math.max(lateralLean, forwardLean);

      const hipBelowKneeNorm = hipMid.y - kneeMid.y;

      const ankleWidth = Math.max(Math.abs(leftAnkle.x - rightAnkle.x), 0.01);
      const kneeWidth = Math.abs(leftKnee.x - rightKnee.x);
      const kneeWidthRatio = kneeWidth / ankleWidth;

      const hipTiltDeg = Math.max(
        horizontalTiltDeg(leftHip, rightHip),
        horizontalTiltDeg(leftShoulder, rightShoulder) * 0.9
      );

      return {
        kneeAngleDeg,
        torsoLeanDeg,
        hipBelowKneeNorm,
        kneeWidthRatio,
        hipTiltDeg,
        visibilityScore,
      };
    }

    const activeShoulder = view === 'side-left' ? leftShoulder : rightShoulder;
    const activeHip = view === 'side-left' ? leftHip : rightHip;
    const activeKnee = view === 'side-left' ? leftKnee : rightKnee;
    const activeAnkle = view === 'side-left' ? leftAnkle : rightAnkle;

    const kneeAngleDeg = angleDeg(activeHip, activeKnee, activeAnkle);
    const torsoLeanDeg = angleFromVerticalDeg(activeHip, activeShoulder);
    const hipBelowKneeNorm = activeHip.y - activeKnee.y;

    return {
      kneeAngleDeg,
      torsoLeanDeg,
      hipBelowKneeNorm,
      kneeWidthRatio: 1.0,
      hipTiltDeg: 0,
      visibilityScore,
    };
  }

  private updateStateMachine(metrics: PostureMetrics): void {
    const { kneeAngleDeg, hipBelowKneeNorm } = metrics;

    if (this.phase === 'standing') {
      if (kneeAngleDeg < 148) {
        this.phase = 'descending';
        this.minKneeAngleInRep = kneeAngleDeg;
        this.maxHipBelowKneeInRep = hipBelowKneeNorm;
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    // Track extrema during an active rep.
    this.minKneeAngleInRep = Math.min(this.minKneeAngleInRep, kneeAngleDeg);
    this.maxHipBelowKneeInRep = Math.max(
      this.maxHipBelowKneeInRep,
      hipBelowKneeNorm
    );

    if (this.phase === 'descending') {
      if (this.prevKneeAngle !== null) {
        if (kneeAngleDeg - this.prevKneeAngle > 0.8) {
          this.reversalFrames += 1;
        } else if (kneeAngleDeg < this.prevKneeAngle - 0.3) {
          this.reversalFrames = 0;
        }
      }

      if (kneeAngleDeg <= 112) {
        this.phase = 'bottom';
      } else if (kneeAngleDeg < 142 && this.reversalFrames >= 2) {
        this.phase = 'bottom';
      } else if (
        this.minKneeAngleInRep < 142 &&
        kneeAngleDeg - this.minKneeAngleInRep > 4
      ) {
        this.phase = 'ascending';
      }

      if (kneeAngleDeg >= 156 && this.minKneeAngleInRep < 142) {
        this.completeRep();
      } else if (kneeAngleDeg >= 156) {
        // Minor knee bend that never entered a real rep (< 142°).
        this.phase = 'standing';
        this.repIssues.clear();
        this.reversalFrames = 0;
      }
      return;
    }

    if (this.phase === 'bottom') {
      if (kneeAngleDeg >= 156) {
        if (this.minKneeAngleInRep < 142) {
          this.completeRep();
        } else {
          this.phase = 'standing';
        }
      } else if (kneeAngleDeg - this.minKneeAngleInRep > 4) {
        this.phase = 'ascending';
      }
      return;
    }

    // this.phase === 'ascending'
    if (kneeAngleDeg >= 156) {
      this.completeRep();
    } else if (kneeAngleDeg <= 112) {
      this.phase = 'bottom';
    }
  }

  private completeRep(): void {
    this.repCount += 1;

    if (this.minKneeAngleInRep > 118 && this.maxHipBelowKneeInRep < -0.05) {
      this.repIssues.add(SHALLOW_DEPTH_ISSUE);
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

  private evaluateChecks(
    metrics: PostureMetrics,
    view: CameraView
  ): PostureCheck[] {
    const {
      kneeAngleDeg,
      torsoLeanDeg,
      kneeWidthRatio,
      hipTiltDeg,
    } = metrics;

    // 1. Back / Torso Alignment
    let torsoStatus: CheckSeverity = 'ok';
    let torsoMessage = 'Torso upright and braced';
    if (torsoLeanDeg > 48) {
      torsoStatus = 'error';
      torsoMessage = 'Excessive forward lean — lift your chest';
    } else if (torsoLeanDeg > 40) {
      torsoStatus = 'warn';
      torsoMessage = 'Slight forward lean — keep chest tall';
    }

    const torsoCheck: PostureCheck = {
      id: 'torso-lean',
      label: 'Back / Torso Alignment',
      status: torsoStatus,
      message: torsoMessage,
      valueLabel: `${Math.round(torsoLeanDeg)}°`,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
      ],
    };

    // 2. Squat Depth
    let depthStatus: CheckSeverity = 'ok';
    let depthMessage = 'Ready for next rep';
    let depthValueLabel = `${Math.round(kneeAngleDeg)}°`;

    if (this.phase === 'standing') {
      if (this.lastRepIssues.includes(SHALLOW_DEPTH_ISSUE)) {
        depthStatus = 'error';
        depthMessage = SHALLOW_DEPTH_ISSUE;
        depthValueLabel = `${Math.round(this.minKneeAngleInRep)}° min`;
      } else {
        depthStatus = 'ok';
        depthMessage = 'Ready for next rep';
      }
    } else if (this.phase === 'descending') {
      if (kneeAngleDeg <= 110) {
        depthStatus = 'ok';
        depthMessage = 'Good parallel depth';
      } else {
        depthStatus = 'ok';
        depthMessage = 'Descending...';
      }
    } else {
      // bottom or ascending
      depthValueLabel = `${Math.round(this.minKneeAngleInRep)}°`;
      const isActivelyDescending =
        this.phase === 'bottom' &&
        this.prevKneeAngle !== null &&
        kneeAngleDeg < this.prevKneeAngle - 0.5;

      if (
        this.minKneeAngleInRep <= 108 ||
        this.maxHipBelowKneeInRep >= -0.025
      ) {
        depthStatus = 'ok';
        depthMessage = 'Good parallel depth';
      } else if (isActivelyDescending) {
        depthStatus = 'ok';
        depthMessage = 'Descending...';
      } else if (this.minKneeAngleInRep <= 122) {
        depthStatus = 'warn';
        depthMessage = 'Almost parallel — go slightly deeper';
      } else {
        depthStatus = 'error';
        depthMessage = SHALLOW_DEPTH_ISSUE;
      }
    }

    const depthCheck: PostureCheck = {
      id: 'squat-depth',
      label: 'Squat Depth',
      status: depthStatus,
      message: depthMessage,
      valueLabel: depthValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
      ],
    };

    // 3. Knee Tracking
    let kneeStatus: CheckSeverity = 'ok';
    let kneeMessage = 'Knee tracking aligned';
    let kneeValueLabel =
      view === 'front' ? `${Math.round(kneeWidthRatio * 100)}%` : 'Side view';

    if (view === 'front' && kneeAngleDeg < 150) {
      if (kneeWidthRatio < 0.78) {
        kneeStatus = 'error';
        kneeMessage = 'Knees caving inward — push knees out over toes';
      } else if (kneeWidthRatio < 0.88) {
        kneeStatus = 'warn';
        kneeMessage = 'Keep knees aligned over toes';
      } else {
        kneeStatus = 'ok';
        kneeMessage = 'Knees tracking cleanly over toes';
      }
    }

    const kneeCheck: PostureCheck = {
      id: 'knee-alignment',
      label: 'Knee Tracking',
      status: kneeStatus,
      message: kneeMessage,
      valueLabel: kneeValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_KNEE,
        POSE_LANDMARKS.RIGHT_KNEE,
        POSE_LANDMARKS.LEFT_ANKLE,
        POSE_LANDMARKS.RIGHT_ANKLE,
      ],
    };

    // 4. Hip & Shoulder Level
    let symmetryStatus: CheckSeverity = 'ok';
    let symmetryMessage = 'Side view (symmetry best checked from front)';
    let symmetryValueLabel = 'Side view';

    if (view === 'front') {
      symmetryValueLabel = `${hipTiltDeg.toFixed(1)}°`;
      if (hipTiltDeg > 7) {
        symmetryStatus = 'error';
        symmetryMessage = 'Hips/shoulders uneven — balance weight evenly';
      } else if (hipTiltDeg > 4.5) {
        symmetryStatus = 'warn';
        symmetryMessage = 'Slight tilt — keep hips level';
      } else {
        symmetryStatus = 'ok';
        symmetryMessage = 'Hips and shoulders level';
      }
    }

    const symmetryCheck: PostureCheck = {
      id: 'hip-symmetry',
      label: 'Hip & Shoulder Level',
      status: symmetryStatus,
      message: symmetryMessage,
      valueLabel: symmetryValueLabel,
      affectedJoints: [
        POSE_LANDMARKS.LEFT_SHOULDER,
        POSE_LANDMARKS.RIGHT_SHOULDER,
        POSE_LANDMARKS.LEFT_HIP,
        POSE_LANDMARKS.RIGHT_HIP,
      ],
    };

    return [torsoCheck, depthCheck, kneeCheck, symmetryCheck];
  }

  private summarizeStatus(checks: PostureCheck[]): Pick<
    PostureAnalysis,
    'exercise' | 'exerciseLabel' | 'status' | 'headline' | 'primaryCue'
  > {
    const errorCheck = checks.find((c) => c.status === 'error');
    const warnCheck = checks.find((c) => c.status === 'warn');

    if (this.phase === 'standing') {
      if (this.repCount === 0) {
        if (errorCheck) {
          return {
            exercise: 'standing',
            exerciseLabel: 'Standing / Ready',
            status: 'needs-fix',
            headline: this.headlineForCheck(errorCheck),
            primaryCue: errorCheck.message,
          };
        }
        return {
          exercise: 'standing',
          exerciseLabel: 'Standing / Ready',
          status: 'ready',
          headline: 'Ready to Squat',
          primaryCue:
            'Stand tall with feet shoulder-width apart and begin your squat.',
        };
      }

      if (this.lastRepVerdict === 'needs-fix') {
        return {
          exercise: 'squat',
          exerciseLabel: 'Squat (Between Reps)',
          status: 'needs-fix',
          headline: 'Rep Needs Adjustment',
          primaryCue:
            this.lastRepIssues[0] ?? 'Focus on form for your next rep.',
        };
      }

      return {
        exercise: 'squat',
        exerciseLabel: 'Squat (Between Reps)',
        status: 'good',
        headline: 'Good Rep!',
        primaryCue: 'Solid form — lower into your next rep when ready.',
      };
    }

    const flagged = errorCheck ?? warnCheck;

    if (flagged) {
      return {
        exercise: 'squat',
        exerciseLabel: 'Squat',
        status: 'needs-fix',
        headline: this.headlineForCheck(flagged),
        primaryCue: flagged.message,
      };
    }

    let primaryCue = 'Control the descent — keep chest tall.';
    let headline = 'Good Form';
    if (this.phase === 'bottom') {
      headline = 'Good Depth!';
      primaryCue = 'Great depth — drive up through mid-foot.';
    } else if (this.phase === 'ascending') {
      primaryCue = 'Drive up strong and keep knees aligned.';
    }

    return {
      exercise: 'squat',
      exerciseLabel: 'Squat',
      status: 'good',
      headline,
      primaryCue,
    };
  }

  private headlineForCheck(check: PostureCheck): string {
    if (check.id === 'torso-lean') {
      return check.status === 'error' ? 'Fix Forward Lean' : 'Keep Chest Tall';
    }
    if (check.id === 'squat-depth') {
      return check.status === 'error'
        ? 'Squat Too Shallow'
        : 'Go Slightly Deeper';
    }
    if (check.id === 'knee-alignment') {
      return check.status === 'error'
        ? 'Push Knees Out'
        : 'Align Knees Over Toes';
    }
    if (check.id === 'hip-symmetry') {
      return check.status === 'error' ? 'Level Your Hips' : 'Balance Weight';
    }
    return 'Adjust Form';
  }
}
