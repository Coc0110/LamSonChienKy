import type { General } from '../types';
import type { BaseBuilding, BaseBuildingCategory, BaseBuildingType, RegionLayout } from '../types/region';

export const SUPERVISABLE_BUILDING_TYPES: ReadonlySet<BaseBuildingType> = new Set([
  'barracks',
  'forge',
  'farm',
  'watchtower',
  'market',
  'gate',
]);

export function buildingSupportsSupervisor(type: BaseBuildingType): boolean {
  return SUPERVISABLE_BUILDING_TYPES.has(type);
}

export interface SupervisorBuildingBuff {
  statKey: 'command' | 'martial' | 'intellect';
  statLabel: string;
  statValue: number;
  summaryLines: string[];
  emptyHint: string;
  barracksBonusBatch: number;
  barracksEliteGoldDiscount: number;
  forgeBonusBatch: number;
  forgeDaysSaved: number;
  forgeSuspicionReduction: number;
  farmYieldBonusPct: number;
  watchtowerDaysSaved: number;
  watchtowerHuntYieldBonusPct: number;
  marketPriceBonusPct: number;
  gateRefugeeFoodDiscountPct: number;
  gateBonusAbleBodied: number;
  gateHpBonusPct: number;
}

export function getSupervisorBuildingBuff(
  type: BaseBuildingType,
  general: General | null | undefined
): SupervisorBuildingBuff {
  const cmd = general?.stats.command ?? 0;
  const mar = general?.stats.martial ?? 0;
  const intl = general?.stats.intellect ?? 0;

  const empty: SupervisorBuildingBuff = {
    statKey: 'command',
    statLabel: 'Thống Lĩnh',
    statValue: 0,
    summaryLines: [],
    emptyHint: 'Cắt cử tướng để kích hoạt bổ trợ theo chỉ số.',
    barracksBonusBatch: 0,
    barracksEliteGoldDiscount: 0,
    forgeBonusBatch: 0,
    forgeDaysSaved: 0,
    forgeSuspicionReduction: 0,
    farmYieldBonusPct: 0,
    watchtowerDaysSaved: 0,
    watchtowerHuntYieldBonusPct: 0,
    marketPriceBonusPct: 0,
    gateRefugeeFoodDiscountPct: 0,
    gateBonusAbleBodied: 0,
    gateHpBonusPct: 0,
  };

  switch (type) {
    case 'barracks': {
      const barracksBonusBatch = general ? Math.floor(mar / 10) : 0;
      const barracksEliteGoldDiscount = general ? Math.min(6, Math.floor(mar / 20)) : 0;
      return {
        ...empty,
        statKey: 'martial',
        statLabel: 'Võ Nghệ',
        statValue: mar,
        barracksBonusBatch,
        barracksEliteGoldDiscount,
        emptyHint: 'Dựa theo Võ Nghệ: +⌊VN/10⌋ binh/đợt luyện & giảm vàng Tinh Nhuệ.',
        summaryLines: general
          ? [
              `+${barracksBonusBatch} binh tối đa / đợt luyện (Võ nghệ ${mar})`,
              `-${barracksEliteGoldDiscount} Vàng / binh khi tinh tuyển Tinh Nhuệ`,
            ]
          : [],
      };
    }
    case 'forge': {
      const forgeBonusBatch = general ? Math.max(1, Math.floor(intl / 15)) : 0;
      const forgeDaysSaved = general && intl >= 70 ? 1 : 0;
      const forgeSuspicionReduction = general
        ? Math.min(0.15, Number((intl / 600).toFixed(2)))
        : 0;
      return {
        ...empty,
        statKey: 'intellect',
        statLabel: 'Mưu Lược',
        statValue: intl,
        forgeBonusBatch,
        forgeDaysSaved,
        forgeSuspicionReduction,
        emptyHint: 'Dựa theo Mưu Lược: +⌊ML/15⌋ khí giới/lô, giảm nghi ngờ & rút ngày đúc.',
        summaryLines: general
          ? [
              `+${forgeBonusBatch} binh khí / lô đúc (Mưu lược ${intl})`,
              ...(forgeDaysSaved > 0 ? [`Rút ngắn ${forgeDaysSaved} ngày rèn (Mưu lược ≥ 70)`] : []),
              `Giảm ${forgeSuspicionReduction} Nghi Ngờ/ngày khi giữ lò`,
            ]
          : [],
      };
    }
    case 'farm': {
      const farmYieldBonusPct = general ? Math.round(intl / 3) : 0;
      return {
        ...empty,
        statKey: 'intellect',
        statLabel: 'Mưu Lược',
        statValue: intl,
        farmYieldBonusPct,
        emptyHint: 'Dựa theo Mưu Lược: tăng sản lượng thu hoạch mùa vụ 15/5 & 15/10.',
        summaryLines: general ? [`+${farmYieldBonusPct}% sản lượng thu hoạch mùa vụ`] : [],
      };
    }
    case 'watchtower': {
      const watchtowerDaysSaved = general && cmd >= 60 ? 1 : 0;
      const watchtowerHuntYieldBonusPct = general ? Math.round(cmd / 4) : 0;
      return {
        ...empty,
        statKey: 'command',
        statLabel: 'Thống Lĩnh',
        statValue: cmd,
        watchtowerDaysSaved,
        watchtowerHuntYieldBonusPct,
        emptyHint: 'Dựa theo Thống Lĩnh: rút thời gian do thám/săn & tăng sản vật thu về.',
        summaryLines: general
          ? [
              `+${watchtowerHuntYieldBonusPct}% lương & sản vật đi săn`,
              ...(watchtowerDaysSaved > 0 ? ['Rút ngắn 1 ngày do thám & đi săn'] : []),
            ]
          : [],
      };
    }
    case 'market': {
      const marketPriceBonusPct = general ? Math.round(intl / 5) : 0;
      return {
        ...empty,
        statKey: 'intellect',
        statLabel: 'Mưu Lược',
        statValue: intl,
        marketPriceBonusPct,
        emptyHint: 'Dựa theo Mưu Lược: tăng giá bán sản vật & hàng hóa tại chợ.',
        summaryLines: general ? [`+${marketPriceBonusPct}% giá thu mua tại Chợ Phiên`] : [],
      };
    }
    case 'gate': {
      const gateRefugeeFoodDiscountPct = general ? Math.min(35, Math.round(cmd / 3)) : 0;
      const gateBonusAbleBodied = general ? Math.floor(cmd / 25) : 0;
      const gateHpBonusPct = general ? Math.round(cmd / 5) : 0;
      return {
        ...empty,
        statKey: 'command',
        statLabel: 'Thống Lĩnh',
        statValue: cmd,
        gateRefugeeFoodDiscountPct,
        gateBonusAbleBodied,
        gateHpBonusPct,
        emptyHint: 'Dựa theo Thống Lĩnh: giảm lương cứu tế lưu dân & chiêu mộ thêm tráng phu.',
        summaryLines: general
          ? [
              `-${gateRefugeeFoodDiscountPct}% lương cứu tế khi đón lưu dân`,
              ...(gateBonusAbleBodied > 0 ? [`+${gateBonusAbleBodied} tráng phu quy phụ thêm mỗi đợt đón đủ`] : []),
              `+${gateHpBonusPct}% độ bền phòng thủ cửa thành`,
            ]
          : [],
      };
    }
    default:
      return empty;
  }
}

