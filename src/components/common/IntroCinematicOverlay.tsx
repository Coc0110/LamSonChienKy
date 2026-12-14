import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, GripHorizontal, SkipForward, Volume2, VolumeX } from 'lucide-react';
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
    text: 'Bọn gian tà còn bán nước cầu vinh',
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

const POEM_SUMMARY_IMAGE = '/intro/intro_poem_summary.jpg';

const STANZA_LINE_INDICES: number[][] = [0, 1, 2, 3].map((stIdx) =>
  POEM_STEPS.reduce<number[]>((acc, s, i) => {
    if (s.stanzaIndex === stIdx) acc.push(i);
    return acc;
  }, [])
);

interface StanzaSpeechSpan {
  globalIdx: number;
  startChar: number;
  textStartChar: number;
  endChar: number;
}

function buildStanzaSpeechPlan(stanzaIndex: number): {
  fullText: string;
  spans: StanzaSpeechSpan[];
} {
  const indices = STANZA_LINE_INDICES[stanzaIndex] ?? [];
  const rawSegments = indices.map((gi, localIdx) => {
    const step = POEM_STEPS[gi];
    const leadPrefix = step.lead ? `${step.lead} ` : '';
    const full = leadPrefix + step.text;
    const isLast = localIdx === indices.length - 1;
    const sep = isLast
      ? /[.!?]$/.test(step.text.trim())
        ? ''
        : '.'
      : /[,!?:.]$/.test(step.text.trim())
      ? ' '
      : ', ';
    return { gi, leadPrefix, text: step.text, full, sep };
  });

  const spans: StanzaSpeechSpan[] = rawSegments.map((seg, localIdx) => {
    const startChar = rawSegments
      .slice(0, localIdx)
      .reduce((sum, prev) => sum + prev.full.length + prev.sep.length, 0);
    return {
      globalIdx: seg.gi,
      startChar,
      textStartChar: startChar + seg.leadPrefix.length,
      endChar: startChar + seg.full.length,
    };
  });

  return {
    fullText: rawSegments.map((s) => s.full + s.sep).join(''),
    spans,
  };
}

interface HistorySlide {
  eraLabel: string;
  text: string;
}

