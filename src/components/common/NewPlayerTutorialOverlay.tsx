import React, { useMemo } from 'react';
import { CheckCircle2, Hammer, ArrowUpCircle, Compass, X, Sparkles } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';

interface TutorialStepSpec {
  stepNumber: number;
  totalSteps: number;
  title: string;
  advisorName: string;
  instruction: string;
  hint: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const NewPlayerTutorialOverlay: React.FC = () => {
  const showMainMenu = useUIStore((s) => s.showMainMenu);
  const showIntroCinematic = useUIStore((s) => s.showIntroCinematic);
  const tutorialDismissed = useUIStore((s) => s.tutorialDismissed);
  const setTutorialDismissed = useUIStore((s) => s.setTutorialDismissed);
  const activeRegion3D = useUIStore((s) => s.activeRegion3D);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);
  const set3DBuildPaletteOpen = useUIStore((s) => s.set3DBuildPaletteOpen);
  const activeModal = useUIStore((s) => s.activeModal);
  const setActiveModal = useUIStore((s) => s.setActiveModal);
  const isMilitaryBookOpen = useUIStore((s) => s.isMilitaryBookOpen);

  const gameStatus = useGameStore((s) => s.gameStatus);
  const cities = useGameStore((s) => s.cities);
  const regionLayouts = useGameStore((s) => s.regionLayouts);
  const resources = useGameStore((s) => s.resources);
  const pendingMingRaid = useGameStore((s) => s.pendingMingRaid);
  const activeSiegeBattle = useGameStore((s) => s.activeSiegeBattle);
  const activeAmbushBattle = useGameStore((s) => s.activeAmbushBattle);
  const activeDefenseBattle = useGameStore((s) => s.activeDefenseBattle);

  const lamSonCity = useMemo(
    () =>
      cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      cities.find((c) => c.faction === 'lam_son' && c.hasBase),
    [cities]
  );

  const layout = lamSonCity ? regionLayouts[lamSonCity.id] : regionLayouts.lam_son;

  const stepSpec: TutorialStepSpec | null = useMemo(() => {
    if (!layout) return null;
    const buildings = layout.buildings.filter((b) => b.status !== 'destroyed');
    const foodStorage = buildings.find((b) => b.type === 'food_storage');
    const armory = buildings.find((b) => b.type === 'armory');
    const mainHall = buildings.find((b) => b.type === 'main_hall');
    const hasFarmOrForge = buildings.some((b) => b.type === 'farm' || b.type === 'forge');

    const enterBaseIfNeeded = () => {
      const targetId = lamSonCity?.id || 'lam_son';
      if (!activeRegion3D || activeRegion3D.cityId !== targetId) {
        setActiveRegion3D({ cityId: targetId, mode: 'base_build' });
      }
    };

    if (foodStorage && foodStorage.hp < foodStorage.maxHp) {
      return {
        stepNumber: 1,
        totalSteps: 5,
        title: 'Sửa Chữa Kho Lương',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction:
          'Khởi đầu tại tư gia Chúa công, Kho Lương bị dột nát hư hại. Hãy bấm chọn Kho Lương mang biển "⚠ Cần Sửa Chữa" trên sa bàn 3D rồi bấm nút "Sửa chữa công trình".',
        hint: 'Kho Lương nằm ngay phía bên phải Nhà Sàn Chúa Công.',
        actionLabel: !activeRegion3D ? 'Mở Bản Doanh 3D' : undefined,
        onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
      };
    }

    if (armory && armory.hp < armory.maxHp) {
      return {
        stepNumber: 2,
        totalSteps: 5,
        title: 'Sửa Chữa Kho Bạc & Quân Nhu',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction:
          'Rất tốt! Tiếp theo hãy bấm chọn Kho Bạc & Quân Nhu ở góc phải phía dưới Kho Lương trên sa bàn 3D và tiến hành sửa chữa nguyên vẹn.',
        hint: 'Cần sửa cả Kho Lương lẫn Kho Bạc trước khi lập Đại Bản Doanh.',
        actionLabel: !activeRegion3D ? 'Mở Bản Doanh 3D' : undefined,
        onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
      };
    }

    if (mainHall && mainHall.level < 1) {
      const isUpgrading = mainHall.status === 'upgrading';
      return {
        stepNumber: 3,
        totalSteps: 5,
        title: isUpgrading
          ? 'Đang Lập Đại Bản Doanh (Cấp 1)'
          : 'Nâng Cấp Nhà Chính Lên Cấp 1',
        advisorName: 'Bình Định Vương Lê Lợi',
        instruction: isUpgrading
          ? `Thợ xây đang dựng Đại Bản Doanh (còn ${mainHall.buildDaysRemaining ?? 1} ngày). Hãy cho thời gian chạy trên thanh trên cùng để hoàn tất!`
          : 'Hai kho đã vững vàng! Hãy bấm chọn Nhà Sàn Chúa Công ở trung tâm sa bàn 3D (biển "★ Nâng Cấp Lv.1") và nhấn "Lập Đại Bản Doanh".',
        hint: 'Lên Cấp 1 sẽ mở khóa xây dựng Đồn Điền, Lò Rèn, Trại Lính và tường rào.',
        actionLabel: !activeRegion3D ? 'Mở Bản Doanh 3D' : undefined,
        onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
      };
    }

    if (!hasFarmOrForge) {
      return {
        stepNumber: 4,
        totalSteps: 5,
        title: 'Xây Dựng Đồn Điền hoặc Lò Rèn',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction:
          'Đại Bản Doanh đã thành! Hãy bấm nút "Xây Dựng" ở thanh công cụ bên trái, chọn Đồn Điền (sản xuất lương mùa vụ 15/5 & 15/10) hoặc Lò Rèn (đúc khí giới), rồi đặt lên bãi đất trống 3D.',
        hint: 'Bạn có thể nhấn phím Q/E để xoay công trình trước khi đặt.',
        actionLabel: 'Mở Bảng Xây Dựng',
        onAction: () => {
          enterBaseIfNeeded();
          set3DBuildPaletteOpen(true);
        },
      };
    }

    if (resources.troops <= 70 && !lamSonCity?.training) {
      return {
        stepNumber: 5,
        totalSteps: 5,
        title: 'Đón Lưu Dân & Thao Luyện Nghĩa Binh',
        advisorName: 'Tướng Quân Lê Lai',
        instruction:
          'Ngoài cổng đang có đoàn lưu dân Lương Giang xin quy phụ! Hãy bấm biểu tượng "Quân: ... +1" ở thanh trên cùng để đón lưu dân, sau đó bấm "Thao Luyện" ở thanh bên trái để rèn binh mới.',
        hint: 'Hoàn tất bước này để kết thúc phần hướng dẫn tân thủ.',
        actionLabel: 'Mở Thao Luyện',
        onAction: () => setActiveModal('training'),
      };
    }

    return {
      stepNumber: 5,
      totalSteps: 5,
      title: 'Khởi Nghiệp Thành Công!',
      advisorName: 'Quân Sư Nguyễn Trãi',
      instruction:
        'Chúc mừng Chúa công đã nắm vững việc kiến thiết bản doanh, giữ kho lương và thao luyện binh mã! Hãy theo dõi bảng Quân Vụ bên phải để từng bước chuẩn bị Phất Cờ Khởi Nghĩa trước năm 1419.',
      hint: 'Bạn có thể bấm nút bên dưới để đóng hướng dẫn này.',
      actionLabel: 'Hoàn Tất Hướng Dẫn',
      onAction: () => setTutorialDismissed(true),
    };
  }, [
    layout,
    lamSonCity,
    activeRegion3D,
    resources.troops,
    setActiveRegion3D,
    set3DBuildPaletteOpen,
    setActiveModal,
    setTutorialDismissed,
  ]);

