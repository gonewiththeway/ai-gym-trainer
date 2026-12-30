import {
  EXERCISE_BY_ID,
  getExerciseMeta,
  getExercisesByBodyPart,
} from './core/exerciseCatalog';
import { MultiExercisePostureAnalyzer } from './core/multiExerciseAnalyzer';
import {
  DUAL_SIMULATOR_SCENARIOS,
  SIMULATOR_SCENARIOS,
  generateDualSimulatedPose,
  generateSimulatedPose,
} from './core/simulator';
import type {
  BadRepSnapshot,
  CameraView,
  DualSimulatorScenarioId,
  ExerciseProgram,
  ExerciseSelection,
  NormalizedLandmark,
  PostureAnalysis,
  PostureCheck,
  PostureStatus,
  ProgramStep,
  SetSummaryData,
  SimulatorScenarioId,
  SquatPhase,
  StrictnessLevel,
  TrackableExercise,
} from './core/types';
import {
  clearWorkoutHistory,
  deleteCustomProgram,
  deleteWorkoutSet,
  loadPrograms,
  loadWorkoutHistory,
  saveCustomProgram,
  saveWorkoutSet,
} from './storage/localStore';
import { renderDualPoseStage, renderPoseStage } from './ui/skeletonRenderer';
import { BadRepSnapshotManager } from './ui/snapshotManager';
import { LocalVoiceCoach } from './ui/voiceCoach';
import { LocalPoseDetector } from './vision/poseDetector';

type InputMode = 'webcam' | 'simulate' | 'video';
type CameraLayout = 'single' | 'dual';

interface ActiveProgramState {
  program: ExerciseProgram;
  stepIndex: number;
  setIndex: number;
}

interface CheckRowRefs {
  item: HTMLLIElement;
  label: HTMLSpanElement;
  sourcePill: HTMLSpanElement;
  value: HTMLSpanElement;
  message: HTMLParagraphElement;
  lastStatus: string;
  lastLabel: string;
  lastSource: string;
  lastValue: string;
  lastMessage: string;
}

const DEFAULT_FALLBACK_CHECKS: ReadonlyArray<PostureCheck> = [
  {
    id: 'torso-lean',
    label: 'Torso Lean',
    status: 'ok',
    valueLabel: '--',
    message: 'Waiting for full-body landmarks.',
    affectedJoints: [],
  },
  {
    id: 'squat-depth',
    label: 'Squat Depth',
    status: 'ok',
    valueLabel: '--',
    message: 'Waiting for movement.',
    affectedJoints: [],
  },
  {
    id: 'knee-alignment',
    label: 'Knee Alignment',
    status: 'ok',
    valueLabel: '--',
    message: 'Keep joints aligned through each rep.',
    affectedJoints: [],
  },
  {
    id: 'hip-symmetry',
    label: 'Hip Symmetry',
    status: 'ok',
    valueLabel: '--',
    message: 'Keep hips level through each rep.',
    affectedJoints: [],
  },
];

const PHASE_LABELS: Record<SquatPhase, string> = {
  standing: 'Standing',
  descending: 'Descending',
  bottom: 'Bottom',
  ascending: 'Ascending',
  holding: 'Holding',
};

const VIEW_LABELS: Record<CameraView, string> = {
  front: 'Front View',
  'side-left': 'Left Side',
  'side-right': 'Right Side',
  dual: 'Dual (Front + Side)',
};

const VERDICT_TAGS: Record<PostureStatus, string> = {
  good: 'GOOD POSTURE',
  'needs-fix': 'FIX POSTURE',
  'adjust-framing': 'ADJUST',
  ready: 'READY',
  'no-person': 'READY',
};

const IPHONE_CAMERA_PATTERN = /iphone|continuity/i;
const MAC_CAMERA_PATTERN = /facetime|macbook|built-in|studio display/i;

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) {
    throw new Error(`Missing required DOM element: #${id}`);
  }
  return el as T;
}

const modeTabs: Record<InputMode, HTMLButtonElement> = {
  webcam: getEl<HTMLButtonElement>('mode-webcam'),
  simulate: getEl<HTMLButtonElement>('mode-simulate'),
  video: getEl<HTMLButtonElement>('mode-video'),
};

const layoutToggle = getEl<HTMLDivElement>('layout-toggle');
const layoutTabs: Record<CameraLayout, HTMLButtonElement> = {
  single: getEl<HTMLButtonElement>('layout-single'),
  dual: getEl<HTMLButtonElement>('layout-dual'),
};

const btnPrograms = getEl<HTMLButtonElement>('btn-programs');
const btnHistory = getEl<HTMLButtonElement>('btn-history');
const btnVoice = getEl<HTMLButtonElement>('btn-voice');

const stageFrame = getEl<HTMLDivElement>('stage-frame');
const stageCanvas = getEl<HTMLCanvasElement>('stage-canvas');
const videoEl = getEl<HTMLVideoElement>('webcam-video');
const videoSideEl = getEl<HTMLVideoElement>('webcam-video-side');
const stageOverlay = getEl<HTMLDivElement>('stage-overlay');
const overlayEyebrow = getEl<HTMLParagraphElement>('overlay-eyebrow');
const overlayTitle = getEl<HTMLHeadingElement>('overlay-title');
const overlayMessage = getEl<HTMLParagraphElement>('overlay-message');
const btnOverlayCamera = getEl<HTMLButtonElement>('btn-overlay-camera');
const btnOverlayVideo = getEl<HTMLLabelElement>('btn-overlay-video');
const btnTrySimulator = getEl<HTMLButtonElement>('btn-try-simulator');

const controlsWebcam = getEl<HTMLDivElement>('controls-webcam');
const controlsSimulate = getEl<HTMLDivElement>('controls-simulate');
const controlsVideo = getEl<HTMLDivElement>('controls-video');

const btnCameraToggle = getEl<HTMLButtonElement>('btn-camera-toggle');
const cameraSelectLabel = getEl<HTMLLabelElement>('camera-select-label');
const cameraSelect = getEl<HTMLSelectElement>('camera-select');
const sideCameraGroup = getEl<HTMLDivElement>('side-camera-group');
const cameraSideSelect = getEl<HTMLSelectElement>('camera-side-select');
const btnSwapCameras = getEl<HTMLButtonElement>('btn-swap-cameras');
const btnRefreshCameras = getEl<HTMLButtonElement>('btn-refresh-cameras');
const continuityTipWrap = getEl<HTMLDivElement>('continuity-tip-wrap');
const btnContinuityTip = getEl<HTMLButtonElement>('btn-continuity-tip');
const continuityTipPopover = getEl<HTMLDivElement>('continuity-tip-popover');
const scenarioSelect = getEl<HTMLSelectElement>('scenario-select');
const videoUpload = getEl<HTMLInputElement>('video-upload');
const videoFilename = getEl<HTMLSpanElement>('video-filename');
const btnMirror = getEl<HTMLButtonElement>('btn-mirror');
const btnReset = getEl<HTMLButtonElement>('btn-reset');

const programRunnerBar = getEl<HTMLElement>('program-runner-bar');
const programRunnerTitleEl = getEl<HTMLSpanElement>('program-runner-title');
const programRunnerStepEl = getEl<HTMLSpanElement>('program-runner-step');
const btnProgramNext = getEl<HTMLButtonElement>('btn-program-next');
const btnProgramExit = getEl<HTMLButtonElement>('btn-program-exit');

const exerciseLabelEl = getEl<HTMLDivElement>('exercise-label');
const exerciseSelect = getEl<HTMLSelectElement>('exercise-select');
const strictnessBtns: Record<StrictnessLevel, HTMLButtonElement> = {
  lenient: getEl<HTMLButtonElement>('strictness-lenient'),
  standard: getEl<HTMLButtonElement>('strictness-standard'),
  strict: getEl<HTMLButtonElement>('strictness-strict'),
};
const phaseBadgeEl = getEl<HTMLSpanElement>('phase-badge');
const viewBadgeEl = getEl<HTMLSpanElement>('view-badge');
const verdictCardEl = getEl<HTMLElement>('verdict-card');
const verdictTagEl = getEl<HTMLSpanElement>('verdict-tag');
const postureHeadlineEl = getEl<HTMLDivElement>('posture-headline');
const primaryCueEl = getEl<HTMLParagraphElement>('primary-cue');
const checksSubtitleEl = getEl<HTMLSpanElement>('checks-subtitle');
const checksListEl = getEl<HTMLUListElement>('checks-list');
const repTotalEl = getEl<HTMLSpanElement>('rep-total');
const repTotalLabelEl = getEl<HTMLSpanElement>('rep-total-label');
const repGoodEl = getEl<HTMLSpanElement>('rep-good');
const repGoodLabelEl = getEl<HTMLSpanElement>('rep-good-label');
const repLastVerdictEl = getEl<HTMLSpanElement>('rep-last-verdict');
const btnEndSet = getEl<HTMLButtonElement>('btn-end-set');
const repHistoryStripEl = getEl<HTMLDivElement>('rep-history-strip');
const snapshotStripEl = getEl<HTMLDivElement>('snapshot-strip');

const summaryModalEl = getEl<HTMLDivElement>('summary-modal');
const summaryExercisesEl = getEl<HTMLDivElement>('summary-exercises');
const summaryGoodPctEl = getEl<HTMLSpanElement>('summary-good-pct');
const summaryRepsEl = getEl<HTMLSpanElement>('summary-reps');
const summaryRepsLabelEl = getEl<HTMLSpanElement>('summary-reps-label');
const summaryDurationEl = getEl<HTMLSpanElement>('summary-duration');
const summaryFixesListEl = getEl<HTMLUListElement>('summary-fixes-list');
const summaryReplogListEl = getEl<HTMLUListElement>('summary-replog-list');
const summarySnapshotsSectionEl = getEl<HTMLDivElement>('summary-snapshots-section');
const summarySnapshotsGridEl = getEl<HTMLDivElement>('summary-snapshots-grid');
const btnCloseSummary = getEl<HTMLButtonElement>('btn-close-summary');
const btnNewSet = getEl<HTMLButtonElement>('btn-new-set');

