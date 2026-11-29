import React, { useEffect, useMemo, useState } from 'react';
import { ChevronRight, RotateCcw, SkipForward, Volume2, VolumeX, Flame } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { sounds } from '../../utils/soundEffects';
import { speakIntroStanza, stopIntroNarration } from '../../utils/introNarration';

interface DaiCaoScene {
  id: string;
  partLabel: string;
  title: string;
  image: string;
  lines: string[];
  accentHue: string;
}

const DAI_CAO_SCENES: DaiCaoScene[] = [
  {
    id: 'scene_1',
    partLabel: 'Thiên I · Họa Nước Mất Nhà Tan',
    title: 'Bình Ngô Đại Cáo — Khai Thiên',
    image: '/intro/intro_1_invasion.jpg',
    accentHue: 'from-amber-950/60 via-stone-950/50 to-black/80',
    lines: [
      'Vừa rồi:',
      'Nhân họ Hồ chính sự phiền hà',
      'Để trong nước lòng dân oán hận',
      'Quân cuồng Minh thừa cơ gây hoạ',
      'Bọn gian tà còn bán nước cầu vinh...',
    ],
  },
  {
    id: 'scene_2',
    partLabel: 'Thiên II · Lệ Máu Dân Lành',
    title: 'Bình Ngô Đại Cáo — Tội Ác Giặc Minh',
    image: '/intro/intro_2_oppression.jpg',
    accentHue: 'from-stone-900/55 via-amber-950/45 to-black/80',
    lines: [
      'Thằng há miệng, đứa nhe răng, máu mỡ bấy no nê chưa chán,',
      'Nay xây nhà, mai đắp đất, chân tay nào phục dịch cho vừa?',
    ],
  },
  {
    id: 'scene_3',
    partLabel: 'Thiên III · Trời Đất Khó Dung',
    title: 'Bình Ngô Đại Cáo — Thù Trời Đất',
    image: '/intro/intro_3_outrage.jpg',
    accentHue: 'from-red-950/60 via-stone-950/50 to-black/85',
    lines: [
      'Độc ác thay, trúc Nam Sơn không ghi hết tội,',
      'Dơ bẩn thay, nước Đông Hải không rửa sạch mùi!',
      'Lẽ nào trời đất dung tha? Ai bảo thần dân chịu được?',
    ],
  },
  {
    id: 'scene_4',
    partLabel: 'Thiên IV · Lam Sơn Dấy Nghĩa',
    title: 'Bình Ngô Đại Cáo — Chí Diệt Tặc',
    image: '/intro/intro_4_lamson.jpg',
    accentHue: 'from-amber-900/45 via-stone-950/50 to-black/80',
    lines: [
      'Ta đây:',
      'Núi Lam sơn dấy nghĩa',
      'Chốn hoang dã nương mình',
      'Ngẫm thù lớn há đội trời chung',
      'Căm giặc nước thề không cùng sống !!',
    ],
  },
];

const LUNG_NHAI_NARRATION =
  'Năm Bính Thân 1416, giữa rừng sâu Lũng Nhai, Lê Lợi cùng mười bảy bậc hào kiệt cắt máu ăn thề, kết nghĩa đồng tâm dựng cờ cứu nước!';

