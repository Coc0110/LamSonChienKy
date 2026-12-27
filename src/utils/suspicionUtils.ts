import type { CityNode } from '../types';

export type GarrisonSuspicionMap = Record<string, number>;

const clampPct = (v: number): number => Math.min(100, Math.max(0, Number(v.toFixed(2))));

export function getActiveMingGarrisons(cities: CityNode[]): CityNode[] {
  return cities.filter((c) => c.faction === 'ming' && c.troops > 0);
}

export function getLamSonBaseCity(cities: CityNode[]): CityNode | undefined {
  return (
    cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
    cities.find((c) => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp')) ||
    cities.find((c) => c.faction === 'lam_son')
  );
}

/**
 * Trọng số nhạy bén theo khoảng cách tới căn cứ Lam Sơn:
 * Thành gần (Tây Đô, Ải Kình Lộng, Đồn Đa Căng) dễ phát hiện khói lò rèn / tiếng thao luyện hơn đồn xa (Nga Lạc).
 */
export function getGarrisonDistanceWeight(garrison: CityNode, baseCity?: CityNode): number {
  if (!baseCity) return 1;
  const dist = Math.hypot(garrison.x - baseCity.x, garrison.y - baseCity.y);
  const baseWeight = Math.min(1.3, Math.max(0.45, 1.52 - dist * 0.13));
  const hqBonus = garrison.id === 'tay_do' ? 0.08 : 0;
  return Number(Math.min(1.35, baseWeight + hqBonus).toFixed(3));
}

export function createInitialGarrisonSuspicion(cities: CityNode[], baseSuspicion = 15): GarrisonSuspicionMap {
  const baseCity = getLamSonBaseCity(cities);
  const mingCities = getActiveMingGarrisons(cities);
  const map: GarrisonSuspicionMap = {};
  if (mingCities.length === 0) return map;

  const weights = mingCities.map((c) => ({ id: c.id, w: getGarrisonDistanceWeight(c, baseCity) }));
  const maxW = Math.max(...weights.map((x) => x.w), 0.1);
  for (const { id, w } of weights) {
    map[id] = clampPct(baseSuspicion * (0.55 + 0.45 * (w / maxW)));
  }
  return map;
}

export function ensureGarrisonSuspicionMap(
  current: GarrisonSuspicionMap | undefined,
  cities: CityNode[],
  fallbackSuspicion = 15
): GarrisonSuspicionMap {
  const mingCities = getActiveMingGarrisons(cities);
  if (!current || Object.keys(current).length === 0) {
    return createInitialGarrisonSuspicion(cities, fallbackSuspicion);
  }
  const baseCity = getLamSonBaseCity(cities);
  const next: GarrisonSuspicionMap = {};
  for (const c of mingCities) {
    if (typeof current[c.id] === 'number' && Number.isFinite(current[c.id])) {
      next[c.id] = clampPct(current[c.id]);
    } else {
      const w = getGarrisonDistanceWeight(c, baseCity);
      next[c.id] = clampPct(fallbackSuspicion * Math.min(1, w));
    }
  }
  return next;
}

/**
 * Tính mức nghi ngờ hiển thị chung = mức nghi ngờ cao nhất trong các thành/đồn Minh còn quân.
 */
export function getMaxGarrisonSuspicion(
  garrisonSuspicion: GarrisonSuspicionMap,
  cities: CityNode[]
): number {
  const mingCities = getActiveMingGarrisons(cities);
  if (mingCities.length === 0) return 0;
  let maxVal = 0;
  for (const c of mingCities) {
    const v = garrisonSuspicion[c.id] ?? 0;
    if (v > maxVal) maxVal = v;
  }
  return clampPct(maxVal);
}

/**
 * Cộng/trừ nghi ngờ toàn cục (tiếng lò rèn, thao luyện, quy mô nghĩa quân) có trọng số theo khoảng cách từng thành.
 * Đồng bộ ngược nếu state.suspicion bị chỉnh tay cao hơn max(garrisonSuspicion) (vd: Test Sandbox / unit test).
 */
export function applyDistanceWeightedSuspicion(
  current: GarrisonSuspicionMap | undefined,
  cities: CityNode[],
  rawGain: number,
  dailyDecay: number,
  syncedGlobalSuspicion?: number
): { map: GarrisonSuspicionMap; maxSuspicion: number } {
  const baseCity = getLamSonBaseCity(cities);
  const mingCities = getActiveMingGarrisons(cities);
  const map = ensureGarrisonSuspicionMap(current, cities, syncedGlobalSuspicion ?? 15);

  // Nếu caller vừa set thẳng state.suspicion (vd test set suspicion = 99.95), đồng bộ lên thành gần nhất
  if (typeof syncedGlobalSuspicion === 'number' && mingCities.length > 0) {
    const curMax = getMaxGarrisonSuspicion(map, cities);
    if (Math.abs(syncedGlobalSuspicion - curMax) > 0.25) {
      const sorted = [...mingCities].sort(
        (a, b) => getGarrisonDistanceWeight(b, baseCity) - getGarrisonDistanceWeight(a, baseCity)
      );
      if (syncedGlobalSuspicion > curMax) {
        map[sorted[0].id] = clampPct(syncedGlobalSuspicion);
      } else {
        for (const c of mingCities) {
          map[c.id] = Math.min(map[c.id], clampPct(syncedGlobalSuspicion));
        }
      }
    }
  }

  for (const c of mingCities) {
    const w = getGarrisonDistanceWeight(c, baseCity);
    const delta = rawGain >= 0 ? rawGain * w - dailyDecay : rawGain - dailyDecay;
    map[c.id] = clampPct((map[c.id] ?? 0) + delta);
  }

  return { map, maxSuspicion: getMaxGarrisonSuspicion(map, cities) };
}

/**
 * Tăng/giảm nghi ngờ cục bộ do hành động tại một khu vực cụ thể (giao thương chợ huyện, do thám, đút lót 1 thành).
 * Thành/đồn mục tiêu (hoặc gần tọa độ hành động nhất) chịu 100% biến động; các đồn lân cận chịu lan tỏa nhẹ.
 */
export function applyLocalizedSuspicion(
  current: GarrisonSuspicionMap | undefined,
  cities: CityNode[],
  delta: number,
  options: {
    cityId?: string;
    districtId?: string;
    point?: { x: number; y: number };
    spilloverRatio?: number;
  } = {},
  fallbackSuspicion = 15
): { map: GarrisonSuspicionMap; maxSuspicion: number; primaryCityId: string | null } {
  const mingCities = getActiveMingGarrisons(cities);
  const map = ensureGarrisonSuspicionMap(current, cities, fallbackSuspicion);
  if (mingCities.length === 0 || delta === 0) {
    return { map, maxSuspicion: getMaxGarrisonSuspicion(map, cities), primaryCityId: null };
  }

  let primary: CityNode | undefined = options.cityId
    ? mingCities.find((c) => c.id === options.cityId)
    : undefined;

  if (!primary && options.districtId) {
    primary = mingCities.find((c) => c.districtId === options.districtId || c.id === options.districtId);
  }

  if (!primary && options.point) {
    primary = [...mingCities].sort(
      (a, b) =>
        Math.hypot(a.x - options.point!.x, a.y - options.point!.y) -
        Math.hypot(b.x - options.point!.x, b.y - options.point!.y)
    )[0];
  }

  if (!primary) {
    // Mặc định nhắm thành đang có mức nghi ngờ cao nhất (hoặc gần Lam Sơn nhất)
    const baseCity = getLamSonBaseCity(cities);
    primary = [...mingCities].sort((a, b) => {
      const diff = (map[b.id] ?? 0) - (map[a.id] ?? 0);
      if (Math.abs(diff) > 0.5) return diff;
      return getGarrisonDistanceWeight(b, baseCity) - getGarrisonDistanceWeight(a, baseCity);
    })[0];
  }

  const spillover = options.spilloverRatio ?? 0.25;
  map[primary.id] = clampPct((map[primary.id] ?? 0) + delta);

  for (const other of mingCities) {
    if (other.id === primary.id) continue;
    const d = Math.hypot(other.x - primary.x, other.y - primary.y);
    if (d <= 5.5) {
      const factor = spillover * Math.max(0.2, 1 - d / 6.5);
      map[other.id] = clampPct((map[other.id] ?? 0) + delta * factor);
    }
  }

  return {
    map,
    maxSuspicion: getMaxGarrisonSuspicion(map, cities),
    primaryCityId: primary.id,
  };
}

/**
 * Tìm thành/đồn Minh đạt ngưỡng nghi ngờ 100% để phát động đợt càn quét.
 */
export function findTriggeredRaidGarrison(
  garrisonSuspicion: GarrisonSuspicionMap,
  cities: CityNode[]
): CityNode | null {
  const mingCities = getActiveMingGarrisons(cities).filter((c) => c.troops >= 5);
  let best: CityNode | null = null;
  let bestVal = 99.999;
  for (const c of mingCities) {
    const val = garrisonSuspicion[c.id] ?? 0;
    if (val >= bestVal) {
      bestVal = val;
      best = c;
    }
  }
  return best;
}

/**
 * Reset nghi ngờ của thành vừa phát binh về 35% và giữ các thành khác <= 92% tránh nổ 2 đợt liên tiếp cùng ngày.
 */
export function resetTriggeredGarrisonSuspicion(
  garrisonSuspicion: GarrisonSuspicionMap,
  cities: CityNode[],
  triggeredCityId: string,
  resetValue = 35
): { map: GarrisonSuspicionMap; maxSuspicion: number } {
  const map = ensureGarrisonSuspicionMap(garrisonSuspicion, cities, resetValue);
  for (const key of Object.keys(map)) {
    if (key === triggeredCityId) {
      map[key] = clampPct(resetValue);
    } else if (map[key] > 92) {
      map[key] = 92;
    }
  }
  return { map, maxSuspicion: getMaxGarrisonSuspicion(map, cities) };
}