const HISTORY_SLIDES: HistorySlide[] = [
  {
    eraLabel: '1400 · NHÀ HỒ KHỞI LẬP',
    text: 'Năm 1400, Hồ Quý Ly soán ngôi nhà Trần, lập ra nhà Hồ, cải quốc hiệu thành Đại Ngu.',
  },
  {
    eraLabel: '1400 – 1406 · LÒNG DÂN BẤT MÃN',
    text: 'Nhưng vì soán ngôi không danh chính ngôn thuận, lại tiến hành nhiều cải cách làm thay đổi sâu rộng hệ thống chính trị và xã hội, động chạm đến lợi ích của nhiều tầng lớp — khiến lòng dân bất mãn, triều chính lung lay.',
  },
  {
    eraLabel: '1406 – 1407 · GIẶC MINH XÂM LƯỢC',
    text: 'Mượn cớ "Phù Trần diệt Hồ", năm 1406 nhà Minh xua hàng chục vạn quân tràn sang xâm lược. Mất đi chỗ dựa lòng dân, quân nhà Hồ nhanh chóng thất bại; cha con Hồ Quý Ly bị bắt giải về phương Bắc.',
  },
  {
    eraLabel: '1407 – 1415 · ÁCH ĐÔ HỘ HÀ KHẮC',
    text: 'Giặc Minh đổi nước ta thành quận Giao Chỉ, thi hành chính sách đồng hóa và bóc lột tàn bạo: đốt phá văn hiến, vơ vét của cải, bắt dân đắp thành xây lũy. Các cuộc khởi nghĩa Hậu Trần nối tiếp nổ ra nhưng đều bị dìm trong bể máu.',
  },
  {
    eraLabel: 'THANH HÓA · HÀO TRƯỞNG LAM SƠN',
    text: 'Giữa cảnh nước mất nhà tan, tại vùng rừng núi Lam Sơn đất Thanh Hóa, phụ đạo Lê Lợi dốc hết gia sản chiêu hiền đãi sĩ, bí mật nuôi quân ngay trong tư gia, nuôi chí lớn đánh đuổi ngoại xâm.',
  },
  {
    eraLabel: 'MÙA XUÂN BÍNH THÂN · 1416',
    text: 'Năm 1416, trên đỉnh đồi Lũng Nhai, phụ đạo Lê Lợi cùng mười bảy bậc anh hùng hào kiệt đã lập đàn tế cáo thiên địa, cắt máu ăn thề — khai mở Hội Thề Lũng Nhai lịch sử.',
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

  const [stage, setStage] = useState<'dai_cao' | 'history_context' | 'lung_nhai'>('dai_cao');
  const [voiceEnabled, setVoiceEnabled] = useState(() => sounds.enabled);

  // Stage 1: Bình Ngô Đại Cáo (nhịp "," giữa các câu, khoảng nghỉ mờ về nền đen giữa các khổ)
  const [lineIndex, setLineIndex] = useState(0);
  const [revealedChars, setRevealedChars] = useState(0);
  const [isPoemFinished, setIsPoemFinished] = useState(false);
  const [isInterStanzaDip, setIsInterStanzaDip] = useState(false);
  const [imagePair, setImagePair] = useState<{
    active: string | null;
    outgoing: string | null;
    fadeDurationMs: number;
    fadeIn: boolean;
  }>({
    active: POEM_STEPS[0].image,
    outgoing: null,
    fadeDurationMs: 1150,
    fadeIn: true,
  });

  // Stage 2: Tóm tắt bối cảnh lịch sử (màn hình đen, hiển thị trọn đoạn với hiệu ứng mờ -> hiện)
  const [historyIndex, setHistoryIndex] = useState(0);
  const [historyVisible, setHistoryVisible] = useState(true);

  // Stage 3: Hội Thề Lũng Nhai
  const [oathPart, setOathPart] = useState<0 | 1>(0);
  const [slammedCount, setSlammedCount] = useState(0);
  const [lastSlammedIdx, setLastSlammedIdx] = useState<number | null>(null);
  const [targetPos, setTargetPos] = useState(0);
  const [visualPos, setVisualPos] = useState(0);
  const [flippedId, setFlippedId] = useState<string | null>(null);
  const [isSwearingSeal, setIsSwearingSeal] = useState(false);

  const lineIndexRef = useRef(0);
  const lastStanzaRef = useRef(0);
  const minStanzaCharRef = useRef(0);
  const slammedCountRef = useRef(0);
  const targetPosRef = useRef(0);
  const historyLockRef = useRef(false);
  const draggingRef = useRef<{
    active: boolean;
    startX: number;
    startTarget: number;
    moved: boolean;
  }>({ active: false, startX: 0, startTarget: 0, moved: false });

  useEffect(() => {
    lineIndexRef.current = lineIndex;
  }, [lineIndex]);

  useEffect(() => {
    targetPosRef.current = targetPos;
  }, [targetPos]);

  useEffect(() => {
    slammedCountRef.current = slammedCount;
  }, [slammedCount]);

  // Preload toàn bộ tranh Stage 1 + tranh tổng kết + tranh Lũng Nhai để chuyển cảnh không bị giật
  useEffect(() => {
    const urls = [
      ...new Set([
        ...POEM_STEPS.map((s) => s.image),
        POEM_SUMMARY_IMAGE,
        '/intro/intro_lung_nhai_hilltop.jpg',
      ]),
    ];
    urls.forEach((src) => {
      const img = new Image();
      img.src = src;
    });
  }, []);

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

  const oathPart1Data = useMemo(() => {
    const segments = orderedGenerals.map((g, i) =>
      i === 0 ? `${g.name} đứng đầu, với ` : i < orderedGenerals.length - 1 ? `${g.name}, ` : g.name
    );
    const offsets = segments.map((_, idx) =>
      segments
        .slice(0, idx)
        .reduce((sum, prevSeg) => sum + prevSeg.length, OATH_PART1_PREFIX.length)
    );
    return {
      fullText: OATH_PART1_PREFIX + segments.join('') + OATH_PART1_SUFFIX,
      nameOffsets: offsets,
    };
  }, [orderedGenerals]);

  const currentStep = POEM_STEPS[lineIndex] ?? POEM_STEPS[0];
  const activeStanzaIndex = currentStep.stanzaIndex;
  const isCurrentLineRevealed = revealedChars >= currentStep.text.length;
  const targetPoemImage = isPoemFinished ? POEM_SUMMARY_IMAGE : currentStep.image;
  const currentHistory = HISTORY_SLIDES[historyIndex] ?? HISTORY_SLIDES[0];

  const enterLamSon3DBase = useCallback(() => {
    stopIntroNarration();
    const base =
      cities.find((c) => c.id === 'lam_son' && c.faction === 'lam_son') ||
      cities.find((c) => c.faction === 'lam_son' && (c.hasBase || c.type === 'camp')) ||
      cities[0];
    setShowIntroCinematic(false);
    setActiveRegion3D({ cityId: base?.id || 'lam_son', mode: 'base_build' });
  }, [cities, setShowIntroCinematic, setActiveRegion3D]);

  // Chuyển ảnh: mờ về nền đen giữa các khổ, hòa tan đồng thời chậm rãi trong cùng khổ
  const activePoemImage = imagePair.active;
  useEffect(() => {
    if (stage !== 'dai_cao' || isInterStanzaDip || targetPoemImage === activePoemImage) return;
    const targetStanza = isPoemFinished ? -1 : currentStep.stanzaIndex;
    const isStanzaJump = targetStanza !== lastStanzaRef.current;

    if (activePoemImage === null) {
      lastStanzaRef.current = targetStanza;
      const tShow = window.setTimeout(() => {
        setImagePair({
          active: targetPoemImage,
          outgoing: null,
          fadeDurationMs: 1150,
          fadeIn: true,
        });
      }, 0);
      return () => window.clearTimeout(tShow);
    }

    if (isStanzaJump) {
      lastStanzaRef.current = targetStanza;
      const tDip = window.setTimeout(() => {
        setImagePair((prev) => ({
          active: null,
          outgoing: prev.active,
          fadeDurationMs: 450,
          fadeIn: false,
        }));
      }, 0);
      const tRise = window.setTimeout(() => {
        setImagePair({
          active: targetPoemImage,
          outgoing: null,
          fadeDurationMs: 1150,
          fadeIn: true,
        });
      }, 480);
      return () => {
        window.clearTimeout(tDip);
        window.clearTimeout(tRise);
      };
    }

    const tStart = window.setTimeout(() => {
      setImagePair((prev) =>
        prev.active === targetPoemImage
          ? prev
          : {
              active: targetPoemImage,
              outgoing: prev.active,
              fadeDurationMs: 1150,
              fadeIn: true,
            }
      );
    }, 0);
    const tClear = window.setTimeout(() => {
      setImagePair((prev) => ({ ...prev, outgoing: null }));
    }, 1200);
    return () => {
      window.clearTimeout(tStart);
      window.clearTimeout(tClear);
    };
  }, [stage, isInterStanzaDip, targetPoemImage, activePoemImage, isPoemFinished, currentStep.stanzaIndex]);

  // Stage 1: Đọc nguyên khổ thơ (ngắt nhẹ dấu "," giữa các câu trong khổ, mờ về nền đen trong lúc nghỉ giữa khổ)
  useEffect(() => {
    if (stage !== 'dai_cao' || isPoemFinished) return;

    const { fullText, spans } = buildStanzaSpeechPlan(activeStanzaIndex);
    const currentIdxAtStart = lineIndexRef.current;
    const matchingSpan = spans.find((sp) => sp.globalIdx === currentIdxAtStart);
    minStanzaCharRef.current = matchingSpan ? matchingSpan.startChar : 0;

    let hasBoundary = false;
    let boundaryChar = minStanzaCharRef.current;
    let lastBoundaryAt = Date.now();
    let effectiveStartTime = Date.now() + (voiceEnabled ? 350 : 0);
    const charsPerSec = voiceEnabled ? 9.5 : 12.5;

    const applyProgress = (charPos: number) => {
      const clamped = Math.max(minStanzaCharRef.current, Math.min(fullText.length, charPos));
      minStanzaCharRef.current = clamped;

      const activeSpan =
        spans.find((sp) => clamped <= sp.endChar) ?? spans[spans.length - 1];
      if (!activeSpan) return;

      const stepObj = POEM_STEPS[activeSpan.globalIdx];
      const charsInLine = Math.max(
        0,
        Math.min(stepObj.text.length, clamped - activeSpan.textStartChar)
      );

      if (activeSpan.globalIdx > lineIndexRef.current) {
        lineIndexRef.current = activeSpan.globalIdx;
        setLineIndex(activeSpan.globalIdx);
      }
      if (activeSpan.globalIdx >= lineIndexRef.current) {
        setRevealedChars(charsInLine);
      }
    };

    const clockId = window.setInterval(() => {
      if (hasBoundary) {
        const elapsedSinceBoundary = Math.max(0, (Date.now() - lastBoundaryAt) / 1000);
        const softAdvance =
          boundaryChar + Math.min(4, 2 + Math.floor(elapsedSinceBoundary * charsPerSec));
        applyProgress(softAdvance);
        return;
      }
      const now = Date.now();
      if (now < effectiveStartTime) return;
      const elapsedSec = (now - effectiveStartTime) / 1000;
      const simulated =
        (matchingSpan ? matchingSpan.startChar : 0) + Math.floor(elapsedSec * charsPerSec);
      applyProgress(simulated);
    }, 36);

    const finishStanza = () => {
      setIsInterStanzaDip(false);
      const lastSpan = spans[spans.length - 1];
      if (lastSpan) {
        lineIndexRef.current = lastSpan.globalIdx;
        setLineIndex(lastSpan.globalIdx);
        setRevealedChars(POEM_STEPS[lastSpan.globalIdx].text.length);
      }
      if (activeStanzaIndex < STANZA_LINE_INDICES.length - 1) {
        const nextFirstIdx = STANZA_LINE_INDICES[activeStanzaIndex + 1][0];
        minStanzaCharRef.current = 0;
        lineIndexRef.current = nextFirstIdx;
        setLineIndex(nextFirstIdx);
        setRevealedChars(0);
      } else {
        setIsPoemFinished(true);
      }
    };

    const cancelSpeak = speakIntroStanza(fullText, {
      enabled: voiceEnabled,
      rate: 0.9,
      pitch: 0.9,
      pauseAfterMs: 850,
      onStart: () => {
        effectiveStartTime = Date.now();
      },
      onBoundary: (charIdx) => {
        hasBoundary = true;
        boundaryChar = Math.max(boundaryChar, charIdx);
        lastBoundaryAt = Date.now();
        applyProgress(charIdx + 2);
      },
      onPauseStart: () => {
        setIsInterStanzaDip(true);
        setImagePair((prev) =>
          prev.active
            ? {
                active: null,
                outgoing: prev.active,
                fadeDurationMs: 780,
                fadeIn: false,
              }
            : prev
        );
      },
      onEnd: finishStanza,
    });

    return () => {
      window.clearInterval(clockId);
      cancelSpeak();
    };
  }, [stage, isPoemFinished, activeStanzaIndex, voiceEnabled]);

  // Stage 2: Giọng đọc từng mốc lịch sử (chỉ đọc, không tự chuyển cảnh)
  useEffect(() => {
    if (stage !== 'history_context') return;
    const cancelSpeak = speakIntroStanza(currentHistory.text, {
      enabled: voiceEnabled,
      rate: 0.92,
      pitch: 0.9,
    });
    return () => cancelSpeak();
  }, [stage, historyIndex, currentHistory.text, voiceEnabled]);

  // Stage 3: Vòng lặp lò xo rAF mượt mà cho vòng xoay 18 thẻ đồng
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

  // Stage 3 Phần 1: Thẻ đồng đập đúng nhịp khi giọng đọc nhắc tới từng tên tướng; đọc hết đoạn mới sang Phần 2
  useEffect(() => {
    if (stage !== 'lung_nhai' || oathPart !== 0) return;

    const { fullText, nameOffsets } = oathPart1Data;
    const startTime = Date.now();
    let maxCharProgress = 0;
    let rotateTimer: number | null = null;
    let ringReadyTimer: number | null = null;
    let completedAllCards = false;
    let speechCompleted = false;
    let ringCompleted = false;

    const tryAdvanceToPart2 = () => {
      if (speechCompleted && ringCompleted) {
        setOathPart(1);
      }
    };

    const syncSlamsUpTo = (charPos: number) => {
      if (charPos > maxCharProgress) maxCharProgress = charPos;
      let nextIdx = slammedCountRef.current;
      while (
        nextIdx < orderedGenerals.length &&
        maxCharProgress >= nameOffsets[nextIdx]
      ) {
        slammedCountRef.current = nextIdx + 1;
        setSlammedCount(nextIdx + 1);
        setLastSlammedIdx(nextIdx);
        setTargetPos(nextIdx);
        sounds.playClick();
        nextIdx++;
      }
      if (!completedAllCards && slammedCountRef.current >= orderedGenerals.length) {
        completedAllCards = true;
        rotateTimer = window.setTimeout(() => {
          setLastSlammedIdx(null);
          setTargetPos(18);
          ringReadyTimer = window.setTimeout(() => {
            ringCompleted = true;
            tryAdvanceToPart2();
          }, 900);
        }, 1200);
      }
    };

    const charsPerSec = voiceEnabled ? 15.0 : 17.5;
    const clockId = window.setInterval(() => {
      const elapsedSec = (Date.now() - startTime) / 1000;
      syncSlamsUpTo(Math.floor(elapsedSec * charsPerSec));
    }, 50);

    const cancelSpeak = speakIntroStanza(fullText, {
      enabled: voiceEnabled,
      rate: 0.94,
      pitch: 0.9,
      pauseAfterMs: 900,
      onBoundary: (charIdx) => syncSlamsUpTo(charIdx + 2),
      onEnd: () => {
        speechCompleted = true;
        tryAdvanceToPart2();
      },
    });

    return () => {
      window.clearInterval(clockId);
      if (rotateTimer !== null) window.clearTimeout(rotateTimer);
      if (ringReadyTimer !== null) window.clearTimeout(ringReadyTimer);
      cancelSpeak();
    };
  }, [stage, oathPart, oathPart1Data, orderedGenerals.length, voiceEnabled]);

  // Stage 3 Phần 2: Đọc đoạn thệ kết thúc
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
    if (stage !== 'dai_cao' || isPoemFinished) return;
    setIsInterStanzaDip(false);
    const { spans } = buildStanzaSpeechPlan(activeStanzaIndex);
    const curSpan = spans.find((sp) => sp.globalIdx === lineIndex);

    if (!isCurrentLineRevealed) {
      if (curSpan) minStanzaCharRef.current = Math.max(minStanzaCharRef.current, curSpan.endChar);
      setRevealedChars(currentStep.text.length);
      return;
    }

    sounds.playPaper();
    if (lineIndex < POEM_STEPS.length - 1) {
      const nextStep = POEM_STEPS[lineIndex + 1];
      if (nextStep.stanzaIndex === activeStanzaIndex) {
        const nextSpan = spans.find((sp) => sp.globalIdx === lineIndex + 1);
        if (nextSpan) minStanzaCharRef.current = Math.max(minStanzaCharRef.current, nextSpan.startChar);
      } else {
        minStanzaCharRef.current = 0;
      }
      lineIndexRef.current = lineIndex + 1;
      setLineIndex(lineIndex + 1);
      setRevealedChars(0);
    } else {
      setIsPoemFinished(true);
    }
  };

  const handleEnterHistoryContext = (e: React.MouseEvent) => {
    e.stopPropagation();
    stopIntroNarration();
    sounds.playPaper();
    historyLockRef.current = false;
    setHistoryIndex(0);
    setHistoryVisible(true);
    setStage('history_context');
  };

  const handleHistoryScreenClick = () => {
    if (stage !== 'history_context' || historyLockRef.current) return;
    historyLockRef.current = true;
    sounds.playPaper();
    setHistoryVisible(false);

    window.setTimeout(() => {
      if (historyIndex < HISTORY_SLIDES.length - 1) {
        setHistoryIndex((idx) => idx + 1);
        setHistoryVisible(true);
        historyLockRef.current = false;
      } else {
        stopIntroNarration();
        sounds.playDrum();
        historyLockRef.current = false;
        setStage('lung_nhai');
      }
    }, 360);
  };

  const handleFastForwardOath = () => {
    stopIntroNarration();
    slammedCountRef.current = orderedGenerals.length;
    setSlammedCount(orderedGenerals.length);
    setLastSlammedIdx(null);
    setTargetPos(18);
    setOathPart(1);
    sounds.playDrum();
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
    const nextPos = draggingRef.current.startTarget - dx / 150;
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

  const activeCenterIndex = ((Math.round(visualPos) % 18) + 18) % 18;
  const highlightedGeneralIdx = slammedCount > 0 ? slammedCount - 1 : -1;

  return (
    <div
      className="fixed inset-0 z-[2950] overflow-hidden bg-black font-serif select-none"
      role="dialog"
      aria-label="Khúc Khai Từ Bình Ngô Đại Cáo, Bối Cảnh Lịch Sử và Hội Thề Lũng Nhai"
    >
      <style>{`
        @keyframes kenBurnsSlow {
          0% { transform: scale(1) translate3d(0, 0, 0); }
          100% { transform: scale(1.08) translate3d(-1.2%, -0.8%, 0); }
        }
        @keyframes slowFadeOut {
          0% { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes slowFadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
        @keyframes cardSlamIn {
          0% {
            transform: translate3d(0, -180px, 300px) scale(1.9) rotate(-6deg);
            filter: drop-shadow(0 0 28px rgba(251, 191, 36, 0.95));
            opacity: 0.25;
          }
          65% {
            transform: translate3d(0, 8px, 24px) scale(0.95) rotate(1deg);
            filter: drop-shadow(0 0 22px rgba(245, 158, 11, 0.85));
            opacity: 1;
          }
          100% {
            transform: translate3d(0, 0, 0) scale(1) rotate(0deg);
            filter: drop-shadow(0 14px 26px rgba(0, 0, 0, 0.75));
            opacity: 1;
          }
        }
        @keyframes sealStampPop {
          0% { transform: scale(2.1) rotate(-18deg); opacity: 0; }
          65% { transform: scale(0.95) rotate(-6deg); opacity: 1; }
          100% { transform: scale(1) rotate(-8deg); opacity: 1; }
        }
      `}</style>

      {/* Thanh điều khiển góc trên phải (ẩn nút Bỏ qua trong đoạn Bối Cảnh Lịch Sử) */}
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

        {stage !== 'history_context' && (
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
        )}
      </div>

      {/* ==================================================================== */}
      {/* GIAI ĐOẠN 1: ĐẠI CÁO BÌNH NGÔ (CĂN TRÁI, MỜ DẦN -> RÕ DẦN THEO CÂU)   */}
      {/* ==================================================================== */}
      {stage === 'dai_cao' && (
        <div
          onClick={handlePoemScreenClick}
          className={`relative h-full w-full ${!isPoemFinished ? 'cursor-pointer' : ''}`}
        >
          <div className="absolute inset-0 bg-black">
            {imagePair.outgoing && (
              <img
                key={`out_${imagePair.outgoing}_${imagePair.active ?? 'black'}`}
                src={imagePair.outgoing}
                alt=""
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  animation: `slowFadeOut ${imagePair.fadeDurationMs}ms ease-in-out forwards`,
                }}
                draggable={false}
              />
            )}
            {imagePair.active && (
              <img
                key={`in_${imagePair.active}`}
                src={imagePair.active}
                alt={isPoemFinished ? 'Toàn cảnh khởi nghĩa Lam Sơn' : currentStep.text}
                className="absolute inset-0 h-full w-full object-cover"
                style={{
                  animation: imagePair.fadeIn
                    ? `slowFadeIn ${imagePair.fadeDurationMs}ms ease-in-out forwards, kenBurnsSlow 15s ease-in-out infinite alternate`
                    : 'kenBurnsSlow 15s ease-in-out infinite alternate',
                }}
                draggable={false}
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/48 to-black/15" />
            <div className="absolute inset-0 bg-gradient-to-b from-black/35 via-transparent to-black/65" />
          </div>

          <div className="relative z-20 flex h-full w-full flex-col items-start justify-center pl-8 md:pl-14 pr-6 py-8">
            <div className="w-full max-w-none text-left space-y-0.5">
              {POEM_STEPS.map((step, idx) => {
                const isFuture = idx > lineIndex && !isPoemFinished;
                const isCurrent = idx === lineIndex && !isPoemFinished;
                const isLineDone = idx < lineIndex || isPoemFinished || (isCurrent && isCurrentLineRevealed);
                const progress = step.text.length > 0 ? Math.min(1, Math.max(0, revealedChars / step.text.length)) : 1;
                const fadeEnd = progress * 120;
                const solidEnd = fadeEnd - 20;
                const maskGradient =
                  !isFuture && isCurrent && !isLineDone
                    ? `linear-gradient(90deg, rgba(0,0,0,1) ${solidEnd}%, rgba(0,0,0,0) ${fadeEnd}%)`
                    : undefined;
                const showLead = idx <= lineIndex || isPoemFinished;

                return (
                  <div key={idx} className="space-y-0.5">
                    {step.lead && (
                      <div
                        aria-hidden={!showLead}
                        className={`pt-1 whitespace-nowrap text-base md:text-lg font-black text-amber-300 tracking-wide drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)] transition-opacity duration-700 ${
                          showLead ? 'opacity-100' : 'opacity-0'
                        }`}
                      >
                        {step.lead}
                      </div>
                    )}
                    <p
                      aria-hidden={isFuture}
                      style={
                        maskGradient
                          ? {
                              maskImage: maskGradient,
                              WebkitMaskImage: maskGradient,
                            }
                          : undefined
                      }
                      className={`whitespace-nowrap origin-left text-[clamp(11px,1.25vw,16px)] font-bold leading-[1.45] tracking-wide drop-shadow-[0_2px_10px_rgba(0,0,0,0.98)] transition-[transform,color,opacity] duration-500 ease-out ${
                        isFuture
                          ? 'opacity-0 scale-100 text-amber-100/80'
                          : isCurrent
                            ? 'opacity-100 scale-[1.12] text-amber-50'
                            : 'opacity-100 scale-100 text-amber-100/80'
                      }`}
                    >
                      {step.text}
                    </p>
                    {step.stanzaBreakAfter && (
                      <div
                        aria-hidden={!isLineDone}
                        className={`pb-1 whitespace-nowrap text-sm md:text-base font-black tracking-[0.35em] text-amber-300/85 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] transition-opacity duration-700 ${
                          isLineDone ? 'opacity-100' : 'opacity-0'
                        }`}
                      >
                        ...
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {isPoemFinished ? (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={handleEnterHistoryContext}
                  className="relative group px-7 py-3 font-black text-sm md:text-base flex items-center gap-2 transition-transform hover:scale-[1.03] active:scale-95 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_4px_10px_rgba(0,0,0,0.65)] group-hover:brightness-110"
                  />
                  <span className="relative z-10 text-[#fef08a] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    Tiếp Tục — Bối Cảnh Lịch Sử
                  </span>
                  <ChevronRight size={18} className="relative z-10 text-[#fef08a]" />
                </button>
              </div>
            ) : (
              <div className="mt-4 text-[11px] font-semibold tracking-wider uppercase text-amber-200/65">
                Nhấn vào màn hình để đọc nhanh hơn ({lineIndex + 1}/{POEM_STEPS.length})
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* GIAI ĐOẠN 2: MÀN HÌNH ĐEN — BỐI CẢNH LỊCH SỬ (MỜ ĐI -> HIỆN RÕ LÊN)  */}
      {/* ==================================================================== */}
      {stage === 'history_context' && (
        <div
          onClick={handleHistoryScreenClick}
          className="relative flex h-full w-full flex-col items-center justify-center bg-black px-8 md:px-16 text-center cursor-pointer"
        >
          <div
            className={`max-w-3xl space-y-5 transition-all ease-out ${
              historyVisible
                ? 'opacity-100 translate-y-0 duration-700'
                : 'opacity-0 -translate-y-2 duration-300'
            }`}
          >
            <div className="text-xs md:text-sm font-black uppercase tracking-[0.28em] text-amber-400/90">
              {currentHistory.eraLabel}
            </div>

            <p className="min-h-[110px] text-lg md:text-2xl font-bold leading-relaxed tracking-wide text-amber-50">
              {currentHistory.text}
            </p>

            <div className="pt-4 text-xs font-semibold uppercase tracking-[0.2em] text-amber-200/70 animate-pulse">
              {historyIndex < HISTORY_SLIDES.length - 1
                ? `Nhấn chuột để tiếp tục (${historyIndex + 1}/${HISTORY_SLIDES.length})`
                : `Nhấn chuột để bước vào Hội Thề Lũng Nhai (${historyIndex + 1}/${HISTORY_SLIDES.length})`}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* GIAI ĐOẠN 3: HỘI THỀ LŨNG NHAI — THẺ LỚN ĐẬP ĐÚNG NHỊP & VÒNG TRÒN   */}
      {/* ==================================================================== */}
      {stage === 'lung_nhai' && (
        <div className="relative flex h-full w-full flex-col justify-between bg-black">
          <div className="absolute inset-0 bg-black">
            <img
              src="/intro/intro_lung_nhai_hilltop.jpg"
              alt="Hội Thề Lũng Nhai trên đỉnh đồi bố cáo thiên địa"
              className="h-full w-full object-cover"
              style={{
                animation:
                  'slowFadeIn 1.3s ease-in-out forwards, kenBurnsSlow 18s ease-in-out infinite alternate',
              }}
              draggable={false}
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/25 to-black/90" />
          </div>

          <div className="relative z-20 pt-4 px-6 text-center pointer-events-none">
            <div className="text-[11px] font-black uppercase tracking-[0.26em] text-amber-300 drop-shadow">
              Mùa Xuân Bính Thân · 1416 · Đỉnh Đồi Lũng Nhai
            </div>
            <h2 className="mt-0.5 text-xl md:text-2xl font-black tracking-wide text-amber-50 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
              LỄ BỐ CÁO THIÊN ĐỊA — HỘI THỀ LŨNG NHAI
            </h2>
          </div>

          <div
            className={`relative z-20 flex-1 flex items-center justify-center overflow-hidden ${
              canDragRing ? 'cursor-grab active:cursor-grabbing' : ''
            }`}
            style={{ perspective: '1600px' }}
            onPointerDown={handleCarouselPointerDown}
            onPointerMove={handleCarouselPointerMove}
            onPointerUp={handleCarouselPointerUp}
            onPointerCancel={handleCarouselPointerUp}
            onWheel={handleCarouselWheel}
          >
            <div className="relative flex h-[325px] w-full items-center justify-center">
              {orderedGenerals.map((g, idx) => {
                if (idx >= slammedCount) return null;

                const diff = mod18SignedDiff(idx, visualPos);
                if (Math.abs(diff) > 5.2) return null;

                const absD = Math.abs(diff);
                const translateX = diff * 194 - Math.sign(diff) * absD * absD * 4.5;
                const translateZ = -absD * 86;
                const rotateY = diff * -12;
                const scale = Math.max(0.68, 1.08 - absD * 0.12);
                const opacity = Math.max(0, 1 - Math.max(0, absD - 0.5) * 0.21);
                const zIndex = 40 - Math.round(absD * 4);
                const isCentered =
                  slammedCount >= orderedGenerals.length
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
                        size="md"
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
              <div className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-black/65 px-3.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-xs">
                <GripHorizontal size={14} className="text-amber-300" />
                <span>Kéo ngang hoặc lăn chuột để xoay vòng 18 thẻ bài · Nhấn thẻ giữa để lật xem mặt sau</span>
              </div>
            )}
          </div>

          <div className="relative z-30 mx-auto mb-3.5 w-[calc(100%-2rem)] max-w-4xl">
            <div
              onClick={oathPart === 0 ? handleFastForwardOath : undefined}
              className={`rounded-2xl border-2 border-amber-500/55 bg-stone-950/90 px-5 py-3.5 text-amber-50 shadow-[0_18px_45px_rgba(0,0,0,0.92)] backdrop-blur-md ${
                oathPart === 0 ? 'cursor-pointer' : ''
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/25 pb-2 mb-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src={orderedGenerals[0]?.portraitUrl || '/generals/le_loi.png'}
                    alt="Phụ đạo Lê Lợi"
                    className="h-9 w-9 rounded-lg border border-amber-400/60 object-cover object-top"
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
                <p className="text-xs md:text-[13px] leading-relaxed text-amber-50/95">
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
