import React, { useEffect, useMemo, useState } from 'react';
import { Compass, ShieldAlert, Trophy } from 'lucide-react';
import type { AmbushBattleState, BaseBuilding, RegionCombatUnit, RegionLayout } from '../../types/region';
import { stepAmbushBattle } from '../../utils/ambushCombatEngine';
import { Region3DCanvas } from './Region3DCanvas';

interface Ambush3DModalProps {
  initialState: AmbushBattleState;
  onComplete: (finalState: AmbushBattleState) => void;
  onRetreatToDefense?: (liveBattle?: AmbushBattleState) => void;
}

export const Ambush3DModal: React.FC<Ambush3DModalProps> = ({ initialState, onComplete, onRetreatToDefense }) => {
  const [battle, setBattle] = useState<AmbushBattleState>(initialState);

  const emptyLayout: RegionLayout = useMemo(
    () => ({
      cityId: battle.id,
      gridSize: battle.gridSize,
      terrainSeed: 1,
      buildings: [],
    }),
    [battle.id, battle.gridSize]
  );

  useEffect(() => {
    if (battle.status !== 'fighting') return;
    const id = window.setInterval(() => {
      setBattle((prev) => stepAmbushBattle(prev, 0.15));
    }, 150);
    return () => clearInterval(id);
  }, [battle.status]);

  const handleClickCell = (
    col: number,
    row: number,
    _b: BaseBuilding | null,
    unit: RegionCombatUnit | null
  ) => {
    if (battle.status !== 'fighting') return;
    if (unit && unit.faction === 'lam_son') {
      setBattle((prev) => ({ ...prev, selectedUnitId: unit.id }));
      return;
    }
    if (battle.selectedUnitId) {
      setBattle((prev) => ({
        ...prev,
        moveTargets: {
          ...prev.moveTargets,
          [prev.selectedUnitId!]: { x: col + 0.5, z: row + 0.5 },
        },
      }));
    }
  };

  const isEnded = battle.status !== 'fighting';

  return (
    <div className="fixed inset-0 z-[2650] bg-[#dbe6d5] font-serif">
      <Region3DCanvas
        layout={emptyLayout}
        units={battle.units}
        blockedTiles={battle.blockedTiles}
        exitZone={battle.exitZone}
        selectedUnitId={battle.selectedUnitId}
        onClickCell={handleClickCell}
      />

      <div className="pointer-events-none fixed inset-x-0 top-[82px] z-50 flex justify-between items-start px-4 gap-3">
        <div className="pointer-events-auto relative px-5 py-3 text-[#261304] filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)] max-w-xl">
          <img
            src="/parchment_torn_horizontal.png"
            alt="Chiến báo phục kích"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />
          <div className="relative z-10">
            <div className="flex items-center gap-2">
              <Compass className="h-5 w-5 text-[#8c2d19]" />
              <h2 className="text-base font-black text-[#261304]">Phục Kích Ngoài Đồng — {battle.districtName}</h2>
            </div>
            <p className="mt-0.5 text-xs text-[#3a220f]">
              Click chọn cánh quân Lam Sơn rồi click lên đường mòn để điều quân phá vây tới vùng xanh phía Bắc hoặc tiêu diệt hết quân Minh.
            </p>
          </div>
        </div>
        {!isEnded && onRetreatToDefense && (
          <button
            onClick={() => onRetreatToDefense(battle)}
            className="pointer-events-auto relative group self-start px-5 py-2.5 text-xs font-bold transition-transform hover:scale-105 active:scale-95 cursor-pointer shrink-0"
          >
            <img
              src="/ink_stroke_red.png"
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
            />
            <span className="relative z-10 text-[#fcf4e4]">Rút về Cố Thủ trong thành</span>
          </button>
        )}
      </div>

      {isEnded && (
        <div className="fixed inset-0 z-[2660] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 select-none">
          <div className="relative w-full max-w-md text-center text-[#261304] filter drop-shadow-[0_20px_40px_rgba(0,0,0,0.85)]">
            <img
              src="/parchment_torn_panel.png"
              alt="Tổng kết phục kích"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <div className="relative z-10 p-8">
              {battle.status === 'defeat' ? (
                <ShieldAlert className="mx-auto h-12 w-12 text-[#8c2d19]" />
              ) : (
                <Trophy className="mx-auto h-12 w-12 text-[#15803d]" />
              )}
              <h3 className="mt-3 text-xl font-black text-[#261304]">
                {battle.status === 'victory'
                  ? 'Đại Phá Ổ Phục Kích!'
                  : battle.status === 'escaped'
                  ? 'Phá Vây Thành Công!'
                  : 'Toàn Quân Bị Đánh Tan'}
              </h3>
              <p className="mt-1.5 text-sm text-[#3a220f]">
                {battle.status === 'defeat'
                  ? 'Đạo quân không thể vượt qua vòng vây quân Minh.'
                  : battle.status === 'escaped'
                    ? 'Nghĩa quân phá vây rút lui thành công; quân Minh vẫn còn lực lượng tại thực địa.'
                    : 'Nghĩa quân làm chủ chiến trường và tiếp tục chiến dịch.'}
              </p>
              <button
                onClick={() => onComplete(battle)}
                className="relative group mt-5 px-7 py-2.5 text-sm font-bold transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <img
                  src="/ink_stroke_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                />
                <span className="relative z-10 text-[#fcf4e4]">Tiếp tục chiến dịch</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
