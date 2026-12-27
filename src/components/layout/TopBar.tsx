import React, { useEffect, useState } from 'react';
import { Volume2, VolumeX, Eye } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { sounds } from '../../utils/soundEffects';
import { getBriberyCostAndEffect } from '../../types';
import { ensureGarrisonSuspicionMap, getActiveMingGarrisons } from '../../utils/suspicionUtils';
import { TimeSpeedControls } from './topbar/TimeSpeedControls';
import { TroopsDropdown } from './topbar/TroopsDropdown';
import { SuppliesDropdown } from './topbar/SuppliesDropdown';
import { GameSaveMenu } from './topbar/GameSaveMenu';

export const TopBar: React.FC = React.memo(() => {
  const food = useGameStore(state => state.resources.food);
  const gold = useGameStore(state => state.resources.gold);
  const suspicion = useGameStore(state => state.suspicion);
  const garrisonSuspicion = useGameStore(state => state.garrisonSuspicion);
  const cities = useGameStore(state => state.cities);
  const bribeCount = useGameStore(state => state.bribeCount || 0);
  const bribeMingOfficials = useGameStore(state => state.bribeMingOfficials);
  const timeMode = useGameStore(state => state.timeMode);
  const previousActiveTimeMode = useGameStore(state => state.previousActiveTimeMode);
  const togglePause = useGameStore(state => state.togglePause);
  
  const activeDropdown = useUIStore(state => state.activeDropdown);
  const setActiveDropdown = useUIStore(state => state.setActiveDropdown);
  const isMilitaryBookOpen = useUIStore(state => state.isMilitaryBookOpen);
  const toggleMilitaryBook = useUIStore(state => state.toggleMilitaryBook);
  const militaryNotices = useGameStore(state => state.militaryNotices || []);
  const unreadNoticesCount = militaryNotices.filter(n => !n.read).length;
  const [soundOn, setSoundOn] = useState<boolean>(sounds.enabled);

  const handleToggleSound = () => {
    const next = !soundOn;
    sounds.setEnabled(next);
    setSoundOn(next);
    if (next) sounds.playClick();
  };

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('.topbar-dropdown-container') && !target.closest('.topbar-paper-panel')) {
        setActiveDropdown(null);
      }
    };
    if (activeDropdown) {
      window.addEventListener('click', handleOutsideClick);
    }
    return () => {
      window.removeEventListener('click', handleOutsideClick);
    };
  }, [activeDropdown, setActiveDropdown]);

  return (
    <header className="fixed top-0 left-0 right-0 w-full z-[2600] pointer-events-none filter drop-shadow-[0_10px_20px_rgba(0,0,0,0.65)] drop-shadow-[0_2px_5px_rgba(0,0,0,0.4)]">
      {/* 1 TỜ GIẤY PHỦ KÍN 3 MẶT (TRÊN, TRÁI, PHẢI), SỨT MẺ DƯỚI */}
      <div className="relative w-full h-[72px] md:h-[78px] pointer-events-auto select-none flex items-center">
        {/* Nền giấy cổ sáng sạch, mép dưới rách sứt mẻ tự nhiên */}
        <img
          src="/parchment_header_full.png"
          alt="Giấy quân lương phủ mép trên"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        {/* Toàn bộ chữ và số nằm ở vùng giấy sáng sạch phía trên */}
        <div className="relative z-10 w-full px-2 2xl:px-4 flex items-center justify-between gap-1.5 pb-2 md:pb-2.5 text-[11px] 2xl:text-xs font-serif font-bold text-[#2a1708]">
          
          {/* CỤM THỜI GIAN & ĐỔI CHẾ ĐỘ */}
          <div className={`relative flex items-center shrink-0 ml-0.5 ${
            (timeMode === 'hour' || (timeMode === 'pause' && previousActiveTimeMode === 'hour'))
              ? 'w-[288px] 2xl:w-[348px]'
              : 'w-[222px] 2xl:w-[264px]'
          } h-[40px] px-1 select-none transition-all duration-300`}>
            {/* VỆT MỰC */}
            <div className="absolute -left-12 -right-4 -inset-y-2 pointer-events-none z-0 overflow-hidden">
              <img
                src={
                  timeMode === 'pause'
                    ? "/ink_stroke_blue.png"
                    : timeMode === 'hour'
                    ? "/ink_stroke_red.png"
                    : "/ink_stroke_brown.png"
                }
                alt="Vệt mực thời gian"
                className="w-full h-full object-fill pointer-events-none"
              />
            </div>

            {/* CỤM NÚT TẠM NGƯNG / TIẾP TỤC (chơi thường luôn chạy theo Canh Giờ) */}
            <div className="relative z-10 w-[88px] shrink-0 flex items-center justify-start gap-1 p-0">
              <button
                type="button"
                data-tutorial-target="topbar-time-control"
                onClick={() => togglePause()}
                className="relative w-[84px] h-[26px] flex items-center justify-center transition-transform hover:scale-105 active:scale-95 cursor-pointer text-center"
                title={
                  timeMode === 'pause'
                    ? 'Dòng thời gian đang Tạm Ngưng · Nhấp để tiếp tục chạy (Phím Space)'
                    : 'Đang trôi theo Canh Giờ · Nhấp để tạm ngưng (Phím Space)'
                }
              >
                <img
                  src="/ink_stroke_1.png"
                  alt="Vết mực đen"
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]"
                />
                <span className="relative z-10 font-serif font-black text-xs text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  {timeMode === 'pause' ? 'Ngưng' : timeMode === 'day' ? 'Ngày (Dev)' : 'Canh Giờ'}
                </span>
              </button>
            </div>

            {/* Phân cách mờ thanh mảnh */}
            <div className="w-px h-5 bg-white/25 shrink-0 self-center mx-1 z-10" />

            {/* KHỐI THỜI GIAN */}
            <TimeSpeedControls />
          </div>

          {/* DÃY CHỈ SỐ QUÂN LƯƠNG & TÀI NGUYÊN QUỐC GIA PHÍA BÊN PHẢI */}
          <div className="flex items-center gap-1 2xl:gap-2.5 mr-0.5 py-0.5 whitespace-nowrap">
            {/* QUÂN LỰC DROPDOWN */}
            <TroopsDropdown />

            <div className="w-px h-5 bg-[#8c6b44]/35 shrink-0 self-center" />

            {/* QUÂN LƯƠNG */}
            <div className="flex items-center gap-1 shrink-0 self-center" title="Quân lương dự trữ">
              <img 
                src="/icons/food.png" 
                alt="Lương" 
                className="w-5 h-5 2xl:w-7 2xl:h-7 object-contain filter drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
              />
              <span className={food <= 0 ? "text-[#8a180b] font-black" : ""}>
                Lương: {Math.floor(food).toLocaleString()}
              </span>
            </div>

            <div className="w-px h-5 bg-[#8c6b44]/35 shrink-0 self-center" />

            {/* KHÍ GIỚI DROPDOWN */}
            <SuppliesDropdown />

            <div className="w-px h-5 bg-[#8c6b44]/35 shrink-0 self-center" />

            {/* VÀNG (NGÂN KHỐ) */}
            <div className="flex items-center gap-1 shrink-0 self-center" title="Ngân quỹ vàng">
              <img 
                src="/icons/gold.png" 
                alt="Ngân khố" 
                className="w-5 h-5 2xl:w-6 2xl:h-6 object-contain translate-y-[1px] filter drop-shadow-[0_1px_2px_rgba(0,0,0,0.3)]"
              />
              <span className="leading-none">Vàng: {Math.floor(gold).toLocaleString()}</span>
            </div>

            <div className="w-px h-5 bg-[#8c6b44]/35 shrink-0 self-center" />

            {/* CHỈ SỐ NGHI NGỜ & ĐÚT LÓT QUAN MINH */}
            <div className="relative topbar-dropdown-container shrink-0 self-center">
              <button
                type="button"
                onClick={() => setActiveDropdown(activeDropdown === 'suspicion' ? null : 'suspicion')}
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-serif font-bold cursor-pointer transition hover:brightness-105 ${
                  suspicion >= 85
                    ? 'bg-[#8c2d19]/20 border-[#8c2d19] text-[#8a180b] animate-pulse'
                    : suspicion >= 60
                    ? 'bg-amber-600/15 border-amber-700/60 text-amber-900'
                    : 'bg-black/[0.04] border-[#8c6b44]/35 text-[#3a220f]'
                }`}
                title="Độ nghi ngờ của quân Minh (Nhấp để cử sứ giả đút lót giảm nghi ngờ)"
              >
                <Eye size={12} />
                <span>{Math.round(suspicion)}%</span>
              </button>
              {activeDropdown === 'suspicion' && (() => {
                const { cost, reduction } = getBriberyCostAndEffect(bribeCount);
                const gMap = ensureGarrisonSuspicionMap(garrisonSuspicion, cities, suspicion);
                const mingGarrisons = [...getActiveMingGarrisons(cities)].sort(
                  (a, b) => (gMap[b.id] ?? 0) - (gMap[a.id] ?? 0)
                );
                const highestSusp = Math.round(
                  mingGarrisons.reduce((m, g) => Math.max(m, gMap[g.id] ?? 0), suspicion)
                );
                return (
                  <div className="topbar-paper-panel absolute right-0 top-8 z-[2700] w-80 rounded-lg border-2 border-[#8c6b44] bg-[#f6ecd4] p-3 text-xs text-[#261304] shadow-2xl whitespace-normal">
                    <div className="flex items-center justify-between border-b border-[#8c6b44]/35 pb-1.5 mb-2">
                      <span className="font-black text-[#8c2d19]">
                        Độ Nghi Ngờ Từng Thành Minh
                      </span>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#8c2d19]/15 text-[#8c2d19]">
                        Cao nhất: {highestSusp}%
                      </span>
                    </div>
                    <p className="text-[11px] leading-snug text-[#4a2e16] mb-2">
                      Thành nào đạt <strong>100%</strong> trước sẽ trực tiếp xuất binh càn quét Lam Sơn. Đút lót: <strong className="text-amber-800">{cost}V</strong> (-{reduction}%).
                    </p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-0.5">
                      {mingGarrisons.map((g) => {
                        const val = Math.round(gMap[g.id] ?? 0);
                        const canBribeThis = gold >= cost && val > 0;
                        return (
                          <div
                            key={g.id}
                            className="rounded border border-[#8c6b44]/30 bg-[#fcf4e4]/85 px-2 py-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-bold text-[11px] text-[#261304] truncate">
                                {g.name}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`font-mono text-[11px] font-black ${
                                    val >= 80
                                      ? 'text-[#8c2d19]'
                                      : val >= 55
                                      ? 'text-amber-800'
                                      : 'text-[#5c3e23]'
                                  }`}
                                >
                                  {val}%
                                </span>
                                <button
                                  type="button"
                                  disabled={!canBribeThis}
                                  onClick={() => bribeMingOfficials(g.id)}
                                  className="px-2 py-0.5 rounded bg-[#8c2d19] hover:bg-[#6e1e0d] text-[#fcf4e4] font-bold text-[10px] cursor-pointer disabled:opacity-35"
                                >
                                  Đút lót
                                </button>
                              </div>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-[#8c6b44]/20 overflow-hidden">
                              <div
                                className={`h-full transition-all ${
                                  val >= 80
                                    ? 'bg-[#b91c1c]'
                                    : val >= 55
                                    ? 'bg-amber-600'
                                    : 'bg-[#6b4423]'
                                }`}
                                style={{ width: `${Math.min(100, val)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="w-px h-5 bg-[#8c6b44]/35 shrink-0 self-center" />

            {/* QUÂN THƯ */}
            <button
              type="button"
              onClick={() => toggleMilitaryBook()}
              className={`relative flex items-center gap-1 px-1.5 py-1 rounded transition-all cursor-pointer shrink-0 ${
                isMilitaryBookOpen ? 'scale-105' : 'hover:bg-black/[0.06] active:scale-95'
              }`}
              title="Quân Thư & Tin Báo Quân Cơ (Nhấp để bật/tắt · Phím M)"
            >
              {isMilitaryBookOpen && (
                <img
                  src="/ink_stroke_red.png"
                  alt="Vết mực đỏ"
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]"
                />
              )}
              <div className="relative z-10 w-5 h-5 flex items-center justify-center">
                <img
                  src="/icons/scroll.png"
                  alt="Quân Thư"
                  className="w-full h-full object-contain filter drop-shadow-[0_1px_2px_rgba(0,0,0,0.35)]"
                />
                {unreadNoticesCount > 0 && (
                  <span className="absolute -top-1.5 -right-2 min-w-4 h-4 px-1 bg-[#8c2d19] text-[#fff3db] border border-[#fef08a] rounded-full text-[9px] font-mono font-bold flex items-center justify-center shadow-md animate-pulse">
                    {unreadNoticesCount}
                  </span>
                )}
              </div>
              <span className={`relative z-10 font-serif font-black text-[11px] 2xl:text-xs leading-none ${
                isMilitaryBookOpen
                  ? 'text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]'
                  : 'text-[#2a1708]'
              }`}>
                Quân Thư
              </span>
            </button>

            {/* LƯU TRỮ & MENU */}
            <GameSaveMenu />

            {/* BẬT/TẮT ÂM THANH */}
            <button
              type="button"
              onClick={handleToggleSound}
              className="p-1 rounded hover:bg-black/[0.08] text-[#5c3e23] hover:text-[#261304] transition cursor-pointer shrink-0"
              title={soundOn ? 'Tắt âm thanh hiệu ứng' : 'Bật âm thanh hiệu ứng'}
            >
              {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} className="opacity-60" />}
            </button>
          </div>

        </div>
      </div>
    </header>
  );
});

TopBar.displayName = 'TopBar';
