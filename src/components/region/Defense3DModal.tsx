import React, { useEffect, useState } from 'react';
import { Shield, ShieldAlert, Trophy } from 'lucide-react';
import type { DefenseBattleState, RegionCombatUnit } from '../../types/region';
import { deployDefenseReserve, stepDefenseBattle } from '../../utils/defenseCombatEngine';
import { Region3DCanvas } from './Region3DCanvas';

interface Defense3DModalProps {
  initialState: DefenseBattleState;
  onComplete: (finalState: DefenseBattleState) => void;
}

export const Defense3DModal: React.FC<Defense3DModalProps> = ({ initialState, onComplete }) => {
  const [battle, setBattle] = useState<DefenseBattleState>(initialState);
  const [reserveType, setReserveType] = useState<RegionCombatUnit['unitType']>('swordsman');

  useEffect(() => {
    if (battle.status !== 'fighting') return;
    const id = window.setInterval(() => {
      setBattle((prev) => stepDefenseBattle(prev, 0.15));
    }, 150);
    return () => clearInterval(id);
  }, [battle.status]);

  const handleClickCell = (col: number, row: number) => {
    if (battle.status !== 'fighting') return;
    setBattle((prev) => deployDefenseReserve(prev, reserveType, col, row));
  };

  const isEnded = battle.status !== 'fighting';

  return (
    <div className="fixed inset-0 z-[2650] bg-[#dbe6d5] font-serif">
      <Region3DCanvas
        layout={battle.layout}
        units={battle.units}
        onClickCell={handleClickCell}
      />

      <div className="pointer-events-none fixed inset-x-0 top-[82px] z-50 flex justify-between px-4">
        <div className="pointer-events-auto relative px-5 py-3 text-[#261304] filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)] max-w-xl">
          <img
            src="/parchment_torn_horizontal.png"
            alt="Phòng thủ căn cứ"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />
          <div className="relative z-10">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-[#8c2d19]" />
              <h2 className="text-base font-black text-[#261304]">Phòng Thủ Căn Cứ: {battle.cityName}</h2>
            </div>
            <p className="mt-0.5 text-xs text-[#3a220f]">
              Quân Minh đang tấn công! Click vào trong căn cứ để tung quân dự bị tiếp ứng.
            </p>
          </div>
        </div>
      </div>

      {!isEnded ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center">
          <div className="pointer-events-auto relative px-6 py-3 flex items-center gap-2.5 filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)]">
            <img
              src="/parchment_torn_horizontal.png"
              alt="Thanh điều quân dự bị"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            {(['swordsman', 'spearman', 'archer', 'cavalry', 'elephant'] as const)
              .filter((t) => t === 'swordsman' || t === 'spearman' || t === 'archer' || (battle.reservePool[t] || 0) > 0)
              .map((t) => {
              const count = battle.reservePool[t] || 0;
              const isSelected = reserveType === t;
              const labelMap: Record<typeof t, string> = {
                swordsman: 'Đao Binh',
                spearman: 'Thương Binh',
                archer: 'Cung Thủ',
                cavalry: 'Kỵ Binh',
                elephant: 'Tượng Binh',
              };
              return (
                <button
                  key={t}
                  disabled={count <= 0}
                  onClick={() => setReserveType(t)}
                  className={`relative z-10 rounded-lg border px-3.5 py-2 text-xs font-bold cursor-pointer transition disabled:opacity-40 ${
                    isSelected
                      ? 'border-[#8c2d19] bg-[#8c2d19] text-[#fcf4e4] shadow'
                      : 'border-[#8c6b44]/40 bg-[#f7eed8]/80 text-[#261304] hover:bg-[#e7d09c]'
                  }`}
                >
                  {labelMap[t]} ({count})
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="fixed inset-0 z-[2660] flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 select-none">
          <div className="relative w-full max-w-md text-center text-[#261304] filter drop-shadow-[0_20px_40px_rgba(0,0,0,0.85)]">
            <img
              src="/parchment_torn_panel.png"
              alt="Tổng kết phòng thủ"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <div className="relative z-10 p-8">
              {battle.status === 'victory' ? (
                <Trophy className="mx-auto h-12 w-12 text-[#15803d]" />
              ) : (
                <ShieldAlert className="mx-auto h-12 w-12 text-[#8c2d19]" />
              )}
              <h3 className="mt-3 text-xl font-black text-[#261304]">
                {battle.status === 'victory' ? 'Giữ Vững Căn Cứ!' : 'Đại Bản Doanh Đã Bị Đánh Nát!'}
              </h3>
              <p className="mt-1.5 text-sm text-[#3a220f]">
                {battle.status === 'victory'
                  ? 'Quân Minh đã bị đẩy lùi khỏi vùng đất nghĩa quân.'
                  : 'Căn cứ thất thủ! Nghĩa quân buộc phải di dời sang địa bàn mới.'}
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
                <span className="relative z-10 text-[#fcf4e4]">Xác nhận</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
