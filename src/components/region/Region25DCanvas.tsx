import React, { useEffect, useRef } from 'react';
import type { BaseBuilding, RegionCombatUnit, RegionLayout } from '../../types/region';

export interface Region25DCanvasProps {
  layout: RegionLayout;
  isEnemy?: boolean;
  selectedBuildingId?: string | null;
  showBuildGrid?: boolean;
  onHoverCell?: (cell: { col: number; row: number } | null) => void;
  onClickCell?: (
    col: number,
    row: number,
    building: BaseBuilding | null,
    unit: RegionCombatUnit | null
  ) => void;
  onZoomOutThreshold?: () => void;
}

const TILE_W = 88;
const TILE_H = 44;
const HALF_W = TILE_W / 2;
const HALF_H = TILE_H / 2;

const MIN_ZOOM = 0.52;
const MAX_ZOOM = 2.05;

interface WorldPoint {
  x: number;
  y: number;
}

interface TerrainProp {
  kind: 'bamboo' | 'tree' | 'rock' | 'grass' | 'wall_ruin';
  col: number;
  row: number;
  scale: number;
  flip: boolean;
  angle: number;
  variant: number;
}

interface MistBand {
  x: number;
  y: number;
  rx: number;
  ry: number;
  alpha: number;
  speed: number;
}

interface FallingLeaf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  size: number;
  alpha: number;
}

function isoToWorld(col: number, row: number): WorldPoint {
  return {
    x: (col - row) * HALF_W,
    y: (col + row) * HALF_H,
  };
}

function worldToIso(wx: number, wy: number): { col: number; row: number } {
  const a = wx / HALF_W;
  const b = wy / HALF_H;
  return {
    col: (a + b) * 0.5,
    row: (b - a) * 0.5,
  };
}

function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 1337;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function buildPaperGrainCanvas(): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = 180;
  tile.height = 180;
  const ctx = tile.getContext('2d');
  if (!ctx) return tile;

  const rng = createRng(40219);
  for (let i = 0; i < 420; i++) {
    const x = rng() * 180;
    const y = rng() * 180;
    const r = 0.6 + rng() * 1.4;
    const warm = rng() > 0.45;
    ctx.fillStyle = warm ? 'rgba(118, 94, 58, 0.035)' : 'rgba(255, 250, 236, 0.05)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 45; i++) {
    const x = rng() * 180;
    const y = rng() * 180;
    const len = 6 + rng() * 16;
    const ang = rng() * Math.PI;
    ctx.strokeStyle = 'rgba(112, 92, 62, 0.03)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  return tile;
}

function generateTerrainProps(
  gridSize: number,
  seed: number,
  mainHall: BaseBuilding | null
): TerrainProp[] {
  const rng = createRng(seed + 911);
  const props: TerrainProp[] = [];

  const isNearMainHall = (c: number, r: number, pad = 2.4) => {
    if (!mainHall) return false;
    return (
      c >= mainHall.col - pad &&
      c <= mainHall.col + mainHall.spanCols + pad &&
      r >= mainHall.row - pad &&
      r <= mainHall.row + mainHall.spanRows + pad
    );
  };

  // Ruined low courtyard perimeter wall hints along flanks (like classic ink-wash sect layouts)
  if (mainHall) {
    const wallCandidates: Array<{ col: number; row: number; angle: number }> = [
      { col: mainHall.col - 3.6, row: mainHall.row - 1.5, angle: 0 },
      { col: mainHall.col - 3.6, row: mainHall.row + 2.8, angle: 0 },
      { col: mainHall.col + 0.5, row: mainHall.row - 3.5, angle: 1 },
      { col: mainHall.col + 4.8, row: mainHall.row - 3.5, angle: 1 },
      { col: mainHall.col + mainHall.spanCols + 3.2, row: mainHall.row + 0.8, angle: 0 },
      { col: mainHall.col + mainHall.spanCols + 3.2, row: mainHall.row + 4.4, angle: 0 },
    ];
    wallCandidates.forEach((wc, idx) => {
      if (wc.col >= 1 && wc.row >= 1 && wc.col < gridSize - 1 && wc.row < gridSize - 1) {
        props.push({
          kind: 'wall_ruin',
          col: wc.col,
          row: wc.row,
          scale: 0.92 + (idx % 2) * 0.14,
          flip: idx % 2 === 1,
          angle: wc.angle,
          variant: idx,
        });
      }
    });
  }

  // Trees, bamboo groves, mossy rocks, and ink grass tufts
  const count = Math.min(115, Math.floor(gridSize * 3.5));
  for (let i = 0; i < count; i++) {
    const col = 1.5 + rng() * (gridSize - 3);
    const row = 1.5 + rng() * (gridSize - 3);
    if (isNearMainHall(col, row, 2.2)) continue;

    // Keep south-east approach footpath clear
    if (mainHall) {
      const entryCol = mainHall.col + mainHall.spanCols * 0.5;
      const entryRow = mainHall.row + mainHall.spanRows + 0.5;
      const onPath =
        row >= entryRow - 0.5 &&
        row <= gridSize - 1 &&
        Math.abs(col - (entryCol + (row - entryRow) * 0.25)) < 1.35;
      if (onPath) continue;
    }

    const roll = rng();
    const kind: TerrainProp['kind'] =
      roll < 0.2 ? 'bamboo' : roll < 0.36 ? 'tree' : roll < 0.54 ? 'rock' : 'grass';

    props.push({
      kind,
      col,
      row,
      scale: 0.75 + rng() * 0.55,
      flip: rng() > 0.5,
      angle: rng() * Math.PI * 2,
      variant: Math.floor(rng() * 4),
    });
  }

  props.sort((a, b) => a.col + a.row - (b.col + b.row));
  return props;
}

