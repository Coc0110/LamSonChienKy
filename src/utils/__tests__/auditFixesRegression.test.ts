import './setupTest.cjs';
import { useGameStore } from '../../store/gameStore';
import { getCalendarAbsDay } from '../timelineUtils';
import { mapDistPct, MAP_ASPECT_Y } from '../mapGeo';
import { appendCellsToMarchPath, getFormationTerrainSpeedFactor } from '../marchPathUtils';
import { createAmbushBattle } from '../ambushCombatEngine';
import { createDefenseBattle, stepDefenseBattle } from '../defenseCombatEngine';
import { stepInkStreams } from '../inkFlowEngine';
import { getUnitCounterMultiplier, scaleSquadAtk } from '../combatModifiers';
import { spawnMingFieldFormation } from '../mingMapAI';
import { createSiegeBattle } from '../siegeCombatEngine';
import type { InkStream } from '../../types/inkWar';
import type { TacticalFormation } from '../../types/armyFormation';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

function makeInkStream(overrides: Partial<InkStream> = {}): InkStream {
  return {
    id: 'test',
    name: 'Test',
    faction: 'lam_son',
    role: 'combat',
    troops: 1000,
    maxTroops: 1000,
    morale: 100,
    supplyLevel: 100,
    stamina: 100,
    formMode: 'balanced',
    speedMode: 'normal',
    trail: [{ x: 50, y: 50 }],
    waypoints: [],
    ambushCharge: 0,
    isSupplyCut: false,
    isTrapped: false,
    ...overrides,
  };
}

// 1. Monotonic calendar absDay (no month rollover collision) & exact 12-canh = 1 day progression
{
  const feb28 = getCalendarAbsDay(1418, 2, 28);
  const mar1 = getCalendarAbsDay(1418, 3, 1);
  const leapFeb29 = getCalendarAbsDay(1416, 2, 29);
  const leapMar1 = getCalendarAbsDay(1416, 3, 1);
  assert(mar1 - feb28 === 1, `Expected 1 day from 28/2/1418 to 1/3/1418, got ${mar1 - feb28}`);
  assert(leapMar1 - leapFeb29 === 1, `Expected 1 day from 29/2/1416 to 1/3/1416, got ${leapMar1 - leapFeb29}`);

  useGameStore.getState().resetGame();
  useGameStore.setState({
    day: 10,
    month: 4,
    year: 1416,
    canhHour: 0,
    isPaused: false,
    resources: { ...useGameStore.getState().resources, food: 5000 },
  });
  const foodBeforeDay = useGameStore.getState().resources.food;
  useGameStore.getState().tick();
  const foodConsumedByDay = foodBeforeDay - useGameStore.getState().resources.food;

  useGameStore.setState({
    day: 10,
    month: 4,
    year: 1416,
    canhHour: 0,
    isPaused: false,
    resources: { ...useGameStore.getState().resources, food: 5000 },
  });
  for (let i = 0; i < 12; i++) {
    useGameStore.getState().tickCanh();
  }
  const foodConsumedBy12Canh = 5000 - useGameStore.getState().resources.food;
  assert(useGameStore.getState().day === 11, 'Expected 12 canh ticks to advance exactly 1 day');
  assert(
    Math.abs(foodConsumedBy12Canh - foodConsumedByDay) <= 2,
    `12 canh food (${foodConsumedBy12Canh}) must match 1 day food (${foodConsumedByDay}), not double-tick`
  );
}

// 2. Map 1:2 aspect correction, diagonal Math.SQRT2 march cost, & roster-first speed
{
  assert(MAP_ASPECT_Y === 2.0, 'MAP_ASPECT_Y must equal 2.0');
  assert(mapDistPct(50, 48, 50, 49) === 2.0, 'Vertical 1% distance must equal 2.0% horizontal equivalent');

  const starter = useGameStore.getState().formations[0];
  const ortho = appendCellsToMarchPath([], 400, 500, starter);
  const orthoNext = appendCellsToMarchPath(ortho.cells, 401, 500, starter).cells[1];
  const diagNext = appendCellsToMarchPath(ortho.cells, 401, 501, starter).cells[1];
  assert(
    diagNext.moveCostDays > orthoNext.moveCostDays * 1.3,
    `Diagonal cell cost (${diagNext.moveCostDays}) must exceed orthogonal (${orthoNext.moveCostDays}) by ~SQRT2`
  );

  const cavNoGrid: TacticalFormation = {
    ...starter,
    grid: [],
    roster: { swordsman: 0, spearman: 0, archer: 0, cavalry: 20, elephant: 0, scout: 0, supply_cart: 0 },
    totalTroops: 20,
  };
  assert(
    getFormationTerrainSpeedFactor(cavNoGrid, 'plains') > 1.3,
    'Roster-first terrain speed factor must accelerate cavalry even when grid is empty'
  );
}

