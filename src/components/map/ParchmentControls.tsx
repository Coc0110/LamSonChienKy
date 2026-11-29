import React from 'react';
import { Edit3, Check, Clock, Swords } from 'lucide-react';
import type { ParchmentMode } from '../../types/map';
import { useUIStore } from '../../store/uiStore';

interface ParchmentControlsProps {
  parchmentMode: ParchmentMode;
  onChangeMode: (mode: ParchmentMode) => void;
  showDistricts: boolean;
  onToggleDistricts: () => void;
}

export const ParchmentControls: React.FC<ParchmentControlsProps> = ({
  parchmentMode,
  onChangeMode,
  showDistricts,
  onToggleDistricts,
}) => {
  const showGrid = useUIStore(state => state.showGrid);
  const toggleGrid = useUIStore(state => state.toggleGrid);
  const showTerrainOverlay = useUIStore(state => state.showTerrainOverlay);
  const toggleTerrainOverlay = useUIStore(state => state.toggleTerrainOverlay);
  const isEditMode = useUIStore(state => state.isEditMode);
  const toggleEditMode = useUIStore(state => state.toggleEditMode);
  const isTimelineWheelOpen = useUIStore(state => state.isTimelineWheelOpen);
  const toggleTimelineWheel = useUIStore(state => state.toggleTimelineWheel);
  const toggleBattleTester = useUIStore(state => state.toggleBattleTester);

  return (
    <div className="absolute bottom-3 left-3 z-[900] max-w-[calc(100vw-24px)] font-serif text-xs text-[#261304] filter drop-shadow-[0_10px_22px_rgba(0,0,0,0.7)] select-none">
      <div className="relative px-5 py-2.5 flex flex-wrap items-center gap-1">
        <img
          src="/parchment_torn_horizontal.png"
          alt="Thanh công cụ giấy gió"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        <span className="relative z-10 px-2 py-1 text-[#6e380e] font-black tracking-wider uppercase">
          Bản đồ Da Cừu:
        </span>
        <button
          onClick={() => onChangeMode('cutout')}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer ${
            parchmentMode === 'cutout'
              ? 'text-[#fcf4e4] font-bold'
              : 'text-[#3a220f] hover:bg-[#8c6b44]/15 font-semibold'
          }`}
        >
          {parchmentMode === 'cutout' && (
            <img src="/ink_stroke_1.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          <span className="relative z-10">Cắt gọt Thanh - Nghệ</span>
        </button>
        <button
          onClick={() => onChangeMode('sheet')}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer ${
            parchmentMode === 'sheet'
              ? 'text-[#fcf4e4] font-bold'
              : 'text-[#3a220f] hover:bg-[#8c6b44]/15 font-semibold'
          }`}
        >
          {parchmentMode === 'sheet' && (
            <img src="/ink_stroke_1.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          <span className="relative z-10">Nguyên tấm Da Cừu</span>
        </button>
        <button
          onClick={() => onChangeMode('off')}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer ${
            parchmentMode === 'off'
              ? 'text-[#fcf4e4] font-bold'
              : 'text-[#3a220f] hover:bg-[#8c6b44]/15 font-semibold'
          }`}
        >
          {parchmentMode === 'off' && (
            <img src="/ink_stroke_1.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          <span className="relative z-10">Vệ tinh gốc</span>
        </button>

        <div className="relative z-10 h-4 w-px bg-[#8c6b44]/40 mx-1" />

        <button
          onClick={onToggleDistricts}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer ${
            showDistricts && parchmentMode !== 'off'
              ? 'text-[#fcf4e4] font-bold'
              : 'text-[#3a220f] hover:bg-[#8c6b44]/15 font-semibold'
          }`}
          title="Bật/tắt ranh giới và vùng tương tác huyện thành"
        >
          {showDistricts && parchmentMode !== 'off' && (
            <img src="/ink_stroke_brown.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          <span className="relative z-10">Địa bàn Huyện: {showDistricts ? 'Bật' : 'Tắt'}</span>
        </button>

        <div className="relative z-10 h-4 w-px bg-[#8c6b44]/40 mx-1" />

        {/* Nút Bật/Tắt Lưới ô vuông (250m) */}
        <button
          onClick={toggleGrid}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer ${
            showGrid
              ? 'text-[#fcf4e4] font-bold'
              : 'text-[#3a220f] hover:bg-[#8c6b44]/15 font-semibold'
          }`}
          title="Bật/tắt lưới tọa độ ô vuông (cạnh 250m, mốc phân vạch 1km và 5km)"
        >
          {showGrid && (
            <img src="/ink_stroke_1.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          <span className="relative z-10">Lưới Ô Vuông: {showGrid ? 'Bật' : 'Tắt'}</span>
        </button>

        {/* Nút Bật/Tắt Lớp phủ màu Địa Hình */}
        <button
          onClick={toggleTerrainOverlay}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer ${
            showTerrainOverlay
              ? 'text-[#fcf4e4] font-bold'
              : 'text-[#3a220f] hover:bg-[#8c6b44]/15 font-semibold'
          }`}
          title="Bật/tắt lớp phủ màu phân định địa hình trên từng ô lưới"
        >
          {showTerrainOverlay && (
            <img src="/ink_stroke_brown.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          <span className="relative z-10">Màu Địa Hình: {showTerrainOverlay ? 'Bật' : 'Tắt'}</span>
        </button>

        <div className="relative z-10 h-4 w-px bg-[#8c6b44]/40 mx-1" />

        {/* Nút Sửa Map chuyển từ TopBar xuống thanh điều khiển bản đồ bên dưới */}
        <button
          onClick={toggleEditMode}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1.5 font-bold ${
            isEditMode
              ? 'text-[#fcf4e4]'
              : 'text-[#6e380e] hover:bg-[#8c6b44]/15'
          }`}
          title="Bật/Tắt chế độ chỉnh sửa bản đồ & ranh giới địa hạt"
        >
          {isEditMode && (
            <img src="/ink_stroke_red.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          {isEditMode ? (
            <>
              <Check size={14} className="relative z-10 text-[#fef08a]" />
              <span className="relative z-10 text-[#fef08a]">Xong Sửa Map</span>
            </>
          ) : (
            <>
              <Edit3 size={14} className="relative z-10" />
              <span className="relative z-10">Sửa Map</span>
            </>
          )}
        </button>

        <div className="relative z-10 h-4 w-px bg-[#8c6b44]/40 mx-1" />

        {/* Nút Thước Thời Gian của Dev */}
        <button
          onClick={toggleTimelineWheel}
          className={`relative z-10 px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1.5 font-bold ${
            isTimelineWheelOpen
              ? 'text-[#fcf4e4]'
              : 'text-[#3a220f] hover:bg-[#8c6b44]/15'
          }`}
          title="Bật/Tắt Thước cuộn thời gian thử nghiệm (Tua nhanh từng ngày)"
        >
          {isTimelineWheelOpen && (
            <img src="/ink_stroke_1.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
          )}
          <Clock size={14} className="relative z-10" />
          <span className="relative z-10">Thước Thời Gian</span>
        </button>

        <div className="relative z-10 h-4 w-px bg-[#8c6b44]/40 mx-1" />

        {/* Nút Test Chiến Trận / Diễn Võ Trường của Dev */}
        <button
          onClick={toggleBattleTester}
          className="relative z-10 group px-3 py-1 rounded transition-transform hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5 font-bold"
          title="Mở Diễn Võ Trường: Tự do xây dựng & lưu đội hình, tùy chỉnh lực lượng quân Minh, vào test chiến trận ngay lập tức"
        >
          <img
            src="/ink_stroke_red.png"
            alt=""
            className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.45)] group-hover:brightness-110"
          />
          <Swords size={14} className="relative z-10 text-[#fef08a]" />
          <span className="relative z-10 text-[#fef08a]">Test Chiến Trận</span>
        </button>
      </div>
    </div>
  );
};