export interface BaseBuildingSpec {
  type: BaseBuildingType;
  name: string;
  shortName: string;
  category: BaseBuildingCategory;
  spanCols: number;
  spanRows: number;
  maxLevel: number;
  baseHp: number;
  goldCost: number;
  woodCost: number;
  foodCost: number;
  buildDays: number;
  maxPerBase: number;
  requiredMainHallLevel: number;
  description: string;
  /** Thống kê hiệu ứng theo cấp */
  effectLabel: (level: number) => string;
}

export const REGION_GRID_SIZE = 32;

export const BASE_BUILDING_CATALOG: Record<BaseBuildingType, BaseBuildingSpec> = {
  main_hall: {
    type: 'main_hall',
    name: 'Nhà Chính (Căn Cứ)',
    shortName: 'Nhà Chính',
    category: 'core',
    spanCols: 5,
    spanRows: 5,
    maxLevel: 4,
    baseHp: 2200,
    goldCost: 0,
    woodCost: 0,
    foodCost: 0,
    buildDays: 0,
    maxPerBase: 1,
    requiredMainHallLevel: 1,
    description: 'Nhà sàn gỗ lớn mái tranh, treo cờ lệnh "Lê", có trống cái và giá binh khí trước sân.',
    effectLabel: (lvl) =>
      lvl <= 0
        ? 'Tư gia Chúa công — Cần nâng lên Cấp 1 để lập Đại Bản Doanh & mở khóa xây dựng'
        : lvl >= 4
        ? 'Mở khóa công trình Lv.4 & Phất Cờ Khởi Nghĩa'
        : `Mở khóa công trình cấp ${lvl}`,
  },
  farm: {
    type: 'farm',
    name: 'Đồn Điền',
    shortName: 'Đồn Điền',
    category: 'economy',
    spanCols: 5,
    spanRows: 5,
    maxLevel: 4,
    baseHp: 480,
    goldCost: 35,
    woodCost: 25,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 5,
    requiredMainHallLevel: 1,
    description: 'Ruộng lúa nước bậc thang sử dụng nông đinh & binh sĩ canh tác theo mùa vụ 15/5 & 15/10 ("Ngụ binh ư nông").',
    effectLabel: (lvl) => {
      const workers = getFarmMaxWorkers(lvl);
      return `Tối đa ${workers} nông đinh · Gặt Vụ Chiêm (15/5) & Vụ Mùa (15/10)`;
    },
  },
  forge: {
    type: 'forge',
    name: 'Lò Rèn',
    shortName: 'Lò Rèn',
    category: 'economy',
    spanCols: 3,
    spanRows: 3,
    maxLevel: 4,
    baseHp: 540,
    goldCost: 45,
    woodCost: 30,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 3,
    requiredMainHallLevel: 1,
    description: 'Lò rèn bí mật đúc kiếm, cung, giáo từ quặng thô và vàng.',
    effectLabel: (lvl) => {
      const rates = [10, 18, 28, 42];
      return `${rates[Math.min(3, Math.max(0, lvl - 1))]} binh khí / 4 ngày`;
    },
  },
  food_storage: {
    type: 'food_storage',
    name: 'Kho Lương',
    shortName: 'Kho Lương',
    category: 'economy',
    spanCols: 3,
    spanRows: 3,
    maxLevel: 3,
    baseHp: 800,
    goldCost: 30,
    woodCost: 30,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 4,
    requiredMainHallLevel: 1,
    description: 'Nhà kho sàn cao chống ẩm, bảo quản lương thực tránh hư hao.',
    effectLabel: (lvl) => {
      const caps = [2000, 4500, 8000];
      return `+${caps[Math.min(2, Math.max(0, lvl - 1))].toLocaleString()} sức chứa lương`;
    },
  },
  armory: {
    type: 'armory',
    name: 'Kho Bạc & Quân Nhu',
    shortName: 'Kho Bạc',
    category: 'economy',
    spanCols: 3,
    spanRows: 3,
    maxLevel: 3,
    baseHp: 900,
    goldCost: 40,
    woodCost: 35,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 3,
    requiredMainHallLevel: 1,
    description: 'Kho chứa gỗ, quặng thô và binh khí dự phòng.',
    effectLabel: (lvl) => {
      const caps = [300, 700, 1400];
      return `+${caps[Math.min(2, Math.max(0, lvl - 1))]} sức chứa gỗ/quặng/khí giới`;
    },
  },
  house: {
    type: 'house',
    name: 'Nhà Dân',
    shortName: 'Nhà Dân',
    category: 'economy',
    spanCols: 2,
    spanRows: 2,
    maxLevel: 3,
    baseHp: 350,
    goldCost: 25,
    woodCost: 25,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 8,
    requiredMainHallLevel: 1,
    description: 'Mở rộng chỗ ở để tiếp nhận lưu dân và tăng trần quân số.',
    effectLabel: (lvl) => {
      const pops = [40, 85, 140];
      return `+${pops[Math.min(2, Math.max(0, lvl - 1))]} dân số tối đa`;
    },
  },
  barracks: {
    type: 'barracks',
    name: 'Trại Luyện Binh',
    shortName: 'Trại Binh',
    category: 'military',
    spanCols: 5,
    spanRows: 5,
    maxLevel: 4,
    baseHp: 900,
    goldCost: 60,
    woodCost: 40,
    foodCost: 15,
    buildDays: 1,
    maxPerBase: 2,
    requiredMainHallLevel: 1,
    description: 'Huấn luyện Binh sĩ và nâng cấp thành quân Tinh nhuệ (từ Cấp 3).',
    effectLabel: (lvl) => {
      if (lvl >= 4) return 'Tối đa 140 quân/đợt (-4 ngày) · 30 Tinh nhuệ';
      if (lvl === 3) return 'Tối đa 100 quân/đợt (-3 ngày) · 15 Tinh nhuệ';
      if (lvl === 2) return 'Tối đa 80 quân/đợt (-2 ngày thao luyện)';
      return 'Tối đa 60 quân/đợt (-1 ngày thao luyện)';
    },
  },
  wall: {
    type: 'wall',
    name: 'Lũy Tre / Tường Thành',
    shortName: 'Tường',
    category: 'defense',
    spanCols: 1,
    spanRows: 1,
    maxLevel: 3,
    baseHp: 550,
    goldCost: 3,
    woodCost: 4,
    foodCost: 0,
    buildDays: 0,
    maxPerBase: 60,
    requiredMainHallLevel: 1,
    description: 'Chặn bước tiến quân địch khi cố thủ trong căn cứ 3D.',
    effectLabel: (lvl) => `${[550, 1000, 1600][Math.min(2, Math.max(0, lvl - 1))]} HP chắn địch`,
  },
  gate: {
    type: 'gate',
    name: 'Cổng Thành',
    shortName: 'Cổng',
    category: 'defense',
    spanCols: 3,
    spanRows: 1,
    maxLevel: 3,
    baseHp: 850,
    goldCost: 15,
    woodCost: 18,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 4,
    requiredMainHallLevel: 1,
    description: 'Vọng lâu gỗ có mái che bên trên cổng, cánh cổng gỗ dày có then cài lớn.',
    effectLabel: (lvl) => `${[850, 1500, 2400][Math.min(2, Math.max(0, lvl - 1))]} HP cửa thành`,
  },
  watchtower: {
    type: 'watchtower',
    name: 'Chòi Canh',
    shortName: 'Chòi Canh',
    category: 'defense',
    spanCols: 2,
    spanRows: 2,
    maxLevel: 4,
    baseHp: 680,
    goldCost: 50,
    woodCost: 35,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 4,
    requiredMainHallLevel: 1,
    description: 'Do thám huyện thành và điều phối các đội đi săn cấp 1–4.',
    effectLabel: (lvl) => {
      if (lvl >= 4) return 'Do thám Tây Đô & Săn Cấp 4 (Vật phẩm hiếm)';
      if (lvl === 3) return 'Do thám 3 bước & Săn Cấp 3 (Lương + Gỗ + Quặng)';
      if (lvl === 2) return 'Do thám 2 bước & Săn Cấp 2 (Lương + Gỗ)';
      return 'Do thám giáp ranh & Săn Cấp 1 (Lương)';
    },
  },
  spike_trap: {
    type: 'spike_trap',
    name: 'Bẫy Chông',
    shortName: 'Bẫy Chông',
    category: 'defense',
    spanCols: 1,
    spanRows: 1,
    maxLevel: 3,
    baseHp: 180,
    goldCost: 8,
    woodCost: 10,
    foodCost: 0,
    buildDays: 0,
    maxPerBase: 12,
    requiredMainHallLevel: 1,
    description: 'Gây sát thương lớn khi quân địch giẫm phải.',
    effectLabel: (lvl) => `${[90, 170, 280][Math.min(2, Math.max(0, lvl - 1))]} sát thương nổ bẫy`,
  },
  road: {
    type: 'road',
    name: 'Đường Đất',
    shortName: 'Đường',
    category: 'defense',
    spanCols: 1,
    spanRows: 1,
    maxLevel: 1,
    baseHp: 120,
    goldCost: 2,
    woodCost: 1,
    foodCost: 0,
    buildDays: 0,
    maxPerBase: 80,
    requiredMainHallLevel: 1,
    description: 'Lối đi đất nện nối liền các công trình trong căn cứ.',
    effectLabel: () => 'Kết nối giao thông nội thành',
  },
  market: {
    type: 'market',
    name: 'Chợ Phiên',
    shortName: 'Chợ',
    category: 'economy',
    spanCols: 3,
    spanRows: 3,
    maxLevel: 3,
    baseHp: 520,
    goldCost: 50,
    woodCost: 40,
    foodCost: 0,
    buildDays: 1,
    maxPerBase: 1,
    requiredMainHallLevel: 1,
    description: 'Bán ra lương thực, binh khí, sản vật săn bắt và tổ chức đấu giá hàng tháng.',
    effectLabel: (lvl) =>
      lvl >= 3
        ? '+25% giá bán & giảm 30% nghi ngờ giao dịch'
        : lvl === 2
        ? '+12% giá bán & mở bán binh khí'
        : 'Bán sản vật & Đấu giá 1 lần/tháng',
  },
};

