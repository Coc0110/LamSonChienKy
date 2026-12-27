import type { StateCreator } from 'zustand';
import type { GameStore } from './types';
import type {
  AmbushBattleState,
  BaseBuilding,
  BaseBuildingType,
  DefenseBattleState,
  RegionLayout,
  SiegeBattleState,
} from '../../types/region';
import {
  BASE_BUILDING_CATALOG,
  FORAGED_ITEM_CATALOG,
  buildingSupportsSupervisor,
  checkMainHallUpgradeRequirements,
  getBaseStorageCaps,
  getBuildingMaxHp,
  getBuildingRepairCost,
  getFarmMaxWorkers,
  getForgeOrderSpec,
  getSupervisorBuildingBuff,
  getUpgradeCost,
} from '../../data/regionBuildings';
import { isHarvestDay, rollSeasonClimate, rollFarmMicroEvent } from '../../utils/harvestSeasons';
import {
  EMPTY_ROSTER,
  buildLayersFromRoster,
  getCityTrainedRoster,
  mergeTrainedRoster,
  rosterTotal,
  takeFromTrainedRoster,
} from '../../utils/armyCompositionUtils';
import { getCalendarAbsDay } from '../../utils/timelineUtils';
import type { ArmyRosterCounts } from '../../types/armyFormation';
import { deductWeaponsFromPool } from './militarySlice';
import { applyLocalizedSuspicion } from '../../utils/suspicionUtils';
import { canPlaceOnRegionGrid, generateEnemyCityLayout, generateLamSonStarterLayout } from '../../utils/regionLayoutGenerator';
import { isThanhHoaBuildable } from '../../utils/thanhHoa3DTerrain';
import { coordToCell, getGridTerrain } from '../../data/terrainGrid';
import { createSiegeBattle } from '../../utils/siegeCombatEngine';
import { createAmbushBattle } from '../../utils/ambushCombatEngine';
import { createDefenseBattle } from '../../utils/defenseCombatEngine';
import { useUIStore } from '../uiStore';
import { notify } from '../dialogStore';
import { INITIAL_CITIES } from '../../data/mapData';
import { PRE_UPRISING_QUESTS } from '../../data/quests';
import { sounds } from '../../utils/soundEffects';

export interface BaseAutomationConfig {
  dayNightLock: 'auto' | 'day' | 'night';
  autoClean: boolean;
  autoRefugees: boolean;
  autoTrain: boolean;
}

export interface SpawnedBush {
  id: string;
  col: number;
  row: number;
  wx: number;
  wz: number;
}

export interface ForagedInventoryItem {
  uid: string;
  itemId: string;
  name: string;
  rare: boolean;
  basePrice: number;
}

export interface WatchtowerScoutTask {
  targetId: string;
  targetName: string;
  totalDays: number;
  daysRemaining: number;
}

export interface WatchtowerNormalHuntTask {
  tier: 1 | 2 | 3;
  totalDays: number;
  daysRemaining: number;
}

export interface WatchtowerRareHuntTask {
  leaderGeneralId: string;
  leaderName: string;
  totalDays: number;
  daysRemaining: number;
}

export interface PendingMingRaid {
  cityId: string;
  cityName: string;
  sourceName: string;
  sourceCityId?: string;
  enemyTroops: number;
}

export interface CampaignStats {
  raidsRepelled: number;
  siegesAttempted: number;
  citiesCaptured: number;
  buildingsConstructed: number;
  questsClaimed: number;
}

export interface UprisingResult {
  rank: 'S' | 'A' | 'B' | 'C';
  title: string;
  score: number;
  troops: number;
  eliteTroops: number;
  food: number;
  weapons: number;
  scoutedCount: number;
  citiesCaptured: number;
  raidsRepelled: number;
  dateStr: string;
}

export interface RegionSlice {
  regionLayouts: Record<string, RegionLayout>;
  clearedTerrainKeys: Record<string, string[]>; // cityId -> array of "col,row" cleared keys
  baseAutomation: Record<string, BaseAutomationConfig>;
  bushes: Record<string, SpawnedBush[]>;
  bushNextSpawnDay: Record<string, number>;
  scoutedRegionIds: Record<string, number>; // cityId -> day last scouted
  activeWatchtowerScouts: Record<string, WatchtowerScoutTask>; // watchtowerId -> active scout task
  defenseFormationIds: Record<string, string[]>; // cityId -> formationIds assigned to defense
  foragedInventory: ForagedInventoryItem[];
  watchtowerLastForageDay: Record<string, number>;
  lastAuctionMonthKey: string | null;
  activeSiegeBattle: SiegeBattleState | null;
  activeAmbushBattle: AmbushBattleState | null;
  activeDefenseBattle: DefenseBattleState | null;

  getOrCreateRegionLayout: (cityId: string) => RegionLayout;
  placeBaseBuilding: (
    cityId: string,
    type: BaseBuildingType,
    col: number,
    row: number,
    rotation?: 0 | 1 | 2 | 3
  ) => { success: boolean; message: string; building?: BaseBuilding };
  upgradeBaseBuilding: (
    cityId: string,
    buildingId: string
  ) => { success: boolean; message: string };
  moveBaseBuilding: (
    cityId: string,
    buildingId: string,
    newCol: number,
    newRow: number,
    rotation?: 0 | 1 | 2 | 3
  ) => { success: boolean; message: string };
  demolishBaseBuilding: (
    cityId: string,
    buildingId: string
  ) => { success: boolean; message: string };
  assignBuildingSupervisor: (
    cityId: string,
    buildingId: string,
    generalId: string | null
  ) => { success: boolean; message: string };
  repairBaseBuilding: (
    cityId: string,
    buildingId: string
  ) => { success: boolean; message: string };
  promoteToEliteTroops: (
    cityId: string,
    count: number
  ) => { success: boolean; message: string };
  tickRegionConstruction: () => void;
  markRegionScouted: (cityId: string) => void;
  startWatchtowerScout: (
    watchtowerId: string,
    targetId: string,
    targetName: string,
    days: number
  ) => { success: boolean; message: string };
  setRegionLayout: (cityId: string, layout: RegionLayout) => void;
  completeTerrainClearing: (cityId: string, key: string, kind: 'chop_tree' | 'clear_forest') => void;
  setBaseAutomation: (cityId: string, patch: Partial<BaseAutomationConfig>) => void;
  clearBush: (cityId: string, bushId: string) => void;
  tickBaseAutomationAndBushes: (day: number) => void;
  toggleDefenseFormation: (cityId: string, formationId: string) => void;
  activeNormalHunt: Record<string, WatchtowerNormalHuntTask>;
  activeRareHunt: Record<string, WatchtowerRareHuntTask>;
  watchtowerLastRareHuntDay: Record<string, number>;
  pendingMingRaid: PendingMingRaid | null;
  suspicionRateMultiplier: number;
  evacuationDaysRemaining: number;
  evacuationLastActionDay: number;
  zeroFoodDays: number;
  lowMoraleDays: number;
  defeatReason: string | null;
  uprisingResult: UprisingResult | null;
  claimedQuestIds: string[];
  campaignStats: CampaignStats;
  claimQuestReward: (questId: string) => { success: boolean; message: string };
  chooseMingRaidResponse: (choice: 'ambush' | 'defense' | 'evacuate') => void;
  retreatAmbushToDefense: (liveBattle?: AmbushBattleState) => void;
  performEvacuationAction: (action: 'forage' | 'skirmish' | 'rest') => { success: boolean; message: string };
  triggerPreUprisingVictory: () => { success: boolean; message: string };
  craftWeaponAtForge3D: (
    cityId: string,
    forgeId: string,
    weaponType: 'sword' | 'bow' | 'spear' | 'armor',
    quantity?: number
  ) => { success: boolean; message: string };
  cancelForgeOrder3D: (cityId: string, forgeId: string) => { success: boolean; message: string };
  toggleFarm3DActive: (cityId: string, farmId: string) => { success: boolean; message: string };
  setFarmTargetWorkers: (cityId: string, farmId: string, targetWorkers: number) => void;
  startWatchtowerNormalHunt: (
    cityId: string,
    watchtowerId: string,
    tier: 1 | 2 | 3
  ) => { success: boolean; message: string };
  startWatchtowerRareHunt: (
    cityId: string,
    watchtowerId: string,
    leaderGeneralId: string
  ) => { success: boolean; message: string };
  buyFromDistrictMarket: (
    cityId: string,
    good: 'wood' | 'ironOre' | 'food',
    amount: number
  ) => { success: boolean; message: string };
  forageFromWatchtower: (
    watchtowerId: string,
    watchtowerLevel: number,
    mode?: 'gather' | 'hunt' | 'treasure'
  ) => { success: boolean; message: string; item?: ForagedInventoryItem };
  sellForagedItem: (uid: string, cityId: string) => { success: boolean; message: string };
  sellBaseResourceAtMarket: (
    cityId: string,
    kind: 'food' | 'swords' | 'spears' | 'bows',
    amount: number
  ) => { success: boolean; message: string };
  sellMarketGoods: (
    cityId: string,
    payload: {
      kind: 'item' | 'food' | 'wood' | 'ironOre' | 'swords' | 'spears' | 'bows';
      itemId?: string;
      amount: number;
      askPrice: number;
    }
  ) => { success: boolean; message: string };
  runMarketAuction: (
    cityId: string,
    payload: {
      kind: 'item' | 'food' | 'wood' | 'ironOre' | 'swords' | 'spears' | 'bows';
      uid?: string;
      itemId?: string;
      amount?: number;
      startPrice: number;
      bidStep: number;
      targetPrice: number;
    }
  ) => { success: boolean; message: string };

  startSiege3D: (targetCityId: string, formationId: string) => void;
  resolveSiege3D: (finalState: SiegeBattleState) => void;
  closeSiege3D: (liveBattle?: SiegeBattleState) => void;

  startAmbush3D: (formationId: string, districtName: string, mingTroops: number, mingFormationId?: string, mingSupplyCut?: boolean, sourceCityId?: string) => void;
  resolveAmbush3D: (finalState: AmbushBattleState) => void;

  startDefense3D: (cityId: string, mingAttackTroops: number, sourceCityId?: string) => void;
  resolveDefense3D: (finalState: DefenseBattleState) => void;
}

function createInitialRegionLayouts(): Record<string, RegionLayout> {
  const map: Record<string, RegionLayout> = {};
  for (const city of INITIAL_CITIES) {
    if (city.faction === 'lam_son' || city.hasBase) {
      map[city.id] = generateLamSonStarterLayout(city.id);
    } else {
      map[city.id] = generateEnemyCityLayout(city);
    }
  }
  return map;
}

