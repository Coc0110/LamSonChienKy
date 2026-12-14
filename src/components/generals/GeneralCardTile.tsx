import React, { useId, useMemo } from 'react';
import { Plus, X } from 'lucide-react';
import type { General } from '../../types';
import { calculateGeneralRating } from '../../utils/generalRating';
import {
  CarvedBronzeGrooveTextStyle,
  GENERAL_PORTRAIT_CONFIG,
  INNER_BORDER_CLIP_STYLE,
  PLAQUE_OUTER_PATH,
} from './plaque/plaqueConstants';
import { CarvedPlaqueStar } from './plaque/CarvedPlaqueStar';

export interface GeneralCardTileProps {
  general: General;
  size?: 'xs' | 'sm' | 'md';
  selected?: boolean;
  badgeText?: string;
  badgeTone?: 'red' | 'emerald' | 'amber' | 'neutral';
  subLabel?: string;
  onClick?: () => void;
  onRemove?: () => void;
  removeTitle?: string;
  title?: string;
  className?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-[76px]',
  sm: 'w-[96px]',
  md: 'w-[116px]',
};

const BADGE_TONES: Record<'red' | 'emerald' | 'amber' | 'neutral', string> = {
  red: 'bg-[#8c2d19] text-[#fff3db] border-[#5c180b]',
  emerald: 'bg-emerald-700 text-white border-emerald-900',
  amber: 'bg-amber-600 text-white border-amber-800',
  neutral: 'bg-[#3d2410]/90 text-[#f5ebd7] border-[#8c6b44]',
};

