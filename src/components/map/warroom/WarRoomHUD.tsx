import React, { useMemo, useState } from 'react';
import {
  Play,
  Pause,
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
  AlertTriangle,
} from 'lucide-react';
import { useGameStore } from '../../../store/gameStore';
import { useUIStore } from '../../../store/uiStore';
import { notify } from '../../../store/dialogStore';
import {
  computeCombatPowerRating,
  computeStreamVisualMetrics,
} from '../../../utils/inkFlowEngine';
import type {
  ChiLinhStance,
  InkFormMode,
  InkSpeedMode,
  InkStream,
  SketchTool,
} from '../../../types/inkWar';

interface WarRoomHUDProps {
  activeTool: SketchTool;
  onChangeTool: (tool: SketchTool) => void;
}

const FORM_OPTIONS: Array<{ value: InkFormMode; label: string; hint: string }> = [
  { value: 'narrow', label: 'Co hẹp', hint: 'Đậm đặc · xuyên phá mạnh & dễ ẩn nấp' },
  { value: 'balanced', label: 'Cân bằng', hint: 'Đội hình chuẩn linh hoạt' },
  { value: 'wide', label: 'Trải rộng', hint: 'Tăng tầm nhìn & nghi binh' },
];

const SPEED_OPTIONS: Array<{ value: InkSpeedMode; label: string }> = [
  { value: 'fast', label: 'Cấp tốc' },
  { value: 'normal', label: 'Thường' },
  { value: 'slow', label: 'Chậm' },
  { value: 'ambush', label: 'Ẩn phục' },
];

