import { TACTICAL_UNIT_CONFIGS, type TacticalFormation } from '../types/armyFormation';
import type { General } from '../types';
import type {
  BaseBuilding,
  RegionCombatUnit,
  RegionLayout,
  SiegeBattleState,
} from '../types/region';
import {
  computeEliteBonus,
  computeGeneralCombatBonus,
  findBlockingWallOrGate,
  getUnitCounterMultiplier,
  scaleSquadAtk,
} from './combatModifiers';

type UnitKind = RegionCombatUnit['unitType'];

const UNIT_STATS: Record<UnitKind, { hp: number; atk: number; range: number; speed: number; groupSize: number }> = {
  swordsman: { hp: 220, atk: 24, range: 1.2, speed: 2.3, groupSize: 20 },
  spearman: { hp: 250, atk: 22, range: 1.5, speed: 2.1, groupSize: 20 },
  archer: { hp: 140, atk: 28, range: 5.2, speed: 2.2, groupSize: 20 },
  cavalry: { hp: 320, atk: 34, range: 1.4, speed: 3.6, groupSize: 15 },
  elephant: { hp: 650, atk: 62, range: 1.6, speed: 1.7, groupSize: 3 },
};

export function extractDeployPoolFromFormation(
  formation: TacticalFormation
): Record<UnitKind, number> {
  const pool: Record<UnitKind, number> = {
    swordsman: 0,
    spearman: 0,
    archer: 0,
    cavalry: 0,
    elephant: 0,
  };

  const r = formation.roster;
  const rosterSum = r
    ? (r.swordsman || 0) + (r.spearman || 0) + (r.archer || 0) + (r.cavalry || 0) + (r.elephant || 0)
    : 0;

  if (r && rosterSum > 0) {
    pool.swordsman = Math.max(0, r.swordsman || 0);
    pool.spearman = Math.max(0, r.spearman || 0);
    pool.archer = Math.max(0, r.archer || 0);
    pool.cavalry = Math.max(0, r.cavalry || 0);
    pool.elephant = Math.max(0, r.elephant || 0);
  } else {
    for (const row of formation.grid) {
      for (const cell of row) {
        if (!cell) continue;
        if (cell.row !== cell.rootRow || cell.col !== cell.rootCol) continue;
        const count = (TACTICAL_UNIT_CONFIGS[cell.type]?.cost.combatTroops || 1) * (cell.multiplier || 1);
        if (cell.type === 'swordsman') pool.swordsman += count;
        else if (cell.type === 'spearman') pool.spearman += count;
        else if (cell.type === 'archer') pool.archer += count;
        else if (cell.type === 'cavalry') pool.cavalry += count;
        else if (cell.type === 'elephant') pool.elephant += count;
      }
    }
  }

  const total = pool.swordsman + pool.spearman + pool.archer + pool.cavalry + pool.elephant;
  if (total === 0 && formation.totalTroops > 0) {
    pool.swordsman = Math.ceil(formation.totalTroops * 0.5);
    pool.spearman = Math.floor(formation.totalTroops * 0.3);
    pool.archer = Math.max(0, formation.totalTroops - pool.swordsman - pool.spearman);
  }

  return pool;
}

