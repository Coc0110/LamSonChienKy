import React, { useEffect, useRef, useCallback } from 'react';
import L from 'leaflet';
import { useGameStore } from '../../../store/gameStore';
import { percentToLatLng, latLngToPercent } from '../../../utils/mapGeo';
import { computeStreamVisualMetrics } from '../../../utils/inkFlowEngine';
import type {
  InkCombatFeedbackKind,
  InkPoint,
  InkStream,
  MapIntelFragment,
  SketchTool,
} from '../../../types/inkWar';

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

function getTornPaperPoints(
  frag: MapIntelFragment,
  toPx: (pt: InkPoint) => L.Point,
  pxPerPct: number
): Array<{ x: number; y: number }> {
  const centerPx = toPx(frag.center);
  const rPx = frag.radiusPct * pxPerPct;
  const steps = 22;
  const pts: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const jitter = 0.86 + 0.24 * Math.abs(Math.sin(frag.seed * 0.37 + i * 2.13));
    pts.push({
      x: centerPx.x + Math.cos(angle) * rPx * jitter,
      y: centerPx.y + Math.sin(angle) * rPx * jitter,
    });
  }
  return pts;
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
  const pxPts = points.map(toPx);

  if (pxPts.length === 1) {
    ctx.save();
    ctx.fillStyle = `rgba(${colorRgb}, ${alpha})`;
    ctx.beginPath();
    ctx.arc(pxPts[0].x, pxPts[0].y, Math.max(4, headWidthPx * 0.55), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft outer bleed
  ctx.strokeStyle = `rgba(${colorRgb}, ${alpha * 0.22})`;
  ctx.lineWidth = headWidthPx * 1.25;
  ctx.beginPath();
  ctx.moveTo(pxPts[0].x, pxPts[0].y);
  for (let i = 1; i < pxPts.length; i++) {
    ctx.lineTo(pxPts[i].x, pxPts[i].y);
  }
  ctx.stroke();

  // Tapered segments from tail -> head
  const n = pxPts.length;
  for (let i = 0; i < n - 1; i++) {
    const t = (i + 1) / (n - 1);
    const segW = Math.max(2, headWidthPx * (0.28 + 0.72 * t));
    const segAlpha = alpha * (isDecoy ? 0.55 : 0.45 + 0.55 * t);
    ctx.strokeStyle = `rgba(${colorRgb}, ${segAlpha})`;
    ctx.lineWidth = segW;
    ctx.beginPath();
    ctx.moveTo(pxPts[i].x, pxPts[i].y);
    ctx.lineTo(pxPts[i + 1].x, pxPts[i + 1].y);
    ctx.stroke();
  }

  // Bold ink head
  const head = pxPts[n - 1];
  ctx.fillStyle = `rgba(${colorRgb}, ${Math.min(0.98, alpha + 0.12)})`;
  ctx.beginPath();
  ctx.arc(head.x, head.y, Math.max(4.5, headWidthPx * 0.56), 0, Math.PI * 2);
  ctx.fill();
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

        // 2. Torn-paper Intel Fragments (base paper tint + historical snapshots)
        const fragmentPolys = fragments.map(frag => ({
          frag,
          poly: getTornPaperPoints(frag, toPx, pxPerPct),
        }));

        for (const { frag, poly } of fragmentPolys) {
          if (poly.length < 3) continue;
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(poly[0].x, poly[0].y);
          for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 249, 232, 0.34)';
          ctx.fill();
          ctx.clip();

          // Historical snapshot trails inside the fragment
          for (const snap of frag.snapshotTrails) {
            const snapColor =
              snap.role === 'supply' ? '202, 138, 4' : '139, 29, 29';
            drawInkRibbon(
              ctx,
              snap.points,
              toPx,
              Math.max(4, snap.widthPct * pxPerPct * 0.72),
              snapColor,
              snap.opacity * 0.55,
              snap.role === 'decoy'
            );
          }
          ctx.restore();

          // Torn paper border & stamp
          ctx.save();
          ctx.beginPath();
          ctx.moveTo(poly[0].x, poly[0].y);
          for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
          ctx.closePath();
          ctx.strokeStyle = 'rgba(92, 62, 35, 0.85)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([6, 2]);
          ctx.stroke();

          const cp = toPx(frag.center);
          ctx.fillStyle = 'rgba(92, 32, 18, 0.88)';
          ctx.font = 'bold 10px serif';
          ctx.textAlign = 'center';
          ctx.fillText(frag.label, cp.x, cp.y - frag.radiusPct * pxPerPct - 4);
          ctx.restore();
        }

        // 3. Ming ink streams (VISIBLE ONLY inside player vision OR decoded MapIntelFragments)
        if (mingStreams.length > 0 && (playerStreams.length > 0 || fragmentPolys.length > 0)) {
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
          for (const { poly } of fragmentPolys) {
            if (poly.length < 3) continue;
            ctx.moveTo(poly[0].x, poly[0].y);
            for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
            ctx.closePath();
          }
          ctx.clip();

          for (const ms of mingStreams) {
            const m = computeStreamVisualMetrics(ms);
            const headWidthPx = Math.max(3, m.widthPct * pxPerPct * 0.85);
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
              ctx.font = 'bold 11px serif';
              ctx.textAlign = 'center';
              const displayTroops = Math.ceil(ms.troops);
              const label = ms.role === 'supply' ? `Lương (${displayTroops})` : `${displayTroops}`;
              ctx.strokeText(label, hp.x, hp.y - headWidthPx * 0.75 - 4);
              ctx.fillText(label, hp.x, hp.y - headWidthPx * 0.75 - 4);
            }
          }
          ctx.restore();
        }

        // 4. Player ink streams & planned waypoints
        const drawPlayerStream = (s: InkStream) => {
          const m = computeStreamVisualMetrics(s);
          const headWidthPx = Math.max(3.5, m.widthPct * pxPerPct * 0.85);
          const alpha = m.isStealthedAmbush ? 0.52 : 0.38 + m.density * 0.6;

          // Planned route
          if (s.waypoints.length > 0 && s.trail.length > 0) {
            const head = s.trail[s.trail.length - 1];
            const routePx = [head, ...s.waypoints].map(toPx);
            ctx.save();
            ctx.strokeStyle =
              s.id === selectedId ? 'rgba(20, 27, 45, 0.75)' : 'rgba(20, 27, 45, 0.42)';
            ctx.lineWidth = 2;
            ctx.setLineDash([7, 5]);
            ctx.beginPath();
            ctx.moveTo(routePx[0].x, routePx[0].y);
            for (let i = 1; i < routePx.length; i++) ctx.lineTo(routePx[i].x, routePx[i].y);
            ctx.stroke();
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
            ctx.font = 'bold 11px serif';
            ctx.textAlign = 'center';
            const badge = m.isStealthedAmbush ? ` [ẨN PHỤC]` : '';
            const label = `${Math.ceil(s.troops)}${badge}`;
            ctx.strokeStyle = '#fcf4e4';
            ctx.lineWidth = 3;
            ctx.strokeText(label, hp.x, hp.y - headWidthPx * 0.75 - 5);
            ctx.fillStyle = '#141b2d';
            ctx.fillText(label, hp.x, hp.y - headWidthPx * 0.75 - 5);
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

  // Pointer & click interaction on map container
  useEffect(() => {
    if (!map) return;
    const container = map.getContainer();

    if (activeTool === 'select') {
      map.dragging.enable();
      const onMapClick = (e: L.LeafletMouseEvent) => {
        const clickPx = map.latLngToContainerPoint(e.latlng);
        const state = useGameStore.getState();
        let bestId: string | null = null;
        let bestDist = 30;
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
        if (bestId) {
          state.selectInkStream(bestId);
        }
      };
      map.on('click', onMapClick);
      return () => {
        map.off('click', onMapClick);
      };
    }

    // Drawing mode: disable Leaflet pan during strokes
    map.dragging.disable();
    const prevCursor = container.style.cursor;
    container.style.cursor = 'crosshair';

    const eventToPercent = (e: PointerEvent): InkPoint => {
      const rect = container.getBoundingClientRect();
      const pt = L.point(e.clientX - rect.left, e.clientY - rect.top);
      const latlng = map.containerPointToLatLng(pt);
      return latLngToPercent(latlng);
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isDrawingRef.current = true;
      draftPointsRef.current = [eventToPercent(e)];
      container.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDrawingRef.current) return;
      const pt = eventToPercent(e);
      const pts = draftPointsRef.current;
      const last = pts[pts.length - 1];
      if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 0.15) {
        pts.push(pt);
      }
    };

    const finishStroke = () => {
      if (!isDrawingRef.current) return;
      isDrawingRef.current = false;
      const pts = draftPointsRef.current;
      draftPointsRef.current = [];
      if (pts.length < 2) return;

      const state = useGameStore.getState();
      const tool = activeToolRef.current;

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
        let targetId = state.selectedInkStreamId;
        if (!targetId || !state.inkStreams.some(s => s.id === targetId && s.faction === 'lam_son')) {
          // Auto-pick nearest player stream to stroke start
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
          if (tool === 'draw_flow') {
            state.setInkStreamWaypoints(targetId, pts.slice(1));
          } else {
            state.splitPlayerInkStream(targetId, 0.4, pts.slice(1));
            onToolUsed?.();
          }
        }
      }
    };

    container.addEventListener('pointerdown', onPointerDown);
    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerup', finishStroke);
    container.addEventListener('pointercancel', finishStroke);

    return () => {
      map.dragging.enable();
      container.style.cursor = prevCursor;
      container.removeEventListener('pointerdown', onPointerDown);
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerup', finishStroke);
      container.removeEventListener('pointercancel', finishStroke);
    };
  }, [map, activeTool, onToolUsed]);

  return null;
};