function getStreamStatusTag(
  s: InkStream,
  isStealthedAmbush: boolean
): { text: string; cls: string } {
  if (s.combatFeedback) {
    return { text: 'Giao chiến', cls: 'bg-[#991b1b] text-[#fef2f2]' };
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

export const WarRoomHUD: React.FC<WarRoomHUDProps> = ({ activeTool, onChangeTool }) => {
  const [isRosterOpen, setIsRosterOpen] = useState(true);
  const [isIntelOpen, setIsIntelOpen] = useState(true);

  const day = useGameStore((s) => s.day);
  const month = useGameStore((s) => s.month);
  const year = useGameStore((s) => s.year);
  const food = useGameStore((s) => s.resources.food);
  const inkStreams = useGameStore((s) => s.inkStreams);
  const intelClues = useGameStore((s) => s.intelClues);
  const mapFragments = useGameStore((s) => s.mapFragments);
  const sketchStrokes = useGameStore((s) => s.sketchStrokes);
  const activeScoutPings = useGameStore((s) => s.activeScoutPings);
  const warRoomSession = useGameStore((s) => s.warRoomSession);
  const warRoomSpeed = useGameStore((s) => s.warRoomSpeed);
  const selectedInkStreamId = useGameStore((s) => s.selectedInkStreamId);
  const warRoomRealtime = useGameStore((s) => s.warRoomRealtime);

  const toggleWarRoomRealtime = useGameStore((s) => s.toggleWarRoomRealtime);
  const setWarRoomSpeed = useGameStore((s) => s.setWarRoomSpeed);
  const setChiLinhStance = useGameStore((s) => s.setChiLinhStance);
  const selectInkStream = useGameStore((s) => s.selectInkStream);
  const setInkStreamWaypoints = useGameStore((s) => s.setInkStreamWaypoints);
  const clearInkStreamWaypoints = useGameStore((s) => s.clearInkStreamWaypoints);
  const setInkStreamModes = useGameStore((s) => s.setInkStreamModes);
  const splitPlayerInkStream = useGameStore((s) => s.splitPlayerInkStream);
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

  const unplacedFragmentsCount = useMemo(
    () => mapFragments.filter((f) => !f.placed).length,
    [mapFragments]
  );

  const isRealRaid = Boolean(warRoomSession && warRoomSession.mode !== 'free_skirmish');

  const handleWatchtowerScan = () => {
    const res = dispatchWatchtowerIntelScout();
    if (!res.success) notify.warning(res.message);
  };

  const handleDecodeClue = (clueId: string) => {
    const center = decodeIntelClue(clueId);
    if (center) {
      setFlyToTarget(center);
    }
  };

  const handleSelectAndFocus = (s: InkStream) => {
    selectInkStream(s.id);
    const head = s.trail[s.trail.length - 1];
    if (head) setFlyToTarget({ x: head.x, y: head.y });
  };

  const handleQuickSplit = (streamId: string) => {
    const res = splitPlayerInkStream(streamId, 0.4, []);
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
        title: 'Rời khỏi chiến trận đang diễn ra?',
        message:
          'Đợt càn quét của quân Minh vẫn chưa kết thúc. Nếu bỏ dở Sa Bàn lúc này, chiến sự sẽ bị hủy và quay lại trạng thái trước khi giao tranh.',
        confirmText: 'Rời Sa Bàn',
        cancelText: 'Ở lại chỉ huy',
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
    if (!warRoomSession || warRoomSession.mode === 'free_skirmish') {
      return {
        icon: Compass,
        title: 'SA BÀN CHIẾN SỰ — DÒNG MỰC CHẢY',
        subtitle: `Ngày ${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year} · Lương: ${Math.floor(food).toLocaleString()}`,
        badge: null as { text: string; tone: string } | null,
      };
    }
    if (warRoomSession.mode === 'raid_intercept') {
      const prep = warRoomSession.prepDaysRemaining;
      return {
        icon: Swords,
        title: `NGHÊNH CHIẾN · ${warRoomSession.sourceName.toUpperCase()}`,
        subtitle: `Địch tập kết ${warRoomSession.enemyInitialTroops.toLocaleString()} quân · Lương: ${Math.floor(food).toLocaleString()}`,
        badge:
          prep > 0.05
            ? {
                text: `⏳ Còn ${prep.toFixed(1)} ngày quân Minh xuất phát — Hãy bày trận!`,
                tone: 'bg-[#92400e] text-[#fef3c7]',
              }
            : {
                text: '⚔️ Quân Minh đã rời thành tiến đánh!',
                tone: 'bg-[#991b1b] text-[#fef2f2]',
              },
      };
    }
    if (warRoomSession.mode === 'raid_defense') {
      return {
        icon: Shield,
        title: `CỐ THỦ BẢN DOANH · ${warRoomSession.targetName.toUpperCase()}`,
        subtitle: `${warRoomSession.fortificationSummary} · Lương: ${Math.floor(food).toLocaleString()}`,
        badge: {
          text: '🛡️ Giữ thành hưởng thưởng lớn · Kéo ra ngoài để xuất kích',
          tone: 'bg-[#78350f] text-[#fef3c7]',
        },
      };
    }
    // raid_evacuate
    const phaseLabel =
      warRoomSession.evacuationPhase === 'retreating'
        ? '⛰️ Toàn quân đang rút lên Núi Chí Linh'
        : warRoomSession.evacuationPhase === 'chi_linh_standoff'
        ? `🔥 Địch đóng giữ Lam Sơn (${warRoomSession.mingOccupationDays.toFixed(1)}/${warRoomSession.mingOccupationTargetDays} ngày)`
        : warRoomSession.evacuationPhase === 'ming_pursuing'
        ? '⚠️ CẢNH BÁO: Giặc đang truy kích lên Núi Chí Linh!'
        : '🏳️ Quân Minh cạn lương đang rút về thành!';
    const phaseTone =
      warRoomSession.evacuationPhase === 'ming_pursuing'
        ? 'bg-[#991b1b] text-[#fef2f2] animate-pulse'
        : warRoomSession.evacuationPhase === 'ming_withdrawing'
        ? 'bg-[#166534] text-[#ecfdf5]'
        : 'bg-[#78350f] text-[#fef3c7]';
    return {
      icon: Mountain,
      title: `RÚT LUI NÚI CHÍ LINH · ĐỊCH TỪ ${warRoomSession.sourceName.toUpperCase()}`,
      subtitle: `Bản doanh nguyên vẹn ${Math.max(0, 100 - Math.round(warRoomSession.baseDamagePct))}% · Lương: ${Math.floor(food).toLocaleString()}`,
      badge: { text: phaseLabel, tone: phaseTone },
    };
  }, [warRoomSession, day, month, year, food]);

  const HeaderIcon = scenarioHeader.icon;

  return (
    <div className="pointer-events-none fixed inset-0 z-[1500] flex flex-col justify-between p-2.5 font-serif text-[#261304] select-none">
      {/* === TOP COMMAND BANNER === */}
      <div className="flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border-2 border-[#7c5c36] bg-[#f6ecd6]/95 px-3 py-1.5 shadow-xl min-w-0">
          <HeaderIcon size={18} className="shrink-0 text-[#8b1d1d]" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-black tracking-wide text-[#261304] truncate">
                {scenarioHeader.title}
              </span>
              {scenarioHeader.badge && (
                <span
                  className={`shrink-0 rounded px-2 py-0.5 text-[10px] font-bold shadow-xs ${scenarioHeader.badge.tone}`}
                >
                  {scenarioHeader.badge.text}
                </span>
              )}
            </div>
            <div className="text-[10.5px] font-semibold text-[#5c3e23] truncate">
              {scenarioHeader.subtitle}
            </div>
          </div>
        </div>

        {/* Center Quick Force Balance */}
        <div className="pointer-events-auto hidden 2xl:flex items-center gap-3 rounded-lg border border-[#7c5c36] bg-[#f6ecd6]/95 px-3.5 py-1.5 shadow-lg text-xs shrink-0">
          <div className="flex items-center gap-1.5 text-[#141b2d]">
            <Users size={14} className="text-[#1e3a5f]" />
            <span>
              <strong>{playerStreams.length}</strong> đoàn ·{' '}
              <strong>{totalPlayerTroops.toLocaleString()}</strong> binh
            </span>
          </div>
          <div className="h-4 w-px bg-[#8c6b44]/40" />
          <div className="flex items-center gap-1 text-[#92400e]" title="Tổng Chiến Lực nghĩa quân (đã tính sĩ khí, đậm đặc & thành lũy)">
            <Zap size={13} />
            <span>
              Chiến lực: <strong>{totalPlayerPower.toLocaleString()}</strong>
            </span>
          </div>
          <div className="h-4 w-px bg-[#8c6b44]/40" />
          <div className="flex items-center gap-1 text-[#8b1d1d]">
            <Swords size={13} />
            <span>
              Quân Minh: <strong>~{estimatedEnemyTroops.toLocaleString()}</strong>
            </span>
          </div>
        </div>

        {/* Right Controls: Play/Pause, Speed, Exit */}
        <div className="pointer-events-auto flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-plain-btn=""
            onClick={toggleWarRoomRealtime}
            className={`flex items-center gap-1.5 rounded-lg border-2 px-3 py-1.5 text-xs font-black shadow-md transition cursor-pointer whitespace-nowrap ${
              warRoomRealtime
                ? 'border-[#166534] bg-[#15803d] text-[#fefce8] hover:bg-[#166534]'
                : 'border-[#8c6b44] bg-[#f6ecd6]/95 text-[#261304] hover:bg-[#ebd9b3]'
            }`}
            title="Phím Space để Chạy / Tạm Dừng"
          >
            {warRoomRealtime ? <Pause size={13} /> : <Play size={13} />}
            <span>{warRoomRealtime ? 'Đang Chạy' : 'Bắt Đầu'}</span>
          </button>

          <div className="flex items-center rounded-lg border border-[#7c5c36] bg-[#f6ecd6]/95 p-0.5 shadow">
            {([1, 2] as const).map((spd) => (
              <button
                key={spd}
                type="button"
                data-plain-btn=""
                onClick={() => setWarRoomSpeed(spd)}
                className={`rounded px-2 py-1 text-[11px] font-black cursor-pointer transition ${
                  warRoomSpeed === spd
                    ? 'bg-[#261304] text-[#fcf4e4]'
                    : 'text-[#5c3e23] hover:bg-[#8c6b44]/15'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          {!isRealRaid && (
            <button
              type="button"
              data-plain-btn=""
              onClick={spawnNewMingCampaign}
              className="flex items-center gap-1 rounded-lg border border-[#7c2d12] bg-[#f6ecd6]/95 px-2.5 py-1.5 text-xs font-bold text-[#7c2d12] shadow hover:bg-[#ebd9b3] cursor-pointer whitespace-nowrap"
              title="Khởi tạo đợt tiến công ngẫu nhiên mới của quân Minh"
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

      {/* Active Scout Mode Callout Pill */}
      {activeTool === 'scout_ping' && (
        <div className="pointer-events-auto mx-auto mt-1.5 flex items-center gap-2 rounded-full border-2 border-[#b45309] bg-[#fef3c7]/95 px-4 py-1 text-xs font-black text-[#78350f] shadow-lg">
          <Crosshair size={14} className="animate-spin" />
          <span>Bấm vào bất kỳ vị trí nào trên bản đồ để phóng Thám Mã (-12 Lương)</span>
          <button
            type="button"
            data-plain-btn=""
            onClick={() => onChangeTool('select')}
            className="ml-1 rounded bg-[#78350f] px-2 py-0.5 text-[10px] text-[#fef3c7] cursor-pointer"
          >
            Hủy
          </button>
        </div>
      )}

      {/* === MIDDLE AREA: LEFT FORCE ROSTER + RIGHT ACTIVE INTEL & CHÍ LINH === */}
      <div className="flex flex-1 items-start justify-between gap-2.5 py-2.5 overflow-hidden">
        {/* LEFT PANEL: FORCE ROSTER + QUICK TOOLS */}
        <div className="pointer-events-auto flex items-start max-h-full">
          {isRosterOpen && (
            <div className="flex max-h-[76vh] w-[276px] flex-col rounded-lg border-2 border-[#7c5c36] bg-[#f6ecd6]/95 shadow-2xl overflow-hidden">
              {/* Header */}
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

              {/* Scrollable Army Cards */}
              <div className="flex-1 space-y-2 overflow-y-auto p-2">
                {playerStreams.length === 0 ? (
                  <p className="py-4 text-center text-xs italic text-[#704d2e]">
                    Không còn đoàn quân nào trên sa bàn.
                  </p>
                ) : (
                  playerStreams.map((ps) => {
                    const metrics = computeStreamVisualMetrics(ps);
                    const power = computeCombatPowerRating(ps);
                    const status = getStreamStatusTag(ps, metrics.isStealthedAmbush);
                    const isSel = selectedStream?.id === ps.id;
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
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="text-xs font-black text-[#141b2d] truncate">
                            {ps.name}
                          </span>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold ${status.cls}`}>
                            {status.text}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-[11px] font-bold text-[#4a2e16] mb-1.5">
                          <span>
                            Quân số: <strong className="text-[#141b2d]">{Math.ceil(ps.troops).toLocaleString()}</strong>
                          </span>
                          <span className="text-[#92400e]">
                            Chiến lực: <strong>{power.toLocaleString()}</strong>
                          </span>
                        </div>

                        {/* Sĩ khí & Thể lực bars */}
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

                        {/* Expanded inline controls for selected army */}
                        {isSel && (
                          <div
                            className="mt-2 border-t border-[#8c6b44]/25 pt-2 space-y-1.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-1">
                              {FORM_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  data-plain-btn=""
                                  title={opt.hint}
                                  onClick={() => setInkStreamModes(ps.id, { formMode: opt.value })}
                                  className={`flex-1 rounded py-0.5 text-[10px] font-bold cursor-pointer border ${
                                    ps.formMode === opt.value
                                      ? 'bg-[#141b2d] text-[#fcf4e4] border-[#141b2d] shadow-xs'
                                      : 'bg-[#f4e8cf] text-[#261304] border-[#8c6b44]/35 hover:bg-[#ebd9b3]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>

                            <div className="flex items-center gap-1">
                              {SPEED_OPTIONS.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  data-plain-btn=""
                                  onClick={() => setInkStreamModes(ps.id, { speedMode: opt.value })}
                                  className={`flex-1 rounded py-0.5 text-[10px] font-bold cursor-pointer border ${
                                    ps.speedMode === opt.value
                                      ? 'bg-[#8b1d1d] text-[#fcf4e4] border-[#8b1d1d] shadow-xs'
                                      : 'bg-[#f4e8cf] text-[#261304] border-[#8c6b44]/35 hover:bg-[#ebd9b3]'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>

                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              <button
                                type="button"
                                data-plain-btn=""
                                disabled={ps.troops < 40}
                                onClick={() => handleQuickSplit(ps.id)}
                                className="flex items-center gap-1 rounded bg-[#0f766e] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#0d9488] disabled:opacity-40 cursor-pointer"
                              >
                                <GitBranch size={11} />
                                <span>Tách 40%</span>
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
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Compact Drawing & Command Tools */}
              <div className="border-t border-[#8c6b44]/35 bg-[#ead9b5]/65 p-2 space-y-1.5">
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => onChangeTool('select')}
                    className={`flex flex-col items-center justify-center rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      activeTool === 'select'
                        ? 'bg-[#141b2d] text-[#fcf4e4] border-[#141b2d] shadow-xs'
                        : 'bg-[#fcf4e4] text-[#261304] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                    title="Kéo từ đầu đạo quân để vẽ đường ngay · Kéo vùng trống để kéo bản đồ"
                  >
                    <Hand size={13} />
                    <span>Điều Binh</span>
                  </button>
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => onChangeTool('draw_flow')}
                    className={`flex flex-col items-center justify-center rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      activeTool === 'draw_flow'
                        ? 'bg-[#141b2d] text-[#fcf4e4] border-[#141b2d] shadow-xs'
                        : 'bg-[#fcf4e4] text-[#261304] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                  >
                    <PenTool size={13} />
                    <span>Vẽ Tự Do</span>
                  </button>
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => onChangeTool('split_flow')}
                    className={`flex flex-col items-center justify-center rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      activeTool === 'split_flow'
                        ? 'bg-[#0f766e] text-[#fcf4e4] border-[#0f766e] shadow-xs'
                        : 'bg-[#fcf4e4] text-[#0f766e] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                  >
                    <GitBranch size={13} />
                    <span>Tách Vẽ</span>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => onChangeTool('sketch_enemy')}
                    className={`flex flex-1 items-center justify-center gap-1 rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      activeTool === 'sketch_enemy'
                        ? 'bg-[#7f1d1d] text-[#fcf4e4] border-[#7f1d1d]'
                        : 'bg-[#fcf4e4] text-[#7f1d1d] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                    title="Phác thảo đường tiến quân dự đoán của địch"
                  >
                    <PenTool size={11} />
                    <span>Bút Địch</span>
                  </button>
                  <button
                    type="button"
                    data-plain-btn=""
                    onClick={() => onChangeTool('sketch_supply')}
                    className={`flex flex-1 items-center justify-center gap-1 rounded py-1 text-[10px] font-bold cursor-pointer border ${
                      activeTool === 'sketch_supply'
                        ? 'bg-[#ca8a04] text-[#fefce8] border-[#ca8a04]'
                        : 'bg-[#fcf4e4] text-[#a16207] border-[#8c6b44]/35 hover:bg-white'
                    }`}
                    title="Phác thảo đường vận lương màu vàng"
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
                    title="Hoàn tác nét nháp"
                  >
                    <Undo2 size={12} />
                  </button>
                  <button
                    type="button"
                    data-plain-btn=""
                    disabled={sketchStrokes.length === 0}
                    onClick={clearSketchStrokes}
                    className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4] p-1 text-[#7f1d1d] hover:bg-white disabled:opacity-35 cursor-pointer"
                    title="Xóa hết nét nháp"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>

                <p className="text-[10px] leading-snug text-[#5c3e23]">
                  Kéo thẳng từ <strong>đầu đạo quân</strong> hoặc <strong>chấm vàng</strong> để vẽ tiếp · Giữ <strong>Shift</strong> kéo để tách nhanh.
                </p>
              </div>
            </div>
          )}

          <button
            type="button"
            data-plain-btn=""
            onClick={() => setIsRosterOpen((v) => !v)}
            className="mt-2 rounded-r-lg border border-l-0 border-[#7c5c36] bg-[#f6ecd6]/95 p-1.5 shadow cursor-pointer text-[#261304]"
            title={isRosterOpen ? 'Thu gọn danh sách đoàn quân' : 'Mở danh sách đoàn quân'}
          >
            {isRosterOpen ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
          </button>
        </div>

        {/* RIGHT PANEL: CHÍ LINH TACTICS (if evacuate) + ACTIVE INTELLIGENCE & INK-WASH PUZZLE */}
        <div className="pointer-events-auto flex items-start max-h-full">
          <button
            type="button"
            data-plain-btn=""
            onClick={() => setIsIntelOpen((v) => !v)}
            className="mt-2 rounded-l-lg border border-r-0 border-[#7c5c36] bg-[#f6ecd6]/95 p-1.5 shadow cursor-pointer text-[#261304]"
            title={isIntelOpen ? 'Thu gọn Tình Báo' : 'Mở Tình Báo'}
          >
            {isIntelOpen ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          {isIntelOpen && (
            <div className="flex max-h-[76vh] w-[308px] flex-col rounded-lg border-2 border-[#7c5c36] bg-[#f6ecd6]/95 shadow-2xl overflow-hidden">
              {/* Chí Linh Stance & Ming Occupation Status Panel */}
              {warRoomSession?.mode === 'raid_evacuate' && (
                <div className="border-b-2 border-[#8c6b44]/40 bg-[#efe0be] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-[#14532d] flex items-center gap-1">
                      <Mountain size={14} />
                      CHIẾN THUẬT NÚI CHÍ LINH
                    </span>
                    <span className="text-[10px] font-bold text-[#8b1d1d]">
                      Cảnh giác địch: {Math.round(warRoomSession.harassAlertLevel)}%
                    </span>
                  </div>

                  <div className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4]/85 px-2 py-1.5 text-[10.5px] space-y-1">
                    <div className="flex justify-between">
                      <span>Giặc đóng tại Lam Sơn:</span>
                      <strong className="text-[#8b1d1d]">
                        {warRoomSession.mingOccupationDays.toFixed(1)} /{' '}
                        {warRoomSession.mingOccupationTargetDays} ngày
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Công trình còn nguyên:</span>
                      <strong className="text-[#92400e]">
                        {Math.max(0, 100 - Math.round(warRoomSession.baseDamagePct))}%
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Động thái địch:</span>
                      <strong className="text-[#261304]">
                        {warRoomSession.mingOccupierIntent === 'marching'
                          ? 'Đang tiến vào Lam Sơn'
                          : warRoomSession.mingOccupierIntent === 'searching'
                          ? 'Lục soát & tìm dấu vết'
                          : warRoomSession.mingOccupierIntent === 'low_supply_retreat'
                          ? 'Cạn lương đang rút lui!'
                          : 'Truy kích lên Chí Linh!'}
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'conceal', label: 'Ẩn mình', hint: 'Giấu tung tích chờ giặc cạn lương rút lui' },
                        { id: 'harass', label: 'Quấy rối', hint: 'Tách nhánh cắt lương địch (cẩn thận lộ dấu)' },
                        { id: 'counterattack', label: 'Phản công', hint: 'Tổng lực từ Chí Linh đánh xuống Lam Sơn' },
                      ] as Array<{ id: ChiLinhStance; label: string; hint: string }>
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        data-plain-btn=""
                        title={st.hint}
                        onClick={() => setChiLinhStance(st.id)}
                        className={`rounded py-1.5 text-[10.5px] font-black cursor-pointer transition border ${
                          warRoomSession.chiLinhStance === st.id
                            ? st.id === 'conceal'
                              ? 'bg-[#166534] text-white border-[#14532d] shadow'
                              : st.id === 'harass'
                              ? 'bg-[#b45309] text-white border-[#78350f] shadow'
                              : 'bg-[#991b1b] text-white border-[#7f1d1d] shadow'
                            : 'bg-[#fcf4e4] text-[#3a220f] border-[#8c6b44]/40 hover:bg-white'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Active Intelligence Header */}
              <div className="flex items-center justify-between border-b border-[#8c6b44]/35 bg-[#ead9b5]/80 px-3 py-2">
                <span className="text-xs font-black uppercase tracking-wide text-[#8b1d1d]">
                  Tình Báo Chủ Động
                </span>
                <span className="text-[10.5px] font-bold text-[#5c3e23]">
                  {unplacedFragmentsCount > 0
                    ? `${unplacedFragmentsCount} mảnh chờ ghép`
                    : `${intelClues.length} mật báo`}
                </span>
              </div>

              {/* 2 Active Recon Buttons */}
              <div className="p-2.5 border-b border-[#8c6b44]/25 space-y-1.5">
                <button
                  type="button"
                  data-plain-btn=""
                  onClick={() =>
                    onChangeTool(activeTool === 'scout_ping' ? 'select' : 'scout_ping')
                  }
                  className={`w-full flex items-center justify-center gap-1.5 rounded border-2 px-2.5 py-1.5 text-xs font-black transition cursor-pointer ${
                    activeTool === 'scout_ping'
                      ? 'border-[#b45309] bg-[#d97706] text-white shadow-inner'
                      : 'border-[#7c2d12] bg-[#8b1d1d] text-[#fcf4e4] hover:bg-[#991b1b]'
                  }`}
                >
                  <Crosshair size={14} />
                  <span>
                    {activeTool === 'scout_ping'
                      ? 'Bấm Lên Bản Đồ Để Phóng Thám Mã...'
                      : 'Cử Thám Mã Chỉ Điểm (-12 Lương)'}
                  </span>
                </button>

                <button
                  type="button"
                  data-plain-btn=""
                  disabled={Boolean(
                    warRoomSession && warRoomSession.watchtowerScanCooldown > 0.05
                  )}
                  onClick={handleWatchtowerScan}
                  className="w-full flex items-center justify-center gap-1.5 rounded border border-[#8c6b44] bg-[#fcf4e4] px-2.5 py-1.5 text-[11px] font-bold text-[#3a220f] hover:bg-white disabled:opacity-45 cursor-pointer"
                >
                  <Radar size={13} className="text-[#92400e]" />
                  <span>
                    {warRoomSession && warRoomSession.watchtowerScanCooldown > 0.05
                      ? `Quét Vọng Gác (Hồi ${warRoomSession.watchtowerScanCooldown.toFixed(1)}N)`
                      : 'Quét Vọng Gác Định Hướng Địch (-15 Lương)'}
                  </span>
                </button>

                {activeScoutPings.some((p) => !p.completed) && (
                  <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-[#92400e] px-1">
                    <Clock size={12} className="animate-pulse" />
                    <span>
                      Đang có {activeScoutPings.filter((p) => !p.completed).length} thám mã phi ngựa do thám...
                    </span>
                  </div>
                )}
              </div>

              {/* Intel Clues & Jigsaw Fragments Feed */}
              <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
                {intelClues.length === 0 ? (
                  <p className="py-4 text-center text-xs italic text-[#704d2e]">
                    Bấm <strong>Cử Thám Mã Chỉ Điểm</strong> rồi chọn giao lộ trên bản đồ để lấy mảnh bản đồ thủy mặc!
                  </p>
                ) : (
                  intelClues.map((clue) => {
                    const frag = clue.fragmentId
                      ? mapFragments.find((f) => f.id === clue.fragmentId)
                      : undefined;
                    const isPlaced = Boolean(frag?.placed);
                    return (
                      <div
                        key={clue.id}
                        className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4]/85 p-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="font-bold text-[#8b1d1d] leading-snug text-[11.5px]">
                            {clue.title}
                          </span>
                          <span className="shrink-0 text-[9.5px] font-semibold text-[#6b4423]">
                            {clue.createdDayLabel}
                          </span>
                        </div>
                        <p className="text-[10.5px] leading-relaxed text-[#3a220f] mb-1.5">
                          {clue.body}
                        </p>
                        <button
                          type="button"
                          data-plain-btn=""
                          onClick={() => handleDecodeClue(clue.id)}
                          className={`w-full rounded px-2 py-1 text-[10.5px] font-bold cursor-pointer transition ${
                            !clue.decoded
                              ? 'bg-[#141b2d] text-[#fcf4e4] hover:bg-[#1e293b]'
                              : isPlaced
                              ? 'bg-[#15803d]/15 text-[#14532d] hover:bg-[#15803d]/25 border border-[#15803d]/35'
                              : 'bg-[#d97706]/20 text-[#92400e] hover:bg-[#d97706]/30 border border-[#d97706]/45'
                          }`}
                        >
                          {!clue.decoded
                            ? 'Giải Mã → Nhận Mảnh Thủy Mặc'
                            : isPlaced
                            ? '✓ Đã ghép khớp (Tới vị trí)'
                            : 'Kéo mảnh thủy mặc trên sa bàn để ghép'}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* === WAR ROOM AFTER-ACTION RESULT MODAL (VICTORY / EVACUATED / DEFEAT) === */}
      {warRoomSession && warRoomSession.outcome !== 'ongoing' && (
        <div className="pointer-events-auto fixed inset-0 z-[1800] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="relative w-full max-w-md text-[#261304] filter drop-shadow-[0_22px_45px_rgba(0,0,0,0.85)]">
            <img
              src="/parchment_torn_panel.png"
              alt="Tổng kết chiến sự"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <div className="relative z-10 p-7 text-center space-y-3">
              <div className="flex justify-center">
                {warRoomSession.outcome === 'defeat' ? (
                  <AlertTriangle size={40} className="text-[#991b1b]" />
                ) : (
                  <CheckCircle2 size={40} className="text-[#15803d]" />
                )}
              </div>
              <h2
                className={`text-xl font-black tracking-wide ${
                  warRoomSession.outcome === 'defeat' ? 'text-[#991b1b]' : 'text-[#14532d]'
                }`}
              >
                {warRoomSession.outcomeTitle || 'Chiến Sự Kết Thúc'}
              </h2>
              <p className="text-xs leading-relaxed text-[#3a220f]">
                {warRoomSession.outcomeSummary}
              </p>

              <div className="grid grid-cols-3 gap-2 rounded border border-[#8c6b44]/35 bg-[#fcf4e4]/80 p-2.5 text-xs">
                <div>
                  <div className="text-[10px] text-[#6b4423]">Nghĩa quân còn</div>
                  <div className="font-black text-[#141b2d]">
                    {totalPlayerTroops.toLocaleString()}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[#6b4423]">Địch ban đầu</div>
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
                  src={
                    warRoomSession.outcome === 'defeat'
                      ? '/ink_stroke_1.png'
                      : '/ink_stroke_red.png'
                  }
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  {warRoomSession.outcome === 'defeat'
                    ? 'Xem Kết Cục Đại Nghiệp'
                    : 'Trở Về Bản Doanh Lam Sơn'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
