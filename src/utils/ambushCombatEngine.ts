import type { General } from '../types';
import type { TacticalFormation } from '../types/armyFormation';
import type { AmbushBattleState, RegionCombatUnit } from '../types/region';
import { extractDeployPoolFromFormation } from './siegeCombatEngine';
import {
  computeEliteBonus,
  computeGeneralCombatBonus,
  getUnitCounterMultiplier,
  scaleSquadAtk,
} from './combatModifiers';

const AMBUSH_SQUAD_CONFIG: Record<
  RegionCombatUnit['unitType'],
  { groupSize: number; hpPerSoldier: number; atk: number; range: number; speed: number }
> = {
  swordsman: { groupSize: 20, hpPerSoldier: 14, atk: 20, range: 1.4, speed: 2.3 },
  spearman: { groupSize: 20, hpPerSoldier: 15, atk: 21, range: 1.6, speed: 2.2 },
  archer: { groupSize: 20, hpPerSoldier: 10, atk: 24, range: 5.0, speed: 2.3 },
  cavalry: { groupSize: 15, hpPerSoldier: 20, atk: 28, range: 1.5, speed: 3.5 },
  elephant: { groupSize: 3, hpPerSoldier: 220, atk: 46, range: 1.7, speed: 1.8 },
};

export function createAmbushBattle(
  formation: TacticalFormation,
  districtName: string,
  mingTroops: number,
  opts?: {
    mingFormationId?: string;
    mingSupplyCut?: boolean;
    sourceCityId?: string;
    generals?: General[];
    eliteTroops?: number;
    totalBaseTroops?: number;
  }
): AmbushBattleState {
  const blockedTiles: AmbushBattleState['blockedTiles'] = [];
  // Rừng rậm & vách đá hai bên đường mòn (cột 0..5 và 18..23)
  for (let r = 2; r < 22; r++) {
    for (let c = 0; c < 6; c++) {
      if ((c + r) % 2 === 0) blockedTiles.push({ col: c, row: r, kind: c < 2 ? 'cliff' : 'forest' });
    }
    for (let c = 18; c < 24; c++) {
      if ((c + r) % 2 === 1) blockedTiles.push({ col: c, row: r, kind: c > 21 ? 'cliff' : 'forest' });
    }
  }

  const pool = extractDeployPoolFromFormation(formation);
  const units: RegionCombatUnit[] = [];

  const genBonus = computeGeneralCombatBonus(formation.assignedGeneralIds, opts?.generals);
  const eliteBonus = computeEliteBonus(
    opts?.eliteTroops ?? 0,
    Math.max(1, opts?.totalBaseTroops ?? formation.totalTroops)
  );
  const combatModifiers = {
    atkMul: Number((genBonus.atkMul * eliteBonus.atkMul).toFixed(3)),
    hpMul: Number((genBonus.hpMul * eliteBonus.hpMul).toFixed(3)),
  };

  const spawnLamSon = (unitType: RegionCombatUnit['unitType'], totalCount: number, baseX: number, baseZ: number) => {
    if (totalCount <= 0) return;
    const cfg = AMBUSH_SQUAD_CONFIG[unitType];
    let remaining = totalCount;
    let squadIdx = 0;
    while (remaining > 0) {
      const count = Math.min(cfg.groupSize, remaining);
      remaining -= count;
      const offsetX = ((squadIdx % 3) - 1) * 1.4;
      const offsetZ = Math.floor(squadIdx / 3) * 1.1;
      const squadHp = Math.round(count * cfg.hpPerSoldier * combatModifiers.hpMul);
      const scaleRatio = Math.max(0.4, count / cfg.groupSize);
      units.push({
        id: `ls_amb_${unitType}_${squadIdx}`,
        faction: 'lam_son',
        unitType,
        x: Math.max(6.2, Math.min(17.8, baseX + offsetX)),
        z: Math.max(16, Math.min(22.5, baseZ + offsetZ)),
        hp: squadHp,
        maxHp: squadHp,
        atk: Math.max(8, Math.round(cfg.atk * scaleRatio * combatModifiers.atkMul)),
        range: cfg.range,
        speed: cfg.speed,
        attackCooldown: 0,
        soldiers: count,
        maxSoldiers: count,
      });
      squadIdx += 1;
    }
  };

  spawnLamSon('cavalry', pool.cavalry, 12, 18.2);
  spawnLamSon('swordsman', pool.swordsman, 10.5, 19.4);
  spawnLamSon('spearman', pool.spearman, 13.5, 19.4);
  spawnLamSon('archer', pool.archer, 12, 21.0);
  spawnLamSon('elephant', pool.elephant, 9.5, 20.2);

  const supplyCutMul = opts?.mingSupplyCut ? 0.75 : 1.0;
  const mingGroups = Math.min(8, Math.max(2, Math.ceil(mingTroops / 60)));
  const perGroup = Math.max(10, Math.round(mingTroops / mingGroups));
  for (let i = 0; i < mingGroups; i++) {
    const isLeft = i % 2 === 0;
    const ut: RegionCombatUnit['unitType'] = i % 4 === 0 ? 'spearman' : i % 3 === 0 ? 'archer' : 'swordsman';
    const baseHp = Math.round(perGroup * 10 * (opts?.mingSupplyCut ? 0.8 : 1.0));
    units.push({
      id: `ming_amb_${i}`,
      faction: 'ming',
      unitType: ut,
      x: isLeft ? 6.5 : 17.5,
      z: 6 + Math.floor(i / 2) * 3.5,
      hp: baseHp,
      maxHp: baseHp,
      atk: Math.max(6, Math.round((ut === 'archer' ? 20 : 18) * supplyCutMul)),
      range: ut === 'archer' ? 4.8 : 1.3,
      speed: opts?.mingSupplyCut ? 1.7 : 2.0,
      attackCooldown: 0,
      soldiers: perGroup,
      maxSoldiers: perGroup,
    });
  }

  return {
    id: `ambush_${Date.now()}`,
    formationId: formation.id,
    districtName,
    gridSize: 24,
    blockedTiles,
    exitZone: { minCol: 9, maxCol: 14, minRow: 0, maxRow: 2 },
    units,
    selectedUnitId: units.find((u) => u.faction === 'lam_son')?.id || null,
    moveTargets: {},
    status: 'fighting',
    elapsedSeconds: 0,
    mingFormationId: opts?.mingFormationId,
    mingSupplyCut: Boolean(opts?.mingSupplyCut),
    sourceCityId: opts?.sourceCityId,
    combatModifiers,
  };
}

