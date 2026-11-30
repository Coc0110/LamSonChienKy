import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SkipForward, Volume2, VolumeX, GripHorizontal } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { BronzePlaqueCard } from '../generals/BronzePlaqueCard';
import { sounds } from '../../utils/soundEffects';
import { speakIntroStanza, stopIntroNarration } from '../../utils/introNarration';

interface PoemLineStep {
  stanzaIndex: number;
  lead?: string;
  text: string;
  image: string;
  stanzaBreakAfter?: boolean;
}

const POEM_STEPS: PoemLineStep[] = [
  {
    stanzaIndex: 0,
    lead: 'Vừa rồi:',
    text: 'Nhân họ Hồ chính sự phiền hà',
    image: '/intro/line_01_ho_court.jpg',
  },
  {
    stanzaIndex: 0,
    text: 'Để trong nước lòng dân oán hận',
    image: '/intro/line_02_people_resentment.jpg',
  },
  {
    stanzaIndex: 0,
    text: 'Quân cuồng Minh thừa cơ gây hoạ',
    image: '/intro/intro_1_invasion.jpg',
  },
  {
    stanzaIndex: 0,
    text: 'Bọn gian tà còn bán nước cầu vinh...',
    image: '/intro/line_04_traitors.jpg',
    stanzaBreakAfter: true,
  },
  {
    stanzaIndex: 1,
    text: 'Thằng há miệng, đứa nhe răng, máu mỡ bấy no nê chưa chán,',
    image: '/intro/line_05_ming_greed.jpg',
  },
  {
    stanzaIndex: 1,
    text: 'Nay xây nhà, mai đắp đất, chân tay nào phục dịch cho vừa?',
    image: '/intro/intro_2_oppression.jpg',
    stanzaBreakAfter: true,
  },
  {
    stanzaIndex: 2,
    text: 'Độc ác thay, trúc Nam Sơn không ghi hết tội,',
    image: '/intro/line_07_nam_son_bamboo.jpg',
  },
  {
    stanzaIndex: 2,
    text: 'Dơ bẩn thay, nước Đông Hải không rửa sạch mùi!',
    image: '/intro/intro_3_outrage.jpg',
  },
  {
    stanzaIndex: 2,
    text: 'Lẽ nào trời đất dung tha? Ai bảo thần dân chịu được?',
    image: '/intro/line_09_heavens_wrath.jpg',
    stanzaBreakAfter: true,
  },
  {
    stanzaIndex: 3,
    lead: 'Ta đây:',
    text: 'Núi Lam sơn dấy nghĩa',
    image: '/intro/intro_4_lamson.jpg',
  },
  {
    stanzaIndex: 3,
    text: 'Chốn hoang dã nương mình',
    image: '/intro/line_11_wilderness.jpg',
  },
  {
    stanzaIndex: 3,
    text: 'Ngẫm thù lớn há đội trời chung',
    image: '/intro/line_12_vow_sky.jpg',
  },
  {
    stanzaIndex: 3,
    text: 'Căm giặc nước thề không cùng sống !!',
    image: '/intro/line_13_drawn_sword.jpg',
  },
];

const LUNG_NHAI_ORDER = [
  'le_loi',
  'le_lai',
  'le_than',
  'le_van_linh',
  'le_van_an',
  'trinh_kha',
  'truong_loi',
  'le_lieu',
  'bui_quoc_hung',
  'le_ninh',
  'le_hiem',
  'vu_uy',
  'luu_nhan_chu',
  'le_sat',
  'le_hoi',
  'dinh_le',
  'dinh_lan',
  'truong_chien',
] as const;

const OATH_PART1_PREFIX =
  'Bui !\nNăm Bính Thân, này mồng một Kỷ Mão đến ngày 12 Canh Dần. Tại nước A Nam, lộ Khả Lam, tôi là phụ đạo ';
const OATH_PART1_SUFFIX =
  ', tuy sinh khác họ, quê quán xa cách nhưng kết nghĩa cùng nhau, xem nhau như cùng tổ liền cành. Tuy phần vinh hiển có khác nhau, nhưng nguyện đem tình đối xử với nhau như người không khác họ.';
