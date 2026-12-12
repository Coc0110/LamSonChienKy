import React, { useState } from 'react';
import { ArrowUp, Move, RefreshCw, UserMinus, Wrench } from 'lucide-react';
import type { General } from '../../types';
import type { BaseBuilding } from '../../types/region';
import {
  BASE_BUILDING_CATALOG,
  buildingSupportsSupervisor,
  getBuildingRepairCost,
  getSupervisorBuildingBuff,
  getUpgradeCost,
} from '../../data/regionBuildings';
import { EmptyGeneralCardSlot, GeneralCardTile } from '../generals/GeneralCardTile';

export interface BuildingPrimaryActionSpec {
  label: string;
  disabled?: boolean;
  tone?: 'crimson' | 'emerald' | 'amber' | 'neutral';
  onClick: () => void;
}

interface BuildingDetailFrameProps {
  building: BaseBuilding;
  isScout: boolean;
  supervisor: General | null;
  onPickSupervisor: () => void;
  onRemoveSupervisor: () => void;
  onUpgradeBuilding: (buildingId: string) => void;
  onRepairBuilding: (buildingId: string) => void;
  onStartMoveBuilding: () => void;
  onClose: () => void;
  primaryAction?: BuildingPrimaryActionSpec | null;
  passiveStatusNote?: string;
  children: React.ReactNode;
}

