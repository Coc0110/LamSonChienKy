import type { StateCreator } from 'zustand';
import { INITIAL_GENERALS } from '../../data/generalsData';
import { INITIAL_CITIES } from '../../data/mapData';
import {
  applyLocalizedSuspicion,
  createInitialGarrisonSuspicion,
} from '../../utils/suspicionUtils';
import { notify } from '../dialogStore';
import type { Resources, ScoutMission, PendingRefugeeWave } from '../../types';
import { CAMP_CAPACITY_BY_LEVEL } from '../../types';
import { getBarracksTrainingSpec, getBasePopulationCap, getSupervisorBuildingBuff } from '../../data/regionBuildings';
import { findShortestScoutPath } from '../../utils/scoutPathfinding';
import { getCalendarAbsDay } from '../../utils/timelineUtils';

export function createInitialRefugeeWave(): PendingRefugeeWave {
  return {
    id: 'refugee_wave_initial_1416',
    cityId: 'lam_son',
    cityName: 'Lam Sơn',
    dateStr: 'Ngày 1/2/1416',
    totalCount: 12,
    idleCount: 9,
    unfitCount: 3,
    foodCost: 36,
    goldContribution: 4,
    originName: 'Lương Giang',
    story: 'Tráng đinh và dân làng Lương Giang nghe danh Hào trưởng Lê Lợi cắt máu ăn thề tại Lũng Nhai, lũ lượt băng rừng tìm về tụ nghĩa trước cổng Nam Lam Sơn.',
    timestamp: 14160201,
    daysRemaining: 30,
  };
}
import { formatRemainingDays } from '../../utils/formatters';
import {
  TRAINABLE_BRANCH_KEYS,
  canGeneralTrainBranch,
  getCityTrainedRoster,
  mergeTrainedRoster,
  takeFromTrainedRoster,
} from '../../utils/armyCompositionUtils';
import { TACTICAL_UNIT_CONFIGS } from '../../types/armyFormation';
import type { MilitarySlice, GameStore } from './types';

// Công thức chuẩn tính số ngày thao luyện dựa trên chỉ số Thống Lĩnh và Võ Nghệ của tướng
export const calculateTrainingDays = (general?: { stats: { command: number; martial: number } } | null): number => {
  const baseDays = 25;
  const generalSkill = general
    ? (general.stats.command * 0.6 + general.stats.martial * 0.4)
    : 75;
  return Math.max(8, Math.round(baseDays - ((generalSkill - 70) * 0.35)));
};

// Trừ vũ khí từ kho (Kiếm, Cung, Giáo) theo tỷ lệ tồn kho thực tế và trả về số lượng từng loại đã lấy
export const deductWeaponsFromPool = (
  res: Pick<Resources, 'swords' | 'bows' | 'spears'>,
  amount: number
): { swords: number; bows: number; spears: number } => {
  let rem = Math.max(0, Math.floor(amount));
  const availSwords = Math.max(0, Math.floor(res.swords));
  const availBows = Math.max(0, Math.floor(res.bows));
  const availSpears = Math.max(0, Math.floor(res.spears));
  const totalAvail = availSwords + availBows + availSpears;

  if (rem === 0 || totalAvail === 0) {
    return { swords: 0, bows: 0, spears: 0 };
  }

  let takeSwords = Math.min(availSwords, Math.floor((rem * availSwords) / totalAvail));
  let takeBows = Math.min(availBows, Math.floor((rem * availBows) / totalAvail));
  let takeSpears = Math.min(availSpears, rem - takeSwords - takeBows);

  let left = rem - (takeSwords + takeBows + takeSpears);
  while (left > 0) {
    if (availSpears - takeSpears > 0) {
      takeSpears++;
      left--;
    } else if (availSwords - takeSwords > 0) {
      takeSwords++;
      left--;
    } else if (availBows - takeBows > 0) {
      takeBows++;
      left--;
    } else {
      break;
    }
  }

  return { swords: takeSwords, bows: takeBows, spears: takeSpears };
};

export const TRAINING_WEAPON_WEAR_RATE = 0.1;

export interface WeaponPoolCount {
  swords: number;
  bows: number;
  spears: number;
}

export interface TrainingWeaponReturnResult extends WeaponPoolCount {
  totalCheckedOut: number;
  totalReturned: number;
  totalWear: number;
}

/** Tính số binh khí hao mòn tối đa (~10%) khi hoàn tất thao luyện. */
export const calculateTrainingWearCount = (checkedOut: number): number => {
  const safeCount = Math.max(0, Math.floor(checkedOut));
  return Math.floor(safeCount * TRAINING_WEAPON_WEAR_RATE);
};

/** Hoàn trả ~90% số binh khí tạm cấp cho đợt thao luyện, chỉ giữ lại phần hao mòn nhỏ (~10%). */
export const calculateTrainingWeaponReturn = (
  weaponsUsed?: Partial<WeaponPoolCount> | null
): TrainingWeaponReturnResult => {
  const usedSwords = Math.max(0, Math.floor(weaponsUsed?.swords ?? 0));
  const usedBows = Math.max(0, Math.floor(weaponsUsed?.bows ?? 0));
  const usedSpears = Math.max(0, Math.floor(weaponsUsed?.spears ?? 0));

  const swords = usedSwords - calculateTrainingWearCount(usedSwords);
  const bows = usedBows - calculateTrainingWearCount(usedBows);
  const spears = usedSpears - calculateTrainingWearCount(usedSpears);

  const totalCheckedOut = usedSwords + usedBows + usedSpears;
  const totalReturned = swords + bows + spears;

  return {
    swords,
    bows,
    spears,
    totalCheckedOut,
    totalReturned,
    totalWear: totalCheckedOut - totalReturned,
  };
};

