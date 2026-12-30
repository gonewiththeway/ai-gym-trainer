import type {
  ExerciseProgram,
  ProgramStep,
  RepRecord,
  SavedSetRecord,
} from '../core/types';

export const HISTORY_STORAGE_KEY = 'posturecheck.history.v1';
export const PROGRAMS_STORAGE_KEY = 'posturecheck.programs.v1';
const MAX_HISTORY_RECORDS = 100;

export const BUILT_IN_PROGRAMS: ExerciseProgram[] = [
  {
    id: 'builtin-full-body-dumbbell',
    name: 'Full Body Dumbbell',
    description: 'Balanced 6-move strength circuit covering legs, push, pull, arms, and core.',
    isBuiltIn: true,
    createdAtIso: '2026-01-01T00:00:00.000Z',
    steps: [
      { id: 'fb-squat', exercise: 'squat', sets: 3, targetReps: 10 },
      { id: 'fb-row', exercise: 'bent-over-row', sets: 3, targetReps: 10 },
      { id: 'fb-press', exercise: 'overhead-press', sets: 3, targetReps: 10 },
      { id: 'fb-rdl', exercise: 'rdl', sets: 3, targetReps: 10 },
      { id: 'fb-curl', exercise: 'bicep-curl', sets: 3, targetReps: 10 },
      {
        id: 'fb-plank',
        exercise: 'plank',
        sets: 2,
        targetReps: 0,
        targetHoldSec: 30,
      },
    ],
  },
  {
    id: 'builtin-bodyweight-express',
    name: 'Bodyweight Express',
    description: 'Zero-equipment home workout targeting lower body, chest, glutes, and core.',
    isBuiltIn: true,
    createdAtIso: '2026-01-01T00:00:00.000Z',
    steps: [
      { id: 'bw-squat', exercise: 'squat', sets: 3, targetReps: 12 },
      { id: 'bw-pushup', exercise: 'pushup', sets: 3, targetReps: 10 },
      { id: 'bw-lunge', exercise: 'lunge', sets: 3, targetReps: 10 },
      { id: 'bw-bridge', exercise: 'glute-bridge', sets: 3, targetReps: 12 },
      {
        id: 'bw-plank',
        exercise: 'plank',
        sets: 2,
        targetReps: 0,
        targetHoldSec: 30,
      },
    ],
  },
  {
    id: 'builtin-upper-body-dumbbells',
    name: 'Upper Body Dumbbells',
    description: 'Focused upper-body hypertrophy block for chest, back, shoulders, and arms.',
    isBuiltIn: true,
    createdAtIso: '2026-01-01T00:00:00.000Z',
    steps: [
      { id: 'ub-pushup', exercise: 'pushup', sets: 3, targetReps: 10 },
      { id: 'ub-row', exercise: 'bent-over-row', sets: 3, targetReps: 10 },
      { id: 'ub-press', exercise: 'overhead-press', sets: 3, targetReps: 10 },
      { id: 'ub-raise', exercise: 'lateral-raise', sets: 3, targetReps: 12 },
      { id: 'ub-curl', exercise: 'bicep-curl', sets: 3, targetReps: 12 },
    ],
  },
];

const memoryFallback = new Map<string, string>();

interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function getAvailableStorage(): StorageAdapter | null {
  try {
    const candidate =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof globalThis !== 'undefined' && 'localStorage' in globalThis
          ? (globalThis as { localStorage?: StorageAdapter }).localStorage
          : undefined;

    if (
      candidate &&
      typeof candidate.getItem === 'function' &&
      typeof candidate.setItem === 'function' &&
      typeof candidate.removeItem === 'function'
    ) {
      const probeKey = '__posturecheck_storage_probe__';
      candidate.setItem(probeKey, '1');
      candidate.removeItem(probeKey);
      return candidate;
    }
  } catch {
    // Fallback to in-memory storage when localStorage is blocked/unavailable
  }
  return null;
}

function readRaw(key: string): string | null {
  const storage = getAvailableStorage();
  if (storage) {
    try {
      return storage.getItem(key);
    } catch {
      // Fall through to memory fallback
    }
  }
  return memoryFallback.get(key) ?? null;
}

function writeRaw(key: string, value: string): void {
  const storage = getAvailableStorage();
  if (storage) {
    try {
      storage.setItem(key, value);
      return;
    } catch {
      // Fall through to memory fallback
    }
  }
  memoryFallback.set(key, value);
}

function removeRaw(key: string): void {
  const storage = getAvailableStorage();
  if (storage) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage removal errors
    }
  }
  memoryFallback.delete(key);
}

