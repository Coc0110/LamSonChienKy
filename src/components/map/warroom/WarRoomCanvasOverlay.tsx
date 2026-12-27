import React, { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import { useGameStore } from '../../../store/gameStore';
import { percentToLatLng, latLngToPercent } from '../../../utils/mapGeo';
import { computeStreamVisualMetrics } from '../../../utils/inkFlowEngine';
import { getGridTerrainAt } from '../../../data/terrainGrid';
import districtData from '../../../data/districtPolygons.json';
import { notify } from '../../../store/dialogStore';
import type { DistrictInfo } from '../../../types/map';
import type { TerrainType } from '../../../types/terrain';
import type {
  InkCombatFeedbackKind,
  InkPoint,
  InkStream,
  MapIntelFragment,
  SketchTool,
} from '../../../types/inkWar';

const ALL_DISTRICTS: DistrictInfo[] =
  (districtData as unknown as { districts?: DistrictInfo[] }).districts || [];

const TERRAIN_INFO: Record<TerrainType, { label: string; speedMul: number; color: string }> = {
  plains: { label: 'Đồng bằng · Nhanh', speedMul: 1.0, color: '#6b4423' },
  forest: { label: 'Rừng rậm · Ẩn phục tốt', speedMul: 0.72, color: '#166534' },
  mountain: { label: 'Núi cao · Dễ phục kích', speedMul: 0.58, color: '#78350f' },
  swamp: { label: 'Đầm lầy · Chậm', speedMul: 0.5, color: '#0f766e' },
  cliff: { label: 'Vách đá · Hiểm trở', speedMul: 0.35, color: '#7f1d1d' },
  water: { label: 'Sông suối · Vượt chậm', speedMul: 0.45, color: '#1d4ed8' },
};

const FRAG_INKWASH_CACHE = new Map<string, HTMLCanvasElement>();

function seededRng(seed: number): () => number {
  let s = Math.abs(Math.floor(seed)) % 2147483647 || 13;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Sinh mảnh bản đồ phong cách THỦY MẶC (Sumi-e / Watercolor Ink-Wash) độ phân giải cao:
 * Nền giấy dó cổ + núi vẽ nét bút lông mờ sương + chấm mực thông rừng + nước lam nhạt loang tự nhiên.
 */
function getFragmentInkWashBitmap(frag: MapIntelFragment): HTMLCanvasElement | null {
  const cached = FRAG_INKWASH_CACHE.get(frag.id);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const w = 156;
  const h = 122;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const rng = seededRng(frag.seed * 31 + 7);

  // 1. Nền giấy dó nhuộm trà ấm + vân xơ giấy nhẹ
  const paperGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 10, w * 0.5, h * 0.5, w * 0.75);
  paperGrad.addColorStop(0, '#f7eed9');
  paperGrad.addColorStop(0.72, '#eee0c0');
  paperGrad.addColorStop(1, '#dec99f');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, w, h);

  // Xơ giấy dó tinh tế
  ctx.strokeStyle = 'rgba(130, 96, 56, 0.09)';
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 42; i++) {
    const fx = rng() * w;
    const fy = rng() * h;
    const fl = 4 + rng() * 14;
    const fa = rng() * Math.PI;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(fa) * fl, fy + Math.sin(fa) * fl);
    ctx.stroke();
  }

  // Lấy mẫu địa hình thật trong vùng targetCenter để vẽ nét thủy mặc tương ứng
  const cols = 15;
  const rows = 12;
  const x0 = frag.targetCenter.x - frag.widthPct * 0.5;
  const y0 = frag.targetCenter.y - frag.heightPct * 0.5;
  const cellW = w / cols;
  const cellH = h / rows;

  const samples: TerrainType[][] = [];
  for (let r = 0; r < rows; r++) {
    const rowArr: TerrainType[] = [];
    const sy = y0 + ((r + 0.5) / rows) * frag.heightPct;
    for (let col = 0; col < cols; col++) {
      const sx = x0 + ((col + 0.5) / cols) * frag.widthPct;
      rowArr.push(getGridTerrainAt(sx, sy));
    }
    samples.push(rowArr);
  }

  // 2. Lớp loang nước & đầm lầy (lam khói mực loãng)
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const t = samples[r][col];
      if (t !== 'water' && t !== 'swamp') continue;
      const cx = (col + 0.5) * cellW;
      const cy = (r + 0.5) * cellH;
      const rad = Math.max(cellW, cellH) * (t === 'water' ? 1.15 : 0.95);
      const wg = ctx.createRadialGradient(cx, cy, 1, cx, cy, rad);
      if (t === 'water') {
        wg.addColorStop(0, 'rgba(84, 118, 134, 0.42)');
        wg.addColorStop(0.65, 'rgba(110, 142, 152, 0.22)');
        wg.addColorStop(1, 'rgba(110, 142, 152, 0)');
      } else {
        wg.addColorStop(0, 'rgba(98, 120, 104, 0.34)');
        wg.addColorStop(1, 'rgba(98, 120, 104, 0)');
      }
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();

      // Nét gợn sóng mảnh kiểu tranh thủy mặc
      if (t === 'water' && rng() > 0.35) {
        ctx.strokeStyle = 'rgba(54, 82, 98, 0.38)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(cx - cellW * 0.45, cy);
        ctx.quadraticCurveTo(cx, cy - 2.2, cx + cellW * 0.45, cy + 0.5);
        ctx.stroke();
      }
    }
  }

  // 3. Lớp tán rừng thủy mặc (chấm mực rêu trầm loang hữu cơ, KHÔNG vẽ ô vuông!)
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      if (samples[r][col] !== 'forest') continue;
      const cx = (col + 0.5) * cellW;
      const cy = (r + 0.5) * cellH;
      const wash = ctx.createRadialGradient(cx, cy, 1, cx, cy, cellW * 1.15);
      wash.addColorStop(0, 'rgba(72, 90, 62, 0.25)');
      wash.addColorStop(1, 'rgba(72, 90, 62, 0)');
      ctx.fillStyle = wash;
      ctx.beginPath();
      ctx.arc(cx, cy, cellW * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // 2-3 chấm bút lông tùng bách nhỏ
      for (let k = 0; k < 3; k++) {
        const dx = (rng() - 0.5) * cellW * 0.9;
        const dy = (rng() - 0.5) * cellH * 0.8;
        const dr = 1.6 + rng() * 2.2;
        ctx.fillStyle = `rgba(48, 63, 44, ${(0.22 + rng() * 0.24).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(cx + dx, cy + dy, dr * 1.25, dr * 0.8, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 4. Lớp núi non & vách đá (dáng đỉnh núi sơn thủy vẽ nét bút mực sẫm nhạt dần xuống chân)
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const t = samples[r][col];
      if (t !== 'mountain' && t !== 'cliff') continue;
      const cx = (col + 0.5) * cellW + (rng() - 0.5) * 3;
      const cy = (r + 0.65) * cellH;
      const peakH = (t === 'cliff' ? 11.5 : 8.5) + rng() * 3.5;
      const halfSpan = (t === 'cliff' ? 9.5 : 11) + rng() * 3;

      const mg = ctx.createLinearGradient(cx, cy - peakH, cx, cy + 3);
      mg.addColorStop(0, t === 'cliff' ? 'rgba(42, 34, 28, 0.58)' : 'rgba(66, 56, 46, 0.44)');
      mg.addColorStop(0.7, 'rgba(98, 84, 68, 0.22)');
      mg.addColorStop(1, 'rgba(130, 114, 92, 0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(cx - halfSpan, cy + 2);
      ctx.quadraticCurveTo(cx - halfSpan * 0.35, cy - peakH * 0.95, cx, cy - peakH);
      ctx.quadraticCurveTo(cx + halfSpan * 0.35, cy - peakH * 0.85, cx + halfSpan, cy + 2);
      ctx.closePath();
      ctx.fill();

      // Nét sống núi mảnh bằng mực nho
      ctx.strokeStyle = t === 'cliff' ? 'rgba(35, 27, 22, 0.62)' : 'rgba(56, 44, 34, 0.45)';
      ctx.lineWidth = t === 'cliff' ? 1.15 : 0.85;
      ctx.beginPath();
      ctx.moveTo(cx - halfSpan * 0.72, cy);
      ctx.quadraticCurveTo(cx - 1.5, cy - peakH * 0.85, cx, cy - peakH);
      ctx.quadraticCurveTo(cx + 2, cy - peakH * 0.75, cx + halfSpan * 0.65, cy + 0.5);
      ctx.stroke();
    }
  }

  // 5. Viền sạm mực mờ quanh mép mảnh giấy
  ctx.strokeStyle = 'rgba(72, 46, 22, 0.22)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  FRAG_INKWASH_CACHE.set(frag.id, c);
  return c;
}

interface FragScreenRect {
  frag: MapIntelFragment;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
}

function getFragmentScreenRect(
  frag: MapIntelFragment,
  toPx: (pt: InkPoint) => L.Point
): FragScreenRect {
  const halfW = (frag.widthPct || 1.45) * 0.5;
  const halfH = (frag.heightPct || 1.12) * 0.5;
  const tl = toPx({ x: frag.center.x - halfW, y: frag.center.y - halfH });
  const br = toPx({ x: frag.center.x + halfW, y: frag.center.y + halfH });
  const x = Math.min(tl.x, br.x);
  const y = Math.min(tl.y, br.y);
  const w = Math.max(26, Math.abs(br.x - tl.x));
  const h = Math.max(20, Math.abs(br.y - tl.y));
  return { frag, x, y, w, h, cx: x + w * 0.5, cy: y + h * 0.5 };
}

interface WarRoomCanvasOverlayProps {
  map: L.Map | null;
  activeTool: SketchTool;
  onToolUsed?: () => void;
}

const FEEDBACK_LABELS: Record<InkCombatFeedbackKind, { text: string; color: string }> = {
  head: { text: 'ĐỐI ĐẦU', color: '#991b1b' },
  flank: { text: 'NGẤM MẠN SƯỜN', color: '#b45309' },
  pincer: { text: 'GỌNG KÌM x2', color: '#dc2626' },
  split: { text: 'CHẺ ĐÔI!', color: '#7c2d12' },
  ambush: { text: 'TẬP KÍCH!', color: '#15803d' },
  supply_cut: { text: 'CẮT LƯƠNG!', color: '#ca8a04' },
  trapped: { text: 'BAO VÂY!', color: '#991b1b' },
  fortified: { text: 'THÀNH LŨY THỦ!', color: '#92400e' },
};

const BRUSH_STAMP_CACHE = new Map<string, HTMLCanvasElement>();

function getInkBrushSprite(colorRgb: string): HTMLCanvasElement | null {
  const cached = BRUSH_STAMP_CACHE.get(colorRgb);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, half * 0.08, half, half, half);
  grad.addColorStop(0, `rgba(${colorRgb}, 1)`);
  grad.addColorStop(0.58, `rgba(${colorRgb}, 0.92)`);
  grad.addColorStop(0.82, `rgba(${colorRgb}, 0.42)`);
  grad.addColorStop(1, `rgba(${colorRgb}, 0)`);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(half, half, half, 0, Math.PI * 2);
  ctx.fill();

  BRUSH_STAMP_CACHE.set(colorRgb, c);
  return c;
}

function catmullRomSample(
  pts: L.Point[],
  samplesPerSeg = 6
): Array<{ x: number; y: number; dist: number }> {
  if (pts.length === 0) return [];
  if (pts.length === 1) return [{ x: pts[0].x, y: pts[0].y, dist: 0 }];

  const dense: Array<{ x: number; y: number; dist: number }> = [];
  let totalDist = 0;
  let prevX = pts[0].x;
  let prevY = pts[0].y;

  const n = pts.length;
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(n - 1, i + 2)];

    const startStep = i === 0 ? 0 : 1;
    for (let s = startStep; s <= samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      totalDist += Math.hypot(x - prevX, y - prevY);
      dense.push({ x, y, dist: totalDist });
      prevX = x;
      prevY = y;
    }
  }
  return dense;
}

function drawInkRibbon(
  ctx: CanvasRenderingContext2D,
  points: InkPoint[],
  toPx: (pt: InkPoint) => L.Point,
  headWidthPx: number,
  colorRgb: string,
  alpha: number,
  isDecoy = false
) {
  if (points.length === 0) return;
  const rawPx = points.map(toPx);
  const brush = getInkBrushSprite(colorRgb);
  const baseA = isDecoy ? alpha * 0.55 : alpha;

  if (rawPx.length === 1) {
    const d = Math.max(4, headWidthPx * 1.15);
    ctx.save();
    ctx.globalAlpha = Math.min(0.95, baseA);
    if (brush) {
      ctx.drawImage(brush, rawPx[0].x - d * 0.5, rawPx[0].y - d * 0.5, d, d);
    } else {
      ctx.fillStyle = `rgba(${colorRgb}, ${baseA})`;
      ctx.beginPath();
      ctx.arc(rawPx[0].x, rawPx[0].y, d * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  const curve = catmullRomSample(rawPx, 6);
  const totalLen = curve[curve.length - 1]?.dist || 1;
  const stepPx = Math.max(1.5, headWidthPx * 0.16);
  const maxStamps = 64;
  const effectiveStep = Math.max(stepPx, totalLen / maxStamps);

  ctx.save();
  let nextStampDist = 0;
  let idx = 0;

  while (nextStampDist <= totalLen + 0.01) {
    const targetDist = Math.min(totalLen, nextStampDist);
    while (idx < curve.length - 1 && curve[idx + 1].dist < targetDist) {
      idx++;
    }
    const a = curve[idx];
    const b = curve[Math.min(curve.length - 1, idx + 1)];
    const span = b.dist - a.dist;
    const f = span > 1e-4 ? (targetDist - a.dist) / span : 0;
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;

    const t = totalLen > 1e-4 ? targetDist / totalLen : 1;
    const profile = 0.2 + 0.8 * Math.pow(t, 0.65);
    const stampDiameter = Math.max(2, headWidthPx * profile);
    const stampAlpha = Math.min(0.82, baseA * Math.pow(t, 1.85) * 0.55);

    if (stampAlpha > 0.01) {
      ctx.globalAlpha = stampAlpha;
      if (brush) {
        ctx.drawImage(
          brush,
          x - stampDiameter * 0.5,
          y - stampDiameter * 0.5,
          stampDiameter,
          stampDiameter
        );
      } else {
        ctx.fillStyle = `rgba(${colorRgb}, ${stampAlpha})`;
        ctx.beginPath();
        ctx.arc(x, y, stampDiameter * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (targetDist >= totalLen) break;
    nextStampDist += effectiveStep;
  }

  const head = curve[curve.length - 1];
  const headDiam = Math.max(3, headWidthPx * 0.96);
  ctx.globalAlpha = Math.min(0.96, baseA);
  if (brush) {
    ctx.drawImage(brush, head.x - headDiam * 0.5, head.y - headDiam * 0.5, headDiam, headDiam);
  }
  ctx.restore();
}

function drawChevrons(
  ctx: CanvasRenderingContext2D,
  pts: Array<{ x: number; y: number }>,
  color: string
) {
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  let distAcc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    distAcc += d;
    if (distAcc >= 26 && d > 2) {
      distAcc = 0;
      const angle = Math.atan2(b.y - a.y, b.x - a.x);
      const size = 5;
      ctx.beginPath();
      ctx.moveTo(b.x - Math.cos(angle - 0.55) * size, b.y - Math.sin(angle - 0.55) * size);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(b.x - Math.cos(angle + 0.55) * size, b.y - Math.sin(angle + 0.55) * size);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export const WarRoomCanvasOverlay: React.FC<WarRoomCanvasOverlayProps> = ({
  map,
  activeTool,
  onToolUsed,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draftPointsRef = useRef<InkPoint[]>([]);
  const draftModeRef = useRef<'draw_flow' | 'split_flow' | 'sketch_enemy' | 'sketch_supply' | null>(null);
  const draftStreamIdRef = useRef<string | null>(null);
  const draftAppendRef = useRef(false);
  const isDrawingRef = useRef(false);
  const draggingFragIdRef = useRef<string | null>(null);
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const activeToolRef = useRef<SketchTool>(activeTool);
  useEffect(() => {
    activeToolRef.current = activeTool;
  }, [activeTool]);

  const syncCanvasSizeAndPos = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !map || !(map as unknown as { _loaded?: boolean })._loaded) return;
    const size = map.getSize();
    if (!size.x || !size.y) return;
    if (canvas.width !== size.x || canvas.height !== size.y) {
      canvas.width = size.x;
      canvas.height = size.y;
      canvas.style.width = `${size.x}px`;
      canvas.style.height = `${size.y}px`;
    }
    const topLeft = map.containerPointToLayerPoint([0, 0]);
    L.DomUtil.setPosition(canvas, topLeft);
  }, [map]);

  // Mount canvas into Leaflet pane and render loop
  useEffect(() => {
    if (!map) return;

    let pane = map.getPane('warRoomCanvasPane');
    if (!pane) {
      pane = map.createPane('warRoomCanvasPane');
      pane.style.zIndex = '620';
      pane.style.pointerEvents = 'none';
    }

    const canvas = document.createElement('canvas');
    canvas.style.position = 'absolute';
    canvas.style.left = '0';
    canvas.style.top = '0';
    canvas.style.pointerEvents = 'none';
    pane.appendChild(canvas);
    canvasRef.current = canvas;
    syncCanvasSizeAndPos();

    let rafId = 0;

    const renderFrame = (nowMs: number) => {
      syncCanvasSizeAndPos();
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const state = useGameStore.getState();
        const streams = state.inkStreams;
        const fragments = state.mapFragments;
        const sketchStrokes = state.sketchStrokes;
        const scoutPings = state.activeScoutPings || [];
        const bearingHint = state.watchtowerBearingHint;
        const session = state.warRoomSession;
        const selectedId = state.selectedInkStreamId;

        const toPx = (pt: InkPoint) => map.latLngToContainerPoint(percentToLatLng(pt.x, pt.y));
        const p0 = toPx({ x: 50, y: 50 });
        const p1 = toPx({ x: 51, y: 50 });
        const pxPerPct = Math.max(4, Math.hypot(p1.x - p0.x, p1.y - p0.y));
        const pulse = 0.5 + 0.5 * Math.sin(nowMs * 0.005);

        const playerStreams = streams.filter((s) => s.faction === 'lam_son' && s.troops > 0);
        const mingStreams = streams.filter((s) => s.faction === 'ming' && s.troops > 0);

        // 0. Địa danh chiến lược: Bản Doanh Lam Sơn, Núi Chí Linh (khi sơ tán), Thành xuất phát quân Minh
        if (session) {
          const lsPx = toPx(session.lamSonPos);
          ctx.save();
          // Vòng thành lũy Lam Sơn
          if (session.mode === 'raid_defense') {
            ctx.strokeStyle = `rgba(180, 83, 9, ${(0.55 + pulse * 0.35).toFixed(2)})`;
            ctx.lineWidth = 2.4;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(lsPx.x, lsPx.y, Math.max(20, 0.36 * pxPerPct), 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (session.mode === 'raid_evacuate') {
            // Vẽ mốc Núi Chí Linh nổi bật ở phía tây
            const clPx = toPx(session.chiLinhPos);
            ctx.fillStyle = 'rgba(21, 128, 61, 0.14)';
            ctx.strokeStyle = 'rgba(21, 128, 61, 0.85)';
            ctx.lineWidth = 2;
            ctx.setLineDash([5, 3]);
            ctx.beginPath();
            ctx.arc(clPx.x, clPx.y, Math.max(22, 0.45 * pxPerPct), 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.font = 'bold 11px serif';
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#fcf4e4';
            ctx.lineWidth = 3;
            ctx.strokeText('⛰ NÚI CHÍ LINH', clPx.x, clPx.y - Math.max(24, 0.48 * pxPerPct));
            ctx.fillStyle = '#14532d';
            ctx.fillText('⛰ NÚI CHÍ LINH', clPx.x, clPx.y - Math.max(24, 0.48 * pxPerPct));

            // Thanh hư hại Bản doanh Lam Sơn khi giặc đang đóng giữ
            if (session.evacuationPhase === 'chi_linh_standoff' || session.baseDamagePct > 0) {
              const barW = 68;
              const integrity = Math.max(0, 100 - Math.round(session.baseDamagePct));
              ctx.fillStyle = 'rgba(28, 17, 10, 0.8)';
              ctx.fillRect(lsPx.x - barW / 2, lsPx.y + 18, barW, 6);
              ctx.fillStyle = integrity > 60 ? '#d97706' : '#dc2626';
              ctx.fillRect(lsPx.x - barW / 2 + 1, lsPx.y + 19, ((barW - 2) * integrity) / 100, 4);
              ctx.font = 'bold 9px serif';
              ctx.strokeStyle = '#fcf4e4';
              ctx.lineWidth = 2.5;
              const occTag =
                session.evacuationPhase === 'chi_linh_standoff'
                  ? `Giặc đóng giữ (${session.mingOccupationDays.toFixed(1)}/${session.mingOccupationTargetDays}N)`
                  : `Bản doanh (${integrity}%)`;
              ctx.strokeText(occTag, lsPx.x, lsPx.y + 34);
              ctx.fillStyle = '#991b1b';
              ctx.fillText(occTag, lsPx.x, lsPx.y + 34);
            }
          }

          // Cờ & đồng hồ đếm ngược 3 ngày tại Thành Minh xuất phát (Nghênh chiến / Cố thủ)
          if (session.prepDaysRemaining > 0.05) {
            const srcPx = toPx(session.sourcePos);
            ctx.strokeStyle = `rgba(153, 27, 27, ${(0.5 + pulse * 0.4).toFixed(2)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(srcPx.x, srcPx.y, 16 + pulse * 6, 0, Math.PI * 2);
            ctx.stroke();

            ctx.font = 'bold 11px serif';
            ctx.textAlign = 'center';
            const cdText = `⏳ ${session.sourceName}: xuất quân sau ${session.prepDaysRemaining.toFixed(1)} ngày`;
            ctx.strokeStyle = '#fcf4e4';
            ctx.lineWidth = 3.2;
            ctx.strokeText(cdText, srcPx.x, srcPx.y - 22);
            ctx.fillStyle = '#991b1b';
            ctx.fillText(cdText, srcPx.x, srcPx.y - 22);
          }
          ctx.restore();
        }

        // 1. Lam Son vision halos & Watchtower bearing arrow
        for (const s of playerStreams) {
          const head = s.trail[s.trail.length - 1];
          if (!head) continue;
          const m = computeStreamVisualMetrics(s);
          const hp = toPx(head);
          ctx.save();
          ctx.strokeStyle = s.isGarrisonedAtBase
            ? 'rgba(180, 83, 9, 0.34)'
            : 'rgba(30, 58, 95, 0.22)';
          ctx.setLineDash([4, 5]);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, m.visionRadiusPct * pxPerPct, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        if (bearingHint && bearingHint.timer > 0) {
          const fromPx = toPx(bearingHint.origin);
          const toDirPx = toPx(bearingHint.targetDirectionPos);
          const ang = Math.atan2(toDirPx.y - fromPx.y, toDirPx.x - fromPx.x);
          const arrowLen = Math.min(130, Math.max(55, Math.hypot(toDirPx.x - fromPx.x, toDirPx.y - fromPx.y) * 0.55));
          const tipX = fromPx.x + Math.cos(ang) * arrowLen;
          const tipY = fromPx.y + Math.sin(ang) * arrowLen;
          ctx.save();
          ctx.globalAlpha = Math.min(1, bearingHint.timer * 0.7);
          ctx.strokeStyle = '#b45309';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([7, 4]);
          ctx.beginPath();
          ctx.moveTo(fromPx.x, fromPx.y);
          ctx.lineTo(tipX, tipY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = '#b45309';
          ctx.beginPath();
          ctx.moveTo(tipX, tipY);
          ctx.lineTo(tipX - Math.cos(ang - 0.45) * 11, tipY - Math.sin(ang - 0.45) * 11);
          ctx.lineTo(tipX - Math.cos(ang + 0.45) * 11, tipY - Math.sin(ang + 0.45) * 11);
          ctx.closePath();
          ctx.fill();
          ctx.font = 'bold 11px serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#fcf4e4';
          ctx.lineWidth = 3;
          ctx.strokeText(`🔭 ${bearingHint.summary}`, tipX, tipY - 12);
          ctx.fillStyle = '#92400e';
          ctx.fillText(`🔭 ${bearingHint.summary}`, tipX, tipY - 12);
          ctx.restore();
        }

        // 2. Small Rectangular Ink-Wash Jigsaw Intel Fragments
        const fragmentRects = fragments.map((frag) => getFragmentScreenRect(frag, toPx));

        for (const rect of fragmentRects) {
          const { frag, x, y, w, h, cx } = rect;
          const shiftX = frag.center.x - frag.targetCenter.x;
          const shiftY = frag.center.y - frag.targetCenter.y;
          const isDraggingThis = draggingFragIdRef.current === frag.id;
          const distToTrue = Math.hypot(shiftX, shiftY);
          const nearMatch = !frag.placed && isDraggingThis && distToTrue <= 1.25;

          // Khi kéo gần khớp (<= 1.25%), hiện viền mờ dẫn hướng tinh tế tại vị trí đúng!
          if (nearMatch) {
            const trueRect = getFragmentScreenRect({ ...frag, center: frag.targetCenter }, toPx);
            ctx.save();
            ctx.strokeStyle = `rgba(21, 128, 61, ${(0.55 + pulse * 0.4).toFixed(2)})`;
            ctx.fillStyle = 'rgba(21, 128, 61, 0.08)';
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            ctx.fillRect(trueRect.x, trueRect.y, trueRect.w, trueRect.h);
            ctx.strokeRect(trueRect.x, trueRect.y, trueRect.w, trueRect.h);
            ctx.restore();
          }

          if (!frag.placed) {
            ctx.save();
            ctx.fillStyle = isDraggingThis ? 'rgba(38, 19, 4, 0.34)' : 'rgba(38, 19, 4, 0.22)';
            ctx.fillRect(x + (isDraggingThis ? 5 : 3), y + (isDraggingThis ? 5 : 3), w, h);
            ctx.restore();
          }

          ctx.save();
          ctx.beginPath();
          ctx.rect(x, y, w, h);
          ctx.clip();

          // Bản đồ thủy mặc thu nhỏ bên trong mảnh ghép!
          const inkWashBmp = getFragmentInkWashBitmap(frag);
          if (inkWashBmp) {
            ctx.globalAlpha = frag.placed ? 0.5 : 0.96;
            ctx.drawImage(inkWashBmp, x, y, w, h);
            ctx.globalAlpha = 1;
          } else {
            ctx.fillStyle = 'rgba(247, 238, 217, 0.9)';
            ctx.fillRect(x, y, w, h);
          }

          // Ranh giới huyện mực nho dịch chuyển theo mảnh giấy để người chơi căn khớp địa giới
          ctx.strokeStyle = 'rgba(56, 36, 18, 0.72)';
          ctx.lineWidth = 1.3;
          const minTx = frag.targetCenter.x - (frag.widthPct || 1.45) * 1.1;
          const maxTx = frag.targetCenter.x + (frag.widthPct || 1.45) * 1.1;
          const minTy = frag.targetCenter.y - (frag.heightPct || 1.12) * 1.1;
          const maxTy = frag.targetCenter.y + (frag.heightPct || 1.12) * 1.1;
          for (const d of ALL_DISTRICTS) {
            if (d.polygon.length < 2) continue;
            const inRange = d.polygon.some(
              ([px, py]) => px >= minTx && px <= maxTx && py >= minTy && py <= maxTy
            );
            if (!inRange) continue;
            ctx.beginPath();
            for (let i = 0; i < d.polygon.length; i++) {
              const pt = toPx({ x: d.polygon[i][0] + shiftX, y: d.polygon[i][1] + shiftY });
              if (i === 0) ctx.moveTo(pt.x, pt.y);
              else ctx.lineTo(pt.x, pt.y);
            }
            ctx.stroke();
          }

          // Vệt mực quân Minh từng ghi nhận trong mảnh tình báo
          for (const snap of frag.snapshotTrails) {
            const snapColor = snap.role === 'supply' ? '202, 138, 4' : '139, 29, 29';
            const shiftedPts = snap.points.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY }));
            drawInkRibbon(
              ctx,
              shiftedPts,
              toPx,
              Math.max(2.5, snap.widthPct * pxPerPct * 0.72),
              snapColor,
              frag.placed ? snap.opacity * 0.35 : Math.max(0.5, snap.opacity * 0.78),
              snap.role === 'decoy'
            );
          }
          ctx.restore();

          // Khung viền giấy thủy mặc & nhãn gọn
          ctx.save();
          ctx.strokeStyle = frag.placed
            ? 'rgba(21, 128, 61, 0.85)'
            : nearMatch
            ? '#15803d'
            : isDraggingThis
            ? '#d97706'
            : 'rgba(82, 54, 28, 0.92)';
          ctx.lineWidth = frag.placed ? 1.6 : nearMatch ? 2.4 : 1.9;
          if (!frag.placed) ctx.setLineDash([4, 3]);
          ctx.strokeRect(x, y, w, h);

          ctx.setLineDash([]);
          ctx.font = 'bold 9.5px serif';
          ctx.textAlign = 'center';
          const tag = frag.placed
            ? `✓ ${frag.label}`
            : nearMatch
            ? `Thả để khớp!`
            : `Kéo ghép · ${frag.label.split(' (')[0]}`;
          ctx.strokeStyle = '#fcf4e4';
          ctx.lineWidth = 3;
          ctx.strokeText(tag, cx, y - 4);
          ctx.fillStyle = frag.placed || nearMatch ? '#15803d' : '#8b1d1d';
          ctx.fillText(tag, cx, y - 4);
          ctx.restore();
        }

        // 2b. Thám Mã Chủ Động đang phi ngựa đi do thám + vòng sáng ngắn khi tới nơi
        for (const ping of scoutPings) {
          const fp = toPx(ping.from);
          const cp = toPx(ping.current);
          const tp = toPx(ping.target);
          ctx.save();
          if (!ping.completed) {
            ctx.strokeStyle = 'rgba(180, 83, 9, 0.65)';
            ctx.lineWidth = 1.6;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(fp.x, fp.y);
            ctx.lineTo(tp.x, tp.y);
            ctx.stroke();
            ctx.setLineDash([]);

            // Đích ngắm
            ctx.strokeStyle = '#b45309';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(tp.x, tp.y, 7 + pulse * 3, 0, Math.PI * 2);
            ctx.stroke();

            // Chấm thám mã chạy nhanh
            ctx.fillStyle = '#1e293b';
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cp.x, cp.y, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            ctx.strokeStyle = `rgba(217, 119, 6, ${Math.min(0.85, ping.revealTimer * 0.4).toFixed(2)})`;
            ctx.lineWidth = 1.8;
            ctx.beginPath();
            ctx.arc(tp.x, tp.y, 1.25 * pxPerPct, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        // 3. Ming ink streams (VISIBLE ONLY inside player vision, placed fragments, or active completed scout ping!)
        const placedRects = fragmentRects.filter((r) => r.frag.placed);
        const completedPings = scoutPings.filter((p) => p.completed && p.revealTimer > 0);
        if (
          mingStreams.length > 0 &&
          (playerStreams.length > 0 || placedRects.length > 0 || completedPings.length > 0)
        ) {
          ctx.save();
          ctx.beginPath();
          for (const ps of playerStreams) {
            const head = ps.trail[ps.trail.length - 1];
            if (!head) continue;
            const m = computeStreamVisualMetrics(ps);
            const hp = toPx(head);
            ctx.moveTo(hp.x + m.visionRadiusPct * pxPerPct, hp.y);
            ctx.arc(hp.x, hp.y, m.visionRadiusPct * pxPerPct, 0, Math.PI * 2);
          }
          for (const ping of completedPings) {
            const tp = toPx(ping.target);
            const rad = 1.35 * pxPerPct;
            ctx.moveTo(tp.x + rad, tp.y);
            ctx.arc(tp.x, tp.y, rad, 0, Math.PI * 2);
          }
          for (const rect of placedRects) {
            ctx.rect(rect.x, rect.y, rect.w, rect.h);
          }
          ctx.clip();

          for (const ms of mingStreams) {
            const m = computeStreamVisualMetrics(ms);
            const headWidthPx = Math.max(3.5, m.widthPct * pxPerPct);
            const alpha = ms.isSupplyCut
              ? Math.max(0.25, m.density * 0.55)
              : 0.35 + m.density * 0.6;
            const rgb = ms.role === 'supply' ? '202, 138, 4' : '139, 29, 29';
            drawInkRibbon(ctx, ms.trail, toPx, headWidthPx, rgb, alpha, ms.role === 'decoy');

            const head = ms.trail[ms.trail.length - 1];
            if (head) {
              const hp = toPx(head);
              ctx.fillStyle = '#fef2f2';
              ctx.strokeStyle = '#7f1d1d';
              ctx.lineWidth = 2.4;
              ctx.font = 'bold 10px serif';
              ctx.textAlign = 'center';
              const displayTroops = Math.ceil(ms.troops);
              const delayTag =
                (ms.departDelayDays ?? 0) > 0.05
                  ? ` (Đợi ${ms.departDelayDays!.toFixed(1)}N)`
                  : '';
              const label =
                ms.role === 'supply'
                  ? `Lương (${displayTroops})`
                  : `${displayTroops}${delayTag}`;
              ctx.strokeText(label, hp.x, hp.y - headWidthPx * 0.65 - 5);
              ctx.fillText(label, hp.x, hp.y - headWidthPx * 0.65 - 5);
            }
          }
          ctx.restore();
        }

        // 4. Player ink streams & planned waypoints
        const drawPlayerStream = (s: InkStream) => {
          const m = computeStreamVisualMetrics(s);
          const headWidthPx = Math.max(4, m.widthPct * pxPerPct);
          const alpha = m.isStealthedAmbush ? 0.52 : 0.42 + m.density * 0.58;

          if (s.waypoints.length > 0 && s.trail.length > 0) {
            const head = s.trail[s.trail.length - 1];
            const routePx = [head, ...s.waypoints].map(toPx);
            ctx.save();
            ctx.strokeStyle =
              s.id === selectedId ? 'rgba(20, 27, 45, 0.85)' : 'rgba(20, 27, 45, 0.45)';
            ctx.lineWidth = s.id === selectedId ? 2.4 : 1.6;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.moveTo(routePx[0].x, routePx[0].y);
            for (let i = 1; i < routePx.length; i++) ctx.lineTo(routePx[i].x, routePx[i].y);
            ctx.stroke();

            // Chấm vàng cuối đường cho MỌI đạo quân để kéo vẽ tiếp tức thì
            const endPt = routePx[routePx.length - 1];
            ctx.setLineDash([]);
            ctx.fillStyle = s.id === selectedId ? '#fde047' : '#fef08a';
            ctx.strokeStyle = '#141b2d';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(endPt.x, endPt.y, s.id === selectedId ? 5.2 : 3.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }

          drawInkRibbon(ctx, s.trail, toPx, headWidthPx, '20, 27, 45', alpha, false);

          const head = s.trail[s.trail.length - 1];
          if (head) {
            const hp = toPx(head);

            // Vòng phòng thủ đỏ-vàng cho chấm mực Cố Thủ tại Lam Sơn
            if (s.isGarrisonedAtBase) {
              ctx.save();
              ctx.strokeStyle = '#b45309';
              ctx.lineWidth = 2.6;
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, headWidthPx * 0.65 + 4, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            if (s.id === selectedId) {
              ctx.save();
              ctx.strokeStyle = '#d97706';
              ctx.lineWidth = 2.3;
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, headWidthPx * 0.78 + 6, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            ctx.font = 'bold 10.5px serif';
            ctx.textAlign = 'center';
            const badge = s.isGarrisonedAtBase
              ? ` [CỐ THỦ +${Math.round((s.fortificationBonus ?? 0.45) * 100)}%]`
              : m.isStealthedAmbush
              ? ` [ẨN PHỤC]`
              : '';
            const label = `${Math.ceil(s.troops)}${badge}`;
            ctx.strokeStyle = '#fcf4e4';
            ctx.lineWidth = 3.2;
            ctx.strokeText(label, hp.x, hp.y - headWidthPx * 0.65 - 6);
            ctx.fillStyle = s.isGarrisonedAtBase ? '#7c2d12' : '#141b2d';
            ctx.fillText(label, hp.x, hp.y - headWidthPx * 0.65 - 6);
            ctx.restore();
          }
        };

        for (const s of playerStreams) {
          drawPlayerStream(s);
        }

        // 5. Combat soaking & tactical callouts
        for (const s of streams) {
          if (!s.combatFeedback) continue;
          const fb = s.combatFeedback;
          const fp = toPx(fb.point);
          const meta = FEEDBACK_LABELS[fb.kind];
          ctx.save();
          ctx.strokeStyle = meta.color;
          ctx.globalAlpha = Math.min(1, fb.timer);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(fp.x, fp.y, 12 + (1.6 - Math.min(1.6, fb.timer)) * 8, 0, Math.PI * 2);
          ctx.stroke();

          ctx.font = 'bold 11px serif';
          ctx.textAlign = 'center';
          ctx.strokeStyle = '#fcf4e4';
          ctx.lineWidth = 3;
          ctx.strokeText(meta.text, fp.x, fp.y - 16);
          ctx.fillStyle = meta.color;
          ctx.fillText(meta.text, fp.x, fp.y - 16);
          ctx.restore();
        }

        // 6. Player Sketch Strokes
        for (const st of sketchStrokes) {
          if (st.points.length < 2) continue;
          const pxPts = st.points.map(toPx);
          ctx.save();
          ctx.strokeStyle = st.color;
          ctx.lineWidth = st.width;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (st.kind === 'enemy') {
            ctx.setLineDash([8, 5]);
          }
          ctx.beginPath();
          ctx.moveTo(pxPts[0].x, pxPts[0].y);
          for (let i = 1; i < pxPts.length; i++) ctx.lineTo(pxPts[i].x, pxPts[i].y);
          ctx.stroke();
          ctx.restore();
          if (st.kind === 'supply') {
            drawChevrons(ctx, pxPts, st.color);
          }
        }

        // 7. Active draft stroke preview + Live ETA & Terrain Tooltip!
        if (draftPointsRef.current.length >= 2) {
          const pts = draftPointsRef.current;
          const pxPts = pts.map(toPx);
          const mode = draftModeRef.current || activeToolRef.current;
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (mode === 'sketch_supply') {
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 2;
          } else if (mode === 'sketch_enemy') {
            ctx.strokeStyle = '#7f1d1d';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([7, 5]);
          } else if (mode === 'split_flow') {
            ctx.strokeStyle = '#0f766e';
            ctx.lineWidth = 3;
            ctx.setLineDash([5, 4]);
          } else {
            ctx.strokeStyle = '#141b2d';
            ctx.lineWidth = 3.5;
            ctx.setLineDash([6, 4]);
          }
          ctx.beginPath();
          ctx.moveTo(pxPts[0].x, pxPts[0].y);
          for (let i = 1; i < pxPts.length; i++) ctx.lineTo(pxPts[i].x, pxPts[i].y);
          ctx.stroke();

          // Live ETA & địa hình điểm đến khi vẽ lộ trình hành quân / tách nhánh
          if (mode === 'draw_flow' || mode === 'split_flow') {
            let totalPctDist = 0;
            for (let i = 1; i < pts.length; i++) {
              totalPctDist += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            }
            const endPt = pts[pts.length - 1];
            const endPx = pxPts[pxPts.length - 1];
            const terr = getGridTerrainAt(endPt.x, endPt.y);
            const tMeta = TERRAIN_INFO[terr] ?? TERRAIN_INFO.plains;
            const estDays = totalPctDist / (0.85 * tMeta.speedMul);
            const estCanh = Math.max(1, Math.round(estDays * 12));
            const label =
              mode === 'split_flow'
                ? `Tách 40% · ~${estDays.toFixed(1)}N (${estCanh} canh) · ${tMeta.label}`
                : `~${estDays.toFixed(1)} ngày (${estCanh} canh) · ${tMeta.label}`;

            ctx.setLineDash([]);
            ctx.font = 'bold 11px serif';
            const textW = ctx.measureText(label).width;
            const bx = endPx.x + 12;
            const by = endPx.y - 26;
            ctx.fillStyle = 'rgba(252, 244, 228, 0.94)';
            ctx.strokeStyle = '#7c5c36';
            ctx.lineWidth = 1.2;
            ctx.fillRect(bx, by, textW + 14, 20);
            ctx.strokeRect(bx, by, textW + 14, 20);
            ctx.fillStyle = tMeta.color;
            ctx.textAlign = 'left';
            ctx.fillText(label, bx + 7, by + 14);
          }
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    map.on('move zoom zoomanim resize', syncCanvasSizeAndPos);

    return () => {
      cancelAnimationFrame(rafId);
      map.off('move zoom zoomanim resize', syncCanvasSizeAndPos);
      canvas.remove();
      canvasRef.current = null;
    };
  }, [map, syncCanvasSizeAndPos]);

  // Smart Unified Pointer Interaction:
  // - Default 'select': drag directly from ANY Lam Sơn army head or golden route endpoint to draw; drag empty map to pan!
  // - 'scout_ping': click anywhere to dispatch an active stealth scout ping!
  // - Dragging small unplaced ink-wash fragments works seamlessly in ALL tools!
  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    map.dragging.enable();

    const findNearestPlayerStream = (clickPx: L.Point, maxPx = 34) => {
      const state = useGameStore.getState();
      let bestId: string | null = null;
      let bestDist = maxPx;
      for (const s of state.inkStreams) {
        if (s.faction !== 'lam_son' || s.troops <= 0 || s.trail.length === 0) continue;
        const head = s.trail[s.trail.length - 1];
        const hp = map.latLngToContainerPoint(percentToLatLng(head.x, head.y));
        const d = Math.hypot(hp.x - clickPx.x, hp.y - clickPx.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = s.id;
        }
      }
      return bestId;
    };

    const findRouteEndpointStream = (clickPx: L.Point, maxPx = 28) => {
      const state = useGameStore.getState();
      let bestId: string | null = null;
      let bestDist = maxPx;
      for (const s of state.inkStreams) {
        if (s.faction !== 'lam_son' || s.troops <= 0 || s.waypoints.length === 0) continue;
        const lastWp = s.waypoints[s.waypoints.length - 1];
        const ep = map.latLngToContainerPoint(percentToLatLng(lastWp.x, lastWp.y));
        const d = Math.hypot(ep.x - clickPx.x, ep.y - clickPx.y);
        if (d < bestDist) {
          bestDist = d;
          bestId = s.id;
        }
      }
      return bestId;
    };

    const findUnplacedFragmentAtPct = (pt: InkPoint): MapIntelFragment | null => {
      const frags = useGameStore.getState().mapFragments;
      for (let i = frags.length - 1; i >= 0; i--) {
        const f = frags[i];
        if (f.placed) continue;
        const halfW = (f.widthPct || 1.45) * 0.58;
        const halfH = (f.heightPct || 1.12) * 0.58;
        if (Math.abs(pt.x - f.center.x) <= halfW && Math.abs(pt.y - f.center.y) <= halfH) {
          return f;
        }
      }
      return null;
    };

    const prevCursor = container.style.cursor;
    container.style.cursor = activeTool === 'select' ? 'grab' : 'crosshair';
    let shiftPressedOnStart = false;
    let startScreenPx: { x: number; y: number } | null = null;
    let totalScreenDragPx = 0;
    let lastScreenPx: { x: number; y: number } | null = null;

    const eventToPercent = (e: PointerEvent): InkPoint => {
      const rect = container.getBoundingClientRect();
      const pt = L.point(e.clientX - rect.left, e.clientY - rect.top);
      const latlng = map.containerPointToLatLng(pt);
      return latLngToPercent(latlng);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const ptPct = eventToPercent(e);
      const rect = container.getBoundingClientRect();
      const screenPt = L.point(e.clientX - rect.left, e.clientY - rect.top);

      // Ưu tiên 1: Kéo mảnh bản đồ thủy mặc chưa ghép ở mọi công cụ
      const hitFrag = findUnplacedFragmentAtPct(ptPct);
      if (hitFrag) {
        draggingFragIdRef.current = hitFrag.id;
        dragOffsetRef.current = {
          dx: hitFrag.center.x - ptPct.x,
          dy: hitFrag.center.y - ptPct.y,
        };
        container.style.cursor = 'grabbing';
        container.setPointerCapture(e.pointerId);
        return;
      }

      const tool = activeToolRef.current;

      // Ưu tiên 2: Công cụ Cử Thám Mã Chỉ Điểm (bấm trực tiếp lên bản đồ!)
      if (tool === 'scout_ping') {
        const res = useGameStore.getState().dispatchMapScoutPing(ptPct);
        if (!res.success) notify.warning(res.message);
        onToolUsed?.();
        return;
      }

      // Ưu tiên 3: Chế độ 'select' (Điều Binh Thông Minh) — kéo thẳng từ đầu đạo quân hoặc chấm vàng cuối đường!
      if (tool === 'select') {
        const hitStreamId = findNearestPlayerStream(screenPt, 34);
        const hitEndpointId = !hitStreamId ? findRouteEndpointStream(screenPt, 28) : null;
        if (!hitStreamId && !hitEndpointId) return; // Vùng trống -> để Leaflet kéo map!

        const targetId = hitStreamId || hitEndpointId!;
        useGameStore.getState().selectInkStream(targetId);
        isDrawingRef.current = true;
        shiftPressedOnStart = e.shiftKey;
        draftStreamIdRef.current = targetId;
        draftAppendRef.current = Boolean(hitEndpointId && !e.shiftKey);
        draftModeRef.current = e.shiftKey ? 'split_flow' : 'draw_flow';
        startScreenPx = { x: screenPt.x, y: screenPt.y };
        lastScreenPx = startScreenPx;
        totalScreenDragPx = 0;
        draftPointsRef.current = [ptPct];
        container.style.cursor = 'crosshair';
        container.setPointerCapture(e.pointerId);
        return;
      }

      isDrawingRef.current = true;
      shiftPressedOnStart = e.shiftKey;
      draftStreamIdRef.current = null;
      draftAppendRef.current = false;
      draftModeRef.current =
        tool === 'sketch_enemy' || tool === 'sketch_supply' || tool === 'split_flow'
          ? tool
          : e.shiftKey
          ? 'split_flow'
          : 'draw_flow';
      startScreenPx = { x: screenPt.x, y: screenPt.y };
      lastScreenPx = startScreenPx;
      totalScreenDragPx = 0;
      draftPointsRef.current = [ptPct];
      container.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (draggingFragIdRef.current) {
        const ptPct = eventToPercent(e);
        useGameStore.getState().moveMapFragment(draggingFragIdRef.current, {
          x: ptPct.x + dragOffsetRef.current.dx,
          y: ptPct.y + dragOffsetRef.current.dy,
        });
        return;
      }

      if (!isDrawingRef.current) {
        if (activeToolRef.current === 'select') {
          const rect = container.getBoundingClientRect();
          const screenPt = L.point(e.clientX - rect.left, e.clientY - rect.top);
          const hitFrag = findUnplacedFragmentAtPct(eventToPercent(e));
          if (hitFrag) {
            container.style.cursor = 'grab';
          } else if (
            findNearestPlayerStream(screenPt, 34) ||
            findRouteEndpointStream(screenPt, 28)
          ) {
            container.style.cursor = 'crosshair';
          } else {
            container.style.cursor = 'grab';
          }
        }
        return;
      }

      const rect = container.getBoundingClientRect();
      const curPx = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      if (lastScreenPx) {
        totalScreenDragPx += Math.hypot(curPx.x - lastScreenPx.x, curPx.y - lastScreenPx.y);
      }
      lastScreenPx = curPx;

      const pt = eventToPercent(e);
      const pts = draftPointsRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.14) {
        pts.push(pt);
      }
    };

    const finishStroke = (e?: PointerEvent) => {
      if (draggingFragIdRef.current) {
        const fragId = draggingFragIdRef.current;
        draggingFragIdRef.current = null;
        container.style.cursor = activeToolRef.current === 'select' ? 'grab' : 'crosshair';
        if (e) {
          const ptPct = eventToPercent(e);
          useGameStore.getState().dropMapFragment(fragId, {
            x: ptPct.x + dragOffsetRef.current.dx,
            y: ptPct.y + dragOffsetRef.current.dy,
          });
        }
        return;
      }

      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;
      const pts = draftPointsRef.current;
      const dragPx = totalScreenDragPx;
      const originPx = startScreenPx;
      const useShift = shiftPressedOnStart || Boolean(e?.shiftKey);
      const forcedStreamId = draftStreamIdRef.current;
      const forcedAppend = draftAppendRef.current;
      const resolvedMode = draftModeRef.current || activeToolRef.current;

      draftPointsRef.current = [];
      draftModeRef.current = null;
      draftStreamIdRef.current = null;
      draftAppendRef.current = false;
      startScreenPx = null;
      lastScreenPx = null;
      container.style.cursor = activeToolRef.current === 'select' ? 'grab' : 'crosshair';

      const state = useGameStore.getState();

      // Chạm nhẹ (< 14px): chỉ chọn đạo quân, TUYỆT ĐỐI KHÔNG xóa lộ trình đang vẽ!
      if (dragPx < 14 || pts.length < 2) {
        if (originPx && (resolvedMode === 'draw_flow' || resolvedMode === 'split_flow')) {
          const clickedStreamId = findNearestPlayerStream(L.point(originPx.x, originPx.y), 34);
          if (clickedStreamId) state.selectInkStream(clickedStreamId);
        }
        return;
      }

      if (resolvedMode === 'sketch_enemy') {
        state.addSketchStroke({
          kind: 'enemy',
          points: pts,
          color: 'rgba(127, 29, 29, 0.85)',
          width: 2.5,
        });
      } else if (resolvedMode === 'sketch_supply') {
        state.addSketchStroke({
          kind: 'supply',
          points: pts,
          color: '#eab308',
          width: 2,
        });
      } else if (resolvedMode === 'draw_flow' || resolvedMode === 'split_flow') {
        if (forcedStreamId) {
          if (resolvedMode === 'split_flow' || useShift) {
            state.splitPlayerInkStream(forcedStreamId, 0.4, pts.slice(1));
          } else if (forcedAppend) {
            state.appendInkStreamWaypoints(forcedStreamId, pts.slice(1));
          } else {
            state.setInkStreamWaypoints(forcedStreamId, pts.slice(1));
          }
          return;
        }

        const startPt = originPx
          ? L.point(originPx.x, originPx.y)
          : map.latLngToContainerPoint(percentToLatLng(pts[0].x, pts[0].y));
        const selectedStream = state.inkStreams.find(
          (s) => s.id === state.selectedInkStreamId && s.faction === 'lam_son' && s.troops > 0
        );

        if (
          resolvedMode === 'draw_flow' &&
          !useShift &&
          selectedStream &&
          selectedStream.waypoints.length > 0
        ) {
          const lastWp = selectedStream.waypoints[selectedStream.waypoints.length - 1];
          const endPx = map.latLngToContainerPoint(percentToLatLng(lastWp.x, lastWp.y));
          if (Math.hypot(endPx.x - startPt.x, endPx.y - startPt.y) <= 32) {
            state.appendInkStreamWaypoints(selectedStream.id, pts.slice(1));
            return;
          }
        }

        const streamAtStart = findNearestPlayerStream(startPt, 34);
        let targetId = streamAtStart || state.selectedInkStreamId;
        if (streamAtStart) {
          state.selectInkStream(streamAtStart);
        } else if (
          !targetId ||
          !state.inkStreams.some((s) => s.id === targetId && s.faction === 'lam_son' && s.troops > 0)
        ) {
          let bestDist = Infinity;
          for (const s of state.inkStreams) {
            if (s.faction !== 'lam_son' || s.troops <= 0 || s.trail.length === 0) continue;
            const head = s.trail[s.trail.length - 1];
            const d = Math.hypot(head.x - pts[0].x, head.y - pts[0].y);
            if (d < bestDist) {
              bestDist = d;
              targetId = s.id;
            }
          }
          if (targetId) state.selectInkStream(targetId);
        }

        if (targetId) {
          if (resolvedMode === 'split_flow' || useShift) {
            state.splitPlayerInkStream(targetId, 0.4, pts.slice(1));
            if (activeToolRef.current === 'split_flow') onToolUsed?.();
          } else {
            state.setInkStreamWaypoints(targetId, pts.slice(1));
          }
        }
      }
    };

    const onPointerCancel = () => finishStroke();

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', finishStroke);
    container.addEventListener('pointercancel', onPointerCancel);

    return () => {
      container.style.cursor = prevCursor;
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', finishStroke);
      container.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [map, activeTool, onToolUsed]);

  return null;
};
