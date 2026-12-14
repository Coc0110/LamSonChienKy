import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { General } from '../../types';
import { BronzePlaqueCard } from './BronzePlaqueCard';

export interface GeneralCardTileProps {
  general: General;
  size?: 'xs' | 'sm' | 'md';
  selected?: boolean;
  flippable?: boolean;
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
  xs: 'w-[86px]',
  sm: 'w-32',
  md: 'w-44',
};

const EMPTY_SLOT_SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-[86px] h-[162px]',
  sm: 'w-32 h-[228px]',
  md: 'w-44 h-[300px]',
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
  flippable = false,
  badgeText,
  badgeTone = 'neutral',
  subLabel,
  onClick,
  onRemove,
  removeTitle = 'Gỡ bỏ',
  title,
  className = '',
}) => {
  const [isFlipped, setIsFlipped] = useState(false);

  const handleCardClick = () => {
    if (flippable) {
      setIsFlipped((prev) => !prev);
    }
    onClick?.();
  };

  const plaqueSize = size === 'md' ? 'md' : 'sm';

  return (
    <div
      title={title}
      className={`group relative flex flex-col items-center select-none shrink-0 ${TILE_WIDTH_CLASSES[size]} ${className}`}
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

      {badgeText && (
        <div
          className={`mb-1 max-w-full truncate rounded-full border px-2 py-0.5 text-[9.5px] font-black leading-none shadow-xs pointer-events-none ${BADGE_TONES[badgeTone]}`}
        >
          {badgeText}
        </div>
      )}

      {size === 'xs' ? (
        <div className="relative w-[86px] h-[162px] flex justify-center overflow-visible">
          <div className="shrink-0 origin-top scale-[0.67]">
            <BronzePlaqueCard
              general={general}
              size="sm"
              selected={selected || (flippable && isFlipped)}
              flipped={flippable && isFlipped}
              onClick={flippable || onClick ? handleCardClick : undefined}
            />
          </div>
        </div>
      ) : (
        <BronzePlaqueCard
          general={general}
          size={plaqueSize}
          selected={selected || (flippable && isFlipped)}
          flipped={flippable && isFlipped}
          onClick={flippable || onClick ? handleCardClick : undefined}
        />
      )}

      {subLabel && (
        <div className="mt-1 w-full truncate text-center text-[10px] font-bold text-[#4a260a]">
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
