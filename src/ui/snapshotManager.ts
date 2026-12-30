import type {
  BadRepSnapshot,
  ExerciseType,
  PostureAnalysis,
  SetSummaryData,
} from '../core/types';

const MAX_SNAPSHOTS = 6;
const CANDIDATE_THROTTLE_MS = 250;
const PLANK_BAD_DURATION_MS = 1500;
const PLANK_SNAPSHOT_COOLDOWN_MS = 5000;
const MIN_EXERCISE_FRAMES = 12;

const CANONICAL_EXERCISE_NAMES: Partial<Record<ExerciseType, string>> = {
  squat: 'Squat',
  pushup: 'Push-up',
  plank: 'Plank',
  lunge: 'Lunge',
};

function getCanonicalExerciseName(exercise: ExerciseType): string | null {
  return CANONICAL_EXERCISE_NAMES[exercise] ?? null;
}

export class BadRepSnapshotManager {
  private snapshots: BadRepSnapshot[] = [];
  private candidateDataUrl: string | null = null;
  private candidateSeverityScore = 0;
  private candidateIssues: string[] = [];
  private candidateExerciseLabel = '';
  private lastCandidateCaptureMs = -Infinity;

  private lastRepCountByExercise = new Map<ExerciseType, number>();
  private exerciseFrameCounts = new Map<ExerciseType, number>();
  private issueFrequency = new Map<string, number>();
  private activeExercises = new Set<string>();
  private sessionStartMs = performance.now();

  private plankBadStartMs: number | null = null;
  private lastPlankSnapshotMs = -Infinity;
  private plankBadIssues = new Set<string>();

  private snapshotSeq = 0;

  reset(nowMs = performance.now()): void {
    this.snapshots = [];
    this.clearCandidate();
    this.lastRepCountByExercise.clear();
    this.exerciseFrameCounts.clear();
    this.issueFrequency.clear();
    this.activeExercises.clear();
    this.sessionStartMs = nowMs;
    this.plankBadStartMs = null;
    this.lastPlankSnapshotMs = -Infinity;
    this.plankBadIssues.clear();
    this.snapshotSeq = 0;
  }

  getSnapshots(): BadRepSnapshot[] {
    return [...this.snapshots];
  }

  recordFrame(
    analysis: PostureAnalysis,
    captureCanvas: () => string,
    nowMs: number
  ): boolean {
    const canonicalName = getCanonicalExerciseName(analysis.exercise);
    if (canonicalName) {
      const frames = (this.exerciseFrameCounts.get(analysis.exercise) ?? 0) + 1;
      this.exerciseFrameCounts.set(analysis.exercise, frames);
      if (
        frames >= MIN_EXERCISE_FRAMES ||
        analysis.repCount > 0 ||
        (analysis.holdSeconds ?? 0) >= 1
      ) {
        this.activeExercises.add(canonicalName);
      }
    }

    let snapshotAdded = false;
    const isRepExercise =
      analysis.exercise === 'squat' ||
      analysis.exercise === 'pushup' ||
      analysis.exercise === 'lunge';

    const prevRepCount = isRepExercise
      ? (this.lastRepCountByExercise.get(analysis.exercise) ?? 0)
      : 0;

    if (isRepExercise && analysis.repCount < prevRepCount) {
      this.lastRepCountByExercise.set(analysis.exercise, analysis.repCount);
      this.clearCandidate();
    }

    const isActiveRepPhase =
      analysis.phase === 'descending' ||
      analysis.phase === 'bottom' ||
      analysis.phase === 'ascending';

    if (isActiveRepPhase && canonicalName) {
      this.candidateExerciseLabel = canonicalName;
    }

    // Track worst candidate frame during an active rep
    if (isActiveRepPhase && analysis.status === 'needs-fix') {
      const severityScore = this.computeSeverityScore(analysis);
      const issues = this.extractFailingIssues(analysis);

      const hasCandidate = this.candidateDataUrl !== null;
      const shouldCapture =
        severityScore > 0 &&
        ((!hasCandidate && nowMs - this.lastCandidateCaptureMs >= CANDIDATE_THROTTLE_MS) ||
          (severityScore > this.candidateSeverityScore &&
            nowMs - this.lastCandidateCaptureMs >= CANDIDATE_THROTTLE_MS));

      if (shouldCapture) {
        const dataUrl = this.safeCapture(captureCanvas);
        if (dataUrl) {
          this.candidateDataUrl = dataUrl;
          this.candidateSeverityScore = severityScore;
          this.candidateIssues = issues;
          this.candidateExerciseLabel =
            canonicalName ?? (this.candidateExerciseLabel || 'Exercise');
          this.lastCandidateCaptureMs = nowMs;
        }
      } else if (severityScore > this.candidateSeverityScore && issues.length > 0) {
        this.candidateSeverityScore = severityScore;
        this.candidateIssues = issues;
      }
    }

    // Commit exactly one snapshot when a bad rep completes for this exercise
    if (isRepExercise && analysis.repCount > prevRepCount) {
      this.lastRepCountByExercise.set(analysis.exercise, analysis.repCount);

      if (analysis.lastRepVerdict === 'needs-fix') {
        const issues =
          analysis.lastRepIssues.length > 0
            ? [...analysis.lastRepIssues]
            : this.candidateIssues.length > 0
              ? [...this.candidateIssues]
              : [analysis.primaryCue];

        this.recordIssues(issues);

        const dataUrl = this.candidateDataUrl ?? this.safeCapture(captureCanvas);
        if (dataUrl) {
          const exerciseLabel =
            canonicalName ?? (this.candidateExerciseLabel || 'Squat');
          this.pushSnapshot({
            id: `snap-${++this.snapshotSeq}-${Math.round(nowMs)}`,
            exerciseLabel,
            repNumber: analysis.repCount,
            timestampMs: nowMs,
            issues,
            dataUrl,
          });
          snapshotAdded = true;
        }
      }

      this.clearCandidate();
      return snapshotAdded;
    }

    // Plank continuous form fault snapshot
    if (analysis.exercise === 'plank' && analysis.status === 'needs-fix') {
      if (this.plankBadStartMs === null) {
        this.plankBadStartMs = nowMs;
        this.plankBadIssues.clear();
      }
      for (const issue of this.extractFailingIssues(analysis)) {
        this.plankBadIssues.add(issue);
      }

      if (
        nowMs - this.plankBadStartMs >= PLANK_BAD_DURATION_MS &&
        nowMs - this.lastPlankSnapshotMs >= PLANK_SNAPSHOT_COOLDOWN_MS
      ) {
        const issues =
          this.plankBadIssues.size > 0
            ? Array.from(this.plankBadIssues)
            : this.extractFailingIssues(analysis);

        this.recordIssues(issues);

        const dataUrl = this.safeCapture(captureCanvas);
        if (dataUrl) {
          this.pushSnapshot({
            id: `snap-${++this.snapshotSeq}-${Math.round(nowMs)}`,
            exerciseLabel: 'Plank',
            repNumber: 0,
            timestampMs: nowMs,
            issues,
            dataUrl,
          });
          snapshotAdded = true;
        }

        this.lastPlankSnapshotMs = nowMs;
        this.plankBadStartMs = nowMs;
        this.plankBadIssues.clear();
      }
    } else {
      this.plankBadStartMs = null;
      this.plankBadIssues.clear();
    }

    return snapshotAdded;
  }

