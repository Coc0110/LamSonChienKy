import React from 'react';
import { TERRAIN_DEFINITIONS } from '../../../data/terrainData';
import { getGridTerrain, cellToCoord } from '../../../data/terrainGrid';
import type { TerrainType } from '../../../types/terrain';

const TERRAIN_ICONS: Record<TerrainType, string> = {
  plains: '🌾',
  forest: '🌲',
  mountain: '⛰️',
  cliff: '🧗',
  swamp: '💧',
  water: '🌊',
};

interface TerrainInspectHUDProps {
  showGrid: boolean;
  hoveredCell: { col: number; row: number } | null;
  placementMode: any;
  isEditMode: boolean;
}

export const TerrainInspectHUD: React.FC<TerrainInspectHUDProps> = React.memo(({
  showGrid,
  hoveredCell,
  placementMode,
  isEditMode,
}) => {
  if (!showGrid || !hoveredCell || placementMode || isEditMode) {
    return null;
  }

  const terrainType = getGridTerrain(hoveredCell.col, hoveredCell.row);
  const terrain = TERRAIN_DEFINITIONS[terrainType];
  const { centerX, centerY } = cellToCoord(hoveredCell.col, hoveredCell.row);

  const speedText = terrainType === 'water' ? 'Không thể qua (sông nước)'
    : terrainType === 'cliff' ? 'Vách đá (-80% tốc độ)'
    : terrainType === 'swamp' ? 'Đầm lầy (-65% tốc độ)'
    : terrainType === 'mountain' ? 'Núi cao (-55% tốc độ)'
    : terrainType === 'forest' ? 'Rừng già (-30% tốc độ)'
    : 'Đồng bằng (100% tốc độ)';

  const tacticalText = terrainType === 'forest' ? '🌲 Phục kích & ẩn nấp: +40%'
    : terrainType === 'mountain' ? '⛰️ Phòng thủ & chốt chặn: +50%'
    : terrainType === 'swamp' ? '💧 Bẫy sa lầy kỵ binh: +35%'
    : terrainType === 'cliff' ? '🧗 Hẻm núi hiểm trở'
    : terrainType === 'plains' ? '🌾 Đất màu mỡ mở đồn điền'
    : '🌊 Dòng nước sông Mã tự nhiên';

  return (
    <div className="absolute bottom-16 left-3 z-[890] pointer-events-none animate-in fade-in slide-in-from-bottom-2 duration-150 filter drop-shadow-[0_10px_20px_rgba(0,0,0,0.7)]">
      <div className="relative px-4 py-3 text-[#261304] font-serif text-xs min-w-[250px]">
        <img
          src="/parchment_torn_panel.png"
          alt="Giấy gió địa hình"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />
        <div className="relative z-10">
          <div className="flex items-center justify-between pb-1 mb-1.5 border-b border-[#8c6b44]/35">
            <span className="font-serif font-black text-[#261304] flex items-center gap-1.5">
              <span className="text-base">{TERRAIN_ICONS[terrainType]}</span>
              {terrain.name}
            </span>
            <span className="font-mono text-[10px] text-[#6e380e] bg-black/[0.06] px-1.5 py-0.5 rounded font-bold">
              Ô [{hoveredCell.col}, {hoveredCell.row}] • {centerX.toFixed(1)}%, {centerY.toFixed(1)}%
            </span>
          </div>
          <div className="space-y-1 text-[11px]">
            <div className="flex items-center justify-between text-[#3a220f]">
              <span className="text-[#6e4927]">Hành quân:</span>
              <span className="font-bold text-[#8c2d19]">{speedText}</span>
            </div>
            <div className="text-[11px] text-[#15803d] font-bold">
              {tacticalText}
            </div>
            <div className="pt-1 flex gap-2 text-[10px] text-[#5c3e23] border-t border-[#8c6b44]/25 font-semibold">
              <span>Ruộng: {terrainType === 'plains' ? '🟢 Khả dụng' : '🔴 Cấm'}</span>
              <span>Lò rèn: {terrainType !== 'water' && terrainType !== 'cliff' ? '🟢 Khả dụng' : '🔴 Cấm'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});

TerrainInspectHUD.displayName = 'TerrainInspectHUD';
