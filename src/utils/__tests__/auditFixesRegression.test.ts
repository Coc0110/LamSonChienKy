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
import { EMPTY_ROSTER, buildLayersFromRoster } from '../armyCompositionUtils';
import {
  buildingSupportsSupervisor,
  getBarracksTrainingSpec,
  getSupervisorBuildingBuff,
} from '../../data/regionBuildings';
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

  // Stationary ambush squad charges faster in forest than open plains
  const plainsAmbush = makeInkStream({ id: 'ls_pa', troops: 400, speedMode: 'ambush', ambushCharge: 0.2, trail: [{ x: 50, y: 50 }] });
  const forestAmbush = makeInkStream({ id: 'ls_fa', troops: 400, speedMode: 'ambush', ambushCharge: 0.2, trail: [{ x: 50, y: 50 }] });
  const plainsStep = stepInkStreams([plainsAmbush], 0.2, () => 'plains').streams[0];
  const forestStep = stepInkStreams([forestAmbush], 0.2, () => 'forest').streams[0];
  assert(
    forestStep.ambushCharge > plainsStep.ambushCharge,
    `Forest ambush stealth (${forestStep.ambushCharge}) must charge faster than plains (${plainsStep.ambushCharge})`
  );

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

// 8. Opus second-pass logic audit regressions (food carry/resupply, split/merge, Ming reinforce, raids/siege ratios, War Room & deathYear)
{
  // 8a. Base auto-resupply & away-from-base field ration deduction
  useGameStore.getState().resetGame();
  const f0 = useGameStore.getState().formations[0];
  useGameStore.setState({
    isPaused: false,
    resources: { ...useGameStore.getState().resources, food: 5000 },
    formations: [{ ...f0, totalFoodCarried: 20 }],
  });
  useGameStore.getState().tick();
  const afterBaseResupply = useGameStore.getState();
  assert(afterBaseResupply.formations[0].totalFoodCarried >= 210, `Base idle formation should auto-resupply up to cap (>=210), got ${afterBaseResupply.formations[0].totalFoodCarried}`);
  assert(afterBaseResupply.resources.food >= 100, 'Base auto-resupply must keep at least 100 food in base granary');

  const awayBase: TacticalFormation = {
    ...afterBaseResupply.formations[0],
    id: 'away_camp_form',
    status: 'stationed',
    mapPosition: { x: 80, y: 80, col: 0, row: 0 },
    totalTroops: 100,
    totalFoodCarried: 50,
  };
  useGameStore.setState({ formations: [awayBase] });
  useGameStore.getState().tick();
  const afterAway = useGameStore.getState().formations.find(f => f.id === 'away_camp_form')!;
  assert(afterAway.totalFoodCarried === 38, `Away-from-base camped unit (100 troops) must consume 12 carried food/day (50 -> 38), got ${afterAway.totalFoodCarried}`);

  // 8b. Split/merge totalFoodCarried preservation & roster-only split
  useGameStore.getState().resetGame();
  const roster100 = { ...EMPTY_ROSTER, swordsman: 100 };
  const rosterForm: TacticalFormation = {
    ...useGameStore.getState().formations[0],
    id: 'roster_split_test',
    grid: [],
    roster: roster100,
    layers: buildLayersFromRoster(roster100),
    totalTroops: 100,
    totalWeapons: 100,
    totalFoodCarried: 400,
    assignedGeneralIds: [],
    commanderGeneralId: null,
  };
  useGameStore.setState({ formations: [rosterForm] });
  const splitRes = useGameStore.getState().splitFormationDetachment('roster_split_test', 0.4);
  assert(splitRes.success, `Roster-only split must succeed: ${splitRes.message}`);
  const afterSplitForms = useGameStore.getState().formations;
  const parentSplit = afterSplitForms.find(f => f.id === 'roster_split_test')!;
  const childSplit = afterSplitForms.find(f => f.parentFormationId === 'roster_split_test')!;
  assert(parentSplit.totalTroops === 60 && parentSplit.totalFoodCarried === 240, `Parent after 40% split should be 60 troops / 240 food, got ${parentSplit.totalTroops}/${parentSplit.totalFoodCarried}`);
  assert(childSplit.totalTroops === 40 && childSplit.totalFoodCarried === 160, `Child after 40% split should be 40 troops / 160 food, got ${childSplit.totalTroops}/${childSplit.totalFoodCarried}`);
  const mergeRes = useGameStore.getState().mergeFormationIntoParent(childSplit.id);
  assert(mergeRes.success, `Merge detachment back must succeed: ${mergeRes.message}`);
  const mergedParent = useGameStore.getState().formations.find(f => f.id === 'roster_split_test')!;
  assert(mergedParent.totalTroops === 100 && mergedParent.totalFoodCarried === 400, `Merged parent should restore 100 troops / 400 food, got ${mergedParent.totalTroops}/${mergedParent.totalFoodCarried}`);

  // 8c. Monthly Ming fort reinforcement (newDay === 1)
  useGameStore.getState().resetGame();
  const mingDamaged = useGameStore.getState().cities.find(c => c.faction === 'ming')!;
  useGameStore.setState({
    day: 31,
    month: 1,
    year: 1418,
    isPaused: false,
    formations: [],
    cities: useGameStore.getState().cities.map(c => c.id === mingDamaged.id ? { ...c, troops: 100 } : c),
  });
  useGameStore.getState().tick();
  const afterMonthCity = useGameStore.getState().cities.find(c => c.id === mingDamaged.id)!;
  assert(useGameStore.getState().day === 1, 'Tick from Jan 31 should advance to day 1');
  assert(afterMonthCity.troops > 100, `Unbesieged damaged Ming fort should reinforce on day 1 (>100), got ${afterMonthCity.troops}`);

  // 8d. pendingMingRaid deducts sourceCityId troops via unified 2D War Room & resolveDefense3D returns survivors
  useGameStore.getState().resetGame();
  const srcMing = useGameStore.getState().cities.find(c => c.faction === 'ming' && c.troops >= 200)!;
  const srcBefore = srcMing.troops;
  useGameStore.setState({
    pendingMingRaid: {
      cityId: 'lam_son',
      cityName: 'Lam Sơn',
      sourceName: srcMing.name,
      sourceCityId: srcMing.id,
      enemyTroops: 150,
    },
  });
  useGameStore.getState().chooseMingRaidResponse('defense');
  const afterDispatch = useGameStore.getState();
  const srcAfterDispatch = afterDispatch.cities.find(c => c.id === srcMing.id)!.troops;
  assert(srcAfterDispatch === srcBefore - 150, `Ming source city must lose dispatched raid troops (${srcBefore - 150}), got ${srcAfterDispatch}`);
  assert(afterDispatch.warRoomSession?.mode === 'raid_defense', 'Defense raid response must launch unified 2D War Room');
  useGameStore.getState().closeWarRoomSession();
  const srcAfterRefund = useGameStore.getState().cities.find(c => c.id === srcMing.id)!.troops;
  assert(srcAfterRefund === srcBefore, `Closing War Room raid must refund surviving Ming troops (${srcBefore}), got ${srcAfterRefund}`);

  useGameStore.getState().startDefense3D('lam_son', 150, srcMing.id);
  const defBattle = useGameStore.getState().activeDefenseBattle!;
  assert(defBattle.sourceCityId === srcMing.id, 'Defense battle must record raid sourceCityId');
  const expectedSurviving = defBattle.units
    .filter(u => u.faction === 'ming' && u.hp > 0)
    .reduce((sum, u) => sum + u.soldiers, 0);
  useGameStore.getState().resolveDefense3D({ ...defBattle, status: 'defeat' });
  const srcAfterResolve = useGameStore.getState().cities.find(c => c.id === srcMing.id)!.troops;
  assert(srcAfterResolve === srcBefore + expectedSurviving, `Surviving Ming raiders (${expectedSurviving}) must return to source city`);

  // 8e. Siege non-capture killRatio casualties
  useGameStore.getState().resetGame();
  const siegeForm = useGameStore.getState().formations[0];
  const targetSiegeCity = useGameStore.getState().cities.find(c => c.faction === 'ming')!;
  useGameStore.setState({
    cities: useGameStore.getState().cities.map(c => c.id === targetSiegeCity.id ? { ...c, troops: 1000 } : c),
  });
  const siegeState = createSiegeBattle(
    targetSiegeCity.id,
    targetSiegeCity.name,
    siegeForm,
    useGameStore.getState().getOrCreateRegionLayout(targetSiegeCity.id),
    1000
  );
  assert((siegeState.initialEnemySoldiers ?? 0) > 0, 'SiegeBattleState must populate initialEnemySoldiers');
  let killToggle = false;
  const patchedSiegeUnits = siegeState.units.map(u => {
    if (u.faction !== 'ming') return u;
    killToggle = !killToggle;
    return killToggle ? { ...u, hp: 0 } : u;
  });
  const survivingSiegeMing = patchedSiegeUnits.filter(u => u.faction === 'ming' && u.hp > 0).reduce((s, u) => s + u.soldiers, 0);
  const expectedKillRatio = 1 - survivingSiegeMing / siegeState.initialEnemySoldiers!;
  useGameStore.getState().resolveSiege3D({
    ...siegeState,
    units: patchedSiegeUnits,
    status: 'defeat',
    mainHallDestroyed: false,
    destructionPercent: 10,
  });
  const afterSiegeCityTroops = useGameStore.getState().cities.find(c => c.id === targetSiegeCity.id)!.troops;
  const expectedSiegeRemaining = Math.max(0, 1000 - Math.round(1000 * expectedKillRatio));
  assert(
    afterSiegeCityTroops === expectedSiegeRemaining && afterSiegeCityTroops < 800 && afterSiegeCityTroops > 200,
    `Non-captured siege must apply killRatio losses (~${expectedSiegeRemaining}), got ${afterSiegeCityTroops}`
  );

  // 8f. War Room reserve casualties & closeWarRoomSession Ming refund
  useGameStore.getState().resetGame();
  useGameStore.setState({ formations: [] });
  useGameStore.getState().initWarRoomSession();
  const wrInit = useGameStore.getState();
  const reserveStream = wrInit.inkStreams.find(s => s.faction === 'lam_son' && s.formationId === '__base_reserve_lam_son');
  assert(Boolean(reserveStream), 'War Room reserve stream must link to __base_reserve_lam_son');
  const activeCamp = wrInit.mingCampaigns[0];
  assert(Boolean(activeCamp), 'War Room must initialize a Ming campaign when Ming cities have troops');
  const combatBeforeWr = wrInit.cities.find(c => c.id === 'lam_son')!.population!.combatTroops;
  useGameStore.setState({
    inkStreams: wrInit.inkStreams.map(s =>
      s.id === reserveStream!.id ? { ...s, troops: Math.max(0, s.troops - 10) } : s
    ),
  });
  useGameStore.getState().stepInkWar(0.01);
  const afterWrStep = useGameStore.getState();
  const combatAfterWr = afterWrStep.cities.find(c => c.id === 'lam_son')!.population!.combatTroops;
  assert(combatBeforeWr - combatAfterWr >= 9, `War Room reserve loss must deduct combatTroops (${combatBeforeWr} -> ${combatAfterWr})`);
  const mingBeforeClose = afterWrStep.cities.find(c => c.id === activeCamp.sourceCityId)!.troops;
  useGameStore.getState().closeWarRoomSession();
  const afterWrClose = useGameStore.getState();
  const mingAfterClose = afterWrClose.cities.find(c => c.id === activeCamp.sourceCityId)!.troops;
  assert(mingAfterClose > mingBeforeClose, `closeWarRoomSession must refund Ming campaign troops (${mingBeforeClose} -> ${mingAfterClose})`);
  assert(afterWrClose.inkStreams.length === 0 && afterWrClose.mingCampaigns.length === 0 && afterWrClose.warRoomRealtime === false, 'closeWarRoomSession must clear streams/campaigns and disable realtime');

  // 8g. Post-uprising deathYear retirement & resources.troops reconciliation
  useGameStore.getState().resetGame();
  const lsLayout = useGameStore.getState().getOrCreateRegionLayout('lam_son');
  const firstActiveBld = lsLayout.buildings.find(b => b.status === 'active')!;
  useGameStore.setState({
    hasUprising: true,
    day: 30,
    month: 4,
    year: 1419,
    isPaused: false,
    formations: [{ ...useGameStore.getState().formations[0], assignedGeneralIds: ['le_lai'], commanderGeneralId: 'le_lai' }],
    regionLayouts: {
      ...useGameStore.getState().regionLayouts,
      lam_son: {
        ...lsLayout,
        buildings: lsLayout.buildings.map(b => b.id === firstActiveBld.id ? { ...b, supervisorGeneralId: 'le_lai' } : b),
      },
    },
  });
  useGameStore.getState().tick();
  const afterMay1419 = useGameStore.getState();
  const leLaiAfter = afterMay1419.generals.find(g => g.id === 'le_lai')!;
  assert(leLaiAfter.isDeceased === true, 'Lê Lai must be marked isDeceased on May 1419 after uprising');
  assert(!afterMay1419.formations[0].assignedGeneralIds.includes('le_lai'), 'Deceased general must be unassigned from formations');
  assert(!afterMay1419.regionLayouts.lam_son.buildings.some(b => b.supervisorGeneralId === 'le_lai'), 'Deceased general must be unassigned from building supervisors');
  const expectedReconciled =
    afterMay1419.cities
      .filter(c => c.faction === 'lam_son' && c.population)
      .reduce((s, c) => s + (c.population!.combatTroops || 0) + (c.training?.swappedCount ?? 0), 0) +
    afterMay1419.formations
      .filter(f => (f.faction ?? 'lam_son') === 'lam_son')
      .reduce((s, f) => s + (f.totalTroops || 0), 0);
  assert(afterMay1419.resources.troops === expectedReconciled, `resources.troops (${afterMay1419.resources.troops}) must reconcile to ${expectedReconciled}`);
}

