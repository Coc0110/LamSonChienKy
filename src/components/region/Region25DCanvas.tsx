import React, { useEffect, useRef } from 'react';
import type { BaseBuilding, RegionCombatUnit, RegionLayout } from '../../types/region';
import {
  isTerrainColorMapReady,
  preloadTerrainColorMap,
  sampleTerrainColorMap,
} from '../../utils/terrainColorMap';

export interface Region25DCanvasProps {
  layout: RegionLayout;
  cityCoord?: { x: number; y: number };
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

/** Top-down 3/4 oblique cell dimensions (North up, East right — matches real map & Ta Lam Tong Su) */
const CELL_W = 58;
const CELL_H = 44;
const PAD_CELLS = 18;

/** Strategic map % span across the full 68x68 landscape window around cityCoord */
const SPAN_PCT_X = 7.4;
const SPAN_PCT_Y = 5.2;

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.05;

interface EnvProp {
  kind: 'mountain' | 'cliff' | 'forest' | 'bamboo';
  wx: number;
  wy: number;
  width: number;
  flip: boolean;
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

function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 1337;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function cellToPct(
  col: number,
  row: number,
  gridSize: number,
  cityCoord: { x: number; y: number }
): { pctX: number; pctY: number } {
  const totalCells = gridSize + PAD_CELLS * 2;
  const center = gridSize * 0.5;
  return {
    pctX: cityCoord.x + ((col - center) / totalCells) * SPAN_PCT_X,
    pctY: cityCoord.y + ((row - center) / totalCells) * SPAN_PCT_Y,
  };
}

function bakeTerrainGroundCanvas(
  gridSize: number,
  cityCoord: { x: number; y: number },
  mainHall: BaseBuilding | null,
  seed: number
): HTMLCanvasElement {
  const SW = 640;
  const SH = 485;
  const low = document.createElement('canvas');
  low.width = SW;
  low.height = SH;
  const lctx = low.getContext('2d');

  const minCol = -PAD_CELLS;
  const maxCol = gridSize + PAD_CELLS;
  const minRow = -PAD_CELLS;
  const maxRow = gridSize + PAD_CELLS;
  const spanCols = maxCol - minCol;
  const spanRows = maxRow - minRow;

  if (lctx && isTerrainColorMapReady()) {
    const imgData = lctx.createImageData(SW, SH);
    const data = imgData.data;
    const elevGrid = new Float32Array(SW * SH);
    const riverMask = new Uint8Array(SW * SH);
    const waterMask = new Uint8Array(SW * SH);

    for (let py = 0; py < SH; py++) {
      const row = minRow + (py / (SH - 1)) * spanRows;
      for (let px = 0; px < SW; px++) {
        const col = minCol + (px / (SW - 1)) * spanCols;
        const { pctX, pctY } = cellToPct(col, row, gridSize, cityCoord);
        const s = sampleTerrainColorMap(pctX, pctY);
        const idx = py * SW + px;
        if (!s) {
          elevGrid[idx] = 0.25;
          continue;
        }
        elevGrid[idx] = s.elevation;
        if (s.isRiver) riverMask[idx] = 1;
        else if (s.terrain === 'water') waterMask[idx] = 1;

        // Antique ink-wash watercolor ground palette
        let r = 236;
        let g = 225;
        let b = 198;
        if (s.isRiver) {
          r = 122;
          g = 172;
          b = 186;
        } else if (s.terrain === 'water') {
          r = 152;
          g = 174;
          b = 178;
        } else if (s.terrain === 'swamp') {
          r = 196;
          g = 201;
          b = 166;
        } else if (s.terrain === 'forest') {
          r = 204;
          g = 210;
          b = 172;
        } else if (s.terrain === 'mountain') {
          r = 210;
          g = 192;
          b = 158;
        } else if (s.terrain === 'cliff') {
          r = 192;
          g = 171;
          b = 138;
        }

        const p = idx * 4;
        data[p] = r;
        data[p + 1] = g;
        data[p + 2] = b;
        data[p + 3] = 255;
      }
    }

    // Compute smooth anti-aliased river & water masks (3x3x2 box blur) so close-up rivers have silky curves, zero stair-steps
    const riverSmooth = new Float32Array(SW * SH);
    const waterSmooth = new Float32Array(SW * SH);
    const tmpR = new Float32Array(SW * SH);
    const tmpW = new Float32Array(SW * SH);
    for (let i = 0; i < SW * SH; i++) {
      tmpR[i] = riverMask[i];
      tmpW[i] = waterMask[i];
    }
    for (let pass = 0; pass < 2; pass++) {
      const srcR = pass === 0 ? tmpR : riverSmooth;
      const dstR = pass === 0 ? riverSmooth : tmpR;
      const srcW = pass === 0 ? tmpW : waterSmooth;
      const dstW = pass === 0 ? waterSmooth : tmpW;
      for (let py = 2; py < SH - 2; py++) {
        for (let px = 2; px < SW - 2; px++) {
          let sr = 0;
          let sw = 0;
          for (let dy = -2; dy <= 2; dy++) {
            const rowOff = (py + dy) * SW + px;
            for (let dx = -2; dx <= 2; dx++) {
              sr += srcR[rowOff + dx];
              sw += srcW[rowOff + dx];
            }
          }
          dstR[py * SW + px] = sr / 25;
          dstW[py * SW + px] = sw / 25;
        }
      }
    }
    // After 2 passes, final result is in tmpR / tmpW
    const smoothstep = (e0: number, e1: number, x: number) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    };

    // Apply subtle NW hillshade, smooth watercolor river/shoreline banks, and paper grain
    const rng = createRng(seed + 17);
    for (let py = 1; py < SH - 1; py++) {
      for (let px = 1; px < SW - 1; px++) {
        const idx = py * SW + px;
        const p = idx * 4;
        const grain = (rng() - 0.5) * 7;

        const gx = elevGrid[idx + 1] - elevGrid[idx - 1];
        const gy = elevGrid[idx + SW] - elevGrid[idx - SW];
        const shade = Math.max(0.84, Math.min(1.12, 1.0 - gx * 0.48 - gy * 0.36));

        let lr = data[p] * shade + grain;
        let lg = data[p + 1] * shade + grain;
        let lb = data[p + 2] * shade + grain;

        // Smooth river watercolor blend + soft ink-wash bank
        const rv = tmpR[idx];
        if (rv > 0.05) {
          const riverFill = smoothstep(0.26, 0.56, rv);
          const bankShade = smoothstep(0.12, 0.28, rv) * (1 - smoothstep(0.32, 0.52, rv));
          const centerHighlight = smoothstep(0.55, 0.85, rv) * 18;
          lr = lr * (1 - bankShade * 0.26) * (1 - riverFill) + (118 + centerHighlight) * riverFill;
          lg = lg * (1 - bankShade * 0.24) * (1 - riverFill) + (168 + centerHighlight) * riverFill;
          lb = lb * (1 - bankShade * 0.20) * (1 - riverFill) + (184 + centerHighlight * 0.8) * riverFill;
        }

        // Smooth sea shoreline blend
        const wv = tmpW[idx];
        if (wv > 0.05) {
          const seaFill = smoothstep(0.32, 0.62, wv);
          const shoreShade = smoothstep(0.14, 0.32, wv) * (1 - smoothstep(0.35, 0.55, wv));
          lr = lr * (1 - shoreShade * 0.28) * (1 - seaFill) + 150 * seaFill;
          lg = lg * (1 - shoreShade * 0.26) * (1 - seaFill) + 172 * seaFill;
          lb = lb * (1 - shoreShade * 0.22) * (1 - seaFill) + 176 * seaFill;
        }

        data[p] = Math.max(0, Math.min(255, lr));
        data[p + 1] = Math.max(0, Math.min(255, lg));
        data[p + 2] = Math.max(0, Math.min(255, lb));
      }
    }
    lctx.putImageData(imgData, 0, 0);
  }

