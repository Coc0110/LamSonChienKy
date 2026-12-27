import { CAMP_CAPACITY_BY_LEVEL } from '../../types';
import { getBasePopulationCap, getForgeSmithsNeeded } from '../../data/regionBuildings';
import type { StateCreator } from 'zustand';
import { INITIAL_CITIES, START_DAY, START_MONTH, START_YEAR } from '../../data/mapData';
import type { MilitaryNotice, PendingRefugeeWave } from '../../types';
import { notify } from '../dialogStore';
import type { TimeSlice, GameStore } from './types';
import { roundRemainingDays } from '../../utils/formatters';
import {
  addTrainedTroopsToRoster,
  deductFromTrainedRoster,
  getCityTrainedRoster,
  mergeTrainedRoster,
} from '../../utils/armyCompositionUtils';
import { getFormationMapPos } from '../../utils/marchPathUtils';
import { getGridTerrainAt } from '../../data/terrainGrid';
import { mapDistPct } from '../../utils/mapGeo';
import {
  applyDistanceWeightedSuspicion,
  findTriggeredRaidGarrison,
  resetTriggeredGarrisonSuspicion,
} from '../../utils/suspicionUtils';
import { CAMPAIGN_STORY_EVENTS, findCampaignStoryEventById } from '../../data/campaignEvents';
import { useUIStore } from '../uiStore';

export const getDaysInMonth = (month: number, year: number): number => {
  return new Date(year, month, 0).getDate();
};

