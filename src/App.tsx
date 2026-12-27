import { useEffect, lazy, Suspense, useRef, useMemo } from 'react';
import { TopBar } from './components/layout/TopBar';
import { LeftPanel } from './components/layout/LeftPanel';
import { WorldMap } from './components/map/WorldMap';
import { ParchmentToastContainer } from './components/common/ParchmentToastContainer';
import { ParchmentConfirmModal } from './components/common/ParchmentConfirmModal';
import { EndgameModal } from './components/common/EndgameModal';
import { RefugeeIntakeModal } from './components/common/RefugeeIntakeModal';
import { TimelineWheelScrubber } from './components/layout/topbar/TimelineWheelScrubber';
import { LeftCommandDock } from './components/layout/LeftCommandDock';
import { MilitaryBookPanel } from './components/layout/panel/MilitaryBookPanel';
import { ArmyOverviewPanel } from './components/layout/panel/ArmyOverviewPanel';
import { MarketModal } from './components/layout/panel/MarketModal';
import { ScoutOverviewModal } from './components/layout/panel/ScoutOverviewModal';
import { ArmyRosterModal } from './components/army/ArmyRosterModal';
import { MainMenuOverlay } from './components/common/MainMenuOverlay';
import { IntroCinematicOverlay } from './components/common/IntroCinematicOverlay';
import { NewPlayerTutorialOverlay } from './components/common/NewPlayerTutorialOverlay';
import { DemoSessionFrame } from './components/sandbox/DemoSessionFrame';
import { QuestTrackerHUD } from './components/common/QuestTrackerHUD';
import { Region3DOverlay } from './components/region/Region3DOverlay';
import { Ambush3DModal } from './components/region/Ambush3DModal';
import { Defense3DModal } from './components/region/Defense3DModal';
import { Siege3DModal } from './components/region/Siege3DModal';
import { useGameStore } from './store/gameStore';
import { useUIStore } from './store/uiStore';

// Code-splitting modal danh tướng & khu thử nghiệm để tăng tốc tải trang
const GeneralsModal = lazy(() => import('./components/generals/GeneralsModal').then(m => ({ default: m.GeneralsModal })));
const TestSandboxOverlay = lazy(() => import('./components/sandbox/TestSandboxOverlay').then(m => ({ default: m.TestSandboxOverlay })));

