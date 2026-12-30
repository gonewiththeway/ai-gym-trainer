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

export type TrackableExercise =
  | 'squat'
  | 'lunge'
  | 'rdl'
  | 'glute-bridge'
  | 'pushup'
  | 'bent-over-row'
  | 'overhead-press'
  | 'lateral-raise'
  | 'bicep-curl'
  | 'plank';

export type ExerciseType = 'none' | 'standing' | TrackableExercise;

export type ExerciseSelection = 'auto' | TrackableExercise;

export type BodyPartCategory =
  | 'Legs & Glutes'
  | 'Chest'
  | 'Back'
  | 'Shoulders'
  | 'Arms'
  | 'Core';

export type EquipmentType = 'Bodyweight' | 'Dumbbells' | 'Bodyweight / Dumbbells';

export interface ExerciseMetadata {
  id: TrackableExercise;
  name: string;
  bodyPart: BodyPartCategory;
  equipment: EquipmentType;
  isHold: boolean;
  defaultReps: number;
  defaultHoldSec?: number;
  recommendedView: 'Side' | 'Front' | 'Front or Side';
  shortCue: string;
}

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
  | 'front-knee-track'
  | 'hinge-depth'
  | 'back-flatness'
  | 'hip-extension'
  | 'row-pull'
  | 'press-lockout'
  | 'raise-height'
  | 'curl-rom'
  | 'elbow-pin'
  | 'arm-symmetry';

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
  hipAngleDeg?: number;
  shoulderAngleDeg?: number;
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
  detectionConfidence?: number;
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
  | 'lunge-forward-lean'
  | 'rdl-good'
  | 'rdl-rounded-back'
  | 'glute-bridge-good'
  | 'glute-bridge-low-hips'
  | 'row-good'
  | 'row-upright-torso'
  | 'press-good'
  | 'press-back-lean'
  | 'lateral-raise-good'
  | 'lateral-raise-shrug'
  | 'bicep-curl-good'
  | 'bicep-curl-elbow-swing';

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

export interface RepRecord {
  repNumber: number;
  exercise: TrackableExercise;
  exerciseName: string;
  verdict: 'good' | 'needs-fix';
  issues: string[];
  timestampMs: number;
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
  repLog: RepRecord[];
}

export interface SavedSetRecord {
  id: string;
  savedAtIso: string;
  programId?: string;
  programName?: string;
  exercises: string[];
  durationSec: number;
  totalReps: number;
  goodReps: number;
  holdSeconds: number;
  goodHoldSeconds: number;
  goodFormPct: number;
  topFixes: Array<{ issue: string; count: number }>;
  repLog: RepRecord[];
}

export interface ProgramStep {
  id: string;
  exercise: TrackableExercise;
  sets: number;
  targetReps: number;
  targetHoldSec?: number;
}

export interface ExerciseProgram {
  id: string;
  name: string;
  description: string;
  isBuiltIn?: boolean;
  createdAtIso: string;
  steps: ProgramStep[];
}
