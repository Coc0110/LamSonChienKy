import type { CityNode, General } from '../types';
import type { TacticalFormation } from '../types/armyFormation';
import type { BaseBuilding, DefenseBattleState, RegionCombatUnit, RegionLayout } from '../types/region';
import { getCityTrainedRoster } from './armyCompositionUtils';
import { extractDeployPoolFromFormation } from './siegeCombatEngine';
import {
  computeEliteBonus,
  computeGeneralCombatBonus,
  findBlockingWallOrGate,
  getUnitCounterMultiplier,
  scaleSquadAtk,
} from './combatModifiers';

type UnitKind = RegionCombatUnit['unitType'];

export function createDefenseBattle(
  city: CityNode,
  playerLayout: RegionLayout,
  mingAttackTroops: number,
  defenseFormations: TacticalFormation[] = [],
  combatOpts?: {
    sourceCityId?: string;
    generals?: General[];
    eliteTroops?: number;
    totalBaseTroops?: number;
  }
): DefenseBattleState {
  const clonedLayout: RegionLayout = {
    ...playerLayout,
    buildings: playerLayout.buildings.map((b) => ({ ...b })),
  };

  const gs = playerLayout.gridSize || 32;
  const units: RegionCombatUnit[] = [];

  // Xác định vòng ngoài của căn cứ để quân Minh xuất kích bên ngoài tường lũy thay vì mọc trong sân
  const solidBuildings = clonedLayout.buildings.filter((b) => b.status !== 'destroyed' && b.type !== 'road');
  let minCol = gs * 0.25;
  let maxCol = gs * 0.75;
  let minRow = gs * 0.25;
  let maxRow = gs * 0.75;
  for (const b of solidBuildings) {
    minCol = Math.min(minCol, b.col);
    maxCol = Math.max(maxCol, b.col + b.spanCols);
    minRow = Math.min(minRow, b.row);
    maxRow = Math.max(maxRow, b.row + b.spanRows);
  }
  const outerLeft = Math.max(0.75, minCol - 2.0);
  const outerRight = Math.min(gs - 0.75, maxCol + 2.0);
  const outerTop = Math.max(0.75, minRow - 2.0);
  const outerBottom = Math.min(gs - 0.75, maxRow + 2.0);

  // Sinh quân Minh tấn công từ 4 rìa ngoài vòng thành
  const waves = Math.min(12, Math.max(3, Math.ceil(mingAttackTroops / 90)));
  const perWave = Math.max(12, Math.round(mingAttackTroops / waves));

  for (let i = 0; i < waves; i++) {
    const edge = i % 4;
    const laneOffset = ((i * 5 + 3) % Math.max(4, Math.floor(gs - 6))) + 3;
    const x = edge === 0 ? Math.min(outerLeft, 1.5) : edge === 1 ? Math.max(outerRight, gs - 1.5) : laneOffset;
    const z = edge === 2 ? Math.min(outerTop, 1.5) : edge === 3 ? Math.max(outerBottom, gs - 1.5) : laneOffset;
    const ut: UnitKind = i % 4 === 0 ? 'cavalry' : i % 3 === 0 ? 'archer' : 'swordsman';
    units.push({
      id: `ming_atk_${i}`,
      faction: 'ming',
      unitType: ut,
      x,
      z,
      hp: perWave * 12,
      maxHp: perWave * 12,
      atk: ut === 'cavalry' ? 28 : 22,
      range: ut === 'archer' ? 4.8 : 1.35,
      speed: ut === 'cavalry' ? 2.8 : 1.9,
      attackCooldown: 0,
      soldiers: perWave,
      maxSoldiers: perWave,
    });
  }

  // Nguồn quân Lam Sơn duy nhất: quân dự bị thành + các đội được phân công giữ thành (tách 40% chốt cửa thành / 60% dự bị)
  const combinedPool: Record<UnitKind, number> = {
    swordsman: 0,
    spearman: 0,
    archer: 0,
    cavalry: 0,
    elephant: 0,
  };
  if (city.population) {
    const trained = getCityTrainedRoster(city.population);
    const unaccounted = Math.max(
      0,
      city.population.combatTroops -
        (trained.swordsman + trained.spearman + trained.archer + trained.cavalry + trained.elephant + trained.scout)
    );
    combinedPool.swordsman = trained.swordsman + Math.ceil(unaccounted * 0.5);
    combinedPool.spearman = trained.spearman + Math.floor(unaccounted * 0.3);
    combinedPool.archer = trained.archer + Math.max(0, unaccounted - Math.ceil(unaccounted * 0.5) - Math.floor(unaccounted * 0.3));
    combinedPool.cavalry = trained.cavalry + trained.scout;
    combinedPool.elephant = trained.elephant;
  } else {
    const base = Math.max(0, city.troops || 0);
    combinedPool.swordsman = Math.ceil(base * 0.5);
    combinedPool.spearman = Math.floor(base * 0.3);
    combinedPool.archer = Math.max(0, base - combinedPool.swordsman - combinedPool.spearman);
  }

  const assignedFormationIds: string[] = [];
  const initialFormationTroops: Record<string, number> = {};
  const generalIds: string[] = [];
  for (const f of defenseFormations) {
    if (f.faction === 'ming' || f.totalTroops <= 0) continue;
    assignedFormationIds.push(f.id);
    const fPool = extractDeployPoolFromFormation(f);
    const fSum = fPool.swordsman + fPool.spearman + fPool.archer + fPool.cavalry + fPool.elephant;
    initialFormationTroops[f.id] = fSum;
    combinedPool.swordsman += fPool.swordsman;
    combinedPool.spearman += fPool.spearman;
    combinedPool.archer += fPool.archer;
    combinedPool.cavalry += fPool.cavalry;
    combinedPool.elephant += fPool.elephant;
    for (const gid of f.assignedGeneralIds || []) {
      if (!generalIds.includes(gid)) generalIds.push(gid);
    }
  }
  for (const b of clonedLayout.buildings) {
    if (b.status === 'active' && b.supervisorGeneralId && !generalIds.includes(b.supervisorGeneralId)) {
      generalIds.push(b.supervisorGeneralId);
    }
  }

  const reservePool: Record<UnitKind, number> = {
    swordsman: 0,
    spearman: 0,
    archer: 0,
    cavalry: 0,
    elephant: 0,
  };
  const garrisonCounts: Record<UnitKind, number> = {
    swordsman: 0,
    spearman: 0,
    archer: 0,
    cavalry: 0,
    elephant: 0,
  };
  for (const k of ['swordsman', 'spearman', 'archer', 'cavalry', 'elephant'] as UnitKind[]) {
    const g = Math.floor(combinedPool[k] * 0.4);
    garrisonCounts[k] = g;
    reservePool[k] = Math.max(0, combinedPool[k] - g);
  }

  const gatesAndWalls = clonedLayout.buildings.filter(
    (b) => b.status === 'active' && (b.type === 'gate' || b.type === 'watchtower')
  );
  const mainHall = clonedLayout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed');
  const fallbackX = mainHall ? mainHall.col + mainHall.spanCols / 2 : gs / 2;
  const fallbackZ = mainHall ? mainHall.row + mainHall.spanRows / 2 : gs / 2;

  const totalPoolSum =
    combinedPool.swordsman + combinedPool.spearman + combinedPool.archer + combinedPool.cavalry + combinedPool.elephant;
  const genBonus = computeGeneralCombatBonus(generalIds, combatOpts?.generals);
  const eliteBonus = computeEliteBonus(
    combatOpts?.eliteTroops ?? 0,
    Math.max(1, combatOpts?.totalBaseTroops ?? totalPoolSum)
  );
  const atkMul = genBonus.atkMul * eliteBonus.atkMul;
  const hpMul = genBonus.hpMul * eliteBonus.hpMul;

  let defIdx = 0;
  for (const k of ['spearman', 'archer', 'swordsman', 'cavalry', 'elephant'] as UnitKind[]) {
    let rem = garrisonCounts[k];
    const sqSize = k === 'elephant' ? 3 : 20;
    while (rem > 0) {
      const count = Math.min(sqSize, rem);
      rem -= count;
      const anchor = gatesAndWalls.length > 0 ? gatesAndWalls[defIdx % gatesAndWalls.length] : null;
      const x = anchor ? anchor.col + anchor.spanCols / 2 : fallbackX + ((defIdx % 3) - 1) * 2.2;
      const z = anchor ? anchor.row + anchor.spanRows / 2 : fallbackZ + (Math.floor(defIdx / 3) - 1) * 2.2;
      const baseHpPer = k === 'elephant' ? 220 : 13;
      const squadHp = Math.round(count * baseHpPer * hpMul);
      units.push({
        id: `ls_def_${defIdx}`,
        faction: 'lam_son',
        unitType: k,
        x: Math.max(1, Math.min(gs - 1, x)),
        z: Math.max(1, Math.min(gs - 1, z)),
        hp: squadHp,
        maxHp: squadHp,
        atk: Math.max(8, Math.round((k === 'elephant' ? 44 : 24) * Math.max(0.45, count / sqSize) * atkMul)),
        range: k === 'archer' ? 5.2 : 1.4,
        speed: k === 'cavalry' ? 3.2 : 2.2,
        attackCooldown: 0,
        soldiers: count,
        maxSoldiers: count,
      });
      defIdx += 1;
    }
  }

  const initialGarrisonSoldiers = units
    .filter((u) => u.faction === 'lam_son')
    .reduce((sum, u) => sum + u.soldiers, 0);
  const initialReserveSoldiers =
    reservePool.swordsman + reservePool.spearman + reservePool.archer + reservePool.cavalry + reservePool.elephant;

  return {
    id: `def_${city.id}_${Date.now()}`,
    cityId: city.id,
    cityName: city.name,
    layout: clonedLayout,
    units,
    reservePool,
    initialGarrisonSoldiers,
    initialReserveSoldiers,
    assignedFormationIds,
    initialFormationTroops,
    sourceCityId: combatOpts?.sourceCityId,
    mainHallDestroyed: false,
    status: 'fighting',
    elapsedSeconds: 0,
  };
}

