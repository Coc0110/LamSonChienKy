import type { StateCreator } from 'zustand';
import type { GameStore } from './types';
import type {
  InkFormMode,
  InkPoint,
  InkSpeedMode,
  InkStream,
  IntelClue,
  MapIntelFragment,
  MingCampaignPlan,
  SketchStroke,
} from '../../types/inkWar';
import type { DistrictInfo } from '../../types/map';
import districtData from '../../data/districtPolygons.json';
import { getGridTerrainAt } from '../../data/terrainGrid';
import { getFormationMapPos } from '../../utils/marchPathUtils';
import { EMPTY_ROSTER, buildLayersFromRoster, deductFromTrainedRoster, getCityTrainedRoster, takeFromTrainedRoster, rosterTotal } from '../../utils/armyCompositionUtils';
import { getCalendarAbsDay } from '../../utils/timelineUtils';
import {
  advanceMingCampaign,
  decodeClueToFragment,
  generateDynamicMingCampaign,
  generateLiveIntelClue,
  mergeInkStreams,
  splitInkStream,
  stepInkStreams,
  trySnapFragment,
} from '../../utils/inkFlowEngine';
import { notify } from '../dialogStore';

const ALL_DISTRICTS: DistrictInfo[] = ((districtData as unknown as { districts?: DistrictInfo[] }).districts) || [];

