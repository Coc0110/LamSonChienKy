import React from 'react';
import { useGameStore } from '../../../store/gameStore';
import { getCanhGioInfo } from '../../../utils/timelineUtils';

export const TimeSpeedControls: React.FC = React.memo(() => {
  const day = useGameStore(state => state.day);
  const month = useGameStore(state => state.month);
  const year = useGameStore(state => state.year);
  const canhHour = useGameStore(state => state.canhHour);
  const timeMode = useGameStore(state => state.timeMode);
  const previousActiveTimeMode = useGameStore(state => state.previousActiveTimeMode);
  const togglePause = useGameStore(state => state.togglePause);

  const currentCanh = getCanhGioInfo(canhHour);
  const isHourActive = timeMode === 'hour' || (timeMode === 'pause' && previousActiveTimeMode === 'hour');
  const isNight = isHourActive && (canhHour >= 0 && canhHour <= 2);

  return (
    // Chiều rộng gọn gàng để vừa vặn trên cả màn hình 1280px
    <div className={`relative z-10 ${isHourActive ? 'w-[185px] 2xl:w-[235px]' : 'w-[125px] 2xl:w-[155px]'} shrink-0 flex items-center pr-1 select-none transition-all duration-300`}>
      <button 
        type="button"
        onClick={togglePause}
        className="relative z-10 flex items-center gap-1.5 py-0.5 px-0.5 rounded transition-transform text-left cursor-pointer hover:scale-[1.02] active:scale-98 w-full"
        title={
          timeMode === 'pause'
            ? "Dòng thời gian đang Tạm Ngưng · Nhấp vào để tiếp tục chạy"
            : "Nhấp vào ô thời gian để Tạm Ngưng"
        }
      >
        {/* Đồng hồ cát */}
        <div className="relative w-5 h-5 xl:w-6 xl:h-6 shrink-0 flex items-center justify-center">
          <img
            src="/icons/hourglass.png"
            alt="Đồng hồ cát"
            style={{
              transform: `rotate(${((day % 2) * 180)}deg)`,
              transition: 'transform 0.6s cubic-bezier(0.4, 0, 0.2, 1)',
            }}
            className={`w-full h-full object-contain filter drop-shadow-[0_1px_2px_rgba(0,0,0,0.4)] ${
              timeMode === 'pause'
                ? 'opacity-70 saturate-50 drop-shadow-[0_0_6px_rgba(56,189,248,0.7)]' 
                : timeMode === 'hour'
                ? 'drop-shadow-[0_0_8px_rgba(239,68,68,0.9)] animate-pulse'
                : 'drop-shadow-[0_0_4px_rgba(245,158,11,0.6)]'
            }`}
          />
        </div>

        {/* Khung chữ ngày tháng & Canh Giờ */}
        <div className="font-serif font-black text-xs xl:text-sm tracking-tight text-[#fef2d6] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)] flex items-center gap-1.5 whitespace-nowrap">
          <span>
            {day}/{month}/{year}
          </span>
          {isHourActive && (
            <span className={`text-[11px] xl:text-xs font-black ${isNight ? 'text-cyan-200' : 'text-amber-200'}`}>
              · {currentCanh.name}
            </span>
          )}
        </div>
      </button>
    </div>
  );
});

TimeSpeedControls.displayName = 'TimeSpeedControls';
