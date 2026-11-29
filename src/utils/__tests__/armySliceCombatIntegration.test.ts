import './setupTest.cjs';
import { useGameStore } from '../../store/gameStore';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

const store = useGameStore.getState();
const formId = store.formations[0].id;
const startTroopsPool = store.cities.find(c => c.id === store.formations[0].cityId)!.population!.combatTroops;

// Kho ban đầu chưa có chiến mã; kiểm thử không trừ trùng vũ khí của lính đã thao luyện
useGameStore.setState(s => ({
  resources: { ...s.resources, swords: 1, bows: 1, spears: 1, weapons: 3, horses: 10 },
  cities: s.cities.map(c =>
    c.id === 'lam_son' && c.population
      ? {
          ...c,
          population: {
            ...c.population,
            combatTroops: 64,
            trainedRoster: {
              swordsman: 19,
              spearman: 20,
              archer: 15,
              supply_cart: 0,
              cavalry: 5,
              scout: 5,
            },
          },
        }
      : c
  ),
}));

// 1. Updating roster within available city troops succeeds WITHOUT double-deducting armory swords/bows/spears
const resOk = store.updateFormationRoster(formId, {
  swordsman: 15,
  spearman: 10,
  archer: 10,
  cavalry: 2,
  elephant: 0,
  scout: 2,
  supply_cart: 1,
});
assert(resOk.success, `Expected updateFormationRoster to succeed: ${resOk.message}`);
const updatedForm = useGameStore.getState().formations.find(f => f.id === formId)!;
assert(updatedForm.totalTroops === 40, `Expected totalTroops 40, got ${updatedForm.totalTroops}`);
assert((updatedForm.layers?.frontlineMaxHp ?? 0) > 0, 'Expected frontlineMaxHp > 0');
const afterCity = useGameStore.getState().cities.find(c => c.id === updatedForm.cityId)!;
assert(afterCity.population!.combatTroops === startTroopsPool - 34, `City reserve should drop by 34, got ${afterCity.population!.combatTroops}`);
assert(useGameStore.getState().resources.horses === 6, 'Horses deducted (4)');
assert(useGameStore.getState().resources.swords === 1 && useGameStore.getState().resources.spears === 1, 'Trained troops must NOT double-deduct swords/spears');

// 2. Requesting 999,999 troops rejects cleanly without negative resources (Review Focus #2)
const before = useGameStore.getState();
const resOverflow = before.updateFormationRoster(formId, {
  swordsman: 999999, spearman: 0, archer: 0, cavalry: 0, elephant: 0, scout: 0, supply_cart: 0,
});
assert(resOverflow.success === false, 'Overflow roster must fail cleanly');
const after = useGameStore.getState();
assert(after.resources.swords >= 0 && after.resources.swords === before.resources.swords, 'Swords pool must never go negative or change on failure');
assert(after.formations.find(f => f.id === formId)!.totalTroops === 40, 'Failed edit leaves formation unchanged');

// 2b. Shrinking roster refunds resources
const shrink = useGameStore.getState().updateFormationRoster(formId, {
  swordsman: 5, spearman: 5, archer: 5, cavalry: 0, elephant: 0, scout: 0, supply_cart: 1,
});
assert(shrink.success, `Shrink should succeed: ${shrink.message}`);
assert(useGameStore.getState().resources.horses === 10, 'Horses refunded when cavalry removed');

// 2c. Elephants not in stock -> reject
const noElephants = useGameStore.getState().updateFormationRoster(formId, {
  swordsman: 5, spearman: 5, archer: 5, cavalry: 0, elephant: 3, scout: 0, supply_cart: 1,
});
assert(noElephants.success === false, 'Cannot add elephants when none in stock');

// 3. Preparing a fire trap in forest succeeds (Lam Son base stands in forest)
const trapRes = useGameStore.getState().prepareTerrainTrap(formId, 'fire');
assert(trapRes.success && useGameStore.getState().formations.find(f => f.id === formId)?.preparedTrap === 'fire', 'Expected fire trap prepared');
assert(useGameStore.getState().prepareTerrainTrap(formId, 'rockfall').success === false, 'Rockfall trap rejected in forest');

