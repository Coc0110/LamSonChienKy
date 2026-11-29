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
  evacuationDaysRemaining: 0,
  cities: s.cities.map(c =>
    c.id === 'lam_son'
      ? {
          ...c,
          training: {
            generalId: 'le_loi',
            traineesCount: 10,
            swappedCount: 0,
            totalDays: 6,
            remainingDays: 6,
          },
        }
      : c
  ),
}));

// Advance 7 canh hours in hour mode, then 1 day tick
for (let i = 0; i < 7; i++) {
  useGameStore.getState().tickCanh();
}
const afterCanhTrain = useGameStore.getState().cities.find(c => c.id === 'lam_son')!.training!;
assert(
  Number(afterCanhTrain.remainingDays.toFixed(3)) === afterCanhTrain.remainingDays,
  `Expected <=3 decimal places after tickCanh, got ${afterCanhTrain.remainingDays}`
);

useGameStore.getState().tick();
const afterDayTrain = useGameStore.getState().cities.find(c => c.id === 'lam_son')!.training!;
const strVal = String(afterDayTrain.remainingDays);
assert(!strVal.includes('00000'), `Floating-point drift detected after Canh->Day tick: ${strVal}`);

// 2. Suspicion 100% triggers pendingMingRaid modal & pauses cleanly
useGameStore.setState(s => ({
  suspicion: 99.95,
  timeMode: 'day',
  isWarMode: false,
  pendingMingRaid: null,
  isPaused: false,
  cities: s.cities.map(c =>
    c.id === 'lam_son' && c.population
      ? { ...c, training: null, population: { ...c.population, combatTroops: 250 } }
      : c
  ),
}));

useGameStore.getState().tick();
const afterSusp = useGameStore.getState();
assert(afterSusp.suspicion === 35, `Expected suspicion reset to 35 after raid trigger, got ${afterSusp.suspicion}`);
assert(afterSusp.isPaused === true, 'Expected game paused when pendingMingRaid triggers');
assert(Boolean(afterSusp.pendingMingRaid) && afterSusp.pendingMingRaid!.enemyTroops >= 80, 'Expected pendingMingRaid created with enemyTroops');

// 3. Choosing 'defense' opens 3D Defense battle cleanly
useGameStore.getState().chooseMingRaidResponse('defense');
const afterChoose = useGameStore.getState();
assert(afterChoose.pendingMingRaid === null, 'pendingMingRaid should clear after response');
assert(Boolean(afterChoose.activeDefenseBattle) && afterChoose.activeDefenseBattle!.status === 'fighting', 'Expected 3D defense battle started');

// 4. Suspicion rate multiplier decay (day 1/16) & bribeCount quarterly decay + evacuation freeze
useGameStore.setState(s => ({
  day: 31,
  month: 3,
  year: 1416,
  isPaused: false,
  pendingMingRaid: null,
  activeDefenseBattle: null,
  suspicion: 10,
  suspicionRateMultiplier: 1.5,
  bribeCount: 3,
  evacuationDaysRemaining: 5,
  cities: s.cities.map(c =>
    c.id === 'lam_son'
      ? {
          ...c,
          training: { generalId: 'le_loi', traineesCount: 10, swappedCount: 0, totalDays: 5, remainingDays: 5 },
        }
      : c
  ),
}));
useGameStore.getState().tick();
const afterQuarterTick = useGameStore.getState();
assert(afterQuarterTick.day === 1 && afterQuarterTick.month === 4, 'Expected transition to 1/4/1416');
assert(afterQuarterTick.suspicionRateMultiplier === 1.45, `Expected suspicionRateMultiplier decay to 1.45, got ${afterQuarterTick.suspicionRateMultiplier}`);
assert(afterQuarterTick.bribeCount === 2, `Expected quarterly bribeCount decay to 2, got ${afterQuarterTick.bribeCount}`);
assert(afterQuarterTick.cities.find(c => c.id === 'lam_son')!.training!.remainingDays === 5, 'Training must stay frozen during evacuation');

console.log('suspicionAndDayPrecision tests passed!');