export const createMilitarySlice: StateCreator<GameStore, [], [], MilitarySlice> = (set, get) => ({
  resources: {
    troops: 70,           // 50 quân ở Lam Sơn (44 dự bị + 6 trong Tiên Phong Doanh) + 20 võ đinh ở Chí Linh
    horses: 0,            // Chưa có kỵ binh
    elephants: 0,         // Chưa có tượng binh
    food: 3500,           // Thóc lúa hào trưởng Lê Lợi tích trữ
    wood: 180,            // Gỗ rừng xây dựng & sửa chữa công trình
    ironOre: 60,          // Quặng thô để Lò Rèn đúc binh khí
    eliteTroops: 0,       // Binh sĩ tinh nhuệ (mở khóa huấn luyện ở Trại Lính Lv.3+)
    weapons: 150,         // Tổng vũ khí tự rèn bí mật ban đầu (52 kiếm + 38 cung + 60 giáo)
    swords: 52,
    bows: 38,
    spears: 60,
    clothes: 400,         // Giáp trụ / quân trang
    gold: 600,            // Vàng bạc để chi dụng và đút lót quan giặc
    morale: 95            // Sĩ khí kết nghĩa Lũng Nhai ngút trời
  },

  generals: INITIAL_GENERALS,
  recruitmentNotice: null,
  militaryNotices: [],
  suspicion: 15,          // Mức nghi ngờ cao nhất trong các đồn thành quân Minh (15%)
  garrisonSuspicion: createInitialGarrisonSuspicion(INITIAL_CITIES, 15),
  bribeCount: 0,         // Số lần đã đút lót (tính lạm phát giá)
  scoutMissions: [],
  pendingRefugees: [createInitialRefugeeWave()],
  activeRefugeeModal: null,
  isRefugeeModalOpen: false,
  lastRefugeeRecruitDay: -99,
  hasUprising: false,

  assignGeneralToCity: (generalId, cityId) => set((state) => ({
    generals: state.generals.map(g => g.id === generalId ? { ...g, locationId: cityId } : g)
  })),

  unlockGeneralManual: (generalId) => set((state) => ({
    generals: state.generals.map(g => g.id === generalId ? { ...g, unlocked: true } : g)
  })),

  dismissRecruitmentNotice: () => set({ recruitmentNotice: null }),

  addMilitaryNotice: (notice) => set((state) => ({
    militaryNotices: [
      {
        ...notice,
        id: `notice_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        read: false,
        timestamp: Date.now(),
      },
      ...state.militaryNotices,
    ].slice(0, 100),
  })),

  markNoticesAsRead: () => set((state) => ({
    militaryNotices: state.militaryNotices.map((n) => ({ ...n, read: true })),
  })),

  clearMilitaryNotices: () => set({ militaryNotices: [] }),

  // Bắt đầu đợt thao luyện
  startTraining: (cityId, generalId, traineesCount, _swappedCount, totalDays, targetRoster) => set((state) => {
    if (state.evacuationDaysRemaining > 0) {
      notify.warning('Nghĩa quân đang sơ tán lên Chí Linh, không thể thao luyện binh mã lúc này!');
      return state;
    }
    const targetCity = state.cities.find(c => c.id === cityId);
    if (!targetCity || !targetCity.population) return state;
    if (targetCity.training) {
      notify.warning(`Căn cứ ${targetCity.name} đang có đợt thao luyện diễn ra!`);
      return state;
    }

    if (targetRoster) {
      if (Math.floor(targetRoster.supply_cart ?? 0) > 0) {
        notify.error('Xe lương không cần huấn luyện!');
        return state;
      }
      const coach = state.generals.find(g => g.id === generalId);
      for (const branch of TRAINABLE_BRANCH_KEYS) {
        if (Math.floor(targetRoster[branch] ?? 0) > 0 && !canGeneralTrainBranch(coach, branch)) {
          notify.error(`${coach?.name ?? 'Vị tướng này'} chưa thông thạo binh chủng ${TACTICAL_UNIT_CONFIGS[branch].name}!`);
          return state;
        }
      }
    }

    const weaponsNeeded = targetRoster
      ? {
          swords: Math.max(0, Math.floor((targetRoster.swordsman ?? 0) + (targetRoster.cavalry ?? 0))),
          bows: Math.max(0, Math.floor(targetRoster.archer ?? 0)),
          spears: Math.max(0, Math.floor((targetRoster.spearman ?? 0) + (targetRoster.elephant ?? 0) + (targetRoster.scout ?? 0))),
        }
      : null;
    if (weaponsNeeded) {
      const horsesNeeded = Math.max(0, Math.floor((targetRoster?.cavalry ?? 0) + (targetRoster?.scout ?? 0)));
      const elephantsNeeded = Math.max(0, Math.floor(targetRoster?.elephant ?? 0));
      if (Math.floor(state.resources.swords) < weaponsNeeded.swords) {
        notify.error(`Kho chỉ còn ${Math.floor(state.resources.swords)} kiếm (cần ${weaponsNeeded.swords})!`);
        return state;
      }
      if (Math.floor(state.resources.bows) < weaponsNeeded.bows) {
        notify.error(`Kho chỉ còn ${Math.floor(state.resources.bows)} cung (cần ${weaponsNeeded.bows})!`);
        return state;
      }
      if (Math.floor(state.resources.spears) < weaponsNeeded.spears) {
        notify.error(`Kho chỉ còn ${Math.floor(state.resources.spears)} giáo (cần ${weaponsNeeded.spears})!`);
        return state;
      }
      if (Math.floor(state.resources.horses) < horsesNeeded) {
        notify.error(`Chuồng chỉ còn ${Math.floor(state.resources.horses)} chiến mã (cần ${horsesNeeded})!`);
        return state;
      }
      if (Math.floor(state.resources.elephants) < elephantsNeeded) {
        notify.error(`Chỉ còn ${Math.floor(state.resources.elephants)} voi chiến (cần ${elephantsNeeded})!`);
        return state;
      }
    } else if (state.resources.weapons < traineesCount) {
      notify.error(`Quân khí không đủ! Cần ${traineesCount} vũ khí để trang bị thao luyện.`);
      return state;
    }

    const pop = targetCity.population;
    const takenFromIdle = Math.min(pop.idleLaborers, traineesCount);
    const remainingNeeded = Math.max(0, traineesCount - takenFromIdle);
    const takenFromFarm = Math.min(pop.farmLaborers, remainingNeeded);
    const takenFromForge = Math.min(pop.forgeLaborers, remainingNeeded - takenFromFarm);
    const actualSwapped = takenFromFarm + takenFromForge;

    if (takenFromIdle + actualSwapped < traineesCount) {
      notify.error('Không đủ tráng phu tại căn cứ để thao luyện!');
      return state;
    }

    if (pop.combatTroops < actualSwapped) {
      notify.error(`Cần ${actualSwapped} nghĩa binh rảnh tại căn cứ để thế chỗ tráng phu đang làm việc!`);
      return state;
    }

    const barracksSpec = getBarracksTrainingSpec(state.regionLayouts?.[cityId], state.generals);
    if (traineesCount > barracksSpec.maxBatch) {
      notify.error(`Trại luyện binh hiện tại chỉ thao luyện tối đa ${barracksSpec.maxBatch} binh sĩ mỗi đợt!`);
      return state;
    }
    const effectiveTotalDays =
      totalDays > 1 ? Math.max(7, totalDays - barracksSpec.daysReduction) : totalDays;

    const weaponsUsed = weaponsNeeded ?? deductWeaponsFromPool(state.resources, traineesCount);
    const horsesNeeded = targetRoster
      ? Math.max(0, Math.floor((targetRoster.cavalry ?? 0) + (targetRoster.scout ?? 0)))
      : 0;
    const elephantsNeeded = targetRoster ? Math.max(0, Math.floor(targetRoster.elephant ?? 0)) : 0;
    const nextSwords = Math.max(0, state.resources.swords - weaponsUsed.swords);
    const nextBows = Math.max(0, state.resources.bows - weaponsUsed.bows);
    const nextSpears = Math.max(0, state.resources.spears - weaponsUsed.spears);
    const nextHorses = Math.max(0, state.resources.horses - horsesNeeded);
    const nextElephants = Math.max(0, state.resources.elephants - elephantsNeeded);

    const updatedCities = state.cities.map(c => {
      if (c.id !== cityId || !c.population) return c;
      const swapResult =
        actualSwapped > 0
          ? takeFromTrainedRoster(getCityTrainedRoster(c.population), actualSwapped)
          : null;

      return {
        ...c,
        population: {
          ...c.population,
          combatTroops: c.population.combatTroops - actualSwapped,
          trainedRoster: swapResult ? swapResult.remaining : c.population.trainedRoster,
          idleLaborers: c.population.idleLaborers - takenFromIdle,
          // Binh sĩ rảnh rỗi tự động thế chỗ vào đồn điền và lò rèn ngay lập tức
          // Giữ nguyên 100% nhân lực làm việc để công việc không bị đình trệ
          farmLaborers: c.population.farmLaborers,
          forgeLaborers: c.population.forgeLaborers,
          swappedCombatants: (c.population.swappedCombatants || 0) + actualSwapped,
        },
        training: {
          generalId,
          traineesCount,
          targetRoster,
          swappedCount: actualSwapped,
          swappedRoster: swapResult?.taken,
          takenFromFarm,
          takenFromForge,
          weaponsUsed,
          horsesUsed: horsesNeeded,
          elephantsUsed: elephantsNeeded,
          totalDays: effectiveTotalDays,
          remainingDays: effectiveTotalDays,
        }
      };
    });

    return {
      cities: updatedCities,
      resources: {
        ...state.resources,
        swords: nextSwords,
        bows: nextBows,
        spears: nextSpears,
        weapons: nextSwords + nextBows + nextSpears,
        horses: nextHorses,
        elephants: nextElephants,
      }
    };
  }),

  // Hủy đợt thao luyện
  cancelTraining: (cityId) => set((state) => {
    const targetCity = state.cities.find(c => c.id === cityId);
    if (!targetCity || !targetCity.training || !targetCity.population) return state;

    const { traineesCount, swappedCount, swappedRoster, takenFromFarm = 0, takenFromForge = 0, weaponsUsed, horsesUsed = 0, elephantsUsed = 0 } = targetCity.training;
    const takenFromIdle = Math.max(0, traineesCount - takenFromFarm - takenFromForge);

    const updatedCities = state.cities.map(c => {
      if (c.id !== cityId || !c.population) return c;
      const restoredRoster =
        swappedCount > 0 && swappedRoster
          ? mergeTrainedRoster(getCityTrainedRoster(c.population), swappedRoster, 1)
          : c.population.trainedRoster;
      return {
        ...c,
        population: {
          ...c.population,
          combatTroops: c.population.combatTroops + swappedCount,
          trainedRoster: restoredRoster,
          idleLaborers: c.population.idleLaborers + takenFromIdle,
          // Khi hủy thao luyện, tráng phu trở về vị trí cũ, trả nghĩa binh về hàng ngũ dự bị
          farmLaborers: c.population.farmLaborers,
          forgeLaborers: c.population.forgeLaborers,
          swappedCombatants: Math.max(0, (c.population.swappedCombatants || 0) - swappedCount),
        },
        training: null,
      };
    });

    const refundSwords = weaponsUsed ? weaponsUsed.swords : Math.floor(traineesCount * 0.35);
    const refundBows = weaponsUsed ? weaponsUsed.bows : Math.floor(traineesCount * 0.25);
    const refundSpears = weaponsUsed ? weaponsUsed.spears : (traineesCount - refundSwords - refundBows);

    const nextSwords = state.resources.swords + refundSwords;
    const nextBows = state.resources.bows + refundBows;
    const nextSpears = state.resources.spears + refundSpears;

    return {
      cities: updatedCities,
      resources: {
        ...state.resources,
        swords: nextSwords,
        bows: nextBows,
        spears: nextSpears,
        weapons: nextSwords + nextBows + nextSpears,
        horses: state.resources.horses + horsesUsed,
        elephants: state.resources.elephants + elephantsUsed,
      }
    };
  }),

  // Đút lót quan tướng giặc Minh (Cơ chế lạm phát giá & giảm hiệu quả lũy tiến)
  bribeMingOfficials: (cityId?: string) => {
    let result = { success: false, message: '', cost: 0, reducedSuspicion: 0 };
    set((state) => {
      const targetCity = cityId ? state.cities.find(c => c.id === cityId) : null;
      const targetName = targetCity ? targetCity.name : 'thành Tây Đô';

      // Tính chi phí & hiệu quả theo số lần đút lót
      const currentCount = state.bribeCount || 0;
      const cost = 100 + currentCount * 60;
      const reduction = Math.max(8, 22 - currentCount * 3);

      if (state.resources.gold < cost) {
        const msg = `Ngân khố không đủ! Cần ${cost} Vàng để chuẩn bị lễ vật cống nạp quan tướng ${targetName}.`;
        notify.error(msg);
        result = { success: false, message: msg, cost, reducedSuspicion: 0 };
        return state;
      }

      const localized = applyLocalizedSuspicion(
        state.garrisonSuspicion,
        state.cities,
        -reduction,
        { cityId: targetCity?.id, spilloverRatio: 0.2 },
        state.suspicion
      );
      const targetAfter = localized.primaryCityId
        ? Math.round(localized.map[localized.primaryCityId] ?? 0)
        : Math.round(localized.maxSuspicion);
      const nextCount = currentCount + 1;

      notify.success(
        `Đã cử sứ giả đem ${cost} Vàng tiến cống quan tướng ${targetName}! Nghi ngờ tại ${targetName} giảm -${reduction}% (còn ${targetAfter}%).`
      );

      result = {
        success: true,
        message: `Đút lót ${targetName} thành công (-${cost} Vàng, -${reduction}% nghi ngờ)`,
        cost,
        reducedSuspicion: reduction,
      };

      return {
        resources: {
          ...state.resources,
          gold: state.resources.gold - cost,
        },
        garrisonSuspicion: localized.map,
        suspicion: localized.maxSuspicion,
        bribeCount: nextCount,
      };
    });
    return result;
  },

  // Phái 1 do thám quân thâm nhập thành trì đối phương (chuyển tiếp qua dispatchScoutMission)
  dispatchScout: (cityId: string) => {
    return get().dispatchScoutMission('lam_son', cityId, 1);
  },

  // Phái đoàn thám mã (1 đến 5 quân) di chuyển theo lộ trình ngắn thời gian nhất
  dispatchScoutMission: (originCityId: string, targetCityId: string, scoutCount: number) => {
    let result = { success: false, message: '' };
    set((state) => {
      const validCount = Math.min(5, Math.max(1, Math.floor(scoutCount)));
      const originCity =
        state.cities.find(c => c.id === originCityId && c.faction === 'lam_son') ||
        state.cities.find(c => c.id === 'lam_son' && c.faction === 'lam_son') ||
        state.cities.find(c => c.faction === 'lam_son');
      const targetCity = state.cities.find(c => c.id === targetCityId);

      if (!originCity || !originCity.population) {
        result = { success: false, message: 'Không tìm thấy căn cứ nghĩa quân xuất phát!' };
        return state;
      }
      if (!targetCity) {
        result = { success: false, message: 'Thành trì mục tiêu không tồn tại!' };
        return state;
      }
      if (targetCity.faction === 'lam_son') {
        result = { success: false, message: 'Không thể phái thám mã vào căn cứ phe ta!' };
        return state;
      }

      if (originCity.population.idleLaborers < validCount) {
        const msg = `Căn cứ ${originCity.name} không đủ tráng phu nhàn rỗi! (Cần ${validCount}, hiện có ${originCity.population.idleLaborers})`;
        notify.error(msg);
        result = { success: false, message: msg };
        return state;
      }

      const foodCost = validCount * 30;
      if (state.resources.food < foodCost) {
        const msg = `Lương thảo không đủ! Cần ${foodCost} thạch lương làm lộ phí cho ${validCount} thám mã.`;
        notify.error(msg);
        result = { success: false, message: msg };
        return state;
      }

      // Tìm lộ trình ngắn thời gian nhất bằng thuật toán A* địa hình
      const { path, totalDays } = findShortestScoutPath(originCity, targetCity, validCount);
      const missionId = `scout_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      const firstCell = path[0];

      const newMission: ScoutMission = {
        id: missionId,
        originCityId: originCity.id,
        originCityName: originCity.name,
        targetCityId: targetCity.id,
        targetCityName: targetCity.name,
        scoutCount: validCount,
        foodCost,
        path,
        currentCellIndex: 0,
        cellProgress: 0,
        currentPos: {
          x: firstCell.x,
          y: firstCell.y,
          col: firstCell.col,
          row: firstCell.row,
        },
        totalDays,
        daysRemaining: totalDays,
        status: 'traveling',
      };

      const updatedCities = state.cities.map(c => {
        if (c.id === originCity.id && c.population) {
          return {
            ...c,
            population: {
              ...c.population,
              idleLaborers: c.population.idleLaborers - validCount,
            },
          };
        }
        return c;
      });

      const canhs = Math.round(totalDays * 12);
      notify.success(
        `Đã phái ${validCount} thám mã từ ${originCity.name} hướng về ${targetCity.name}! Lộ trình ngắn nhất ~${totalDays.toFixed(1)} ngày đường (${canhs} canh).`
      );
      result = { success: true, message: 'Phái thám mã thành công!' };

      return {
        cities: updatedCities,
        resources: {
          ...state.resources,
          food: state.resources.food - foodCost,
        },
        scoutMissions: [...(state.scoutMissions || []), newMission],
      };
    });
    return result;
  },

  // Tiến bước cho các toán thám mã di chuyển trên bản đồ theo thời gian trôi
  stepScoutMissions: (deltaDays: number) => {
    if (deltaDays <= 0) return;
    const currentMissions = get().scoutMissions;
    if (!currentMissions || currentMissions.length === 0) return;

    set((prev) => {
      let citiesChanged = false;
      const citiesMap = new Map(prev.cities.map(c => [c.id, { ...c }]));
      const arrivedMissions: ScoutMission[] = [];

      const updatedMissions = prev.scoutMissions.map(m => {
        if (m.status !== 'traveling') return m;
        const path = m.path;
        if (path.length <= 1) {
          arrivedMissions.push(m);
          return null;
        }

        let curIdx = m.currentCellIndex;
        let curProg = m.cellProgress;
        let remainingDelta = deltaDays;
        let currentPos = { ...m.currentPos };

        while (remainingDelta > 0 && curIdx < path.length - 1) {
          const nextCell = path[curIdx + 1];
          const stepCost = Math.max(0.01, nextCell.moveCostDays);
          const daysNeeded = (1 - curProg) * stepCost;

          if (remainingDelta >= daysNeeded) {
            remainingDelta -= daysNeeded;
            curIdx += 1;
            curProg = 0;
            currentPos = {
              x: nextCell.x,
              y: nextCell.y,
              col: nextCell.col,
              row: nextCell.row,
            };
          } else {
            const progDelta = remainingDelta / stepCost;
            curProg += progDelta;
            remainingDelta = 0;
            const fromCell = path[curIdx];
            currentPos = {
              x: Number((fromCell.x + (nextCell.x - fromCell.x) * curProg).toFixed(4)),
              y: Number((fromCell.y + (nextCell.y - fromCell.y) * curProg).toFixed(4)),
              col: curProg >= 0.5 ? nextCell.col : fromCell.col,
              row: curProg >= 0.5 ? nextCell.row : fromCell.row,
            };
          }
        }

        const daysDone =
          path.slice(0, curIdx).reduce((acc, c) => acc + c.moveCostDays, 0) +
          (path[curIdx + 1] ? path[curIdx + 1].moveCostDays * curProg : 0);
        const daysRem = Math.max(0, Number((m.totalDays - daysDone).toFixed(2)));

        if (curIdx >= path.length - 1) {
          arrivedMissions.push({
            ...m,
            currentCellIndex: curIdx,
            cellProgress: 1,
            currentPos,
            daysRemaining: 0,
            status: 'arrived',
          });
          const target = citiesMap.get(m.targetCityId);
          if (target) {
            target.assignedScouts = (target.assignedScouts || 0) + m.scoutCount;
            citiesChanged = true;
          }
          return null;
        }

        return {
          ...m,
          currentCellIndex: curIdx,
          cellProgress: curProg,
          currentPos,
          daysRemaining: daysRem,
        };
      }).filter((m): m is ScoutMission => m !== null);

      if (arrivedMissions.length > 0) {
        arrivedMissions.forEach(arr => {
          notify.success(
            `Toán thám mã (${arr.scoutCount} quân) đã vượt đèo lội suối thâm nhập thành công vào ${arr.targetCityName}! Bản đồ 3D khu vực đã được mở khóa.`
          );
          const targetCity = citiesMap.get(arr.targetCityId);
          queueMicrotask(() => {
            get().markRegionScouted(arr.targetCityId);
            if (targetCity?.districtId && targetCity.districtId !== arr.targetCityId) {
              get().markRegionScouted(targetCity.districtId);
            }
          });
        });
      }

      return {
        scoutMissions: updatedMissions,
        cities: citiesChanged ? Array.from(citiesMap.values()) : prev.cities,
      };
    });
  },

  // Rút 1 thám mã từ thành giặc trở về doanh trại Lam Sơn
  recallScout: (cityId: string) => {
    let result = { success: false, message: '' };
    set((state) => {
      const targetCity = state.cities.find(c => c.id === cityId);
      if (!targetCity || !targetCity.assignedScouts || targetCity.assignedScouts <= 0) {
        result = { success: false, message: 'Không có thám mã nào đang cắm chốt tại đây!' };
        return state;
      }

      const baseLamSon = state.cities.find(c => c.id === 'lam_son' && c.faction === 'lam_son') || state.cities.find(c => c.faction === 'lam_son');

      const updatedCities = state.cities.map(c => {
        if (c.id === cityId) {
          return {
            ...c,
            assignedScouts: Math.max(0, (c.assignedScouts || 0) - 1),
          };
        }
        if (baseLamSon && c.id === baseLamSon.id && c.population) {
          return {
            ...c,
            population: {
              ...c.population,
              idleLaborers: c.population.idleLaborers + 1,
            },
          };
        }
        return c;
      });

      notify.info(`Đã triệu hồi 1 thám mã từ ${targetCity.name} an toàn trở về doanh trại Lam Sơn.`);
      result = { success: true, message: 'Triệu hồi thám mã thành công!' };

      return {
        cities: updatedCities,
      };
    });
    return result;
  },

  // Nâng cấp căn cứ doanh trại (Cấp 1: 500, Cấp 2: 1000, Cấp 3: 2000, Cấp 4: 5000)
  upgradeCamp: (cityId: string) => {
    let result = { success: false, message: '' };
    set((state) => {
      const city = state.cities.find(c => c.id === cityId);
      if (!city || city.faction !== 'lam_son') {
        result = { success: false, message: 'Chỉ có thể nâng cấp doanh trại của nghĩa quân Lam Sơn!' };
        return state;
      }

      const currentLevel = city.level || 1;
      if (currentLevel >= 4) {
        notify.warning('Doanh trại đã đạt cấp độ tối đa (Cấp 4 - Sức chứa 5.000 người)!');
        result = { success: false, message: 'Đã đạt cấp tối đa' };
        return state;
      }

      if (city.upgrading) {
        notify.warning(`Doanh trại đang trong quá trình nâng cấp lên Cấp ${city.upgrading.targetLevel} (còn ${formatRemainingDays(city.upgrading.remainingDays)} ngày)!`);
        result = { success: false, message: 'Đang thi công' };
        return state;
      }

      const nextLevel = currentLevel + 1;
      const upgradeReqs: Record<number, { gold: number; food: number; workers: number; days: number }> = {
        2: { gold: 120, food: 300, workers: 25, days: 25 },
        3: { gold: 250, food: 600, workers: 40, days: 40 },
        4: { gold: 500, food: 1200, workers: 60, days: 60 },
      };

      const req = upgradeReqs[nextLevel];
      if (!req) return state;

      if (state.resources.gold < req.gold) {
        notify.error(`Ngân khố không đủ! Cần ${req.gold} Vàng để mua gỗ đá, vật liệu mở rộng doanh trại.`);
        result = { success: false, message: 'Thiếu vàng' };
        return state;
      }

      if (state.resources.food < req.food) {
        notify.error(`Quân lương không đủ! Cần ${req.food} thạch lương nuôi thợ thi công.`);
        result = { success: false, message: 'Thiếu lương' };
        return state;
      }

      if (!city.population || city.population.idleLaborers < req.workers) {
        notify.error(`Không đủ nhân lực! Cần ${req.workers} tráng phu nhàn rỗi để thi công mở rộng căn cứ.`);
        result = { success: false, message: 'Thiếu nhân lực' };
        return state;
      }

      const updatedCities = state.cities.map(c => {
        if (c.id !== cityId || !c.population) return c;
        return {
          ...c,
          population: {
            ...c.population,
            idleLaborers: c.population.idleLaborers - req.workers,
          },
          upgrading: {
            targetLevel: nextLevel,
            remainingDays: req.days,
            totalDays: req.days,
            builders: req.workers,
          },
        };
      });

      notify.success(`Bắt đầu thi công nâng cấp [${city.name}] lên Cấp ${nextLevel}! Dự kiến hoàn tất sau ${req.days} ngày.`);
      result = { success: true, message: 'Bắt đầu nâng cấp căn cứ!' };

      return {
        cities: updatedCities,
        resources: {
          ...state.resources,
          gold: state.resources.gold - req.gold,
          food: state.resources.food - req.food,
        },
      };
    });
    return result;
  },

  openRefugeeModal: (wave) => set(s => ({
    isRefugeeModalOpen: true,
    activeRefugeeModal: wave || s.pendingRefugees[0] || null,
  })),
  closeRefugeeModal: () => set(state => ({
    isRefugeeModalOpen: false,
    activeRefugeeModal: null,
    pendingRefugees: (state.pendingRefugees || []).filter(w => !w.departed && (w.daysRemaining ?? 0) > 0),
  })),
  setActiveRefugeeModal: (wave) => set({ activeRefugeeModal: wave }),

  // Tiếp nhận hoặc xử lý một đoàn lưu dân
  acceptRefugeeWave: (waveId, policy) => {
    const state = get();
    const wave = state.pendingRefugees.find(w => w.id === waveId);
    if (!wave || wave.departed || (wave.daysRemaining ?? 0) <= 0) return { success: false, message: 'Đoàn lưu dân này đã rời đi!' };

    const city = state.cities.find(c => c.id === wave.cityId);
    if (!city || !city.population) return { success: false, message: 'Không tìm thấy căn cứ tiếp nhận!' };

    const pop = city.population;
    const deployedTroops = (state.formations || [])
      .filter((f) => f.faction !== 'ming' && f.cityId === city.id)
      .reduce((sum, f) => sum + (f.totalTroops || 0), 0);
    const currentCityPop = (pop.combatTroops || 0) + deployedTroops + (pop.idleLaborers || 0) + (pop.farmLaborers || 0) + 
                           (pop.forgeLaborers || 0) + (pop.unfitPopulation || 0) + 
                           (city.training?.traineesCount || 0);
    const layout = state.regionLayouts[city.id];
    const baseCap = layout
      ? getBasePopulationCap(layout)
      : CAMP_CAPACITY_BY_LEVEL[city.level || 1] || 500;
    const remainingCap = Math.max(0, baseCap - currentCityPop);

    const activeGate = layout?.buildings.find(
      (b) => b.type === 'gate' && b.status !== 'destroyed' && b.status !== 'building' && Boolean(b.supervisorGeneralId)
    );
    const gateGeneral = activeGate?.supervisorGeneralId
      ? state.generals.find((g) => g.id === activeGate.supervisorGeneralId && !g.isDeceased) ?? null
      : null;
    const gateBuff = getSupervisorBuildingBuff('gate', gateGeneral);
    const effectiveFoodCost = Math.max(1, Math.round(wave.foodCost * (1 - gateBuff.gateRefugeeFoodDiscountPct / 100)));

    if (policy === 'full') {
      if (state.resources.food < effectiveFoodCost) {
        return { success: false, message: `Kho lương không đủ cứu tế! Cần ${effectiveFoodCost} thạch lương (Kho có: ${Math.floor(state.resources.food)}).` };
      }
      if (remainingCap < wave.totalCount) {
        return { success: false, message: `Doanh trại không đủ sức chứa! Cần ${wave.totalCount} chỗ (Trại còn trống: ${remainingCap}). Hãy nâng cấp căn cứ!` };
      }
      const bonusIdle = Math.min(Math.max(0, remainingCap - wave.totalCount), gateBuff.gateBonusAbleBodied);
      const totalIdleGain = wave.idleCount + bonusIdle;

      set(curr => ({
        resources: {
          ...curr.resources,
          food: curr.resources.food - effectiveFoodCost,
          gold: curr.resources.gold + (wave.goldContribution || 0),
        },
        cities: curr.cities.map(c => {
          if (c.id !== wave.cityId || !c.population) return c;
          return {
            ...c,
            population: {
              ...c.population,
              idleLaborers: c.population.idleLaborers + totalIdleGain,
              unfitPopulation: c.population.unfitPopulation + wave.unfitCount,
            },
          };
        }),
        pendingRefugees: curr.pendingRefugees.filter(w => w.id !== waveId),
        activeRefugeeModal: curr.pendingRefugees.filter(w => w.id !== waveId)[0] || null,
        isRefugeeModalOpen: curr.pendingRefugees.filter(w => w.id !== waveId).length > 0,
      }));

      notify.success(`Đã mở cổng cưu mang toàn bộ đoàn ${wave.totalCount + bonusIdle} lưu dân từ ${wave.originName} (+${totalIdleGain} tráng phu${bonusIdle > 0 ? ` gồm +${bonusIdle} từ tướng trấn cổng` : ''}, +${wave.unfitCount} già yếu${effectiveFoodCost < wave.foodCost ? `, giảm còn ${effectiveFoodCost} lương` : ''}${wave.goldContribution ? `, +${wave.goldContribution} Vàng quyên góp` : ''})!`);
      return { success: true, message: `Đã tiếp nhận ${wave.totalCount + bonusIdle} người vào căn cứ.` };
    }

    if (policy === 'able_bodied_only') {
      const halfFood = Math.max(1, Math.round(effectiveFoodCost * 0.5));
      if (state.resources.food < halfFood) {
        return { success: false, message: `Kho lương không đủ! Cần ${halfFood} thạch lương hỗ trợ lộ phí (Kho có: ${Math.floor(state.resources.food)}).` };
      }
      if (remainingCap < wave.idleCount) {
        return { success: false, message: `Doanh trại không đủ chỗ cho ${wave.idleCount} tráng phu (Trại còn trống: ${remainingCap})!` };
      }

      set(curr => ({
        resources: {
          ...curr.resources,
          food: curr.resources.food - halfFood,
          gold: curr.resources.gold + Math.floor((wave.goldContribution || 0) * 0.5),
        },
        cities: curr.cities.map(c => {
          if (c.id !== wave.cityId || !c.population) return c;
          return {
            ...c,
            population: {
              ...c.population,
              idleLaborers: c.population.idleLaborers + wave.idleCount,
            },
          };
        }),
        pendingRefugees: curr.pendingRefugees.filter(w => w.id !== waveId),
        activeRefugeeModal: curr.pendingRefugees.filter(w => w.id !== waveId)[0] || null,
        isRefugeeModalOpen: curr.pendingRefugees.filter(w => w.id !== waveId).length > 0,
      }));

      const halfGold = Math.floor((wave.goldContribution || 0) * 0.5);
      notify.success(`Đã chiêu nạp ${wave.idleCount} tráng phu sung sức từ ${wave.originName} vào hàng ngũ nghĩa quân, trợ cấp ${halfFood} lương cho gia quyến nương náu${halfGold > 0 ? `, nhận +${halfGold} Vàng ủng hộ` : ''}!`);
      return { success: true, message: `Đã chiêu nạp ${wave.idleCount} tráng phu.` };
    }

    if (policy === 'relief_only') {
      const reliefAmt = Math.min(5, Math.floor(state.resources.food));
      if (reliefAmt <= 0) {
        return { success: false, message: 'Kho lương đã cạn kiệt, không đủ phát chẩn!' };
      }

      set(curr => ({
        resources: {
          ...curr.resources,
          food: curr.resources.food - reliefAmt,
        },
        pendingRefugees: curr.pendingRefugees.filter(w => w.id !== waveId),
        activeRefugeeModal: curr.pendingRefugees.filter(w => w.id !== waveId)[0] || null,
        isRefugeeModalOpen: curr.pendingRefugees.filter(w => w.id !== waveId).length > 0,
      }));

      notify.info(`Đã xuất ${reliefAmt} thạch lương phát chẩn cứu đói thiện tâm và hướng dẫn đoàn lưu dân tạm lánh nạn an toàn.`);
      return { success: true, message: 'Đã phát chẩn cho đoàn lưu dân.' };
    }

    if (policy === 'reject') {
      set(curr => ({
        pendingRefugees: curr.pendingRefugees.filter(w => w.id !== waveId),
        activeRefugeeModal: curr.pendingRefugees.filter(w => w.id !== waveId)[0] || null,
        isRefugeeModalOpen: curr.pendingRefugees.filter(w => w.id !== waveId).length > 0,
      }));

      notify.warning(`Đã đóng cổng trại từ chối tiếp nhận đoàn lưu dân để giữ gìn bí mật cơ mật quân sự.`);
      return { success: true, message: 'Đã từ chối tiếp nhận đoàn lưu dân.' };
    }

    return { success: false, message: 'Chính sách không hợp lệ!' };
  },

  // Tiếp nhận nhanh toàn bộ các đoàn lưu dân đang chờ
  acceptAllRefugees: (policy) => {
    const state = get();
    const waves = (state.pendingRefugees || []).filter(w => !w.departed && (w.daysRemaining ?? 0) > 0);
    if (waves.length === 0) {
      return { success: false, message: 'Hiện không có đoàn lưu dân nào đang chờ!' };
    }

    let acceptedWaves = 0;
    let acceptedPeople = 0;


    for (const w of waves) {
      const res = get().acceptRefugeeWave(w.id, policy);
      if (res.success) {
        acceptedWaves++;
        acceptedPeople += (policy === 'able_bodied_only' ? w.idleCount : w.totalCount);
      } else {
        break; // Dừng lại khi hết lương hoặc hết chỗ chứa
      }
    }

    set({ isRefugeeModalOpen: false, activeRefugeeModal: null });
    if (acceptedWaves > 0) {
      return { success: true, message: `Đã tiếp nhận thành công ${acceptedWaves} đoàn lưu dân (${acceptedPeople} người)!` };
    }
    return { success: false, message: 'Không thể tiếp nhận (thiếu lương thực hoặc đầy sức chứa)!' };
  },

  // Chủ động cử người xuất lương đi chiêu mộ lưu dân ở các huyện lân cận
  dispatchRefugeeRecruit: (cityId) => {
    const state = get();
    if (state.evacuationDaysRemaining > 0) {
      return { success: false, message: 'Căn cứ đang sơ tán lên Chí Linh, chưa thể mở cổng chiêu mộ lưu dân!' };
    }
    const absDay = getCalendarAbsDay(state.year, state.month, state.day);
    const daysSince = absDay - (state.lastRefugeeRecruitDay ?? -99);
    if (daysSince < 7) {
      return {
        success: false,
        message: `Cần chờ ${7 - daysSince} ngày nữa mới có thể tiếp tục phái người chiêu mộ lưu dân!`,
      };
    }
    if (state.resources.food < 20) {
      return { success: false, message: 'Cần ít nhất 20 thạch lương thảo làm lộ phí chiêu mộ hào kiệt!' };
    }

    const city = state.cities.find(c => c.id === cityId);
    if (!city) return { success: false, message: 'Không tìm thấy căn cứ sở tại!' };

    const unfitCount = Math.floor(Math.random() * 3) + 2; // 2 - 4 lão, ấu
    const idleCount = Math.floor(Math.random() * 5) + 6; // 6 - 10 tráng phu
    const totalCount = idleCount + unfitCount; // 8 - 14 người
    const goldContribution = Math.random() < 0.4 ? Math.floor(Math.random() * 6) : 0; // 40% cơ hội mang 0 - 5 Vàng


    const foodCost = totalCount * 3;

    const origins = [
      { name: 'Triệu Hóa', story: 'Trốn chạy việc quan quân nhà Minh cưỡng bách dân phu đi đào vàng đãi bạc ở khe núi sâu...' },
      { name: 'Nông Cống', story: 'Trốn thuế khóa hà khắc và việc giặc vơ vét toàn bộ thóc giống đầu mùa...' },
      { name: 'Quảng Hóa', story: 'Hào kiệt và trai tráng trong làng rủ nhau vượt sông Chu tìm về Lam Sơn quy tụ dưới trướng Hào trưởng Lê Lợi...' },
      { name: 'Nga Sơn', story: 'Gia đình bị giặc Minh đốt phá lán trại vì không chịu nộp vải lụa, dắt díu nhau vượt núi tìm về nghĩa quân...' },
      { name: 'Cổ Lũng', story: 'Dân bản Mường cùng các tráng đinh nghe tiếng đức độ của Lê Lợi đã băng rừng tìm về nương náu...' },
      { name: 'Lương Giang', story: 'Thanh niên trai tráng căm thù giặc Minh tàn bạo, kết đoàn tìm đến căn cứ xin cầm gươm giáo giết giặc...' },
    ];
    const picked = origins[Math.floor(Math.random() * origins.length)];

    const newWave: PendingRefugeeWave = {
      id: `refugee_wave_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      cityId: city.id,
      cityName: city.name,
      dateStr: `Ngày ${state.day}/${state.month}/${state.year}`,
      totalCount,
      idleCount,
      unfitCount,
      foodCost,
      goldContribution,

      originName: picked.name,
      story: picked.story,
      timestamp: Date.now(),
      daysRemaining: 30,
    };

    set(curr => ({
      lastRefugeeRecruitDay: absDay,
      resources: {
        ...curr.resources,
        food: curr.resources.food - 20,
      },
      suspicion: Math.min(100, curr.suspicion + 1.5),
      pendingRefugees: [newWave, ...curr.pendingRefugees],
    }));

    notify.success(`Nghĩa sĩ đã dẫn đường cho đoàn ${totalCount} người từ ${picked.name} về trước cổng trại Lam Sơn! (+1.5% nghi ngờ)`);
    return { success: true, message: `Đã chiêu tập được đoàn ${totalCount} người!` };
  },

  // Phất cờ khởi nghĩa (Dựng cờ Bình Định Vương - Bước ngoặt lịch sử)
  triggerUprising: () => {
    const state = get();
    if (state.hasUprising) {
      return { success: false, message: 'Nghĩa quân Lam Sơn đã Phất Cờ Khởi Nghĩa rồi!' };
    }
    const lamSonLayout = state.regionLayouts?.lam_son;
    const mainHall = lamSonLayout?.buildings.find(b => b.type === 'main_hall' && b.status === 'active');
    const mainLvl = mainHall?.level ?? 0;
    const { troops, food, weapons, morale } = state.resources;
    if (mainLvl < 4 || troops < 300 || food < 3000 || weapons < 250 || morale < 60) {
      return {
        success: false,
        message: 'Cần Nhà Chính Cấp 4 và đủ >= 300 quân, 3.000 lương, 250 khí giới, 60% sĩ khí mới có thể Phất Cờ Khởi Nghĩa!',
      };
    }

    let result = { success: false, message: '' };
    set((curr) => {
      // Mở khóa toàn bộ danh tướng gia nhập đợt Khởi nghĩa 1418
      const updatedGenerals = curr.generals.map(g => {
        if (!g.joinYear || g.joinYear <= 1418) {
          return { ...g, unlocked: true };
        }
        return g;
      });

      notify.success('🚩 BÌNH ĐỊNH VƯƠNG LÊ LỢI PHẤT CỜ KHỞI NGHĨA LAM SƠN! Toàn quân sĩ khí ngút trời, thề đánh đuổi giặc Minh giành lại non sông đất nước!');

      const notice = {
        id: `uprising_${Date.now()}`,
        type: 'combat' as const,
        title: 'Phất Cờ Khởi Nghĩa Lam Sơn (Mậu Tuất 1418)',
        dateStr: `Ngày ${curr.day}/${curr.month}/${curr.year}`,
        description: 'Lê Lợi xưng Bình Định Vương, truyền Hịch Khởi Nghĩa khắp bốn phương! Các anh hùng hào kiệt Đinh Liệt, Lê Thạch, Lê Khôi, Nguyễn Xí... đồng loạt tụ nghĩa dưới ngọn cờ Lam Sơn. Toàn quân bước vào Thời Chiến toàn diện!',
        read: false,
        timestamp: Date.now(),
      };

      result = { success: true, message: 'Phất cờ khởi nghĩa thành công!' };

      return {
        hasUprising: true,
        isWarMode: true,
        generals: updatedGenerals,
        resources: {
          ...curr.resources,
          morale: 100,
        },
        militaryNotices: [notice, ...curr.militaryNotices],
      };
    });
    return result;
  },
});
