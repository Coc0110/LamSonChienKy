import React, { useMemo, useState } from 'react';
import { ScrollText, ChevronDown, ChevronUp, Gift, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { PRE_UPRISING_QUESTS } from '../../data/quests';

const EMPTY_CLAIMED: string[] = [];

export const QuestTrackerHUD: React.FC = () => {
  const [collapsed, setCollapsed] = useState(false);

  const showMainMenu = useUIStore((s) => s.showMainMenu);
  const isMilitaryBookOpen = useUIStore((s) => s.isMilitaryBookOpen);
  const tutorialDismissed = useUIStore((s) => s.tutorialDismissed);
  const activeRegion3D = useUIStore((s) => s.activeRegion3D);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);
  const set3DBuildPaletteOpen = useUIStore((s) => s.set3DBuildPaletteOpen);
  const setActiveModal = useUIStore((s) => s.setActiveModal);

  const gameState = useGameStore((s) => s);
  const claimedQuestIds = gameState.claimedQuestIds ?? EMPTY_CLAIMED;
  const claimQuestReward = gameState.claimQuestReward;

  const currentQuest = useMemo(
    () => PRE_UPRISING_QUESTS.find((q) => !claimedQuestIds.includes(q.id)) ?? null,
    [claimedQuestIds]
  );

  if (
    showMainMenu ||
    !tutorialDismissed ||
    gameState.gameStatus !== 'playing' ||
    isMilitaryBookOpen ||
    gameState.activeSiegeBattle ||
    gameState.activeAmbushBattle ||
    gameState.activeDefenseBattle ||
    gameState.pendingMingRaid
  ) {
    return null;
  }

  const completedCount = claimedQuestIds.length;
  const totalCount = PRE_UPRISING_QUESTS.length;
  const isReadyToClaim = currentQuest ? currentQuest.checkCompleted(gameState, activeRegion3D) : false;

  const handleQuickAction = () => {
    if (!currentQuest) return;
    const base =
      gameState.cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      gameState.cities.find((c) => c.faction === 'lam_son' && c.hasBase);
    const baseId = base?.id || 'lam_son';

    if (currentQuest.actionType === 'open_3d_base') {
      setActiveRegion3D({ cityId: baseId, mode: 'base_build' });
    } else if (currentQuest.actionType === 'open_build_palette') {
      setActiveRegion3D({ cityId: baseId, mode: 'base_build' });
      set3DBuildPaletteOpen(true);
    } else if (currentQuest.actionType === 'open_training') {
      setActiveModal('training');
    } else if (currentQuest.actionType === 'open_generals') {
      setActiveModal('generals');
    }
  };

  return (
    <aside
      aria-label="Chuỗi nhiệm vụ tiền khởi nghĩa"
      className={`fixed ${activeRegion3D ? 'top-[136px] right-4' : 'top-[84px] right-3'} z-[2400] w-72 font-serif text-[#261304] select-none filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.6)]`}
    >
      <div className="relative">
        <img
          src="/parchment_torn_panel.png"
          alt="Giấy nhiệm vụ"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        <div className="relative z-10 px-4 py-3">
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            className="w-full flex items-center justify-between text-left cursor-pointer"
          >
            <div className="flex items-center gap-1.5">
              <ScrollText size={14} className="text-[#8c2d19]" />
              <span className="text-xs font-black uppercase tracking-wider text-[#701a14]">
                Quân Vụ ({completedCount}/{totalCount})
              </span>
            </div>
            {collapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>

          {!collapsed && (
            <div className="mt-2 border-t border-[#8c6b44]/30 pt-2 text-xs">
              {currentQuest ? (
                <>
                  <div className="font-black text-[#261304] flex items-center gap-1.5">
                    <span>
                      {currentQuest.order}. {currentQuest.title}
                    </span>
                    {isReadyToClaim && <CheckCircle2 size={14} className="text-[#15803d] shrink-0" />}
                  </div>
                  <p className="mt-1 text-[11px] leading-snug text-[#3a220f]">
                    {currentQuest.description}
                  </p>
                  <p className="mt-1 text-[10px] italic text-[#6e4927]">
                    Gợi ý: {currentQuest.hint}
                  </p>
                  <div className="mt-2 text-[11px] font-bold text-[#8c5828]">
                    Thưởng: {currentQuest.rewardText}
                  </div>

                  <div className="mt-2.5 flex items-center gap-2">
                    {isReadyToClaim ? (
                      <button
                        type="button"
                        onClick={() => claimQuestReward(currentQuest.id)}
                        className="relative group flex-1 px-3 py-1.5 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-transform hover:scale-[1.02] active:scale-95 cursor-pointer"
                      >
                        <img
                          src="/ink_stroke_red.png"
                          alt=""
                          className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                        />
                        <Gift size={13} className="relative z-10 text-[#fef08a]" />
                        <span className="relative z-10 text-[#fcf4e4]">Nhận Thưởng</span>
                      </button>
                    ) : (
                      currentQuest.actionType !== 'none' && (
                        <button
                          type="button"
                          onClick={handleQuickAction}
                          className="relative group flex-1 px-3 py-1.5 font-bold text-[11px] flex items-center justify-center gap-1.5 transition-transform hover:scale-[1.02] active:scale-95 cursor-pointer"
                        >
                          <img
                            src="/ink_stroke_1.png"
                            alt=""
                            className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                          />
                          <ArrowRight size={13} className="relative z-10 text-[#fef08a]" />
                          <span className="relative z-10 text-[#fcf4e4]">Đi Tới Thực Hiện</span>
                        </button>
                      )
                    )}
                  </div>
                </>
              ) : (
                <div className="text-[11px] font-bold text-[#15803d] flex items-center gap-1.5">
                  <CheckCircle2 size={15} />
                  <span>Đã hoàn tất mọi quân vụ Tiền Khởi Nghĩa!</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </aside>
  );
};
