import {
  POSE_LANDMARKS,
  type CheckSeverity,
  type NormalizedLandmark,
  type PostureAnalysis,
} from '../core/types';

export interface RenderPoseStageOptions {
  video?: HTMLVideoElement | null;
  landmarks: NormalizedLandmark[] | null;
  analysis: PostureAnalysis;
  mirrored: boolean;
  isSimulated: boolean;
}

interface StageTransform {
  offsetX: number;
  offsetY: number;
  drawW: number;
  drawH: number;
}

interface ProjectedPoint {
  x: number;
  y: number;
  visible: boolean;
}

const COLOR_ERROR = '#ef4444';
const COLOR_WARN = '#f59e0b';
const COLOR_GOOD = '#10b981';
const COLOR_READY = '#e2e8f0';
const COLOR_OUTLINE = 'rgba(12, 14, 18, 0.85)';

const SEVERITY_RANK: Record<CheckSeverity, number> = {
  ok: 0,
  warn: 1,
  error: 2,
};

const PRIMARY_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  // Torso
  [POSE_LANDMARKS.LEFT_SHOULDER, POSE_LANDMARKS.RIGHT_SHOULDER],
  [POSE_LANDMARKS.LEFT_HIP, POSE_LANDMARKS.RIGHT_HIP],
  [POSE_LANDMARKS.LEFT_SHOULDER, POSE_LANDMARKS.LEFT_HIP],
  [POSE_LANDMARKS.RIGHT_SHOULDER, POSE_LANDMARKS.RIGHT_HIP],
  // Left arm
  [POSE_LANDMARKS.LEFT_SHOULDER, POSE_LANDMARKS.LEFT_ELBOW],
  [POSE_LANDMARKS.LEFT_ELBOW, POSE_LANDMARKS.LEFT_WRIST],
  // Right arm
  [POSE_LANDMARKS.RIGHT_SHOULDER, POSE_LANDMARKS.RIGHT_ELBOW],
  [POSE_LANDMARKS.RIGHT_ELBOW, POSE_LANDMARKS.RIGHT_WRIST],
  // Left leg
  [POSE_LANDMARKS.LEFT_HIP, POSE_LANDMARKS.LEFT_KNEE],
  [POSE_LANDMARKS.LEFT_KNEE, POSE_LANDMARKS.LEFT_ANKLE],
  // Right leg
  [POSE_LANDMARKS.RIGHT_HIP, POSE_LANDMARKS.RIGHT_KNEE],
  [POSE_LANDMARKS.RIGHT_KNEE, POSE_LANDMARKS.RIGHT_ANKLE],
  // Feet
  [POSE_LANDMARKS.LEFT_ANKLE, POSE_LANDMARKS.LEFT_HEEL],
  [POSE_LANDMARKS.LEFT_HEEL, POSE_LANDMARKS.LEFT_FOOT_INDEX],
  [POSE_LANDMARKS.LEFT_ANKLE, POSE_LANDMARKS.LEFT_FOOT_INDEX],
  [POSE_LANDMARKS.RIGHT_ANKLE, POSE_LANDMARKS.RIGHT_HEEL],
  [POSE_LANDMARKS.RIGHT_HEEL, POSE_LANDMARKS.RIGHT_FOOT_INDEX],
  [POSE_LANDMARKS.RIGHT_ANKLE, POSE_LANDMARKS.RIGHT_FOOT_INDEX],
];