const historyModalEl = getEl<HTMLDivElement>('history-modal');
const historyListEl = getEl<HTMLDivElement>('history-list');
const btnClearHistory = getEl<HTMLButtonElement>('btn-clear-history');
const btnCloseHistory = getEl<HTMLButtonElement>('btn-close-history');

const programsModalEl = getEl<HTMLDivElement>('programs-modal');
const programsListEl = getEl<HTMLDivElement>('programs-list');
const btnClosePrograms = getEl<HTMLButtonElement>('btn-close-programs');
const programBuilderForm = getEl<HTMLFormElement>('program-builder-form');
const progNameInput = getEl<HTMLInputElement>('prog-name-input');
const progDescInput = getEl<HTMLInputElement>('prog-desc-input');
const progStepExerciseSelect = getEl<HTMLSelectElement>('prog-step-exercise');
const progStepSetsInput = getEl<HTMLInputElement>('prog-step-sets');
const progStepTargetLabel = getEl<HTMLSpanElement>('prog-step-target-label');
const progStepTargetInput = getEl<HTMLInputElement>('prog-step-target');
const btnAddProgStep = getEl<HTMLButtonElement>('btn-add-prog-step');
const progStepsListEl = getEl<HTMLUListElement>('prog-steps-list');
const progBuilderErrorEl = getEl<HTMLParagraphElement>('prog-builder-error');

const snapshotModalEl = getEl<HTMLDivElement>('snapshot-modal');
const snapshotModalTitleEl = getEl<HTMLHeadingElement>('snapshot-modal-title');
const snapshotModalImgEl = getEl<HTMLImageElement>('snapshot-modal-img');
const snapshotModalIssuesEl = getEl<HTMLUListElement>('snapshot-modal-issues');
const btnCloseSnapshot = getEl<HTMLButtonElement>('btn-close-snapshot');

const appToastEl = getEl<HTMLDivElement>('app-toast');

const ctx = stageCanvas.getContext('2d');
if (!ctx) {
  throw new Error('Could not acquire 2D canvas context');
}

const analyzer = new MultiExercisePostureAnalyzer();
const voiceCoach = new LocalVoiceCoach();
const snapshotManager = new BadRepSnapshotManager();
const detector = new LocalPoseDetector();
let sideDetector: LocalPoseDetector | null = null;

function getSideDetector(): LocalPoseDetector {
  if (!sideDetector) {
    sideDetector = new LocalPoseDetector();
  }
  return sideDetector;
}

let currentMode: InputMode = 'webcam';
let cameraLayout: CameraLayout = 'single';
let hasBootstrapped = false;
let currentScenario: SimulatorScenarioId = SIMULATOR_SCENARIOS[0]?.id ?? 'good-squat';
let currentDualScenario: DualSimulatorScenarioId =
  DUAL_SIMULATOR_SCENARIOS[0]?.id ?? 'dual-good-squat';
let mirrorByMode: Record<InputMode, boolean> = {
  webcam: true,
  simulate: false,
  video: false,
};

const DEFAULT_SIDE_CAMERA_MESSAGE =
  'Waiting for iPhone Side Camera... iPhone not listed? Plug in via USB cable, click Refresh, then unplug.';

let mediaStream: MediaStream | null = null;
let sideMediaStream: MediaStream | null = null;
let sideCameraMessage = DEFAULT_SIDE_CAMERA_MESSAGE;
let hasMultipleCameras = false;
let userSelectedCameras = false;
let videoObjectUrl: string | null = null;
let videoLoaded = false;
let cameraActive = false;
let cameraStarting = false;
let simStartMs = performance.now();
let prevFrameMs: number | null = null;
let latestAnalysis: PostureAnalysis | null = null;
let rafId: number | null = null;

let activeProgram: ActiveProgramState | null = null;
let draftSteps: ProgramStep[] = [];
let draftStepSeq = 1;
let toastTimerId: number | null = null;

let stageWidth = 800;
let stageHeight = 560;

// Cached DOM state to avoid layout thrashing on 60fps loop
let prevExerciseText = '';
let prevPhaseText = '';
let prevViewText = '';
let prevStatus: PostureStatus | '' = '';
let prevVerdictTag = '';
let prevHeadline = '';
let prevCue = '';
let prevChecksSubtitle = '';
let prevRepTotalDisplay = '';
let prevRepGoodDisplay = '';
let prevRepTotalLabel = '';
let prevRepGoodLabel = '';
let prevLastRepVerdict = '';
let prevLastRepIssues = '';
let prevRepHistoryCount = -1;
const checkRowMap = new Map<string, CheckRowRefs>();

function isValidScenario(id: string | null): id is SimulatorScenarioId {
  return Boolean(id && SIMULATOR_SCENARIOS.some((s) => s.id === id));
}

function isValidDualScenario(id: string | null): id is DualSimulatorScenarioId {
  return Boolean(id && DUAL_SIMULATOR_SCENARIOS.some((s) => s.id === id));
}

function populateScenarioSelect(): void {
  scenarioSelect.innerHTML = '';
  if (cameraLayout === 'dual') {
    for (const scenario of DUAL_SIMULATOR_SCENARIOS) {
      const opt = document.createElement('option');
      opt.value = scenario.id;
      opt.textContent = scenario.name;
      opt.title = scenario.description;
      scenarioSelect.appendChild(opt);
    }
    scenarioSelect.value = currentDualScenario;
    return;
  }

  for (const scenario of SIMULATOR_SCENARIOS) {
    const opt = document.createElement('option');
    opt.value = scenario.id;
    opt.textContent = scenario.name;
    opt.title = scenario.description;
    scenarioSelect.appendChild(opt);
  }
  scenarioSelect.value = currentScenario;
}