const OATH_PART2_TEXT =
  'Nay có kẻ bằng đảng xâm chiếm nước ta, qua cửa quan làm hại, nên Lê Lợi cùng Lê Lai đến Trương Chiến, 18 người chung sức đồng lòng, giữ gìn đất nước làm cho xóm làng được ăn ở yên lành. Thề sống chết cùng nhau, không dám quên lời thề son sắt.\nKính cẩn tâu trình !!';

function mod18SignedDiff(index: number, centerPos: number): number {
  const raw = (((index - centerPos) % 18) + 27) % 18;
  return raw - 9;
}

const IntroCinematicContent: React.FC = () => {
  const setShowIntroCinematic = useUIStore((s) => s.setShowIntroCinematic);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);
  const generals = useGameStore((s) => s.generals);
  const cities = useGameStore((s) => s.cities);

  const [stage, setStage] = useState<'dai_cao' | 'lung_nhai'>('dai_cao');
  const [lineIndex, setLineIndex] = useState(0);
  const [prevImage, setPrevImage] = useState(POEM_STEPS[0].image);
  const [revealedChars, setRevealedChars] = useState(0);
  const [voiceEnabled, setVoiceEnabled] = useState(() => sounds.enabled);

  // Stage 2: Hội Thề Lũng Nhai states
  const [oathPart, setOathPart] = useState<0 | 1>(0);
  const [slammedCount, setSlammedCount] = useState(0);
  const [lastSlammedIdx, setLastSlammedIdx] = useState<number | null>(null);
  const [targetPos, setTargetPos] = useState(0);
  const [visualPos, setVisualPos] = useState(0);
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [isSwearingSeal, setIsSwearingSeal] = useState(false);

  const targetPosRef = useRef(0);
  const draggingRef = useRef<{
    active: boolean;
    startX: number;
    startTarget: number;
    moved: boolean;
  }>({ active: false, startX: 0, startTarget: 0, moved: false });

  const orderedGenerals = useMemo(() => {
    const byId = new Map(generals.map((g) => [g.id, g]));
    const picked = LUNG_NHAI_ORDER.map((id) => byId.get(id)).filter(
      (g): g is NonNullable<typeof g> => Boolean(g)
    );
    if (picked.length < 18) {
      const seen = new Set(picked.map((g) => g.id));
      for (const g of generals) {
        if (g.unlocked && !seen.has(g.id)) {
          picked.push(g);
          seen.add(g.id);
          if (picked.length >= 18) break;
        }
      }
    }
    return picked.slice(0, 18);
  }, [generals]);

  const currentStep = POEM_STEPS[lineIndex] ?? POEM_STEPS[0];
  const currentStepSpeakText = currentStep.lead
    ? `${currentStep.lead} ${currentStep.text}`
    : currentStep.text;
  const isCurrentLineRevealed = revealedChars >= currentStep.text.length;

  const enterLamSon3DBase = useCallback(() => {
    stopIntroNarration();
    const base =
      cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      cities.find((c) => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp')) ||
      cities[0];
    setShowIntroCinematic(false);
    setActiveRegion3D({ cityId: base?.id || 'lam_son', mode: 'base_build' });
  }, [cities, setShowIntroCinematic, setActiveRegion3D]);

  const advancePoemStep = useCallback(() => {
    if (lineIndex < POEM_STEPS.length - 1) {
      setPrevImage(POEM_STEPS[lineIndex].image);
      setRevealedChars(0);
      setLineIndex((i) => i + 1);
    } else {
      stopIntroNarration();
      sounds.playDrum();
      setStage('lung_nhai');
    }
  }, [lineIndex]);

  // Typewriter reveal for current poem line
  useEffect(() => {
    if (stage !== 'dai_cao') return;
    const stepLen = currentStep.text.length;
    const id = window.setInterval(() => {
      setRevealedChars((prev) => {
        if (prev >= stepLen) {
          window.clearInterval(id);
          return prev;
        }
        return prev + 1;
      });
    }, 32);
    return () => window.clearInterval(id);
  }, [stage, lineIndex, currentStep.text.length]);

  // Voice narration + auto-advance for each line of Bình Ngô Đại Cáo
  useEffect(() => {
    if (stage !== 'dai_cao') return;
    const cancelSpeak = speakIntroStanza(currentStepSpeakText, {
      enabled: voiceEnabled,
      rate: 0.9,
      pitch: 0.9,
      pauseAfterMs: 650,
      onEnd: advancePoemStep,
    });
    return () => cancelSpeak();
  }, [stage, lineIndex, currentStepSpeakText, voiceEnabled, advancePoemStep]);

  // Sync targetPosRef & smooth rAF carousel spring
  useEffect(() => {
    targetPosRef.current = targetPos;
  }, [targetPos]);

  useEffect(() => {
    if (stage !== 'lung_nhai') return;
    let rafId = 0;
    const tick = () => {
      setVisualPos((prev) => {
        const diff = targetPosRef.current - prev;
        if (Math.abs(diff) < 0.004) return targetPosRef.current;
        return prev + diff * 0.16;
      });
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [stage]);

  // Stage 2 Part 1: Narration + sequential 18 bronze card slams
  useEffect(() => {
    if (stage !== 'lung_nhai' || oathPart !== 0) return;

    const fullPart1Text =
      OATH_PART1_PREFIX +
      orderedGenerals.map((g, i) => (i === 0 ? `${g.name} đứng đầu, với` : g.name)).join(', ') +
      OATH_PART1_SUFFIX;

    const timers: number[] = [];
    const leadDelayMs = 1500;
    const cardCadenceMs = 640;

    orderedGenerals.forEach((_, idx) => {
      const t = window.setTimeout(() => {
        setSlammedCount(idx + 1);
        setLastSlammedIdx(idx);
        setTargetPos(idx);
        sounds.playClick();
      }, leadDelayMs + idx * cardCadenceMs);
      timers.push(t);
    });

    const slamSequenceEndMs = leadDelayMs + orderedGenerals.length * cardCadenceMs + 750;
    const rotateBackToLeLoiTimer = window.setTimeout(() => {
      setLastSlammedIdx(null);
      setTargetPos(18); // Xoay vòng đưa thẻ Lê Lợi từ bên phải về chính giữa
    }, slamSequenceEndMs);
    timers.push(rotateBackToLeLoiTimer);

    let narrationDone = false;
    let slamDone = false;
    const maybeAdvancePart2 = () => {
      if (narrationDone && slamDone) {
        setOathPart(1);
      }
    };

    const slamReadyTimer = window.setTimeout(() => {
      slamDone = true;
      maybeAdvancePart2();
    }, slamSequenceEndMs + 750);
    timers.push(slamReadyTimer);

    const cancelSpeak = speakIntroStanza(fullPart1Text, {
      enabled: voiceEnabled,
      rate: 0.96,
      pitch: 0.9,
      pauseAfterMs: 500,
      fallbackDurationMs: slamSequenceEndMs + 850,
      onEnd: () => {
        narrationDone = true;
        maybeAdvancePart2();
      },
    });

    return () => {
      timers.forEach((t) => window.clearTimeout(t));
      cancelSpeak();
    };
  }, [stage, oathPart, orderedGenerals, voiceEnabled]);

  // Stage 2 Part 2: Final oath narration
  useEffect(() => {
    if (stage !== 'lung_nhai' || oathPart !== 1) return;
    const cancelSpeak = speakIntroStanza(OATH_PART2_TEXT, {
      enabled: voiceEnabled,
      rate: 0.92,
      pitch: 0.9,
    });
    return () => cancelSpeak();
  }, [stage, oathPart, voiceEnabled]);

  useEffect(() => () => stopIntroNarration(), []);

  const handleToggleVoice = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !voiceEnabled;
    setVoiceEnabled(next);
    if (!next) {
      stopIntroNarration();
    } else {
      sounds.setEnabled(true);
    }
  };

  const handlePoemScreenClick = () => {
    if (stage !== 'dai_cao') return;
    if (!isCurrentLineRevealed) {
      setRevealedChars(currentStep.text.length);
      return;
    }
    sounds.playPaper();
    advancePoemStep();
  };

  const handleFastForwardOath = () => {
    if (slammedCount < orderedGenerals.length) {
      setSlammedCount(orderedGenerals.length);
      setLastSlammedIdx(null);
      setTargetPos(18);
      setOathPart(1);
      sounds.playDrum();
    } else if (oathPart === 0) {
      setTargetPos(18);
      setOathPart(1);
    }
  };

  const handleSwearFinal = () => {
    if (isSwearingSeal) return;
    setIsSwearingSeal(true);
    stopIntroNarration();
    sounds.playDrum();
    sounds.playGong();
    window.setTimeout(() => {
      enterLamSon3DBase();
    }, 750);
  };

  // Drag handlers on single container (interactive circular ring once all 18 cards have landed)
  const canDragRing = stage === 'lung_nhai' && slammedCount >= orderedGenerals.length;

  const handleCarouselPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canDragRing) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = {
      active: true,
      startX: e.clientX,
      startTarget: targetPosRef.current,
      moved: false,
    };
  };

  const handleCarouselPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current.active) return;
    const dx = e.clientX - draggingRef.current.startX;
    if (Math.abs(dx) > 6) draggingRef.current.moved = true;
    const nextPos = draggingRef.current.startTarget - dx / 135;
    setTargetPos(nextPos);
  };

  const handleCarouselPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current.active) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    draggingRef.current.active = false;
    setTargetPos((p) => Math.round(p));
  };

  const handleCarouselWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!canDragRing) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (delta === 0) return;
    setTargetPos((p) => Math.round(p + (delta > 0 ? 1 : -1)));
  };

  // Build visible stanza lines for Stage 1 (no paper, pure poetry over keyword art)
  const activeStanzaSteps = POEM_STEPS.map((s, idx) => ({ ...s, globalIdx: idx })).filter(
    (s) => s.stanzaIndex === currentStep.stanzaIndex && s.globalIdx <= lineIndex
  );

  const activeCenterIndex = ((Math.round(visualPos) % 18) + 18) % 18;
  const highlightedGeneralIdx = slammedCount > 0 ? slammedCount - 1 : -1;

  return (
    <div
      className="fixed inset-0 z-[2950] overflow-hidden bg-black font-serif select-none"
      role="dialog"
      aria-label="Khúc Khai Từ Bình Ngô Đại Cáo và Hội Thề Lũng Nhai"
    >
      <style>{`
        @keyframes kenBurnsSlow {
          0% { transform: scale(1) translate3d(0, 0, 0); }
          100% { transform: scale(1.08) translate3d(-1.2%, -0.8%, 0); }
        }
        @keyframes sceneFadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes cardSlamIn {
          0% {
            transform: translate3d(0, -170px, 280px) scale(1.95) rotate(-6deg);
            filter: drop-shadow(0 0 28px rgba(251, 191, 36, 0.95));
            opacity: 0.25;
          }
          65% {
            transform: translate3d(0, 8px, 20px) scale(0.95) rotate(1deg);
            filter: drop-shadow(0 0 22px rgba(245, 158, 11, 0.85));
            opacity: 1;
          }
          100% {
            transform: translate3d(0, 0, 0) scale(1) rotate(0deg);
            filter: drop-shadow(0 12px 24px rgba(0, 0, 0, 0.7));
            opacity: 1;
          }
        }
        @keyframes sealStampPop {
          0% { transform: scale(2.1) rotate(-18deg); opacity: 0; }
          65% { transform: scale(0.95) rotate(-6deg); opacity: 1; }
          100% { transform: scale(1) rotate(-8deg); opacity: 1; }
        }
      `}</style>

      {/* Thanh điều khiển tối giản góc trên phải */}
      <div className="absolute top-4 right-5 z-40 flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleVoice}
          className="flex items-center gap-1.5 rounded-full border border-amber-200/35 bg-black/60 px-3.5 py-1.5 text-xs font-bold text-amber-100 hover:bg-black/85 cursor-pointer backdrop-blur-xs"
        >
          {voiceEnabled ? (
            <Volume2 size={14} className="text-amber-300" />
          ) : (
            <VolumeX size={14} className="opacity-70" />
          )}
          <span>{voiceEnabled ? 'Giọng Đọc: Bật' : 'Giọng Đọc: Tắt'}</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            enterLamSon3DBase();
          }}
          className="flex items-center gap-1 rounded-full border border-amber-200/35 bg-black/60 px-3.5 py-1.5 text-xs font-bold text-amber-100 hover:bg-red-950/90 cursor-pointer backdrop-blur-xs"
        >
          <SkipForward size={14} />
          <span>Bỏ qua đoạn dẫn</span>
        </button>
      </div>

      {/* ==================================================================== */}
      {/* GIAI ĐOẠN 1: BÌNH NGÔ ĐẠI CÁO (KHÔNG NỀN GIẤY, ẢNH THEO TỪNG CÂU)     */}
      {/* ==================================================================== */}
      {stage === 'dai_cao' && (
        <div
          onClick={handlePoemScreenClick}
          className="relative h-full w-full cursor-pointer"
        >
          {/* Lớp tranh nền khớp keyword từng câu thơ (giữ nền trước phía sau để không bao giờ lộ nền đen) */}
          <div className="absolute inset-0">
            <img
              src={prevImage}
              alt=""
              className="absolute inset-0 h-full w-full object-cover"
              draggable={false}
            />
            <img
              key={currentStep.image}
              src={currentStep.image}
              alt={currentStep.text}
              className="absolute inset-0 h-full w-full object-cover"
              style={{
                animation: 'sceneFadeIn 0.55s ease-out forwards, kenBurnsSlow 14s ease-in-out infinite alternate',
              }}
              draggable={false}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/35 to-black/85" />
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_32%,rgba(0,0,0,0.72)_100%)]" />
          </div>

          {/* Lời thơ trực tiếp trên nền tranh vẽ, không khung giấy, không chia 4 thiên */}
          <div className="relative z-20 flex h-full flex-col items-center justify-end pb-16 md:pb-24 px-6 text-center">
            <div className="max-w-4xl space-y-2.5 md:space-y-3">
              {activeStanzaSteps.map((step) => {
                const isCurrent = step.globalIdx === lineIndex;
                const displayLine = isCurrent
                  ? step.text.slice(0, revealedChars)
                  : step.text;
                const doneLine = !isCurrent || isCurrentLineRevealed;
                return (
                  <div key={step.globalIdx} className="space-y-1.5">
                    {step.lead && (
                      <div className="text-xl md:text-3xl font-black text-amber-300 tracking-wide drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)]">
                        {step.lead}
                      </div>
                    )}
                    <p
                      className={`leading-relaxed tracking-wide transition-all duration-500 drop-shadow-[0_3px_12px_rgba(0,0,0,0.98)] ${
                        isCurrent
                          ? 'text-xl md:text-3xl font-black text-amber-50'
                          : 'text-base md:text-2xl font-bold text-amber-100/80'
                      }`}
                    >
                      {displayLine}
                      {isCurrent && !doneLine && (
                        <span className="inline-block w-0.5 h-6 ml-1 bg-amber-300 align-middle animate-pulse" />
                      )}
                    </p>
                    {step.stanzaBreakAfter && step.text.slice(-3) !== '...' && (
                      <div className="text-xl md:text-2xl font-black tracking-[0.45em] text-amber-200/85 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
                        ...
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="mt-8 text-[11px] font-semibold tracking-widest uppercase text-amber-200/65">
              Nhấn vào màn hình để chuyển nhanh ({lineIndex + 1}/{POEM_STEPS.length})
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* GIAI ĐOẠN 2: HỘI THỀ LŨNG NHAI — ĐỈNH ĐỒI NHÌN TỪ TRÊN + VÒNG 18 THẺ  */}
      {/* ==================================================================== */}
      {stage === 'lung_nhai' && (
        <div className="relative flex h-full w-full flex-col justify-between">
          {/* Nền đỉnh đồi Lũng Nhai nhìn từ trên xuống sau lưng 18 tướng */}
          <div className="absolute inset-0">
            <img
              src="/intro/intro_lung_nhai_hilltop.jpg"
              alt="Hội Thề Lũng Nhai trên đỉnh đồi bố cáo thiên địa"
              className="h-full w-full object-cover"
              style={{ animation: 'kenBurnsSlow 18s ease-in-out infinite alternate' }}
              draggable={false}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/30 to-black/90" />
          </div>

          {/* Tiêu đề trang trọng phía trên */}
          <div className="relative z-20 pt-4 px-6 text-center pointer-events-none">
            <div className="text-[11px] font-black uppercase tracking-[0.26em] text-amber-300 drop-shadow">
              Mùa Xuân Bính Thân · 1416 · Đỉnh Đồi Lũng Nhai
            </div>
            <h2 className="mt-0.5 text-xl md:text-2xl font-black tracking-wide text-amber-50 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              LỄ BỐ CÁO THIÊN ĐỊA — HỘI THỀ LŨNG NHAI
            </h2>
          </div>

          {/* Vùng trung tâm: 18 thẻ đồng danh tướng bay đập xuống chính giữa & xếp vòng ngang */}
          <div
            className={`relative z-20 flex-1 flex items-center justify-center overflow-hidden ${
              canDragRing ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            style={{ perspective: '1450px' }}
            onPointerDown={handleCarouselPointerDown}
            onPointerMove={handleCarouselPointerMove}
            onPointerUp={handleCarouselPointerUp}
            onPointerCancel={handleCarouselPointerUp}
            onWheel={handleCarouselWheel}
          >
            <div className="relative flex h-72 w-full items-center justify-center">
              {orderedGenerals.map((g, idx) => {
                if (idx >= slammedCount) return null;

                const isRingComplete = slammedCount >= orderedGenerals.length;
                const diff = isRingComplete
                  ? mod18SignedDiff(idx, visualPos)
                  : idx - visualPos;

                if (Math.abs(diff) > 4.6) return null;

                const absD = Math.abs(diff);
                const translateX = diff * 148 - Math.sign(diff) * absD * absD * 3.5;
                const translateZ = -absD * 78;
                const rotateY = diff * -11.5;
                const scale = Math.max(0.68, 1.08 - absD * 0.11);
                const opacity = Math.max(0, 1 - absD * 0.19);
                const zIndex = 40 - Math.round(absD * 4);
                const isCentered = isRingComplete
                  ? idx === activeCenterIndex
                  : Math.abs(diff) < 0.45;
                const isSlammingNow = idx === lastSlammedIdx;

                return (
                  <div
                    key={g.id}
                    className={`absolute left-1/2 top-1/2 ${
                      isCentered ? 'pointer-events-auto' : 'pointer-events-none'
                    }`}
                    style={{
                      transform: `translate(-50%, -50%) translate3d(${translateX}px, 0px, ${translateZ}px) rotateY(${rotateY}deg) scale(${scale})`,
                      opacity,
                      zIndex,
                    }}
                  >
                    <div
                      style={
                        isSlammingNow
                          ? { animation: 'cardSlamIn 0.46s cubic-bezier(0.22, 1, 0.36, 1) forwards' }
                          : undefined
                      }
                    >
                      <BronzePlaqueCard
                        general={g}
                        size="sm"
                        selected={isCentered}
                        flipped={flippedId === g.id}
                        onClick={() => {
                          if (!canDragRing || draggingRef.current.moved || !isCentered) return;
                          setFlippedId((prev) => (prev === g.id ? null : g.id));
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {canDragRing && (
              <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-black/65 px-3.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-xs">
                <GripHorizontal size={14} className="text-amber-300" />
                <span>Kéo ngang hoặc lăn chuột để xoay vòng 18 thẻ bài · Nhấn thẻ giữa để lật xem mặt sau</span>
              </div>
            )}
          </div>

          {/* Hộp thoại tấu cáo phía dưới màn hình */}
          <div className="relative z-30 mx-auto mb-4 w-[calc(100%-2rem)] max-w-4xl">
            <div
              onClick={oathPart === 0 ? handleFastForwardOath : undefined}
              className={`rounded-2xl border-2 border-amber-500/55 bg-stone-950/90 px-5 py-4 text-amber-50 shadow-[0_18px_45px_rgba(0,0,0,0.92)] backdrop-blur-md ${
                oathPart === 0 ? 'cursor-pointer' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 pb-2 mb-2.5">
                <div className="flex items-center gap-2.5">
                  <img
                    src={orderedGenerals[0]?.portraitUrl || '/generals/le_loi.png'}
                    alt="Phụ đạo Lê Lợi"
                    className="h-9 w-9 rounded-lg border border-amber-400/60 object-cover"
                  />
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-amber-300">
                      Phụ Đạo Lê Lợi — Tấu Cáo Thiên Địa
                    </div>
                    <div className="text-[10px] font-semibold text-amber-200/70">
                      {slammedCount}/{orderedGenerals.length} vị tướng đã hợp thề
                    </div>
                  </div>
                </div>

                {oathPart === 0 ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleFastForwardOath();
                    }}
                    className="rounded-lg border border-amber-400/40 bg-amber-900/40 px-3 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-800/60 cursor-pointer"
                  >
                    Tụ đủ 18 thẻ &amp; đọc đoạn thệ
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSwearFinal}
                    disabled={isSwearingSeal}
                    className="rounded-xl border border-amber-300/70 bg-gradient-to-r from-[#8c2d19] to-[#b91c1c] px-5 py-1.5 text-xs font-black text-amber-100 shadow-lg hover:brightness-110 active:scale-95 cursor-pointer disabled:opacity-60"
                  >
                    🩸 Hoàn Tất Hội Thề — Vào Bản Doanh 3D
                  </button>
                )}
              </div>

              {oathPart === 0 ? (
                <p className="text-xs md:text-sm leading-relaxed text-amber-50/95">
                  <span className="font-black text-amber-300">Bui ! </span>
                  Năm Bính Thân, này mồng một Kỷ Mão đến ngày 12 Canh Dần. Tại nước A Nam, lộ Khả Lam, tôi là phụ đạo{' '}
                  {orderedGenerals.map((g, idx) => {
                    const isActive = idx === highlightedGeneralIdx;
                    const isLanded = idx <= highlightedGeneralIdx;
                    const suffix =
                      idx === 0
                        ? ' đứng đầu, với '
                        : idx < orderedGenerals.length - 1
                        ? ', '
                        : '';
                    return (
                      <React.Fragment key={g.id}>
                        <span
                          className={`transition-colors duration-300 ${
                            isActive
                              ? 'font-black text-amber-300 underline decoration-amber-400'
                              : isLanded
                              ? 'font-bold text-amber-200'
                              : 'text-amber-100/70'
                          }`}
                        >
                          {g.name}
                        </span>
                        {suffix}
                      </React.Fragment>
                    );
                  })}
                  {OATH_PART1_SUFFIX}
                </p>
              ) : (
                <p className="text-xs md:text-sm leading-relaxed text-amber-50/95 whitespace-pre-line">
                  {OATH_PART2_TEXT}
                </p>
              )}
            </div>
          </div>

          {/* Ấn son đỏ khi hoàn tất hội thề */}
          {isSwearingSeal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 pointer-events-none">
              <div
                className="flex flex-col items-center gap-2 rounded-2xl border-4 border-[#8c2d19] bg-[#f7eed8]/95 px-8 py-5 text-[#8c2d19] shadow-2xl"
                style={{ animation: 'sealStampPop 0.45s ease-out forwards' }}
              >
                <img src="/red_seal_stamp.png" alt="Ấn son" className="w-16 h-16 object-contain" />
                <div className="text-lg font-black uppercase tracking-widest">
                  Mười Tám Anh Hùng Đồng Tâm Diệt Tặc!
                </div>
              </div>
            </div>
          )}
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