export const createTimeSlice: StateCreator<GameStore, [], [], TimeSlice> = (set, get) => {
  const advanceDay = (subdayFraction: number) => {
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
        const nextDays = roundRemainingDays(currentCity.upgrading.remainingDays - subdayFraction);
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
        const newRemaining = roundRemainingDays(training.remainingDays - subdayFraction);
        if (newRemaining <= 0) {
          const { traineesCount, swappedCount = 0, swappedRoster, takenFromFarm = 0, takenFromForge = 0 } = training;
          trainedTroopsAdded += traineesCount;

          // Trả lại nghĩa binh thế chỗ về hàng ngũ + ghi nhận tân binh mới tốt nghiệp
          const graduated = addTrainedTroopsToRoster(pop, traineesCount, training.targetRoster);
          const unswappedRoster =
            swappedCount > 0 && swappedRoster
              ? mergeTrainedRoster(graduated.trainedRoster, swappedRoster, 1)
              : graduated.trainedRoster;
          return {
            ...currentCity,
            population: {
              ...pop,
              combatTroops: graduated.combatTroops + swappedCount,
              trainedRoster: unswappedRoster,
              farmLaborers: Math.max(0, (pop.farmLaborers || 0) - takenFromFarm),
              forgeLaborers: Math.max(0, (pop.forgeLaborers || 0) - takenFromForge),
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

    // 3. Tính khẩu phần lương phân tầng thực tế & tiêu hao lương dã ngoại (chỉ tính phe Lam Sơn)
    let fieldTroopsPop = 0;
    let formationsChanged = false;
    const isAtLamSonBase = (f: (typeof state.formations)[number], citiesList: typeof updatedCities) =>
      f.status === 'idle' ||
      (f.mapPosition
        ? citiesList.some(c => c.faction === 'lam_son' && mapDistPct(c.x, c.y, f.mapPosition!.x, f.mapPosition!.y) <= 2.0)
        : true);

    let updatedFormations = state.formations.map(f => {
      if ((f.faction ?? 'lam_son') !== 'lam_son' || f.totalTroops <= 0) return f;
      const atBase = isAtLamSonBase(f, updatedCities);
      if (f.status === 'marching' || f.status === 'retreating') {
        return f;
      }
      if (atBase) {
        fieldTroopsPop += f.totalTroops || 0;
        return f;
      }

      // Đạo quân đóng trại ngoài dã ngoại ăn từ lương mang theo (hoặc tự kiếm ăn khi Tích Lương)
      let nextCarried = Math.max(0, Number(((f.totalFoodCarried ?? 0) - f.totalTroops * 0.12 * subdayFraction).toFixed(2)));
      if (f.status === 'foraging') {
        const pos = getFormationMapPos(f, updatedCities);
        const terrain = getGridTerrainAt(pos.x, pos.y);
        if (terrain === 'forest' || terrain === 'plains') {
          const gain = Math.min(40, Math.max(4, Math.round(f.totalTroops * 0.25)));
          nextCarried = Number((nextCarried + gain).toFixed(2));
        }
      }
      if (nextCarried !== (f.totalFoodCarried ?? 0)) {
        formationsChanged = true;
        return { ...f, totalFoodCarried: nextCarried };
      }
      return f;
    });

    // Quân đồn trú thành Minh tự bổ sung định kỳ hàng tháng (nếu thành không bị bao vây)
    if (newDay === 1) {
      updatedCities = updatedCities.map(c => {
        if (c.faction !== 'ming' || c.troops <= 0) return c;
        const besieged = updatedFormations.some(f => f.engagedTargetCityId === c.id && f.totalTroops > 0);
        if (besieged) return c;
        const cap = INITIAL_CITIES.find(ic => ic.id === c.id)?.troops ?? 1500;
        if (c.troops >= cap) return c;
        const reinforce = Math.min(cap - c.troops, Math.max(15, Math.round((cap - c.troops) * 0.05)));
        if (reinforce > 0) {
          citiesChanged = true;
          return { ...c, troops: c.troops + reinforce };
        }
        return c;
      });
    }

    let garrisonAndTraineesPop = 0;
    let heavyLaborPop = 0;
    let farmersAndIdlePop = 0;
    let unfitPop = 0;

    updatedCities.forEach(city => {
      if (city.faction !== 'lam_son' || !city.population) return;
      garrisonAndTraineesPop +=
        (city.population.combatTroops || 0) +
        (city.population.swappedCombatants || 0) +
        (city.training?.traineesCount || 0);
      heavyLaborPop +=
        Math.max(0, (city.population.forgeLaborers || 0) - (city.training?.takenFromForge || 0)) +
        (city.upgrading?.builders || 0);
      farmersAndIdlePop +=
        Math.max(0, (city.population.farmLaborers || 0) - (city.training?.takenFromFarm || 0)) +
        (city.population.idleLaborers || 0);
      unfitPop += city.population.unfitPopulation || 0;
    });
    updatedStructures.forEach(s => {
      if (s.status === 'building') {
        heavyLaborPop += s.builderWorkers || 0;
      }
    });

    const triggerWarModeOnSuspicion = false;

    // 3. DÂN TỊ NẠN & HÀO KIỆT TÌM ĐẾN QUY PHỤ
    // Lưu dân tụ hội trước cổng Nam Lam Sơn vào ngày 10 và 24 hàng tháng (tạm ngưng khi sơ tán)
    const isRefugeeDay = !isEvacuating && (newDay === 10 || newDay === 24);
    const lamSonBase = updatedCities.find(c => c.id === 'lam_son' && c.faction === 'lam_son');
    const lamSonLayout = lamSonBase ? state.regionLayouts?.[lamSonBase.id] : undefined;
    const hasBaseGate = !lamSonLayout || lamSonLayout.buildings.some(b => b.type === 'gate' && b.status !== 'destroyed');

    if (isRefugeeDay && lamSonBase && lamSonBase.population && hasBaseGate) {
      // Giữ tối đa 5 đoàn lưu dân chờ cùng lúc trước cổng trại để tránh dồn ứ vô hạn
      if (nextPendingRefugees.filter(w => !w.departed && (w.daysRemaining ?? 0) > 0).length < 5) {
        const unfitCount = Math.floor(Math.random() * 3) + 2; // 2 - 4 lão, ấu
        const idleCount = Math.floor(Math.random() * 5) + 6; // 6 - 10 tráng phu
        const totalCount = idleCount + unfitCount;
        const goldContribution = Math.random() < 0.4 ? Math.floor(Math.random() * 6) : 0; // 40% cơ hội mang 0 - 5 Vàng
        const foodCost = totalCount * 3;

        const origins = [
          { name: 'Triệu Hóa', story: 'Trốn chạy việc quan quân nhà Minh cưỡng bức bắt phu đi đào vàng đãi bạc ở khe núi sâu...' },
          { name: 'Nông Cống', story: 'Trốn thuế khóa hà khắc và việc giặc vơ vét toàn bộ thóc giống đầu mùa...' },
          { name: 'Quảng Hóa', story: 'Hào kiệt và trai tráng trong làng rủ nhau vượt sông Chu tìm về Lam Sơn quy tụ dưới trướng Hào trưởng Lê Lợi...' },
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
      const baseFormTroops = state.formations
        .filter(f => f.faction !== 'ming' && f.cityId === lamSonBase.id)
        .reduce((sum, f) => sum + (f.totalTroops || 0), 0);
      const currentPop =
        (lamSonBase.population.combatTroops || 0) +
        (lamSonBase.population.idleLaborers || 0) +
        (lamSonBase.population.farmLaborers || 0) +
        (lamSonBase.population.forgeLaborers || 0) +
        (lamSonBase.population.unfitPopulation || 0) +
        (lamSonBase.training?.traineesCount || 0) +
        (lamSonBase.upgrading?.builders || 0) +
        baseFormTroops;
      const activeHouseLevels = (lamSonLayout?.buildings ?? [])
        .filter(b => b.type === 'house' && b.status === 'active')
        .reduce((sum, b) => sum + b.level, 0);
      const rawGrowth = activeHouseLevels * 2;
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
    let newFood = Math.max(0, Math.round(state.resources.food - foodConsumption));
    // Tự động tiếp lương dự trữ cho các đạo quân đang đóng tại căn cứ (giữ tối thiểu 100 lương ở kho chính)
    if (newFood > 100) {
      updatedFormations = updatedFormations.map(f => {
        if ((f.faction ?? 'lam_son') !== 'lam_son' || f.totalTroops <= 0) return f;
        if (f.status === 'marching' || f.status === 'retreating') return f;
        if (!isAtLamSonBase(f, updatedCities)) return f;
        const cap = Math.max(0, f.totalTroops * 10 + (f.roster?.supply_cart || 0) * 150);
        if ((f.totalFoodCarried ?? 0) >= cap) return f;
        const take = Math.min(cap - (f.totalFoodCarried ?? 0), Math.max(0, newFood - 100));
        if (take <= 0) return f;
        newFood -= take;
        formationsChanged = true;
        return { ...f, totalFoodCarried: (f.totalFoodCarried ?? 0) + take };
      });
    }
    const newSwords = state.resources.swords;
    const newBows = state.resources.bows;
    const newSpears = state.resources.spears;
    const newWeapons = newSwords + newBows + newSpears;
    let newClothes = state.resources.clothes;
    let newGold = state.resources.gold;

    // Nguồn thu ngân khố:
    // 1. Dân chúng, tráng đinh nhàn rỗi khai thác mộc nhĩ, mật ong, sa khoáng Lam Sơn hàng ngày
    const lamSonBaseRevenue = updatedCities.find(c => c.id === 'lam_son' && c.faction === 'lam_son');
    const mainHallLevel = lamSonLayout?.buildings.find(b => b.type === 'main_hall' && b.status === 'active')?.level || 0;
    if (lamSonBaseRevenue && lamSonBaseRevenue.population) {
      const dailyCraftGold = Math.max(1, Math.floor((lamSonBaseRevenue.population.idleLaborers || 0) * 0.015));
      newGold += dailyCraftGold;

      // 2. Thuế khóa định kỳ, lâm thổ sản & đóng góp từ hào tộc các lộ vào ngày mùng 1 hàng tháng
      if (newDay === 1) {
        const effectiveTier = Math.max(lamSonBaseRevenue.level || 1, mainHallLevel || 1);
        const campTierGold = effectiveTier * 45;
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

    // Tiêu hao quân trang giữ ấm vào mùa đông (Tháng 11, 12, 1)
    if (newMonth === 11 || newMonth === 12 || newMonth === 1) {
      const clothesNeeded = Math.max(1, Math.round(Math.max(1, state.resources.troops) * 0.03));
      if (newClothes >= clothesNeeded) {
        newClothes -= clothesNeeded;
        newMorale = Math.min(100, newMorale + 0.15);
      } else {
        newClothes = 0;
        newMorale = Math.max(0, newMorale - 0.5);
        if (newDay === 1 || newDay === 15) {
          notify.warning('Mùa đông giá rét mà quân trang cạn kiệt! Nghĩa quân chịu rét, sĩ khí sụt giảm.');
        }
      }
    }

    // 4. Mức nghi ngờ: Tính từ tiếng búa lò rèn 3D + Thao luyện quân + Quy mô quân đội sẵn sàng
    // 4.0. Tiếng đe búa từ các Lò Rèn 3D đang đúc binh khí (tướng đốc công giảm 25% tiếng động)
    (lamSonLayout?.buildings ?? []).forEach(b => {
      if (b.type === 'forge' && b.status === 'active' && b.activeForgeOrder) {
        const supDisc = b.supervisorGeneralId ? 0.75 : 1.0;
        suspicionGain += getForgeSmithsNeeded(b.level) * 0.05 * 0.6 * supDisc;
      }
    });

    // 4.1. Thao luyện tân binh: Tiếng hò reo, múa giáo, bắn cung tập kích khiến giặc chú ý
    updatedCities.forEach(c => {
      if (c.faction === 'lam_son' && c.training) {
        const trainees = c.training.traineesCount || 0;
        const general = state.generals.find(g => g.id === c.training?.generalId);
        const commandSkill = general ? (general.stats.command || 70) : 70;
        const disciplineFactor = Math.max(0.5, 1.3 - (commandSkill / 130));
        suspicionGain += trainees * 0.013 * disciplineFactor;
      }
    });

    // 4.2. Quy mô quân đội đã thao luyện sẵn sàng chiến đấu (chỉ tính phe Lam Sơn)
    let totalCombatTroops = 0;
    updatedCities.forEach(c => {
      if (c.faction === 'lam_son') {
        totalCombatTroops += c.population?.combatTroops || 0;
      }
    });
    state.formations.forEach(f => {
      if (f.faction !== 'ming') {
        totalCombatTroops += f.totalTroops || 0;
      }
    });

    // Nếu quân số thao luyện vượt mốc 60 tên, mỗi ngày tăng nhẹ độ chú ý của giặc Minh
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

    const suspUpdate = applyDistanceWeightedSuspicion(
      state.garrisonSuspicion,
      updatedCities,
      suspicionGain * rateMult,
      0.06,
      state.suspicion
    );
    let nextGarrisonSuspicion = suspUpdate.map;
    let nextSuspicion = suspUpdate.maxSuspicion;
    let nextPendingMingRaid = state.pendingMingRaid;

    const triggeredGarrison =
      nextSuspicion >= 100
        ? findTriggeredRaidGarrison(nextGarrisonSuspicion, updatedCities)
        : null;

    if (triggeredGarrison) {
      // Thành/đồn Minh nào đạt 100% nghi ngờ trước sẽ trực tiếp phát binh càn quét Lam Sơn!
      const resetRes = resetTriggeredGarrisonSuspicion(
        nextGarrisonSuspicion,
        updatedCities,
        triggeredGarrison.id,
        35
      );
      nextGarrisonSuspicion = resetRes.map;
      nextSuspicion = resetRes.maxSuspicion;

      const baseCity =
        updatedCities.find(c => c.id === 'lam_son' && c.faction === 'lam_son') ||
        updatedCities.find(c => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp'));

      if (baseCity) {
        // Quy mô quân Minh xuất trận phụ thuộc tòa thành phát binh (cao nhất là Thành Tây Đô 1.400 quân)
        const citadelExpeditionBase: Record<string, number> = {
          tay_do: 1400,
          da_cang: 1150,
          kinh_long: 1050,
          nga_lac: 1000,
          quan_du: 950,
        };
        const baseExpedition = citadelExpeditionBase[triggeredGarrison.id] ?? 1000;
        const scaledForce = Math.max(
          Math.round(baseExpedition * 0.72),
          Math.min(
            baseExpedition,
            Math.round(totalCombatTroops * 1.45 + (state.campaignStats?.raidsRepelled ?? 0) * 120)
          )
        );
        const enemyRaiders = Math.min(triggeredGarrison.troops, 1400, Math.max(300, scaledForce));
        nextPendingMingRaid = {
          cityId: baseCity.id,
          cityName: baseCity.name,
          sourceName: triggeredGarrison.name,
          sourceCityId: triggeredGarrison.id,
          enemyTroops: enemyRaiders,
        };
        newNotices.push({
          id: `ming_expedition_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
          type: 'combat',
          title: `${triggeredGarrison.name} Xuất Binh Dẹp Loạn!`,
          dateStr: `Ngày ${newDay}/${newMonth}/${newYear}`,
          description: `Độ nghi ngờ tại [${triggeredGarrison.name}] đã đạt 100%! ${enemyRaiders.toLocaleString()} quân Minh đang tập kết kéo tới [${baseCity.name}]. Hãy chọn Nghênh Chiến, Cố Thủ hoặc Rút Lui Chí Linh trên Sa bàn chiến sự!`,
          read: false,
          timestamp: Date.now(),
        });
      }
    } else if (nextSuspicion >= 85 && Math.random() < 0.06) {
      const hottest = updatedCities
        .filter((c) => c.faction === 'ming' && c.troops > 0)
        .sort((a, b) => (nextGarrisonSuspicion[b.id] ?? 0) - (nextGarrisonSuspicion[a.id] ?? 0))[0];
      notify.warning(
        `CẢNH BÁO QUÂN CƠ: Mật thám từ ${hottest?.name ?? 'Tây Đô'} (${Math.round(nextSuspicion)}%) phát giác khói lửa lò rèn Lam Sơn! Hãy bấm chỉ số Nghi Ngờ để đút lót hoặc thu gọn rèn đúc!`
      );
    }

    // 5. Chiêu mộ hào kiệt & tưởng nhớ danh tướng hy sinh theo dòng lịch sử sau khi đã Phất Cờ Khởi Nghĩa
    const hasStartedUprising = Boolean(state.hasUprising || state.uprisingResult !== null);
    let generalsChanged = false;
    const newlyJoinedGenerals: string[] = [];
    const fallenGeneralIds: string[] = [];
    const fallenGeneralNames: string[] = [];
    const updatedGenerals = hasStartedUprising
      ? state.generals.map(g => {
          if (g.isDeceased) return g;
          if (
            g.unlocked &&
            g.deathYear &&
            (newYear > g.deathYear || (newYear === g.deathYear && newMonth >= 5))
          ) {
            generalsChanged = true;
            fallenGeneralIds.push(g.id);
            fallenGeneralNames.push(`${g.name} (${g.title})`);
            return { ...g, unlocked: false, isDeceased: true };
          }
          if (g.unlocked) return g;
          const jYear = g.joinYear || 1416;
          const jMonth = g.joinMonth || 1;
          const jDay = g.joinDay || 1;
          const arrived =
            newYear > jYear ||
            (newYear === jYear && (newMonth > jMonth || (newMonth === jMonth && newDay >= jDay)));
          if (arrived) {
            generalsChanged = true;
            newlyJoinedGenerals.push(`${g.name} (${g.title})`);
            return { ...g, unlocked: true };
          }
          return g;
        })
      : state.generals;
    if (fallenGeneralIds.length > 0) {
      const deadSet = new Set(fallenGeneralIds);
      formationsChanged = true;
      updatedFormations = updatedFormations.map(f => {
        const nextAssigned = f.assignedGeneralIds.filter(id => !deadSet.has(id));
        const nextCmd = f.commanderGeneralId && deadSet.has(f.commanderGeneralId)
          ? (nextAssigned[0] || null)
          : f.commanderGeneralId;
        if (nextAssigned.length === f.assignedGeneralIds.length && nextCmd === f.commanderGeneralId) return f;
        return { ...f, assignedGeneralIds: nextAssigned, commanderGeneralId: nextCmd };
      });
      notify.warning(`🕯️ Tướng lĩnh vị quốc vong thân (${newYear}): ${fallenGeneralNames.join(', ')}. Anh linh còn mãi cùng non sông!`);
      newNotices.push({
        id: `general_fallen_${Date.now()}`,
        type: 'general',
        title: 'Danh Tướng Vị Quốc Vong Thân',
        dateStr: `Ngày ${newDay}/${newMonth}/${newYear}`,
        description: `${fallenGeneralNames.join(', ')} đã oanh liệt hy sinh vì đại nghĩa Lam Sơn.`,
        read: false,
        timestamp: Date.now(),
      });
    }
    if (newlyJoinedGenerals.length > 0) {
      notify.success(`Danh tướng quy tụ Lam Sơn: ${newlyJoinedGenerals.join(', ')}!`);
      newNotices.push({
        id: `general_join_${Date.now()}`,
        type: 'general',
        title: 'Hào Kiệt Quy Phụ',
        dateStr: `Ngày ${newDay}/${newMonth}/${newYear}`,
        description: `${newlyJoinedGenerals.join(', ')} đã tìm về dưới trướng Chúa công Lê Lợi.`,
        read: false,
        timestamp: Date.now(),
      });
    }
    const newNotice = state.recruitmentNotice;
    let shouldPause = false;

    // 6. Kiểm tra Thắng / Bại (Victory & Defeat Conditions)
    let nextGameStatus = state.gameStatus;
    let nextDefeatReason = state.defeatReason;
    const nextZeroFoodDays = newFood <= 0 ? (state.zeroFoodDays ?? 0) + 1 : 0;
    const nextLowMoraleDays = newMorale < 15 ? (state.lowMoraleDays ?? 0) + 1 : 0;
    const desertionLoss = newMorale < 35 && state.resources.troops > 10 ? Math.min(3, state.resources.troops - 10) : 0;
    if (desertionLoss > 0 && lamSonBase && lamSonBase.population && lamSonBase.population.combatTroops > 0) {
      const actualDeserted = Math.min(desertionLoss, lamSonBase.population.combatTroops);
      if (actualDeserted > 0) {
        citiesChanged = true;
        updatedCities = updatedCities.map(c => {
          if (c.id !== lamSonBase.id || !c.population) return c;
          return {
            ...c,
            troops: Math.max(0, c.troops - actualDeserted),
            population: {
              ...c.population,
              combatTroops: Math.max(0, c.population.combatTroops - actualDeserted),
              trainedRoster: deductFromTrainedRoster(getCityTrainedRoster(c.population), actualDeserted),
            },
          };
        });
      }
    }
    const reserveCombatTotal = updatedCities
      .filter(c => c.faction === 'lam_son' && c.population)
      .reduce((sum, c) => sum + (c.population!.combatTroops || 0) + (c.training?.swappedCount ?? 0), 0);
    const fieldFormationTotal = updatedFormations
      .filter(f => (f.faction ?? 'lam_son') === 'lam_son')
      .reduce((sum, f) => sum + (f.totalTroops || 0), 0);
    const nextResourcesTroops = Math.max(0, reserveCombatTotal + fieldFormationTotal);
    const nextEliteTroops = Math.min(nextResourcesTroops, state.resources.eliteTroops ?? 0);

    if (nextPendingMingRaid) shouldPause = true;
    const hasLamSonBase = updatedCities.some(c => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp'));

    let nextActiveStoryEventId = state.activeStoryEventId ?? null;
    if (
      nextGameStatus === 'playing' &&
      !nextPendingMingRaid &&
      !nextActiveStoryEventId &&
      !isEvacuating &&
      hasLamSonBase
    ) {
      const dateVal = newYear * 10000 + newMonth * 100 + newDay;
      const triggered = state.triggeredStoryEventIds ?? [];
      const dueEvent = CAMPAIGN_STORY_EVENTS.find((evt) => {
        if (triggered.includes(evt.id)) return false;
        const triggerVal = evt.triggerYear * 10000 + evt.triggerMonth * 100 + evt.triggerDay;
        return dateVal >= triggerVal && dateVal <= triggerVal + 14;
      });
      if (dueEvent) {
        nextActiveStoryEventId = dueEvent.id;
        shouldPause = true;
      }
    }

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
      } else if (newYear >= 1419 && !hasStartedUprising) {
        nextGameStatus = 'defeat';
        nextDefeatReason = 'Đã qua năm 1418 nhưng chưa kịp Phất Cờ Khởi Nghĩa, nhà Minh hoàn tất bình định toàn phủ Thanh Hóa.';
        shouldPause = true;
        notify.error(`💀 KHỞI NGHĨA THẤT BẠI: ${nextDefeatReason}`);
      } else if (!hasLamSonBase || (newMorale <= 0 && nextResourcesTroops <= 0 && newFood <= 0)) {
        nextGameStatus = 'defeat';
        nextDefeatReason = 'Toàn bộ căn cứ nghĩa quân thất thủ, sĩ khí tiêu tan.';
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
        troops: nextResourcesTroops,
        eliteTroops: nextEliteTroops,
        elephants: state.resources.elephants,
      },
      cities: citiesChanged ? updatedCities : state.cities,
      structures: state.structures,
      formations: formationsChanged ? updatedFormations : state.formations,
      ...(fallenGeneralIds.length > 0
        ? {
            regionLayouts: Object.fromEntries(
              Object.entries(state.regionLayouts).map(([cid, lay]) => [
                cid,
                {
                  ...lay,
                  buildings: lay.buildings.map(b =>
                    b.supervisorGeneralId && fallenGeneralIds.includes(b.supervisorGeneralId)
                      ? { ...b, supervisorGeneralId: null }
                      : b
                  ),
                },
              ])
            ),
          }
        : {}),
      generals: generalsChanged ? updatedGenerals : state.generals,
      pendingRefugees: nextPendingRefugees,
      recruitmentNotice: newNotice,
      militaryNotices: newNotices.length > 0
        ? [...newNotices, ...state.militaryNotices].slice(0, 100)
        : state.militaryNotices,
      suspicion: nextSuspicion,
      garrisonSuspicion: nextGarrisonSuspicion,
      suspicionRateMultiplier: nextSuspicionRateMultiplier,
      bribeCount: nextBribeCount,
      pendingMingRaid: nextPendingMingRaid,
      activeStoryEventId: nextActiveStoryEventId,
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
  };

  return {
  day: START_DAY,
  month: START_MONTH,
  year: START_YEAR,
  canhHour: 4, // Bắt đầu lúc Giờ Thìn (07:00 - 09:00 sớm mai)
  timeMode: 'hour',
  previousActiveTimeMode: 'hour',
  isAutoPaused: false,
  isWarMode: true,
  isPaused: false,
  gameSpeed: 1,
  activeStoryEventId: null,
  triggeredStoryEventIds: [],

  resolveStoryEvent: (eventId: string, choiceIndex: number) => {
    const evt = findCampaignStoryEventById(eventId);
    if (!evt) {
      set({ activeStoryEventId: null });
      return;
    }
    const choice = evt.choices[choiceIndex] ?? evt.choices[0];
    const eff = choice.effects;

    set((state) => {
      const triggered = state.triggeredStoryEventIds.includes(eventId)
        ? state.triggeredStoryEventIds
        : [...state.triggeredStoryEventIds, eventId];

      const nextSwords = Math.max(0, Math.round(state.resources.swords + (eff.swords ?? 0)));
      const nextBows = Math.max(0, Math.round(state.resources.bows + (eff.bows ?? 0)));
      const nextSpears = Math.max(0, Math.round(state.resources.spears + (eff.spears ?? 0)));
      const nextResources = {
        ...state.resources,
        food: Math.max(0, Math.round(state.resources.food + (eff.food ?? 0))),
        gold: Math.max(0, Math.round(state.resources.gold + (eff.gold ?? 0))),
        wood: Math.max(0, Math.round((state.resources.wood ?? 0) + (eff.wood ?? 0))),
        ironOre: Math.max(0, Math.round((state.resources.ironOre ?? 0) + (eff.ironOre ?? 0))),
        swords: nextSwords,
        bows: nextBows,
        spears: nextSpears,
        weapons: nextSwords + nextBows + nextSpears,
        morale: Math.max(5, Math.min(100, Math.round(state.resources.morale + (eff.morale ?? 0)))),
      };

      const nextSuspicion = Math.max(0, Math.min(99, Math.round((state.suspicion + (eff.suspicion ?? 0)) * 10) / 10));
      const nextCities =
        eff.idleLaborers && eff.idleLaborers !== 0
          ? state.cities.map((c) => {
              if ((c.id === 'lam_son' || (c.faction === 'lam_son' && c.hasBase)) && c.population) {
                return {
                  ...c,
                  population: {
                    ...c.population,
                    idleLaborers: Math.max(0, c.population.idleLaborers + eff.idleLaborers!),
                  },
                };
              }
              return c;
            })
          : state.cities;

      const notice: MilitaryNotice = {
        id: `story_evt_${eventId}_${Date.now()}`,
        type: eff.launchInkSkirmish ? 'combat' : 'general',
        title: evt.title,
        dateStr: `Ngày ${state.day}/${state.month}/${state.year}`,
        description: choice.outcomeLog,
        read: false,
        timestamp: Date.now(),
      };

      return {
        resources: nextResources,
        suspicion: nextSuspicion,
        cities: nextCities,
        activeStoryEventId: null,
        triggeredStoryEventIds: triggered,
        militaryNotices: [notice, ...state.militaryNotices].slice(0, 100),
      };
    });

    notify.info(choice.outcomeLog);

    if (eff.launchInkSkirmish) {
      const sk = eff.launchInkSkirmish;
      get().startRaidInWarRoom(
        {
          cityId: 'lam_son',
          cityName: 'Lam Sơn',
          enemyTroops: sk.enemyTroops,
          sourceCityId: sk.sourceCityId,
          sourceName: sk.sourceName,
        },
        'ambush'
      );
      useUIStore.getState().setActiveRegion3D(null);
      useUIStore.getState().setWarRoomOpen(true);
    }
  },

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
    const restoreMode = state.previousActiveTimeMode || 'hour';
    return {
      isAutoPaused: false,
      timeMode: restoreMode,
      isPaused: false,
      isWarMode: restoreMode === 'hour',
    };
  }),

  togglePause: () => set((state) => {
    if (state.timeMode === 'pause') {
      const restoreMode = state.previousActiveTimeMode || 'hour';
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
    const clampedSpeed = Math.min(10, Math.max(1, Math.round(speed)));
    return {
      timeMode: mode,
      isPaused: false,
      isWarMode: mode === 'hour',
      gameSpeed: clampedSpeed,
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
      // Đủ 12 canh giờ -> bước sang ngày mới, chỉ trừ nốt 1/12 ngày còn lại để tròn 1.000 ngày
      set({ canhHour: 0 });
      advanceDay(1 / 12);
    } else {
      // Trong Chế độ Chiến Sự: Mỗi canh giờ (1/12 ngày) trôi qua
      const deltaDayFraction = 1 / 12;
      const isEvacuating = (state.evacuationDaysRemaining ?? 0) > 0;
      let trainedTroopsAdded = 0;
      let citiesChanged = false;
      let structuresChanged = false;
      const returnedBuildersByCity = new Map<string, number>();

      const updatedStructures = isEvacuating
        ? state.structures
        : state.structures.map(s => {
            if (s.status !== 'building') return s;
            structuresChanged = true;
            const nextDays = roundRemainingDays(s.buildDaysRemaining - deltaDayFraction);
            if (nextDays <= 0) {
              const cid = s.cityId || 'lam_son';
              returnedBuildersByCity.set(cid, (returnedBuildersByCity.get(cid) || 0) + (s.builderWorkers || 0));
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

      const updatedCities = isEvacuating
        ? state.cities
        : state.cities.map(city => {
            const retBuilders = returnedBuildersByCity.get(city.id) || 0;
            if (!city.upgrading && !city.training && retBuilders === 0) return city;
            citiesChanged = true;
            let c = { ...city };
            if (retBuilders > 0 && c.population) {
              c = {
                ...c,
                population: {
                  ...c.population,
                  idleLaborers: c.population.idleLaborers + retBuilders,
                },
              };
            }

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
                const { traineesCount, swappedCount = 0, swappedRoster, takenFromFarm = 0, takenFromForge = 0 } = c.training;
                trainedTroopsAdded += traineesCount;
                const pop = c.population
                  ? (() => {
                      const graduated = addTrainedTroopsToRoster(c.population, traineesCount, c.training.targetRoster);
                      const unswappedRoster =
                        swappedCount > 0 && swappedRoster
                          ? mergeTrainedRoster(graduated.trainedRoster, swappedRoster, 1)
                          : graduated.trainedRoster;
                      return {
                        ...c.population,
                        combatTroops: graduated.combatTroops + swappedCount,
                        trainedRoster: unswappedRoster,
                        farmLaborers: Math.max(0, (c.population.farmLaborers || 0) - takenFromFarm),
                        forgeLaborers: Math.max(0, (c.population.forgeLaborers || 0) - takenFromForge),
                        swappedCombatants: Math.max(0, (c.population.swappedCombatants || 0) - swappedCount),
                      };
                    })()
                  : c.population;
                c = {
                  ...c,
                  troops: c.troops + traineesCount,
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

      const reconciledCanhTroops =
        updatedCities
          .filter(c => c.faction === 'lam_son' && c.population)
          .reduce((sum, c) => sum + (c.population!.combatTroops || 0) + (c.training?.swappedCount ?? 0), 0) +
        state.formations
          .filter(f => (f.faction ?? 'lam_son') === 'lam_son')
          .reduce((sum, f) => sum + (f.totalTroops || 0), 0);

      set({
        canhHour: nextCanh,
        ...(trainedTroopsAdded > 0
          ? {
              resources: {
                ...state.resources,
                troops: Math.max(0, reconciledCanhTroops),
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
      if (g.unlocked) return g;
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

  tick: () => advanceDay(1),
  };
};
