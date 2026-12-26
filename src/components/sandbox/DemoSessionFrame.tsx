import React from 'react';
import { ArrowLeft, Presentation, X } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useGameStore } from '../../store/gameStore';

/**
 * Khung bao bọc trực quan khi đang chạy 1 kịch bản Demo từ Khu Thử Nghiệm,
 * cho phép người thuyết trình quay lại chọn kịch bản khác chỉ bằng 1 bấm chuột.
 */
export const DemoSessionFrame: React.FC = () => {
  const activeDemoScenario = useUIStore((s) => s.activeDemoScenario);
  const setActiveDemoScenario = useUIStore((s) => s.setActiveDemoScenario);
  const isTestSandboxOpen = useUIStore((s) => s.isTestSandboxOpen);
  const setTestSandboxOpen = useUIStore((s) => s.setTestSandboxOpen);
  const setTestSandboxTab = useUIStore((s) => s.setTestSandboxTab);

  if (!activeDemoScenario || isTestSandboxOpen) return null;

  const handleBackToDemoPicker = () => {
    // Tạm dừng dòng thời gian khi quay lại bảng chọn kịch bản
    const gs = useGameStore.getState();
    if (!gs.isPaused) {
      gs.togglePause();
    }
    setTestSandboxTab(activeDemoScenario.returnTab);
    setTestSandboxOpen(true);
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

      {/* Thanh điều khiển Demo gọn ở mép trên chính giữa — luôn nổi trên cả EndgameModal & Battle 3D */}
      <div className="pointer-events-auto fixed top-0 left-1/2 -translate-x-1/2 z-[2945] flex items-center gap-2 rounded-b-xl border-x-2 border-b-2 border-amber-500/80 bg-[#1a120b]/94 px-3.5 py-1.5 text-[11px] font-serif text-[#f4ead5] shadow-[0_10px_28px_rgba(0,0,0,0.75)] backdrop-blur-sm select-none max-w-[96vw]">
        <span className="inline-flex h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
        <Presentation className="w-3.5 h-3.5 text-amber-400 shrink-0" />
        <span className="font-black text-amber-200 whitespace-nowrap truncate max-w-[38vw]">
          {activeDemoScenario.badge} · {activeDemoScenario.title}
        </span>

        <div className="h-3.5 w-px bg-amber-500/35 mx-0.5 shrink-0" />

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
