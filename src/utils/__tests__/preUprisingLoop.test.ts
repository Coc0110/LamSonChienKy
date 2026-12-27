import './setupTest.cjs';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { PRE_UPRISING_QUESTS } from '../../data/quests';
import { getBasePopulationCap, getBaseStorageCaps, getForgeSmithsNeeded } from '../../data/regionBuildings';
import { createSiegeBattle, isValidSiegeDeployCell } from '../siegeCombatEngine';
import { createAmbushBattle, stepAmbushBattle } from '../ambushCombatEngine';
import { createDefenseBattle, stepDefenseBattle } from '../defenseCombatEngine';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

// 1. resetGame() cleans up ALL state including regionLayouts, quests, campaignStats, and UI
useGameStore.setState((s) => ({
  day: 22,
  month: 11,
  year: 1418,
  hasUprising: true,
  suspicion: 88,
  claimedQuestIds: ['q1_enter_base'],
  campaignStats: {
    raidsRepelled: 3,
    siegesAttempted: 2,
    citiesCaptured: 1,
    buildingsConstructed: 5,
    questsClaimed: 1,
  },
  resources: { ...s.resources, gold: 9999, wood: 999, ironOre: 500, eliteTroops: 30 },
  pendingMingRaid: { cityId: 'lam_son', cityName: 'Lam Sơn', sourceName: 'Thành Tây Đô', enemyTroops: 500 },
}));
useUIStore.getState().setActiveRegion3D({ cityId: 'lam_son', mode: 'base_build' });

useGameStore.getState().resetGame();
const afterReset = useGameStore.getState();
assert(afterReset.year === 1416 && afterReset.month === 2 && afterReset.day === 1, 'resetGame must restore start date 1/2/1416');
assert(afterReset.hasUprising === false, 'resetGame must reset hasUprising');
assert(afterReset.pendingMingRaid === null, 'resetGame must clear pendingMingRaid');
assert((afterReset.claimedQuestIds ?? []).length === 0, 'resetGame must clear claimedQuestIds');
assert(afterReset.campaignStats.raidsRepelled === 0 && afterReset.campaignStats.citiesCaptured === 0, 'resetGame must clear campaignStats');
assert(afterReset.resources.wood === 180 && afterReset.resources.ironOre === 60 && afterReset.resources.eliteTroops === 0, 'resetGame must restore wood/ironOre/eliteTroops');
assert(Boolean(afterReset.regionLayouts.lam_son) && Boolean(afterReset.regionLayouts.tay_do), 'resetGame must regenerate regionLayouts');
assert(useUIStore.getState().activeRegion3D === null, 'resetGame must clear activeRegion3D');

// 2. Quest evaluation & claimQuestReward idempotency
useUIStore.getState().setActiveRegion3D({ cityId: 'lam_son', mode: 'base_build' });
const q1 = PRE_UPRISING_QUESTS.find((q) => q.id === 'q1_enter_base')!;
assert(q1.checkCompleted(useGameStore.getState(), useUIStore.getState().activeRegion3D), 'Quest 1 should complete when inside 3D base');

const goldBefore = useGameStore.getState().resources.gold;
const claimOk = useGameStore.getState().claimQuestReward('q1_enter_base');
assert(claimOk.success, `Expected Quest 1 claim to succeed: ${claimOk.message}`);
assert(useGameStore.getState().resources.gold === goldBefore + 40, 'Quest 1 should award +40 gold');

const claimDup = useGameStore.getState().claimQuestReward('q1_enter_base');
assert(claimDup.success === false, 'Duplicate quest claim must be rejected');

// 3. saveGame / loadGame round-trip preserves claimedQuestIds & campaignStats
useGameStore.setState((s) => ({
  campaignStats: { ...s.campaignStats, raidsRepelled: 2, citiesCaptured: 1 },
}));
const saveRes = useGameStore.getState().saveGame();
assert(saveRes.success, 'saveGame must succeed');

useGameStore.setState({
  claimedQuestIds: [],
  campaignStats: { raidsRepelled: 0, siegesAttempted: 0, citiesCaptured: 0, buildingsConstructed: 0, questsClaimed: 0 },
});
const loadRes = useGameStore.getState().loadGame();
assert(loadRes.success, 'loadGame must succeed');
assert(useGameStore.getState().claimedQuestIds.includes('q1_enter_base'), 'loadGame must restore claimedQuestIds');
assert(useGameStore.getState().campaignStats.raidsRepelled === 2 && useGameStore.getState().campaignStats.citiesCaptured === 1, 'loadGame must restore campaignStats');