export function deployDefenseReserve(
  state: DefenseBattleState,
  unitType: UnitKind,
  col: number,
  row: number
): DefenseBattleState {
  const avail = state.reservePool[unitType] || 0;
  if (avail <= 0) return state;
  const count = Math.min(unitType === 'elephant' ? 3 : 20, avail);
  const sqHp = unitType === 'elephant' ? count * 220 : count * 14;
  const newUnit: RegionCombatUnit = {
    id: `ls_res_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    faction: 'lam_son',
    unitType,
    x: col + 0.5,
    z: row + 0.5,
    hp: sqHp,
    maxHp: sqHp,
    atk: unitType === 'elephant' ? count * 16 : 25,
    range: unitType === 'archer' ? 5.2 : 1.4,
    speed: unitType === 'cavalry' ? 3.2 : 2.3,
    attackCooldown: 0,
    soldiers: count,
    maxSoldiers: count,
  };

  return {
    ...state,
    reservePool: {
      ...state.reservePool,
      [unitType]: avail - count,
    },
    units: [...state.units, newUnit],
  };
}

function bCenter(b: BaseBuilding) {
  return { x: b.col + b.spanCols / 2, z: b.row + b.spanRows / 2 };
}

export function stepDefenseBattle(state: DefenseBattleState, dt: number): DefenseBattleState {
  if (state.status !== 'fighting') return state;

  const buildings = state.layout.buildings.map((b) => ({ ...b }));
  const units = state.units.map((u) => ({ ...u, attackCooldown: Math.max(0, u.attackCooldown - dt) }));

  // Chòi canh bắn tên & Bẫy chông phòng thủ (chỉ kích hoạt khi công trình đang active)
  for (const b of buildings) {
    if (b.status !== 'active') continue;
    const bc = bCenter(b);
    if (b.type === 'watchtower') {
      let nearestMing: RegionCombatUnit | null = null;
      let nearestDist = 7.0;
      for (const u of units) {
        if (u.faction !== 'ming' || u.hp <= 0) continue;
        const d = Math.hypot(u.x - bc.x, u.z - bc.z);
        if (d <= nearestDist) {
          nearestDist = d;
          nearestMing = u;
        }
      }
      if (nearestMing) {
        const dmg = (28 + b.level * 16) * dt;
        nearestMing.hp = Math.max(0, nearestMing.hp - dmg);
        nearestMing.soldiers = Math.ceil(
          (nearestMing.hp / Math.max(1, nearestMing.maxHp)) * nearestMing.maxSoldiers
        );
      }
    } else if (b.type === 'spike_trap') {
      const victim = units.find(
        (u) => u.faction === 'ming' && u.hp > 0 && Math.hypot(u.x - bc.x, u.z - bc.z) <= 0.9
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

  for (const u of units) {
    if (u.hp <= 0) continue;
    const effectiveAtk = scaleSquadAtk(u.atk, u.soldiers, u.maxSoldiers);
    if (u.faction === 'lam_son') {
      let target: RegionCombatUnit | null = null;
      let best = Infinity;
      for (const other of units) {
        if (other.faction !== 'ming' || other.hp <= 0) continue;
        const d = Math.hypot(other.x - u.x, other.z - u.z);
        if (d < best) {
          best = d;
          target = other;
        }
      }
      if (target) {
        if (best <= u.range) {
          if (u.attackCooldown <= 0) {
            const dmg = effectiveAtk * getUnitCounterMultiplier(u.unitType, target.unitType);
            target.hp = Math.max(0, target.hp - dmg);
            target.soldiers = Math.ceil((target.hp / Math.max(1, target.maxHp)) * target.maxSoldiers);
            u.attackCooldown = 0.85;
          }
        } else {
          u.x += ((target.x - u.x) / best) * u.speed * dt;
          u.z += ((target.z - u.z) / best) * u.speed * dt;
        }
      }
    } else {
      // Quân Minh đánh lính Lam Sơn gần (<3 ô) hoặc phá Đại Bản Doanh / công trình (loại trừ đường đất)
      let nearDef: RegionCombatUnit | null = null;
      let nearDist = 3.0;
      for (const other of units) {
        if (other.faction !== 'lam_son' || other.hp <= 0) continue;
        const d = Math.hypot(other.x - u.x, other.z - u.z);
        if (d < nearDist) {
          nearDist = d;
          nearDef = other;
        }
      }
      if (nearDef) {
        if (nearDist <= u.range) {
          if (u.attackCooldown <= 0) {
            const dmg = effectiveAtk * getUnitCounterMultiplier(u.unitType, nearDef.unitType);
            nearDef.hp = Math.max(0, nearDef.hp - dmg);
            nearDef.soldiers = Math.ceil((nearDef.hp / Math.max(1, nearDef.maxHp)) * nearDef.maxSoldiers);
            u.attackCooldown = 0.9;
          }
        } else {
          const step = u.speed * dt;
          const nextX = u.x + ((nearDef.x - u.x) / nearDist) * step;
          const nextZ = u.z + ((nearDef.z - u.z) / nearDist) * step;
          const wall = u.range < 3 ? findBlockingWallOrGate(u.x, u.z, nextX, nextZ, buildings) : null;
          if (wall) {
            if (u.attackCooldown <= 0) {
              wall.hp = Math.max(0, wall.hp - effectiveAtk * 1.25);
              u.attackCooldown = 0.9;
              if (wall.hp <= 0) wall.status = 'destroyed';
            }
          } else {
            u.x = nextX;
            u.z = nextZ;
          }
        }
        continue;
      }

      const activeBuildings = buildings.filter(
        (b) => b.status !== 'destroyed' && b.type !== 'spike_trap' && b.type !== 'road'
      );
      const mainHall = activeBuildings.find((b) => b.type === 'main_hall');
      let targetB: BaseBuilding | null = mainHall || null;
      let bestB = Infinity;
      for (const b of activeBuildings) {
        const bc = bCenter(b);
        const d = Math.hypot(bc.x - u.x, bc.z - u.z);
        if (b.type !== 'wall' && b.type !== 'gate' && d < bestB) {
          bestB = d;
          targetB = b;
        }
      }
      if (targetB) {
        const bc = bCenter(targetB);
        const blocker = u.range < 3 ? findBlockingWallOrGate(u.x, u.z, bc.x, bc.z, buildings) : null;
        if (blocker && blocker.id !== targetB.id) {
          targetB = blocker;
        }
        const activeBc = bCenter(targetB);
        const d = Math.hypot(activeBc.x - u.x, activeBc.z - u.z);
        const reach = u.range + Math.max(targetB.spanCols, targetB.spanRows) * 0.45;
        if (d <= reach) {
          if (u.attackCooldown <= 0) {
            targetB.hp = Math.max(0, targetB.hp - effectiveAtk * 1.25);
            u.attackCooldown = 0.9;
            if (targetB.hp <= 0) targetB.status = 'destroyed';
          }
        } else {
          u.x += ((activeBc.x - u.x) / d) * u.speed * dt;
          u.z += ((activeBc.z - u.z) / d) * u.speed * dt;
        }
      }
    }
  }

  const mainHall = buildings.find((b) => b.type === 'main_hall');
  const mainHallDestroyed = !mainHall || mainHall.status === 'destroyed';
  const aliveMing = units.some((u) => u.faction === 'ming' && u.hp > 0);

  let status: DefenseBattleState['status'] = 'fighting';
  if (mainHallDestroyed) status = 'defeat';
  else if (!aliveMing) status = 'victory';

  return {
    ...state,
    layout: { ...state.layout, buildings },
    units: units.filter((u) => u.hp > 0),
    mainHallDestroyed,
    status,
    elapsedSeconds: state.elapsedSeconds + dt,
  };
}