  // Upscale smoothly to 1280x970 and draw soft dirt footpath from Main Hall courtyard
  const high = document.createElement('canvas');
  high.width = 1280;
  high.height = 970;
  const hctx = high.getContext('2d');
  if (hctx) {
    hctx.imageSmoothingEnabled = true;
    hctx.imageSmoothingQuality = 'high';
    if (isTerrainColorMapReady()) {
      hctx.drawImage(low, 0, 0, high.width, high.height);
    } else {
      hctx.fillStyle = '#ece1c8';
      hctx.fillRect(0, 0, high.width, high.height);
    }

    if (mainHall) {
      const toHighX = (col: number) => ((col - minCol) / spanCols) * high.width;
      const toHighY = (row: number) => ((row - minRow) / spanRows) * high.height;
      const sx = toHighX(mainHall.col + mainHall.spanCols * 0.5);
      const sy = toHighY(mainHall.row + mainHall.spanRows + 0.1);
      const mx = toHighX(mainHall.col + mainHall.spanCols * 0.8);
      const my = toHighY(mainHall.row + mainHall.spanRows + 4.2);
      const ex = toHighX(mainHall.col + mainHall.spanCols * 2.2);
      const ey = toHighY(mainHall.row + mainHall.spanRows + 7.8);

      hctx.save();
      hctx.strokeStyle = 'rgba(182, 152, 108, 0.45)';
      hctx.lineWidth = 14;
      hctx.lineCap = 'round';
      hctx.beginPath();
      hctx.moveTo(sx, sy);
      hctx.quadraticCurveTo(mx, my, ex, ey);
      hctx.stroke();

      hctx.strokeStyle = 'rgba(104, 82, 54, 0.25)';
      hctx.lineWidth = 1.2;
      hctx.setLineDash([5, 5]);
      hctx.beginPath();
      hctx.moveTo(sx, sy);
      hctx.quadraticCurveTo(mx, my, ex, ey);
      hctx.stroke();
      hctx.restore();
    }
  }
  return high;
}

function generateEnvPropsFromColorMap(
  gridSize: number,
  cityCoord: { x: number; y: number },
  mainHall: BaseBuilding | null,
  seed: number
): EnvProp[] {
  if (!isTerrainColorMapReady()) return [];
  const rng = createRng(seed + 911);
  const props: EnvProp[] = [];

  const minCol = -PAD_CELLS + 1.5;
  const maxCol = gridSize + PAD_CELLS - 1.5;
  const minRow = -PAD_CELLS + 1.5;
  const maxRow = gridSize + PAD_CELLS - 1.5;

  const isNearHall = (c: number, r: number, pad = 2.6) => {
    if (!mainHall) return false;
    return (
      c >= mainHall.col - pad &&
      c <= mainHall.col + mainHall.spanCols + pad &&
      r >= mainHall.row - pad &&
      r <= mainHall.row + mainHall.spanRows + pad
    );
  };

  const hasRiverNearby = (c: number, r: number) => {
    const offsets = [
      [0, 0],
      [-0.7, 0],
      [0.7, 0],
      [0, -0.7],
      [0, 0.7],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const { pctX, pctY } = cellToPct(c + offsets[i][0], r + offsets[i][1], gridSize, cityCoord);
      const s = sampleTerrainColorMap(pctX, pctY);
      if (s && (s.isRiver || s.terrain === 'water')) return true;
    }
    return false;
  };

  // 1. Mountain & cliff sprites (placed on real mountain/cliff ridges)
  for (let row = minRow; row <= maxRow; row += 3.1) {
    for (let col = minCol; col <= maxCol; col += 3.3) {
      const c = col + (rng() - 0.5) * 1.6;
      const r = row + (rng() - 0.5) * 1.5;
      if (isNearHall(c, r, 3.0) || hasRiverNearby(c, r)) continue;

      const { pctX, pctY } = cellToPct(c, r, gridSize, cityCoord);
      const s = sampleTerrainColorMap(pctX, pctY);
      if (!s) continue;

      if (s.terrain === 'cliff' || s.terrain === 'mountain') {
        if (rng() > (s.terrain === 'cliff' ? 0.72 : 0.48)) continue;
        const isCliff = s.terrain === 'cliff';
        props.push({
          kind: isCliff ? 'cliff' : 'mountain',
          wx: c * CELL_W,
          wy: r * CELL_H,
          width: isCliff ? 185 + rng() * 65 : 132 + rng() * 48,
          flip: rng() > 0.5,
        });
      }
    }
  }

  // 2. Forest & bamboo grove sprites (placed on real forest zones + a few sparse foothills)
  for (let row = minRow; row <= maxRow; row += 2.35) {
    for (let col = minCol; col <= maxCol; col += 2.45) {
      const c = col + (rng() - 0.5) * 1.4;
      const r = row + (rng() - 0.5) * 1.3;
      if (isNearHall(c, r, 2.3) || hasRiverNearby(c, r)) continue;

      const { pctX, pctY } = cellToPct(c, r, gridSize, cityCoord);
      const s = sampleTerrainColorMap(pctX, pctY);
      if (!s) continue;

      if (s.terrain === 'forest') {
        if (rng() > 0.64) continue;
        const useBamboo = rng() < 0.36;
        props.push({
          kind: useBamboo ? 'bamboo' : 'forest',
          wx: c * CELL_W,
          wy: r * CELL_H,
          width: useBamboo ? 92 + rng() * 38 : 122 + rng() * 48,
          flip: rng() > 0.5,
        });
      }
    }
  }

  props.sort((a, b) => a.wy - b.wy);
  return props;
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

  const grad = ctx.createLinearGradient(left, cy, left + w, cy);
  grad.addColorStop(0, 'rgba(26, 20, 14, 0)');
  grad.addColorStop(0.18, 'rgba(28, 21, 15, 0.86)');
  grad.addColorStop(0.5, 'rgba(20, 15, 10, 0.94)');
  grad.addColorStop(0.82, 'rgba(28, 21, 15, 0.86)');
  grad.addColorStop(1, 'rgba(26, 20, 14, 0)');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 6);
  ctx.fill();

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
  ctx.fillStyle = '#2d2116';
  ctx.beginPath();
  ctx.moveTo(cx - 5, y + 17);
  ctx.lineTo(cx + 5, y + 17);
  ctx.lineTo(cx, y + 25);
  ctx.closePath();
  ctx.fill();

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
  cityCoord,
  isEnemy = false,
  selectedBuildingId = null,
  showBuildGrid = false,
  onHoverCell,
  onClickCell,
  onZoomOutThreshold,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const resolvedCityCoord = cityCoord ?? { x: 50.8, y: 47.6 };

