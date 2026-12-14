import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, UserX, X } from 'lucide-react';
import type { General } from '../../types';
import { GeneralCardTile } from './GeneralCardTile';

export interface GeneralCardPickerOption {
  general: General;
  badgeText?: string;
  badgeTone?: 'red' | 'emerald' | 'amber' | 'neutral';
  subLabel?: string;
}

export interface GeneralCardPickerModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  options: GeneralCardPickerOption[];
  selectedGeneralId?: string | null;
  allowClear?: boolean;
  clearLabel?: string;
  onSelect: (generalId: string | null) => void;
  onClose: () => void;
}

export const GeneralCardPickerModal: React.FC<GeneralCardPickerModalProps> = ({
  isOpen,
  title,
  subtitle,
  options,
  selectedGeneralId,
  allowClear = false,
  clearLabel = 'Bỏ cắt cử',
  onSelect,
  onClose,
}) => {
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const trimmed = search.trim().toLowerCase();
  const filtered = trimmed
    ? options.filter(
        (o) =>
          o.general.name.toLowerCase().includes(trimmed) ||
          o.general.title.toLowerCase().includes(trimmed)
      )
    : options;

  return createPortal(
    <div
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-[2660] flex items-center justify-center bg-black/60 p-4 pt-[76px] font-serif select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-[min(94vw,1040px)] h-[min(86vh,680px)] flex flex-col min-h-0 px-8 py-6 text-[#261304] filter drop-shadow-[0_18px_30px_rgba(0,0,0,0.75)]"
      >
        <img
          src="/parchment_torn_horizontal.png"
          alt="Chọn thẻ bài danh tướng"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        {/* Header */}
        <div className="relative z-10 flex items-center justify-between border-b border-[#8c6b44]/35 pb-2.5 shrink-0 gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-black text-[#4a260a] tracking-wide truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] font-semibold text-[#6e4927] truncate">{subtitle}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#6e4927] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên tướng..."
                className="w-36 rounded-lg border border-[#8c6b44]/45 bg-[#f7eed8]/90 pl-7 pr-2 py-1 text-[11px] font-bold text-[#261304]"
              />
            </div>
            {allowClear && selectedGeneralId && (
              <button
                type="button"
                onClick={() => {
                  onSelect(null);
                  onClose();
                }}
                className="flex items-center gap-1 rounded-lg border border-[#8c2d19]/45 bg-[#8c2d19]/10 px-2.5 py-1 text-[11px] font-bold text-[#8c2d19] hover:bg-[#8c2d19]/20 cursor-pointer"
              >
                <UserX className="h-3.5 w-3.5" />
                {clearLabel}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[#6e4927] hover:text-[#261304] hover:bg-[#8c6b44]/15 cursor-pointer"
              title="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Grid thẻ bài */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar py-3 pr-1">
          {filtered.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs font-semibold text-[#6e4927] italic">
              Không tìm thấy danh tướng phù hợp.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-5 gap-y-5 justify-items-center content-start py-1">
              {filtered.map(({ general, badgeText, badgeTone, subLabel }) => (
                <GeneralCardTile
                  key={general.id}
                  general={general}
                  size="sm"
                  selected={general.id === selectedGeneralId}
                  badgeText={badgeText}
                  badgeTone={badgeTone}
                  subLabel={
                    subLabel ??
                    `TL:${general.stats.command} · VN:${general.stats.martial} · ML:${general.stats.intellect}`
                  }
                  onClick={() => {
                    onSelect(general.id);
                    onClose();
                  }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