// 3. Night pauses ONLY Lam Son marching; carried-food logistics & starvation + zombie Ming return + War Mode unlock
{
  useGameStore.getState().resetGame();
  const baseForm = useGameStore.getState().formations[0];
  const cityTay = useGameStore.getState().cities.find(c => c.id === 'tay_do')!;
  const mingExp = spawnMingFieldFormation(cityTay, { x: 52, y: 48 }, 200, 'ming_expedition');
  const startMingX = mingExp.mapPosition!.x;

  const lsCells = appendCellsToMarchPath(
    appendCellsToMarchPath([], 445, 770, baseForm).cells,
    450,
    770,
    baseForm
  ).cells;
  useGameStore.setState({
    formations: [
      {
        ...baseForm,
        status: 'marching',
        totalFoodCarried: 200,
        mapPosition: { x: lsCells[0].x, y: lsCells[0].y, col: lsCells[0].col, row: lsCells[0].row },
        marchOrder: {
          cells: lsCells,
          currentCellIndex: 0,
          cellProgress: 0,
          endpointAction: 'camp',
          totalDays: 1,
          elapsedDays: 0,
          totalFoodCost: 5,
        },
      },
      mingExp,
    ],
  });

  useGameStore.getState().stepArmies(0.25, true);
  const afterNight = useGameStore.getState().formations;
  const lsNight = afterNight.find(f => f.id === baseForm.id)!;
  const mingNight = afterNight.find(f => f.id === mingExp.id)!;
  assert(lsNight.marchOrder!.currentCellIndex === 0 && lsNight.marchOrder!.cellProgress === 0, 'Night must pause Lam Son march');
  assert(mingNight.mapPosition!.x < startMingX, 'Ming expedition must keep marching at night');

  // Day march uses totalFoodCarried without touching base resources.food
  const baseFoodBefore = useGameStore.getState().resources.food;
  useGameStore.getState().stepArmies(0.2, false);
  const lsDay = useGameStore.getState().formations.find(f => f.id === baseForm.id)!;
  assert(lsDay.totalFoodCarried < 200, `Marching must spend carried food (${lsDay.totalFoodCarried})`);
  assert(useGameStore.getState().resources.food === baseFoodBefore, 'Field march must not teleport base food');

  // Starvation & zombie Ming return + War Mode unlock
  const starvingMing = {
    ...spawnMingFieldFormation(cityTay, { x: 56, y: 52 }, 100, 'ming_expedition'),
    status: 'stationed' as const,
    marchOrder: null,
    isSupplyCut: true,
    convoyLost: true,
    totalFoodCarried: 0,
    mapPosition: { x: 57, y: 52, col: 456, row: 832 },
  };
  useGameStore.setState({
    timeMode: 'hour',
    isWarMode: true,
    formations: [{ ...baseForm, status: 'idle', totalFoodCarried: 200, mapPosition: undefined }, starvingMing],
  });
  useGameStore.getState().stepArmies(1.0, false);
  const mingReturnedOrMarching = useGameStore.getState().formations.find(f => f.id === starvingMing.id);
  assert(
    !mingReturnedOrMarching || (mingReturnedOrMarching.engagedTargetCityId === '__return_home__' && (mingReturnedOrMarching.morale ?? 100) < 100 && mingReturnedOrMarching.totalTroops < 100),
    'Zombie supply-cut starving Ming army must lose morale/troops and march home'
  );
  // Step enough days for Ming return to finish & War Mode to unlock
  for (let i = 0; i < 15; i++) useGameStore.getState().stepArmies(1.0, false);
  assert(!useGameStore.getState().formations.some(f => f.faction === 'ming'), 'Returning Ming zombie must reach source city and clear field');
  assert(useGameStore.getState().isWarMode === false, 'War Mode must unlock once field is idle');
}

