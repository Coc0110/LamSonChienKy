import React, { useState, useRef, useEffect } from 'react';
import { Save, FolderDown, RotateCcw, ChevronDown, Archive, Home } from 'lucide-react';
import { useGameStore } from '../../../store/gameStore';
import { useUIStore } from '../../../store/uiStore';
import { notify } from '../../../store/dialogStore';

export const GameSaveMenu: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const saveGame = useGameStore(state => state.saveGame);
  const loadGame = useGameStore(state => state.loadGame);
  const resetGame = useGameStore(state => state.resetGame);
  const lastSavedAt = useGameStore(state => state.lastSavedAt);
  const setShowMainMenu = useUIStore(state => state.setShowMainMenu);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      window.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      window.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const handleResetWithConfirm = () => {
    setIsOpen(false);
    notify.confirm({
      title: 'Khởi Đại Nghiệp Lại Từ Đầu?',
      message: 'Mọi tiến trình, công trình xây dựng, khí giới và quân lực sẽ quay về ngày đầu khởi nghĩa năm 1418. Ngài có chắc chắn muốn bắt đầu lại?',
      confirmText: 'Khởi Lại Từ Đầu',
      cancelText: 'Hủy Bỏ',
      isDestructive: true,
      onConfirm: () => resetGame(),
    });
  };

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`relative px-1.5 py-1 rounded transition-all flex items-center gap-1 text-[11px] 2xl:text-xs font-serif font-black uppercase tracking-wide cursor-pointer ${
          isOpen ? 'bg-[#8c2d19] text-[#fceddc] shadow-sm' : 'hover:bg-black/[0.06] text-[#6b2512]'
        }`}
        title="Quân cơ lưu bút: Lưu hoặc Tải lại tiến trình game"
      >
        <Archive size={13} />
        <span className="hidden 2xl:inline">LƯU TRỮ</span>
        <span className="2xl:hidden">Lưu</span>
        <ChevronDown size={11} className={`transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`} />
      </button>

      {isOpen && (
        <div className="absolute right-0 top-full mt-1.5 w-64 z-[2620] font-serif text-[#2a1708] animate-fade-in text-xs filter drop-shadow-[0_16px_30px_rgba(0,0,0,0.75)]">
          <img
            src="/parchment_torn_panel.png"
            alt="Giấy gió quân cơ lưu bút"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />
          <div className="relative z-10 p-4 flex flex-col gap-2">
            <div className="border-b border-[#8c6b44]/35 pb-1.5">
              <div className="font-bold text-sm text-[#701a14] flex items-center gap-1.5">
                <Archive size={14} />
                <span>Quân Cơ Lưu Bút</span>
              </div>
              <div className="text-[10px] text-[#6e4927] mt-0.5">
                {lastSavedAt ? `Lưu gần nhất: ${lastSavedAt}` : 'Tự động lưu vào đầu mỗi tháng'}
              </div>
            </div>

            <div className="flex flex-col gap-1.5 pt-0.5">
              <button
                onClick={() => {
                  saveGame();
                  setIsOpen(false);
                }}
                className="relative group w-full px-3 py-1.5 font-bold flex items-center gap-2 transition-transform hover:scale-[1.02] active:scale-95 text-left cursor-pointer"
              >
                <img
                  src="/ink_stroke_1.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none opacity-90 group-hover:brightness-110"
                />
                <Save size={13} className="relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">Lưu Quân Cơ (Save Game)</span>
              </button>

              <button
                onClick={() => {
                  loadGame();
                  setIsOpen(false);
                }}
                className="relative group w-full px-3 py-1.5 font-bold flex items-center gap-2 transition-transform hover:scale-[1.02] active:scale-95 text-left cursor-pointer"
              >
                <img
                  src="/ink_stroke_1.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none opacity-90 group-hover:brightness-110"
                />
                <FolderDown size={13} className="relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">Đọc Bản Lưu (Load Game)</span>
              </button>

              <button
                onClick={() => {
                  setIsOpen(false);
                  setShowMainMenu(true);
                }}
                className="relative group w-full px-3 py-1.5 font-bold flex items-center gap-2 transition-transform hover:scale-[1.02] active:scale-95 text-left cursor-pointer"
              >
                <img
                  src="/ink_stroke_brown.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none opacity-90 group-hover:brightness-110"
                />
                <Home size={13} className="relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">Về Menu Chính</span>
              </button>

              <button
                onClick={handleResetWithConfirm}
                className="relative group w-full px-3 py-1.5 font-bold flex items-center gap-2 transition-transform hover:scale-[1.02] active:scale-95 text-left cursor-pointer"
              >
                <img
                  src="/ink_stroke_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none opacity-95 group-hover:brightness-110"
                />
                <RotateCcw size={13} className="relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">Khởi nghiệp lại từ đầu</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
