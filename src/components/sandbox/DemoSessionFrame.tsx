import React from 'react';
import { ArrowLeft, Presentation, RotateCw, X } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useGameStore } from '../../store/gameStore';
import type { UprisingResult } from '../../store/slices/regionSlice';

const DEMO_VICTORY_RANK_PRESETS: Record<UprisingResult['rank'], UprisingResult> = {
  S: {
    rank: 'S',
    title: 'Vạn Toàn Đại Nghĩa — Thế Như Chẻ Tre',
    score: 22275,
    troops: 3200,
    eliteTroops: 850,
    food: 38000,
    weapons: 3200,
    scoutedCount: 12,
    citiesCaptured: 1,
    raidsRepelled: 3,
    dateStr: '2/1/1418',
  },
  A: {
    rank: 'A',
    title: 'Bình Định Vương Xuất Chinh',
    score: 14180,
    troops: 2250,
    eliteTroops: 450,
    food: 22000,
    weapons: 2200,
    scoutedCount: 8,
    citiesCaptured: 0,
    raidsRepelled: 2,
    dateStr: '18/11/1417',
  },
  B: {
    rank: 'B',
    title: 'Tụ Nghĩa Lam Sơn',
    score: 8726,
    troops: 1500,
    eliteTroops: 220,
    food: 13000,
    weapons: 1400,
    scoutedCount: 4,
    citiesCaptured: 0,
    raidsRepelled: 1,
    dateStr: '5/9/1417',
  },
  C: {
    rank: 'C',
    title: 'Khởi Nghĩa Gian Nan',
    score: 5105,
    troops: 950,
    eliteTroops: 80,
    food: 7000,
    weapons: 900,
    scoutedCount: 2,
    citiesCaptured: 0,
    raidsRepelled: 0,
    dateStr: '14/6/1417',
  },
};

/**
 * Khung bao bọc trực quan khi đang chạy 1 kịch bản Demo từ Khu Thử Nghiệm,
 * cho phép người thuyết trình quay lại chọn kịch bản khác chỉ bằng 1 bấm chuột,
 * và đổi nhanh bậc khởi nghĩa (S / A / B / C) ngay trên khung khi đang xem kết cục Phất Cờ.
 */
