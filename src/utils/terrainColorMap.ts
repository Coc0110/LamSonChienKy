import type { TerrainType } from '../types/terrain';

export const TERRAIN_COLORMAP_URL = '/terrain_colormap.png';
export const THANH_HOA_COLORMAP_URL = '/thanh_hoa_terrain_colormap.png';

/** Khớp hệ tọa độ bordersBounds / satelliteBounds của WorldMap.tsx (toàn quốc dự phòng) */
export const TERRAIN_COLORMAP_BOUNDS = {
  xMin: -0.874,
  yMin: 16.565,
  xMax: 101.126,
  yMax: 83.593,
} as const;

/** Khớp hệ tọa độ tile Wonderdraft khu vực Thanh Hóa (ưu tiên độ chính xác vẽ tay) */
export const THANH_HOA_COLORMAP_BOUNDS = {
  xMin: 34.0,
  yMin: 39.0,
  xMax: 74.5,
  yMax: 59.5,
} as const;

export interface TerrainColorSample {
  terrain: TerrainType;
  isRiver: boolean;
  elevation: number;
}

interface PaletteEntry {
  key: 'water' | 'river' | 'swamp' | 'plains' | 'forest' | 'mountain' | 'cliff';
  rgb: readonly [number, number, number];
  terrain: TerrainType;
  isRiver: boolean;
  elevation: number;
}

export const TERRAIN_COLOR_PALETTE: readonly PaletteEntry[] = [
  { key: 'water', rgb: [30, 64, 120], terrain: 'water', isRiver: false, elevation: 0 },
  { key: 'river', rgb: [56, 189, 248], terrain: 'water', isRiver: true, elevation: 0.05 },
  { key: 'swamp', rgb: [124, 154, 109], terrain: 'swamp', isRiver: false, elevation: 0.15 },
  { key: 'plains', rgb: [217, 199, 158], terrain: 'plains', isRiver: false, elevation: 0.25 },
  { key: 'forest', rgb: [76, 124, 68], terrain: 'forest', isRiver: false, elevation: 0.45 },
  { key: 'mountain', rgb: [139, 111, 78], terrain: 'mountain', isRiver: false, elevation: 0.75 },
  { key: 'cliff', rgb: [92, 73, 56], terrain: 'cliff', isRiver: false, elevation: 1.0 },
] as const;

interface CachedColorMap {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

let cachedWorldMap: CachedColorMap | null = null;
let cachedThanhHoaMap: CachedColorMap | null = null;
let loadPromise: Promise<boolean> | null = null;

function loadImageToCache(url: string): Promise<CachedColorMap | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx || canvas.width <= 0 || canvas.height <= 0) {
        resolve(null);
        return;
      }
      ctx.drawImage(img, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      resolve({
        width: canvas.width,
        height: canvas.height,
        data: imageData.data,
      });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function sampleFromCache(
  cache: CachedColorMap,
  bounds: { xMin: number; yMin: number; xMax: number; yMax: number },
  pctX: number,
  pctY: number
): TerrainColorSample {
  const nx = Math.max(0, Math.min(1, (pctX - bounds.xMin) / (bounds.xMax - bounds.xMin)));
  const ny = Math.max(0, Math.min(1, (pctY - bounds.yMin) / (bounds.yMax - bounds.yMin)));

  const px = Math.min(cache.width - 1, Math.floor(nx * cache.width));
  const py = Math.min(cache.height - 1, Math.floor(ny * cache.height));
  const idx = (py * cache.width + px) * 4;

  const r = cache.data[idx];
  const g = cache.data[idx + 1];
  const b = cache.data[idx + 2];

  let best = TERRAIN_COLOR_PALETTE[3]; // plains fallback
  let bestDist = Number.POSITIVE_INFINITY;

  for (let i = 0; i < TERRAIN_COLOR_PALETTE.length; i++) {
    const entry = TERRAIN_COLOR_PALETTE[i];
    const dr = r - entry.rgb[0];
    const dg = g - entry.rgb[1];
    const db = b - entry.rgb[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = entry;
      if (dist === 0) break;
    }
  }

  return {
    terrain: best.terrain,
    isRiver: best.isRiver,
    elevation: best.elevation,
  };
}

/** Tải trước và cache bản đồ màu địa hình Thanh Hóa (Wonderdraft) và toàn quốc để tra cứu O(1). */
export function preloadTerrainColorMap(): Promise<boolean> {
  if (cachedThanhHoaMap || cachedWorldMap) return Promise.resolve(true);
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(false);
  }
  if (loadPromise) return loadPromise;

  loadPromise = Promise.all([
    loadImageToCache(THANH_HOA_COLORMAP_URL),
    loadImageToCache(TERRAIN_COLORMAP_URL),
  ]).then(([th, world]) => {
    cachedThanhHoaMap = th;
    cachedWorldMap = world;
    const ok = Boolean(th || world);
    if (!ok) loadPromise = null;
    return ok;
  });

  return loadPromise;
}

/** Kiểm tra dữ liệu bản đồ màu đã sẵn sàng trong bộ nhớ hay chưa. */
export function isTerrainColorMapReady(): boolean {
  return cachedThanhHoaMap !== null || cachedWorldMap !== null;
}

/** Lấy mẫu loại địa hình, sông suối và độ cao tại tọa độ phần trăm (0..100). Ưu tiên bản Wonderdraft Thanh Hóa. */
export function sampleTerrainColorMap(pctX: number, pctY: number): TerrainColorSample | null {
  const th = THANH_HOA_COLORMAP_BOUNDS;
  const insideThanhHoa =
    pctX >= th.xMin && pctX <= th.xMax && pctY >= th.yMin && pctY <= th.yMax;

  if (insideThanhHoa && cachedThanhHoaMap) {
    return sampleFromCache(cachedThanhHoaMap, th, pctX, pctY);
  }
  if (cachedWorldMap) {
    return sampleFromCache(cachedWorldMap, TERRAIN_COLORMAP_BOUNDS, pctX, pctY);
  }
  return null;
}
