import React, { useState } from 'react';
import { Plus, RotateCw, X } from 'lucide-react';
import type { General } from '../../types';
import { BronzePlaqueCard } from './BronzePlaqueCard';

export interface GeneralCardTileProps {
  general: General;
  size?: 'xs' | 'sm' | 'md';
  selected?: boolean;
  flippable?: boolean;
  /** Trạng thái lật điều khiển từ bên ngoài (dùng cùng nút lật góc trên bên phải) */
  flipped?: boolean;
  showFlipButton?: boolean;
  onToggleFlip?: () => void;
  cardTutorialTarget?: string;
  flipTutorialTarget?: string;
  confirmHint?: string;
  badgeText?: string;
  badgeTone?: 'red' | 'emerald' | 'amber' | 'neutral';
  subLabel?: string;
  onClick?: () => void;
  onRemove?: () => void;
  removeTitle?: string;
  title?: string;
  className?: string;
}

const TILE_WIDTH_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-[92px]',
  sm: 'w-44',
  md: 'w-44',
};

const EMPTY_SLOT_SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-[92px] h-[168px]',
  sm: 'w-44 h-[310px]',
  md: 'w-44 h-[310px]',
};

const BADGE_TONES: Record<'red' | 'emerald' | 'amber' | 'neutral', string> = {
  red: 'bg-[#8c2d19] text-[#fff3db] border-[#5c180b]',
  emerald: 'bg-emerald-700 text-white border-emerald-900',
  amber: 'bg-amber-600 text-white border-amber-800',
  neutral: 'bg-[#3d2410]/90 text-[#f5ebd7] border-[#8c6b44]',
};

export const GeneralCardTile: React.FC<GeneralCardTileProps> = ({
  general,
  size = 'md',
  selected = false,
  flippable = false,
  flipped: controlledFlipped,
  showFlipButton = false,
  onToggleFlip,
  cardTutorialTarget,
  flipTutorialTarget,
  confirmHint,
  badgeText,
  badgeTone = 'neutral',
  subLabel: _subLabel,
  onClick,
  onRemove,
  removeTitle = 'Gỡ bỏ',
  title,
  className = '',
}) => {
  const [internalFlipped, setInternalFlipped] = useState(false);
  const isFlipped = controlledFlipped !== undefined ? controlledFlipped : flippable && internalFlipped;

  const handleCardClick = () => {
    if (controlledFlipped === undefined && flippable) {
      setInternalFlipped((prev) => !prev);
    }
    onClick?.();
  };

  return (
    <div
      title={title}
      data-tutorial-target={cardTutorialTarget}
      className={`group relative flex flex-col items-center select-none shrink-0 rounded-xl transition-all ${
        selected && showFlipButton
          ? 'ring-2 ring-[#facc15] shadow-[0_0_22px_rgba(250,204,21,0.75)] bg-amber-300/15 p-1 -m-1'
          : ''
      } ${TILE_WIDTH_CLASSES[size]} ${className}`}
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

      {/* Nút Lật Thẻ ở góc trên bên phải — chỉ hiện khi thẻ được chọn sáng */}
      {showFlipButton && (
        <button
          type="button"
          data-plain-btn=""
          data-tutorial-target={flipTutorialTarget}
          onClick={(e) => {
            e.stopPropagation();
            if (onToggleFlip) {
              onToggleFlip();
            } else {
              setInternalFlipped((prev) => !prev);
            }
          }}
          title="Lật xem chỉ số mặt sau"
          className="absolute right-0.5 top-5 z-30 flex items-center gap-0.5 rounded-full border-2 border-[#fef08a] bg-[#8c2d19] px-2 py-1 text-[10px] font-black text-[#fef08a] shadow-[0_3px_10px_rgba(0,0,0,0.65)] hover:bg-[#b91c1c] hover:scale-105 active:scale-95 transition cursor-pointer"
        >
          <RotateCw className="h-3 w-3" />
          <span>Lật</span>
        </button>
      )}

      {badgeText && (
        <div
          className={`mb-1 max-w-full truncate rounded-full border px-2 py-0.5 text-[9.5px] font-black leading-none shadow-xs pointer-events-none ${BADGE_TONES[badgeTone]}`}
        >
          {badgeText}
        </div>
      )}

      {size === 'xs' ? (
        <div className="relative w-[92px] h-[168px] flex justify-center overflow-visible">
          <div className="shrink-0 origin-top scale-[0.52]">
            <BronzePlaqueCard
              general={general}
              size="md"
              selected={selected || isFlipped}
              flipped={isFlipped}
              onClick={flippable || onClick ? handleCardClick : undefined}
            />
          </div>
        </div>
      ) : (
        <BronzePlaqueCard
          general={general}
          size="md"
          selected={selected || isFlipped}
          flipped={isFlipped}
          onClick={flippable || onClick ? handleCardClick : undefined}
        />
      )}

      {confirmHint && (
        <div className="mt-1 rounded-full bg-[#8c2d19] border border-[#fde047] px-2.5 py-0.5 text-[9.5px] font-black text-[#fef08a] shadow pointer-events-none">
          {confirmHint}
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
  size = 'md',
  label = 'Chọn Thẻ Tướng',
  onClick,
  className = '',
}) => {
  return (
    <button
      type="button"
      data-plain-btn=""
      onClick={onClick}
      disabled={!onClick}
      className={`group relative flex flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#8c6b44]/60 bg-[#f7eed8]/60 p-2 text-center transition-colors select-none shrink-0 ${EMPTY_SLOT_SIZE_CLASSES[size]} ${
        onClick
          ? 'cursor-pointer hover:border-[#8c2d19] hover:bg-[#f4e4bc]'
          : 'cursor-default opacity-75'
      } ${className}`}
    >
      <div className="flex h-8 w-8 items-center justify-center rounded-full border border-[#8c6b44]/45 bg-[#8c6b44]/15 text-[#6e380e] group-hover:bg-[#8c2d19] group-hover:text-[#fff3db] transition-colors">
        <Plus className="h-4 w-4" />
      </div>
      <span className="mt-2 text-[10px] font-black leading-tight text-[#5c3e23] group-hover:text-[#8c2d19]">
        {label}
      </span>
    </button>
  );
};
