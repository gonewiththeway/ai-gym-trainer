export interface NormalizedLandmark {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export const POSE_LANDMARKS = {
  NOSE: 0,
  LEFT_EYE_INNER: 1,
  LEFT_EYE: 2,
  LEFT_EYE_OUTER: 3,
  RIGHT_EYE_INNER: 4,
  RIGHT_EYE: 5,
  RIGHT_EYE_OUTER: 6,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  MOUTH_LEFT: 9,
  MOUTH_RIGHT: 10,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_THUMB: 21,
  RIGHT_THUMB: 22,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT_INDEX: 31,
  RIGHT_FOOT_INDEX: 32,
} as const;

export type ExerciseType =
  | 'none'
  | 'standing'
  | 'squat'
  | 'pushup'
  | 'plank'
  | 'lunge';

export type ExerciseSelection = 'auto' | 'squat' | 'pushup' | 'plank' | 'lunge';

export type StrictnessLevel = 'lenient' | 'standard' | 'strict';

export type SquatPhase =
  | 'standing'
  | 'descending'
  | 'bottom'
  | 'ascending'
  | 'holding';

export type CameraView = 'front' | 'side-left' | 'side-right' | 'dual';

export type PostureStatus =
  | 'no-person'
  | 'adjust-framing'
  | 'ready'
  | 'good'
  | 'needs-fix';

export type CheckSeverity = 'ok' | 'warn' | 'error';

export type PostureCheckId =
  | 'torso-lean'
  | 'squat-depth'
  | 'knee-alignment'
  | 'hip-symmetry'
  | 'body-line'
  | 'pushup-depth'
  | 'elbow-position'
  | 'head-alignment'
  | 'shoulder-stack'
  | 'lunge-depth'
  | 'front-knee-track';

export type CheckSource = 'front' | 'side' | 'single';

export interface PostureCheck {
  id: PostureCheckId;
  label: string;
  status: CheckSeverity;
  message: string;
  valueLabel: string;
  affectedJoints: number[];
  source?: CheckSource;
}

export interface PostureMetrics {
  kneeAngleDeg: number;
  torsoLeanDeg: number;
  hipBelowKneeNorm: number;
  kneeWidthRatio: number;
  hipTiltDeg: number;
  visibilityScore: number;
  elbowAngleDeg?: number;
  bodyLineDeg?: number;
}

export interface PostureAnalysis {
  exercise: ExerciseType;
  exerciseLabel: string;
  phase: SquatPhase;
  view: CameraView;
  status: PostureStatus;
  headline: string;
  primaryCue: string;
  checks: PostureCheck[];
  metrics: PostureMetrics;
  repCount: number;
  goodRepCount: number;
  lastRepVerdict: 'none' | 'good' | 'needs-fix';
  lastRepIssues: string[];
  holdSeconds?: number;
  goodHoldSeconds?: number;
  activeCameras?: {
    front: boolean;
    side: boolean;
  };
}

export type SimulatorScenarioId =
  | 'good-squat'
  | 'forward-lean'
  | 'knee-valgus'
  | 'shallow-squat'
  | 'uneven-hips'
  | 'standing-idle'
  | 'pushup-good'
  | 'pushup-hip-sag'
  | 'plank-good'
  | 'plank-hip-sag'
  | 'lunge-good'
  | 'lunge-forward-lean';

export interface SimulatorScenario {
  id: SimulatorScenarioId;
  name: string;
  description: string;
  view: CameraView;
  exercise: ExerciseType;
  expectedStatus: 'good' | 'needs-fix' | 'ready';
}

export type DualSimulatorScenarioId =
  | 'dual-good-squat'
  | 'dual-lean-and-valgus'
  | 'dual-shallow-and-tilt'
  | 'dual-standing-idle';

export interface DualSimulatorScenario {
  id: DualSimulatorScenarioId;
  name: string;
  description: string;
  expectedStatus: 'good' | 'needs-fix' | 'ready';
}

export interface DualPoseFrame {
  front: NormalizedLandmark[];
  side: NormalizedLandmark[];
}

export interface BadRepSnapshot {
  id: string;
  exerciseLabel: string;
  repNumber: number;
  timestampMs: number;
  issues: string[];
  dataUrl: string;
}

export interface SetSummaryData {
  exercises: string[];
  durationSec: number;
  totalReps: number;
  goodReps: number;
  holdSeconds: number;
  goodHoldSeconds: number;
  goodFormPct: number;
  topFixes: Array<{ issue: string; count: number }>;
  snapshots: BadRepSnapshot[];
}