export interface ForagedItemSpec {
  id: string;
  name: string;
  rare: boolean;
  basePrice: number;
  description: string;
}

export const FORAGED_ITEM_CATALOG: ForagedItemSpec[] = [
  { id: 'thao_duoc', name: 'Thảo Dược Rừng Sâu', rare: false, basePrice: 18, description: 'Cây thuốc quý hái trên sườn núi Thanh Hóa.' },
  { id: 'mat_ong_rung', name: 'Mật Ong Rừng', rare: false, basePrice: 24, description: 'Mật ong rừng nguyên chất ngọt thanh.' },
  { id: 'da_thu', name: 'Da Thú Rừng', rare: false, basePrice: 32, description: 'Da thú săn được dùng làm giáp da hoặc trao đổi.' },
  { id: 'nhung_huou', name: 'Nhung Hươu Lam Sơn', rare: true, basePrice: 90, description: 'Vật phẩm hiếm rất được giới thương nhân săn đón.' },
  { id: 'nhan_sam', name: 'Nhân Sâm Cổ Thụ', rare: true, basePrice: 130, description: 'Nhân sâm trăm năm mọc sâu trong đại ngàn.' },
  { id: 'ngoc_bich', name: 'Ngọc Bích Cổ Vật', rare: true, basePrice: 175, description: 'Bảo vật cổ lưu lạc trong rừng rậm.' },
  { id: 'tram_huong', name: 'Trầm Hương Kỳ Nam', rare: true, basePrice: 220, description: 'Cực phẩm quý hiếm có giá trị đấu giá cực cao.' },
];

