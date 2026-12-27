import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Hammer, ArrowUpCircle, Compass, X, Sparkles } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore, type TutorialCameraFocus } from '../../store/uiStore';
import type { BaseBuilding, BaseBuildingType } from '../../types/region';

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

const CALLOUT_WIDTH = 316;
const CALLOUT_EST_HEIGHT = 258;
const TOTAL_STEPS = 13;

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
  const active3DBuildTab = useUIStore((s) => s.active3DBuildTab);
  const active3DBuildType = useUIStore((s) => s.active3DBuildType);
  const active3DSelectedBuildingType = useUIStore((s) => s.active3DSelectedBuildingType);
  const isGeneralPickerOpen = useUIStore((s) => s.isGeneralPickerOpen);
  const pickerTutorialStage = useUIStore((s) => s.pickerTutorialStage);
  const tutorialAcks = useUIStore((s) => s.tutorialAcks);
  const markTutorialAck = useUIStore((s) => s.markTutorialAck);
  const activeModal = useUIStore((s) => s.activeModal);
  const isMilitaryBookOpen = useUIStore((s) => s.isMilitaryBookOpen);
  const tutorialTargetAnchor = useUIStore((s) => s.tutorialTargetAnchor);

  const gameStatus = useGameStore((s) => s.gameStatus);
  const cities = useGameStore((s) => s.cities);
  const regionLayouts = useGameStore((s) => s.regionLayouts);
  const resources = useGameStore((s) => s.resources);
  const isPaused = useGameStore((s) => s.isPaused);
  const activeWatchtowerScouts = useGameStore((s) => s.activeWatchtowerScouts);
  const activeNormalHunt = useGameStore((s) => s.activeNormalHunt);
  const scoutedRegionIds = useGameStore((s) => s.scoutedRegionIds);
  const pendingRefugees = useGameStore((s) => s.pendingRefugees);
  const pendingMingRaid = useGameStore((s) => s.pendingMingRaid);
  const activeSiegeBattle = useGameStore((s) => s.activeSiegeBattle);
  const activeAmbushBattle = useGameStore((s) => s.activeAmbushBattle);
  const activeDefenseBattle = useGameStore((s) => s.activeDefenseBattle);
  const toggleFarm3DActive = useGameStore((s) => s.toggleFarm3DActive);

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

  const lamSonCityId = lamSonCity?.id || 'lam_son';
  const layout = regionLayouts[lamSonCityId] ?? regionLayouts.lam_son;

  const hasPendingRefugees = useMemo(
    () => (pendingRefugees ?? []).some((w) => !w.departed && (w.daysRemaining ?? 0) > 0),
    [pendingRefugees]
  );

  const stepSpec: TutorialStepSpec | null = useMemo(() => {
    if (!layout) return null;
    const buildings = layout.buildings.filter((b) => b.status !== 'destroyed');
    const findB = (t: BaseBuildingType): BaseBuilding | undefined =>
      buildings.find((b) => b.type === t);

    const foodStorage = findB('food_storage');
    const armory = findB('armory');
    const mainHall = findB('main_hall');
    const farm = findB('farm');
    const forge = findB('forge');
    const barracks = findB('barracks');
    const watchtower = findB('watchtower');
    const gate = findB('gate');

    const enterBaseIfNeeded = () => {
      if (!activeRegion3D || activeRegion3D.cityId !== lamSonCityId) {
        setActiveRegion3D({ cityId: lamSonCityId, mode: 'base_build' });
      }
    };

    // Helper: hướng dẫn xây dựng 1 công trình mới (mở Xây Dựng -> chọn đúng thẻ phân loại -> chọn công trình -> đặt lên đất trống -> mở tự do khi đang thi công)
    const buildGuidedStructureStep = (opts: {
      stepNumber: number;
      totalSteps?: number;
      type: BaseBuildingType;
      buildingName: string;
      tabKey: 'production' | 'facility' | 'road';
      tabLabel: string;
      advisorName: string;
      purposeLine: string;
      existing: BaseBuilding | undefined;
    }): TutorialStepSpec => {
      const { stepNumber, type, buildingName, tabKey, tabLabel, advisorName, purposeLine, existing } = opts;

      // Đang xây dựng -> MỞ KHÓA tương tác để người chơi tự do làm việc khác cho tới khi xây xong
      if (existing && existing.status === 'building') {
        return {
          stepNumber,
          totalSteps: TOTAL_STEPS,
          title: `Đang Khởi Công ${buildingName}`,
          advisorName,
          instruction: isPaused
            ? `Thợ thuyền đang dựng ${buildingName} (còn ${existing.buildDaysRemaining ?? 1} ngày). Hãy bấm nút "Ngưng" trên thanh thời gian để thời gian trôi tiếp!`
            : `Thợ thuyền đang gấp rút dựng ${buildingName} (còn ${existing.buildDaysRemaining ?? 1} ngày). Trong lúc chờ hoàn thành, Chúa công có thể tự do quan sát căn cứ hoặc xử lý việc khác.`,
          hint: isPaused
            ? 'Nhấn phím Space hoặc bấm nút "Ngưng" ở góc trên bên trái để thời gian tiếp tục chạy.'
            : `Ngay khi ${buildingName} dựng xong, thần sẽ báo tin để Chúa công vào cắt cử tướng lĩnh!`,
          cameraFocus: { buildingType: null, lockCamera: false },
          domTargets: isPaused ? ['topbar-time-control'] : [],
          lockOutsideClicks: false,
          actionLabel: !activeRegion3D ? 'Về Bản Doanh 3D' : undefined,
          onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
        };
      }

      // Chưa mở bảng xây dựng
      if (!is3DBuildPaletteOpen) {
        return {
          stepNumber,
          totalSteps: TOTAL_STEPS,
          title: `Xây Dựng ${buildingName}`,
          advisorName,
          instruction: `${purposeLine} Hãy bấm nút "Xây Dựng" ở thanh bên trái để mở sổ công trình.`,
          hint: `Sau khi mở sổ xây dựng, ta sẽ tìm ${buildingName} ở mục "${tabLabel}".`,
          cameraFocus: { buildingType: null, lockCamera: false },
          domTargets: ['dock-build-btn'],
          lockOutsideClicks: true,
          actionLabel: !activeRegion3D ? 'Về Bản Doanh 3D' : undefined,
          onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
        };
      }

      // Đã mở bảng xây dựng nhưng chưa ở đúng thẻ phân loại
      if (active3DBuildTab !== tabKey) {
        return {
          stepNumber,
          totalSteps: TOTAL_STEPS,
          title: `Mở Thẻ "${tabLabel}"`,
          advisorName,
          instruction: `${buildingName} nằm trong nhóm "${tabLabel}". Chúa công hãy bấm sang thẻ "${tabLabel}" ở cột bên trái dải xây dựng.`,
          hint: `Nhóm công trình được chia thành Sản xuất, Cơ sở và Đường để dễ tìm.`,
          cameraFocus: { buildingType: null, lockCamera: false },
          domTargets: [`palette-tab-${tabKey}`],
          lockOutsideClicks: true,
        };
      }

      // Đã ở đúng thẻ phân loại nhưng chưa bấm chọn thẻ công trình
      if (active3DBuildType !== type) {
        return {
          stepNumber,
          totalSteps: TOTAL_STEPS,
          title: `Chọn Công Trình ${buildingName}`,
          advisorName,
          instruction: `Hãy bấm chọn thẻ "${buildingName}" trong dải công trình bên dưới.`,
          hint: purposeLine,
          cameraFocus: { buildingType: null, lockCamera: false },
          domTargets: [`palette-${type}-btn`],
          lockOutsideClicks: true,
        };
      }

      // Đang cầm bản vẽ đặt xuống đất 3D -> mở khóa hoàn toàn để đặt tự do trên đất xanh
      return {
        stepNumber,
        totalSteps: TOTAL_STEPS,
        title: `Đặt ${buildingName} Lên Đất Trống`,
        advisorName,
        instruction: `Hãy di chuyển tới mảnh đất trống xanh trong căn cứ rồi bấm chuột trái để khởi công ${buildingName}.`,
        hint: 'Chúa công có thể cuộn chuột hoặc nhấn phím R để xoay hướng cửa công trình trước khi đặt.',
        cameraFocus: { buildingType: null, lockCamera: false },
        domTargets: [],
        lockOutsideClicks: false,
      };
    };

    // === BƯỚC 1: SỬA CHỮA KHO LƯƠNG ===
    if (foodStorage && foodStorage.hp < foodStorage.maxHp) {
      const isModalOpen = active3DSelectedBuildingType === 'food_storage';
      return {
        stepNumber: 1,
        totalSteps: TOTAL_STEPS,
        title: 'Sửa Chữa Kho Lương',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction: isModalOpen
          ? 'Hãy bấm nút "Sửa chữa công trình" màu xanh bên dưới để gia cố lại mái kho và sàn gỗ.'
          : 'Khởi đầu tại tư gia, Kho Lương đã dột nát hư hại. Chúa công hãy bấm vào Kho Lương đang sáng lên để sửa chữa ngay.',
        hint: 'Kho lương kiên cố giúp nghĩa quân tích trữ thóc gạo an toàn qua mùa mưa bão.',
        cameraFocus: { buildingType: 'food_storage', lockCamera: true },
        domTargets: isModalOpen ? ['repair-building-btn'] : [],
        lockOutsideClicks: true,
        actionLabel: !activeRegion3D ? 'Mở Bản Doanh 3D' : undefined,
        onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
      };
    }

    // === BƯỚC 2: SỬA CHỮA KHO BẠC & QUÂN NHU ===
    if (armory && armory.hp < armory.maxHp) {
      const isModalOpen = active3DSelectedBuildingType === 'armory';
      return {
        stepNumber: 2,
        totalSteps: TOTAL_STEPS,
        title: 'Sửa Chữa Kho Bạc & Quân Nhu',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction: isModalOpen
          ? 'Hãy bấm nút "Sửa chữa công trình" để tu bổ Kho Bạc & Quân Nhu.'
          : 'Tốt lắm! Tiếp theo hãy bấm chọn Kho Bạc & Quân Nhu bên cạnh để tu sửa nơi cất giữ gỗ, quặng sắt và binh khí.',
        hint: 'Tu bổ đủ cả hai kho là điều kiện tiên quyết để lập Đại Bản Doanh.',
        cameraFocus: { buildingType: 'armory', lockCamera: true },
        domTargets: isModalOpen ? ['repair-building-btn'] : [],
        lockOutsideClicks: true,
        actionLabel: !activeRegion3D ? 'Mở Bản Doanh 3D' : undefined,
        onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
      };
    }

    // === BƯỚC 3: NÂNG CẤP NHÀ CHÍNH LÊN CẤP 1 ===
    if (mainHall && mainHall.level < 1) {
      const isUpgrading = mainHall.status === 'upgrading';
      const isModalOpen = active3DSelectedBuildingType === 'main_hall';
      return {
        stepNumber: 3,
        totalSteps: TOTAL_STEPS,
        title: isUpgrading
          ? 'Đang Lập Đại Bản Doanh (Cấp 1)'
          : 'Lập Đại Bản Doanh Cấp 1',
        advisorName: 'Bình Định Vương Lê Lợi',
        instruction: isUpgrading
          ? isPaused
            ? `Thợ xây đang dựng Đại Bản Doanh (còn ${mainHall.buildDaysRemaining ?? 1} ngày). Hãy bấm nút "Ngưng" để thời gian chạy tiếp!`
            : `Thợ xây đang dựng Đại Bản Doanh (còn ${mainHall.buildDaysRemaining ?? 1} ngày). Chúa công có thể tự do quan sát căn cứ trong lúc chờ hoàn tất.`
          : isModalOpen
          ? 'Mọi điều kiện đã đủ! Hãy bấm nút "Lập Đại Bản Doanh" ở chân bảng để khởi công.'
          : 'Hai kho đã vững vàng! Hãy bấm vào Nhà Sàn Chúa Công ở giữa trại để chính thức lập Đại Bản Doanh Lam Sơn.',
        hint: isUpgrading
          ? 'Nhấn phím Space bất cứ lúc nào để tạm ngưng hoặc tiếp tục dòng thời gian.'
          : 'Đại Bản Doanh Cấp 1 mở khóa Đồn Điền, Lò Rèn, Trại Luyện Binh, Chòi Canh và Cổng Thành.',
        cameraFocus: isUpgrading
          ? { buildingType: null, lockCamera: false }
          : { buildingType: 'main_hall', lockCamera: true },
        domTargets: isUpgrading
          ? isPaused
            ? ['topbar-time-control']
            : []
          : isModalOpen
          ? ['upgrade-main-hall-btn']
          : [],
        lockOutsideClicks: !isUpgrading,
        actionLabel: !activeRegion3D ? 'Mở Bản Doanh 3D' : undefined,
        onAction: !activeRegion3D ? enterBaseIfNeeded : undefined,
      };
    }

    // === BƯỚC 4: XÂY DỰNG ĐỒN ĐIỀN ===
    if (!farm || farm.status === 'building') {
      return buildGuidedStructureStep({
        stepNumber: 4,
        totalSteps: TOTAL_STEPS,
        type: 'farm',
        buildingName: 'Đồn Điền',
        tabKey: 'production',
        tabLabel: 'Sản xuất',
        advisorName: 'Quân Sư Nguyễn Trãi',
        purposeLine: 'Binh mã chưa động, lương thảo đi trước! Trước hết cần mở Đồn Điền trồng lúa nuôi quân.',
        existing: farm,
      });
    }

    // === BƯỚC 5: CẮT CỬ TƯỚNG (CHỈ RÕ CHỈ SỐ -> LỌC -> SÁNG THẺ -> LẬT XEM -> CHỌN) & CANH TÁC VỤ ĐẦU TIÊN ===
    if (!farm.supervisorGeneralId || !tutorialAcks.farmExplained) {
      const isModalOpen = active3DSelectedBuildingType === 'farm';
      if (!farm.supervisorGeneralId) {
        // 5A: Trong bảng Đồn Điền, chỉ rõ khung Bổ Trợ (Mưu Lược) trước khi bấm Cắt cử
        if (isModalOpen && !tutorialAcks.supervisorStatExplained && !isGeneralPickerOpen) {
          return {
            stepNumber: 5,
            totalSteps: TOTAL_STEPS,
            title: 'Xem Chỉ Số Công Trình Cần Trước Khi Cắt Cử',
            advisorName: 'Quân Sư Nguyễn Trãi',
            instruction:
              'Trước khi cắt cử tướng, Chúa công hãy nhìn vào khung "Bổ Trợ (Mưu Lược)" bên trái! Mỗi công trình cần một sở trường riêng — Đồn Điền cần tướng có Mưu Lược cao để tăng sản lượng thu hoạch mùa vụ.',
            hint: 'Về sau: Lò Rèn cần Mưu Lược, Trại Luyện Binh cần Võ Nghệ, còn Chòi Canh & Cổng Thành cần Thống Lĩnh.',
            cameraFocus: { buildingType: 'farm', lockCamera: true },
            domTargets: ['building-stat-hint'],
            lockOutsideClicks: true,
            actionLabel: 'Đã Hiểu · Vào Cắt Cử',
            onAction: () => markTutorialAck('supervisorStatExplained'),
          };
        }

        // 5C: Bên trong bảng Chọn Tướng — chỉ tận tay Lọc chỉ số -> Nhấn 1 lần sáng thẻ -> Bấm nút Lật -> Nhấn lần 2 chốt chọn!
        if (isGeneralPickerOpen) {
          if (pickerTutorialStage.sortStat !== 'intellect') {
            return {
              stepNumber: 5,
              totalSteps: TOTAL_STEPS,
              title: 'Lọc Danh Tướng Theo Mưu Lược',
              advisorName: 'Quân Sư Nguyễn Trãi',
              instruction:
                'Đồn Điền cần Mưu Lược! Chúa công hãy bấm nút lọc "Mưu Lược" ở phía trên để xếp những vị tướng Mưu Lược cao nhất lên hàng đầu.',
              hint: 'Ba nút phía trên cho phép lọc nhanh theo Thống Lĩnh, Võ Nghệ hoặc Mưu Lược tùy công trình.',
              cameraFocus: { buildingType: 'farm', lockCamera: true },
              domTargets: ['picker-filter-intellect'],
              lockOutsideClicks: true,
            };
          }
          if (!pickerTutorialStage.previewGeneralId) {
            return {
              stepNumber: 5,
              totalSteps: TOTAL_STEPS,
              title: 'Nhấn 1 Lần Để Chọn Sáng Thẻ Tướng',
              advisorName: 'Quân Sư Nguyễn Trãi',
              instruction:
                'Hãy nhấn 1 lần vào thẻ vị tướng đầu tiên! Lần nhấn đầu chỉ làm sáng viền thẻ và hiện nút Lật ở góc trên bên phải để Chúa công kiểm tra chỉ số trước khi quyết định.',
              hint: 'Nhấn 1 lần = xem trước (sáng viền); nhấn thêm 1 lần nữa mới xác nhận cắt cử.',
              cameraFocus: { buildingType: 'farm', lockCamera: true },
              domTargets: ['picker-first-card'],
              lockOutsideClicks: false,
            };
          }
          if (!pickerTutorialStage.flippedOnce) {
            return {
              stepNumber: 5,
              totalSteps: TOTAL_STEPS,
              title: 'Bấm Nút Lật Xem Chỉ Số Mặt Sau',
              advisorName: 'Quân Sư Nguyễn Trãi',
              instruction:
                'Thẻ đã sáng viền! Hãy bấm nút "Lật" ở góc trên bên phải thẻ để xem rõ ba chỉ số Thống Lĩnh, Võ Nghệ và Mưu Lược ở mặt sau.',
              hint: 'Lật thẻ giúp so sánh chính xác sở trường từng danh tướng trước khi giao trọng trách.',
              cameraFocus: { buildingType: 'farm', lockCamera: true },
              domTargets: ['picker-card-flip-btn'],
              lockOutsideClicks: true,
            };
          }
          return {
            stepNumber: 5,
            totalSteps: TOTAL_STEPS,
            title: 'Nhấn Lần Nữa Để Xác Nhận Cắt Cử',
            advisorName: 'Quân Sư Nguyễn Trãi',
            instruction:
              'Tuyệt vời! Sau khi đã xem rõ chỉ số, Chúa công chỉ cần nhấn thêm 1 lần nữa vào thẻ đang sáng này để chính thức cắt cử tướng về giám sát Đồn Điền.',
            hint: 'Nếu muốn đổi sang tướng khác, cứ nhấn 1 lần vào thẻ tướng khác để so sánh.',
            cameraFocus: { buildingType: 'farm', lockCamera: true },
            domTargets: ['picker-previewed-card'],
            lockOutsideClicks: false,
          };
        }

        // 5B: Bấm mở Đồn Điền hoặc bấm nút Cắt cử
        return {
          stepNumber: 5,
          totalSteps: TOTAL_STEPS,
          title: 'Cắt Cử Tướng Giám Sát Đồn Điền',
          advisorName: 'Quân Sư Nguyễn Trãi',
          instruction: isModalOpen
            ? 'Nay đã biết Đồn Điền cần Mưu Lược, Chúa công hãy bấm nút "Cắt cử" bên trái để mở sổ danh tướng!'
            : 'Đồn Điền đã hoàn thành! Hãy bấm mở Đồn Điền để xem chỉ số bổ trợ và cắt cử danh tướng giám sát (click nhanh sẽ mở công trình ngay, ngay cả khi đang mở bảng xây dựng).',
          hint: 'Muốn di dời công trình khi đang mở bảng xây dựng, chỉ cần nhấn giữ chuột vào công trình đó nửa giây.',
          cameraFocus: { buildingType: 'farm', lockCamera: true },
          domTargets: isModalOpen ? ['assign-supervisor-btn'] : [],
          lockOutsideClicks: true,
        };
      }

      const isPausedFarm = Boolean(farm.farmPaused);
      return {
        stepNumber: 5,
        totalSteps: TOTAL_STEPS,
        title: 'Canh Tác Vụ Đầu Tiên & Hai Vụ Mùa',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction:
          'Đồn điền đã có tướng chỉ huy và nông đinh xuống đồng! Thưa Chúa công, đất Thanh Hóa mỗi năm có hai đại vụ thu hoạch: Vụ Chiêm vào rằm tháng Năm (15/5) và Vụ Mùa vào rằm tháng Mười (15/10). Giữ đều nông đinh cấy hái suốt mùa, tới ngày gặt kho lương sẽ đầy ắp!',
        hint: 'Khi thiếu tráng đinh, nghĩa quân rảnh rỗi sẽ tự động ra đồng cấy lúa theo kế sách "Ngụ binh ư nông".',
        cameraFocus: { buildingType: 'farm', lockCamera: true },
        domTargets: isModalOpen && isPausedFarm ? ['building-primary-action-btn'] : [],
        lockOutsideClicks: true,
        actionLabel: isPausedFarm ? 'Bắt Đầu Canh Tác Vụ Đầu' : 'Khởi Canh Vụ Đầu Tiên',
        onAction: () => {
          if (farm.farmPaused) {
            toggleFarm3DActive(lamSonCityId, farm.id);
          }
          markTutorialAck('farmExplained');
        },
      };
    }

    // === BƯỚC 6: XÂY DỰNG LÒ RÈN ===
    if (!forge || forge.status === 'building') {
      return buildGuidedStructureStep({
        stepNumber: 6,
        totalSteps: TOTAL_STEPS,
        type: 'forge',
        buildingName: 'Lò Rèn',
        tabKey: 'production',
        tabLabel: 'Sản xuất',
        advisorName: 'Quân Sư Nguyễn Trãi',
        purposeLine: 'Lương thảo đã yên, nay cần dựng Lò Rèn bí mật để đúc gươm giáo và giáp trụ cho nghĩa quân.',
        existing: forge,
      });
    }

    // === BƯỚC 7: CẮT CỬ TƯỚNG & RÈN MẺ ĐẦU TIÊN (GIẢI THÍCH TÁC DỤNG BINH KHÍ) ===
    const hasStartedForging = Boolean(forge.activeForgeOrder) || resources.weapons > 150 || resources.clothes > 60;
    if (!forge.supervisorGeneralId || !hasStartedForging) {
      const isModalOpen = active3DSelectedBuildingType === 'forge';
      if (!forge.supervisorGeneralId) {
        return {
          stepNumber: 7,
          totalSteps: TOTAL_STEPS,
          title: 'Cắt Cử Tướng Trông Coi Lò Rèn',
          advisorName: 'Quân Sư Nguyễn Trãi',
          instruction: isModalOpen
            ? 'Hãy bấm nút "Cắt cử" bên trái để giao một vị tướng trông coi lò rèn (tướng Mưu Lược cao giúp đúc nhanh, nhiều binh khí và giảm khói lửa lộ dấu quân Minh).'
            : 'Lò Rèn đã nổi lửa! Chúa công hãy bấm mở Lò Rèn để cắt cử tướng giám sát và rèn mẻ binh khí đầu tiên.',
          hint: 'Khói lò rèn liên tục có thể khiến mật thám nhà Minh chú ý nếu thiếu tướng tài che giấu.',
          cameraFocus: { buildingType: 'forge', lockCamera: true },
          domTargets: isModalOpen ? ['assign-supervisor-btn'] : [],
          lockOutsideClicks: true,
        };
      }

      return {
        stepNumber: 7,
        totalSteps: TOTAL_STEPS,
        title: 'Đúc Mẻ Binh Khí Đầu Tiên',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction: isModalOpen
          ? 'Nghĩa quân ra trận không thể tay không đánh giặc! Binh khí (Kiếm, Giáo, Cung, Giáp trụ) là trang bị bắt buộc mỗi khi thao luyện tân binh và nâng cấp Tinh Nhuệ. Hãy bấm "Bắt Đầu Đúc" để ra lò mẻ binh khí đầu tiên!'
          : 'Hãy bấm mở Lò Rèn và khởi động mẻ đúc binh khí đầu tiên cho nghĩa quân.',
        hint: 'Lò Rèn Cấp 1 có thể đúc Kiếm và Giáp Trụ; nâng cấp Lò Rèn về sau sẽ mở thêm Cung và Giáo.',
        cameraFocus: { buildingType: 'forge', lockCamera: true },
        domTargets: isModalOpen ? ['building-primary-action-btn'] : [],
        lockOutsideClicks: true,
      };
    }

    // === BƯỚC 8: XÂY DỰNG TRẠI LUYỆN BINH ===
    if (!barracks || barracks.status === 'building') {
      return buildGuidedStructureStep({
        stepNumber: 8,
        totalSteps: TOTAL_STEPS,
        type: 'barracks',
        buildingName: 'Trại Luyện Binh',
        tabKey: 'facility',
        tabLabel: 'Cơ sở',
        advisorName: 'Tướng Quân Lê Lai',
        purposeLine: 'Đã có lương ăn và gươm giáo, giờ cần lập Trại Luyện Binh để rèn tráng đinh thành nghĩa binh tinh nhuệ.',
        existing: barracks,
      });
    }

    // === BƯỚC 9: CẮT CỬ TƯỚNG & THAO LUYỆN TẠI TRẠI LUYỆN BINH ===
    const hasTrained = Boolean(lamSonCity?.training) || resources.troops > 70;
    if (!barracks.supervisorGeneralId || !hasTrained) {
      const isModalOpen = active3DSelectedBuildingType === 'barracks';
      if (!barracks.supervisorGeneralId) {
        return {
          stepNumber: 9,
          totalSteps: TOTAL_STEPS,
          title: 'Cắt Cử Tướng Chỉ Huy Trại Luyện Binh',
          advisorName: 'Tướng Quân Lê Lai',
          instruction: isModalOpen
            ? 'Hãy bấm nút "Cắt cử" bên trái để chọn mãnh tướng Võ Nghệ cao (như Lê Lai, Lê Sát) làm giáo đầu huấn luyện nghĩa quân.'
            : 'Trại Luyện Binh đã dựng xong! Hãy bấm vào Trại Luyện Binh để cắt cử tướng giám sát và mở đợt thao luyện đầu tiên.',
          hint: 'Tướng Võ Nghệ càng cao giúp tăng thêm số binh huấn luyện mỗi đợt và tiết kiệm ngân khố khi tinh tuyển Tinh Nhuệ.',
          cameraFocus: { buildingType: 'barracks', lockCamera: true },
          domTargets: isModalOpen ? ['assign-supervisor-btn'] : [],
          lockOutsideClicks: true,
        };
      }

      return {
        stepNumber: 9,
        totalSteps: TOTAL_STEPS,
        title: 'Thao Luyện Đợt Nghĩa Binh Đầu Tiên',
        advisorName: 'Tướng Quân Lê Lai',
        instruction: isModalOpen
          ? 'Từ nay mọi việc chiêu luyện binh sĩ đều thực hiện ngay tại Trại Luyện Binh! Hãy bấm nút "Bắt Đầu Luyện Binh" bên dưới rồi chọn tướng và binh chủng để khởi luyện.'
          : 'Hãy bấm vào Trại Luyện Binh để mở bảng thao luyện đợt quân đầu tiên.',
        hint: 'Mỗi Trại Luyện Binh hoạt động cũng sẽ cử thêm một đội lính tuần tra giữ an ninh quanh căn cứ.',
        cameraFocus: { buildingType: 'barracks', lockCamera: true },
        domTargets: isModalOpen ? ['building-primary-action-btn'] : [],
        lockOutsideClicks: true,
      };
    }

    // === BƯỚC 10: XÂY DỰNG CHÒI CANH ===
    if (!watchtower || watchtower.status === 'building') {
      return buildGuidedStructureStep({
        stepNumber: 10,
        totalSteps: TOTAL_STEPS,
        type: 'watchtower',
        buildingName: 'Chòi Canh',
        tabKey: 'facility',
        tabLabel: 'Cơ sở',
        advisorName: 'Quân Sư Nguyễn Trãi',
        purposeLine: 'Biết địch biết ta, trăm trận trăm thắng! Hãy dựng Chòi Canh để do thám vùng quanh Lam Sơn và phái quân đi săn kiếm thêm gỗ, quặng, lương thảo.',
        existing: watchtower,
      });
    }

    // === BƯỚC 11: CẮT CỬ TƯỚNG & DO THÁM / ĐI SĂN TẠI CHÒI CANH ===
    const hasWatchtowerAction =
      Object.keys(activeWatchtowerScouts).length > 0 ||
      Object.keys(activeNormalHunt).length > 0 ||
      Object.keys(scoutedRegionIds).length > 0;
    if (!watchtower.supervisorGeneralId || !hasWatchtowerAction) {
      const isModalOpen = active3DSelectedBuildingType === 'watchtower';
      if (!watchtower.supervisorGeneralId) {
        return {
          stepNumber: 11,
          totalSteps: TOTAL_STEPS,
          title: 'Cắt Cử Tướng Trấn Giữ Chòi Canh',
          advisorName: 'Quân Sư Nguyễn Trãi',
          instruction: isModalOpen
            ? 'Hãy bấm "Cắt cử" bên trái để giao một vị tướng Thống Lĩnh cao phụ trách Chòi Canh.'
            : 'Chòi Canh đã dựng cao! Hãy bấm mở Chòi Canh để cắt cử tướng giám sát và phái đội do thám đầu tiên.',
          hint: 'Chòi Canh phải có tướng giám sát mới có thể điều phối đội đi săn và rút ngắn ngày trinh sát.',
          cameraFocus: { buildingType: 'watchtower', lockCamera: true },
          domTargets: isModalOpen ? ['assign-supervisor-btn'] : [],
          lockOutsideClicks: true,
        };
      }

      return {
        stepNumber: 11,
        totalSteps: TOTAL_STEPS,
        title: 'Phái Đội Do Thám Huyện Lân Cận',
        advisorName: 'Quân Sư Nguyễn Trãi',
        instruction: isModalOpen
          ? 'Hãy bấm nút "Bắt Đầu Do Thám" bên dưới (hoặc chuyển sang thẻ Đi Săn & Bảo Vật để phái đội săn bắn). Mở rộng tầm nhìn giúp ta nắm rõ thực lực thành địch và mở đường giao thương!'
          : 'Hãy bấm mở Chòi Canh để cử đội do thám đầu tiên ra các huyện giáp ranh.',
        hint: 'Nâng cấp Chòi Canh lên cấp cao hơn sẽ mở khóa đi săn Gỗ, Quặng và săn Bảo Vật Hiếm (Cấp 4).',
        cameraFocus: { buildingType: 'watchtower', lockCamera: true },
        domTargets: isModalOpen ? ['building-primary-action-btn'] : [],
        lockOutsideClicks: true,
      };
    }

    // === BƯỚC 12: XÂY DỰNG CỔNG THÀNH ===
    if (!gate || gate.status === 'building') {
      return buildGuidedStructureStep({
        stepNumber: 12,
        totalSteps: TOTAL_STEPS,
        type: 'gate',
        buildingName: 'Cổng Thành',
        tabKey: 'road',
        tabLabel: 'Đường',
        advisorName: 'Bình Định Vương Lê Lợi',
        purposeLine: 'Căn cứ vẫn còn bỏ ngỏ lối vào! Hãy dựng Cổng Thành ở mục "Đường" để lập cửa ải phòng thủ và mở lối đón các đoàn lưu dân quy phụ.',
        existing: gate,
      });
    }

    // === BƯỚC 13: CẮT CỬ TƯỚNG & CHIÊU TẬP LƯU DÂN TẠI CỔNG THÀNH ===
    if (!gate.supervisorGeneralId || (!tutorialAcks.gateExplained && !hasPendingRefugees)) {
      const isModalOpen = active3DSelectedBuildingType === 'gate';
      if (!gate.supervisorGeneralId) {
        return {
          stepNumber: 13,
          totalSteps: TOTAL_STEPS,
          title: 'Cắt Cử Tướng Trấn Giữ Cổng Thành',
          advisorName: 'Bình Định Vương Lê Lợi',
          instruction: isModalOpen
            ? 'Hãy bấm "Cắt cử" bên trái để chọn vị tướng trấn thủ Cổng Thành — giúp giảm lương cứu tế và chiêu mộ thêm tráng phu mỗi đợt đón lưu dân.'
            : 'Cổng Thành đã sừng sững dựng lên! Hãy bấm chọn Cổng Thành để cắt cử tướng trấn ải và chiêu tập lưu dân.',
          hint: 'Khi có Cổng Thành, cứ ngày 10 và 24 hàng tháng dân tị nạn khắp vùng sẽ tự tìm về trước cổng đầu quân.',
          cameraFocus: { buildingType: 'gate', lockCamera: true },
          domTargets: isModalOpen ? ['assign-supervisor-btn'] : [],
          lockOutsideClicks: true,
        };
      }

      return {
        stepNumber: 13,
        totalSteps: TOTAL_STEPS,
        title: 'Chiêu Tập & Thu Nhận Lưu Dân',
        advisorName: 'Bình Định Vương Lê Lợi',
        instruction: isModalOpen
          ? 'Cổng Thành là nơi tiếp đón nhân tâm thiên hạ! Chúa công hãy bấm "Chiêu Tập Lưu Dân" bên dưới để phái người đón dân nghèo lánh nạn giặc Minh về căn cứ (nhớ xây thêm Nhà Dân để đủ chỗ ở nhé).'
          : 'Hãy bấm mở Cổng Thành để phát lệnh chiêu tập đoàn lưu dân đầu tiên về Lam Sơn.',
        hint: 'Xây thêm Nhà Dân không chỉ tăng sức chứa nhân khẩu mà còn khiến dân làng đi lại nhộn nhịp hơn trong căn cứ.',
        cameraFocus: { buildingType: 'gate', lockCamera: true },
        domTargets: isModalOpen ? ['building-primary-action-btn'] : [],
        lockOutsideClicks: true,
        actionLabel: resources.food < 20 ? 'Đã Hiểu & Tiếp Tục' : undefined,
        onAction: resources.food < 20 ? () => markTutorialAck('gateExplained') : undefined,
      };
    }

    // === HOÀN TẤT ===
    return {
      stepNumber: TOTAL_STEPS,
      totalSteps: TOTAL_STEPS,
      title: 'Khởi Nghiệp Thành Công!',
      advisorName: 'Quân Sư Nguyễn Trãi',
      instruction:
        'Chúc mừng Chúa công đã dựng đủ nền móng Đại Bản Doanh Lam Sơn: từ đồng lúa hai vụ, lò rèn binh khí, trại luyện binh, chòi canh do thám đến cổng thành đón dân! Hãy bấm hoàn tất để mở bảng Quân Vụ theo dõi chặng đường Phất Cờ Khởi Nghĩa.',
      hint: 'Chúa công cũng có thể tự tay lát Đường Đất nối các công trình và xây thêm Nhà Dân để căn cứ ngày càng phồn thịnh.',
      cameraFocus: { buildingType: null, lockCamera: false },
      domTargets: [],
      lockOutsideClicks: false,
      actionLabel: 'Hoàn Tất & Mở Quân Vụ',
      onAction: () => setTutorialDismissed(true),
    };
  }, [
    layout,
    lamSonCity,
    lamSonCityId,
    activeRegion3D,
    is3DBuildPaletteOpen,
    active3DBuildTab,
    active3DBuildType,
    active3DSelectedBuildingType,
    isGeneralPickerOpen,
    pickerTutorialStage,
    tutorialAcks,
    isPaused,
    hasPendingRefugees,
    resources.troops,
    resources.weapons,
    resources.clothes,
    resources.food,
    activeWatchtowerScouts,
    activeNormalHunt,
    scoutedRegionIds,
    setActiveRegion3D,
    markTutorialAck,
    toggleFarm3DActive,
    setTutorialDismissed,
  ]);

  // Cho phép hướng dẫn hiển thị ngay trên bảng Chọn Tướng khi đang ở Bước 5 (cắt cử tướng đầu tiên cho Đồn Điền)
  const allowDuringGeneralPicker = Boolean(isGeneralPickerOpen && stepSpec?.stepNumber === 5);

  const isOverlayHidden = Boolean(
    showMainMenu ||
      showIntroCinematic ||
      tutorialDismissed ||
      gameStatus !== 'playing' ||
      activeModal ||
      (isGeneralPickerOpen && !allowDuringGeneralPicker) ||
      isMilitaryBookOpen ||
      pendingMingRaid ||
      activeSiegeBattle ||
      activeAmbushBattle ||
      activeDefenseBattle ||
      (activeRegion3D && !isRegion3DReady) ||
      !stepSpec
  );

  // Đồng bộ chế độ khóa & zoom camera 3D sang store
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

  // Theo dõi tọa độ thực tế của nút mục tiêu trong DOM bằng rAF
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
      : stepSpec.cameraFocus?.buildingType && !active3DSelectedBuildingType && tutorialTargetAnchor
        ? {
            left: tutorialTargetAnchor.x - 42,
            top: tutorialTargetAnchor.y - 42,
            width: 84,
            height: 84,
            isDom: false,
          }
        : null;

  // Vị trí mặc định khi không neo theo nút (đặt gọn góc trên phải dưới thanh TopBar, tránh đè bảng/dải xây dựng)
  let cardLeft = Math.max(108, viewport.w - CALLOUT_WIDTH - 20);
  let cardTop = activeRegion3D ? 136 : 94;

  if (activeAnchor) {
    const minX = activeRegion3D ? 104 : 16;
    const maxX = Math.max(minX, viewport.w - CALLOUT_WIDTH - 16);
    const minY = activeRegion3D ? 132 : 88;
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
      {/* Lớp Spotlight 4 mảnh: khóa thao tác ngoài mục tiêu khi đang khóa hướng dẫn */}
      {spotlightHole && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed inset-0 ${
            allowDuringGeneralPicker ? 'z-[2670]' : 'z-[2640]'
          }`}
        >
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
          className={`pointer-events-none fixed ${
            allowDuringGeneralPicker ? 'z-[2675]' : 'z-[2645]'
          } border-2 border-[#facc15] ring-2 ring-[#8c2d19]/85 animate-tutorial-pulse transition-all duration-150 motion-reduce:transition-none motion-reduce:animate-none ${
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
          className={`pointer-events-none fixed ${
            allowDuringGeneralPicker ? 'z-[2676]' : 'z-[2646]'
          }`}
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

      {/* Thẻ chỉ dẫn đặt ngay cạnh đối tượng */}
      <aside
        aria-label="Hướng dẫn tân thủ"
        style={{ left: `${cardLeft}px`, top: `${cardTop}px`, width: `${CALLOUT_WIDTH}px` }}
        className={`pointer-events-auto fixed ${
          allowDuringGeneralPicker ? 'z-[2680]' : 'z-[2650]'
        } max-w-[calc(100vw-32px)] font-serif text-[#261304] select-none filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.75)] transition-all duration-200 motion-reduce:transition-none`}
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