// 4. Fortified siegeCombatEngine scaling (Tây Đô vs Ải Quan Du) & 32x32 deploy zone
assert(isValidSiegeDeployCell(0, 15) === true, 'Left edge col 0 valid on 32x32');
assert(isValidSiegeDeployCell(30, 15) === true, 'Right edge col 30 valid on 32x32');
assert(isValidSiegeDeployCell(23, 15) === false, 'Col 23 must NOT be treated as edge on 32x32');

const st = useGameStore.getState();
const form = st.formations[0];
const quanDu = st.cities.find((c) => c.id === 'quan_du')!;
const tayDo = st.cities.find((c) => c.id === 'tay_do')!;
const quanDuSiege = createSiegeBattle(quanDu.id, quanDu.name, form, st.getOrCreateRegionLayout(quanDu.id), quanDu.troops);
const tayDoSiege = createSiegeBattle(tayDo.id, tayDo.name, form, st.getOrCreateRegionLayout(tayDo.id), tayDo.troops);

assert(tayDoSiege.units.length >= 12, `Expected Tây Đô to have >= 12 fortified squads, got ${tayDoSiege.units.length}`);
assert(tayDoSiege.units[0].hp > quanDuSiege.units[0].hp, 'Tây Đô garrison must have higher HP than Ải Quan Du');

// 5. triggerPreUprisingVictory minimums (600/6000/500/60%), A-rank at 2,250 troops & S-rank at 3,200+
useGameStore.setState((s) => ({
  resources: {
    ...s.resources,
    troops: 450,
    food: 4000,
    weapons: 350,
    morale: 55,
  },
  uprisingResult: null,
  gameStatus: 'playing',
}));
assert(
  useGameStore.getState().triggerPreUprisingVictory().success === false,
  'Phất Cờ must reject below-minimum 450/4000/350 thresholds'
);

useGameStore.setState((s) => ({
  resources: {
    ...s.resources,
    troops: 2250,
    eliteTroops: 450,
    food: 22000,
    weapons: 2200,
    morale: 90,
  },
  scoutedRegionIds: { tay_do: 1, quan_du: 2 },
  campaignStats: { ...s.campaignStats, raidsRepelled: 2, citiesCaptured: 0 },
  regionLayouts: {
    ...s.regionLayouts,
    lam_son: {
      ...s.regionLayouts.lam_son,
      buildings: s.regionLayouts.lam_son.buildings.map((b) =>
        b.type === 'main_hall' ? { ...b, level: 4, status: 'active' as const } : b
      ),
    },
  },
  uprisingResult: null,
  gameStatus: 'playing',
}));
const rankARes = useGameStore.getState().triggerPreUprisingVictory();
assert(rankARes.success, `Expected Phất Cờ Rank A to succeed: ${rankARes.message}`);
assert(
  useGameStore.getState().uprisingResult?.rank === 'A',
  `Expected >2000 troops to achieve rank A, got ${useGameStore.getState().uprisingResult?.rank}`
);

useGameStore.setState((s) => ({
  resources: {
    ...s.resources,
    troops: 3200,
    eliteTroops: 850,
    food: 38000,
    weapons: 3200,
    morale: 95,
  },
  scoutedRegionIds: { tay_do: 1, quan_du: 2 },
  campaignStats: { ...s.campaignStats, raidsRepelled: 4, citiesCaptured: 2 },
  uprisingResult: null,
  gameStatus: 'playing',
}));
const winRes = useGameStore.getState().triggerPreUprisingVictory();
assert(winRes.success, `Expected Phất Cờ to succeed: ${winRes.message}`);
const afterWin = useGameStore.getState();
assert(afterWin.gameStatus === 'victory', 'Expected gameStatus victory');
assert(afterWin.uprisingResult?.rank === 'S', `Expected rank S, got ${afterWin.uprisingResult?.rank}`);
assert(afterWin.uprisingResult?.citiesCaptured === 2 && afterWin.uprisingResult?.raidsRepelled === 4, 'Expected citiesCaptured & raidsRepelled recorded in uprisingResult');