export function getBuildableHalfRadius(mainHallLevel: number): number {
  if (mainHallLevel >= 4) return 36;
  if (mainHallLevel === 3) return 28;
  if (mainHallLevel === 2) return 22;
  return 16;
}

export interface MainHallUpgradeReq {
  type: BaseBuildingType;
  count: number;
  minLevel: number;
  requireRepaired?: boolean;
}

export function getMainHallUpgradeRequirements(nextLevel: number): MainHallUpgradeReq[] {
  switch (nextLevel) {
    case 1:
      return [
        { type: 'food_storage', count: 1, minLevel: 1, requireRepaired: true },
        { type: 'armory', count: 1, minLevel: 1, requireRepaired: true },
      ];
    case 2:
      return [
        { type: 'house', count: 2, minLevel: 1 },
        { type: 'farm', count: 1, minLevel: 1 },
        { type: 'barracks', count: 1, minLevel: 1 },
      ];
    case 3:
      return [
        { type: 'house', count: 3, minLevel: 2 },
        { type: 'farm', count: 2, minLevel: 2 },
        { type: 'forge', count: 1, minLevel: 1 },
        { type: 'barracks', count: 1, minLevel: 2 },
      ];
    case 4:
      return [
        { type: 'house', count: 4, minLevel: 2 },
        { type: 'farm', count: 2, minLevel: 2 },
        { type: 'forge', count: 2, minLevel: 2 },
        { type: 'barracks', count: 1, minLevel: 3 },
        { type: 'watchtower', count: 2, minLevel: 2 },
      ];
    default:
      return [];
  }
}