function App() {
  const isPaused = useGameStore(state => state.isPaused);
  const timeMode = useGameStore(state => state.timeMode);
  const setTimeMode = useGameStore(state => state.setTimeMode);
  const enterAutoPause = useGameStore(state => state.enterAutoPause);
  const exitAutoPause = useGameStore(state => state.exitAutoPause);
  const isWarMode = useGameStore(state => state.isWarMode);
  const canhHour = useGameStore(state => state.canhHour);
  const gameSpeed = useGameStore(state => state.gameSpeed);
  const tick = useGameStore(state => state.tick);
  const tickCanh = useGameStore(state => state.tickCanh);
  const stepArmies = useGameStore(state => state.stepArmies);
  const stepScoutMissions = useGameStore(state => state.stepScoutMissions);
  const stepInkWar = useGameStore(state => state.stepInkWar);
  const warRoomRealtime = useGameStore(state => state.warRoomRealtime);
  const formations = useGameStore(state => state.formations);
  const activeSiegeBattle = useGameStore(state => state.activeSiegeBattle);
  const resolveSiege3D = useGameStore(state => state.resolveSiege3D);
  const closeSiege3D = useGameStore(state => state.closeSiege3D);
  const activeAmbushBattle = useGameStore(state => state.activeAmbushBattle);
  const resolveAmbush3D = useGameStore(state => state.resolveAmbush3D);
  const activeDefenseBattle = useGameStore(state => state.activeDefenseBattle);
  const resolveDefense3D = useGameStore(state => state.resolveDefense3D);
  const pendingMingRaid = useGameStore(state => state.pendingMingRaid);
  const chooseMingRaidResponse = useGameStore(state => state.chooseMingRaidResponse);
  const retreatAmbushToDefense = useGameStore(state => state.retreatAmbushToDefense);
  const evacuationDaysRemaining = useGameStore(state => state.evacuationDaysRemaining);
  const performEvacuationAction = useGameStore(state => state.performEvacuationAction);
  const togglePause = useGameStore(state => state.togglePause);
  const cities = useGameStore(state => state.cities);

  // Trạng thái các giao diện "không trên dòng thời gian"
  const activeModal = useUIStore(state => state.activeModal);
  const setActiveModal = useUIStore(state => state.setActiveModal);
  const placementMode = useUIStore(state => state.placementMode);
  const baseRelocateMode = useUIStore(state => state.baseRelocateMode);
  const selectedStructureModal = useUIStore(state => state.selectedStructureModal);
  const activeForgeModalStructureId = useUIStore(state => state.activeForgeModalStructureId);
  const isMilitaryBookOpen = useUIStore(state => state.isMilitaryBookOpen);
  const setMilitaryBookOpen = useUIStore(state => state.setMilitaryBookOpen);
  const toggleMilitaryBook = useUIStore(state => state.toggleMilitaryBook);
  const activeRegion3D = useUIStore(state => state.activeRegion3D);
  const setActiveRegion3D = useUIStore(state => state.setActiveRegion3D);
  const set3DBuildPaletteOpen = useUIStore(state => state.set3DBuildPaletteOpen);
  const selectCity = useUIStore(state => state.selectCity);
  const showMainMenu = useUIStore(state => state.showMainMenu);
  const showIntroCinematic = useUIStore(state => state.showIntroCinematic);
  const isWarRoomOpen = useUIStore(state => state.isWarRoomOpen);
  const setWarRoomOpen = useUIStore(state => state.setWarRoomOpen);
  const isTestSandboxOpen = useUIStore(state => state.isTestSandboxOpen);
  const setTestSandboxOpen = useUIStore(state => state.setTestSandboxOpen);

  // Tự động ngưng thời gian khi mở các chế độ toàn màn hình không xem bản đồ
  // (menu chính, đoạn dẫn đầu game, khu thử nghiệm, xây dựng ô lưới, di dời căn cứ, xem danh tướng toàn màn hình, sa bàn)
  const isOutOfTime = Boolean(
    showMainMenu ||
    showIntroCinematic ||
    isTestSandboxOpen ||
    placementMode ||
    baseRelocateMode ||
    activeModal === 'generals' ||
    activeModal === 'tactical_grid' ||
    selectedStructureModal ||
    activeForgeModalStructureId ||
    (isWarRoomOpen && !warRoomRealtime)
  );

  const prevOutOfTimeRef = useRef(false);

  useEffect(() => {
    const wasOutOfTime = prevOutOfTimeRef.current;
    if (!wasOutOfTime && isOutOfTime) {
      enterAutoPause();
    } else if (wasOutOfTime && !isOutOfTime) {
      exitAutoPause();
    }
    prevOutOfTimeRef.current = isOutOfTime;
  }, [isOutOfTime, enterAutoPause, exitAutoPause]);

  // Tự động chuyển sang Chế độ Giờ khi có đạo quân xuất trận (marching / retreating, không tính cắm trại)
  const hasActiveMarching = useMemo(() => {
    return formations.some(f => (f.status === 'marching' || f.status === 'retreating') && Boolean(f.marchOrder));
  }, [formations]);

  const prevMarchingRef = useRef(false);

  useEffect(() => {
    if (hasActiveMarching && !prevMarchingRef.current) {
      if (timeMode !== 'hour' && timeMode !== 'pause') {
        setTimeMode('hour');
      }
    }
    prevMarchingRef.current = hasActiveMarching;
  }, [hasActiveMarching, timeMode, setTimeMode]);

  // Vòng lặp thời gian:
  // - Chế độ Giờ: Mỗi 5000ms / gameSpeed trôi qua 1 Canh Giờ
  // - Chế độ Ngày: Mỗi 1000ms / gameSpeed trôi qua 1 Ngày
  useEffect(() => {
    if (isPaused) return;
    const spd = Math.max(1, gameSpeed || 1);

    if (timeMode === 'hour' || isWarMode) {
      const intervalId = setInterval(() => {
        tickCanh();
      }, Math.max(100, Math.round(5000 / spd)));
      return () => clearInterval(intervalId);
    } else {
      const intervalId = setInterval(() => { 
        tick(); 
      }, Math.max(80, Math.round(1000 / spd)));
      return () => clearInterval(intervalId);
    }
  }, [isPaused, timeMode, isWarMode, gameSpeed, tick, tickCanh]);

  // Vòng lặp bước đi mượt mà của đạo quân (đồng bộ tốc độ theo Canh Giờ khi ở Chế độ Giờ)
  // Ban đêm (3 Canh nửa đêm: Giờ Tý 0, Sửu 1, Dần 2): chỉ nghĩa quân Lam Sơn hạ trại nghỉ, quân Minh & thám mã vẫn di chuyển
  useEffect(() => {
    const canRunWarRoom = isWarRoomOpen && warRoomRealtime;
    if (isPaused && !canRunWarRoom) return;

    const spd = Math.max(1, gameSpeed || 1);
    const isHourMode = timeMode === 'hour' || isWarMode || canRunWarRoom;
    const isNightTime = isHourMode && !canRunWarRoom && (canhHour >= 0 && canhHour <= 2);

    const stepMs = 50; // Tần số 20 FPS cho bước di chuyển mượt mà
    const dayFractionPerSec = (canRunWarRoom ? (1 / 24) : isHourMode ? (1 / 60) : 1) * (canRunWarRoom ? 1 : spd);
    const deltaDays = (stepMs / 1000) * dayFractionPerSec;

    const armyInterval = setInterval(() => {
      if (!isWarRoomOpen) {
        stepArmies(deltaDays, isNightTime);
        stepScoutMissions(deltaDays);
      } else if (canRunWarRoom && useGameStore.getState().inkStreams.length > 0) {
        stepInkWar(deltaDays);
      }
    }, stepMs);
    return () => clearInterval(armyInterval);
  }, [isPaused, timeMode, isWarMode, gameSpeed, canhHour, stepArmies, stepScoutMissions, stepInkWar, isWarRoomOpen, warRoomRealtime]);

  // Phím tắt điều khiển nhanh: Space (Ngưng/Chạy), Esc (Đóng bảng), B (Căn cứ 3D), M (Quân Thư)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (import.meta.env.DEV && e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't')) {
        e.preventDefault();
        setTestSandboxOpen(!useUIStore.getState().isTestSandboxOpen);
        return;
      }
      if (showMainMenu || showIntroCinematic || useUIStore.getState().isTestSandboxOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) {
        return;
      }

      if (e.code === 'Space') {
        if (pendingMingRaid || activeSiegeBattle || activeAmbushBattle || activeDefenseBattle) return;
        e.preventDefault();
        if (isWarRoomOpen) {
          useGameStore.getState().toggleWarRoomRealtime();
        } else {
          togglePause();
        }
      } else if (e.key === 'Escape') {
        if (isWarRoomOpen) {
          const sess = useGameStore.getState().warRoomSession;
          if (!sess || sess.mode === 'free_skirmish') {
            useGameStore.getState().closeWarRoomSession();
            setWarRoomOpen(false);
          }
        } else if (activeModal) {
          setActiveModal(null);
        } else if (isMilitaryBookOpen) {
          setMilitaryBookOpen(false);
        } else if (useUIStore.getState().is3DBuildPaletteOpen) {
          set3DBuildPaletteOpen(false);
        } else if (useUIStore.getState().selectedCityId) {
          selectCity(null);
        }
      } else if (e.key === 'b' || e.key === 'B') {
        if (pendingMingRaid || activeSiegeBattle || activeAmbushBattle || activeDefenseBattle) return;
        if (activeRegion3D) {
          setActiveRegion3D(null);
        } else {
          const base =
            cities.find(c => c.id === 'lam_son' && c.faction === 'lam_son') ||
            cities.find(c => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp')) ||
            cities[0];
          if (base) setActiveRegion3D({ cityId: base.id, mode: 'base_build' });
        }
      } else if (e.key === 'm' || e.key === 'M') {
        toggleMilitaryBook();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showMainMenu,
    showIntroCinematic,
    pendingMingRaid,
    activeSiegeBattle,
    activeAmbushBattle,
    activeDefenseBattle,
    activeModal,
    isMilitaryBookOpen,
    activeRegion3D,
    cities,
    togglePause,
    setActiveModal,
    setMilitaryBookOpen,
    set3DBuildPaletteOpen,
    selectCity,
    setActiveRegion3D,
    toggleMilitaryBook,
    isWarRoomOpen,
    setWarRoomOpen,
    setTestSandboxOpen,
  ]);

  const isFullscreen3DOpen = Boolean(
    activeRegion3D || activeSiegeBattle || activeAmbushBattle || activeDefenseBattle
  );

  return (
    <div className="w-screen h-screen overflow-hidden relative bg-stone-950 select-none">
      <div className={isFullscreen3DOpen ? 'w-full h-full invisible pointer-events-none' : 'w-full h-full'}>
        <WorldMap />
      </div>
      {!isWarRoomOpen && <TopBar />}
      {!isWarRoomOpen && <TimelineWheelScrubber />}
      {!isWarRoomOpen && <LeftPanel />}
      {!isWarRoomOpen && activeRegion3D && <LeftCommandDock />}
      {!isWarRoomOpen && <QuestTrackerHUD />}
      <Suspense fallback={null}>
        <GeneralsModal />
      </Suspense>
      <ArmyOverviewPanel />
      <ArmyRosterModal />
      <MarketModal />
      <ScoutOverviewModal />
      {isMilitaryBookOpen && <MilitaryBookPanel />}
      <ParchmentToastContainer />
      <ParchmentConfirmModal />
      <RefugeeIntakeModal />
      <EndgameModal />
      <MainMenuOverlay />
      <IntroCinematicOverlay />
      {isTestSandboxOpen && (
        <Suspense fallback={null}>
          <TestSandboxOverlay />
        </Suspense>
      )}
      <DemoSessionFrame />
      <Region3DOverlay />
      <NewPlayerTutorialOverlay />
      {evacuationDaysRemaining > 0 && (
        <div className="pointer-events-auto fixed bottom-16 left-1/2 -translate-x-1/2 z-[2600] font-serif text-[#261304] filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.75)]">
          <div className="relative px-7 py-4">
            <img
              src="/parchment_torn_horizontal.png"
              alt="Giấy gió Trại Dã Chiến"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <div className="relative z-10 flex flex-col sm:flex-row items-center gap-3">
            <div className="text-xs font-bold">
              <span className="text-[#8c2d19] font-black">Trại Dã Chiến Chí Linh</span> · Còn {evacuationDaysRemaining} ngày trước khi trở về căn cứ
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => performEvacuationAction('forage')}
                className="relative group px-3 py-1.5 text-[11px] font-bold transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <img
                  src="/ink_stroke_1.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] group-hover:brightness-125"
                />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Săn bắt (+75 Lương)
                </span>
              </button>
              <button
                onClick={() => performEvacuationAction('skirmish')}
                className="relative group px-3 py-1.5 text-[11px] font-bold transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <img
                  src="/ink_stroke_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] group-hover:brightness-110"
                />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Tập kích (+30V, +8 Kiếm)
                </span>
              </button>
              <button
                onClick={() => performEvacuationAction('rest')}
                className="relative group px-3 py-1.5 text-[11px] font-bold transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <img
                  src="/ink_stroke_brown.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] group-hover:brightness-110"
                />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    Chỉnh đốn (+10% Sĩ khí)
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {pendingMingRaid && (
        <div className="fixed inset-0 z-[2700] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 font-serif select-none">
          <div className="relative w-full max-w-lg text-[#261304] filter drop-shadow-[0_22px_45px_rgba(0,0,0,0.85)]">
            <img
              src="/parchment_torn_panel.png"
              alt="Quân lệnh khẩn cấp"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <div className="relative z-10 p-7 md:p-8">
              <h3 className="text-xl font-black text-[#8c2d19] border-b border-[#8c6b44]/35 pb-2">
                Giặc Minh Xuất Binh Dẹp Loạn!
              </h3>
              <p className="mt-2.5 text-xs leading-relaxed text-[#3a220f]">
                Độ nghi ngờ đã chạm ngưỡng báo động! <strong className="text-[#8c2d19]">{pendingMingRaid.enemyTroops.toLocaleString()} quân Minh</strong> từ <strong>{pendingMingRaid.sourceName}</strong> đang kéo tới đánh <strong>{pendingMingRaid.cityName}</strong>. Hãy chọn đối sách:
              </p>
              <div className="mt-4 space-y-2.5">
                <button
                  onClick={() => chooseMingRaidResponse('ambush')}
                  className="relative group w-full px-4 py-3 text-left transition-transform hover:scale-[1.01] active:scale-95 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)] group-hover:brightness-110"
                  />
                  <div className="relative z-10 text-[#fcf4e4]">
                    <div className="text-sm font-black drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                      1. Nghênh Chiến Trên Sa Bàn (Trước 3 ngày xuất quân)
                    </div>
                    <div className="text-[11px] opacity-90">
                      Vào Sa Bàn Chiến Sự 2D trước 3 ngày địch rời {pendingMingRaid.sourceName}. Tự do cử thám mã, bày thế phục kích, đánh gọng kìm hoặc cắt mạch lương!
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => chooseMingRaidResponse('defense')}
                  className="relative group w-full px-4 py-3 text-left transition-transform hover:scale-[1.01] active:scale-95 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_brown.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)] group-hover:brightness-110"
                  />
                  <div className="relative z-10 text-[#fcf4e4]">
                    <div className="text-sm font-black drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                      2. Cố Thủ Bản Doanh Lam Sơn (Sa Bàn 2D)
                    </div>
                    <div className="text-[11px] opacity-90">
                      Nghĩa quân tụ thành chấm mực phòng thủ lớn ngay trong Lam Sơn (hưởng thưởng Tường, Cổng, Chòi Canh, Chông bẫy) — vẫn có thể kéo nhánh xuất kích bất cứ lúc nào.
                    </div>
                  </div>
                </button>
                <button
                  onClick={() => chooseMingRaidResponse('evacuate')}
                  className="relative group w-full px-4 py-3 text-left transition-transform hover:scale-[1.01] active:scale-95 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_1.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)] group-hover:brightness-125"
                  />
                  <div className="relative z-10 text-[#fcf4e4]">
                    <div className="text-sm font-black drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                      3. Rút Lui Lên Núi Chí Linh (Du Kích Sa Bàn 2D)
                    </div>
                    <div className="text-[11px] opacity-90">
                      Toàn quân kéo thành vệt mực rút lên Chí Linh khi địch tràn vào đóng giữ Lam Sơn. Chọn Ẩn mình chờ giặc cạn lương, Quấy rối cắt lương hay Phản công!
                    </div>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {activeSiegeBattle && (
        <Siege3DModal
          initialState={activeSiegeBattle}
          onComplete={resolveSiege3D}
          onClose={closeSiege3D}
        />
      )}
      {activeAmbushBattle && (
        <Ambush3DModal
          initialState={activeAmbushBattle}
          onComplete={resolveAmbush3D}
          onRetreatToDefense={retreatAmbushToDefense}
        />
      )}
      {activeDefenseBattle && (
        <Defense3DModal
          initialState={activeDefenseBattle}
          onComplete={resolveDefense3D}
        />
      )}
    </div>
  );
}

export default App;