function drawIsoDiamond(
  ctx: CanvasRenderingContext2D,
  col: number,
  row: number,
  spanCols: number,
  spanRows: number
) {
  const top = isoToWorld(col, row);
  const right = isoToWorld(col + spanCols, row);
  const bottom = isoToWorld(col + spanCols, row + spanRows);
  const left = isoToWorld(col, row + spanRows);
  ctx.beginPath();
  ctx.moveTo(top.x, top.y);
  ctx.lineTo(right.x, right.y);
  ctx.lineTo(bottom.x, bottom.y);
  ctx.lineTo(left.x, left.y);
  ctx.closePath();
}

function drawTerrainProp(ctx: CanvasRenderingContext2D, prop: TerrainProp, timeSec: number) {
  const p = isoToWorld(prop.col, prop.row);
  ctx.save();
  ctx.translate(p.x, p.y);
  if (prop.flip) ctx.scale(-1, 1);
  ctx.scale(prop.scale, prop.scale);

  if (prop.kind === 'grass') {
    ctx.strokeStyle = 'rgba(78, 92, 62, 0.58)';
    ctx.lineWidth = 1.35;
    ctx.lineCap = 'round';
    const blades = 4 + (prop.variant % 3);
    for (let i = 0; i < blades; i++) {
      const ox = (i - blades * 0.5) * 3.4;
      const lean = (i - blades * 0.5) * 2.2 + Math.sin(timeSec * 1.4 + prop.col) * 1.1;
      const h = 7 + ((i * 7 + prop.variant) % 5);
      ctx.beginPath();
      ctx.moveTo(ox, 0);
      ctx.quadraticCurveTo(ox + lean * 0.4, -h * 0.6, ox + lean, -h);
      ctx.stroke();
    }
  } else if (prop.kind === 'rock') {
    // Ground wash
    ctx.fillStyle = 'rgba(72, 62, 46, 0.14)';
    ctx.beginPath();
    ctx.ellipse(2, 2, 16, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Ink stone body
    ctx.fillStyle = '#a89f8b';
    ctx.strokeStyle = '#332b22';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14, 1);
    ctx.lineTo(-10, -11);
    ctx.lineTo(1, -15);
    ctx.lineTo(13, -7);
    ctx.lineTo(14, 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Moss highlight
    ctx.fillStyle = 'rgba(110, 134, 88, 0.5)';
    ctx.beginPath();
    ctx.ellipse(-2, -10, 6, 3, -0.25, 0, Math.PI * 2);
    ctx.fill();
  } else if (prop.kind === 'wall_ruin') {
    const dirX = prop.angle === 0 ? 1 : -1;
    const dx = 30 * dirX;
    const dy = 15;
    // Shadow
    ctx.fillStyle = 'rgba(65, 52, 38, 0.16)';
    ctx.beginPath();
    ctx.moveTo(-dx, -dy + 3);
    ctx.lineTo(dx, dy + 4);
    ctx.lineTo(dx + 6, dy + 8);
    ctx.lineTo(-dx + 6, -dy + 7);
    ctx.closePath();
    ctx.fill();

    // Broken wall face
    ctx.fillStyle = '#c8bca3';
    ctx.strokeStyle = '#342b22';
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(-dx, -dy);
    ctx.lineTo(-dx, -dy - 14);
    ctx.lineTo(-dx * 0.35, -dy * 0.35 - 19);
    ctx.lineTo(0, -11);
    ctx.lineTo(dx * 0.45, dy * 0.45 - 16);
    ctx.lineTo(dx, dy - 9);
    ctx.lineTo(dx, dy);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Brick cracks
    ctx.strokeStyle = 'rgba(52, 43, 34, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-dx * 0.5, -dy * 0.5 - 7);
    ctx.lineTo(dx * 0.4, dy * 0.4 - 6);
    ctx.stroke();
  } else if (prop.kind === 'bamboo') {
    const sway = Math.sin(timeSec * 1.2 + prop.col * 0.7) * 2.2;
    ctx.fillStyle = 'rgba(72, 64, 48, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 1, 15, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    const stalks = [-7, 0, 7];
    stalks.forEach((sx, idx) => {
      const h = 42 + idx * 8;
      ctx.strokeStyle = '#4e6341';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.quadraticCurveTo(sx + sway * 0.4, -h * 0.5, sx + sway, -h);
      ctx.stroke();

      // Bamboo leaf clusters
      ctx.fillStyle = 'rgba(92, 124, 74, 0.78)';
      for (let l = 0; l < 3; l++) {
        const ly = -h * (0.62 + l * 0.16);
        const lx = sx + sway * (0.6 + l * 0.15);
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate((l % 2 === 0 ? 1 : -1) * 0.45);
        ctx.beginPath();
        ctx.ellipse(6, 0, 7, 2.1, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    });
  } else if (prop.kind === 'tree') {
    const sway = Math.sin(timeSec * 0.9 + prop.row) * 1.4;
    ctx.fillStyle = 'rgba(72, 60, 44, 0.16)';
    ctx.beginPath();
    ctx.ellipse(2, 2, 22, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Gnarled trunk
    ctx.strokeStyle = '#3b2d22';
    ctx.lineWidth = 4.2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-5, -18, 2 + sway * 0.3, -38);
    ctx.stroke();

    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-1, -24);
    ctx.lineTo(-14, -36);
    ctx.moveTo(1, -28);
    ctx.lineTo(15, -40);
    ctx.stroke();

    // Soft ink-wash canopy puffs
    const puffs = [
      { x: -12 + sway, y: -42, r: 14, c: 'rgba(104, 128, 86, 0.78)' },
      { x: 11 + sway, y: -44, r: 13, c: 'rgba(94, 118, 78, 0.78)' },
      { x: sway, y: -52, r: 16, c: 'rgba(116, 140, 96, 0.84)' },
    ];
    puffs.forEach((pf) => {
      ctx.fillStyle = pf.c;
      ctx.strokeStyle = 'rgba(46, 54, 38, 0.65)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(pf.x, pf.y, pf.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }

  ctx.restore();
}

function drawInkBannerLabel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string
) {
  ctx.save();
  ctx.font = 'bold 14px "Noto Serif", "Times New Roman", Georgia, serif';
  const metrics = ctx.measureText(text);
  const padX = 24;
  const w = Math.max(120, metrics.width + padX * 2);
  const h = 28;
  const left = cx - w / 2;
  const top = cy - h / 2;

  // Tapered dark ink wash ribbon (matching reference nameplate style)
  const grad = ctx.createLinearGradient(left, cy, left + w, cy);
  grad.addColorStop(0, 'rgba(26, 20, 14, 0)');
  grad.addColorStop(0.18, 'rgba(28, 21, 15, 0.84)');
  grad.addColorStop(0.5, 'rgba(20, 15, 10, 0.92)');
  grad.addColorStop(0.82, 'rgba(28, 21, 15, 0.84)');
  grad.addColorStop(1, 'rgba(26, 20, 14, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 6);
  ctx.fill();

  // Subtle gold hairline top & bottom
  const lineGrad = ctx.createLinearGradient(left, cy, left + w, cy);
  lineGrad.addColorStop(0, 'rgba(218, 178, 96, 0)');
  lineGrad.addColorStop(0.25, 'rgba(218, 178, 96, 0.55)');
  lineGrad.addColorStop(0.75, 'rgba(218, 178, 96, 0.55)');
  lineGrad.addColorStop(1, 'rgba(218, 178, 96, 0)');
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left + 10, top + 2);
  ctx.lineTo(left + w - 10, top + 2);
  ctx.moveTo(left + 10, top + h - 2);
  ctx.lineTo(left + w - 10, top + h - 2);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
  ctx.fillText(text, cx + 1, cy + 1.5);
  ctx.fillStyle = '#f8e6b8';
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function drawActionBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  label: string,
  timeSec: number
) {
  const bob = Math.sin(timeSec * 3.1) * 4;
  const y = cy + bob;

  ctx.save();
  // Pointer stem
  ctx.fillStyle = '#2d2116';
  ctx.beginPath();
  ctx.moveTo(cx - 5, y + 17);
  ctx.lineTo(cx + 5, y + 17);
  ctx.lineTo(cx, y + 25);
  ctx.closePath();
  ctx.fill();

  // Outer circle medallion
  ctx.fillStyle = '#f4ebd4';
  ctx.strokeStyle = '#332316';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(cx, y, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#b47d2a';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(cx, y, 16.5, 0, Math.PI * 2);
  ctx.stroke();

  // Hammer / mallet ink glyph inside medallion
  ctx.strokeStyle = '#6d3c16';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 6, y + 6);
  ctx.lineTo(cx + 4, y - 4);
  ctx.stroke();

  ctx.fillStyle = '#8d2a1d';
  ctx.strokeStyle = '#2e1d10';
  ctx.lineWidth = 1.4;
  ctx.save();
  ctx.translate(cx + 4, y - 4);
  ctx.rotate(-Math.PI / 4);
  ctx.beginPath();
  ctx.roundRect(-7, -4, 14, 7.5, 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Tiny caption pill below medallion
  ctx.font = 'bold 10.5px system-ui, -apple-system, sans-serif';
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(138, 43, 27, 0.94)';
  ctx.strokeStyle = '#f6dfaa';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(cx - tw / 2 - 8, y + 26, tw + 16, 17, 8);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff5dc';
  ctx.fillText(label, cx, y + 35);
  ctx.restore();
}

export const Region25DCanvas: React.FC<Region25DCanvasProps> = ({
  layout,
  isEnemy = false,
  selectedBuildingId = null,
  showBuildGrid = false,
  onHoverCell,
  onClickCell,
  onZoomOutThreshold,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const layoutRef = useRef(layout);
  const isEnemyRef = useRef(isEnemy);
  const selectedBuildingIdRef = useRef(selectedBuildingId);
  const showBuildGridRef = useRef(showBuildGrid);
  const onHoverCellRef = useRef(onHoverCell);
  const onClickCellRef = useRef(onClickCell);
  const onZoomOutRef = useRef(onZoomOutThreshold);

  useEffect(() => {
    layoutRef.current = layout;
    isEnemyRef.current = isEnemy;
    selectedBuildingIdRef.current = selectedBuildingId;
    showBuildGridRef.current = showBuildGrid;
    onHoverCellRef.current = onHoverCell;
    onClickCellRef.current = onClickCell;
    onZoomOutRef.current = onZoomOutThreshold;
  });

  const cameraRef = useRef({
    x: 0,
    y: 0,
    zoom: 0.94,
    initializedForCity: '',
  });

  const hoverHallRef = useRef(false);
  const lastHoveredCellRef = useRef<{ col: number; row: number } | null>(null);
  const hitBoxRef = useRef<{ left: number; top: number; right: number; bottom: number } | null>(null);

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    movedDist: 0,
  });

  const zoomOutTicksRef = useRef(0);

  // Center camera on Main Hall when opening a city layout
  useEffect(() => {
    const cam = cameraRef.current;
    if (cam.initializedForCity === layout.cityId) return;
    const mainHall =
      layout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed') || null;
    const centerCol = mainHall ? mainHall.col + mainHall.spanCols * 0.5 : layout.gridSize * 0.5;
    const centerRow = mainHall ? mainHall.row + mainHall.spanRows * 0.5 : layout.gridSize * 0.5;
    const wp = isoToWorld(centerCol, centerRow);
    cam.x = wp.x;
    cam.y = wp.y - 52;
    cam.zoom = 0.94;
    cam.initializedForCity = layout.cityId;
  }, [layout.cityId, layout.buildings, layout.gridSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const paperTile = buildPaperGrainCanvas();
    const paperPattern = ctx.createPattern(paperTile, 'repeat');

    const ruinedImg = new Image();
    ruinedImg.src = '/sprites/25d/main_hall_ruined.png';

    const activeImg = new Image();
    activeImg.src = '/sprites/25d/main_hall_lv1.png';

    const mainHallForProps =
      layoutRef.current.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed') ||
      null;
    const props = generateTerrainProps(
      layoutRef.current.gridSize,
      layoutRef.current.terrainSeed,
      mainHallForProps
    );

    const rng = createRng(layoutRef.current.terrainSeed + 77);
    const mistBands: MistBand[] = [
      { x: -580, y: -260, rx: 280, ry: 85, alpha: 0.24, speed: 12 },
      { x: 340, y: -180, rx: 320, ry: 95, alpha: 0.2, speed: 9 },
      { x: -160, y: 290, rx: 340, ry: 90, alpha: 0.18, speed: 14 },
    ];
    const leaves: FallingLeaf[] = Array.from({ length: 8 }, () => ({
      x: (rng() - 0.5) * 900,
      y: (rng() - 0.5) * 560,
      vx: 10 + rng() * 14,
      vy: 14 + rng() * 12,
      rot: rng() * Math.PI * 2,
      vRot: (rng() - 0.5) * 2.2,
      size: 3.5 + rng() * 2.5,
      alpha: 0.45 + rng() * 0.3,
    }));

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      return { w, h, dpr };
    };

    let rafId = 0;
    let lastTs = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const timeSec = now / 1000;

      const { w, h, dpr } = syncSize();
      const cam = cameraRef.current;
      const curLayout = layoutRef.current;
      const mainHall =
        curLayout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed') || null;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // 1. Warm antique parchment sky/ground backdrop
      const bgGrad = ctx.createRadialGradient(
        w * 0.5,
        h * 0.46,
        60,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.78
      );
      bgGrad.addColorStop(0, isEnemyRef.current ? '#ebe2d4' : '#f1e8d3');
      bgGrad.addColorStop(0.65, isEnemyRef.current ? '#dfd1bd' : '#e6d8bd');
      bgGrad.addColorStop(1, isEnemyRef.current ? '#cfc0a8' : '#d8c7a6');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      if (paperPattern) {
        ctx.fillStyle = paperPattern;
        ctx.fillRect(0, 0, w, h);
      }

      // World camera transform
      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // 2. Soft ink-wash terrain plateau & mossy hill patches
      const gSize = curLayout.gridSize || 32;
      drawIsoDiamond(ctx, 0, 0, gSize, gSize);
      ctx.fillStyle = 'rgba(235, 224, 198, 0.45)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(92, 74, 48, 0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Mossy meadow watercolor washes around the compound
      const meadowPatches = [
        { col: 8, row: 11, rx: 190, ry: 88, rot: -0.22 },
        { col: 21, row: 10, rx: 165, ry: 78, rot: 0.18 },
        { col: 10, row: 22, rx: 210, ry: 95, rot: 0.12 },
        { col: 22, row: 21, rx: 185, ry: 85, rot: -0.15 },
      ];
      meadowPatches.forEach((mp) => {
        const pt = isoToWorld(mp.col, mp.row);
        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.rotate(mp.rot);
        ctx.fillStyle = 'rgba(116, 138, 96, 0.17)';
        ctx.beginPath();
        ctx.ellipse(0, 0, mp.rx, mp.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      // Winding ink footpath from Main Hall courtyard entrance
      if (mainHall) {
        const startPt = isoToWorld(
          mainHall.col + mainHall.spanCols * 0.5,
          mainHall.row + mainHall.spanRows + 0.1
        );
        const midPt = isoToWorld(
          mainHall.col + mainHall.spanCols * 0.55,
          mainHall.row + mainHall.spanRows + 4.8
        );
        const endPt = isoToWorld(
          mainHall.col + mainHall.spanCols * 0.9,
          Math.min(gSize - 1, mainHall.row + mainHall.spanRows + 10.5)
        );
        ctx.save();
        ctx.strokeStyle = 'rgba(176, 148, 108, 0.42)';
        ctx.lineWidth = 34;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(startPt.x, startPt.y);
        ctx.quadraticCurveTo(midPt.x - 24, midPt.y, endPt.x, endPt.y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(98, 78, 52, 0.25)';
        ctx.lineWidth = 1.4;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.moveTo(startPt.x, startPt.y);
        ctx.quadraticCurveTo(midPt.x - 24, midPt.y, endPt.x, endPt.y);
        ctx.stroke();
        ctx.restore();
      }

      // 3. Optional isometric build grid
      if (showBuildGridRef.current) {
        ctx.save();
        ctx.strokeStyle = 'rgba(72, 56, 36, 0.16)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= gSize; i++) {
          const p1 = isoToWorld(i, 0);
          const p2 = isoToWorld(i, gSize);
          ctx.beginPath();
          ctx.moveTo(p1.x, p1.y);
          ctx.lineTo(p2.x, p2.y);
          ctx.stroke();

          const q1 = isoToWorld(0, i);
          const q2 = isoToWorld(gSize, i);
          ctx.beginPath();
          ctx.moveTo(q1.x, q1.y);
          ctx.lineTo(q2.x, q2.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 4. Depth-sorted terrain props & Main Hall (only building rendered in prototype)
      const hallDepth = mainHall ? mainHall.col + mainHall.row + (mainHall.spanCols + mainHall.spanRows) * 0.5 : 9999;
      let hallDrawn = false;

      const drawMainHallEntity = () => {
        if (!mainHall) return;
        const isSelected = selectedBuildingIdRef.current === mainHall.id;
        const isHovered = hoverHallRef.current;

        // Footprint diamond
        drawIsoDiamond(ctx, mainHall.col, mainHall.row, mainHall.spanCols, mainHall.spanRows);
        if (isSelected || isHovered) {
          ctx.fillStyle = isSelected
            ? 'rgba(214, 165, 58, 0.22)'
            : 'rgba(214, 165, 58, 0.12)';
          ctx.fill();
          ctx.strokeStyle = isSelected ? 'rgba(182, 122, 22, 0.92)' : 'rgba(196, 146, 48, 0.7)';
          ctx.lineWidth = isSelected ? 2.8 : 2;
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgba(84, 68, 44, 0.18)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        }

        const centerPt = isoToWorld(
          mainHall.col + mainHall.spanCols * 0.5,
          mainHall.row + mainHall.spanRows * 0.5
        );
        const bottomPt = isoToWorld(
          mainHall.col + mainHall.spanCols,
          mainHall.row + mainHall.spanRows
        );

        // Soft ink ground shadow under building
        ctx.fillStyle = 'rgba(42, 33, 22, 0.18)';
        ctx.beginPath();
        ctx.ellipse(centerPt.x, centerPt.y + 8, mainHall.spanCols * 44, mainHall.spanRows * 21, 0, 0, Math.PI * 2);
        ctx.fill();

        const useRuined = mainHall.level <= 0 || mainHall.hp < mainHall.maxHp * 0.65;
        const sprite = useRuined ? ruinedImg : activeImg;

        const targetW = mainHall.spanCols * TILE_W * 1.12;
        let boxTop = centerPt.y - 260;
        let boxBottom = bottomPt.y + 10;

        if (sprite.complete && sprite.naturalWidth > 0) {
          const targetH = targetW * (sprite.naturalHeight / sprite.naturalWidth);
          const drawX = centerPt.x - targetW * 0.5;
          const drawY = bottomPt.y + 12 - targetH;
          boxTop = drawY;
          boxBottom = drawY + targetH;
          ctx.drawImage(sprite, drawX, drawY, targetW, targetH);

          // Store world hit rectangle for easy roof/sprite click selection
          hitBoxRef.current = {
            left: drawX + targetW * 0.08,
            top: drawY + targetH * 0.06,
            right: drawX + targetW * 0.92,
            bottom: drawY + targetH * 0.96,
          };
        } else {
          hitBoxRef.current = {
            left: centerPt.x - targetW * 0.45,
            top: centerPt.y - 140,
            right: centerPt.x + targetW * 0.45,
            bottom: bottomPt.y,
          };
        }

        // Ink nameplate banner beside roof (matching reference screenshot placement)
        const hallTitle =
          mainHall.level <= 0
            ? 'Tư Dinh Lê Lợi · Cấp 0'
            : `Nhà Chính Lam Sơn · Cấp ${mainHall.level}`;
        drawInkBannerLabel(ctx, centerPt.x + targetW * 0.24, boxTop + (boxBottom - boxTop) * 0.3, hallTitle);

        // Floating circular status badge when Lv.0 needs repair/upgrade
        if (mainHall.level <= 0) {
          drawActionBadge(ctx, centerPt.x - targetW * 0.02, boxTop + 14, 'Tu sửa', timeSec);
        }

        // Thin HP bar when damaged
        if (mainHall.hp < mainHall.maxHp) {
          const hpPct = Math.max(0, Math.min(1, mainHall.hp / Math.max(1, mainHall.maxHp)));
          const barW = 110;
          const bx = centerPt.x - barW * 0.5;
          const by = boxTop + 8;
          ctx.fillStyle = 'rgba(24, 18, 12, 0.78)';
          ctx.fillRect(bx - 1, by - 1, barW + 2, 7);
          ctx.fillStyle = hpPct > 0.5 ? '#7ea352' : '#c04434';
          ctx.fillRect(bx, by, barW * hpPct, 5);
        }
      };

      for (let i = 0; i < props.length; i++) {
        const prop = props[i];
        const propDepth = prop.col + prop.row;
        if (!hallDrawn && propDepth >= hallDepth) {
          drawMainHallEntity();
          hallDrawn = true;
        }
        drawTerrainProp(ctx, prop, timeSec);
      }
      if (!hallDrawn) {
        drawMainHallEntity();
      }

      // 5. Drifting ink mist & gently falling bamboo leaves
      const baseCenter = mainHall
        ? isoToWorld(mainHall.col + mainHall.spanCols * 0.5, mainHall.row + mainHall.spanRows * 0.5)
        : isoToWorld(gSize * 0.5, gSize * 0.5);

      mistBands.forEach((m) => {
        m.x += m.speed * dt;
        if (m.x > 750) m.x = -750;
        const mx = baseCenter.x + m.x;
        const my = baseCenter.y + m.y;
        const mg = ctx.createRadialGradient(mx, my, m.rx * 0.15, mx, my, m.rx);
        mg.addColorStop(0, `rgba(247, 240, 224, ${m.alpha})`);
        mg.addColorStop(1, 'rgba(247, 240, 224, 0)');
        ctx.save();
        ctx.translate(mx, my);
        ctx.scale(1, m.ry / m.rx);
        ctx.fillStyle = mg;
        ctx.beginPath();
        ctx.arc(0, 0, m.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      leaves.forEach((lf) => {
        lf.x += lf.vx * dt;
        lf.y += lf.vy * dt;
        lf.rot += lf.vRot * dt;
        if (lf.y > 320 || lf.x > 520) {
          lf.x = -460 + Math.random() * 560;
          lf.y = -320;
        }
        ctx.save();
        ctx.translate(baseCenter.x + lf.x, baseCenter.y + lf.y);
        ctx.rotate(lf.rot);
        ctx.fillStyle = `rgba(96, 120, 74, ${lf.alpha})`;
        ctx.beginPath();
        ctx.ellipse(0, 0, lf.size * 1.4, lf.size * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });

      ctx.restore();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [layout.cityId, layout.terrainSeed, layout.gridSize]);

  const screenToWorld = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { wx: 0, wy: 0 };
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = cameraRef.current;
    return {
      wx: (sx - rect.width * 0.5) / cam.zoom + cam.x,
      wy: (sy - rect.height * 0.5) / cam.zoom + cam.y,
    };
  };

  const resolveHitMainHall = (wx: number, wy: number): BaseBuilding | null => {
    const mainHall =
      layoutRef.current.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed') ||
      null;
    if (!mainHall) return null;

    const iso = worldToIso(wx, wy);
    const inDiamond =
      iso.col >= mainHall.col &&
      iso.col < mainHall.col + mainHall.spanCols &&
      iso.row >= mainHall.row &&
      iso.row < mainHall.row + mainHall.spanRows;
    if (inDiamond) return mainHall;

    const box = hitBoxRef.current;
    if (box && wx >= box.left && wx <= box.right && wy >= box.top && wy <= box.bottom) {
      return mainHall;
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      movedDist: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (drag.active && drag.pointerId === e.pointerId) {
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      drag.movedDist += Math.hypot(dx, dy);
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;

      if (drag.movedDist > 5) {
        const cam = cameraRef.current;
        cam.x -= dx / cam.zoom;
        cam.y -= dy / cam.zoom;
        return;
      }
    }

    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const hitHall = resolveHitMainHall(wx, wy);
    hoverHallRef.current = Boolean(hitHall);

    const iso = worldToIso(wx, wy);
    const gSize = layoutRef.current.gridSize || 32;
    const col = Math.floor(iso.col);
    const row = Math.floor(iso.row);
    const valid = col >= 0 && col < gSize && row >= 0 && row < gSize;

    const nextCell = hitHall
      ? { col: hitHall.col, row: hitHall.row }
      : valid
        ? { col, row }
        : null;

    const prevCell = lastHoveredCellRef.current;
    if (prevCell?.col !== nextCell?.col || prevCell?.row !== nextCell?.row) {
      lastHoveredCellRef.current = nextCell;
      onHoverCellRef.current?.(nextCell);
    }

    if (canvasRef.current) {
      canvasRef.current.style.cursor = drag.active && drag.movedDist > 5
        ? 'grabbing'
        : hitHall
          ? 'pointer'
          : 'grab';
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasClick = drag.movedDist <= 5;
    drag.active = false;
    drag.pointerId = -1;

    if (!wasClick) return;

    const { wx, wy } = screenToWorld(e.clientX, e.clientY);
    const hitHall = resolveHitMainHall(wx, wy);
    if (hitHall) {
      onClickCellRef.current?.(hitHall.col, hitHall.row, hitHall, null);
      return;
    }

    const iso = worldToIso(wx, wy);
    const gSize = layoutRef.current.gridSize || 32;
    const col = Math.max(0, Math.min(gSize - 1, Math.floor(iso.col)));
    const row = Math.max(0, Math.min(gSize - 1, Math.floor(iso.row)));
    onClickCellRef.current?.(col, row, null, null);
  };

  const handlePointerLeave = () => {
    hoverHallRef.current = false;
    if (lastHoveredCellRef.current !== null) {
      lastHoveredCellRef.current = null;
      onHoverCellRef.current?.(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const cam = cameraRef.current;
    const rect = canvas.getBoundingClientRect();
    const sx = e.clientX - rect.left;
    const sy = e.clientY - rect.top;

    const worldBeforeX = (sx - rect.width * 0.5) / cam.zoom + cam.x;
    const worldBeforeY = (sy - rect.height * 0.5) / cam.zoom + cam.y;

    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom * factor));

    if (e.deltaY > 0 && cam.zoom <= MIN_ZOOM + 0.01) {
      zoomOutTicksRef.current += 1;
      if (zoomOutTicksRef.current >= 2) {
        zoomOutTicksRef.current = 0;
        onZoomOutRef.current?.();
        return;
      }
    } else {
      zoomOutTicksRef.current = 0;
    }

    cam.zoom = nextZoom;
    cam.x = worldBeforeX - (sx - rect.width * 0.5) / nextZoom;
    cam.y = worldBeforeY - (sy - rect.height * 0.5) / nextZoom;
  };

  return (
    <canvas
      ref={canvasRef}
      data-testid="region-25d-canvas"
      className="block h-full w-full touch-none select-none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerLeave={handlePointerLeave}
      onWheel={handleWheel}
    />
  );
};