// 4. Barracks cap + horse deduction + active-only watchtower + market active building gate
{
  useGameStore.getState().resetGame();
  const s0 = useGameStore.getState();
  useGameStore.setState({
    resources: { ...s0.resources, gold: 2000, food: 5000, swords: 100, horses: 10, weapons: 150 },
    cities: s0.cities.map(c =>
      c.id === 'lam_son' && c.population
        ? { ...c, population: { ...c.population, idleLaborers: 100 } }
        : c
    ),
  });
  useGameStore.getState().startTraining('lam_son', 'le_loi', 55, 0, 14, { swordsman: 55 });
  assert(
    useGameStore.getState().cities.find(c => c.id === 'lam_son')!.training === null,
    '0-barracks must cap training batch at 50'
  );

  const noMarketSell = useGameStore.getState().sellBaseResourceAtMarket('lam_son', 'food', 100);
  assert(noMarketSell.success === false, 'Must require active market building to sell goods');

  useGameStore.getState().startTraining('lam_son', 'le_loi', 8, 0, 14, { swordsman: 5, cavalry: 3 });
  assert(
    useGameStore.getState().cities.find(c => c.id === 'lam_son')!.training !== null,
    'Valid 8-troop training batch must start'
  );
  assert(useGameStore.getState().resources.horses === 7, 'Cavalry training must deduct horses immediately');
  useGameStore.getState().cancelTraining('lam_son');
  assert(useGameStore.getState().resources.horses === 10, 'Canceling training must refund horses');
}

// 5. CombatModifiers, Ambush Elephant HP / supply cut, Defense non-double-counting & exclusion of road/unbuilt watchtower
{
  assert(getUnitCounterMultiplier('spearman', 'cavalry') > 1.2, 'Spearman counters cavalry');
  assert(scaleSquadAtk(100, 1, 20) < scaleSquadAtk(100, 20, 20) * 0.5, 'Damaged squad must deal less attack');

  useGameStore.getState().resetGame();
  const form0 = useGameStore.getState().formations[0];
  const elephantForm: TacticalFormation = {
    ...form0,
    roster: { swordsman: 10, spearman: 0, archer: 0, cavalry: 0, elephant: 2, scout: 0, supply_cart: 0 },
    totalTroops: 12,
  };
  const ambNormal = createAmbushBattle(elephantForm, 'Lam Sơn', 120, { mingSupplyCut: false });
  const ambCut = createAmbushBattle(elephantForm, 'Lam Sơn', 120, { mingSupplyCut: true });
  const elUnit = ambNormal.units.find(u => u.unitType === 'elephant')!;
  assert(elUnit.hp >= 400, `2 war elephants must have real high HP (~440), got ${elUnit.hp}`);
  assert(
    ambCut.units.find(u => u.faction === 'ming')!.atk < ambNormal.units.find(u => u.faction === 'ming')!.atk,
    'Supply-cut Ming in Ambush 3D must suffer ATK penalty'
  );

  // Resolve escaped ambush keeps Ming formation alive and does not award raidsRepelled
  const mockMing = { ...spawnMingFieldFormation(useGameStore.getState().cities[1], { x: 55, y: 48 }, 80, 'ming_expedition'), id: 'ming_esc_test' };
  const beforeRepel = useGameStore.getState().campaignStats.raidsRepelled;
  useGameStore.setState(s => ({ formations: [...s.formations, mockMing] }));
  const ambWithLink = createAmbushBattle(elephantForm, 'Lam Sơn', 80, { mingFormationId: mockMing.id });
  useGameStore.getState().resolveAmbush3D({ ...ambWithLink, status: 'escaped' });
  assert(useGameStore.getState().campaignStats.raidsRepelled === beforeRepel, 'Escaped ambush must NOT increment raidsRepelled');
  assert(Boolean(useGameStore.getState().formations.find(f => f.id === mockMing.id)), 'Escaped ambush must keep surviving Ming formation on map');

  // Defense single pool (no double count) + building road/watchtower check
  const lsCity = useGameStore.getState().cities.find(c => c.id === 'lam_son')!;
  const lsLayout = useGameStore.getState().getOrCreateRegionLayout('lam_son');
  const def = createDefenseBattle(lsCity, lsLayout, 100);
  const spawnedDefSoldiers = def.units.filter(u => u.faction === 'lam_son').reduce((s, u) => s + u.soldiers, 0);
  const reserveDefSoldiers = Object.values(def.reservePool).reduce((s, n) => s + n, 0);
  assert(
    spawnedDefSoldiers + reserveDefSoldiers === lsCity.population!.combatTroops,
    `Defense total (${spawnedDefSoldiers}+${reserveDefSoldiers}) must match single combatTroops (${lsCity.population!.combatTroops}), never doubled`
  );

  const layoutWithUnbuiltTowerAndRoad = {
    ...lsLayout,
    buildings: [
      ...lsLayout.buildings,
      { id: 'road_1', type: 'road' as const, level: 1, col: 10, row: 10, spanCols: 1, spanRows: 1, hp: 100, maxHp: 100, status: 'active' as const },
      { id: 'wt_building', type: 'watchtower' as const, level: 4, col: 5, row: 5, spanCols: 2, spanRows: 2, hp: 500, maxHp: 500, status: 'building' as const },
    ],
  };
  const defUnbuilt = createDefenseBattle(lsCity, layoutWithUnbuiltTowerAndRoad, 60);
  const mingTestU = { ...defUnbuilt.units.find(u => u.faction === 'ming')!, x: 6, z: 6 };
  const afterTowerTick = stepDefenseBattle({ ...defUnbuilt, units: [mingTestU] }, 0.5);
  assert(afterTowerTick.units[0].hp === mingTestU.hp, 'Unbuilt watchtower (status=building) must NOT fire in Defense 3D');
}

