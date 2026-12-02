import React, { useState } from 'react';
import { Play, FolderDown, History, BookOpen, Volume2, VolumeX, Swords, Shield, ScrollText, FlaskConical } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { getSavedGameMeta } from '../../store/slices/saveSlice';
import { sounds } from '../../utils/soundEffects';

export const MainMenuOverlay: React.FC = () => {
  const showMainMenu = useUIStore((s) => s.showMainMenu);
  const setShowMainMenu = useUIStore((s) => s.setShowMainMenu);
  const setShowIntroCinematic = useUIStore((s) => s.setShowIntroCinematic);
  const setTutorialDismissed = useUIStore((s) => s.setTutorialDismissed);
  const setTestSandboxOpen = useUIStore((s) => s.setTestSandboxOpen);

  const resetGame = useGameStore((s) => s.resetGame);
  const loadGame = useGameStore((s) => s.loadGame);
  const checkpoints = useGameStore((s) => s.checkpoints);
  const loadCheckpoint = useGameStore((s) => s.loadCheckpoint);

  const [showGuide, setShowGuide] = useState(false);
  const [soundOn, setSoundOn] = useState(sounds.enabled);

  if (!showMainMenu) return null;

  const savedMeta = getSavedGameMeta();
  const latestCheckpoint = checkpoints[0] ?? null;

  const handleNewCampaign = () => {
    sounds.playDrum();
    resetGame();
    setTutorialDismissed(false);
    setShowMainMenu(false);
    setShowIntroCinematic(true);
  };

  const handleContinueSave = () => {
    const res = loadGame();
    if (res.success) {
      sounds.playPaper();
      setShowMainMenu(false);
    }
  };

  const handleLoadCheckpoint = () => {
    if (!latestCheckpoint) return;
    const res = loadCheckpoint(latestCheckpoint.id);
    if (res.success) {
      sounds.playPaper();
      setShowMainMenu(false);
    }
  };

  const handleToggleSound = () => {
    const next = !soundOn;
    sounds.setEnabled(next);
    setSoundOn(next);
    if (next) sounds.playClick();
  };

  return (
    <div className="fixed inset-0 z-[2900] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm select-none font-serif">
      <div className="relative w-full max-w-2xl text-[#261304] filter drop-shadow-[0_24px_50px_rgba(0,0,0,0.9)]">
        <img
          src="/parchment_torn_panel.png"
          alt="Chiếu Khởi Nghĩa Lam Sơn"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        <div className="relative z-10 p-7 md:p-10 flex flex-col items-center text-center max-h-[90vh] overflow-y-auto no-scrollbar">
          {/* Nút âm thanh góc trên phải */}
          <button
            type="button"
            onClick={handleToggleSound}
            className="absolute top-6 right-7 p-2 rounded-full border border-[#8c6b44]/40 bg-black/[0.04] hover:bg-black/[0.1] text-[#3a220f] transition cursor-pointer"
            title={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
          >
            {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} className="opacity-60" />}
          </button>

          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#8c2d19] mb-1">
            Chiến Lược Lịch Sử · 1416 – 1418
          </div>
          <h1 className="text-3xl md:text-4xl font-black tracking-wide text-[#5e140f] drop-shadow-sm">
            KHỞI NGHĨA LAM SƠN
          </h1>
          <div className="mt-1 text-sm font-bold text-[#6e380e] italic">
            Hội Thề Lũng Nhai — Tích Lương, Chiêu Hiền, Chờ Thời Phất Cờ
          </div>

          <div className="w-48 h-px bg-[#8c6b44]/45 my-4" />

          {!showGuide ? (
            <>
              <p className="text-xs md:text-sm text-[#3a220f] max-w-lg leading-relaxed mb-6">
                Bình Định Vương Lê Lợi cùng 18 nghĩa sĩ cắt máu ăn thề tại Lũng Nhai. Trong 3 năm tiền khởi nghĩa
                (1416–1418), hãy kiến thiết Bản Doanh 3D, đồn điền lương thảo, bí mật rèn đúc binh khí, do thám các huyện
                Thanh Hóa và chống trả các đợt càn quét của giặc Minh trước khi <strong>Phất Cờ Khởi Nghĩa</strong>!
              </p>

              <div className="flex flex-col gap-3 w-full max-w-sm">
                <button
                  type="button"
                  onClick={handleNewCampaign}
                  className="relative group w-full px-6 py-3 font-bold text-base transition-transform hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2.5 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                  />
                  <Play size={18} className="relative z-10 text-[#fef08a]" />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                    Khởi Nghĩa Mới
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!savedMeta}
                  onClick={handleContinueSave}
                  className={`relative group w-full px-6 py-2.5 font-bold text-sm transition-transform flex items-center justify-center gap-2 ${
                    savedMeta
                      ? 'hover:scale-[1.02] active:scale-95 cursor-pointer'
                      : 'opacity-45 cursor-not-allowed'
                  }`}
                >
                  <img
                    src="/ink_stroke_1.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]"
                  />
                  <FolderDown size={16} className="relative z-10 text-[#fef08a]" />
                  <span className="relative z-10 text-[#fcf4e4]">
                    {savedMeta
                      ? `Tiếp Tục Quân Cơ (${savedMeta.day}/${savedMeta.month}/${savedMeta.year})`
                      : 'Chưa Có Bản Lưu'}
                  </span>
                </button>

                {latestCheckpoint && (
                  <button
                    type="button"
                    onClick={handleLoadCheckpoint}
                    className="relative group w-full px-6 py-2.5 font-bold text-sm transition-transform hover:scale-[1.02] active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <img
                      src="/ink_stroke_brown.png"
                      alt=""
                      className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.4)]"
                    />
                    <History size={16} className="relative z-10 text-[#fef08a]" />
                    <span className="relative z-10 text-[#fcf4e4]">
                      Tải Mốc Tự Động ({latestCheckpoint.day}/{latestCheckpoint.month}/{latestCheckpoint.year})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    sounds.playPaper();
                    setShowGuide(true);
                  }}
                  className="mt-1 px-4 py-2 rounded border border-[#8c6b44]/50 bg-black/[0.04] hover:bg-black/[0.09] text-xs font-bold text-[#3a220f] flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <BookOpen size={15} />
                  <span>Binh Pháp Nhập Môn (Hướng Dẫn Chơi)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    sounds.playClick();
                    setTestSandboxOpen(true);
                  }}
                  className="px-4 py-2 rounded border border-[#6e380e]/60 bg-[#6e380e]/10 hover:bg-[#6e380e]/20 text-xs font-bold text-[#5e140f] flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  <FlaskConical size={15} />
                  <span>Khu Thử Nghiệm (Model 3D · Chiến Đấu · Cơ Chế)</span>
                </button>
              </div>
            </>
          ) : (
            <div className="w-full text-left space-y-3 text-xs text-[#261304]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded border border-[#8c6b44]/35 bg-black/[0.04]">
                  <div className="font-black text-[#8c2d19] flex items-center gap-1.5 mb-1">
                    <ScrollText size={14} /> 1. Điều Khiển &amp; Bản Đồ
                  </div>
                  <ul className="space-y-1 text-[#3a220f]">
                    <li>• Zoom sâu vào Lam Sơn hoặc nhấn <strong>B</strong> / nút <em>Vào Căn Cứ 3D</em> để vào bản đồ 3D.</li>
                    <li>• Khi đặt nhà trong 3D, nhấn <strong>R</strong> để xoay hướng công trình.</li>
                    <li>• Nhấn <strong>Space</strong> để Tạm Ngưng / Chạy, <strong>M</strong> mở Quân Thư, <strong>Esc</strong> đóng bảng.</li>
                  </ul>
                </div>

                <div className="p-3 rounded border border-[#8c6b44]/35 bg-black/[0.04]">
                  <div className="font-black text-[#8c2d19] flex items-center gap-1.5 mb-1">
                    <Shield size={14} /> 2. Nghi Ngờ &amp; Phòng Thủ
                  </div>
                  <ul className="space-y-1 text-[#3a220f]">
                    <li>• Rèn binh khí và luyện quân làm tăng <strong>Độ Nghi Ngờ</strong> của giặc Minh.</li>
                    <li>• Khi đạt 100%, quân Minh kéo tới đánh! Chọn <em>Nghênh Chiến 3D</em>, <em>Cố Thủ 3D</em>, hoặc <em>Sơ Tán Chí Linh</em>.</li>
                    <li>• Để cạn lương hoặc sĩ khí &lt; 15% quá 7 ngày, hoặc để qua năm 1419 chưa Phất Cờ sẽ thất bại.</li>
                  </ul>
                </div>

                <div className="p-3 rounded border border-[#8c6b44]/35 bg-black/[0.04]">
                  <div className="font-black text-[#8c2d19] flex items-center gap-1.5 mb-1">
                    <Swords size={14} /> 3. Hành Quân &amp; Công Thành 3D
                  </div>
                  <ul className="space-y-1 text-[#3a220f]">
                    <li>• Tạo đạo quân từ <strong>Trại Lính</strong>, biên chế binh chủng &amp; tướng lĩnh.</li>
                    <li>• Xuất quân trên bản đồ 2D; áp sát thành Minh để khai mở trận <strong>Công Thành 3D</strong> (thành giặc phòng thủ rất kiên cố!).</li>
                    <li>• Bấm vào <strong>Chòi Canh</strong> trong 3D để phái trinh sát mở sương mù các huyện.</li>
                  </ul>
                </div>

                <div className="p-3 rounded border border-[#8c6b44]/35 bg-black/[0.04]">
                  <div className="font-black text-[#8c2d19] flex items-center gap-1.5 mb-1">
                    <Play size={14} /> 4. Mục Tiêu Phất Cờ (S / A / B / C)
                  </div>
                  <ul className="space-y-1 text-[#3a220f]">
                    <li>• Nâng cấp <strong>Nhà Chính Cấp 4</strong>, đạt tối thiểu 300 quân, 3.000 lương, 250 binh khí, 60% sĩ khí.</li>
                    <li>• Bấm <strong>Phất Cờ Khởi Nghĩa</strong> để tổng kết điểm lực lượng, tinh nhuệ, do thám, đánh chặn &amp; công thành.</li>
                  </ul>
                </div>
              </div>

              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="relative group px-6 py-2 font-bold text-xs cursor-pointer"
                >
                  <img
                    src="/ink_stroke_1.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none"
                  />
                  <span className="relative z-10 text-[#fcf4e4]">Quay Lại Menu</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
