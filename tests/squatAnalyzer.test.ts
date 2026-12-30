import { describe, expect, it } from 'vitest';
import {
  angleDeg,
  angleFromVerticalDeg,
  clamp,
  detectCameraView,
  distance2D,
  horizontalTiltDeg,
  lerp,
  midpoint,
} from '../src/core/geometry';
import {
  DUAL_SIMULATOR_SCENARIOS,
  generateDualSimulatedPose,
  generateSimulatedPose,
  SIMULATOR_SCENARIOS,
} from '../src/core/simulator';
import { LandmarkSmoother } from '../src/core/smoother';
import { SquatPostureAnalyzer } from '../src/core/squatAnalyzer';
import {
  DualSimulatorScenarioId,
  NormalizedLandmark,
  POSE_LANDMARKS,
  PostureAnalysis,
  SimulatorScenarioId,
} from '../src/core/types';

function makeBasePose(): NormalizedLandmark[] {
  return generateSimulatedPose('standing-idle', 0);
}

function runScenario(
  scenarioId: SimulatorScenarioId,
  durationSec = 3.5,
  fps = 30,
  smoothingAlpha?: number
): PostureAnalysis[] {
  const analyzer = new SquatPostureAnalyzer(
    smoothingAlpha !== undefined ? { smoothingAlpha } : undefined
  );
  const totalFrames = Math.round(durationSec * fps);
  const results: PostureAnalysis[] = [];

  for (let i = 0; i <= totalFrames; i += 1) {
    const t = i / fps;
    const pose = generateSimulatedPose(scenarioId, t);
    results.push(analyzer.analyze(pose));
  }

  return results;
}

function runDualScenario(
  scenarioId: DualSimulatorScenarioId,
  durationSec = 3.5,
  fps = 30,
  smoothingAlpha?: number
): PostureAnalysis[] {
  const analyzer = new SquatPostureAnalyzer(
    smoothingAlpha !== undefined ? { smoothingAlpha } : undefined
  );
  const totalFrames = Math.round(durationSec * fps);
  const results: PostureAnalysis[] = [];

  for (let i = 0; i <= totalFrames; i += 1) {
    const t = i / fps;
    const { front, side } = generateDualSimulatedPose(scenarioId, t);
    results.push(analyzer.analyzeDual(front, side));
  }

  return results;
}