  buildSummary(latestAnalysis: PostureAnalysis, nowMs: number): SetSummaryData {
    const exercises = Array.from(this.activeExercises);
    const latestName = getCanonicalExerciseName(latestAnalysis.exercise);
    if (exercises.length === 0 && latestName) {
      exercises.push(latestName);
    }

    const totalReps = latestAnalysis.repCount;
    const goodReps = latestAnalysis.goodRepCount;
    const holdSeconds = latestAnalysis.holdSeconds ?? 0;
    const goodHoldSeconds = latestAnalysis.goodHoldSeconds ?? 0;

    let goodFormPct = 0;
    if (totalReps > 0) {
      goodFormPct = Math.round((goodReps / totalReps) * 100);
    } else if (holdSeconds > 0) {
      goodFormPct = Math.round((goodHoldSeconds / holdSeconds) * 100);
    }

    const topFixes = Array.from(this.issueFrequency.entries())
      .map(([issue, count]) => ({ issue, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 2);

    return {
      exercises,
      durationSec: Math.max(0, Math.round((nowMs - this.sessionStartMs) / 1000)),
      totalReps,
      goodReps,
      holdSeconds,
      goodHoldSeconds,
      goodFormPct,
      topFixes,
      snapshots: this.getSnapshots(),
    };
  }

  private computeSeverityScore(analysis: PostureAnalysis): number {
    let score = 0;
    for (const check of analysis.checks) {
      if (check.status === 'error') {
        score += 2;
      } else if (check.status === 'warn') {
        score += 1;
      }
    }
    return score;
  }

  private extractFailingIssues(analysis: PostureAnalysis): string[] {
    return analysis.checks
      .filter((c) => c.status === 'error' || c.status === 'warn')
      .map((c) => c.message);
  }

  private recordIssues(issues: string[]): void {
    const unique = new Set(issues.filter(Boolean));
    for (const issue of unique) {
      this.issueFrequency.set(issue, (this.issueFrequency.get(issue) ?? 0) + 1);
    }
  }

  private pushSnapshot(snapshot: BadRepSnapshot): void {
    this.snapshots.push(snapshot);
    if (this.snapshots.length > MAX_SNAPSHOTS) {
      this.snapshots.shift();
    }
  }

  private clearCandidate(): void {
    this.candidateDataUrl = null;
    this.candidateSeverityScore = 0;
    this.candidateIssues = [];
    this.candidateExerciseLabel = '';
    this.lastCandidateCaptureMs = -Infinity;
  }

  private safeCapture(captureCanvas: () => string): string {
    try {
      return captureCanvas();
    } catch {
      return '';
    }
  }
}
