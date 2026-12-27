import type { StateCreator } from 'zustand';
import type { GameStore } from './types';
import type {
  ActiveScoutPing,
  ChiLinhStance,
  InkFormMode,
  InkPoint,
  InkSpeedMode,
  InkStream,
  IntelClue,
  MapIntelFragment,
  MingCampaignPlan,
  SketchStroke,
  WarRoomScenarioMode,
  WarRoomSessionMeta,
  WatchtowerBearingHint,
} from '../../types/inkWar';
import type { DistrictInfo } from '../../types/map';
import districtData from '../../data/districtPolygons.json';
import { getGridTerrainAt } from '../../data/terrainGrid';
import { getFormationMapPos } from '../../utils/marchPathUtils';
import {
  EMPTY_ROSTER,
  buildLayersFromRoster,
  deductFromTrainedRoster,
  getCityTrainedRoster,
  takeFromTrainedRoster,
  rosterTotal,
} from '../../utils/armyCompositionUtils';
import { getCalendarAbsDay } from '../../utils/timelineUtils';
import {
  CHI_LINH_POS,
  LAM_SON_FALLBACK_POS,
  advanceMingCampaign,
  computeBaseFortificationBonus,
  computeCompassBearing,
  createScoutReportClueAndFragment,
  decodeClueToFragment,
  generateDynamicMingCampaign,
  generateLiveIntelClue,
  generateTargetedMingRaidCampaign,
  mergeInkStreams,
  splitInkStream,
  stepInkStreams,
  trySnapFragment,
} from '../../utils/inkFlowEngine';
import { resetTriggeredGarrisonSuspicion } from '../../utils/suspicionUtils';
import { notify } from '../dialogStore';
import { useUIStore } from '../uiStore';
import { sounds } from '../../utils/soundEffects';

const ALL_DISTRICTS: DistrictInfo[] =
  (districtData as unknown as { districts?: DistrictInfo[] }).districts || [];