export const GeneralCardTile: React.FC<GeneralCardTileProps> = ({
  general,
  size = 'sm',
  selected = false,
  badgeText,
  badgeTone = 'neutral',
  subLabel,
  onClick,
  onRemove,
  removeTitle = 'Gỡ bỏ',
  title,
  className = '',
}) => {
  const uid = useId().replace(/:/g, '');
  const rating = useMemo(() => calculateGeneralRating(general.stats), [general.stats]);
  const activeTier = rating.tier;
  const starSize = size === 'xs' ? 8 : size === 'sm' ? 9 : 11;
  const nameSizeClass =
    size === 'xs' ? 'text-[8.5px]' : size === 'sm' ? 'text-[9.5px]' : 'text-[10.5px]';

  const portraitCfg = GENERAL_PORTRAIT_CONFIG[general.id];
  const isLeLai = general.id === 'le_lai';
  const isLeLoi = general.id === 'le_loi';

  return (
    <div
      className={`group relative flex flex-col items-center select-none shrink-0 ${SIZE_CLASSES[size]} ${className}`}
    >
      {onRemove && (
        <button
          type="button"
          data-plain-btn=""
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          title={removeTitle}
          className="absolute -right-1.5 -top-1.5 z-30 flex h-5 w-5 items-center justify-center rounded-full border border-[#fff3db]/80 bg-[#8c2d19] text-[#fff3db] shadow hover:bg-[#6e1e0d] cursor-pointer"
        >
          <X className="h-3 w-3" />
        </button>
      )}

      <button
        type="button"
        data-plain-btn=""
        onClick={onClick}
        title={
          title ??
          `${general.name} (${general.title}) · TL:${general.stats.command} VN:${general.stats.martial} ML:${general.stats.intellect}`
        }
        className={`relative w-full aspect-[200/320] flex flex-col items-center justify-between transition-transform duration-150 ${
          onClick ? 'cursor-pointer hover:-translate-y-0.5 active:translate-y-0' : 'cursor-default'
        } ${selected ? 'scale-[1.03]' : ''}`}
      >
        <svg
          viewBox="0 0 200 320"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <linearGradient id={`gct-surf-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#a67c52" />
              <stop offset="28%" stopColor="#b88e62" />
              <stop offset="58%" stopColor="#8c6239" />
              <stop offset="82%" stopColor="#734d29" />
              <stop offset="100%" stopColor="#54361a" />
            </linearGradient>

            <linearGradient id={`gct-rim-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
              {activeTier === 'red' ? (
                <>
                  <stop offset="0%" stopColor="#fecaca" />
                  <stop offset="35%" stopColor="#ef4444" />
                  <stop offset="70%" stopColor="#7f1d1d" />
                  <stop offset="100%" stopColor="#dc2626" />
                </>
              ) : activeTier === 'gold' ? (
                <>
                  <stop offset="0%" stopColor="#fef08a" />
                  <stop offset="35%" stopColor="#f59e0b" />
                  <stop offset="70%" stopColor="#92400e" />
                  <stop offset="100%" stopColor="#fbbf24" />
                </>
              ) : (
                <>
                  <stop offset="0%" stopColor="#f8fafc" />
                  <stop offset="35%" stopColor="#cbd5e1" />
                  <stop offset="70%" stopColor="#64748b" />
                  <stop offset="100%" stopColor="#e2e8f0" />
                </>
              )}
            </linearGradient>
          </defs>

          <path
            d={PLAQUE_OUTER_PATH}
            fill={`url(#gct-surf-${uid})`}
            stroke={selected ? '#fef08a' : `url(#gct-rim-${uid})`}
            strokeWidth={selected ? '8' : '6'}
          />
          <path
            d={PLAQUE_OUTER_PATH}
            fill="none"
            stroke="#2a1506"
            strokeOpacity="0.65"
            strokeWidth="1.5"
          />
        </svg>

        {badgeText && (
          <span
            className={`relative z-20 -mt-1.5 rounded-full border px-1.5 py-0.5 text-[8.5px] font-black leading-none shadow-sm max-w-[96%] truncate ${BADGE_TONES[badgeTone]}`}
          >
            {badgeText}
          </span>
        )}

        {/* Hàng sao */}
        <div
          className={`relative z-20 flex items-center justify-center gap-0.5 pointer-events-none ${
            badgeText ? 'mt-1' : 'mt-[13%]'
          }`}
        >
          {rating.layeredStars.map((starType, idx) => (
            <CarvedPlaqueStar key={idx} size={starSize} tier={starType} />
          ))}
        </div>

        {/* Chân dung */}
        <div
          className="absolute inset-0 z-10 flex items-center justify-center overflow-hidden pointer-events-none"
          style={INNER_BORDER_CLIP_STYLE}
        >
          {general.portraitUrl ? (
            isLeLai ? (
              <div
                className="absolute inset-x-0 top-[21%] bottom-[16%] flex items-end justify-center"
                style={{
                  transform: `translate(${portraitCfg?.x || '0px'}, ${portraitCfg?.y || '0px'}) scale(${portraitCfg?.scale ?? 1})`,
                  transformOrigin: 'bottom center',
                }}
              >
                <img
                  src={general.portraitUrl}
                  alt={general.name}
                  draggable={false}
                  className="w-full h-full object-contain object-bottom px-1"
                />
              </div>
            ) : (
              <img
                src={general.portraitUrl}
                alt={general.name}
                draggable={false}
                className="w-full h-full object-contain pt-5 pb-6 px-1"
                style={{
                  transform: `translate(${portraitCfg?.x || '0px'}, ${portraitCfg?.y || '0px'}) scale(${portraitCfg?.scale ?? (isLeLoi ? 0.98 : 1)})`,
                  transformOrigin: 'center center',
                }}
              />
            )
          ) : (
            <img
              src="/icons/general_token.png"
              alt={general.name}
              draggable={false}
              className="w-3/4 h-3/4 object-contain"
            />
          )}
        </div>

        {/* Tên tướng khắc chìm đáy thẻ */}
        <div className="relative z-20 w-[86%] mb-[10%] rounded bg-[#2a1506]/75 px-1 py-0.5 text-center pointer-events-none">
          <div
            className={`font-serif font-black uppercase leading-tight truncate ${nameSizeClass}`}
            style={CarvedBronzeGrooveTextStyle}
          >
            {general.name}
          </div>
        </div>
      </button>

      {subLabel && (
        <div className="mt-1 w-full truncate text-center text-[9.5px] font-bold text-[#4a260a]">
          {subLabel}
        </div>
      )}
    </div>
  );
};

export interface EmptyGeneralCardSlotProps {
  size?: 'xs' | 'sm' | 'md';
  label?: string;
  onClick?: () => void;
  className?: string;
}

export const EmptyGeneralCardSlot: React.FC<EmptyGeneralCardSlotProps> = ({
  size = 'sm',
  label = 'Chọn Thẻ Tướng',
  onClick,
  className = '',
}) => {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={`group relative flex flex-col items-center justify-center aspect-[200/320] rounded-lg border-2 border-dashed border-[#8c6b44]/60 bg-[#f7eed8]/60 p-1.5 text-center transition-colors select-none shrink-0 ${SIZE_CLASSES[size]} ${
        onClick
          ? 'cursor-pointer hover:border-[#8c2d19] hover:bg-[#f4e4bc]'
          : 'cursor-default opacity-75'
      } ${className}`}
    >
      <div className="flex h-7 w-7 items-center justify-center rounded-full border border-[#8c6b44]/45 bg-[#8c6b44]/15 text-[#6e380e] group-hover:bg-[#8c2d19] group-hover:text-[#fff3db] transition-colors">
        <Plus className="h-4 w-4" />
      </div>
      <span className="mt-1.5 text-[9.5px] font-black leading-tight text-[#5c3e23] group-hover:text-[#8c2d19]">
        {label}
      </span>
    </button>
  );
};
