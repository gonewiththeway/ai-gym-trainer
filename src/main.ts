import { SIMULATOR_SCENARIOS, generateSimulatedPose } from './core/simulator';
import { SquatPostureAnalyzer } from './core/squatAnalyzer';
import type {
  CameraView,
  NormalizedLandmark,
  PostureAnalysis,
  PostureCheck,
  PostureStatus,
  SimulatorScenarioId,
  SquatPhase,
} from './core/types';
import { renderPoseStage } from './ui/skeletonRenderer';
import { LocalPoseDetector } from './vision/poseDetector';

type InputMode = 'webcam' | 'simulate' | 'video';

interface CheckRowRefs {
  item: HTMLLIElement;
  label: HTMLSpanElement;
  value: HTMLSpanElement;
  message: HTMLParagraphElement;
  lastStatus: string;
  lastLabel: string;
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
    message: 'Waiting for squat movement.',
    affectedJoints: [],
  },
  {
    id: 'knee-alignment',
    label: 'Knee Alignment',
    status: 'ok',
    valueLabel: '--',
    message: 'Keep knees tracking over toes.',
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
};

const VIEW_LABELS: Record<CameraView, string> = {
  front: 'Front View',
  'side-left': 'Left Side',
  'side-right': 'Right Side',
};

const VERDICT_TAGS: Record<PostureStatus, string> = {
  good: 'GOOD POSTURE',
  'needs-fix': 'FIX POSTURE',
  'adjust-framing': 'ADJUST',
  ready: 'READY',
  'no-person': 'READY',
};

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

const stageFrame = getEl<HTMLDivElement>('stage-frame');
const stageCanvas = getEl<HTMLCanvasElement>('stage-canvas');
const videoEl = getEl<HTMLVideoElement>('webcam-video');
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
const cameraSelect = getEl<HTMLSelectElement>('camera-select');
const scenarioSelect = getEl<HTMLSelectElement>('scenario-select');
const videoUpload = getEl<HTMLInputElement>('video-upload');
const videoFilename = getEl<HTMLSpanElement>('video-filename');
const btnMirror = getEl<HTMLButtonElement>('btn-mirror');
const btnReset = getEl<HTMLButtonElement>('btn-reset');

const exerciseLabelEl = getEl<HTMLDivElement>('exercise-label');
const phaseBadgeEl = getEl<HTMLSpanElement>('phase-badge');
const viewBadgeEl = getEl<HTMLSpanElement>('view-badge');
const verdictCardEl = getEl<HTMLElement>('verdict-card');
const verdictTagEl = getEl<HTMLSpanElement>('verdict-tag');
const postureHeadlineEl = getEl<HTMLDivElement>('posture-headline');
const primaryCueEl = getEl<HTMLParagraphElement>('primary-cue');
const checksListEl = getEl<HTMLUListElement>('checks-list');
const repTotalEl = getEl<HTMLSpanElement>('rep-total');
const repGoodEl = getEl<HTMLSpanElement>('rep-good');
const repLastVerdictEl = getEl<HTMLSpanElement>('rep-last-verdict');

const ctx = stageCanvas.getContext('2d');
if (!ctx) {
  throw new Error('Could not acquire 2D canvas context');
}

const analyzer = new SquatPostureAnalyzer();
const detector = new LocalPoseDetector();

let currentMode: InputMode = 'webcam';
let hasBootstrapped = false;
let currentScenario: SimulatorScenarioId = SIMULATOR_SCENARIOS[0]?.id ?? 'good-squat';
let mirrorByMode: Record<InputMode, boolean> = {
  webcam: true,
  simulate: false,
  video: false,
};

let mediaStream: MediaStream | null = null;
let videoObjectUrl: string | null = null;
let videoLoaded = false;
let cameraActive = false;
let cameraStarting = false;
let simStartMs = performance.now();
let rafId: number | null = null;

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
let prevRepTotal = -1;
let prevRepGood = -1;
let prevLastRepVerdict = '';
let prevLastRepIssues = '';
const checkRowMap = new Map<string, CheckRowRefs>();

function isValidScenario(id: string | null): id is SimulatorScenarioId {
  return Boolean(id && SIMULATOR_SCENARIOS.some((s) => s.id === id));
}

