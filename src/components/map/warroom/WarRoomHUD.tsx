import React, { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import {
  Play,
  LogOut,
  Hand,
  PenTool,
  GitBranch,
  GitMerge,
  Crosshair,
  Radar,
  Undo2,
  Trash2,
  ChevronRight,
  ChevronLeft,
  RefreshCw,
  Compass,
  Package,
  Shield,
  Mountain,
  Swords,
  Zap,
  Users,
  Clock,
  CheckCircle2,
  MapPin,
  Trees,
  Crown,
  Flame,
  UserPlus,
} from 'lucide-react';
import { useGameStore } from '../../../store/gameStore';
import { useUIStore } from '../../../store/uiStore';
import { notify } from '../../../store/dialogStore';
import { TimeSpeedControls } from '../../layout/topbar/TimeSpeedControls';
import { HorizontalSpinDial } from './HorizontalSpinDial';
import {
  computeCombatPowerRating,
  computeStreamVisualMetrics,
  isStreamHiddenAmbush,
} from '../../../utils/inkFlowEngine';
import { getMapTileCutout, subscribeCutoutUpdates } from '../../../utils/mapTileCutout';
import { latLngToPercent } from '../../../utils/mapGeo';
import type {
  ChiLinhStance,
  InkFormMode,
  InkSpeedMode,
  InkStream,
  MapIntelFragment,
  SketchTool,
} from '../../../types/inkWar';

interface WarRoomHUDProps {
  map: L.Map | null;
  activeTool: SketchTool;
  onChangeTool: (tool: SketchTool) => void;
}

const FORM_OPTIONS: Array<{ value: InkFormMode; label: string }> = [
  { value: 'narrow', label: 'Co hẹp' },
  { value: 'balanced', label: 'Cân bằng' },
  { value: 'wide', label: 'Trải rộng' },
];

const SPEED_OPTIONS: Array<{ value: InkSpeedMode; label: string }> = [
  { value: 'retreat', label: 'Rút lui' },
  { value: 'fast', label: 'Cấp tốc' },
  { value: 'normal', label: 'Thường' },
  { value: 'slow', label: 'Chậm' },
  { value: 'ambush', label: 'Ẩn phục' },
];

function formatDelayDays(days: number): string {
  if (days <= 0.01) return 'Ngay';
  const canh = Math.round(days * 12);
  if (canh < 12) return `${canh} Canh`;
  if (canh % 12 === 0) return `${canh / 12} Ngày`;
  return `${days.toFixed(2).replace(/\.?0+$/, '')}N`;
}

function buildTornCssClipPath(seed: number): string {
  let s = Math.abs(Math.floor(seed * 7919) + 137) % 2147483647 || 137;
  const r = (amp: number) => {
    s = (s * 48271) % 2147483647;
    return (((s & 0xffff) / 0xffff) * amp).toFixed(1);
  };
  const pts: string[] = [];
  // Top
  for (let i = 0; i <= 6; i++) pts.push(`${((i / 6) * 100).toFixed(1)}% ${r(5)}%`);
  // Right
  for (let i = 1; i <= 4; i++) pts.push(`${(100 - Number(r(5))).toFixed(1)}% ${((i / 4) * 100).toFixed(1)}%`);
  // Bottom
  for (let i = 1; i <= 6; i++) pts.push(`${(100 - (i / 6) * 100).toFixed(1)}% ${(100 - Number(r(5))).toFixed(1)}%`);
  // Left
  for (let i = 1; i < 4; i++) pts.push(`${r(5)}% ${(100 - (i / 4) * 100).toFixed(1)}%`);
  return `polygon(${pts.join(', ')})`;
}

function getStreamStatusTag(
  s: InkStream,
  isStealthedAmbush: boolean
): { text: string; cls: string } {
  if (s.combatFeedback) {
    return { text: 'Giao chiến', cls: 'bg-[#991b1b] text-[#fef2f2]' };
  }
  if ((s.playerDepartDelayDays ?? 0) > 0.05) {
    return { text: `Chờ ${s.playerDepartDelayDays!.toFixed(1)}N`, cls: 'bg-[#92400e] text-[#fef3c7]' };
  }
  if (s.isGarrisonedAtBase) {
    const pct = Math.round((s.fortificationBonus ?? 0.45) * 100);
    return { text: `Cố thủ +${pct}%`, cls: 'bg-[#92400e] text-[#fef3c7]' };
  }
  if (isStealthedAmbush) {
    return { text: 'Ẩn phục', cls: 'bg-[#166534] text-[#ecfdf5]' };
  }
  if (s.waypoints.length > 0) {
    return { text: 'Hành quân', cls: 'bg-[#1e3a5f] text-[#eff6ff]' };
  }
  return { text: 'Chờ lệnh', cls: 'bg-[#8c6b44]/20 text-[#4a2e16]' };
}

const TrayFragmentCard: React.FC<{
  frag: MapIntelFragment;
  map: L.Map | null;
}> = ({ frag, map }) => {
  const cutout = getMapTileCutout(frag);
  const thumbUrl = cutout?.dataUrl ?? null;
  const clipPath = useMemo(() => buildTornCssClipPath(frag.seed), [frag.seed]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !map) return;
    e.preventDefault();
    e.stopPropagation();

    const container = map.getContainer();
    const toPct = (clientX: number, clientY: number) => {
      const rect = container.getBoundingClientRect();
      const pt = L.point(clientX - rect.left, clientY - rect.top);
      return latLngToPercent(map.containerPointToLatLng(pt));
    };

    const startPct = toPct(e.clientX, e.clientY);
    useGameStore.getState().pullFragmentFromTray(frag.id, startPct);

    const onMove = (me: PointerEvent) => {
      const pct = toPct(me.clientX, me.clientY);
      useGameStore.getState().moveMapFragment(frag.id, pct);
    };

    const onUp = (ue: PointerEvent) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      // Nếu thả ngay trong phạm vi thanh Kho Mảnh bên phải -> trả lại vào kho
      if (ue.clientX > window.innerWidth - 314) {
        useGameStore.getState().returnFragmentToTray(frag.id);
        return;
      }
      const pct = toPct(ue.clientX, ue.clientY);
      useGameStore.getState().dropMapFragment(frag.id, pct);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      onPointerDown={handlePointerDown}
      title="Giữ và kéo thẳng ra bản đồ để ghép"
      className="group relative rounded border border-[#7c5c36]/60 bg-[#f6ecd6] p-1 shadow-xs hover:border-[#b45309] hover:shadow cursor-grab active:cursor-grabbing transition touch-none"
    >
      <div
        className="relative w-full aspect-[3/2] overflow-hidden bg-[#efe2c6] drop-shadow-[0_1px_2px_rgba(38,19,4,0.45)]"
        style={{ clipPath }}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={frag.label}
            draggable={false}
            className="w-full h-full object-cover select-none"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[9px] text-[#7c5c36]">
            ...
          </div>
        )}
      </div>
      <div className="mt-0.5 text-[9.5px] font-bold text-[#3a220f] truncate text-center">
        {frag.label}
      </div>
    </div>
  );
};