// 6. Ink-Flow anti-swarm, stacked fake pincer block, plains stealth block, 15% stall gate, & supply refill
{
  const mingBig = makeInkStream({
    id: 'ming_b',
    faction: 'ming',
    troops: 1800,
    trail: [{ x: 49.6, y: 50 }, { x: 50, y: 50 }, { x: 50.4, y: 50 }, { x: 50.8, y: 50 }],
    waypoints: [{ x: 54, y: 50 }],
  });
  // Stacked tiny flanks (at exact same point (50, 50), 20+20 troops < 35%) must NOT trigger pincer
  const lsFake1 = makeInkStream({ id: 'ls_f1', troops: 20, trail: [{ x: 50, y: 50 }] });
  const lsFake2 = makeInkStream({ id: 'ls_f2', troops: 20, trail: [{ x: 50, y: 50 }] });
  const fakeRes = stepInkStreams([lsFake1, lsFake2, mingBig], 0.2, () => 'plains');
  const mingAfterFake = fakeRes.streams.find(s => s.id === 'ming_b')!;
  assert(mingAfterFake.combatFeedback?.kind !== 'pincer', 'Stacked tiny flankers must NOT trigger pincer');
  assert(mingAfterFake.trail[mingAfterFake.trail.length - 1].x > 50.8, '1800 Ming must not stall completely against tiny 40-troop blocker (<15%)');

  // Stealth must NOT build in open plains
  const plainsAmbush = makeInkStream({ id: 'ls_pa', troops: 400, speedMode: 'ambush', ambushCharge: 0.9, trail: [{ x: 50, y: 50 }] });
  const plainsStep = stepInkStreams([plainsAmbush], 0.1, () => 'plains').streams[0];
  assert(plainsStep.ambushCharge === 0, `Ambush stealth charge must reset to 0 on open plains (got ${plainsStep.ambushCharge})`);

  // Arriving supply stream refills +45 and clears isSupplyCut
  const cutArmy = makeInkStream({ id: 'cut_a', faction: 'ming', troops: 800, supplyLevel: 20, isSupplyCut: true, trail: [{ x: 52, y: 50 }] });
  const arrSupply = makeInkStream({ id: 'sup_a', faction: 'ming', role: 'supply', troops: 150, linkedTargetStreamId: 'cut_a', trail: [{ x: 52, y: 50 }], waypoints: [] });
  const supRes = stepInkStreams([cutArmy, arrSupply], 0.1, () => 'plains').streams;
  const refilled = supRes.find(s => s.id === 'cut_a')!;
  assert(refilled.isSupplyCut === false && refilled.supplyLevel >= 60, 'Arriving supply stream must refill +45 and clear isSupplyCut');
}

// 7. Siege loot weapon breakdown & liberation victory on Tây Đô
{
  useGameStore.getState().resetGame();
  const sBefore = useGameStore.getState();
  const form = sBefore.formations[0];
  const tayDo = sBefore.cities.find(c => c.id === 'tay_do')!;
  const siege = createSiegeBattle(tayDo.id, tayDo.name, form, sBefore.getOrCreateRegionLayout(tayDo.id), tayDo.troops);
  useGameStore.getState().resolveSiege3D({
    ...siege,
    status: 'victory',
    mainHallDestroyed: true,
    destructionPercent: 100,
    lootWeapons: 40,
  });
  const sAfter = useGameStore.getState();
  assert(sAfter.gameStatus === 'victory', 'Capturing Tây Đô must trigger victory');
  assert(
    sAfter.resources.weapons === sAfter.resources.swords + sAfter.resources.bows + sAfter.resources.spears,
    'Siege weapon loot must keep swords + bows + spears equal to total weapons'
  );
  const liberatedTayDo = sAfter.cities.find(c => c.id === 'tay_do')!;
  assert(liberatedTayDo.faction === 'lam_son' && liberatedTayDo.troops === 0 && Boolean(liberatedTayDo.population), 'Captured city must convert cleanly without phantom garrison');
}

console.log('PASS: auditFixesRegression tests (all 7 suites passed)');