function tryMoveWithObstacles(
  u: RegionCombatUnit,
  dx: number,
  dz: number,
  blockedSet: Set<string>,
  gridSize: number
): void {
  const clampCoord = (v: number) => Math.max(0.5, Math.min(gridSize - 0.5, v));
  const isBlocked = (x: number, z: number) => blockedSet.has(`${Math.floor(x)},${Math.floor(z)}`);

  const nx = clampCoord(u.x + dx);
  const nz = clampCoord(u.z + dz);
  if (!isBlocked(nx, nz)) {
    u.x = nx;
    u.z = nz;
    return;
  }
  if (!isBlocked(nx, u.z)) {
    u.x = nx;
    return;
  }
  if (!isBlocked(u.x, nz)) {
    u.z = nz;
  }
}

export function stepAmbushBattle(state: AmbushBattleState, dt: number): AmbushBattleState {
  if (state.status !== 'fighting') return state;

  const blockedSet = new Set(state.blockedTiles.map((t) => `${t.col},${t.row}`));
  const gs = state.gridSize || 24;
  const units = state.units.map((u) => ({ ...u, attackCooldown: Math.max(0, u.attackCooldown - dt) }));

  for (const u of units) {
    if (u.hp <= 0) continue;

    // Tìm kẻ địch gần nhất
    let nearestEnemy: RegionCombatUnit | null = null;
    let bestDist = Infinity;
    for (const other of units) {
      if (other.faction === u.faction || other.hp <= 0) continue;
      const d = Math.hypot(other.x - u.x, other.z - u.z);
      if (d < bestDist) {
        bestDist = d;
        nearestEnemy = other;
      }
    }

    if (u.faction === 'lam_son') {
      const target = state.moveTargets[u.id];
      if (target) {
        const dTarget = Math.hypot(target.x - u.x, target.z - u.z);
        if (dTarget > 0.35) {
          const step = Math.min(dTarget, u.speed * dt);
          tryMoveWithObstacles(
            u,
            ((target.x - u.x) / dTarget) * step,
            ((target.z - u.z) / dTarget) * step,
            blockedSet,
            gs
          );
        }
      }
      if (nearestEnemy && bestDist <= u.range && u.attackCooldown <= 0) {
        const dmg = scaleSquadAtk(u.atk, u.soldiers, u.maxSoldiers) * getUnitCounterMultiplier(u.unitType, nearestEnemy.unitType);
        nearestEnemy.hp = Math.max(0, nearestEnemy.hp - dmg);
        nearestEnemy.soldiers = Math.ceil(
          (nearestEnemy.hp / Math.max(1, nearestEnemy.maxHp)) * nearestEnemy.maxSoldiers
        );
        u.attackCooldown = 0.85;
      }
    } else if (nearestEnemy) {
      if (bestDist <= u.range) {
        if (u.attackCooldown <= 0) {
          const dmg = scaleSquadAtk(u.atk, u.soldiers, u.maxSoldiers) * getUnitCounterMultiplier(u.unitType, nearestEnemy.unitType);
          nearestEnemy.hp = Math.max(0, nearestEnemy.hp - dmg);
          nearestEnemy.soldiers = Math.ceil(
            (nearestEnemy.hp / Math.max(1, nearestEnemy.maxHp)) * nearestEnemy.maxSoldiers
          );
          u.attackCooldown = 0.9;
        }
      } else {
        const step = Math.min(bestDist, u.speed * dt);
        tryMoveWithObstacles(
          u,
          ((nearestEnemy.x - u.x) / bestDist) * step,
          ((nearestEnemy.z - u.z) / bestDist) * step,
          blockedSet,
          gs
        );
      }
    }
  }

  const aliveLS = units.filter((u) => u.faction === 'lam_son' && u.hp > 0);
  const aliveMing = units.filter((u) => u.faction === 'ming' && u.hp > 0);

  const escapedCount = aliveLS.filter(
    (u) =>
      u.x >= state.exitZone.minCol &&
      u.x <= state.exitZone.maxCol + 1 &&
      u.z >= state.exitZone.minRow &&
      u.z <= state.exitZone.maxRow + 1
  ).length;

  let status: AmbushBattleState['status'] = 'fighting';
  if (aliveLS.length === 0) status = 'defeat';
  else if (aliveMing.length === 0) status = 'victory';
  else if (escapedCount >= Math.ceil(aliveLS.length * 0.5) && escapedCount > 0) status = 'escaped';

  return {
    ...state,
    units: aliveLS.concat(aliveMing),
    status,
    elapsedSeconds: state.elapsedSeconds + dt,
  };
}
