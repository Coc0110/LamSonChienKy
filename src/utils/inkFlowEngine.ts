import type { CityNode } from '../types';
import type { TerrainType } from '../types/terrain';
import type { DistrictInfo } from '../types/map';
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
} from '../types/inkWar';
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
  const widthPct = clamp(
    baseWidth * FORM_WIDTH_MULTIPLIER[stream.formMode] * roleFactor,
    0.045,
    0.42
  );

  // Co hẹp = đậm đặc; Trải rộng = mỏng nhạt (tổng lượng mực ~ quân số)
  const rawDensity = troops / Math.max(0.045, widthPct * 8000);
  const density = clamp(rawDensity, 0.15, 1.0);

  let visionRadiusPct = 1.15;
  if (stream.formMode === 'wide') visionRadiusPct += 0.55;
  if (stream.speedMode === 'ambush') visionRadiusPct -= 0.3;
  if (stream.role === 'supply') visionRadiusPct = 0.65;

  const isStealthedAmbush =
    stream.ambushCharge >= 0.75 && stream.speedMode === 'ambush';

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

export function splitInkStream(
  stream: InkStream,
  ratio = 0.4,
  branchWaypoints: InkPoint[] = []
): [InkStream, InkStream] | null {
  if (stream.troops < 40) return null;
  const r = clamp(ratio, 0.15, 0.75);
  const branchTroops = Math.max(10, Math.round(stream.troops * r));
  const remainTroops = Math.max(10, stream.troops - branchTroops);
  const head = stream.trail[stream.trail.length - 1] ?? { x: 50, y: 50 };

  const primary: InkStream = {
    ...stream,
    troops: remainTroops,
  };

  const branch: InkStream = {
    ...stream,
    id: `${stream.id}_branch_${Date.now().toString(36)}_${Math.floor(Math.random() * 999)}`,
    name: `${stream.name} (Nhánh)`,
    formationId: undefined,
    troops: branchTroops,
    maxTroops: branchTroops,
    trail: [{ ...head }],
    waypoints: branchWaypoints.map(p => ({ ...p })),
    parentStreamId: stream.id,
    ambushCharge: 0,
    isTrapped: false,
    combatFeedback: undefined,
  };

  return [primary, branch];
}

