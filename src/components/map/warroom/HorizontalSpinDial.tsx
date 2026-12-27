import React, { useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface HorizontalSpinDialProps {
  label?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (next: number) => void;
  formatValue?: (val: number) => string;
  pxPerStep?: number;
}

/**
 * Vòng xoay thước ngang (Horizontal Spin Dial) kéo chuột trái/phải hoặc lăn con lăn
 * để tùy chỉnh chính xác số quân tách nhánh hoặc thời gian hẹn bày trận.
 */
export const HorizontalSpinDial: React.FC<HorizontalSpinDialProps> = ({
  label,
  value,
  min,
  max,
  step,
  onChange,
  formatValue,
  pxPerStep = 14,
}) => {
  const dragRef = useRef<{ startX: number; startVal: number } | null>(null);

  const clampAndSnap = (raw: number): number => {
    const clamped = Math.max(min, Math.min(max, raw));
    const steps = Math.round((clamped - min) / step);
    const snapped = min + steps * step;
    return Number(Math.max(min, Math.min(max, snapped)).toFixed(4));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    dragRef.current = { startX: e.clientX, startVal: value };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    // Kéo sang trái (như xoay bánh xe số về bên phải) hoặc kéo sang phải đều mượt: kéo phải tăng, kéo trái giảm
    const deltaSteps = Math.round(dx / pxPerStep);
    const next = clampAndSnap(dragRef.current.startVal + deltaSteps * step);
    if (Math.abs(next - value) > 1e-6) {
      onChange(next);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const dir = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1;
    const next = clampAndSnap(value + dir * step);
    if (Math.abs(next - value) > 1e-6) {
      onChange(next);
    }
  };

  const stepIdx = Math.round((value - min) / step);
  const totalSteps = Math.max(1, Math.round((max - min) / step));
  const tickSpacing = 12;
  const visibleHalf = 9;
  const ticks: Array<{ idx: number; offsetPx: number; isMajor: boolean; valid: boolean }> = [];
  for (let d = -visibleHalf; d <= visibleHalf; d++) {
    const idx = stepIdx + d;
    ticks.push({
      idx,
      offsetPx: d * tickSpacing,
      isMajor: idx % 4 === 0,
      valid: idx >= 0 && idx <= totalSteps,
    });
  }

  const displayText = formatValue ? formatValue(value) : String(value);

  return (
    <div className="space-y-0.5 select-none">
      {label && (
        <div className="flex items-center justify-between text-[9.5px] font-bold text-[#5c3e23]">
          <span>{label}</span>
          <span className="font-mono font-black text-[#8b1d1d]">{displayText}</span>
        </div>
      )}

      <div className="flex items-center gap-1">
        <button
          type="button"
          data-plain-btn=""
          disabled={value <= min + 1e-6}
          onClick={() => onChange(clampAndSnap(value - step))}
          className="h-6 w-5 shrink-0 flex items-center justify-center rounded border border-[#8c6b44]/55 bg-[#efe2c6] text-[#3a220f] hover:bg-[#e3cfa6] disabled:opacity-35 cursor-pointer"
        >
          <ChevronLeft size={12} />
        </button>

        {/* Thanh trống thước xoay ngang */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          title="Kéo ngang hoặc cuộn chuột để xoay chọn giá trị"
          className="relative h-6 flex-1 overflow-hidden rounded border border-[#7c5c36] bg-gradient-to-b from-[#e4d2ad] via-[#fbf2dc] to-[#dcc497] shadow-inner cursor-ew-resize touch-none"
        >
          {/* Các vạch chia trượt theo giá trị */}
          <div className="absolute inset-0 pointer-events-none">
            {ticks.map((tk) =>
              tk.valid ? (
                <span
                  key={tk.idx}
                  style={{ left: `calc(50% + ${tk.offsetPx}px)` }}
                  className={`absolute bottom-0 -translate-x-1/2 rounded-t ${
                    tk.idx === stepIdx
                      ? 'h-4 w-[2px] bg-[#991b1b]'
                      : tk.isMajor
                      ? 'h-3 w-[1.5px] bg-[#5c3e23]/80'
                      : 'h-1.5 w-px bg-[#7c5c36]/55'
                  }`}
                />
              ) : null
            )}
          </div>

          {/* Kim chỉ tâm đỏ ở mép trên */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 w-0 h-0 border-l-[4px] border-r-[4px] border-t-[5px] border-l-transparent border-r-transparent border-t-[#991b1b]"
          />

          {/* Nhãn giá trị nếu không có label ngoài */}
          {!label && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="rounded bg-[#fcf4e4]/85 px-1.5 py-0 text-[9.5px] font-black text-[#261304] shadow-2xs">
                {displayText}
              </span>
            </div>
          )}

          {/* Đổ bóng mờ 2 mép tạo cảm giác vòng trụ tròn */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#5c3e23]/30 via-transparent to-[#5c3e23]/30"
          />
        </div>

        <button
          type="button"
          data-plain-btn=""
          disabled={value >= max - 1e-6}
          onClick={() => onChange(clampAndSnap(value + step))}
          className="h-6 w-5 shrink-0 flex items-center justify-center rounded border border-[#8c6b44]/55 bg-[#efe2c6] text-[#3a220f] hover:bg-[#e3cfa6] disabled:opacity-35 cursor-pointer"
        >
          <ChevronRight size={12} />
        </button>
      </div>
    </div>
  );
};
