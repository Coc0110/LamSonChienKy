import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Brain, Search, Shield, Swords, UserX, X } from 'lucide-react';
import type { General } from '../../types';
import { useUIStore } from '../../store/uiStore';
import { GeneralCardTile } from './GeneralCardTile';

export type GeneralStatFilterKey = 'command' | 'martial' | 'intellect';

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
  /** Chỉ số ưu tiên mà công trình cần (dùng để đánh dấu nút lọc khuyên dùng & dẫn hướng tân thủ) */
  recommendedStat?: GeneralStatFilterKey | null;
  options: GeneralCardPickerOption[];
  selectedGeneralId?: string | null;
  allowClear?: boolean;
  clearLabel?: string;
  onSelect: (generalId: string | null) => void;
  onClose: () => void;
}

const STAT_FILTERS: Array<{
  key: GeneralStatFilterKey;
  label: string;
  icon: typeof Shield;
}> = [
  { key: 'command', label: 'Thống Lĩnh', icon: Shield },
  { key: 'martial', label: 'Võ Nghệ', icon: Swords },
  { key: 'intellect', label: 'Mưu Lược', icon: Brain },
];

export const GeneralCardPickerModal: React.FC<GeneralCardPickerModalProps> = ({
  isOpen,
  title,
  subtitle,
  recommendedStat = null,
  options,
  selectedGeneralId,
  allowClear = false,
  clearLabel = 'Bỏ cắt cử',
  onSelect,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [sortStat, setSortStat] = useState<GeneralStatFilterKey | null>(null);
  const [previewGeneralId, setPreviewGeneralId] = useState<string | null>(null);
  const [flippedMap, setFlippedMap] = useState<Record<string, boolean>>({});
  const [flippedOnce, setFlippedOnce] = useState(false);

  const setPickerTutorialStage = useUIStore((s) => s.setPickerTutorialStage);

  useEffect(() => {
    if (!isOpen) return;
    setPickerTutorialStage({ sortStat, previewGeneralId, flippedOnce });
  }, [isOpen, sortStat, previewGeneralId, flippedOnce, setPickerTutorialStage]);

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

  const displayed = useMemo(() => {
    const trimmed = search.trim().toLowerCase();
    const base = trimmed
      ? options.filter(
          (o) =>
            o.general.name.toLowerCase().includes(trimmed) ||
            o.general.title.toLowerCase().includes(trimmed)
        )
      : [...options];

    if (sortStat) {
      base.sort((a, b) => (b.general.stats[sortStat] ?? 0) - (a.general.stats[sortStat] ?? 0));
    }
    return base;
  }, [options, search, sortStat]);

  if (!isOpen) return null;

  const handleCardPress = (generalId: string) => {
    // Nhấn lần 1: chỉ hiện viền sáng & mở nút Lật góc trên bên phải
    if (previewGeneralId !== generalId) {
      setPreviewGeneralId(generalId);
      return;
    }
    // Nhấn lần 2 vào thẻ đang sáng: xác nhận chọn!
    onSelect(generalId);
    onClose();
  };

  const handleToggleFlip = (generalId: string) => {
    setFlippedMap((prev) => ({ ...prev, [generalId]: !prev[generalId] }));
    setFlippedOnce(true);
  };

  return createPortal(
    <div
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-[2660] flex items-center justify-center bg-black/60 p-4 pt-[76px] font-serif select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-[min(95vw,1120px)] h-[min(88vh,740px)] flex flex-col min-h-0 px-8 py-6 text-[#261304] filter drop-shadow-[0_18px_30px_rgba(0,0,0,0.75)]"
      >
        <img
          src="/parchment_torn_horizontal.png"
          alt="Chọn thẻ bài danh tướng"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        {/* Header */}
        <div className="relative z-10 flex flex-wrap items-center justify-between border-b border-[#8c6b44]/35 pb-2.5 shrink-0 gap-2.5">
          <div className="min-w-0">
            <h3 className="text-base font-black text-[#4a260a] tracking-wide truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-[11px] font-semibold text-[#6e4927] truncate">{subtitle}</p>
            )}
          </div>

          {/* 3 Nút lọc / xếp hạng theo chỉ số ở phía trên */}
          <div
            data-tutorial-target="picker-filter-bar"
            className="flex items-center gap-1.5 shrink-0"
          >
            <span className="text-[10.5px] font-black text-[#5c3e23] hidden sm:inline">
              Lọc chỉ số:
            </span>
            {STAT_FILTERS.map(({ key, label, icon: Icon }) => {
              const active = sortStat === key;
              const isRec = recommendedStat === key;
              return (
                <button
                  key={key}
                  type="button"
                  data-plain-btn=""
                  data-tutorial-target={`picker-filter-${key}`}
                  onClick={() => setSortStat((prev) => (prev === key ? null : key))}
                  className={`relative flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-black transition cursor-pointer ${
                    active
                      ? 'border-[#7c2d12] bg-[#8c2d19] text-[#fef08a] shadow-sm'
                      : isRec
                      ? 'border-[#b45309] bg-[#fef3c7] text-[#7c2d12] hover:bg-[#fde68a]'
                      : 'border-[#8c6b44]/50 bg-[#f7eed8]/90 text-[#3a220f] hover:bg-[#efe0bf]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                  {isRec && (
                    <span
                      className={`ml-0.5 rounded px-1 py-0 text-[8.5px] font-black ${
                        active ? 'bg-[#fef08a] text-[#7c2d12]' : 'bg-[#b45309] text-white'
                      }`}
                    >
                      Cần
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#6e4927] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm tên tướng..."
                className="w-32 rounded-lg border border-[#8c6b44]/45 bg-[#f7eed8]/90 pl-7 pr-2 py-1 text-[11px] font-bold text-[#261304]"
              />
            </div>
            {allowClear && selectedGeneralId && (
              <button
                type="button"
                data-plain-btn=""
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
              data-plain-btn=""
              onClick={onClose}
              className="rounded-lg p-1 text-[#6e4927] hover:text-[#261304] hover:bg-[#8c6b44]/15 cursor-pointer"
              title="Đóng"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Grid thẻ bài */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar py-4 pr-1">
          {displayed.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs font-semibold text-[#6e4927] italic">
              Không tìm thấy danh tướng phù hợp.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-5 gap-y-6 justify-items-center content-start py-2">
              {displayed.map(({ general, badgeText, badgeTone }, idx) => {
                const isPreviewed = previewGeneralId === general.id;
                const isCurrentAssigned = general.id === selectedGeneralId;
                const statPill = sortStat
                  ? `${STAT_FILTERS.find((f) => f.key === sortStat)?.label}: ${general.stats[sortStat]}`
                  : undefined;
                const combinedBadge = statPill
                  ? badgeText
                    ? `${statPill} · ${badgeText}`
                    : statPill
                  : badgeText;

                return (
                  <GeneralCardTile
                    key={general.id}
                    general={general}
                    size="md"
                    selected={isPreviewed || isCurrentAssigned}
                    flipped={Boolean(flippedMap[general.id])}
                    showFlipButton={isPreviewed}
                    onToggleFlip={() => handleToggleFlip(general.id)}
                    cardTutorialTarget={
                      isPreviewed
                        ? 'picker-previewed-card'
                        : idx === 0
                        ? 'picker-first-card'
                        : undefined
                    }
                    flipTutorialTarget={isPreviewed ? 'picker-card-flip-btn' : undefined}
                    confirmHint={isPreviewed ? 'Nhấn lần nữa để chọn' : undefined}
                    badgeText={combinedBadge}
                    badgeTone={sortStat ? 'amber' : badgeTone}
                    onClick={() => handleCardPress(general.id)}
                  />
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