  if (
    showMainMenu ||
    showIntroCinematic ||
    tutorialDismissed ||
    gameStatus !== 'playing' ||
    activeModal ||
    isMilitaryBookOpen ||
    pendingMingRaid ||
    activeSiegeBattle ||
    activeAmbushBattle ||
    activeDefenseBattle ||
    !stepSpec
  ) {
    return null;
  }

  return (
    <aside
      aria-label="Hướng dẫn tân thủ"
      className="pointer-events-auto fixed bottom-3 left-[100px] z-[2350] w-[355px] max-w-[calc(100vw-116px)] font-serif text-[#261304] select-none filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.75)]"
    >
      <div className="relative">
        <img
          src="/parchment_torn_panel.png"
          alt="Giấy hướng dẫn tân thủ"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        <div className="relative z-10 px-4 py-3.5">
          <div className="flex items-center justify-between gap-2 border-b border-[#8c6b44]/35 pb-1.5">
            <div className="flex items-center gap-1.5">
              {stepSpec.stepNumber <= 2 ? (
                <Hammer size={14} className="text-[#8c2d19]" />
              ) : stepSpec.stepNumber === 3 ? (
                <ArrowUpCircle size={14} className="text-[#8c2d19]" />
              ) : stepSpec.title === 'Khởi Nghiệp Thành Công!' ? (
                <CheckCircle2 size={14} className="text-emerald-700" />
              ) : (
                <Compass size={14} className="text-[#8c2d19]" />
              )}
              <span className="text-[10px] font-black uppercase tracking-wider text-[#8c2d19]">
                Chỉ Dẫn Tân Thủ · Bước {stepSpec.stepNumber}/{stepSpec.totalSteps}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setTutorialDismissed(true)}
              className="rounded p-0.5 text-[#6e4927] hover:text-[#261304] hover:bg-[#8c6b44]/15 cursor-pointer"
              title="Bỏ qua hướng dẫn"
            >
              <X size={14} />
            </button>
          </div>

          <div className="mt-2">
            <div className="text-xs font-black text-[#4a260a] flex items-center gap-1">
              <Sparkles size={12} className="text-amber-600 shrink-0" />
              <span>{stepSpec.title}</span>
            </div>
            <div className="mt-0.5 text-[10px] font-bold text-[#8c2d19]">
              {stepSpec.advisorName} khuyên:
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#2e1705]">
              {stepSpec.instruction}
            </p>
            <div className="mt-1.5 rounded border border-[#8c6b44]/30 bg-black/[0.04] px-2 py-1 text-[10px] font-semibold text-[#5c3e23]">
              💡 {stepSpec.hint}
            </div>
          </div>

          <div className="mt-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setTutorialDismissed(true)}
              className="text-[10px] font-bold text-[#6e4927] hover:text-[#8c2d19] underline cursor-pointer"
            >
              Bỏ qua hướng dẫn
            </button>

            {stepSpec.actionLabel && stepSpec.onAction && (
              <button
                type="button"
                onClick={stepSpec.onAction}
                className="rounded-lg bg-[#8c2d19] px-3 py-1.5 text-[11px] font-black text-[#fff3db] hover:bg-[#6e1e0d] shadow cursor-pointer"
              >
                {stepSpec.actionLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </aside>
  );
};