// 9. Supervisor scoping, stat-based general buffs, starter gate & gate-linked refugees
{
  for (const nonSup of ['house', 'food_storage', 'armory', 'wall', 'spike_trap', 'road'] as const) {
    assert(buildingSupportsSupervisor(nonSup) === false, `${nonSup} must NOT support supervisor general`);
  }
  for (const sup of ['barracks', 'forge', 'farm', 'watchtower', 'market', 'gate'] as const) {
    assert(buildingSupportsSupervisor(sup) === true, `${sup} must support supervisor general`);
  }

  useGameStore.getState().resetGame();
  const s0 = useGameStore.getState();
  const lsLay = s0.regionLayouts.lam_son;

  const starterHouse = lsLay.buildings.find((b) => b.type === 'house')!;
  const starterStore = lsLay.buildings.find((b) => b.type === 'food_storage')!;
  assert(
    useGameStore.getState().assignBuildingSupervisor('lam_son', starterHouse.id, 'le_lai').success === false,
    'assignBuildingSupervisor must reject non-efficiency House'
  );
  assert(
    useGameStore.getState().assignBuildingSupervisor('lam_son', starterStore.id, 'le_lai').success === false,
    'assignBuildingSupervisor must reject non-efficiency Food Storage'
  );

  // Lê Lai (command=88, martial=92) supervising a built Gate discounts refugee foodCost (-29%) & grants +3 bonus laborers
  const builtGateId = 'test_gate_sup';
  useGameStore.setState((s) => ({
    regionLayouts: {
      ...s.regionLayouts,
      lam_son: {
        ...s.regionLayouts.lam_son,
        buildings: [
          ...s.regionLayouts.lam_son.buildings.map((b) =>
            b.type === 'main_hall' ? { ...b, level: 1 } : b
          ),
          {
            id: builtGateId,
            type: 'gate' as const,
            level: 1,
            col: 14,
            row: 24,
            spanCols: 2,
            spanRows: 1,
            hp: 850,
            maxHp: 850,
            status: 'active' as const,
          },
        ],
      },
    },
  }));
  assert(
    useGameStore.getState().assignBuildingSupervisor('lam_son', builtGateId, 'le_lai').success === true,
    'assignBuildingSupervisor must accept Gate'
  );
  useGameStore.getState().dispatchRefugeeRecruit('lam_son');
  const sBeforeWave = useGameStore.getState();
  const wave = sBeforeWave.pendingRefugees[0];
  const foodBeforeRef = sBeforeWave.resources.food;
  const idleBeforeRef = sBeforeWave.cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers;
  const accRes = useGameStore.getState().acceptRefugeeWave(wave.id, 'full');
  assert(accRes.success, `acceptRefugeeWave with supervised gate must succeed: ${accRes.message}`);
  const sAfterWave = useGameStore.getState();
  const expectedFoodSpent = Math.max(1, Math.round(wave.foodCost * (1 - 29 / 100)));
  assert(
    foodBeforeRef - sAfterWave.resources.food === expectedFoodSpent && expectedFoodSpent < wave.foodCost,
    `Supervised gate must discount refugee food cost to ${expectedFoodSpent} (was ${wave.foodCost}), spent ${foodBeforeRef - sAfterWave.resources.food}`
  );
  const idleAfterRef = sAfterWave.cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers;
  assert(
    idleAfterRef === idleBeforeRef + wave.idleCount + 3,
    `Supervised gate (command 88) must add +3 bonus laborers (expected ${idleBeforeRef + wave.idleCount + 3}, got ${idleAfterRef})`
  );

  // Lê Lai (martial=92) supervising Barracks Lv.1 grants +9 bonus training batch (60 -> 69)
  const leLai = sAfterWave.generals.find((g) => g.id === 'le_lai')!;
  assert(getSupervisorBuildingBuff('barracks', leLai).barracksBonusBatch === 9, 'Lê Lai martial 92 must give +9 barracks batch');
  const barLayout = {
    ...sAfterWave.regionLayouts.lam_son,
    buildings: [
      ...sAfterWave.regionLayouts.lam_son.buildings,
      {
        id: 'test_bar_sup',
        type: 'barracks' as const,
        level: 1,
        col: 8,
        row: 19,
        spanCols: 5,
        spanRows: 5,
        hp: 900,
        maxHp: 900,
        status: 'active' as const,
        supervisorGeneralId: 'le_lai',
      },
    ],
  };
  const barSpec = getBarracksTrainingSpec(barLayout, sAfterWave.generals);
  assert(
    barSpec.bonusBatch === 9 && barSpec.maxBatch === 69,
    `Lê Lai supervising Lv.1 barracks must give bonusBatch=9 & maxBatch=69, got ${barSpec.bonusBatch}/${barSpec.maxBatch}`
  );

  // Forge armor custom quantity (6) & Farm target worker limit (8)
  useGameStore.getState().resetGame();
  const baseLamSon = useGameStore.getState().regionLayouts.lam_son;
  const testForgeId = 'test_forge_armor';
  const testFarmId = 'test_farm_target';
  useGameStore.setState((s) => ({
    resources: { ...s.resources, ironOre: 100, gold: 200 },
    regionLayouts: {
      ...s.regionLayouts,
      lam_son: {
        ...baseLamSon,
        buildings: [
          ...baseLamSon.buildings,
          {
            id: testForgeId,
            type: 'forge' as const,
            level: 1,
            col: 5,
            row: 5,
            spanCols: 3,
            spanRows: 3,
            hp: 540,
            maxHp: 540,
            status: 'active' as const,
          },
          {
            id: testFarmId,
            type: 'farm' as const,
            level: 1,
            col: 5,
            row: 10,
            spanCols: 5,
            spanRows: 5,
            hp: 480,
            maxHp: 480,
            status: 'active' as const,
          },
        ],
      },
    },
  }));
  const clothesBeforeForge = useGameStore.getState().resources.clothes;
  const armorStart = useGameStore.getState().craftWeaponAtForge3D('lam_son', testForgeId, 'armor', 6);
  assert(armorStart.success, `Custom quantity armor craft must succeed: ${armorStart.message}`);
  const activeArmorOrder = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.id === testForgeId)!.activeForgeOrder!;
  assert(activeArmorOrder.quantity === 6 && activeArmorOrder.weaponType === 'armor', 'Forge must record custom quantity 6 armor order');

  useGameStore.getState().setFarmTargetWorkers('lam_son', testFarmId, 8);
  for (let d = 0; d < 4; d++) {
    useGameStore.getState().tickRegionConstruction();
  }
  const clothesAfterForge = useGameStore.getState().resources.clothes;
  assert(clothesAfterForge === clothesBeforeForge + 6, `Completed armor order must deliver +6 clothes, got ${clothesAfterForge - clothesBeforeForge}`);
  const testFarmAfter = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.id === testFarmId)!;
  assert((testFarmAfter.assignedWorkers ?? 0) <= 8 && (testFarmAfter.assignedWorkers ?? 0) > 0, `Farm worker assignment must respect cap 8, got ${testFarmAfter.assignedWorkers}`);
}

console.log('PASS: auditFixesRegression tests (all 9 suites passed)');
