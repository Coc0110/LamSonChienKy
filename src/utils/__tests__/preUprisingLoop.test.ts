import './setupTest.cjs';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { PRE_UPRISING_QUESTS } from '../../data/quests';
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

console.log('PASS: preUprisingLoop tests');