function syncCanvasSize(): void {
  const rect = stageFrame.getBoundingClientRect();
  const cssW = Math.max(1, Math.round(rect.width));
  const cssH = Math.max(1, Math.round(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  stageWidth = cssW;
  stageHeight = cssH;

  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (stageCanvas.width !== targetW || stageCanvas.height !== targetH) {
    stageCanvas.width = targetW;
    stageCanvas.height = targetH;
  }
  ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function applySourcePill(
  pill: HTMLSpanElement,
  source: PostureCheck['source']
): string {
  const sourceKey = source === 'front' || source === 'side' ? source : '';
  if (sourceKey === 'front') {
    pill.textContent = 'Front';
    pill.dataset.source = 'front';
    pill.hidden = false;
  } else if (sourceKey === 'side') {
    pill.textContent = 'Side';
    pill.dataset.source = 'side';
    pill.hidden = false;
  } else {
    pill.textContent = '';
    delete pill.dataset.source;
    pill.hidden = true;
  }
  return sourceKey;
}

function createCheckRow(check: PostureCheck): CheckRowRefs {
  const item = document.createElement('li');
  item.className = 'check-item';
  item.dataset.checkId = check.id;
  item.dataset.status = check.status;

  const top = document.createElement('div');
  top.className = 'check-top';

  const nameWrap = document.createElement('div');
  nameWrap.className = 'check-name-wrap';

  const dot = document.createElement('span');
  dot.className = 'check-dot';
  dot.setAttribute('aria-hidden', 'true');

  const label = document.createElement('span');
  label.className = 'check-label';
  label.textContent = check.label;

  const sourcePill = document.createElement('span');
  sourcePill.className = 'check-source-pill';
  const lastSource = applySourcePill(sourcePill, check.source);

  const value = document.createElement('span');
  value.className = 'check-value';
  value.textContent = check.valueLabel;

  nameWrap.appendChild(dot);
  nameWrap.appendChild(label);
  nameWrap.appendChild(sourcePill);
  top.appendChild(nameWrap);
  top.appendChild(value);

  const message = document.createElement('p');
  message.className = 'check-message';
  message.textContent = check.message;

  item.appendChild(top);
  item.appendChild(message);
  checksListEl.appendChild(item);

  return {
    item,
    label,
    sourcePill,
    value,
    message,
    lastStatus: check.status,
    lastLabel: check.label,
    lastSource,
    lastValue: check.valueLabel,
    lastMessage: check.message,
  };
}

function renderChecks(checks: ReadonlyArray<PostureCheck>): void {
  const listToRender = checks.length > 0 ? checks : DEFAULT_FALLBACK_CHECKS;
  const activeIds = new Set(listToRender.map((c) => c.id));

  for (const [existingId, refs] of checkRowMap.entries()) {
    if (!activeIds.has(existingId as PostureCheck['id'])) {
      refs.item.remove();
      checkRowMap.delete(existingId);
    }
  }

  for (const check of listToRender) {
    const effectiveStatus = checks.length > 0 ? check.status : 'neutral';
    const existing = checkRowMap.get(check.id);

    if (!existing) {
      const refs = createCheckRow({ ...check });
      if (effectiveStatus === 'neutral') {
        refs.item.dataset.status = 'neutral';
        refs.lastStatus = 'neutral';
      }
      checkRowMap.set(check.id, refs);
      continue;
    }

    if (existing.lastStatus !== effectiveStatus) {
      existing.item.dataset.status = effectiveStatus;
      existing.lastStatus = effectiveStatus;
    }
    if (existing.lastLabel !== check.label) {
      existing.label.textContent = check.label;
      existing.lastLabel = check.label;
    }
    const nextSourceKey =
      check.source === 'front' || check.source === 'side' ? check.source : '';
    if (existing.lastSource !== nextSourceKey) {
      existing.lastSource = applySourcePill(existing.sourcePill, check.source);
    }
    if (existing.lastValue !== check.valueLabel) {
      existing.value.textContent = check.valueLabel;
      existing.lastValue = check.valueLabel;
    }
    if (existing.lastMessage !== check.message) {
      existing.message.textContent = check.message;
      existing.lastMessage = check.message;
    }
  }
}

function isValidStrictness(val: string | null): val is StrictnessLevel {
  return val === 'lenient' || val === 'standard' || val === 'strict';
}

function isValidSelection(val: string | null): val is ExerciseSelection {
  return val === 'auto' || Boolean(val && val in EXERCISE_BY_ID);
}

function populateExerciseSelect(
  selectEl: HTMLSelectElement,
  includeAuto: boolean
): void {
  const prevValue = selectEl.value;
  selectEl.innerHTML = '';

  if (includeAuto) {
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = 'Auto-Detect (Smart)';
    selectEl.appendChild(autoOpt);
  }

  for (const group of getExercisesByBodyPart()) {
    const optgroup = document.createElement('optgroup');
    optgroup.label = group.bodyPart;
    for (const ex of group.exercises) {
      const opt = document.createElement('option');
      opt.value = ex.id;
      opt.textContent = ex.name;
      optgroup.appendChild(opt);
    }
    selectEl.appendChild(optgroup);
  }

  if (
    prevValue &&
    Array.from(selectEl.options).some((opt) => opt.value === prevValue)
  ) {
    selectEl.value = prevValue;
  }
}

function showToast(message: string): void {
  appToastEl.textContent = message;
  appToastEl.hidden = false;
  if (toastTimerId !== null) {
    window.clearTimeout(toastTimerId);
  }
  toastTimerId = window.setTimeout(() => {
    appToastEl.hidden = true;
    toastTimerId = null;
  }, 2600);
}

function updateVoiceButton(): void {
  const enabled = voiceCoach.isEnabled();
  btnVoice.setAttribute('aria-pressed', String(enabled));
  btnVoice.textContent = enabled ? 'Voice: On' : 'Voice: Off';
}

function updateStrictnessButtons(level: StrictnessLevel): void {
  for (const key of ['lenient', 'standard', 'strict'] as const) {
    const active = key === level;
    strictnessBtns[key].classList.toggle('is-active', active);
    strictnessBtns[key].setAttribute('aria-pressed', String(active));
  }
}

function formatDuration(seconds: number): string {
  const rounded = Math.max(0, Math.round(seconds));
  if (rounded < 60) {
    return `${rounded}s`;
  }
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}m ${secs}s`;
}

function formatHoldTime(seconds: number): string {
  return `${Math.max(0, seconds).toFixed(1)}s`;
}

function formatSavedDate(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(date);
  } catch {
    return iso;
  }
}

function captureCanvasDataUrl(): string {
  try {
    return stageCanvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return '';
  }
}

function formatSnapshotLabel(snapshot: BadRepSnapshot): string {
  return snapshot.repNumber > 0
    ? `Bad Rep #${snapshot.repNumber}`
    : `${snapshot.exerciseLabel} Hold`;
}

function openSnapshotModal(snapshot: BadRepSnapshot): void {
  const label = formatSnapshotLabel(snapshot);
  snapshotModalTitleEl.textContent = `${snapshot.exerciseLabel} — ${label}`;
  snapshotModalImgEl.src = snapshot.dataUrl;
  snapshotModalImgEl.alt = `${snapshot.exerciseLabel} ${label} posture snapshot`;

  snapshotModalIssuesEl.innerHTML = '';
  const issues =
    snapshot.issues.length > 0 ? snapshot.issues : ['Form issue detected'];
  for (const issue of issues) {
    const li = document.createElement('li');
    li.className = 'snapshot-issue-item';
    li.textContent = issue;
    snapshotModalIssuesEl.appendChild(li);
  }

  snapshotModalEl.hidden = false;
}

function closeSnapshotModal(): void {
  snapshotModalEl.hidden = true;
}

function renderSnapshotStrip(): void {
  const snapshots = snapshotManager.getSnapshots();
  snapshotStripEl.innerHTML = '';

  if (snapshots.length === 0) {
    snapshotStripEl.hidden = true;
    return;
  }

  snapshotStripEl.hidden = false;
  for (const snapshot of snapshots) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'snapshot-thumb-btn';
    btn.title = `${formatSnapshotLabel(snapshot)} — Click to inspect`;

    const img = document.createElement('img');
    img.className = 'snapshot-thumb-img';
    img.src = snapshot.dataUrl;
    img.alt = formatSnapshotLabel(snapshot);

    const badge = document.createElement('span');
    badge.className = 'snapshot-thumb-badge';
    badge.textContent =
      snapshot.repNumber > 0 ? `Bad Rep #${snapshot.repNumber}` : 'Plank';

    btn.appendChild(img);
    btn.appendChild(badge);
    btn.addEventListener('click', () => {
      openSnapshotModal(snapshot);
    });
    snapshotStripEl.appendChild(btn);
  }
}

function renderRepHistoryStrip(): void {
  const repLog = snapshotManager.getRepLog();
  if (repLog.length === prevRepHistoryCount) {
    return;
  }
  prevRepHistoryCount = repLog.length;
  repHistoryStripEl.innerHTML = '';

  if (repLog.length === 0) {
    repHistoryStripEl.hidden = true;
    return;
  }

  repHistoryStripEl.hidden = false;

  const label = document.createElement('span');
  label.className = 'rep-history-label';
  label.textContent = 'Reps:';
  repHistoryStripEl.appendChild(label);

  const recentReps = repLog.slice(-8);
  for (const rep of recentReps) {
    const pill = document.createElement('span');
    pill.className = 'rep-pill';
    pill.dataset.verdict = rep.verdict;
    pill.textContent = `R${rep.repNumber} ${rep.verdict === 'good' ? '✓' : '✗'}`;
    pill.title =
      rep.verdict === 'good'
        ? `${rep.exerciseName} Rep #${rep.repNumber}: Good form`
        : `${rep.exerciseName} Rep #${rep.repNumber}: ${rep.issues.join(', ') || 'Needs fix'}`;
    repHistoryStripEl.appendChild(pill);
  }
}

function buildCurrentSummary(): SetSummaryData {
  const analysis: PostureAnalysis = latestAnalysis ?? {
    exercise: 'none',
    exerciseLabel: 'Ready',
    phase: 'standing',
    view: 'front',
    status: 'ready',
    headline: 'READY TO START',
    primaryCue: '',
    checks: [],
    metrics: {
      kneeAngleDeg: 0,
      torsoLeanDeg: 0,
      hipBelowKneeNorm: 0,
      kneeWidthRatio: 1,
      hipTiltDeg: 0,
      visibilityScore: 0,
    },
    repCount: 0,
    goodRepCount: 0,
    lastRepVerdict: 'none',
    lastRepIssues: [],
  };

  return snapshotManager.buildSummary(analysis, performance.now());
}

function persistSummaryToHistory(summary: SetSummaryData): boolean {
  if (summary.totalReps === 0 && summary.holdSeconds < 2) {
    return false;
  }

  saveWorkoutSet({
    ...(activeProgram
      ? {
          programId: activeProgram.program.id,
          programName: activeProgram.program.name,
        }
      : {}),
    exercises: summary.exercises,
    durationSec: summary.durationSec,
    totalReps: summary.totalReps,
    goodReps: summary.goodReps,
    holdSeconds: summary.holdSeconds,
    goodHoldSeconds: summary.goodHoldSeconds,
    goodFormPct: summary.goodFormPct,
    topFixes: summary.topFixes,
    repLog: summary.repLog,
  });

  return true;
}

function openSummaryModal(): void {
  const summary = buildCurrentSummary();

  summaryExercisesEl.innerHTML = '';
  const exerciseNames =
    summary.exercises.length > 0 ? summary.exercises : ['Session'];
  for (const name of exerciseNames) {
    const pill = document.createElement('span');
    pill.className = 'meta-badge';
    pill.textContent = name;
    summaryExercisesEl.appendChild(pill);
  }

  summaryGoodPctEl.textContent = `${summary.goodFormPct}%`;
  summaryDurationEl.textContent = formatDuration(summary.durationSec);

  if (summary.totalReps === 0 && summary.holdSeconds > 0) {
    summaryRepsEl.textContent = `${formatHoldTime(summary.goodHoldSeconds)} / ${formatHoldTime(summary.holdSeconds)}`;
    summaryRepsLabelEl.textContent = 'Good Hold';
  } else {
    summaryRepsEl.textContent = `${summary.goodReps} / ${summary.totalReps}`;
    summaryRepsLabelEl.textContent = 'Good Reps';
  }

  summaryFixesListEl.innerHTML = '';
  if (summary.topFixes.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'summary-fix-empty';
    empty.textContent = 'Clean set — no recurring form issues detected.';
    summaryFixesListEl.appendChild(empty);
  } else {
    for (const fix of summary.topFixes) {
      const li = document.createElement('li');
      li.className = 'summary-fix-item';

      const textSpan = document.createElement('span');
      textSpan.textContent = fix.issue;

      const countSpan = document.createElement('span');
      countSpan.className = 'summary-fix-count';
      countSpan.textContent = `${fix.count}×`;

      li.appendChild(textSpan);
      li.appendChild(countSpan);
      summaryFixesListEl.appendChild(li);
    }
  }

  summaryReplogListEl.innerHTML = '';
  if (summary.repLog.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'summary-replog-empty';
    empty.textContent =
      summary.holdSeconds > 0
        ? `Plank hold: ${formatHoldTime(summary.goodHoldSeconds)} / ${formatHoldTime(summary.holdSeconds)} good alignment.`
        : 'No completed reps recorded in this set yet.';
    summaryReplogListEl.appendChild(empty);
  } else {
    for (const rep of summary.repLog) {
      const li = document.createElement('li');
      li.className = 'summary-replog-item';
      li.dataset.verdict = rep.verdict;

      const textSpan = document.createElement('span');
      if (rep.verdict === 'good') {
        textSpan.textContent = `Rep #${rep.repNumber} · ${rep.exerciseName} · Good`;
      } else {
        const issueText =
          rep.issues.length > 0 ? rep.issues.join(', ') : 'Form issue';
        textSpan.textContent = `Rep #${rep.repNumber} · ${rep.exerciseName} · Fix: ${issueText}`;
      }

      const badge = document.createElement('span');
      badge.className = 'summary-replog-badge';
      badge.textContent = rep.verdict === 'good' ? '✓ Good' : '✗ Fix';

      li.appendChild(textSpan);
      li.appendChild(badge);
      summaryReplogListEl.appendChild(li);
    }
  }

  summarySnapshotsGridEl.innerHTML = '';
  if (summary.snapshots.length === 0) {
    summarySnapshotsSectionEl.hidden = true;
  } else {
    summarySnapshotsSectionEl.hidden = false;
    for (const snapshot of summary.snapshots) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'summary-snap-card';
      card.title = `${snapshot.exerciseLabel} — Click to inspect`;

      const img = document.createElement('img');
      img.className = 'summary-snap-img';
      img.src = snapshot.dataUrl;
      img.alt = formatSnapshotLabel(snapshot);

      const caption = document.createElement('span');
      caption.className = 'summary-snap-caption';
      caption.textContent = formatSnapshotLabel(snapshot);

      card.appendChild(img);
      card.appendChild(caption);
      card.addEventListener('click', () => {
        openSnapshotModal(snapshot);
      });
      summarySnapshotsGridEl.appendChild(card);
    }
  }

  summaryModalEl.hidden = false;
}

