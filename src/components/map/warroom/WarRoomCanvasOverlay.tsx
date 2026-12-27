import React, { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import { useGameStore } from '../../../store/gameStore';
import { percentToLatLng, latLngToPercent } from '../../../utils/mapGeo';
import { computeStreamVisualMetrics, isStreamHiddenAmbush } from '../../../utils/inkFlowEngine';
import { getMapTileCutout } from '../../../utils/mapTileCutout';
import { getGridTerrainAt } from '../../../data/terrainGrid';
import { notify } from '../../../store/dialogStore';
import type { TerrainType } from '../../../types/terrain';
import type {
  InkCombatFeedbackKind,
  InkPoint,
  InkStream,
  MapIntelFragment,
  SketchTool,
} from '../../../types/inkWar';

const TERRAIN_INFO: Record<TerrainType, { label: string; speedMul: number; color: string }> = {
  plains: { label: 'Đồng bằng', speedMul: 1.0, color: '#6b4423' },
  forest: { label: 'Rừng rậm', speedMul: 0.72, color: '#166534' },
  mountain: { label: 'Núi cao', speedMul: 0.58, color: '#78350f' },
  swamp: { label: 'Đầm lầy', speedMul: 0.5, color: '#0f766e' },
  cliff: { label: 'Vách đá', speedMul: 0.35, color: '#7f1d1d' },
  water: { label: 'Sông suối', speedMul: 0.45, color: '#1d4ed8' },
};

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
  const halfW = (frag.widthPct || 1.02) * 0.5;
  const halfH = (frag.heightPct || 0.36) * 0.5;
  const tl = toPx({ x: frag.center.x - halfW, y: frag.center.y - halfH });
  const br = toPx({ x: frag.center.x + halfW, y: frag.center.y + halfH });
  const x = Math.min(tl.x, br.x);
  const y = Math.min(tl.y, br.y);
  const w = Math.max(24, Math.abs(br.x - tl.x));
  const h = Math.max(16, Math.abs(br.y - tl.y));
  return { frag, x, y, w, h, cx: x + w * 0.5, cy: y + h * 0.5 };
}

/** Tạo đường bao viền giấy dó rách tự nhiên (deterministic theo seed của từng mảnh) */
function buildTornPaperPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number
): void {
  const ampX = Math.max(1.8, Math.min(4.8, w * 0.042));
  const ampY = Math.max(1.6, Math.min(4.2, h * 0.048));
  const segsH = 10;
  const segsV = 7;

  let s = Math.abs(Math.floor(seed * 7919) + 137) % 2147483647 || 137;
  const rand = () => {
    s = (s * 48271) % 2147483647;
    return (s & 0xffff) / 0xffff - 0.5; // -0.5 .. 0.5
  };

  ctx.beginPath();
  ctx.moveTo(x + rand() * ampX * 0.7, y + rand() * ampY * 0.7);

  // Mép trên (Trái -> Phải)
  for (let i = 1; i <= segsH; i++) {
    const px = x + (w * i) / segsH + (i < segsH ? rand() * ampX * 0.45 : 0);
    const py = y + rand() * ampY * 2;
    ctx.lineTo(px, py);
  }
  // Mép phải (Trên -> Dưới)
  for (let i = 1; i <= segsV; i++) {
    const px = x + w + rand() * ampX * 2;
    const py = y + (h * i) / segsV + (i < segsV ? rand() * ampY * 0.45 : 0);
    ctx.lineTo(px, py);
  }
  // Mép dưới (Phải -> Trái)
  for (let i = 1; i <= segsH; i++) {
    const px = x + w - (w * i) / segsH + (i < segsH ? rand() * ampX * 0.45 : 0);
    const py = y + h + rand() * ampY * 2;
    ctx.lineTo(px, py);
  }
  // Mép trái (Dưới -> Trên)
  for (let i = 1; i < segsV; i++) {
    const px = x + rand() * ampX * 2;
    const py = y + h - (h * i) / segsV + rand() * ampY * 0.45;
    ctx.lineTo(px, py);
  }
  ctx.closePath();
}

interface PendingTroopLabel {
  x: number;
  y: number;
  text: string;
  fill: string;
  stroke: string;
  bg: string;
  border: string;
  faction: 'lam_son' | 'ming';
}

interface WarRoomCanvasOverlayProps {
  map: L.Map | null;
  activeTool: SketchTool;
  onToolUsed?: () => void;
}

