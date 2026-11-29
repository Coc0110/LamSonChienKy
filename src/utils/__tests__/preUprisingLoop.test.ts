import './setupTest.cjs';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { PRE_UPRISING_QUESTS } from '../../data/quests';
import { getBasePopulationCap, getBaseStorageCaps } from '../../data/regionBuildings';
import { createSiegeBattle, isValidSiegeDeployCell } from '../siegeCombatEngine';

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

// 5. triggerPreUprisingVictory S-rank & bonuses
useGameStore.setState((s) => ({
  resources: {
    ...s.resources,
    troops: 450,
    eliteTroops: 35,
    food: 4000,
    weapons: 350,
    morale: 95,
  },
  scoutedRegionIds: { tay_do: 1, quan_du: 2 },
  campaignStats: { ...s.campaignStats, raidsRepelled: 2, citiesCaptured: 1 },
  uprisingResult: null,
  gameStatus: 'playing',
}));
const winRes = useGameStore.getState().triggerPreUprisingVictory();
assert(winRes.success, `Expected Phất Cờ to succeed: ${winRes.message}`);
const afterWin = useGameStore.getState();
assert(afterWin.gameStatus === 'victory', 'Expected gameStatus victory');
assert(afterWin.uprisingResult?.rank === 'S', `Expected rank S, got ${afterWin.uprisingResult?.rank}`);
assert(afterWin.uprisingResult?.citiesCaptured === 1 && afterWin.uprisingResult?.raidsRepelled === 2, 'Expected citiesCaptured & raidsRepelled recorded in uprisingResult');

// 6. Day 1 starter refugee wave + 3D House capacity + natural population growth
useGameStore.getState().resetGame();
const day1State = useGameStore.getState();
assert(day1State.pendingRefugees.length >= 1, 'Day 1 should start with an initial refugee wave outside Lam Son gate');
const baseLayout = day1State.regionLayouts.lam_son;
const starterCap = getBasePopulationCap(baseLayout);
const starterCaps = getBaseStorageCaps(baseLayout);
assert(starterCap > 300, `Expected starter population cap > 300, got ${starterCap}`);
assert(starterCaps.foodCap >= 4500 && starterCaps.materialCap >= 700, 'Expected starter storage caps from food_storage & armory');

// Accept initial refugee wave
const waveId = day1State.pendingRefugees[0].id;
const idleBeforeRef = day1State.cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers;
const refRes = day1State.acceptRefugeeWave(waveId, 'full');
assert(refRes.success, `Expected acceptRefugeeWave to succeed: ${refRes.message}`);
assert(
  useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers > idleBeforeRef,
  'Accepting refugees must increase idleLaborers'
);

// Natural growth on day % 5 === 0
useGameStore.setState((s) => ({
  day: 4,
  isPaused: false,
  resources: { ...s.resources, food: 2000, morale: 90 },
}));
const idleBeforeGrowth = useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers;
useGameStore.getState().tick();
assert(
  useGameStore.getState().cities.find((c) => c.id === 'lam_son')!.population!.idleLaborers > idleBeforeGrowth,
  'Natural population growth must increase idleLaborers on day 5'
);

// 7. Timed 3D Forge order (4 days normal, 3 days supervised, cancel refund, completion delivery)
const forgeId = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.type === 'forge')!.id;
const swordsBeforeForge = useGameStore.getState().resources.swords;
const oreBeforeForge = useGameStore.getState().resources.ironOre ?? 0;
const goldBeforeForge = useGameStore.getState().resources.gold;

const forgeStart = useGameStore.getState().craftWeaponAtForge3D('lam_son', forgeId, 'sword');
assert(forgeStart.success, `Expected forge order start: ${forgeStart.message}`);
assert(useGameStore.getState().resources.swords === swordsBeforeForge, 'Forge must NOT deliver weapons instantaneously');
assert((useGameStore.getState().resources.ironOre ?? 0) < oreBeforeForge && useGameStore.getState().resources.gold < goldBeforeForge, 'Forge must deduct ore & gold upfront');

const forgeBusy = useGameStore.getState().craftWeaponAtForge3D('lam_son', forgeId, 'sword');
assert(forgeBusy.success === false, 'Forge must reject concurrent order while busy');

const cancelRes = useGameStore.getState().cancelForgeOrder3D('lam_son', forgeId);
assert(cancelRes.success, 'Cancel forge order must succeed');
assert((useGameStore.getState().resources.ironOre ?? 0) === oreBeforeForge && useGameStore.getState().resources.gold === goldBeforeForge, 'Cancel forge must refund 100% ore & gold');

// Assign supervisor -> 3-day forging
const supRes = useGameStore.getState().assignBuildingSupervisor('lam_son', forgeId, 'le_lai');
assert(supRes.success, `Expected supervisor assignment to succeed: ${supRes.message}`);
useGameStore.getState().craftWeaponAtForge3D('lam_son', forgeId, 'sword');
for (let d = 0; d < 3; d++) {
  useGameStore.getState().tickRegionConstruction();
}
assert(useGameStore.getState().resources.swords === swordsBeforeForge + 10, 'Supervised forge must deliver +10 swords after 3 days');
assert(
  useGameStore.getState().resources.weapons ===
    useGameStore.getState().resources.swords + useGameStore.getState().resources.bows + useGameStore.getState().resources.spears,
  'resources.weapons must equal swords + bows + spears'
);

// 8. 3D Farm 15-day harvest + pause toggle
const farmId = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.type === 'farm')!.id;
const foodBeforeFarm = useGameStore.getState().resources.food;
const farmProgBeforePause = useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.id === farmId)!.farmProgressDays ?? 0;
useGameStore.getState().toggleFarm3DActive('lam_son', farmId);
useGameStore.getState().tickRegionConstruction();
assert(
  (useGameStore.getState().regionLayouts.lam_son.buildings.find((b) => b.id === farmId)!.farmProgressDays ?? 0) === farmProgBeforePause,
  'Paused farm must not advance progress'
);
useGameStore.getState().toggleFarm3DActive('lam_son', farmId);
for (let d = 0; d < 15; d++) {
  useGameStore.getState().tickRegionConstruction();
}
assert(useGameStore.getState().resources.food > foodBeforeFarm, '3D Farm must harvest food after 15 active days');

// 9. promoteToEliteTroops weapon deduction + Market weapon sync
useGameStore.setState((s) => ({
  regionLayouts: {
    ...s.regionLayouts,
    lam_son: {
      ...s.regionLayouts.lam_son,
      buildings: s.regionLayouts.lam_son.buildings.map((b) =>
        b.type === 'barracks' ? { ...b, level: 3 } : b
      ),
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