function populateScenarioSelect(): void {
  scenarioSelect.innerHTML = '';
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

  const value = document.createElement('span');
  value.className = 'check-value';
  value.textContent = check.valueLabel;

  nameWrap.appendChild(dot);
  nameWrap.appendChild(label);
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
    value,
    message,
    lastStatus: check.status,
    lastLabel: check.label,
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

  renderChecks(analysis.checks);

  if (prevRepTotal !== analysis.repCount) {
    repTotalEl.textContent = String(analysis.repCount);
    prevRepTotal = analysis.repCount;
  }

  if (prevRepGood !== analysis.goodRepCount) {
    repGoodEl.textContent = String(analysis.goodRepCount);
    prevRepGood = analysis.goodRepCount;
  }

  const issuesSummary = analysis.lastRepIssues.join(', ');
  if (
    prevLastRepVerdict !== analysis.lastRepVerdict ||
    prevLastRepIssues !== issuesSummary
  ) {
    repLastVerdictEl.dataset.verdict = analysis.lastRepVerdict;
    if (analysis.lastRepVerdict === 'good') {
      repLastVerdictEl.textContent = 'Last: Good';
      repLastVerdictEl.title = 'Last repetition met squat posture checks';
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

function updateControlsVisibility(): void {
  for (const mode of ['webcam', 'simulate', 'video'] as const) {
    modeTabs[mode].classList.toggle('is-active', currentMode === mode);
    modeTabs[mode].setAttribute('aria-pressed', String(currentMode === mode));
  }

  controlsWebcam.hidden = currentMode !== 'webcam';
  controlsSimulate.hidden = currentMode !== 'simulate';
  controlsVideo.hidden = currentMode !== 'video';

  if (currentMode === 'webcam') {
    btnCameraToggle.textContent = cameraStarting
      ? 'Starting...'
      : cameraActive
        ? 'Stop Camera'
        : 'Start Camera';
    btnCameraToggle.classList.toggle('is-stop', cameraActive);
    btnCameraToggle.disabled = cameraStarting;
  }

  updateMirrorButton();
}

function stopMediaPlayback(): void {
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      track.stop();
    }
    mediaStream = null;
  }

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
    const previousValue = cameraSelect.value;

    cameraSelect.innerHTML = '';
    if (videoInputs.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = 'No camera detected';
      cameraSelect.appendChild(opt);
      return;
    }

    videoInputs.forEach((device, idx) => {
      const opt = document.createElement('option');
      opt.value = device.deviceId;
      opt.textContent = device.label || `Mac Camera ${idx + 1}`;
      cameraSelect.appendChild(opt);
    });

    if (previousValue && videoInputs.some((d) => d.deviceId === previousValue)) {
      cameraSelect.value = previousValue;
    } else if (mediaStream) {
      const activeTrack = mediaStream.getVideoTracks()[0];
      const activeId = activeTrack?.getSettings().deviceId;
      if (activeId && videoInputs.some((d) => d.deviceId === activeId)) {
        cameraSelect.value = activeId;
      }
    }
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
    title: 'Starting local camera & pose model…',
    message: 'Loading MediaPipe WASM & pose landmarker locally from your device.',
    isError: false,
    showCameraButton: false,
    showVideoButton: false,
  });

  try {
    const selectedId = cameraSelect.value;
    const videoConstraints: MediaTrackConstraints = selectedId
      ? {
          deviceId: { exact: selectedId },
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

    cameraActive = true;
    cameraStarting = false;
    analyzer.reset();
    hideOverlay();
    updateControlsVisibility();
    await refreshCameraList();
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
  analyzer.reset();
  updateControlsVisibility();
  showOverlay({
    eyebrow: 'ON-DEVICE VISION',
    title: 'Ready to check your squat form',
    message:
      'Video stays on your Mac. Start your camera or launch the live simulator to test posture detection immediately.',
    isError: false,
    showCameraButton: true,
    showVideoButton: false,
  });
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
    analyzer.reset();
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

function setMode(mode: InputMode): void {
  if (hasBootstrapped && currentMode === mode) {
    return;
  }

  stopMediaPlayback();
  currentMode = mode;
  analyzer.reset();
  updateControlsVisibility();

  if (mode === 'simulate') {
    simStartMs = performance.now();
    hideOverlay();
  } else if (mode === 'webcam') {
    showOverlay({
      eyebrow: 'ON-DEVICE VISION',
      title: 'Ready to check your squat form',
      message:
        'Video stays on your Mac. Start your camera or launch the live simulator to test posture detection immediately.',
      isError: false,
      showCameraButton: true,
      showVideoButton: false,
    });
  } else {
    videoFilename.textContent = 'No clip selected';
    showOverlay({
      eyebrow: 'LOCAL VIDEO',
      title: 'Analyze a saved squat video',
      message:
        'Choose an MP4, MOV, or WebM file from your Mac. Frames are processed locally without uploading.',
      isError: false,
      showCameraButton: false,
      showVideoButton: true,
    });
  }
}

function renderFrame(nowMs: number): void {
  let landmarks: NormalizedLandmark[] | null = null;
  let activeVideo: HTMLVideoElement | null = null;
  const isSimulated = currentMode === 'simulate';

  if (currentMode === 'simulate') {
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

  const analysis = analyzer.analyze(landmarks);

  renderPoseStage(ctx!, stageWidth, stageHeight, {
    video: activeVideo,
    landmarks,
    analysis,
    mirrored: mirrorByMode[currentMode],
    isSimulated,
  });

  updatePanel(analysis);
  rafId = requestAnimationFrame(renderFrame);
}

function wireEvents(): void {
  modeTabs.webcam.addEventListener('click', () => setMode('webcam'));
  modeTabs.simulate.addEventListener('click', () => setMode('simulate'));
  modeTabs.video.addEventListener('click', () => setMode('video'));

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
    if (currentMode === 'webcam' && cameraActive) {
      void startWebcam();
    }
  });

  scenarioSelect.addEventListener('change', () => {
    const next = scenarioSelect.value;
    if (isValidScenario(next)) {
      currentScenario = next;
      analyzer.reset();
      simStartMs = performance.now();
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
    analyzer.reset();
    if (currentMode === 'simulate') {
      simStartMs = performance.now();
    } else if (currentMode === 'video' && videoLoaded) {
      videoEl.currentTime = 0;
    }
  });

  const resizeObserver = new ResizeObserver(() => {
    syncCanvasSize();
  });
  resizeObserver.observe(stageFrame);
  window.addEventListener('resize', syncCanvasSize);

  window.addEventListener('pagehide', () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    stopMediaPlayback();
    detector.dispose();
  });
}

function bootstrap(): void {
  const params = new URLSearchParams(window.location.search);
  const modeParam = params.get('mode');
  const scenarioParam = params.get('scenario');

  if (isValidScenario(scenarioParam)) {
    currentScenario = scenarioParam;
  }

  populateScenarioSelect();
  syncCanvasSize();
  wireEvents();

  if (modeParam === 'simulate' || modeParam === 'video' || modeParam === 'webcam') {
    setMode(modeParam);
  } else {
    setMode('webcam');
  }
  hasBootstrapped = true;

  void refreshCameraList();
  rafId = requestAnimationFrame(renderFrame);
}

bootstrap();