function formatDateLabel(day: number, month: number, year: number): string {
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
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
        refundedByCity.set(camp.sourceCityId, (refundedByCity.get(camp.sourceCityId) ?? 0) + Math.round(s.troops));
      }
    }
  }
  if (refundedByCity.size === 0) return cities;
  return cities.map(c => {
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

export interface InkWarSlice {
  inkStreams: InkStream[];
  mingCampaigns: MingCampaignPlan[];
  intelClues: IntelClue[];
  mapFragments: MapIntelFragment[];
  sketchStrokes: SketchStroke[];
  selectedInkStreamId: string | null;
  warRoomRealtime: boolean;
  inkPassiveClueTimer: number;
  inkCampaignSeed: number;

  initWarRoomSession: () => void;
  closeWarRoomSession: () => void;
  setWarRoomRealtime: (active: boolean) => void;
  toggleWarRoomRealtime: () => void;
  selectInkStream: (id: string | null) => void;
  setInkStreamWaypoints: (streamId: string, waypoints: InkPoint[]) => void;
  appendInkStreamWaypoints: (streamId: string, extraWaypoints: InkPoint[]) => void;
  clearInkStreamWaypoints: (streamId: string) => void;
  setInkStreamModes: (
    streamId: string,
    modes: { formMode?: InkFormMode; speedMode?: InkSpeedMode }
  ) => void;
  splitPlayerInkStream: (
    streamId: string,
    ratio?: number,
    branchWaypoints?: InkPoint[]
  ) => { success: boolean; message: string };
  mergePlayerInkStreams: (
    targetId: string,
    sourceId: string
  ) => { success: boolean; message: string };
  dispatchWatchtowerIntelScout: () => { success: boolean; message: string };
  decodeIntelClue: (clueId: string, spawnNearPos?: InkPoint) => InkPoint | null;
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
  selectedInkStreamId: null,
  warRoomRealtime: false,
  inkPassiveClueTimer: 0,
  inkCampaignSeed: 1418,

  initWarRoomSession: () => {
    const state = get();
    const lamSonBase =
      state.cities.find(c => c.id === 'lam_son') ||
      state.cities.find(c => c.faction === 'lam_son') ||
      state.cities[0];

    let nextStreams = [...state.inkStreams];
    let nextSelectedId = state.selectedInkStreamId;

    // Ensure Lam Son player ink streams exist (sync from real formations or real base reserve)
    const hasPlayerStream = nextStreams.some(s => s.faction === 'lam_son' && s.troops > 0);
    if (!hasPlayerStream && lamSonBase) {
      const playerFormations = state.formations.filter(
        f => (f.faction ?? 'lam_son') === 'lam_son' && f.totalTroops > 0
      );

      if (playerFormations.length > 0) {
        for (const f of playerFormations) {
          const pos = getFormationMapPos(f, state.cities);
          const wps: InkPoint[] =
            f.marchOrder?.cells?.slice(f.marchOrder.currentCellIndex + 1).map(c => ({
              x: c.x,
              y: c.y,
            })) || [];
          nextStreams.push({
            id: `ink_ls_${f.id}`,
            name: f.name,
            faction: 'lam_son',
            role: 'combat',
            formationId: f.id,
            troops: f.totalTroops,
            maxTroops: Math.max(f.totalTroops, 1000),
            morale: f.morale ?? 100,
            supplyLevel: 100,
            stamina: 100,
            formMode: 'balanced',
            speedMode: 'normal',
            trail: [{ x: pos.x, y: pos.y }],
            waypoints: wps,
            ambushCharge: 0,
            isSupplyCut: false,
            isTrapped: false,
          });
        }
      } else {
        const realPool = Math.max(0, lamSonBase.population?.combatTroops ?? lamSonBase.troops ?? 0);
        const reserveKey = `__base_reserve_${lamSonBase.id}`;
        if (realPool > 0) {
          const mainTroops = Math.round(realPool * 0.65);
          const scoutTroops = Math.max(0, realPool - mainTroops);
          nextStreams.push({
            id: 'ink_ls_main',
            name: 'Trung Quân Lam Sơn',
            faction: 'lam_son',
            role: 'combat',
            troops: mainTroops,
            maxTroops: Math.max(1, mainTroops),
            morale: 100,
            supplyLevel: 100,
            stamina: 100,
            formMode: 'balanced',
            speedMode: 'normal',
            trail: [{ x: lamSonBase.x, y: lamSonBase.y }],
            waypoints: [],
            ambushCharge: 0,
            isSupplyCut: false,
            isTrapped: false,
            formationId: reserveKey,
          });
          if (scoutTroops > 0) {
            nextStreams.push({
              id: 'ink_ls_vanguard',
              name: 'Tiền Quân Phục Kích',
              faction: 'lam_son',
              role: 'combat',
              troops: scoutTroops,
              maxTroops: scoutTroops,
              morale: 100,
              supplyLevel: 100,
              stamina: 100,
              formMode: 'narrow',
              speedMode: 'normal',
              trail: [{ x: Math.min(96, lamSonBase.x + 1.2), y: Math.max(4, lamSonBase.y - 0.8) }],
              waypoints: [],
              ambushCharge: 0,
              isSupplyCut: false,
              isTrapped: false,
              formationId: reserveKey,
            });
          }
        }
      }
    }

    if (!nextSelectedId || !nextStreams.some(s => s.id === nextSelectedId)) {
      nextSelectedId = nextStreams.find(s => s.faction === 'lam_son')?.id || null;
    }

    let nextCampaigns = [...state.mingCampaigns];
    let nextClues = [...state.intelClues];
    let nextSeed = state.inkCampaignSeed;
    let nextCities = state.cities;

    const hasActiveMing = nextCampaigns.some(c => c.active) && nextStreams.some(s => s.faction === 'ming' && s.troops > 0);
    if (!hasActiveMing && state.cities.some(c => c.faction === 'ming' && c.troops > 0)) {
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
      const sourceCity = state.cities.find(c => c.id === plan.sourceCityId && c.faction === 'ming');
      const cappedTroops = sourceCity ? Math.min(sourceCity.troops, plan.initialTroops) : 0;
      if (cappedTroops > 0) {
        const adjustedStreams = mingStreams.map(ms =>
          ms.id === plan.mainStreamId
            ? { ...ms, troops: cappedTroops, maxTroops: cappedTroops }
            : ms
        );
        const adjustedPlan: MingCampaignPlan = { ...plan, initialTroops: cappedTroops };
        nextCities = state.cities.map(c =>
          c.id === plan.sourceCityId ? { ...c, troops: Math.max(0, c.troops - cappedTroops) } : c
        );
        nextCampaigns = [...nextCampaigns.filter(c => c.active), adjustedPlan];
        nextStreams = [...nextStreams, ...adjustedStreams];
        nextClues = [initialClue, ...nextClues];
      }
    }

    set({
      cities: nextCities,
      inkStreams: nextStreams,
      mingCampaigns: nextCampaigns,
      intelClues: nextClues,
      selectedInkStreamId: nextSelectedId,
      inkCampaignSeed: nextSeed,
    });
  },

  setWarRoomRealtime: (active) => set({ warRoomRealtime: active }),
  toggleWarRoomRealtime: () => set(s => ({ warRoomRealtime: !s.warRoomRealtime })),
  selectInkStream: (id) => set({ selectedInkStreamId: id }),

  setInkStreamWaypoints: (streamId, waypoints) =>
    set(state => ({
      inkStreams: state.inkStreams.map(s =>
        s.id === streamId && s.faction === 'lam_son'
          ? {
              ...s,
              waypoints: waypoints.map(p => ({ ...p })),
              speedMode: waypoints.length > 0 && s.speedMode === 'ambush' ? 'normal' : s.speedMode,
            }
          : s
      ),
    })),

  appendInkStreamWaypoints: (streamId, extraWaypoints) =>
    set(state => ({
      inkStreams: state.inkStreams.map(s =>
        s.id === streamId && s.faction === 'lam_son'
          ? {
              ...s,
              waypoints: [...s.waypoints, ...extraWaypoints.map(p => ({ ...p }))],
              speedMode: extraWaypoints.length > 0 && s.speedMode === 'ambush' ? 'normal' : s.speedMode,
            }
          : s
      ),
    })),

  clearInkStreamWaypoints: (streamId) =>
    set(state => ({
      inkStreams: state.inkStreams.map(s =>
        s.id === streamId && s.faction === 'lam_son' ? { ...s, waypoints: [] } : s
      ),
    })),

  setInkStreamModes: (streamId, modes) =>
    set(state => ({
      inkStreams: state.inkStreams.map(s =>
        s.id === streamId && s.faction === 'lam_son'
          ? {
              ...s,
              formMode: modes.formMode ?? s.formMode,
              speedMode: modes.speedMode ?? s.speedMode,
            }
          : s
      ),
    })),

  splitPlayerInkStream: (streamId, ratio = 0.4, branchWaypoints = []) => {
    const state = get();
    const target = state.inkStreams.find(s => s.id === streamId && s.faction === 'lam_son');
    if (!target) {
      return { success: false, message: 'Không tìm thấy dòng mực để tách nhánh.' };
    }
    const res = splitInkStream(target, ratio, branchWaypoints);
    if (!res) {
      return { success: false, message: 'Quân số quá ít (cần tối thiểu 40 quân) để tách nhánh.' };
    }
    const [primary, branch] = res;
    set({
      inkStreams: state.inkStreams.flatMap(s => (s.id === streamId ? [primary, branch] : [s])),
      selectedInkStreamId: branch.id,
    });
    return { success: true, message: `Đã tách nhánh ${branch.name} (${branch.troops} quân).` };
  },

  mergePlayerInkStreams: (targetId, sourceId) => {
    const state = get();
    const target = state.inkStreams.find(s => s.id === targetId && s.faction === 'lam_son');
    const source = state.inkStreams.find(s => s.id === sourceId && s.faction === 'lam_son');
    if (!target || !source || target.id === source.id) {
      return { success: false, message: 'Cần 2 dòng mực Lam Sơn khác nhau để hợp lưu.' };
    }
    const merged = mergeInkStreams(target, source);
    set({
      inkStreams: state.inkStreams
        .filter(s => s.id !== source.id)
        .map(s => (s.id === target.id ? merged : s)),
      selectedInkStreamId: merged.id,
    });
    return { success: true, message: `Đã hợp lưu thành ${merged.name} (${merged.troops} quân).` };
  },

  dispatchWatchtowerIntelScout: () => {
    const state = get();
    const foodCost = 20;
    if (state.resources.food < foodCost) {
      return { success: false, message: `Không đủ lương thảo (cần ${foodCost} lương) để cử trinh sát.` };
    }

    const activePlan = state.mingCampaigns.find(c => c.active);
    if (!activePlan) {
      return { success: false, message: 'Hiện chưa có đợt hành quân Minh nào để do thám.' };
    }

    const watchtowerLv = getHighestWatchtowerLevel(state);
    const dateLabel = formatDateLabel(state.day, state.month, state.year);
    const existingIds = new Set(
      state.intelClues.map(c => c.sourceEventId).filter((x): x is string => Boolean(x))
    );
    const clue = generateLiveIntelClue(
      activePlan,
      state.inkStreams,
      dateLabel,
      existingIds,
      ALL_DISTRICTS
    );
    if (!clue) {
      return { success: false, message: 'Trinh sát chưa thu thêm được manh mối mới lúc này.' };
    }

    set({
      resources: { ...state.resources, food: state.resources.food - foodCost },
      intelClues: [clue, ...state.intelClues],
    });
    notify.info(`Vọng Gác (Cấp ${watchtowerLv}) thu được manh mối: ${clue.title}`);
    return { success: true, message: `Đã thu thập manh mối: ${clue.title}` };
  },

  decodeIntelClue: (clueId, spawnNearPos) => {
    const state = get();
    const clue = state.intelClues.find(c => c.id === clueId);
    if (!clue) return null;
    if (clue.decoded && clue.fragmentId) {
      const existingFrag = state.mapFragments.find(f => f.id === clue.fragmentId);
      return existingFrag?.center ?? clue.targetPos;
    }

    const lamSonBase = state.cities.find(c => c.id === 'lam_son') || state.cities[0];
    const unplacedCount = state.mapFragments.filter(f => !f.placed).length;
    const defaultSpawn: InkPoint = spawnNearPos ?? {
      x: Math.max(8, Math.min(92, (lamSonBase?.x ?? 55.6) + ((unplacedCount % 3) - 1) * 1.3)),
      y: Math.max(8, Math.min(92, (lamSonBase?.y ?? 48.1) + 1.6 + Math.floor(unplacedCount / 3) * 0.9)),
    };

    const dateLabel = formatDateLabel(state.day, state.month, state.year);
    const fragment = decodeClueToFragment(clue, state.inkStreams, dateLabel, defaultSpawn);

    set({
      intelClues: state.intelClues.map(c =>
        c.id === clueId ? { ...c, decoded: true, fragmentId: fragment.id } : c
      ),
      mapFragments: [...state.mapFragments, fragment],
    });

    return fragment.center;
  },

  moveMapFragment: (fragmentId, nextCenter) =>
    set(state => ({
      mapFragments: state.mapFragments.map(f =>
        f.id === fragmentId && !f.placed
          ? { ...f, center: { x: nextCenter.x, y: nextCenter.y } }
          : f
      ),
    })),

  dropMapFragment: (fragmentId, dropCenter) => {
    const state = get();
    const frag = state.mapFragments.find(f => f.id === fragmentId);
    if (!frag || frag.placed) return false;
    const { fragment: updated, snapped } = trySnapFragment(frag, dropCenter);
    set({
      mapFragments: state.mapFragments.map(f => (f.id === fragmentId ? updated : f)),
    });
    if (snapped) {
      notify.success(`Đã ghép khớp mảnh bản đồ ${updated.label}!`);
    }
    return snapped;
  },

  addSketchStroke: (stroke) =>
    set(state => ({
      sketchStrokes: [
        ...state.sketchStrokes,
        {
          ...stroke,
          id: `sketch_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
        },
      ],
    })),

  undoSketchStroke: () =>
    set(state => ({
      sketchStrokes: state.sketchStrokes.slice(0, -1),
    })),

  clearSketchStrokes: () => set({ sketchStrokes: [] }),

  closeWarRoomSession: () => {
    const state = get();
    const restoredCities = refundActiveMingCampaigns(state.cities, state.mingCampaigns, state.inkStreams);
    set({
      ...(restoredCities !== state.cities ? { cities: restoredCities } : {}),
      inkStreams: [],
      mingCampaigns: [],
      warRoomRealtime: false,
    });
  },

  spawnNewMingCampaign: () => {
    const state = get();
    // Hoàn trả binh lực Minh đang còn ngoài đồng về thành xuất phát trước khi phát động chiến dịch mới
    const restoredCities = refundActiveMingCampaigns(state.cities, state.mingCampaigns, state.inkStreams);
    if (!restoredCities.some(c => c.faction === 'ming' && c.troops > 0)) {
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

    const sourceCity = restoredCities.find(c => c.id === plan.sourceCityId && c.faction === 'ming');
    const cappedTroops = sourceCity ? Math.min(sourceCity.troops, plan.initialTroops) : 0;
    const adjustedStreams = mingStreams.map(ms =>
      ms.id === plan.mainStreamId
        ? { ...ms, troops: cappedTroops, maxTroops: cappedTroops }
        : ms
    );
    const adjustedPlan: MingCampaignPlan = { ...plan, initialTroops: cappedTroops };
    const nextCities = restoredCities.map(c =>
      c.id === plan.sourceCityId ? { ...c, troops: Math.max(0, c.troops - cappedTroops) } : c
    );

    const playerOnly = state.inkStreams.filter(s => s.faction === 'lam_son');
    set({
      cities: nextCities,
      inkCampaignSeed: nextSeed,
      mingCampaigns: [adjustedPlan],
      inkStreams: [...playerOnly, ...adjustedStreams],
      intelClues: [initialClue, ...state.intelClues],
      mapFragments: [],
    });
    notify.info(`Đợt quân Minh mới (${plan.generalName}) đang chuẩn bị tiến công!`);
  },

  stepInkWar: (deltaDays) => {
    if (deltaDays <= 0) return;
    const state = get();
    if (state.inkStreams.length === 0 && state.mingCampaigns.length === 0) return;

    const totalDays = getCalendarAbsDay(state.year, state.month, state.day);
    const dateLabel = formatDateLabel(state.day, state.month, state.year);
    let workingStreams = state.inkStreams;
    const nextCampaigns: MingCampaignPlan[] = [];
    const newClues: IntelClue[] = [];
    let defeatedCampaignsCount = 0;

    // Lưu mapping streamId -> formationId trước khi tách nhánh/xóa dòng wiped
    const streamToFormId = new Map<string, string>();
    const initialLinkedFormIds = new Set<string>();
    for (const s of workingStreams) {
      const resolved = s.formationId || (s.parentStreamId ? streamToFormId.get(s.parentStreamId) : undefined);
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

    const simResult = stepInkStreams(workingStreams, deltaDays, (x, y) => getGridTerrainAt(x, y));

    // Đánh dấu trạng thái active của từng chiến dịch Minh sau khi giao chiến (giữ cả cánh bị chẻ đôi!)
    for (let idx = 0; idx < nextCampaigns.length; idx++) {
      const camp = nextCampaigns[idx];
      if (!camp.active) continue;
      const stillHasMing = simResult.streams.some(
        s =>
          s.faction === 'ming' &&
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

    // Passive watchtower intel trickle
    const watchtowerLv = getHighestWatchtowerLevel(state);
    let nextTimer = state.inkPassiveClueTimer + deltaDays;
    const intervalDays = Math.max(0.9, 2.6 - watchtowerLv * 0.35);
    if (nextTimer >= intervalDays) {
      nextTimer = 0;
      const activePlan = nextCampaigns.find(c => c.active);
      if (activePlan) {
        const existingIds = new Set(
          state.intelClues.map(c => c.sourceEventId).filter((x): x is string => Boolean(x))
        );
        const autoClue = generateLiveIntelClue(
          activePlan,
          simResult.streams,
          dateLabel,
          existingIds,
          ALL_DISTRICTS
        );
        if (autoClue) {
          newClues.push(autoClue);
        }
      }
    }

    for (const msg of simResult.notices) {
      notify.info(msg);
    }

    // Tổng hợp tất cả dòng/nhánh (gồm cả nhánh bị tách) về formationId gốc và đồng bộ wiped (0 quân)
    for (const s of simResult.streams) {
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
    for (const s of simResult.streams) {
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
      nextFormations = state.formations.map(f => {
        if (!initialLinkedFormIds.has(f.id)) return f;
        const agg = aggregated.get(f.id);
        const nextTroops = agg ? Math.round(agg.troops) : 0;
        const nextMorale = agg && agg.troops > 0 ? Math.round(agg.moraleWeighted / agg.troops) : 0;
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
          totalTroops: updatedRoster && nextTroops > 0 ? Math.max(nextTroops, rosterTotal(updatedRoster)) : nextTroops,
          ...(updatedRoster ? { roster: updatedRoster, layers: buildLayersFromRoster(updatedRoster) } : {}),
          morale: nextMorale,
          status: nextTroops <= 0 ? ('idle' as const) : f.status,
          ...(agg?.head && f.mapPosition
            ? { mapPosition: { ...f.mapPosition, x: agg.head.x, y: agg.head.y } }
            : {}),
        };
      });

      // Đồng bộ hao hụt quân dự bị căn cứ khi xuất hiện ở Sa Bàn Bút Mặc
      for (const formId of initialLinkedFormIds) {
        if (!formId.startsWith('__base_reserve_')) continue;
        const cityId = formId.slice('__base_reserve_'.length);
        const agg = aggregated.get(formId);
        const remainingReserve = agg ? Math.round(agg.troops) : 0;
        nextCities = nextCities.map(c => {
          if (c.id !== cityId) return c;
          const prevCombat = Math.max(0, c.population?.combatTroops ?? c.troops ?? 0);
          if (remainingReserve >= prevCombat) return c;
          const deltaLoss = prevCombat - remainingReserve;
          citiesChanged = true;
          inkWarCasualties += deltaLoss;
          const nextTroops = Math.max(0, c.troops - deltaLoss);
          if (!c.population) {
            return { ...c, troops: nextTroops };
          }
          const nextCombat = Math.max(0, c.population.combatTroops - deltaLoss);
          const updatedTrained = deductFromTrainedRoster(getCityTrainedRoster(c.population), deltaLoss);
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

    set({
      inkStreams: simResult.streams,
      mingCampaigns: nextCampaigns,
      intelClues: newClues.length > 0 ? [...newClues, ...state.intelClues] : state.intelClues,
      inkPassiveClueTimer: nextTimer,
      ...(citiesChanged ? { cities: nextCities } : {}),
      ...(formationsChanged ? { formations: nextFormations } : {}),
      ...(inkWarCasualties > 0
        ? {
            resources: {
              ...state.resources,
              troops: Math.max(0, state.resources.troops - inkWarCasualties),
            },
          }
        : {}),
      ...(defeatedCampaignsCount > 0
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
