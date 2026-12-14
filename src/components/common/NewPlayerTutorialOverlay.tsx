import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Hammer, ArrowUpCircle, Compass, X, Sparkles } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore, type TutorialCameraFocus } from '../../store/uiStore';

interface TutorialStepSpec {
  stepNumber: number;
  totalSteps: number;
  title: string;
  advisorName: string;
  instruction: string;
  hint: string;
  cameraFocus: TutorialCameraFocus | null;
  domTargets: string[];
  lockOutsideClicks: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

interface AnchorRect {
  left: number;
  top: number;
  width: number;
  height: number;
  isDom: boolean;
}

const CALLOUT_WIDTH = 304;
const CALLOUT_EST_HEIGHT = 248;

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  b: AnchorRect,
  pad = 10
): boolean {
  return !(
    ax + aw <= b.left - pad ||
    ax >= b.left + b.width + pad ||
    ay + ah <= b.top - pad ||
    ay >= b.top + b.height + pad
  );
}

export const NewPlayerTutorialOverlay: React.FC = () => {
  const showMainMenu = useUIStore((s) => s.showMainMenu);
  const showIntroCinematic = useUIStore((s) => s.showIntroCinematic);
  const tutorialDismissed = useUIStore((s) => s.tutorialDismissed);
  const setTutorialDismissed = useUIStore((s) => s.setTutorialDismissed);
  const activeRegion3D = useUIStore((s) => s.activeRegion3D);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);
  const isRegion3DReady = useUIStore((s) => s.isRegion3DReady);
  const is3DBuildPaletteOpen = useUIStore((s) => s.is3DBuildPaletteOpen);
  const set3DBuildPaletteOpen = useUIStore((s) => s.set3DBuildPaletteOpen);
  const activeModal = useUIStore((s) => s.activeModal);
  const setActiveModal = useUIStore((s) => s.setActiveModal);
  const isMilitaryBookOpen = useUIStore((s) => s.isMilitaryBookOpen);
  const tutorialTargetAnchor = useUIStore((s) => s.tutorialTargetAnchor);

  const gameStatus = useGameStore((s) => s.gameStatus);
  const cities = useGameStore((s) => s.cities);
  const regionLayouts = useGameStore((s) => s.regionLayouts);
  const resources = useGameStore((s) => s.resources);
  const isPaused = useGameStore((s) => s.isPaused);
  const pendingRefugees = useGameStore((s) => s.pendingRefugees);
  const pendingMingRaid = useGameStore((s) => s.pendingMingRaid);
  const activeSiegeBattle = useGameStore((s) => s.activeSiegeBattle);
  const activeAmbushBattle = useGameStore((s) => s.activeAmbushBattle);
  const activeDefenseBattle = useGameStore((s) => s.activeDefenseBattle);

  const [domRect, setDomRect] = useState<AnchorRect | null>(null);
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  const lamSonCity = useMemo(
    () =>
      cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      cities.find((c) => c.faction === 'lam_son' && c.hasBase),
    [cities]
  );

  const layout = lamSonCity ? regionLayouts[lamSonCity.id] : regionLayouts.lam_son;

  const hasPendingRefugees = useMemo(
    () => (pendingRefugees ?? []).some((w) => !w.departed && (w.daysRemaining ?? 0) > 0),
    [pendingRefugees]
  );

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
          'Kho Lương bị dột nát hư hại. Hãy bấm thẳng vào Kho Lương đang phát sáng rồi chọn nút "Sửa chữa công trình".',
        hint: 'Giữ vững kho lương giúp nghĩa quân không bị thiếu thốn khi dựng căn cứ.',
        cameraFocus: { buildingType: 'food_storage', lockCamera: true },
        domTargets: ['repair-building-btn'],
        lockOutsideClicks: true,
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
          'Tốt lắm! Tiếp theo hãy bấm vào Kho Bạc & Quân Nhu bị hư hại rồi chọn nút "Sửa chữa công trình".',
        hint: 'Cần sửa đủ cả hai kho trước khi lập Đại Bản Doanh.',
        cameraFocus: { buildingType: 'armory', lockCamera: true },
        domTargets: ['repair-building-btn'],
        lockOutsideClicks: true,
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
          ? `Thợ xây đang dựng Đại Bản Doanh (còn ${mainHall.buildDaysRemaining ?? 1} ngày). Hãy bấm nút "Ngưng" trên thanh thời gian để thời gian chạy!`
          : 'Hai kho đã vững! Hãy bấm chọn Nhà Sàn Chúa Công tại trung tâm bản doanh rồi nhấn "Lập Đại Bản Doanh".',
        hint: isUpgrading
          ? 'Bạn cũng có thể nhấn phím Space để chạy thời gian.'
          : 'Lên Cấp 1 sẽ mở khóa Đồn Điền, Lò Rèn, Trại Lính và tường rào.',
        cameraFocus: isUpgrading
          ? { buildingType: null, lockCamera: false }
          : { buildingType: 'main_hall', lockCamera: true },
        domTargets: isUpgrading
          ? isPaused
            ? ['topbar-time-control']
            : []
          : ['upgrade-main-hall-btn'],
        lockOutsideClicks: !isUpgrading || isPaused,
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
        instruction: is3DBuildPaletteOpen
          ? 'Hãy chọn thẻ Đồn Điền (hoặc Lò Rèn) trong dải xây dựng bên dưới rồi đặt lên bãi đất trống 3D.'
          : 'Đại Bản Doanh đã thành! Hãy bấm nút "Xây Dựng" ở thanh công cụ bên trái để mở danh sách công trình.',
        hint: 'Nhấn phím R (hoặc Q/E) để xoay hướng công trình trước khi đặt.',
        cameraFocus: { buildingType: null, lockCamera: false },
        domTargets: is3DBuildPaletteOpen ? ['palette-farm-btn'] : ['dock-build-btn'],
        lockOutsideClicks: !is3DBuildPaletteOpen,
        actionLabel: !is3DBuildPaletteOpen ? 'Mở Bảng Xây Dựng' : undefined,
        onAction: !is3DBuildPaletteOpen
          ? () => {
              enterBaseIfNeeded();
              set3DBuildPaletteOpen(true);
            }
          : undefined,
      };
    }

    if (resources.troops <= 70 && !lamSonCity?.training) {
      return {
        stepNumber: 5,
        totalSteps: 5,
        title: 'Đón Lưu Dân & Thao Luyện Nghĩa Binh',
        advisorName: 'Tướng Quân Lê Lai',
        instruction: hasPendingRefugees
          ? 'Hãy bấm nút "Quân" trên thanh trên cùng để xem đoàn lưu dân (hoặc bấm trực tiếp nút "Thao Luyện" bên trái để rèn quân).'
          : 'Hãy bấm nút "Thao Luyện" ở thanh bên trái để tuyển mộ thêm nghĩa binh.',
        hint: 'Hoàn tất bước này để kết thúc hướng dẫn và mở bảng Quân Vụ.',
        cameraFocus: { buildingType: null, lockCamera: false },
        domTargets: hasPendingRefugees ? ['topbar-troops-btn', 'dock-training-btn'] : ['dock-training-btn'],
        lockOutsideClicks: true,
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
        'Chúc mừng Chúa công đã nắm vững việc sửa kho, lập Đại Bản Doanh và khai khẩn! Bấm hoàn tất để mở bảng Quân Vụ theo dõi chặng đường Phất Cờ Khởi Nghĩa.',
      hint: 'Bảng Quân Vụ sẽ xuất hiện ngay góc phải sau khi đóng chỉ dẫn này.',
      cameraFocus: { buildingType: null, lockCamera: false },
      domTargets: [],
      lockOutsideClicks: false,
      actionLabel: 'Hoàn Tất & Mở Quân Vụ',
      onAction: () => setTutorialDismissed(true),
    };
  }, [
    layout,
    lamSonCity,
    activeRegion3D,
    is3DBuildPaletteOpen,
    isPaused,
    hasPendingRefugees,
    resources.troops,
    setActiveRegion3D,
    set3DBuildPaletteOpen,
    setActiveModal,
    setTutorialDismissed,
  ]);

  const isOverlayHidden = Boolean(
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
      (activeRegion3D && !isRegion3DReady) ||
      !stepSpec
  );

  // Đồng bộ chế độ khóa & zoom camera 3D sang store (ngoài React state)
  useEffect(() => {
    if (isOverlayHidden || !stepSpec || !activeRegion3D) {
      useUIStore.getState().setTutorialCameraFocus(null);
      return;
    }
    useUIStore.getState().setTutorialCameraFocus(stepSpec.cameraFocus);
    return () => {
      useUIStore.getState().setTutorialCameraFocus(null);
    };
  }, [isOverlayHidden, stepSpec, activeRegion3D]);

  // Theo dõi tọa độ thực tế của nút mục tiêu trong DOM bằng rAF (bất đồng bộ)
  useEffect(() => {
    if (isOverlayHidden || !stepSpec) return;

    const handleResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    const measure = () => {
      let found: AnchorRect | null = null;
      for (const targetKey of stepSpec.domTargets) {
        const el = document.querySelector(`[data-tutorial-target="${targetKey}"]`) as HTMLElement | null;
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            found = {
              left: Math.round(r.left),
              top: Math.round(r.top),
              width: Math.round(r.width),
              height: Math.round(r.height),
              isDom: true,
            };
            break;
          }
        }
      }

      setDomRect((prev) => {
        if (!found && !prev) return prev;
        if (
          found &&
          prev &&
          Math.abs(found.left - prev.left) < 2 &&
          Math.abs(found.top - prev.top) < 2 &&
          Math.abs(found.width - prev.width) < 2 &&
          Math.abs(found.height - prev.height) < 2
        ) {
          return prev;
        }
        return found;
      });
      rafId = requestAnimationFrame(measure);
    };
    rafId = requestAnimationFrame(measure);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
    };
  }, [isOverlayHidden, stepSpec]);

  if (isOverlayHidden || !stepSpec) {
    return null;
  }

  const activeAnchor: AnchorRect | null =
    stepSpec.domTargets.length > 0 && domRect
      ? domRect
      : stepSpec.cameraFocus?.buildingType && tutorialTargetAnchor
        ? {
            left: tutorialTargetAnchor.x - 42,
            top: tutorialTargetAnchor.y - 42,
            width: 84,
            height: 84,
            isDom: false,
          }
        : null;

  // Tính vị trí thẻ chỉ dẫn không bao giờ đè lên nút mục tiêu, TopBar, thanh tài nguyên 3D, LeftCommandDock hay Build Palette
  let cardLeft = Math.max(16, Math.round((viewport.w - CALLOUT_WIDTH) / 2));
  let cardTop = activeRegion3D ? 136 : 94;

  if (activeAnchor) {
    const minX = activeRegion3D ? 104 : 16;
    const maxX = Math.max(minX, viewport.w - CALLOUT_WIDTH - 16);
    const minY = activeRegion3D ? 136 : 88;
    const maxY = Math.max(minY, viewport.h - CALLOUT_EST_HEIGHT - (is3DBuildPaletteOpen ? 204 : 16));

    const cx = activeAnchor.left + activeAnchor.width / 2;
    const cy = activeAnchor.top + activeAnchor.height / 2;

    const candidateTop = {
      left: Math.min(maxX, Math.max(minX, Math.round(cx - CALLOUT_WIDTH / 2))),
      top: Math.min(maxY, Math.max(minY, Math.round(activeAnchor.top - CALLOUT_EST_HEIGHT - 16))),
    };
    const candidateBottom = {
      left: Math.min(maxX, Math.max(minX, Math.round(cx - CALLOUT_WIDTH / 2))),
      top: Math.min(maxY, Math.max(minY, Math.round(activeAnchor.top + activeAnchor.height + 16))),
    };
    const candidateRight = {
      left: Math.min(maxX, Math.max(minX, Math.round(activeAnchor.left + activeAnchor.width + 18))),
      top: Math.min(maxY, Math.max(minY, Math.round(cy - CALLOUT_EST_HEIGHT / 2))),
    };
    const candidateLeft = {
      left: Math.min(maxX, Math.max(minX, Math.round(activeAnchor.left - CALLOUT_WIDTH - 18))),
      top: Math.min(maxY, Math.max(minY, Math.round(cy - CALLOUT_EST_HEIGHT / 2))),
    };

    const ordered =
      activeAnchor.top > viewport.h - 240
        ? [candidateTop, candidateRight, candidateLeft, candidateBottom]
        : activeAnchor.top < 140
          ? [candidateBottom, candidateRight, candidateLeft, candidateTop]
          : cx < viewport.w * 0.5
            ? [candidateRight, candidateTop, candidateBottom, candidateLeft]
            : [candidateLeft, candidateTop, candidateBottom, candidateRight];

    const nonOverlapping = ordered.find(
      (c) => !rectsOverlap(c.left, c.top, CALLOUT_WIDTH, CALLOUT_EST_HEIGHT, activeAnchor)
    );
    const chosen = nonOverlapping ?? ordered[0];
    cardLeft = chosen.left;
    cardTop = chosen.top;
  }

  const handGuide = activeAnchor
    ? (() => {
        const rawLeft = activeAnchor.left + activeAnchor.width - 10;
        const rawTop = activeAnchor.top + activeAnchor.height - 10;
        const flipX = rawLeft > viewport.w - 48;
        const flipY = rawTop > viewport.h - 48;
        return {
          left: Math.max(8, Math.min(viewport.w - 44, flipX ? activeAnchor.left - 26 : rawLeft)),
          top: Math.max(8, Math.min(viewport.h - 44, flipY ? activeAnchor.top - 26 : rawTop)),
          flipX,
          flipY,
        };
      })()
    : null;

  const spotlightHole =
    stepSpec.lockOutsideClicks && activeAnchor
      ? (() => {
          const pad = 6;
          const holeLeft = Math.max(0, Math.round(activeAnchor.left - pad));
          const holeTop = Math.max(0, Math.round(activeAnchor.top - pad));
          const holeRight = Math.min(viewport.w, Math.round(activeAnchor.left + activeAnchor.width + pad));
          const holeBottom = Math.min(viewport.h, Math.round(activeAnchor.top + activeAnchor.height + pad));
          return {
            holeLeft,
            holeTop,
            holeRight,
            holeBottom,
            holeHeight: Math.max(0, holeBottom - holeTop),
          };
        })()
      : null;

  const swallowOutsideInteraction = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <>
      {/* Lớp Spotlight 4 mảnh: khóa toàn bộ thao tác ngoài ô/vòng mục tiêu khi đang hướng dẫn */}
      {spotlightHole && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[2640]">
          {spotlightHole.holeTop > 0 && (
            <div
              onPointerDown={swallowOutsideInteraction}
              onMouseDown={swallowOutsideInteraction}
              onClick={swallowOutsideInteraction}
              onContextMenu={swallowOutsideInteraction}
              className="pointer-events-auto fixed left-0 top-0 w-full bg-black/30"
              style={{ height: `${spotlightHole.holeTop}px` }}
            />
          )}
          {spotlightHole.holeBottom < viewport.h && (
            <div
              onPointerDown={swallowOutsideInteraction}
              onMouseDown={swallowOutsideInteraction}
              onClick={swallowOutsideInteraction}
              onContextMenu={swallowOutsideInteraction}
              className="pointer-events-auto fixed left-0 bottom-0 w-full bg-black/30"
              style={{ top: `${spotlightHole.holeBottom}px` }}
            />
          )}
          {spotlightHole.holeLeft > 0 && spotlightHole.holeHeight > 0 && (
            <div
              onPointerDown={swallowOutsideInteraction}
              onMouseDown={swallowOutsideInteraction}
              onClick={swallowOutsideInteraction}
              onContextMenu={swallowOutsideInteraction}
              className="pointer-events-auto fixed left-0 bg-black/30"
              style={{
                top: `${spotlightHole.holeTop}px`,
                width: `${spotlightHole.holeLeft}px`,
                height: `${spotlightHole.holeHeight}px`,
              }}
            />
          )}
          {spotlightHole.holeRight < viewport.w && spotlightHole.holeHeight > 0 && (
            <div
              onPointerDown={swallowOutsideInteraction}
              onMouseDown={swallowOutsideInteraction}
              onClick={swallowOutsideInteraction}
              onContextMenu={swallowOutsideInteraction}
              className="pointer-events-auto fixed right-0 bg-black/30"
              style={{
                left: `${spotlightHole.holeRight}px`,
                top: `${spotlightHole.holeTop}px`,
                height: `${spotlightHole.holeHeight}px`,
              }}
            />
          )}
        </div>
      )}

      {/* Vòng sáng chỉ trực tiếp vào đối tượng / nút cần thao tác */}
      {activeAnchor && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed z-[2645] border-2 border-[#facc15] ring-2 ring-[#8c2d19]/85 animate-tutorial-pulse transition-all duration-150 motion-reduce:transition-none motion-reduce:animate-none ${
            activeAnchor.isDom ? 'rounded-sm' : 'rounded-full'
          }`}
          style={{
            left: `${activeAnchor.left - 5}px`,
            top: `${activeAnchor.top - 5}px`,
            width: `${activeAnchor.width + 10}px`,
            height: `${activeAnchor.height + 10}px`,
          }}
        />
      )}

      {/* Bàn tay chỉ dẫn nhấp nhô hướng thẳng vào mục tiêu */}
      {handGuide && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed z-[2646]"
          style={{
            left: `${handGuide.left}px`,
            top: `${handGuide.top}px`,
            transform: `scale(${handGuide.flipX ? -1 : 1}, ${handGuide.flipY ? -1 : 1})`,
          }}
        >
          <div className="animate-tutorial-hand motion-reduce:animate-none">
            <svg
              width="36"
              height="36"
              viewBox="0 0 36 36"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              <g transform="rotate(-35 18 18)">
                <path
                  d="M12 18V6.5C12 5.1 13.1 4 14.5 4C15.9 4 17 5.1 17 6.5V13.5C17 12.1 18.1 11.2 19.4 11.2C20.7 11.2 21.8 12.1 21.8 13.5V14.2C21.8 12.9 22.9 12 24.1 12C25.4 12 26.4 12.9 26.4 14.2V16C26.4 14.9 27.3 14 28.4 14C29.5 14 30.4 14.9 30.4 16.2V22.5C30.4 26.2 27.6 29.2 24 29.2H16.2C14.1 29.2 12.1 28.1 10.9 26.4L7.2 21.1C6.4 19.9 6.8 18.2 8 17.5C9.1 16.9 10.5 17.3 11.2 18.3L12 19.4V18Z"
                  fill="#fff7e6"
                  stroke="#7c2d12"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                <path
                  d="M15.5 29.2H24.5"
                  stroke="#b45309"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>
            </svg>
          </div>
        </div>
      )}

      {/* Thẻ chỉ dẫn đặt ngay cạnh đối tượng (không đè các thẻ khác) */}
      <aside
        aria-label="Hướng dẫn tân thủ"
        style={{ left: `${cardLeft}px`, top: `${cardTop}px`, width: `${CALLOUT_WIDTH}px` }}
        className="pointer-events-auto fixed z-[2650] max-w-[calc(100vw-32px)] font-serif text-[#261304] select-none filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.75)] transition-all duration-200 motion-reduce:transition-none"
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
                  Chỉ Dẫn · Bước {stepSpec.stepNumber}/{stepSpec.totalSteps}
                </span>
              </div>
              <button
                type="button"
                data-plain-btn=""
                onClick={() => setTutorialDismissed(true)}
                className="p-0.5 text-[#6e4927] hover:text-[#261304] cursor-pointer"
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
              <div className="mt-1.5 border border-[#8c6b44]/30 bg-black/[0.04] px-2 py-1 text-[10px] font-semibold text-[#5c3e23]">
                {stepSpec.hint}
              </div>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <button
                type="button"
                data-plain-btn=""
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
    </>
  );
};