export const createRegionSlice: StateCreator<GameStore, [], [], RegionSlice> = (set, get) => ({
  regionLayouts: createInitialRegionLayouts(),
  clearedTerrainKeys: {},
  baseAutomation: {},
  bushes: {},
  bushNextSpawnDay: {},
  scoutedRegionIds: {},
  activeWatchtowerScouts: {},
  activeNormalHunt: {},
  activeRareHunt: {},
  watchtowerLastRareHuntDay: {},
  pendingMingRaid: null,
  suspicionRateMultiplier: 1,
  evacuationDaysRemaining: 0,
  evacuationLastActionDay: -1,
  zeroFoodDays: 0,
  lowMoraleDays: 0,
  defeatReason: null,
  uprisingResult: null,
  claimedQuestIds: [],
  campaignStats: {
    raidsRepelled: 0,
    siegesAttempted: 0,
    citiesCaptured: 0,
    buildingsConstructed: 0,
    questsClaimed: 0,
  },
  defenseFormationIds: {},
  foragedInventory: [],
  watchtowerLastForageDay: {},
  lastAuctionMonthKey: null,
  activeSiegeBattle: null,
  activeAmbushBattle: null,
  activeDefenseBattle: null,

  getOrCreateRegionLayout: (cityId: string) => {
    const existing = get().regionLayouts[cityId];
    if (existing) return existing;

    const city = get().cities.find((c) => c.id === cityId);
    const generated =
      city && city.faction !== 'lam_son' && !city.hasBase
        ? generateEnemyCityLayout(city)
        : generateLamSonStarterLayout(cityId);

    set((state) => ({
      regionLayouts: {
        ...state.regionLayouts,
        [cityId]: generated,
      },
    }));
    return generated;
  },

  placeBaseBuilding: (cityId, type, col, row, rotation = 0) => {
    const state = get();
    if (state.evacuationDaysRemaining > 0) {
      return {
        success: false,
        message: `Căn cứ đang sơ tán lên Chí Linh (còn ${state.evacuationDaysRemaining} ngày), không thể xây dựng!`,
      };
    }
    const layout = state.getOrCreateRegionLayout(cityId);
    const spec = BASE_BUILDING_CATALOG[type];
    const effSpanCols = rotation % 2 === 1 ? spec.spanRows : spec.spanCols;
    const effSpanRows = rotation % 2 === 1 ? spec.spanCols : spec.spanRows;

    const mainHall = layout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed');
    const mainHallLvl = mainHall?.level ?? 0;

    if (mainHallLvl < spec.requiredMainHallLevel) {
      return {
        success: false,
        message: `Cần Đại Bản Doanh cấp ${spec.requiredMainHallLevel} để xây ${spec.name}!`,
      };
    }

    const currentCount = layout.buildings.filter((b) => b.type === type && b.status !== 'destroyed').length;
    if (currentCount >= spec.maxPerBase) {
      return {
        success: false,
        message: `Đã đạt giới hạn tối đa ${spec.maxPerBase} ${spec.name} trong căn cứ!`,
      };
    }

    const baseCity = state.cities.find((c) => c.id === cityId);
    const cityBushes = state.bushes?.[cityId] ?? [];
    const placeOpts = {
      allowOutside: true,
      basePctX: baseCity?.x ?? 50.8,
      basePctY: baseCity?.y ?? 47.6,
      bushes: cityBushes,
    };

    if (!canPlaceOnRegionGrid(layout.buildings, col, row, effSpanCols, effSpanRows, undefined, placeOpts)) {
      const noBushOk = canPlaceOnRegionGrid(layout.buildings, col, row, effSpanCols, effSpanRows, undefined, {
        allowOutside: true,
        basePctX: baseCity?.x ?? 50.8,
        basePctY: baseCity?.y ?? 47.6,
      });
      return {
        success: false,
        message: noBushOk
          ? 'Vướng bụi cây! Hãy bấm vào bụi cây để phái lính dọn sạch trước khi xây.'
          : 'Vị trí bị vướng công trình khác hoặc nằm trên mặt nước / ngoài Thanh Hóa!',
      };
    }

    if (
      state.resources.gold < spec.goldCost ||
      (state.resources.wood ?? 0) < spec.woodCost ||
      state.resources.food < spec.foodCost
    ) {
      return {
        success: false,
        message: `Không đủ tài nguyên! Cần ${spec.goldCost} vàng, ${spec.woodCost} gỗ${spec.foodCost > 0 ? ` và ${spec.foodCost} lương` : ''}.`,
      };
    }

    const maxHp = getBuildingMaxHp(type, 1);
    const isInstant = spec.buildDays <= 0;
    const newBuilding: BaseBuilding = {
      id: `${cityId}_${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      type,
      level: 1,
      col,
      row,
      spanCols: effSpanCols,
      spanRows: effSpanRows,
      hp: maxHp,
      maxHp,
      status: isInstant ? 'active' : 'building',
      buildDaysRemaining: isInstant ? 0 : spec.buildDays,
      rotation,
    };

    set((s) => ({
      resources: {
        ...s.resources,
        gold: s.resources.gold - spec.goldCost,
        wood: Math.max(0, (s.resources.wood ?? 0) - spec.woodCost),
        food: s.resources.food - spec.foodCost,
      },
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: [...layout.buildings, newBuilding],
        },
      },
      campaignStats: {
        ...s.campaignStats,
        buildingsConstructed: (s.campaignStats?.buildingsConstructed ?? 0) + 1,
      },
    }));
    sounds.playClick();

    return {
      success: true,
      message: isInstant
        ? `Đã dựng xong ${spec.name}!`
        : `Đang khởi công ${spec.name} (${spec.buildDays} ngày).`,
      building: newBuilding,
    };
  },

  upgradeBaseBuilding: (cityId, buildingId) => {
    const state = get();
    if (state.evacuationDaysRemaining > 0) {
      return {
        success: false,
        message: `Căn cứ đang sơ tán lên Chí Linh (còn ${state.evacuationDaysRemaining} ngày), không thể nâng cấp!`,
      };
    }
    const layout = state.getOrCreateRegionLayout(cityId);
    const target = layout.buildings.find((b) => b.id === buildingId);
    if (!target) {
      return { success: false, message: 'Không tìm thấy công trình!' };
    }
    if (target.status !== 'active') {
      return { success: false, message: 'Công trình đang thi công hoặc đã bị phá hủy!' };
    }

    const spec = BASE_BUILDING_CATALOG[target.type];
    if (target.level >= spec.maxLevel) {
      return { success: false, message: `${spec.name} đã đạt cấp tối đa (${spec.maxLevel})!` };
    }

    if (target.type === 'main_hall') {
      const checks = checkMainHallUpgradeRequirements(layout.buildings, target.level + 1);
      const missing = checks.filter((c) => !c.met);
      if (missing.length > 0) {
        const first = missing[0];
        const reqName = BASE_BUILDING_CATALOG[first.req.type].name;
        if (first.req.requireRepaired) {
          return {
            success: false,
            message: `Chưa đủ điều kiện lên Cấp ${target.level + 1}! Cần sửa chữa nguyên vẹn ${reqName} trước.`,
          };
        }
        return {
          success: false,
          message: `Chưa đủ điều kiện lên Cấp ${target.level + 1}! Cần ${first.req.count} ${reqName} (Lv.${first.req.minLevel}+), hiện có ${first.current}.`,
        };
      }
    }

    const mainHall = layout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed');
    const mainHallLvl = mainHall?.level ?? 0;
    if (target.type !== 'main_hall' && target.level + 1 > mainHallLvl) {
      return {
        success: false,
        message: `Cần nâng Đại Bản Doanh lên cấp ${target.level + 1} trước!`,
      };
    }

    const cost = getUpgradeCost(target.type, target.level);
    if (
      state.resources.gold < cost.gold ||
      (state.resources.wood ?? 0) < cost.wood ||
      state.resources.food < cost.food
    ) {
      return {
        success: false,
        message: `Không đủ tài nguyên nâng cấp! Cần ${cost.gold} vàng, ${cost.wood} gỗ${cost.food > 0 ? ` và ${cost.food} lương` : ''}.`,
      };
    }

    set((s) => ({
      resources: {
        ...s.resources,
        gold: s.resources.gold - cost.gold,
        wood: Math.max(0, (s.resources.wood ?? 0) - cost.wood),
        food: s.resources.food - cost.food,
      },
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === buildingId
              ? {
                  ...b,
                  status: 'upgrading',
                  buildDaysRemaining: cost.days,
                }
              : b
          ),
        },
      },
    }));

    return {
      success: true,
      message: `Đang nâng cấp ${spec.name} lên cấp ${target.level + 1} (${cost.days} ngày).`,
    };
  },

  moveBaseBuilding: (cityId, buildingId, newCol, newRow, rotation) => {
    const layout = get().getOrCreateRegionLayout(cityId);
    const target = layout.buildings.find((b) => b.id === buildingId);
    if (!target) {
      return { success: false, message: 'Không tìm thấy công trình!' };
    }
    const nextRot: 0 | 1 | 2 | 3 = rotation !== undefined ? rotation : target.rotation ?? 0;
    const baseSpec = BASE_BUILDING_CATALOG[target.type];
    const effSpanCols = nextRot % 2 === 1 ? baseSpec.spanRows : baseSpec.spanCols;
    const effSpanRows = nextRot % 2 === 1 ? baseSpec.spanCols : baseSpec.spanRows;
    const baseCity = get().cities.find((c) => c.id === cityId);
    const cityBushes = get().bushes?.[cityId] ?? [];
    const moveOpts = {
      allowOutside: true,
      basePctX: baseCity?.x ?? 50.8,
      basePctY: baseCity?.y ?? 47.6,
      bushes: cityBushes,
    };
    if (!canPlaceOnRegionGrid(layout.buildings, newCol, newRow, effSpanCols, effSpanRows, buildingId, moveOpts)) {
      const noBushOk = canPlaceOnRegionGrid(layout.buildings, newCol, newRow, effSpanCols, effSpanRows, buildingId, {
        allowOutside: true,
        basePctX: baseCity?.x ?? 50.8,
        basePctY: baseCity?.y ?? 47.6,
      });
      return {
        success: false,
        message: noBushOk
          ? 'Vướng bụi cây! Hãy bấm vào bụi cây để phái lính dọn sạch trước khi di dời tới đây.'
          : target.type === 'main_hall'
          ? 'Không thể di dời Nhà Chính ra quá xa khiến công trình đã xây nằm ngoài phạm vi!'
          : 'Vị trí mới bị vướng công trình khác, nằm trên mặt nước hoặc vượt phạm vi Nhà Chính!',
      };
    }

    set((s) => ({
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === buildingId
              ? { ...b, col: newCol, row: newRow, spanCols: effSpanCols, spanRows: effSpanRows, rotation: nextRot }
              : b
          ),
        },
      },
    }));
    return { success: true, message: 'Đã di chuyển công trình!' };
  },

  demolishBaseBuilding: (cityId, buildingId) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const target = layout.buildings.find((b) => b.id === buildingId);
    if (!target) return { success: false, message: 'Không tìm thấy công trình!' };
    if (target.type === 'main_hall') {
      return { success: false, message: 'Không thể tự phá hủy Đại Bản Doanh!' };
    }

    const smithsToReturn = target.type === 'forge' ? (target.activeForgeOrder?.assignedSmiths ?? 0) : 0;

    set((s) => {
      const nextScouts = { ...s.activeWatchtowerScouts };
      const nextNormal = { ...s.activeNormalHunt };
      const nextRare = { ...s.activeRareHunt };
      if (target.type === 'watchtower') {
        delete nextScouts[buildingId];
        delete nextNormal[buildingId];
        delete nextRare[buildingId];
      }
      return {
        cities: smithsToReturn > 0
          ? s.cities.map((c) => {
              if (c.id !== cityId || !c.population) return c;
              const ret = Math.min(c.population.forgeLaborers, smithsToReturn);
              return {
                ...c,
                population: {
                  ...c.population,
                  forgeLaborers: Math.max(0, c.population.forgeLaborers - ret),
                  idleLaborers: c.population.idleLaborers + ret,
                },
              };
            })
          : s.cities,
        activeWatchtowerScouts: nextScouts,
        activeNormalHunt: nextNormal,
        activeRareHunt: nextRare,
        regionLayouts: {
          ...s.regionLayouts,
          [cityId]: {
            ...layout,
            buildings: layout.buildings.filter((b) => b.id !== buildingId),
          },
        },
      };
    });
    return { success: true, message: `Đã tháo dỡ ${BASE_BUILDING_CATALOG[target.type].name}.` };
  },

  assignBuildingSupervisor: (cityId, buildingId, generalId) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const target = layout.buildings.find((b) => b.id === buildingId);
    if (!target) return { success: false, message: 'Không tìm thấy công trình!' };
    if (generalId && !buildingSupportsSupervisor(target.type)) {
      return { success: false, message: 'Công trình này không cần cắt cử tướng giám sát.' };
    }

    if (generalId) {
      const gen = state.generals.find((g) => g.id === generalId && g.unlocked);
      if (!gen) return { success: false, message: 'Vị tướng này chưa sẵn sàng!' };

      const busyInField = state.formations.some(
        (f) =>
          f.faction !== 'ming' &&
          f.status !== 'idle' &&
          f.status !== 'stationed' &&
          (f.commanderGeneralId === generalId || f.assignedGeneralIds.includes(generalId))
      );
      if (busyInField) {
        return { success: false, message: `${gen.name} đang xuất trận ngoài bản đồ, không thể giám sát công trình!` };
      }
      if (Object.values(state.activeRareHunt ?? {}).some((h) => h.leaderGeneralId === generalId)) {
        return { success: false, message: `${gen.name} đang dẫn đội đi săn Bảo Vật Hiếm!` };
      }
      if (state.cities.some((c) => c.training?.generalId === generalId)) {
        return { success: false, message: `${gen.name} đang chủ trì thao luyện tân binh tại căn cứ!` };
      }

      // Đảm bảo 1 tướng chỉ giám sát 1 công trình tại một thời điểm
      const nextLayouts: Record<string, RegionLayout> = {};
      for (const [cid, lay] of Object.entries(state.regionLayouts)) {
        nextLayouts[cid] = {
          ...lay,
          buildings: lay.buildings.map((b) => {
            if (cid === cityId && b.id === buildingId) {
              return { ...b, supervisorGeneralId: generalId };
            }
            if (b.supervisorGeneralId === generalId) {
              return { ...b, supervisorGeneralId: null };
            }
            return b;
          }),
        };
      }
      set({ regionLayouts: nextLayouts });
      return {
        success: true,
        message: `Đã cắt cử ${gen.name} giám sát ${BASE_BUILDING_CATALOG[target.type].name}.`,
      };
    }

    set((s) => ({
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === buildingId ? { ...b, supervisorGeneralId: null } : b
          ),
        },
      },
    }));
    return { success: true, message: 'Đã rút tướng giám sát khỏi công trình.' };
  },

  repairBaseBuilding: (cityId, buildingId) => {
    const state = get();
    if (
      state.evacuationDaysRemaining > 0 ||
      (state.warRoomSession && state.warRoomSession.outcome === 'ongoing')
    ) {
      return {
        success: false,
        message: 'Nghĩa quân đang sơ tán hoặc giao chiến — không thể sửa chữa công trình tại Bản doanh lúc này!',
      };
    }
    const layout = state.getOrCreateRegionLayout(cityId);
    const target = layout.buildings.find((b) => b.id === buildingId);
    if (!target) return { success: false, message: 'Không tìm thấy công trình!' };
    if (target.hp >= target.maxHp) {
      return { success: false, message: 'Công trình vẫn đang nguyên vẹn!' };
    }

    const spec = BASE_BUILDING_CATALOG[target.type];
    const { goldCost, woodCost } = getBuildingRepairCost(target.type, target.hp, target.maxHp);

    if (state.resources.gold < goldCost || (state.resources.wood ?? 0) < woodCost) {
      return {
        success: false,
        message: `Không đủ tài nguyên sửa chữa! Cần ${goldCost} vàng và ${woodCost} gỗ.`,
      };
    }

    set((s) => ({
      resources: {
        ...s.resources,
        gold: s.resources.gold - goldCost,
        wood: Math.max(0, (s.resources.wood ?? 0) - woodCost),
      },
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === buildingId
              ? { ...b, hp: b.maxHp, status: b.status === 'destroyed' ? 'active' : b.status }
              : b
          ),
        },
      },
    }));

    return {
      success: true,
      message: `Đã sửa chữa xong ${spec.name} (-${goldCost}V, -${woodCost} gỗ).`,
    };
  },

  promoteToEliteTroops: (cityId, count) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const maxBarracksLvl = layout.buildings
      .filter((b) => b.type === 'barracks' && b.status === 'active')
      .reduce((m, b) => Math.max(m, b.level), 0);

    if (maxBarracksLvl < 3) {
      return { success: false, message: 'Cần Trại Luyện Binh Cấp 3 trở lên để huấn luyện quân Tinh Nhuệ!' };
    }

    let maxDiscount = 0;
    for (const b of layout.buildings) {
      if (b.type === 'barracks' && b.status === 'active' && b.supervisorGeneralId) {
        const sup = state.generals.find((g) => g.id === b.supervisorGeneralId && !g.isDeceased);
        if (sup) {
          maxDiscount = Math.max(maxDiscount, getSupervisorBuildingBuff('barracks', sup).barracksEliteGoldDiscount);
        }
      }
    }
    const batchLimit = maxBarracksLvl >= 4 ? 30 : 15;
    const req = Math.min(batchLimit, Math.max(1, Math.floor(count)));
    const availRegular = Math.max(0, Math.floor(state.resources.troops - (state.resources.eliteTroops ?? 0)));
    if (availRegular < req) {
      return { success: false, message: `Không đủ Binh sĩ thường để thăng cấp (hiện có ${availRegular})!` };
    }

    const goldPerSoldier = Math.max(8, 15 - maxDiscount);
    const goldCost = req * goldPerSoldier;
    const weaponCost = req;
    const totalPoolWeapons = state.resources.swords + state.resources.bows + state.resources.spears;
    if (state.resources.gold < goldCost || totalPoolWeapons < weaponCost) {
      return {
        success: false,
        message: `Cần ${goldCost} vàng và ${weaponCost} khí giới để trang bị cho ${req} Tinh Nhuệ!`,
      };
    }

    const deducted = deductWeaponsFromPool(
      { swords: state.resources.swords, bows: state.resources.bows, spears: state.resources.spears },
      weaponCost
    );

    set((s) => {
      const nextSwords = s.resources.swords - deducted.swords;
      const nextBows = s.resources.bows - deducted.bows;
      const nextSpears = s.resources.spears - deducted.spears;
      return {
        resources: {
          ...s.resources,
          gold: s.resources.gold - goldCost,
          swords: nextSwords,
          bows: nextBows,
          spears: nextSpears,
          weapons: nextSwords + nextBows + nextSpears,
          eliteTroops: (s.resources.eliteTroops ?? 0) + req,
        },
      };
    });

    return {
      success: true,
      message: `Đã tinh tuyển thành công ${req} quân Tinh Nhuệ (-${goldCost}V, -${weaponCost} khí giới)!`,
    };
  },

  tickRegionConstruction: () => {
    const state = get();
    // Khi đang sơ tán lên Chí Linh, mọi hoạt động xây dựng / rèn đúc / canh tác tại căn cứ đều tạm ngưng
    if (state.evacuationDaysRemaining > 0) return;

    const nextLayouts: Record<string, RegionLayout> = {};
    let changed = false;
    let citiesChanged = false;
    let deltaSwords = 0;
    let deltaBows = 0;
    let deltaSpears = 0;
    let deltaClothes = 0;
    let deltaFood = 0;
    const returnedSmithsByCity: Record<string, number> = {};
    const completionMessages: Array<{ kind: 'success' | 'warning'; text: string }> = [];

    const harvestInfo = isHarvestDay(state.day, state.month);
    const seasonClimate = harvestInfo.isHarvest && harvestInfo.season
      ? rollSeasonClimate(harvestInfo.season.id)
      : null;

    const updatedCities = state.cities.map((c) => ({ ...c }));

    for (const [cityId, layout] of Object.entries(state.regionLayouts)) {
      const cityIdx = updatedCities.findIndex((c) => c.id === cityId && c.faction === 'lam_son');
      const isLamSonCity = cityIdx !== -1;
      let layoutChanged = false;

      // Bước A: Xây dựng / Nâng cấp & Lò rèn 3D
      let updatedBuildings = layout.buildings.map((b) => {
        if ((b.status === 'building' || b.status === 'upgrading') && typeof b.buildDaysRemaining === 'number') {
          layoutChanged = true;
          const nextDays = Math.max(0, b.buildDaysRemaining - 1);
          if (nextDays === 0) {
            const nextLevel = b.status === 'upgrading' ? b.level + 1 : b.level;
            const nextMaxHp = getBuildingMaxHp(b.type, nextLevel);
            if (isLamSonCity && b.type === 'main_hall') {
              updatedCities[cityIdx] = {
                ...updatedCities[cityIdx],
                level: Math.max(updatedCities[cityIdx].level || 1, nextLevel),
              };
              citiesChanged = true;
            }
            completionMessages.push({
              kind: 'success',
              text: `${BASE_BUILDING_CATALOG[b.type].name} (Cấp ${nextLevel}) đã hoàn thành!`,
            });
            return {
              ...b,
              level: nextLevel,
              maxHp: nextMaxHp,
              hp: nextMaxHp,
              status: 'active' as const,
              buildDaysRemaining: 0,
            };
          }
          return {
            ...b,
            buildDaysRemaining: nextDays,
          };
        }

        if (isLamSonCity && b.type === 'forge' && b.status === 'active' && b.activeForgeOrder) {
          layoutChanged = true;
          const order = b.activeForgeOrder;
          const nextDays = Math.max(0, order.daysRemaining - 1);
          if (nextDays <= 0) {
            if (order.weaponType === 'sword') deltaSwords += order.quantity;
            else if (order.weaponType === 'bow') deltaBows += order.quantity;
            else if (order.weaponType === 'armor') deltaClothes += order.quantity;
            else deltaSpears += order.quantity;
            returnedSmithsByCity[cityId] = (returnedSmithsByCity[cityId] ?? 0) + (order.assignedSmiths ?? 0);
            const label =
              order.weaponType === 'sword'
                ? 'Kiếm'
                : order.weaponType === 'bow'
                ? 'Cung'
                : order.weaponType === 'armor'
                ? 'Giáp Trụ'
                : 'Giáo';
            completionMessages.push({
              kind: 'success',
              text: `Lò Rèn Lv.${b.level} đã đúc xong +${order.quantity} ${label}!`,
            });
            return { ...b, activeForgeOrder: null };
          }
          return {
            ...b,
            activeForgeOrder: { ...order, daysRemaining: nextDays },
          };
        }

        return b;
      });

      // Hoàn trả thợ rèn về idleLaborers
      if (isLamSonCity && (returnedSmithsByCity[cityId] ?? 0) > 0 && updatedCities[cityIdx].population) {
        const ret = returnedSmithsByCity[cityId];
        const pop = updatedCities[cityIdx].population!;
        const actualReturn = Math.min(pop.forgeLaborers, ret);
        updatedCities[cityIdx] = {
          ...updatedCities[cityIdx],
          population: {
            ...pop,
            forgeLaborers: Math.max(0, pop.forgeLaborers - actualReturn),
            idleLaborers: pop.idleLaborers + actualReturn,
          },
        };
        citiesChanged = true;
      }

      // Bước B: Phân bổ nông đinh & "Ngụ binh ư nông" + tích lũy ngày công thực tế cho Đồn Điền 3D
      if (isLamSonCity && updatedCities[cityIdx].population) {
        const pop = { ...updatedCities[cityIdx].population! };
        let availablePool = pop.idleLaborers + pop.farmLaborers;
        let availableTroopHelpers = pop.combatTroops || 0;
        let totalAssignedFarms = 0;

        updatedBuildings = updatedBuildings.map((b) => {
          if (b.type !== 'farm') return b;
          const activeFarm = b.status === 'active' && !b.farmPaused;
          const levelMax = getFarmMaxWorkers(b.level);
          const cap = activeFarm ? Math.min(levelMax, Math.max(0, b.farmTargetWorkers ?? levelMax)) : 0;
          const takeIdle = Math.min(cap, availablePool);
          availablePool -= takeIdle;
          totalAssignedFarms += takeIdle;

          // Nghĩa binh dự bị phụ canh tác khi thiếu dân (Ngụ binh ư nông, không trừ combatTroops)
          const takeTroop = activeFarm ? Math.min(cap - takeIdle, availableTroopHelpers) : 0;
          availableTroopHelpers -= takeTroop;
          const effWorkers = takeIdle + takeTroop;

          let nextDays = b.farmProgressDays ?? 0;
          let nextWorkerDays = b.farmWorkerDays ?? effWorkers * nextDays;
          let nextLastHarvest = b.lastHarvestYield;
          if (activeFarm && effWorkers > 0) {
            nextDays += 1;
            nextWorkerDays += effWorkers;
          }

          if (harvestInfo.isHarvest && seasonClimate) {
            if (activeFarm && nextWorkerDays > 0) {
              const microEvent = rollFarmMicroEvent();
              const eff = [0.22, 0.25, 0.28, 0.32][Math.min(3, Math.max(0, b.level - 1))];
              const supGen = b.supervisorGeneralId
                ? state.generals.find((g) => g.id === b.supervisorGeneralId)
                : undefined;
              const supMult = supGen ? 1 + (supGen.stats.intellect ?? 60) / 300 : 1;
              const rawCrop = nextWorkerDays * eff * seasonClimate.mult * microEvent.mult * supMult;
              const netYield = Math.max(0, Math.round(rawCrop * 0.9));
              deltaFood += netYield;
              nextLastHarvest = netYield;
              completionMessages.push({
                kind: 'success',
                text: `🌾 ${harvestInfo.season!.name}: Đồn Điền Lv.${b.level} (${effWorkers} lao động) thu +${netYield.toLocaleString()} Lương (${seasonClimate.label} · ${microEvent.eventName})!`,
              });
            }
            nextDays = 0;
            nextWorkerDays = 0;
          }

          if (
            (b.assignedWorkers ?? 0) !== effWorkers ||
            (b.farmProgressDays ?? 0) !== nextDays ||
            (b.farmWorkerDays ?? 0) !== nextWorkerDays ||
            b.lastHarvestYield !== nextLastHarvest
          ) {
            layoutChanged = true;
            return {
              ...b,
              assignedWorkers: effWorkers,
              farmProgressDays: nextDays,
              farmWorkerDays: nextWorkerDays,
              lastHarvestYield: nextLastHarvest,
            };
          }
          return b;
        });

        if (pop.farmLaborers !== totalAssignedFarms || pop.idleLaborers !== availablePool) {
          pop.farmLaborers = totalAssignedFarms;
          pop.idleLaborers = availablePool;
          updatedCities[cityIdx] = {
            ...updatedCities[cityIdx],
            population: pop,
          };
          citiesChanged = true;
        }
      }

      if (layoutChanged) {
        changed = true;
        nextLayouts[cityId] = { ...layout, buildings: updatedBuildings };
      } else {
        nextLayouts[cityId] = layout;
      }
    }

    const baseCity =
      updatedCities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      updatedCities.find((c) => c.faction === 'lam_son' && c.hasBase);
    const activeLayout = baseCity ? nextLayouts[baseCity.id] ?? state.regionLayouts[baseCity.id] : undefined;
    const { foodCap } = getBaseStorageCaps(activeLayout);

    if (changed || citiesChanged || deltaSwords > 0 || deltaBows > 0 || deltaSpears > 0 || deltaClothes > 0 || deltaFood > 0) {
      set((s) => {
        const nextSwords = s.resources.swords + deltaSwords;
        const nextBows = s.resources.bows + deltaBows;
        const nextSpears = s.resources.spears + deltaSpears;
        const nextClothes = s.resources.clothes + deltaClothes;
        const rawFood = s.resources.food + deltaFood;
        const nextFood = deltaFood > 0 ? Math.min(Math.max(s.resources.food, foodCap), rawFood) : s.resources.food;
        return {
          ...(changed ? { regionLayouts: nextLayouts } : {}),
          ...(citiesChanged ? { cities: updatedCities } : {}),
          resources: {
            ...s.resources,
            swords: nextSwords,
            bows: nextBows,
            spears: nextSpears,
            weapons: nextSwords + nextBows + nextSpears,
            clothes: nextClothes,
            food: nextFood,
          },
        };
      });

      if (deltaSwords > 0 || deltaBows > 0 || deltaSpears > 0 || deltaClothes > 0) sounds.playClick();
      for (const msg of completionMessages) {
        if (msg.kind === 'warning') notify.warning(msg.text);
        else notify.success(msg.text);
      }
    }
  },

  markRegionScouted: (cityId: string) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const absoluteDay = getCalendarAbsDay(state.year, state.month, state.day);
    set((s) => ({
      scoutedRegionIds: {
        ...s.scoutedRegionIds,
        [cityId]: absoluteDay,
      },
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          lastScoutedDay: absoluteDay,
        },
      },
    }));
  },

  setRegionLayout: (cityId: string, layout: RegionLayout) => {
    set((s) => ({
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: layout,
      },
    }));
  },

  startSiege3D: (targetCityId, formationId) => {
    const state = get();
    const city = state.cities.find((c) => c.id === targetCityId);
    const formation = state.formations.find((f) => f.id === formationId);
    if (!city || !formation) return;
    const layout = state.getOrCreateRegionLayout(targetCityId);
    const battle = createSiegeBattle(targetCityId, city.name, formation, layout, city.troops, {
      generals: state.generals,
      eliteTroops: formation.assignedGeneralIds.length > 0 ? (state.resources.eliteTroops ?? 0) : 0,
      totalBaseTroops: Math.max(1, state.resources.troops),
    });
    state.enterAutoPause();
    sounds.playDrum();
    set({ activeSiegeBattle: battle });
  },

  resolveSiege3D: (finalState) => {
    const state = get();
    const isVictory = finalState.status === 'victory';
    const capturedCity = isVictory && finalState.mainHallDestroyed;
    const targetForm = state.formations.find((f) => f.id === finalState.formationId);
    const origTotal = targetForm?.totalTroops ?? 0;

    const nextRoster: ArmyRosterCounts = {
      ...EMPTY_ROSTER,
      scout: targetForm?.roster?.scout ?? 0,
      supply_cart: targetForm?.roster?.supply_cart ?? 0,
    };
    for (const u of finalState.units) {
      if (u.faction === 'lam_son' && u.hp > 0 && u.soldiers > 0) {
        nextRoster[u.unitType] += u.soldiers;
      }
    }
    nextRoster.swordsman += finalState.deployPool.swordsman || 0;
    nextRoster.spearman += finalState.deployPool.spearman || 0;
    nextRoster.archer += finalState.deployPool.archer || 0;
    nextRoster.cavalry += finalState.deployPool.cavalry || 0;
    nextRoster.elephant += finalState.deployPool.elephant || 0;

    const survivingTotal = rosterTotal(nextRoster);
    const casualties = Math.max(0, origTotal - survivingTotal);

    const survivingMingSiege = finalState.units
      .filter((u) => u.faction === 'ming' && u.hp > 0)
      .reduce((sum, u) => sum + u.soldiers, 0);
    const killRatio =
      (finalState.initialEnemySoldiers ?? 0) > 0
        ? Math.max(0, Math.min(1, 1 - survivingMingSiege / finalState.initialEnemySoldiers!))
        : finalState.destructionPercent / 140;
    const origTargetTroops = state.cities.find((c) => c.id === finalState.targetCityId)?.troops ?? 0;
    const retreatedMingFromCapture =
      capturedCity && (finalState.initialEnemySoldiers ?? 0) > 0
        ? Math.max(0, Math.round(origTargetTroops * (1 - killRatio) * 0.5))
        : 0;
    const fallbackMingCityId =
      retreatedMingFromCapture > 0
        ? state.cities.find((c) => c.id !== finalState.targetCityId && c.faction === 'ming')?.id
        : undefined;

    const nextCities = state.cities.map((c) => {
      if (c.id === fallbackMingCityId && retreatedMingFromCapture > 0) {
        return { ...c, troops: c.troops + retreatedMingFromCapture };
      }
      if (c.id !== finalState.targetCityId) return c;
      if (capturedCity) {
        return {
          ...c,
          faction: 'lam_son' as const,
          hasBase: true,
          level: Math.max(1, c.level || 1),
          troops: 0,
          buildings: c.buildings || { farms: 0, forges: 0 },
          training: null,
          upgrading: null,
          population: c.population || {
            idleLaborers: 60,
            farmLaborers: 0,
            forgeLaborers: 0,
            combatTroops: 0,
            trainedRoster: { swordsman: 0, spearman: 0, archer: 0, cavalry: 0, elephant: 0, scout: 0 },
            swappedCombatants: 0,
            unfitPopulation: 40,
          },
        };
      }
      return {
        ...c,
        troops: Math.max(0, Math.round(c.troops * (1 - killRatio))),
      };
    });

    const lw = Math.max(0, Math.round(finalState.lootWeapons || 0));
    const lootSwords = Math.ceil(lw * 0.4);
    const lootBows = Math.floor(lw * 0.3);
    const lootSpears = lw - lootSwords - lootBows;
    const nextSwords = state.resources.swords + lootSwords;
    const nextBows = state.resources.bows + lootBows;
    const nextSpears = state.resources.spears + lootSpears;

    const allMingLiberated = nextCities.every((c) => c.faction !== 'ming' || c.troops <= 0);
    const achievedLiberationVictory = capturedCity && (finalState.targetCityId === 'tay_do' || allMingLiberated);

    set((s) => ({
      activeSiegeBattle: null,
      cities: nextCities,
      formations: s.formations.map((f) => {
        if (f.id !== finalState.formationId) return f;
        return {
          ...f,
          roster: nextRoster,
          layers: buildLayersFromRoster(nextRoster),
          totalTroops: survivingTotal,
          status: isVictory ? ('stationed' as const) : ('retreating' as const),
          engagedTargetCityId: null,
        };
      }),
      regionLayouts: {
        ...s.regionLayouts,
        [finalState.targetCityId]: finalState.layout,
      },
      resources: {
        ...s.resources,
        troops: Math.max(0, s.resources.troops - casualties),
        food: s.resources.food + finalState.lootFood,
        swords: nextSwords,
        bows: nextBows,
        spears: nextSpears,
        weapons: nextSwords + nextBows + nextSpears,
        gold: s.resources.gold + finalState.lootGold,
      },
      campaignStats: {
        ...s.campaignStats,
        siegesAttempted: (s.campaignStats?.siegesAttempted ?? 0) + 1,
        citiesCaptured: (s.campaignStats?.citiesCaptured ?? 0) + (capturedCity ? 1 : 0),
      },
      ...(achievedLiberationVictory
        ? {
            gameStatus: 'victory' as const,
            isPaused: true,
            uprisingResult: s.uprisingResult || {
              rank: 'S' as const,
              title: 'Đại Thắng Tây Đô — Thu Phục Giang Sơn',
              score: 5000 + s.resources.troops * 2,
              troops: Math.max(0, s.resources.troops - casualties),
              eliteTroops: s.resources.eliteTroops ?? 0,
              food: Math.round(s.resources.food + finalState.lootFood),
              weapons: nextSwords + nextBows + nextSpears,
              scoutedCount: Object.keys(s.scoutedRegionIds ?? {}).length,
              citiesCaptured: (s.campaignStats?.citiesCaptured ?? 0) + 1,
              raidsRepelled: s.campaignStats?.raidsRepelled ?? 0,
              dateStr: `${s.day}/${s.month}/${s.year}`,
            },
          }
        : {}),
    }));

    if (achievedLiberationVictory) {
      sounds.playGong();
      notify.success(`ĐẠI THẮNG! Nghĩa quân Lam Sơn đã hạ thành ${finalState.targetCityName}, quét sạch quân Minh trên toàn cõi Thanh Hóa!`);
      return;
    }
    if (capturedCity) {
      sounds.playGong();
      notify.success(`Chiếm lĩnh thành công ${finalState.targetCityName}! Thu được ${finalState.lootFood} lương, ${lw} binh khí, ${finalState.lootGold} vàng.`);
    } else if (isVictory) {
      sounds.playGong();
      notify.success(`Đánh phá ${finalState.targetCityName} (${finalState.destructionPercent}%)! Cướp được ${finalState.lootFood} lương, ${lw} binh khí, ${finalState.lootGold} vàng.`);
    } else {
      notify.warning(`Đợt công thành ${finalState.targetCityName} thất bại.`);
    }
    state.exitAutoPause();
  },

  closeSiege3D: (liveBattle) => {
    const state = get();
    const active = liveBattle || state.activeSiegeBattle;
    if (active && active.elapsedSeconds > 3) {
      const targetForm = state.formations.find((f) => f.id === active.formationId);
      if (targetForm && targetForm.totalTroops > 0) {
        const lossTarget = Math.max(1, Math.round(targetForm.totalTroops * 0.15));
        const maxReducible = Math.max(0, targetForm.totalTroops - (targetForm.roster?.supply_cart ?? 0));
        const { remaining } = takeFromTrainedRoster(
          targetForm.roster ?? EMPTY_ROSTER,
          Math.min(lossTarget, maxReducible)
        );
        const nextTotal = rosterTotal(remaining);
        const actualLoss = Math.max(0, targetForm.totalTroops - nextTotal);
        set((s) => ({
          activeSiegeBattle: null,
          resources: {
            ...s.resources,
            troops: Math.max(0, s.resources.troops - actualLoss),
          },
          formations: s.formations.map((f) =>
            f.id === targetForm.id
              ? {
                  ...f,
                  roster: remaining,
                  layers: buildLayersFromRoster(remaining),
                  totalTroops: nextTotal,
                  status: 'retreating' as const,
                  engagedTargetCityId: null,
                }
              : f
          ),
        }));
        notify.warning(`Nghĩa quân rút lui khỏi ${active.targetCityName}, chịu tổn thất ${actualLoss} binh khi triệt thoái.`);
        state.exitAutoPause();
        return;
      }
    }
    set({ activeSiegeBattle: null });
    state.exitAutoPause();
  },

  startAmbush3D: (formationId, districtName, mingTroops, mingFormationId, mingSupplyCut, sourceCityId) => {
    const state = get();
    const formation = state.formations.find((f) => f.id === formationId);
    if (!formation) return;
    const battle = createAmbushBattle(formation, districtName, mingTroops, {
      mingFormationId,
      mingSupplyCut,
      sourceCityId,
      generals: state.generals,
      eliteTroops: formation.assignedGeneralIds.length > 0 ? (state.resources.eliteTroops ?? 0) : 0,
      totalBaseTroops: Math.max(1, state.resources.troops),
    });
    state.enterAutoPause();
    set({ activeAmbushBattle: battle });
  },

  resolveAmbush3D: (finalState) => {
    const state = get();
    const targetForm = state.formations.find((f) => f.id === finalState.formationId);
    const origTotal = targetForm?.totalTroops ?? 0;
    const isDefeat = finalState.status === 'defeat';
    const isEscaped = finalState.status === 'escaped';

    const nextRoster: ArmyRosterCounts = {
      ...EMPTY_ROSTER,
      scout: isDefeat ? 0 : (targetForm?.roster?.scout ?? 0),
      supply_cart: isDefeat ? 0 : (targetForm?.roster?.supply_cart ?? 0),
    };
    if (!isDefeat) {
      for (const u of finalState.units) {
        if (u.faction === 'lam_son' && u.hp > 0 && u.soldiers > 0) {
          nextRoster[u.unitType] += u.soldiers;
        }
      }
    }
    const survivingTotal = isDefeat ? 0 : rosterTotal(nextRoster);
    const casualties = Math.max(0, origTotal - survivingTotal);

    const remainingEnemy = finalState.units
      .filter((u) => u.faction === 'ming' && u.hp > 0)
      .reduce((sum, u) => sum + u.soldiers, 0);

    set((s) => {
      const nextFormations = s.formations
        .map((f) => {
          if (f.id === finalState.formationId) {
            return {
              ...f,
              roster: nextRoster,
              layers: buildLayersFromRoster(nextRoster),
              totalTroops: survivingTotal,
              status: isDefeat || isEscaped ? ('retreating' as const) : ('stationed' as const),
            };
          }
          if (finalState.mingFormationId && f.id === finalState.mingFormationId) {
            if (remainingEnemy <= 0) return null;
            const prevTotal = Math.max(1, f.totalTroops);
            const ratio = Math.min(1, remainingEnemy / prevTotal);
            const baseR = f.roster ?? { ...EMPTY_ROSTER, swordsman: remainingEnemy };
            const nextMingRoster: ArmyRosterCounts = {
              swordsman: Math.round(baseR.swordsman * ratio),
              spearman: Math.round(baseR.spearman * ratio),
              archer: Math.round(baseR.archer * ratio),
              cavalry: Math.round(baseR.cavalry * ratio),
              elephant: Math.round(baseR.elephant * ratio),
              scout: 0,
              supply_cart: Math.min(baseR.supply_cart, remainingEnemy),
            };
            const diff = remainingEnemy - rosterTotal(nextMingRoster);
            if (diff !== 0) {
              nextMingRoster.swordsman = Math.max(0, nextMingRoster.swordsman + diff);
            }
            const nextMingTotal = rosterTotal(nextMingRoster);
            return {
              ...f,
              roster: nextMingRoster,
              layers: buildLayersFromRoster(nextMingRoster),
              totalTroops: nextMingTotal,
              status: 'stationed' as const,
            };
          }
          return f;
        })
        .filter((f): f is NonNullable<typeof f> => f !== null);

      const returnToCityId =
        !finalState.mingFormationId && finalState.sourceCityId && remainingEnemy > 0
          ? (s.cities.find((c) => c.id === finalState.sourceCityId && c.faction === 'ming')?.id ??
            s.cities.find((c) => c.faction === 'ming')?.id)
          : undefined;

      return {
        activeAmbushBattle: null,
        ...(returnToCityId
          ? {
              cities: s.cities.map((c) =>
                c.id === returnToCityId ? { ...c, troops: c.troops + remainingEnemy } : c
              ),
            }
          : {}),
        resources: {
          ...s.resources,
          troops: Math.max(0, s.resources.troops - casualties),
        },
        formations: nextFormations,
      };
    });

    if (isDefeat) {
      notify.error(`Đạo quân bị đánh tan trong ổ phục kích tại ${finalState.districtName}!`);
    } else if (isEscaped) {
      notify.warning(`Nghĩa quân phá vây tại ${finalState.districtName} (Thương vong: ${casualties} quân). Quân Minh vẫn còn ${remainingEnemy} quân tại thực địa!`);
    } else {
      sounds.playGong();
      set((s) => ({
        suspicionRateMultiplier: Math.min(2.0, Number((s.suspicionRateMultiplier + 0.2).toFixed(2))),
        campaignStats: {
          ...s.campaignStats,
          raidsRepelled: (s.campaignStats?.raidsRepelled ?? 0) + 1,
        },
      }));
      notify.success(`Đã đánh lui quân Minh tại ${finalState.districtName}! (Thương vong: ${casualties} quân)`);
    }
    state.exitAutoPause();
  },

  chooseMingRaidResponse: (choice) => {
    const state = get();
    const raid = state.pendingMingRaid;
    if (!raid) return;
    // Toàn bộ 3 đối sách (Nghênh chiến, Cố thủ, Rút lui lên Chí Linh) đều diễn ra trực tiếp trên Sa Bàn Chiến Sự 2D (Dòng mực chảy)!
    state.startRaidInWarRoom(raid, choice);
  },

  retreatAmbushToDefense: (liveBattle) => {
    const state = get();
    const ambush = liveBattle || state.activeAmbushBattle;
    if (!ambush) return;
    const baseCity =
      state.cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      state.cities.find((c) => c.faction === 'lam_son' && c.hasBase);
    const remainingEnemy = ambush.units
      .filter((u) => u.faction === 'ming' && u.hp > 0)
      .reduce((sum, u) => sum + u.soldiers, 0);

    const targetForm = state.formations.find((f) => f.id === ambush.formationId);
    const origTotal = targetForm?.totalTroops ?? 0;
    const nextRoster: ArmyRosterCounts = {
      ...EMPTY_ROSTER,
      scout: targetForm?.roster?.scout ?? 0,
      supply_cart: targetForm?.roster?.supply_cart ?? 0,
    };
    for (const u of ambush.units) {
      if (u.faction === 'lam_son' && u.hp > 0 && u.soldiers > 0) {
        nextRoster[u.unitType] += u.soldiers;
      }
    }
    const survivingTotal = rosterTotal(nextRoster);
    const casualties = Math.max(0, origTotal - survivingTotal);

    set((s) => ({
      activeAmbushBattle: null,
      formations: s.formations
        .filter((f) => !ambush.mingFormationId || f.id !== ambush.mingFormationId)
        .map((f) =>
          f.id === ambush.formationId
            ? {
                ...f,
                roster: nextRoster,
                layers: buildLayersFromRoster(nextRoster),
                totalTroops: survivingTotal,
                status: 'stationed' as const,
              }
            : f
        ),
      resources: {
        ...s.resources,
        troops: Math.max(0, s.resources.troops - casualties),
        morale: Math.max(15, s.resources.morale - 10),
      },
    }));

    if (baseCity) {
      notify.warning('Nghĩa quân rút về cố thủ trong căn cứ!');
      state.startDefense3D(baseCity.id, Math.max(20, remainingEnemy), ambush.sourceCityId);
    } else {
      state.exitAutoPause();
    }
  },

  performEvacuationAction: (action) => {
    const state = get();
    if (state.evacuationDaysRemaining <= 0) {
      return { success: false, message: 'Không còn trong thời gian sơ tán!' };
    }
    const absDay = getCalendarAbsDay(state.year, state.month, state.day);
    if (state.evacuationLastActionDay >= absDay) {
      return { success: false, message: 'Hôm nay đã thực hiện hoạt động dã chiến rồi!' };
    }

    if (action === 'forage') {
      set((s) => ({
        evacuationLastActionDay: absDay,
        resources: {
          ...s.resources,
          food: s.resources.food + 75,
          morale: Math.min(100, s.resources.morale + 3),
        },
      }));
      return { success: true, message: 'Săn bắt dã chiến thu được +75 Lương và +3% Sĩ khí!' };
    }

    if (action === 'skirmish') {
      const loss = Math.min(4, Math.max(0, state.resources.troops - 10));
      set((s) => ({
        evacuationLastActionDay: absDay,
        resources: {
          ...s.resources,
          troops: Math.max(10, s.resources.troops - loss),
          gold: s.resources.gold + 30,
          swords: s.resources.swords + 8,
          weapons: s.resources.weapons + 8,
          morale: Math.min(100, s.resources.morale + 4),
        },
      }));
      return {
        success: true,
        message: `Tập kích toán tuần tra Minh: +30 Vàng, +8 Kiếm, +4% Sĩ khí${loss > 0 ? ` (-${loss} quân)` : ''}!`,
      };
    }

    set((s) => ({
      evacuationLastActionDay: absDay,
      resources: {
        ...s.resources,
        morale: Math.min(100, s.resources.morale + 10),
      },
    }));
    return { success: true, message: 'Nghỉ ngơi chỉnh đốn hàng ngũ: +10% Sĩ khí!' };
  },

  triggerPreUprisingVictory: () => {
    const state = get();
    const { troops, food, weapons, morale } = state.resources;
    const eliteTroops = state.resources.eliteTroops ?? 0;
    const lamSonLayout = state.regionLayouts?.lam_son;
    const mainHall = lamSonLayout?.buildings.find((b) => b.type === 'main_hall' && b.status === 'active');
    const mainLvl = mainHall?.level ?? 0;

    if (mainLvl < 4 || troops < 600 || food < 6000 || weapons < 500 || morale < 60) {
      return {
        success: false,
        message: 'Cần Nhà Chính Cấp 4 và đủ >= 600 quân, 6.000 lương, 500 khí giới, 60% sĩ khí để Phất Cờ Khởi Nghĩa!',
      };
    }

    const scoutedCount = Object.keys(state.scoutedRegionIds ?? {}).length;
    const citiesCaptured = state.campaignStats?.citiesCaptured ?? 0;
    const raidsRepelled = state.campaignStats?.raidsRepelled ?? 0;
    const score =
      troops * 2 +
      eliteTroops * 5 +
      Math.round(food / 10) +
      weapons * 2 +
      scoutedCount * 40 +
      morale * 3 +
      citiesCaptured * 300 +
      raidsRepelled * 120;

    let rank: UprisingResult['rank'] = 'C';
    let title = 'Khởi Nghĩa Gian Nan';
    if (score >= 16500 && troops >= 2800 && eliteTroops >= 600) {
      rank = 'S';
      title = 'Vạn Toàn Đại Nghĩa — Thế Như Chẻ Tre';
    } else if (score >= 11500 && troops >= 2000) {
      rank = 'A';
      title = 'Bình Định Vương Xuất Chinh';
    } else if (score >= 6500) {
      rank = 'B';
      title = 'Tụ Nghĩa Lam Sơn';
    }

    const result: UprisingResult = {
      rank,
      title,
      score,
      troops,
      eliteTroops,
      food: Math.round(food),
      weapons: Math.round(weapons),
      scoutedCount,
      citiesCaptured,
      raidsRepelled,
      dateStr: `${state.day}/${state.month}/${state.year}`,
    };

    sounds.playGong();
    set((s) => ({
      hasUprising: true,
      isWarMode: true,
      generals: s.generals.map((g) => (!g.joinYear || g.joinYear <= 1418 ? { ...g, unlocked: true } : g)),
      uprisingResult: result,
      gameStatus: 'victory',
      isPaused: true,
    }));
    notify.success(`Bình Định Vương Phất Cờ Khởi Nghĩa! Đạt bậc [${rank}] — ${title}`);
    return { success: true, message: `Phất cờ khởi nghĩa thành công (${rank})!` };
  },

  craftWeaponAtForge3D: (cityId, forgeId, weaponType, quantity) => {
    const state = get();
    if (state.evacuationDaysRemaining > 0) {
      return {
        success: false,
        message: `Căn cứ đang sơ tán lên Chí Linh (còn ${state.evacuationDaysRemaining} ngày), không thể rèn đúc!`,
      };
    }
    const layout = state.getOrCreateRegionLayout(cityId);
    const forge = layout.buildings.find((b) => b.id === forgeId && b.type === 'forge' && b.status === 'active');
    if (!forge) return { success: false, message: 'Lò rèn chưa sẵn sàng!' };
    if (forge.activeForgeOrder) {
      return {
        success: false,
        message: `Lò rèn đang đúc mẻ khác (còn ${forge.activeForgeOrder.daysRemaining} ngày)!`,
      };
    }
    if ((weaponType === 'bow' || weaponType === 'spear') && forge.level < 2) {
      return { success: false, message: 'Cần Lò Rèn Cấp 2 trở lên để đúc Cung và Giáo!' };
    }
    const supGen = forge.supervisorGeneralId
      ? state.generals.find((g) => g.id === forge.supervisorGeneralId && !g.isDeceased) ?? null
      : null;
    const spec = getForgeOrderSpec(forge.level, supGen);
    const qty = quantity !== undefined
      ? Math.max(1, Math.min(spec.batch, Math.round(quantity)))
      : spec.batch;
    const ratio = qty / Math.max(1, spec.batch);
    const oreCost = Math.max(1, Math.round(spec.oreCost * ratio));
    const goldCost = Math.max(1, Math.round(spec.goldCost * ratio));
    const smithsNeeded = Math.max(1, Math.min(spec.smithsNeeded, Math.ceil(spec.smithsNeeded * ratio)));

    const city = state.cities.find((c) => c.id === cityId);
    const idleAvail = city?.population?.idleLaborers ?? 0;
    if (city?.population && idleAvail < smithsNeeded) {
      return {
        success: false,
        message: `Cần ${smithsNeeded} tráng phu rảnh rỗi làm thợ rèn (hiện còn ${idleAvail})!`,
      };
    }

    if ((state.resources.ironOre ?? 0) < oreCost || state.resources.gold < goldCost) {
      return {
        success: false,
        message: `Không đủ nguyên liệu! Cần ${oreCost} Quặng thô và ${goldCost} Vàng.`,
      };
    }

    const label =
      weaponType === 'sword'
        ? 'Kiếm'
        : weaponType === 'bow'
        ? 'Cung'
        : weaponType === 'armor'
        ? 'Giáp Trụ'
        : 'Giáo';
    const order = {
      weaponType,
      quantity: qty,
      totalDays: spec.totalDays,
      daysRemaining: spec.totalDays,
      oreCost,
      goldCost,
      assignedSmiths: smithsNeeded,
    };

    set((s) => ({
      cities: s.cities.map((c) =>
        c.id === cityId && c.population
          ? {
              ...c,
              population: {
                ...c.population,
                idleLaborers: Math.max(0, c.population.idleLaborers - smithsNeeded),
                forgeLaborers: c.population.forgeLaborers + smithsNeeded,
              },
            }
          : c
      ),
      resources: {
        ...s.resources,
        ironOre: Math.max(0, (s.resources.ironOre ?? 0) - oreCost),
        gold: s.resources.gold - goldCost,
      },
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === forgeId ? { ...b, activeForgeOrder: order } : b
          ),
        },
      },
    }));
    sounds.playClick();

    return {
      success: true,
      message: `Lò Rèn Lv.${forge.level} điều ${smithsNeeded} thợ đúc +${qty} ${label} (-${oreCost} Quặng, -${goldCost}V · ${spec.totalDays} ngày).`,
    };
  },

  cancelForgeOrder3D: (cityId, forgeId) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const forge = layout.buildings.find((b) => b.id === forgeId && b.type === 'forge');
    if (!forge || !forge.activeForgeOrder) {
      return { success: false, message: 'Lò rèn không có lệnh đúc nào đang chạy!' };
    }
    const { oreCost, goldCost, assignedSmiths = 0 } = forge.activeForgeOrder;
    set((s) => ({
      cities: s.cities.map((c) => {
        if (c.id !== cityId || !c.population || assignedSmiths <= 0) return c;
        const ret = Math.min(c.population.forgeLaborers, assignedSmiths);
        return {
          ...c,
          population: {
            ...c.population,
            forgeLaborers: Math.max(0, c.population.forgeLaborers - ret),
            idleLaborers: c.population.idleLaborers + ret,
          },
        };
      }),
      resources: {
        ...s.resources,
        ironOre: (s.resources.ironOre ?? 0) + oreCost,
        gold: s.resources.gold + goldCost,
      },
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === forgeId ? { ...b, activeForgeOrder: null } : b
          ),
        },
      },
    }));
    return {
      success: true,
      message: `Đã hủy lệnh rèn và hoàn trả +${oreCost} Quặng thô, +${goldCost} Vàng${assignedSmiths ? `, giải phóng ${assignedSmiths} thợ rèn` : ''}.`,
    };
  },

  toggleFarm3DActive: (cityId, farmId) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const farm = layout.buildings.find((b) => b.id === farmId && b.type === 'farm');
    if (!farm) return { success: false, message: 'Không tìm thấy Đồn Điền!' };
    const nextPaused = !farm.farmPaused;
    set((s) => ({
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === farmId ? { ...b, farmPaused: nextPaused } : b
          ),
        },
      },
    }));
    return {
      success: true,
      message: nextPaused
        ? 'Đã tạm dừng canh tác Đồn Điền này.'
        : 'Đồn Điền đã tiếp tục canh tác!',
    };
  },

  setFarmTargetWorkers: (cityId, farmId, targetWorkers) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const farm = layout.buildings.find((b) => b.id === farmId && b.type === 'farm');
    if (!farm) return;
    const clamped = Math.max(0, Math.min(getFarmMaxWorkers(farm.level), Math.round(targetWorkers)));
    set((s) => ({
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: {
          ...layout,
          buildings: layout.buildings.map((b) =>
            b.id === farmId ? { ...b, farmTargetWorkers: clamped } : b
          ),
        },
      },
    }));
  },

  startDefense3D: (cityId, mingAttackTroops, sourceCityId) => {
    const state = get();
    const city = state.cities.find((c) => c.id === cityId);
    if (!city) return;
    const layout = state.getOrCreateRegionLayout(cityId);
    const defIds = state.defenseFormationIds?.[cityId] ?? [];
    const defFormations = (state.formations || []).filter(
      (f) => defIds.includes(f.id) && (f.faction ?? 'lam_son') === 'lam_son' && f.totalTroops > 0
    );
    const battle = createDefenseBattle(city, layout, mingAttackTroops, defFormations, {
      sourceCityId,
      generals: state.generals,
      eliteTroops: state.resources.eliteTroops ?? 0,
      totalBaseTroops: Math.max(1, state.resources.troops),
    });
    state.enterAutoPause();
    set({ activeDefenseBattle: battle });
  },

  resolveDefense3D: (finalState) => {
    const state = get();
    const lamSonBases = state.cities.filter((c) => c.faction === 'lam_son');
    const survivingMing = finalState.units
      .filter((u) => u.faction === 'ming' && u.hp > 0)
      .reduce((sum, u) => sum + u.soldiers, 0);
    const returnMingCityId =
      survivingMing > 0
        ? (finalState.sourceCityId && state.cities.some((c) => c.id === finalState.sourceCityId && c.faction === 'ming')
            ? finalState.sourceCityId
            : state.cities.find((c) => c.faction === 'ming')?.id)
        : undefined;

    const aliveLS = finalState.units
      .filter((u) => u.faction === 'lam_son' && u.hp > 0)
      .reduce((sum, u) => sum + u.soldiers, 0);
    const remainingReserve = Object.values(finalState.reservePool).reduce((sum, n) => sum + (n || 0), 0);
    const initialTotal =
      (finalState.initialGarrisonSoldiers ?? aliveLS) +
      (finalState.initialReserveSoldiers ?? remainingReserve);
    const casualties = Math.max(0, initialTotal - (aliveLS + remainingReserve));

    const formInitialMap = finalState.initialFormationTroops || {};
    const assignedTotalInitial = Object.values(formInitialMap).reduce((sum, n) => sum + n, 0);
    const formationCasualtiesTotal =
      initialTotal > 0 && assignedTotalInitial > 0
        ? Math.min(assignedTotalInitial, Math.round(casualties * (assignedTotalInitial / initialTotal)))
        : 0;
    const cityCasualties = Math.max(0, casualties - formationCasualtiesTotal);

    const applyDefenseCities = (citiesList: typeof state.cities) =>
      citiesList.map((c) => {
        if (c.id === returnMingCityId && survivingMing > 0 && c.faction === 'ming') {
          return { ...c, troops: c.troops + survivingMing };
        }
        if (c.id !== finalState.cityId) return c;
        const nextTroops = Math.max(0, c.troops - cityCasualties);
        if (!c.population) return { ...c, troops: nextTroops };
        const nextCombat = Math.max(0, c.population.combatTroops - cityCasualties);
        const ratio = c.population.combatTroops > 0 ? nextCombat / c.population.combatTroops : 0;
        const oldTrained = getCityTrainedRoster(c.population);
        const nextTrained = { ...oldTrained };
        for (const k of Object.keys(nextTrained) as (keyof typeof nextTrained)[]) {
          nextTrained[k] = Math.round((nextTrained[k] ?? 0) * ratio);
        }
        return {
          ...c,
          troops: nextTroops,
          population: {
            ...c.population,
            combatTroops: nextCombat,
            trainedRoster: nextTrained,
          },
        };
      });

    const applyFormationCasualties = (formationsList: typeof state.formations) => {
      if (formationCasualtiesTotal <= 0 || assignedTotalInitial <= 0) return formationsList;
      return formationsList.map((f) => {
        const initFormT = formInitialMap[f.id] ?? 0;
        if (initFormT <= 0) return f;
        const fLoss = Math.min(f.totalTroops, Math.round(formationCasualtiesTotal * (initFormT / assignedTotalInitial)));
        if (fLoss <= 0) return f;
        const maxReducible = Math.max(0, f.totalTroops - (f.roster?.supply_cart ?? 0));
        const { remaining } = takeFromTrainedRoster(f.roster ?? EMPTY_ROSTER, Math.min(fLoss, maxReducible));
        const nextTotal = rosterTotal(remaining);
        return {
          ...f,
          roster: remaining,
          layers: buildLayersFromRoster(remaining),
          totalTroops: nextTotal,
        };
      });
    };

    if (finalState.status === 'defeat') {
      if (lamSonBases.length <= 1) {
        const failReason = `Căn cứ duy nhất ${finalState.cityName} đã bị đánh nát! Đại nghiệp Lam Sơn sụp đổ.`;
        set((s) => ({
          activeDefenseBattle: null,
          cities: applyDefenseCities(s.cities),
          formations: applyFormationCasualties(s.formations),
          resources: {
            ...s.resources,
            troops: Math.max(0, s.resources.troops - casualties),
          },
          gameStatus: 'defeat',
          defeatReason: failReason,
          isPaused: true,
        }));
        notify.error(failReason);
        return;
      }

      // Căn cứ bị đánh nát -> bắt buộc di dời sang nơi khác
      set((s) => ({
        activeDefenseBattle: null,
        cities: applyDefenseCities(s.cities),
        formations: applyFormationCasualties(s.formations),
        regionLayouts: {
          ...s.regionLayouts,
          [finalState.cityId]: generateLamSonStarterLayout(finalState.cityId),
        },
        resources: {
          ...s.resources,
          troops: Math.max(0, s.resources.troops - casualties),
          food: Math.round(s.resources.food * 0.6),
          gold: Math.round(s.resources.gold * 0.6),
        },
      }));
      useUIStore.getState().setBaseRelocateMode({ baseId: finalState.cityId });
      notify.warning(`${finalState.cityName} bị đánh nát! Hãy chọn vùng đất mới trên bản đồ để di dời căn cứ.`);
      state.exitAutoPause();
      return;
    }

    sounds.playGong();
    set((s) => ({
      activeDefenseBattle: null,
      cities: applyDefenseCities(s.cities),
      formations: applyFormationCasualties(s.formations),
      resources: {
        ...s.resources,
        troops: Math.max(0, s.resources.troops - casualties),
      },
      suspicionRateMultiplier: Math.min(2.0, Number((s.suspicionRateMultiplier + 0.2).toFixed(2))),
      regionLayouts: {
        ...s.regionLayouts,
        [finalState.cityId]: finalState.layout,
      },
      campaignStats: {
        ...s.campaignStats,
        raidsRepelled: (s.campaignStats?.raidsRepelled ?? 0) + 1,
      },
    }));
    notify.success(`Đã đẩy lùi quân Minh, giữ vững căn cứ ${finalState.cityName}! (Thương vong: ${casualties} quân)`);
    state.exitAutoPause();
  },

  claimQuestReward: (questId) => {
    const state = get();
    if (state.claimedQuestIds?.includes(questId)) {
      return { success: false, message: 'Nhiệm vụ này đã nhận thưởng rồi!' };
    }
    const quest = PRE_UPRISING_QUESTS.find((q) => q.id === questId);
    if (!quest) {
      return { success: false, message: 'Không tìm thấy nhiệm vụ!' };
    }
    const activeRegion3D = useUIStore.getState().activeRegion3D;
    if (!quest.checkCompleted(state, activeRegion3D)) {
      return { success: false, message: 'Chưa hoàn thành điều kiện nhiệm vụ!' };
    }

    const r = quest.reward;
    sounds.playGong();
    set((s) => {
      const suspDelta = r.suspicionDelta ?? 0;
      const suspRes =
        suspDelta !== 0
          ? applyLocalizedSuspicion(s.garrisonSuspicion, s.cities, suspDelta, { spilloverRatio: 0.7 }, s.suspicion)
          : null;
      return {
        claimedQuestIds: [...(s.claimedQuestIds ?? []), questId],
        campaignStats: {
          ...s.campaignStats,
          questsClaimed: (s.campaignStats?.questsClaimed ?? 0) + 1,
        },
        resources: {
          ...s.resources,
          gold: s.resources.gold + (r.gold ?? 0),
          food: s.resources.food + (r.food ?? 0),
          wood: (s.resources.wood ?? 0) + (r.wood ?? 0),
          ironOre: (s.resources.ironOre ?? 0) + (r.ironOre ?? 0),
          morale: Math.min(100, Math.max(0, s.resources.morale + (r.morale ?? 0))),
        },
        ...(suspRes
          ? { garrisonSuspicion: suspRes.map, suspicion: suspRes.maxSuspicion }
          : {}),
      };
    });
    notify.success(`Hoàn thành "${quest.title}"! Nhận: ${quest.rewardText}`);
    return { success: true, message: `Đã nhận thưởng: ${quest.rewardText}` };
  },

  completeTerrainClearing: (cityId, key, kind) => {
    const rewardGold = kind === 'clear_forest' ? 35 : 8;
    const rewardFood = kind === 'clear_forest' ? 25 : 5;
    const rewardWood = kind === 'clear_forest' ? 35 : 18;
    set((s) => {
      const prev = s.clearedTerrainKeys?.[cityId] ?? [];
      if (prev.includes(key)) return s;
      const { foodCap, materialCap } = getBaseStorageCaps(s.regionLayouts?.[cityId]);
      const curWood = s.resources.wood ?? 0;
      const nextWood = Math.min(Math.max(curWood, materialCap), curWood + rewardWood);
      const nextFood = Math.min(Math.max(s.resources.food, foodCap), s.resources.food + rewardFood);
      return {
        clearedTerrainKeys: {
          ...s.clearedTerrainKeys,
          [cityId]: [...prev, key],
        },
        resources: {
          ...s.resources,
          gold: s.resources.gold + rewardGold,
          food: nextFood,
          wood: nextWood,
        },
      };
    });
  },

  setBaseAutomation: (cityId, patch) => {
    set((s) => {
      const prev = s.baseAutomation?.[cityId] ?? {
        dayNightLock: 'auto',
        autoClean: false,
        autoRefugees: false,
        autoTrain: false,
      };
      return {
        baseAutomation: {
          ...s.baseAutomation,
          [cityId]: { ...prev, ...patch },
        },
      };
    });
  },

  clearBush: (cityId, bushId) => {
    set((s) => {
      const list = s.bushes?.[cityId] ?? [];
      if (!list.some((b) => b.id === bushId)) return s;
      return {
        bushes: {
          ...s.bushes,
          [cityId]: list.filter((b) => b.id !== bushId),
        },
        resources: {
          ...s.resources,
          gold: s.resources.gold + 3,
          food: s.resources.food + 3,
        },
      };
    });
  },

  toggleDefenseFormation: (cityId, formationId) => {
    set((s) => {
      const prev = s.defenseFormationIds?.[cityId] ?? [];
      const next = prev.includes(formationId)
        ? prev.filter((id) => id !== formationId)
        : [...prev, formationId];
      return {
        defenseFormationIds: {
          ...s.defenseFormationIds,
          [cityId]: next,
        },
      };
    });
  },

  startWatchtowerScout: (watchtowerId, targetId, targetName, days) => {
    const state = get();
    if (state.activeWatchtowerScouts?.[watchtowerId]) {
      return {
        success: false,
        message: 'Chòi canh này đang cử người đi do thám khu vực khác!',
      };
    }
    if (state.scoutedRegionIds?.[targetId]) {
      return {
        success: false,
        message: `${targetName} đã được do thám trước đó!`,
      };
    }
    const hasSup = Object.values(state.regionLayouts).some((lay) =>
      lay.buildings.some((b) => b.id === watchtowerId && Boolean(b.supervisorGeneralId))
    );
    const safeDays = Math.max(1, Math.round(days) - (hasSup ? 1 : 0));
    set((s) => ({
      activeWatchtowerScouts: {
        ...s.activeWatchtowerScouts,
        [watchtowerId]: {
          targetId,
          targetName,
          totalDays: safeDays,
          daysRemaining: safeDays,
        },
      },
    }));
    return {
      success: true,
      message: `Đã cử trinh sát do thám ${targetName} (dự kiến ${safeDays} ngày).`,
    };
  },

  startWatchtowerNormalHunt: (cityId, watchtowerId, tier) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const wt = layout.buildings.find((b) => b.id === watchtowerId && b.type === 'watchtower' && b.status === 'active');
    if (!wt) return { success: false, message: 'Chòi canh chưa sẵn sàng!' };
    if (wt.level < tier) {
      return { success: false, message: `Cần Chòi Canh Cấp ${tier} để đi săn Cấp ${tier}!` };
    }
    if (!wt.supervisorGeneralId) {
      return { success: false, message: 'Chòi canh cần có Tướng Giám Sát mới có thể phái đội đi săn Cấp 1–3!' };
    }
    if (state.activeNormalHunt?.[watchtowerId]) {
      return { success: false, message: 'Chòi canh đang có 1 đội đi săn Cấp 1–3 chưa trở về!' };
    }
    const wtSup = wt.supervisorGeneralId
      ? state.generals.find((g) => g.id === wt.supervisorGeneralId && !g.isDeceased) ?? null
      : null;
    const wtBuff = getSupervisorBuildingBuff('watchtower', wtSup);
    const baseDays = tier === 1 ? 3 : tier === 2 ? 4 : 5;
    const days = Math.max(1, baseDays - wtBuff.watchtowerDaysSaved);
    set((s) => ({
      activeNormalHunt: {
        ...s.activeNormalHunt,
        [watchtowerId]: { tier, totalDays: days, daysRemaining: days },
      },
    }));
    return {
      success: true,
      message: `Đã phái đội đi săn Cấp ${tier} (${days} ngày).`,
    };
  },

  startWatchtowerRareHunt: (cityId, watchtowerId, leaderGeneralId) => {
    const state = get();
    const layout = state.getOrCreateRegionLayout(cityId);
    const wt = layout.buildings.find((b) => b.id === watchtowerId && b.type === 'watchtower' && b.status === 'active');
    if (!wt) return { success: false, message: 'Chòi canh chưa sẵn sàng!' };
    if (wt.level < 4) {
      return { success: false, message: 'Cần Chòi Canh Cấp 4 để mở khóa Săn Bảo Vật Hiếm (Cấp 4)!' };
    }
    if (state.activeRareHunt?.[watchtowerId]) {
      return { success: false, message: 'Đội săn Cấp 4 đang trên đường trở về!' };
    }
    const absDay = getCalendarAbsDay(state.year, state.month, state.day);
    const lastRareDay = state.watchtowerLastRareHuntDay?.[watchtowerId] ?? -99;
    const daysSince = absDay - lastRareDay;
    if (daysSince < 7) {
      return {
        success: false,
        message: `Săn Cấp 4 chỉ được thực hiện 1 tuần/lần (còn ${7 - daysSince} ngày hồi)!`,
      };
    }
    const gen = state.generals.find((g) => g.id === leaderGeneralId && g.unlocked);
    if (!gen) return { success: false, message: 'Vui lòng chọn 1 vị tướng hợp lệ dẫn đội Cấp 4!' };
    const busyInField = state.formations.some(
      (f) =>
        f.faction !== 'ming' &&
        f.status !== 'idle' &&
        f.status !== 'stationed' &&
        (f.commanderGeneralId === leaderGeneralId || f.assignedGeneralIds.includes(leaderGeneralId))
    );
    if (busyInField) {
      return { success: false, message: `${gen.name} đang xuất trận ngoài bản đồ!` };
    }
    if (state.cities.some((c) => c.training?.generalId === leaderGeneralId)) {
      return { success: false, message: `${gen.name} đang chủ trì thao luyện tân binh tại căn cứ!` };
    }

    // Nếu dùng chính tướng đang giám sát Chòi Canh đi Cấp 4 -> rút khỏi ghế giám sát
    const nextBuildings =
      wt.supervisorGeneralId === leaderGeneralId
        ? layout.buildings.map((b) => (b.id === watchtowerId ? { ...b, supervisorGeneralId: null } : b))
        : layout.buildings;

    const rareDays = wt.supervisorGeneralId && wt.supervisorGeneralId !== leaderGeneralId ? 5 : 6;
    set((s) => ({
      watchtowerLastRareHuntDay: {
        ...s.watchtowerLastRareHuntDay,
        [watchtowerId]: absDay,
      },
      activeRareHunt: {
        ...s.activeRareHunt,
        [watchtowerId]: {
          leaderGeneralId,
          leaderName: gen.name,
          totalDays: rareDays,
          daysRemaining: rareDays,
        },
      },
      regionLayouts: {
        ...s.regionLayouts,
        [cityId]: { ...layout, buildings: nextBuildings },
      },
    }));

    return {
      success: true,
      message: `${gen.name} đã dẫn đội xuất phát săn Bảo Vật Hiếm (Cấp 4 · ${rareDays} ngày)!`,
    };
  },

  buyFromDistrictMarket: (cityId, good, amount) => {
    const state = get();
    const qty = Math.max(1, Math.round(amount));
    const isLamSon = state.cities.find((c) => c.id === cityId)?.faction === 'lam_son';
    if (!isLamSon && !state.scoutedRegionIds?.[cityId]) {
      return { success: false, message: 'Cần do thám mở huyện thành này trước khi giao thương!' };
    }
    const baseCity =
      state.cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      state.cities.find((c) => c.faction === 'lam_son' && c.hasBase);
    const baseLayout = baseCity ? state.regionLayouts?.[baseCity.id] : undefined;
    const { foodCap, materialCap } = getBaseStorageCaps(baseLayout);
    const currentOwned =
      good === 'food'
        ? state.resources.food
        : good === 'wood'
        ? (state.resources.wood ?? 0)
        : (state.resources.ironOre ?? 0);
    const cap = good === 'food' ? foodCap : materialCap;
    if (currentOwned + qty > cap) {
      return {
        success: false,
        message: `Kho chứa không đủ chỗ! (Hiện có ${Math.floor(currentOwned).toLocaleString()}/${cap.toLocaleString()}, hãy nâng cấp hoặc xây thêm ${good === 'food' ? 'Kho Lương' : 'Kho Bạc'}).`,
      };
    }

    const unitPrice = good === 'wood' ? 1.4 : good === 'ironOre' ? 2.2 : 0.35;
    const totalGold = Math.max(1, Math.ceil(qty * unitPrice));
    if (state.resources.gold < totalGold) {
      return { success: false, message: `Không đủ vàng! Cần ${totalGold}V.` };
    }
    const hasMarketLv3 = Boolean(
      baseLayout?.buildings.some((b) => b.type === 'market' && b.status === 'active' && b.level >= 3)
    );
    const rawSusp = Math.min(35, Math.max(0.5, qty * 0.04));
    const suspicionGain = Number((hasMarketLv3 ? rawSusp * 0.7 : rawSusp).toFixed(2));
    const label = good === 'wood' ? 'Gỗ' : good === 'ironOre' ? 'Quặng thô' : 'Lương thực';

    set((s) => {
      const suspRes = applyLocalizedSuspicion(
        s.garrisonSuspicion,
        s.cities,
        suspicionGain,
        { cityId, districtId: cityId, spilloverRatio: 0.2 },
        s.suspicion
      );
      return {
        resources: {
          ...s.resources,
          gold: s.resources.gold - totalGold,
          [good]: (s.resources[good] ?? 0) + qty,
        },
        garrisonSuspicion: suspRes.map,
        suspicion: suspRes.maxSuspicion,
      };
    });

    return {
      success: true,
      message: `Đã mua ${qty} ${label} (-${totalGold}V, +${suspicionGain}% nghi ngờ).`,
    };
  },

  forageFromWatchtower: (watchtowerId, watchtowerLevel, mode = 'gather') => {
    const state = get();
    const absDay = getCalendarAbsDay(state.year, state.month, state.day);
    const lastDay = state.watchtowerLastForageDay?.[watchtowerId] ?? -1;
    if (lastDay >= absDay) {
      return {
        success: false,
        message: 'Chòi canh này hôm nay đã cử người đi săn bắt hái lượm rồi! Hãy quay lại vào ngày mai.',
      };
    }

    if (mode === 'treasure' && state.resources.food < 10) {
      return {
        success: false,
        message: 'Chế độ Thám Bảo Cổ Tích cần 10 lương thực làm lộ phí!',
      };
    }

    const baseRare = 0.14 + watchtowerLevel * 0.1;
    const rareChance =
      mode === 'treasure'
        ? Math.min(0.85, baseRare * 1.9)
        : mode === 'hunt'
        ? Math.min(0.7, baseRare * 1.15)
        : Math.min(0.65, baseRare);
    const isRareRoll = Math.random() < rareChance;
    let pool = FORAGED_ITEM_CATALOG.filter((it) => it.rare === isRareRoll);
    if (mode === 'gather' && !isRareRoll) {
      pool = FORAGED_ITEM_CATALOG.filter((it) => it.id === 'thao_duoc' || it.id === 'mat_ong_rung');
    } else if (mode === 'hunt' && !isRareRoll) {
      pool = FORAGED_ITEM_CATALOG.filter((it) => it.id === 'da_thu' || it.id === 'mat_ong_rung');
    } else if (mode === 'treasure' && isRareRoll) {
      pool = FORAGED_ITEM_CATALOG.filter((it) => it.id === 'ngoc_bich' || it.id === 'tram_huong' || it.id === 'nhan_sam');
    }
    const picked = pool[Math.floor(Math.random() * pool.length)] ?? FORAGED_ITEM_CATALOG[0];

    const newItem: ForagedInventoryItem = {
      uid: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      itemId: picked.id,
      name: picked.name,
      rare: picked.rare,
      basePrice: picked.basePrice,
    };

    const foodDelta =
      mode === 'treasure'
        ? -10 + 4
        : mode === 'hunt'
        ? 12 + watchtowerLevel * 3
        : 8 + watchtowerLevel * 2;
    set((s) => ({
      watchtowerLastForageDay: {
        ...s.watchtowerLastForageDay,
        [watchtowerId]: absDay,
      },
      foragedInventory: [newItem, ...(s.foragedInventory ?? [])],
      resources: {
        ...s.resources,
        food: Math.max(0, s.resources.food + foodDelta),
      },
    }));

    const foodText = foodDelta >= 0 ? `+${foodDelta} lương` : `${foodDelta} lương lộ phí`;
    return {
      success: true,
      message: picked.rare
        ? `Thu được VẬT PHẨM HIẾM [${picked.name}] (${foodText})! Có thể đem bán hoặc đấu giá tại Chợ.`
        : `Thu được [${picked.name}] (${foodText})!`,
      item: newItem,
    };
  },

  sellForagedItem: (uid, cityId) => {
    const state = get();
    const item = (state.foragedInventory ?? []).find((it) => it.uid === uid);
    if (!item) return { success: false, message: 'Không tìm thấy vật phẩm!' };
    const layout = state.getOrCreateRegionLayout(cityId);
    const market = layout.buildings.find((b) => b.type === 'market' && b.status === 'active');
    if (!market) {
      return { success: false, message: 'Cần xây dựng Chợ Phiên tại căn cứ trước khi giao thương!' };
    }
    const marketLvl = market.level;
    const marketSup = market.supervisorGeneralId
      ? state.generals.find((g) => g.id === market.supervisorGeneralId && !g.isDeceased) ?? null
      : null;
    const marketBuff = getSupervisorBuildingBuff('market', marketSup);
    const bonus = (marketLvl >= 3 ? 1.25 : marketLvl === 2 ? 1.12 : 1.0) * (1 + marketBuff.marketPriceBonusPct / 100);
    const price = Math.round(item.basePrice * bonus);

    set((s) => ({
      foragedInventory: (s.foragedInventory ?? []).filter((it) => it.uid !== uid),
      resources: {
        ...s.resources,
        gold: s.resources.gold + price,
      },
    }));

    return {
      success: true,
      message: `Đã bán [${item.name}] tại Chợ Phiên thu về +${price} vàng!`,
    };
  },

  sellBaseResourceAtMarket: (cityId, kind, amount) => {
    const state = get();
    const avail = state.resources[kind] ?? 0;
    if (avail < amount || amount <= 0) {
      return { success: false, message: 'Không đủ số lượng trong kho để bán!' };
    }

    const layout = state.getOrCreateRegionLayout(cityId);
    const market = layout.buildings.find((b) => b.type === 'market' && b.status === 'active');
    if (!market) {
      return { success: false, message: 'Cần xây dựng Chợ Phiên tại căn cứ trước khi giao thương!' };
    }
    const marketLvl = market.level;
    const marketSup = market.supervisorGeneralId
      ? state.generals.find((g) => g.id === market.supervisorGeneralId && !g.isDeceased) ?? null
      : null;
    const marketBuff = getSupervisorBuildingBuff('market', marketSup);
    const bonus = (marketLvl >= 3 ? 1.25 : marketLvl === 2 ? 1.12 : 1.0) * (1 + marketBuff.marketPriceBonusPct / 100);
    const unitBase = kind === 'food' ? 0.2 : kind === 'swords' ? 3 : kind === 'spears' ? 3.2 : 3.5;
    const goldGain = Math.max(1, Math.round(amount * unitBase * bonus));
    const label =
      kind === 'food' ? 'Lương thực' : kind === 'swords' ? 'Kiếm' : kind === 'spears' ? 'Giáo' : 'Cung';

    set((s) => {
      const nextRes = {
        ...s.resources,
        [kind]: s.resources[kind] - amount,
        gold: s.resources.gold + goldGain,
      };
      return {
        resources: {
          ...nextRes,
          weapons: nextRes.swords + nextRes.bows + nextRes.spears,
        },
      };
    });

    return {
      success: true,
      message: `Đã bán ${amount} ${label} tại Chợ Phiên thu về +${goldGain} vàng!`,
    };
  },

  sellMarketGoods: (cityId, payload) => {
    const state = get();
    const amount = Math.max(1, Math.round(payload.amount));
    const askPrice = Math.max(1, Math.round(payload.askPrice));
    const layout = state.getOrCreateRegionLayout(cityId);
    const market = layout.buildings.find((b) => b.type === 'market' && b.status === 'active');
    if (!market) {
      return { success: false, message: 'Cần xây dựng Chợ Phiên tại căn cứ trước khi bán hàng!' };
    }
    const marketLvl = market.level;
    if ((payload.kind === 'swords' || payload.kind === 'spears' || payload.kind === 'bows') && marketLvl < 2) {
      return { success: false, message: 'Cần Chợ Phiên Cấp 2 trở lên mới được mở bán binh khí!' };
    }
    const minLot = payload.kind === 'food' ? 10 : payload.kind === 'wood' || payload.kind === 'ironOre' ? 5 : 1;
    if (amount < minLot) {
      return {
        success: false,
        message: `Thương nhân chỉ thu mua theo lô tối thiểu ${minLot} đơn vị!`,
      };
    }
    const marketSup = market.supervisorGeneralId
      ? state.generals.find((g) => g.id === market.supervisorGeneralId && !g.isDeceased) ?? null
      : null;
    const marketBuff = getSupervisorBuildingBuff('market', marketSup);
    const bonus = (marketLvl >= 3 ? 1.25 : marketLvl === 2 ? 1.12 : 1.0) * (1 + marketBuff.marketPriceBonusPct / 100);

    let itemName = '';
    let fairTotal = 0;
    let isRare = false;

    if (payload.kind === 'item') {
      const matching = (state.foragedInventory ?? []).filter((it) => it.itemId === payload.itemId);
      if (matching.length < amount) {
        return { success: false, message: 'Không đủ số lượng vật phẩm trong kho!' };
      }
      const sample = matching[0];
      itemName = `${amount} ${sample.name}`;
      fairTotal = Math.max(1, Math.round(sample.basePrice * amount * bonus));
      isRare = sample.rare;
    } else {
      const avail = state.resources[payload.kind] ?? 0;
      if (avail < amount) {
        return { success: false, message: 'Không đủ số lượng trong kho để bán!' };
      }
      const unitBase =
        payload.kind === 'food'
          ? 0.2
          : payload.kind === 'wood'
          ? 0.8
          : payload.kind === 'ironOre'
          ? 1.2
          : payload.kind === 'swords'
          ? 3
          : payload.kind === 'spears'
          ? 3.2
          : 3.5;
      fairTotal = Math.max(1, Math.round(amount * unitBase * bonus));
      const label =
        payload.kind === 'food'
          ? 'Lương thực'
          : payload.kind === 'wood'
          ? 'Gỗ'
          : payload.kind === 'ironOre'
          ? 'Quặng thô'
          : payload.kind === 'swords'
          ? 'Kiếm'
          : payload.kind === 'spears'
          ? 'Giáo'
          : 'Cung';
      itemName = `${amount} ${label}`;
    }

    const maxAcceptable = Math.max(1, Math.round(fairTotal * (isRare ? 1.8 : 1.35)));
    if (askPrice > maxAcceptable) {
      return {
        success: false,
        message: `Thương nhân từ chối: Giá bán (${askPrice}V) quá cao so với giá thị trường (~${fairTotal}V, tối đa ~${maxAcceptable}V)!`,
      };
    }

    set((s) => {
      if (payload.kind === 'item') {
        let removed = 0;
        const nextInv = (s.foragedInventory ?? []).filter((it) => {
          if (it.itemId === payload.itemId && removed < amount) {
            removed++;
            return false;
          }
          return true;
        });
        return {
          foragedInventory: nextInv,
          resources: {
            ...s.resources,
            gold: s.resources.gold + askPrice,
          },
        };
      }
      return {
        resources: (() => {
          const nextRes = {
            ...s.resources,
            [payload.kind]: Math.max(0, (s.resources[payload.kind] ?? 0) - amount),
            gold: s.resources.gold + askPrice,
          };
          return {
            ...nextRes,
            weapons: nextRes.swords + nextRes.bows + nextRes.spears,
          };
        })(),
      };
    });

    return {
      success: true,
      message: `Đã bán ${itemName} tại Chợ Phiên thu về +${askPrice} vàng!`,
    };
  },

  runMarketAuction: (cityId, payload) => {
    const state = get();
    const monthKey = `${state.year}-${state.month}`;
    if (state.lastAuctionMonthKey === monthKey) {
      return {
        success: false,
        message: 'Mỗi tháng chỉ được tổ chức đấu giá 1 lần! Hãy chờ sang tháng sau.',
      };
    }

    const layout = state.getOrCreateRegionLayout(cityId);
    const market = layout.buildings.find((b) => b.type === 'market' && b.status === 'active');
    if (!market) {
      return { success: false, message: 'Cần xây dựng Chợ Phiên tại căn cứ mới có thể mở đấu giá!' };
    }
    const marketLvl = market.level;
    const marketSup = market.supervisorGeneralId
      ? state.generals.find((g) => g.id === market.supervisorGeneralId && !g.isDeceased) ?? null
      : null;
    const marketBuff = getSupervisorBuildingBuff('market', marketSup);
    const bonus = (marketLvl >= 3 ? 1.25 : marketLvl === 2 ? 1.12 : 1.0) * (1 + marketBuff.marketPriceBonusPct / 100);

    let itemName = '';
    let fairValue = 0;
    let isRare = false;

    if (payload.kind === 'item') {
      if (payload.itemId) {
        const amt = Math.max(1, Math.round(payload.amount ?? 1));
        const matching = (state.foragedInventory ?? []).filter((it) => it.itemId === payload.itemId);
        if (matching.length < amt) {
          return { success: false, message: 'Không đủ số lượng vật phẩm để đấu giá!' };
        }
        const sample = matching[0];
        itemName = amt > 1 ? `${amt} ${sample.name}` : sample.name;
        fairValue = Math.max(1, Math.round(sample.basePrice * amt * bonus));
        isRare = sample.rare;
      } else {
        const item = (state.foragedInventory ?? []).find((it) => it.uid === payload.uid);
        if (!item) return { success: false, message: 'Không tìm thấy vật phẩm để đấu giá!' };
        itemName = item.name;
        fairValue = Math.round(item.basePrice * bonus);
        isRare = item.rare;
      }
    } else {
      const amt = payload.amount ?? 0;
      const avail = state.resources[payload.kind] ?? 0;
      if (amt <= 0 || avail < amt) {
        return { success: false, message: 'Không đủ số lượng hàng hóa để đưa lên sàn đấu giá!' };
      }
      const unitBase =
        payload.kind === 'food'
          ? 0.2
          : payload.kind === 'wood'
          ? 0.8
          : payload.kind === 'ironOre'
          ? 1.2
          : payload.kind === 'swords'
          ? 3
          : payload.kind === 'spears'
          ? 3.2
          : 3.5;
      fairValue = Math.max(5, Math.round(amt * unitBase * bonus));
      const label =
        payload.kind === 'food'
          ? 'Lương thực'
          : payload.kind === 'wood'
          ? 'Gỗ'
          : payload.kind === 'ironOre'
          ? 'Quặng thô'
          : payload.kind === 'swords'
          ? 'Kiếm'
          : payload.kind === 'spears'
          ? 'Giáo'
          : 'Cung';
      itemName = `${amt} ${label}`;
    }

    const startPrice = Math.max(1, Math.round(payload.startPrice));
    const bidStep = Math.max(1, Math.round(payload.bidStep));
    const targetPrice = Math.max(startPrice, Math.round(payload.targetPrice));

    // Bộ lọc định giá: tránh bán vật phẩm rẻ tiền với giá ảo quá cao
    const maxBuyerWillingness = Math.round(
      fairValue * (isRare ? 2.15 + Math.random() * 0.85 : 1.35 + Math.random() * 0.4)
    );

    if (startPrice > maxBuyerWillingness) {
      set({ lastAuctionMonthKey: monthKey });
      return {
        success: false,
        message: `Phiên đấu giá thất bại (đã tính lượt tháng này): Giá sàn (${startPrice}V) quá cao so với định giá (~${fairValue}V) của [${itemName}], thương nhân bỏ về hết!`,
      };
    }

    let finalBid = startPrice;
    while (finalBid + bidStep <= targetPrice && finalBid + bidStep <= maxBuyerWillingness) {
      finalBid += bidStep;
    }

    set((s) => {
      if (payload.kind === 'item') {
        if (payload.itemId) {
          const amt = Math.max(1, Math.round(payload.amount ?? 1));
          let removed = 0;
          return {
            lastAuctionMonthKey: monthKey,
            foragedInventory: (s.foragedInventory ?? []).filter((it) => {
              if (it.itemId === payload.itemId && removed < amt) {
                removed++;
                return false;
              }
              return true;
            }),
            resources: {
              ...s.resources,
              gold: s.resources.gold + finalBid,
            },
          };
        }
        return {
          lastAuctionMonthKey: monthKey,
          foragedInventory: (s.foragedInventory ?? []).filter((it) => it.uid !== payload.uid),
          resources: {
            ...s.resources,
            gold: s.resources.gold + finalBid,
          },
        };
      }
      const amt = payload.amount ?? 0;
      return {
        lastAuctionMonthKey: monthKey,
        resources: (() => {
          const nextRes = {
            ...s.resources,
            [payload.kind]: Math.max(0, (s.resources[payload.kind] ?? 0) - amt),
            gold: s.resources.gold + finalBid,
          };
          return {
            ...nextRes,
            weapons: nextRes.swords + nextRes.bows + nextRes.spears,
          };
        })(),
      };
    });

    const cappedNotice =
      targetPrice > maxBuyerWillingness
        ? ` (Bộ lọc định giá: thương nhân chỉ trả tối đa ${maxBuyerWillingness}V cho vật phẩm này)`
        : '';

    return {
      success: true,
      message: `Đấu giá thành công [${itemName}] (bước nhảy ${bidStep}V) chốt giá +${finalBid} vàng!${cappedNotice}`,
    };
  },

  tickBaseAutomationAndBushes: (_day) => {
    const state = get();
    const absDay = getCalendarAbsDay(state.year, state.month, state.day);
    const isEvacuating = (state.evacuationDaysRemaining ?? 0) > 0;
    const lamSonBases = state.cities.filter((c) => c.faction === 'lam_son' && c.hasBase);

    for (const base of lamSonBases) {
      const layout = state.getOrCreateRegionLayout(base.id);
      const mainHall = layout.buildings.find((b) => b.type === 'main_hall' && b.status === 'active');
      const mainLevel = mainHall?.level ?? 1;
      const auto = state.baseAutomation?.[base.id];
      const nextSpawn = state.bushNextSpawnDay?.[base.id] ?? 2;
      const currentBushes = state.bushes?.[base.id] ?? [];

      // 1. Spawn bụi cây mới ở vùng đồng bằng xung quanh các công trình đã xây (3-4 ngày / bụi)
      if (!isEvacuating && absDay >= nextSpawn && currentBushes.length < 12 && layout.buildings.length > 0) {
        const half = (layout.gridSize || 32) / 2;
        const baseCell = coordToCell(base.x, base.y);
        let spawned: SpawnedBush | null = null;

        for (let attempt = 0; attempt < 12; attempt++) {
          const anchor = layout.buildings[Math.floor(Math.random() * layout.buildings.length)];
          const angle = Math.random() * Math.PI * 2;
          const dist = 4 + Math.random() * 6;
          const col = Math.round(anchor.col + anchor.spanCols / 2 + Math.cos(angle) * dist);
          const row = Math.round(anchor.row + anchor.spanRows / 2 + Math.sin(angle) * dist);
          const wx = col + 0.5 - half;
          const wz = row + 0.5 - half;

          const overlap = layout.buildings.some(
            (b) =>
              b.status !== 'destroyed' &&
              col >= b.col - 1 &&
              col <= b.col + b.spanCols &&
              row >= b.row - 1 &&
              row <= b.row + b.spanRows
          );
          if (overlap) continue;

          if (!isThanhHoaBuildable(base.x, base.y, col, row, 1, 1, layout.gridSize || 32)) continue;
          const c2d = baseCell.col + Math.round(wx / 3);
          const r2d = baseCell.row + Math.round(wz / 3);
          if (getGridTerrain(c2d, r2d) !== 'plains') continue;

          spawned = {
            id: `bush_${absDay}_${col}_${row}_${Math.floor(Math.random() * 1000)}`,
            col,
            row,
            wx,
            wz,
          };
          break;
        }

        set((s) => ({
          bushes: {
            ...s.bushes,
            [base.id]: spawned ? [...(s.bushes?.[base.id] ?? []), spawned] : s.bushes?.[base.id] ?? [],
          },
          bushNextSpawnDay: {
            ...s.bushNextSpawnDay,
            [base.id]: absDay + 3 + Math.floor(Math.random() * 2),
          },
        }));
      }

      if (isEvacuating) continue;

      // 2. Tự động dọn dẹp (Nhà Chính Lv.3+)
      if (mainLevel >= 3 && auto?.autoClean) {
        const latestBushes = get().bushes?.[base.id] ?? [];
        if (latestBushes.length > 0) {
          const count = latestBushes.length;
          set((s) => ({
            bushes: { ...s.bushes, [base.id]: [] },
            resources: {
              ...s.resources,
              gold: s.resources.gold + count * 3,
              food: s.resources.food + count * 3,
            },
          }));
        }
      }

      // 3. Tự động thu nhận lưu dân (Nhà Chính Lv.4+)
      if (mainLevel >= 4 && auto?.autoRefugees) {
        const pending = (get().pendingRefugees ?? []).filter(
          (w) => !w.departed && (w.daysRemaining ?? 0) > 0
        );
        for (const wave of pending) {
          get().acceptRefugeeWave(wave.id, 'full');
        }
      }

      // 4. Tự động luyện binh (Nhà Chính Lv.4+ · tiêu hao dân rảnh, vàng, lương và binh khí thật)
      if (mainLevel >= 4 && auto?.autoTrain) {
        const hasBarracks = layout.buildings.some(
          (b) => b.type === 'barracks' && b.status === 'active'
        );
        const curState = get();
        const res = curState.resources;
        const baseCityPop = curState.cities.find((c) => c.id === base.id)?.population;
        const totalPoolWeapons = res.swords + res.bows + res.spears;
        if (hasBarracks && baseCityPop && baseCityPop.idleLaborers >= 5 && totalPoolWeapons >= 5 && res.gold >= 20 && res.food >= 10) {
          const usedWeapons = deductWeaponsFromPool(res, 5);
          const deltaRoster = {
            swordsman: usedWeapons.swords,
            archer: usedWeapons.bows,
            spearman: usedWeapons.spears,
          };
          set((s) => {
            const nextSwords = Math.max(0, s.resources.swords - usedWeapons.swords);
            const nextBows = Math.max(0, s.resources.bows - usedWeapons.bows);
            const nextSpears = Math.max(0, s.resources.spears - usedWeapons.spears);
            return {
              cities: s.cities.map((c) =>
                c.id === base.id && c.population
                  ? {
                      ...c,
                      troops: c.troops + 5,
                      population: {
                        ...c.population,
                        idleLaborers: Math.max(0, c.population.idleLaborers - 5),
                        combatTroops: c.population.combatTroops + 5,
                        trainedRoster: mergeTrainedRoster(getCityTrainedRoster(c.population), deltaRoster, 1),
                      },
                    }
                  : c
              ),
              resources: {
                ...s.resources,
                gold: s.resources.gold - 20,
                food: s.resources.food - 10,
                swords: nextSwords,
                bows: nextBows,
                spears: nextSpears,
                weapons: nextSwords + nextBows + nextSpears,
                troops: s.resources.troops + 5,
              },
            };
          });
        }
      }
    }

    if (!isEvacuating) {
    // 5. Cập nhật tiến độ do thám của các Chòi Canh
    const activeScouts = get().activeWatchtowerScouts ?? {};
    const scoutEntries = Object.entries(activeScouts);
    if (scoutEntries.length > 0) {
      const nextScouts: Record<string, WatchtowerScoutTask> = {};
      const completed: WatchtowerScoutTask[] = [];
      for (const [wtId, task] of scoutEntries) {
        const rem = task.daysRemaining - 1;
        if (rem <= 0) {
          completed.push(task);
        } else {
          nextScouts[wtId] = { ...task, daysRemaining: rem };
        }
      }
      set({ activeWatchtowerScouts: nextScouts });
      for (const done of completed) {
        get().markRegionScouted(done.targetId);
        notify.success(`Trinh sát đã hoàn tất do thám ${done.targetName}! Sương mù đã được vén mở.`);
      }
    }

    // 6. Cập nhật tiến độ Đi Săn Thường (Cấp 1-3 · cân bằng dưới Đồn Điền)
    const normalHunts = get().activeNormalHunt ?? {};
    const normalEntries = Object.entries(normalHunts);
    if (normalEntries.length > 0) {
      const nextNormal: Record<string, WatchtowerNormalHuntTask> = {};
      const doneNormal: Array<{ wtId: string; task: WatchtowerNormalHuntTask }> = [];
      for (const [wtId, task] of normalEntries) {
        const rem = task.daysRemaining - 1;
        if (rem <= 0) doneNormal.push({ wtId, task });
        else nextNormal[wtId] = { ...task, daysRemaining: rem };
      }
      set({ activeNormalHunt: nextNormal });
      for (const { wtId, task: done } of doneNormal) {
        const curState = get();
        let huntMult = 1;
        for (const lay of Object.values(curState.regionLayouts ?? {})) {
          const wt = lay.buildings.find((b) => b.id === wtId);
          if (wt?.supervisorGeneralId) {
            const supGen = curState.generals.find((g) => g.id === wt.supervisorGeneralId && !g.isDeceased);
            if (supGen) {
              huntMult = 1 + getSupervisorBuildingBuff('watchtower', supGen).watchtowerHuntYieldBonusPct / 100;
            }
            break;
          }
        }
        const foodGain = Math.round((done.tier === 1 ? 24 : done.tier === 2 ? 32 : 40) * huntMult);
        const woodGain = Math.round((done.tier >= 2 ? (done.tier === 2 ? 14 : 20) : 0) * huntMult);
        const oreGain = Math.round((done.tier === 3 ? 9 : 0) * huntMult);
        set((s) => {
          const baseLayout = s.regionLayouts?.lam_son;
          const { foodCap, materialCap } = getBaseStorageCaps(baseLayout);
          const curWood = s.resources.wood ?? 0;
          const curOre = s.resources.ironOre ?? 0;
          return {
            resources: {
              ...s.resources,
              food: Math.min(Math.max(s.resources.food, foodCap), s.resources.food + foodGain),
              wood: Math.min(Math.max(curWood, materialCap), curWood + woodGain),
              ironOre: Math.min(Math.max(curOre, materialCap), curOre + oreGain),
            },
          };
        });
        notify.success(
          `Đội săn Cấp ${done.tier} trở về: +${foodGain} Lương${woodGain ? `, +${woodGain} Gỗ` : ''}${oreGain ? `, +${oreGain} Quặng thô` : ''}!`
        );
      }
    }

    // 7. Cập nhật tiến độ Đi Săn Bảo Vật Hiếm (Cấp 4 · có cơ hội thu phục Voi rừng)
    const rareHunts = get().activeRareHunt ?? {};
    const rareEntries = Object.entries(rareHunts);
    if (rareEntries.length > 0) {
      const nextRare: Record<string, WatchtowerRareHuntTask> = {};
      const doneRare: WatchtowerRareHuntTask[] = [];
      for (const [wtId, task] of rareEntries) {
        const rem = task.daysRemaining - 1;
        if (rem <= 0) doneRare.push(task);
        else nextRare[wtId] = { ...task, daysRemaining: rem };
      }
      set({ activeRareHunt: nextRare });
      const rarePool = FORAGED_ITEM_CATALOG.filter((it) => it.rare);
      for (const done of doneRare) {
        const picked = rarePool[Math.floor(Math.random() * rarePool.length)] ?? FORAGED_ITEM_CATALOG[3];
        const newItem: ForagedInventoryItem = {
          uid: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          itemId: picked.id,
          name: picked.name,
          rare: true,
          basePrice: picked.basePrice,
        };
        let tamedElephant = false;
        set((s) => {
          const gainElephant = (s.resources.elephants ?? 0) === 0 || Math.random() < 0.4;
          tamedElephant = gainElephant;
          return {
            foragedInventory: [newItem, ...(s.foragedInventory ?? [])],
            ...(gainElephant
              ? { resources: { ...s.resources, elephants: (s.resources.elephants ?? 0) + 1 } }
              : {}),
          };
        });
        notify.success(
          `${done.leaderName} hoàn tất săn Cấp 4, thu được BẢO VẬT HIẾM [${picked.name}]${tamedElephant ? ' và thu phục +1 Voi Rừng' : ''}!`
        );
      }
    }
    }

    // 8. Đếm ngược thời gian sơ tán (nếu đang ở Trại Dã Chiến)
    const evacDays = get().evacuationDaysRemaining ?? 0;
    if (evacDays > 0) {
      const nextEvac = evacDays - 1;
      set({ evacuationDaysRemaining: nextEvac });
      if (nextEvac === 0) {
        notify.success('Quân Minh đã rút khỏi vùng Lam Sơn! Nghĩa quân có thể trở về tái thiết căn cứ.');
      }
    }
  },
});