const DETAIL_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  // Head / face
  [POSE_LANDMARKS.LEFT_EAR, POSE_LANDMARKS.LEFT_EYE],
  [POSE_LANDMARKS.LEFT_EYE, POSE_LANDMARKS.NOSE],
  [POSE_LANDMARKS.NOSE, POSE_LANDMARKS.RIGHT_EYE],
  [POSE_LANDMARKS.RIGHT_EYE, POSE_LANDMARKS.RIGHT_EAR],
  [POSE_LANDMARKS.MOUTH_LEFT, POSE_LANDMARKS.MOUTH_RIGHT],
  // Hands
  [POSE_LANDMARKS.LEFT_WRIST, POSE_LANDMARKS.LEFT_PINKY],
  [POSE_LANDMARKS.LEFT_WRIST, POSE_LANDMARKS.LEFT_INDEX],
  [POSE_LANDMARKS.LEFT_WRIST, POSE_LANDMARKS.LEFT_THUMB],
  [POSE_LANDMARKS.RIGHT_WRIST, POSE_LANDMARKS.RIGHT_PINKY],
  [POSE_LANDMARKS.RIGHT_WRIST, POSE_LANDMARKS.RIGHT_INDEX],
  [POSE_LANDMARKS.RIGHT_WRIST, POSE_LANDMARKS.RIGHT_THUMB],
];

const PRIMARY_JOINTS = new Set<number>([
  POSE_LANDMARKS.LEFT_SHOULDER,
  POSE_LANDMARKS.RIGHT_SHOULDER,
  POSE_LANDMARKS.LEFT_ELBOW,
  POSE_LANDMARKS.RIGHT_ELBOW,
  POSE_LANDMARKS.LEFT_WRIST,
  POSE_LANDMARKS.RIGHT_WRIST,
  POSE_LANDMARKS.LEFT_HIP,
  POSE_LANDMARKS.RIGHT_HIP,
  POSE_LANDMARKS.LEFT_KNEE,
  POSE_LANDMARKS.RIGHT_KNEE,
  POSE_LANDMARKS.LEFT_ANKLE,
  POSE_LANDMARKS.RIGHT_ANKLE,
  POSE_LANDMARKS.LEFT_HEEL,
  POSE_LANDMARKS.RIGHT_HEEL,
  POSE_LANDMARKS.LEFT_FOOT_INDEX,
  POSE_LANDMARKS.RIGHT_FOOT_INDEX,
]);

const MAJOR_JOINTS = new Set<number>([
  POSE_LANDMARKS.LEFT_SHOULDER,
  POSE_LANDMARKS.RIGHT_SHOULDER,
  POSE_LANDMARKS.LEFT_HIP,
  POSE_LANDMARKS.RIGHT_HIP,
  POSE_LANDMARKS.LEFT_KNEE,
  POSE_LANDMARKS.RIGHT_KNEE,
]);

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getCoverTransform(
  stageW: number,
  stageH: number,
  sourceW: number,
  sourceH: number
): StageTransform {
  const scale = Math.max(stageW / sourceW, stageH / sourceH);
  const drawW = sourceW * scale;
  const drawH = sourceH * scale;
  return {
    offsetX: (stageW - drawW) / 2,
    offsetY: (stageH - drawH) / 2,
    drawW,
    drawH,
  };
}

function getSimulatorTransform(stageW: number, stageH: number): StageTransform {
  const targetAspect = 4 / 3;
  const stageAspect = stageW / Math.max(1, stageH);

  let drawW: number;
  let drawH: number;

  if (stageAspect > targetAspect) {
    drawH = stageH * 0.96;
    drawW = drawH * targetAspect;
  } else {
    drawW = stageW * 0.96;
    drawH = drawW / targetAspect;
  }

  return {
    offsetX: (stageW - drawW) / 2,
    offsetY: (stageH - drawH) / 2,
    drawW,
    drawH,
  };
}

function drawStudioBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  transform: StageTransform
): void {
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#14171c');
  bgGrad.addColorStop(0.65, '#101318');
  bgGrad.addColorStop(1, '#0b0d10');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Subtle neutral studio key-light vignette
  const spot = ctx.createRadialGradient(
    width * 0.5,
    height * 0.4,
    width * 0.04,
    width * 0.5,
    height * 0.42,
    Math.max(width, height) * 0.62
  );
  spot.addColorStop(0, 'rgba(255, 255, 255, 0.035)');
  spot.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = spot;
  ctx.fillRect(0, 0, width, height);

  const floorY = transform.offsetY + transform.drawH * 0.9;
  const centerX = transform.offsetX + transform.drawW * 0.5;
  const lineHalfW = Math.min(width * 0.42, transform.drawW * 0.44);

  // Subtle center vertical plumb reference
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(centerX, transform.offsetY + transform.drawH * 0.12);
  ctx.lineTo(centerX, floorY);
  ctx.stroke();
  ctx.restore();

  // Subtle floor horizon line with fade at edges
  const floorGrad = ctx.createLinearGradient(
    centerX - lineHalfW,
    floorY,
    centerX + lineHalfW,
    floorY
  );
  floorGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  floorGrad.addColorStop(0.18, 'rgba(255, 255, 255, 0.14)');
  floorGrad.addColorStop(0.82, 'rgba(255, 255, 255, 0.14)');
  floorGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');

  ctx.strokeStyle = floorGrad;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(centerX - lineHalfW, floorY);
  ctx.lineTo(centerX + lineHalfW, floorY);
  ctx.stroke();

  // Posture stance guide markers along floor
  const stanceOffset = transform.drawW * 0.12;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.25;
  for (const xPos of [centerX - stanceOffset, centerX, centerX + stanceOffset]) {
    const tickH = xPos === centerX ? 7 : 5;
    ctx.beginPath();
    ctx.moveTo(xPos, floorY - tickH);
    ctx.lineTo(xPos, floorY + tickH);
    ctx.stroke();
  }
}

function projectLandmark(
  lm: NormalizedLandmark,
  transform: StageTransform,
  mirrored: boolean
): ProjectedPoint {
  const visible =
    Number.isFinite(lm.x) &&
    Number.isFinite(lm.y) &&
    (lm.visibility === undefined || lm.visibility >= 0.35);
  const nx = mirrored ? 1 - lm.x : lm.x;
  return {
    x: transform.offsetX + nx * transform.drawW,
    y: transform.offsetY + lm.y * transform.drawH,
    visible,
  };
}

function buildJointSeverityMap(analysis: PostureAnalysis): Map<number, CheckSeverity> {
  const map = new Map<number, CheckSeverity>();
  for (const check of analysis.checks) {
    if (check.status === 'ok') {
      continue;
    }
    for (const idx of check.affectedJoints) {
      const prev = map.get(idx) ?? 'ok';
      if (SEVERITY_RANK[check.status] > SEVERITY_RANK[prev]) {
        map.set(idx, check.status);
      }
    }
  }
  return map;
}

function getSeverityColor(severity: CheckSeverity, baseColor: string): string {
  if (severity === 'error') return COLOR_ERROR;
  if (severity === 'warn') return COLOR_WARN;
  return baseColor;
}

function worstSeverity(a: CheckSeverity, b: CheckSeverity): CheckSeverity {
  return SEVERITY_RANK[a] >= SEVERITY_RANK[b] ? a : b;
}

function drawSegment(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  color: string,
  lineWidth: number
): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Dark outline for contrast against bright video frames
  ctx.strokeStyle = COLOR_OUTLINE;
  ctx.lineWidth = lineWidth + 3;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();

  // Colored bone core
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  ctx.moveTo(ax, ay);
  ctx.lineTo(bx, by);
  ctx.stroke();
}

