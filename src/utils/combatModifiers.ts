import type { General } from '../types';
import type { BaseBuilding, RegionCombatUnit } from '../types/region';

export type CombatUnitKind = RegionCombatUnit['unitType'];

const UNIT_COUNTER_TABLE: Partial<Record<CombatUnitKind, Partial<Record<CombatUnitKind, number>>>> = {
  spearman: { cavalry: 1.35, elephant: 1.25, swordsman: 0.9 },
  cavalry: { archer: 1.35, swordsman: 1.12, spearman: 0.78 },
  archer: { spearman: 1.22, elephant: 1.18, cavalry: 0.8 },
  swordsman: { spearman: 1.22, archer: 1.15, elephant: 0.82 },
  elephant: { swordsman: 1.3, archer: 1.2, spearman: 0.85 },
};

/** Returns symmetric tactical matchup multiplier (0.78..1.35). */
export function getUnitCounterMultiplier(attacker: CombatUnitKind, defender: CombatUnitKind): number {
  return UNIT_COUNTER_TABLE[attacker]?.[defender] ?? 1.0;
}

/** Aggregates command/martial/intellect of commanding generals into bounded atk/hp multipliers. */
export function computeGeneralCombatBonus(
  generalIds: string[] | undefined,
  generals: General[] | undefined,
): { atkMul: number; hpMul: number } {
  if (!generalIds || generalIds.length === 0 || !generals || generals.length === 0) {
    return { atkMul: 1, hpMul: 1 };
  }
  const active = generals.filter((g) => generalIds.includes(g.id));
  if (active.length === 0) return { atkMul: 1, hpMul: 1 };

  const bestScore = active.reduce((best, g) => {
    const score = (g.stats.command * 0.45 + g.stats.martial * 0.35 + g.stats.intellect * 0.2) / 100;
    return Math.max(best, score);
  }, 0);
  const subBonus = Math.min(0.08, (active.length - 1) * 0.04);
  const clamped = Math.max(0, Math.min(1, bestScore));

  return {
    atkMul: Number((1 + clamped * 0.28 + subBonus).toFixed(3)),
    hpMul: Number((1 + clamped * 0.22 + subBonus * 0.5).toFixed(3)),
  };
}

/** Scales combat bonus by share of elite soldiers in player forces (up to +25% atk, +20% hp). */
export function computeEliteBonus(eliteTroops: number, totalTroops: number): { atkMul: number; hpMul: number } {
  if (eliteTroops <= 0 || totalTroops <= 0) return { atkMul: 1, hpMul: 1 };
  const ratio = Math.max(0, Math.min(1, eliteTroops / totalTroops));
  return {
    atkMul: Number((1 + ratio * 0.25).toFixed(3)),
    hpMul: Number((1 + ratio * 0.2).toFixed(3)),
  };
}

/** Scales squad attack down proportionally as soldiers fall so 1 survivor cannot hit at 100%. */
export function scaleSquadAtk(baseAtk: number, soldiers: number, maxSoldiers: number): number {
  const ratio = maxSoldiers > 0 ? Math.max(0.2, Math.min(1, soldiers / maxSoldiers)) : 1;
  return Math.max(2, baseAtk * (0.25 + 0.75 * ratio));
}

/**
 * Checks whether segment (fromX, fromZ) -> (toX, toZ) crosses an intact wall or gate.
 * Excludes segments whose origin is already overlapping that structure so units can breach it directly.
 */
export function findBlockingWallOrGate(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  buildings: BaseBuilding[],
): BaseBuilding | null {
  const blockers = buildings.filter(
    (b) => b.status !== 'destroyed' && b.hp > 0 && (b.type === 'wall' || b.type === 'gate')
  );
  if (blockers.length === 0) return null;

  const steps = 6;
  const pad = 0.15;
  let closest: BaseBuilding | null = null;
  let bestT = Infinity;

  for (const b of blockers) {
    const minX = b.col - pad;
    const maxX = b.col + b.spanCols + pad;
    const minZ = b.row - pad;
    const maxZ = b.row + b.spanRows + pad;

    for (let s = 1; s <= steps; s++) {
      const t = s / steps;
      const px = fromX + (toX - fromX) * t;
      const pz = fromZ + (toZ - fromZ) * t;
      if (px >= minX && px <= maxX && pz >= minZ && pz <= maxZ) {
        if (t < bestT) {
          bestT = t;
          closest = b;
        }
        break;
      }
    }
  }

  return closest;
}
