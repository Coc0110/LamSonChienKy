import React, { useState, useMemo, useEffect } from 'react';
import { Search, Sparkles, X } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { BronzePlaqueCard } from './BronzePlaqueCard';

export const GeneralsModal: React.FC = React.memo(() => {
  const activeModal = useUIStore(state => state.activeModal);
  const setActiveModal = useUIStore(state => state.setActiveModal);

  const generals = useGameStore(state => state.generals);
  const cities = useGameStore(state => state.cities);
  const assignGeneralToCity = useGameStore(state => state.assignGeneralToCity);
  const recruitmentNotice = useGameStore(state => state.recruitmentNotice);
  const dismissRecruitmentNotice = useGameStore(state => state.dismissRecruitmentNotice);

  const [selectedGeneralId, setSelectedGeneralId] = useState<string>('le_loi');
  const [flippedGeneralId, setFlippedGeneralId] = useState<string | null>(null);
  const [popupFlippedIds, setPopupFlippedIds] = useState<Record<string, boolean>>({});
  const [search, setSearch] = useState<string>('');

  // Chỉ hiển thị các vị tướng đã đầu quân
  const unlockedGenerals = useMemo(() => generals.filter(g => g.unlocked), [generals]);
  const lamSonCities = useMemo(() => cities.filter(c => c.faction === 'lam_son'), [cities]);

  const filteredGenerals = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return unlockedGenerals;
    return unlockedGenerals.filter(
      g => g.name.toLowerCase().includes(q) || g.title.toLowerCase().includes(q)
    );
  }, [unlockedGenerals, search]);

  const handleCardClick = (genId: string) => {
    if (selectedGeneralId === genId) {
      // Đang chọn thẻ bài này mà bấm thêm 1 lần nữa -> Lật thẻ ra mặt sau (hoặc lật lại mặt trước)
      setFlippedGeneralId(prev => (prev === genId ? null : genId));
    } else {
      // Bấm lần đầu vào thẻ bài khác -> Chọn thẻ bài đó và đặt về mặt trước
      setSelectedGeneralId(genId);
      setFlippedGeneralId(null);
    }
  };

  // Bắt phím Esc để đóng
  useEffect(() => {
    if (activeModal !== 'generals') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveModal(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeModal, setActiveModal]);

  // 1. POPUP SỰ KIỆN LỊCH SỬ / MÙA VỤ THU HOẠCH / HOÀN TẤT CÔNG TRÌNH
  if (recruitmentNotice) {
    const joinedGenerals = generals.filter(g => recruitmentNotice.generalIds.includes(g.id));
    const isGeneralRecruit = joinedGenerals.length > 0;

    return (
      <div className="fixed inset-0 z-[2750] bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 pointer-events-auto select-none">
        <div className="relative w-full max-w-4xl text-[#261304] font-serif filter drop-shadow-[0_22px_50px_rgba(0,0,0,0.85)]">
          <img
            src="/parchment_torn_horizontal.png"
            alt="Giấy gió tin mừng quân cơ"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />

          <div className="relative z-10 p-7 md:p-9 flex flex-col max-h-[86vh]">
            <div className="pb-3 border-b border-[#8c6b44]/35 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <Sparkles className="text-[#8c2d19] animate-pulse shrink-0" size={24} />
                <div>
                  <div className="text-xs uppercase tracking-widest text-[#8c2d19] font-bold">
                    {isGeneralRecruit ? 'Sự Kiện Lịch Sử' : 'Tin Mừng Quân Cơ'} • {recruitmentNotice.dateStr}
                  </div>
                  <h2 className="text-xl md:text-2xl font-serif font-black text-[#261304] tracking-wide">
                    {recruitmentNotice.title}
                  </h2>
                </div>
              </div>
              <button
                onClick={dismissRecruitmentNotice}
                className="relative group w-7 h-7 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
                title="Đóng"
              >
                <img
                  src="/ink_blot_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none opacity-0 group-hover:opacity-90 transition-opacity"
                />
                <span className="relative z-10 text-[#593922] group-hover:text-[#fcf4e4] transition-colors">
                  <X size={18} strokeWidth={2.5} />
                </span>
              </button>
            </div>

            <div className="py-5 space-y-5 overflow-y-auto no-scrollbar">
              <p className="text-center font-serif text-base md:text-lg text-[#3a220f] max-w-2xl mx-auto leading-relaxed">
                {recruitmentNotice.description}
              </p>

              {isGeneralRecruit && (
                <div className="flex flex-wrap items-center justify-center gap-6 py-4 px-3 bg-black/[0.05] rounded-xl border border-[#8c6b44]/35">
                  {joinedGenerals.map(gen => (
                    <div key={gen.id} className="flex flex-col items-center">
                      <BronzePlaqueCard
                        general={gen}
                        size="md"
                        selected={true}
                        flipped={!!popupFlippedIds[gen.id]}
                        cities={lamSonCities}
                        onAssignCity={cityId => assignGeneralToCity(gen.id, cityId)}
                        onClick={() =>
                          setPopupFlippedIds(prev => ({ ...prev, [gen.id]: !prev[gen.id] }))
                        }
                      />
                      <span className="mt-3 text-xs text-[#6e4927] font-serif italic max-w-44 text-center font-semibold">
                        {gen.epithet}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-center pt-2">
                <button
                  onClick={dismissRecruitmentNotice}
                  className="relative group px-9 py-3 font-serif font-black text-base tracking-wider uppercase transition-transform hover:scale-105 active:scale-95 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                  />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    {isGeneralRecruit ? 'Ban Lệnh Bài — Thu Nhận Vào Đại Quân' : 'Tiếp Tục Đại Nghiệp'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. KHUNG GIẤY DÓ TRƯNG BÀY LỆNH BÀI DANH TƯỚNG (BỎ BẢNG ĐỒNG CŨ, HIỂN THỊ THẺ ĐỒNG ĐẦY ĐỦ)
  if (activeModal !== 'generals') return null;

  return (
    <div
      className="fixed inset-0 z-[2550] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 pt-20 pointer-events-auto select-none font-serif"
      onClick={() => setActiveModal(null)}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="relative w-[min(96vw,1220px)] h-[min(90vh,780px)] flex flex-col min-h-0 px-8 py-6 text-[#261304] filter drop-shadow-[0_22px_50px_rgba(0,0,0,0.85)]"
      >
        <img
          src="/parchment_torn_horizontal.png"
          alt="Lệnh bài danh tướng Lam Sơn"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        {/* Header */}
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[#8c6b44]/35 pb-3 shrink-0">
          <div>
            <h2 className="text-xl md:text-2xl font-black text-[#4a260a] tracking-wide">
              LỆNH BÀI DANH TƯỚNG
            </h2>
            <p className="text-xs font-semibold text-[#6e4927]">
              {filteredGenerals.length}/{unlockedGenerals.length} vị tướng đã tụ nghĩa · Nhấp thẻ để chọn, nhấp lần nữa để lật xem mặt sau
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[#6e4927] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Tìm tên tướng..."
                className="w-44 rounded-lg border border-[#8c6b44]/45 bg-[#f7eed8]/90 pl-8 pr-2.5 py-1.5 text-xs font-bold text-[#261304]"
              />
            </div>

            <button
              type="button"
              onClick={() => setActiveModal(null)}
              className="relative group w-8 h-8 flex items-center justify-center transition-transform hover:scale-110 active:scale-95 cursor-pointer"
              title="Đóng (Esc)"
              aria-label="Đóng"
            >
              <img
                src="/ink_blot_red.png"
                alt=""
                className="absolute inset-0 w-full h-full object-contain pointer-events-none opacity-0 group-hover:opacity-90 transition-opacity"
              />
              <span className="relative z-10 text-[#593922] group-hover:text-[#fcf4e4] transition-colors">
                <X size={18} strokeWidth={2.5} />
              </span>
            </button>
          </div>
        </div>

        {/* Lưới thẻ đồng đầy đủ */}
        <div className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar py-4 px-2">
          {filteredGenerals.length === 0 ? (
            <div className="h-full flex items-center justify-center text-sm font-semibold text-[#6e4927] italic">
              Không tìm thấy danh tướng phù hợp.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-6 gap-y-6 justify-items-center content-start">
              {filteredGenerals.map(gen => (
                <BronzePlaqueCard
                  key={gen.id}
                  general={gen}
                  size="md"
                  selected={selectedGeneralId === gen.id}
                  flipped={flippedGeneralId === gen.id}
                  cities={lamSonCities}
                  onAssignCity={cityId => assignGeneralToCity(gen.id, cityId)}
                  onClick={() => handleCardClick(gen.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

GeneralsModal.displayName = 'GeneralsModal';