export function mergeInkStreams(primary: InkStream, secondary: InkStream): InkStream {
  const total = Math.round(primary.troops + secondary.troops);
  const w1 = primary.troops / Math.max(1, total);
  const w2 = secondary.troops / Math.max(1, total);
  return {
    ...primary,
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
  const routMul = stream.morale <= 15 ? 0.5 : 1.0;
  return (
    Math.pow(Math.max(1, stream.troops), 0.75) *
    (0.45 + 0.55 * metrics.density) *
    (0.4 + 0.6 * (stream.morale / 100)) *
    (0.55 + 0.45 * (stream.supplyLevel / 100)) *
    (0.7 + 0.3 * (stream.stamina / 100)) *
    routMul
  );
}

export interface StepInkStreamsResult {
  streams: InkStream[];
  notices: string[];
}

export function stepInkStreams(
  inputStreams: InkStream[],
  deltaDays: number,
  getTerrainAt: (x: number, y: number) => TerrainType
): StepInkStreamsResult {
  const notices: string[] = [];
  if (deltaDays <= 0 || inputStreams.length === 0) {
    return { streams: inputStreams, notices };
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
    if (a.troops < 0.5 || a.role === 'supply') continue;
    const aHead = a.trail[a.trail.length - 1];
    if (!aHead) continue;
    const aM = computeStreamVisualMetrics(a);
    for (let j = 0; j < inputStreams.length; j++) {
      if (i === j) continue;
      const b = inputStreams[j];
      if (b.troops < 0.5 || a.faction === b.faction || b.role === 'supply') continue;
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
      combatFeedback:
        orig.combatFeedback && orig.combatFeedback.timer > deltaDays
          ? { ...orig.combatFeedback, timer: orig.combatFeedback.timer - deltaDays }
          : undefined,
    };

    const head = s.trail[s.trail.length - 1] ?? { x: 50, y: 50 };
    const terrain = getTerrainAt(head.x, head.y);

    // Supply drain & dry-ink effect when supply is cut
    if (s.isSupplyCut) {
      s.supplyLevel = clamp(s.supplyLevel - deltaDays * 14, 0, 100);
      if (s.supplyLevel <= 25) {
        s.morale = clamp(s.morale - deltaDays * 9, 5, 100);
      }
    } else if (s.role === 'combat') {
      s.supplyLevel = clamp(s.supplyLevel + deltaDays * 2, 0, 100);
    }

    // Ambush charging ONLY in forest/mountain cover when speedMode === 'ambush'
    if (s.speedMode === 'ambush') {
      if (terrain === 'forest' || terrain === 'mountain') {
        s.ambushCharge = clamp(s.ambushCharge + deltaDays * 0.85, 0, 1);
      } else {
        s.ambushCharge = 0;
      }
      s.stamina = clamp(s.stamina + deltaDays * 12, 0, 100);
    } else {
      s.ambushCharge = clamp(s.ambushCharge - deltaDays * 0.15, 0, 1);
      if (s.speedMode === 'fast') {
        s.stamina = clamp(s.stamina - deltaDays * 18, 10, 100);
      } else {
        s.stamina = clamp(s.stamina + deltaDays * 5, 0, 100);
      }
    }

    const eng = engagedInfo.get(s.id);
    // Ming Tactical Awareness: react to non-stealthed Lam Son streams inside Ming's vision instead of walking blindly past
    if (s.faction === 'ming' && s.role === 'combat' && !eng) {
      const sM = computeStreamVisualMetrics(s);
      let closestVisible: { pt: InkPoint; troops: number; dist: number } | null = null;
      let totalSpottedTroops = 0;
      for (const other of inputStreams) {
        if (other.faction !== 'lam_son' || other.role !== 'combat' || other.troops < 0.5) continue;
        const oM = computeStreamVisualMetrics(other);
        const oHead = other.trail[other.trail.length - 1];
        if (!oHead) continue;
        const oTerrain = getTerrainAt(oHead.x, oHead.y);
        if (oM.isStealthedAmbush && (oTerrain === 'forest' || oTerrain === 'mountain')) continue;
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
          // Outnumbered: slow down and shift to balanced defensive posture while facing closest threat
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
    const staminaMul = s.stamina < 25 ? 0.65 : 1.0;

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
        if (dot < 0.15) {
          // Moving away / disengaging: never trap the player!
          combatDragMul = 0.75;
        } else if (eng.dist > eng.contact * 0.55) {
          // Gentle press-in until ink edges deeply overlap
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
          cur = { ...nextWp };
          s.waypoints.shift();
          remaining -= d;
        } else {
          cur = lerpPt(cur, nextWp, remaining / d);
          remaining = 0;
        }
      }
      s.trail = appendTrailHead(s, cur);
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

  const flankHits: FlankHit[] = [];
  const flankersByTarget = new Map<string, number>();
  const pendingSplits: Array<{ targetId: string; segIdx: number; attackerId: string }> = [];
  const engagedIds = new Set<string>();

  for (let i = 0; i < movedStreams.length; i++) {
    const a = movedStreams[i];
    if (a.troops < 0.5) continue;
    const aMetrics = computeStreamVisualMetrics(a);
    const aHead = a.trail[a.trail.length - 1];
    if (!aHead) continue;

    for (let j = 0; j < movedStreams.length; j++) {
      if (i === j) continue;
      const b = movedStreams[j];
      if (b.troops < 0.5 || a.faction === b.faction) continue;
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
            }
          }
          continue;
        }
      }

      if (a.role === 'supply') continue;

      // Rule A: Head-to-Head clash (avoid double counting by doing only when i < j)
      const headDist = distPt(aHead, bHead);
      if (headDist <= contactDist) {
        if (i < j) {
          engagedIds.add(a.id);
          engagedIds.add(b.id);
          const aPower = computeEffectivePower(a, aMetrics);
          const bPower = computeEffectivePower(b, bMetrics);
          const aRoutVuln = a.morale <= 15 ? 1.4 : 1.0;
          const bRoutVuln = b.morale <= 15 ? 1.4 : 1.0;

          const dmgToB =
            BASE_BATTLE_RATE *
            clamp(aPower / Math.max(4, bPower), 0.02, 4.0) *
            clamp(a.troops / Math.max(20, b.troops * 0.25), 0.12, 1.0) *
            (0.65 + aMetrics.density * 0.5) *
            bRoutVuln *
            deltaDays;
          const dmgToA =
            BASE_BATTLE_RATE *
            clamp(bPower / Math.max(4, aPower), 0.02, 4.0) *
            clamp(b.troops / Math.max(20, a.troops * 0.25), 0.12, 1.0) *
            (0.65 + bMetrics.density * 0.5) *
            aRoutVuln *
            deltaDays;

          const moraleLossB = (dmgToB / Math.max(20, b.troops)) * 180 + 4 * deltaDays;
          const moraleLossA = (dmgToA / Math.max(20, a.troops)) * 180 + 4 * deltaDays;

          addDamage(b.id, dmgToB, moraleLossB);
          addDamage(a.id, dmgToA, moraleLossA);

          a.combatFeedback = { kind: 'head', timer: 0.7, point: lerpPt(aHead, bHead, 0.5) };
          b.combatFeedback = { kind: 'head', timer: 0.7, point: lerpPt(aHead, bHead, 0.5) };
        }
        continue;
      }

      // Rule B (pass 1): Collect all flank/body hits so pincer count is symmetric for both branches
      if (b.trail.length >= 3) {
        let bestDist = Infinity;
        let bestSeg = -1;
        let bestPt = bHead;
        const bodyEnd = b.trail.length - 2;
        for (let k = 0; k < bodyEnd; k++) {
          const { dist, closest } = pointToSegmentDist(aHead, b.trail[k], b.trail[k + 1]);
          if (dist < bestDist) {
            bestDist = dist;
            bestSeg = k + 1;
            bestPt = closest;
          }
        }

        if (bestDist <= contactDist) {
          engagedIds.add(a.id);
          engagedIds.add(b.id);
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

  // Rule B (pass 2) & Rule C: Apply genuine flank soaking, geometric pincer check, ambush burst, and counter-damage
  const flankHitsByTarget = new Map<string, FlankHit[]>();
  for (const hit of flankHits) {
    const targetId = movedStreams[hit.defenderIdx].id;
    const arr = flankHitsByTarget.get(targetId) ?? [];
    arr.push(hit);
    flankHitsByTarget.set(targetId, arr);
  }

  const pincerTargets = new Map<string, boolean>();
  for (const [targetId, hits] of flankHitsByTarget.entries()) {
    const defender = movedStreams.find(s => s.id === targetId);
    if (!defender || hits.length < 2) {
      pincerTargets.set(targetId, false);
      continue;
    }
    const combinedFlankTroops = hits.reduce((sum, h) => sum + movedStreams[h.attackerIdx].troops, 0);
    if (combinedFlankTroops < defender.troops * 0.35) {
      pincerTargets.set(targetId, false);
      continue;
    }
    let hasGeometricSpread = false;
    for (let x = 0; x < hits.length && !hasGeometricSpread; x++) {
      const h1 = hits[x];
      const att1 = movedStreams[h1.attackerIdx];
      const head1 = att1.trail[att1.trail.length - 1] ?? h1.bestPt;
      const v1x = head1.x - h1.bestPt.x;
      const v1y = head1.y - h1.bestPt.y;
      const l1 = Math.hypot(v1x, v1y);
      for (let y = x + 1; y < hits.length; y++) {
        const h2 = hits[y];
        if (distPt(h1.bestPt, h2.bestPt) >= 0.06) {
          hasGeometricSpread = true;
          break;
        }
        const att2 = movedStreams[h2.attackerIdx];
        const head2 = att2.trail[att2.trail.length - 1] ?? h2.bestPt;
        const v2x = head2.x - h2.bestPt.x;
        const v2y = head2.y - h2.bestPt.y;
        const l2 = Math.hypot(v2x, v2y);
        if (l1 > 1e-4 && l2 > 1e-4) {
          const dot = (v1x / l1) * (v2x / l2) + (v1y / l1) * (v2y / l2);
          if (dot <= 0.25) {
            hasGeometricSpread = true;
            break;
          }
        }
      }
    }
    pincerTargets.set(targetId, hasGeometricSpread);
  }

  for (const hit of flankHits) {
    const a = movedStreams[hit.attackerIdx];
    const b = movedStreams[hit.defenderIdx];
    const aMetrics = computeStreamVisualMetrics(a);
    const bMetrics = computeStreamVisualMetrics(b);
    const aPower = computeEffectivePower(a, aMetrics);
    const bPower = computeEffectivePower(b, bMetrics);
    const aRoutVuln = a.morale <= 15 ? 1.4 : 1.0;
    const bRoutVuln = b.morale <= 15 ? 1.4 : 1.0;

    const totalFlankers = flankersByTarget.get(b.id) ?? 1;
    const isPincer = Boolean(pincerTargets.get(b.id));
    const aHeadTerrain = getTerrainAt((a.trail[a.trail.length - 1] ?? hit.bestPt).x, (a.trail[a.trail.length - 1] ?? hit.bestPt).y);
    const isAmbush = a.ambushCharge >= 0.75 && (aHeadTerrain === 'forest' || aHeadTerrain === 'mountain');
    const ambushMul = isAmbush ? 1.45 : 1.0;
    const pincerMul = isPincer ? 1.85 : 1.0;
    const baseFlankMul = isPincer ? 2.2 : 2.1;
    const swarmDampening = totalFlankers > 2 ? Math.sqrt(2 / totalFlankers) : 1.0;
    const massScaleAB = clamp(a.troops / Math.max(20, b.troops * 0.25), 0.12, 1.0);

    // Flank attack hits the weak side body (2.1x damage, weak 0.48x counter-fire while un-turned);
    // once Ming's head turns and meets head-to-head (Rule A), full frontal strength crushes a lone small force.
    const powerRatioAB = clamp(aPower / Math.max(4, bPower), 0.02, 3.6);
    const powerRatioBA = clamp(bPower / Math.max(4, aPower), 0.02, 4.0);

    const dmgToB = BASE_BATTLE_RATE * baseFlankMul * powerRatioAB * massScaleAB * swarmDampening * ambushMul * pincerMul * bRoutVuln * deltaDays;
    const counterMul = isPincer ? 0.25 : 0.48;
    const dmgToA = BASE_BATTLE_RATE * counterMul * powerRatioBA * aRoutVuln * deltaDays;

    const moraleLossB = (dmgToB / Math.max(20, b.troops)) * 200 + (isPincer ? 30 : 10) * ambushMul * deltaDays;
    const moraleLossA = (dmgToA / Math.max(20, a.troops)) * 160 + 4 * deltaDays;

    addDamage(b.id, dmgToB, moraleLossB);
    addDamage(a.id, dmgToA, moraleLossA);

    if (isAmbush) {
      a.ambushCharge = 0.2;
      a.speedMode = 'normal';
      b.combatFeedback = { kind: 'ambush', timer: 1.5, point: hit.bestPt };
      notices.push(`${a.name} tập kích mạn sườn ${b.name}!`);
    } else if (isPincer) {
      b.combatFeedback = { kind: 'pincer', timer: 1.3, point: hit.bestPt };
    } else {
      b.combatFeedback = { kind: 'flank', timer: 0.9, point: hit.bestPt };
    }

    // Ming reactive counter-turn: when hit on flank by a single significant attacker (not pincered), turn to fight while preserving goal!
    if (b.faction === 'ming' && !isPincer && a.troops >= b.troops * 0.15 && a.trail.length > 0) {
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
    } else if (s.role === 'combat') {
      notices.push(`${s.name} đã tan rã hoàn toàn.`);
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

  return { streams: nextStreams, notices };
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
      const mainHead = main.trail[main.trail.length - 1] ?? ev.pos;
      const flankPt: InkPoint = {
        x: clamp((mainHead.x + plan.targetPos.x) * 0.5 + 1.4, 5, 95),
        y: clamp((mainHead.y + plan.targetPos.y) * 0.5 - 1.4, 5, 95),
      };
      const isFeint = ev.kind === 'feint';
      const splitRes = splitInkStream(main, isFeint ? 0.25 : 0.45, [flankPt, plan.targetPos]);
      if (splitRes) {
        const [updatedMain, branch] = splitRes;
        branch.role = isFeint ? 'decoy' : 'combat';
        branch.formMode = isFeint ? 'wide' : 'narrow';
        branch.name = isFeint
          ? `Cánh Nghi Binh (${plan.generalName})`
          : `Gọng Kìm (${plan.generalName})`;
        branchStreamId = branch.id;
        nextStreams[mainIdx] = updatedMain;
        nextStreams.push(branch);
        ev.districtName = findDistrictForCoord(flankPt.x, flankPt.y, districts)?.name || ev.districtName;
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
  const widthPct = clue.kind === 'camp_supply' ? 2.8 : 2.4;
  const heightPct = clue.kind === 'camp_supply' ? 2.1 : 1.8;
  const radiusPct = Math.max(widthPct, heightPct) * 0.6;
  const targetCenter = { ...clue.targetPos };
  const snapshotTrails: MapIntelSnapshotTrail[] = [];

  for (const s of streams) {
    if (s.faction !== 'ming' || s.troops <= 0 || s.trail.length === 0) continue;
    const nearPts = s.trail.filter(
      pt =>
        Math.abs(pt.x - targetCenter.x) <= widthPct * 0.6 &&
        Math.abs(pt.y - targetCenter.y) <= heightPct * 0.6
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
    x: clamp(targetCenter.x + Math.cos(angle) * 2.1, 8, 92),
    y: clamp(targetCenter.y + Math.sin(angle) * 1.7, 8, 92),
  };

  return {
    id: `frag_${clue.id}`,
    clueId: clue.id,
    label: `${clue.districtName} (${dateLabel})`,
    capturedDateLabel: dateLabel,
    center: initialDropPos ? { ...initialDropPos } : fallbackCenter,
    targetCenter,
    widthPct,
    heightPct,
    placed: false,
    radiusPct,
    seed,
    liveReveal: false,
    snapshotTrails,
  };
}

export function trySnapFragment(
  frag: MapIntelFragment,
  dropCenter: InkPoint,
  snapTolerancePct = 0.75
): { fragment: MapIntelFragment; snapped: boolean } {
  const dist = distPt(dropCenter, frag.targetCenter);
  if (dist <= snapTolerancePct) {
    return {
      snapped: true,
      fragment: {
        ...frag,
        center: { ...frag.targetCenter },
        placed: true,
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
      liveReveal: false,
    },
  };
}
