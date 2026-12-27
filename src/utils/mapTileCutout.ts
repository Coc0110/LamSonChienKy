import type { MapIntelFragment } from '../types/inkWar';
import { MAP_COORD_W, MAP_COORD_H, TILE_SIZE } from './mapGeo';

const NATIVE_ZOOM = 4;
const ZOOM_SCALE = 1 << NATIVE_ZOOM; // 16
const FULL_PX_W = MAP_COORD_W * ZOOM_SCALE; // 8192
const FULL_PX_H = MAP_COORD_H * ZOOM_SCALE; // 16384
const MAX_TILE_X = FULL_PX_W / TILE_SIZE - 1; // 15
const MAX_TILE_Y = FULL_PX_H / TILE_SIZE - 1; // 31

interface CachedCutout {
  canvas: HTMLCanvasElement;
  dataUrl: string | null;
  ready: boolean;
}

const TILE_IMAGE_CACHE = new Map<string, HTMLImageElement>();
const CUTOUT_CACHE = new Map<string, CachedCutout>();
const CUTOUT_LISTENERS = new Set<() => void>();

export function subscribeCutoutUpdates(listener: () => void): () => void {
  CUTOUT_LISTENERS.add(listener);
  return () => CUTOUT_LISTENERS.delete(listener);
}

function notifyCutoutReady() {
  for (const fn of CUTOUT_LISTENERS) fn();
}

function loadTile(tx: number, ty: number, onLoad: () => void): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const clampedX = Math.max(0, Math.min(MAX_TILE_X, tx));
  const clampedY = Math.max(0, Math.min(MAX_TILE_Y, ty));
  const key = `${NATIVE_ZOOM}_${clampedX}_${clampedY}`;
  const existing = TILE_IMAGE_CACHE.get(key);
  if (existing) {
    if (!existing.complete) {
      existing.addEventListener('load', onLoad, { once: true });
    }
    return existing;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.addEventListener('load', onLoad, { once: true });
  img.src = `/tiles/${NATIVE_ZOOM}/${clampedX}/${clampedY}.jpg`;
  TILE_IMAGE_CACHE.set(key, img);
  return img;
}

/**
 * Cắt chính xác lát cắt bản đồ 2D thật từ bộ tile `/tiles/4/{tx}/{ty}.jpg`
 * ứng với tọa độ (targetCenter, widthPct, heightPct) của mảnh tình báo.
 */
export function getMapTileCutout(frag: MapIntelFragment): CachedCutout | null {
  if (typeof document === 'undefined') return null;
  const cacheKey = `${frag.id}_${frag.targetCenter.x.toFixed(3)}_${frag.targetCenter.y.toFixed(3)}_${frag.widthPct.toFixed(2)}_${frag.heightPct.toFixed(2)}`;
  const existing = CUTOUT_CACHE.get(cacheKey);
  if (existing) return existing;

  const x0Pct = frag.targetCenter.x - (frag.widthPct || 1.02) * 0.5;
  const y0Pct = frag.targetCenter.y - (frag.heightPct || 0.36) * 0.5;
  const x1Pct = frag.targetCenter.x + (frag.widthPct || 1.02) * 0.5;
  const y1Pct = frag.targetCenter.y + (frag.heightPct || 0.36) * 0.5;

  const srcX0 = (x0Pct / 100) * FULL_PX_W;
  const srcY0 = (y0Pct / 100) * FULL_PX_H;
  const srcX1 = (x1Pct / 100) * FULL_PX_W;
  const srcY1 = (y1Pct / 100) * FULL_PX_H;
  const srcW = Math.max(12, srcX1 - srcX0);
  const srcH = Math.max(10, srcY1 - srcY0);

  const outW = Math.round(Math.min(180, Math.max(76, srcW * 1.4)));
  const outH = Math.round(outW * (srcH / srcW));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;

  const entry: CachedCutout = { canvas, dataUrl: null, ready: false };
  CUTOUT_CACHE.set(cacheKey, entry);

  const txMin = Math.max(0, Math.floor(srcX0 / TILE_SIZE));
  const txMax = Math.min(MAX_TILE_X, Math.floor((srcX1 - 0.01) / TILE_SIZE));
  const tyMin = Math.max(0, Math.floor(srcY0 / TILE_SIZE));
  const tyMax = Math.min(MAX_TILE_Y, Math.floor((srcY1 - 0.01) / TILE_SIZE));

  const paint = () => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#efe2c6';
    ctx.fillRect(0, 0, outW, outH);

    let allLoaded = true;
    for (let tx = txMin; tx <= txMax; tx++) {
      for (let ty = tyMin; ty <= tyMax; ty++) {
        const img = loadTile(tx, ty, paint);
        if (!img || !img.complete || img.naturalWidth === 0) {
          allLoaded = false;
          continue;
        }
        const tileX0 = tx * TILE_SIZE;
        const tileY0 = ty * TILE_SIZE;
        const interX0 = Math.max(srcX0, tileX0);
        const interY0 = Math.max(srcY0, tileY0);
        const interX1 = Math.min(srcX1, tileX0 + TILE_SIZE);
        const interY1 = Math.min(srcY1, tileY0 + TILE_SIZE);
        if (interX1 <= interX0 || interY1 <= interY0) continue;

        const sx = interX0 - tileX0;
        const sy = interY0 - tileY0;
        const sw = interX1 - interX0;
        const sh = interY1 - interY0;

        const dx = ((interX0 - srcX0) / srcW) * outW;
        const dy = ((interY0 - srcY0) / srcH) * outH;
        const dw = (sw / srcW) * outW;
        const dh = (sh / srcH) * outH;

        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
      }
    }

    if (allLoaded) {
      entry.ready = true;
      try {
        entry.dataUrl = canvas.toDataURL('image/jpeg', 0.88);
      } catch {
        entry.dataUrl = null;
      }
      queueMicrotask(notifyCutoutReady);
    }
  };

  paint();
  return entry;
}