const FEEDBACK_LABELS: Record<InkCombatFeedbackKind, { text: string; color: string }> = {
  head: { text: 'ĐỐI ĐẦU', color: '#991b1b' },
  flank: { text: 'MẠN SƯỜN', color: '#b45309' },
  pincer: { text: 'GỌNG KÌM x2', color: '#dc2626' },
  split: { text: 'CHẺ ĐÔI!', color: '#7c2d12' },
  ambush: { text: 'PHỤC KÍCH!', color: '#15803d' },
  supply_cut: { text: 'CẮT LƯƠNG!', color: '#ca8a04' },
  trapped: { text: 'BAO VÂY!', color: '#991b1b' },
  fortified: { text: 'THÀNH LŨY!', color: '#92400e' },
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
  const fogCanvasRef = useRef<HTMLCanvasElement | null>(null);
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
        // Chỉ vẽ lên sa bàn những mảnh đã kéo ra khỏi Kho Mảnh (hoặc đã ghép khớp)
        const boardFragments = state.mapFragments.filter((f) => !f.inTray);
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
        const fragmentRects = boardFragments.map((frag) => getFragmentScreenRect(frag, toPx));
        const placedRects = fragmentRects.filter((r) => r.frag.placed);
        const unplacedRects = fragmentRects.filter((r) => !r.frag.placed);
        const isPlanMode = activeToolRef.current === 'draw_flow';

        // 0A. Lớp sương mờ phủ vùng bản đồ chưa trinh sát (CHỈ khoét sáng bởi tầm nhìn nghĩa quân & mảnh giấy rách đã ghép; Thám Mã KHÔNG mở sáng vòng lớn!)
        if (typeof document !== 'undefined' && canvas.width > 0 && canvas.height > 0) {
          let fogCanvas = fogCanvasRef.current;
          if (!fogCanvas) {
            fogCanvas = document.createElement('canvas');
            fogCanvasRef.current = fogCanvas;
          }
          if (fogCanvas.width !== canvas.width || fogCanvas.height !== canvas.height) {
            fogCanvas.width = canvas.width;
            fogCanvas.height = canvas.height;
          }
          const fctx = fogCanvas.getContext('2d');
          if (fctx) {
            fctx.globalCompositeOperation = 'source-over';
            fctx.clearRect(0, 0, fogCanvas.width, fogCanvas.height);
            fctx.fillStyle = 'rgba(38, 28, 17, 0.36)';
            fctx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);

            fctx.globalCompositeOperation = 'destination-out';

            // Khoét vùng rõ nét quanh mỗi đoàn nghĩa quân
            for (const ps of playerStreams) {
              const head = ps.trail[ps.trail.length - 1];
              if (!head) continue;
              const m = computeStreamVisualMetrics(ps);
              const hp = toPx(head);
              const rad = m.visionRadiusPct * pxPerPct;
              const g = fctx.createRadialGradient(hp.x, hp.y, rad * 0.72, hp.x, hp.y, rad * 1.06);
              g.addColorStop(0, 'rgba(0,0,0,1)');
              g.addColorStop(1, 'rgba(0,0,0,0)');
              fctx.fillStyle = g;
              fctx.beginPath();
              fctx.arc(hp.x, hp.y, rad * 1.06, 0, Math.PI * 2);
              fctx.fill();
            }

            // Khoét vùng rõ nét theo đúng viền giấy rách của từng mảnh đã ghép khớp
            fctx.fillStyle = 'rgba(0,0,0,1)';
            for (const rect of placedRects) {
              buildTornPaperPath(fctx, rect.x, rect.y, rect.w, rect.h, rect.frag.seed);
              fctx.fill();
            }

            ctx.drawImage(fogCanvas, 0, 0);
          }
        }

        // 0B. Địa danh chiến lược: Lam Sơn, Núi Chí Linh, đồng hồ xuất quân Minh
        if (session) {
          const lsPx = toPx(session.lamSonPos);
          ctx.save();
          if (session.mode === 'raid_defense') {
            ctx.strokeStyle = `rgba(180, 83, 9, ${(0.55 + pulse * 0.35).toFixed(2)})`;
            ctx.lineWidth = 2.4;
            ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.arc(lsPx.x, lsPx.y, Math.max(20, 0.36 * pxPerPct), 0, Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (session.mode === 'raid_evacuate') {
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
                  ? `Địch đóng giữ (${session.mingOccupationDays.toFixed(1)}/${session.mingOccupationTargetDays}N)`
                  : `Lam Sơn (${integrity}%)`;
              ctx.strokeText(occTag, lsPx.x, lsPx.y + 34);
              ctx.fillStyle = '#991b1b';
              ctx.fillText(occTag, lsPx.x, lsPx.y + 34);
            }
          }

          if (session.prepDaysRemaining > 0.05) {
            const srcPx = toPx(session.sourcePos);
            ctx.strokeStyle = `rgba(153, 27, 27, ${(0.5 + pulse * 0.4).toFixed(2)})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(srcPx.x, srcPx.y, 16 + pulse * 6, 0, Math.PI * 2);
            ctx.stroke();

            ctx.font = 'bold 11px serif';
            ctx.textAlign = 'center';
            const cdText = `⏳ ${session.sourceName} (${session.prepDaysRemaining.toFixed(1)}N)`;
            ctx.strokeStyle = '#fcf4e4';
            ctx.lineWidth = 3.2;
            ctx.strokeText(cdText, srcPx.x, srcPx.y - 22);
            ctx.fillStyle = '#991b1b';
            ctx.fillText(cdText, srcPx.x, srcPx.y - 22);
          }

          // Dấu chấm mực nhân lực dự bị còn lại tại Bản Doanh Lam Sơn
          if ((session.baseReserveTroops ?? 0) >= 20 && session.baseRazeState !== 'razing') {
            const hasStreamAtBase = playerStreams.some((ps) => {
              const h = ps.trail[ps.trail.length - 1];
              return h && Math.hypot(h.x - session.lamSonPos.x, h.y - session.lamSonPos.y) <= 0.35;
            });
            if (!hasStreamAtBase) {
              ctx.fillStyle = 'rgba(20, 27, 45, 0.72)';
              ctx.strokeStyle = '#fef08a';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              ctx.arc(lsPx.x, lsPx.y, 6, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
              ctx.font = 'bold 9.5px serif';
              ctx.textAlign = 'center';
              ctx.strokeStyle = '#fcf4e4';
              ctx.lineWidth = 2.6;
              const resTag = `Lam Sơn (${Math.floor(session.baseReserveTroops ?? 0)})`;
              ctx.strokeText(resTag, lsPx.x, lsPx.y + 16);
              ctx.fillStyle = '#1e293b';
              ctx.fillText(resTag, lsPx.x, lsPx.y + 16);
            }
          }

          // Dấu hiệu GIẶC MINH ĐANG TÀN PHÁ LAM SƠN (3 canh giờ): vòng lửa bập bùng + thanh tiến độ cháy
          if (session.baseRazeState === 'razing') {
            const targetDays = session.baseRazeTargetDays ?? 0.25;
            const frac = Math.min(1, (session.baseRazeDays ?? 0) / targetDays);
            const canhDone = Math.min(3, Math.max(1, Math.ceil((session.baseRazeDays ?? 0) * 12)));
            ctx.fillStyle = `rgba(220, 38, 38, ${(0.22 + pulse * 0.22).toFixed(2)})`;
            ctx.beginPath();
            ctx.arc(lsPx.x, lsPx.y, 20 + pulse * 8, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#f97316';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.arc(lsPx.x, lsPx.y, 14 + pulse * 5, 0, Math.PI * 2);
            ctx.stroke();

            const barW = 86;
            ctx.fillStyle = 'rgba(28, 17, 10, 0.88)';
            ctx.fillRect(lsPx.x - barW / 2, lsPx.y + 20, barW, 7);
            ctx.fillStyle = '#ef4444';
            ctx.fillRect(lsPx.x - barW / 2 + 1, lsPx.y + 21, (barW - 2) * frac, 5);

            ctx.font = 'bold 10px serif';
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#1c110a';
            ctx.lineWidth = 3;
            const razeLabel = `🔥 TÀN PHÁ LAM SƠN (${canhDone}/3 Canh)`;
            ctx.strokeText(razeLabel, lsPx.x, lsPx.y + 39);
            ctx.fillStyle = '#fef08a';
            ctx.fillText(razeLabel, lsPx.x, lsPx.y + 39);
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
            : 'rgba(30, 58, 95, 0.2)';
          ctx.setLineDash([4, 5]);
          ctx.lineWidth = 1.1;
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

        // 2. Viền giấy rách nhẹ & dấu mực mờ cho các mảnh ĐÃ GHÉP KHỚP (mảnh chưa ghép vẽ ở tầng trên)
        for (const rect of placedRects) {
          const { frag, x, y, w, h } = rect;
          ctx.save();
          buildTornPaperPath(ctx, x, y, w, h, frag.seed);
          ctx.clip();

          for (const snap of frag.snapshotTrails) {
            const snapColor = snap.role === 'supply' ? '202, 138, 4' : '139, 29, 29';
            drawInkRibbon(
              ctx,
              snap.points,
              toPx,
              Math.max(2.5, snap.widthPct * pxPerPct * 0.68),
              snapColor,
              snap.opacity * 0.28,
              snap.role === 'decoy'
            );
          }
          ctx.restore();

          // Đường rìa giấy rách tinh tế quanh ô bản đồ đã soi sáng
          ctx.save();
          buildTornPaperPath(ctx, x, y, w, h, frag.seed);
          ctx.strokeStyle = 'rgba(246, 235, 212, 0.72)';
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(124, 92, 54, 0.55)';
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }

        // 2b. Thám Mã Chủ Động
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

            ctx.strokeStyle = '#b45309';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(tp.x, tp.y, 7 + pulse * 3, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = '#1e293b';
            ctx.strokeStyle = '#fef08a';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(cp.x, cp.y, 5, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          } else {
            // Sóng nhỏ báo thám mã đã thu mảnh xong (KHÔNG vẽ vòng tròn lớn mở sáng bản đồ)
            ctx.strokeStyle = `rgba(217, 119, 6, ${Math.min(0.85, ping.revealTimer * 1.2).toFixed(2)})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(tp.x, tp.y, 10 + (0.65 - ping.revealTimer) * 18, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Danh sách nhãn quân số sẽ được vẽ ở TẦNG CAO NHẤT (sau vòng giao chiến để không bao giờ bị che!)
        const pendingLabels: PendingTroopLabel[] = [];

        // 3. Ming ink streams (CHỈ hiện trong tầm nhìn nghĩa quân hoặc trong mảnh giấy rách đã ghép khớp!)
        if (mingStreams.length > 0 && (playerStreams.length > 0 || placedRects.length > 0)) {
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
              // Chỉ hiện nhãn quân Minh nếu đầu đạo quân nằm trong tầm nhìn nghĩa quân hoặc mảnh đã ghép
              const inVision =
                playerStreams.some((ps) => {
                  const ph = ps.trail[ps.trail.length - 1];
                  if (!ph) return false;
                  const pm = computeStreamVisualMetrics(ps);
                  return Math.hypot(head.x - ph.x, head.y - ph.y) <= pm.visionRadiusPct;
                }) ||
                placedRects.some(
                  (r) => hp.x >= r.x && hp.x <= r.x + r.w && hp.y >= r.y && hp.y <= r.y + r.h
                );
              if (inVision) {
                const displayTroops = Math.ceil(ms.troops);
                const delayTag =
                  (ms.departDelayDays ?? 0) > 0.05
                    ? ` (${ms.departDelayDays!.toFixed(1)}N)`
                    : '';
                const label =
                  ms.role === 'supply'
                    ? `Lương (${displayTroops})`
                    : `${displayTroops}${delayTag}`;
                pendingLabels.push({
                  x: hp.x,
                  y: hp.y - headWidthPx * 0.65 - 12,
                  text: label,
                  fill: '#7f1d1d',
                  stroke: '#fef2f2',
                  bg: 'rgba(254, 242, 242, 0.92)',
                  border: '#b91c1c',
                  faction: 'ming',
                });
              }
            }
          }
          ctx.restore();
        }

        // 4. Player ink streams, planned waypoints, halt timers, & arrival ambush icon
        const drawPlayerStream = (s: InkStream) => {
          const m = computeStreamVisualMetrics(s);
          const headWidthPx = Math.max(4, m.widthPct * pxPerPct);
          const alpha = m.isStealthedAmbush ? 0.52 : 0.42 + m.density * 0.58;

          if (s.waypoints.length > 0 && s.trail.length > 0) {
            const head = s.trail[s.trail.length - 1];
            const routePx = [head, ...s.waypoints].map(toPx);
            ctx.save();
            ctx.strokeStyle =
              s.id === selectedId
                ? isPlanMode
                  ? 'rgba(180, 83, 9, 0.92)'
                  : 'rgba(20, 27, 45, 0.85)'
                : 'rgba(20, 27, 45, 0.45)';
            ctx.lineWidth = s.id === selectedId ? (isPlanMode ? 2.8 : 2.4) : 1.6;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.moveTo(routePx[0].x, routePx[0].y);
            for (let i = 1; i < routePx.length; i++) ctx.lineTo(routePx[i].x, routePx[i].y);
            ctx.stroke();

            // Vẽ các điểm dừng chờ dọc theo lộ trình (trong Bày Trận hiện thêm nút chấm nhỏ có thể bấm để đặt điểm dừng)
            ctx.setLineDash([]);
            for (let wi = 0; wi < s.waypoints.length; wi++) {
              const wp = s.waypoints[wi];
              const wPx = routePx[wi + 1];
              const wait = wp.waitDays ?? 0;
              if (wait > 0.05) {
                ctx.fillStyle = '#f59e0b';
                ctx.strokeStyle = '#451a03';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(wPx.x, wPx.y, 5.8, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();

                ctx.font = 'bold 9.5px serif';
                ctx.textAlign = 'center';
                ctx.strokeStyle = '#fcf4e4';
                ctx.lineWidth = 2.8;
                const wTag = `⏸ ${wait.toFixed(1)}N`;
                ctx.strokeText(wTag, wPx.x, wPx.y - 9);
                ctx.fillStyle = '#92400e';
                ctx.fillText(wTag, wPx.x, wPx.y - 9);
              } else if (
                isPlanMode &&
                s.id === selectedId &&
                wi < s.waypoints.length - 1 &&
                wi % 3 === 1
              ) {
                ctx.fillStyle = 'rgba(252, 244, 228, 0.92)';
                ctx.strokeStyle = '#92400e';
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.arc(wPx.x, wPx.y, 3.6, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
              }
            }

            // Chấm vàng cuối đường (hoặc biểu tượng ẩn phục khi tới)
            const endPt = routePx[routePx.length - 1];
            ctx.fillStyle = s.ambushOnArrive
              ? '#16a34a'
              : s.id === selectedId
              ? '#fde047'
              : '#fef08a';
            ctx.strokeStyle = '#141b2d';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(endPt.x, endPt.y, s.id === selectedId ? 5.4 : 3.8, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();

            if (s.ambushOnArrive) {
              ctx.font = 'bold 10px serif';
              ctx.textAlign = 'center';
              ctx.strokeStyle = '#fcf4e4';
              ctx.lineWidth = 2.8;
              ctx.strokeText('🌿 Phục kích', endPt.x, endPt.y + 15);
              ctx.fillStyle = '#166534';
              ctx.fillText('🌿 Phục kích', endPt.x, endPt.y + 15);
            }
            ctx.restore();
          }

          // Khi đang Ẩn Phục (không di chuyển): chỉ vẽ 1 chấm tròn gọn, KHÔNG còn đuôi mực!
          const hiddenAmbush = isStreamHiddenAmbush(s);
          const renderTrail = hiddenAmbush && s.trail.length > 0 ? [s.trail[s.trail.length - 1]] : s.trail;
          drawInkRibbon(ctx, renderTrail, toPx, headWidthPx, '20, 27, 45', alpha, false);

          const head = s.trail[s.trail.length - 1];
          if (head) {
            const hp = toPx(head);

            if (hiddenAmbush) {
              ctx.save();
              ctx.strokeStyle = 'rgba(22, 101, 52, 0.72)';
              ctx.lineWidth = 1.5;
              ctx.setLineDash([3, 3]);
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, headWidthPx * 0.68 + 4, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            if (s.isGarrisonedAtBase) {
              ctx.save();
              ctx.strokeStyle = '#b45309';
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, headWidthPx * 0.65 + 4, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            if (s.id === selectedId) {
              ctx.save();
              ctx.strokeStyle = '#d97706';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, headWidthPx * 0.78 + 5, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            const delayTag =
              (s.playerDepartDelayDays ?? 0) > 0.05
                ? ` [⏳${s.playerDepartDelayDays!.toFixed(1)}N]`
                : '';
            const badge = s.isGarrisonedAtBase
              ? ` [CỐ THỦ +${Math.round((s.fortificationBonus ?? 0.45) * 100)}%]`
              : hiddenAmbush
              ? ` [ẨN PHỤC]`
              : s.speedMode === 'retreat'
              ? ` [RÚT LUI]`
              : '';
            const crownPrefix = s.isLeLoi ? '👑 ' : '';
            const label = `${crownPrefix}${Math.ceil(s.troops)}${delayTag}${badge}`;
            pendingLabels.push({
              x: hp.x,
              y: hp.y - headWidthPx * 0.65 - 12,
              text: label,
              fill: s.isLeLoi ? '#7c2d12' : s.isGarrisonedAtBase ? '#7c2d12' : '#141b2d',
              stroke: '#fcf4e4',
              bg: s.isLeLoi ? 'rgba(254, 243, 199, 0.95)' : 'rgba(252, 244, 228, 0.92)',
              border: s.isLeLoi ? '#d97706' : s.id === selectedId ? '#d97706' : '#334155',
              faction: 'lam_son',
            });
          }
        };

        for (const s of playerStreams) {
          drawPlayerStream(s);
        }

        // Vẽ dây cung liên kết thế Gọng Kìm khi có 2 đội đang Ẩn Phục đủ gần nhau
        const hiddenAmbushers = playerStreams.filter((s) => isStreamHiddenAmbush(s) && s.trail.length > 0);
        if (hiddenAmbushers.length >= 2) {
          let pairA: InkStream | null = null;
          let pairB: InkStream | null = null;
          let bestD = 3.4;
          for (let i = 0; i < hiddenAmbushers.length; i++) {
            const hA = hiddenAmbushers[i].trail[hiddenAmbushers[i].trail.length - 1];
            for (let j = i + 1; j < hiddenAmbushers.length; j++) {
              const hB = hiddenAmbushers[j].trail[hiddenAmbushers[j].trail.length - 1];
              const d = Math.hypot(hA.x - hB.x, hA.y - hB.y);
              if (d <= bestD) {
                bestD = d;
                pairA = hiddenAmbushers[i];
                pairB = hiddenAmbushers[j];
              }
            }
          }
          if (pairA && pairB) {
            const pA = toPx(pairA.trail[pairA.trail.length - 1]);
            const pB = toPx(pairB.trail[pairB.trail.length - 1]);
            const mx = (pA.x + pB.x) * 0.5;
            const my = (pA.y + pB.y) * 0.5;
            ctx.save();
            ctx.strokeStyle = `rgba(180, 83, 9, ${(0.55 + pulse * 0.35).toFixed(2)})`;
            ctx.lineWidth = 1.8;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(pA.x, pA.y);
            ctx.lineTo(pB.x, pB.y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.font = 'bold 9.5px serif';
            ctx.textAlign = 'center';
            ctx.strokeStyle = '#fcf4e4';
            ctx.lineWidth = 2.8;
            ctx.strokeText('⚔️ Gọng Kìm', mx, my - 5);
            ctx.fillStyle = '#92400e';
            ctx.fillText('⚔️ Gọng Kìm', mx, my - 5);
            ctx.restore();
          }
        }

        // 5. Vòng giao chiến tinh tế (dưới tầng chữ quân số) + Nhãn chiến thuật đặt PHÍA DƯỚI điểm va chạm
        const drawnFeedbackPts: Array<{ x: number; y: number }> = [];
        for (const s of streams) {
          if (!s.combatFeedback) continue;
          const fb = s.combatFeedback;
          const fp = toPx(fb.point);
          const meta = FEEDBACK_LABELS[fb.kind];
          const fade = Math.min(1, fb.timer);

          // Vòng sóng mảnh, không che mất đầu vệt mực hay số quân
          ctx.save();
          ctx.strokeStyle = meta.color;
          ctx.globalAlpha = fb.kind === 'head' ? fade * 0.42 : fade * 0.58;
          ctx.lineWidth = fb.kind === 'head' ? 1.2 : 1.5;
          const ringR =
            fb.kind === 'head'
              ? 7 + (1.6 - Math.min(1.6, fb.timer)) * 4
              : 10 + (1.6 - Math.min(1.6, fb.timer)) * 6;
          ctx.beginPath();
          ctx.arc(fp.x, fp.y, ringR, 0, Math.PI * 2);
          ctx.stroke();

          // Chống trùng nhãn nếu cả 2 bên cùng báo gần nhau
          const duplicateNear = drawnFeedbackPts.some(
            (p) => Math.hypot(p.x - fp.x, p.y - fp.y) < 38
          );
          if (!duplicateNear) {
            drawnFeedbackPts.push({ x: fp.x, y: fp.y });
            ctx.globalAlpha = fade * 0.95;
            ctx.font = 'bold 9.5px serif';
            ctx.textAlign = 'center';
            const tw = ctx.measureText(meta.text).width;
            const tagY = fp.y + 22;
            ctx.fillStyle = 'rgba(252, 244, 228, 0.9)';
            ctx.strokeStyle = meta.color;
            ctx.lineWidth = 1;
            ctx.fillRect(fp.x - tw * 0.5 - 4, tagY - 9, tw + 8, 13);
            ctx.strokeRect(fp.x - tw * 0.5 - 4, tagY - 9, tw + 8, 13);
            ctx.fillStyle = meta.color;
            ctx.fillText(meta.text, fp.x, tagY + 1);
          }
          ctx.restore();
        }

        // 5B. Các mảnh giấy rách CHƯA GHÉP (nổi trên sa bàn để kéo thả mượt từ Kho Mảnh)
        for (const rect of unplacedRects) {
          const { frag, x, y, w, h } = rect;
          const shiftX = frag.center.x - frag.targetCenter.x;
          const shiftY = frag.center.y - frag.targetCenter.y;
          const isDraggingThis = draggingFragIdRef.current === frag.id;

          // Đổ bóng mềm theo viền rách
          ctx.save();
          ctx.translate(isDraggingThis ? 5 : 3, isDraggingThis ? 6 : 3);
          buildTornPaperPath(ctx, x, y, w, h, frag.seed);
          ctx.fillStyle = isDraggingThis ? 'rgba(24, 12, 3, 0.42)' : 'rgba(24, 12, 3, 0.28)';
          ctx.fill();
          ctx.restore();

          // Nội dung lát cắt bản đồ 2D + vệt mực tình báo cắt theo viền rách
          ctx.save();
          buildTornPaperPath(ctx, x, y, w, h, frag.seed);
          ctx.clip();

          const cutout = getMapTileCutout(frag);
          if (cutout) {
            ctx.drawImage(cutout.canvas, x, y, w, h);
          } else {
            ctx.fillStyle = '#efe2c6';
            ctx.fillRect(x, y, w, h);
          }

          for (const snap of frag.snapshotTrails) {
            const snapColor = snap.role === 'supply' ? '202, 138, 4' : '139, 29, 29';
            const shiftedPts = snap.points.map((p) => ({ x: p.x + shiftX, y: p.y + shiftY }));
            drawInkRibbon(
              ctx,
              shiftedPts,
              toPx,
              Math.max(2.5, snap.widthPct * pxPerPct * 0.72),
              snapColor,
              Math.max(0.55, snap.opacity * 0.8),
              snap.role === 'decoy'
            );
          }
          ctx.restore();

          // Viền giấy dó rách 2 lớp (sáng thớ giấy + rìa nâu sậm)
          ctx.save();
          buildTornPaperPath(ctx, x, y, w, h, frag.seed);
          ctx.strokeStyle = 'rgba(248, 238, 214, 0.94)';
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.strokeStyle = isDraggingThis ? '#d97706' : 'rgba(72, 46, 22, 0.88)';
          ctx.lineWidth = isDraggingThis ? 1.8 : 1.2;
          ctx.stroke();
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
          if (st.kind === 'enemy') ctx.setLineDash([8, 5]);
          ctx.beginPath();
          ctx.moveTo(pxPts[0].x, pxPts[0].y);
          for (let i = 1; i < pxPts.length; i++) ctx.lineTo(pxPts[i].x, pxPts[i].y);
          ctx.stroke();
          ctx.restore();
          if (st.kind === 'supply') drawChevrons(ctx, pxPts, st.color);
        }

        // 7. Active draft stroke preview + concise ETA tooltip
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
            const label =
              mode === 'split_flow'
                ? `Tách 40% · ~${estDays.toFixed(1)}N · ${tMeta.label}`
                : `~${estDays.toFixed(1)}N · ${tMeta.label}`;

            ctx.setLineDash([]);
            ctx.font = 'bold 10.5px serif';
            const textW = ctx.measureText(label).width;
            const bx = endPx.x + 12;
            const by = endPx.y - 24;
            ctx.fillStyle = 'rgba(252, 244, 228, 0.94)';
            ctx.strokeStyle = '#7c5c36';
            ctx.lineWidth = 1.2;
            ctx.fillRect(bx, by, textW + 12, 18);
            ctx.strokeRect(bx, by, textW + 12, 18);
            ctx.fillStyle = tMeta.color;
            ctx.textAlign = 'left';
            ctx.fillText(label, bx + 6, by + 13);
          }
          ctx.restore();
        }

        // 8. TẦNG CAO NHẤT: Nhãn quân số 2 phe (tự tách nhẹ nếu giao chiến sát nhau, KHÔNG BAO GIỜ bị vòng tròn hay chữ ĐỐI ĐẦU che!)
        if (pendingLabels.length > 0) {
          // Chống đè nhau giữa các nhãn quân số đang sát gần nhau khi đối đầu
          for (let i = 0; i < pendingLabels.length; i++) {
            for (let j = i + 1; j < pendingLabels.length; j++) {
              const a = pendingLabels[i];
              const b = pendingLabels[j];
              if (Math.abs(a.x - b.x) < 42 && Math.abs(a.y - b.y) < 16) {
                if (a.x <= b.x) {
                  a.x -= 16;
                  b.x += 16;
                } else {
                  a.x += 16;
                  b.x -= 16;
                }
                if (a.faction !== b.faction) {
                  a.y -= 7;
                  b.y += 7;
                } else {
                  b.y -= 15;
                }
              }
            }
          }

          ctx.save();
          ctx.font = 'bold 10.5px serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (const lbl of pendingLabels) {
            const tw = ctx.measureText(lbl.text).width;
            const px = 4.5;
            const bw = tw + px * 2;
            const bh = 15;
            ctx.fillStyle = lbl.bg;
            ctx.strokeStyle = lbl.border;
            ctx.lineWidth = 1.1;
            ctx.fillRect(lbl.x - bw * 0.5, lbl.y - bh * 0.5, bw, bh);
            ctx.strokeRect(lbl.x - bw * 0.5, lbl.y - bh * 0.5, bw, bh);
            ctx.fillStyle = lbl.fill;
            ctx.fillText(lbl.text, lbl.x, lbl.y + 0.5);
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

  // Unified pointer interaction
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

    const findUnplacedBoardFragmentAtPct = (pt: InkPoint): MapIntelFragment | null => {
      const frags = useGameStore.getState().mapFragments;
      for (let i = frags.length - 1; i >= 0; i--) {
        const f = frags[i];
        if (f.placed || f.inTray) continue;
        const halfW = (f.widthPct || 1.02) * 0.65;
        const halfH = (f.heightPct || 0.36) * 0.75;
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

      // Ưu tiên 1: Kéo mảnh bản đồ trên sa bàn (bất kể công cụ)
      const hitFrag = findUnplacedBoardFragmentAtPct(ptPct);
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

      if (tool === 'scout_ping') {
        const res = useGameStore.getState().dispatchMapScoutPing(ptPct);
        if (!res.success) notify.warning(res.message);
        onToolUsed?.();
        return;
      }

      if (tool === 'select') {
        const hitStreamId = findNearestPlayerStream(screenPt, 34);
        const hitEndpointId = !hitStreamId ? findRouteEndpointStream(screenPt, 28) : null;
        if (!hitStreamId && !hitEndpointId) return;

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
          const hitFrag = findUnplacedBoardFragmentAtPct(eventToPercent(e));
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

      if (dragPx < 14 || pts.length < 2) {
        if (originPx && (resolvedMode === 'draw_flow' || resolvedMode === 'split_flow')) {
          const clickPt = L.point(originPx.x, originPx.y);
          // Trong chế độ Bày Trận (draw_flow), bấm trực tiếp vào điểm lộ trình sẽ xoay vòng điểm dừng (0 -> 1N -> 2N)
          if (activeToolRef.current === 'draw_flow') {
            const sel = state.inkStreams.find(
              (s) => s.id === state.selectedInkStreamId && s.faction === 'lam_son' && s.troops > 0
            );
            if (sel && sel.waypoints.length > 0) {
              let bestIdx = -1;
              let bestDist = 16;
              for (let wi = 0; wi < sel.waypoints.length; wi++) {
                const wpPx = map.latLngToContainerPoint(
                  percentToLatLng(sel.waypoints[wi].x, sel.waypoints[wi].y)
                );
                const d = Math.hypot(wpPx.x - clickPt.x, wpPx.y - clickPt.y);
                if (d < bestDist) {
                  bestDist = d;
                  bestIdx = wi;
                }
              }
              if (bestIdx >= 0) {
                state.cycleWaypointWaitAt(sel.id, bestIdx);
                return;
              }
            }
          }
          const clickedStreamId = findNearestPlayerStream(clickPt, 34);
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
            const splitRes = state.splitPlayerInkStream(forcedStreamId, 0.4, pts.slice(1));
            if (!splitRes.success) notify.warning(splitRes.message);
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
            const splitRes = state.splitPlayerInkStream(targetId, 0.4, pts.slice(1));
            if (!splitRes.success) notify.warning(splitRes.message);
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
