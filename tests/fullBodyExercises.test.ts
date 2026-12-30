import { describe, expect, it } from 'vitest';
import { MultiExercisePostureAnalyzer } from '../src/core/multiExerciseAnalyzer';
import {
  generateSimulatedPose,
  SIMULATOR_SCENARIOS,
} from '../src/core/simulator';
import {
  PostureAnalysis,
  SimulatorScenarioId,
  StrictnessLevel,
} from '../src/core/types';

function runScenario(
  scenarioId: SimulatorScenarioId,
  durationSec = 3.5,
  fps = 30,
  options?: ConstructorParameters<typeof MultiExercisePostureAnalyzer>[0]
): PostureAnalysis[] {
  const analyzer = new MultiExercisePostureAnalyzer(options);
  const dt = 1 / fps;
  const totalFrames = Math.round(durationSec * fps);
  const results: PostureAnalysis[] = [];

  for (let i = 0; i <= totalFrames; i += 1) {
    const t = i / fps;
    const pose = generateSimulatedPose(scenarioId, t);
    results.push(analyzer.analyze(pose, dt));
  }

  return results;
}

describe('Full-Body Home-Gym Exercises (6 New Exercises)', () => {
  it('defines all 24 simulator scenarios covering all 10 trackable exercises', () => {
    expect(SIMULATOR_SCENARIOS).toHaveLength(24);
  });

  // 1. Romanian Deadlift (RDL)
  it('rdl-good: auto-detects rdl, stays good during rep, counts 1 good rep', () => {
    const frames = runScenario('rdl-good');
    const last = frames[frames.length - 1];

    const rdlFrames = frames.filter((f) => f.exercise === 'rdl');
    expect(rdlFrames.length).toBeGreaterThan(50);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);

    const activeRdl = rdlFrames.filter((f) => f.phase !== 'standing');
    expect(activeRdl.length).toBeGreaterThan(20);
    expect(activeRdl.every((f) => f.status === 'good')).toBe(true);

    expect(last.exercise).toBe('rdl');
    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
    expect(last.detectionConfidence).toBeGreaterThan(0);
  });

  it('rdl-rounded-back: auto-detects rdl, flags back-flatness error, 0 good reps', () => {
    const frames = runScenario('rdl-rounded-back');
    const last = frames[frames.length - 1];

    expect(frames.some((f) => f.exercise === 'rdl')).toBe(true);

    const backErrors = frames.filter(
      (f) =>
        f.exercise === 'rdl' &&
        f.checks.some((c) => c.id === 'back-flatness' && c.status === 'error')
    );
    expect(backErrors.length).toBeGreaterThan(10);
    expect(backErrors.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.exercise).toBe('rdl');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('rounding'))
    ).toBe(true);
  });

  // 2. Glute Bridge
  it('glute-bridge-good: auto-detects glute-bridge, stays good, counts 1 good rep', () => {
    const frames = runScenario('glute-bridge-good');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'glute-bridge')).toBe(true);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);

    const activeFrames = frames.filter((f) => f.phase !== 'standing');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('glute-bridge-low-hips: auto-detects glute-bridge, flags hip-extension error, 0 good reps', () => {
    const frames = runScenario('glute-bridge-low-hips');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'glute-bridge')).toBe(true);

    const extErrors = frames.filter((f) =>
      f.checks.some((c) => c.id === 'hip-extension' && c.status === 'error')
    );
    expect(extErrors.length).toBeGreaterThan(10);
    expect(extErrors.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('hips higher'))
    ).toBe(true);
  });

  // 3. Bent-Over Dumbbell Row
  it('row-good: auto-detects bent-over-row, stays good, counts 1 good rep', () => {
    const frames = runScenario('row-good');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'bent-over-row')).toBe(true);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);

    const activeFrames = frames.filter((f) => f.phase !== 'standing');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('row-upright-torso: auto-detects bent-over-row, flags torso-lean error, 0 good reps', () => {
    const frames = runScenario('row-upright-torso');
    const last = frames[frames.length - 1];

    const rowFrames = frames.filter((f) => f.exercise === 'bent-over-row');
    expect(rowFrames.length).toBeGreaterThan(50);

    const leanErrors = rowFrames.filter((f) =>
      f.checks.some((c) => c.id === 'torso-lean' && c.status === 'error')
    );
    expect(leanErrors.length).toBeGreaterThan(20);
    expect(leanErrors.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.exercise).toBe('bent-over-row');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('upright'))
    ).toBe(true);
  });

  // 4. Dumbbell Overhead Press
  it('press-good: auto-detects overhead-press, stays good, counts 1 good rep', () => {
    const frames = runScenario('press-good');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'overhead-press')).toBe(true);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);

    const activeFrames = frames.filter((f) => f.phase !== 'standing');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('press-back-lean: auto-detects overhead-press, flags torso-lean error, 0 good reps', () => {
    const frames = runScenario('press-back-lean');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'overhead-press')).toBe(true);

    const leanErrors = frames.filter((f) =>
      f.checks.some((c) => c.id === 'torso-lean' && c.status === 'error')
    );
    expect(leanErrors.length).toBeGreaterThan(10);
    expect(leanErrors.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('lean back'))
    ).toBe(true);
  });

  // 5. Dumbbell Lateral Raise
  it('lateral-raise-good: auto-detects lateral-raise, stays good, counts 1 good rep', () => {
    const frames = runScenario('lateral-raise-good');
    const last = frames[frames.length - 1];

    const raiseFrames = frames.filter((f) => f.exercise === 'lateral-raise');
    expect(raiseFrames.length).toBeGreaterThan(50);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);

    const activeFrames = raiseFrames.filter((f) => f.phase !== 'standing');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    expect(last.exercise).toBe('lateral-raise');
    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('lateral-raise-shrug: auto-detects lateral-raise, flags arm-symmetry shrug error, 0 good reps', () => {
    const frames = runScenario('lateral-raise-shrug');
    const last = frames[frames.length - 1];

    const raiseFrames = frames.filter((f) => f.exercise === 'lateral-raise');
    expect(raiseFrames.length).toBeGreaterThan(50);

    const shrugErrors = raiseFrames.filter((f) =>
      f.checks.some((c) => c.id === 'arm-symmetry' && c.status === 'error')
    );
    expect(shrugErrors.length).toBeGreaterThan(10);
    expect(shrugErrors.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.exercise).toBe('lateral-raise');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('shrug'))
    ).toBe(true);
  });

  // 6. Dumbbell Bicep Curl
  it('bicep-curl-good: auto-detects bicep-curl, stays good, counts 1 good rep', () => {
    const frames = runScenario('bicep-curl-good');
    const last = frames[frames.length - 1];

    const curlFrames = frames.filter((f) => f.exercise === 'bicep-curl');
    expect(curlFrames.length).toBeGreaterThan(50);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);

    const activeFrames = curlFrames.filter((f) => f.phase !== 'standing');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    expect(last.exercise).toBe('bicep-curl');
    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('bicep-curl-elbow-swing: auto-detects bicep-curl, flags elbow-pin error, 0 good reps', () => {
    const frames = runScenario('bicep-curl-elbow-swing');
    const last = frames[frames.length - 1];

    const curlFrames = frames.filter((f) => f.exercise === 'bicep-curl');
    expect(curlFrames.length).toBeGreaterThan(50);

    const pinErrors = curlFrames.filter((f) =>
      f.checks.some((c) => c.id === 'elbow-pin' && c.status === 'error')
    );
    expect(pinErrors.length).toBeGreaterThan(10);
    expect(pinErrors.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.exercise).toBe('bicep-curl');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('pinned'))
    ).toBe(true);
  });

  // Strictness scaling on new exercise & Dual-camera fusion on new exercise
  it('scales strictness and supports dual-camera fusion for new exercises', () => {
    const testAt = (strictness: StrictnessLevel) => {
      const frames = runScenario('rdl-good', 3.5, 30, {
        strictness,
        selection: 'rdl',
      });
      return frames[frames.length - 1];
    };
    expect(testAt('lenient').goodRepCount).toBe(1);
    expect(testAt('standard').goodRepCount).toBe(1);
    expect(testAt('strict').goodRepCount).toBe(1);

    const dualAnalyzer = new MultiExercisePostureAnalyzer({
      selection: 'bicep-curl',
    });
    const frontIdle = generateSimulatedPose('standing-idle', 0);
    const sideCurl = generateSimulatedPose('bicep-curl-good', 1.5);
    const dualRes = dualAnalyzer.analyzeDual(frontIdle, sideCurl, 1 / 30);
    expect(dualRes.exercise).toBe('bicep-curl');
    expect(dualRes.view).toBe('dual');
    expect(dualRes.detectionConfidence).toBe(1);
    expect(dualRes.checks.find((c) => c.id === 'curl-rom')?.source).toBe('side');
    expect(dualRes.checks.find((c) => c.id === 'arm-symmetry')?.source).toBe(
      'front'
    );
  });

  // Dedicated Better Auto-Detection Stability Test
  it('Better Auto-Detection stability: 2 full cycles of pushup-hip-sag (6.5s @ 30fps) NEVER flickers to plank between reps', () => {
    const frames = runScenario('pushup-hip-sag', 6.5, 30, {
      selection: 'auto',
    });
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'pushup')).toBe(true);
    expect(frames.some((f) => f.exercise === 'plank')).toBe(false);
    expect(last.repCount).toBe(2);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
  });
});
