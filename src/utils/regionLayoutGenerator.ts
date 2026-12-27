import type { CityNode } from '../types';
import type { BaseBuilding, BaseBuildingType, RegionLayout } from '../types/region';
import { BASE_BUILDING_CATALOG, REGION_GRID_SIZE, getBuildableHalfRadius, getBuildingMaxHp } from '../data/regionBuildings';
import { isThanhHoaBuildable } from './thanhHoa3DTerrain';

function makeBuilding(
  idPrefix: string,
  idx: number,
  type: BaseBuildingType,
  col: number,
  row: number,
  level = 1,
  hpRatio = 1
): BaseBuilding {
  const spec = BASE_BUILDING_CATALOG[type];
  const maxHp = getBuildingMaxHp(type, level);
  return {
    id: `${idPrefix}_${type}_${idx}`,
    type,
    level,
    col,
    row,
    spanCols: spec.spanCols,
    spanRows: spec.spanRows,
    hp: hpRatio < 1 ? Math.round(maxHp * hpRatio) : maxHp,
    maxHp,
    status: 'active',
  };
}

export function canPlaceOnRegionGrid(
  buildings: BaseBuilding[],
  col: number,
  row: number,
  spanCols: number,
  spanRows: number,
  ignoreId?: string,
  options?: {
    allowOutside?: boolean;
    basePctX?: number;
    basePctY?: number;
    bushes?: Array<{ wx: number; wz: number }>;
  }
): boolean {
  if (options?.allowOutside) {
    const mainHall = buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed');
    if (mainHall) {
      const halfR = getBuildableHalfRadius(mainHall.level);
      if (ignoreId === mainHall.id) {
        // Khi di dời Nhà Chính: mọi công trình đã xây khác phải vẫn nằm trong phạm vi mới
        const newCenterCol = col + spanCols / 2;
        const newCenterRow = row + spanRows / 2;
        const newMinC = Math.floor(newCenterCol - halfR);
        const newMaxC = Math.ceil(newCenterCol + halfR);
        const newMinR = Math.floor(newCenterRow - halfR);
        const newMaxR = Math.ceil(newCenterRow + halfR);
        for (const b of buildings) {
          if (b.id === mainHall.id || b.status === 'destroyed') continue;
          if (
            b.col < newMinC ||
            b.row < newMinR ||
            b.col + b.spanCols > newMaxC ||
            b.row + b.spanRows > newMaxR
          ) {
            return false;
          }
        }
      } else {
        const centerCol = mainHall.col + mainHall.spanCols / 2;
        const centerRow = mainHall.row + mainHall.spanRows / 2;
        const minC = Math.floor(centerCol - halfR);
        const maxC = Math.ceil(centerCol + halfR);
        const minR = Math.floor(centerRow - halfR);
        const maxR = Math.ceil(centerRow + halfR);
        if (col < minC || row < minR || col + spanCols > maxC || row + spanRows > maxR) {
          return false;
        }
      }
    }
    const ok = isThanhHoaBuildable(
      options.basePctX ?? 50.8,
      options.basePctY ?? 47.6,
      col,
      row,
      spanCols,
      spanRows,
      REGION_GRID_SIZE
    );
    if (!ok) return false;
  } else if (col < 0 || row < 0 || col + spanCols > REGION_GRID_SIZE || row + spanRows > REGION_GRID_SIZE) {
    return false;
  }
  for (const b of buildings) {
    if (b.id === ignoreId || b.status === 'destroyed') continue;
    const overlapX = col < b.col + b.spanCols && col + spanCols > b.col;
    const overlapY = row < b.row + b.spanRows && row + spanRows > b.row;
    if (overlapX && overlapY) return false;
  }
  // Không cho phép xây dựng / di dời công trình đè lên bụi cây chưa dọn
  if (options?.bushes && options.bushes.length > 0) {
    const half = REGION_GRID_SIZE / 2;
    for (const bush of options.bushes) {
      const bCol = bush.wx + half;
      const bRow = bush.wz + half;
      if (
        bCol >= col - 0.35 &&
        bCol <= col + spanCols + 0.35 &&
        bRow >= row - 0.35 &&
        bRow <= row + spanRows + 0.35
      ) {
        return false;
      }
    }
  }
  return true;
}