  const layoutRef = useRef(layout);
  const cityCoordRef = useRef(resolvedCityCoord);
  const isEnemyRef = useRef(isEnemy);
  const selectedBuildingIdRef = useRef(selectedBuildingId);
  const showBuildGridRef = useRef(showBuildGrid);
  const onHoverCellRef = useRef(onHoverCell);
  const onClickCellRef = useRef(onClickCell);
  const onZoomOutRef = useRef(onZoomOutThreshold);

  useEffect(() => {
    layoutRef.current = layout;
    cityCoordRef.current = resolvedCityCoord;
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
    zoom: 0.95,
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
    cam.x = centerCol * CELL_W;
    cam.y = centerRow * CELL_H - 36;
    cam.zoom = 0.95;
    cam.initializedForCity = layout.cityId;
  }, [layout.cityId, layout.buildings, layout.gridSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ruinedImg = new Image();
    ruinedImg.src = '/sprites/25d/main_hall_ruined.png';

    const activeImg = new Image();
    activeImg.src = '/sprites/25d/main_hall_lv1.png';

    const mountainImg = new Image();
    mountainImg.src = '/sprites/25d/env_mountain.png';

    const forestImg = new Image();
    forestImg.src = '/sprites/25d/env_forest.png';

    const bambooImg = new Image();
    bambooImg.src = '/sprites/25d/env_bamboo.png';

    let disposed = false;
    const mainHallInitial =
      layoutRef.current.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed') ||
      null;
    const gSizeInitial = layoutRef.current.gridSize || 32;

    let bakedGround = bakeTerrainGroundCanvas(
      gSizeInitial,
      cityCoordRef.current,
      mainHallInitial,
      layoutRef.current.terrainSeed
    );
    let envProps = generateEnvPropsFromColorMap(
      gSizeInitial,
      cityCoordRef.current,
      mainHallInitial,
      layoutRef.current.terrainSeed
    );

    if (!isTerrainColorMapReady()) {
      void preloadTerrainColorMap().then((ready) => {
        if (disposed || !ready) return;
        const curHall =
          layoutRef.current.buildings.find(
            (b) => b.type === 'main_hall' && b.status !== 'destroyed'
          ) || null;
        const gSizeNow = layoutRef.current.gridSize || 32;
        bakedGround = bakeTerrainGroundCanvas(
          gSizeNow,
          cityCoordRef.current,
          curHall,
          layoutRef.current.terrainSeed
        );
        envProps = generateEnvPropsFromColorMap(
          gSizeNow,
          cityCoordRef.current,
          curHall,
          layoutRef.current.terrainSeed
        );
      });
    }

    const rng = createRng(layoutRef.current.terrainSeed + 77);
    const mistBands: MistBand[] = [
      { x: -640, y: -280, rx: 320, ry: 90, alpha: 0.22, speed: 11 },
      { x: 380, y: -220, rx: 350, ry: 100, alpha: 0.18, speed: 8 },
      { x: -220, y: 310, rx: 360, ry: 95, alpha: 0.16, speed: 13 },
    ];
    const leaves: FallingLeaf[] = Array.from({ length: 8 }, () => ({
      x: (rng() - 0.5) * 1100,
      y: (rng() - 0.5) * 640,
      vx: 10 + rng() * 14,
      vy: 14 + rng() * 12,
      rot: rng() * Math.PI * 2,
      vRot: (rng() - 0.5) * 2.2,
      size: 3.5 + rng() * 2.5,
      alpha: 0.42 + rng() * 0.28,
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

    const drawSpriteProp = (prop: EnvProp) => {
      const img =
        prop.kind === 'mountain' || prop.kind === 'cliff'
          ? mountainImg
          : prop.kind === 'bamboo'
            ? bambooImg
            : forestImg;
      if (!img.complete || img.naturalWidth <= 0) return;

      const drawW = prop.width;
      const drawH = drawW * (img.naturalHeight / img.naturalWidth);

      // Soft watercolor ground shadow
      ctx.fillStyle = 'rgba(42, 34, 24, 0.14)';
      ctx.beginPath();
      ctx.ellipse(prop.wx, prop.wy + 2, drawW * 0.38, drawW * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(prop.wx, prop.wy);
      if (prop.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, -drawW * 0.5, -drawH * 0.88, drawW, drawH);
      ctx.restore();
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      const timeSec = now / 1000;

      const { w, h, dpr } = syncSize();
      const cam = cameraRef.current;
      const curLayout = layoutRef.current;
      const gSize = curLayout.gridSize || 32;
      const mainHall =
        curLayout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed') || null;

      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Base parchment fill outside landscape bounds
      ctx.fillStyle = isEnemyRef.current ? '#dfd1bd' : '#e6d8bd';
      ctx.fillRect(0, 0, w, h);

      // Camera transform
      ctx.translate(w * 0.5, h * 0.5);
      ctx.scale(cam.zoom, cam.zoom);
      ctx.translate(-cam.x, -cam.y);

      // 1. Draw pre-baked high-res geography canvas (rivers, mountains, forest washes, coast)
      const worldMinX = -PAD_CELLS * CELL_W;
      const worldMinY = -PAD_CELLS * CELL_H;
      const worldSpanW = (gSize + PAD_CELLS * 2) * CELL_W;
      const worldSpanH = (gSize + PAD_CELLS * 2) * CELL_H;
      ctx.drawImage(bakedGround, worldMinX, worldMinY, worldSpanW, worldSpanH);

      // 2. Optional 32x32 buildable grid overlay
      if (showBuildGridRef.current) {
        ctx.save();
        ctx.strokeStyle = 'rgba(72, 56, 36, 0.16)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= gSize; i++) {
          const x = i * CELL_W;
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, gSize * CELL_H);
          ctx.stroke();

          const y = i * CELL_H;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(gSize * CELL_W, y);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 3. Depth-sorted (Y-sorted) environment sprites + Main Hall
      const hallAnchorY = mainHall ? (mainHall.row + mainHall.spanRows) * CELL_H : 1e9;
      let hallDrawn = false;

      const drawMainHallEntity = () => {
        if (!mainHall) return;
        const isSelected = selectedBuildingIdRef.current === mainHall.id;
        const isHovered = hoverHallRef.current;

        const fx = mainHall.col * CELL_W;
        const fy = mainHall.row * CELL_H;
        const fw = mainHall.spanCols * CELL_W;
        const fh = mainHall.spanRows * CELL_H;
        const cx = fx + fw * 0.5;
        const bottomY = fy + fh;

        if (isSelected || isHovered) {
          ctx.save();
          ctx.fillStyle = isSelected ? 'rgba(214, 165, 58, 0.20)' : 'rgba(214, 165, 58, 0.11)';
          ctx.strokeStyle = isSelected ? 'rgba(182, 122, 22, 0.92)' : 'rgba(196, 146, 48, 0.72)';
          ctx.lineWidth = isSelected ? 2.8 : 2;
          ctx.beginPath();
          ctx.roundRect(fx, fy, fw, fh, 10);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        // Ground shadow
        ctx.fillStyle = 'rgba(42, 33, 22, 0.18)';
        ctx.beginPath();
        ctx.ellipse(cx, bottomY - fh * 0.18, fw * 0.56, fh * 0.26, 0, 0, Math.PI * 2);
        ctx.fill();

        const useRuined = mainHall.level <= 0 || mainHall.hp < mainHall.maxHp * 0.65;
        const sprite = useRuined ? ruinedImg : activeImg;
        const targetW = fw * 1.24;
        let boxTop = bottomY - 260;
        let boxBottom = bottomY + 12;

        if (sprite.complete && sprite.naturalWidth > 0) {
          const targetH = targetW * (sprite.naturalHeight / sprite.naturalWidth);
          const drawX = cx - targetW * 0.5;
          const drawY = bottomY + 10 - targetH;
          boxTop = drawY;
          boxBottom = drawY + targetH;
          ctx.drawImage(sprite, drawX, drawY, targetW, targetH);

          hitBoxRef.current = {
            left: drawX + targetW * 0.08,
            top: drawY + targetH * 0.06,
            right: drawX + targetW * 0.92,
            bottom: drawY + targetH * 0.96,
          };
        } else {
          hitBoxRef.current = {
            left: fx,
            top: fy - 80,
            right: fx + fw,
            bottom: bottomY,
          };
        }

        const hallTitle =
          mainHall.level <= 0
            ? 'Tư Dinh Lê Lợi · Cấp 0'
            : `Nhà Chính Lam Sơn · Cấp ${mainHall.level}`;
        drawInkBannerLabel(ctx, cx + targetW * 0.24, boxTop + (boxBottom - boxTop) * 0.28, hallTitle);

        if (mainHall.level <= 0) {
          drawActionBadge(ctx, cx, boxTop + 14, 'Tu sửa', timeSec);
        }

        if (mainHall.hp < mainHall.maxHp) {
          const hpPct = Math.max(0, Math.min(1, mainHall.hp / Math.max(1, mainHall.maxHp)));
          const barW = 110;
          const bx = cx - barW * 0.5;
          const by = boxTop + 8;
          ctx.fillStyle = 'rgba(24, 18, 12, 0.78)';
          ctx.fillRect(bx - 1, by - 1, barW + 2, 7);
          ctx.fillStyle = hpPct > 0.5 ? '#7ea352' : '#c04434';
          ctx.fillRect(bx, by, barW * hpPct, 5);
        }
      };

      for (let i = 0; i < envProps.length; i++) {
        const prop = envProps[i];
        if (!hallDrawn && prop.wy >= hallAnchorY) {
          drawMainHallEntity();
          hallDrawn = true;
        }
        drawSpriteProp(prop);
      }
      if (!hallDrawn) {
        drawMainHallEntity();
      }

      // 4. Drifting mountain mist & bamboo leaves
      const baseCenterX = mainHall ? (mainHall.col + mainHall.spanCols * 0.5) * CELL_W : gSize * CELL_W * 0.5;
      const baseCenterY = mainHall ? (mainHall.row + mainHall.spanRows * 0.5) * CELL_H : gSize * CELL_H * 0.5;

      mistBands.forEach((m) => {
        m.x += m.speed * dt;
        if (m.x > 850) m.x = -850;
        const mx = baseCenterX + m.x;
        const my = baseCenterY + m.y;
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
        if (lf.y > 360 || lf.x > 580) {
          lf.x = -520 + Math.random() * 620;
          lf.y = -360;
        }
        ctx.save();
        ctx.translate(baseCenterX + lf.x, baseCenterY + lf.y);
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
      disposed = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [layout.cityId, layout.terrainSeed, layout.gridSize, resolvedCityCoord.x, resolvedCityCoord.y]);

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

    const fx = mainHall.col * CELL_W;
    const fy = mainHall.row * CELL_H;
    const fw = mainHall.spanCols * CELL_W;
    const fh = mainHall.spanRows * CELL_H;
    if (wx >= fx && wx <= fx + fw && wy >= fy && wy <= fy + fh) return mainHall;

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

    const gSize = layoutRef.current.gridSize || 32;
    const col = Math.floor(wx / CELL_W);
    const row = Math.floor(wy / CELL_H);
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
      canvasRef.current.style.cursor =
        drag.active && drag.movedDist > 5 ? 'grabbing' : hitHall ? 'pointer' : 'grab';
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

    const gSize = layoutRef.current.gridSize || 32;
    const col = Math.max(0, Math.min(gSize - 1, Math.floor(wx / CELL_W)));
    const row = Math.max(0, Math.min(gSize - 1, Math.floor(wy / CELL_H)));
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