function formatDateLabel(day: number, month: number, year: number): string {
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

function findDistrictNameAt(pt: InkPoint): string {
  let closest = 'Thanh Hóa';
  let minD = Infinity;
  for (const d of ALL_DISTRICTS) {
    const dist = Math.hypot(d.center[0] - pt.x, d.center[1] - pt.y);
    if (dist < minD) {
      minD = dist;
      closest = d.name;
    }
  }
  return closest;
}

function refundActiveMingCampaigns(
  cities: GameStore['cities'],
  mingCampaigns: MingCampaignPlan[],
  inkStreams: InkStream[]
): GameStore['cities'] {
  const refundedByCity = new Map<string, number>();
  for (const camp of mingCampaigns) {
    if (!camp.active) continue;
    for (const s of inkStreams) {
      if (
        s.faction === 'ming' &&
        s.role === 'combat' &&
        s.troops > 0 &&
        (s.id === camp.mainStreamId ||
          s.id === camp.branchStreamId ||
          s.parentStreamId === camp.mainStreamId ||
          s.parentStreamId === camp.branchStreamId)
      ) {
        refundedByCity.set(
          camp.sourceCityId,
          (refundedByCity.get(camp.sourceCityId) ?? 0) + Math.round(s.troops)
        );
      }
    }
  }
  if (refundedByCity.size === 0) return cities;
  return cities.map((c) => {
    const ref = refundedByCity.get(c.id) ?? 0;
    return ref > 0 && c.faction === 'ming' ? { ...c, troops: c.troops + ref } : c;
  });
}

function getHighestWatchtowerLevel(state: GameStore): number {
  let maxLv = 1;
  const layouts = state.regionLayouts || {};
  for (const city of state.cities || []) {
    if (city.faction !== 'lam_son') continue;
    const layout = layouts[city.id];
    if (!layout) continue;
    for (const b of layout.buildings || []) {
      if (b.type === 'watchtower' && b.status === 'active') {
        maxLv = Math.max(maxLv, b.level || 1);
      }
    }
  }
  return maxLv;
}

function getAvailableWarRoomGenerals(
  state: GameStore,
  usedGeneralIds: Set<string>
): Array<{ id: string; name: string; isLeLoi: boolean; combat: number }> {
  const unlocked = (state.generals || []).filter(
    (g) => g.unlocked && !usedGeneralIds.has(g.id)
  );
  return unlocked
    .map((g) => ({
      id: g.id,
      name: g.name,
      isLeLoi: g.id === 'le_loi',
      combat: (g.stats?.martial ?? 70) + (g.stats?.command ?? 70),
    }))
    .sort((a, b) => {
      if (a.isLeLoi && !b.isLeLoi) return -1;
      if (!a.isLeLoi && b.isLeLoi) return 1;
      return b.combat - a.combat;
    });
}

function computeInitialBaseReserve(state: GameStore, choice: 'ambush' | 'defense' | 'evacuate'): number {
  const lamSonBase =
    state.cities.find((c) => c.id === 'lam_son') ||
    state.cities.find((c) => c.faction === 'lam_son') ||
    state.cities[0];
  const idleLaborers = Math.max(0, lamSonBase?.population?.idleLaborers ?? 0);
  // Dân đinh/tráng phu còn ở lại bản doanh có thể huy động khẩn cấp thành đội quân bổ sung
  if (choice === 'defense') return Math.round(idleLaborers * 0.35);
  if (choice === 'evacuate') return Math.round(idleLaborers * 0.25);
  return Math.max(40, Math.round(idleLaborers * 0.5));
}

function buildPlayerStreamsForRaid(
  state: GameStore,
  lamSonPos: InkPoint,
  choice: 'ambush' | 'defense' | 'evacuate',
  fortificationBonus: number
): InkStream[] {
  const lamSonBase =
    state.cities.find((c) => c.id === 'lam_son') ||
    state.cities.find((c) => c.faction === 'lam_son') ||
    state.cities[0];

  const usedGenerals = new Set<string>();
  const takeGeneral = (preferLeLoi = false): { id: string; name: string; isLeLoi: boolean } => {
    const avail = getAvailableWarRoomGenerals(state, usedGenerals);
    let pick = preferLeLoi ? avail.find((g) => g.isLeLoi) ?? avail[0] : avail.find((g) => !g.isLeLoi) ?? avail[0];
    if (!pick) {
      pick = preferLeLoi
        ? { id: 'le_loi', name: 'Lê Lợi', isLeLoi: true, combat: 180 }
        : { id: 'le_lai', name: 'Lê Lai', isLeLoi: false, combat: 170 };
    }
    usedGenerals.add(pick.id);
    return { id: pick.id, name: pick.name, isLeLoi: pick.isLeLoi };
  };

  const playerFormations = state.formations.filter(
    (f) => (f.faction ?? 'lam_son') === 'lam_son' && f.totalTroops > 0
  );
  const reservePool = Math.max(
    0,
    lamSonBase?.population?.combatTroops ?? lamSonBase?.troops ?? 0
  );
  const formationSum = playerFormations.reduce((s, f) => s + f.totalTroops, 0);
  const realPoolSum = formationSum + reservePool;
  const totalAvailable =
    realPoolSum > 0 ? realPoolSum : Math.round(state.resources.troops || 0);
  const effectiveTotal = Math.max(30, totalAvailable);
  const reserveKey = `__base_reserve_${lamSonBase?.id ?? 'lam_son'}`;

  // Đối sách 2 (Cố thủ): gom lực lượng thành 1 chấm mực phòng thủ lớn, đậm đặc ngay tại Bản doanh Lam Sơn (Lê Lợi cầm đầu)
  if (choice === 'defense') {
    const primaryFormId = playerFormations[0]?.id ?? reserveKey;
    const cmd = takeGeneral(true);
    return [
      {
        id: 'ink_ls_garrison_main',
        name: 'Quân Cố Thủ Lam Sơn',
        faction: 'lam_son',
        role: 'combat',
        formationId: primaryFormId,
        generalId: cmd.id,
        generalName: cmd.name,
        isLeLoi: cmd.isLeLoi,
        troops: effectiveTotal,
        maxTroops: effectiveTotal,
        morale: Math.max(50, Math.round(state.resources.morale ?? 90)),
        supplyLevel: 100,
        stamina: 100,
        formMode: 'balanced',
        speedMode: 'normal',
        trail: [{ ...lamSonPos }],
        waypoints: [],
        ambushCharge: 0,
        isSupplyCut: false,
        isTrapped: false,
        isGarrisonedAtBase: true,
        fortificationBonus,
      },
    ];
  }

  // Đối sách 3 (Rút lui lên Chí Linh): toàn quân tụ thành 1 vệt mực rút gấp từ Lam Sơn lên Núi Chí Linh (Lê Lợi cầm đầu)
  if (choice === 'evacuate') {
    const primaryFormId = playerFormations[0]?.id ?? reserveKey;
    const cmd = takeGeneral(true);
    const midRetreat: InkPoint = {
      x: (lamSonPos.x + CHI_LINH_POS.x) * 0.5,
      y: (lamSonPos.y + CHI_LINH_POS.y) * 0.5 - 0.15,
    };
    return [
      {
        id: 'ink_ls_evacuate_main',
        name: 'Đoàn Quân Sơ Tán Chí Linh',
        faction: 'lam_son',
        role: 'combat',
        formationId: primaryFormId,
        generalId: cmd.id,
        generalName: cmd.name,
        isLeLoi: cmd.isLeLoi,
        troops: effectiveTotal,
        maxTroops: effectiveTotal,
        morale: Math.max(45, Math.round((state.resources.morale ?? 85) - 4)),
        supplyLevel: 95,
        stamina: 100,
        formMode: 'narrow',
        speedMode: 'retreat',
        trail: [{ ...lamSonPos }],
        waypoints: [midRetreat, { ...CHI_LINH_POS }],
        ambushCharge: 0,
        isSupplyCut: false,
        isTrapped: false,
      },
    ];
  }

  // Đối sách 1 (Nghênh chiến): Chúa công Lê Lợi luôn ở lại Bản Doanh Lam Sơn (1 chấm mực đen tại căn cứ để phòng thủ hoặc rút lui khi tình hình không ổn);
  // các cánh quân xuất chiến tiền phương do các danh tướng khác (Lê Lai, Đinh Lễ, Nguyễn Xí...) cầm quân!
  const streams: InkStream[] = [];
  const leLoiCmd = takeGeneral(true);
  const idleLaborers = Math.max(0, lamSonBase?.population?.idleLaborers ?? 0);
  const campGarrisonTroops = Math.max(35, Math.min(80, Math.round(idleLaborers * 0.25) || 40));

  if (playerFormations.length >= 2) {
    playerFormations.forEach((f) => {
      const pos = getFormationMapPos(f, state.cities);
      const cmd = takeGeneral(false);
      streams.push({
        id: `ink_ls_${f.id}`,
        name: f.name,
        faction: 'lam_son',
        role: 'combat',
        formationId: f.id,
        generalId: cmd.id,
        generalName: cmd.name,
        isLeLoi: false,
        troops: f.totalTroops,
        maxTroops: Math.max(f.totalTroops, 200),
        morale: f.morale ?? 95,
        supplyLevel: 100,
        stamina: 100,
        formMode: 'balanced',
        speedMode: 'normal',
        trail: [{ x: pos.x, y: pos.y }],
        waypoints: [],
        ambushCharge: 0,
        isSupplyCut: false,
        isTrapped: false,
      });
    });
    // Chấm mực đen tại Bản Doanh Lam Sơn do Chúa công Lê Lợi giữ doanh trại (tiện rút lui nếu bất lợi)
    streams.push({
      id: 'ink_ls_base_le_loi',
      name: 'Bản Doanh Lam Sơn',
      faction: 'lam_son',
      role: 'combat',
      formationId: reserveKey,
      generalId: leLoiCmd.id,
      generalName: leLoiCmd.name,
      isLeLoi: true,
      troops: Math.max(campGarrisonTroops, reservePool),
      maxTroops: Math.max(campGarrisonTroops, reservePool),
      morale: Math.max(65, Math.round(state.resources.morale ?? 92)),
      supplyLevel: 100,
      stamina: 100,
      formMode: 'balanced',
      speedMode: 'normal',
      trail: [{ ...lamSonPos }],
      waypoints: [],
      ambushCharge: 0,
      isSupplyCut: false,
      isTrapped: false,
      isGarrisonedAtBase: true,
      fortificationBonus,
    });
    return streams;
  }

  // Hai cánh quân xuất chiến tiền phương (tướng lĩnh cầm quân) + 1 chấm đen Bản Doanh Lam Sơn do Chúa công Lê Lợi trấn giữ
  const mainCmd = takeGeneral(false);
  const mainTroops = Math.max(20, Math.round(effectiveTotal * 0.56));
  const vanguardTroops = Math.max(0, effectiveTotal - mainTroops);
  streams.push({
    id: 'ink_ls_main',
    name: `Trung Quân (${mainCmd.name})`,
    faction: 'lam_son',
    role: 'combat',
    formationId: playerFormations[0]?.id ?? reserveKey,
    generalId: mainCmd.id,
    generalName: mainCmd.name,
    isLeLoi: false,
    troops: mainTroops,
    maxTroops: mainTroops,
    morale: Math.max(60, Math.round(state.resources.morale ?? 92)),
    supplyLevel: 100,
    stamina: 100,
    formMode: 'balanced',
    speedMode: 'normal',
    trail: [{ x: Math.min(95, lamSonPos.x + 0.42), y: Math.max(5, lamSonPos.y - 0.12) }],
    waypoints: [],
    ambushCharge: 0,
    isSupplyCut: false,
    isTrapped: false,
  });
  if (vanguardTroops >= 15) {
    const vanCmd = takeGeneral(false);
    streams.push({
      id: 'ink_ls_vanguard',
      name: `Tiền Quân (${vanCmd.name})`,
      faction: 'lam_son',
      role: 'combat',
      formationId: reserveKey,
      generalId: vanCmd.id,
      generalName: vanCmd.name,
      isLeLoi: false,
      troops: vanguardTroops,
      maxTroops: vanguardTroops,
      morale: Math.max(65, Math.round(state.resources.morale ?? 95)),
      supplyLevel: 100,
      stamina: 100,
      formMode: 'narrow',
      speedMode: 'normal',
      trail: [{ x: Math.min(95, lamSonPos.x + 0.65), y: Math.max(5, lamSonPos.y - 0.42) }],
      waypoints: [],
      ambushCharge: 0,
      isSupplyCut: false,
      isTrapped: false,
    });
  }
  // Chấm đen Bản Doanh Lam Sơn: Chúa công Lê Lợi luôn ở lại doanh trại cùng lực lượng hộ vệ, sẵn sàng cố thủ hoặc rút lui!
  streams.push({
    id: 'ink_ls_base_le_loi',
    name: 'Bản Doanh Lam Sơn',
    faction: 'lam_son',
    role: 'combat',
    generalId: leLoiCmd.id,
    generalName: leLoiCmd.name,
    isLeLoi: true,
    troops: campGarrisonTroops,
    maxTroops: campGarrisonTroops,
    morale: Math.max(68, Math.round(state.resources.morale ?? 94)),
    supplyLevel: 100,
    stamina: 100,
    formMode: 'balanced',
    speedMode: 'normal',
    trail: [{ ...lamSonPos }],
    waypoints: [],
    ambushCharge: 0,
    isSupplyCut: false,
    isTrapped: false,
    isGarrisonedAtBase: true,
    fortificationBonus,
  });
  return streams;
}

export interface InkWarSlice {
  inkStreams: InkStream[];
  mingCampaigns: MingCampaignPlan[];
  intelClues: IntelClue[];
  mapFragments: MapIntelFragment[];
  sketchStrokes: SketchStroke[];
  activeScoutPings: ActiveScoutPing[];
  watchtowerBearingHint: WatchtowerBearingHint | null;
  warRoomSession: WarRoomSessionMeta | null;
  warRoomSpeed: 1 | 2;
  selectedInkStreamId: string | null;
  warRoomRealtime: boolean;
  inkPassiveClueTimer: number;
  inkCampaignSeed: number;

  initWarRoomSession: () => void;
  startRaidInWarRoom: (
    raid: {
      cityId: string;
      cityName: string;
      sourceCityId?: string;
      sourceName: string;
      enemyTroops: number;
    },
    choice: 'ambush' | 'defense' | 'evacuate'
  ) => void;
  closeWarRoomSession: () => void;
  applyWarRoomOutcomeAndExit: () => void;
  setWarRoomRealtime: (active: boolean) => void;
  toggleWarRoomRealtime: () => void;
  setWarRoomSpeed: (speed: 1 | 2) => void;
  setChiLinhStance: (stance: ChiLinhStance) => void;
  selectInkStream: (id: string | null) => void;
  setInkStreamWaypoints: (streamId: string, waypoints: InkPoint[]) => void;
  appendInkStreamWaypoints: (streamId: string, extraWaypoints: InkPoint[]) => void;
  clearInkStreamWaypoints: (streamId: string) => void;
  setInkStreamModes: (
    streamId: string,
    modes: { formMode?: InkFormMode; speedMode?: InkSpeedMode }
  ) => void;
  setInkStreamSchedule: (
    streamId: string,
    schedule: { playerDepartDelayDays?: number; ambushOnArrive?: boolean }
  ) => void;
  toggleLastWaypointWait: (streamId: string) => void;
  cycleWaypointWaitAt: (streamId: string, waypointIndex: number) => void;
  setWaypointWaitAt: (streamId: string, waypointIndex: number, waitDays: number) => void;
  splitPlayerInkStream: (
    streamId: string,
    ratio?: number,
    branchWaypoints?: InkPoint[],
    options?: { branchTroops?: number; generalId?: string }
  ) => { success: boolean; message: string };
  spawnReserveArmyFromBase: (
    troops: number,
    generalId?: string
  ) => { success: boolean; message: string };
  triggerPincerAmbush: (
    streamIds: [string, string],
    delayDays?: number
  ) => { success: boolean; message: string };
  mergePlayerInkStreams: (
    targetId: string,
    sourceId: string
  ) => { success: boolean; message: string };
  dispatchMapScoutPing: (target: InkPoint) => { success: boolean; message: string };
  dispatchWatchtowerIntelScout: () => { success: boolean; message: string };
  decodeIntelClue: (clueId: string, spawnNearPos?: InkPoint) => InkPoint | null;
  pullFragmentFromTray: (fragmentId: string, dropCenter: InkPoint) => void;
  returnFragmentToTray: (fragmentId: string) => void;
  moveMapFragment: (fragmentId: string, nextCenter: InkPoint) => void;
  dropMapFragment: (fragmentId: string, dropCenter: InkPoint) => boolean;
  addSketchStroke: (stroke: Omit<SketchStroke, 'id'>) => void;
  undoSketchStroke: () => void;
  clearSketchStrokes: () => void;
  spawnNewMingCampaign: () => void;
  stepInkWar: (deltaDays: number) => void;
}

export const createInkWarSlice: StateCreator<GameStore, [], [], InkWarSlice> = (set, get) => ({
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

  initWarRoomSession: () => {
    const state = get();
    const lamSonBase =
      state.cities.find((c) => c.id === 'lam_son') ||
      state.cities.find((c) => c.faction === 'lam_son') ||
      state.cities[0];
    const lamSonPos: InkPoint = lamSonBase
      ? { x: lamSonBase.x, y: lamSonBase.y }
      : { ...LAM_SON_FALLBACK_POS };

    let nextStreams = [...state.inkStreams];
    let nextSelectedId = state.selectedInkStreamId;

    const hasPlayerStream = nextStreams.some((s) => s.faction === 'lam_son' && s.troops > 0);
    if (!hasPlayerStream && lamSonBase) {
      nextStreams.push(...buildPlayerStreamsForRaid(state, lamSonPos, 'ambush', 0.35));
    }

    if (!nextSelectedId || !nextStreams.some((s) => s.id === nextSelectedId)) {
      nextSelectedId = nextStreams.find((s) => s.faction === 'lam_son')?.id || null;
    }

    let nextCampaigns = [...state.mingCampaigns];
    let nextClues = [...state.intelClues];
    let nextSeed = state.inkCampaignSeed;
    let nextCities = state.cities;

    const hasActiveMing =
      nextCampaigns.some((c) => c.active) &&
      nextStreams.some((s) => s.faction === 'ming' && s.troops > 0);
    if (!hasActiveMing && state.cities.some((c) => c.faction === 'ming' && c.troops > 0)) {
      nextSeed += 37;
      const dateLabel = formatDateLabel(state.day, state.month, state.year);
      const totalDays = getCalendarAbsDay(state.year, state.month, state.day);
      const { plan, streams: mingStreams, initialClue } = generateDynamicMingCampaign(
        state.cities,
        totalDays,
        dateLabel,
        ALL_DISTRICTS,
        nextSeed
      );
      const sourceCity = state.cities.find((c) => c.id === plan.sourceCityId && c.faction === 'ming');
      const cappedTroops = sourceCity ? Math.min(sourceCity.troops, plan.initialTroops) : 0;
      if (cappedTroops > 0) {
        const adjustedStreams = mingStreams.map((ms) =>
          ms.id === plan.mainStreamId
            ? { ...ms, troops: cappedTroops, maxTroops: cappedTroops }
            : ms
        );
        const adjustedPlan: MingCampaignPlan = { ...plan, initialTroops: cappedTroops };
        nextCities = state.cities.map((c) =>
          c.id === plan.sourceCityId ? { ...c, troops: Math.max(0, c.troops - cappedTroops) } : c
        );
        nextCampaigns = [...nextCampaigns.filter((c) => c.active), adjustedPlan];
        nextStreams = [...nextStreams, ...adjustedStreams];
        nextClues = [initialClue, ...nextClues];
      }
    }

    const activeCamp = nextCampaigns.find((c) => c.active);
    const sourceCity = state.cities.find((c) => c.id === activeCamp?.sourceCityId);
    const fort = computeBaseFortificationBonus(state.regionLayouts?.[lamSonBase?.id ?? 'lam_son']);
    const lamSonInitial = Math.round(
      nextStreams.filter((s) => s.faction === 'lam_son').reduce((acc, s) => acc + s.troops, 0)
    );

    const nextSession: WarRoomSessionMeta = state.warRoomSession ?? {
      mode: 'free_skirmish',
      sourceCityId: sourceCity?.id ?? 'tay_do',
      sourceName: sourceCity?.name ?? 'Thành Tây Đô',
      targetCityId: lamSonBase?.id ?? 'lam_son',
      targetName: lamSonBase?.name ?? 'Lam Sơn',
      enemyInitialTroops: activeCamp?.initialTroops ?? 0,
      lamSonInitialTroops: lamSonInitial,
      elapsedDays: 0,
      prepDaysRemaining: 0,
      fortificationBonus: fort.bonus,
      fortificationSummary: fort.summary,
      chiLinhPos: { ...CHI_LINH_POS },
      lamSonPos,
      sourcePos: sourceCity ? { x: sourceCity.x, y: sourceCity.y } : { x: 59.29, y: 47.04 },
      mingOccupationDays: 0,
      mingOccupationTargetDays: 5,
      mingOccupierIntent: 'marching',
      baseDamagePct: 0,
      foodLostPct: 0,
      harassAlertLevel: 0,
      watchtowerScanCooldown: 0,
      baseReserveTroops: computeInitialBaseReserve(state, 'ambush'),
      baseRazeState: 'none',
      baseRazeDays: 0,
      baseRazeTargetDays: 0.25,
      outcome: 'ongoing',
    };

    set({
      cities: nextCities,
      inkStreams: nextStreams,
      mingCampaigns: nextCampaigns,
      intelClues: nextClues,
      selectedInkStreamId: nextSelectedId,
      inkCampaignSeed: nextSeed,
      warRoomSession: nextSession,
    });
  },

  startRaidInWarRoom: (raid, choice) => {
    const state = get();
    const restoredCities = refundActiveMingCampaigns(
      state.cities,
      state.mingCampaigns,
      state.inkStreams
    );
    const baseCity =
      restoredCities.find((c) => c.id === raid.cityId) ||
      restoredCities.find((c) => c.id === 'lam_son') ||
      restoredCities[0];
    const sourceCity =
      restoredCities.find((c) => c.id === raid.sourceCityId && c.faction === 'ming') ||
      restoredCities.find((c) => c.name === raid.sourceName && c.faction === 'ming') ||
      restoredCities.find((c) => c.faction === 'ming' && c.troops > 0);

    const lamSonPos: InkPoint = baseCity
      ? { x: baseCity.x, y: baseCity.y }
      : { ...LAM_SON_FALLBACK_POS };
    const sourcePos: InkPoint = sourceCity
      ? { x: sourceCity.x, y: sourceCity.y }
      : { x: 59.29, y: 47.04 };

    const mode: WarRoomScenarioMode =
      choice === 'ambush'
        ? 'raid_intercept'
        : choice === 'defense'
        ? 'raid_defense'
        : 'raid_evacuate';

    const departDelayDays = choice === 'ambush' ? 3.0 : choice === 'defense' ? 0.6 : 0.15;
    const layout = state.regionLayouts?.[baseCity?.id ?? 'lam_son'];
    const fort = computeBaseFortificationBonus(layout);

    const playerStreams = buildPlayerStreamsForRaid(state, lamSonPos, choice, fort.bonus);
    const lamSonInitialTroops = Math.round(
      playerStreams.reduce((sum, s) => sum + s.troops, 0)
    );

    const nextSeed = state.inkCampaignSeed + 53;
    const dateLabel = formatDateLabel(state.day, state.month, state.year);
    const totalDays = getCalendarAbsDay(state.year, state.month, state.day);

    const actualMingTroops = sourceCity
      ? Math.max(80, Math.min(sourceCity.troops, raid.enemyTroops))
      : Math.max(80, raid.enemyTroops);

    const { plan, streams: mingStreams, initialClue } = generateTargetedMingRaidCampaign(
      restoredCities,
      sourceCity?.id ?? 'tay_do',
      baseCity?.id ?? 'lam_son',
      actualMingTroops,
      totalDays,
      dateLabel,
      ALL_DISTRICTS,
      nextSeed,
      departDelayDays,
      mode
    );

    const nextCities = restoredCities.map((c) =>
      sourceCity && c.id === sourceCity.id
        ? { ...c, troops: Math.max(0, c.troops - actualMingTroops) }
        : c
    );

    // Trong Nghênh chiến (3 ngày trước xuất quân), mở sẵn 1 mảnh bản đồ đã ghép tại thành xuất phát để người chơi thấy đồng hồ đếm ngược
    const initialFragments: MapIntelFragment[] = [];
    const clues: IntelClue[] = [initialClue];
    if (choice === 'ambush' || choice === 'defense') {
      const originFrag = decodeClueToFragment(initialClue, mingStreams, dateLabel, sourcePos);
      originFrag.center = { ...sourcePos };
      originFrag.targetCenter = { ...sourcePos };
      originFrag.placed = true;
      originFrag.inTray = false;
      originFrag.liveReveal = true;
      initialFragments.push(originFrag);
      clues[0] = { ...initialClue, decoded: true, fragmentId: originFrag.id };
    }

    const session: WarRoomSessionMeta = {
      mode,
      sourceCityId: sourceCity?.id ?? 'tay_do',
      sourceName: sourceCity?.name ?? raid.sourceName,
      targetCityId: baseCity?.id ?? 'lam_son',
      targetName: baseCity?.name ?? raid.cityName,
      enemyInitialTroops: actualMingTroops,
      lamSonInitialTroops,
      elapsedDays: 0,
      prepDaysRemaining: departDelayDays,
      fortificationBonus: fort.bonus,
      fortificationSummary: fort.summary,
      chiLinhPos: { ...CHI_LINH_POS },
      lamSonPos,
      sourcePos,
      evacuationPhase: choice === 'evacuate' ? 'retreating' : undefined,
      chiLinhStance: choice === 'evacuate' ? 'conceal' : undefined,
      mingOccupationDays: 0,
      mingOccupationTargetDays: 5,
      mingOccupierIntent: 'marching',
      baseDamagePct: 0,
      foodLostPct: 0,
      harassAlertLevel: 0,
      watchtowerScanCooldown: 0,
      baseReserveTroops: computeInitialBaseReserve(state, choice),
      baseRazeState: 'none',
      baseRazeDays: 0,
      baseRazeTargetDays: 0.25,
      outcome: 'ongoing',
    };

    sounds.playDrum();
    const startRunning = choice === 'evacuate';
    set({
      cities: nextCities,
      pendingMingRaid: null,
      inkStreams: [...playerStreams, ...mingStreams],
      mingCampaigns: [plan],
      intelClues: clues,
      mapFragments: initialFragments,
      sketchStrokes: [],
      activeScoutPings: [],
      watchtowerBearingHint: null,
      warRoomSession: session,
      warRoomSpeed: 1,
      selectedInkStreamId: playerStreams[0]?.id ?? null,
      warRoomRealtime: startRunning,
      isPaused: !startRunning,
      timeMode: startRunning ? 'hour' : 'pause',
      previousActiveTimeMode: 'hour',
      isWarMode: true,
      inkPassiveClueTimer: 0,
      inkCampaignSeed: nextSeed,
    });

    const ui = useUIStore.getState();
    ui.setActiveRegion3D(null);
    ui.setWarRoomTool('select');
    ui.setWarRoomOpen(true);
    ui.setFlyToTarget(
      choice === 'evacuate'
        ? { x: (lamSonPos.x + CHI_LINH_POS.x) * 0.5, y: lamSonPos.y }
        : { x: (lamSonPos.x + sourcePos.x) * 0.5, y: (lamSonPos.y + sourcePos.y) * 0.5 }
    );

    if (choice === 'ambush') {
      notify.info(`Còn 3 ngày trước khi ${session.sourceName} xuất quân.`);
    } else if (choice === 'defense') {
      notify.info(`Cố thủ Lam Sơn (${fort.summary}).`);
    } else {
      notify.warning(`Toàn quân rút về Núi Chí Linh.`);
    }
  },

  setWarRoomRealtime: (active) => set({ warRoomRealtime: active }),
  toggleWarRoomRealtime: () =>
    set((s) => {
      if (s.warRoomSession && s.warRoomSession.outcome !== 'ongoing') {
        return { warRoomRealtime: false };
      }
      return { warRoomRealtime: !s.warRoomRealtime };
    }),
  setWarRoomSpeed: (speed) => set({ warRoomSpeed: speed }),
  selectInkStream: (id) => set({ selectedInkStreamId: id }),

  setChiLinhStance: (stance) => {
    const state = get();
    const session = state.warRoomSession;
    if (!session || session.mode !== 'raid_evacuate' || session.outcome !== 'ongoing') return;

    let nextStreams = state.inkStreams;
    const mingMain = state.inkStreams.find((s) => s.faction === 'ming' && s.role === 'combat' && s.troops > 0);
    const mingTargetPt =
      mingMain && mingMain.trail.length > 0
        ? mingMain.trail[mingMain.trail.length - 1]
        : session.lamSonPos;

    if (stance === 'conceal') {
      nextStreams = state.inkStreams.map((s) => {
        if (s.faction !== 'lam_son' || s.role !== 'combat' || s.troops <= 0) return s;
        const head = s.trail[s.trail.length - 1] ?? session.chiLinhPos;
        const nearChiLinh = Math.hypot(head.x - session.chiLinhPos.x, head.y - session.chiLinhPos.y) <= 1.25;
        return nearChiLinh
          ? { ...s, speedMode: 'ambush' as InkSpeedMode, formMode: 'narrow' as InkFormMode, waypoints: [] }
          : { ...s, speedMode: 'fast' as InkSpeedMode, waypoints: [{ ...session.chiLinhPos }] };
      });
      notify.info('Chuyển thế Ẩn Mình Giữ Dấu trên Núi Chí Linh — ém quân trong rừng sâu chờ giặc cạn lương.');
    } else if (stance === 'harass') {
      notify.info(
        'Chuyển thế Quấy Rối & Cắt Lương — hãy kéo nhánh quân ra cắt mạch lương vàng của giặc (cẩn thận lộ tung tích nếu đánh quá gần Lam Sơn!).'
      );
    } else if (stance === 'counterattack') {
      nextStreams = state.inkStreams.map((s) =>
        s.faction === 'lam_son' && s.role === 'combat' && s.troops > 0
          ? {
              ...s,
              speedMode: 'fast' as InkSpeedMode,
              formMode: 'balanced' as InkFormMode,
              waypoints: [{ ...mingTargetPt }],
            }
          : s
      );
      notify.info('Phát lệnh Phản Công từ Núi Chí Linh — toàn quân đánh xuống tập kích giặc Minh!');
    }

    set({
      inkStreams: nextStreams,
      warRoomSession: {
        ...session,
        chiLinhStance: stance,
      },
    });
  },

  setInkStreamWaypoints: (streamId, waypoints) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) =>
        s.id === streamId && s.faction === 'lam_son'
          ? {
              ...s,
              waypoints: waypoints.map((p) => ({ ...p })),
              speedMode: waypoints.length > 0 && s.speedMode === 'ambush' ? 'normal' : s.speedMode,
            }
          : s
      ),
    })),

  appendInkStreamWaypoints: (streamId, extraWaypoints) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) =>
        s.id === streamId && s.faction === 'lam_son'
          ? {
              ...s,
              waypoints: [...s.waypoints, ...extraWaypoints.map((p) => ({ ...p }))],
              speedMode:
                extraWaypoints.length > 0 && s.speedMode === 'ambush' ? 'normal' : s.speedMode,
            }
          : s
      ),
    })),

  clearInkStreamWaypoints: (streamId) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) =>
        s.id === streamId && s.faction === 'lam_son' ? { ...s, waypoints: [] } : s
      ),
    })),

  setInkStreamModes: (streamId, modes) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) => {
        if (s.id !== streamId || s.faction !== 'lam_son') return s;
        const nextSpeed = modes.speedMode ?? s.speedMode;
        const head = s.trail[s.trail.length - 1];
        // Vào Ẩn Phục lập tức thu gọn đuôi mực về 1 chấm duy nhất và xóa lộ trình đang đi
        if (modes.speedMode === 'ambush') {
          return {
            ...s,
            formMode: modes.formMode ?? s.formMode,
            speedMode: 'ambush' as InkSpeedMode,
            waypoints: [],
            trail: head ? [{ ...head }] : s.trail,
            ambushCharge: Math.max(s.ambushCharge, 0.85),
          };
        }
        return {
          ...s,
          formMode: modes.formMode ?? s.formMode,
          speedMode: nextSpeed,
        };
      }),
    })),

  setInkStreamSchedule: (streamId, schedule) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) =>
        s.id === streamId && s.faction === 'lam_son'
          ? {
              ...s,
              ...(schedule.playerDepartDelayDays !== undefined
                ? { playerDepartDelayDays: Math.max(0, schedule.playerDepartDelayDays) }
                : {}),
              ...(schedule.ambushOnArrive !== undefined
                ? { ambushOnArrive: schedule.ambushOnArrive }
                : {}),
            }
          : s
      ),
    })),

  toggleLastWaypointWait: (streamId) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) => {
        if (s.id !== streamId || s.faction !== 'lam_son' || s.waypoints.length === 0) return s;
        const wps = s.waypoints.map((w) => ({ ...w }));
        const last = wps[wps.length - 1];
        const curWait = last.waitDays ?? 0;
        last.waitDays = curWait === 0 ? 1 : curWait === 1 ? 2 : 0;
        return { ...s, waypoints: wps };
      }),
    })),

  cycleWaypointWaitAt: (streamId, waypointIndex) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) => {
        if (
          s.id !== streamId ||
          s.faction !== 'lam_son' ||
          waypointIndex < 0 ||
          waypointIndex >= s.waypoints.length
        ) {
          return s;
        }
        const wps = s.waypoints.map((w) => ({ ...w }));
        const curWait = wps[waypointIndex].waitDays ?? 0;
        wps[waypointIndex].waitDays = curWait === 0 ? 1 : curWait === 1 ? 2 : 0;
        return { ...s, waypoints: wps };
      }),
    })),

  setWaypointWaitAt: (streamId, waypointIndex, waitDays) =>
    set((state) => ({
      inkStreams: state.inkStreams.map((s) => {
        if (
          s.id !== streamId ||
          s.faction !== 'lam_son' ||
          waypointIndex < 0 ||
          waypointIndex >= s.waypoints.length
        ) {
          return s;
        }
        const wps = s.waypoints.map((w) => ({ ...w }));
        wps[waypointIndex].waitDays = Math.max(0, Number(waitDays.toFixed(2)));
        return { ...s, waypoints: wps };
      }),
    })),

  splitPlayerInkStream: (streamId, ratio = 0.4, branchWaypoints = [], options) => {
    const state = get();
    const target = state.inkStreams.find((s) => s.id === streamId && s.faction === 'lam_son');
    if (!target) {
      return { success: false, message: 'Không tìm thấy dòng mực để tách nhánh.' };
    }

    // Ràng buộc tướng cầm đội: phải còn ít nhất 1 danh tướng rảnh chưa cầm đội nào ngoài sa bàn
    const usedIds = new Set(
      state.inkStreams
        .filter((s) => s.faction === 'lam_son' && s.troops > 0 && s.generalId)
        .map((s) => s.generalId!)
    );
    const avail = getAvailableWarRoomGenerals(state, usedIds);
    const chosenGen = options?.generalId
      ? avail.find((g) => g.id === options.generalId)
      : avail.find((g) => !g.isLeLoi) ?? avail[0];
    if (!chosenGen) {
      return { success: false, message: 'Hết tướng rảnh để cầm đội tách lẻ!' };
    }

    const res = splitInkStream(target, ratio, branchWaypoints, {
      branchTroops: options?.branchTroops,
      generalId: chosenGen.id,
      generalName: chosenGen.name,
      isLeLoi: chosenGen.isLeLoi,
    });
    if (!res) {
      return { success: false, message: 'Quân số quá ít (cần tối thiểu 30 quân) để tách nhánh.' };
    }
    const [primary, branch] = res;
    if (branchWaypoints.length > 0) {
      branch.isGarrisonedAtBase = false;
    }
    set({
      inkStreams: state.inkStreams.flatMap((s) => (s.id === streamId ? [primary, branch] : [s])),
      selectedInkStreamId: branch.id,
    });
    return {
      success: true,
      message: `${chosenGen.name} dẫn ${branch.troops} quân tách nhánh!`,
    };
  },

  spawnReserveArmyFromBase: (troops, generalId) => {
    const state = get();
    const session = state.warRoomSession;
    const availReserve = Math.floor(session?.baseReserveTroops ?? 0);
    if (session?.baseRazeState === 'razing') {
      return { success: false, message: 'Bản doanh đang bị giặc tàn phá, không thể xuất binh!' };
    }
    if (availReserve < 20) {
      return { success: false, message: 'Bản doanh không còn đủ nhân lực dự bị (cần >= 20)!' };
    }

    const usedIds = new Set(
      state.inkStreams
        .filter((s) => s.faction === 'lam_son' && s.troops > 0 && s.generalId)
        .map((s) => s.generalId!)
    );
    const avail = getAvailableWarRoomGenerals(state, usedIds);
    const chosenGen = generalId
      ? avail.find((g) => g.id === generalId)
      : avail.find((g) => !g.isLeLoi) ?? avail[0];
    if (!chosenGen) {
      return { success: false, message: 'Hết tướng rảnh để cầm đội mới!' };
    }

    const qty = Math.max(20, Math.min(availReserve, Math.round(troops)));
    const lamPos = session?.lamSonPos ?? LAM_SON_FALLBACK_POS;
    const newStream: InkStream = {
      id: `ink_ls_base_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
      name: `Đội ${chosenGen.name}`,
      faction: 'lam_son',
      role: 'combat',
      generalId: chosenGen.id,
      generalName: chosenGen.name,
      isLeLoi: chosenGen.isLeLoi,
      troops: qty,
      maxTroops: qty,
      morale: Math.max(65, Math.round(state.resources.morale ?? 88)),
      supplyLevel: 100,
      stamina: 100,
      formMode: 'balanced',
      speedMode: 'normal',
      trail: [{ ...lamPos }],
      waypoints: [],
      ambushCharge: 0,
      isSupplyCut: false,
      isTrapped: false,
    };

    set({
      inkStreams: [...state.inkStreams, newStream],
      selectedInkStreamId: newStream.id,
      ...(session
        ? {
            warRoomSession: {
              ...session,
              baseReserveTroops: Math.max(0, availReserve - qty),
            },
          }
        : {}),
    });
    return { success: true, message: `${chosenGen.name} xuất quân từ Lam Sơn (${qty} binh)!` };
  },

  triggerPincerAmbush: (streamIds, delayDays = 0) => {
    const state = get();
    const [idA, idB] = streamIds;
    const sA = state.inkStreams.find((s) => s.id === idA && s.faction === 'lam_son' && s.troops > 0);
    const sB = state.inkStreams.find((s) => s.id === idB && s.faction === 'lam_son' && s.troops > 0);
    if (!sA || !sB || sA.trail.length === 0 || sB.trail.length === 0) {
      return { success: false, message: 'Cần 2 đạo quân đang ẩn phục hợp lệ để kẹp gọng kìm!' };
    }

    const hA = sA.trail[sA.trail.length - 1];
    const hB = sB.trail[sB.trail.length - 1];
    const mid: InkPoint = { x: (hA.x + hB.x) * 0.5, y: (hA.y + hB.y) * 0.5 };

    // Tìm cánh quân Minh gần trung điểm 2 đội phục kích nhất
    let nearestMing: InkStream | null = null;
    let bestD = Infinity;
    for (const ms of state.inkStreams) {
      if (ms.faction !== 'ming' || ms.role !== 'combat' || ms.troops < 0.5 || ms.trail.length === 0) continue;
      const mh = ms.trail[ms.trail.length - 1];
      const d = Math.hypot(mh.x - mid.x, mh.y - mid.y);
      if (d < bestD) {
        bestD = d;
        nearestMing = ms;
      }
    }

    // Nhắm thẳng vào 2 điểm trên thân cánh quân Minh (hoặc trung điểm nếu địch chưa tới gần)
    const targetA: InkPoint =
      nearestMing && bestD <= 3.0
        ? nearestMing.trail[Math.max(0, Math.floor((nearestMing.trail.length - 1) * 0.65))]
        : mid;
    const targetB: InkPoint =
      nearestMing && bestD <= 3.0
        ? nearestMing.trail[Math.max(0, Math.floor((nearestMing.trail.length - 1) * 0.35))]
        : mid;

    const cleanDelay = Math.max(0, Number(delayDays.toFixed(2)));

    set({
      inkStreams: state.inkStreams.map((s) => {
        if (s.id === idA || s.id === idB) {
          const tgt = s.id === idA ? targetA : targetB;
          return {
            ...s,
            speedMode: 'fast' as InkSpeedMode,
            waypoints: [{ ...tgt }],
            ambushCharge: 1.0,
            pincerSpringTimer: 2.8,
            playerDepartDelayDays: cleanDelay,
            ambushOnArrive: false,
            isGarrisonedAtBase: false,
          };
        }
        return s;
      }),
    });

    if (cleanDelay <= 0.01 && state.isPaused) {
      state.togglePause();
    }
    sounds.playDrum();
    return {
      success: true,
      message:
        cleanDelay > 0.01
          ? `Đã hẹn gọng kìm sau ${cleanDelay}N (${sA.name} & ${sB.name})!`
          : `XÔNG LÊN GỌNG KÌM! ${sA.name} & ${sB.name} đồng loạt đánh úp!`,
    };
  },

  mergePlayerInkStreams: (targetId, sourceId) => {
    const state = get();
    const target = state.inkStreams.find((s) => s.id === targetId && s.faction === 'lam_son');
    const source = state.inkStreams.find((s) => s.id === sourceId && s.faction === 'lam_son');
    if (!target || !source || target.id === source.id) {
      return { success: false, message: 'Cần 2 dòng mực Lam Sơn khác nhau để hợp lưu.' };
    }
    const merged = mergeInkStreams(target, source);
    set({
      inkStreams: state.inkStreams
        .filter((s) => s.id !== source.id)
        .map((s) => (s.id === target.id ? merged : s)),
      selectedInkStreamId: merged.id,
    });
    return { success: true, message: `Đã hợp lưu thành ${merged.name} (${merged.troops} quân).` };
  },

  dispatchMapScoutPing: (target) => {
    const state = get();
    const foodCost = 12;
    const activeTraveling = state.activeScoutPings.filter((p) => !p.completed).length;
    if (activeTraveling >= 2) {
      return { success: false, message: 'Đang có 2 toán thám mã hoạt động — đợi thám mã trở về báo tin!' };
    }
    if (state.resources.food < foodCost) {
      return { success: false, message: `Cần ${foodCost} lương thực làm lộ phí cử thám mã!` };
    }

    // Xuất phát từ đạo quân Lam Sơn gần điểm chỉ định nhất (hoặc Lam Sơn)
    const lamSonStreams = state.inkStreams.filter(
      (s) => s.faction === 'lam_son' && s.troops > 0 && s.trail.length > 0
    );
    let origin: InkPoint = state.warRoomSession?.lamSonPos ?? { ...LAM_SON_FALLBACK_POS };
    let bestD = Infinity;
    for (const s of lamSonStreams) {
      const h = s.trail[s.trail.length - 1];
      const d = Math.hypot(h.x - target.x, h.y - target.y);
      if (d < bestD) {
        bestD = d;
        origin = { ...h };
      }
    }

    const districtName = findDistrictNameAt(target);
    const ping: ActiveScoutPing = {
      id: `ping_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
      from: origin,
      target: { ...target },
      current: { ...origin },
      progress: 0,
      districtName,
      completed: false,
      revealTimer: 0,
    };

    // Khi đang tạm dừng, thám mã báo tin ngay và cất mảnh vào Kho Mảnh (không ném ra map, không giật camera)
    if (state.isPaused) {
      const dateLabel = formatDateLabel(state.day, state.month, state.year);
      const lamPos = state.warRoomSession?.lamSonPos ?? LAM_SON_FALLBACK_POS;
      const { clue, fragment } = createScoutReportClueAndFragment(
        target,
        state.inkStreams,
        dateLabel,
        ALL_DISTRICTS,
        lamPos
      );
      fragment.inTray = true;
      set({
        resources: { ...state.resources, food: state.resources.food - foodCost },
        activeScoutPings: [
          ...state.activeScoutPings.slice(-3),
          { ...ping, current: { ...target }, progress: 1, completed: true, revealTimer: 2.5 },
        ],
        intelClues: [clue, ...state.intelClues],
        mapFragments: [...state.mapFragments, fragment],
      });
      notify.success(`Nhận mảnh bản đồ ${districtName} vào Kho Mảnh.`);
      return { success: true, message: `Đã nhận mảnh ${districtName}.` };
    }

    set({
      resources: { ...state.resources, food: state.resources.food - foodCost },
      activeScoutPings: [...state.activeScoutPings.slice(-3), ping],
    });
    notify.info(`Phóng thám mã tới ${districtName} (-${foodCost} Lương).`);
    return { success: true, message: `Đã cử thám mã tới ${districtName}.` };
  },

  dispatchWatchtowerIntelScout: () => {
    const state = get();
    const foodCost = 15;
    if (state.warRoomSession && state.warRoomSession.watchtowerScanCooldown > 0.05) {
      return {
        success: false,
        message: `Vọng gác cần hồi ${state.warRoomSession.watchtowerScanCooldown.toFixed(1)} ngày trước lần quét tiếp theo.`,
      };
    }
    if (state.resources.food < foodCost) {
      return {
        success: false,
        message: `Không đủ lương thảo (cần ${foodCost} lương) để phát tín hiệu Vọng Gác.`,
      };
    }

    const activePlan = state.mingCampaigns.find((c) => c.active);
    const mingStreams = state.inkStreams.filter(
      (s) => s.faction === 'ming' && s.troops > 0 && s.trail.length > 0
    );
    if (!activePlan && mingStreams.length === 0) {
      return { success: false, message: 'Hiện chưa phát hiện dấu hiệu quân Minh ngoài sa bàn.' };
    }

    const watchtowerLv = getHighestWatchtowerLevel(state);
    const dateLabel = formatDateLabel(state.day, state.month, state.year);
    const lamPos = state.warRoomSession?.lamSonPos ?? LAM_SON_FALLBACK_POS;

    // Định vị phương hướng cánh quân Minh gần nhất
    let nearestMing = mingStreams[0];
    let minD = Infinity;
    for (const ms of mingStreams) {
      const h = ms.trail[ms.trail.length - 1];
      const d = Math.hypot(h.x - lamPos.x, h.y - lamPos.y);
      if (d < minD) {
        minD = d;
        nearestMing = ms;
      }
    }

    let bearingHint: WatchtowerBearingHint | null = null;
    if (nearestMing) {
      const mh = nearestMing.trail[nearestMing.trail.length - 1];
      const bearingLabel = computeCompassBearing(lamPos, mh);
      const doctrineText: Record<string, string> = {
        pincer: 'Nghi dấu hiệu chia gọng kìm',
        feint_flank: 'Cảnh giác cánh nghi binh tạt sườn',
        supply_march: 'Có đoàn vận lương đi sau chủ lực',
        blitz: 'Địch hành quân gấp theo trục thẳng',
      };
      const summary = activePlan
        ? `${bearingLabel} · ${doctrineText[activePlan.doctrine] || 'Quân địch đang tiến'}`
        : `${bearingLabel} · Phát hiện cánh quân địch`;
      bearingHint = {
        id: `bearing_${Date.now()}`,
        origin: { ...lamPos },
        targetDirectionPos: { ...mh },
        bearingLabel,
        summary,
        timer: 4.5,
      };
    }

    const existingIds = new Set(
      state.intelClues.map((c) => c.sourceEventId).filter((x): x is string => Boolean(x))
    );
    const clue = activePlan
      ? generateLiveIntelClue(activePlan, state.inkStreams, dateLabel, existingIds, ALL_DISTRICTS)
      : null;

    set({
      resources: { ...state.resources, food: state.resources.food - foodCost },
      intelClues: clue ? [clue, ...state.intelClues] : state.intelClues,
      watchtowerBearingHint: bearingHint,
      ...(state.warRoomSession
        ? {
            warRoomSession: {
              ...state.warRoomSession,
              watchtowerScanCooldown: Math.max(0.8, 2.0 - watchtowerLv * 0.25),
            },
          }
        : {}),
    });
    notify.info(
      bearingHint
        ? `Vọng Gác Lv.${watchtowerLv} định vị hướng địch: ${bearingHint.summary}`
        : `Vọng Gác Lv.${watchtowerLv} thu được mật báo mới!`
    );
    return { success: true, message: bearingHint?.summary || 'Đã quét Vọng Gác thành công!' };
  },

  decodeIntelClue: (clueId, spawnNearPos) => {
    const state = get();
    const clue = state.intelClues.find((c) => c.id === clueId);
    if (!clue) return null;
    if (clue.decoded && clue.fragmentId) {
      const existingFrag = state.mapFragments.find((f) => f.id === clue.fragmentId);
      return existingFrag?.placed ? existingFrag.center : null;
    }

    const lamSonBase = state.cities.find((c) => c.id === 'lam_son') || state.cities[0];
    const dateLabel = formatDateLabel(state.day, state.month, state.year);
    const fragment = decodeClueToFragment(
      clue,
      state.inkStreams,
      dateLabel,
      spawnNearPos ?? { x: lamSonBase?.x ?? 55.6, y: lamSonBase?.y ?? 48.1 }
    );
    fragment.inTray = true;

    set({
      intelClues: state.intelClues.map((c) =>
        c.id === clueId ? { ...c, decoded: true, fragmentId: fragment.id } : c
      ),
      mapFragments: [...state.mapFragments, fragment],
    });

    notify.info(`Đã lưu mảnh ${fragment.label} vào Kho Mảnh.`);
    return null;
  },

  pullFragmentFromTray: (fragmentId, dropCenter) =>
    set((state) => ({
      mapFragments: state.mapFragments.map((f) =>
        f.id === fragmentId && !f.placed
          ? { ...f, inTray: false, center: { x: dropCenter.x, y: dropCenter.y } }
          : f
      ),
    })),

  returnFragmentToTray: (fragmentId) =>
    set((state) => ({
      mapFragments: state.mapFragments.map((f) =>
        f.id === fragmentId && !f.placed ? { ...f, inTray: true } : f
      ),
    })),

  moveMapFragment: (fragmentId, nextCenter) =>
    set((state) => ({
      mapFragments: state.mapFragments.map((f) => {
        if (f.id !== fragmentId || f.placed) return f;
        // Nam châm hút êm khi di đủ gần vị trí thật (không có khung gợi ý màu xanh)
        const dist = Math.hypot(
          nextCenter.x - f.targetCenter.x,
          (nextCenter.y - f.targetCenter.y) * 2
        );
        if (dist <= 0.34) {
          return { ...f, inTray: false, center: { ...f.targetCenter } };
        }
        return { ...f, inTray: false, center: { x: nextCenter.x, y: nextCenter.y } };
      }),
    })),

  dropMapFragment: (fragmentId, dropCenter) => {
    const state = get();
    const frag = state.mapFragments.find((f) => f.id === fragmentId);
    if (!frag || frag.placed) return false;
    const { fragment: updated, snapped } = trySnapFragment(frag, dropCenter);
    set({
      mapFragments: state.mapFragments.map((f) => (f.id === fragmentId ? updated : f)),
    });
    if (snapped) {
      sounds.playClick();
      notify.success(`Ghép khớp mảnh ${updated.label}!`);
    }
    return snapped;
  },

  addSketchStroke: (stroke) =>
    set((state) => ({
      sketchStrokes: [
        ...state.sketchStrokes,
        {
          ...stroke,
          id: `sketch_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
        },
      ],
    })),

  undoSketchStroke: () =>
    set((state) => ({
      sketchStrokes: state.sketchStrokes.slice(0, -1),
    })),

  clearSketchStrokes: () => set({ sketchStrokes: [] }),

  closeWarRoomSession: () => {
    const state = get();
    const restoredCities = refundActiveMingCampaigns(
      state.cities,
      state.mingCampaigns,
      state.inkStreams
    );
    set({
      ...(restoredCities !== state.cities ? { cities: restoredCities } : {}),
      inkStreams: [],
      mingCampaigns: [],
      activeScoutPings: [],
      watchtowerBearingHint: null,
      warRoomSession: null,
      warRoomRealtime: false,
    });
  },

  applyWarRoomOutcomeAndExit: () => {
    const state = get();
    const session = state.warRoomSession;
    const ui = useUIStore.getState();

    if (!session || session.mode === 'free_skirmish') {
      state.closeWarRoomSession();
      ui.setWarRoomOpen(false);
      return;
    }

    const restoredCities = refundActiveMingCampaigns(
      state.cities,
      state.mingCampaigns,
      state.inkStreams
    );

    if (session.outcome === 'defeat') {
      const failReason =
        session.outcomeSummary ||
        `Bản doanh ${session.targetName} đã thất thủ trước đợt càn quét từ ${session.sourceName}! Đại nghiệp Lam Sơn đành dang dở.`;
      set({
        cities: restoredCities,
        inkStreams: [],
        mingCampaigns: [],
        activeScoutPings: [],
        watchtowerBearingHint: null,
        warRoomSession: null,
        warRoomRealtime: false,
        gameStatus: 'defeat',
        defeatReason: failReason,
        isPaused: true,
      });
      ui.setWarRoomOpen(false);
      notify.error(failReason);
      return;
    }

    // Áp dụng hư hại công trình theo thực tế chiến sự (nếu giặc từng chiếm đóng Lam Sơn trong Rút lui Chí Linh hoặc gây hại khi Cố thủ)
    let nextLayouts = state.regionLayouts;
    const baseLayout = state.regionLayouts?.[session.targetCityId];
    const dmgFrac = Math.min(0.65, Math.max(0, session.baseDamagePct / 100));
    if (baseLayout && dmgFrac > 0.02) {
      const updatedBuildings = baseLayout.buildings.map((b) => {
        if (b.type === 'road' || b.status === 'destroyed') return b;
        const minHp = b.type === 'main_hall' ? Math.max(100, Math.round(b.maxHp * 0.28)) : Math.max(20, Math.round(b.maxHp * 0.25));
        const nextHp = Math.max(minHp, Math.round(b.hp * (1 - dmgFrac)));
        return { ...b, hp: nextHp };
      });
      nextLayouts = {
        ...state.regionLayouts,
        [session.targetCityId]: { ...baseLayout, buildings: updatedBuildings },
      };
    }

    const foodLostRatio = Math.min(0.4, Math.max(0, session.foodLostPct / 100));
    const victoryGold = session.outcome === 'victory' ? Math.round(60 + session.enemyInitialTroops * 0.12) : 0;
    const victorySwords = session.outcome === 'victory' ? Math.round(12 + session.enemyInitialTroops * 0.03) : 0;
    const moraleDelta = session.outcome === 'victory' ? 8 : -4;

    const resetSusp = resetTriggeredGarrisonSuspicion(
      state.garrisonSuspicion,
      restoredCities,
      session.sourceCityId,
      session.outcome === 'victory' ? 22 : 28
    );

    const nextSwords = state.resources.swords + victorySwords;
    set({
      cities: restoredCities,
      regionLayouts: nextLayouts,
      garrisonSuspicion: resetSusp.map,
      suspicion: resetSusp.maxSuspicion,
      evacuationDaysRemaining: 0,
      resources: {
        ...state.resources,
        food: Math.max(0, Math.round(state.resources.food * (1 - foodLostRatio))),
        gold: state.resources.gold + victoryGold,
        swords: nextSwords,
        weapons: nextSwords + state.resources.bows + state.resources.spears,
        morale: Math.min(100, Math.max(20, state.resources.morale + moraleDelta)),
      },
      campaignStats: {
        ...state.campaignStats,
        raidsRepelled:
          (state.campaignStats?.raidsRepelled ?? 0) + (session.outcome === 'victory' ? 1 : 0),
      },
      suspicionRateMultiplier: Math.min(
        1.8,
        Number(
          (
            (state.suspicionRateMultiplier ?? 1) +
            (session.mode === 'raid_defense' ? 0.2 : 0.1)
          ).toFixed(2)
        )
      ),
      inkStreams: [],
      mingCampaigns: [],
      activeScoutPings: [],
      watchtowerBearingHint: null,
      warRoomSession: null,
      warRoomRealtime: false,
    });

    ui.setWarRoomOpen(false);
    ui.setActiveRegion3D({ cityId: session.targetCityId, mode: 'base_build' });
    state.exitAutoPause();

    if (session.outcome === 'victory') {
      sounds.playGong();
      notify.success(
        `Đại thắng ${session.sourceName}! Thu chiến lợi phẩm +${victoryGold} Vàng, +${victorySwords} Kiếm và trở về Bản doanh Lam Sơn.`
      );
    } else {
      notify.info(
        `Quân Minh đã rút khỏi Lam Sơn! Nghĩa quân trở về Bản doanh thu dọn và sửa chữa công trình.`
      );
    }
  },

  spawnNewMingCampaign: () => {
    const state = get();
    const restoredCities = refundActiveMingCampaigns(
      state.cities,
      state.mingCampaigns,
      state.inkStreams
    );
    if (!restoredCities.some((c) => c.faction === 'ming' && c.troops > 0)) {
      notify.info('Toàn bộ đồn thành quân Minh đã trống, không thể phát động thêm chiến dịch.');
      return;
    }

    const nextSeed = state.inkCampaignSeed + 97;
    const dateLabel = formatDateLabel(state.day, state.month, state.year);
    const totalDays = getCalendarAbsDay(state.year, state.month, state.day);
    const { plan, streams: mingStreams, initialClue } = generateDynamicMingCampaign(
      restoredCities,
      totalDays,
      dateLabel,
      ALL_DISTRICTS,
      nextSeed
    );

    const sourceCity = restoredCities.find((c) => c.id === plan.sourceCityId && c.faction === 'ming');
    const cappedTroops = sourceCity ? Math.min(sourceCity.troops, plan.initialTroops) : 0;
    const adjustedStreams = mingStreams.map((ms) =>
      ms.id === plan.mainStreamId ? { ...ms, troops: cappedTroops, maxTroops: cappedTroops } : ms
    );
    const adjustedPlan: MingCampaignPlan = { ...plan, initialTroops: cappedTroops };
    const nextCities = restoredCities.map((c) =>
      c.id === plan.sourceCityId ? { ...c, troops: Math.max(0, c.troops - cappedTroops) } : c
    );

    const playerOnly = state.inkStreams.filter((s) => s.faction === 'lam_son');
    set({
      cities: nextCities,
      inkCampaignSeed: nextSeed,
      mingCampaigns: [adjustedPlan],
      inkStreams: [...playerOnly, ...adjustedStreams],
      intelClues: [initialClue, ...state.intelClues],
      mapFragments: [],
      activeScoutPings: [],
      watchtowerBearingHint: null,
      ...(state.warRoomSession
        ? {
            warRoomSession: {
              ...state.warRoomSession,
              sourceCityId: sourceCity?.id ?? plan.sourceCityId,
              sourceName: sourceCity?.name ?? 'Thành Minh',
              enemyInitialTroops: cappedTroops,
              elapsedDays: 0,
              outcome: 'ongoing',
            },
          }
        : {}),
    });
    notify.info(`Đợt quân Minh mới (${plan.generalName}) đang chuẩn bị tiến công!`);
  },

  stepInkWar: (rawDeltaDays) => {
    if (rawDeltaDays <= 0) return;
    const state = get();
    if (state.warRoomSession && state.warRoomSession.outcome !== 'ongoing') return;
    if (state.inkStreams.length === 0 && state.mingCampaigns.length === 0) return;

    const deltaDays = rawDeltaDays;
    const prevSession = state.warRoomSession;
    const nextElapsedDays = (prevSession?.elapsedDays ?? 0) + deltaDays;
    const totalDays = getCalendarAbsDay(state.year, state.month, state.day) + nextElapsedDays;
    const dateLabel = formatDateLabel(state.day, state.month, state.year);

    let workingStreams = state.inkStreams;
    const nextCampaigns: MingCampaignPlan[] = [];
    const newClues: IntelClue[] = [];
    const newFragments: MapIntelFragment[] = [];
    let defeatedCampaignsCount = 0;

    const streamToFormId = new Map<string, string>();
    const initialLinkedFormIds = new Set<string>();
    for (const s of workingStreams) {
      const resolved =
        s.formationId || (s.parentStreamId ? streamToFormId.get(s.parentStreamId) : undefined);
      if (resolved) {
        streamToFormId.set(s.id, resolved);
        initialLinkedFormIds.add(resolved);
      }
    }

    for (const camp of state.mingCampaigns) {
      if (!camp.active) {
        nextCampaigns.push(camp);
        continue;
      }
      const adv = advanceMingCampaign(camp, workingStreams, totalDays, ALL_DISTRICTS);
      workingStreams = adv.streams;
      nextCampaigns.push({ ...adv.plan });
    }

    const simResult = stepInkStreams(workingStreams, deltaDays, (x, y) => getGridTerrainAt(x, y), {
      basePos: prevSession?.lamSonPos ?? LAM_SON_FALLBACK_POS,
      allowGarrisonReengage: prevSession?.mode === 'raid_defense',
      baseFortificationBonus: prevSession?.fortificationBonus ?? 0.45,
    });

    // Bước tiến Thám Mã Chủ Động (ActiveScoutPings)
    let nextPings = state.activeScoutPings;
    if (state.activeScoutPings.length > 0) {
      const updatedPings: ActiveScoutPing[] = [];
      const lamPos = prevSession?.lamSonPos ?? LAM_SON_FALLBACK_POS;
      let unplacedCount = state.mapFragments.filter((f) => !f.placed).length;

      for (const ping of state.activeScoutPings) {
        if (ping.completed) {
          const nextRev = ping.revealTimer - deltaDays * 1.5;
          if (nextRev > 0) {
            updatedPings.push({ ...ping, revealTimer: nextRev });
          }
          continue;
        }
        const totalDist = Math.max(0.1, Math.hypot(ping.target.x - ping.from.x, ping.target.y - ping.from.y));
        const stepProgress = (deltaDays * 3.8) / totalDist;
        const nextProg = Math.min(1, ping.progress + stepProgress);
        const curPt: InkPoint = {
          x: ping.from.x + (ping.target.x - ping.from.x) * nextProg,
          y: ping.from.y + (ping.target.y - ping.from.y) * nextProg,
        };
        if (nextProg >= 1) {
          const spawnPos: InkPoint = {
            x: Math.max(8, Math.min(92, lamPos.x + ((unplacedCount % 3) - 1) * 0.95)),
            y: Math.max(8, Math.min(92, lamPos.y + 1.25 + Math.floor(unplacedCount / 3) * 0.78)),
          };
          unplacedCount++;
          const { clue, fragment } = createScoutReportClueAndFragment(
            ping.target,
            simResult.streams,
            dateLabel,
            ALL_DISTRICTS,
            spawnPos
          );
          // Thám mã chỉ đem mảnh giấy rách về Kho Mảnh — KHÔNG mở sáng vòng tròn làm vô nghĩa việc ghép mảnh!
          fragment.inTray = true;
          newClues.push(clue);
          newFragments.push(fragment);
          notify.success(`Thám mã về từ ${ping.districtName}! Mảnh bản đồ đã vào Kho Mảnh.`);
          updatedPings.push({
            ...ping,
            current: { ...ping.target },
            progress: 1,
            completed: true,
            revealTimer: 0.65,
          });
        } else {
          updatedPings.push({ ...ping, current: curPt, progress: nextProg });
        }
      }
      nextPings = updatedPings;
    }

    // Tự động hỏi cung khi cắt mạch lương hoặc diệt cánh nghi binh/nhánh phụ Minh -> rơi mảnh tình báo chủ lực!
    if (simResult.interrogationEvents.length > 0) {
      const mainMing = simResult.streams.find(
        (s) => s.faction === 'ming' && s.role === 'combat' && s.troops > 0 && s.trail.length > 0
      );
      if (mainMing) {
        const mHead = mainMing.trail[mainMing.trail.length - 1];
        const ev = simResult.interrogationEvents[0];
        const distName = findDistrictNameAt(mHead);
        const clueId = `clue_interrogate_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;
        const interClue: IntelClue = {
          id: clueId,
          createdDayLabel: dateLabel,
          kind: 'interrogation',
          title:
            ev.kind === 'supply_intercept'
              ? `Hỏi cung toán vận lương: lộ chủ lực tại ${distName}`
              : `Bắt sống tù binh ${ev.sourceName}: lộ hướng chủ lực!`,
          body: `Tù binh khai nhận chủ lực ${mainMing.name} (~${Math.round(mainMing.troops)} quân) đang tiến qua địa phận ${distName}. Kéo mảnh thủy mặc ghép đúng vị trí để theo dõi sát!`,
          targetPos: { ...mHead },
          districtName: distName,
          decoded: true,
          fragmentId: `frag_${clueId}`,
        };
        const lamPos = prevSession?.lamSonPos ?? LAM_SON_FALLBACK_POS;
        const frag = decodeClueToFragment(interClue, simResult.streams, dateLabel, {
          x: Math.max(8, Math.min(92, lamPos.x + 1.1)),
          y: Math.max(8, Math.min(92, lamPos.y + 1.1)),
        });
        newClues.push(interClue);
        newFragments.push(frag);
        notify.success(`Hỏi cung tù binh thu được mảnh tình báo chủ lực Minh tại ${distName}!`);
      }
    }

    let nextStreams = simResult.streams;
    let nextSession: WarRoomSessionMeta | null = prevSession
      ? {
          ...prevSession,
          elapsedDays: nextElapsedDays,
          prepDaysRemaining: Math.max(0, prevSession.prepDaysRemaining - deltaDays),
          watchtowerScanCooldown: Math.max(0, prevSession.watchtowerScanCooldown - deltaDays),
        }
      : null;

    let extraForageFood = 0;

    // Logic Rút lui lên Núi Chí Linh: Quân Minh chiếm đóng Lam Sơn & phản ứng linh hoạt theo hành động người chơi
    if (nextSession && nextSession.mode === 'raid_evacuate' && nextSession.outcome === 'ongoing') {
      const mingCombat = nextStreams.filter((s) => s.faction === 'ming' && s.role === 'combat' && s.troops > 0);
      const lsCombat = nextStreams.filter((s) => s.faction === 'lam_son' && s.role === 'combat' && s.troops > 0);
      const mingMain = mingCombat[0];

      if (mingMain && mingMain.trail.length > 0) {
        const mHead = mingMain.trail[mingMain.trail.length - 1];
        const distToLamSon = Math.hypot(
          mHead.x - nextSession.lamSonPos.x,
          mHead.y - nextSession.lamSonPos.y
        );
        const distToSource = Math.hypot(
          mHead.x - nextSession.sourcePos.x,
          mHead.y - nextSession.sourcePos.y
        );

        // Tính mức độ gây chú ý từ hành động của người chơi quanh Chí Linh
        const closestLsToLamSon = lsCombat.reduce((minD, s) => {
          const h = s.trail[s.trail.length - 1];
          return h
            ? Math.min(minD, Math.hypot(h.x - nextSession.lamSonPos.x, h.y - nextSession.lamSonPos.y))
            : minD;
        }, Infinity);

        if (nextSession.evacuationPhase === 'retreating' && distToLamSon <= 0.55) {
          nextSession.evacuationPhase = 'chi_linh_standoff';
          nextSession.mingOccupierIntent = 'searching';
          notify.warning(
            `Quân Minh đã tràn vào đóng giữ Bản doanh Lam Sơn! Động thái của địch sẽ thay đổi tùy hành động của nghĩa quân trên Núi Chí Linh.`
          );
        }

        if (nextSession.evacuationPhase === 'chi_linh_standoff') {
          nextSession.mingOccupationDays += deltaDays;
          nextSession.baseDamagePct = Math.min(46, nextSession.baseDamagePct + deltaDays * 8.2);
          nextSession.foodLostPct = Math.min(28, nextSession.foodLostPct + deltaDays * 5.0);

          const isConcealing = nextSession.chiLinhStance === 'conceal' && closestLsToLamSon > 1.85;
          if (isConcealing) {
            nextSession.harassAlertLevel = Math.max(0, nextSession.harassAlertLevel - deltaDays * 14);
            extraForageFood += deltaDays * 16;
            nextStreams = nextStreams.map((s) =>
              s.faction === 'lam_son' && s.role === 'combat'
                ? { ...s, morale: Math.min(100, s.morale + deltaDays * 3.5) }
                : s
            );
          } else {
            const loudFactor =
              nextSession.chiLinhStance === 'counterattack'
                ? 36
                : closestLsToLamSon <= 2.1
                ? 24
                : 14;
            nextSession.harassAlertLevel = Math.min(
              100,
              nextSession.harassAlertLevel + deltaDays * loudFactor
            );
          }

          // Điều kiện giặc rút quân: bị cắt lương / cạn lương / đóng giữ đủ 5 ngày không bắt được chủ lực
          if (
            mingMain.isSupplyCut ||
            mingMain.supplyLevel < 38 ||
            nextSession.mingOccupationDays >= nextSession.mingOccupationTargetDays
          ) {
            nextSession.evacuationPhase = 'ming_withdrawing';
            nextSession.mingOccupierIntent = 'low_supply_retreat';
            nextStreams = nextStreams.map((s) =>
              s.faction === 'ming' && s.role === 'combat'
                ? {
                    ...s,
                    waypoints: [{ ...nextSession!.sourcePos }],
                    speedMode: 'normal' as InkSpeedMode,
                  }
                : s
            );
            notify.success(
              mingMain.isSupplyCut
                ? 'Bị cắt đứt mạch lương, quân Minh hoảng loạn bỏ Lam Sơn rút về thành!'
                : 'Đóng giữ Lam Sơn nhiều ngày không tìm thấy nghĩa quân, quân Minh cạn lương bắt đầu rút lui!'
            );
          } else if (nextSession.harassAlertLevel >= 65 && !mingMain.isSupplyCut) {
            // Người chơi quấy rối lộ liễu mà chưa cắt được lương -> Giặc phát hiện tung tích & truy kích lên Chí Linh!
            nextSession.evacuationPhase = 'ming_pursuing';
            nextSession.mingOccupierIntent = 'pursuing_chi_linh';
            nextStreams = nextStreams.map((s) =>
              s.faction === 'ming' && s.role === 'combat'
                ? {
                    ...s,
                    waypoints: [{ ...nextSession!.chiLinhPos }],
                    speedMode: 'normal' as InkSpeedMode,
                  }
                : s
            );
            notify.warning(
              'CẢNH BÁO: Giặc Minh dò ra tung tích nghĩa quân và đang đem quân truy kích thẳng lên Núi Chí Linh! Hãy tận dụng địa thế rừng núi phục kích!'
            );
          }
        } else if (nextSession.evacuationPhase === 'ming_pursuing') {
          if (mingMain.isSupplyCut || mingMain.morale < 30) {
            nextSession.evacuationPhase = 'ming_withdrawing';
            nextSession.mingOccupierIntent = 'low_supply_retreat';
            nextStreams = nextStreams.map((s) =>
              s.faction === 'ming' && s.role === 'combat'
                ? { ...s, waypoints: [{ ...nextSession!.sourcePos }] }
                : s
            );
            notify.success('Đợt truy kích lên Chí Linh bị bẻ gãy tinh thần — quân Minh rút về thành!');
          }
        } else if (nextSession.evacuationPhase === 'ming_withdrawing') {
          if (distToSource <= 0.85 || mingMain.waypoints.length === 0) {
            nextSession.outcome = 'evacuated_survived';
            nextSession.outcomeTitle = 'Bảo Toàn Lực Lượng — Giặc Minh Đã Rút Lui';
            nextSession.outcomeSummary = `Nghĩa quân bảo toàn được chủ lực trên Núi Chí Linh. Sau ${nextSession.mingOccupationDays.toFixed(1)} ngày đóng giữ, quân Minh từ ${nextSession.sourceName} buộc phải rút lui (hư hại công trình ~${Math.round(nextSession.baseDamagePct)}%, tổn thất lương ~${Math.round(nextSession.foodLostPct)}%).`;
          }
        }
      }
    }

    // Kiểm tra thắng/thua cho mọi chế độ càn quét thực tế (Nghênh chiến, Cố thủ, Rút lui)
    for (let idx = 0; idx < nextCampaigns.length; idx++) {
      const camp = nextCampaigns[idx];
      if (!camp.active) continue;
      const stillHasMing = nextStreams.some(
        (s) =>
          s.faction === 'ming' &&
          s.role === 'combat' &&
          s.troops > 0 &&
          (s.id === camp.mainStreamId ||
            s.id === camp.branchStreamId ||
            s.parentStreamId === camp.mainStreamId ||
            s.parentStreamId === camp.branchStreamId)
      );
      if (!stillHasMing) {
        defeatedCampaignsCount += 1;
        nextCampaigns[idx] = { ...camp, active: false };
      }
    }

    let pauseAfterOutcome = false;
    if (nextSession && nextSession.mode !== 'free_skirmish' && nextSession.outcome === 'ongoing') {
      const aliveLamSonStreams = nextStreams.filter(
        (s) => s.faction === 'lam_son' && s.role === 'combat' && s.troops >= 0.5
      );
      const aliveLamSon = aliveLamSonStreams.reduce((sum, s) => sum + s.troops, 0);
      const aliveMingStreams = nextStreams.filter(
        (s) => s.faction === 'ming' && s.role === 'combat' && s.troops >= 0.5
      );
      const aliveMing = aliveMingStreams.reduce((sum, s) => sum + s.troops, 0);

      // Quy tắc Chúa công Lê Lợi: mọi trận chiến đều có Lê Lợi cầm quân; nếu đội của Lê Lợi bị tiêu diệt -> THẤT BẠI NGAY!
      const leLoiStillAlive = aliveLamSonStreams.some((s) => s.isLeLoi);

      if (!leLoiStillAlive) {
        nextSession.outcome = 'defeat';
        nextSession.outcomeTitle = 'Chúa Công Lê Lợi Chiến Tử!';
        nextSession.outcomeSummary = `Đội quân của Chúa công Lê Lợi đã bị giặc Minh từ ${nextSession.sourceName} tiêu diệt hoàn toàn! Đại nghiệp Lam Sơn đành dang dở...`;
        pauseAfterOutcome = true;
      } else if (aliveLamSon <= 0) {
        nextSession.outcome = 'defeat';
        nextSession.outcomeTitle = 'Nghĩa Quân Lam Sơn Tan Rã!';
        nextSession.outcomeSummary = `Toàn bộ lực lượng nghênh địch đã tan rã trước ${nextSession.sourceName}.`;
        pauseAfterOutcome = true;
      } else if (aliveMing <= 0) {
        nextSession.outcome = 'victory';
        nextSession.outcomeTitle =
          nextSession.mode === 'raid_intercept'
            ? 'Đại Thắng Nghênh Chiến!'
            : nextSession.mode === 'raid_defense'
            ? 'Giữ Vững Bản Doanh Lam Sơn!'
            : 'Phản Công Chí Linh Đại Thắng!';
        nextSession.outcomeSummary = `Đã đập tan hoàn toàn ${nextSession.enemyInitialTroops.toLocaleString()} quân Minh xuất phát từ ${nextSession.sourceName}, còn lại ${Math.round(aliveLamSon).toLocaleString()} nghĩa binh!`;
        pauseAfterOutcome = true;
      } else if (nextSession.mode === 'raid_intercept' || nextSession.mode === 'raid_defense') {
        // Nếu Lê Lợi rút lui an toàn khỏi Lam Sơn và giặc Minh tràn vào bản doanh:
        // Giặc tàn phá căn cứ trong 3 canh giờ (0.25 ngày) có dấu hiệu cháy đỏ, rồi rút về thành để người chơi dẫn quân về tiếp tục sự nghiệp!
        const mingAtBase = aliveMingStreams.some((s) => {
          const h = s.trail[s.trail.length - 1];
          return h && Math.hypot(h.x - nextSession!.lamSonPos.x, h.y - nextSession!.lamSonPos.y) <= 0.48;
        });
        const lsDefendingBase = aliveLamSonStreams.some((s) => {
          const h = s.trail[s.trail.length - 1];
          return h && Math.hypot(h.x - nextSession!.lamSonPos.x, h.y - nextSession!.lamSonPos.y) <= 0.85;
        });

        const razeTarget = nextSession.baseRazeTargetDays ?? 0.25; // 3 canh giờ = 3/12 ngày = 0.25 ngày
        if (nextSession.baseRazeState === 'razed_withdrawing') {
          const allMingReturned = aliveMingStreams.every((s) => {
            const h = s.trail[s.trail.length - 1];
            return (
              !h ||
              Math.hypot(h.x - nextSession!.sourcePos.x, h.y - nextSession!.sourcePos.y) <= 0.85 ||
              s.waypoints.length === 0
            );
          });
          if (allMingReturned) {
            nextSession.outcome = 'evacuated_survived';
            nextSession.outcomeTitle = 'Giặc Minh Đã Rút Lui — Bảo Toàn Chủ Lực';
            nextSession.outcomeSummary = `Chúa công Lê Lợi đã bảo toàn lực lượng (${Math.round(aliveLamSon).toLocaleString()} binh). Quân Minh tàn phá Lam Sơn xong đã lui về ${nextSession.sourceName} (hư hại công trình ~${Math.round(nextSession.baseDamagePct)}%, tổn thất lương ~${Math.round(nextSession.foodLostPct)}%).`;
            pauseAfterOutcome = true;
          }
        } else if (mingAtBase && !lsDefendingBase) {
          if (nextSession.baseRazeState !== 'razing') {
            nextSession.baseRazeState = 'razing';
            nextSession.baseRazeDays = 0;
            notify.warning(
              `🔥 CẢNH BÁO: Giặc Minh đã tràn vào Lam Sơn và đang tàn phá căn cứ (3 canh giờ)!`
            );
          }
          nextSession.baseRazeDays = (nextSession.baseRazeDays ?? 0) + deltaDays;
          nextSession.mingOccupationDays = nextSession.baseRazeDays;
          const razeFrac = Math.min(1, nextSession.baseRazeDays / razeTarget);
          nextSession.baseDamagePct = Math.max(nextSession.baseDamagePct, Math.round(razeFrac * 42));
          nextSession.foodLostPct = Math.max(nextSession.foodLostPct, Math.round(razeFrac * 24));
          // Giữ giặc dừng lại tàn phá tại bản doanh trong đúng 3 canh giờ
          nextStreams = nextStreams.map((s) =>
            s.faction === 'ming' && s.role === 'combat'
              ? { ...s, waypoints: [{ ...nextSession!.lamSonPos }] }
              : s
          );

          if (nextSession.baseRazeDays >= razeTarget) {
            nextSession.baseRazeState = 'razed_withdrawing';
            nextStreams = nextStreams.map((s) =>
              s.faction === 'ming' && s.role === 'combat'
                ? {
                    ...s,
                    waypoints: [{ ...nextSession!.sourcePos }],
                    speedMode: 'normal' as InkSpeedMode,
                  }
                : s
            );
            notify.info(
              `Quân Minh đã tàn phá Lam Sơn xong và đang rút lui về ${nextSession.sourceName}! Hãy dẫn quân trở về căn cứ hoặc thừa cơ truy kích!`
            );
          }
        } else if (mingAtBase && lsDefendingBase && nextSession.mode === 'raid_defense') {
          nextSession.baseDamagePct = Math.min(28, nextSession.baseDamagePct + deltaDays * 4.5);
        }
      }
    }

    if (nextSession && nextSession.outcome !== 'ongoing') {
      pauseAfterOutcome = true;
    }

    // Chỉ Vọng Gác Lv.3+ mới tự động báo tin thưa (chủ đạo vẫn là Thám Mã Chủ Động & Quét Vọng Gác!)
    const watchtowerLv = getHighestWatchtowerLevel(state);
    let nextTimer = state.inkPassiveClueTimer + deltaDays;
    if (watchtowerLv >= 3 && nextTimer >= 3.8) {
      nextTimer = 0;
      const activePlan = nextCampaigns.find((c) => c.active);
      if (activePlan) {
        const existingIds = new Set(
          state.intelClues.map((c) => c.sourceEventId).filter((x): x is string => Boolean(x))
        );
        const autoClue = generateLiveIntelClue(
          activePlan,
          nextStreams,
          dateLabel,
          existingIds,
          ALL_DISTRICTS
        );
        if (autoClue) newClues.push(autoClue);
      }
    }

    const nextBearing =
      state.watchtowerBearingHint && state.watchtowerBearingHint.timer > deltaDays
        ? {
            ...state.watchtowerBearingHint,
            timer: state.watchtowerBearingHint.timer - deltaDays,
          }
        : null;

    for (const msg of simResult.notices) {
      notify.info(msg);
    }

    // Đồng bộ hao hụt quân số thật về formations & city reserve
    for (const s of nextStreams) {
      if (s.formationId) {
        streamToFormId.set(s.id, s.formationId);
        initialLinkedFormIds.add(s.formationId);
      } else if (s.parentStreamId && streamToFormId.has(s.parentStreamId)) {
        const rootFormId = streamToFormId.get(s.parentStreamId)!;
        streamToFormId.set(s.id, rootFormId);
        initialLinkedFormIds.add(rootFormId);
      }
    }

    const aggregated = new Map<string, { troops: number; moraleWeighted: number; head?: InkPoint }>();
    for (const s of nextStreams) {
      const formId = s.formationId || streamToFormId.get(s.id);
      if (!formId || s.troops <= 0) continue;
      const prevAgg = aggregated.get(formId) ?? { troops: 0, moraleWeighted: 0 };
      const nextT = prevAgg.troops + s.troops;
      aggregated.set(formId, {
        troops: nextT,
        moraleWeighted: prevAgg.moraleWeighted + s.morale * s.troops,
        head: s.trail[s.trail.length - 1] ?? prevAgg.head,
      });
    }

    let nextFormations = state.formations;
    let formationsChanged = false;
    let nextCities = state.cities;
    let citiesChanged = false;
    let inkWarCasualties = 0;

    if (initialLinkedFormIds.size > 0) {
      nextFormations = state.formations.map((f) => {
        if (!initialLinkedFormIds.has(f.id)) return f;
        const agg = aggregated.get(f.id);
        const nextTroops = agg ? Math.round(agg.troops) : 0;
        const nextMorale =
          agg && agg.troops > 0 ? Math.round(agg.moraleWeighted / agg.troops) : 0;
        if (nextTroops === f.totalTroops && nextMorale === Math.round(f.morale ?? 100)) {
          return f;
        }
        formationsChanged = true;
        if (nextTroops < f.totalTroops) {
          inkWarCasualties += f.totalTroops - nextTroops;
        }
        const deltaLoss = Math.max(0, f.totalTroops - nextTroops);
        const updatedRoster =
          nextTroops <= 0
            ? { ...EMPTY_ROSTER }
            : f.roster && deltaLoss > 0
            ? takeFromTrainedRoster(f.roster, Math.min(deltaLoss, f.totalTroops)).remaining
            : f.roster;
        return {
          ...f,
          totalTroops:
            updatedRoster && nextTroops > 0
              ? Math.max(nextTroops, rosterTotal(updatedRoster))
              : nextTroops,
          ...(updatedRoster
            ? { roster: updatedRoster, layers: buildLayersFromRoster(updatedRoster) }
            : {}),
          morale: nextMorale,
          status: nextTroops <= 0 ? ('idle' as const) : f.status,
          ...(agg?.head && f.mapPosition
            ? { mapPosition: { ...f.mapPosition, x: agg.head.x, y: agg.head.y } }
            : {}),
        };
      });

      for (const formId of initialLinkedFormIds) {
        if (!formId.startsWith('__base_reserve_')) continue;
        const cityId = formId.slice('__base_reserve_'.length);
        const agg = aggregated.get(formId);
        const remainingReserve = agg ? Math.round(agg.troops) : 0;
        nextCities = nextCities.map((c) => {
          if (c.id !== cityId) return c;
          const prevCombat = Math.max(0, c.population?.combatTroops ?? c.troops ?? 0);
          if (remainingReserve >= prevCombat) return c;
          const deltaLoss = prevCombat - remainingReserve;
          citiesChanged = true;
          inkWarCasualties += deltaLoss;
          const nextTroops = Math.max(0, c.troops - deltaLoss);
          if (!c.population) return { ...c, troops: nextTroops };
          const nextCombat = Math.max(0, c.population.combatTroops - deltaLoss);
          const updatedTrained = deductFromTrainedRoster(
            getCityTrainedRoster(c.population),
            deltaLoss
          );
          return {
            ...c,
            troops: nextTroops,
            population: {
              ...c.population,
              combatTroops: nextCombat,
              trainedRoster: updatedTrained,
            },
          };
        });
      }
    }

      if (nextSession && nextSession.outcome === 'defeat' && nextSession.mode !== 'free_skirmish') {
        const failReason =
          nextSession.outcomeSummary ||
          `Bản doanh ${nextSession.targetName} thất thủ trước ${nextSession.sourceName}.`;
        const refunded = refundActiveMingCampaigns(nextCities, nextCampaigns, nextStreams);
        set({
          cities: refunded,
          ...(formationsChanged ? { formations: nextFormations } : {}),
          ...(inkWarCasualties > 0
            ? {
                resources: {
                  ...state.resources,
                  troops: Math.max(0, state.resources.troops - inkWarCasualties),
                },
              }
            : {}),
          inkStreams: [],
          mingCampaigns: [],
          activeScoutPings: [],
          watchtowerBearingHint: null,
          warRoomSession: null,
          warRoomRealtime: false,
          gameStatus: 'defeat',
          defeatReason: failReason,
          isPaused: true,
          timeMode: 'pause',
        });
        useUIStore.getState().setWarRoomOpen(false);
        return;
      }

      set({
        inkStreams: nextStreams,
        mingCampaigns: nextCampaigns,
        intelClues: newClues.length > 0 ? [...newClues, ...state.intelClues] : state.intelClues,
        mapFragments:
          newFragments.length > 0 ? [...state.mapFragments, ...newFragments] : state.mapFragments,
        activeScoutPings: nextPings,
        watchtowerBearingHint: nextBearing,
        warRoomSession: nextSession,
        ...(pauseAfterOutcome ? { warRoomRealtime: false, isPaused: true, timeMode: 'pause' as const } : {}),
        inkPassiveClueTimer: nextTimer,
        ...(citiesChanged ? { cities: nextCities } : {}),
        ...(formationsChanged ? { formations: nextFormations } : {}),
        ...(inkWarCasualties > 0 || extraForageFood > 0
          ? {
              resources: {
                ...state.resources,
                troops: Math.max(0, state.resources.troops - inkWarCasualties),
                food: state.resources.food + extraForageFood,
              },
            }
          : {}),
        ...(defeatedCampaignsCount > 0 && (!nextSession || nextSession.mode === 'free_skirmish')
          ? {
              campaignStats: {
                ...state.campaignStats,
                raidsRepelled: (state.campaignStats?.raidsRepelled ?? 0) + defeatedCampaignsCount,
              },
            }
          : {}),
      });
  },
});
