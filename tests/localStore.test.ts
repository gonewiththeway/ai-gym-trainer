import { beforeEach, describe, expect, it } from 'vitest';
import type { RepRecord } from '../src/core/types';
import {
  BUILT_IN_PROGRAMS,
  clearWorkoutHistory,
  deleteCustomProgram,
  deleteWorkoutSet,
  loadPrograms,
  loadWorkoutHistory,
  saveCustomProgram,
  saveWorkoutSet,
} from '../src/storage/localStore';

function makeSampleRepLog(): RepRecord[] {
  return [
    {
      repNumber: 1,
      exercise: 'squat',
      exerciseName: 'Squat',
      verdict: 'good',
      issues: [],
      timestampMs: 1200,
    },
    {
      repNumber: 2,
      exercise: 'squat',
      exerciseName: 'Squat',
      verdict: 'needs-fix',
      issues: ['Keep chest up (torso leaned forward)'],
      timestampMs: 3900,
    },
  ];
}

describe('localStore', () => {
  beforeEach(() => {
    clearWorkoutHistory();
    for (const prog of loadPrograms()) {
      if (!prog.isBuiltIn) {
        deleteCustomProgram(prog.id);
      }
    }
  });

  it('saves and loads workout sets with complete repLog in newest-first order', () => {
    const repLog = makeSampleRepLog();
    const first = saveWorkoutSet({
      exercises: ['Squat'],
      durationSec: 32,
      totalReps: 2,
      goodReps: 1,
      holdSeconds: 0,
      goodHoldSeconds: 0,
      goodFormPct: 50,
      topFixes: [{ issue: 'Keep chest up (torso leaned forward)', count: 1 }],
      repLog,
    });

    const second = saveWorkoutSet({
      programId: 'builtin-full-body-dumbbell',
      programName: 'Full Body Dumbbell',
      exercises: ['Romanian Deadlift (RDL)'],
      durationSec: 45,
      totalReps: 10,
      goodReps: 9,
      holdSeconds: 0,
      goodHoldSeconds: 0,
      goodFormPct: 90,
      topFixes: [{ issue: 'Keep back flat', count: 1 }],
      repLog: [
        {
          repNumber: 1,
          exercise: 'rdl',
          exerciseName: 'Romanian Deadlift (RDL)',
          verdict: 'good',
          issues: [],
          timestampMs: 1500,
        },
      ],
    });

    expect(first.id).toBeTruthy();
    expect(first.savedAtIso).toMatch(/^\d{4}-\d{2}-\d{2}T/);

    const history = loadWorkoutHistory();
    expect(history).toHaveLength(2);
    expect(history[0].id).toBe(second.id);
    expect(history[0].programName).toBe('Full Body Dumbbell');
    expect(history[1].id).toBe(first.id);
    expect(history[1].repLog).toEqual(repLog);
  });

  it('caps saved workout history at the newest 100 sets', () => {
    for (let i = 1; i <= 105; i += 1) {
      saveWorkoutSet({
        exercises: ['Squat'],
        durationSec: i,
        totalReps: 1,
        goodReps: 1,
        holdSeconds: 0,
        goodHoldSeconds: 0,
        goodFormPct: 100,
        topFixes: [],
        repLog: [
          {
            repNumber: 1,
            exercise: 'squat',
            exerciseName: 'Squat',
            verdict: 'good',
            issues: [],
            timestampMs: i * 1000,
          },
        ],
      });
    }

    const history = loadWorkoutHistory();
    expect(history).toHaveLength(100);
    expect(history[0].durationSec).toBe(105);
    expect(history[99].durationSec).toBe(6);
  });

  it('deletes a single workout set and clears all workout history', () => {
    const a = saveWorkoutSet({
      exercises: ['Squat'],
      durationSec: 20,
      totalReps: 5,
      goodReps: 5,
      holdSeconds: 0,
      goodHoldSeconds: 0,
      goodFormPct: 100,
      topFixes: [],
      repLog: [],
    });
    const b = saveWorkoutSet({
      exercises: ['Push-up'],
      durationSec: 25,
      totalReps: 8,
      goodReps: 6,
      holdSeconds: 0,
      goodHoldSeconds: 0,
      goodFormPct: 75,
      topFixes: [{ issue: 'Keep hips level', count: 2 }],
      repLog: [],
    });

    deleteWorkoutSet(a.id);
    let history = loadWorkoutHistory();
    expect(history).toHaveLength(1);
    expect(history[0].id).toBe(b.id);

    clearWorkoutHistory();
    history = loadWorkoutHistory();
    expect(history).toEqual([]);
  });

  it('loads the 3 built-in home-gym programs with expected exercises', () => {
    expect(BUILT_IN_PROGRAMS).toHaveLength(3);
    const programs = loadPrograms();
    expect(programs).toHaveLength(3);

    const names = programs.map((p) => p.name);
    expect(names).toEqual([
      'Full Body Dumbbell',
      'Bodyweight Express',
      'Upper Body Dumbbells',
    ]);
    expect(programs.every((p) => p.isBuiltIn)).toBe(true);

    const fullBody = programs[0];
    expect(fullBody.steps.map((s) => s.exercise)).toEqual([
      'squat',
      'bent-over-row',
      'overhead-press',
      'rdl',
      'bicep-curl',
      'plank',
    ]);
    expect(fullBody.steps[5].targetHoldSec).toBe(30);
  });

  it('saves and deletes custom programs while protecting built-in programs', () => {
    const custom = saveCustomProgram({
      name: 'Back & Biceps Quickie',
      description: 'Pulling supersets',
      steps: [
        { id: 's1', exercise: 'bent-over-row', sets: 4, targetReps: 10 },
        { id: 's2', exercise: 'bicep-curl', sets: 3, targetReps: 12 },
      ],
    });

    expect(custom.isBuiltIn).toBe(false);
    expect(custom.steps).toHaveLength(2);

    let allPrograms = loadPrograms();
    expect(allPrograms).toHaveLength(4);
    expect(allPrograms[3].id).toBe(custom.id);
    expect(allPrograms[3].name).toBe('Back & Biceps Quickie');

    // Attempt to delete a built-in program — must be ignored
    const builtInId = BUILT_IN_PROGRAMS[0].id;
    deleteCustomProgram(builtInId);
    allPrograms = loadPrograms();
    expect(allPrograms.some((p) => p.id === builtInId)).toBe(true);
    expect(allPrograms).toHaveLength(4);

    // Delete custom program — succeeds
    deleteCustomProgram(custom.id);
    allPrograms = loadPrograms();
    expect(allPrograms).toHaveLength(3);
    expect(allPrograms.some((p) => p.id === custom.id)).toBe(false);
  });
});
