import React from 'react';

export interface LevelCapTick {
  level: number;
  cap: number;
}

interface LevelCappedQuantitySliderProps {
  value: number;
  min?: number;
  currentLevel: number;
  levelCaps: LevelCapTick[];
  disabled?: boolean;
  lockedReason?: string;
  unitLabel?: string;
  onChange: (nextValue: number) => void;
}

export const LevelCappedQuantitySlider: React.FC<LevelCappedQuantitySliderProps> = ({
  value,
  min = 0,
  currentLevel,
  levelCaps,
  disabled = false,
  lockedReason,
  unitLabel = '',
  onChange,
}) => {
  const sorted = [...levelCaps].sort((a, b) => a.level - b.level);
  const maxOverall = Math.max(1, sorted[sorted.length - 1]?.cap ?? 1);
  const currentCap =
    sorted.reduce((best, t) => (t.level <= currentLevel ? t.cap : best), 0) ||
    Math.min(maxOverall, sorted[0]?.cap ?? maxOverall);
  const safeMin = Math.min(min, currentCap);
  const clampedValue = Math.max(safeMin, Math.min(currentCap, Math.round(value)));

  const valuePct = Math.min(100, Math.max(0, (clampedValue / maxOverall) * 100));
  const unlockedPct = Math.min(100, Math.max(0, (currentCap / maxOverall) * 100));

  return (
    <div className={`select-none ${disabled ? 'opacity-65' : ''}`}>
      <div className="relative pt-4 pb-1 px-1">
        {/* Nhãn mốc Cấp 1..4 phía trên các gạch chia */}
        <div className="relative h-3.5 mb-0.5">
          {sorted.map((tick) => {
            const pct = Math.min(100, Math.max(0, (tick.cap / maxOverall) * 100));
            const unlocked = tick.level <= currentLevel;
            return (
              <span
                key={tick.level}
                style={{ left: `${pct}%` }}
                className={`absolute top-0 text-[9px] font-black whitespace-nowrap ${
                  pct >= 94 ? '-translate-x-full' : pct <= 6 ? 'translate-x-0' : '-translate-x-1/2'
                } ${unlocked ? 'text-[#4a260a]' : 'text-[#8c6b44]/75'}`}
              >
                C{tick.level}:{tick.cap}
              </span>
            );
          })}
        </div>

        {/* Thanh trượt + gạch chia giới hạn theo cấp + nút tròn đen */}
        <div className="relative h-4 flex items-center">
          <div className="relative h-2 w-full rounded-full bg-stone-300/80 border border-[#8c6b44]/55 overflow-hidden">
            {/* Vùng đã mở khóa theo cấp hiện tại */}
            <div
              className="absolute inset-y-0 left-0 bg-[#efe0bf]"
              style={{ width: `${unlockedPct}%` }}
            />
            {/* Giá trị đang chọn */}
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-[#8c5828] to-[#8c2d19]"
              style={{ width: `${valuePct}%` }}
            />
          </div>

          {/* Gạch chia giới hạn các cấp */}
          {sorted.map((tick) => {
            const pct = Math.min(100, Math.max(0, (tick.cap / maxOverall) * 100));
            const unlocked = tick.level <= currentLevel;
            return (
              <span
                key={tick.level}
                style={{ left: `${pct}%` }}
                className={`pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[2px] h-3.5 ${
                  unlocked ? 'bg-[#261304]' : 'bg-[#6e4927]/55'
                }`}
              />
            );
          })}

          {/* Nút tròn đen điều chỉnh số lượng */}
          <div
            style={{ left: `${valuePct}%` }}
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-[#1a0d03] border-2 border-[#fff3db] shadow z-10"
          />

          <input
            type="range"
            min={0}
            max={maxOverall}
            value={clampedValue}
            disabled={disabled}
            aria-label={lockedReason || `Số lượng (${unitLabel || 'đơn vị'})`}
            onChange={(e) => {
              const raw = Math.round(Number(e.target.value));
              onChange(Math.max(safeMin, Math.min(currentCap, raw)));
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-20 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8c2d19]"
          />
        </div>
      </div>

      {lockedReason ? (
        <div className="text-[10px] font-bold text-[#8c2d19] text-right">{lockedReason}</div>
      ) : (
        <div className="flex items-center justify-between text-[10px] font-bold text-[#5c3e23]">
          <span>
            Chọn: <strong className="text-[#8c2d19]">{clampedValue}</strong> / {currentCap}
            {unitLabel ? ` ${unitLabel}` : ''}
          </span>
          <span className="text-[#6e4927]">Trần Cấp {sorted[sorted.length - 1]?.level}: {maxOverall}</span>
        </div>
      )}
    </div>
  );
};
