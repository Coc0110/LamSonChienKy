import React, { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import { useGameStore } from '../../../store/gameStore';
import { percentToLatLng, latLngToPercent } from '../../../utils/mapGeo';
import { computeStreamVisualMetrics } from '../../../utils/inkFlowEngine';
import { getGridTerrainAt } from '../../../data/terrainGrid';
import districtData from '../../../data/districtPolygons.json';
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
  ((districtData as unknown as { districts?: DistrictInfo[] }).districts) || [];

const FRAG_TERRAIN_COLORS: Record<TerrainType, string> = {
  plains: '#ebe0c5',
  forest: '#97aa6d',
  mountain: '#b7986e',
  cliff: '#856544',
  swamp: '#88aca0',
  water: '#6ea8dc',
};

const FRAG_TERRAIN_CACHE = new Map<string, HTMLCanvasElement>();

function getFragmentTerrainBitmap(frag: MapIntelFragment): HTMLCanvasElement | null {
  const cached = FRAG_TERRAIN_CACHE.get(frag.id);
  if (cached) return cached;
  if (typeof document === 'undefined') return null;

  const cols = 36;
  const rows = 28;
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  const x0 = frag.targetCenter.x - frag.widthPct * 0.5;
  const y0 = frag.targetCenter.y - frag.heightPct * 0.5;
  for (let r = 0; r < rows; r++) {
    const sy = y0 + ((r + 0.5) / rows) * frag.heightPct;
    for (let col = 0; col < cols; col++) {
      const sx = x0 + ((col + 0.5) / cols) * frag.widthPct;
      const t = getGridTerrainAt(sx, sy);
      ctx.fillStyle = FRAG_TERRAIN_COLORS[t] || '#ebe0c5';
      ctx.fillRect(col, r, 1, 1);
    }
  }

  FRAG_TERRAIN_CACHE.set(frag.id, c);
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
  const halfW = (frag.widthPct || 2.4) * 0.5;
  const halfH = (frag.heightPct || 1.8) * 0.5;
  const tl = toPx({ x: frag.center.x - halfW, y: frag.center.y - halfH });
  const br = toPx({ x: frag.center.x + halfW, y: frag.center.y + halfH });
  const x = Math.min(tl.x, br.x);
  const y = Math.min(tl.y, br.y);
  const w = Math.max(24, Math.abs(br.x - tl.x));
  const h = Math.max(18, Math.abs(br.y - tl.y));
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
    // Calligraphy taper: fine wet bristle tail -> swelling body -> rounded head
    const profile = 0.2 + 0.8 * Math.pow(t, 0.65);
    const stampDiameter = Math.max(2, headWidthPx * profile);
    // Exponential fade at tail -> full dark ink at head (overlapping stamps blend smoothly)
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

  // Final crisp dark ink drop at exact calligraphy head
  const head = curve[curve.length - 1];
  const headDiam = Math.max(3, headWidthPx * 0.96);
  ctx.globalAlpha = Math.min(0.96, baseA);
  if (brush) {
    ctx.drawImage(
      brush,
      head.x - headDiam * 0.5,
      head.y - headDiam * 0.5,
      headDiam,
      headDiam
    );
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

    const renderFrame = () => {
      syncCanvasSizeAndPos();
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        const state = useGameStore.getState();
        const streams = state.inkStreams;
        const fragments = state.mapFragments;
        const sketchStrokes = state.sketchStrokes;
        const selectedId = state.selectedInkStreamId;

        const toPx = (pt: InkPoint) => map.latLngToContainerPoint(percentToLatLng(pt.x, pt.y));
        const p0 = toPx({ x: 50, y: 50 });
        const p1 = toPx({ x: 51, y: 50 });
        const pxPerPct = Math.max(4, Math.hypot(p1.x - p0.x, p1.y - p0.y));

        const playerStreams = streams.filter(s => s.faction === 'lam_son' && s.troops > 0);
        const mingStreams = streams.filter(s => s.faction === 'ming' && s.troops > 0);

        // 1. Lam Son vision halos
        for (const s of playerStreams) {
          const head = s.trail[s.trail.length - 1];
          if (!head) continue;
          const m = computeStreamVisualMetrics(s);
          const hp = toPx(head);
          ctx.save();
          ctx.strokeStyle = 'rgba(30, 58, 95, 0.22)';
          ctx.setLineDash([4, 5]);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.arc(hp.x, hp.y, m.visionRadiusPct * pxPerPct, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // 2. Rectangular Jigsaw Intel Fragments (terrain + shifted district borders + historical ink)
        const fragmentRects = fragments.map(frag => getFragmentScreenRect(frag, toPx));

        for (const rect of fragmentRects) {
          const { frag, x, y, w, h, cx } = rect;
          const shiftX = frag.center.x - frag.targetCenter.x;
          const shiftY = frag.center.y - frag.targetCenter.y;
          const isDraggingThis = draggingFragIdRef.current === frag.id;

          // Warm drop shadow for unplaced floating jigsaw piece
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

          // Mini ink-wash terrain clue inside the rectangular fragment
          const terrainBmp = getFragmentTerrainBitmap(frag);
          if (terrainBmp) {
            ctx.globalAlpha = frag.placed ? 0.55 : 0.92;
            ctx.drawImage(terrainBmp, x, y, w, h);
            ctx.globalAlpha = 1;
          } else {
            ctx.fillStyle = 'rgba(255, 249, 232, 0.85)';
            ctx.fillRect(x, y, w, h);
          }

          // Real district border hints shifted by (center - targetCenter) so players can align borders like jigsaw pieces
          ctx.strokeStyle = 'rgba(74, 40, 16, 0.72)';
          ctx.lineWidth = 1.4;
          const minTx = frag.targetCenter.x - (frag.widthPct || 2.4);
          const maxTx = frag.targetCenter.x + (frag.widthPct || 2.4);
          const minTy = frag.targetCenter.y - (frag.heightPct || 1.8);
          const maxTy = frag.targetCenter.y + (frag.heightPct || 1.8);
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

          // Historical Ming ink trails captured in this rectangle (shifted with the dragged piece)
          for (const snap of frag.snapshotTrails) {
            const snapColor = snap.role === 'supply' ? '202, 138, 4' : '139, 29, 29';
            const shiftedPts = snap.points.map(p => ({ x: p.x + shiftX, y: p.y + shiftY }));
            drawInkRibbon(
              ctx,
              shiftedPts,
              toPx,
              Math.max(2.5, snap.widthPct * pxPerPct * 0.72),
              snapColor,
              frag.placed ? snap.opacity * 0.35 : Math.max(0.45, snap.opacity * 0.75),
              snap.role === 'decoy'
            );
          }
          ctx.restore();

          // Rectangular parchment frame & stamp
          ctx.save();
          ctx.strokeStyle = frag.placed
            ? 'rgba(139, 29, 29, 0.85)'
            : isDraggingThis
            ? '#d97706'
            : 'rgba(92, 62, 35, 0.92)';
          ctx.lineWidth = frag.placed ? 1.8 : 2.0;
          if (!frag.placed) ctx.setLineDash([5, 3]);
          ctx.strokeRect(x, y, w, h);

          // Crisp corner ticks
          ctx.setLineDash([]);
          ctx.font = 'bold 10px serif';
          ctx.textAlign = 'center';
          const tag = frag.placed ? `✓ ${frag.label}` : `Kéo ghép: ${frag.label}`;
          ctx.strokeStyle = '#fcf4e4';
          ctx.lineWidth = 3;
          ctx.strokeText(tag, cx, y - 5);
          ctx.fillStyle = frag.placed ? '#15803d' : '#8b1d1d';
          ctx.fillText(tag, cx, y - 5);
          ctx.restore();
        }

        // 3. Ming ink streams (VISIBLE ONLY inside player vision OR PLACED rectangular MapIntelFragments)
        const placedRects = fragmentRects.filter(r => r.frag.placed);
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
            const headWidthPx = Math.max(3, m.widthPct * pxPerPct);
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
              ctx.lineWidth = 2;
              ctx.font = 'bold 10px serif';
              ctx.textAlign = 'center';
              const displayTroops = Math.ceil(ms.troops);
              const label = ms.role === 'supply' ? `Lương (${displayTroops})` : `${displayTroops}`;
              ctx.strokeText(label, hp.x, hp.y - headWidthPx * 0.65 - 4);
              ctx.fillText(label, hp.x, hp.y - headWidthPx * 0.65 - 4);
            }
          }
          ctx.restore();
        }

        // 4. Player ink streams & planned waypoints
        const drawPlayerStream = (s: InkStream) => {
          const m = computeStreamVisualMetrics(s);
          const headWidthPx = Math.max(3.5, m.widthPct * pxPerPct);
          const alpha = m.isStealthedAmbush ? 0.52 : 0.38 + m.density * 0.6;

          // Planned route + continuation handle dot
          if (s.waypoints.length > 0 && s.trail.length > 0) {
            const head = s.trail[s.trail.length - 1];
            const routePx = [head, ...s.waypoints].map(toPx);
            ctx.save();
            ctx.strokeStyle =
              s.id === selectedId ? 'rgba(20, 27, 45, 0.78)' : 'rgba(20, 27, 45, 0.42)';
            ctx.lineWidth = s.id === selectedId ? 2.2 : 1.6;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.moveTo(routePx[0].x, routePx[0].y);
            for (let i = 1; i < routePx.length; i++) ctx.lineTo(routePx[i].x, routePx[i].y);
            ctx.stroke();

            if (s.id === selectedId) {
              const endPt = routePx[routePx.length - 1];
              ctx.setLineDash([]);
              ctx.fillStyle = '#fef08a';
              ctx.strokeStyle = '#141b2d';
              ctx.lineWidth = 2;
              ctx.beginPath();
              ctx.arc(endPt.x, endPt.y, 4.5, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            ctx.restore();
          }

          drawInkRibbon(ctx, s.trail, toPx, headWidthPx, '20, 27, 45', alpha, false);

          const head = s.trail[s.trail.length - 1];
          if (head) {
            const hp = toPx(head);
            if (s.id === selectedId) {
              ctx.save();
              ctx.strokeStyle = '#d97706';
              ctx.lineWidth = 2.2;
              ctx.beginPath();
              ctx.arc(hp.x, hp.y, headWidthPx * 0.78 + 4, 0, Math.PI * 2);
              ctx.stroke();
              ctx.restore();
            }

            ctx.save();
            ctx.font = 'bold 10px serif';
            ctx.textAlign = 'center';
            const badge = m.isStealthedAmbush ? ` [ẨN PHỤC]` : '';
            const label = `${Math.ceil(s.troops)}${badge}`;
            ctx.strokeStyle = '#fcf4e4';
            ctx.lineWidth = 3;
            ctx.strokeText(label, hp.x, hp.y - headWidthPx * 0.65 - 4);
            ctx.fillStyle = '#141b2d';
            ctx.fillText(label, hp.x, hp.y - headWidthPx * 0.65 - 4);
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

        // 6. Player Sketch Strokes (enemy prediction + thin yellow supply line)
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

        // Active draft stroke preview
        if (draftPointsRef.current.length >= 2) {
          const pxPts = draftPointsRef.current.map(toPx);
          const t = activeToolRef.current;
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          if (t === 'sketch_supply') {
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 2;
          } else if (t === 'sketch_enemy') {
            ctx.strokeStyle = '#7f1d1d';
            ctx.lineWidth = 2.5;
            ctx.setLineDash([7, 5]);
          } else if (t === 'split_flow') {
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

  // Pointer & click interaction on map container (dragging unplaced fragments works in ANY tool + right-click pan always works!)
  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();
    map.dragging.enable();

    const findNearestPlayerStream = (clickPx: L.Point, maxPx = 30) => {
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

    const findUnplacedFragmentAtPct = (pt: InkPoint): MapIntelFragment | null => {
      const frags = useGameStore.getState().mapFragments;
      for (let i = frags.length - 1; i >= 0; i--) {
        const f = frags[i];
        if (f.placed) continue;
        const halfW = (f.widthPct || 2.4) * 0.5;
        const halfH = (f.heightPct || 1.8) * 0.5;
        if (
          Math.abs(pt.x - f.center.x) <= halfW &&
          Math.abs(pt.y - f.center.y) <= halfH
        ) {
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

      // Priority 1: Dragging an unplaced rectangular jigsaw fragment works in ALL tools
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

      if (activeToolRef.current === 'select') return;

      isDrawingRef.current = true;
      shiftPressedOnStart = e.shiftKey;
      const rect = container.getBoundingClientRect();
      startScreenPx = { x: e.clientX - rect.left, y: e.clientY - rect.top };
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
          const hitFrag = findUnplacedFragmentAtPct(eventToPercent(e));
          container.style.cursor = hitFrag ? 'grab' : '';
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
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.15) {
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
      draftPointsRef.current = [];
      startScreenPx = null;
      lastScreenPx = null;

      const state = useGameStore.getState();
      const tool = activeToolRef.current;

      // Tap / accidental click without dragging (< 16px): allow selecting a stream directly, NEVER erase routes!
      if (dragPx < 16 || pts.length < 2) {
        if (originPx && (tool === 'draw_flow' || tool === 'split_flow')) {
          const clickedStreamId = findNearestPlayerStream(L.point(originPx.x, originPx.y), 30);
          if (clickedStreamId) {
            state.selectInkStream(clickedStreamId);
          }
        }
        return;
      }

      if (tool === 'sketch_enemy') {
        state.addSketchStroke({
          kind: 'enemy',
          points: pts,
          color: 'rgba(127, 29, 29, 0.85)',
          width: 2.5,
        });
      } else if (tool === 'sketch_supply') {
        state.addSketchStroke({
          kind: 'supply',
          points: pts,
          color: '#eab308',
          width: 2,
        });
      } else if (tool === 'draw_flow' || tool === 'split_flow') {
        const startPt = originPx
          ? L.point(originPx.x, originPx.y)
          : map.latLngToContainerPoint(percentToLatLng(pts[0].x, pts[0].y));
        const selectedStream = state.inkStreams.find(
          s => s.id === state.selectedInkStreamId && s.faction === 'lam_son' && s.troops > 0
        );

        // 1. Continue from endpoint of selected stream's planned route
        if (tool === 'draw_flow' && !useShift && selectedStream && selectedStream.waypoints.length > 0) {
          const lastWp = selectedStream.waypoints[selectedStream.waypoints.length - 1];
          const endPx = map.latLngToContainerPoint(percentToLatLng(lastWp.x, lastWp.y));
          if (Math.hypot(endPx.x - startPt.x, endPx.y - startPt.y) <= 32) {
            state.appendInkStreamWaypoints(selectedStream.id, pts.slice(1));
            return;
          }
        }

        // 2. Start from any Lam Son stream head (switches selection & draws or Shift-splits)
        const streamAtStart = findNearestPlayerStream(startPt, 32);
        let targetId = streamAtStart || state.selectedInkStreamId;
        if (streamAtStart) {
          state.selectInkStream(streamAtStart);
        } else if (
          !targetId ||
          !state.inkStreams.some(s => s.id === targetId && s.faction === 'lam_son' && s.troops > 0)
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
          if (tool === 'split_flow' || useShift) {
            state.splitPlayerInkStream(targetId, 0.4, pts.slice(1));
            if (tool === 'split_flow') onToolUsed?.();
          } else {
            state.setInkStreamWaypoints(targetId, pts.slice(1));
          }
        }
      }
    };

    const onMapClick = (e: L.LeafletMouseEvent) => {
      if (activeToolRef.current !== 'select') return;
      const clickPx = map.latLngToContainerPoint(e.latlng);
      const bestId = findNearestPlayerStream(clickPx, 30);
      if (bestId) {
        useGameStore.getState().selectInkStream(bestId);
      }
    };

    const onPointerCancel = () => finishStroke();

    map.on('click', onMapClick);
    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', finishStroke);
    container.addEventListener('pointercancel', onPointerCancel);

    return () => {
      map.off('click', onMapClick);
      container.style.cursor = prevCursor;
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', finishStroke);
      container.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [map, activeTool, onToolUsed]);

  return null;
};
