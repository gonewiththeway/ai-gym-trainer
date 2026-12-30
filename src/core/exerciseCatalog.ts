import type {
  BodyPartCategory,
  ExerciseMetadata,
  TrackableExercise,
} from './types';

export const BODY_PART_ORDER: ReadonlyArray<BodyPartCategory> = [
  'Legs & Glutes',
  'Chest',
  'Back',
  'Shoulders',
  'Arms',
  'Core',
];

export const EXERCISE_CATALOG: ReadonlyArray<ExerciseMetadata> = [
  {
    id: 'squat',
    name: 'Squat',
    bodyPart: 'Legs & Glutes',
    equipment: 'Bodyweight / Dumbbells',
    isHold: false,
    defaultReps: 10,
    recommendedView: 'Front or Side',
    shortCue: 'Chest tall, hips to parallel, knees over toes.',
  },
  {
    id: 'lunge',
    name: 'Lunge',
    bodyPart: 'Legs & Glutes',
    equipment: 'Bodyweight / Dumbbells',
    isHold: false,
    defaultReps: 10,
    recommendedView: 'Side',
    shortCue: 'Torso upright, drop back knee toward 90°.',
  },
  {
    id: 'rdl',
    name: 'Romanian Deadlift (RDL)',
    bodyPart: 'Legs & Glutes',
    equipment: 'Dumbbells',
    isHold: false,
    defaultReps: 10,
    recommendedView: 'Side',
    shortCue: 'Push hips back, soft knees, keep back flat.',
  },
  {
    id: 'glute-bridge',
    name: 'Glute Bridge',
    bodyPart: 'Legs & Glutes',
    equipment: 'Bodyweight / Dumbbells',
    isHold: false,
    defaultReps: 12,
    recommendedView: 'Side',
    shortCue: 'Drive through heels to a straight shoulder-knee line.',
  },
  {
    id: 'pushup',
    name: 'Push-up',
    bodyPart: 'Chest',
    equipment: 'Bodyweight',
    isHold: false,
    defaultReps: 10,
    recommendedView: 'Side',
    shortCue: 'Straight plank line, lower chest near floor.',
  },
  {
    id: 'bent-over-row',
    name: 'Bent-Over Row',
    bodyPart: 'Back',
    equipment: 'Dumbbells',
    isHold: false,
    defaultReps: 10,
    recommendedView: 'Side',
    shortCue: 'Hold 45° hinge, pull elbows back past ribs.',
  },
  {
    id: 'overhead-press',
    name: 'Overhead Press',
    bodyPart: 'Shoulders',
    equipment: 'Dumbbells',
    isHold: false,
    defaultReps: 10,
    recommendedView: 'Front or Side',
    shortCue: 'Brace core, press straight overhead without leaning back.',
  },
  {
    id: 'lateral-raise',
    name: 'Lateral Raise',
    bodyPart: 'Shoulders',
    equipment: 'Dumbbells',
    isHold: false,
    defaultReps: 12,
    recommendedView: 'Front',
    shortCue: 'Raise arms evenly to shoulder height without shrugging.',
  },
  {
    id: 'bicep-curl',
    name: 'Bicep Curl',
    bodyPart: 'Arms',
    equipment: 'Dumbbells',
    isHold: false,
    defaultReps: 12,
    recommendedView: 'Side',
    shortCue: 'Keep elbows pinned at your sides, full curl without swinging.',
  },
  {
    id: 'plank',
    name: 'Plank',
    bodyPart: 'Core',
    equipment: 'Bodyweight',
    isHold: true,
    defaultReps: 0,
    defaultHoldSec: 30,
    recommendedView: 'Side',
    shortCue: 'Shoulders over elbows, squeeze core for a straight line.',
  },
];

export const EXERCISE_BY_ID: Record<TrackableExercise, ExerciseMetadata> =
  EXERCISE_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<TrackableExercise, ExerciseMetadata>
  );

export function getExerciseMeta(id: TrackableExercise): ExerciseMetadata {
  return EXERCISE_BY_ID[id];
}

export function getExercisesByBodyPart(): Array<{
  bodyPart: BodyPartCategory;
  exercises: ExerciseMetadata[];
}> {
  return BODY_PART_ORDER.map((bodyPart) => ({
    bodyPart,
    exercises: EXERCISE_CATALOG.filter((ex) => ex.bodyPart === bodyPart),
  }));
}