export function createSiegeBattle(
  targetCityId: string,
  targetCityName: string,
  formation: TacticalFormation,
  enemyLayout: RegionLayout,
  enemyTroops: number,
  combatOpts?: {
    generals?: General[];
    eliteTroops?: number;
    totalBaseTroops?: number;
  }
): SiegeBattleState {
  const clonedLayout: RegionLayout = {
    ...enemyLayout,
    buildings: enemyLayout.buildings.map((b) => ({ ...b })),
  };

  const units: RegionCombatUnit[] = [];
  const gs = enemyLayout.gridSize || 32;
  const center = gs / 2;
  const troopScale = Math.max(1.15, Math.min(5.0, 0.85 + Math.sqrt(Math.max(100, enemyTroops) / 500) * 0.85));
  const garrisonCount = Math.min(18, Math.max(5, Math.round(4 + Math.sqrt(Math.max(100, enemyTroops)) * 0.14)));
  for (let i = 0; i < garrisonCount; i++) {
    const kind: UnitKind = i % 4 === 0 ? 'cavalry' : i % 3 === 0 ? 'archer' : i % 2 === 0 ? 'spearman' : 'swordsman';
    const st = UNIT_STATS[kind];
    const angle = (i / garrisonCount) * Math.PI * 2;
    const radius = i % 2 === 0 ? 5.2 : 8.4;
    const scaledHp = Math.round(st.hp * troopScale);
    const scaledSoldiers = Math.round(st.groupSize * Math.min(2.8, troopScale));
    units.push({
      id: `ming_garrison_${i}`,
      faction: 'ming',
      unitType: kind,
      x: center + Math.cos(angle) * radius,
      z: center + Math.sin(angle) * radius,
      hp: scaledHp,
      maxHp: scaledHp,
      atk: Math.round(st.atk * (0.9 + troopScale * 0.25)),
      range: st.range,
      speed: st.speed * 0.85,
      attackCooldown: 0,
      soldiers: scaledSoldiers,
      maxSoldiers: scaledSoldiers,
    });
  }

  const genBonus = computeGeneralCombatBonus(formation.assignedGeneralIds, combatOpts?.generals);
  const eliteBonus = computeEliteBonus(combatOpts?.eliteTroops ?? 0, Math.max(1, combatOpts?.totalBaseTroops ?? formation.totalTroops));
  const combatModifiers = {
    atkMul: Number((genBonus.atkMul * eliteBonus.atkMul).toFixed(3)),
    hpMul: Number((genBonus.hpMul * eliteBonus.hpMul).toFixed(3)),
  };

  const initialEnemySoldiers = units
    .filter((u) => u.faction === 'ming')
    .reduce((sum, u) => sum + u.soldiers, 0);

  return {
    id: `siege_${targetCityId}_${Date.now()}`,
    targetCityId,
    targetCityName,
    formationId: formation.id,
    layout: clonedLayout,
    units,
    deployPool: extractDeployPoolFromFormation(formation),
    destructionPercent: 0,
    mainHallDestroyed: false,
    lootFood: 0,
    lootWeapons: 0,
    lootGold: 0,
    status: 'deploying',
    elapsedSeconds: 0,
    initialEnemySoldiers,
    combatModifiers,
  };
}

export function isValidSiegeDeployCell(col: number, row: number, gridSize = 32): boolean {
  return col < 2 || col >= gridSize - 2 || row < 2 || row >= gridSize - 2;
}

