import React from 'react';
import type { CityNode, PlacedStructure } from '../../../types';
import type { PlacementMode, BaseRelocateMode } from '../../../store/uiStore';

interface PlacementControlBarProps {
  baseRelocateMode: BaseRelocateMode | null;
  placementMode: PlacementMode | null;
  cities: CityNode[];
  structures: PlacedStructure[];
  onCancelBaseRelocate: () => void;
  onCancelPlacement: () => void;
  onSetPlacementGridSize: (gridSize: number, farmTier?: 25 | 35 | 50) => void;
}

export const PlacementControlBar: React.FC<PlacementControlBarProps> = React.memo(({
  baseRelocateMode,
  placementMode,
  cities,
  structures,
  onCancelBaseRelocate,
  onCancelPlacement,
  onSetPlacementGridSize,
}) => {
  // 1. THANH ĐIỀU KHIỂN DI DỜI CĂN CỨ
  if (baseRelocateMode) {
    const cityName = cities.find(c => c.id === baseRelocateMode.baseId)?.name || '';
    return (
      <div className="absolute top-[84px] left-1/2 -translate-x-1/2 z-[1000] pointer-events-auto animate-in fade-in slide-in-from-top-4 duration-200 max-w-2xl w-[95vw] md:w-auto font-serif text-[#261304] filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.75)]">
        <div className="relative px-7 py-4 flex items-center justify-between gap-4">
          <img
            src="/parchment_torn_horizontal.png"
            alt="Giấy gió di dời căn cứ"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />
          <div className="relative z-10 flex items-center gap-3">
            <span className="text-2xl animate-bounce shrink-0">🚚</span>
            <div>
              <div className="font-serif font-black text-[#8c2d19] text-sm flex items-center gap-2">
                <span>Đang Di Dời: Căn Cứ {cityName}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#8c6b44]/15 text-[#5c3e23] border border-[#8c6b44]/40 font-bold">
                  Đất bằng / Rừng già / Núi non
                </span>
              </div>
              <div className="text-[11px] text-[#3a220f] mt-0.5 font-medium">
                Nhấp chuột trái vào bất kỳ ô đất nào trên bản đồ để lập doanh trại mới. (Tránh sông sâu &amp; vách đá).
              </div>
            </div>
          </div>

          <button
            onClick={onCancelBaseRelocate}
            className="relative z-10 group shrink-0 px-4 py-2 font-bold text-xs transition-transform hover:scale-105 active:scale-95 cursor-pointer whitespace-nowrap flex items-center gap-1.5"
          >
            <img
              src="/ink_stroke_red.png"
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
            />
            <span className="relative z-10 text-[#fcf4e4]">✕</span>
            <span className="relative z-10 text-[#fcf4e4]">HỦY BỎ (ESC)</span>
          </button>
        </div>
      </div>
    );
  }

  // 2. THANH ĐIỀU KHIỂN CHẾ ĐỘ XÂY DỰNG & DI DỜI CÔNG TRÌNH
  if (placementMode) {
    const isRelocating = Boolean(placementMode.relocateStructureId);
    const relocatingStructure = isRelocating ? structures.find(s => s.id === placementMode.relocateStructureId) : null;
    const isFarm = placementMode.type === 'farm';
    const currentGridSize = placementMode.gridSize || (isFarm ? 5 : 3);

    return (
      <div className="absolute top-[84px] left-1/2 -translate-x-1/2 z-[1000] w-[95vw] max-w-2xl animate-in fade-in slide-in-from-top-4 pointer-events-auto font-serif text-[#261304] filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.75)]">
        <div className="relative px-7 py-4 flex items-center justify-between gap-4">
          <img
            src="/parchment_torn_horizontal.png"
            alt="Giấy gió xây dựng"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />
          <div className="relative z-10 flex items-center gap-3">
            <span className="w-8 h-8 shrink-0 flex items-center justify-center">
              {isRelocating ? (
                <span className="text-2xl animate-bounce">🚚</span>
              ) : (
                <img
                  src={isFarm ? '/icons/structure_farm.png' : '/icons/structure_forge.png'}
                  alt="Công trình"
                  className="w-8 h-8 object-contain filter drop-shadow-md"
                />
              )}
            </span>
            <div>
              <div className="font-serif font-black text-[#8c2d19] text-sm flex items-center gap-2 flex-wrap">
                <span>
                  {isRelocating 
                    ? `Đang Di Dời: ${relocatingStructure?.name || 'Công trình'}`
                    : `Chế Độ Xây Dựng: ${isFarm ? 'Ruộng Lúa Nước' : 'Lò Rèn Bí Mật (3x3)'}`
                  }
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#8c6b44]/15 text-[#5c3e23] border border-[#8c6b44]/40 font-bold">
                  {isFarm ? 'Đất Đồng Bằng' : 'Tránh Sông & Vách đá'}
                </span>

                {/* Chọn 3 mốc quy mô Ruộng (5x5, 6x6, 7x7) */}
                {isFarm && !isRelocating && (
                  <div className="flex items-center gap-1.5 ml-1">
                    {[
                      { size: 5, workers: 25 as const, label: '5x5 (25 người)' },
                      { size: 6, workers: 35 as const, label: '6x6 (35 người)' },
                      { size: 7, workers: 50 as const, label: '7x7 (50 người)' },
                    ].map(tier => {
                      const isSelected = (placementMode.gridSize || 5) === tier.size;
                      return (
                        <button
                          key={tier.size}
                          type="button"
                          onClick={() => onSetPlacementGridSize(tier.size, tier.workers)}
                          className={`relative px-2 py-0.5 rounded text-[11px] font-serif font-bold transition cursor-pointer ${
                            isSelected
                              ? 'text-[#fcf4e4]'
                              : 'bg-[#8c6b44]/15 text-[#3a220f] hover:bg-[#8c6b44]/25 border border-[#8c6b44]/40'
                          }`}
                        >
                          {isSelected && (
                            <img src="/ink_stroke_1.png" alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" />
                          )}
                          <span className="relative z-10">{tier.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="text-[11px] text-[#3a220f] mt-0.5 font-medium">
                Di chuyển chuột để xem khung {currentGridSize}x{currentGridSize} ô (xanh = hợp lệ không trùng). Bấm chuột trái để cắm mốc xây.
              </div>
            </div>
          </div>

          <button
            onClick={onCancelPlacement}
            className="relative z-10 group shrink-0 px-4 py-2 font-bold text-xs transition-transform hover:scale-105 active:scale-95 cursor-pointer whitespace-nowrap flex items-center gap-1.5"
          >
            <img
              src="/ink_stroke_red.png"
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
            />
            <span className="relative z-10 text-[#fcf4e4]">✕</span>
            <span className="relative z-10 text-[#fcf4e4]">HỦY BỎ (ESC)</span>
          </button>
        </div>
      </div>
    );
  }

  return null;
});

PlacementControlBar.displayName = 'PlacementControlBar';
