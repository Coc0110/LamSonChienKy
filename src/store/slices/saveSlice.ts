import type { StateCreator } from 'zustand';
import type { GameStore } from './types';
import type { General, TacticalFormation } from '../../types';
import { ensureFormationRosterAndLayers } from '../../utils/armyCompositionUtils';
import { generateEnemyCityLayout, generateLamSonStarterLayout } from '../../utils/regionLayoutGenerator';
import { notify } from '../dialogStore';
import { useUIStore } from '../uiStore';
import { START_DAY, START_MONTH, START_YEAR, INITIAL_CITIES, INITIAL_CONNECTIONS, INITIAL_STRUCTURES } from '../../data/mapData';
import { INITIAL_GENERALS } from '../../data/generalsData';
import { createInitialStarterFormation, resetArmyModuleState } from './armySlice';
import { createInitialRefugeeWave } from './militarySlice';
import {
  createInitialGarrisonSuspicion,
  ensureGarrisonSuspicionMap,
} from '../../utils/suspicionUtils';

export const SAVE_GAME_STORAGE_KEY = 'lam_son_save_game_state_v1';
export const CHECKPOINTS_STORAGE_KEY = 'lam_son_checkpoints_v1';
const MAX_CHECKPOINTS = 3;

export interface SavedGameMeta {
  day: number;
  month: number;
  year: number;
  savedAt: string;
  troops: number;
  food: number;
  gold: number;
  suspicion: number;
  morale: number;
  mainHallLevel: number;
  lamSonCitiesCount: number;
  claimedQuestsCount: number;
  hasUprising: boolean;
}

export function getSavedGameMeta(): SavedGameMeta | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SAVE_GAME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.day !== 'number') return null;
    const lamSonBuildings = parsed.regionLayouts?.lam_son?.buildings;
    const mainHall = Array.isArray(lamSonBuildings)
      ? lamSonBuildings.find((b: { type?: string; status?: string }) => b?.type === 'main_hall' && b?.status !== 'destroyed')
      : null;
    const lamSonCitiesCount = Array.isArray(parsed.cities)
      ? parsed.cities.filter((c: { faction?: string }) => c?.faction === 'lam_son').length
      : 1;
    return {
      day: parsed.day,
      month: parsed.month ?? START_MONTH,
      year: parsed.year ?? START_YEAR,
      savedAt: parsed.savedAt || '',
      troops: Number(parsed.resources?.troops ?? 0),
      food: Number(parsed.resources?.food ?? 0),
      gold: Number(parsed.resources?.gold ?? 0),
      suspicion: Number(parsed.suspicion ?? 0),
      morale: Number(parsed.resources?.morale ?? 0),
      mainHallLevel: typeof mainHall?.level === 'number' ? mainHall.level : 0,
      lamSonCitiesCount: lamSonCitiesCount > 0 ? lamSonCitiesCount : 1,
      claimedQuestsCount: Array.isArray(parsed.claimedQuestIds) ? parsed.claimedQuestIds.length : 0,
      hasUprising: Boolean(parsed.hasUprising),
    };
  } catch {
    return null;
  }
}

export type GameStatus = 'playing' | 'victory' | 'defeat';

export interface CheckpointMeta {
  id: string;
  label: string;
  day: number;
  month: number;
  year: number;
  savedAt: string;
}

interface StoredCheckpoint extends CheckpointMeta {
  payload: Record<string, unknown>;
}

