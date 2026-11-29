import './setupTest.cjs';
import { useGameStore } from '../../store/gameStore';
import { formatRemainingDays, roundRemainingDays } from '../formatters';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

// 1. Floating-point day precision across Canh -> Day transition
assert(roundRemainingDays(5.419 - 1) === 4.419, `Expected exact 4.419, got ${roundRemainingDays(5.419 - 1)}`);
assert(formatRemainingDays(4.4190000000000005) === '4.4', `Expected '4.4', got ${formatRemainingDays(4.4190000000000005)}`);
assert(formatRemainingDays(0.083) === '0.1', `Expected '0.1', got ${formatRemainingDays(0.083)}`);
assert(formatRemainingDays(5) === '5', `Expected '5', got ${formatRemainingDays(5)}`);

useGameStore.setState(s => ({
  timeMode: 'hour',
  canhHour: 4,
  isPaused: false,
  structures: [
    ...s.structures,
    {
      id: 'test_build_precision',
      type: 'farm',
      name: 'Đồn Điền Thử Nghiệm',
      cityId: 'lam_son',
      x: 55.6,
      y: 48.1,
      status: 'building',
      buildDaysRemaining: 6,
      buildDaysTotal: 6,
      cropCycleDays: 90,
      builderWorkers: 5,
      assignedWorkers: 0,
      maxWorkers: 25,
      level: 1,
      gridSize: 5,
      cropDays: 0,
      terrain: 'plains',
    },
  ],
}));

// Advance 7 canh hours in hour mode, then 1 day tick
for (let i = 0; i < 7; i++) {
  useGameStore.getState().tickCanh();
}
const afterCanhStruct = useGameStore.getState().structures.find(st => st.id === 'test_build_precision')!;
assert(afterCanhStruct.buildDaysRemaining === 5.419 || Number(afterCanhStruct.buildDaysRemaining.toFixed(3)) === afterCanhStruct.buildDaysRemaining,
  `Expected <=3 decimal places after tickCanh, got ${afterCanhStruct.buildDaysRemaining}`);

useGameStore.getState().tick();
const afterDayStruct = useGameStore.getState().structures.find(st => st.id === 'test_build_precision')!;
const strVal = String(afterDayStruct.buildDaysRemaining);
assert(!strVal.includes('00000'), `Floating-point drift detected after Canh->Day tick: ${strVal}`);

// 2. Suspicion 100% triggers pendingMingRaid modal & pauses cleanly instead of old BattleResultModal
useGameStore.setState(s => ({
  suspicion: 99.95,
  timeMode: 'day',
  isWarMode: false,
  isBattleModalOpen: false,
  currentBattle: null,
  pendingMingRaid: null,
  isPaused: false,
  cities: s.cities.map(c =>
    c.id === 'lam_son' && c.population
      ? { ...c, population: { ...c.population, combatTroops: 250 } }
      : c
  ),
}));

useGameStore.getState().tick();
const afterSusp = useGameStore.getState();
assert(afterSusp.isBattleModalOpen === false && afterSusp.currentBattle === null, 'Suspicion 100% must NOT open old BattleResultModal');
assert(afterSusp.suspicion === 35, `Expected suspicion reset to 35 after raid trigger, got ${afterSusp.suspicion}`);
assert(afterSusp.isPaused === true, 'Expected game paused when pendingMingRaid triggers');
assert(Boolean(afterSusp.pendingMingRaid) && afterSusp.pendingMingRaid!.enemyTroops >= 80, 'Expected pendingMingRaid created with enemyTroops');

// 3. Choosing 'defense' opens 3D Defense battle cleanly
useGameStore.getState().chooseMingRaidResponse('defense');
const afterChoose = useGameStore.getState();
assert(afterChoose.pendingMingRaid === null, 'pendingMingRaid should clear after response');
assert(Boolean(afterChoose.activeDefenseBattle) && afterChoose.activeDefenseBattle!.status === 'fighting', 'Expected 3D defense battle started');

console.log('suspicionAndDayPrecision tests passed!');