export function checkMainHallUpgradeRequirements(
  buildings: Array<{ type: BaseBuildingType; level: number; status: string; hp?: number; maxHp?: number }>,
  nextLevel: number
): Array<{ req: MainHallUpgradeReq; current: number; met: boolean }> {
  const reqs = getMainHallUpgradeRequirements(nextLevel);
  return reqs.map((req) => {
    const current = buildings.filter(
      (b) =>
        b.status !== 'destroyed' &&
        b.type === req.type &&
        b.level >= req.minLevel &&
        (!req.requireRepaired || (b.hp ?? 1) >= (b.maxHp ?? 1))
    ).length;
    return { req, current, met: current >= req.count };
  });
}

export const BUILDING_BUILD_ORDER: BaseBuildingType[] = [
  'farm',
  'forge',
  'food_storage',
  'armory',
  'house',
  'barracks',
  'watchtower',
  'wall',
  'gate',
  'spike_trap',
];

export function getBuildingMaxHp(type: BaseBuildingType, level: number): number {
  const safeLevel = Math.max(1, level);
  if (type === 'wall') {
    return [550, 1000, 1600][Math.min(2, safeLevel - 1)];
  }
  if (type === 'gate') {
    return [850, 1500, 2400][Math.min(2, safeLevel - 1)];
  }
  const spec = BASE_BUILDING_CATALOG[type];
  return Math.round(spec.baseHp * (1 + (safeLevel - 1) * 0.45));
}