export const BuildingDetailFrame: React.FC<BuildingDetailFrameProps> = ({
  building,
  isScout,
  supervisor,
  onPickSupervisor,
  onRemoveSupervisor,
  onUpgradeBuilding,
  onRepairBuilding,
  onStartMoveBuilding,
  onClose,
  primaryAction,
  passiveStatusNote,
  children,
}) => {
  const spec = BASE_BUILDING_CATALOG[building.type];
  const lv = Math.max(1, building.level || 1);
  const maxLv = Math.max(1, spec.maxLevel);
  const isMax = lv >= maxLv;
  const isBusy = building.status === 'building' || building.status === 'upgrading';
  const isDamaged = building.hp < building.maxHp;
  const upgradeCost = getUpgradeCost(building.type, building.level);
  const supportsSupervisor = !isScout && buildingSupportsSupervisor(building.type);
  const buff = supportsSupervisor ? getSupervisorBuildingBuff(building.type, supervisor) : null;

  const [previewLevel, setPreviewLevel] = useState<number | null>(null);
  const shownLevel = previewLevel ?? lv;
  const dotPercent =
    maxLv <= 1 ? 50 : Math.min(100, Math.max(0, ((lv - 1) / (maxLv - 1)) * 100));

  const primaryToneClass =
    primaryAction?.tone === 'emerald'
      ? 'bg-emerald-700 hover:bg-emerald-800 text-white border-emerald-900'
      : primaryAction?.tone === 'amber'
      ? 'bg-[#8c5828] hover:bg-[#6e421a] text-[#fff3db] border-[#5a3210]'
      : primaryAction?.tone === 'neutral'
      ? 'bg-[#5c3e23] hover:bg-[#4a260a] text-[#fff3db] border-[#3a220f]'
      : 'bg-[#8c2d19] hover:bg-[#6e1e0d] text-[#fff3db] border-[#581609]';

  return (
    <div className="relative z-10 flex flex-col h-full min-h-0">
      {/* Header gọn: Tên công trình + Cấp/HP + Di dời (không có nút Phá hủy) + Đóng */}
      <div className="flex items-center justify-between border-b border-[#8c6b44]/35 pb-2 mb-2.5 shrink-0 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="text-lg font-black text-[#4a260a] tracking-wide truncate">
            {spec.name}
          </h3>
          <span className="shrink-0 rounded-full bg-[#8c6b44]/15 border border-[#8c6b44]/35 px-2.5 py-0.5 text-xs font-bold text-[#6e380e]">
            Cấp {lv}/{maxLv}
          </span>
          <span
            className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
              isDamaged
                ? 'bg-[#8c2d19]/15 border-[#8c2d19]/40 text-[#8c2d19]'
                : 'bg-emerald-700/10 border-emerald-700/30 text-emerald-900'
            }`}
          >
            HP {building.hp}/{building.maxHp}
          </span>
          {isBusy && (
            <span className="shrink-0 text-xs font-semibold text-[#8c2d19]">
              (Còn {building.buildDaysRemaining} ngày)
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isScout && (
            <button
              type="button"
              onClick={onStartMoveBuilding}
              className="flex items-center gap-1 rounded-lg border border-[#8c6b44]/45 bg-[#f7eed8]/85 px-2.5 py-1 text-[11px] font-bold text-[#3a220f] hover:bg-[#f4e4bc] cursor-pointer"
              title="Di dời vị trí công trình"
            >
              <Move className="h-3.5 w-3.5" />
              Di dời
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="rounded-lg px-2 py-1 text-sm font-black text-[#6e4927] hover:text-[#261304] hover:bg-[#8c6b44]/15 cursor-pointer"
          >
            ✕
          </button>
        </div>
      </div>

      {/* Thân chia 2 cột đúng mẫu: Trái (Thẻ Tướng + Buff + Đổi) | Phải (Thang cấp + 3 hàng + Nâng cấp & Bắt đầu/Dừng) */}
      <div
        className={`flex-1 min-h-0 grid gap-3 ${
          supportsSupervisor ? 'grid-cols-1 md:grid-cols-[215px_1fr]' : 'grid-cols-1'
        }`}
      >
        {supportsSupervisor && buff && (
          <div className="rounded-xl border-2 border-[#7c5c36]/55 bg-[#f7eed8]/85 p-2.5 flex flex-col justify-between gap-2 min-h-0">
            {/* Khung 1: Thẻ tướng */}
            <div className="rounded-lg border border-[#8c6b44]/35 bg-[#efe0bf]/60 py-2 px-2 flex flex-col items-center justify-center shrink-0">
              {supervisor ? (
                <GeneralCardTile
                  general={supervisor}
                  size="sm"
                  onClick={onPickSupervisor}
                />
              ) : (
                <EmptyGeneralCardSlot
                  size="sm"
                  label="Cắt cử Tướng"
                  onClick={onPickSupervisor}
                />
              )}
            </div>

            {/* Khung 2: Buff dựa theo chỉ số của tướng */}
            <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar rounded-lg border border-[#8c6b44]/35 bg-white/45 p-2 text-left flex flex-col justify-center gap-1">
              <div className="flex items-center justify-between border-b border-[#8c6b44]/20 pb-1">
                <span className="text-[10px] font-black uppercase tracking-wider text-[#6e4927]">
                  Bổ Trợ ({buff.statLabel})
                </span>
                {supervisor && (
                  <span className="rounded bg-[#8c2d19]/15 px-1.5 py-0.5 text-[10px] font-black text-[#8c2d19]">
                    {buff.statLabel}: {buff.statValue}
                  </span>
                )}
              </div>
              {supervisor && buff.summaryLines.length > 0 ? (
                <ul className="space-y-1 text-[11px] font-bold text-[#261304] leading-snug pt-0.5">
                  {buff.summaryLines.map((line) => (
                    <li key={line} className="text-emerald-900">
                      • {line}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] text-[#5c3e23] leading-snug italic pt-0.5">
                  {buff.emptyHint}
                </p>
              )}
            </div>

            {/* Khung 3: Nút Đổi / Gỡ tướng */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onPickSupervisor}
                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg border border-[#8c6b44]/55 bg-[#8c5828] py-2 text-xs font-black text-[#fff3db] hover:bg-[#6e421a] cursor-pointer shadow-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {supervisor ? 'Đổi' : 'Cắt cử'}
              </button>
              {supervisor && (
                <button
                  type="button"
                  onClick={onRemoveSupervisor}
                  title="Rút tướng khỏi công trình"
                  className="rounded-lg border border-[#8c2d19]/40 bg-[#8c2d19]/12 px-2.5 py-2 text-xs font-bold text-[#8c2d19] hover:bg-[#8c2d19]/20 cursor-pointer"
                >
                  <UserMinus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Cột phải */}
        <div className="flex flex-col justify-between gap-2 min-h-0">
          {/* Hàng 1: Thanh thang cấp (Cấp 1 -> Cấp N) với vạch chia & chấm vị trí hiện tại */}
          <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 px-3.5 py-2 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-bold text-[#4a260a] mb-1.5">
              <span>
                Cấp hiện tại: <strong className="text-[#8c2d19]">Cấp {lv}/{maxLv}</strong>
              </span>
              <span className="text-[#5c3e23] truncate ml-2">
                {previewLevel ? `Xem Cấp ${previewLevel}: ` : ''}
                <strong>{spec.effectLabel(shownLevel)}</strong>
              </span>
            </div>
            <div className="relative pt-1 pb-4 px-3">
              <div className="relative h-2 w-full rounded-full bg-[#d8c39b] border border-[#8c6b44]/50">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#8c5828] to-[#8c2d19] transition-all"
                  style={{ width: `${dotPercent}%` }}
                />
                {/* Chấm đen tròn thể hiện cấp hiện tại trên thanh */}
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-4 rounded-full bg-[#261304] border-2 border-[#fff3db] shadow transition-all pointer-events-none z-10"
                  style={{ left: `${dotPercent}%` }}
                />
              </div>
              {/* Các vạch chia mốc cấp */}
              <div className="relative mt-1 h-4">
                {Array.from({ length: maxLv }, (_, idx) => {
                  const tickLv = idx + 1;
                  const pct = maxLv <= 1 ? 50 : (idx / (maxLv - 1)) * 100;
                  const reached = tickLv <= lv;
                  const isPreviewed = previewLevel === tickLv;
                  return (
                    <button
                      key={tickLv}
                      type="button"
                      onClick={() => setPreviewLevel((p) => (p === tickLv ? null : tickLv))}
                      style={{ left: `${pct}%` }}
                      className={`absolute -translate-x-1/2 -top-3.5 flex flex-col items-center cursor-pointer group`}
                    >
                      <span
                        className={`block w-0.5 h-3 ${
                          reached ? 'bg-[#4a260a]' : 'bg-[#8c6b44]/60'
                        }`}
                      />
                      <span
                        className={`mt-0.5 text-[10px] whitespace-nowrap font-black transition-colors ${
                          isPreviewed
                            ? 'text-[#8c2d19] underline'
                            : reached
                            ? 'text-[#261304]'
                            : 'text-[#6e4927]/80 group-hover:text-[#261304]'
                        }`}
                      >
                        Cấp {tickLv}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Hàng 2–4: Nội dung riêng từng công trình */}
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-2 pr-0.5">
            {children}
          </div>

          {/* Thanh sửa chữa khẩn cấp khi công trình bị hư hại */}
          {!isScout && isDamaged && (() => {
            const repairCost = getBuildingRepairCost(building.type, building.hp, building.maxHp);
            return (
              <button
                type="button"
                onClick={() => onRepairBuilding(building.id)}
                className="shrink-0 flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-black text-white hover:bg-emerald-800 cursor-pointer shadow"
              >
                <Wrench className="h-3.5 w-3.5" />
                Sửa chữa công trình ({repairCost.goldCost}V · {repairCost.woodCost}G · {building.hp}/{building.maxHp} HP)
              </button>
            );
          })()}

          {/* Hàng đáy: [Nút vuông Mũi tên Lên (Nâng cấp)] + [Nút rộng Bắt đầu / Dừng] */}
          {isScout ? (
            <div className="shrink-0 rounded-xl border border-[#8c6b44]/35 bg-black/[0.05] px-3 py-2.5 text-center text-xs font-semibold text-[#5c3e23]">
              Đang trinh sát thành trì địch — Chỉ xem thông tin
            </div>
          ) : (
            <div className="shrink-0 flex items-stretch gap-2.5">
              <button
                type="button"
                disabled={isMax || isBusy}
                onClick={() => onUpgradeBuilding(building.id)}
                title={
                  isMax
                    ? 'Đã đạt cấp tối đa'
                    : isBusy
                    ? `Đang nâng cấp (còn ${building.buildDaysRemaining} ngày)`
                    : `Nâng lên Cấp ${lv + 1} (${upgradeCost.gold}V · ${upgradeCost.wood}G)`
                }
                className="w-[110px] shrink-0 flex flex-col items-center justify-center rounded-xl border-2 border-[#6e421a]/60 bg-[#8c5828] px-2 py-2 text-[#fff3db] hover:bg-[#6e421a] disabled:opacity-45 cursor-pointer shadow"
              >
                <ArrowUp className="h-5 w-5 stroke-[2.75]" />
                <span className="text-[10px] font-black leading-tight mt-0.5">
                  {isMax
                    ? 'Cấp Tối Đa'
                    : isBusy
                    ? `Còn ${building.buildDaysRemaining}N`
                    : `${upgradeCost.gold}V · ${upgradeCost.wood}G`}
                </span>
              </button>

              {primaryAction ? (
                <button
                  type="button"
                  disabled={primaryAction.disabled}
                  onClick={primaryAction.onClick}
                  className={`flex-1 rounded-xl border-2 px-4 py-2.5 text-sm font-black tracking-wide transition shadow disabled:opacity-45 cursor-pointer ${primaryToneClass}`}
                >
                  {primaryAction.label}
                </button>
              ) : (
                <div className="flex-1 rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/70 px-3 py-2 flex items-center justify-center text-center text-xs font-bold text-[#5c3e23]">
                  {passiveStatusNote || spec.description}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
