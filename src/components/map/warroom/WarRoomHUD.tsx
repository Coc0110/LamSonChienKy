import React, { useMemo, useState } from 'react';
import {
  Play,
  Pause,
  LogOut,
  MousePointer,
  PenTool,
  GitBranch,
  GitMerge,
  Eye,
  Undo2,
  Trash2,
  ChevronRight,
  ChevronLeft,
  RefreshCw,
  Compass,
  Package,
} from 'lucide-react';
import { useGameStore } from '../../../store/gameStore';
import { useUIStore } from '../../../store/uiStore';
import { notify } from '../../../store/dialogStore';
import { computeStreamVisualMetrics } from '../../../utils/inkFlowEngine';
import type { InkFormMode, InkSpeedMode, SketchTool } from '../../../types/inkWar';

interface WarRoomHUDProps {
  activeTool: SketchTool;
  onChangeTool: (tool: SketchTool) => void;
}

const CANH_NAMES = [
  'Canh Ba (Tý)',
  'Canh Tư (Sửu)',
  'Canh Năm (Dần)',
  'Giờ Mão',
  'Giờ Thìn',
  'Giờ Tỵ',
  'Giờ Ngọ',
  'Giờ Mùi',
  'Giờ Thân',
  'Giờ Dậu',
  'Canh Một (Tuất)',
  'Canh Hai (Hợi)',
];

const FORM_OPTIONS: Array<{ value: InkFormMode; label: string; hint: string }> = [
  { value: 'narrow', label: 'Co hẹp - Đậm', hint: 'Mũi nhọn xuyên phá & dễ ẩn nấp' },
  { value: 'balanced', label: 'Cân bằng', hint: 'Đội hình chuẩn' },
  { value: 'wide', label: 'Trải rộng - Nhạt', hint: 'Mở tầm nhìn & nghi binh' },
];

const SPEED_OPTIONS: Array<{ value: InkSpeedMode; label: string }> = [
  { value: 'fast', label: 'Cấp tốc' },
  { value: 'normal', label: 'Thường' },
  { value: 'slow', label: 'Chậm' },
  { value: 'ambush', label: 'Tụ Phục Kích' },
];