export const DemoSessionFrame: React.FC = () => {
  const activeDemoScenario = useUIStore((s) => s.activeDemoScenario);
  const setActiveDemoScenario = useUIStore((s) => s.setActiveDemoScenario);
  const isTestSandboxOpen = useUIStore((s) => s.isTestSandboxOpen);
  const isWarRoomOpen = useUIStore((s) => s.isWarRoomOpen);
  const setTestSandboxOpen = useUIStore((s) => s.setTestSandboxOpen);
  const setTestSandboxTab = useUIStore((s) => s.setTestSandboxTab);
  const bumpEndgameReplay = useUIStore((s) => s.bumpEndgameReplay);

  const gameStatus = useGameStore((s) => s.gameStatus);
  const uprisingResult = useGameStore((s) => s.uprisingResult);

  if (!activeDemoScenario || isTestSandboxOpen) return null;

  const isVictoryEnding = gameStatus === 'victory';
  const isDefeatEnding = gameStatus === 'defeat';
  const activeRank = uprisingResult?.rank ?? 'S';

  const handleBackToDemoPicker = () => {
    const gs = useGameStore.getState();
    if (!gs.isPaused) {
      gs.togglePause();
    }
    setTestSandboxTab(activeDemoScenario.returnTab);
    setTestSandboxOpen(true);
  };

  const handleSwitchVictoryRank = (rank: UprisingResult['rank']) => {
    const preset = DEMO_VICTORY_RANK_PRESETS[rank];
    useGameStore.setState({
      gameStatus: 'victory',
      uprisingResult: preset,
    });
    setActiveDemoScenario({
      ...activeDemoScenario,
      title: `Phất Cờ Khởi Nghĩa (Bậc ${rank})`,
    });
    bumpEndgameReplay();
  };

  const handleExitDemoMode = () => {
    setActiveDemoScenario(null);
  };

  return (
    <>
      {/* Khung viền vàng đồng mảnh bao quanh màn hình demo (không cản thao tác) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-[2935] border-[3px] border-amber-500/75 shadow-[inset_0_0_26px_rgba(245,158,11,0.22)]"
      />

      {/* Thanh điều khiển Demo: đặt ở mép dưới khi đang mở Sa Bàn 2D để không bao giờ che thanh chỉ huy trên cùng */}
      <div
        className={`pointer-events-auto fixed left-1/2 -translate-x-1/2 z-[2945] flex flex-wrap items-center justify-center gap-2 border-x-2 border-amber-500/80 bg-[#1a120b]/94 px-3.5 py-1.5 text-[11px] font-serif text-[#f4ead5] shadow-[0_10px_28px_rgba(0,0,0,0.75)] backdrop-blur-sm select-none max-w-[96vw] ${
          isWarRoomOpen ? 'bottom-0 rounded-t-xl border-t-2' : 'top-0 rounded-b-xl border-b-2'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="inline-flex h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
          <Presentation className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          <span className="font-black text-amber-200 whitespace-nowrap truncate max-w-[28vw]">
            {activeDemoScenario.badge} · {activeDemoScenario.title}
          </span>
        </div>

        {/* Bộ chọn mốc điểm S / A / B / C trực tiếp khi đang xem kết cục Phất Cờ */}
        {isVictoryEnding && (
          <>
            <div className="h-3.5 w-px bg-amber-500/35 shrink-0" />
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-[#c2b299] mr-0.5">Thử bậc:</span>
              {(['S', 'A', 'B', 'C'] as const).map((rk) => (
                <button
                  key={rk}
                  type="button"
                  data-plain-btn=""
                  onClick={() => handleSwitchVictoryRank(rk)}
                  className={`px-2 py-0.5 rounded font-black text-[11px] transition cursor-pointer border ${
                    activeRank === rk
                      ? 'bg-[#facc15] text-[#1a1209] border-[#fef08a] shadow'
                      : 'bg-white/10 text-[#f4ead5] border-amber-500/35 hover:bg-amber-500/25'
                  }`}
                  title={`Xem hoạt ảnh kết cục Phất Cờ Bậc ${rk}`}
                >
                  {rk}
                </button>
              ))}
            </div>
          </>
        )}

        {(isVictoryEnding || isDefeatEnding) && (
          <button
            type="button"
            data-plain-btn=""
            onClick={() => bumpEndgameReplay()}
            className="inline-flex items-center gap-1 rounded-md border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/30 px-2 py-0.5 font-bold text-[#fde68a] transition cursor-pointer shrink-0"
            title="Phát lại toàn bộ hoạt ảnh kết cục từ đầu"
          >
            <RotateCw className="w-3 h-3" />
            <span>Phát lại</span>
          </button>
        )}

        <div className="h-3.5 w-px bg-amber-500/35 shrink-0" />

        <button
          type="button"
          data-plain-btn=""
          onClick={handleBackToDemoPicker}
          className="inline-flex items-center gap-1 rounded-md bg-[#8c2d19] hover:bg-[#a6361f] px-2.5 py-0.5 font-bold text-[#fef08a] transition cursor-pointer shrink-0 shadow"
          title="Quay lại Khu Thử Nghiệm để chọn kịch bản demo khác"
        >
          <ArrowLeft className="w-3 h-3" />
          <span>Chọn kịch bản khác</span>
        </button>

        <button
          type="button"
          data-plain-btn=""
          onClick={handleExitDemoMode}
          className="inline-flex items-center gap-0.5 rounded-md border border-amber-500/40 bg-white/5 hover:bg-white/15 px-2 py-0.5 font-semibold text-[#e2d4bc] transition cursor-pointer shrink-0"
          title="Ẩn khung demo và tiếp tục chơi tự do"
        >
          <X className="w-3 h-3" />
          <span className="hidden sm:inline">Thoát khung</span>
        </button>
      </div>
    </>
  );
};