// 4. stepArmies with idle formation is a no-op and never opens the battle modal
useGameStore.getState().stepArmies(1);
assert(useGameStore.getState().formations.length === 1, 'Idle step keeps formations');

// 5. Field clash routes directly to 3D Ambush instead of obsolete 2D combat
useGameStore.setState(s => ({
  activeAmbushBattle: null,
  formations: s.formations.map(f => f.id === formId
    ? { ...f, status: 'ambushing' as const, mapPosition: { x: 55.6, y: 48.1, col: 444, row: 506 }, isStealthed: true }
    : f),
}));
const cityTay = useGameStore.getState().cities.find(c => c.id === 'tay_do')!;
const { spawnMingFieldFormation } = await import('../mingMapAI');
const ming = spawnMingFieldFormation(cityTay, { x: 55.6, y: 48.1 }, 60, 'ming_expedition');
ming.mapPosition = { x: 55.9, y: 48.1, col: 447, row: 506 };
ming.marchOrder = null;
ming.status = 'stationed';
useGameStore.setState(s => ({ formations: [...s.formations, ming] }));
useGameStore.getState().stepArmies(1);
await Promise.resolve();
const afterFight = useGameStore.getState();
assert(Boolean(afterFight.activeAmbushBattle) && afterFight.activeAmbushBattle!.status === 'fighting', 'Field clash must trigger 3D Ambush battle');
useGameStore.setState({ activeAmbushBattle: null });

// 6. Raid arrival next to a Ming city opens 3D Siege battle cleanly
const raidFormId = useGameStore.getState().createFormation('lam_son', 'Đạo Tập Kích Test');
useGameStore.setState(s => ({
  timeMode: 'day',
  isWarMode: false,
  activeSiegeBattle: null,
  formations: s.formations
    .filter(f => f.id === raidFormId)
    .map(f => ({
      ...f,
      status: 'marching' as const,
      isRouting: false,
      morale: 100,
      roster: { swordsman: 2, spearman: 2, archer: 1, cavalry: 0, elephant: 0, scout: 0, supply_cart: 1 },
      layers: { frontlineHp: 270, frontlineMaxHp: 270, backlineHp: 90, backlineMaxHp: 90, flankHp: 0, flankMaxHp: 0 },
      totalTroops: 6,
      mapPosition: { x: 60.2, y: 49.4, col: 481, row: 519 },
      marchOrder: {
        cells: [
          { col: 480, row: 519, x: 60.06, y: 49.4, terrain: 'plains' as const, moveCostDays: 0, cumulativeDays: 0, foodCost: 0 },
          { col: 481, row: 519, x: 60.2, y: 49.4, terrain: 'plains' as const, moveCostDays: 0.05, cumulativeDays: 0.05, foodCost: 1 },
        ],
        currentCellIndex: 0,
        cellProgress: 0,
        endpointAction: 'raid' as const,
        totalDays: 0.05,
        elapsedDays: 0,
        totalFoodCost: 1,
        pursuingEnemy: null,
      },
    })),
}));
useGameStore.getState().stepArmies(0.1);
await Promise.resolve();
const afterRaidArrive = useGameStore.getState();
const lsAtRaid = afterRaidArrive.formations.find(f => f.id === raidFormId);
assert(Boolean(lsAtRaid) && lsAtRaid!.totalTroops > 0 && lsAtRaid!.status === 'stationed', 'Lam Son formation must stay alive and stationed for 3D siege');
assert(Boolean(afterRaidArrive.activeSiegeBattle) && afterRaidArrive.activeSiegeBattle!.targetCityId === 'da_cang', 'Raid arrival at Đa Căng must trigger 3D Siege');

console.log('PASS: armySliceCombatIntegration tests');
