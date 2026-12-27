import type { CityNode } from '../types';
import type { TerrainType } from '../types/terrain';
import type { DistrictInfo } from '../types/map';
import type { RegionLayout } from '../types/region';
import type {
  InkFormMode,
  InkPoint,
  InkSpeedMode,
  InkStream,
  IntelClue,
  MapIntelFragment,
  MapIntelSnapshotTrail,
  MingCampaignPlan,
  MingDoctrine,
  MingPlanEvent,
  WarRoomScenarioMode,
} from '../types/inkWar';

export const CHI_LINH_POS: InkPoint = { x: 52.75, y: 47.71 };
export const LAM_SON_FALLBACK_POS: InkPoint = { x: 55.6, y: 48.1 };

export function computeBaseFortificationBonus(layout?: RegionLayout | null): {
  bonus: number;
  summary: string;
} {
  if (!layout || !Array.isArray(layout.buildings)) {
    return { bonus: 0.35, summary: 'Lũy tre dã chiến (+35% Thủ)' };
  }
  const active = layout.buildings.filter((b) => b.status === 'active' && b.hp > 0);
  let wallScore = 0;
  let wallCount = 0;
  let gateScore = 0;
  let gateCount = 0;
  let towerScore = 0;
  let towerCount = 0;
  let trapScore = 0;
  let trapCount = 0;
  let mainHallLv = 1;

  for (const b of active) {
    const hpRatio = b.maxHp > 0 ? clamp(b.hp / b.maxHp, 0.25, 1) : 1;
    if (b.type === 'wall') {
      wallCount++;
      wallScore += (0.018 + b.level * 0.008) * hpRatio;
    } else if (b.type === 'gate') {
      gateCount++;
      gateScore += (0.055 + b.level * 0.025) * hpRatio;
    } else if (b.type === 'watchtower') {
      towerCount++;
      towerScore += (0.04 + b.level * 0.018) * hpRatio;
    } else if (b.type === 'spike_trap') {
      trapCount++;
      trapScore += (0.022 + b.level * 0.01) * hpRatio;
    } else if (b.type === 'main_hall') {
      mainHallLv = Math.max(mainHallLv, b.level || 1);
    }
  }

  const baseBonus = 0.28;
  const total = clamp(
    baseBonus +
      Math.min(0.32, wallScore) +
      Math.min(0.2, gateScore) +
      Math.min(0.18, towerScore) +
      Math.min(0.14, trapScore) +
      Math.min(0.12, Math.max(0, mainHallLv - 1) * 0.04),
    0.3,
    1.15
  );

  const parts: string[] = [];
  if (wallCount > 0) parts.push(`Tường (${wallCount})`);
  if (gateCount > 0) parts.push(`Cổng (${gateCount})`);
  if (towerCount > 0) parts.push(`Chòi (${towerCount})`);
  if (trapCount > 0) parts.push(`Chông (${trapCount})`);
  const summary =
    parts.length > 0
      ? `${parts.join(' · ')} (+${Math.round(total * 100)}% Thủ)`
      : `Lũy đất Lam Sơn (+${Math.round(total * 100)}% Thủ)`;

  return { bonus: Number(total.toFixed(2)), summary };
}