// 6. Day 1 starter estate (main_hall Lv.0, 2 houses, damaged food_storage & armory) + repair -> Lv.1 + build farm/forge
useGameStore.getState().resetGame();
const day1State = useGameStore.getState();
assert(day1State.pendingRefugees.length === 0, 'Day 1 should not spawn refugees before Gate is built');
const baseLayout = day1State.regionLayouts.lam_son;
assert(baseLayout.buildings.length === 5 && baseLayout.buildings.some((b) => b.type === 'main_hall'), `Starter estate must have 5 buildings (main_hall, 2 houses, food_storage, armory), got ${baseLayout.buildings.length}`);
const starterMainHall = baseLayout.buildings.find((b) => b.type === 'main_hall')!;
assert(starterMainHall.supervisorGeneralId === 'le_loi', 'Starter main_hall must assign Lê Lợi as default supervisor');
const starterFoodStorage = baseLayout.buildings.find((b) => b.type === 'food_storage')!;
const starterArmory = baseLayout.buildings.find((b) => b.type === 'armory')!;
assert(starterMainHall.level === 0, `Starter main_hall must start at Lv.0, got ${starterMainHall.level}`);
assert(starterFoodStorage.hp < starterFoodStorage.maxHp && starterArmory.hp < starterArmory.maxHp, 'Starter food_storage & armory must start damaged requiring repair');
assert(useGameStore.getState().upgradeBaseBuilding('lam_son', starterMainHall.id).success === false, 'main_hall Lv.0 upgrade must block until warehouses repaired');
assert(useGameStore.getState().placeBaseBuilding('lam_son', 'farm', 7, 19).success === false, 'Cannot build farm before main_hall Lv.1');

assert(useGameStore.getState().repairBaseBuilding('lam_son', starterFoodStorage.id).success, 'Repairing starter food_storage must succeed');
assert(useGameStore.getState().repairBaseBuilding('lam_son', starterArmory.id).success, 'Repairing starter armory must succeed');
assert(useGameStore.getState().upgradeBaseBuilding('lam_son', starterMainHall.id).success, 'Upgrading main_hall Lv.0 -> Lv.1 must succeed after repairs');
useGameStore.getState().tickRegionConstruction();
useGameStore.getState().tickRegionConstruction();
assert(
  useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.type === 'main_hall')!.level === 1,
  'main_hall must reach Lv.1 after 2 days'
);

const starterCap = getBasePopulationCap(baseLayout);
const starterCaps = getBaseStorageCaps(baseLayout);
assert(starterCap >= 360, `Expected starter population cap >= 360, got ${starterCap}`);
assert(starterCaps.foodCap >= 4500 && starterCaps.materialCap >= 700, 'Expected starter storage caps from food_storage & armory');

// Build starter farm & forge after reaching main_hall Lv.1
assert(useGameStore.getState().placeBaseBuilding('lam_son', 'forge', 14, 20).success, 'Building forge after Lv.1 must succeed');
assert(useGameStore.getState().placeBaseBuilding('lam_son', 'farm', 7, 19).success, 'Building farm after Lv.1 must succeed');
for (let d = 0; d < 4; d++) {
  useGameStore.getState().tickRegionConstruction();
}

// Dispatch and accept a refugee wave
useGameStore.getState().dispatchRefugeeRecruit('lam_son');
const stateBeforeRef = useGameStore.getState();
const waveId = stateBeforeRef.pendingRefugees[0].id;
const idleBeforeRef = stateBeforeRef.cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers;
const refRes = stateBeforeRef.acceptRefugeeWave(waveId, 'full');
assert(refRes.success, `Expected acceptRefugeeWave to succeed: ${refRes.message}`);
assert(
  useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers > idleBeforeRef,
  'Accepting refugees must increase idleLaborers'
);

// Natural growth on day % 5 === 0 (ensure House capacity has headroom above initial pop)
useGameStore.setState((s) => ({
  day: 4,
  isPaused: false,
  resources: { ...s.resources, food: 2000, morale: 90 },
  regionLayouts: {
    ...s.regionLayouts,
    lam_son: {
      ...s.regionLayouts.lam_son,
      buildings: s.regionLayouts.lam_son.buildings.map((b) =>
        b.type === 'house' ? { ...b, level: 2 } : b
      ),
    },
  },
}));
const popBeforeGrowth = useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!;
const laborBeforeGrowth = popBeforeGrowth.idleLaborers + popBeforeGrowth.farmLaborers;
useGameStore.getState().tick();
const popAfterGrowth = useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!;
assert(
  popAfterGrowth.idleLaborers + popAfterGrowth.farmLaborers > laborBeforeGrowth,
  'Natural population growth must increase total laborers on day 5'
);