function drawAnglePill(
  ctx: CanvasRenderingContext2D,
  text: string,
  anchorX: number,
  anchorY: number,
  severity: CheckSeverity,
  baseColor: string,
  stageWidth: number,
  stageHeight: number,
  preferLeft: boolean
): { x: number; y: number; w: number; h: number } {
  ctx.save();
  ctx.font =
    '600 12px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 10;
  const dotR = 3.5;
  const pillW = Math.ceil(metrics.width + padX * 2 + dotR * 2 + 7);
  const pillH = 26;

  const offset = 18;
  let pillX = preferLeft ? anchorX - pillW - offset : anchorX + offset;
  if (pillX < 12) {
    pillX = anchorX + offset;
  } else if (pillX + pillW > stageWidth - 12) {
    pillX = anchorX - pillW - offset;
  }

  pillX = clamp(pillX, 12, Math.max(12, stageWidth - pillW - 12));
  const pillY = clamp(anchorY - pillH / 2, 12, Math.max(12, stageHeight - pillH - 12));

  const accent = getSeverityColor(severity, baseColor);
  const borderColor =
    severity === 'error'
      ? 'rgba(239, 68, 68, 0.55)'
      : severity === 'warn'
        ? 'rgba(245, 158, 11, 0.5)'
        : 'rgba(255, 255, 255, 0.16)';

  // Subtle leader tick from joint to pill
  const targetEdgeX = pillX > anchorX ? pillX : pillX + pillW;
  const targetCenterY = pillY + pillH / 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(anchorX, anchorY);
  ctx.lineTo(targetEdgeX, targetCenterY);
  ctx.stroke();

  // Capsule background
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 999);
  ctx.fillStyle = 'rgba(15, 17, 20, 0.86)';
  ctx.fill();
  ctx.strokeStyle = borderColor;
  ctx.lineWidth = 1;
  ctx.stroke();

  // Status dot
  ctx.beginPath();
  ctx.arc(pillX + padX + dotR, pillY + pillH / 2, dotR, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  // Text
  ctx.fillStyle = '#f3f4f6';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, pillX + padX + dotR * 2 + 7, pillY + pillH / 2 + 0.5);

  ctx.restore();
  return { x: pillX, y: pillY, w: pillW, h: pillH };
}

function getCheckSeverity(analysis: PostureAnalysis, checkId: string): CheckSeverity {
  const found = analysis.checks.find((c) => c.id === checkId);
  return found ? found.status : 'ok';
}