export function getBuildingRepairCost(
  type: BaseBuildingType,
  hp: number,
  maxHp: number
): { goldCost: number; woodCost: number } {
  const spec = BASE_BUILDING_CATALOG[type];
  const missingRatio = Math.max(0.05, (maxHp - hp) / Math.max(1, maxHp));
  return {
    goldCost: Math.max(2, Math.ceil(spec.goldCost * 0.5 * missingRatio)),
    woodCost: Math.max(2, Math.ceil(spec.woodCost * 0.5 * missingRatio)),
  };
}

export function getUpgradeCost(
  type: BaseBuildingType,
  currentLevel: number
): { gold: number; wood: number; food: number; days: number } {
  const spec = BASE_BUILDING_CATALOG[type];
  const factor = Math.max(1, currentLevel);
  if (type === 'main_hall') {
    const table: Record<number, { gold: number; wood: number; food: number; days: number }> = {
      0: { gold: 40, wood: 30, food: 0, days: 1 },
      1: { gold: 120, wood: 80, food: 0, days: 5 },
      2: { gold: 260, wood: 180, food: 0, days: 10 },
      3: { gold: 450, wood: 320, food: 0, days: 16 },
    };
    return table[currentLevel] ?? { gold: 120 * factor, wood: 80 * factor, food: 0, days: 5 + factor * 4 };
  }
  // Cấp 1 xây nhanh (1 ngày); các lần nâng cấp sau (Lv.2 -> 4) lâu dần theo quy mô công trình
  const upgradeDaysByLevel = [3, 6, 10];
  const baseDays = spec.buildDays > 0 ? upgradeDaysByLevel[Math.min(2, Math.max(0, currentLevel - 1))] : 1;
  return {
    gold: Math.round(spec.goldCost * (1 + factor * 0.75)),
    wood: Math.round(spec.woodCost * (1 + factor * 0.75)),
    food: Math.round(spec.foodCost * (1 + factor * 0.5)),
    days: baseDays,
  };
}

export function getFarmMaxWorkers(level: number): number {
  return [15, 25, 35, 50][Math.min(3, Math.max(0, level - 1))];
}

export function getForgeSmithsNeeded(level: number): number {
  return [4, 6, 8, 12][Math.min(3, Math.max(0, level - 1))];
}