function closeSummaryModal(): void {
  summaryModalEl.hidden = true;
}

function renderHistoryList(): void {
  const history = loadWorkoutHistory();
  historyListEl.innerHTML = '';
  btnClearHistory.disabled = history.length === 0;

  if (history.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'history-empty';
    empty.textContent =
      'No saved sets yet. Complete a set and click "Save & New Set" or "Save Set → Next" to log workouts locally.';
    historyListEl.appendChild(empty);
    return;
  }

  for (const record of history) {
    const item = document.createElement('article');
    item.className = 'history-item';

    const top = document.createElement('div');
    top.className = 'history-item-top';

    const meta = document.createElement('div');
    meta.className = 'history-item-meta';

    const dateSpan = document.createElement('span');
    dateSpan.className = 'history-date';
    dateSpan.textContent = formatSavedDate(record.savedAtIso);
    meta.appendChild(dateSpan);

    if (record.programName) {
      const progBadge = document.createElement('span');
      progBadge.className = 'history-program-badge';
      progBadge.textContent = record.programName;
      meta.appendChild(progBadge);
    }

    for (const exName of record.exercises) {
      const pill = document.createElement('span');
      pill.className = 'meta-badge';
      pill.textContent = exName;
      meta.appendChild(pill);
    }

    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'btn btn-ghost btn-xs btn-danger-ghost';
    deleteBtn.textContent = 'Delete';
    deleteBtn.addEventListener('click', () => {
      deleteWorkoutSet(record.id);
      renderHistoryList();
    });

    top.appendChild(meta);
    top.appendChild(deleteBtn);
    item.appendChild(top);

    const statsRow = document.createElement('div');
    statsRow.className = 'history-stats-row';

    const formStat = document.createElement('span');
    const formPctStrong = document.createElement('span');
    formPctStrong.className = 'history-stat-good';
    formPctStrong.textContent = `${record.goodFormPct}%`;
    formStat.appendChild(formPctStrong);
    formStat.append(' Good Form');
    statsRow.appendChild(formStat);

    const volumeStat = document.createElement('span');
    const volStrong = document.createElement('span');
    volStrong.className = 'history-stat-strong';
    if (record.totalReps === 0 && record.holdSeconds > 0) {
      volStrong.textContent = `${formatHoldTime(record.goodHoldSeconds)} / ${formatHoldTime(record.holdSeconds)}`;
      volumeStat.appendChild(volStrong);
      volumeStat.append(' hold');
    } else {
      volStrong.textContent = `${record.goodReps} / ${record.totalReps}`;
      volumeStat.appendChild(volStrong);
      volumeStat.append(' reps');
    }
    statsRow.appendChild(volumeStat);

    const durStat = document.createElement('span');
    durStat.textContent = formatDuration(record.durationSec);
    statsRow.appendChild(durStat);

    item.appendChild(statsRow);

    if (record.topFixes.length > 0) {
      const fixesLine = document.createElement('div');
      fixesLine.className = 'history-fixes-line';
      fixesLine.textContent = `Top fixes: ${record.topFixes
        .map((f) => `${f.issue} (${f.count}×)`)
        .join(' · ')}`;
      item.appendChild(fixesLine);
    }

    if (record.repLog.length > 0) {
      const details = document.createElement('details');
      details.className = 'history-replog-details';

      const summaryEl = document.createElement('summary');
      summaryEl.textContent = `Rep-by-rep log (${record.repLog.length} ${record.repLog.length === 1 ? 'rep' : 'reps'})`;
      details.appendChild(summaryEl);

      const pillsWrap = document.createElement('div');
      pillsWrap.className = 'history-replog-pills';
      for (const rep of record.repLog) {
        const pill = document.createElement('span');
        pill.className = 'rep-pill';
        pill.dataset.verdict = rep.verdict;
        pill.textContent = `R${rep.repNumber} ${rep.verdict === 'good' ? '✓' : '✗'}`;
        pill.title =
          rep.verdict === 'good'
            ? `${rep.exerciseName} Rep #${rep.repNumber}: Good`
            : `${rep.exerciseName} Rep #${rep.repNumber}: ${rep.issues.join(', ') || 'Needs fix'}`;
        pillsWrap.appendChild(pill);
      }
      details.appendChild(pillsWrap);

      const listEl = document.createElement('ul');
      listEl.className = 'history-replog-detail-list';
      for (const rep of record.repLog) {
        const li = document.createElement('li');
        li.className = 'history-replog-detail-item';
        li.textContent =
          rep.verdict === 'good'
            ? `Rep #${rep.repNumber} · ${rep.exerciseName} · Good`
            : `Rep #${rep.repNumber} · ${rep.exerciseName} · Fix: ${rep.issues.join(', ') || 'Form issue'}`;
        listEl.appendChild(li);
      }
      details.appendChild(listEl);

      item.appendChild(details);
    }

    historyListEl.appendChild(item);
  }
}

function openHistoryModal(): void {
  renderHistoryList();
  historyModalEl.hidden = false;
}

function closeHistoryModal(): void {
  historyModalEl.hidden = true;
}

function formatStepTargetLabel(step: ProgramStep): string {
  const meta = getExerciseMeta(step.exercise);
  if (meta.isHold || (step.targetHoldSec !== undefined && step.targetReps === 0)) {
    const secs = step.targetHoldSec ?? meta.defaultHoldSec ?? 30;
    return `${meta.name} ${step.sets}×${secs}s`;
  }
  return `${meta.name} ${step.sets}×${step.targetReps}`;
}

function syncBuilderStepDefaults(): void {
  const ex = progStepExerciseSelect.value as TrackableExercise;
  const meta = EXERCISE_BY_ID[ex];
  if (!meta) return;
  if (meta.isHold) {
    progStepTargetLabel.textContent = 'Sec';
    progStepTargetInput.value = String(meta.defaultHoldSec ?? 30);
    progStepTargetInput.min = '5';
  } else {
    progStepTargetLabel.textContent = 'Reps';
    progStepTargetInput.value = String(meta.defaultReps || 10);
    progStepTargetInput.min = '1';
  }
}

function renderDraftSteps(): void {
  progStepsListEl.innerHTML = '';
  if (draftSteps.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'prog-steps-empty';
    empty.textContent = 'No exercises added yet. Add 1 or more exercises above.';
    progStepsListEl.appendChild(empty);
    return;
  }

  draftSteps.forEach((step, idx) => {
    const li = document.createElement('li');
    li.className = 'prog-step-item';

    const label = document.createElement('span');
    label.textContent = `${idx + 1}. ${formatStepTargetLabel(step)}`;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'btn btn-ghost btn-xs btn-danger-ghost';
    removeBtn.textContent = 'Remove';
    removeBtn.addEventListener('click', () => {
      draftSteps = draftSteps.filter((s) => s.id !== step.id);
      renderDraftSteps();
    });

    li.appendChild(label);
    li.appendChild(removeBtn);
    progStepsListEl.appendChild(li);
  });
}

function renderProgramsList(): void {
  const programs = loadPrograms();
  programsListEl.innerHTML = '';

  for (const program of programs) {
    const card = document.createElement('article');
    card.className = 'program-card';

    const top = document.createElement('div');
    top.className = 'program-card-top';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'program-card-title-wrap';

    const title = document.createElement('h4');
    title.className = 'program-card-title';
    title.textContent = program.name;
    titleWrap.appendChild(title);

    const badge = document.createElement('span');
    badge.className = program.isBuiltIn
      ? 'program-badge'
      : 'program-badge program-badge-custom';
    badge.textContent = program.isBuiltIn ? 'Starter' : 'Custom';
    titleWrap.appendChild(badge);

    top.appendChild(titleWrap);
    card.appendChild(top);

    const desc = document.createElement('p');
    desc.className = 'program-card-desc';
    desc.textContent = program.description;
    card.appendChild(desc);

    const stepsWrap = document.createElement('div');
    stepsWrap.className = 'program-card-steps';
    for (const step of program.steps) {
      const chip = document.createElement('span');
      chip.className = 'program-step-chip';
      chip.textContent = formatStepTargetLabel(step);
      stepsWrap.appendChild(chip);
    }
    card.appendChild(stepsWrap);

    const actions = document.createElement('div');
    actions.className = 'program-card-actions';

    if (!program.isBuiltIn) {
      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-ghost btn-compact btn-danger-ghost';
      deleteBtn.textContent = 'Delete';
      deleteBtn.addEventListener('click', () => {
        deleteCustomProgram(program.id);
        renderProgramsList();
      });
      actions.appendChild(deleteBtn);
    }

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.className = 'btn btn-primary btn-compact';
    startBtn.textContent = 'Start Program';
    startBtn.addEventListener('click', () => {
      startProgram(program);
    });
    actions.appendChild(startBtn);

    card.appendChild(actions);
    programsListEl.appendChild(card);
  }
}

function openProgramsModal(): void {
  progBuilderErrorEl.hidden = true;
  renderProgramsList();
  renderDraftSteps();
  programsModalEl.hidden = false;
}

function closeProgramsModal(): void {
  programsModalEl.hidden = true;
}

