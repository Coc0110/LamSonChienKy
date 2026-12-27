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

// 3. Unified 2D War Room Raid Responses (Nghênh chiến 3-day prep, Cố thủ fortified dot, Rút lui Chí Linh) + Repair Lock
useGameStore.getState().chooseMingRaidResponse('defense');
const afterDefense = useGameStore.getState();
assert(afterDefense.pendingMingRaid === null, 'pendingMingRaid should clear after response');
assert(
  afterDefense.warRoomSession?.mode === 'raid_defense' &&
    afterDefense.inkStreams.some(s => s.faction === 'lam_son' && s.isGarrisonedAtBase === true),
  'Defense choice must launch 2D War Room with fortified Lam Son garrison dot'
);
const repairLockedDuringWar = useGameStore.getState().repairBaseBuilding('lam_son', 'any_id');
assert(repairLockedDuringWar.success === false, 'repairBaseBuilding must be locked during active war/evacuation');

// Test Nghênh chiến (3-day Ming departure countdown)
useGameStore.getState().startRaidInWarRoom(
  { cityId: 'lam_son', cityName: 'Lam Sơn', sourceCityId: 'quan_du', sourceName: 'Ải Quan Du', enemyTroops: 300 },
  'ambush'
);
const afterAmbush = useGameStore.getState();
assert(
  afterAmbush.warRoomSession?.mode === 'raid_intercept' &&
    afterAmbush.warRoomSession.prepDaysRemaining === 3.0 &&
    afterAmbush.inkStreams.some(s => s.faction === 'ming' && (s.departDelayDays ?? 0) >= 2.9),
  'Ambush choice must grant 3-day prep countdown before Ming departs'
);

// Test Rút lui lên Núi Chí Linh
useGameStore.getState().startRaidInWarRoom(
  { cityId: 'lam_son', cityName: 'Lam Sơn', sourceCityId: 'da_cang', sourceName: 'Đồn Đa Căng', enemyTroops: 320 },
  'evacuate'
);
const afterEvac = useGameStore.getState();
assert(
  afterEvac.warRoomSession?.mode === 'raid_evacuate' &&
    afterEvac.warRoomSession.evacuationPhase === 'retreating' &&
    afterEvac.inkStreams.some(s => s.faction === 'lam_son' && s.waypoints.length > 0),
  'Evacuate choice must plot retreating ink stream toward Chi Linh in 2D War Room'
);

// Test per-garrison suspicion triggering non-Tay-Do garrison (Ải Quan Du) + targeted bribery
useGameStore.getState().closeWarRoomSession();
useGameStore.setState(s => ({
  timeMode: 'day',
  isPaused: false,
  pendingMingRaid: null,
  evacuationDaysRemaining: 0,
  suspicion: 99.9,
  garrisonSuspicion: { tay_do: 20, quan_du: 99.9, kinh_long: 15, da_cang: 15, nga_lac: 10 },
  resources: { ...s.resources, gold: 1000 },
  cities: s.cities.map(c =>
    c.id === 'lam_son' && c.population
      ? { ...c, training: null, population: { ...c.population, combatTroops: 260 } }
      : c
  ),
}));
useGameStore.getState().tick();
const afterQuanDuTrigger = useGameStore.getState();
assert(
  afterQuanDuTrigger.pendingMingRaid?.sourceCityId === 'quan_du',
  `Expected Ải Quan Du to trigger raid when it hits 100%, got ${afterQuanDuTrigger.pendingMingRaid?.sourceCityId}`
);
const beforeBribe = afterQuanDuTrigger.garrisonSuspicion.quan_du ?? 0;
useGameStore.getState().bribeMingOfficials('quan_du');
const afterBribe = useGameStore.getState().garrisonSuspicion.quan_du ?? 0;
assert(afterBribe < beforeBribe, `Targeted bribe on quan_du must reduce quan_du suspicion (${beforeBribe} -> ${afterBribe})`);