export function deploySiegeUnit(
  state: SiegeBattleState,
  unitType: UnitKind,
  col: number,
  row: number
): SiegeBattleState {
  if (!isValidSiegeDeployCell(col, row, state.layout.gridSize)) return state;
  const available = state.deployPool[unitType] || 0;
  if (available <= 0) return state;

  const st = UNIT_STATS[unitType];
  const count = Math.min(st.groupSize, available);
  const ratio = count / st.groupSize;
  const atkMul = state.combatModifiers?.atkMul ?? 1;
  const hpMul = state.combatModifiers?.hpMul ?? 1;

  const newUnit: RegionCombatUnit = {
    id: `ls_siege_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
    faction: 'lam_son',
    unitType,
    x: col + 0.5,
    z: row + 0.5,
    hp: Math.round(st.hp * ratio * hpMul),
    maxHp: Math.round(st.hp * ratio * hpMul),
    atk: Math.max(8, Math.round(st.atk * ratio * atkMul)),
    range: st.range,
    speed: st.speed,
    attackCooldown: 0,
    soldiers: count,
    maxSoldiers: count,
  };

  return {
    ...state,
    status: 'fighting',
    deployPool: {
      ...state.deployPool,
      [unitType]: available - count,
    },
    units: [...state.units, newUnit],
  };
}

function buildingCenter(b: BaseBuilding): { x: number; z: number } {
  return { x: b.col + b.spanCols / 2, z: b.row + b.spanRows / 2 };
}

export function stepSiegeBattle(state: SiegeBattleState, dt: number): SiegeBattleState {
  if (state.status !== 'fighting') return state;

  const buildings = state.layout.buildings.map((b) => ({ ...b }));
  const units = state.units.map((u) => ({ ...u, attackCooldown: Math.max(0, u.attackCooldown - dt) }));

  let lootFood = state.lootFood;
  let lootWeapons = state.lootWeapons;
  let lootGold = state.lootGold;

  // 1. Chòi canh & bẫy chông phòng thủ (chỉ kích hoạt khi đang active)
  for (const b of buildings) {
    if (b.status !== 'active') continue;
    const bc = buildingCenter(b);

    if (b.type === 'watchtower') {
      const target = units.find(
        (u) => u.faction === 'lam_son' && u.hp > 0 && Math.hypot(u.x - bc.x, u.z - bc.z) <= 7.0
      );
      if (target) {
        const dmg = (34 + b.level * 18) * dt;
        target.hp = Math.max(0, target.hp - dmg);
        target.soldiers = Math.ceil((target.hp / Math.max(1, target.maxHp)) * target.maxSoldiers);
      }
    } else if (b.type === 'spike_trap') {
      const victim = units.find(
        (u) => u.faction === 'lam_son' && u.hp > 0 && Math.hypot(u.x - bc.x, u.z - bc.z) <= 0.9
      );
      if (victim) {
        const trapDmg = [90, 170, 280][Math.min(2, Math.max(0, (b.level || 1) - 1))];
        victim.hp = Math.max(0, victim.hp - trapDmg);
        victim.soldiers = Math.ceil((victim.hp / Math.max(1, victim.maxHp)) * victim.maxSoldiers);
        b.hp = 0;
        b.status = 'destroyed';
      }
    }
  }

  // 2. Cập nhật từng đơn vị
  for (const u of units) {
    if (u.hp <= 0) continue;
    const effectiveAtk = scaleSquadAtk(u.atk, u.soldiers, u.maxSoldiers);

    if (u.faction === 'lam_son') {
      // Ưu tiên lính địch gần (< 3.5 ô) hoặc công trình (bị chặn bởi tường/cổng thành với quân cận chiến)
      let nearestUnit: RegionCombatUnit | null = null;
      let nearestUnitDist = 3.5;
      for (const other of units) {
        if (other.faction !== 'ming' || other.hp <= 0) continue;
        const d = Math.hypot(other.x - u.x, other.z - u.z);
        if (d < nearestUnitDist) {
          nearestUnitDist = d;
          nearestUnit = other;
        }
      }

      if (nearestUnit) {
        if (nearestUnitDist <= u.range) {
          if (u.attackCooldown <= 0) {
            const dmg = effectiveAtk * getUnitCounterMultiplier(u.unitType, nearestUnit.unitType);
            nearestUnit.hp = Math.max(0, nearestUnit.hp - dmg);
            nearestUnit.soldiers = Math.ceil(
              (nearestUnit.hp / Math.max(1, nearestUnit.maxHp)) * nearestUnit.maxSoldiers
            );
            u.attackCooldown = 0.85;
          }
        } else {
          const step = u.speed * dt;
          const nextX = u.x + ((nearestUnit.x - u.x) / nearestUnitDist) * step;
          const nextZ = u.z + ((nearestUnit.z - u.z) / nearestUnitDist) * step;
          const wall = u.range < 3 ? findBlockingWallOrGate(u.x, u.z, nextX, nextZ, buildings) : null;
          if (wall) {
            if (u.attackCooldown <= 0) {
              wall.hp = Math.max(0, wall.hp - effectiveAtk * 1.4);
              u.attackCooldown = 0.85;
              if (wall.hp <= 0) wall.status = 'destroyed';
            }
          } else {
            u.x = nextX;
            u.z = nextZ;
          }
        }
        continue;
      }

      // Tìm công trình địch (ưu tiên non-wall trước; nếu gặp tường/cổng chắn đường thì công phá trước)
      let targetB: BaseBuilding | null = null;
      let bestDist = Infinity;
      const nonWalls = buildings.filter(
        (b) => b.status !== 'destroyed' && b.type !== 'wall' && b.type !== 'gate' && b.type !== 'spike_trap' && b.type !== 'road'
      );
      const pool = nonWalls.length > 0 ? nonWalls : buildings.filter((b) => b.status !== 'destroyed' && b.type !== 'spike_trap' && b.type !== 'road');

      for (const b of pool) {
        const bc = buildingCenter(b);
        const d = Math.hypot(bc.x - u.x, bc.z - u.z);
        if (d < bestDist) {
          bestDist = d;
          targetB = b;
        }
      }

      if (targetB) {
        const bc = buildingCenter(targetB);
        const blocker = u.range < 3 ? findBlockingWallOrGate(u.x, u.z, bc.x, bc.z, buildings) : null;
        if (blocker && blocker.id !== targetB.id) {
          targetB = blocker;
        }
        const activeBc = buildingCenter(targetB);
        const activeDist = Math.hypot(activeBc.x - u.x, activeBc.z - u.z);
        const reach = u.range + Math.max(targetB.spanCols, targetB.spanRows) * 0.45;
        if (activeDist <= reach) {
          if (u.attackCooldown <= 0) {
            targetB.hp = Math.max(0, targetB.hp - effectiveAtk * 1.4);
            u.attackCooldown = 0.85;
            if (targetB.hp <= 0) {
              targetB.status = 'destroyed';
              if (targetB.type === 'food_storage') lootFood += 180 * targetB.level;
              else if (targetB.type === 'armory') lootWeapons += 25 * targetB.level;
              else if (targetB.type === 'main_hall') lootGold += 120 * targetB.level;
              else lootGold += 15 * targetB.level;
            }
          }
        } else {
          const dx = activeBc.x - u.x;
          const dz = activeBc.z - u.z;
          u.x += (dx / activeDist) * u.speed * dt;
          u.z += (dz / activeDist) * u.speed * dt;
        }
      }
    } else {
      // Quân Minh thủ thành tìm lính Lam Sơn gần nhất
      let nearestAttacker: RegionCombatUnit | null = null;
      let bestDist = Infinity;
      for (const other of units) {
        if (other.faction !== 'lam_son' || other.hp <= 0) continue;
        const d = Math.hypot(other.x - u.x, other.z - u.z);
        if (d < bestDist) {
          bestDist = d;
          nearestAttacker = other;
        }
      }

      if (nearestAttacker) {
        if (bestDist <= u.range) {
          if (u.attackCooldown <= 0) {
            const dmg = effectiveAtk * getUnitCounterMultiplier(u.unitType, nearestAttacker.unitType);
            nearestAttacker.hp = Math.max(0, nearestAttacker.hp - dmg);
            nearestAttacker.soldiers = Math.ceil(
              (nearestAttacker.hp / Math.max(1, nearestAttacker.maxHp)) * nearestAttacker.maxSoldiers
            );
            u.attackCooldown = 0.9;
          }
        } else {
          const dx = nearestAttacker.x - u.x;
          const dz = nearestAttacker.z - u.z;
          u.x += (dx / bestDist) * u.speed * dt;
          u.z += (dz / bestDist) * u.speed * dt;
        }
      }
    }
  }

  const keyBuildings = buildings.filter((b) => b.type !== 'wall' && b.type !== 'spike_trap' && b.type !== 'road');
  const destroyedCount = keyBuildings.filter((b) => b.status === 'destroyed').length;
  const destructionPercent =
    keyBuildings.length > 0 ? Math.round((destroyedCount / keyBuildings.length) * 100) : 100;

  const mainHall = buildings.find((b) => b.type === 'main_hall');
  const mainHallDestroyed = !mainHall || mainHall.status === 'destroyed';

  const poolLeft =
    state.deployPool.swordsman +
    state.deployPool.spearman +
    state.deployPool.archer +
    state.deployPool.cavalry +
    state.deployPool.elephant;
  const aliveLamSon = units.some((u) => u.faction === 'lam_son' && u.hp > 0);

  let nextStatus: SiegeBattleState['status'] = 'fighting';
  if (destructionPercent >= 100 || (mainHallDestroyed && destructionPercent >= 50)) {
    nextStatus = 'victory';
  } else if (!aliveLamSon && poolLeft <= 0) {
    nextStatus = 'defeat';
  }

  return {
    ...state,
    layout: { ...state.layout, buildings },
    units: units.filter((u) => u.hp > 0),
    destructionPercent,
    mainHallDestroyed,
    lootFood,
    lootWeapons,
    lootGold,
    status: nextStatus,
    elapsedSeconds: state.elapsedSeconds + dt,
  };
}