function renderProgramRunnerBar(): void {
  if (!activeProgram) {
    programRunnerBar.hidden = true;
    exerciseSelect.disabled = false;
    exerciseSelect.title = 'Exercise mode';
    return;
  }

  const step = activeProgram.program.steps[activeProgram.stepIndex];
  if (!step) {
    activeProgram = null;
    programRunnerBar.hidden = true;
    exerciseSelect.disabled = false;
    return;
  }

  const meta = getExerciseMeta(step.exercise);
  const targetText =
    meta.isHold || (step.targetHoldSec !== undefined && step.targetReps === 0)
      ? `Target ${step.targetHoldSec ?? meta.defaultHoldSec ?? 30}s hold`
      : `Target ${step.targetReps} reps`;

  programRunnerTitleEl.textContent = `${activeProgram.program.name} · Set ${activeProgram.setIndex}/${step.sets}`;
  programRunnerStepEl.textContent = `${meta.name} — ${targetText}`;
  programRunnerBar.hidden = false;
  exerciseSelect.disabled = true;
  exerciseSelect.title = 'Locked to active program step';
}

function syncSimulatorScenarioForExercise(exercise: TrackableExercise): void {
  if (currentMode !== 'simulate' || cameraLayout !== 'single') {
    return;
  }
  const currentMeta = SIMULATOR_SCENARIOS.find((s) => s.id === currentScenario);
  if (currentMeta?.exercise === exercise) {
    return;
  }
  const match = SIMULATOR_SCENARIOS.find((s) => s.exercise === exercise);
  if (match) {
    currentScenario = match.id;
    scenarioSelect.value = match.id;
  }
}

function startProgram(program: ExerciseProgram): void {
  if (program.steps.length === 0) return;

  activeProgram = {
    program,
    stepIndex: 0,
    setIndex: 1,
  };

  const firstStep = program.steps[0];
  analyzer.setSelection(firstStep.exercise);
  exerciseSelect.value = firstStep.exercise;
  syncSimulatorScenarioForExercise(firstStep.exercise);

  closeProgramsModal();
  renderProgramRunnerBar();
  resetSession(true);
  showToast(`Started: ${program.name}`);
}

function exitActiveProgram(): void {
  activeProgram = null;
  renderProgramRunnerBar();
}

function advanceActiveProgram(): void {
  if (!activeProgram) return;

  const summary = buildCurrentSummary();
  const saved = persistSummaryToHistory(summary);

  const currentStep = activeProgram.program.steps[activeProgram.stepIndex];
  if (activeProgram.setIndex < currentStep.sets) {
    activeProgram.setIndex += 1;
  } else if (activeProgram.stepIndex + 1 < activeProgram.program.steps.length) {
    activeProgram.stepIndex += 1;
    activeProgram.setIndex = 1;
  } else {
    const programName = activeProgram.program.name;
    exitActiveProgram();
    resetSession(true);
    showToast(`${programName} complete! Sets saved to History.`);
    return;
  }

  const nextStep = activeProgram.program.steps[activeProgram.stepIndex];
  analyzer.setSelection(nextStep.exercise);
  exerciseSelect.value = nextStep.exercise;
  syncSimulatorScenarioForExercise(nextStep.exercise);
  renderProgramRunnerBar();
  resetSession(true);
  if (saved) {
    showToast('Set saved to History');
  }
}

function resetSession(resetSimClock = false): void {
  analyzer.reset();
  voiceCoach.reset();
  snapshotManager.reset(performance.now());
  prevRepHistoryCount = -1;
  renderRepHistoryStrip();
  renderSnapshotStrip();
  prevFrameMs = null;
  if (resetSimClock && currentMode === 'simulate') {
    simStartMs = performance.now();
  }
}

function getChecksSubtitle(analysis: PostureAnalysis): string {
  if (analysis.exercise !== 'none' && analysis.exercise !== 'standing') {
    const meta = EXERCISE_BY_ID[analysis.exercise];
    if (meta) return `${meta.name} Form`;
  }
  const sel = analyzer.getSelection();
  if (sel !== 'auto') {
    const meta = EXERCISE_BY_ID[sel];
    if (meta) return `${meta.name} Form`;
  }
  return 'Form Checks';
}

function updatePanel(analysis: PostureAnalysis): void {
  if (prevExerciseText !== analysis.exerciseLabel) {
    exerciseLabelEl.textContent = analysis.exerciseLabel;
    prevExerciseText = analysis.exerciseLabel;
  }

  const phaseText = PHASE_LABELS[analysis.phase] ?? analysis.phase;
  if (prevPhaseText !== phaseText) {
    phaseBadgeEl.textContent = phaseText;
    prevPhaseText = phaseText;
  }

  const viewText = VIEW_LABELS[analysis.view] ?? analysis.view;
  if (prevViewText !== viewText) {
    viewBadgeEl.textContent = viewText;
    prevViewText = viewText;
  }

  if (prevStatus !== analysis.status) {
    verdictCardEl.dataset.status = analysis.status;
    prevStatus = analysis.status;
  }

  const verdictTag = VERDICT_TAGS[analysis.status] ?? 'READY';
  if (prevVerdictTag !== verdictTag) {
    verdictTagEl.textContent = verdictTag;
    prevVerdictTag = verdictTag;
  }

  if (prevHeadline !== analysis.headline) {
    postureHeadlineEl.textContent = analysis.headline;
    prevHeadline = analysis.headline;
  }

  if (prevCue !== analysis.primaryCue) {
    primaryCueEl.textContent = analysis.primaryCue;
    prevCue = analysis.primaryCue;
  }

  const checksSubtitle = getChecksSubtitle(analysis);
  if (prevChecksSubtitle !== checksSubtitle) {
    checksSubtitleEl.textContent = checksSubtitle;
    prevChecksSubtitle = checksSubtitle;
  }

  renderChecks(analysis.checks);

  const isPlankMode =
    analysis.exercise === 'plank' ||
    (analyzer.getSelection() === 'plank' && analysis.repCount === 0);

  const nextTotalLabel = isPlankMode ? 'Hold Time' : 'Total Reps';
  const nextGoodLabel = isPlankMode ? 'Good Hold' : 'Good Posture';
  const nextTotalDisplay = isPlankMode
    ? formatHoldTime(analysis.holdSeconds ?? 0)
    : String(analysis.repCount);
  const nextGoodDisplay = isPlankMode
    ? formatHoldTime(analysis.goodHoldSeconds ?? 0)
    : String(analysis.goodRepCount);

  if (prevRepTotalLabel !== nextTotalLabel) {
    repTotalLabelEl.textContent = nextTotalLabel;
    prevRepTotalLabel = nextTotalLabel;
  }

  if (prevRepGoodLabel !== nextGoodLabel) {
    repGoodLabelEl.textContent = nextGoodLabel;
    prevRepGoodLabel = nextGoodLabel;
  }

  if (prevRepTotalDisplay !== nextTotalDisplay) {
    repTotalEl.textContent = nextTotalDisplay;
    prevRepTotalDisplay = nextTotalDisplay;
  }

  if (prevRepGoodDisplay !== nextGoodDisplay) {
    repGoodEl.textContent = nextGoodDisplay;
    prevRepGoodDisplay = nextGoodDisplay;
  }

  const issuesSummary = analysis.lastRepIssues.join(', ');
  if (isPlankMode) {
    const plankVerdict =
      analysis.status === 'good'
        ? 'good'
        : analysis.status === 'needs-fix'
          ? 'needs-fix'
          : 'none';
    if (
      prevLastRepVerdict !== `plank-${plankVerdict}` ||
      prevLastRepIssues !== issuesSummary
    ) {
      repLastVerdictEl.dataset.verdict = plankVerdict;
      if (plankVerdict === 'good') {
        repLastVerdictEl.textContent = 'Holding Good';
        repLastVerdictEl.title = 'Plank alignment looks solid';
      } else if (plankVerdict === 'needs-fix') {
        repLastVerdictEl.textContent = 'Fix Form';
        repLastVerdictEl.title = analysis.primaryCue || 'Adjust plank alignment';
      } else {
        repLastVerdictEl.textContent = 'Hold Ready';
        repLastVerdictEl.title = '';
      }
      prevLastRepVerdict = `plank-${plankVerdict}`;
      prevLastRepIssues = issuesSummary;
    }
  } else if (
    prevLastRepVerdict !== analysis.lastRepVerdict ||
    prevLastRepIssues !== issuesSummary
  ) {
    repLastVerdictEl.dataset.verdict = analysis.lastRepVerdict;
    if (analysis.lastRepVerdict === 'good') {
      repLastVerdictEl.textContent = 'Last: Good';
      repLastVerdictEl.title = 'Last repetition met posture checks';
    } else if (analysis.lastRepVerdict === 'needs-fix') {
      repLastVerdictEl.textContent = 'Last: Fix Needed';
      repLastVerdictEl.title = issuesSummary || 'Form issue detected on last rep';
    } else {
      repLastVerdictEl.textContent = 'No reps yet';
      repLastVerdictEl.title = '';
    }
    prevLastRepVerdict = analysis.lastRepVerdict;
    prevLastRepIssues = issuesSummary;
  }
}

function updateMirrorButton(): void {
  const mirrored = mirrorByMode[currentMode];
  btnMirror.setAttribute('aria-pressed', String(mirrored));
  btnMirror.textContent = mirrored ? 'Mirror: On' : 'Mirror: Off';
}

function showOverlay(options: {
  eyebrow: string;
  title: string;
  message: string;
  isError?: boolean;
  showCameraButton: boolean;
  showVideoButton: boolean;
}): void {
  overlayEyebrow.textContent = options.eyebrow;
  overlayTitle.textContent = options.title;
  overlayMessage.textContent = options.message;
  overlayMessage.classList.toggle('is-error', Boolean(options.isError));
  btnOverlayCamera.hidden = !options.showCameraButton;
  btnOverlayVideo.hidden = !options.showVideoButton;
  stageOverlay.hidden = false;
}

function hideOverlay(): void {
  stageOverlay.hidden = true;
}