export function generateLamSonStarterLayout(cityId = 'lam_son'): RegionLayout {
  const buildings: BaseBuilding[] = [];
  let idx = 1;
  const add = (
    type: BaseBuildingType,
    col: number,
    row: number,
    level = 1,
    hpRatio = 1,
    supervisorGeneralId?: string
  ) => {
    const spec = BASE_BUILDING_CATALOG[type];
    if (canPlaceOnRegionGrid(buildings, col, row, spec.spanCols, spec.spanRows)) {
      const b = makeBuilding(cityId, idx++, type, col, row, level, hpRatio);
      if (supervisorGeneralId) b.supervisorGeneralId = supervisorGeneralId;
      buildings.push(b);
    }
  };

  // Bối cảnh khởi đầu tại Tư gia Chúa công Lê Lợi:
  // Nhà chính cấp 0 (mặc định Chúa công Lê Lợi trấn giữ Nhà Chính), 2 nhà dân, 1 kho lương & 1 kho bạc cần sửa chữa (chưa có cổng thành)
  add('main_hall', 13, 13, 0, 1, 'le_loi');
  add('house', 10, 9, 1);
  add('house', 16, 9, 1);
  add('food_storage', 19, 13, 1, 0.45);
  add('armory', 19, 17, 1, 0.45);

  return {
    cityId,
    gridSize: REGION_GRID_SIZE,
    terrainSeed: 1418,
    buildings,
  };
}

export function generateEnemyCityLayout(city: CityNode): RegionLayout {
  const buildings: BaseBuilding[] = [];
  let idx = 1;
  const troops = city.troops || 300;
  const tier = troops >= 5000 ? 4 : troops >= 1800 ? 3 : troops >= 900 ? 2 : 1;

  const add = (type: BaseBuildingType, col: number, row: number, level = tier) => {
    const spec = BASE_BUILDING_CATALOG[type];
    if (canPlaceOnRegionGrid(buildings, col, row, spec.spanCols, spec.spanRows)) {
      buildings.push(makeBuilding(city.id, idx++, type, col, row, Math.min(spec.maxLevel, level)));
    }
  };

  // Phủ Đường 5x5 trung tâm
  add('main_hall', 13, 13, tier);

  // Doanh trại & kho 3x3
  add('barracks', 8, 13, tier);
  add('barracks', 20, 13, tier);
  add('food_storage', 14, 8, tier);
  add('armory', 14, 20, tier);
  add('house', 9, 19, tier);
  add('house', 20, 19, tier);

  // Chòi canh cung 4 góc (và chòi nội thành cho thành lớn)
  add('watchtower', 7, 7, tier);
  add('watchtower', 23, 7, tier);
  add('watchtower', 7, 23, tier);
  add('watchtower', 23, 23, tier);
  if (troops >= 1800) {
    add('watchtower', 10, 10, tier);
    add('watchtower', 20, 20, tier);
  }

  // Tường thành kiên cố bao quanh (4..27)
  const minWall = city.type === 'camp' ? 5 : 4;
  const maxWall = city.type === 'camp' ? 26 : 27;

  for (let c = minWall; c <= maxWall; c++) {
    if (c >= 14 && c <= 16) continue;
    add('wall', c, minWall, tier);
    add('wall', c, maxWall, tier);
  }
  add('gate', 14, minWall, tier);
  add('gate', 14, maxWall, tier);

  for (let r = minWall + 1; r <= maxWall - 1; r++) {
    if (r >= 14 && r <= 16) continue;
    add('wall', minWall, r, tier);
    add('wall', maxWall, r, tier);
  }

  // Bẫy chông trước cổng
  add('spike_trap', 14, maxWall + 1, tier);
  add('spike_trap', 15, maxWall + 1, tier);
  add('spike_trap', 16, maxWall + 1, tier);
  add('spike_trap', 15, minWall - 1, tier);

  const seed = city.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  return {
    cityId: city.id,
    gridSize: REGION_GRID_SIZE,
    terrainSeed: seed,
    buildings,
  };
}