export const WarRoomHUD: React.FC<WarRoomHUDProps> = ({ map, activeTool, onChangeTool }) => {
  const [isRosterOpen, setIsRosterOpen] = useState(true);
  const [isIntelOpen, setIsIntelOpen] = useState(true);
  const [splitDrawerForId, setSplitDrawerForId] = useState<string | null>(null);
  const [splitTroops, setSplitTroops] = useState<number>(50);
  const [splitGeneralId, setSplitGeneralId] = useState<string>('');
  const [isReserveDrawerOpen, setIsReserveDrawerOpen] = useState(false);
  const [reserveSpawnTroops, setReserveSpawnTroops] = useState<number>(40);
  const [reserveGeneralId, setReserveGeneralId] = useState<string>('');
  const [pincerDelayDays, setPincerDelayDays] = useState<number>(0);
  const [, setCutoutTick] = useState(0);

  useEffect(() => subscribeCutoutUpdates(() => setCutoutTick((n) => n + 1)), []);

  const timeMode = useGameStore((s) => s.timeMode);
  const previousActiveTimeMode = useGameStore((s) => s.previousActiveTimeMode);
  const isPaused = useGameStore((s) => s.isPaused);
  const togglePause = useGameStore((s) => s.togglePause);
  const food = useGameStore((s) => s.resources.food);
  const generals = useGameStore((s) => s.generals);
  const inkStreams = useGameStore((s) => s.inkStreams);
  const intelClues = useGameStore((s) => s.intelClues);
  const mapFragments = useGameStore((s) => s.mapFragments);
  const sketchStrokes = useGameStore((s) => s.sketchStrokes);
  const activeScoutPings = useGameStore((s) => s.activeScoutPings);
  const warRoomSession = useGameStore((s) => s.warRoomSession);
  const selectedInkStreamId = useGameStore((s) => s.selectedInkStreamId);

  const setChiLinhStance = useGameStore((s) => s.setChiLinhStance);
  const selectInkStream = useGameStore((s) => s.selectInkStream);
  const setInkStreamWaypoints = useGameStore((s) => s.setInkStreamWaypoints);
  const clearInkStreamWaypoints = useGameStore((s) => s.clearInkStreamWaypoints);
  const setInkStreamModes = useGameStore((s) => s.setInkStreamModes);
  const setInkStreamSchedule = useGameStore((s) => s.setInkStreamSchedule);
  const setWaypointWaitAt = useGameStore((s) => s.setWaypointWaitAt);
  const splitPlayerInkStream = useGameStore((s) => s.splitPlayerInkStream);
  const spawnReserveArmyFromBase = useGameStore((s) => s.spawnReserveArmyFromBase);
  const triggerPincerAmbush = useGameStore((s) => s.triggerPincerAmbush);
  const mergePlayerInkStreams = useGameStore((s) => s.mergePlayerInkStreams);
  const dispatchWatchtowerIntelScout = useGameStore((s) => s.dispatchWatchtowerIntelScout);
  const decodeIntelClue = useGameStore((s) => s.decodeIntelClue);
  const undoSketchStroke = useGameStore((s) => s.undoSketchStroke);
  const clearSketchStrokes = useGameStore((s) => s.clearSketchStrokes);
  const spawnNewMingCampaign = useGameStore((s) => s.spawnNewMingCampaign);
  const closeWarRoomSession = useGameStore((s) => s.closeWarRoomSession);
  const applyWarRoomOutcomeAndExit = useGameStore((s) => s.applyWarRoomOutcomeAndExit);

  const setWarRoomOpen = useUIStore((s) => s.setWarRoomOpen);
  const setFlyToTarget = useUIStore((s) => s.setFlyToTarget);

  const playerStreams = useMemo(
    () => inkStreams.filter((s) => s.faction === 'lam_son' && s.troops > 0),
    [inkStreams]
  );

  const totalPlayerTroops = useMemo(
    () => Math.round(playerStreams.reduce((sum, s) => sum + s.troops, 0)),
    [playerStreams]
  );

  const totalPlayerPower = useMemo(
    () => playerStreams.reduce((sum, s) => sum + computeCombatPowerRating(s), 0),
    [playerStreams]
  );

  const estimatedEnemyTroops = useMemo(() => {
    const liveMing = inkStreams
      .filter((s) => s.faction === 'ming' && s.role === 'combat' && s.troops > 0)
      .reduce((sum, s) => sum + s.troops, 0);
    return Math.round(liveMing || warRoomSession?.enemyInitialTroops || 0);
  }, [inkStreams, warRoomSession]);

  const selectedStream = useMemo(
    () => playerStreams.find((s) => s.id === selectedInkStreamId) || playerStreams[0] || null,
    [playerStreams, selectedInkStreamId]
  );

  // Danh sách tướng rảnh chưa cầm đội nào ngoài sa bàn
  const availableGenerals = useMemo(() => {
    const usedIds = new Set(
      playerStreams.map((s) => s.generalId).filter((id): id is string => Boolean(id))
    );
    return generals
      .filter((g) => g.unlocked && !usedIds.has(g.id))
      .sort((a, b) => (b.stats?.martial ?? 0) - (a.stats?.martial ?? 0));
  }, [generals, playerStreams]);

  // Tự động phát hiện cặp 2 đội đang Ẩn Phục đủ gần nhau (<= 3.4%) để đưa vào thế Gọng Kìm 1 nút bấm
  const pincerAmbushPair = useMemo<[InkStream, InkStream] | null>(() => {
    const ambushers = playerStreams.filter((s) => isStreamHiddenAmbush(s) && s.trail.length > 0);
    if (ambushers.length < 2) return null;
    let bestPair: [InkStream, InkStream] | null = null;
    let bestDist = 3.4;
    for (let i = 0; i < ambushers.length; i++) {
      const hA = ambushers[i].trail[ambushers[i].trail.length - 1];
      for (let j = i + 1; j < ambushers.length; j++) {
        const hB = ambushers[j].trail[ambushers[j].trail.length - 1];
        const d = Math.hypot(hA.x - hB.x, hA.y - hB.y);
        if (d <= bestDist) {
          bestDist = d;
          bestPair = [ambushers[i], ambushers[j]];
        }
      }
    }
    return bestPair;
  }, [playerStreams]);

  const baseReserveTroops = Math.floor(warRoomSession?.baseReserveTroops ?? 0);

  const mergePartner = useMemo(() => {
    if (!selectedStream || selectedStream.trail.length === 0) return null;
    const head = selectedStream.trail[selectedStream.trail.length - 1];
    return (
      playerStreams.find((other) => {
        if (other.id === selectedStream.id || other.trail.length === 0) return false;
        const oh = other.trail[other.trail.length - 1];
        return Math.hypot(oh.x - head.x, oh.y - head.y) <= 1.6;
      }) || null
    );
  }, [playerStreams, selectedStream]);

  const trayFragments = useMemo(
    () => mapFragments.filter((f) => !f.placed && f.inTray),
    [mapFragments]
  );

  const placedCount = useMemo(
    () => mapFragments.filter((f) => f.placed).length,
    [mapFragments]
  );

  const isRealRaid = Boolean(warRoomSession && warRoomSession.mode !== 'free_skirmish');

  const handleWatchtowerScan = () => {
    const res = dispatchWatchtowerIntelScout();
    if (!res.success) notify.warning(res.message);
  };

  // Giải mã chỉ lưu mảnh vào Kho Mảnh, KHÔNG giật camera!
  const handleDecodeClue = (clueId: string) => {
    decodeIntelClue(clueId);
  };

  const isPlanningMode =
    activeTool === 'draw_flow' || activeTool === 'sketch_enemy' || activeTool === 'sketch_supply';

  // Chuyển sang Bày Trận tự động tạm ngưng dòng thời gian để người chơi tính toán kế hoạch
  const handleSelectTool = (tool: SketchTool) => {
    if (tool === 'draw_flow' && !useGameStore.getState().isPaused) {
      togglePause();
    }
    onChangeTool(tool);
  };

  // Thực thi kế hoạch: chuyển về Điều Binh và chạy lại thời gian
  const handleExecutePlan = () => {
    onChangeTool('select');
    if (useGameStore.getState().isPaused) {
      togglePause();
    }
  };

  const handleSelectAndFocus = (s: InkStream) => {
    selectInkStream(s.id);
    const head = s.trail[s.trail.length - 1];
    if (head) setFlyToTarget({ x: head.x, y: head.y });
  };

  const handleOpenSplitDrawer = (ps: InkStream) => {
    if (splitDrawerForId === ps.id) {
      setSplitDrawerForId(null);
      return;
    }
    const maxB = Math.max(10, Math.floor(ps.troops) - 10);
    setSplitTroops(Math.max(10, Math.min(maxB, Math.round((ps.troops * 0.4) / 5) * 5 || 10)));
    setSplitGeneralId(availableGenerals[0]?.id ?? '');
    setSplitDrawerForId(ps.id);
  };

  const handleConfirmSplit = (streamId: string) => {
    const chosenGen = splitGeneralId || availableGenerals[0]?.id;
    const res = splitPlayerInkStream(streamId, 0.4, [], {
      branchTroops: splitTroops,
      generalId: chosenGen,
    });
    if (res.success) {
      notify.success(res.message);
      setSplitDrawerForId(null);
    } else {
      notify.warning(res.message);
    }
  };

  const handleOpenReserveDrawer = () => {
    if (isReserveDrawerOpen) {
      setIsReserveDrawerOpen(false);
      return;
    }
    setReserveSpawnTroops(Math.max(20, Math.min(baseReserveTroops, Math.round(baseReserveTroops / 2 / 5) * 5 || 20)));
    setReserveGeneralId(availableGenerals[0]?.id ?? '');
    setIsReserveDrawerOpen(true);
  };

  const handleConfirmSpawnReserve = () => {
    const chosenGen = reserveGeneralId || availableGenerals[0]?.id;
    const res = spawnReserveArmyFromBase(reserveSpawnTroops, chosenGen);
    if (res.success) {
      notify.success(res.message);
      setIsReserveDrawerOpen(false);
    } else {
      notify.warning(res.message);
    }
  };

  const handleSpringPincer = (delay: number) => {
    if (!pincerAmbushPair) return;
    const res = triggerPincerAmbush([pincerAmbushPair[0].id, pincerAmbushPair[1].id], delay);
    if (res.success) notify.success(res.message);
    else notify.warning(res.message);
  };

  const handleMerge = () => {
    if (!selectedStream || !mergePartner) return;
    const res = mergePlayerInkStreams(selectedStream.id, mergePartner.id);
    if (res.success) notify.success(res.message);
    else notify.warning(res.message);
  };

  const handleExitClick = () => {
    if (isRealRaid && warRoomSession?.outcome === 'ongoing') {
      notify.confirm({
        title: 'Rời Sa Bàn?',
        message: 'Hủy trận đánh hiện tại và trở về trước khi giao tranh?',
        confirmText: 'Rời Sa Bàn',
        cancelText: 'Ở lại',
        onConfirm: () => {
          closeWarRoomSession();
          setWarRoomOpen(false);
        },
      });
      return;
    }
    closeWarRoomSession();
    setWarRoomOpen(false);
  };

  const scenarioHeader = useMemo(() => {
    const foodPart = `Lương ${Math.floor(food).toLocaleString()}`;
    if (!warRoomSession || warRoomSession.mode === 'free_skirmish') {
      return {
        icon: Compass,
        title: 'SA BÀN CHIẾN SỰ',
        subtitle: foodPart,
        badge: null as { text: string; tone: string } | null,
      };
    }
    if (warRoomSession.mode === 'raid_intercept') {
      const prep = warRoomSession.prepDaysRemaining;
      const razeBadge =
        warRoomSession.baseRazeState === 'razing'
          ? {
              text: `🔥 Đang tàn phá Lam Sơn (${Math.min(3, Math.max(1, Math.ceil((warRoomSession.baseRazeDays ?? 0) * 12)))}/3 Canh)`,
              tone: 'bg-[#b91c1c] text-[#fef08a] animate-pulse',
            }
          : warRoomSession.baseRazeState === 'razed_withdrawing'
          ? { text: '🏃 Giặc phá xong — đang rút lui', tone: 'bg-[#166534] text-[#ecfdf5]' }
          : prep > 0.05
          ? { text: `⏳ Địch xuất quân sau ${prep.toFixed(1)}N`, tone: 'bg-[#92400e] text-[#fef3c7]' }
          : { text: '⚔️ Địch đã xuất quân', tone: 'bg-[#991b1b] text-[#fef2f2]' };
      return {
        icon: Swords,
        title: `NGHÊNH CHIẾN · ${warRoomSession.sourceName.toUpperCase()}`,
        subtitle: foodPart,
        badge: razeBadge,
      };
    }
    if (warRoomSession.mode === 'raid_defense') {
      const razeBadge =
        warRoomSession.baseRazeState === 'razing'
          ? {
              text: `🔥 Đang tàn phá Lam Sơn (${Math.min(3, Math.max(1, Math.ceil((warRoomSession.baseRazeDays ?? 0) * 12)))}/3 Canh)`,
              tone: 'bg-[#b91c1c] text-[#fef08a] animate-pulse',
            }
          : warRoomSession.baseRazeState === 'razed_withdrawing'
          ? { text: '🏃 Giặc phá xong — đang rút lui', tone: 'bg-[#166534] text-[#ecfdf5]' }
          : null;
      return {
        icon: Shield,
        title: `CỐ THỦ · ${warRoomSession.targetName.toUpperCase()}`,
        subtitle: `${warRoomSession.fortificationSummary} · ${foodPart}`,
        badge: razeBadge,
      };
    }
    const phaseLabel =
      warRoomSession.evacuationPhase === 'retreating'
        ? '⛰ Rút về Chí Linh'
        : warRoomSession.evacuationPhase === 'chi_linh_standoff'
        ? `Địch đóng giữ (${warRoomSession.mingOccupationDays.toFixed(1)}/${warRoomSession.mingOccupationTargetDays}N)`
        : warRoomSession.evacuationPhase === 'ming_pursuing'
        ? '⚠️ Địch truy kích Chí Linh'
        : 'Địch đang rút lui';
    const phaseTone =
      warRoomSession.evacuationPhase === 'ming_pursuing'
        ? 'bg-[#991b1b] text-[#fef2f2]'
        : warRoomSession.evacuationPhase === 'ming_withdrawing'
        ? 'bg-[#166534] text-[#ecfdf5]'
        : 'bg-[#78350f] text-[#fef3c7]';
    return {
      icon: Mountain,
      title: `CHÍ LINH · ${warRoomSession.sourceName.toUpperCase()}`,
      subtitle: `Bản doanh ${Math.max(0, 100 - Math.round(warRoomSession.baseDamagePct))}% · ${foodPart}`,
      badge: { text: phaseLabel, tone: phaseTone },
    };
  }, [warRoomSession, food]);

  const HeaderIcon = scenarioHeader.icon;

  return (
    <div className="pointer-events-none fixed inset-0 z-[1500] flex flex-col justify-between p-2.5 font-serif text-[#261304] select-none">
      {/* === TOP COMMAND BAR: ĐỒNG BỘ HOÀN TOÀN ĐỒNG HỒ VỆT MỰC VỚI TOPBAR 3D === */}
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2.5 min-w-0">
          {/* CỤM ĐỒNG HỒ VỆT MỰC Y HỆT TOPBAR BẢN DOANH 3D */}
          <div
            className={`relative flex items-center shrink-0 ${
              timeMode === 'hour' || (timeMode === 'pause' && previousActiveTimeMode === 'hour')
                ? 'w-[288px] 2xl:w-[336px]'
                : 'w-[222px] 2xl:w-[260px]'
            } h-[40px] px-1 select-none transition-all duration-300`}
          >
            <div className="absolute -left-6 -right-3 -inset-y-1.5 pointer-events-none z-0 overflow-hidden">
              <img
                src={
                  isPaused || timeMode === 'pause'
                    ? '/ink_stroke_blue.png'
                    : '/ink_stroke_red.png'
                }
                alt="Vệt mực thời gian"
                className="w-full h-full object-fill pointer-events-none"
              />
            </div>

            <div className="relative z-10 w-[86px] shrink-0 flex items-center justify-start">
              <button
                type="button"
                data-plain-btn=""
                onClick={() => togglePause()}
                className="relative w-[84px] h-[26px] flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer text-center"
                title="Space: Chạy / Ngưng"
              >
                <img
                  src="/ink_stroke_1.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]"
                />
                <span className="relative z-10 font-serif font-black text-xs text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  {isPaused || timeMode === 'pause' ? 'Ngưng' : 'Canh Giờ'}
                </span>
              </button>
            </div>

            <div className="w-px h-5 bg-white/25 shrink-0 self-center mx-1 z-10" />
            <TimeSpeedControls />
          </div>

          {/* Tiêu đề chiến sự & đếm ngược xuất quân */}
          <div className="flex items-center gap-2 rounded-lg border-2 border-[#7c5c36] bg-[#f6ecd6]/95 px-2.5 py-1 shadow-xl min-w-0">
            <HeaderIcon size={16} className="shrink-0 text-[#8b1d1d]" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11.5px] font-black tracking-wide text-[#261304] truncate">
                  {scenarioHeader.title}
                </span>
                {scenarioHeader.badge && (
                  <span
                    className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${scenarioHeader.badge.tone}`}
                  >
                    {scenarioHeader.badge.text}
                  </span>
                )}
              </div>
              <div className="text-[10px] font-semibold text-[#5c3e23] truncate">
                {scenarioHeader.subtitle}
              </div>
            </div>
          </div>
        </div>

        {/* Center Force Balance */}
        <div className="pointer-events-auto hidden 2xl:flex items-center gap-3 rounded-lg border border-[#7c5c36] bg-[#f6ecd6]/95 px-3.5 py-1.5 shadow-lg text-xs shrink-0">
          <div className="flex items-center gap-1.5 text-[#141b2d]">
            <Users size={14} className="text-[#1e3a5f]" />
            <span>
              <strong>{playerStreams.length}</strong> đoàn ·{' '}
              <strong>{totalPlayerTroops.toLocaleString()}</strong> binh
            </span>
          </div>
          <div className="h-4 w-px bg-[#8c6b44]/40" />
          <div className="flex items-center gap-1 text-[#92400e]">
            <Zap size={13} />
            <span>
              Chiến lực: <strong>{totalPlayerPower.toLocaleString()}</strong>
            </span>
          </div>
          <div className="h-4 w-px bg-[#8c6b44]/40" />
          <div className="flex items-center gap-1 text-[#8b1d1d]">
            <Swords size={13} />
            <span>
              Địch: <strong>~{estimatedEnemyTroops.toLocaleString()}</strong>
            </span>
          </div>
        </div>

        {/* Right Actions: Đợt mới + Thoát */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          {!isRealRaid && (
            <button
              type="button"
              data-plain-btn=""
              onClick={spawnNewMingCampaign}
              className="flex items-center gap-1 rounded-lg border border-[#7c2d12] bg-[#f6ecd6]/95 px-2.5 py-1.5 text-xs font-bold text-[#7c2d12] shadow hover:bg-[#ebd9b3] cursor-pointer whitespace-nowrap"
            >
              <RefreshCw size={13} />
              <span className="hidden sm:inline">Đợt Mới</span>
            </button>
          )}

          <button
            type="button"
            data-plain-btn=""
            onClick={handleExitClick}
            className="flex items-center gap-1 rounded-lg border border-[#7f1d1d] bg-[#8b1d1d] px-2.5 py-1.5 text-xs font-bold text-[#fcf4e4] shadow hover:bg-[#991b1b] cursor-pointer whitespace-nowrap"
          >
            <LogOut size={13} />
            <span>Thoát</span>
          </button>
        </div>
      </div>

      {/* Bày Trận Planning Mode Banner */}
      {isPlanningMode && (
        <div className="pointer-events-auto mx-auto mt-1.5 flex items-center gap-2.5 rounded-full border-2 border-[#b45309] bg-[#fff9eb]/95 px-4 py-1 text-xs font-black text-[#78350f] shadow-lg">
          <PenTool size={13} className="text-[#b45309]" />
          <span>BÀY TRẬN</span>
          <span className="text-[10.5px] font-semibold text-[#5c3e23]">
            Vẽ lộ trình · Bấm điểm trên đường để hẹn dừng
          </span>
          <button
            type="button"
            data-plain-btn=""
            onClick={handleExecutePlan}
            className="ml-1 flex items-center gap-1 rounded-full bg-[#15803d] px-3 py-0.5 text-[11px] font-black text-white hover:bg-[#166534] cursor-pointer shadow-xs"
          >
            <Play size={11} />
            <span>Thực Thi</span>
          </button>
        </div>
      )}

      {/* Scout Ping Banner */}
      {activeTool === 'scout_ping' && (
        <div className="pointer-events-auto mx-auto mt-1.5 flex items-center gap-2 rounded-full border-2 border-[#b45309] bg-[#fef3c7]/95 px-4 py-1 text-xs font-black text-[#78350f] shadow-lg">
          <Crosshair size={14} className="animate-spin" />
          <span>Chọn vị trí phóng Thám Mã (-12 Lương)</span>
          <button
            type="button"
            data-plain-btn=""
            onClick={() => handleSelectTool('select')}
            className="ml-1 rounded bg-[#78350f] px-2 py-0.5 text-[10px] text-[#fef3c7] cursor-pointer"
          >
            Hủy
          </button>
        </div>
      )}

      {/* === MIDDLE: LEFT FORCE ROSTER + RIGHT KHO MẢNH & INTEL === */}
      <div className="flex flex-1 items-start justify-between gap-2.5 py-2.5 overflow-hidden">
        {/* LEFT PANEL: FORCE ROSTER */}
        <div className="pointer-events-auto flex items-start max-h-full">
          {isRosterOpen && (
            <div className="flex max-h-[76vh] w-[278px] flex-col rounded-lg border-2 border-[#7c5c36] bg-[#f6ecd6]/95 shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#8c6b44]/35 bg-[#ead9b5]/80 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <Users size={14} className="text-[#141b2d]" />
                  <span className="text-xs font-black uppercase tracking-wide text-[#261304]">
                    Đoàn Quân Ta ({playerStreams.length})
                  </span>
                </div>
                <span className="text-[11px] font-black text-[#92400e]">
                  ⚡ {totalPlayerPower.toLocaleString()}
                </span>
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto p-2">
                {/* 1-NÚT GỌNG KÌM PHỤC KÍCH KHI CÓ 2 ĐỘI ĐANG ẨN PHỤC SÁT NHAU */}
                {pincerAmbushPair && (
                  <div className="rounded-md border-2 border-[#b45309] bg-gradient-to-b from-[#fef3c7] to-[#fde68a]/85 p-2 shadow-md space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-black text-[#7c2d12] flex items-center gap-1">
                        <Swords size={12} className="text-[#991b1b]" />
                        THẾ GỌNG KÌM (2 ĐỘI)
                      </span>
                      <span className="rounded bg-[#166534] px-1.5 py-0.5 text-[9px] font-bold text-white">
                        Sẵn sàng
                      </span>
                    </div>
                    <div className="text-[10px] font-bold text-[#451a03] truncate">
                      {pincerAmbushPair[0].generalName || pincerAmbushPair[0].name} +{' '}
                      {pincerAmbushPair[1].generalName || pincerAmbushPair[1].name}
                    </div>
                    <HorizontalSpinDial
                      label="Hẹn giờ xông lên"
                      value={pincerDelayDays}
                      min={0}
                      max={2}
                      step={0.25}
                      onChange={setPincerDelayDays}
                      formatValue={formatDelayDays}
                    />
                    <button
                      type="button"
                      data-plain-btn=""
                      onClick={() => handleSpringPincer(pincerDelayDays)}
                      className="w-full flex items-center justify-center gap-1 rounded bg-[#991b1b] py-1.5 text-[11px] font-black text-[#fef08a] hover:bg-[#7f1d1d] shadow cursor-pointer"
                    >
                      <Flame size={12} />
                      <span>
                        {pincerDelayDays <= 0.01
                          ? 'XÔNG LÊN GỌNG KÌM!'
                          : `HẸN XÔNG LÊN (${formatDelayDays(pincerDelayDays)})`}
                      </span>
                    </button>
                  </div>
                )}

                {/* BẢN DOANH DỰ BỊ — TẠO THÊM ĐỘI QUÂN NGAY TRONG SA BÀN */}
                {baseReserveTroops >= 20 && warRoomSession?.baseRazeState !== 'razing' && (
                  <div className="rounded-md border border-[#7c5c36]/60 bg-[#efe2c6]/85 p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[10.5px] font-black text-[#3a220f]">
                        Dự bị Lam Sơn: {baseReserveTroops} binh
                      </span>
                      <button
                        type="button"
                        data-plain-btn=""
                        disabled={availableGenerals.length === 0}
                        onClick={handleOpenReserveDrawer}
                        className="flex items-center gap-1 rounded bg-[#141b2d] px-2 py-0.5 text-[10px] font-bold text-[#fcf4e4] hover:bg-[#1e293b] disabled:opacity-40 cursor-pointer"
                      >
                        <UserPlus size={10} />
                        <span>{isReserveDrawerOpen ? 'Đóng' : 'Tạo đội'}</span>
                      </button>
                    </div>
                    {isReserveDrawerOpen && (
                      <div className="space-y-1.5 border-t border-[#8c6b44]/30 pt-1.5">
                        <HorizontalSpinDial
                          label="Số binh xuất trận"
                          value={reserveSpawnTroops}
                          min={20}
                          max={baseReserveTroops}
                          step={5}
                          onChange={setReserveSpawnTroops}
                          formatValue={(v) => `${v} binh`}
                        />
                        <div className="flex items-center gap-1">
                          <span className="text-[9.5px] font-bold text-[#5c3e23] shrink-0">Tướng:</span>
                          <select
                            value={reserveGeneralId || availableGenerals[0]?.id || ''}
                            onChange={(e) => setReserveGeneralId(e.target.value)}
                            className="flex-1 rounded border border-[#8c6b44]/55 bg-[#fcf4e4] px-1.5 py-0.5 text-[10px] font-bold text-[#261304]"
                          >
                            {availableGenerals.map((g) => (
                              <option key={g.id} value={g.id}>
                                {g.name} (Võ {g.stats?.martial ?? 70})
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          data-plain-btn=""
                          onClick={handleConfirmSpawnReserve}
                          className="w-full rounded bg-[#15803d] py-1 text-[10.5px] font-black text-white hover:bg-[#166534] cursor-pointer"
                        >
                          Xuất Binh Từ Lam Sơn
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {playerStreams.map((ps) => {
                  const metrics = computeStreamVisualMetrics(ps);
                  const power = computeCombatPowerRating(ps);
                  const status = getStreamStatusTag(ps, metrics.isStealthedAmbush);
                  const isSel = selectedStream?.id === ps.id;
                  const lastWpIdx = ps.waypoints.length - 1;
                  const lastWpWait = lastWpIdx >= 0 ? ps.waypoints[lastWpIdx].waitDays ?? 0 : 0;
                  const isSplitOpen = splitDrawerForId === ps.id;

                  return (
                    <div
                      key={ps.id}
                      onClick={() => handleSelectAndFocus(ps)}
                      className={`rounded-md border p-2 transition cursor-pointer ${
                        isSel
                          ? 'border-[#b45309] bg-[#fff9eb] shadow-md ring-1 ring-[#d97706]/60'
                          : 'border-[#8c6b44]/35 bg-[#fcf4e4]/75 hover:bg-[#fff9eb]/90'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className="text-xs font-black text-[#141b2d] truncate">
                          {ps.name}
                        </span>
                        <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${status.cls}`}>
                          {status.text}
                        </span>
                      </div>

                      {/* Tướng cầm đội (Lê Lợi có vương miện vàng) */}
                      <div className="flex items-center justify-between gap-1 mb-1 text-[10px]">
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            ps.isLeLoi ? 'text-[#92400e]' : 'text-[#5c3e23]'
                          }`}
                        >
                          {ps.isLeLoi ? (
                            <Crown size={11} className="text-[#d97706]" />
                          ) : (
                            <Shield size={10} className="text-[#6b4423]" />
                          )}
                          <span>{ps.generalName || 'Tướng Lam Sơn'}</span>
                          {ps.isLeLoi && (
                            <span className="rounded bg-[#fef3c7] border border-[#d97706]/60 px-1 text-[8.5px] font-black text-[#92400e]">
                              Chúa công
                            </span>
                          )}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] font-bold text-[#4a2e16] mb-1.5">
                        <span>
                          Quân: <strong className="text-[#141b2d]">{Math.ceil(ps.troops).toLocaleString()}</strong>
                        </span>
                        <span className="text-[#92400e]">
                          Chiến lực: <strong>{power.toLocaleString()}</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-1.5 text-[9.5px] text-[#5c3e23]">
                        <div>
                          <div className="flex justify-between">
                            <span>Sĩ khí</span>
                            <span className="font-mono font-bold">{Math.round(ps.morale)}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#8c6b44]/20 overflow-hidden">
                            <div
                              className="h-full bg-[#b91c1c]"
                              style={{ width: `${Math.min(100, Math.round(ps.morale))}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between">
                            <span>Thể lực</span>
                            <span className="font-mono font-bold">{Math.round(ps.stamina)}%</span>
                          </div>
                          <div className="h-1.5 rounded-full bg-[#8c6b44]/20 overflow-hidden">
                            <div
                              className="h-full bg-[#15803d]"
                              style={{ width: `${Math.min(100, Math.round(ps.stamina))}%` }}
                            />
                          </div>
                        </div>
                      </div>

                      {isSel && (
                        <div
                          className="mt-2 border-t border-[#8c6b44]/25 pt-2 space-y-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {/* Hình thái */}
                          <div className="flex items-center gap-1">
                            {FORM_OPTIONS.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                data-plain-btn=""
                                onClick={() => setInkStreamModes(ps.id, { formMode: opt.value })}
                                className={`flex-1 rounded py-0.5 text-[10px] font-bold cursor-pointer border ${
                                  ps.formMode === opt.value
                                    ? 'bg-[#141b2d] text-[#fcf4e4] border-[#141b2d]'
                                    : 'bg-[#f4e8cf] text-[#261304] border-[#8c6b44]/35 hover:bg-[#ebd9b3]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          {/* Tốc độ (thêm chế độ Rút lui nhanh hơn Cấp tốc để dụ địch / thoát thân) */}
                          <div className="grid grid-cols-5 gap-0.5">
                            {SPEED_OPTIONS.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                data-plain-btn=""
                                onClick={() => setInkStreamModes(ps.id, { speedMode: opt.value })}
                                className={`rounded py-0.5 text-[9px] font-bold cursor-pointer border text-center ${
                                  ps.speedMode === opt.value
                                    ? opt.value === 'retreat'
                                      ? 'bg-[#0f766e] text-white border-[#0f766e]'
                                      : opt.value === 'ambush'
                                      ? 'bg-[#166534] text-white border-[#14532d]'
                                      : 'bg-[#8b1d1d] text-[#fcf4e4] border-[#8b1d1d]'
                                    : 'bg-[#f4e8cf] text-[#261304] border-[#8c6b44]/35 hover:bg-[#ebd9b3]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>

                          {/* Khối Bày Trận: Vòng Spin Ngang chọn thời gian xuất phát & thời gian dừng */}
                          <div
                            className={`rounded p-1.5 space-y-1.5 transition ${
                              isPlanningMode
                                ? 'bg-[#fef3c7]/80 border border-[#d97706]/60'
                                : 'bg-[#f4e8cf]/50'
                            }`}
                          >
                            <HorizontalSpinDial
                              label="Hẹn giờ xuất phát"
                              value={ps.playerDepartDelayDays ?? 0}
                              min={0}
                              max={3}
                              step={0.25}
                              onChange={(val) =>
                                setInkStreamSchedule(ps.id, { playerDepartDelayDays: val })
                              }
                              formatValue={formatDelayDays}
                            />

                            {lastWpIdx >= 0 && (
                              <HorizontalSpinDial
                                label="Dừng chờ điểm cuối"
                                value={lastWpWait}
                                min={0}
                                max={3}
                                step={0.25}
                                onChange={(val) => setWaypointWaitAt(ps.id, lastWpIdx, val)}
                                formatValue={formatDelayDays}
                              />
                            )}

                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              <button
                                type="button"
                                data-plain-btn=""
                                onClick={() =>
                                  setInkStreamSchedule(ps.id, { ambushOnArrive: !ps.ambushOnArrive })
                                }
                                className={`flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-bold cursor-pointer border ${
                                  ps.ambushOnArrive
                                    ? 'bg-[#166534] text-white border-[#14532d]'
                                    : 'bg-[#f4e8cf] text-[#166534] border-[#166534]/40 hover:bg-[#ecfdf5]'
                                }`}
                              >
                                <Trees size={11} />
                                <span>Tới nơi ẩn phục</span>
                              </button>
                            </div>
                          </div>

                          {/* Hành động nhanh & Tách quân bằng Spin Dial + chọn Tướng */}
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              data-plain-btn=""
                              disabled={ps.troops < 30 || availableGenerals.length === 0}
                              onClick={() => handleOpenSplitDrawer(ps)}
                              title={
                                availableGenerals.length === 0
                                  ? 'Hết tướng rảnh để cầm đội tách lẻ'
                                  : 'Chọn số quân và tướng để tách đội'
                              }
                              className="flex items-center gap-1 rounded bg-[#0f766e] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#0d9488] disabled:opacity-40 cursor-pointer"
                            >
                              <GitBranch size={11} />
                              <span>{isSplitOpen ? 'Đóng tách' : 'Tách quân'}</span>
                            </button>

                            {mergePartner && (
                              <button
                                type="button"
                                data-plain-btn=""
                                onClick={handleMerge}
                                className="flex items-center gap-1 rounded bg-[#1d4ed8] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#1e40af] cursor-pointer"
                              >
                                <GitMerge size={11} />
                                <span>Hợp lưu</span>
                              </button>
                            )}

                            {ps.waypoints.length > 0 && (
                              <button
                                type="button"
                                data-plain-btn=""
                                onClick={() => clearInkStreamWaypoints(ps.id)}
                                className="rounded border border-[#991b1b]/45 bg-[#fee2e2] px-2 py-0.5 text-[10px] font-bold text-[#991b1b] hover:bg-[#fecaca] cursor-pointer"
                              >
                                Xóa đường
                              </button>
                            )}

                            {warRoomSession?.mode === 'raid_defense' && !ps.isGarrisonedAtBase && (
                              <button
                                type="button"
                                data-plain-btn=""
                                onClick={() =>
                                  setInkStreamWaypoints(ps.id, [{ ...warRoomSession.lamSonPos }])
                                }
                                className="rounded bg-[#92400e] px-2 py-0.5 text-[10px] font-bold text-[#fef3c7] cursor-pointer"
                              >
                                Về cố thủ
                              </button>
                            )}

                            {warRoomSession?.mode === 'raid_evacuate' && (
                              <button
                                type="button"
                                data-plain-btn=""
                                onClick={() =>
                                  setInkStreamWaypoints(ps.id, [{ ...warRoomSession.chiLinhPos }])
                                }
                                className="rounded bg-[#166534] px-2 py-0.5 text-[10px] font-bold text-[#ecfdf5] cursor-pointer"
                              >
                                Lên Chí Linh
                              </button>
                            )}
                          </div>

                          {/* Ngăn Tách Quân tùy chỉnh bằng Vòng Spin Ngang + Chọn Tướng */}
                          {isSplitOpen && (
                            <div className="rounded border border-[#0f766e]/60 bg-[#ecfdf5]/90 p-2 space-y-1.5">
                              <HorizontalSpinDial
                                label="Quân tách ra"
                                value={splitTroops}
                                min={10}
                                max={Math.max(10, Math.floor(ps.troops) - 10)}
                                step={5}
                                onChange={setSplitTroops}
                                formatValue={(v) => `${v} / ${Math.floor(ps.troops)}`}
                              />
                              <div className="flex items-center gap-1">
                                <span className="text-[9.5px] font-bold text-[#115e59] shrink-0">
                                  Tướng:
                                </span>
                                <select
                                  value={splitGeneralId || availableGenerals[0]?.id || ''}
                                  onChange={(e) => setSplitGeneralId(e.target.value)}
                                  className="flex-1 rounded border border-[#0f766e]/45 bg-white px-1.5 py-0.5 text-[10px] font-bold text-[#134e4a]"
                                >
                                  {availableGenerals.map((g) => (
                                    <option key={g.id} value={g.id}>
                                      {g.name} (Võ {g.stats?.martial ?? 70})
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  data-plain-btn=""
                                  onClick={() => handleConfirmSplit(ps.id)}
                                  className="flex-1 rounded bg-[#0f766e] py-1 text-[10px] font-black text-white hover:bg-[#115e59] cursor-pointer"
                                >
                                  Xác nhận tách
                                </button>
                                <button
                                  type="button"
                                  data-plain-btn=""
                                  onClick={() => setSplitDrawerForId(null)}
                                  className="rounded border border-[#8c6b44]/40 bg-[#fcf4e4] px-2 py-1 text-[10px] font-bold text-[#3a220f] cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Compact Tools: Điều Binh / Bày Trận / Tách Vẽ */}
              <div className="border-t border-[#8c6b44]/35 bg-[#ead9b5]/65 p-2 space-y-1.5">
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => handleSelectTool('select')}
                    className={`flex flex-col items-center justify-center rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      activeTool === 'select'
                        ? 'bg-[#141b2d] text-[#fcf4e4] border-[#141b2d]'
                        : 'bg-[#fcf4e4] text-[#261304] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                  >
                    <Hand size={13} />
                    <span>Điều Binh</span>
                  </button>
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => handleSelectTool('draw_flow')}
                    className={`flex flex-col items-center justify-center rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      isPlanningMode
                        ? 'bg-[#b45309] text-[#fefce8] border-[#92400e]'
                        : 'bg-[#fcf4e4] text-[#78350f] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                  >
                    <PenTool size={13} />
                    <span>Bày Trận</span>
                  </button>
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => handleSelectTool('split_flow')}
                    className={`flex flex-col items-center justify-center rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      activeTool === 'split_flow'
                        ? 'bg-[#0f766e] text-[#fcf4e4] border-[#0f766e]'
                        : 'bg-[#fcf4e4] text-[#0f766e] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                  >
                    <GitBranch size={13} />
                    <span>Tách Vẽ</span>
                  </button>
                </div>

                {/* Công cụ phác thảo bản đồ hiển thị gọn trong chế độ Bày Trận */}
                {isPlanningMode && (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-plain-btn=""
                        onClick={() =>
                          handleSelectTool(
                            activeTool === 'sketch_enemy' ? 'draw_flow' : 'sketch_enemy'
                          )
                        }
                        className={`flex flex-1 items-center justify-center gap-1 rounded py-1 text-[10px] font-bold cursor-pointer border ${
                          activeTool === 'sketch_enemy'
                            ? 'bg-[#7f1d1d] text-[#fcf4e4] border-[#7f1d1d]'
                            : 'bg-[#fcf4e4] text-[#7f1d1d] border-[#8c6b44]/35 hover:bg-white'
                        }`}
                      >
                        <PenTool size={11} />
                        <span>Bút Địch</span>
                      </button>
                      <button
                        type="button"
                        data-plain-btn=""
                        onClick={() =>
                          handleSelectTool(
                            activeTool === 'sketch_supply' ? 'draw_flow' : 'sketch_supply'
                          )
                        }
                        className={`flex flex-1 items-center justify-center gap-1 rounded py-1 text-[10px] font-bold cursor-pointer border ${
                          activeTool === 'sketch_supply'
                            ? 'bg-[#ca8a04] text-[#fefce8] border-[#ca8a04]'
                            : 'bg-[#fcf4e4] text-[#a16207] border-[#8c6b44]/35 hover:bg-white'
                        }`}
                      >
                        <Package size={11} />
                        <span>Bút Lương</span>
                      </button>
                      <button
                        type="button"
                        data-plain-btn=""
                        disabled={sketchStrokes.length === 0}
                        onClick={undoSketchStroke}
                        className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4] p-1 text-[#261304] hover:bg-white disabled:opacity-35 cursor-pointer"
                      >
                        <Undo2 size={12} />
                      </button>
                      <button
                        type="button"
                        data-plain-btn=""
                        disabled={sketchStrokes.length === 0}
                        onClick={clearSketchStrokes}
                        className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4] p-1 text-[#7f1d1d] hover:bg-white disabled:opacity-35 cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                    <button
                      type="button"
                      data-plain-btn=""
                      onClick={handleExecutePlan}
                      className="w-full flex items-center justify-center gap-1.5 rounded bg-[#15803d] py-1.5 text-[11px] font-black text-white hover:bg-[#166534] cursor-pointer shadow-xs"
                    >
                      <Play size={12} />
                      <span>Thực Thi Kế Hoạch</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            data-plain-btn=""
            onClick={() => setIsRosterOpen((v) => !v)}
            className="mt-2 rounded-r-lg border border-l-0 border-[#7c5c36] bg-[#f6ecd6]/95 p-1.5 shadow cursor-pointer text-[#261304]"
          >
            {isRosterOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>

        {/* RIGHT PANEL: CHÍ LINH + KHO MẢNH BẢN ĐỒ + TÌNH BÁO */}
        <div className="pointer-events-auto flex items-start max-h-full">
          <button
            type="button"
            data-plain-btn=""
            onClick={() => setIsIntelOpen((v) => !v)}
            className="mt-2 rounded-l-lg border border-r-0 border-[#7c5c36] bg-[#f6ecd6]/95 p-1.5 shadow cursor-pointer text-[#261304]"
          >
            {isIntelOpen ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          {isIntelOpen && (
            <div className="flex max-h-[76vh] w-[304px] flex-col rounded-lg border-2 border-[#7c5c36] bg-[#f6ecd6]/95 shadow-2xl overflow-hidden">
              {/* Chí Linh Stance Panel */}
              {warRoomSession?.mode === 'raid_evacuate' && (
                <div className="border-b-2 border-[#8c6b44]/40 bg-[#efe0be] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-[#14532d] flex items-center gap-1">
                      <Mountain size={14} />
                      NÚI CHÍ LINH
                    </span>
                    <span className="text-[10px] font-bold text-[#8b1d1d]">
                      Cảnh giác: {Math.round(warRoomSession.harassAlertLevel)}%
                    </span>
                  </div>

                  <div className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4]/85 px-2 py-1.5 text-[10.5px] space-y-0.5">
                    <div className="flex justify-between">
                      <span>Địch đóng giữ:</span>
                      <strong className="text-[#8b1d1d]">
                        {warRoomSession.mingOccupationDays.toFixed(1)}/{warRoomSession.mingOccupationTargetDays}N
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Bản doanh:</span>
                      <strong className="text-[#92400e]">
                        {Math.max(0, 100 - Math.round(warRoomSession.baseDamagePct))}%
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Địch:</span>
                      <strong className="text-[#261304]">
                        {warRoomSession.mingOccupierIntent === 'marching'
                          ? 'Tiến vào Lam Sơn'
                          : warRoomSession.mingOccupierIntent === 'searching'
                          ? 'Lục soát'
                          : warRoomSession.mingOccupierIntent === 'low_supply_retreat'
                          ? 'Đang rút lui'
                          : 'Truy kích Chí Linh'}
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'conceal', label: 'Ẩn mình' },
                        { id: 'harass', label: 'Quấy rối' },
                        { id: 'counterattack', label: 'Phản công' },
                      ] as Array<{ id: ChiLinhStance; label: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        data-plain-btn=""
                        onClick={() => setChiLinhStance(st.id)}
                        className={`rounded py-1.5 text-[10.5px] font-black cursor-pointer transition border ${
                          warRoomSession.chiLinhStance === st.id
                            ? st.id === 'conceal'
                              ? 'bg-[#166534] text-white border-[#14532d]'
                              : st.id === 'harass'
                              ? 'bg-[#b45309] text-white border-[#78350f]'
                              : 'bg-[#991b1b] text-white border-[#7f1d1d]'
                            : 'bg-[#fcf4e4] text-[#3a220f] border-[#8c6b44]/40 hover:bg-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Recon Controls */}
              <div className="p-2 border-b border-[#8c6b44]/30 bg-[#ead9b5]/70 space-y-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() =>
                      handleSelectTool(activeTool === 'scout_ping' ? 'select' : 'scout_ping')
                    }
                    className={`flex items-center justify-center gap-1 rounded border px-2 py-1.5 text-[11px] font-black cursor-pointer ${
                      activeTool === 'scout_ping'
                        ? 'border-[#b45309] bg-[#d97706] text-white'
                        : 'border-[#7c2d12] bg-[#8b1d1d] text-[#fcf4e4] hover:bg-[#991b1b]'
                    }`}
                  >
                    <Crosshair size={13} />
                    <span>Thám Mã (-12)</span>
                  </button>

                  <button
                    type="button"
                    data-plain-btn=""
                    disabled={Boolean(
                      warRoomSession && warRoomSession.watchtowerScanCooldown > 0.05
                    )}
                    onClick={handleWatchtowerScan}
                    className="flex items-center justify-center gap-1 rounded border border-[#8c6b44] bg-[#fcf4e4] px-2 py-1.5 text-[11px] font-bold text-[#3a220f] hover:bg-white disabled:opacity-45 cursor-pointer"
                  >
                    <Radar size={13} className="text-[#92400e]" />
                    <span>
                      {warRoomSession && warRoomSession.watchtowerScanCooldown > 0.05
                        ? `Hồi ${warRoomSession.watchtowerScanCooldown.toFixed(1)}N`
                        : 'Vọng Gác (-15)'}
                    </span>
                  </button>
                </div>

                {activeScoutPings.some((p) => !p.completed) && (
                  <div className="flex items-center gap-1 text-[10px] font-bold text-[#92400e]">
                    <Clock size={11} className="animate-pulse" />
                    <span>
                      {activeScoutPings.filter((p) => !p.completed).length} thám mã đang di chuyển
                    </span>
                  </div>
                )}
              </div>

              {/* KHO MẢNH BẢN ĐỒ (Fragment Tray — kéo thả ra sa bàn, không khóa camera) */}
              <div className="border-b border-[#8c6b44]/30 bg-[#efe2c6]/60 p-2">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[11px] font-black uppercase tracking-wide text-[#261304] flex items-center gap-1">
                    <MapPin size={12} className="text-[#8b1d1d]" />
                    Kho Mảnh ({trayFragments.length})
                  </span>
                  <span className="text-[10px] font-bold text-[#166534]">
                    Đã ghép: {placedCount}
                  </span>
                </div>
                {trayFragments.length === 0 ? (
                  <div className="text-[10px] italic text-[#6b4423] py-1 text-center">
                    Trống
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 max-h-[120px] overflow-y-auto pr-0.5">
                    {trayFragments.map((frag) => (
                      <TrayFragmentCard
                        key={frag.id}
                        frag={frag}
                        map={map}
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Mật báo ngắn gọn */}
              <div className="flex-1 space-y-1.5 overflow-y-auto p-2">
                {intelClues.map((clue) => {
                  const frag = clue.fragmentId
                    ? mapFragments.find((f) => f.id === clue.fragmentId)
                    : undefined;
                  const isPlaced = Boolean(frag?.placed);
                  return (
                    <div
                      key={clue.id}
                      className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4]/85 p-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <span className="font-bold text-[#8b1d1d] leading-snug text-[11px]">
                          {clue.title}
                        </span>
                        <span className="shrink-0 text-[9.5px] font-semibold text-[#6b4423]">
                          {clue.createdDayLabel}
                        </span>
                      </div>
                      <p className="text-[10.5px] leading-snug text-[#3a220f] mb-1.5">
                        {clue.body}
                      </p>
                      {!clue.decoded ? (
                        <button
                          type="button"
                          data-plain-btn=""
                          onClick={() => handleDecodeClue(clue.id)}
                          className="w-full rounded bg-[#141b2d] px-2 py-1 text-[10px] font-bold text-[#fcf4e4] hover:bg-[#1e293b] cursor-pointer"
                        >
                          Lưu vào Kho Mảnh
                        </button>
                      ) : (
                        <div
                          className={`text-center text-[10px] font-bold rounded py-0.5 ${
                            isPlaced
                              ? 'bg-[#15803d]/15 text-[#14532d]'
                              : 'bg-[#d97706]/15 text-[#92400e]'
                          }`}
                        >
                          {isPlaced ? '✓ Đã ghép' : frag?.inTray ? 'Trong Kho Mảnh' : 'Đang trên sa bàn'}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* === VICTORY / EVACUATED MODAL (Thất bại đã chuyển thẳng vào EndgameModal!) === */}
      {warRoomSession &&
        (warRoomSession.outcome === 'victory' ||
          warRoomSession.outcome === 'evacuated_survived') && (
          <div className="pointer-events-auto fixed inset-0 z-[1800] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
            <div className="relative w-full max-w-md text-[#261304] filter drop-shadow-[0_22px_45px_rgba(0,0,0,0.85)]">
              <img
                src="/parchment_torn_panel.png"
                alt="Tổng kết"
                className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
                draggable={false}
              />
              <div className="relative z-10 p-7 text-center space-y-3">
                <div className="flex justify-center">
                  <CheckCircle2 size={38} className="text-[#15803d]" />
                </div>
                <h2 className="text-xl font-black text-[#14532d]">
                  {warRoomSession.outcomeTitle}
                </h2>
                <p className="text-xs leading-relaxed text-[#3a220f]">
                  {warRoomSession.outcomeSummary}
                </p>
                <div className="grid grid-cols-3 gap-2 rounded border border-[#8c6b44]/35 bg-[#fcf4e4]/80 p-2 text-xs">
                  <div>
                    <div className="text-[10px] text-[#6b4423]">Còn lại</div>
                    <div className="font-black text-[#141b2d]">
                      {totalPlayerTroops.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6b4423]">Quân địch</div>
                    <div className="font-black text-[#8b1d1d]">
                      {warRoomSession.enemyInitialTroops.toLocaleString()}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#6b4423]">Bản doanh</div>
                    <div className="font-black text-[#92400e]">
                      {Math.max(0, 100 - Math.round(warRoomSession.baseDamagePct))}%
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={applyWarRoomOutcomeAndExit}
                  className="relative group w-full py-2.5 text-sm font-black cursor-pointer transition-transform hover:scale-[1.02] active:scale-95"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                  />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    Trở về Lam Sơn
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}
    </div>
  );
};