function showWebcamReadyOverlay(): void {
  if (cameraLayout === 'dual') {
    showOverlay({
      eyebrow: 'DUAL-CAMERA VISION',
      title: 'Mac Front + iPhone Side Squat Form',
      message:
        'Uses your Mac camera for knee tracking and your iPhone Continuity Camera for side depth & torso lean. Video stays 100% local.',
      isError: false,
      showCameraButton: true,
      showVideoButton: false,
    });
  } else {
    showOverlay({
      eyebrow: 'ON-DEVICE VISION',
      title: 'Ready to check your form',
      message:
        'Video stays on your Mac. Start your camera or launch the live simulator to test posture detection immediately.',
      isError: false,
      showCameraButton: true,
      showVideoButton: false,
    });
  }
}

function updateControlsVisibility(): void {
  for (const mode of ['webcam', 'simulate', 'video'] as const) {
    modeTabs[mode].classList.toggle('is-active', currentMode === mode);
    modeTabs[mode].setAttribute('aria-pressed', String(currentMode === mode));
  }

  layoutToggle.hidden = currentMode === 'video';
  for (const layout of ['single', 'dual'] as const) {
    layoutTabs[layout].classList.toggle('is-active', cameraLayout === layout);
    layoutTabs[layout].setAttribute('aria-pressed', String(cameraLayout === layout));
  }

  controlsWebcam.hidden = currentMode !== 'webcam';
  controlsSimulate.hidden = currentMode !== 'simulate';
  controlsVideo.hidden = currentMode !== 'video';

  const isDual = cameraLayout === 'dual';
  cameraSelectLabel.textContent = isDual ? 'Front' : 'Camera';
  cameraSelect.setAttribute(
    'aria-label',
    isDual ? 'Select front camera' : 'Select camera'
  );
  sideCameraGroup.hidden = !isDual;
  if (!isDual || currentMode !== 'webcam') {
    setContinuityTipOpen(false, false);
  }

  btnOverlayCamera.textContent = isDual ? 'Start Dual Cameras' : 'Start Mac Camera';

  if (currentMode === 'webcam') {
    btnCameraToggle.textContent = cameraStarting
      ? 'Starting...'
      : cameraActive
        ? 'Stop Camera'
        : 'Start Camera';
    btnCameraToggle.classList.toggle('is-stop', cameraActive);
    btnCameraToggle.disabled = cameraStarting;
    btnSwapCameras.disabled =
      cameraStarting || !hasMultipleCameras || !cameraSideSelect.value;
    btnRefreshCameras.disabled = cameraStarting;
  }

  updateMirrorButton();
}

function setContinuityTipOpen(open: boolean, dismissed = false): void {
  continuityTipWrap.classList.toggle('is-open', open);
  continuityTipWrap.classList.toggle('is-dismissed', !open && dismissed);
  btnContinuityTip.setAttribute('aria-expanded', String(open));
  continuityTipPopover.setAttribute('aria-hidden', String(!open));
}

function stopSideStream(message = DEFAULT_SIDE_CAMERA_MESSAGE): void {
  if (sideMediaStream) {
    for (const track of sideMediaStream.getTracks()) {
      track.stop();
    }
    sideMediaStream = null;
  }
  videoSideEl.pause();
  videoSideEl.srcObject = null;
  sideCameraMessage = message;
}

function stopMediaPlayback(): void {
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }
  stopSideStream();

  videoEl.pause();
  videoEl.srcObject = null;
  if (videoObjectUrl) {
    URL.revokeObjectURL(videoObjectUrl);
    videoObjectUrl = null;
  }
  videoEl.removeAttribute('src');
  videoEl.load();

  cameraActive = false;
  cameraStarting = false;
  videoLoaded = false;
}

async function refreshCameraList(): Promise<void> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return;
  }
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === 'videoinput');
    const previousFront = cameraSelect.value;
    const previousSide = cameraSideSelect.value;

    cameraSelect.innerHTML = '';
    cameraSideSelect.innerHTML = '';

    if (videoInputs.length === 0) {
      hasMultipleCameras = false;
      const optFront = document.createElement('option');
      optFront.value = '';
      optFront.textContent = 'No camera detected';
      cameraSelect.appendChild(optFront);

      const optSide = document.createElement('option');
      optSide.value = '';
      optSide.textContent = 'No camera detected';
      cameraSideSelect.appendChild(optSide);
      return;
    }

    const macCam = videoInputs.find((d) => MAC_CAMERA_PATTERN.test(d.label));
    const iphoneCam = videoInputs.find((d) => IPHONE_CAMERA_PATTERN.test(d.label));

    videoInputs.forEach((device, idx) => {
      const label = device.label || `Mac Camera ${idx + 1}`;
      const optFront = document.createElement('option');
      optFront.value = device.deviceId;
      optFront.textContent = label;
      cameraSelect.appendChild(optFront);
    });

    const activeFrontId = mediaStream?.getVideoTracks()[0]?.getSettings().deviceId;
    let chosenFront = '';

    if (activeFrontId && videoInputs.some((d) => d.deviceId === activeFrontId)) {
      chosenFront = activeFrontId;
    } else if (
      userSelectedCameras &&
      previousFront &&
      videoInputs.some((d) => d.deviceId === previousFront)
    ) {
      chosenFront = previousFront;
    } else if (cameraLayout === 'dual') {
      if (macCam) {
        chosenFront = macCam.deviceId;
      } else {
        const nonIphone = videoInputs.find((d) => d.deviceId !== iphoneCam?.deviceId);
        chosenFront = nonIphone?.deviceId ?? videoInputs[0].deviceId;
      }
    } else if (
      previousFront &&
      videoInputs.some((d) => d.deviceId === previousFront)
    ) {
      chosenFront = previousFront;
    } else if (macCam) {
      chosenFront = macCam.deviceId;
    } else {
      chosenFront = videoInputs[0].deviceId;
    }

    cameraSelect.value = chosenFront;

    const distinctInputs = videoInputs.filter((d) => d.deviceId !== '');
    hasMultipleCameras = videoInputs.length >= 2 && distinctInputs.length !== 1;

    if (!hasMultipleCameras) {
      const optSide = document.createElement('option');
      optSide.value = '';
      optSide.textContent = 'Connect iPhone (Continuity Camera)';
      cameraSideSelect.appendChild(optSide);
      cameraSideSelect.value = '';
      return;
    }

    videoInputs.forEach((device, idx) => {
      const label = device.label || `Camera ${idx + 1}`;
      const optSide = document.createElement('option');
      optSide.value = device.deviceId;
      optSide.textContent = label;
      cameraSideSelect.appendChild(optSide);
    });

    const activeSideId = sideMediaStream?.getVideoTracks()[0]?.getSettings().deviceId;
    let chosenSide = '';

    if (
      activeSideId &&
      activeSideId !== chosenFront &&
      videoInputs.some((d) => d.deviceId === activeSideId)
    ) {
      chosenSide = activeSideId;
    } else if (
      userSelectedCameras &&
      previousSide &&
      previousSide !== chosenFront &&
      videoInputs.some((d) => d.deviceId === previousSide)
    ) {
      chosenSide = previousSide;
    } else if (iphoneCam && iphoneCam.deviceId !== chosenFront) {
      chosenSide = iphoneCam.deviceId;
    } else {
      const fallbackSide = videoInputs.find((d) => d.deviceId !== chosenFront);
      chosenSide = fallbackSide?.deviceId ?? videoInputs[1]?.deviceId ?? '';
    }

    cameraSideSelect.value = chosenSide;
  } catch {
    // Ignore enumerateDevices errors when permission isn't granted yet
  }
}

function formatCameraError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Camera permission was denied. Allow camera access in Safari/Chrome settings, or use the Live Simulator below.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No camera was found on this device. Connect a camera or try the Live Simulator immediately.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Camera is currently in use by another app. Close other video apps or try the Live Simulator.';
    }
  }
  return 'Could not access the camera in this browser environment. You can still test all posture checks in the Live Simulator.';
}

async function openSideCameraStream(sideDeviceId: string): Promise<void> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        deviceId: { exact: sideDeviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });

    if (currentMode !== 'webcam' || cameraLayout !== 'dual') {
      for (const t of stream.getTracks()) t.stop();
      return;
    }

    stopSideStream();
    sideMediaStream = stream;
    videoSideEl.srcObject = stream;
    videoSideEl.loop = false;

    const sideTrack = stream.getVideoTracks()[0];
    if (sideTrack) {
      sideTrack.addEventListener('ended', () => {
        if (sideMediaStream === stream) {
          stopSideStream(
            'iPhone Side Camera disconnected — reconnect and click Refresh'
          );
          updateControlsVisibility();
        }
      });
    }

    await videoSideEl.play();
    await getSideDetector().init();

    if (currentMode !== 'webcam' || cameraLayout !== 'dual') {
      stopSideStream();
    }
  } catch {
    stopSideStream(
      'Unable to open Side Camera — unlock iPhone (Continuity Camera) and click Refresh'
    );
  }
}

async function startWebcam(): Promise<void> {
  if (cameraStarting) return;

  if (!navigator.mediaDevices?.getUserMedia) {
    showOverlay({
      eyebrow: 'CAMERA UNAVAILABLE',
      title: 'Camera API unavailable',
      message:
        'This browser context does not expose camera access. Use the Live Simulator or upload a local video file.',
      isError: true,
      showCameraButton: false,
      showVideoButton: false,
    });
    return;
  }

  stopMediaPlayback();
  cameraStarting = true;
  updateControlsVisibility();

  showOverlay({
    eyebrow: 'INITIALIZING',
    title:
      cameraLayout === 'dual'
        ? 'Starting dual cameras & pose models…'
        : 'Starting local camera & pose model…',
    message: 'Loading MediaPipe WASM & pose landmarker locally from your device.',
    isError: false,
    showCameraButton: false,
    showVideoButton: false,
  });

  try {
    await refreshCameraList();

    const selectedFrontId = cameraSelect.value;
    const videoConstraints: MediaTrackConstraints = selectedFrontId
      ? {
          deviceId: { exact: selectedFrontId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }
      : {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 720 },
        };

    const stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    });

    if (currentMode !== 'webcam') {
      for (const t of stream.getTracks()) t.stop();
      cameraStarting = false;
      updateControlsVisibility();
      return;
    }

    mediaStream = stream;
    videoEl.srcObject = stream;
    videoEl.loop = false;
    await videoEl.play();

    await detector.init();

    if (currentMode !== 'webcam') {
      stopMediaPlayback();
      return;
    }

    await refreshCameraList();

    if (cameraLayout === 'dual') {
      const activeFrontId = mediaStream.getVideoTracks()[0]?.getSettings().deviceId;
      const sideId = cameraSideSelect.value;
      if (hasMultipleCameras && sideId && sideId !== activeFrontId) {
        await openSideCameraStream(sideId);
      } else {
        stopSideStream(
          'Connect iPhone (Continuity Camera) and click Refresh to add Side View. iPhone not listed? Plug in via USB cable, click Refresh, then unplug.'
        );
      }
    }

    if (currentMode !== 'webcam') {
      stopMediaPlayback();
      return;
    }

    cameraActive = true;
    cameraStarting = false;
    resetSession();
    hideOverlay();
    updateControlsVisibility();
  } catch (err) {
    stopMediaPlayback();
    cameraStarting = false;
    updateControlsVisibility();
    showOverlay({
      eyebrow: 'CAMERA ACCESS NEEDED',
      title: 'Unable to start Mac camera',
      message: formatCameraError(err),
      isError: true,
      showCameraButton: true,
      showVideoButton: false,
    });
  }
}

