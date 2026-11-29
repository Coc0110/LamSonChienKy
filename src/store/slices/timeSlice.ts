import { CAMP_CAPACITY_BY_LEVEL } from '../../types';
import { getBasePopulationCap, getForgeSmithsNeeded } from '../../data/regionBuildings';
import type { StateCreator } from 'zustand';
import { START_DAY, START_MONTH, START_YEAR } from '../../data/mapData';
import type { MilitaryNotice, PendingRefugeeWave } from '../../types';
import { notify } from '../dialogStore';
import type { TimeSlice, GameStore } from './types';
import { roundRemainingDays } from '../../utils/formatters';
import { addTrainedTroopsToRoster } from '../../utils/armyCompositionUtils';

export const getDaysInMonth = (month: number, year: number): number => {
  return new Date(year, month, 0).getDate();
};

export const createTimeSlice: StateCreator<GameStore, [], [], TimeSlice> = (set, get) => ({
  day: START_DAY,
  month: START_MONTH,
  year: START_YEAR,
  canhHour: 4, // Bắt đầu lúc Giờ Thìn (07:00 - 09:00 sớm mai)
  timeMode: 'hour',
  previousActiveTimeMode: 'hour',
  isAutoPaused: false,
  isWarMode: false,
  isPaused: false,
  gameSpeed: 1,

  setTimeMode: (mode) => set(() => {
    if (mode === 'pause') {
      return {
        timeMode: 'pause',
        isPaused: true,
        isAutoPaused: false,
      };
    }
    return {
      timeMode: mode,
      previousActiveTimeMode: mode,
      isPaused: false,
      isWarMode: mode === 'hour',
      isAutoPaused: false,
    };
  }),

  enterAutoPause: () => set((state) => {
    if (state.timeMode === 'pause') return {};
    return {
      previousActiveTimeMode: state.timeMode,
      isAutoPaused: true,
      timeMode: 'pause',
      isPaused: true,
    };
  }),

  exitAutoPause: () => set((state) => {
    if (!state.isAutoPaused) return {};
    const restoreMode = state.previousActiveTimeMode || 'day';
    return {
      isAutoPaused: false,
      timeMode: restoreMode,
      isPaused: false,
      isWarMode: restoreMode === 'hour',
    };
  }),

  togglePause: () => set((state) => {
    if (state.timeMode === 'pause') {
      const restoreMode = state.previousActiveTimeMode || 'day';
      return {
        timeMode: restoreMode,
        isPaused: false,
        isWarMode: restoreMode === 'hour',
        isAutoPaused: false,
      };
    }
    return {
      previousActiveTimeMode: state.timeMode,
      timeMode: 'pause',
      isPaused: true,
      isAutoPaused: false,
    };
  }),

  setSpeed: (speed) => set((state) => {
    if (speed === 0) {
      return {
        timeMode: 'pause',
        isPaused: true,
        isAutoPaused: false,
      };
    }
    const mode = state.timeMode === 'pause' ? state.previousActiveTimeMode : state.timeMode;
    return {
      timeMode: mode,
      isPaused: false,
      isWarMode: mode === 'hour',
      gameSpeed: 1,
      isAutoPaused: false,
    };
  }),

  setWarMode: (active: boolean) => set((state) => {
    const nextMode = active ? 'hour' : 'day';
    return {
      timeMode: state.timeMode === 'pause' ? 'pause' : nextMode,
      previousActiveTimeMode: nextMode,
      isWarMode: active,
    };
  }),

  toggleWarMode: () => set((state) => {
    const nextActive = !state.isWarMode;
    const nextMode = nextActive ? 'hour' : 'day';
    return {
      timeMode: state.timeMode === 'pause' ? 'pause' : nextMode,
      previousActiveTimeMode: nextMode,
      isWarMode: nextActive,
    };
  }),

  tickCanh: () => {
    const state = get();
    if (state.isPaused) return;

    const nextCanh = (state.canhHour + 1) % 12;
    if (nextCanh === 0) {
      // Đủ 12 canh giờ -> bước sang ngày mới và kích hoạt toàn bộ logic thường nhật
      set({ canhHour: 0 });
      get().tick();
    } else {
      // Trong Chế độ Chiến Sự: Mỗi canh giờ (1/12 ngày) trôi qua
      // Tiến bước đồng bộ cho nâng cấp doanh trại, thi công và thao luyện
      const deltaDayFraction = 1 / 12;
      const isEvacuating = (state.evacuationDaysRemaining ?? 0) > 0;
      let trainedTroopsAdded = 0;
      let citiesChanged = false;
      let structuresChanged = false;

      let updatedCities = isEvacuating
        ? state.cities
        : state.cities.map(city => {
            if (!city.upgrading && !city.training) return city;
            citiesChanged = true;
            let c = { ...city };

            if (c.upgrading) {
              const nextDays = roundRemainingDays(c.upgrading.remainingDays - deltaDayFraction);
              if (nextDays <= 0) {
                const targetLevel = c.upgrading.targetLevel;
                const buildersReturned = c.upgrading.builders;
                const newCap = CAMP_CAPACITY_BY_LEVEL[targetLevel] || 1000;
                const pop = c.population ? { ...c.population, idleLaborers: c.population.idleLaborers + buildersReturned } : c.population;
                c = {
                  ...c,
                  level: targetLevel,
                  population: pop,
                  upgrading: null,
                };
                notify.success(`Công trình mở rộng doanh trại [${c.name}] lên Cấp ${targetLevel} (${newCap.toLocaleString()} người) đã hoàn tất!`);
              } else {
                c = {
                  ...c,
                  upgrading: {
                    ...c.upgrading,
                    remainingDays: nextDays,
                  },
                };
              }
            }

            if (c.training) {
              const nextDays = roundRemainingDays(c.training.remainingDays - deltaDayFraction);
              if (nextDays <= 0) {
                const { traineesCount, swappedCount = 0 } = c.training;
                trainedTroopsAdded += traineesCount;
                const pop = c.population
                  ? {
                      ...c.population,
                      ...addTrainedTroopsToRoster(c.population, traineesCount, c.training.targetRoster),
                      swappedCombatants: Math.max(0, (c.population.swappedCombatants || 0) - swappedCount),
                    }
                  : c.population;
                c = { ...c, troops: c.troops + traineesCount };
                c = {
                  ...c,
                  population: pop,
                  training: null,
                };
                notify.success(`Đợt thao luyện ${traineesCount} nghĩa binh tại [${c.name}] đã hoàn tất!`);
              } else {
                c = {
                  ...c,
                  training: {
                    ...c.training,
                    remainingDays: nextDays,
                  },
                };
              }
            }

            return c;
          });

      const updatedStructures = isEvacuating
        ? state.structures
        : state.structures.map(s => {
            if (s.status !== 'building') return s;
            structuresChanged = true;
            const nextDays = roundRemainingDays(s.buildDaysRemaining - deltaDayFraction);
            if (nextDays <= 0) {
              notify.success(`Công trình [${s.name}] đã hoàn tất thi công và đi vào hoạt động!`);
              return {
                ...s,
                status: 'active' as const,
                buildDaysRemaining: 0,
                builderWorkers: 0,
              };
            }
            return {
              ...s,
              buildDaysRemaining: nextDays,
            };
          });

      set({
        canhHour: nextCanh,
        ...(trainedTroopsAdded > 0
          ? {
              resources: {
                ...state.resources,
                troops: state.resources.troops + trainedTroopsAdded,
              },
            }
          : {}),
        cities: citiesChanged ? updatedCities : state.cities,
        structures: structuresChanged ? updatedStructures : state.structures,
      });
    }
  },

  setTimeDate: (targetDay: number, targetMonth: number, targetYear: number) => set((state) => {
    const targetVal = targetYear * 10000 + targetMonth * 100 + targetDay;
    const updatedGenerals = state.generals.map(g => {
      // Nếu tướng đã mở khóa từ trước, luôn giữ nguyên trạng thái mở khóa
      if (g.unlocked) return g;
      // Các danh tướng lập thề Lũng Nhai ban đầu luôn mở khóa
      if (!g.joinYear || g.joinYear < 1416 || (g.joinYear === 1416 && (g.joinMonth || 1) <= 2)) {
        return { ...g, unlocked: true };
      }
      const gJoinVal = g.joinYear * 10000 + (g.joinMonth || 1) * 100 + (g.joinDay || 1);
      return {
        ...g,
        unlocked: targetVal >= gJoinVal,
      };
    });

    return {
      day: targetDay,
      month: targetMonth,
      year: targetYear,
      generals: updatedGenerals,
    };
  }),

  tick: () => {
    set((state) => {
    if (state.isPaused) return state;

    let newDay = state.day + 1;
    let newMonth = state.month;
    let newYear = state.year;

    if (newDay > getDaysInMonth(newMonth, newYear)) {
      newDay = 1;
      newMonth++;
      if (newMonth > 12) {
        newMonth = 1;
        newYear++;
      }
    }

    const newNotices: MilitaryNotice[] = [];
    const isEvacuating = (state.evacuationDaysRemaining ?? 0) > 0;

    // 1. Cập nhật tiến độ thao luyện võ nghệ & nâng cấp doanh trại
    let citiesChanged = false;
    let trainedTroopsAdded = 0;

    let updatedCities = state.cities.map(city => {
      if (!city.population) return city;
      const pop = { ...city.population };
      let currentCity: typeof city = { ...city };

      // Khi đang sơ tán lên Chí Linh, đình trệ toàn bộ nâng cấp & thao luyện
      if (isEvacuating) {
        return currentCity;
      }

      // Cập nhật tiến trình nâng cấp căn cứ doanh trại
      if (currentCity.upgrading) {
        const nextDays = roundRemainingDays(currentCity.upgrading.remainingDays - 1);
        if (nextDays <= 0) {
          citiesChanged = true;
          const targetLevel = currentCity.upgrading.targetLevel;
          const buildersReturned = currentCity.upgrading.builders;
          const newCap = CAMP_CAPACITY_BY_LEVEL[targetLevel] || 1000;

          newNotices.push({
            id: `camp_upgrade_${Date.now()}_${city.id}`,
            type: 'build' as const,
            title: 'Mở Rộng Doanh Trại Hoàn Tất',
            dateStr: `Ngày ${newDay}/${newMonth}/${newYear}`,
            description: `Công trình nâng cấp doanh trại [${city.name}] lên Cấp ${targetLevel} đã hoàn tất! Sức chứa mở rộng lên ${newCap.toLocaleString()} người, ${buildersReturned} thợ thi công đã trở về trạng thái nhàn rỗi.`,
            read: false,
            timestamp: Date.now(),
          });

          pop.idleLaborers += buildersReturned;
          currentCity = {
            ...currentCity,
            level: targetLevel,
            upgrading: null,
          };
        } else {
          citiesChanged = true; // Đồng bộ trạng thái nâng cấp doanh trại
          currentCity = {
            ...currentCity,
            upgrading: {
              ...currentCity.upgrading,
              remainingDays: nextDays,
            },
          };
        }
      }

      if (currentCity.training) {
        citiesChanged = true;
        const training = currentCity.training;
        const newRemaining = roundRemainingDays(training.remainingDays - 1);
        if (newRemaining <= 0) {
          const { traineesCount, swappedCount = 0 } = training;
          trainedTroopsAdded += traineesCount;

          // Thao luyện hoàn tất: Tráng phu tốt nghiệp thành nghĩa binh mới (vũ khí gắn liền với người lính)
          return {
            ...currentCity,
            population: {
              ...pop,
              ...addTrainedTroopsToRoster(pop, traineesCount, training.targetRoster),
              swappedCombatants: Math.max(0, (pop.swappedCombatants || 0) - swappedCount),
            },
            troops: currentCity.troops + traineesCount,
            training: null,
          };
        } else {
          return {
            ...currentCity,
            population: pop,
            training: {
              ...training,
              remainingDays: newRemaining,
            },
          };
        }
      }
      return {
        ...currentCity,
        population: pop,
      };
    });

    // 2. Thời hạn lưu dân chờ trước cổng trại (sản xuất 3D được xử lý ở tickRegionConstruction)
    let suspicionGain = 0;
    // Đếm lùi thời hạn của các đoàn lưu dân đang chờ ngoài cổng
    let nextPendingRefugees = (state.pendingRefugees || [])
      .map(w => {
        if (w.departed) return w;
        const nextDays = (w.daysRemaining ?? 30) - 1;
        if (nextDays <= 0) {
          return { ...w, daysRemaining: 0, departed: true };
        }
        return { ...w, daysRemaining: nextDays };
      });
    // Nếu người chơi KHÔNG mở xem chi tiết lưu dân, dọn dẹp các đoàn đã rời đi
    if (!state.isRefugeeModalOpen) {
      nextPendingRefugees = nextPendingRefugees.filter(w => !w.departed && (w.daysRemaining ?? 0) > 0);
    }

    const updatedStructures = state.structures;

    // 3. Tính khẩu phần lương phân tầng thực tế theo từng nhóm nhân khẩu
    let fieldTroopsPop = 0;
    state.formations.forEach(f => {
      fieldTroopsPop += f.totalTroops || 0;
    });

    let garrisonAndTraineesPop = 0;
    let heavyLaborPop = 0;
    let farmersAndIdlePop = 0;
    let unfitPop = 0;

    updatedCities.forEach(city => {
      if (!city.population) return;
      garrisonAndTraineesPop +=
        (city.population.combatTroops || 0) +
        (city.population.swappedCombatants || 0) +
        (city.training?.traineesCount || 0);
      heavyLaborPop +=
        (city.population.forgeLaborers || 0) +
        (city.upgrading?.builders || 0);
      farmersAndIdlePop +=
        (city.population.farmLaborers || 0) +
        (city.population.idleLaborers || 0);
      unfitPop += city.population.unfitPopulation || 0;
    });
    updatedStructures.forEach(s => {
      if (s.status === 'building') {
        heavyLaborPop += s.builderWorkers || 0;
      }
    });

    // Tiêu hao lương thực theo ngày & Tích lương của các đạo quân (foraging)
    let foragedFoodDaily = 0;
    let formationsChanged = false;

    const triggerWarModeOnSuspicion = false;
    const updatedFormations = state.formations.map(f => {
      if (f.status === 'foraging' && f.totalTroops > 0) {
        const gain = Math.max(8, Math.round(f.totalTroops * 1.2));
        foragedFoodDaily += gain;
        formationsChanged = true;
        return {
          ...f,
          totalFoodCarried: f.totalFoodCarried + Math.round(gain * 0.5),
        };
      }
      return f;
    });

    // 3. DÂN TỊ NẠN & HÀO KIỆT TÌM ĐẾN QUY PHỤ
    // Lưu dân tụ hội trước cổng Nam Lam Sơn vào ngày 10 và 24 hàng tháng (tạm ngưng khi sơ tán)
    const isRefugeeDay = !isEvacuating && (newDay === 10 || newDay === 24);
    const lamSonBase = updatedCities.find(c => c.id === 'lam_son' && c.faction === 'lam_son');
    const lamSonLayout = lamSonBase ? state.regionLayouts?.[lamSonBase.id] : undefined;
    const hasSupervisedHouse = Boolean(
      lamSonLayout?.buildings.some(b => b.type === 'house' && b.status === 'active' && Boolean(b.supervisorGeneralId))
    );

    if (isRefugeeDay && lamSonBase && lamSonBase.population) {
      // Giữ tối đa 5 đoàn lưu dân chờ cùng lúc trước cổng trại để tránh dồn ứ vô hạn
      if (nextPendingRefugees.filter(w => !w.departed && (w.daysRemaining ?? 0) > 0).length < 10) {
        const unfitCount = Math.floor(Math.random() * 3) + 2; // 2 - 4 lão, ấu
        const baseIdle = Math.floor(Math.random() * 5) + 6; // 6 - 10 tráng phu
        const idleCount = hasSupervisedHouse ? Math.round(baseIdle * 1.25) : baseIdle;
        const totalCount = idleCount + unfitCount;
        const goldContribution = Math.random() < 0.4 ? Math.floor(Math.random() * 6) : 0; // 40% cơ hội mang 0 - 5 Vàng
        const foodCost = totalCount * 3;

        const origins = [
          { name: 'Triệu Hóa', story: 'Trốn chạy việc quan quân nhà Minh cưỡng bức bắt phu đi đào vàng đãi bạc ở khe núi sâu...' },
          { name: 'Nông Cống', story: 'Trốn thuế khóa hà khắc và việc giặc vơ vét toàn bộ thóc giống đầu mùa...' },
          { name: 'Quảng Hóa', story: 'Hào kiệt và trai tráng trong làng rủ nhau vượt sông Chu tìm về Lam Sơn quy tụ dưới cờ Bình Định Vương...' },
          { name: 'Nga Sơn', story: 'Gia đình bị giặc Minh đốt nhà vì không chịu nộp vải lụa, dắt díu nhau vượt núi tìm về nghĩa quân...' },
          { name: 'Cổ Lũng', story: 'Dân bản Mường cùng các tráng đinh nghe tiếng đức độ của Lê Lợi đã băng rừng tìm về nương náu...' },
          { name: 'Lương Giang', story: 'Thanh niên trai tráng căm thù giặc Minh tàn bạo, kết đoàn tìm đến căn cứ xin cầm gươm giáo giết giặc...' },
        ];
        const picked = origins[Math.floor(Math.random() * origins.length)];

        const newWave: PendingRefugeeWave = {
          id: `refugee_wave_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          cityId: lamSonBase.id,
          cityName: lamSonBase.name,
          dateStr: `Ngày ${newDay}/${newMonth}/${newYear}`,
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

        nextPendingRefugees = [newWave, ...nextPendingRefugees];
        notify.info(`👨‍👩‍👧‍👦 Có đoàn ${totalCount} lưu dân từ ${picked.name} đang chờ trước cổng Nam Lam Sơn!`);
        newNotices.push({
          id: `refugee_notice_${Date.now()}`,
          type: 'general' as const,
          title: 'Lưu Dân Quy Tụ Trước Cổng Trại',
          dateStr: `Ngày ${newDay}/${newMonth}/${newYear}`,
          description: `Đoàn ${totalCount} người từ ${picked.name} (${idleCount} tráng phu, ${unfitCount} lão ấu) đang chờ tiếp nhận trước cổng Nam Lam Sơn.`,
          read: false,
          timestamp: Date.now(),
        });
      }
    }

    // 3b. Tăng trưởng dân số tự nhiên mỗi 5 ngày dựa theo Nhà Dân 3D (khi đủ lương, sĩ khí ổn & không sơ tán)
    if (!isEvacuating && newDay % 5 === 0 && lamSonBase && lamSonBase.population && state.resources.food > 500 && state.resources.morale >= 60) {
      const popCap = getBasePopulationCap(lamSonLayout);
      const currentPop =
        (lamSonBase.population.combatTroops || 0) +
        (lamSonBase.population.idleLaborers || 0) +
        (lamSonBase.population.farmLaborers || 0) +
        (lamSonBase.population.forgeLaborers || 0) +
        (lamSonBase.population.swappedCombatants || 0) +
        (lamSonBase.population.unfitPopulation || 0) +
        (lamSonBase.training?.traineesCount || 0);
      const activeHouseLevels = (lamSonLayout?.buildings ?? [])
        .filter(b => b.type === 'house' && b.status === 'active')
        .reduce((sum, b) => sum + b.level, 0);
      const rawGrowth = activeHouseLevels * 2 * (hasSupervisedHouse ? 1.25 : 1);
      const growth = Math.min(Math.max(0, popCap - currentPop), Math.round(rawGrowth));
      if (growth > 0) {
        citiesChanged = true;
        updatedCities = updatedCities.map(c =>
          c.id === lamSonBase.id && c.population
            ? {
                ...c,
                population: {
                  ...c.population,
                  idleLaborers: c.population.idleLaborers + growth,
                },
              }
            : c
        );
      }
    }

    const foodConsumption = Math.max(
      5,
      fieldTroopsPop * 0.07 +
        garrisonAndTraineesPop * 0.05 +
        heavyLaborPop * 0.045 +
        farmersAndIdlePop * 0.032 +
        unfitPop * 0.018
    );
    let newFood = Math.max(0, Math.round(state.resources.food + foragedFoodDaily - foodConsumption));
    const newSwords = state.resources.swords;
    const newBows = state.resources.bows;
    const newSpears = state.resources.spears;
    const newWeapons = newSwords + newBows + newSpears;
    const newClothes = state.resources.clothes;
    let newGold = state.resources.gold;

    // Nguồn thu ngân khố:
    // 1. Dân chúng, tráng đinh nhàn rỗi khai thác mộc nhĩ, mật ong, sa khoáng Lam Sơn hàng ngày
    const lamSonBaseRevenue = updatedCities.find(c => c.id === 'lam_son' && c.faction === 'lam_son');
    if (lamSonBaseRevenue && lamSonBaseRevenue.population) {
      const dailyCraftGold = Math.max(1, Math.floor((lamSonBaseRevenue.population.idleLaborers || 0) * 0.015));
      newGold += dailyCraftGold;

      // 2. Thuế khóa định kỳ, lâm thổ sản & đóng góp từ hào tộc các lộ vào ngày mùng 1 hàng tháng
      if (newDay === 1) {
        const campTierGold = (lamSonBaseRevenue.level || 1) * 45;
        const craftMonthly = Math.floor((lamSonBaseRevenue.population.idleLaborers || 0) * 0.15);
        const gentryDonation = Math.floor(Math.random() * 25) + 20;
        const totalMonthlyRevenue = campTierGold + craftMonthly + gentryDonation;
        newGold += totalMonthlyRevenue;

        newNotices.push({
          id: `monthly_gold_${Date.now()}`,
          type: 'general' as const,
          title: 'Ngân Khố Đầu Tháng',
          dateStr: `Ngày 1/${newMonth}/${newYear}`,
          description: `Đầu tháng, căn cứ Lam Sơn thu thuế lâm thổ sản và hào kiệt quyên góp: +${totalMonthlyRevenue} Vàng nạp vào ngân khố.`,
          read: false,
          timestamp: Date.now(),
        });
      }
    }
    let newMorale = state.resources.morale;

    if (newFood <= 0) {
      newFood = 0;
      newMorale = Math.max(0, newMorale - 0.5);
    } else if (newFood > 4000) {
      newMorale = Math.min(100, newMorale + 0.05);
    }

    // 4. Mức nghi ngờ: Tính từ tiếng búa lò rèn 3D + Thao luyện quân + Quy mô quân đội sẵn sàng
    // 4.0. Tiếng đe búa từ các Lò Rèn 3D đang đúc binh khí (ẩn trong rừng núi nên hệ số thấp 0.6)
    (lamSonLayout?.buildings ?? []).forEach(b => {
      if (b.type === 'forge' && b.status === 'active' && b.activeForgeOrder) {
        suspicionGain += getForgeSmithsNeeded(b.level) * 0.05 * 0.6;
      }
    });

    // 4.1. Thao luyện tân binh: Tiếng hò reo, múa giáo, bắn cung tập kích khiến giặc chú ý
    updatedCities.forEach(c => {
      if (c.training) {
        const trainees = c.training.traineesCount || 0;
        const general = state.generals.find(g => g.id === c.training?.generalId);
        const commandSkill = general ? (general.stats.command || 70) : 70;
        const disciplineFactor = Math.max(0.5, 1.3 - (commandSkill / 130));
        suspicionGain += trainees * 0.013 * disciplineFactor;
      }
    });

    // 4.2. Quy mô quân đội đã thao luyện sẵn sàng chiến đấu
    let totalCombatTroops = 0;
    updatedCities.forEach(c => {
      totalCombatTroops += c.population?.combatTroops || 0;
    });
    state.formations.forEach(f => {
      totalCombatTroops += f.totalTroops || 0;
    });

    // Nếu quân số thao luyện vượt mốc 120 tên, mỗi ngày tăng nhẹ độ chú ý của giặc Minh
    if (totalCombatTroops > 60) {
      suspicionGain += (totalCombatTroops - 60) * 0.0015;
    }

    const rateMult = state.suspicionRateMultiplier ?? 1;
    const nextSuspicionRateMultiplier =
      newDay === 1 || newDay === 16
        ? Math.max(1, Number((rateMult - 0.05).toFixed(2)))
        : rateMult;
    const nextBribeCount =
      newDay === 1 && (newMonth === 1 || newMonth === 4 || newMonth === 7 || newMonth === 10)
        ? Math.max(0, (state.bribeCount || 0) - 1)
        : (state.bribeCount || 0);
    let nextSuspicion = Math.min(100, Math.max(0, state.suspicion + suspicionGain * rateMult - 0.06));
    let nextPendingMingRaid = state.pendingMingRaid;

    if (nextSuspicion >= 100) {
      // Độ nghi ngờ đạt 100%: Giặc Minh xuất thành tiến đánh căn cứ Lam Sơn trên bản đồ chiến dịch
      nextSuspicion = 35; // Sau khi phát binh càn quét, mức nghi ngờ tạm hạ về 35%

      const baseCity =
        updatedCities.find(c => c.id === 'lam_son' && c.faction === 'lam_son') ||
        updatedCities.find(c => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp'));

      const mingSources = updatedCities.filter(c => c.faction === 'ming' && c.troops >= 5);
      const preferredTayDo = mingSources.find(c => c.id === 'tay_do');
      const sourceCity =
        preferredTayDo ||
        (baseCity
          ? [...mingSources].sort(
              (a, b) => Math.hypot(a.x - baseCity.x, a.y - baseCity.y) - Math.hypot(b.x - baseCity.x, b.y - baseCity.y)
            )[0]
          : mingSources[0]);

      if (baseCity && sourceCity) {
        const enemyRaiders = Math.min(
          sourceCity.troops,
          Math.max(80, Math.round(Math.max(70, totalCombatTroops) * 1.15))
        );
        nextPendingMingRaid = {
          cityId: baseCity.id,
          cityName: baseCity.name,
          sourceName: sourceCity.name,
          enemyTroops: enemyRaiders,
        };
        newNotices.push({
          id: `ming_expedition_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          type: 'combat',
          title: 'Giặc Minh Xuất Binh Dẹp Loạn!',
          dateStr: `Ngày ${newDay}/${newMonth}/${newYear}`,
          description: `Độ nghi ngờ đạt 100%! ${enemyRaiders.toLocaleString()} quân Minh từ [${sourceCity.name}] đang kéo tới [${baseCity.name}]. Hãy chọn Nghênh Chiến, Cố Thủ hoặc Sơ Tán!`,
          read: false,
          timestamp: Date.now(),
        });
      }
    } else if (nextSuspicion >= 85 && Math.random() < 0.06) {
      notify.warning('CẢNH BÁO QUÂN CƠ: Mật thám Tây Đô phát giác khói lửa lò rèn Lam Sơn! Nghi ngờ dâng cao, mau lo vàng đút lót trước khi giặc kéo quân càn quét!');
    }

    // 5. Giai đoạn tiền khởi nghĩa (1416-1418): Cố định 18 tướng Hội Thề Lũng Nhai
    const updatedGenerals = state.generals;
    const newNotice = state.recruitmentNotice;
    let shouldPause = false;
    const bonusTroops = 0;
    const bonusElephants = 0;

    // 6. Kiểm tra Thắng / Bại (Victory & Defeat Conditions)
    let nextGameStatus = state.gameStatus;
    let nextDefeatReason = state.defeatReason;
    const nextZeroFoodDays = newFood <= 0 ? (state.zeroFoodDays ?? 0) + 1 : 0;
    const nextLowMoraleDays = newMorale < 15 ? (state.lowMoraleDays ?? 0) + 1 : 0;
    const desertionLoss = newMorale < 35 && state.resources.troops > 10 ? Math.min(3, state.resources.troops - 10) : 0;
    if (nextPendingMingRaid) shouldPause = true;
    const hasLamSonBase = updatedCities.some(c => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp'));

    if (nextGameStatus === 'playing') {
      if (nextZeroFoodDays >= 7) {
        nextGameStatus = 'defeat';
        nextDefeatReason = 'Kho lương cạn kiệt suốt 7 ngày liên tiếp, nghĩa quân đói kém tan rã.';
        shouldPause = true;
        notify.error(`💀 KHỞI NGHĨA THẤT BẠI: ${nextDefeatReason}`);
      } else if (nextLowMoraleDays >= 7) {
        nextGameStatus = 'defeat';
        nextDefeatReason = 'Sĩ khí suy sụp dưới 15% quá 7 ngày, binh biến nổ ra khiến đại nghiệp tan vỡ.';
        shouldPause = true;
        notify.error(`💀 KHỞI NGHĨA THẤT BẠI: ${nextDefeatReason}`);
      } else if (newYear >= 1419) {
        nextGameStatus = 'defeat';
        nextDefeatReason = 'Đã qua năm 1418 nhưng chưa kịp Phất Cờ Khởi Nghĩa, nhà Minh hoàn tất bình định toàn phủ Thanh Hóa.';
        shouldPause = true;
        notify.error(`💀 KHỞI NGHĨA THẤT BẠI: ${nextDefeatReason}`);
      } else if (!hasLamSonBase || (newMorale <= 0 && state.resources.troops <= 0 && newFood <= 0)) {
        nextGameStatus = 'defeat';
        shouldPause = true;
        notify.error('💀 KHỞI NGHĨA THẤT BẠI: Toàn bộ căn cứ nghĩa quân thất thủ, khí số dở dang...');
      }
    }

    return {
      day: newDay,
      month: newMonth,
      year: newYear,
      isPaused: shouldPause ? true : state.isPaused,
      ...(triggerWarModeOnSuspicion && state.timeMode === 'day'
        ? { timeMode: 'hour' as const, previousActiveTimeMode: 'hour' as const, isWarMode: true }
        : {}),
      resources: {
        ...state.resources,
        food: newFood,
        swords: newSwords,
        bows: newBows,
        spears: newSpears,
        weapons: newWeapons,
        clothes: newClothes,
        gold: newGold,
        morale: newMorale,
        troops: Math.max(0, state.resources.troops + trainedTroopsAdded + bonusTroops - desertionLoss),
        elephants: state.resources.elephants + bonusElephants,
      },
      cities: citiesChanged ? updatedCities : state.cities,
      structures: state.structures,
      formations: formationsChanged ? updatedFormations : state.formations,
      generals: updatedGenerals,
      pendingRefugees: nextPendingRefugees,
      recruitmentNotice: newNotice,
      militaryNotices: newNotices.length > 0
        ? [...newNotices, ...state.militaryNotices].slice(0, 100)
        : state.militaryNotices,
      suspicion: nextSuspicion,
      suspicionRateMultiplier: nextSuspicionRateMultiplier,
      bribeCount: nextBribeCount,
      pendingMingRaid: nextPendingMingRaid,
      zeroFoodDays: nextZeroFoodDays,
      lowMoraleDays: nextLowMoraleDays,
      defeatReason: nextDefeatReason,
      marketUsedThisMonth: newMonth !== state.month ? {} : state.marketUsedThisMonth,
      gameStatus: nextGameStatus,
    };
  });


    get().tickRegionConstruction();
    get().tickBaseAutomationAndBushes(get().day);

    const afterState = get();
    if (
      afterState.gameStatus === 'playing' &&
      afterState.day === 1 &&
      (afterState.month === 2 || afterState.month === 5 || afterState.month === 8 || afterState.month === 11)
    ) {
      afterState.createAutoCheckpoint(`Đầu Quý (${afterState.day}/${afterState.month}/${afterState.year})`);
    }
  },
});