export function computeCompassBearing(from: InkPoint, to: InkPoint): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y; // y tăng hướng Nam trên ảnh bản đồ
  const angle = Math.atan2(dy, dx); // 0 = Đông, pi/2 = Nam, -pi/2 = Bắc
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  if (deg >= 337.5 || deg < 22.5) return 'Chính Đông';
  if (deg < 67.5) return 'Đông Nam';
  if (deg < 112.5) return 'Chính Nam';
  if (deg < 157.5) return 'Tây Nam';
  if (deg < 202.5) return 'Chính Tây';
  if (deg < 247.5) return 'Tây Bắc';
  if (deg < 292.5) return 'Chính Bắc';
  return 'Đông Bắc';
}
function pointInPolygon(x: number, y: number, vs: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
    const xi = vs[i][0], yi = vs[i][1];
    const xj = vs[j][0], yj = vs[j][1];
    const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function findDistrictForCoord(
  x: number,
  y: number,
  districts: DistrictInfo[]
): DistrictInfo | null {
  for (const d of districts) {
    if (pointInPolygon(x, y, d.polygon)) return d;
  }
  let closest: DistrictInfo | null = null;
  let minDist = Infinity;
  for (const d of districts) {
    const dist = Math.hypot(d.center[0] - x, d.center[1] - y);
    if (dist < minDist) {
      minDist = dist;
      closest = d;
    }
  }
  return closest;
}

const TERRAIN_SPEED_MULTIPLIER: Record<TerrainType, number> = {
  plains: 1.0,
  forest: 0.72,
  mountain: 0.58,
  swamp: 0.5,
  cliff: 0.35,
  water: 0.45,
};

const SPEED_MODE_MULTIPLIER: Record<InkSpeedMode, number> = {
  retreat: 1.75,
  fast: 1.55,
  normal: 1.0,
  slow: 0.6,
  ambush: 0,
};

const FORM_WIDTH_MULTIPLIER: Record<InkFormMode, number> = {
  narrow: 0.65,
  balanced: 1.0,
  wide: 1.65,
};

const BASE_SPEED_PCT_PER_DAY = 0.85;
const TRAIL_STEP_PCT = 0.055;
const BASE_BATTLE_RATE = 240; // troops/day baseline at equal density

const MING_GENERALS = [
  'Phương Chính',
  'Mã Kỳ',
  'Sơn Thọ',
  'Trần Trí',
  'Lý An',
  'Hoàng Phúc',
  'Liễu Thăng',
];

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function distPt(a: InkPoint, b: InkPoint): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function lerpPt(a: InkPoint, b: InkPoint, t: number): InkPoint {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function prependTacticalWaypoint(waypoints: InkPoint[], interceptPt: InkPoint): InkPoint[] {
  if (waypoints.length === 0) return [{ ...interceptPt }];
  const finalGoal = waypoints[waypoints.length - 1];
  if (distPt(finalGoal, interceptPt) <= 0.15) return [{ ...interceptPt }];
  return [{ ...interceptPt }, { ...finalGoal }];
}

function seededRandom(seed: number): () => number {
  let s = (Math.floor(seed) % 2147483647) || 1;
  if (s < 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface StreamVisualMetrics {
  widthPct: number;
  density: number;
  visionRadiusPct: number;
  isStealthedAmbush: boolean;
}

export function computeStreamVisualMetrics(stream: InkStream): StreamVisualMetrics {
  const troops = Math.max(1, stream.troops);
  const baseWidth = 0.055 + Math.sqrt(troops) * 0.0038;
  const roleFactor = stream.role === 'supply' ? 0.55 : 1.0;
  const garrisonWidthMul = stream.isGarrisonedAtBase ? 1.52 : 1.0;
  const widthPct = clamp(
    baseWidth * FORM_WIDTH_MULTIPLIER[stream.formMode] * roleFactor * garrisonWidthMul,
    stream.isGarrisonedAtBase ? 0.14 : 0.045,
    stream.isGarrisonedAtBase ? 0.56 : 0.42
  );

  // Co hẹp = đậm đặc; Trải rộng = mỏng nhạt; Cố thủ trong thành = chấm mực tụ dày vững chãi
  const rawDensity = troops / Math.max(0.045, widthPct * 8000);
  const density = stream.isGarrisonedAtBase
    ? clamp(rawDensity + 0.3, 0.55, 1.0)
    : clamp(rawDensity, 0.15, 1.0);

  let visionRadiusPct = 1.15;
  if (stream.formMode === 'wide') visionRadiusPct += 0.55;
  if (stream.speedMode === 'ambush') visionRadiusPct -= 0.3;
  if (stream.isGarrisonedAtBase) visionRadiusPct += 0.65;
  if (stream.role === 'supply') visionRadiusPct = 0.65;

  const isStealthedAmbush =
    !stream.isGarrisonedAtBase &&
    stream.speedMode === 'ambush' &&
    stream.waypoints.length === 0;

  return { widthPct, density, visionRadiusPct, isStealthedAmbush };
}

function maxTrailLengthPct(stream: InkStream): number {
  const base = 0.34 + Math.sqrt(Math.max(1, stream.troops)) * 0.014;
  const speedBonus = stream.speedMode === 'fast' ? 0.18 : stream.speedMode === 'ambush' ? -0.1 : 0;
  const formBonus = stream.formMode === 'narrow' ? 0.06 : stream.formMode === 'wide' ? -0.04 : 0;
  return clamp(base + speedBonus + formBonus, 0.42, 1.15);
}

export function trimTrailToMaxLength(trail: InkPoint[], maxLen: number): InkPoint[] {
  if (trail.length <= 1) return trail;
  let acc = 0;
  for (let i = trail.length - 1; i >= 1; i--) {
    const segLen = distPt(trail[i - 1], trail[i]);
    if (acc + segLen >= maxLen) {
      const remain = maxLen - acc;
      const ratio = segLen > 1e-8 ? clamp(remain / segLen, 0, 1) : 0;
      const newTail = lerpPt(trail[i], trail[i - 1], ratio);
      return [newTail, ...trail.slice(i)];
    }
    acc += segLen;
  }
  return trail;
}

function appendTrailHead(stream: InkStream, nextHead: InkPoint): InkPoint[] {
  const trail = stream.trail.length > 0 ? [...stream.trail] : [{ ...nextHead }];
  if (trail.length === 1) {
    if (distPt(trail[0], nextHead) > 1e-4) {
      trail.push({ ...nextHead });
    }
    return trimTrailToMaxLength(trail, maxTrailLengthPct(stream));
  }

  const anchor = trail[trail.length - 2];
  const dFromAnchor = distPt(anchor, nextHead);
  if (dFromAnchor < TRAIL_STEP_PCT) {
    trail[trail.length - 1] = { ...nextHead };
  } else {
    const prev = trail[trail.length - 1];
    const d = distPt(prev, nextHead);
    if (d > TRAIL_STEP_PCT * 1.5) {
      const steps = Math.min(8, Math.floor(d / TRAIL_STEP_PCT));
      for (let i = 1; i <= steps; i++) {
        trail.push(lerpPt(prev, nextHead, i / steps));
      }
    } else {
      trail.push({ ...nextHead });
    }
  }
  return trimTrailToMaxLength(trail, maxTrailLengthPct(stream));
}

export function splitInkStreamAtIndex(
  stream: InkStream,
  splitIndex: number,
  suffixId: string
): [InkStream, InkStream] | null {
  if (stream.trail.length < 4 || stream.troops < 40) return null;
  const idx = clamp(splitIndex, 2, stream.trail.length - 2);
  const tailPart = stream.trail.slice(0, idx);
  const headPart = stream.trail.slice(idx);
  const headRatio = clamp(headPart.length / stream.trail.length, 0.25, 0.75);
  const headTroops = Math.max(1, Math.round(stream.troops * headRatio));
  const tailTroops = Math.max(1, stream.troops - headTroops);

  const front: InkStream = {
    ...stream,
    troops: headTroops,
    trail: headPart,
    morale: clamp(stream.morale - 14, 10, 100),
    combatFeedback: {
      kind: 'split',
      timer: 1.6,
      point: { ...headPart[0] },
    },
  };

  const rear: InkStream = {
    ...stream,
    id: `${stream.id}_split_${suffixId}`,
    name: `${stream.name} (Đứt đoạn)`,
    troops: tailTroops,
    maxTroops: Math.max(tailTroops, Math.round(stream.maxTroops * (1 - headRatio))),
    trail: tailPart,
    waypoints: [],
    morale: clamp(stream.morale - 20, 10, 100),
    parentStreamId: stream.id,
    combatFeedback: {
      kind: 'split',
      timer: 1.6,
      point: { ...tailPart[tailPart.length - 1] },
    },
  };

  return [front, rear];
}

export function isStreamHiddenAmbush(stream: InkStream): boolean {
  return (
    stream.faction === 'lam_son' &&
    !stream.isGarrisonedAtBase &&
    stream.speedMode === 'ambush' &&
    stream.waypoints.length === 0
  );
}

export function splitInkStream(
  stream: InkStream,
  ratio = 0.4,
  branchWaypoints: InkPoint[] = [],
  options?: {
    branchTroops?: number;
    generalId?: string;
    generalName?: string;
    isLeLoi?: boolean;
  }
): [InkStream, InkStream] | null {
  if (stream.troops < 30) return null;
  const maxBranch = Math.max(10, Math.floor(stream.troops) - 10);
  const requested =
    options?.branchTroops !== undefined
      ? clamp(Math.round(options.branchTroops), 10, maxBranch)
      : clamp(Math.round(stream.troops * clamp(ratio, 0.15, 0.75)), 10, maxBranch);
  const branchTroops = requested;
  const remainTroops = Math.max(10, Math.round(stream.troops - branchTroops));
  const head = stream.trail[stream.trail.length - 1] ?? { x: 50, y: 50 };

  const primary: InkStream = {
    ...stream,
    troops: remainTroops,
  };

  const branch: InkStream = {
    ...stream,
    id: `${stream.id}_branch_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
    name: options?.generalName ? `Đội ${options.generalName}` : `${stream.name} (Nhánh)`,
    formationId: undefined,
    generalId: options?.generalId,
    generalName: options?.generalName,
    isLeLoi: Boolean(options?.isLeLoi),
    troops: branchTroops,
    maxTroops: branchTroops,
    trail: [{ ...head }],
    waypoints: branchWaypoints.map(p => ({ ...p })),
    parentStreamId: stream.id,
    ambushCharge: 0,
    pincerSpringTimer: 0,
    isTrapped: false,
    isGarrisonedAtBase: false,
    combatFeedback: undefined,
  };

  return [primary, branch];
}

export function mergeInkStreams(primary: InkStream, secondary: InkStream): InkStream {
  const total = Math.round(primary.troops + secondary.troops);
  const w1 = primary.troops / Math.max(1, total);
  const w2 = secondary.troops / Math.max(1, total);
  const keepSecondaryLeader = Boolean(secondary.isLeLoi && !primary.isLeLoi);
  return {
    ...primary,
    ...(keepSecondaryLeader
      ? {
          generalId: secondary.generalId,
          generalName: secondary.generalName,
          isLeLoi: true,
        }
      : {}),
    troops: total,
    maxTroops: Math.max(primary.maxTroops, total),
    morale: clamp(primary.morale * w1 + secondary.morale * w2, 0, 100),
    supplyLevel: clamp(primary.supplyLevel * w1 + secondary.supplyLevel * w2, 0, 100),
    stamina: clamp(primary.stamina * w1 + secondary.stamina * w2, 0, 100),
    isSupplyCut: primary.isSupplyCut && secondary.isSupplyCut,
  };
}

function pointToSegmentDist(
  p: InkPoint,
  a: InkPoint,
  b: InkPoint
): { dist: number; closest: InkPoint } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-8) {
    return { dist: distPt(p, a), closest: a };
  }
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / len2, 0, 1);
  const closest = { x: a.x + dx * t, y: a.y + dy * t };
  return { dist: distPt(p, closest), closest };
}

function isRetreatBlocked(
  stream: InkStream,
  enemies: InkStream[],
  getTerrainAt: (x: number, y: number) => TerrainType
): boolean {
  if (stream.trail.length === 0) return false;
  const head = stream.trail[stream.trail.length - 1];
  const tail = stream.trail[0];
  let backX = tail.x - head.x;
  let backY = tail.y - head.y;
  const len = Math.hypot(backX, backY);
  if (len < 0.05) {
    backX = -1;
    backY = 0;
  } else {
    backX /= len;
    backY /= len;
  }
  const probe: InkPoint = {
    x: clamp(tail.x + backX * 0.25, 0, 100),
    y: clamp(tail.y + backY * 0.25, 0, 100),
  };
  const terrain = getTerrainAt(probe.x, probe.y);
  if (terrain === 'water' || terrain === 'cliff') {
    return true;
  }
  if (stream.trail.length >= 2) {
    for (const enemy of enemies) {
      if (enemy.troops <= 0) continue;
      for (const pt of enemy.trail) {
        const toEnemyX = pt.x - tail.x;
        const toEnemyY = pt.y - tail.y;
        if (toEnemyX * backX + toEnemyY * backY > 0.03 && distPt(probe, pt) < 0.25) {
          return true;
        }
      }
    }
  }
  return false;
}

function computeEffectivePower(stream: InkStream, metrics: StreamVisualMetrics): number {
  const routMul = stream.morale <= 15 ? 0.7 : 1.0;
  const fortMul = stream.isGarrisonedAtBase ? 1 + (stream.fortificationBonus ?? 0.45) : 1.0;
  return (
    Math.pow(Math.max(1, stream.troops), 0.75) *
    (0.45 + 0.55 * metrics.density) *
    (0.48 + 0.52 * (stream.morale / 100)) *
    (0.7 + 0.3 * (stream.supplyLevel / 100)) *
    (0.7 + 0.3 * (stream.stamina / 100)) *
    routMul *
    fortMul
  );
}

/** Chỉ số Chiến Lực trực quan hiển thị trên thẻ quân trong Sa Bàn Chiến Sự */
export function computeCombatPowerRating(stream: InkStream): number {
  if (stream.troops <= 0) return 0;
  const metrics = computeStreamVisualMetrics(stream);
  return Math.max(1, Math.round(computeEffectivePower(stream, metrics) * 4.5));
}

export interface StepInkStreamsOptions {
  basePos?: InkPoint;
  allowGarrisonReengage?: boolean;
  baseFortificationBonus?: number;
}

export interface InkInterrogationEvent {
  point: InkPoint;
  sourceName: string;
  kind: 'supply_intercept' | 'branch_wiped';
}

export interface StepInkStreamsResult {
  streams: InkStream[];
  notices: string[];
  interrogationEvents: InkInterrogationEvent[];
}

export function stepInkStreams(
  inputStreams: InkStream[],
  deltaDays: number,
  getTerrainAt: (x: number, y: number) => TerrainType,
  options?: StepInkStreamsOptions
): StepInkStreamsResult {
  const notices: string[] = [];
  const interrogationEvents: InkInterrogationEvent[] = [];
  if (deltaDays <= 0 || inputStreams.length === 0) {
    return { streams: inputStreams, notices, interrogationEvents };
  }

  // Detect active combat engagement before movement & store nearest enemy contact so streams can disengage if redrawn away
  const engagedInfo = new Map<
    string,
    { enemyPt: InkPoint; dist: number; contact: number; totalEnemyTroops: number; seenEnemyIds: Set<string> }
  >();
  const recordEngaged = (id: string, enemyId: string, enemyTroops: number, enemyPt: InkPoint, dist: number, contact: number) => {
    const prev = engagedInfo.get(id);
    if (!prev) {
      engagedInfo.set(id, {
        enemyPt,
        dist,
        contact,
        totalEnemyTroops: enemyTroops,
        seenEnemyIds: new Set([enemyId]),
      });
      return;
    }
    if (!prev.seenEnemyIds.has(enemyId)) {
      prev.seenEnemyIds.add(enemyId);
      prev.totalEnemyTroops += enemyTroops;
    }
    if (dist < prev.dist) {
      prev.enemyPt = enemyPt;
      prev.dist = dist;
      prev.contact = contact;
    }
  };

  for (let i = 0; i < inputStreams.length; i++) {
    const a = inputStreams[i];
    if (a.troops < 0.5 || a.role === 'supply' || (a.departDelayDays ?? 0) > 0 || isStreamHiddenAmbush(a)) continue;
    const aHead = a.trail[a.trail.length - 1];
    if (!aHead) continue;
    const aM = computeStreamVisualMetrics(a);
    for (let j = 0; j < inputStreams.length; j++) {
      if (i === j) continue;
      const b = inputStreams[j];
      if (b.troops < 0.5 || a.faction === b.faction || b.role === 'supply' || (b.departDelayDays ?? 0) > 0 || isStreamHiddenAmbush(b)) continue;
      const bM = computeStreamVisualMetrics(b);
      const contact = (aM.widthPct + bM.widthPct) * 0.36;
      let bestDist = Infinity;
      let bestPt = b.trail[0];
      if (b.trail.length === 1) {
        bestDist = distPt(aHead, b.trail[0]);
        bestPt = b.trail[0];
      } else {
        for (let k = 0; k < b.trail.length - 1; k++) {
          const { dist, closest } = pointToSegmentDist(aHead, b.trail[k], b.trail[k + 1]);
          if (dist < bestDist) {
            bestDist = dist;
            bestPt = closest;
          }
        }
      }
      if (bestDist <= contact && bestPt) {
        recordEngaged(a.id, b.id, b.troops, bestPt, bestDist, contact);
        recordEngaged(b.id, a.id, a.troops, aHead, bestDist, contact);
      }
    }
  }

  // 1. Movement, stamina, supply, and ambush charging
  const deliveredSupplyTargets: string[] = [];
  const movedStreams: InkStream[] = inputStreams.map(orig => {
    const s: InkStream = {
      ...orig,
      trail: orig.trail.map(p => ({ ...p })),
      waypoints: orig.waypoints.map(p => ({ ...p })),
      isTrapped: false,
      pincerSpringTimer: Math.max(0, (orig.pincerSpringTimer ?? 0) - deltaDays),
      shockTimer: Math.max(0, (orig.shockTimer ?? 0) - deltaDays),
      combatFeedback:
        orig.combatFeedback && orig.combatFeedback.timer > deltaDays
          ? { ...orig.combatFeedback, timer: orig.combatFeedback.timer - deltaDays }
          : undefined,
    };

    // Đếm ngược ngày chuẩn bị trước khi quân Minh rời thành xuất kích (Nghênh chiến / Cố thủ)
    if ((s.departDelayDays ?? 0) > 0) {
      const nextDelay = Math.max(0, (s.departDelayDays ?? 0) - deltaDays);
      s.departDelayDays = nextDelay;
      if (nextDelay <= 0 && s.faction === 'ming' && s.role === 'combat') {
        notices.push(`${s.name} đã xuất quân!`);
      }
      return s;
    }

    const head = s.trail[s.trail.length - 1] ?? { x: 50, y: 50 };
    const terrain = getTerrainAt(head.x, head.y);

    // Hẹn giờ xuất phát của người chơi (sau bao nhiêu ngày mới bắt đầu hành quân)
    if (s.faction === 'lam_son' && (s.playerDepartDelayDays ?? 0) > 0) {
      s.playerDepartDelayDays = Math.max(0, (s.playerDepartDelayDays ?? 0) - deltaDays);
      s.stamina = clamp(s.stamina + deltaDays * 8, 0, 100);
      if (s.speedMode === 'ambush' && (terrain === 'forest' || terrain === 'mountain' || terrain === 'swamp' || terrain === 'cliff')) {
        s.ambushCharge = clamp(s.ambushCharge + deltaDays * 0.85, 0, 1);
      }
      return s;
    }

    // Supply drain & dry-ink effect when supply is cut
    if (s.isSupplyCut) {
      s.supplyLevel = clamp(s.supplyLevel - deltaDays * 14, 0, 100);
      if (s.supplyLevel <= 25) {
        s.morale = clamp(s.morale - deltaDays * 9, 5, 100);
      }
    } else if (s.role === 'combat') {
      s.supplyLevel = clamp(s.supplyLevel + deltaDays * 2, 0, 100);
    }

    // Ambush charging & thu gọn đuôi mực khi đang Ẩn Phục (đứng im không còn đuôi!)
    const isCoverTerrain =
      terrain === 'forest' || terrain === 'mountain' || terrain === 'swamp' || terrain === 'cliff';
    if (s.speedMode === 'ambush') {
      if (s.waypoints.length === 0 && s.trail.length > 1) {
        s.trail = [{ ...head }];
      }
      s.ambushCharge = clamp(s.ambushCharge + deltaDays * (isCoverTerrain ? 1.2 : 0.8), 0, 1);
      s.stamina = clamp(s.stamina + deltaDays * 12, 0, 100);
    } else {
      s.ambushCharge = clamp(s.ambushCharge - deltaDays * 0.12, 0, 1);
      if (s.speedMode === 'retreat') {
        s.stamina = clamp(s.stamina - deltaDays * 26, 12, 100);
      } else if (s.speedMode === 'fast') {
        s.stamina = clamp(s.stamina - deltaDays * 18, 10, 100);
      } else {
        s.stamina = clamp(s.stamina + deltaDays * 5, 0, 100);
      }
    }

    const eng = engagedInfo.get(s.id);
    // Ming Tactical Awareness:
    // - KHÔNG phát hiện quân Lam Sơn đang Ẩn Phục (isStreamHiddenAmbush) dù đứng sát đường hành quân.
    // - Khi quân ta lộ diện tiến đánh, quân Minh luôn được phép phản ứng / quay đầu tự nhiên (không khóa di chuyển địch!).
    if (s.faction === 'ming' && s.role === 'combat' && !eng) {
      const sM = computeStreamVisualMetrics(s);
      let closestVisible: { pt: InkPoint; troops: number; dist: number } | null = null;
      let totalSpottedTroops = 0;
      for (const other of inputStreams) {
        if (other.faction !== 'lam_son' || other.role !== 'combat' || other.troops < 0.5) continue;
        // Quân đang ẩn phục (không di chuyển) hoàn toàn ẩn tung tích trước quân Minh
        if (isStreamHiddenAmbush(other)) continue;
        const oHead = other.trail[other.trail.length - 1];
        if (!oHead) continue;
        const d = distPt(head, oHead);
        if (d <= sM.visionRadiusPct) {
          totalSpottedTroops += other.troops;
          if (!closestVisible || d < closestVisible.dist) {
            closestVisible = { pt: oHead, troops: other.troops, dist: d };
          }
        }
      }
      if (closestVisible) {
        if (totalSpottedTroops > s.troops * 1.15) {
          s.speedMode = 'slow';
          s.formMode = 'balanced';
        }
        const curWp = s.waypoints[0];
        if (!curWp || distPt(curWp, closestVisible.pt) > 0.15) {
          s.waypoints = prependTacticalWaypoint(s.waypoints, closestVisible.pt);
        }
      } else if (s.speedMode === 'slow' && !s.isSupplyCut && s.supplyLevel > 55 && s.waypoints.length > 0) {
        s.speedMode = 'normal';
      }
    }

    const terrainMul = TERRAIN_SPEED_MULTIPLIER[terrain] ?? 1.0;
    const modeMul = SPEED_MODE_MULTIPLIER[s.speedMode] ?? 1.0;
    const supplyMul = s.supplyLevel < 30 ? 0.55 : s.isSupplyCut ? 0.72 : 1.0;
    const staminaMul = s.stamina < 25 ? (s.speedMode === 'retreat' ? 0.85 : 0.65) : 1.0;

    let combatDragMul = 1.0;
    const blockedBySignificantEnemy = Boolean(eng && eng.totalEnemyTroops >= s.troops * 0.15);
    if (eng && blockedBySignificantEnemy && s.waypoints.length > 0) {
      const wp = s.waypoints[0];
      const mdx = wp.x - head.x;
      const mdy = wp.y - head.y;
      const mLen = Math.hypot(mdx, mdy);
      const edx = eng.enemyPt.x - head.x;
      const edy = eng.enemyPt.y - head.y;
      const eLen = Math.hypot(edx, edy);
      if (mLen > 1e-4 && eLen > 1e-4) {
        const dot = (mdx / mLen) * (edx / eLen) + (mdy / mLen) * (edy / eLen);
        if (s.speedMode === 'retreat' && dot < 0.35) {
          // Chế độ Rút Lui thoát ly giao tranh dứt khoát (không bị dính kéo chậm)
          combatDragMul = 1.0;
        } else if (dot < 0.15) {
          combatDragMul = 0.75;
        } else if (eng.dist > eng.contact * 0.55) {
          combatDragMul = 0.28;
        } else {
          combatDragMul = 0;
        }
      } else {
        combatDragMul = 0;
      }
    } else if (eng && blockedBySignificantEnemy) {
      combatDragMul = 0;
    } else if (eng) {
      combatDragMul = 0.85;
    }

    const speedPct = BASE_SPEED_PCT_PER_DAY * terrainMul * modeMul * supplyMul * staminaMul * combatDragMul;

    if (speedPct > 0 && s.waypoints.length > 0) {
      let remaining = speedPct * deltaDays;
      let cur = { ...head };
      while (remaining > 0 && s.waypoints.length > 0) {
        const nextWp = s.waypoints[0];
        const d = distPt(cur, nextWp);
        if (d <= remaining) {
          cur = { x: nextWp.x, y: nextWp.y };
          remaining -= d;
          // Nếu điểm mốc có lệnh dừng chờ (waitDays > 0): đứng chờ hết thời gian mới đi tiếp
          if ((nextWp.waitDays ?? 0) > 0) {
            const waitSpend = Math.min(nextWp.waitDays!, deltaDays);
            nextWp.waitDays = Math.max(0, Number((nextWp.waitDays! - waitSpend).toFixed(4)));
            remaining = 0;
            if (nextWp.waitDays <= 0) {
              const arrived = s.waypoints.shift();
              if (s.waypoints.length === 0 && (arrived?.ambushOnArrive || s.ambushOnArrive)) {
                s.speedMode = 'ambush';
                s.ambushOnArrive = false;
                s.trail = [{ ...cur }];
                s.ambushCharge = Math.max(s.ambushCharge, 0.9);
              }
            }
          } else {
            const arrived = s.waypoints.shift();
            if (s.waypoints.length === 0 && (arrived?.ambushOnArrive || s.ambushOnArrive)) {
              s.speedMode = 'ambush';
              s.ambushOnArrive = false;
              s.trail = [{ ...cur }];
              s.ambushCharge = Math.max(s.ambushCharge, 0.9);
              remaining = 0;
            }
          }
        } else {
          cur = lerpPt(cur, nextWp, remaining / d);
          remaining = 0;
        }
      }
      s.trail = appendTrailHead(s, cur);
    }

    // Tự động cập nhật trạng thái Cố thủ tại Lam Sơn sau khi di chuyển (xuất kích ra ngoài -> tắt cố thủ; rút về trong thành -> bật lại)
    if (s.faction === 'lam_son' && s.role === 'combat' && options?.basePos) {
      const postHead = s.trail[s.trail.length - 1] ?? head;
      const distBase = distPt(postHead, options.basePos);
      if (s.isGarrisonedAtBase && distBase > 0.42) {
        s.isGarrisonedAtBase = false;
      } else if (
        !s.isGarrisonedAtBase &&
        options.allowGarrisonReengage &&
        distBase <= 0.32 &&
        s.waypoints.length === 0
      ) {
        s.isGarrisonedAtBase = true;
        s.fortificationBonus = options.baseFortificationBonus ?? s.fortificationBonus ?? 0.45;
      }
    }

    // Supply stream auto-delivers to linked stream (+45 supply & clears supply cut)
    if (s.role === 'supply' && s.troops >= 0.5 && s.linkedTargetStreamId && s.waypoints.length === 0) {
      deliveredSupplyTargets.push(s.linkedTargetStreamId);
      s.troops = 0;
    }

    return s;
  });

  for (const targetId of deliveredSupplyTargets) {
    const target = movedStreams.find(x => x.id === targetId && x.troops >= 0.5);
    if (target) {
      target.supplyLevel = clamp(target.supplyLevel + 45, 0, 100);
      target.isSupplyCut = false;
      notices.push(`Đoàn vận lương tiếp tế thành công cho ${target.name} (+45 quân lương)!`);
    }
  }

  // 2. Resolve the 4 Ink-Flow Combat Rules (+ Supply Cut & Trapped)
  const damageAcc = new Map<string, { troopLoss: number; moraleLoss: number }>();
  const addDamage = (id: string, troopLoss: number, moraleLoss: number) => {
    const prev = damageAcc.get(id) ?? { troopLoss: 0, moraleLoss: 0 };
    prev.troopLoss += troopLoss;
    prev.moraleLoss += moraleLoss;
    damageAcc.set(id, prev);
  };

  interface FlankHit {
    attackerIdx: number;
    defenderIdx: number;
    bestSeg: number;
    bestPt: InkPoint;
    bestDist: number;
    contactDist: number;
  }

  interface HeadClashPair {
    i: number;
    j: number;
  }

  const headClashes: HeadClashPair[] = [];
  const flankHits: FlankHit[] = [];
  const flankersByTarget = new Map<string, number>();
  const pendingSplits: Array<{ targetId: string; segIdx: number; attackerId: string }> = [];
  const engagedIds = new Set<string>();
  // Ghi nhận mọi cánh tấn công chạm vào 1 mục tiêu (cả đầu lẫn mạn sườn) để xác định thế Gọng Kìm dù địch có quay đầu đối mặt 1 cánh!
  const allAttackersOnTarget = new Map<
    string,
    Array<{ attackerIdx: number; hitPt: InkPoint; isHeadContact: boolean }>
  >();
  const registerAttacker = (targetId: string, attackerIdx: number, hitPt: InkPoint, isHeadContact: boolean) => {
    const arr = allAttackersOnTarget.get(targetId) ?? [];
    if (!arr.some((x) => x.attackerIdx === attackerIdx)) {
      arr.push({ attackerIdx, hitPt, isHeadContact });
      allAttackersOnTarget.set(targetId, arr);
    }
  };

  for (let i = 0; i < movedStreams.length; i++) {
    const a = movedStreams[i];
    if (a.troops < 0.5 || (a.departDelayDays ?? 0) > 0 || isStreamHiddenAmbush(a)) continue;
    const aMetrics = computeStreamVisualMetrics(a);
    const aHead = a.trail[a.trail.length - 1];
    if (!aHead) continue;

    for (let j = 0; j < movedStreams.length; j++) {
      if (i === j) continue;
      const b = movedStreams[j];
      if (b.troops < 0.5 || a.faction === b.faction || (b.departDelayDays ?? 0) > 0 || isStreamHiddenAmbush(b)) continue;
      const bMetrics = computeStreamVisualMetrics(b);
      const bHead = b.trail[b.trail.length - 1];
      if (!bHead) continue;

      const contactDist = (aMetrics.widthPct + bMetrics.widthPct) * 0.36;

      // Supply stream interception
      if (b.role === 'supply' && a.role === 'combat') {
        const hitSupply = b.trail.some(pt => distPt(aHead, pt) <= contactDist * 1.35);
        if (hitSupply) {
          addDamage(b.id, BASE_BATTLE_RATE * 3.5 * deltaDays, 40 * deltaDays);
          if (b.linkedTargetStreamId) {
            const target = movedStreams.find(x => x.id === b.linkedTargetStreamId);
            if (target && !target.isSupplyCut) {
              target.isSupplyCut = true;
              target.supplyLevel = Math.max(0, target.supplyLevel - 15);
              target.combatFeedback = { kind: 'supply_cut', timer: 1.8, point: { ...aHead } };
              notices.push(`Cắt đứt mạch lương của ${target.name}!`);
              if (b.faction === 'ming') {
                interrogationEvents.push({
                  point: { ...aHead },
                  sourceName: b.name,
                  kind: 'supply_intercept',
                });
              }
            }
          }
          continue;
        }
      }

      if (a.role === 'supply') continue;

      // Rule A (pass 1): Ghi nhận va chạm đầu-đầu; sẽ kiểm tra xem 1 bên có đang nằm trong thế Gọng Kìm hay không ở bước tiếp theo!
      const headDist = distPt(aHead, bHead);
      if (headDist <= contactDist) {
        engagedIds.add(a.id);
        engagedIds.add(b.id);
        registerAttacker(b.id, i, bHead, true);
        if (i < j) {
          headClashes.push({ i, j });
        }
        continue;
      }

      // Rule B (pass 1): Collect all flank/body hits so pincer count is symmetric for both branches
      const aIsSpringingPincer = a.faction === 'lam_son' && (a.pincerSpringTimer ?? 0) > 0;
      if (b.trail.length >= 3 || (aIsSpringingPincer && headDist <= contactDist * 1.25)) {
        let bestDist = Infinity;
        let bestSeg = 0;
        let bestPt = bHead;
        if (b.trail.length >= 3) {
          const bodyEnd = aIsSpringingPincer ? b.trail.length - 1 : b.trail.length - 2;
          for (let k = 0; k < bodyEnd; k++) {
            const { dist, closest } = pointToSegmentDist(aHead, b.trail[k], b.trail[k + 1]);
            if (dist < bestDist) {
              bestDist = dist;
              bestSeg = k + 1;
              bestPt = closest;
            }
          }
        } else {
          bestDist = headDist;
          bestSeg = 0;
          bestPt = bHead;
        }

        if (bestDist <= contactDist * (aIsSpringingPincer ? 1.25 : 1.0)) {
          engagedIds.add(a.id);
          engagedIds.add(b.id);
          registerAttacker(b.id, i, bestPt, false);
          flankersByTarget.set(b.id, (flankersByTarget.get(b.id) ?? 0) + 1);
          flankHits.push({
            attackerIdx: i,
            defenderIdx: j,
            bestSeg,
            bestPt,
            bestDist,
            contactDist,
          });
        }
      }
    }
  }

  // Xác định thế Gọng Kìm tổng hợp (tính cả trường hợp địch quay đầu đối mặt 1 cánh trong khi cánh thứ 2 đang kẹp từ phía khác!)
  const pincerTargets = new Map<string, boolean>();
  for (const [targetId, attackers] of allAttackersOnTarget.entries()) {
    const defender = movedStreams.find((s) => s.id === targetId);
    if (!defender || defender.trail.length === 0) {
      pincerTargets.set(targetId, false);
      continue;
    }

    // Kiểm tra thêm đồng đội đang xông gọng kìm (pincerSpringTimer > 0) tiến sát mục tiêu trong bán kính 1.8%
    const defCenter = defender.trail[Math.floor((defender.trail.length - 1) * 0.5)];
    const effectiveAttackers = [...attackers];
    for (let idx = 0; idx < movedStreams.length; idx++) {
      const cand = movedStreams[idx];
      if (
        cand.faction === defender.faction ||
        cand.role !== 'combat' ||
        cand.troops < 0.5 ||
        (cand.pincerSpringTimer ?? 0) <= 0 ||
        cand.trail.length === 0 ||
        effectiveAttackers.some((a) => a.attackerIdx === idx)
      ) {
        continue;
      }
      const ch = cand.trail[cand.trail.length - 1];
      if (distPt(ch, defCenter) <= 1.8) {
        effectiveAttackers.push({ attackerIdx: idx, hitPt: defCenter, isHeadContact: false });
      }
    }

    if (effectiveAttackers.length < 2) {
      pincerTargets.set(targetId, false);
      continue;
    }
    const combinedTroops = effectiveAttackers.reduce(
      (sum, a) => sum + movedStreams[a.attackerIdx].troops,
      0
    );
    if (combinedTroops < defender.troops * 0.35) {
      pincerTargets.set(targetId, false);
      continue;
    }

    // Nếu cả 2 cánh đều đang trong pha xông lên gọng kìm (pincerSpringTimer > 0) -> xác lập Gọng Kìm ngay!
    const springingCount = effectiveAttackers.filter(
      (a) => (movedStreams[a.attackerIdx].pincerSpringTimer ?? 0) > 0
    ).length;
    if (springingCount >= 2) {
      pincerTargets.set(targetId, true);
      continue;
    }

    const getApproachVec = (entry: { attackerIdx: number; hitPt: InkPoint }): { vx: number; vy: number; len: number } => {
      const att = movedStreams[entry.attackerIdx];
      const head = att.trail[att.trail.length - 1] ?? entry.hitPt;
      let vx = head.x - entry.hitPt.x;
      let vy = head.y - entry.hitPt.y;
      let len = Math.hypot(vx, vy);
      if (len <= 1e-4 && att.trail.length >= 2) {
        const prev = att.trail[att.trail.length - 2];
        vx = prev.x - head.x;
        vy = prev.y - head.y;
        len = Math.hypot(vx, vy);
      }
      return { vx, vy, len };
    };

    const pTail = defender.trail[0];
    const pHead = defender.trail[defender.trail.length - 1];
    const tx = pHead.x - pTail.x;
    const ty = pHead.y - pTail.y;
    const tLen = Math.hypot(tx, ty);
    const nx = tLen > 1e-5 ? -ty / tLen : 0;
    const ny = tLen > 1e-5 ? tx / tLen : 1;

    let hasTruePincer = false;
    for (let x = 0; x < effectiveAttackers.length && !hasTruePincer; x++) {
      const v1 = getApproachVec(effectiveAttackers[x]);
      const side1 = v1.vx * nx + v1.vy * ny;
      for (let y = x + 1; y < effectiveAttackers.length; y++) {
        const v2 = getApproachVec(effectiveAttackers[y]);
        const side2 = v2.vx * nx + v2.vy * ny;
        const oppositeFlanks = side1 * side2 < -1e-6;
        if (v1.len > 1e-4 && v2.len > 1e-4) {
          const dot = (v1.vx / v1.len) * (v2.vx / v2.len) + (v1.vy / v1.len) * (v2.vy / v2.len);
          // Hội tụ >= ~70° (dot <= 0.34) hoặc đánh từ 2 bên mạn đối diện
          if (dot <= 0.34 || (oppositeFlanks && dot <= 0.5)) {
            hasTruePincer = true;
            break;
          }
        } else if (oppositeFlanks) {
          hasTruePincer = true;
          break;
        }
      }
    }
    pincerTargets.set(targetId, hasTruePincer);
  }

  // Rule A (pass 2): Giải quyết các cặp chạm đầu — NẾU 1 bên đang nằm trong thế Gọng Kìm (dù đã quay đầu đối mặt cánh này!), vẫn tính sát thương Gọng Kìm thay vì Đối Đầu thường!
  for (const pair of headClashes) {
    const a = movedStreams[pair.i];
    const b = movedStreams[pair.j];
    const aMetrics = computeStreamVisualMetrics(a);
    const bMetrics = computeStreamVisualMetrics(b);
    const aHead = a.trail[a.trail.length - 1];
    const bHead = b.trail[b.trail.length - 1];
    const aPower = computeEffectivePower(a, aMetrics);
    const bPower = computeEffectivePower(b, bMetrics);
    const aRoutVuln = a.morale <= 15 ? 1.25 : 1.0;
    const bRoutVuln = b.morale <= 15 ? 1.25 : 1.0;
    const aDefMitigation = a.isGarrisonedAtBase ? 0.58 : 1.0;
    const bDefMitigation = b.isGarrisonedAtBase ? 0.58 : 1.0;
    const aRetreatOffense = a.speedMode === 'retreat' ? 0.35 : 1.0;
    const bRetreatOffense = b.speedMode === 'retreat' ? 0.35 : 1.0;

    const bIsPincered = Boolean(pincerTargets.get(b.id));
    const aIsPincered = Boolean(pincerTargets.get(a.id));

    // Nếu địch bị kẹp gọng kìm (dù đã quay đầu sang đánh 1 cánh): cánh này vẫn hưởng thưởng Gọng Kìm, và địch phải chia lực lượng ứng phó nhiều mặt
    const aPincerOffense = bIsPincered
      ? 1.8 * (a.ambushCharge >= 0.75 ? 1.35 : (a.pincerSpringTimer ?? 0) > 0 ? 1.12 : 1.0)
      : 1.0;
    const bPincerOffense = aIsPincered
      ? 1.8 * (b.ambushCharge >= 0.75 ? 1.35 : (b.pincerSpringTimer ?? 0) > 0 ? 1.12 : 1.0)
      : 1.0;
    const bCounterInPincer = bIsPincered ? 0.42 : 1.0;
    const aCounterInPincer = aIsPincered ? 0.42 : 1.0;

    const dmgToB =
      BASE_BATTLE_RATE *
      aRetreatOffense *
      aPincerOffense *
      aCounterInPincer *
      clamp(aPower / Math.max(4, bPower), 0.02, 4.0) *
      clamp(a.troops / Math.max(20, b.troops * 0.25), 0.12, 1.0) *
      (0.65 + aMetrics.density * 0.5) *
      bRoutVuln *
      bDefMitigation *
      deltaDays;
    const dmgToA =
      BASE_BATTLE_RATE *
      bRetreatOffense *
      bPincerOffense *
      bCounterInPincer *
      clamp(bPower / Math.max(4, aPower), 0.02, 4.0) *
      clamp(b.troops / Math.max(20, a.troops * 0.25), 0.12, 1.0) *
      (0.65 + bMetrics.density * 0.5) *
      aRoutVuln *
      aDefMitigation *
      deltaDays;

    const moraleLossB = (dmgToB / Math.max(20, b.troops)) * 180 + (bIsPincered ? 28 : 4) * deltaDays;
    const moraleLossA = (dmgToA / Math.max(20, a.troops)) * 180 + (aIsPincered ? 28 : 4) * deltaDays;

    addDamage(b.id, dmgToB, moraleLossB);
    addDamage(a.id, dmgToA, moraleLossA);

    const midPt = lerpPt(aHead, bHead, 0.5);
    a.combatFeedback = {
      kind: aIsPincered ? 'pincer' : a.isGarrisonedAtBase ? 'fortified' : bIsPincered ? 'pincer' : 'head',
      timer: bIsPincered || aIsPincered ? 1.2 : 0.7,
      point: midPt,
    };
    b.combatFeedback = {
      kind: bIsPincered ? 'pincer' : b.isGarrisonedAtBase ? 'fortified' : aIsPincered ? 'pincer' : 'head',
      timer: bIsPincered || aIsPincered ? 1.2 : 0.7,
      point: midPt,
    };
  }

  // Rule B (pass 2) & Rule C: Apply genuine flank soaking, geometric pincer check, ambush burst, and counter-damage
  for (const hit of flankHits) {
    const a = movedStreams[hit.attackerIdx];
    const b = movedStreams[hit.defenderIdx];
    const aMetrics = computeStreamVisualMetrics(a);
    const bMetrics = computeStreamVisualMetrics(b);
    const aPower = computeEffectivePower(a, aMetrics);
    const bPower = computeEffectivePower(b, bMetrics);
    const aRoutVuln = a.morale <= 15 ? 1.25 : 1.0;
    const bRoutVuln = b.morale <= 15 ? 1.25 : 1.0;

    const totalFlankers = flankersByTarget.get(b.id) ?? 1;
    const isPincer = Boolean(pincerTargets.get(b.id));
    const hasAmbushCharge = a.ambushCharge >= 0.75;
    const hasPincerSpring = (a.pincerSpringTimer ?? 0) > 0;
    const isAmbush = hasAmbushCharge;
    const ambushMul = hasAmbushCharge ? 1.4 : hasPincerSpring ? 1.12 : 1.0;
    const pincerMul = isPincer ? 1.45 : 1.0;
    const baseFlankMul = isPincer ? 1.8 : 1.72;
    const swarmDampening = totalFlankers > 2 ? Math.sqrt(2 / totalFlankers) : 1.0;
    const massScaleAB = clamp(a.troops / Math.max(20, b.troops * 0.25), 0.12, 1.0);

    const powerRatioAB = clamp(aPower / Math.max(4, bPower), 0.02, 3.6);
    const powerRatioBA = clamp(bPower / Math.max(4, aPower), 0.02, 4.0);

    const dmgToB = BASE_BATTLE_RATE * baseFlankMul * powerRatioAB * massScaleAB * swarmDampening * ambushMul * pincerMul * bRoutVuln * deltaDays;
    // Khi địch bị kẹp gọng kìm nhiều hướng, hỏa lực phản kích phải chia đều cho các cánh tấn công
    const counterMul = isPincer ? 0.66 / Math.max(2, totalFlankers) : 0.74;
    const dmgToA = BASE_BATTLE_RATE * counterMul * powerRatioBA * aRoutVuln * deltaDays;

    const moraleLossB = (dmgToB / Math.max(20, b.troops)) * 200 + (isPincer ? 32 : 10) * ambushMul * deltaDays;
    const moraleLossA = (dmgToA / Math.max(20, a.troops)) * 160 + 4 * deltaDays;

    addDamage(b.id, dmgToB, moraleLossB);
    addDamage(a.id, dmgToA, moraleLossA);

    if (isPincer) {
      b.combatFeedback = { kind: 'pincer', timer: 1.3, point: hit.bestPt };
      if (isAmbush) {
        a.ambushCharge = 0.2;
        notices.push(`${a.name} tập kích gọng kìm ${b.name}!`);
      }
    } else if (isAmbush) {
      a.ambushCharge = 0.2;
      a.speedMode = 'normal';
      b.combatFeedback = { kind: 'ambush', timer: 1.5, point: hit.bestPt };
      notices.push(`${a.name} tập kích mạn sườn ${b.name}!`);
    } else {
      b.combatFeedback = { kind: 'flank', timer: 0.9, point: hit.bestPt };
    }

    // Quân Minh tự do quay đầu phản ứng khi bị đánh vào mạn sườn (KHÔNG khóa di chuyển); nếu đã bị 2 cánh kẹp gọng kìm thì việc quay đầu vẫn giữ nguyên thế trận Gọng Kìm ở trên!
    if (b.faction === 'ming' && a.troops >= b.troops * 0.15 && a.trail.length > 0) {
      const aHeadPt = a.trail[a.trail.length - 1];
      const curWp = b.waypoints[0];
      if (!curWp || distPt(curWp, aHeadPt) > 0.15) {
        b.waypoints = prependTacticalWaypoint(b.waypoints, aHeadPt);
      }
    }

    // Rule C: Piercing split requires substantial mass (>=45% of defender or pincer) + higher density
    if (
      b.trail.length >= 6 &&
      b.troops >= 80 &&
      (a.troops >= b.troops * 0.45 || isPincer) &&
      aMetrics.density > bMetrics.density * 1.15 &&
      hit.bestDist <= hit.contactDist * 0.65 &&
      !pendingSplits.some(p => p.targetId === b.id)
    ) {
      pendingSplits.push({ targetId: b.id, segIdx: hit.bestSeg, attackerId: a.id });
    }
  }

  // Rule D: Trapped / Blocked retreat check
  for (const s of movedStreams) {
    if (!engagedIds.has(s.id) || s.troops < 0.5) continue;
    const enemies = movedStreams.filter(e => e.faction !== s.faction && e.troops >= 0.5);
    if (isRetreatBlocked(s, enemies, getTerrainAt)) {
      s.isTrapped = true;
      addDamage(s.id, BASE_BATTLE_RATE * 0.65 * deltaDays, 18 * deltaDays);
      if (!s.combatFeedback) {
        const tail = s.trail[0] ?? { x: 50, y: 50 };
        s.combatFeedback = { kind: 'trapped', timer: 1.1, point: tail };
      }
    }
  }

  // Apply accumulated troop & morale losses (keep float precision so 50ms ticks never truncate to 0!)
  const nextStreams: InkStream[] = [];
  for (const s of movedStreams) {
    const acc = damageAcc.get(s.id);
    if (acc) {
      s.troops = Math.max(0, s.troops - acc.troopLoss);
      s.morale = clamp(s.morale - acc.moraleLoss, 0, 100);
    }
    if (s.troops >= 0.5) {
      nextStreams.push(s);
    } else if (s.role === 'combat' || s.role === 'decoy') {
      notices.push(`${s.name} đã tan rã hoàn toàn.`);
      if (s.faction === 'ming' && (s.role === 'decoy' || Boolean(s.parentStreamId))) {
        const pt = s.trail[s.trail.length - 1] ?? { x: 55.6, y: 48.1 };
        interrogationEvents.push({
          point: { ...pt },
          sourceName: s.name,
          kind: 'branch_wiped',
        });
      }
    }
  }

  // Execute body splits
  for (const sp of pendingSplits) {
    const idx = nextStreams.findIndex(s => s.id === sp.targetId);
    if (idx === -1) continue;
    const res = splitInkStreamAtIndex(nextStreams[idx], sp.segIdx, sp.attackerId.slice(-4));
    if (res) {
      nextStreams.splice(idx, 1, res[0], res[1]);
      notices.push(`Đội hình ${res[0].name} bị chẻ làm đôi!`);
    }
  }

  // Tự động hợp lưu 2 đoàn quân Minh đi rất sát nhau (<= 0.36%) để tránh phân tán lực lượng yếu
  const mergedMingSkip = new Set<string>();
  const finalStreams: InkStream[] = [];
  for (let i = 0; i < nextStreams.length; i++) {
    const cur = nextStreams[i];
    if (mergedMingSkip.has(cur.id)) continue;
    if (
      cur.faction === 'ming' &&
      cur.role === 'combat' &&
      cur.troops >= 0.5 &&
      (cur.departDelayDays ?? 0) <= 0 &&
      cur.trail.length > 0
    ) {
      let acc = cur;
      const headA = acc.trail[acc.trail.length - 1];
      for (let j = i + 1; j < nextStreams.length; j++) {
        const other = nextStreams[j];
        if (mergedMingSkip.has(other.id)) continue;
        if (
          other.faction !== 'ming' ||
          other.role !== 'combat' ||
          other.troops < 0.5 ||
          (other.departDelayDays ?? 0) > 0 ||
          other.trail.length === 0
        ) {
          continue;
        }
        // Không gộp ngay khoảnh khắc vừa bị chẻ đôi bởi Lam Sơn
        if (other.combatFeedback?.kind === 'split' || acc.combatFeedback?.kind === 'split') {
          continue;
        }
        const headB = other.trail[other.trail.length - 1];
        if (distPt(headA, headB) <= 0.36) {
          const primary = acc.troops >= other.troops ? acc : other;
          const secondary = acc.troops >= other.troops ? other : acc;
          acc = mergeInkStreams(primary, secondary);
          mergedMingSkip.add(other.id);
        }
      }
      finalStreams.push(acc);
    } else {
      finalStreams.push(cur);
    }
  }

  return { streams: finalStreams, notices, interrogationEvents };
}

export function generateTargetedMingRaidCampaign(
  cities: CityNode[],
  sourceCityId: string,
  targetCityId: string,
  raidTroops: number,
  totalDays: number,
  dateLabel: string,
  districts: DistrictInfo[],
  seed: number,
  departDelayDays: number,
  mode: WarRoomScenarioMode
): { plan: MingCampaignPlan; streams: InkStream[]; initialClue: IntelClue } {
  const rng = seededRandom(seed);
  const sourceCity =
    cities.find((c) => c.id === sourceCityId) ||
    cities.find((c) => c.faction === 'ming' && c.troops > 0) ||
    cities[cities.length - 1];
  const targetCity =
    cities.find((c) => c.id === targetCityId) ||
    cities.find((c) => c.id === 'lam_son') ||
    cities[0];

  const doctrines: MingDoctrine[] =
    mode === 'raid_evacuate'
      ? ['supply_march', 'blitz']
      : ['pincer', 'feint_flank', 'supply_march', 'blitz'];
  const doctrine = doctrines[Math.floor(rng() * doctrines.length)];
  const generalName = MING_GENERALS[Math.floor(rng() * MING_GENERALS.length)];
  const initialTroops = Math.max(80, Math.round(raidTroops));

  const srcPt: InkPoint = { x: sourceCity.x, y: sourceCity.y };
  const tgtPt: InkPoint = { x: targetCity.x, y: targetCity.y };
  const midPt = lerpPt(srcPt, tgtPt, 0.5);
  const offsetX = (rng() - 0.5) * 1.1;
  const offsetY = (rng() - 0.5) * 1.1;
  const waypointMid: InkPoint = {
    x: clamp(midPt.x + offsetX, 5, 95),
    y: clamp(midPt.y + offsetY, 5, 95),
  };

  const midDistrict = findDistrictForCoord(waypointMid.x, waypointMid.y, districts)?.name || 'Vùng trung du';
  const srcDistrict = findDistrictForCoord(srcPt.x, srcPt.y, districts)?.name || sourceCity.name;
  const campaignId = `ming_raid_${sourceCity.id}_${seed}`;
  const mainStreamId = `ink_ming_${campaignId}_main`;

  const offsetBase = Math.max(0, departDelayDays);
  const events: MingPlanEvent[] = [
    {
      id: `${campaignId}_ev_depart`,
      kind: 'depart',
      triggerDayOffset: offsetBase,
      pos: srcPt,
      districtName: srcDistrict,
      triggered: offsetBase <= 0,
      summary: `Tướng ${generalName} dẫn ${initialTroops} quân từ ${sourceCity.name} tiến đánh ${targetCity.name}.`,
    },
  ];

  // Chỉ lên phương án tách nhánh nếu lực lượng Minh đủ áp đảo (>= 700 quân), không mặc định tự chia yếu lực lượng
  if (
    mode !== 'raid_evacuate' &&
    initialTroops >= 700 &&
    (doctrine === 'pincer' || doctrine === 'feint_flank')
  ) {
    events.push({
      id: `${campaignId}_ev_split`,
      kind: doctrine === 'pincer' ? 'split' : 'feint',
      triggerDayOffset: offsetBase + 1.8,
      pos: waypointMid,
      districtName: midDistrict,
      triggered: false,
      summary:
        doctrine === 'pincer'
          ? `Quân Minh cân nhắc tách cánh tại ${midDistrict}.`
          : `Quân Minh cân nhắc tung cánh nghi binh tại ${midDistrict}.`,
    });
  }

  events.push({
    id: `${campaignId}_ev_supply`,
    kind: 'launch_supply',
    triggerDayOffset: offsetBase + (mode === 'raid_evacuate' ? 0.5 : 0.75),
    pos: srcPt,
    districtName: srcDistrict,
    triggered: false,
    summary: `Đoàn vận lương rời ${sourceCity.name} tiếp tế cho cánh quân ${generalName}.`,
  });

  const mainStream: InkStream = {
    id: mainStreamId,
    name: `Quân Minh ${sourceCity.name} (${generalName})`,
    faction: 'ming',
    role: 'combat',
    troops: initialTroops,
    maxTroops: initialTroops,
    morale: 95,
    supplyLevel: 92,
    stamina: 100,
    formMode: doctrine === 'blitz' ? 'narrow' : 'balanced',
    speedMode: doctrine === 'blitz' ? 'fast' : 'normal',
    trail: [srcPt],
    waypoints: [waypointMid, tgtPt],
    ambushCharge: 0,
    isSupplyCut: false,
    isTrapped: false,
    departDelayDays: offsetBase,
  };

  const plan: MingCampaignPlan = {
    id: campaignId,
    generalName,
    doctrine,
    sourceCityId: sourceCity.id,
    targetCityId: targetCity.id,
    targetPos: tgtPt,
    initialTroops,
    startTotalDays: totalDays,
    startDateLabel: dateLabel,
    active: true,
    events,
    mainStreamId,
  };

  const clueTitle =
    mode === 'raid_intercept'
      ? `${generalName} tập kết tại ${sourceCity.name}`
      : mode === 'raid_defense'
      ? `${generalName} từ ${sourceCity.name} tiến công`
      : `${generalName} từ ${sourceCity.name} tiến vào Lam Sơn`;

  const clueBody =
    mode === 'raid_intercept'
      ? `${initialTroops} quân · xuất phát sau ${offsetBase.toFixed(0)} ngày.`
      : `${initialTroops} quân · hướng ${midDistrict}.`;

  const initialClue: IntelClue = {
    id: `clue_${campaignId}_init`,
    createdDayLabel: dateLabel,
    kind: 'forecast',
    title: clueTitle,
    body: clueBody,
    targetPos: srcPt,
    districtName: srcDistrict,
    decoded: false,
    sourceEventId: events[0].id,
  };

  return { plan, streams: [mainStream], initialClue };
}

export function generateDynamicMingCampaign(
  cities: CityNode[],
  totalDays: number,
  dateLabel: string,
  districts: DistrictInfo[],
  seed: number
): { plan: MingCampaignPlan; streams: InkStream[]; initialClue: IntelClue } {
  const rng = seededRandom(seed);
  const mingCities = cities.filter(c => c.faction === 'ming' && c.troops > 0);
  const lamSonBase =
    cities.find(c => c.id === 'lam_son') ||
    cities.find(c => c.faction === 'lam_son') ||
    cities[0];

  const sourceCity =
    mingCities.length > 0
      ? mingCities[Math.floor(rng() * mingCities.length)]
      : cities[cities.length - 1];

  const doctrines: MingDoctrine[] = ['pincer', 'feint_flank', 'supply_march', 'blitz'];
  const doctrine = doctrines[Math.floor(rng() * doctrines.length)];
  const generalName = MING_GENERALS[Math.floor(rng() * MING_GENERALS.length)];
  const initialTroops = 1600 + Math.floor(rng() * 1400);

  const srcPt: InkPoint = { x: sourceCity.x, y: sourceCity.y };
  const tgtPt: InkPoint = { x: lamSonBase.x, y: lamSonBase.y };
  const midPt = lerpPt(srcPt, tgtPt, 0.48);
  const offsetX = (rng() - 0.5) * 1.8;
  const offsetY = (rng() - 0.5) * 1.8;
  const waypointMid: InkPoint = {
    x: clamp(midPt.x + offsetX, 5, 95),
    y: clamp(midPt.y + offsetY, 5, 95),
  };

  const midDistrict = findDistrictForCoord(waypointMid.x, waypointMid.y, districts)?.name || 'Vùng trung du';
  const srcDistrict = findDistrictForCoord(srcPt.x, srcPt.y, districts)?.name || sourceCity.name;
  const campaignId = `ming_camp_${seed}_${Math.floor(rng() * 1000)}`;
  const mainStreamId = `ink_ming_${campaignId}_main`;

  const events: MingPlanEvent[] = [
    {
      id: `${campaignId}_ev_depart`,
      kind: 'depart',
      triggerDayOffset: 0,
      pos: srcPt,
      districtName: srcDistrict,
      triggered: true,
      summary: `Tướng ${generalName} dẫn ${initialTroops} quân rời ${sourceCity.name}.`,
    },
  ];

  if (doctrine === 'supply_march') {
    events.push({
      id: `${campaignId}_ev_camp`,
      kind: 'camp_wait_supply',
      triggerDayOffset: 2.2,
      pos: waypointMid,
      districtName: midDistrict,
      triggered: false,
      summary: `Quân Minh giảm tốc, hạ trại tại địa phận ${midDistrict} chờ đoàn vận lương.`,
    });
    events.push({
      id: `${campaignId}_ev_supply`,
      kind: 'launch_supply',
      triggerDayOffset: 2.5,
      pos: srcPt,
      districtName: srcDistrict,
      triggered: false,
      summary: `Đoàn vận lương rời ${sourceCity.name} tiến về ${midDistrict} tiếp tế chủ lực.`,
    });
  } else if (doctrine === 'pincer' || doctrine === 'feint_flank') {
    events.push({
      id: `${campaignId}_ev_split`,
      kind: doctrine === 'pincer' ? 'split' : 'feint',
      triggerDayOffset: 1.8,
      pos: waypointMid,
      districtName: midDistrict,
      triggered: false,
      summary:
        doctrine === 'pincer'
          ? `Quân Minh tách đôi tại ${midDistrict} lập thế gọng kìm.`
          : `Một cánh nghi binh trải rộng tách ra tại ${midDistrict} đánh lạc hướng.`,
    });
  }

  // Every campaign (not just supply_march) dispatches a slender golden supply convoy behind the main column
  if (doctrine !== 'supply_march') {
    events.push({
      id: `${campaignId}_ev_supply`,
      kind: 'launch_supply',
      triggerDayOffset: 0.35,
      pos: srcPt,
      districtName: srcDistrict,
      triggered: false,
      summary: `Đoàn vận lương rời ${sourceCity.name} tiếp tế theo sau chủ lực ${generalName}.`,
    });
  }

  events.push({
    id: `${campaignId}_ev_assault`,
    kind: 'assault',
    triggerDayOffset: 5.5,
    pos: tgtPt,
    districtName: lamSonBase.name,
    triggered: false,
    summary: `Chủ lực ${generalName} áp sát đánh thẳng vào ${lamSonBase.name}.`,
  });

  const mainStream: InkStream = {
    id: mainStreamId,
    name: `Quân Minh (${generalName})`,
    faction: 'ming',
    role: 'combat',
    troops: initialTroops,
    maxTroops: initialTroops,
    morale: 95,
    supplyLevel: 90,
    stamina: 100,
    formMode: doctrine === 'blitz' ? 'narrow' : 'balanced',
    speedMode: doctrine === 'blitz' ? 'fast' : 'normal',
    trail: [srcPt],
    waypoints: [waypointMid, tgtPt],
    ambushCharge: 0,
    isSupplyCut: false,
    isTrapped: false,
  };

  const plan: MingCampaignPlan = {
    id: campaignId,
    generalName,
    doctrine,
    sourceCityId: sourceCity.id,
    targetCityId: lamSonBase.id,
    targetPos: tgtPt,
    initialTroops,
    startTotalDays: totalDays,
    startDateLabel: dateLabel,
    active: true,
    events,
    mainStreamId,
  };

  const initialClue: IntelClue = {
    id: `clue_${campaignId}_init`,
    createdDayLabel: dateLabel,
    kind: 'forecast',
    title: `Mật báo: ${generalName} điều binh từ ${sourceCity.name}`,
    body: `Quân Minh nghi ngờ nghĩa quân rục rịch khởi nghĩa, cử tướng ${generalName} cầm ${initialTroops} quân xuất phát ngày ${dateLabel} hướng về ${midDistrict}.`,
    targetPos: srcPt,
    districtName: srcDistrict,
    decoded: false,
    sourceEventId: events[0].id,
  };

  return { plan, streams: [mainStream], initialClue };
}

export function advanceMingCampaign(
  plan: MingCampaignPlan,
  streams: InkStream[],
  currentTotalDays: number,
  districts: DistrictInfo[]
): { plan: MingCampaignPlan; streams: InkStream[]; triggeredEvents: MingPlanEvent[] } {
  if (!plan.active) return { plan, streams, triggeredEvents: [] };
  const elapsed = currentTotalDays - plan.startTotalDays;
  const nextEvents = plan.events.map(ev => ({ ...ev }));
  let nextStreams = [...streams];
  const triggeredEvents: MingPlanEvent[] = [];
  let supplyStreamId = plan.supplyStreamId;
  let branchStreamId = plan.branchStreamId;

  for (const ev of nextEvents) {
    if (ev.triggered || elapsed < ev.triggerDayOffset) continue;
    ev.triggered = true;
    triggeredEvents.push(ev);

    const mainIdx = nextStreams.findIndex(s => s.id === plan.mainStreamId);
    if (mainIdx === -1) continue;
    const main = nextStreams[mainIdx];

    if (ev.kind === 'camp_wait_supply') {
      nextStreams[mainIdx] = {
        ...main,
        speedMode: 'slow',
        supplyLevel: Math.min(main.supplyLevel, 55),
      };
    } else if (ev.kind === 'launch_supply') {
      const mainHead = main.trail[main.trail.length - 1] ?? ev.pos;
      const supId = `ink_ming_${plan.id}_supply`;
      supplyStreamId = supId;
      nextStreams.push({
        id: supId,
        name: `Mạch Lương Minh (${plan.generalName})`,
        faction: 'ming',
        role: 'supply',
        troops: 220,
        maxTroops: 220,
        morale: 80,
        supplyLevel: 100,
        stamina: 100,
        formMode: 'narrow',
        speedMode: 'normal',
        trail: [{ ...ev.pos }],
        waypoints: [{ ...mainHead }, { ...plan.targetPos }],
        ambushCharge: 0,
        isSupplyCut: false,
        linkedTargetStreamId: main.id,
        isTrapped: false,
      });
    } else if (ev.kind === 'split' || ev.kind === 'feint') {
      // AI thông minh: chỉ tách nhánh khi chủ lực Minh đủ đông (>= 650) VÀ vượt trội hơn lực lượng Lam Sơn đang hiện diện (>= 1.5x)
      const visibleLamSonTroops = nextStreams
        .filter((s) => s.faction === 'lam_son' && s.role === 'combat' && s.troops > 0 && s.speedMode !== 'ambush')
        .reduce((sum, s) => sum + s.troops, 0);
      const shouldSplit =
        main.troops >= 650 &&
        (visibleLamSonTroops === 0 || main.troops >= visibleLamSonTroops * 1.5);
      if (shouldSplit) {
        const mainHead = main.trail[main.trail.length - 1] ?? ev.pos;
        const flankPt: InkPoint = {
          x: clamp((mainHead.x + plan.targetPos.x) * 0.5 + 1.35, 5, 95),
          y: clamp((mainHead.y + plan.targetPos.y) * 0.5 - 1.1, 5, 95),
        };
        const isFeint = ev.kind === 'feint';
        const splitRes = splitInkStream(main, isFeint ? 0.25 : 0.4, [flankPt, plan.targetPos]);
        if (splitRes) {
          const [updatedMain, branch] = splitRes;
          branch.role = isFeint ? 'decoy' : 'combat';
          branch.formMode = isFeint ? 'wide' : 'narrow';
          branch.name = isFeint
            ? `Nghi Binh (${plan.generalName})`
            : `Cánh Tạt Sườn (${plan.generalName})`;
          branchStreamId = branch.id;
          nextStreams[mainIdx] = updatedMain;
          nextStreams.push(branch);
          ev.districtName =
            findDistrictForCoord(flankPt.x, flankPt.y, districts)?.name || ev.districtName;
        }
      }
    } else if (ev.kind === 'assault') {
      nextStreams[mainIdx] = {
        ...main,
        speedMode: 'fast',
        formMode: 'narrow',
      };
    }
  }

  // Keep active supply streams continuously tracking the moving main army head
  if (supplyStreamId) {
    const supIdx = nextStreams.findIndex(s => s.id === supplyStreamId && s.troops > 0);
    const mainNow = nextStreams.find(s => s.id === plan.mainStreamId && s.troops > 0);
    if (supIdx !== -1 && mainNow && mainNow.trail.length > 0) {
      const mHead = mainNow.trail[mainNow.trail.length - 1];
      nextStreams[supIdx] = {
        ...nextStreams[supIdx],
        waypoints: [{ ...mHead }],
      };
    }
  }

  return {
    plan: { ...plan, events: nextEvents, supplyStreamId, branchStreamId },
    streams: nextStreams,
    triggeredEvents,
  };
}

export function generateLiveIntelClue(
  plan: MingCampaignPlan,
  streams: InkStream[],
  currentDateLabel: string,
  existingSourceEventIds: Set<string>,
  districts: DistrictInfo[]
): IntelClue | null {
  // Prefer newly triggered or imminent plan events not yet reported
  const candidate =
    plan.events.find(ev => ev.triggered && !existingSourceEventIds.has(ev.id)) ||
    plan.events.find(ev => !existingSourceEventIds.has(ev.id));

  if (candidate) {
    const kindMap = {
      depart: 'forecast',
      camp_wait_supply: 'camp_supply',
      launch_supply: 'camp_supply',
      split: 'split_hint',
      feint: 'split_hint',
      assault: 'movement',
    } as const;

    const titleMap = {
      depart: `Khởi binh từ ${candidate.districtName}`,
      camp_wait_supply: `Quân Minh hạ trại chờ lương ở ${candidate.districtName}`,
      launch_supply: `Phát hiện đoàn vận lương từ ${candidate.districtName}`,
      split: `Dấu hiệu tách nhánh tại ${candidate.districtName}`,
      feint: `Dấu hiệu nghi binh tại ${candidate.districtName}`,
      assault: `Chủ lực Minh áp sát ${candidate.districtName}`,
    } as const;

    return {
      id: `clue_${Date.now().toString(36)}_${Math.floor(Math.random() * 9999)}`,
      createdDayLabel: currentDateLabel,
      kind: kindMap[candidate.kind],
      title: titleMap[candidate.kind],
      body: `${candidate.summary} (Tin thu ngày ${currentDateLabel})`,
      targetPos: { ...candidate.pos },
      districtName: candidate.districtName,
      decoded: false,
      sourceEventId: candidate.id,
    };
  }

  // Otherwise generate a live movement clue from current Ming stream head
  const mingCombat = streams.find(s => s.faction === 'ming' && s.troops > 0);
  if (!mingCombat || mingCombat.trail.length === 0) return null;
  const head = mingCombat.trail[mingCombat.trail.length - 1];
  const distName = findDistrictForCoord(head.x, head.y, districts)?.name || 'Biên giới';
  return {
    id: `clue_live_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
    createdDayLabel: currentDateLabel,
    kind: 'movement',
    title: `Dấu vết ${mingCombat.name} qua ${distName}`,
    body: `Thám mã phát hiện vệt hành quân khoảng ${Math.round(mingCombat.troops)} quân đang ${
      mingCombat.speedMode === 'slow' ? 'đi chậm' : mingCombat.speedMode === 'fast' ? 'hành quân gấp' : 'tiến bước'
    } qua địa phận ${distName} ngày ${currentDateLabel}.`,
    targetPos: { ...head },
    districtName: distName,
    decoded: false,
  };
}

export function decodeClueToFragment(
  clue: IntelClue,
  streams: InkStream[],
  dateLabel: string,
  initialDropPos?: InkPoint
): MapIntelFragment {
  // Lát cắt bản đồ 2D nhỏ gọn tỷ lệ ~3:2 (vì MAP_COORD_H = 2 * MAP_COORD_W -> 1.05 x 0.36 ~ 86x59px ở zoom 4)
  const isLargerKind = clue.kind === 'camp_supply' || clue.kind === 'interrogation';
  const widthPct = isLargerKind ? 1.15 : 1.02;
  const heightPct = isLargerKind ? 0.4 : 0.36;
  const radiusPct = Math.max(widthPct, heightPct) * 0.6;
  const targetCenter = { ...clue.targetPos };
  const snapshotTrails: MapIntelSnapshotTrail[] = [];

  for (const s of streams) {
    if (s.faction !== 'ming' || s.troops <= 0 || s.trail.length === 0) continue;
    const nearPts = s.trail.filter(
      pt =>
        Math.abs(pt.x - targetCenter.x) <= widthPct * 0.85 &&
        Math.abs(pt.y - targetCenter.y) <= heightPct * 0.85
    );
    if (nearPts.length > 0) {
      const m = computeStreamVisualMetrics(s);
      snapshotTrails.push({
        role: s.role,
        points: nearPts.map(p => ({ ...p })),
        widthPct: m.widthPct,
        opacity: clamp(m.density * 0.9, 0.25, 0.9),
      });
    }
  }

  const seed = clue.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 17);
  const angle = ((seed % 360) * Math.PI) / 180;
  const fallbackCenter: InkPoint = {
    x: clamp(targetCenter.x + Math.cos(angle) * 1.4, 8, 92),
    y: clamp(targetCenter.y + Math.sin(angle) * 0.9, 8, 92),
  };

  return {
    id: `frag_${clue.id}`,
    clueId: clue.id,
    label: `${clue.districtName}`,
    capturedDateLabel: dateLabel,
    center: initialDropPos ? { ...initialDropPos } : fallbackCenter,
    targetCenter,
    widthPct,
    heightPct,
    placed: false,
    inTray: true,
    radiusPct,
    seed,
    liveReveal: false,
    snapshotTrails,
  };
}

export function createScoutReportClueAndFragment(
  target: InkPoint,
  streams: InkStream[],
  dateLabel: string,
  districts: DistrictInfo[],
  spawnPos: InkPoint
): { clue: IntelClue; fragment: MapIntelFragment; spottedCount: number } {
  const distName = findDistrictForCoord(target.x, target.y, districts)?.name || 'Tiền duyên';
  const nearbyMing = streams.filter((s) => {
    if (s.faction !== 'ming' || s.troops <= 0 || s.trail.length === 0) return false;
    const head = s.trail[s.trail.length - 1];
    return distPt(head, target) <= 1.85;
  });

  const totalSpotted = Math.round(nearbyMing.reduce((sum, s) => sum + s.troops, 0));
  const hasSupply = nearbyMing.some((s) => s.role === 'supply');
  const clueId = `clue_scout_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`;

  const clue: IntelClue = {
    id: clueId,
    createdDayLabel: dateLabel,
    kind: hasSupply ? 'camp_supply' : 'scout_report',
    title:
      totalSpotted > 0
        ? `${distName}: ~${totalSpotted} địch${hasSupply ? ' + lương' : ''}`
        : `${distName}: đường trống`,
    body:
      totalSpotted > 0
        ? `Phát hiện ~${totalSpotted} quân Minh tại ${distName}.`
        : `Chưa thấy bóng địch tại ${distName}.`,
    targetPos: { ...target },
    districtName: distName,
    decoded: true,
    fragmentId: `frag_${clueId}`,
  };

  const fragment = decodeClueToFragment(clue, streams, dateLabel, spawnPos);
  return { clue, fragment, spottedCount: totalSpotted };
}

export function trySnapFragment(
  frag: MapIntelFragment,
  dropCenter: InkPoint,
  snapTolerancePct = 0.48
): { fragment: MapIntelFragment; snapped: boolean } {
  // Bù tỷ lệ 1:2 theo trục dọc (dy * 2) để nam châm hút đều theo cả 2 chiều trên màn hình
  const dist = Math.hypot(dropCenter.x - frag.targetCenter.x, (dropCenter.y - frag.targetCenter.y) * 2);
  if (dist <= snapTolerancePct) {
    return {
      snapped: true,
      fragment: {
        ...frag,
        center: { ...frag.targetCenter },
        placed: true,
        inTray: false,
        liveReveal: true,
      },
    };
  }
  return {
    snapped: false,
    fragment: {
      ...frag,
      center: { x: clamp(dropCenter.x, 4, 96), y: clamp(dropCenter.y, 4, 96) },
      placed: false,
      inTray: false,
      liveReveal: false,
    },
  };
}