function stopWebcam(): void {
  stopMediaPlayback();
  resetSession();
  updateControlsVisibility();
  showWebcamReadyOverlay();
}

async function handleVideoFileSelected(file: File): Promise<void> {
  stopMediaPlayback();
  videoFilename.textContent = file.name;

  showOverlay({
    eyebrow: 'LOADING CLIP',
    title: 'Preparing local video analysis…',
    message: 'Initializing on-device MediaPipe pose landmarker.',
    isError: false,
    showCameraButton: false,
    showVideoButton: false,
  });

  try {
    const objectUrl = URL.createObjectURL(file);
    videoObjectUrl = objectUrl;
    videoEl.srcObject = null;
    videoEl.src = objectUrl;
    videoEl.loop = true;
    videoEl.muted = true;
    videoEl.playsInline = true;

    await new Promise<void>((resolve, reject) => {
      const onLoaded = () => {
        cleanup();
        resolve();
      };
      const onError = () => {
        cleanup();
        reject(new Error('Unsupported or unreadable video format.'));
      };
      const cleanup = () => {
        videoEl.removeEventListener('loadeddata', onLoaded);
        videoEl.removeEventListener('error', onError);
      };
      videoEl.addEventListener('loadeddata', onLoaded);
      videoEl.addEventListener('error', onError);
    });

    await detector.init();
    await videoEl.play();

    if (currentMode !== 'video') {
      stopMediaPlayback();
      return;
    }

    videoLoaded = true;
    resetSession();
    hideOverlay();
  } catch {
    stopMediaPlayback();
    showOverlay({
      eyebrow: 'VIDEO ERROR',
      title: 'Could not play selected video',
      message: 'Try an MP4, MOV, or WebM clip encoded with H.264 or VP9.',
      isError: true,
      showCameraButton: false,
      showVideoButton: true,
    });
  }
}

function setLayout(layout: CameraLayout): void {
  if (hasBootstrapped && cameraLayout === layout) {
    return;
  }

  const wasCameraActive = cameraActive;
  cameraLayout = layout;
  resetSession();

  if (currentMode === 'simulate') {
    populateScenarioSelect();
    simStartMs = performance.now();
    updateControlsVisibility();
    return;
  }

  if (currentMode === 'webcam') {
    if (wasCameraActive) {
      void startWebcam();
    } else {
      void refreshCameraList().then(() => {
        updateControlsVisibility();
      });
      updateControlsVisibility();
      showWebcamReadyOverlay();
    }
    return;
  }

  updateControlsVisibility();
}

function setMode(mode: InputMode): void {
  if (hasBootstrapped && currentMode === mode) {
    return;
  }

  stopMediaPlayback();
  currentMode = mode;
  resetSession();
  if (mode === 'simulate') {
    populateScenarioSelect();
  }
  updateControlsVisibility();

  if (mode === 'simulate') {
    simStartMs = performance.now();
    hideOverlay();
  } else if (mode === 'webcam') {
    showWebcamReadyOverlay();
  } else {
    videoFilename.textContent = 'No clip selected';
    showOverlay({
      eyebrow: 'LOCAL VIDEO',
      title: 'Analyze a saved workout video',
      message:
        'Choose an MP4, MOV, or WebM file from your Mac. Frames are processed locally without uploading.',
      isError: false,
      showCameraButton: false,
      showVideoButton: true,
    });
  }
}

function processAnalysisEffects(analysis: PostureAnalysis, nowMs: number): void {
  latestAnalysis = analysis;
  updatePanel(analysis);

  if (!summaryModalEl.hidden) {
    return;
  }

  voiceCoach.update(analysis, nowMs);
  const addedSnapshot = snapshotManager.recordFrame(
    analysis,
    captureCanvasDataUrl,
    nowMs
  );
  renderRepHistoryStrip();
  if (addedSnapshot) {
    renderSnapshotStrip();
  }
}

function renderFrame(nowMs: number): void {
  const rawDt = prevFrameMs === null ? 1 / 60 : (nowMs - prevFrameMs) / 1000;
  prevFrameMs = nowMs;
  const dtSec = Math.min(0.1, Math.max(0.01, rawDt));

  const isSimulated = currentMode === 'simulate';
  const useDualStage = cameraLayout === 'dual' && currentMode !== 'video';

  if (useDualStage) {
    let frontLm: NormalizedLandmark[] | null = null;
    let sideLm: NormalizedLandmark[] | null = null;

    if (isSimulated) {
      const elapsedSec = Math.max(0, (nowMs - simStartMs) / 1000);
      const frame = generateDualSimulatedPose(currentDualScenario, elapsedSec);
      frontLm = frame.front;
      sideLm = frame.side;
    } else if (cameraActive) {
      if (detector.isReady()) {
        frontLm = detector.detect(videoEl, nowMs);
      }
      if (sideMediaStream && sideDetector?.isReady()) {
        sideLm = sideDetector.detect(videoSideEl, nowMs);
      }
    }

    const analysis = analyzer.analyzeDual(frontLm, sideLm, dtSec);

    renderDualPoseStage(ctx!, stageWidth, stageHeight, {
      front: {
        video: cameraActive ? videoEl : null,
        landmarks: frontLm,
        mirrored: mirrorByMode[currentMode],
        label: isSimulated ? 'FRONT · SIM' : 'FRONT · MAC',
        isSimulated,
        placeholderText: cameraActive
          ? 'Step into Front Camera view...'
          : 'Waiting for Mac Front Camera...',
      },
      side: {
        video: cameraActive && sideMediaStream ? videoSideEl : null,
        landmarks: sideLm,
        mirrored: isSimulated ? mirrorByMode.simulate : false,
        label: isSimulated ? 'SIDE · SIM' : 'SIDE · IPHONE',
        isSimulated,
        placeholderText:
          cameraActive && sideMediaStream
            ? 'Step into iPhone Side Camera view...'
            : sideCameraMessage,
      },
      analysis,
    });

    processAnalysisEffects(analysis, nowMs);
    rafId = requestAnimationFrame(renderFrame);
    return;
  }

  let landmarks: NormalizedLandmark[] | null = null;
  let activeVideo: HTMLVideoElement | null = null;

  if (isSimulated) {
    const elapsedSec = Math.max(0, (nowMs - simStartMs) / 1000);
    landmarks = generateSimulatedPose(currentScenario, elapsedSec);
  } else if (
    (currentMode === 'webcam' && cameraActive) ||
    (currentMode === 'video' && videoLoaded)
  ) {
    activeVideo = videoEl;
    if (detector.isReady()) {
      landmarks = detector.detect(videoEl, nowMs);
    }
  }

  const analysis = analyzer.analyze(landmarks, dtSec);

  renderPoseStage(ctx!, stageWidth, stageHeight, {
    video: activeVideo,
    landmarks,
    analysis,
    mirrored: mirrorByMode[currentMode],
    isSimulated,
  });

  processAnalysisEffects(analysis, nowMs);
  rafId = requestAnimationFrame(renderFrame);
}