export function getBarracksTrainingSpec(
  layout: RegionLayout | undefined,
  generals?: General[]
): {
  level: number;
  baseMaxBatch: number;
  bonusBatch: number;
  maxBatch: number;
  daysReduction: number;
} {
  const activeBarracks = (layout?.buildings ?? []).filter(
    (b: BaseBuilding) => b.type === 'barracks' && b.status === 'active'
  );
  const maxLvl = activeBarracks.reduce((m: number, b: BaseBuilding) => Math.max(m, b.level || 1), 0);
  if (maxLvl <= 0) return { level: 0, baseMaxBatch: 50, bonusBatch: 0, maxBatch: 50, daysReduction: 0 };
  const capTable = [60, 80, 100, 140];
  const idx = Math.min(3, Math.max(0, maxLvl - 1));
  const baseMaxBatch = capTable[idx];
  let bonusBatch = 0;
  if (generals && generals.length > 0) {
    for (const b of activeBarracks) {
      if (!b.supervisorGeneralId) continue;
      const sup = generals.find((g) => g.id === b.supervisorGeneralId && !g.isDeceased);
      if (sup) {
        bonusBatch = Math.max(bonusBatch, getSupervisorBuildingBuff('barracks', sup).barracksBonusBatch);
      }
    }
  }
  return {
    level: maxLvl,
    baseMaxBatch,
    bonusBatch,
    maxBatch: baseMaxBatch + bonusBatch,
    daysReduction: idx + 1,
  };
}

export function getForgeOrderSpec(level: number, supervisor?: General | boolean | null) {
  const baseBatch = [10, 18, 28, 42][Math.min(3, Math.max(0, level - 1))];
  const costMult = level >= 4 ? 0.75 : level >= 2 ? 0.9 : 1;
  const supervisorObj = typeof supervisor === 'object' ? supervisor : null;
  const buff = supervisorObj ? getSupervisorBuildingBuff('forge', supervisorObj) : null;
  const batch = buff
    ? baseBatch + buff.forgeBonusBatch
    : baseBatch;
  const oreCost = Math.max(1, Math.round(baseBatch * costMult));
  const goldCost = Math.max(1, Math.round(baseBatch * 1.5 * costMult));
  const smithsNeeded = getForgeSmithsNeeded(level);
  const totalDays = buff
    ? Math.max(2, 4 - buff.forgeDaysSaved)
    : supervisor === true
      ? 3
      : 4;
  const dailySuspicion = buff
    ? Number(Math.max(0.15, 0.4 - buff.forgeSuspicionReduction).toFixed(2))
    : Number((supervisor === true ? 0.3 : 0.4).toFixed(2));
  return { batch, oreCost, goldCost, smithsNeeded, totalDays, dailySuspicion };
}

export function getBasePopulationCap(layout: RegionLayout | undefined): number {
  if (!layout) return 400;
  const active = layout.buildings.filter((b: BaseBuilding) => b.status !== 'destroyed' && b.status !== 'building');
  const mainHall = layout.buildings.find((b: BaseBuilding) => b.type === 'main_hall' && b.status !== 'destroyed');
  const mainLevel = mainHall?.level ?? 1;
  const houseCapTable = [40, 85, 140];
  let housesCap = 0;
  for (const b of active) {
    if (b.type === 'house') {
      housesCap += houseCapTable[Math.min(2, Math.max(0, b.level - 1))];
    }
  }
  return 280 + mainLevel * 80 + housesCap;
}

export function getBaseStorageCaps(layout: RegionLayout | undefined): { foodCap: number; materialCap: number } {
  if (!layout) return { foodCap: 4500, materialCap: 700 };
  const active = layout.buildings.filter((b: BaseBuilding) => b.status !== 'destroyed' && b.status !== 'building');
  const foodCapTable = [2000, 4500, 8000];
  const matCapTable = [300, 700, 1400];
  let foodBonus = 0;
  let matBonus = 0;
  for (const b of active) {
    if (b.type === 'food_storage') {
      foodBonus += foodCapTable[Math.min(2, Math.max(0, b.level - 1))];
    } else if (b.type === 'armory') {
      matBonus += matCapTable[Math.min(2, Math.max(0, b.level - 1))];
    }
  }
  return {
    foodCap: 2500 + foodBonus,
    materialCap: 400 + matBonus,
  };
}
