import React from 'react';
import { Trophy, Skull, RotateCcw, Play, Save, History, Home } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';

export const EndgameModal: React.FC = () => {
  const gameStatus = useGameStore(state => state.gameStatus);
  const setGameStatus = useGameStore(state => state.setGameStatus);
  const resetGame = useGameStore(state => state.resetGame);
  const loadGame = useGameStore(state => state.loadGame);
  const checkpoints = useGameStore(state => state.checkpoints);
  const loadCheckpoint = useGameStore(state => state.loadCheckpoint);
  const uprisingResult = useGameStore(state => state.uprisingResult);
  const defeatReason = useGameStore(state => state.defeatReason);
  const setShowMainMenu = useUIStore(state => state.setShowMainMenu);

  if (gameStatus === 'playing') return null;

  const isVictory = gameStatus === 'victory';
  const latestCheckpoint = checkpoints[0] ?? null;

  return (
    <div className="fixed inset-0 z-[2800] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-fade-in select-none">
      <div className="relative w-full max-w-xl text-[#261304] font-serif filter drop-shadow-[0_22px_45px_rgba(0,0,0,0.85)]">
        {/* Nền giấy gió rách sứt mẻ tự nhiên */}
        <img
          src="/parchment_torn_panel.png"
          alt="Giấy gió tổng kết"
          className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
          draggable={false}
        />

        <div className="relative z-10 p-8 md:p-10 flex flex-col items-center text-center">
          {/* Huy hiệu biểu tượng */}
          <div className={`w-20 h-20 rounded-full flex items-center justify-center mb-4 border-2 shadow-lg ${
            isVictory 
              ? 'bg-[#8c5828]/15 border-[#8c5828] text-[#8c5828] animate-bounce' 
              : 'bg-[#8c2d19]/15 border-[#8c2d19] text-[#8c2d19]'
          }`}>
            {isVictory ? <Trophy className="w-10 h-10" /> : <Skull className="w-10 h-10" />}
          </div>

          {/* Tiêu đề */}
          <h2 className="text-2xl md:text-3xl font-serif font-black tracking-wide text-[#701a14] mb-2 drop-shadow-sm">
            {isVictory
              ? uprisingResult
                ? `PHẤT CỜ KHỞI NGHĨA — BẬC ${uprisingResult.rank}`
                : 'ĐẠI THẮNG TÂY ĐÔ - PHỦ THANH HÓA GIẢI PHÓNG'
              : 'CHÍ LỚN LAM SƠN DỞ DANG'}
          </h2>

          {isVictory && uprisingResult && (
            <div className="mb-4 w-full max-w-md rounded-lg border border-[#8c6b44]/40 bg-black/[0.04] px-4 py-2.5 text-xs text-[#261304]">
              <p className="font-black text-sm text-[#8c2d19] mb-1">
                {uprisingResult.title} ({uprisingResult.dateStr}) · Điểm: {uprisingResult.score.toLocaleString()}
              </p>
              <p className="font-semibold">
                Quân số: {uprisingResult.troops} (Tinh nhuệ: {uprisingResult.eliteTroops}) · Lương: {uprisingResult.food.toLocaleString()} · Khí giới: {uprisingResult.weapons}
              </p>
              <p className="font-semibold text-[#6e380e] mt-0.5">
                Huyện do thám: {uprisingResult.scoutedCount} · Đẩy lùi giặc: {uprisingResult.raidsRepelled ?? 0} trận · Hạ thành: {uprisingResult.citiesCaptured ?? 0} thành
              </p>
            </div>
          )}

          <p className="text-sm md:text-base font-serif italic text-[#3a220f] mb-6 max-w-md leading-relaxed">
            {isVictory ? (
              <>
                &ldquo;Đem đại nghĩa để thắng hung tàn,<br />
                Lấy chí nhân để thay cường bạo.<br />
                Gươm mài đá đá núi cũng mòn,<br />
                Voi uống nước nước sông phải cạn!&rdquo;
              </>
            ) : (
              <>
                {defeatReason ||
                  'Toàn bộ căn cứ địa nghĩa quân đã thất thủ, sĩ khí tiêu tan. Cuộc khởi nghĩa tạm gác lại đợi ngày hào kiệt muôn phương tái khởi...'}
              </>
            )}
          </p>

          {/* Các nút hành động dạng vệt mực thư pháp */}
          <div className="flex flex-wrap items-center justify-center gap-3 w-full max-w-md mt-2">
            {isVictory && (
              <button
                onClick={() => setGameStatus('playing')}
                className="relative group w-full sm:w-auto px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <img
                  src="/ink_stroke_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                />
                <Play className="w-4 h-4 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Tiếp tục thống lĩnh
                </span>
              </button>
            )}

            {!isVictory && latestCheckpoint && (
              <button
                onClick={() => loadCheckpoint(latestCheckpoint.id)}
                className="relative group w-full sm:w-auto px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <img
                  src="/ink_stroke_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                />
                <History className="w-4 h-4 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Quay lại mốc {latestCheckpoint.day}/{latestCheckpoint.month}/{latestCheckpoint.year}
                </span>
              </button>
            )}

            {!isVictory && (
              <button
                onClick={() => loadGame()}
                className="relative group w-full sm:w-auto px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <img
                  src="/ink_stroke_1.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-125"
                />
                <Save className="w-4 h-4 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                  Tải lại quân cơ đã lưu
                </span>
              </button>
            )}

            <button
              onClick={() => resetGame()}
              className="relative group w-full sm:w-auto px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              <img
                src="/ink_stroke_1.png"
                alt=""
                className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-125"
              />
              <RotateCcw className="w-4 h-4 relative z-10 text-[#fef08a]" />
              <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                Khởi nghĩa lại từ đầu
              </span>
            </button>

            <button
              onClick={() => {
                if (!isVictory) {
                  resetGame();
                } else {
                  setGameStatus('playing');
                }
                setShowMainMenu(true);
              }}
              className="relative group w-full sm:w-auto px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              <img
                src="/ink_stroke_brown.png"
                alt=""
                className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)] group-hover:brightness-125"
              />
              <Home className="w-4 h-4 relative z-10 text-[#fef08a]" />
              <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.85)]">
                Về Menu Chính
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