describe('geometry', () => {
  it('computes 2D angles accurately', () => {
    const a = { x: 0, y: 1, z: 0 };
    const b = { x: 0, y: 0, z: 0 };
    const c = { x: 1, y: 0, z: 0 };
    expect(angleDeg(a, b, c)).toBeCloseTo(90, 4);

    const straightA = { x: 0, y: 1, z: 0 };
    const straightC = { x: 0, y: -1, z: 0 };
    expect(angleDeg(straightA, b, straightC)).toBeCloseTo(180, 4);

    const diagC = { x: 1, y: 1, z: 0 };
    expect(angleDeg(a, b, diagC)).toBeCloseTo(45, 4);

    // Degenerate zero-length vector
    expect(angleDeg(b, b, c)).toBe(0);
  });

  it('computes angleFromVerticalDeg in normalized image coords', () => {
    const bottom = { x: 0.5, y: 0.8, z: 0 };
    expect(angleFromVerticalDeg(bottom, { x: 0.5, y: 0.5, z: 0 })).toBeCloseTo(
      0,
      4
    );
    expect(angleFromVerticalDeg(bottom, { x: 0.8, y: 0.5, z: 0 })).toBeCloseTo(
      45,
      4
    );
    expect(angleFromVerticalDeg(bottom, { x: 0.8, y: 0.8, z: 0 })).toBeCloseTo(
      90,
      4
    );
  });

  it('computes horizontalTiltDeg', () => {
    expect(
      horizontalTiltDeg({ x: 0.4, y: 0.5, z: 0 }, { x: 0.6, y: 0.5, z: 0 })
    ).toBeCloseTo(0, 4);
    expect(
      horizontalTiltDeg({ x: 0.4, y: 0.5, z: 0 }, { x: 0.6, y: 0.7, z: 0 })
    ).toBeCloseTo(45, 4);
  });

  it('computes midpoint, distance2D, clamp, lerp', () => {
    const mid = midpoint(
      { x: 0.2, y: 0.4, z: -0.1, visibility: 0.8 },
      { x: 0.6, y: 0.8, z: 0.1, visibility: 1.0 }
    );
    expect(mid.x).toBeCloseTo(0.4, 6);
    expect(mid.y).toBeCloseTo(0.6, 6);
    expect(mid.z).toBeCloseTo(0, 6);
    expect(mid.visibility).toBeCloseTo(0.9, 6);

    expect(
      distance2D({ x: 0, y: 0, z: 0 }, { x: 0.3, y: 0.4, z: 0 })
    ).toBeCloseTo(0.5, 6);
    expect(clamp(1.5, 0, 1)).toBe(1);
    expect(clamp(-0.5, 0, 1)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBeCloseTo(12.5, 6);
  });

  it('detects front, side-left, and side-right views', () => {
    expect(detectCameraView(generateSimulatedPose('standing-idle', 0))).toBe(
      'front'
    );
    expect(detectCameraView(generateSimulatedPose('good-squat', 0))).toBe(
      'side-right'
    );

    // Side-left via visibility
    const sideLeftByVis = generateSimulatedPose('good-squat', 0.5).map((lm) => ({
      ...lm,
    }));
    for (const idx of [
      POSE_LANDMARKS.LEFT_SHOULDER,
      POSE_LANDMARKS.LEFT_HIP,
      POSE_LANDMARKS.LEFT_KNEE,
      POSE_LANDMARKS.LEFT_ANKLE,
    ]) {
      sideLeftByVis[idx].visibility = 0.99;
    }
    for (const idx of [
      POSE_LANDMARKS.RIGHT_SHOULDER,
      POSE_LANDMARKS.RIGHT_HIP,
      POSE_LANDMARKS.RIGHT_KNEE,
      POSE_LANDMARKS.RIGHT_ANKLE,
    ]) {
      sideLeftByVis[idx].visibility = 0.5;
    }
    expect(detectCameraView(sideLeftByVis)).toBe('side-left');

    // Side-left via smaller z when visibility is tied
    const sideLeftByZ = generateSimulatedPose('good-squat', 0.5).map((lm) => ({
      ...lm,
      visibility: 0.95,
    }));
    for (const idx of [
      POSE_LANDMARKS.LEFT_SHOULDER,
      POSE_LANDMARKS.LEFT_HIP,
      POSE_LANDMARKS.LEFT_KNEE,
      POSE_LANDMARKS.LEFT_ANKLE,
    ]) {
      sideLeftByZ[idx].z = -0.1;
    }
    for (const idx of [
      POSE_LANDMARKS.RIGHT_SHOULDER,
      POSE_LANDMARKS.RIGHT_HIP,
      POSE_LANDMARKS.RIGHT_KNEE,
      POSE_LANDMARKS.RIGHT_ANKLE,
    ]) {
      sideLeftByZ[idx].z = 0.1;
    }
    expect(detectCameraView(sideLeftByZ)).toBe('side-left');
  });
});

describe('LandmarkSmoother', () => {
  it('applies EMA smoothing and resets cleanly', () => {
    const smoother = new LandmarkSmoother(0.5);
    const frame1 = [{ x: 0, y: 0, z: 0, visibility: 1 }];
    const frame2 = [{ x: 1, y: 0.4, z: -0.2, visibility: 0.6 }];

    const out1 = smoother.smooth(frame1);
    expect(out1[0]).toEqual(frame1[0]);

    const out2 = smoother.smooth(frame2);
    expect(out2[0].x).toBeCloseTo(0.5, 6);
    expect(out2[0].y).toBeCloseTo(0.2, 6);
    expect(out2[0].z).toBeCloseTo(-0.1, 6);
    expect(out2[0].visibility).toBeCloseTo(0.8, 6);

    smoother.reset();
    const out3 = smoother.smooth(frame2);
    expect(out3[0]).toEqual(frame2[0]);
  });
});

describe('SquatPostureAnalyzer guards', () => {
  it('returns no-person when landmarks are null or incomplete', () => {
    const analyzer = new SquatPostureAnalyzer();

    const resNull = analyzer.analyze(null);
    expect(resNull.status).toBe('no-person');
    expect(resNull.exercise).toBe('none');
    expect(resNull.headline).toBe('No Person Detected');
    expect(resNull.primaryCue).toBe('Step into the camera view.');
    expect(resNull.checks).toEqual([]);

    const resShort = analyzer.analyze(makeBasePose().slice(0, 20));
    expect(resShort.status).toBe('no-person');
    expect(resShort.exercise).toBe('none');
  });

  it('returns adjust-framing when visibility is low or joints are out of frame', () => {
    const analyzer = new SquatPostureAnalyzer({ smoothingAlpha: 1 });

    // Front view: single key joint below 0.35
    const lowVisFront = makeBasePose();
    lowVisFront[POSE_LANDMARKS.LEFT_ANKLE].visibility = 0.2;
    const res1 = analyzer.analyze(lowVisFront);
    expect(res1.status).toBe('adjust-framing');
    expect(res1.exercise).toBe('none');
    expect(res1.headline).toBe('Adjust Framing');

    // Out-of-frame ankle
    const outOfFrame = makeBasePose();
    outOfFrame[POSE_LANDMARKS.RIGHT_ANKLE].y = 1.12;
    const res2 = analyzer.analyze(outOfFrame);
    expect(res2.status).toBe('adjust-framing');

    // Side view: active side joint below 0.45 (far side also low visibility)
    const lowVisSide = generateSimulatedPose('good-squat', 0.5);
    lowVisSide[POSE_LANDMARKS.RIGHT_KNEE].visibility = 0.4;
    lowVisSide[POSE_LANDMARKS.LEFT_KNEE].visibility = 0.2;
    const res3 = analyzer.analyze(lowVisSide);
    expect(res3.view).toBe('side-right');
    expect(res3.status).toBe('adjust-framing');
  });

  it('resets rep counters and phase on reset()', () => {
    const analyzer = new SquatPostureAnalyzer();
    for (let i = 0; i <= 105; i += 1) {
      analyzer.analyze(generateSimulatedPose('good-squat', i / 30));
    }
    const beforeReset = analyzer.analyze(
      generateSimulatedPose('good-squat', 3.5)
    );
    expect(beforeReset.repCount).toBe(1);
    expect(beforeReset.goodRepCount).toBe(1);

    analyzer.reset();
    const afterReset = analyzer.analyze(makeBasePose());
    expect(afterReset.repCount).toBe(0);
    expect(afterReset.goodRepCount).toBe(0);
    expect(afterReset.lastRepVerdict).toBe('none');
    expect(afterReset.phase).toBe('standing');
    expect(afterReset.status).toBe('ready');
  });
});

describe('Simulator scenarios', () => {
  it('defines all 6 expected scenarios', () => {
    const squatScenarios = SIMULATOR_SCENARIOS.filter(
      (s) => s.exercise === 'squat' || s.exercise === 'standing'
    );
    expect(squatScenarios).toHaveLength(6);
    const ids = squatScenarios.map((s) => s.id);
    expect(ids).toEqual([
      'good-squat',
      'forward-lean',
      'knee-valgus',
      'shallow-squat',
      'uneven-hips',
      'standing-idle',
    ]);
  });

  it('good-squat: completes 1 good rep with parallel depth and upright torso', () => {
    const frames = runScenario('good-squat');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'side-right')).toBe(true);
    expect(frames.some((f) => f.phase === 'bottom')).toBe(true);
    expect(frames.some((f) => f.phase === 'descending')).toBe(true);
    expect(frames.some((f) => f.phase === 'ascending')).toBe(true);

    const minKneeAngle = Math.min(...frames.map((f) => f.metrics.kneeAngleDeg));
    const maxTorsoLean = Math.max(...frames.map((f) => f.metrics.torsoLeanDeg));
    expect(minKneeAngle).toBeLessThan(95);
    expect(maxTorsoLean).toBeLessThan(35);

    // Every active squat frame stays 'good'
    const activeFrames = frames.filter((f) => f.exercise === 'squat');
    expect(activeFrames.length).toBeGreaterThan(20);
    expect(activeFrames.every((f) => f.status === 'good')).toBe(true);

    expect(last.phase).toBe('standing');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('forward-lean: flags torso-lean error and records rep issue', () => {
    const frames = runScenario('forward-lean');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'side-right')).toBe(true);

    const maxTorsoLean = Math.max(...frames.map((f) => f.metrics.torsoLeanDeg));
    expect(maxTorsoLean).toBeGreaterThan(50);

    const leanErrorFrames = frames.filter((f) =>
      f.checks.some((c) => c.id === 'torso-lean' && c.status === 'error')
    );
    expect(leanErrorFrames.length).toBeGreaterThan(5);
    expect(leanErrorFrames.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(last.lastRepIssues.some((i) => i.toLowerCase().includes('lean'))).toBe(
      true
    );
  });

  it('knee-valgus: flags knee-alignment error in front view', () => {
    const frames = runScenario('knee-valgus');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'front')).toBe(true);

    const minKneeWidthRatio = Math.min(
      ...frames.map((f) => f.metrics.kneeWidthRatio)
    );
    expect(minKneeWidthRatio).toBeLessThan(0.65);

    const valgusErrorFrames = frames.filter((f) =>
      f.checks.some((c) => c.id === 'knee-alignment' && c.status === 'error')
    );
    expect(valgusErrorFrames.length).toBeGreaterThan(5);
    expect(valgusErrorFrames.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('knees'))
    ).toBe(true);
  });

  it('shallow-squat: detects early reversal and flags squat-depth error', () => {
    const frames = runScenario('shallow-squat');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'side-right')).toBe(true);

    const minKneeAngle = Math.min(...frames.map((f) => f.metrics.kneeAngleDeg));
    expect(minKneeAngle).toBeGreaterThan(125);
    expect(minKneeAngle).toBeLessThan(140);

    const depthErrorFrames = frames.filter((f) =>
      f.checks.some((c) => c.id === 'squat-depth' && c.status === 'error')
    );
    expect(depthErrorFrames.length).toBeGreaterThan(5);
    expect(depthErrorFrames.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('shallow'))
    ).toBe(true);
  });

  it('uneven-hips: flags hip-symmetry error in front view', () => {
    const frames = runScenario('uneven-hips');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'front')).toBe(true);

    const maxHipTilt = Math.max(...frames.map((f) => f.metrics.hipTiltDeg));
    expect(maxHipTilt).toBeGreaterThan(8.5);

    const hipErrorFrames = frames.filter((f) =>
      f.checks.some((c) => c.id === 'hip-symmetry' && c.status === 'error')
    );
    expect(hipErrorFrames.length).toBeGreaterThan(5);
    expect(hipErrorFrames.every((f) => f.status === 'needs-fix')).toBe(true);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(
      last.lastRepIssues.some((i) => i.toLowerCase().includes('uneven'))
    ).toBe(true);
  });

  it('standing-idle: stays standing/ready with 0 reps and all checks ok', () => {
    const frames = runScenario('standing-idle');

    expect(frames.every((f) => f.view === 'front')).toBe(true);
    expect(frames.every((f) => f.exercise === 'standing')).toBe(true);
    expect(frames.every((f) => f.status === 'ready')).toBe(true);
    expect(frames.every((f) => f.phase === 'standing')).toBe(true);
    expect(frames.every((f) => f.repCount === 0)).toBe(true);
    expect(frames.every((f) => f.metrics.kneeAngleDeg > 168)).toBe(true);
    expect(
      frames.every(
        (f) => f.checks.length === 4 && f.checks.every((c) => c.status === 'ok')
      )
    ).toBe(true);
  });

  it('works cleanly with raw (alpha = 1.0) frames as well', () => {
    const goodRaw = runScenario('good-squat', 3.5, 30, 1.0);
    expect(goodRaw[goodRaw.length - 1].goodRepCount).toBe(1);

    const shallowRaw = runScenario('shallow-squat', 3.5, 30, 1.0);
    expect(shallowRaw[shallowRaw.length - 1].repCount).toBe(1);
    expect(shallowRaw[shallowRaw.length - 1].goodRepCount).toBe(0);
    expect(shallowRaw[shallowRaw.length - 1].lastRepVerdict).toBe('needs-fix');
  });

  it('does not trigger hip-level warning or error for a realistic 8° camera/hip tilt in standard or lenient mode', () => {
    const tiltRad = (8 * Math.PI) / 180;
    const pose8Deg = generateDualSimulatedPose('dual-good-squat', 1.5).front.map(
      (lm) => ({ ...lm })
    );
    const hipHalfW =
      Math.abs(
        pose8Deg[POSE_LANDMARKS.LEFT_HIP].x -
          pose8Deg[POSE_LANDMARKS.RIGHT_HIP].x
      ) / 2;
    const hipTiltDy = Math.tan(tiltRad) * hipHalfW;
    pose8Deg[POSE_LANDMARKS.LEFT_HIP].y += hipTiltDy;
    pose8Deg[POSE_LANDMARKS.RIGHT_HIP].y -= hipTiltDy;

    const shoulderHalfW =
      Math.abs(
        pose8Deg[POSE_LANDMARKS.LEFT_SHOULDER].x -
          pose8Deg[POSE_LANDMARKS.RIGHT_SHOULDER].x
      ) / 2;
    const shoulderTiltDy = Math.tan(tiltRad) * shoulderHalfW;
    pose8Deg[POSE_LANDMARKS.LEFT_SHOULDER].y += shoulderTiltDy;
    pose8Deg[POSE_LANDMARKS.RIGHT_SHOULDER].y -= shoulderTiltDy;

    for (const strictness of ['standard', 'lenient'] as const) {
      const analyzer = new SquatPostureAnalyzer({
        smoothingAlpha: 1,
        strictness,
      });
      const res = analyzer.analyze(pose8Deg);
      expect(res.metrics.hipTiltDeg).toBeCloseTo(8, 1);
      const hipCheck = res.checks.find((c) => c.id === 'hip-symmetry');
      expect(hipCheck?.status).toBe('ok');
      expect(res.status).toBe('good');
    }

    // Strict mode (warn > 7.5°) should flag 8° tilt as a warning
    const strictAnalyzer = new SquatPostureAnalyzer({
      smoothingAlpha: 1,
      strictness: 'strict',
    });
    const strictRes = strictAnalyzer.analyze(pose8Deg);
    expect(strictRes.checks.find((c) => c.id === 'hip-symmetry')?.status).toBe(
      'warn'
    );
  });
});

