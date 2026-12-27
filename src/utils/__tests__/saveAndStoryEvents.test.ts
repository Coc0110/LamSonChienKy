import './setupTest.cjs';
import { useGameStore } from '../../store/gameStore';
import { SAVE_GAME_STORAGE_KEY } from '../../store/slices/saveSlice';
import { CAMPAIGN_STORY_EVENTS } from '../../data/campaignEvents';

function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(`FAIL: ${message}`);
}

// Mock localStorage in Node CLI environment
const storageMap = new Map<string, string>();
let throwQuotaOnSet = false;

const mockStorage: Storage = {
  get length() {
    return storageMap.size;
  },
  clear() {
    storageMap.clear();
  },
  getItem(key: string) {
    return storageMap.has(key) ? storageMap.get(key)! : null;
  },
  key(index: number) {
    return Array.from(storageMap.keys())[index] ?? null;
  },
  removeItem(key: string) {
    storageMap.delete(key);
  },
  setItem(key: string, value: string) {
    if (throwQuotaOnSet) {
      const err = new Error('QuotaExceededError: storage limit exceeded');
      err.name = 'QuotaExceededError';
      throw err;
    }
    storageMap.set(key, value);
  },
};

Object.defineProperty(globalThis, 'localStorage', {
  value: mockStorage,
  configurable: true,
  writable: true,
});

// 1. Missing save returns graceful failure
storageMap.clear();
const missingRes = useGameStore.getState().loadGame();
assert(!missingRes.success, 'Missing save must fail gracefully');

// 2. Corrupted JSON string returns graceful failure
storageMap.set(SAVE_GAME_STORAGE_KEY, '{not-valid-json!!!');
const corruptRes = useGameStore.getState().loadGame();
assert(!corruptRes.success, 'Corrupted JSON save must fail gracefully');

// 3. Valid JSON missing required fields returns graceful failure
storageMap.set(SAVE_GAME_STORAGE_KEY, JSON.stringify({ hello: 'world' }));
const schemaRes = useGameStore.getState().loadGame();
assert(!schemaRes.success, 'Save missing day/month/year must fail gracefully');

// 4. Legacy v1 save migrates cleanly
useGameStore.getState().resetGame();
const legacySave = {
  version: 1,
  savedAt: '01/05/1416',
  day: 12,
  month: 5,
  year: 1416,
  resources: { food: 4200, gold: 750, troops: 95, morale: 88 },
  cities: useGameStore.getState().cities,
  generals: useGameStore.getState().generals,
};
storageMap.set(SAVE_GAME_STORAGE_KEY, JSON.stringify(legacySave));
const v1Res = useGameStore.getState().loadGame();
assert(v1Res.success, `Legacy v1 save should migrate cleanly: ${v1Res.message}`);
assert(useGameStore.getState().day === 12 && useGameStore.getState().month === 5, 'Legacy v1 date must restore');
assert(useGameStore.getState().resources.gold === 750, 'Legacy v1 gold must restore');

// 5. QuotaExceededError on saveGame returns specific failure message
throwQuotaOnSet = true;
const quotaRes = useGameStore.getState().saveGame();
throwQuotaOnSet = false;
assert(!quotaRes.success && quotaRes.message.includes('LocalStorage'), `QuotaExceededError must be caught cleanly (got: ${quotaRes.message})`);

// 6. Normal save & load roundtrip preserves triggeredStoryEventIds
useGameStore.getState().resetGame();
useGameStore.getState().resolveStoryEvent('evt_1416_04_luong_giang_famine', 1);
const afterEvt = useGameStore.getState();
assert(afterEvt.triggeredStoryEventIds.includes('evt_1416_04_luong_giang_famine'), 'Resolved story event must be recorded');
assert(afterEvt.resources.food === 3440, `Choice B should deduct 60 food (got ${afterEvt.resources.food})`);
const saveOk = useGameStore.getState().saveGame();
assert(saveOk.success, 'Normal saveGame must succeed');
useGameStore.setState({ triggeredStoryEventIds: [] });
assert(useGameStore.getState().triggeredStoryEventIds.length === 0, 'In-memory triggeredStoryEventIds cleared');
const loadOk = useGameStore.getState().loadGame();
assert(loadOk.success, `Roundtrip loadGame must succeed: ${loadOk.message}`);
assert(
  useGameStore.getState().triggeredStoryEventIds.includes('evt_1416_04_luong_giang_famine'),
  'Roundtrip loadGame must restore triggeredStoryEventIds'
);

// 7. Early Ming patrol skirmish choice launches War Room session cleanly
assert(CAMPAIGN_STORY_EVENTS.length >= 8, 'Expected at least 8 1416-1418 campaign story events');
useGameStore.getState().resetGame();
useGameStore.getState().resolveStoryEvent('evt_1416_07_ming_patrol_skirmish', 0);
const skirmishState = useGameStore.getState();
assert(skirmishState.warRoomSession !== null, 'Skirmish choice must initialize War Room session');
assert(
  skirmishState.inkStreams.some((s) => s.faction === 'ming' && s.troops > 0),
  'Skirmish choice must spawn Ming ink stream'
);

// 8. Insufficient resources block building placement cleanly
useGameStore.getState().resetGame();
useGameStore.setState((s) => ({
  resources: { ...s.resources, gold: 0, wood: 0 },
  regionLayouts: {
    ...s.regionLayouts,
    lam_son: {
      ...s.regionLayouts.lam_son,
      buildings: s.regionLayouts.lam_son.buildings.map((b) =>
        b.type === 'main_hall' ? { ...b, level: 1 } : b
      ),
    },
  },
}));
const poorBuild = useGameStore.getState().placeBaseBuilding('lam_son', 'farm', 7, 19);
assert(!poorBuild.success, 'Placing building with 0 gold & 0 wood must be rejected');

console.log('PASS: saveAndStoryEvents tests (8 assertions passed)');