const IntroCinematicContent: React.FC = () => {
  const setShowIntroCinematic = useUIStore((s) => s.setShowIntroCinematic);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);
  const generals = useGameStore((s) => s.generals);
  const cities = useGameStore((s) => s.cities);

  const [stage, setStage] = useState<'dai_cao' | 'lung_nhai'>('dai_cao');
  const [sceneIndex, setSceneIndex] = useState(0);
  const [revealedChars, setRevealedChars] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => sounds.enabled);
  const [oathRevealedCount, setOathRevealedCount] = useState(0);
  const [isSwearingSeal, setIsSwearingSeal] = useState(false);

  const lungNhaiGenerals = useMemo(
    () => generals.filter((g) => g.unlocked).slice(0, 18),
    [generals]
  );

  const currentScene = DAI_CAO_SCENES[sceneIndex] ?? DAI_CAO_SCENES[0];
  const fullSceneText = currentScene.lines.join('\n');
  const isSceneFullyRevealed = revealedChars >= fullSceneText.length;

  // Typewriter reveal for current Bình Ngô Đại Cáo scene
  useEffect(() => {
    if (stage !== 'dai_cao') return;
    const intervalId = window.setInterval(() => {
      setRevealedChars((prev) => {
        if (prev >= fullSceneText.length) {
          window.clearInterval(intervalId);
          return prev;
        }
        return prev + 1;
      });
    }, 34);
    return () => window.clearInterval(intervalId);
  }, [stage, sceneIndex, fullSceneText]);

  // Voice narration for current Bình Ngô Đại Cáo stanza
  useEffect(() => {
    if (stage !== 'dai_cao') return;
    const cancelSpeak = speakIntroStanza(fullSceneText, {
      enabled: voiceEnabled,
      rate: 0.86,
      pitch: 0.9,
    });
    return () => cancelSpeak();
  }, [stage, sceneIndex, fullSceneText, voiceEnabled]);

  // Sequential highlight & narration for Hội Thề Lũng Nhai (18 heroes)
  useEffect(() => {
    if (stage !== 'lung_nhai') return;
    const total = lungNhaiGenerals.length || 18;
    const stepTimer = window.setInterval(() => {
      setOathRevealedCount((prev) => {
        if (prev >= total) {
          window.clearInterval(stepTimer);
          return prev;
        }
        return prev + 1;
      });
    }, 145);

    const cancelSpeak = speakIntroStanza(LUNG_NHAI_NARRATION, {
      enabled: voiceEnabled,
      rate: 0.9,
      pitch: 0.92,
    });

    return () => {
      window.clearInterval(stepTimer);
      cancelSpeak();
    };
  }, [stage, voiceEnabled, lungNhaiGenerals.length]);

  // Cleanup speech on unmount
  useEffect(() => () => stopIntroNarration(), []);

  const enterLamSon3DBase = () => {
    stopIntroNarration();
    const base =
      cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      cities.find((c) => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp')) ||
      cities[0];
    setShowIntroCinematic(false);
    setActiveRegion3D({ cityId: base?.id || 'lam_son', mode: 'base_build' });
  };

  const handleToggleVoice = () => {
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (!next) {
      stopIntroNarration();
    } else {
      sounds.setEnabled(true);
    }
  };

  const selectScene = (nextIdx: number) => {
    setRevealedChars(0);
    setSceneIndex(nextIdx);
  };

  const handleNextScene = () => {
    if (!isSceneFullyRevealed) {
      setRevealedChars(fullSceneText.length);
      return;
    }
    sounds.playPaper();
    if (sceneIndex < DAI_CAO_SCENES.length - 1) {
      selectScene(sceneIndex + 1);
    } else {
      setOathRevealedCount(0);
      setStage('lung_nhai');
      sounds.playDrum();
    }
  };

  const handleReplayScene = () => {
    setRevealedChars(0);
    stopIntroNarration();
    speakIntroStanza(fullSceneText, { enabled: voiceEnabled, rate: 0.86, pitch: 0.9 });
  };

  const handleSwearOath = () => {
    if (isSwearingSeal) return;
    setIsSwearingSeal(true);
    stopIntroNarration();
    sounds.playDrum();
    sounds.playGong();
    window.setTimeout(() => {
      enterLamSon3DBase();
    }, 750);
  };

  const lineStarts = currentScene.lines.map((_, idx) =>
    currentScene.lines
      .slice(0, idx)
      .reduce((sum, prevLine) => sum + prevLine.length + 1, 0)
  );
  const renderedLines = currentScene.lines.map((line, idx) => {
    const start = lineStarts[idx];
    const end = start + line.length;
    const visibleLen = Math.max(0, Math.min(line.length, revealedChars - start));
    return {
      full: line,
      visible: line.slice(0, visibleLen),
      started: revealedChars > start,
      completed: revealedChars >= end,
    };
  });

  return (
    <div
      className="fixed inset-0 z-[2950] overflow-hidden bg-black font-serif select-none"
      role="dialog"
      aria-label="Khúc Khai Từ Bình Ngô Đại Cáo và Hội Thề Lũng Nhai"
    >
      <style>{`
        @keyframes kenBurnsSlow {
          0% { transform: scale(1) translate3d(0, 0, 0); }
          100% { transform: scale(1.09) translate3d(-1.5%, -1%, 0); }
        }
        @keyframes torchFlicker {
          0%, 100% { opacity: 0.35; }
          50% { opacity: 0.58; }
        }
        @keyframes sealStampPop {
          0% { transform: scale(2.1) rotate(-18deg); opacity: 0; }
          65% { transform: scale(0.95) rotate(-6deg); opacity: 1; }
          100% { transform: scale(1) rotate(-8deg); opacity: 1; }
        }
      `}</style>

      {/* Nền tranh minh họa lịch sử có chuyển động nhẹ Ken Burns */}
      <div className="absolute inset-0">
        <img
          key={stage === 'dai_cao' ? currentScene.image : 'lung_nhai_bg'}
          src={stage === 'dai_cao' ? currentScene.image : '/intro/intro_5_lung_nhai.jpg'}
          alt={stage === 'dai_cao' ? currentScene.title : 'Hội Thề Lũng Nhai 1416'}
          className="w-full h-full object-cover"
          style={{ animation: 'kenBurnsSlow 16s ease-in-out infinite alternate' }}
          draggable={false}
        />
        <div
          className={`absolute inset-0 bg-gradient-to-b ${
            stage === 'dai_cao'
              ? currentScene.accentHue
              : 'from-indigo-950/60 via-stone-950/55 to-black/90'
          }`}
        />
        {stage === 'lung_nhai' && (
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_50%_58%,rgba(245,158,11,0.28),transparent_62%)] pointer-events-none"
            style={{ animation: 'torchFlicker 2.4s ease-in-out infinite' }}
          />
        )}
      </div>

      {/* Thanh điều khiển góc trên phải */}
      <div className="absolute top-4 right-5 z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleVoice}
          className="flex items-center gap-1.5 rounded-full border border-amber-200/40 bg-black/65 px-3.5 py-1.5 text-xs font-bold text-amber-100 hover:bg-black/85 cursor-pointer backdrop-blur-xs"
          title={voiceEnabled ? 'Tắt giọng đọc dẫn truyện' : 'Bật giọng đọc dẫn truyện'}
        >
          {voiceEnabled ? <Volume2 size={14} className="text-amber-300" /> : <VolumeX size={14} className="opacity-70" />}
          <span>{voiceEnabled ? 'Giọng Đọc: Bật' : 'Giọng Đọc: Tắt'}</span>
        </button>

        <button
          type="button"
          onClick={enterLamSon3DBase}
          className="flex items-center gap-1 rounded-full border border-amber-200/40 bg-black/65 px-3.5 py-1.5 text-xs font-bold text-amber-100 hover:bg-red-950/90 cursor-pointer backdrop-blur-xs"
        >
          <SkipForward size={14} />
          <span>Bỏ qua đoạn dẫn</span>
        </button>
      </div>

      {/* GIAI ĐOẠN 1: BÌNH NGÔ ĐẠI CÁO TRÊN THẺ TRE / GIẤY DÓ */}
      {stage === 'dai_cao' && (
        <div className="relative z-20 flex h-full flex-col items-center justify-center p-4 md:p-8">
          <div
            onClick={() => {
              if (!isSceneFullyRevealed) setRevealedChars(fullSceneText.length);
            }}
            className="relative w-full max-w-3xl text-[#261304] filter drop-shadow-[0_24px_48px_rgba(0,0,0,0.9)] cursor-pointer"
          >
            {/* Lưới thẻ tre nền phía sau + giấy dó */}
            <div
              className="absolute inset-2 rounded-xl opacity-30 pointer-events-none"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(90deg, rgba(120,74,28,0.45) 0px, rgba(120,74,28,0.45) 26px, rgba(58,31,10,0.65) 26px, rgba(58,31,10,0.65) 29px)',
              }}
            />
            <img
              src="/parchment_torn_panel.png"
              alt="Cuộn giấy Bình Ngô Đại Cáo"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />

            <div className="relative z-10 px-7 py-8 md:px-12 md:py-10">
              {/* Thanh tiêu đề & tiến độ 4 đoạn */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#8c6b44]/40 pb-3">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-[0.2em] text-[#8c2d19]">
                    {currentScene.partLabel}
                  </div>
                  <h2 className="text-lg md:text-xl font-black text-[#4a260a]">
                    {currentScene.title}
                  </h2>
                </div>
                <div className="flex items-center gap-1.5">
                  {DAI_CAO_SCENES.map((sc, idx) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectScene(idx);
                      }}
                      className={`h-2.5 rounded-full transition-all cursor-pointer ${
                        idx === sceneIndex
                          ? 'w-7 bg-[#8c2d19]'
                          : idx < sceneIndex
                          ? 'w-2.5 bg-[#8c6b44]'
                          : 'w-2.5 bg-[#8c6b44]/35'
                      }`}
                      title={sc.partLabel}
                    />
                  ))}
                  <span className="ml-1.5 text-xs font-black text-[#6e380e]">
                    {sceneIndex + 1}/{DAI_CAO_SCENES.length}
                  </span>
                </div>
              </div>

              {/* Nội dung từng câu chữ hiện từ từ theo giọng đọc */}
              <div className="my-6 min-h-[195px] md:min-h-[215px] flex flex-col justify-center space-y-2.5 rounded-xl border border-[#8c6b44]/35 bg-[repeating-linear-gradient(90deg,rgba(196,158,98,0.13)_0px,rgba(196,158,98,0.13)_28px,rgba(139,94,43,0.14)_28px,rgba(139,94,43,0.14)_30px)] px-5 py-6 shadow-inner">
                {renderedLines.map((line, i) => (
                  <p
                    key={i}
                    className={`text-base md:text-xl leading-relaxed tracking-wide transition-opacity duration-500 ${
                      line.started ? 'opacity-100' : 'opacity-0'
                    } ${
                      line.full === 'Vừa rồi:' || line.full === 'Ta đây:'
                        ? 'font-black text-[#8c2d19] text-lg md:text-2xl'
                        : 'font-bold text-[#2b1404]'
                    }`}
                  >
                    {line.visible}
                    {line.started && !line.completed && (
                      <span className="inline-block w-0.5 h-5 ml-0.5 bg-[#8c2d19] align-middle animate-pulse" />
                    )}
                  </p>
                ))}
              </div>

              {/* Nút điều hướng phía dưới */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleReplayScene();
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-[#8c6b44]/45 bg-[#8c6b44]/10 px-3 py-2 text-xs font-bold text-[#4a260a] hover:bg-[#8c6b44]/20 cursor-pointer"
                >
                  <RotateCcw size={14} />
                  <span>Đọc lại đoạn này</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleNextScene();
                  }}
                  className="relative group px-6 py-2.5 font-black text-sm flex items-center gap-2 transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.45)] group-hover:brightness-110"
                  />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    {!isSceneFullyRevealed
                      ? 'Hiện trọn đoạn chữ'
                      : sceneIndex < DAI_CAO_SCENES.length - 1
                      ? 'Đoạn tiếp theo'
                      : 'Tiến Vào Hội Thề Lũng Nhai'}
                  </span>
                  <ChevronRight size={16} className="relative z-10 text-[#fef08a]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* GIAI ĐOẠN 2: HỘI THỀ LŨNG NHAI — 18 VỊ TƯỚNG LĨNH PHÁT THỆ */}
      {stage === 'lung_nhai' && (
        <div className="relative z-20 flex h-full flex-col items-center justify-center p-4 md:p-6">
          <div className="relative w-full max-w-5xl text-[#261304] filter drop-shadow-[0_24px_50px_rgba(0,0,0,0.92)]">
            <img
              src="/parchment_torn_panel.png"
              alt="Hội Thề Lũng Nhai"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />

            <div className="relative z-10 px-6 py-6 md:px-10 md:py-8 max-h-[90vh] overflow-y-auto no-scrollbar">
              <div className="text-center border-b border-[#8c6b44]/40 pb-3">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.22em] text-[#8c2d19]">
                  <Flame size={14} className="text-amber-600" />
                  Mùa Xuân Bính Thân · 1416 · Thanh Hóa
                  <Flame size={14} className="text-amber-600" />
                </div>
                <h2 className="mt-1 text-2xl md:text-3xl font-black text-[#5e140f]">
                  HỘI THỀ LŨNG NHAI — MƯỜI TÁM ANH HÙNG TỤ NGHĨA
                </h2>
                <p className="mt-1.5 text-xs md:text-sm italic font-semibold text-[#4a260a] max-w-3xl mx-auto">
                  &ldquo;Tôi là Lê Lợi cùng Lê Lai, Nguyễn Trãi và mười tám anh em cắt máu ăn thề, đồng tâm hợp lực,
                  quyết giữ gìn đất nước, dù sống chết cũng không quên lời thề son sắt hôm nay!&rdquo;
                </p>
              </div>

              {/* Lưới 18 tướng lĩnh Hội Thề Lũng Nhai thắp sáng lần lượt */}
              <div className="mt-4 grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {lungNhaiGenerals.map((g, idx) => {
                  const lit = idx < oathRevealedCount;
                  const isLeader = g.id === 'le_loi';
                  return (
                    <div
                      key={g.id}
                      className={`rounded-xl border-2 p-2 text-center transition-all duration-500 ${
                        lit
                          ? isLeader
                            ? 'border-[#8c2d19] bg-amber-100/95 shadow-[0_0_16px_rgba(217,119,6,0.45)] scale-100 opacity-100'
                            : 'border-[#8c6b44]/70 bg-[#f7eed8]/90 shadow-sm scale-100 opacity-100'
                          : 'border-[#8c6b44]/25 bg-stone-900/15 scale-95 opacity-30'
                      }`}
                    >
                      <div className="mx-auto w-12 h-12 md:w-14 md:h-14 rounded-lg border border-[#8c6b44]/50 bg-stone-900/15 overflow-hidden">
                        <img
                          src={g.portraitUrl || '/icons/general_token.png'}
                          alt={g.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="mt-1.5 text-[11px] font-black text-[#261304] truncate">
                        {g.name}
                      </div>
                      <div className="text-[9px] font-bold text-[#8c2d19] truncate">
                        {isLeader ? 'Minh Chủ Lam Sơn' : g.title}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Nút Phát Thệ Cắt Máu Ăn Thề để vào thẳng Bản Doanh 3D */}
              <div className="mt-5 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={handleSwearOath}
                  disabled={isSwearingSeal}
                  className="relative group px-8 py-3.5 font-black text-base transition-transform hover:scale-[1.03] active:scale-95 flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-70"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.55)] group-hover:brightness-110"
                  />
                  <span className="relative z-10 text-[#fef08a] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)] tracking-wide">
                    🩸 Cắt Máu Ăn Thề — Tiến Vào Bản Doanh Lam Sơn!
                  </span>
                </button>
                <span className="text-[11px] font-semibold text-[#5c3e23]">
                  Bắt đầu tại Tư gia Chúa công Lê Lợi (sửa chữa kho tàng &amp; lập Đại Bản Doanh 3D)
                </span>
              </div>

              {/* Đóng ấn son khi bấm phát thệ */}
              {isSwearingSeal && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/25 pointer-events-none">
                  <div
                    className="flex flex-col items-center gap-2 rounded-2xl border-4 border-[#8c2d19] bg-[#f7eed8]/95 px-8 py-5 shadow-2xl"
                    style={{ animation: 'sealStampPop 0.45s ease-out forwards' }}
                  >
                    <img src="/red_seal_stamp.png" alt="Ấn son" className="w-16 h-16 object-contain" />
                    <div className="text-lg font-black uppercase tracking-widest text-[#8c2d19]">
                      Hội Thề Đã Định · Lập Nghĩa Lam Sơn!
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const IntroCinematicOverlay: React.FC = () => {
  const showIntroCinematic = useUIStore((s) => s.showIntroCinematic);
  if (!showIntroCinematic) return null;
  return <IntroCinematicContent />;
};