export function renderPoseStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  options: RenderPoseStageOptions
): void {
  if (width <= 0 || height <= 0) {
    return;
  }

  ctx.clearRect(0, 0, width, height);

  const { video, landmarks, analysis, mirrored, isSimulated } = options;
  const hasVideoFrame =
    !isSimulated &&
    Boolean(video) &&
    video!.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
    video!.videoWidth > 0 &&
    video!.videoHeight > 0;

  let transform: StageTransform;

  if (hasVideoFrame && video) {
    transform = getCoverTransform(width, height, video.videoWidth, video.videoHeight);
    ctx.save();
    if (mirrored) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, transform.offsetX, transform.offsetY, transform.drawW, transform.drawH);
    ctx.restore();
  } else {
    transform = getSimulatorTransform(width, height);
    drawStudioBackdrop(ctx, width, height, transform);
  }

  if (!landmarks || landmarks.length === 0) {
    return;
  }

  const projected = landmarks.map((lm) => projectLandmark(lm, transform, mirrored));
  const jointSeverityMap = buildJointSeverityMap(analysis);

  const isSquatActive =
    analysis.status === 'good' ||
    (analysis.exercise === 'squat' && analysis.phase !== 'standing');
  const baseColor = isSquatActive ? COLOR_GOOD : COLOR_READY;

  const primaryLineWidth = clamp(Math.round(transform.drawH * 0.0085), 3.5, 6);
  const detailLineWidth = clamp(primaryLineWidth * 0.6, 2, 3.5);

  // Subtle ground shadow in simulator mode beneath feet
  if (!hasVideoFrame) {
    const feet = [
      projected[POSE_LANDMARKS.LEFT_ANKLE],
      projected[POSE_LANDMARKS.RIGHT_ANKLE],
      projected[POSE_LANDMARKS.LEFT_FOOT_INDEX],
      projected[POSE_LANDMARKS.RIGHT_FOOT_INDEX],
    ].filter((pt): pt is ProjectedPoint => Boolean(pt?.visible));

    if (feet.length > 0) {
      const minX = Math.min(...feet.map((f) => f.x));
      const maxX = Math.max(...feet.map((f) => f.x));
      const maxY = Math.max(...feet.map((f) => f.y));
      const cx = (minX + maxX) / 2;
      const rx = Math.max(36, (maxX - minX) * 0.72);
      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.32)';
      ctx.beginPath();
      ctx.ellipse(cx, maxY + 4, rx, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  // Draw virtual neck connection (mid-shoulder -> mid-ear or nose)
  const lShoulder = projected[POSE_LANDMARKS.LEFT_SHOULDER];
  const rShoulder = projected[POSE_LANDMARKS.RIGHT_SHOULDER];
  const lEar = projected[POSE_LANDMARKS.LEFT_EAR];
  const rEar = projected[POSE_LANDMARKS.RIGHT_EAR];
  const nose = projected[POSE_LANDMARKS.NOSE];

  if (lShoulder?.visible && rShoulder?.visible) {
    const neckBaseX = (lShoulder.x + rShoulder.x) / 2;
    const neckBaseY = (lShoulder.y + rShoulder.y) / 2;

    let headTarget: { x: number; y: number } | null = null;
    if (lEar?.visible && rEar?.visible) {
      headTarget = { x: (lEar.x + rEar.x) / 2, y: (lEar.y + rEar.y) / 2 };
    } else if (nose?.visible) {
      headTarget = { x: nose.x, y: nose.y };
    }

    if (headTarget) {
      const neckSev = worstSeverity(
        jointSeverityMap.get(POSE_LANDMARKS.LEFT_SHOULDER) ?? 'ok',
        jointSeverityMap.get(POSE_LANDMARKS.RIGHT_SHOULDER) ?? 'ok'
      );
      drawSegment(
        ctx,
        neckBaseX,
        neckBaseY,
        headTarget.x,
        headTarget.y,
        getSeverityColor(neckSev, baseColor),
        detailLineWidth
      );
    }
  }

  // Draw detail connections (head / hands)
  for (const [aIdx, bIdx] of DETAIL_CONNECTIONS) {
    const a = projected[aIdx];
    const b = projected[bIdx];
    if (!a?.visible || !b?.visible) continue;

    const sev = worstSeverity(
      jointSeverityMap.get(aIdx) ?? 'ok',
      jointSeverityMap.get(bIdx) ?? 'ok'
    );
    drawSegment(
      ctx,
      a.x,
      a.y,
      b.x,
      b.y,
      getSeverityColor(sev, baseColor),
      detailLineWidth
    );
  }

  // Draw primary skeleton bones
  for (const [aIdx, bIdx] of PRIMARY_CONNECTIONS) {
    const a = projected[aIdx];
    const b = projected[bIdx];
    if (!a?.visible || !b?.visible) continue;

    const sev = worstSeverity(
      jointSeverityMap.get(aIdx) ?? 'ok',
      jointSeverityMap.get(bIdx) ?? 'ok'
    );
    drawSegment(
      ctx,
      a.x,
      a.y,
      b.x,
      b.y,
      getSeverityColor(sev, baseColor),
      primaryLineWidth
    );
  }

  // Draw all visible joint nodes (33 landmarks)
  for (let i = 0; i < projected.length; i++) {
    const pt = projected[i];
    if (!pt?.visible) continue;

    const isPrimary = PRIMARY_JOINTS.has(i);
    const isMajor = MAJOR_JOINTS.has(i);
    const sev = jointSeverityMap.get(i) ?? 'ok';
    const color = getSeverityColor(sev, baseColor);

    const radius = isMajor ? 6 : isPrimary ? 4.8 : 2.8;

    // Emphasis ring for error/warn faults
    if (sev === 'error') {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius + 5.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.fill();
      ctx.strokeStyle = COLOR_ERROR;
      ctx.lineWidth = 1.75;
      ctx.stroke();
    } else if (sev === 'warn') {
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, radius + 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Crisp node with dark outline
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = COLOR_OUTLINE;
    ctx.lineWidth = isPrimary ? 2 : 1.25;
    ctx.stroke();
  }

  // Angle pill callouts: Knee & Torso
  const lKneeLm = landmarks[POSE_LANDMARKS.LEFT_KNEE];
  const rKneeLm = landmarks[POSE_LANDMARKS.RIGHT_KNEE];
  const lKneePt = projected[POSE_LANDMARKS.LEFT_KNEE];
  const rKneePt = projected[POSE_LANDMARKS.RIGHT_KNEE];

  let chosenKneePt: ProjectedPoint | null = null;
  if (analysis.view === 'side-left' && lKneePt?.visible) {
    chosenKneePt = lKneePt;
  } else if (analysis.view === 'side-right' && rKneePt?.visible) {
    chosenKneePt = rKneePt;
  } else if (lKneePt?.visible && rKneePt?.visible) {
    const lVis = lKneeLm?.visibility ?? 1;
    const rVis = rKneeLm?.visibility ?? 1;
    chosenKneePt = lVis >= rVis ? lKneePt : rKneePt;
  } else {
    chosenKneePt = lKneePt?.visible ? lKneePt : rKneePt?.visible ? rKneePt : null;
  }

  let kneePillBox: { x: number; y: number; w: number; h: number } | null = null;
  if (chosenKneePt && Number.isFinite(analysis.metrics.kneeAngleDeg)) {
    const kneeSev = worstSeverity(
      getCheckSeverity(analysis, 'squat-depth'),
      getCheckSeverity(analysis, 'knee-alignment')
    );
    const preferLeft = chosenKneePt.x > width * 0.55;
    kneePillBox = drawAnglePill(
      ctx,
      `Knee: ${Math.round(analysis.metrics.kneeAngleDeg)}°`,
      chosenKneePt.x,
      chosenKneePt.y,
      kneeSev,
      baseColor,
      width,
      height,
      preferLeft
    );
  }

  // Torso angle pill
  const lHipPt = projected[POSE_LANDMARKS.LEFT_HIP];
  const rHipPt = projected[POSE_LANDMARKS.RIGHT_HIP];
  let torsoAnchor: { x: number; y: number } | null = null;

  if (
    analysis.view === 'side-left' &&
    lShoulder?.visible &&
    lHipPt?.visible
  ) {
    torsoAnchor = {
      x: (lShoulder.x + lHipPt.x) / 2,
      y: (lShoulder.y + lHipPt.y) / 2,
    };
  } else if (
    analysis.view === 'side-right' &&
    rShoulder?.visible &&
    rHipPt?.visible
  ) {
    torsoAnchor = {
      x: (rShoulder.x + rHipPt.x) / 2,
      y: (rShoulder.y + rHipPt.y) / 2,
    };
  } else if (lShoulder?.visible && rShoulder?.visible && lHipPt?.visible && rHipPt?.visible) {
    torsoAnchor = {
      x: (lShoulder.x + rShoulder.x + lHipPt.x + rHipPt.x) / 4,
      y: (lShoulder.y + rShoulder.y + lHipPt.y + rHipPt.y) / 4,
    };
  } else if (lShoulder?.visible && lHipPt?.visible) {
    torsoAnchor = {
      x: (lShoulder.x + lHipPt.x) / 2,
      y: (lShoulder.y + lHipPt.y) / 2,
    };
  } else if (rShoulder?.visible && rHipPt?.visible) {
    torsoAnchor = {
      x: (rShoulder.x + rHipPt.x) / 2,
      y: (rShoulder.y + rHipPt.y) / 2,
    };
  }

  if (torsoAnchor && Number.isFinite(analysis.metrics.torsoLeanDeg)) {
    const torsoSev = getCheckSeverity(analysis, 'torso-lean');
    let adjustedY = torsoAnchor.y;
    if (kneePillBox && Math.abs(adjustedY - (kneePillBox.y + kneePillBox.h / 2)) < 34) {
      adjustedY = Math.max(28, kneePillBox.y - 24);
    }
    const preferLeft = torsoAnchor.x > width * 0.5;
    drawAnglePill(
      ctx,
      `Torso: ${Math.round(analysis.metrics.torsoLeanDeg)}°`,
      torsoAnchor.x,
      adjustedY,
      torsoSev,
      baseColor,
      width,
      height,
      preferLeft
    );
  }
}
