/**
 * Reproducible Benchmark Suite for Lam Sơn Chiến Ký
 * Run: npm run benchmark (or: npx tsx scripts/run_benchmarks.ts)
 *
 * Produces:
 *  1) Table 4.5 — Controlled Equal-Troop Tactical Balance Matrix
 *     (600 vs 600, 1.200 vs 1.200, 1.800 vs 1.800 on identical terrain & fixed T = 1.0 day)
 *  2) Table 4.6 — Core Algorithmic Module Performance (ms/call & ops/sec)
 */
import '../src/utils/__tests__/setupTest.cjs';
import { performance } from 'node:perf_hooks';
import { stepInkStreams } from '../src/utils/inkFlowEngine';
import type { InkStream } from '../src/types/inkWar';
import { canPlaceOnRegionGrid, generateLamSonStarterLayout } from '../src/utils/regionLayoutGenerator';
import { findShortestScoutPath } from '../src/utils/scoutPathfinding';
import { INITIAL_CITIES, INITIAL_STRUCTURES } from '../src/data/mapData';
import { recalculateFarmWorkers } from '../src/utils/farmLaborUtils';

function makeStream(overrides: Partial<InkStream> = {}): InkStream {
  return {
    id: 'bench_stream',
    name: 'Bench Stream',
    faction: 'lam_son',
    role: 'combat',
    troops: 1000,
    maxTroops: 1000,
    morale: 95,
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

interface TacticRunResult {
  scale: number;
  tactic: string;
  durationDays: number;
  lsStart: number;
  lsEnd: number;
  lsLossPerDay: number;
  mingStart: number;
  mingEnd: number;
  mingLossPerDay: number;
  kdr: number;
}

function runTacticScenario(
  scale: number,
  tactic: 'direct' | 'flank' | 'pincer' | 'pincer_cut'
): TacticRunResult {
  const maxDurationDays = 1.0;
  const steps = 40;
  const dt = maxDurationDays / steps;

  // Quân Minh hành quân theo trục ngang (từ x=49.5 -> x=51.0)
  const mingBase = makeStream({
    id: 'ming_main',
    faction: 'ming',
    troops: scale,
    maxTroops: scale,
    supplyLevel: tactic === 'pincer_cut' ? 0 : 100,
    isSupplyCut: tactic === 'pincer_cut',
    trail: [
      { x: 49.4, y: 50 },
      { x: 49.8, y: 50 },
      { x: 50.2, y: 50 },
      { x: 50.6, y: 50 },
    ],
    waypoints: [{ x: 55, y: 50 }],
  });

  let streams: InkStream[];
  if (tactic === 'direct') {
    const lsDirect = makeStream({
      id: 'ls_1',
      faction: 'lam_son',
      troops: scale,
      maxTroops: scale,
      trail: [{ x: 51.0, y: 50 }, { x: 50.68, y: 50 }],
      waypoints: [{ x: 49.0, y: 50 }],
    });
    streams = [lsDirect, mingBase];
  } else if (tactic === 'flank') {
    const lsFlank = makeStream({
      id: 'ls_1',
      faction: 'lam_son',
      troops: scale,
      maxTroops: scale,
      trail: [{ x: 50.0, y: 50.3 }, { x: 50.0, y: 50.04 }],
      waypoints: [{ x: 50.0, y: 49.8 }],
    });
    streams = [lsFlank, mingBase];
  } else {
    const halfA = Math.floor(scale / 2);
    const halfB = scale - halfA;
    const useAmbushBurst = tactic === 'pincer_cut';
    const lsNorth = makeStream({
      id: 'ls_north',
      faction: 'lam_son',
      troops: halfA,
      maxTroops: halfA,
      pincerSpringTimer: 1.8,
      ambushCharge: useAmbushBurst ? 0.9 : 0,
      trail: [{ x: 50.0, y: 49.75 }, { x: 50.0, y: 49.96 }],
      waypoints: [{ x: 50.0, y: 50.0 }],
    });
    const lsSouth = makeStream({
      id: 'ls_south',
      faction: 'lam_son',
      troops: halfB,
      maxTroops: halfB,
      pincerSpringTimer: 1.8,
      ambushCharge: useAmbushBurst ? 0.9 : 0,
      trail: [{ x: 50.04, y: 50.25 }, { x: 50.04, y: 50.04 }],
      waypoints: [{ x: 50.04, y: 50.0 }],
    });
    streams = [lsNorth, lsSouth, mingBase];
  }

  let actualCombatDays = 0;
  for (let i = 0; i < steps; i++) {
    const res = stepInkStreams(streams, dt, () => 'forest');
    streams = res.streams;
    actualCombatDays += dt;
    const lsAlive = streams.filter((s) => s.faction === 'lam_son').reduce((sum, s) => sum + s.troops, 0);
    const mingAlive = streams.filter((s) => s.faction === 'ming').reduce((sum, s) => sum + s.troops, 0);
    if (lsAlive <= 0 || mingAlive <= 0) break;
  }

  const lsEnd = Math.round(
    streams.filter((s) => s.faction === 'lam_son').reduce((sum, s) => sum + s.troops, 0)
  );
  const mingEnd = Math.round(
    streams.filter((s) => s.faction === 'ming').reduce((sum, s) => sum + s.troops, 0)
  );
  const lsLoss = Math.max(0, scale - lsEnd);
  const mingLoss = Math.max(0, scale - mingEnd);
  const kdr = lsLoss > 0 ? Math.round((mingLoss / lsLoss) * 100) / 100 : mingLoss;
  const roundedDays = Math.round(actualCombatDays * 100) / 100;

  const labelMap: Record<typeof tactic, string> = {
    direct: 'Đối đầu trực diện',
    flank: 'Đánh mạn sườn',
    pincer: 'Gọng kìm thuần (2 nhánh)',
    pincer_cut: 'Gọng kìm + Ẩn phục + Cắt lương',
  };

  return {
    scale,
    tactic: labelMap[tactic],
    durationDays: roundedDays,
    lsStart: scale,
    lsEnd,
    lsLossPerDay: Math.round((lsLoss / actualCombatDays) * 10) / 10,
    mingStart: scale,
    mingEnd,
    mingLossPerDay: Math.round((mingLoss / actualCombatDays) * 10) / 10,
    kdr,
  };
}

console.log('=== 1. THỰC NGHIỆM CÂN BẰNG CHIẾN THUẬT (CÙNG QUÂN SỐ, ĐỊA HÌNH RỪNG, T = 1.0 NGÀY) ===\n');
const scales = [600, 1200, 1800];
const tactics: Array<'direct' | 'flank' | 'pincer' | 'pincer_cut'> = [
  'direct',
  'flank',
  'pincer',
  'pincer_cut',
];

const balanceRows: Array<TacticRunResult & { tacticGainVsDirect: number }> = [];
for (const scale of scales) {
  const directRes = runTacticScenario(scale, 'direct');
  for (const tactic of tactics) {
    const res = tactic === 'direct' ? directRes : runTacticScenario(scale, tactic);
    const gain =
      directRes.mingLossPerDay > 0
        ? Math.round((res.mingLossPerDay / directRes.mingLossPerDay) * 100) / 100
        : 1;
    balanceRows.push({ ...res, tacticGainVsDirect: gain });
  }
}

console.log('| Quy mô | Chiến thuật | Thời gian (N) | LS (Đầu → Cuối) | Tổn thất LS/ngày | Minh (Đầu → Cuối) | Tổn thất Minh/ngày | KDR | Hệ số vs Trực diện |');
console.log('|---:|---|---:|---:|---:|---:|---:|---:|---:|');
for (const r of balanceRows) {
  console.log(
    `| ${r.scale} vs ${r.scale} | ${r.tactic} | ${r.durationDays} | ${r.lsStart} → ${r.lsEnd} | ${r.lsLossPerDay} | ${r.mingStart} → ${r.mingEnd} | ${r.mingLossPerDay} | ${r.kdr}x | ${r.tacticGainVsDirect}x |`
  );
}

console.log('\n=== 2. HIỆU NĂNG TÍNH TOÁN CÁC MÔ-ĐUN LÕI ===\n');

// A. stepInkStreams (6 streams × 2,000 ticks)
const perfStreams: InkStream[] = [
  makeStream({ id: 'p_ls1', faction: 'lam_son', troops: 500, trail: [{ x: 49.5, y: 49.95 }], waypoints: [{ x: 52, y: 50 }] }),
  makeStream({ id: 'p_ls2', faction: 'lam_son', troops: 450, trail: [{ x: 49.6, y: 50.08 }], waypoints: [{ x: 52, y: 50 }] }),
  makeStream({ id: 'p_ls3', faction: 'lam_son', troops: 300, trail: [{ x: 48.0, y: 49.5 }], waypoints: [{ x: 50.5, y: 50 }] }),
  makeStream({ id: 'p_m1', faction: 'ming', troops: 900, trail: [{ x: 50.2, y: 50 }, { x: 50.6, y: 50 }], waypoints: [{ x: 47, y: 50 }] }),
  makeStream({ id: 'p_m2', faction: 'ming', troops: 600, trail: [{ x: 51.0, y: 50.3 }, { x: 51.4, y: 50.3 }], waypoints: [{ x: 47, y: 50 }] }),
  makeStream({ id: 'p_ms', faction: 'ming', role: 'supply', troops: 150, linkedTargetStreamId: 'p_m1', trail: [{ x: 52.0, y: 50 }], waypoints: [{ x: 50.2, y: 50 }] }),
];
const inkTicks = 2000;
const tInk0 = performance.now();
let curStreams = perfStreams;
for (let i = 0; i < inkTicks; i++) {
  curStreams = stepInkStreams(curStreams, 0.05, () => 'forest').streams;
}
const inkMs = performance.now() - tInk0;

// B. canPlaceOnRegionGrid (32x32 with buildings & bushes × 10,000 checks)
const layout = generateLamSonStarterLayout('lam_son');
const bushes = Array.from({ length: 14 }, (_, i) => ({
  id: `bush_${i}`,
  col: 4 + (i * 2) % 24,
  row: 4 + (i * 3) % 24,
  clearing: false,
}));
const placeChecks = 10000;
const tPlace0 = performance.now();
let validCount = 0;
for (let i = 0; i < placeChecks; i++) {
  if (canPlaceOnRegionGrid(layout.buildings, i % 28, (i * 7) % 28, 3, 3, { bushes })) {
    validCount++;
  }
}
const placeMs = performance.now() - tPlace0;

// C. findShortestScoutPath (A* Octile trên lưới địa hình 100×100, Lam Sơn -> Tây Đô, 100 calls)
const lamSonNode = INITIAL_CITIES.find((c) => c.id === 'lam_son')!;
const tayDoNode = INITIAL_CITIES.find((c) => c.id === 'tay_do')!;
const scoutCalls = 100;
const tScout0 = performance.now();
let scoutFound = 0;
let lastPathLen = 0;
for (let i = 0; i < scoutCalls; i++) {
  const res = findShortestScoutPath(lamSonNode, tayDoNode);
  if (res && res.path.length > 0) {
    scoutFound++;
    lastPathLen = res.path.length;
  }
}
const scoutMs = performance.now() - tScout0;

// D. recalculateFarmWorkers (5,000 calls)
const farmCalls = 5000;
const tFarm0 = performance.now();
for (let i = 0; i < farmCalls; i++) {
  recalculateFarmWorkers(INITIAL_CITIES, INITIAL_STRUCTURES, []);
}
const farmMs = performance.now() - tFarm0;

const perfRows = [
  {
    module: 'stepInkStreams (6 dòng mực)',
    iterations: inkTicks,
    totalMs: Math.round(inkMs * 100) / 100,
    avgMs: Math.round((inkMs / inkTicks) * 10000) / 10000,
    opsPerSec: Math.round((inkTicks / inkMs) * 1000),
    note: `Còn ${curStreams.length} dòng hoạt động`,
  },
  {
    module: 'canPlaceOnRegionGrid (32×32 + 14 bụi cây)',
    iterations: placeChecks,
    totalMs: Math.round(placeMs * 100) / 100,
    avgMs: Math.round((placeMs / placeChecks) * 10000) / 10000,
    opsPerSec: Math.round((placeChecks / placeMs) * 1000),
    note: `${validCount} ô hợp lệ`,
  },
  {
    module: 'findShortestScoutPath (A* Octile Lam Sơn → Tây Đô)',
    iterations: scoutCalls,
    totalMs: Math.round(scoutMs * 100) / 100,
    avgMs: Math.round((scoutMs / scoutCalls) * 10000) / 10000,
    opsPerSec: Math.round((scoutCalls / scoutMs) * 1000),
    note: `${scoutFound}/${scoutCalls} hợp lệ (${lastPathLen} bước)`,
  },
  {
    module: 'recalculateFarmWorkers (Ngụ binh ư nông)',
    iterations: farmCalls,
    totalMs: Math.round(farmMs * 100) / 100,
    avgMs: Math.round((farmMs / farmCalls) * 10000) / 10000,
    opsPerSec: Math.round((farmCalls / farmMs) * 1000),
    note: 'Ổn định O(1)',
  },
];

console.log('| Mô-đun tính toán | Số lượt | Tổng (ms) | Trung bình (ms/lượt) | Thông lượng (lượt/giây) | Ghi chú |');
console.log('|---|---:|---:|---:|---:|---|');
for (const p of perfRows) {
  console.log(`| ${p.module} | ${p.iterations} | ${p.totalMs} | ${p.avgMs} | ${p.opsPerSec.toLocaleString('en-US')} | ${p.note} |`);
}
