import { describe, expect, it } from 'vitest';
import { MultiExercisePostureAnalyzer } from '../src/core/multiExerciseAnalyzer';
import {
  generateDualSimulatedPose,
  generateSimulatedPose,
  SIMULATOR_SCENARIOS,
} from '../src/core/simulator';
import { SquatPostureAnalyzer } from '../src/core/squatAnalyzer';
import {
  NormalizedLandmark,
  POSE_LANDMARKS,
  PostureAnalysis,
  SimulatorScenarioId,
  StrictnessLevel,
} from '../src/core/types';

function runMultiScenario(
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

function makePoseWithTorsoLean(torsoLeanDeg: number): NormalizedLandmark[] {
  const base = generateSimulatedPose('good-squat', 1.5).map((lm) => ({
    ...lm,
  }));
  const rad = (torsoLeanDeg * Math.PI) / 180;
  const torsoLen = 0.26;
  const rightHip = base[POSE_LANDMARKS.RIGHT_HIP];
  const leftHip = base[POSE_LANDMARKS.LEFT_HIP];

  base[POSE_LANDMARKS.RIGHT_SHOULDER] = {
    ...base[POSE_LANDMARKS.RIGHT_SHOULDER],
    x: rightHip.x + torsoLen * Math.sin(rad),
    y: rightHip.y - torsoLen * Math.cos(rad),
  };
  base[POSE_LANDMARKS.LEFT_SHOULDER] = {
    ...base[POSE_LANDMARKS.LEFT_SHOULDER],
    x: leftHip.x + torsoLen * Math.sin(rad),
    y: leftHip.y - torsoLen * Math.cos(rad),
  };

  return base;
}

describe('MultiExercisePostureAnalyzer', () => {
  it('defines all 24 simulator scenarios with exercise metadata', () => {
    expect(SIMULATOR_SCENARIOS).toHaveLength(24);
    const byId = Object.fromEntries(SIMULATOR_SCENARIOS.map((s) => [s.id, s]));
    expect(byId['pushup-good'].exercise).toBe('pushup');
    expect(byId['pushup-hip-sag'].exercise).toBe('pushup');
    expect(byId['plank-good'].exercise).toBe('plank');
    expect(byId['plank-hip-sag'].exercise).toBe('plank');
    expect(byId['lunge-good'].exercise).toBe('lunge');
    expect(byId['lunge-forward-lean'].exercise).toBe('lunge');
  });

  it('pushup-good: auto-detects pushup, stays good, counts 1 rep and 1 good rep', () => {
    const frames = runMultiScenario('pushup-good');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'pushup')).toBe(true);
    expect(frames.every((f) => f.view === 'side-right')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);

    const activeFrames = frames.filter((f) => f.phase !== 'standing');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    const minElbow = Math.min(
      ...frames.map((f) => f.metrics.elbowAngleDeg ?? 180)
    );
    expect(minElbow).toBeLessThan(95);

    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('pushup-hip-sag: auto-detects pushup, flags body-line hip sag, 0 good reps', () => {
    const frames = runMultiScenario('pushup-hip-sag');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'pushup')).toBe(true);

    const sagErrorFrames = frames.filter((f) =>
      f.checks.some(
        (c) =>
          c.id === 'body-line' &&
          c.status === 'error' &&
          c.message.toLowerCase().includes('sag')
      )
    );
    expect(sagErrorFrames.length).toBeGreaterThan(20);
    expect(sagErrorFrames.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('sag'))
    ).toBe(true);
  });

  it('plank-good: auto-detects plank, stays good, accumulates holdSeconds and goodHoldSeconds', () => {
    const frames = runMultiScenario('plank-good', 2.0, 30);
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'plank')).toBe(true);
    expect(frames.every((f) => f.phase === 'holding')).toBe(true);
    expect(frames.every((f) => f.status === 'good')).toBe(true);
    expect(
      frames.every(
        (f) => f.checks.length === 4 && f.checks.every((c) => c.status === 'ok')
      )
    ).toBe(true);

    expect(last.holdSeconds).toBeCloseTo(2.0 + 1 / 30, 1);
    expect(last.goodHoldSeconds).toBeCloseTo(last.holdSeconds ?? 0, 5);
  });

  it('plank-hip-sag: auto-detects plank, flags body-line hip sag, 0 goodHoldSeconds', () => {
    const frames = runMultiScenario('plank-hip-sag', 2.0, 30);
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'plank')).toBe(true);
    expect(frames.every((f) => f.phase === 'holding')).toBe(true);
    expect(frames.every((f) => f.status === 'needs-fix')).toBe(true);
    expect(
      frames.every((f) =>
        f.checks.some(
          (c) =>
            c.id === 'body-line' &&
            c.status === 'error' &&
            c.message.toLowerCase().includes('sag')
        )
      )
    ).toBe(true);

    expect(last.holdSeconds).toBeGreaterThan(1.5);
    expect(last.goodHoldSeconds).toBe(0);
  });

  it('lunge-good: auto-detects lunge, stays good, counts 1 rep and 1 good rep', () => {
    const frames = runMultiScenario('lunge-good');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'lunge')).toBe(true);
    expect(frames.every((f) => f.view === 'side-right')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);

    const activeFrames = frames.filter((f) => f.phase !== 'standing');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    const minKnee = Math.min(...frames.map((f) => f.metrics.kneeAngleDeg));
    expect(minKnee).toBeLessThan(100);

    expect(last.phase).toBe('standing');
    expect(last.status).toBe('good');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('lunge-forward-lean: auto-detects lunge, flags torso-lean error', () => {
    const frames = runMultiScenario('lunge-forward-lean');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.exercise === 'lunge')).toBe(true);

    const leanErrorFrames = frames.filter((f) =>
      f.checks.some((c) => c.id === 'torso-lean' && c.status === 'error')
    );
    expect(leanErrorFrames.length).toBeGreaterThan(10);
    expect(leanErrorFrames.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('forward'))
    ).toBe(true);
  });

  it('delegates squat scenarios cleanly via auto-detection', () => {
    const frames = runMultiScenario('good-squat');
    const last = frames[frames.length - 1];
    expect(frames.some((f) => f.exercise === 'squat')).toBe(true);
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
  });

  it('scales thresholds across lenient, standard, and strict levels for borderline torso lean (~44°)', () => {
    const pose44 = makePoseWithTorsoLean(44);

    const analyzeAtStrictness = (level: StrictnessLevel) => {
      const squat = new SquatPostureAnalyzer({
        smoothingAlpha: 1,
        strictness: level,
      });
      const squatRes = squat.analyze(pose44);

      const multi = new MultiExercisePostureAnalyzer({
        smoothingAlpha: 1,
        strictness: level,
        selection: 'squat',
      });
      const multiRes = multi.analyze(pose44);
      return { squatRes, multiRes };
    };

    const lenient = analyzeAtStrictness('lenient');
    const standard = analyzeAtStrictness('standard');
    const strict = analyzeAtStrictness('strict');

    // ~44°: ok in lenient (warn > 47), warn/needs-fix in standard (warn > 40), error in strict (error > 42)
    expect(
      lenient.squatRes.checks.find((c) => c.id === 'torso-lean')?.status
    ).toBe('ok');
    expect(lenient.squatRes.status).toBe('good');
    expect(
      lenient.multiRes.checks.find((c) => c.id === 'torso-lean')?.status
    ).toBe('ok');

    expect(
      standard.squatRes.checks.find((c) => c.id === 'torso-lean')?.status
    ).toBe('warn');
    expect(standard.squatRes.status).toBe('needs-fix');
    expect(
      standard.multiRes.checks.find((c) => c.id === 'torso-lean')?.status
    ).toBe('warn');
    expect(standard.multiRes.status).toBe('needs-fix');

    expect(
      strict.squatRes.checks.find((c) => c.id === 'torso-lean')?.status
    ).toBe('error');
    expect(strict.squatRes.status).toBe('needs-fix');
    expect(
      strict.multiRes.checks.find((c) => c.id === 'torso-lean')?.status
    ).toBe('error');

    // Verify dynamic setStrictness / getStrictness
    const dynamicAnalyzer = new MultiExercisePostureAnalyzer({
      smoothingAlpha: 1,
      selection: 'squat',
    });
    expect(dynamicAnalyzer.getStrictness()).toBe('standard');
    dynamicAnalyzer.setStrictness('lenient');
    expect(dynamicAnalyzer.getStrictness()).toBe('lenient');
    expect(
      dynamicAnalyzer
        .analyze(pose44)
        .checks.find((c) => c.id === 'torso-lean')?.status
    ).toBe('ok');
  });

  it('supports manual exercise selection override via setSelection/getSelection', () => {
    const analyzer = new MultiExercisePostureAnalyzer({
      selection: 'pushup',
    });
    expect(analyzer.getSelection()).toBe('pushup');

    // Even when fed a plank pose, forced selection keeps exercise as 'pushup'
    const plankPose = generateSimulatedPose('plank-good', 0.5);
    const forcedPushup = analyzer.analyze(plankPose);
    expect(forcedPushup.exercise).toBe('pushup');

    analyzer.setSelection('plank');
    expect(analyzer.getSelection()).toBe('plank');
    const forcedPlank = analyzer.analyze(
      generateSimulatedPose('pushup-good', 0.5),
      1 / 30
    );
    expect(forcedPlank.exercise).toBe('plank');
    expect(forcedPlank.phase).toBe('holding');

    // Resetting restores clean counters while keeping selection
    analyzer.reset();
    expect(analyzer.getSelection()).toBe('plank');
    const afterReset = analyzer.analyze(plankPose, 0.1);
    expect(afterReset.holdSeconds).toBeCloseTo(0.1, 4);
  });

  it('supports dual-camera fusion for squat and non-squat exercises', () => {
    const analyzer = new MultiExercisePostureAnalyzer();

    // Dual squat delegation
    for (let i = 0; i <= 105; i += 1) {
      const t = i / 30;
      const { front, side } = generateDualSimulatedPose('dual-good-squat', t);
      const res = analyzer.analyzeDual(front, side, 1 / 30);
      expect(res.view).toBe('dual');
      expect(res.activeCameras).toEqual({ front: true, side: true });
    }

    analyzer.reset();

    // Dual pushup fusion (front pose + side pushup pose)
    const frontPose = generateSimulatedPose('standing-idle', 0);
    const sidePushup = generateSimulatedPose('pushup-good', 0.5);
    const dualPushup = analyzer.analyzeDual(frontPose, sidePushup, 1 / 30);
    expect(dualPushup.exercise).toBe('pushup');
    expect(dualPushup.view).toBe('dual');
    expect(dualPushup.activeCameras).toEqual({ front: true, side: true });
    expect(dualPushup.checks.find((c) => c.id === 'body-line')?.source).toBe(
      'side'
    );
    expect(
      dualPushup.checks.find((c) => c.id === 'elbow-position')?.source
    ).toBe('front');
  });
});