// 7. Timed 3D Forge order (smith allocation, cancel refund, completion return)
const forgeId = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.type === 'forge')!.id;
const swordsBeforeForge = useGameStore.getState().resources.swords;
const oreBeforeForge = useGameStore.getState().resources.ironOre ?? 0;
const goldBeforeForge = useGameStore.getState().resources.gold;
const smithsBefore = useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.forgeLaborers;

const forgeStart = useGameStore.getState().craftWeaponAtForge3D('lam_son', forgeId, 'sword');
assert(forgeStart.success, `Expected forge order start: ${forgeStart.message}`);
assert(useGameStore.getState().resources.swords === swordsBeforeForge, 'Forge must NOT deliver weapons instantaneously');
assert((useGameStore.getState().resources.ironOre ?? 0) < oreBeforeForge && useGameStore.getState().resources.gold < goldBeforeForge, 'Forge must deduct ore & gold upfront');
assert(
  useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.forgeLaborers === smithsBefore + getForgeSmithsNeeded(1),
  'Forge start must assign real forgeLaborers'
);

const forgeBusy = useGameStore.getState().craftWeaponAtForge3D('lam_son', forgeId, 'sword');
assert(forgeBusy.success === false, 'Forge must reject concurrent order while busy');

const cancelRes = useGameStore.getState().cancelForgeOrder3D('lam_son', forgeId);
assert(cancelRes.success, 'Cancel forge order must succeed');
assert((useGameStore.getState().resources.ironOre ?? 0) === oreBeforeForge && useGameStore.getState().resources.gold === goldBeforeForge, 'Cancel forge must refund 100% ore & gold');
assert(
  useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.forgeLaborers === smithsBefore,
  'Cancel forge must return smiths from forgeLaborers'
);

// Assign supervisor -> 3-day forging
const supRes = useGameStore.getState().assignBuildingSupervisor('lam_son', forgeId, 'le_lai');
assert(supRes.success, `Expected supervisor assignment to succeed: ${supRes.message}`);
useGameStore.getState().craftWeaponAtForge3D('lam_son', forgeId, 'sword');
for (let d = 0; d < 3; d++) {
  useGameStore.getState().tickRegionConstruction();
}
assert(useGameStore.getState().resources.swords === swordsBeforeForge + 15, 'Supervised forge with Lê Lai (ML 84 -> +5 bonus) must deliver +15 swords after 3 days');
assert(
  useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.forgeLaborers === smithsBefore,
  'Completed forge order must return smiths from forgeLaborers'
);
assert(
  useGameStore.getState().resources.weapons ===
    useGameStore.getState().resources.swords + useGameStore.getState().resources.bows + useGameStore.getState().resources.spears,
  'resources.weapons must equal swords + bows + spears'
);

// 8. Unified 3D Farm seasonal harvest (15/5 & 15/10), farmLaborers allocation & pause toggle
const farmId = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.type === 'farm')!.id;
useGameStore.setState({ day: 10, month: 5, year: 1416 });
const farmProgBeforePause = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.id === farmId)!.farmProgressDays ?? 0;
useGameStore.getState().toggleFarm3DActive('lam_son', farmId);
useGameStore.getState().tickRegionConstruction();
assert(
  (useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.id === farmId)!.farmProgressDays ?? 0) === farmProgBeforePause,
  'Paused farm must not advance progress'
);
useGameStore.getState().toggleFarm3DActive('lam_son', farmId);
for (let d = 0; d < 4; d++) {
  useGameStore.getState().tickRegionConstruction();
}
const farmMid = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.id === farmId)!;
assert((farmMid.assignedWorkers ?? 0) > 0, 'Active 3D Farm must allocate real farmLaborers');
const foodBeforeSeasonalHarvest = useGameStore.getState().resources.food;
useGameStore.setState({ day: 15, month: 5, year: 1416 });
useGameStore.getState().tickRegionConstruction();
assert(useGameStore.getState().resources.food > foodBeforeSeasonalHarvest, '3D Farm must harvest on Vụ Chiêm (15/5)');