function wireEvents(): void {
  modeTabs.webcam.addEventListener('click', () => setMode('webcam'));
  modeTabs.simulate.addEventListener('click', () => setMode('simulate'));
  modeTabs.video.addEventListener('click', () => setMode('video'));

  layoutTabs.single.addEventListener('click', () => setLayout('single'));
  layoutTabs.dual.addEventListener('click', () => setLayout('dual'));

  btnPrograms.addEventListener('click', () => {
    openProgramsModal();
  });

  btnHistory.addEventListener('click', () => {
    openHistoryModal();
  });

  btnVoice.addEventListener('click', () => {
    voiceCoach.setEnabled(!voiceCoach.isEnabled());
    updateVoiceButton();
  });

  btnProgramNext.addEventListener('click', () => {
    advanceActiveProgram();
  });

  btnProgramExit.addEventListener('click', () => {
    exitActiveProgram();
  });

  exerciseSelect.addEventListener('change', () => {
    if (activeProgram) return;
    const next = exerciseSelect.value;
    if (isValidSelection(next)) {
      analyzer.setSelection(next);
    }
  });

  for (const level of ['lenient', 'standard', 'strict'] as const) {
    strictnessBtns[level].addEventListener('click', () => {
      analyzer.setStrictness(level);
      updateStrictnessButtons(level);
    });
  }

  btnOverlayCamera.addEventListener('click', () => {
    void startWebcam();
  });

  btnTrySimulator.addEventListener('click', () => {
    setMode('simulate');
  });

  btnCameraToggle.addEventListener('click', () => {
    if (cameraActive) {
      stopWebcam();
    } else {
      void startWebcam();
    }
  });

  cameraSelect.addEventListener('change', () => {
    userSelectedCameras = true;
    if (
      cameraLayout === 'dual' &&
      hasMultipleCameras &&
      cameraSelect.value === cameraSideSelect.value
    ) {
      const other = Array.from(cameraSideSelect.options).find(
        (opt) => opt.value && opt.value !== cameraSelect.value
      );
      if (other) {
        cameraSideSelect.value = other.value;
      }
    }
    if (currentMode === 'webcam' && cameraActive) {
      void startWebcam();
    }
  });

  cameraSideSelect.addEventListener('change', () => {
    userSelectedCameras = true;
    if (
      cameraLayout === 'dual' &&
      hasMultipleCameras &&
      cameraSideSelect.value === cameraSelect.value
    ) {
      const other = Array.from(cameraSelect.options).find(
        (opt) => opt.value && opt.value !== cameraSideSelect.value
      );
      if (other) {
        cameraSelect.value = other.value;
      }
    }
    updateControlsVisibility();
    if (currentMode === 'webcam' && cameraActive) {
      void startWebcam();
    }
  });

  btnSwapCameras.addEventListener('click', () => {
    if (!hasMultipleCameras || !cameraSideSelect.value) {
      return;
    }
    const frontId = cameraSelect.value;
    const sideId = cameraSideSelect.value;
    if (frontId === sideId) {
      return;
    }
    cameraSelect.value = sideId;
    cameraSideSelect.value = frontId;
    userSelectedCameras = true;
    updateControlsVisibility();

    if (currentMode === 'webcam' && cameraActive) {
      void startWebcam();
    }
  });

  btnRefreshCameras.addEventListener('click', () => {
    void (async () => {
      await refreshCameraList();
      updateControlsVisibility();
      if (
        currentMode === 'webcam' &&
        cameraLayout === 'dual' &&
        cameraActive &&
        !sideMediaStream &&
        hasMultipleCameras &&
        cameraSideSelect.value &&
        cameraSideSelect.value !== mediaStream?.getVideoTracks()[0]?.getSettings().deviceId
      ) {
        await openSideCameraStream(cameraSideSelect.value);
        updateControlsVisibility();
      }
    })();
  });

  btnContinuityTip.addEventListener('click', (event) => {
    event.stopPropagation();
    const isOpen = continuityTipWrap.classList.contains('is-open');
    if (isOpen) {
      setContinuityTipOpen(false, true);
      btnContinuityTip.blur();
    } else {
      setContinuityTipOpen(true, false);
    }
  });

  continuityTipWrap.addEventListener('mouseleave', () => {
    continuityTipWrap.classList.remove('is-dismissed');
  });

  continuityTipWrap.addEventListener('focusout', (event) => {
    const nextTarget = event.relatedTarget as Node | null;
    if (!nextTarget || !continuityTipWrap.contains(nextTarget)) {
      continuityTipWrap.classList.remove('is-dismissed');
    }
  });

  document.addEventListener('click', (event) => {
    if (
      continuityTipWrap.classList.contains('is-open') &&
      !continuityTipWrap.contains(event.target as Node)
    ) {
      setContinuityTipOpen(false, false);
    }
  });

  const handleDeviceChange = () => {
    void refreshCameraList().then(() => {
      updateControlsVisibility();
    });
  };
  navigator.mediaDevices?.addEventListener('devicechange', handleDeviceChange);

  scenarioSelect.addEventListener('change', () => {
    const next = scenarioSelect.value;
    if (cameraLayout === 'dual') {
      if (isValidDualScenario(next)) {
        currentDualScenario = next;
        resetSession(true);
      }
    } else if (isValidScenario(next)) {
      currentScenario = next;
      resetSession(true);
    }
  });

  videoUpload.addEventListener('change', () => {
    const file = videoUpload.files?.[0];
    if (!file) return;
    if (currentMode !== 'video') {
      setMode('video');
    }
    void handleVideoFileSelected(file);
    videoUpload.value = '';
  });

  btnMirror.addEventListener('click', () => {
    mirrorByMode[currentMode] = !mirrorByMode[currentMode];
    updateMirrorButton();
  });

  btnReset.addEventListener('click', () => {
    resetSession(true);
    if (currentMode === 'video' && videoLoaded) {
      videoEl.currentTime = 0;
    }
  });

  btnEndSet.addEventListener('click', () => {
    openSummaryModal();
  });

  btnCloseSummary.addEventListener('click', () => {
    closeSummaryModal();
  });

  btnNewSet.addEventListener('click', () => {
    const summary = buildCurrentSummary();
    const saved = persistSummaryToHistory(summary);
    closeSummaryModal();
    resetSession(true);
    if (currentMode === 'video' && videoLoaded) {
      videoEl.currentTime = 0;
    }
    if (saved) {
      showToast('Set saved to History');
    }
  });

  btnCloseHistory.addEventListener('click', () => {
    closeHistoryModal();
  });

  btnClearHistory.addEventListener('click', () => {
    clearWorkoutHistory();
    renderHistoryList();
    showToast('Workout history cleared');
  });

  btnClosePrograms.addEventListener('click', () => {
    closeProgramsModal();
  });

  progStepExerciseSelect.addEventListener('change', () => {
    syncBuilderStepDefaults();
  });

  btnAddProgStep.addEventListener('click', () => {
    const exercise = progStepExerciseSelect.value as TrackableExercise;
    const meta = EXERCISE_BY_ID[exercise];
    if (!meta) return;

    const sets = Math.max(
      1,
      Math.min(12, Math.round(Number(progStepSetsInput.value) || 3))
    );
    const fallbackTarget = meta.isHold
      ? (meta.defaultHoldSec ?? 30)
      : meta.defaultReps;
    const target = Math.max(
      meta.isHold ? 5 : 1,
      Math.min(120, Math.round(Number(progStepTargetInput.value) || fallbackTarget))
    );

    const step: ProgramStep = meta.isHold
      ? {
          id: `draft-${Date.now()}-${draftStepSeq++}`,
          exercise,
          sets,
          targetReps: 0,
          targetHoldSec: target,
        }
      : {
          id: `draft-${Date.now()}-${draftStepSeq++}`,
          exercise,
          sets,
          targetReps: target,
        };

    draftSteps.push(step);
    progBuilderErrorEl.hidden = true;
    renderDraftSteps();
  });

  programBuilderForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const name = progNameInput.value.trim();
    if (!name) {
      progBuilderErrorEl.textContent = 'Enter a program name.';
      progBuilderErrorEl.hidden = false;
      progNameInput.focus();
      return;
    }
    if (draftSteps.length === 0) {
      progBuilderErrorEl.textContent = 'Add at least one exercise step before saving.';
      progBuilderErrorEl.hidden = false;
      return;
    }

    saveCustomProgram({
      name,
      description: progDescInput.value.trim(),
      steps: draftSteps,
    });

    progNameInput.value = '';
    progDescInput.value = '';
    draftSteps = [];
    progBuilderErrorEl.hidden = true;
    renderDraftSteps();
    renderProgramsList();
    showToast(`Saved program: ${name}`);
  });

  btnCloseSnapshot.addEventListener('click', () => {
    closeSnapshotModal();
  });

  summaryModalEl.addEventListener('click', (event) => {
    if (event.target === summaryModalEl) {
      closeSummaryModal();
    }
  });

  historyModalEl.addEventListener('click', (event) => {
    if (event.target === historyModalEl) {
      closeHistoryModal();
    }
  });

  programsModalEl.addEventListener('click', (event) => {
    if (event.target === programsModalEl) {
      closeProgramsModal();
    }
  });

  snapshotModalEl.addEventListener('click', (event) => {
    if (event.target === snapshotModalEl) {
      closeSnapshotModal();
    }
  });

  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!snapshotModalEl.hidden) {
      closeSnapshotModal();
    } else if (!summaryModalEl.hidden) {
      closeSummaryModal();
    } else if (!historyModalEl.hidden) {
      closeHistoryModal();
    } else if (!programsModalEl.hidden) {
      closeProgramsModal();
    } else if (
      continuityTipWrap.classList.contains('is-open') ||
      continuityTipWrap.matches(':hover') ||
      continuityTipWrap.matches(':focus-within')
    ) {
      setContinuityTipOpen(false, true);
      if (continuityTipWrap.contains(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
      }
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    syncCanvasSize();
  });
  resizeObserver.observe(stageFrame);
  window.addEventListener('resize', syncCanvasSize);

  window.addEventListener('pagehide', () => {
    navigator.mediaDevices?.removeEventListener('devicechange', handleDeviceChange);
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    voiceCoach.reset();
    stopMediaPlayback();
    detector.dispose();
    sideDetector?.dispose();
  });
}

function bootstrap(): void {
  populateExerciseSelect(exerciseSelect, true);
  populateExerciseSelect(progStepExerciseSelect, false);
  syncBuilderStepDefaults();

  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const layoutParam = params.get('layout');
  const scenarioParam = params.get('scenario');
  const strictnessParam = params.get('strictness');
  const exerciseParam = params.get('exercise');
  const voiceParam = params.get('voice');

  if (layoutParam === 'dual' || layoutParam === 'single') {
    cameraLayout = layoutParam;
  }

  if (isValidDualScenario(scenarioParam)) {
    currentDualScenario = scenarioParam;
    if (layoutParam !== 'single') {
      cameraLayout = 'dual';
    }
  } else if (isValidScenario(scenarioParam)) {
    currentScenario = scenarioParam;
  }

  const initialStrictness: StrictnessLevel = isValidStrictness(strictnessParam)
    ? strictnessParam
    : 'standard';
  analyzer.setStrictness(initialStrictness);
  updateStrictnessButtons(initialStrictness);

  const initialSelection: ExerciseSelection = isValidSelection(exerciseParam)
    ? exerciseParam
    : 'auto';
  analyzer.setSelection(initialSelection);
  exerciseSelect.value = initialSelection;

  if (voiceParam === 'off' || voiceParam === 'false') {
    voiceCoach.setEnabled(false);
  }
  updateVoiceButton();

  populateScenarioSelect();
  syncCanvasSize();
  wireEvents();

  if (modeParam === 'simulate' || modeParam === 'video' || modeParam === 'webcam') {
    setMode(modeParam);
  } else {
    setMode('webcam');
  }
  hasBootstrapped = true;

  void refreshCameraList().then(() => {
    updateControlsVisibility();
  });
  rafId = requestAnimationFrame(renderFrame);
}

bootstrap();