// 4. Suspicion rate multiplier decay (day 1/16) & bribeCount quarterly decay + evacuation freeze
useGameStore.setState(s => ({
  day: 31,
  month: 3,
  year: 1416,
  isPaused: false,
  pendingMingRaid: null,
  activeDefenseBattle: null,
  warRoomSession: null,
  suspicion: 10,
  garrisonSuspicion: { tay_do: 10, quan_du: 8, kinh_long: 8, da_cang: 8, nga_lac: 6 },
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
const repairLockedDuringEvac = useGameStore.getState().repairBaseBuilding('lam_son', 'any_id');
assert(repairLockedDuringEvac.success === false, 'repairBaseBuilding must be locked while evacuationDaysRemaining > 0');

// 5. Chí Linh reactive Ming AI: (a) Conceal stance -> Ming occupies & withdraws when occupation completes; (b) Cutting supply forces early withdrawal; (c) Loud harassment triggers Ming pursuit up Chi Linh
useGameStore.getState().resetGame();
useGameStore.getState().startRaidInWarRoom(
  { cityId: 'lam_son', cityName: 'Lam Sơn', sourceCityId: 'tay_do', sourceName: 'Thành Tây Đô', enemyTroops: 300 },
  'evacuate'
);
// Move Ming directly onto Lam Son to simulate occupation phase
useGameStore.setState(s => ({
  warRoomRealtime: true,
  inkStreams: s.inkStreams.map(st =>
    st.faction === 'ming' && st.role === 'combat'
      ? { ...st, departDelayDays: 0, trail: [{ x: 55.6, y: 48.1 }], waypoints: [] }
      : st.faction === 'lam_son'
      ? { ...st, trail: [{ x: 52.75, y: 47.71 }], waypoints: [] }
      : st
  ),
}));
useGameStore.getState().setChiLinhStance('conceal');
useGameStore.getState().stepInkWar(0.5);
assert(
  useGameStore.getState().warRoomSession?.evacuationPhase === 'chi_linh_standoff',
  'Ming arriving at Lam Son during evacuation must enter chi_linh_standoff occupation'
);
// After 5 days concealing on Chi Linh -> Ming withdraws!
for (let i = 0; i < 10; i++) {
  useGameStore.getState().stepInkWar(0.5);
}
assert(
  useGameStore.getState().warRoomSession?.evacuationPhase === 'ming_withdrawing',
  `Concealing on Chi Linh until occupation completes must force Ming withdrawal (got ${useGameStore.getState().warRoomSession?.evacuationPhase})`
);

// Now test loud harassment without cutting supply -> Ming pursues up Chi Linh!
useGameStore.getState().startRaidInWarRoom(
  { cityId: 'lam_son', cityName: 'Lam Sơn', sourceCityId: 'tay_do', sourceName: 'Thành Tây Đô', enemyTroops: 300 },
  'evacuate'
);
useGameStore.setState(s => ({
  warRoomRealtime: true,
  inkStreams: s.inkStreams.map(st =>
    st.faction === 'ming' && st.role === 'combat'
      ? { ...st, departDelayDays: 0, supplyLevel: 90, isSupplyCut: false, trail: [{ x: 55.6, y: 48.1 }], waypoints: [] }
      : st.faction === 'lam_son'
      ? { ...st, trail: [{ x: 54.0, y: 47.9 }], waypoints: [] }
      : st
  ),
}));
useGameStore.getState().setChiLinhStance('harass');
for (let i = 0; i < 6; i++) {
  useGameStore.getState().stepInkWar(0.5);
}
assert(
  useGameStore.getState().warRoomSession?.evacuationPhase === 'ming_pursuing',
  `Loud harassment near Lam Son without cutting supply must provoke Ming pursuit to Chi Linh (got ${useGameStore.getState().warRoomSession?.evacuationPhase})`
);

// 6. Direct Defeat transition when Lam Son is wiped out during a Ming raid
useGameStore.getState().resetGame();
useGameStore.getState().startRaidInWarRoom(
  { cityId: 'lam_son', cityName: 'Lam Sơn', sourceCityId: 'tay_do', sourceName: 'Thành Tây Đô', enemyTroops: 300 },
  'defense'
);
useGameStore.setState(s => ({
  isPaused: false,
  inkStreams: s.inkStreams.filter(st => st.faction === 'ming'),
}));
useGameStore.getState().stepInkWar(0.1);
assert(
  useGameStore.getState().gameStatus === 'defeat' && useGameStore.getState().warRoomSession === null,
  'Losing all Lam Son streams in a Ming raid must transition directly into campaign defeat ending'
);

console.log('suspicionAndDayPrecision tests passed!');