function createId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now()}-${rand}`;
}

function cloneRepLog(repLog: RepRecord[]): RepRecord[] {
  return repLog.map((rep) => ({
    ...rep,
    issues: Array.isArray(rep.issues) ? [...rep.issues] : [],
  }));
}

function cloneProgramSteps(steps: ProgramStep[]): ProgramStep[] {
  return steps.map((step) => ({ ...step }));
}

function cloneProgram(program: ExerciseProgram): ExerciseProgram {
  return {
    ...program,
    steps: cloneProgramSteps(program.steps),
  };
}

export function loadWorkoutHistory(): SavedSetRecord[] {
  const raw = readRaw(HISTORY_STORAGE_KEY);
  if (!raw) return [];

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is SavedSetRecord =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as SavedSetRecord).id === 'string' &&
          typeof (item as SavedSetRecord).savedAtIso === 'string'
      )
      .map((item) => ({
        ...item,
        exercises: Array.isArray(item.exercises) ? [...item.exercises] : [],
        topFixes: Array.isArray(item.topFixes)
          ? item.topFixes.map((f) => ({ ...f }))
          : [],
        repLog: Array.isArray(item.repLog) ? cloneRepLog(item.repLog) : [],
      }));
  } catch {
    return [];
  }
}

export function saveWorkoutSet(
  record: Omit<SavedSetRecord, 'id' | 'savedAtIso'>
): SavedSetRecord {
  const saved: SavedSetRecord = {
    ...record,
    id: createId('set'),
    savedAtIso: new Date().toISOString(),
    exercises: [...record.exercises],
    topFixes: record.topFixes.map((f) => ({ ...f })),
    repLog: cloneRepLog(record.repLog),
  };

  const existing = loadWorkoutHistory();
  const next = [saved, ...existing].slice(0, MAX_HISTORY_RECORDS);
  writeRaw(HISTORY_STORAGE_KEY, JSON.stringify(next));
  return saved;
}

export function deleteWorkoutSet(id: string): void {
  const existing = loadWorkoutHistory();
  const next = existing.filter((item) => item.id !== id);
  writeRaw(HISTORY_STORAGE_KEY, JSON.stringify(next));
}

export function clearWorkoutHistory(): void {
  removeRaw(HISTORY_STORAGE_KEY);
}

function loadCustomPrograms(): ExerciseProgram[] {
  const raw = readRaw(PROGRAMS_STORAGE_KEY);
  if (!raw) return [];

  const builtInIds = new Set(BUILT_IN_PROGRAMS.map((p) => p.id));

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is ExerciseProgram =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as ExerciseProgram).id === 'string' &&
          !builtInIds.has((item as ExerciseProgram).id) &&
          typeof (item as ExerciseProgram).name === 'string' &&
          Array.isArray((item as ExerciseProgram).steps)
      )
      .map((item) => ({
        ...item,
        isBuiltIn: false,
        steps: cloneProgramSteps(item.steps),
      }));
  } catch {
    return [];
  }
}

export function loadPrograms(): ExerciseProgram[] {
  const builtIns = BUILT_IN_PROGRAMS.map(cloneProgram);
  const custom = loadCustomPrograms().map(cloneProgram);
  return [...builtIns, ...custom];
}

export function saveCustomProgram(input: {
  name: string;
  description: string;
  steps: ProgramStep[];
}): ExerciseProgram {
  const cleanName = input.name.trim() || 'Custom Program';
  const cleanDesc =
    input.description.trim() || 'Custom home-gym routine.';

  const sanitizedSteps: ProgramStep[] = input.steps.map((step, index) => ({
    id: step.id || createId(`step-${index}`),
    exercise: step.exercise,
    sets: Math.max(1, Math.round(step.sets || 1)),
    targetReps: Math.max(0, Math.round(step.targetReps ?? 0)),
    ...(step.targetHoldSec !== undefined
      ? { targetHoldSec: Math.max(5, Math.round(step.targetHoldSec)) }
      : {}),
  }));

  const program: ExerciseProgram = {
    id: createId('prog'),
    name: cleanName,
    description: cleanDesc,
    isBuiltIn: false,
    createdAtIso: new Date().toISOString(),
    steps: sanitizedSteps,
  };

  const custom = loadCustomPrograms();
  const next = [...custom, program];
  writeRaw(PROGRAMS_STORAGE_KEY, JSON.stringify(next));
  return cloneProgram(program);
}

export function deleteCustomProgram(id: string): void {
  if (BUILT_IN_PROGRAMS.some((p) => p.id === id)) {
    return;
  }
  const custom = loadCustomPrograms();
  const next = custom.filter((p) => p.id !== id);
  writeRaw(PROGRAMS_STORAGE_KEY, JSON.stringify(next));
}