const loadStoredCheckpoints = (): StoredCheckpoint[] => {
  try {
    const raw = localStorage.getItem(CHECKPOINTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

// Tự động bỏ qua hướng dẫn tân thủ khi tải bản lưu đã sửa kho & nâng cấp Nhà Chính
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const syncTutorialDismissedOnRestore = (saveData: any) => {
  const buildings = saveData?.regionLayouts?.lam_son?.buildings;
  if (!Array.isArray(buildings)) return;
  type SavedB = { type?: string; status?: string; hp?: number; maxHp?: number; level?: number };
  const active = (buildings as SavedB[]).filter((b) => b && b.status !== 'destroyed');
  const foodStorage = active.find((b) => b.type === 'food_storage');
  const armory = active.find((b) => b.type === 'armory');
  const mainHall = active.find((b) => b.type === 'main_hall');
  const repairedFood = !foodStorage || (foodStorage.hp ?? 0) >= (foodStorage.maxHp ?? 1);
  const repairedArmory = !armory || (armory.hp ?? 0) >= (armory.maxHp ?? 1);
  const upgradedHall = Boolean(mainHall && (mainHall.level ?? 0) >= 1);
  if (repairedFood && repairedArmory && upgradedHall) {
    useUIStore.getState().setTutorialDismissed(true);
  }
};

const buildSavePayload = (state: GameStore) => ({
  version: 2,
  savedAt: new Date().toLocaleString('vi-VN'),
  day: state.day,
  month: state.month,
  year: state.year,
  canhHour: state.canhHour,
  isPaused: state.isPaused,
  timeMode: state.timeMode,
  previousActiveTimeMode: state.previousActiveTimeMode,
  isWarMode: state.isWarMode,
  hasUprising: state.hasUprising || false,
  gameSpeed: state.gameSpeed,
  resources: state.resources,
  cities: state.cities,
  structures: state.structures,
  generals: state.generals,
  formations: state.formations,
  suspicion: state.suspicion,
  garrisonSuspicion: state.garrisonSuspicion || {},
  bribeCount: state.bribeCount || 0,
  scoutMissions: state.scoutMissions || [],
  marketUsedThisMonth: state.marketUsedThisMonth || {},
  pendingMarketOrders: state.pendingMarketOrders || [],
  regionLayouts: state.regionLayouts || {},
  clearedTerrainKeys: state.clearedTerrainKeys || {},
  baseAutomation: state.baseAutomation || {},
  bushes: state.bushes || {},
  bushNextSpawnDay: state.bushNextSpawnDay || {},
  scoutedRegionIds: state.scoutedRegionIds || {},
  activeWatchtowerScouts: state.activeWatchtowerScouts || {},
  activeNormalHunt: state.activeNormalHunt || {},
  activeRareHunt: state.activeRareHunt || {},
  watchtowerLastRareHuntDay: state.watchtowerLastRareHuntDay || {},
  suspicionRateMultiplier: state.suspicionRateMultiplier ?? 1,
  evacuationDaysRemaining: state.evacuationDaysRemaining ?? 0,
  zeroFoodDays: state.zeroFoodDays ?? 0,
  lowMoraleDays: state.lowMoraleDays ?? 0,
  defeatReason: state.defeatReason ?? null,
  uprisingResult: state.uprisingResult ?? null,
  defenseFormationIds: state.defenseFormationIds || {},
  foragedInventory: state.foragedInventory || [],
  watchtowerLastForageDay: state.watchtowerLastForageDay || {},
  lastAuctionMonthKey: state.lastAuctionMonthKey ?? null,
  claimedQuestIds: state.claimedQuestIds || [],
  campaignStats: state.campaignStats || {
    raidsRepelled: 0,
    siegesAttempted: 0,
    citiesCaptured: 0,
    buildingsConstructed: 0,
    questsClaimed: 0,
  },
  militaryNotices: state.militaryNotices,
  pendingRefugees: state.pendingRefugees || [],
  lastRefugeeRecruitDay: state.lastRefugeeRecruitDay ?? -99,
  evacuationLastActionDay: state.evacuationLastActionDay ?? -1,
  pendingMingRaid: state.pendingMingRaid ?? null,
  activeStoryEventId: state.activeStoryEventId ?? null,
  triggeredStoryEventIds: state.triggeredStoryEventIds || [],
  inkStreams: state.inkStreams || [],
  mingCampaigns: state.mingCampaigns || [],
  intelClues: state.intelClues || [],
  mapFragments: state.mapFragments || [],
  sketchStrokes: state.sketchStrokes || [],
  activeScoutPings: state.activeScoutPings || [],
  warRoomSession: state.warRoomSession ?? null,
  warRoomSpeed: state.warRoomSpeed ?? 1,
  selectedInkStreamId: state.selectedInkStreamId ?? null,
  warRoomRealtime: state.warRoomRealtime ?? false,
  inkPassiveClueTimer: state.inkPassiveClueTimer ?? 0,
  inkCampaignSeed: state.inkCampaignSeed ?? 1418,
  activeFormationId: state.activeFormationId ?? 'formation_tien_phong_1',
  gameStatus: state.gameStatus,
});

const DEFAULT_SAVE_RESOURCES = {
  troops: 70,
  horses: 0,
  elephants: 0,
  food: 3500,
  wood: 180,
  ironOre: 60,
  eliteTroops: 0,
  weapons: 150,
  swords: 52,
  bows: 38,
  spears: 60,
  clothes: 400,
  gold: 600,
  morale: 95,
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const buildRestoredState = (saveData: any, currentState: GameStore): Partial<GameStore> => ({
  day: saveData.day ?? START_DAY,
  month: saveData.month ?? START_MONTH,
  year: saveData.year ?? START_YEAR,
  canhHour: saveData.canhHour ?? 4,
  isPaused: true,
  isAutoPaused: false,
  timeMode: 'pause',
  previousActiveTimeMode:
    saveData.timeMode === 'day' || saveData.timeMode === 'hour'
      ? saveData.timeMode
      : saveData.previousActiveTimeMode === 'day'
        ? 'day'
        : 'hour',
  isWarMode: saveData.isWarMode ?? (saveData.timeMode !== 'day'),
  hasUprising: saveData.hasUprising ?? false,
  gameSpeed: saveData.gameSpeed ?? 1,
  resources: { ...DEFAULT_SAVE_RESOURCES, ...(saveData.resources || {}) },
  cities: saveData.cities || INITIAL_CITIES,
  structures: saveData.structures || INITIAL_STRUCTURES,
  generals:
    saveData.generals && saveData.generals.length > 0
      ? INITIAL_GENERALS.map((initG) => {
          const savedG = saveData.generals.find((sg: General) => sg.id === initG.id);
          return savedG ? { ...initG, ...savedG } : initG;
        })
      : INITIAL_GENERALS,
  formations: ((saveData.formations || []) as TacticalFormation[]).map(ensureFormationRosterAndLayers),
  suspicion: saveData.suspicion ?? 15,
  garrisonSuspicion: ensureGarrisonSuspicionMap(
    saveData.garrisonSuspicion,
    saveData.cities || INITIAL_CITIES,
    saveData.suspicion ?? 15
  ),
  bribeCount: saveData.bribeCount ?? 0,
  scoutMissions: saveData.scoutMissions || [],
  marketUsedThisMonth: saveData.marketUsedThisMonth || {},
  pendingMarketOrders: saveData.pendingMarketOrders || [],
  regionLayouts: saveData.regionLayouts || currentState.regionLayouts,
  clearedTerrainKeys: saveData.clearedTerrainKeys || {},
  baseAutomation: saveData.baseAutomation || {},
  bushes: saveData.bushes || {},
  bushNextSpawnDay: saveData.bushNextSpawnDay || {},
  scoutedRegionIds: saveData.scoutedRegionIds || {},
  activeWatchtowerScouts: saveData.activeWatchtowerScouts || {},
  activeNormalHunt: saveData.activeNormalHunt || {},
  activeRareHunt: saveData.activeRareHunt || {},
  watchtowerLastRareHuntDay: saveData.watchtowerLastRareHuntDay || {},
  suspicionRateMultiplier: saveData.suspicionRateMultiplier ?? 1,
  evacuationDaysRemaining: saveData.evacuationDaysRemaining ?? 0,
  zeroFoodDays: saveData.zeroFoodDays ?? 0,
  lowMoraleDays: saveData.lowMoraleDays ?? 0,
  defeatReason: saveData.defeatReason ?? null,
  uprisingResult: saveData.uprisingResult ?? null,
  defenseFormationIds: saveData.defenseFormationIds || {},
  foragedInventory: saveData.foragedInventory || [],
  watchtowerLastForageDay: saveData.watchtowerLastForageDay || {},
  lastAuctionMonthKey: saveData.lastAuctionMonthKey ?? null,
  claimedQuestIds: Array.isArray(saveData.claimedQuestIds) ? saveData.claimedQuestIds : [],
  campaignStats: saveData.campaignStats || {
    raidsRepelled: 0,
    siegesAttempted: 0,
    citiesCaptured: 0,
    buildingsConstructed: 0,
    questsClaimed: 0,
  },
  pendingMingRaid: saveData.pendingMingRaid ?? null,
  activeStoryEventId: saveData.activeStoryEventId ?? null,
  triggeredStoryEventIds: Array.isArray(saveData.triggeredStoryEventIds)
    ? saveData.triggeredStoryEventIds
    : [],
  activeSiegeBattle: null,
  activeAmbushBattle: null,
  activeDefenseBattle: null,
  militaryNotices: saveData.militaryNotices || [],
  pendingRefugees: saveData.pendingRefugees || [],
  activeRefugeeModal: null,
  isRefugeeModalOpen: false,
  lastRefugeeRecruitDay: saveData.lastRefugeeRecruitDay ?? -99,
  evacuationLastActionDay: saveData.evacuationLastActionDay ?? -1,
  inkStreams: saveData.inkStreams || [],
  mingCampaigns: saveData.mingCampaigns || [],
  intelClues: saveData.intelClues || [],
  mapFragments: saveData.mapFragments || [],
  sketchStrokes: saveData.sketchStrokes || [],
  activeScoutPings: saveData.activeScoutPings || [],
  watchtowerBearingHint: null,
  warRoomSession: saveData.warRoomSession ?? null,
  warRoomSpeed: saveData.warRoomSpeed ?? 1,
  selectedInkStreamId: saveData.selectedInkStreamId ?? null,
  warRoomRealtime: saveData.warRoomRealtime ?? false,
  inkPassiveClueTimer: saveData.inkPassiveClueTimer ?? 0,
  inkCampaignSeed: saveData.inkCampaignSeed ?? 1418,
  activeFormationId: saveData.activeFormationId ?? 'formation_tien_phong_1',
  gameStatus: 'playing',
  lastSavedAt: saveData.savedAt || null,
});

export interface SaveSlice {
  gameStatus: GameStatus;
  lastSavedAt: string | null;
  checkpoints: CheckpointMeta[];
  saveGame: () => { success: boolean; message: string };
  loadGame: () => { success: boolean; message: string };
  createAutoCheckpoint: (label?: string) => void;
  loadCheckpoint: (checkpointId?: string) => { success: boolean; message: string };
  resetGame: () => void;
  setGameStatus: (status: GameStatus) => void;
}

export const createSaveSlice: StateCreator<GameStore, [], [], SaveSlice> = (set, get) => ({
  gameStatus: 'playing',
  lastSavedAt: null,
  checkpoints: loadStoredCheckpoints().map(({ id, label, day, month, year, savedAt }) => ({
    id,
    label,
    day,
    month,
    year,
    savedAt,
  })),

  setGameStatus: (status: GameStatus) => set({ gameStatus: status }),

  saveGame: () => {
    try {
      const saveData = buildSavePayload(get());
      localStorage.setItem(SAVE_GAME_STORAGE_KEY, JSON.stringify(saveData));
      set({ lastSavedAt: saveData.savedAt });
      notify.success(`Đã lưu quân cơ thành công! (${saveData.savedAt})`);
      return { success: true, message: `Lưu quân cơ thành công (${saveData.savedAt})` };
    } catch (err) {
      const isQuota =
        err instanceof Error &&
        (err.name === 'QuotaExceededError' ||
          err.message.toLowerCase().includes('quota'));
      const msg = isQuota
        ? 'Bộ nhớ trình duyệt (LocalStorage) đã đầy! Hãy xóa bớt dữ liệu cũ rồi lưu lại.'
        : 'Lỗi khi ghi nhớ quân cơ vào bộ nhớ trình duyệt!';
      notify.error(msg);
      return { success: false, message: msg };
    }
  },

  loadGame: () => {
    try {
      const raw = localStorage.getItem(SAVE_GAME_STORAGE_KEY);
      if (!raw) {
        notify.warning('Chưa có bản ghi quân cơ nào được lưu trước đó!');
        return { success: false, message: 'Chưa có bản ghi quân cơ' };
      }

      const saveData = JSON.parse(raw);
      if (
        !saveData ||
        typeof saveData !== 'object' ||
        typeof saveData.day !== 'number' ||
        typeof saveData.month !== 'number' ||
        typeof saveData.year !== 'number'
      ) {
        notify.error('Tệp quân cơ đã lưu bị hỏng hoặc thiếu trường dữ liệu cốt lõi!');
        return { success: false, message: 'Tệp quân cơ bị hỏng' };
      }

      const saveVersion = typeof saveData.version === 'number' ? saveData.version : 1;
      resetArmyModuleState();
      set({
        ...buildRestoredState(saveData, get()),
        gameStatus: saveData.gameStatus || 'playing',
      });
      syncTutorialDismissedOnRestore(saveData);

      const migNote = saveVersion < 2 ? ' (đã tự động chuyển đổi từ phiên bản lưu cũ v1)' : '';
      notify.success(`Đã phục hồi quân cơ ngày ${saveData.day}/${saveData.month}/${saveData.year}${migNote}!`);
      return { success: true, message: `Phục hồi quân cơ thành công${migNote}` };
    } catch {
      notify.error('Tệp quân cơ đã lưu bị hỏng hoặc không tương thích!');
      return { success: false, message: 'Tệp quân cơ bị hỏng' };
    }
  },

  createAutoCheckpoint: (label?: string) => {
    try {
      const state = get();
      const payload = buildSavePayload(state);
      const entry: StoredCheckpoint = {
        id: `cp_${state.year}_${state.month}_${state.day}_${Date.now()}`,
        label: label || `Đầu Quý (${state.day}/${state.month}/${state.year})`,
        day: state.day,
        month: state.month,
        year: state.year,
        savedAt: payload.savedAt,
        payload,
      };
      const existing = loadStoredCheckpoints();
      const updated = [entry, ...existing].slice(0, MAX_CHECKPOINTS);
      localStorage.setItem(CHECKPOINTS_STORAGE_KEY, JSON.stringify(updated));
      set({
        checkpoints: updated.map(({ id, label: cpLabel, day, month, year, savedAt }) => ({
          id,
          label: cpLabel,
          day,
          month,
          year,
          savedAt,
        })),
      });
    } catch {
      // Ignore storage quota errors for background checkpoints
    }
  },

  loadCheckpoint: (checkpointId?: string) => {
    try {
      const stored = loadStoredCheckpoints();
      const target = checkpointId ? stored.find((cp) => cp.id === checkpointId) : stored[0];
      if (!target) {
        notify.warning('Chưa có Mốc Tự Động (Checkpoint) nào được lưu!');
        return { success: false, message: 'Không tìm thấy checkpoint' };
      }
      resetArmyModuleState();
      set(buildRestoredState(target.payload, get()));
      syncTutorialDismissedOnRestore(target.payload);
      notify.success(`Đã quay lại mốc ${target.label}!`);
      return { success: true, message: `Quay lại mốc ${target.label}` };
    } catch {
      notify.error('Không thể khôi phục dữ liệu Checkpoint!');
      return { success: false, message: 'Lỗi khôi phục checkpoint' };
    }
  },

  resetGame: () => {
    try {
      localStorage.removeItem(SAVE_GAME_STORAGE_KEY);
      localStorage.removeItem(CHECKPOINTS_STORAGE_KEY);
    } catch {
      // Ignore
    }

    const freshLayouts: GameStore['regionLayouts'] = {};
    for (const city of INITIAL_CITIES) {
      freshLayouts[city.id] =
        city.faction === 'lam_son' || city.hasBase
          ? generateLamSonStarterLayout(city.id)
          : generateEnemyCityLayout(city);
    }

    const ui = useUIStore.getState();
    resetArmyModuleState();
    ui.setActiveModal(null);
    ui.setActiveRegion3D(null);
    ui.setMarchDrawMode(null);
    ui.setPlacementMode(null);
    ui.setBaseRelocateMode(null);
    ui.set3DBuildPaletteOpen(false);
    ui.setMilitaryBookOpen(false);
    ui.setWarRoomOpen(false);

    set({
      day: START_DAY,
      month: START_MONTH,
      year: START_YEAR,
      canhHour: 4,
      timeMode: 'pause',
      previousActiveTimeMode: 'hour',
      isWarMode: true,
      isAutoPaused: false,
      isPaused: true,
      hasUprising: false,
      gameSpeed: 1,
      resources: {
        troops: 70,
        horses: 0,
        elephants: 0,
        food: 3500,
        wood: 180,
        ironOre: 60,
        eliteTroops: 0,
        weapons: 150,
        swords: 52,
        bows: 38,
        spears: 60,
        clothes: 400,
        gold: 600,
        morale: 95,
      },
      cities: INITIAL_CITIES,
      connections: INITIAL_CONNECTIONS,
      structures: INITIAL_STRUCTURES,
      generals: INITIAL_GENERALS,
      regionLayouts: freshLayouts,
      recruitmentNotice: null,
      militaryNotices: [],
      pendingRefugees: [createInitialRefugeeWave()],
      activeRefugeeModal: null,
      isRefugeeModalOpen: false,
      lastRefugeeRecruitDay: -99,
      suspicion: 15,
      garrisonSuspicion: createInitialGarrisonSuspicion(INITIAL_CITIES, 15),
      bribeCount: 0,
      scoutMissions: [],
      marketUsedThisMonth: {},
      pendingMarketOrders: [],
      clearedTerrainKeys: {},
      baseAutomation: {},
      bushes: {},
      bushNextSpawnDay: {},
      scoutedRegionIds: {},
      activeWatchtowerScouts: {},
      activeNormalHunt: {},
      activeRareHunt: {},
      watchtowerLastRareHuntDay: {},
      suspicionRateMultiplier: 1,
      evacuationDaysRemaining: 0,
      evacuationLastActionDay: -1,
      zeroFoodDays: 0,
      lowMoraleDays: 0,
      defeatReason: null,
      uprisingResult: null,
      pendingMingRaid: null,
      activeStoryEventId: null,
      triggeredStoryEventIds: [],
      activeSiegeBattle: null,
      activeAmbushBattle: null,
      activeDefenseBattle: null,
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
      checkpoints: [],
      inkStreams: [],
      mingCampaigns: [],
      intelClues: [],
      mapFragments: [],
      sketchStrokes: [],
      activeScoutPings: [],
      watchtowerBearingHint: null,
      warRoomSession: null,
      warRoomSpeed: 1,
      selectedInkStreamId: null,
      warRoomRealtime: false,
      inkPassiveClueTimer: 0,
      inkCampaignSeed: 1418,
      formations: [createInitialStarterFormation()],
      activeFormationId: 'formation_tien_phong_1',
      gameStatus: 'playing',
      lastSavedAt: null,
    });

    notify.info('Đã khởi tạo lại đại nghiệp Lam Sơn (1416–1418)!');
  },
});