describe('Dual-Camera Fusion (analyzeDual)', () => {
  it('defines all 4 expected dual simulator scenarios', () => {
    expect(DUAL_SIMULATOR_SCENARIOS).toHaveLength(4);
    expect(DUAL_SIMULATOR_SCENARIOS.map((s) => s.id)).toEqual([
      'dual-good-squat',
      'dual-lean-and-valgus',
      'dual-shallow-and-tilt',
      'dual-standing-idle',
    ]);
  });

  it('dual-good-squat: completes 1 good rep with dual fusion and tagged sources', () => {
    const frames = runDualScenario('dual-good-squat');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'dual')).toBe(true);
    expect(
      frames.every(
        (f) => f.activeCameras?.front === true && f.activeCameras?.side === true
      )
    ).toBe(true);
    expect(
      frames.every(
        (f) => f.checks.length === 4 && f.checks.every((c) => c.status === 'ok')
      )
    ).toBe(true);

    for (const f of frames) {
      const byId = Object.fromEntries(f.checks.map((c) => [c.id, c]));
      expect(byId['torso-lean'].source).toBe('side');
      expect(byId['squat-depth'].source).toBe('side');
      expect(byId['knee-alignment'].source).toBe('front');
      expect(byId['hip-symmetry'].source).toBe('front');
    }

    expect(last.phase).toBe('standing');
    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(1);
    expect(last.lastRepVerdict).toBe('good');
    expect(last.lastRepIssues).toEqual([]);
  });

  it('dual-lean-and-valgus: simultaneously flags torso-lean (side) and knee-alignment (front)', () => {
    const frames = runDualScenario('dual-lean-and-valgus');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'dual')).toBe(true);

    const simultaneousErrorFrames = frames.filter((f) => {
      const torso = f.checks.find((c) => c.id === 'torso-lean');
      const knee = f.checks.find((c) => c.id === 'knee-alignment');
      return (
        torso?.status === 'error' &&
        torso?.source === 'side' &&
        knee?.status === 'error' &&
        knee?.source === 'front'
      );
    });
    expect(simultaneousErrorFrames.length).toBeGreaterThan(5);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(last.lastRepIssues.length).toBeGreaterThanOrEqual(2);
  });

  it('dual-shallow-and-tilt: simultaneously flags squat-depth (side) and hip-symmetry (front)', () => {
    const frames = runDualScenario('dual-shallow-and-tilt');
    const last = frames[frames.length - 1];

    expect(frames.every((f) => f.view === 'dual')).toBe(true);

    const simultaneousErrorFrames = frames.filter((f) => {
      const depth = f.checks.find((c) => c.id === 'squat-depth');
      const hip = f.checks.find((c) => c.id === 'hip-symmetry');
      return (
        depth?.status === 'error' &&
        depth?.source === 'side' &&
        hip?.status === 'error' &&
        hip?.source === 'front'
      );
    });
    expect(simultaneousErrorFrames.length).toBeGreaterThan(5);

    expect(last.repCount).toBe(1);
    expect(last.goodRepCount).toBe(0);
    expect(last.lastRepVerdict).toBe('needs-fix');
    expect(last.lastRepIssues.length).toBeGreaterThanOrEqual(2);
  });

  it('dual-standing-idle: stays standing/ready with 0 reps', () => {
    const frames = runDualScenario('dual-standing-idle');

    expect(frames.every((f) => f.view === 'dual')).toBe(true);
    expect(frames.every((f) => f.exercise === 'standing')).toBe(true);
    expect(frames.every((f) => f.status === 'ready')).toBe(true);
    expect(frames.every((f) => f.repCount === 0)).toBe(true);
    expect(
      frames.every(
        (f) => f.checks.length === 4 && f.checks.every((c) => c.status === 'ok')
      )
    ).toBe(true);
  });

  it('falls back gracefully when only front or only side camera is provided', () => {
    // Front only (sideLandmarks = null)
    const frontOnlyAnalyzer = new SquatPostureAnalyzer();
    const frontOnlyFrames: PostureAnalysis[] = [];
    for (let i = 0; i <= 105; i += 1) {
      const t = i / 30;
      const frontPose = generateSimulatedPose('knee-valgus', t);
      frontOnlyFrames.push(frontOnlyAnalyzer.analyzeDual(frontPose, null));
    }
    const lastFront = frontOnlyFrames[frontOnlyFrames.length - 1];
    expect(
      frontOnlyFrames.every(
        (f) =>
          f.activeCameras?.front === true && f.activeCameras?.side === false
      )
    ).toBe(true);
    expect(
      frontOnlyFrames.every((f) => f.checks.every((c) => c.source === 'front'))
    ).toBe(true);
    expect(
      frontOnlyFrames.some((f) =>
        f.checks.some((c) => c.id === 'knee-alignment' && c.status === 'error')
      )
    ).toBe(true);
    expect(lastFront.repCount).toBe(1);
    expect(lastFront.goodRepCount).toBe(0);

    // Side only (frontLandmarks = null)
    const sideOnlyAnalyzer = new SquatPostureAnalyzer();
    const sideOnlyFrames: PostureAnalysis[] = [];
    for (let i = 0; i <= 105; i += 1) {
      const t = i / 30;
      const sidePose = generateSimulatedPose('good-squat', t);
      sideOnlyFrames.push(sideOnlyAnalyzer.analyzeDual(null, sidePose));
    }
    const lastSide = sideOnlyFrames[sideOnlyFrames.length - 1];
    expect(
      sideOnlyFrames.every(
        (f) =>
          f.activeCameras?.front === false && f.activeCameras?.side === true
      )
    ).toBe(true);
    expect(
      sideOnlyFrames.every((f) => f.checks.every((c) => c.source === 'side'))
    ).toBe(true);
    expect(lastSide.repCount).toBe(1);
    expect(lastSide.goodRepCount).toBe(1);
  });

  it('handles no-person and adjust-framing in analyzeDual', () => {
    const analyzer = new SquatPostureAnalyzer({ smoothingAlpha: 1 });

    // Case A: neither has landmarks
    const noPerson = analyzer.analyzeDual(null, null);
    expect(noPerson.status).toBe('no-person');
    expect(noPerson.view).toBe('dual');
    expect(noPerson.activeCameras).toEqual({ front: false, side: false });

    // Case B: neither passes framing
    const badFront = makeBasePose();
    badFront[POSE_LANDMARKS.LEFT_ANKLE].visibility = 0.1;
    const badSide = generateSimulatedPose('good-squat', 0.5);
    badSide[POSE_LANDMARKS.RIGHT_KNEE].visibility = 0.2;
    badSide[POSE_LANDMARKS.LEFT_KNEE].visibility = 0.2;

    const adjustFraming = analyzer.analyzeDual(badFront, badSide);
    expect(adjustFraming.status).toBe('adjust-framing');
    expect(adjustFraming.view).toBe('dual');
    expect(adjustFraming.activeCameras).toEqual({ front: false, side: false });
  });
});

