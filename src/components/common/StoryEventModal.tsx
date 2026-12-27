import React from 'react';
import { ScrollText, Sparkles, Swords } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { findCampaignStoryEventById } from '../../data/campaignEvents';

export const StoryEventModal: React.FC = () => {
  const activeStoryEventId = useGameStore((s) => s.activeStoryEventId);
  const resolveStoryEvent = useGameStore((s) => s.resolveStoryEvent);
  const event = findCampaignStoryEventById(activeStoryEventId);

  if (!event) return null;

  return (
    <div className="fixed inset-0 z-[2710] flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 font-serif select-none">
      <div className="relative w-full max-w-xl text-[#261304] filter drop-shadow-[0_22px_45px_rgba(0,0,0,0.85)]">
        <img
          src="/parchment_torn_panel.png"
          alt="Sự kiện chiến dịch"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        <div className="relative z-10 p-7 md:p-9">
          <div className="flex items-center justify-between gap-2 border-b border-[#8c6b44]/35 pb-2.5">
            <div className="flex items-center gap-2">
              {event.category === 'skirmish' ? (
                <Swords className="h-4 w-4 text-[#8c2d19]" />
              ) : event.category === 'folklore' ? (
                <Sparkles className="h-4 w-4 text-amber-700" />
              ) : (
                <ScrollText className="h-4 w-4 text-[#8c2d19]" />
              )}
              <span className="text-[11px] font-black uppercase tracking-wider text-[#8c2d19]">
                {event.categoryLabel}
              </span>
            </div>
            <span className="rounded bg-[#261304]/10 px-2 py-0.5 text-[11px] font-bold text-[#5c3e23]">
              {event.dateLabel}
            </span>
          </div>

          <h3 className="mt-3 text-xl font-black text-[#4a180a] leading-snug">
            {event.title}
          </h3>

          <p className="mt-2.5 text-sm leading-relaxed text-[#2e1705]">
            {event.description}
          </p>

          {event.category === 'folklore' && (
            <div className="mt-2.5 rounded border border-amber-800/30 bg-amber-900/10 px-3 py-1.5 text-[11px] italic text-[#5c3e23]">
              Ghi chú: Chi tiết lấy cảm hứng từ truyền thuyết dân gian (dã sử) xoay quanh Khởi nghĩa Lam Sơn.
            </div>
          )}

          <div className="mt-5 space-y-2.5">
            {event.choices.map((choice, idx) => {
              const strokeImg =
                choice.tone === 'crimson'
                  ? '/ink_stroke_red.png'
                  : choice.tone === 'brown'
                    ? '/ink_stroke_brown.png'
                    : '/ink_stroke_1.png';
              return (
                <button
                  key={choice.label}
                  type="button"
                  onClick={() => resolveStoryEvent(event.id, idx)}
                  className="relative group w-full px-5 py-3 text-left transition-transform hover:scale-[1.015] active:scale-[0.99] cursor-pointer"
                >
                  <img
                    src={strokeImg}
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                    draggable={false}
                  />
                  <div className="relative z-10 flex flex-col gap-0.5">
                    <span className="text-sm font-black text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                      {choice.label}
                    </span>
                    <span className="text-[11px] font-semibold text-[#fde68a] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                      {choice.effectSummary}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
