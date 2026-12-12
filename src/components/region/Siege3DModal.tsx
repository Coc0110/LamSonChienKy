import React, { useEffect, useState } from 'react';
import { Flame, ShieldAlert, Swords, Trophy, X } from 'lucide-react';
import type { RegionCombatUnit, SiegeBattleState } from '../../types/region';
import { deploySiegeUnit, isValidSiegeDeployCell, stepSiegeBattle } from '../../utils/siegeCombatEngine';
import { Region3DCanvas } from './Region3DCanvas';

interface Siege3DModalProps {
  initialState: SiegeBattleState;
  onComplete: (finalState: SiegeBattleState) => void;
  onClose: (liveBattle?: SiegeBattleState) => void;
}

const UNIT_LABELS: Array<{ key: RegionCombatUnit['unitType']; label: string }> = [
  { key: 'swordsman', label: 'Đao Binh' },
  { key: 'spearman', label: 'Thương Binh' },
  { key: 'archer', label: 'Cung Thủ' },
  { key: 'cavalry', label: 'Kỵ Binh' },
  { key: 'elephant', label: 'Tượng Binh' },
];

export const Siege3DModal: React.FC<Siege3DModalProps> = ({
  initialState,
  onComplete,
  onClose,
}) => {
  const [battle, setBattle] = useState<SiegeBattleState>(initialState);
  const [selectedDeployType, setSelectedDeployType] = useState<RegionCombatUnit['unitType']>('swordsman');

  useEffect(() => {
    if (battle.status !== 'fighting') return;
    const id = window.setInterval(() => {
      setBattle((prev) => stepSiegeBattle(prev, 0.15));
    }, 150);
    return () => clearInterval(id);
  }, [battle.status]);

  const handleClickCell = (col: number, row: number) => {
    if (battle.status === 'victory' || battle.status === 'defeat') return;
    if (!isValidSiegeDeployCell(col, row, battle.layout.gridSize)) return;
    setBattle((prev) => deploySiegeUnit(prev, selectedDeployType, col, row));
  };

  const isEnded = battle.status === 'victory' || battle.status === 'defeat';

  return (
    <div className="fixed inset-0 z-[2650] bg-[#dbe6d5] font-serif">
      <Region3DCanvas
        layout={battle.layout}
        isEnemy
        units={battle.units}
        deployZoneHighlight={!isEnded}
        onClickCell={handleClickCell}
      />

      {/* Top HUD */}
      <div className="pointer-events-none fixed inset-x-0 top-[82px] z-50 flex items-start justify-between px-4 gap-3">
        <div className="pointer-events-auto relative px-5 py-3 text-[#261304] filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)]">
          <img
            src="/parchment_torn_horizontal.png"
            alt="Công thành"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />
          <div className="relative z-10">
            <div className="flex items-center gap-2">
              <Flame className="h-5 w-5 text-[#8c2d19]" />
              <h2 className="text-base font-black text-[#261304]">Công Thành 3D: {battle.targetCityName}</h2>
            </div>
            <div className="mt-1 flex items-center gap-4 text-xs text-[#3a220f]">
              <span>Phá hủy: <strong className="text-[#8c2d19]">{battle.destructionPercent}%</strong></span>
              <span>Chiến lợi phẩm: <strong>{battle.lootFood}L · {battle.lootWeapons}K · {battle.lootGold}V</strong></span>
            </div>
          </div>
        </div>

        <button
          onClick={() => onClose(battle)}
          className="pointer-events-auto relative group px-4 py-2 text-xs font-bold flex items-center gap-1.5 transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        >
          <img
            src="/ink_stroke_1.png"
            alt=""
            className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-125"
          />
          <X className="h-4 w-4 relative z-10 text-[#fef08a]" />
          <span className="relative z-10 text-[#fcf4e4]">Rút quân</span>
        </button>
      </div>

      {/* Bottom Deploy Bar */}
      {!isEnded ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2">
          <div className="relative px-5 py-1.5 text-xs font-bold text-[#261304] filter drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)]">
            <img
              src="/parchment_torn_horizontal.png"
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <span className="relative z-10">
              Chọn binh chủng rồi click vào vùng viền cam ngoài thành để thả quân công phá
            </span>
          </div>
          <div className="pointer-events-auto relative px-6 py-3 flex items-center gap-2 filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)]">
            <img
              src="/parchment_torn_horizontal.png"
              alt="Thanh chọn binh chủng công thành"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            {UNIT_LABELS.map((u) => {
              const count = battle.deployPool[u.key] || 0;
              const active = selectedDeployType === u.key;
              return (
                <button
                  key={u.key}
                  disabled={count <= 0}
                  onClick={() => setSelectedDeployType(u.key)}
                  className={`relative z-10 flex flex-col items-center rounded-lg border px-3.5 py-2 text-xs font-bold cursor-pointer transition disabled:opacity-40 ${
                    active
                      ? 'border-[#8c2d19] bg-[#8c2d19] text-[#fcf4e4] shadow'
                      : 'border-[#8c6b44]/40 bg-[#f7eed8]/80 text-[#261304] hover:bg-[#e7d09c]'
                  }`}
                >
                  <span>{u.label}</span>
                  <span className={`text-[11px] ${active ? 'text-[#fef08a]' : 'text-[#5c3e23]'}`}>Còn {count}</span>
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
              alt="Tổng kết công thành"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <div className="relative z-10 p-8">
              {battle.status === 'victory' ? (
                <Trophy className="mx-auto h-12 w-12 text-[#8c5828]" />
              ) : (
                <ShieldAlert className="mx-auto h-12 w-12 text-[#8c2d19]" />
              )}
              <h3 className="mt-3 text-xl font-black text-[#261304]">
                {battle.status === 'victory' ? 'Hạ Thành Thắng Lợi!' : 'Công Thành Thất Bại'}
              </h3>
              <p className="mt-1.5 text-sm text-[#3a220f]">
                Mức phá hủy: <strong>{battle.destructionPercent}%</strong> · Thu được{' '}
                <strong>{battle.lootFood}</strong> lương, <strong>{battle.lootWeapons}</strong> binh khí,{' '}
                <strong>{battle.lootGold}</strong> vàng.
              </p>
              <button
                onClick={() => onComplete(battle)}
                className="relative group mt-5 inline-flex items-center gap-2 px-7 py-2.5 text-sm font-bold transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                <img
                  src="/ink_stroke_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                />
                <Swords className="h-4 w-4 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4]">Xác nhận &amp; Quay lại bản đồ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