// 8b. Ambush blockedTiles collision + resolveAmbush3D roster sync + Defense watchtower fire & casualty deduction
const baseAmbushForm = useGameStore.getState().formations[0];
const testAmbushForm = {
  ...baseAmbushForm,
  roster: { swordsman: 20, spearman: 20, archer: 10, cavalry: 5, elephant: 0, scout: 0, supply_cart: 0 },
  totalTroops: 55,
};
useGameStore.setState((s) => ({
  formations: s.formations.map((f, idx) => (idx === 0 ? testAmbushForm : f)),
}));
const ambush = createAmbushBattle(testAmbushForm, 'Đèo Rừng Phục Kích', 40);
const trappedUnit = ambush.units.find((u) => u.faction === 'lam_son')!;
trappedUnit.x = 5.1;
trappedUnit.z = 12.5; // col 4, row 12 -> (4+12)%2===0 is a blocked forest tile
const steppedAmbush = stepAmbushBattle(
  { ...ambush, moveTargets: { [trappedUnit.id]: { x: 4.5, z: 12.5 } } },
  0.25
);
const lsAfterBlocked = steppedAmbush.units.find((u) => u.id === trappedUnit.id)!;
assert(lsAfterBlocked.x >= 5.0, `Ambush unit must be blocked from entering blocked forest tile (4,12), got x=${lsAfterBlocked.x}`);

useGameStore.getState().resolveAmbush3D({ ...ambush, status: 'victory' });
const syncedForm = useGameStore.getState().formations.find((f) => f.id === testAmbushForm.id);
assert(!syncedForm || syncedForm.totalTroops <= testAmbushForm.totalTroops, 'resolveAmbush3D must sync exact troop count without resurrecting min 10');

const lsCityBeforeDef = useGameStore.getState().cities.find((c) => c.id === 'lam_son')!;
const lsLayoutWithTower = useGameStore.getState().getOrCreateRegionLayout('lam_son');
const defBattle = createDefenseBattle(lsCityBeforeDef, lsLayoutWithTower, 60);
const tower = lsLayoutWithTower.buildings.find((b) => b.type === 'watchtower');
if (tower && defBattle.units.some((u) => u.faction === 'ming')) {
  const mingU = { ...defBattle.units.find((u) => u.faction === 'ming')!, x: tower.col + 1, z: tower.row + 1 };
  const beforeTowerHp = mingU.hp;
  const afterTowerStep = stepDefenseBattle({ ...defBattle, units: [mingU] }, 0.5);
  assert(afterTowerStep.units[0].hp < beforeTowerHp, 'Defense watchtower must fire and damage nearby Ming enemies');
}
const garrisonLossTest = {
  ...defBattle,
  status: 'victory' as const,
  initialGarrisonSoldiers: 15,
  units: defBattle.units.filter((u) => u.faction !== 'lam_son'),
};
const troopsBeforeDefResolve = useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.troops;
useGameStore.getState().resolveDefense3D(garrisonLossTest);
assert(
  useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.troops < troopsBeforeDefResolve,
  'resolveDefense3D must deduct garrison casualties from city.troops'
);

// 9. promoteToEliteTroops weapon deduction + Market weapon sync
useGameStore.getState().resetGame();
useGameStore.setState((s) => ({
  regionLayouts: {
    ...s.regionLayouts,
    lam_son: {
      ...s.regionLayouts.lam_son,
      buildings: [
        ...s.regionLayouts.lam_son.buildings,
        {
          id: 'test_barracks_lv3',
          type: 'barracks' as const,
          level: 3,
          col: 8,
          row: 13,
          spanCols: 3,
          spanRows: 3,
          hp: 900,
          maxHp: 900,
          status: 'active' as const,
        },
        {
          id: 'test_market_lv2',
          type: 'market' as const,
          level: 2,
          col: 15,
          row: 13,
          spanCols: 3,
          spanRows: 3,
          hp: 520,
          maxHp: 520,
          status: 'active' as const,
        },
      ],
    },
  },
}));
const weaponsBeforeElite = useGameStore.getState().resources.weapons;
const eliteRes = useGameStore.getState().promoteToEliteTroops('lam_son', 5);
assert(eliteRes.success, `Expected elite promotion to succeed: ${eliteRes.message}`);
assert(useGameStore.getState().resources.weapons === weaponsBeforeElite - 5, 'promoteToEliteTroops must deduct 5 weapons from pool');

const weaponsBeforeSell = useGameStore.getState().resources.weapons;
const sellRes = useGameStore.getState().sellBaseResourceAtMarket('lam_son', 'swords', 5);
assert(sellRes.success, `Expected market sword sale to succeed: ${sellRes.message}`);
assert(useGameStore.getState().resources.weapons === weaponsBeforeSell - 5, 'Market weapon sale must sync resources.weapons');

console.log('PASS: preUprisingLoop tests');