export const WarRoomHUD: React.FC<WarRoomHUDProps> = ({ activeTool, onChangeTool }) => {
  const [isIntelOpen, setIsIntelOpen] = useState(true);

  const day = useGameStore(s => s.day);
  const month = useGameStore(s => s.month);
  const year = useGameStore(s => s.year);
  const canhHour = useGameStore(s => s.canhHour);
  const food = useGameStore(s => s.resources.food);
  const inkStreams = useGameStore(s => s.inkStreams);
  const intelClues = useGameStore(s => s.intelClues);
  const mapFragments = useGameStore(s => s.mapFragments);
  const sketchStrokes = useGameStore(s => s.sketchStrokes);
  const selectedInkStreamId = useGameStore(s => s.selectedInkStreamId);
  const warRoomRealtime = useGameStore(s => s.warRoomRealtime);

  const toggleWarRoomRealtime = useGameStore(s => s.toggleWarRoomRealtime);
  const selectInkStream = useGameStore(s => s.selectInkStream);
  const clearInkStreamWaypoints = useGameStore(s => s.clearInkStreamWaypoints);
  const setInkStreamModes = useGameStore(s => s.setInkStreamModes);
  const mergePlayerInkStreams = useGameStore(s => s.mergePlayerInkStreams);
  const dispatchWatchtowerIntelScout = useGameStore(s => s.dispatchWatchtowerIntelScout);
  const decodeIntelClue = useGameStore(s => s.decodeIntelClue);
  const undoSketchStroke = useGameStore(s => s.undoSketchStroke);
  const clearSketchStrokes = useGameStore(s => s.clearSketchStrokes);
  const spawnNewMingCampaign = useGameStore(s => s.spawnNewMingCampaign);
  const closeWarRoomSession = useGameStore(s => s.closeWarRoomSession);

  const setWarRoomOpen = useUIStore(s => s.setWarRoomOpen);
  const setFlyToTarget = useUIStore(s => s.setFlyToTarget);

  const playerStreams = useMemo(
    () => inkStreams.filter(s => s.faction === 'lam_son' && s.troops > 0),
    [inkStreams]
  );

  const selectedStream = useMemo(
    () => playerStreams.find(s => s.id === selectedInkStreamId) || playerStreams[0] || null,
    [playerStreams, selectedInkStreamId]
  );

  const selectedMetrics = useMemo(
    () => (selectedStream ? computeStreamVisualMetrics(selectedStream) : null),
    [selectedStream]
  );

  const mergePartner = useMemo(() => {
    if (!selectedStream || selectedStream.trail.length === 0) return null;
    const head = selectedStream.trail[selectedStream.trail.length - 1];
    return (
      playerStreams.find(other => {
        if (other.id === selectedStream.id || other.trail.length === 0) return false;
        const oh = other.trail[other.trail.length - 1];
        return Math.hypot(oh.x - head.x, oh.y - head.y) <= 1.6;
      }) || null
    );
  }, [playerStreams, selectedStream]);

  const handleDispatchScout = () => {
    const res = dispatchWatchtowerIntelScout();
    if (!res.success) notify.warning(res.message);
  };

  const handleDecodeClue = (clueId: string) => {
    const center = decodeIntelClue(clueId);
    if (center) {
      setFlyToTarget(center);
    }
  };

  const handleMerge = () => {
    if (!selectedStream || !mergePartner) return;
    const res = mergePlayerInkStreams(selectedStream.id, mergePartner.id);
    if (res.success) notify.success(res.message);
    else notify.warning(res.message);
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-[1500] flex flex-col justify-between p-3 font-serif text-[#261304] select-none">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-[#7c5c36] bg-[#f4e8cf]/95 px-4 py-2 shadow-lg">
          <Compass size={20} className="text-[#8b1d1d]" />
          <div>
            <div className="text-sm font-black tracking-wider text-[#261304]">
              SA BÀN CHIẾN SỰ — DÒNG MỰC CHẢY
            </div>
            <div className="text-[11px] font-semibold text-[#6b4423]">
              Ngày {String(day).padStart(2, '0')}/{String(month).padStart(2, '0')}/{year} •{' '}
              {CANH_NAMES[canhHour] || 'Ban ngày'} • Lương: {Math.floor(food)}
            </div>
          </div>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            onClick={toggleWarRoomRealtime}
            className={`flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-bold shadow transition cursor-pointer ${
              warRoomRealtime
                ? 'border-[#15803d] bg-[#166534] text-[#fefce8] hover:bg-[#15803d]'
                : 'border-[#8c6b44] bg-[#f4e8cf]/95 text-[#261304] hover:bg-[#ebd9b3]'
            }`}
          >
            {warRoomRealtime ? <Pause size={14} /> : <Play size={14} />}
            <span>
              {warRoomRealtime ? 'Đang Chạy Real-time (Bấm Tạm Dừng)' : 'Tạm Dừng (Lên Kế Hoạch)'}
            </span>
          </button>

          <button
            onClick={spawnNewMingCampaign}
            className="flex items-center gap-1.5 rounded-lg border border-[#7c2d12] bg-[#f4e8cf]/95 px-3 py-2 text-xs font-bold text-[#7c2d12] shadow hover:bg-[#ebd9b3] cursor-pointer"
            title="Khởi tạo đợt tiến công ngẫu nhiên mới của quân Minh để thử thách"
          >
            <RefreshCw size={13} />
            <span>Đợt Quân Minh Mới</span>
          </button>

          <button
            onClick={() => {
              closeWarRoomSession();
              setWarRoomOpen(false);
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#7f1d1d] bg-[#8b1d1d] px-3.5 py-2 text-xs font-bold text-[#fcf4e4] shadow hover:bg-[#991b1b] cursor-pointer"
          >
            <LogOut size={14} />
            <span>Thoát Sa Bàn</span>
          </button>
        </div>
      </div>

      {/* Middle Area: Left Toolbar + Right Intel Panel */}
      <div className="flex flex-1 items-start justify-between gap-3 py-3 overflow-hidden">
        {/* Left Drawing & Ink Command Toolbar */}
        <div className="pointer-events-auto flex flex-col gap-1.5 rounded-lg border border-[#7c5c36] bg-[#f4e8cf]/95 p-2 shadow-lg">
          <div className="px-1 pb-1 text-[10px] font-black uppercase tracking-wider text-[#6e380e] border-b border-[#8c6b44]/30">
            Bút Sa Bàn
          </div>

          <button
            onClick={() => onChangeTool('select')}
            className={`flex items-center gap-2 rounded px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
              activeTool === 'select'
                ? 'bg-[#141b2d] text-[#fcf4e4]'
                : 'hover:bg-[#8c6b44]/15 text-[#261304]'
            }`}
          >
            <MousePointer size={14} />
            <span>Chọn / Kéo Map</span>
          </button>

          <button
            onClick={() => onChangeTool('draw_flow')}
            className={`flex items-center gap-2 rounded px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
              activeTool === 'draw_flow'
                ? 'bg-[#141b2d] text-[#fcf4e4]'
                : 'hover:bg-[#8c6b44]/15 text-[#261304]'
            }`}
          >
            <PenTool size={14} />
            <span>Vẽ Dòng Chảy Ta</span>
          </button>

          <button
            onClick={() => onChangeTool('split_flow')}
            className={`flex items-center gap-2 rounded px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
              activeTool === 'split_flow'
                ? 'bg-[#0f766e] text-[#fcf4e4]'
                : 'hover:bg-[#8c6b44]/15 text-[#261304]'
            }`}
          >
            <GitBranch size={14} />
            <span>Tách Nhánh (40%)</span>
          </button>

          <div className="my-0.5 h-px bg-[#8c6b44]/30" />

          <button
            onClick={() => onChangeTool('sketch_enemy')}
            className={`flex items-center gap-2 rounded px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
              activeTool === 'sketch_enemy'
                ? 'bg-[#7f1d1d] text-[#fcf4e4]'
                : 'hover:bg-[#8c6b44]/15 text-[#7f1d1d]'
            }`}
          >
            <PenTool size={14} />
            <span>Bút Dự Đoán Địch</span>
          </button>

          <button
            onClick={() => onChangeTool('sketch_supply')}
            className={`flex items-center gap-2 rounded px-2.5 py-1.5 text-xs font-bold cursor-pointer ${
              activeTool === 'sketch_supply'
                ? 'bg-[#ca8a04] text-[#fefce8]'
                : 'hover:bg-[#8c6b44]/15 text-[#a16207]'
            }`}
          >
            <Package size={14} />
            <span>Bút Quân Lương (Vàng)</span>
          </button>

          <div className="my-0.5 h-px bg-[#8c6b44]/30" />

          <div className="flex items-center gap-1">
            <button
              onClick={undoSketchStroke}
              disabled={sketchStrokes.length === 0}
              className="flex flex-1 items-center justify-center gap-1 rounded px-2 py-1 text-[11px] font-bold hover:bg-[#8c6b44]/15 disabled:opacity-40 cursor-pointer"
              title="Hoàn tác nét vẽ nháp"
            >
              <Undo2 size={13} />
              <span>Hoàn tác</span>
            </button>
            <button
              onClick={clearSketchStrokes}
              disabled={sketchStrokes.length === 0}
              className="flex items-center justify-center rounded px-2 py-1 text-[11px] font-bold text-[#7f1d1d] hover:bg-[#7f1d1d]/10 disabled:opacity-40 cursor-pointer"
              title="Xóa toàn bộ nét nháp"
            >
              <Trash2 size={13} />
            </button>
          </div>

          <div className="mt-1 max-w-[164px] border-t border-[#8c6b44]/25 pt-1.5 text-[10px] leading-snug text-[#5c3e23]">
            • Chuột phải kéo bản đồ
            <br />• Chạm đầu mực để chọn
            <br />• Kéo chấm vàng để vẽ tiếp
            <br />• Giữ Shift kéo: tách nhánh
          </div>
        </div>

        {/* Right Living Intelligence Panel */}
        <div className="pointer-events-auto flex items-start">
          <button
            onClick={() => setIsIntelOpen(v => !v)}
            className="mt-2 rounded-l-lg border border-r-0 border-[#7c5c36] bg-[#f4e8cf]/95 p-1.5 shadow cursor-pointer"
            title={isIntelOpen ? 'Thu gọn Tình Báo' : 'Mở Tình Báo'}
          >
            {isIntelOpen ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>

          {isIntelOpen && (
            <div className="flex max-h-[65vh] w-[320px] flex-col rounded-lg border border-[#7c5c36] bg-[#f4e8cf]/95 p-3 shadow-xl">
              <div className="flex items-center justify-between border-b border-[#8c6b44]/35 pb-2 mb-2">
                <span className="text-xs font-black uppercase tracking-wider text-[#8b1d1d]">
                  Tình Báo Sống (Vọng Gác)
                </span>
                <span className="text-[11px] font-bold text-[#6b4423]">
                  {intelClues.length} mật báo
                </span>
              </div>

              <button
                onClick={handleDispatchScout}
                className="mb-2.5 flex items-center justify-center gap-1.5 rounded border border-[#8c6b44] bg-[#8b1d1d] px-3 py-1.5 text-xs font-bold text-[#fcf4e4] hover:bg-[#991b1b] cursor-pointer"
              >
                <Eye size={14} />
                <span>Cử Trinh Sát Vọng Gác (-20 Lương)</span>
              </button>

              <div className="flex-1 space-y-2 overflow-y-auto pr-1">
                {intelClues.length === 0 ? (
                  <p className="py-4 text-center text-xs italic text-[#704d2e]">
                    Chưa có mật báo mới. Hãy cử trinh sát từ Vọng Gác.
                  </p>
                ) : (
                  intelClues.map(clue => {
                    const frag = clue.fragmentId
                      ? mapFragments.find(f => f.id === clue.fragmentId)
                      : undefined;
                    const isPlaced = Boolean(frag?.placed);
                    return (
                      <div
                        key={clue.id}
                        className="rounded border border-[#8c6b44]/35 bg-[#fcf4e4]/70 p-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="font-bold text-[#8b1d1d] leading-snug">
                            {clue.title}
                          </span>
                          <span className="shrink-0 text-[10px] font-semibold text-[#6b4423]">
                            {clue.createdDayLabel}
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-[#3a220f] mb-2">
                          {clue.body}
                        </p>
                        <button
                          onClick={() => handleDecodeClue(clue.id)}
                          className={`w-full rounded px-2 py-1 text-[11px] font-bold cursor-pointer transition ${
                            !clue.decoded
                              ? 'bg-[#141b2d] text-[#fcf4e4] hover:bg-[#1e293b]'
                              : isPlaced
                              ? 'bg-[#15803d]/15 text-[#14532d] hover:bg-[#15803d]/25 border border-[#15803d]/35'
                              : 'bg-[#d97706]/20 text-[#92400e] hover:bg-[#d97706]/30 border border-[#d97706]/40'
                          }`}
                        >
                          {!clue.decoded
                            ? 'Giải Mã → Tạo Mảnh Ghép'
                            : isPlaced
                            ? 'Đã ghép khớp ✓ (Xem vị trí)'
                            : 'Chưa ghép — Kéo mảnh trên sa bàn'}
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

      {/* Bottom Selected Stream Tactical Bar */}
      {selectedStream && selectedMetrics && (
        <div className="pointer-events-auto mx-auto flex flex-wrap items-center gap-3 rounded-lg border border-[#7c5c36] bg-[#f4e8cf]/95 px-4 py-2 shadow-xl">
          <div className="flex items-center gap-2 pr-2 border-r border-[#8c6b44]/35">
            <select
              value={selectedStream.id}
              onChange={e => selectInkStream(e.target.value)}
              className="rounded border border-[#8c6b44]/50 bg-[#fcf4e4] px-2 py-1 text-xs font-black text-[#141b2d]"
            >
              {playerStreams.map(ps => (
                <option key={ps.id} value={ps.id}>
                  {ps.name} ({Math.ceil(ps.troops)})
                </option>
              ))}
            </select>
            <div className="text-[11px] font-semibold text-[#5c3e23]">
              Sĩ khí: <strong>{Math.round(selectedStream.morale)}%</strong> • Đậm đặc:{' '}
              <strong>{Math.round(selectedMetrics.density * 100)}%</strong>
              {selectedStream.ambushCharge >= 0.75 && (
                <span className="ml-1.5 rounded bg-[#15803d] px-1.5 py-0.5 text-[10px] text-white">
                  Ẩn phục sẵn sàng
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[10px] font-bold uppercase text-[#6e380e] mr-1">Hình thái:</span>
            {FORM_OPTIONS.map(opt => (
              <button
                key={opt.value}
                onClick={() => setInkStreamModes(selectedStream.id, { formMode: opt.value })}
                title={opt.hint}
                className={`rounded px-2 py-1 text-[11px] font-bold cursor-pointer ${
                  selectedStream.formMode === opt.value
                    ? 'bg-[#141b2d] text-[#fcf4e4]'
                    : 'bg-[#8c6b44]/15 text-[#261304] hover:bg-[#8c6b44]/25'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <span className="text-[10px] font-bold uppercase text-[#6e380e] mr-1">Tốc độ:</span>
            {SPEED_OPTIONS.map(opt => (
              <button
                key={opt.value}
                onClick={() => setInkStreamModes(selectedStream.id, { speedMode: opt.value })}
                className={`rounded px-2 py-1 text-[11px] font-bold cursor-pointer ${
                  selectedStream.speedMode === opt.value
                    ? 'bg-[#8b1d1d] text-[#fcf4e4]'
                    : 'bg-[#8c6b44]/15 text-[#261304] hover:bg-[#8c6b44]/25'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {selectedStream.waypoints.length > 0 && (
            <button
              onClick={() => clearInkStreamWaypoints(selectedStream.id)}
              className="rounded border border-[#7f1d1d]/40 bg-[#fee2e2]/80 px-2 py-1 text-[11px] font-bold text-[#7f1d1d] hover:bg-[#fecaca] cursor-pointer"
              title="Xóa lộ trình đang vẽ của dòng mực này"
            >
              Xóa Đường
            </button>
          )}

          {mergePartner && (
            <button
              onClick={handleMerge}
              className="flex items-center gap-1 rounded bg-[#0f766e] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#0d9488] cursor-pointer"
              title={`Hợp lưu với ${mergePartner.name}`}
            >
              <GitMerge size={13} />
              <span>Hợp Lưu ({Math.ceil(mergePartner.troops)})</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
