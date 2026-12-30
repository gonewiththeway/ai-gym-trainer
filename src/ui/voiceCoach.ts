import type { PostureAnalysis, PostureCheck, PostureCheckId } from '../core/types';

const GLOBAL_FAULT_COOLDOWN_MS = 2600;
const SAME_CUE_COOLDOWN_MS = 4000;
const GOOD_REP_COOLDOWN_MS = 1200;
const PLANK_HOLD_MILESTONE_SEC = 10;

function mapCheckToSpokenCue(check: PostureCheck): string | null {
  const id: PostureCheckId = check.id;
  switch (id) {
    case 'torso-lean':
      return 'Chest up';
    case 'squat-depth':
      return 'Go deeper';
    case 'knee-alignment':
      return 'Push knees out';
    case 'hip-symmetry':
      return 'Keep hips level';
    case 'body-line':
      return /sag/i.test(check.message) ? 'Lift your hips' : 'Lower your hips';
    case 'pushup-depth':
      return 'Lower chest';
    case 'lunge-depth':
      return 'Drop back knee';
    case 'front-knee-track':
      return 'Steady front knee';
    case 'shoulder-stack':
      return 'Stack shoulders';
    case 'head-alignment':
      return 'Neutral neck';
    case 'elbow-position':
      return 'Tuck elbows';
    case 'hinge-depth':
      return 'Hinge deeper';
    case 'back-flatness':
      return 'Flatten your back';
    case 'hip-extension':
      return 'Drive hips up';
    case 'row-pull':
      return 'Pull elbows higher';
    case 'press-lockout':
      return 'Press all the way up';
    case 'raise-height':
      return /shrug|high/i.test(check.message)
        ? 'Relax shoulders'
        : 'Raise to shoulder height';
    case 'curl-rom':
      return 'Curl all the way up';
    case 'elbow-pin':
      return 'Pin elbows to sides';
    case 'arm-symmetry':
      return 'Keep arms even';
    default:
      return null;
  }
}

export class LocalVoiceCoach {
  private enabled = true;
  private lastFaultCueTimeMs = -Infinity;
  private lastGoodRepTimeMs = -Infinity;
  private readonly lastCueTimeByText = new Map<string, number>();
  private lastRepCount = 0;
  private lastPlankMilestone = 0;

  isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.cancelSpeech();
    }
  }

  reset(): void {
    this.lastFaultCueTimeMs = -Infinity;
    this.lastGoodRepTimeMs = -Infinity;
    this.lastCueTimeByText.clear();
    this.lastRepCount = 0;
    this.lastPlankMilestone = 0;
    this.cancelSpeech();
  }

  update(analysis: PostureAnalysis, nowMs: number): void {
    if (analysis.repCount < this.lastRepCount) {
      this.lastRepCount = analysis.repCount;
    }

    const repIncremented = analysis.repCount > this.lastRepCount;
    if (repIncremented) {
      this.lastRepCount = analysis.repCount;
    }

    const holdSeconds = analysis.goodHoldSeconds ?? 0;
    if (analysis.exercise !== 'plank' || holdSeconds === 0) {
      if (holdSeconds === 0) {
        this.lastPlankMilestone = 0;
      }
    }

    if (!this.enabled || !this.hasSpeechSupport()) {
      if (analysis.exercise === 'plank' && holdSeconds > 0) {
        this.lastPlankMilestone = Math.max(
          this.lastPlankMilestone,
          Math.floor(holdSeconds / PLANK_HOLD_MILESTONE_SEC)
        );
      }
      return;
    }

    if (repIncremented) {
      if (
        analysis.lastRepVerdict === 'good' &&
        nowMs - this.lastGoodRepTimeMs >= GOOD_REP_COOLDOWN_MS
      ) {
        this.speak('Good rep');
        this.lastGoodRepTimeMs = nowMs;
      }
      return;
    }

    if (analysis.exercise === 'plank' && analysis.status === 'good') {
      const milestone = Math.floor(holdSeconds / PLANK_HOLD_MILESTONE_SEC);
      if (milestone > 0 && milestone > this.lastPlankMilestone) {
        this.lastPlankMilestone = milestone;
        this.speak('Good hold');
        return;
      }
    }

    if (analysis.status !== 'needs-fix') {
      return;
    }

    if (nowMs - this.lastFaultCueTimeMs < GLOBAL_FAULT_COOLDOWN_MS) {
      return;
    }

    const prioritizedChecks = [
      ...analysis.checks.filter((c) => c.status === 'error'),
      ...analysis.checks.filter((c) => c.status === 'warn'),
    ];

    for (const check of prioritizedChecks) {
      const cue = mapCheckToSpokenCue(check);
      if (!cue) continue;

      const lastSameTime = this.lastCueTimeByText.get(cue) ?? -Infinity;
      if (nowMs - lastSameTime < SAME_CUE_COOLDOWN_MS) {
        continue;
      }

      this.speak(cue);
      this.lastFaultCueTimeMs = nowMs;
      this.lastCueTimeByText.set(cue, nowMs);
      break;
    }
  }

  private hasSpeechSupport(): boolean {
    return (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.speechSynthesis?.speak === 'function' &&
      typeof SpeechSynthesisUtterance !== 'undefined'
    );
  }

  private speak(text: string): void {
    if (!this.hasSpeechSupport()) return;
    try {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 1.05;
      utterance.pitch = 1.0;
      window.speechSynthesis.speak(utterance);
    } catch {
      // Ignore speech synthesis errors in restricted/headless environments
    }
  }

  private cancelSpeech(): void {
    if (
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof window.speechSynthesis?.cancel === 'function'
    ) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis cancel errors
      }
    }
  }
}
