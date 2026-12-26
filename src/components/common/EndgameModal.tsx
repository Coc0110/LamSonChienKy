import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Play, Save, History, Home, FastForward, Sparkles, Shield } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { BronzePlaqueCard } from '../generals/BronzePlaqueCard';
import { START_DAY, START_MONTH, START_YEAR } from '../../data/mapData';
import { getCalendarAbsDay } from '../../utils/timelineUtils';
import type { UprisingResult } from '../../store/slices/regionSlice';

/**
 * Đếm số từ từ từ `from` lên `to` bằng requestAnimationFrame,
 * gọi `onComplete` sau khi đếm xong (+ nhịp nghỉ ngắn) để mở mục kế tiếp.
 */
function useSequentialCount(
  from: number,
  to: number,
  active: boolean,
  durationMs: number,
  instant: boolean,
  onComplete?: () => void,
  pauseAfterMs = 220
): number {
  const [val, setVal] = useState(from);
  const doneRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    if (!active || instant) return;
    doneRef.current = false;
    let rafId = 0;
    let pauseTimer = 0;
    let startTs = 0;
    const effDuration = to === from ? Math.min(480, durationMs) : durationMs;

    const tickFrame = (ts: number) => {
      if (!startTs) startTs = ts;
      const t = Math.min(1, (ts - startTs) / Math.max(1, effDuration));
      // Ease-out nhẹ (quad) để người xem nhìn rõ số chạy tăng dần từ đầu đến cuối
      const eased = 1 - Math.pow(1 - t, 2.15);
      setVal(Math.round(from + (to - from) * eased));
      if (t < 1) {
        rafId = requestAnimationFrame(tickFrame);
      } else if (!doneRef.current) {
        doneRef.current = true;
        pauseTimer = window.setTimeout(() => {
          onCompleteRef.current?.();
        }, pauseAfterMs);
      }
    };

    rafId = requestAnimationFrame(tickFrame);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(pauseTimer);
    };
  }, [from, to, active, durationMs, instant, pauseAfterMs]);

  if (!active) return from;
  if (instant) return to;
  return val;
}

const RANK_VERDICT: Record<UprisingResult['rank'], { seal: string; commentary: string; accent: string }> = {
  S: {
    seal: 'THƯỢNG ĐẲNG',
    accent: '#facc15',
    commentary:
      'Thế như chẻ tre, lương thảo đầy kho, tinh binh tụ nghĩa — thời cơ bình Ngô đã chín muồi, cờ nghĩa Lam Sơn ắt định giang sơn!',
  },
  A: {
    seal: 'KIỆT XUẤT',
    accent: '#fb923c',
    commentary:
      'Binh hùng tướng mạnh, hậu cần vững vàng — Bình Định Vương đã đủ thực lực xuất chinh phá tan thế vây quân Minh!',
  },
  B: {
    seal: 'VỮNG VÀNG',
    accent: '#e2e8f0',
    commentary:
      'Hào kiệt quy tụ, khí giới tề chỉnh — dù chặng đường phía trước lắm gian nan, ngọn lửa Lam Sơn đã không gì dập tắt nổi!',
  },
  C: {
    seal: 'GIAN NAN',
    accent: '#cbd5e1',
    commentary:
      'Phất cờ trong lúc lực lượng còn mỏng — đòi hỏi tài cầm quân kiệt xuất để lấy ít địch nhiều, vượt qua buổi đầu sóng gió!',
  },
};

const SHARD_ANGLES = [
  { angle: '0deg', dist: '30px' },
  { angle: '45deg', dist: '26px' },
  { angle: '90deg', dist: '32px' },
  { angle: '135deg', dist: '24px' },
  { angle: '180deg', dist: '30px' },
  { angle: '225deg', dist: '25px' },
  { angle: '270deg', dist: '32px' },
  { angle: '315deg', dist: '26px' },
];

interface GaugeMilestone {
  value: number;
  label: string;
  breakTag?: string;
}

const MilestoneNotch: React.FC<{
  leftPct: number;
  label: string;
  breakTag?: string;
  broken: boolean;
  instant: boolean;
}> = ({ leftPct, label, breakTag, broken, instant }) => (
  <div
    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none"
    style={{ left: `${leftPct}%` }}
  >
    {/* Vòng xung kích & 8 mảnh vỡ bắn tỏa khi phá mốc */}
    {broken && !instant && (
      <>
        <span
          aria-hidden="true"
          className="absolute left-1/2 top-0 w-7 h-7 rounded-full border-[#fde047] animate-milestone-shockwave"
        />
        <span
          aria-hidden="true"
          className="absolute left-1/2 top-0 w-5 h-5 rounded-full border-[#ef4444] animate-milestone-shockwave"
          style={{ animationDelay: '70ms' }}
        />
        {SHARD_ANGLES.map((sh) => (
          <span
            key={sh.angle}
            aria-hidden="true"
            className="absolute left-1/2 top-0 w-2 h-1 rounded-xs bg-gradient-to-r from-[#fef08a] to-[#f97316] animate-milestone-shard"
            style={
              {
                '--shard-angle': sh.angle,
                '--shard-dist': sh.dist,
              } as React.CSSProperties
            }
          />
        ))}
        <span
          aria-hidden="true"
          className="absolute left-1/2 -top-3 whitespace-nowrap text-[9px] font-black tracking-wider text-[#fef08a] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] animate-milestone-tag"
        >
          {breakTag || 'PHÁ MỐC!'}
        </span>
      </>
    )}

    {/* Viên mốc hình thoi phát sáng vỡ khóa */}
    <div
      className={`relative z-10 w-4 h-4 rotate-45 border-2 transition-colors ${
        broken
          ? 'bg-gradient-to-br from-[#fef08a] via-[#facc15] to-[#ea580c] border-white shadow-[0_0_16px_rgba(250,204,21,0.95)] ' +
            (instant ? 'scale-115' : 'animate-milestone-break')
          : 'bg-[#1a120c] border-amber-200/45'
      }`}
    />
    <span
      className={`mt-1.5 text-[10px] font-black whitespace-nowrap tracking-wide transition-colors ${
        broken ? 'text-[#fef08a] drop-shadow-[0_0_6px_rgba(250,204,21,0.7)]' : 'text-stone-400/80'
      }`}
    >
      {label}
    </span>
  </div>
);

/** Thang đo Binh Lực 2 tầng: Lần 1 đếm Binh thường -> Lần 2 đếm chồng Quân Tinh Nhuệ lên ngay cùng thanh */
const DoubleTroopsGaugeRow: React.FC<{
  regularTroops: number;
  eliteTroops: number;
  totalTroops: number;
  max: number;
  milestones: GaugeMilestone[];
  pass1Active: boolean;
  pass2Active: boolean;
  instant: boolean;
  onPass1Done: () => void;
  onPass2Done: () => void;
  onMilestoneBreak: () => void;
}> = ({
  regularTroops,
  eliteTroops,
  totalTroops,
  max,
  milestones,
  pass1Active,
  pass2Active,
  instant,
  onPass1Done,
  onPass2Done,
  onMilestoneBreak,
}) => {
  const regVal = useSequentialCount(0, regularTroops, pass1Active, 1350, instant, onPass1Done, 280);
  const eliteVal = useSequentialCount(0, eliteTroops, pass2Active, 1200, instant, onPass2Done, 280);

  const combinedVal = regVal + eliteVal;
  const regPct = Math.min(100, Math.max(0, (regVal / Math.max(1, max)) * 100));
  const totalPct = Math.min(100, Math.max(0, (combinedVal / Math.max(1, max)) * 100));
  const eliteOverlayPct = Math.max(0, totalPct - regPct);
  const brokenCount = milestones.filter((m) => combinedVal >= m.value).length;

  const prevBrokenRef = useRef(0);
  useEffect(() => {
    if (instant) return;
    if (brokenCount > prevBrokenRef.current) {
      prevBrokenRef.current = brokenCount;
      onMilestoneBreak();
    }
  }, [brokenCount, instant, onMilestoneBreak]);

  if (!pass1Active) return null;

  return (
    <div className="animate-endgame-reveal">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs md:text-sm font-black tracking-wide uppercase text-[#f4ead5]">
            Binh Lực Nghĩa Quân
          </span>
          {pass2Active && eliteTroops > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-gradient-to-r from-amber-500/30 to-yellow-400/25 border border-yellow-300/70 text-[10px] font-black text-[#fef08a] shadow-[0_0_10px_rgba(250,204,21,0.45)] animate-endgame-reveal">
              <Shield className="w-2.5 h-2.5 text-[#facc15]" />
              +{eliteVal.toLocaleString()} Tinh Nhuệ
            </span>
          )}
          {brokenCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/55 text-[10px] font-black text-amber-300">
              <Sparkles className="w-2.5 h-2.5" />
              Phá {brokenCount}/{milestones.length} mốc
            </span>
          )}
        </div>
        <div className="text-right tabular-nums">
          <span className="text-sm md:text-base font-black text-[#fde68a]">
            {combinedVal.toLocaleString()}{' '}
            <span className="text-[11px] font-bold text-[#d6c6ac]">binh</span>
          </span>
          <span className="ml-2 text-[10px] font-bold text-[#c2b299]">
            ({regVal} thường{pass2Active ? ` + ${eliteVal} tinh nhuệ` : ''} / {totalTroops})
          </span>
        </div>
      </div>

      {/* Thanh 2 lớp chồng: Lớp dưới = Binh thường (đỏ sẫm-cam) | Lớp chồng tiếp = Tinh Nhuệ (vàng hoàng kim lấp lánh) */}
      <div className="relative h-4 w-full rounded-full bg-white/10 border border-amber-200/30 overflow-visible">
        {/* Tầng 1: Binh thường */}
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#7f1d1d] via-[#b91c1c] to-[#ea580c] shadow-[0_0_12px_rgba(234,88,12,0.5)]"
          style={{ width: `${regPct}%` }}
        />

        {/* Tầng 2: Quân Tinh Nhuệ đếm chồng & bứt phá vượt lên trên cùng thanh */}
        {pass2Active && eliteOverlayPct > 0 && (
          <div
            className="absolute inset-y-0 rounded-r-full bg-gradient-to-r from-[#f59e0b] via-[#fef08a] to-[#facc15] animate-elite-bar shadow-[0_0_18px_rgba(250,204,21,0.85)] border-l-2 border-white/80"
            style={{
              left: `${regPct}%`,
              width: `${eliteOverlayPct}%`,
            }}
          />
        )}

        {/* Mũi sáng đầu thanh tiến độ */}
        {totalPct > 1 && (
          <span
            aria-hidden="true"
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-5 rounded-full bg-white/90 blur-[2px] pointer-events-none"
            style={{ left: `${totalPct}%` }}
          />
        )}

        {milestones.map((m) => (
          <MilestoneNotch
            key={`troops_${m.value}`}
            leftPct={Math.min(96, Math.max(6, (m.value / Math.max(1, max)) * 100))}
            label={m.label}
            breakTag={m.breakTag}
            broken={combinedVal >= m.value}
            instant={instant}
          />
        ))}
      </div>
    </div>
  );
};

interface ThresholdGaugeRowProps {
  label: string;
  unit: string;
  value: number;
  max: number;
  milestones: GaugeMilestone[];
  active: boolean;
  durationMs: number;
  instant: boolean;
  highlight?: boolean;
  onComplete: () => void;
  onMilestoneBreak: () => void;
}

const ThresholdGaugeRow: React.FC<ThresholdGaugeRowProps> = ({
  label,
  unit,
  value,
  max,
  milestones,
  active,
  durationMs,
  instant,
  highlight = false,
  onComplete,
  onMilestoneBreak,
}) => {
  const animatedVal = useSequentialCount(0, value, active, durationMs, instant, onComplete, 260);
  const pct = Math.min(100, Math.max(0, (animatedVal / Math.max(1, max)) * 100));
  const brokenCount = milestones.filter((m) => animatedVal >= m.value).length;

  const prevBrokenRef = useRef(0);
  useEffect(() => {
    if (instant) return;
    if (brokenCount > prevBrokenRef.current) {
      prevBrokenRef.current = brokenCount;
      onMilestoneBreak();
    }
  }, [brokenCount, instant, onMilestoneBreak]);

  if (!active) return null;

  return (
    <div className="animate-endgame-reveal">
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`font-black tracking-wide uppercase truncate ${
              highlight ? 'text-sm md:text-base text-[#fde68a]' : 'text-xs md:text-sm text-[#f4ead5]'
            }`}
          >
            {label}
          </span>
          {brokenCount > 0 && (
            <span className="shrink-0 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/55 text-[10px] font-black text-amber-300">
              <Sparkles className="w-2.5 h-2.5" />
              Phá {brokenCount}/{milestones.length} mốc
            </span>
          )}
        </div>
        <span
          className={`shrink-0 font-black tabular-nums ${
            highlight ? 'text-lg md:text-xl text-[#facc15]' : 'text-sm md:text-base text-[#fde68a]'
          }`}
        >
          {animatedVal.toLocaleString()}{' '}
          <span className="text-[11px] font-bold text-[#d6c6ac]">{unit}</span>
        </span>
      </div>

      {/* Thanh tiến độ + mũi sáng + các mốc vỡ tung */}
      <div className="relative h-4 w-full rounded-full bg-white/10 border border-amber-200/30 overflow-visible">
        <div
          className={`h-full rounded-full ${
            highlight
              ? 'bg-gradient-to-r from-[#991b1b] via-[#dc2626] to-[#facc15] shadow-[0_0_18px_rgba(250,204,21,0.65)]'
              : 'bg-gradient-to-r from-[#8c2d19] via-[#d97706] to-[#fde047] shadow-[0_0_12px_rgba(245,158,11,0.5)]'
          }`}
          style={{ width: `${pct}%` }}
        />

        {pct > 1 && (
          <span
            aria-hidden="true"
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-5 rounded-full bg-white/90 blur-[2px] pointer-events-none"
            style={{ left: `${pct}%` }}
          />
        )}

        {milestones.map((m) => (
          <MilestoneNotch
            key={`${label}_${m.value}`}
            leftPct={Math.min(96, Math.max(6, (m.value / Math.max(1, max)) * 100))}
            label={m.label}
            breakTag={m.breakTag}
            broken={animatedVal >= m.value}
            instant={instant}
          />
        ))}
      </div>
    </div>
  );
};

interface DefeatStatRowProps {
  label: string;
  value: number;
  suffix?: string;
  subText?: string;
  active: boolean;
  durationMs: number;
  instant: boolean;
  onComplete: () => void;
}

const DefeatStatRow: React.FC<DefeatStatRowProps> = ({
  label,
  value,
  suffix = '',
  subText,
  active,
  durationMs,
  instant,
  onComplete,
}) => {
  const animated = useSequentialCount(0, value, active, durationMs, instant, onComplete, 200);
  if (!active) return null;

  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-amber-100/15 py-2.5 animate-endgame-reveal">
      <span className="text-xs md:text-sm font-bold text-[#d6c6ac]">{label}</span>
      <div className="text-right">
        <span className="text-base md:text-lg font-black text-[#fef3c7] tabular-nums">
          {animated.toLocaleString()}
          {suffix ? <span className="ml-1 text-xs font-bold text-[#d6c6ac]">{suffix}</span> : null}
        </span>
        {subText && <div className="text-[10px] font-semibold text-amber-200/75">{subText}</div>}
      </div>
    </div>
  );
};

export const EndgameModal: React.FC = () => {
  const gameStatus = useGameStore((s) => s.gameStatus);
  const uprisingResult = useGameStore((s) => s.uprisingResult);
  const endgameReplayKey = useUIStore((s) => s.endgameReplayKey);

  if (gameStatus === 'playing') return null;

  return (
    <EndgameModalContent
      key={`${gameStatus}_${endgameReplayKey}_${uprisingResult?.rank ?? ''}_${uprisingResult?.score ?? 0}`}
      isVictory={gameStatus === 'victory'}
    />
  );
};

const EndgameModalContent: React.FC<{ isVictory: boolean }> = ({ isVictory }) => {
  const setGameStatus = useGameStore((s) => s.setGameStatus);
  const resetGame = useGameStore((s) => s.resetGame);
  const loadGame = useGameStore((s) => s.loadGame);
  const checkpoints = useGameStore((s) => s.checkpoints);
  const loadCheckpoint = useGameStore((s) => s.loadCheckpoint);
  const uprisingResult = useGameStore((s) => s.uprisingResult);
  const defeatReason = useGameStore((s) => s.defeatReason);
  const day = useGameStore((s) => s.day);
  const month = useGameStore((s) => s.month);
  const year = useGameStore((s) => s.year);
  const resources = useGameStore((s) => s.resources);
  const generals = useGameStore((s) => s.generals);
  const campaignStats = useGameStore((s) => s.campaignStats);
  const setShowMainMenu = useUIStore((s) => s.setShowMainMenu);

  // Nhịp tổng quát:
  // - Victory: 0 = cờ thủy mặc quét toàn màn, 1 = đếm tuần tự 6 bước thang đo, 2 = đóng dấu bậc, 3 = lời nhận xét & nút
  // - Defeat:  0 = thẻ Lê Lợi đập xuống, 1 = vỡ đôi thẻ, 2 = đóng dấu THẤT BẠI, 3 = đếm tuần tự 5 thông số, 4 = xong
  const [phase, setPhase] = useState<number>(0);
  const [seqIndex, setSeqIndex] = useState<number>(0);
  const [skipped, setSkipped] = useState<boolean>(false);
  const [shaking, setShaking] = useState<boolean>(false);
  const shakeTimerRef = useRef<number>(0);

  const pulseShake = useCallback(() => {
    window.clearTimeout(shakeTimerRef.current);
    setShaking(false);
    requestAnimationFrame(() => {
      setShaking(true);
      shakeTimerRef.current = window.setTimeout(() => setShaking(false), 380);
    });
  }, []);

  useEffect(() => {
    const timers: number[] = [];

    if (isVictory) {
      // Cờ thủy mặc quét trọn vòng cung qua toàn màn hình (0 -> 1950ms), rồi bắt đầu đếm thang đo đầu tiên
      timers.push(window.setTimeout(() => setPhase(1), 1750));
    } else {
      timers.push(window.setTimeout(() => pulseShake(), 320));
      timers.push(window.setTimeout(() => setPhase(1), 620));
      timers.push(window.setTimeout(() => pulseShake(), 640));
      timers.push(window.setTimeout(() => setPhase(2), 1160));
      timers.push(window.setTimeout(() => pulseShake(), 1340));
      timers.push(window.setTimeout(() => setPhase(3), 1750));
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(shakeTimerRef.current);
    };
  }, [isVictory, pulseShake]);

  const leLoi = useMemo(
    () => generals.find((g) => g.id === 'le_loi') ?? generals[0] ?? null,
    [generals]
  );

  const daysSurvived = useMemo(() => {
    const startAbs = getCalendarAbsDay(START_YEAR, START_MONTH, START_DAY);
    const curAbs = getCalendarAbsDay(year, month, day);
    return Math.max(1, curAbs - startAbs + 1);
  }, [day, month, year]);

  const latestCheckpoint = checkpoints[0] ?? null;

  const vResult: UprisingResult = uprisingResult ?? {
    rank: 'S',
    title: 'ĐẠI THẮNG TÂY ĐÔ — PHỦ THANH HÓA GIẢI PHÓNG',
    score: 4200,
    troops: Math.round(resources.troops),
    eliteTroops: Math.round(resources.eliteTroops ?? 0),
    food: Math.round(resources.food),
    weapons: Math.round(resources.weapons),
    scoutedCount: 12,
    citiesCaptured: campaignStats?.citiesCaptured ?? 1,
    raidsRepelled: campaignStats?.raidsRepelled ?? 0,
    dateStr: `${day}/${month}/${year}`,
  };

  const regularTroops = Math.max(0, vResult.troops - vResult.eliteTroops);
  const rankMeta = RANK_VERDICT[vResult.rank];
  const featsScore =
    vResult.scoutedCount * 40 +
    (vResult.raidsRepelled ?? 0) * 120 +
    (vResult.citiesCaptured ?? 0) * 300;

  // Các callback đẩy tuần tự từng thanh / từng dòng sau khi mục trước đếm xong
  const advanceSeqTo = useCallback((next: number) => {
    setSeqIndex((prev) => (prev < next ? next : prev));
  }, []);

  const handleVictoryTotalDone = useCallback(() => {
    setSeqIndex((prev) => Math.max(prev, 6));
    setPhase(2);
    window.setTimeout(() => pulseShake(), 170);
    window.setTimeout(() => setPhase(3), 620);
  }, [pulseShake]);

  const handleDefeatAllDone = useCallback(() => {
    setSeqIndex(5);
    setPhase(4);
  }, []);

  const handleSkip = () => {
    setSkipped(true);
    setPhase(isVictory ? 3 : 4);
    setSeqIndex(10);
  };

  const isFinished = skipped || (isVictory ? phase >= 3 : phase >= 4);
  const effPhase = skipped ? (isVictory ? 3 : 4) : phase;
  const effSeq = skipped ? 10 : seqIndex;

  return (
    <div
      className={`fixed inset-0 z-[2800] flex items-center justify-center overflow-y-auto px-5 pt-14 pb-10 font-serif select-none ${
        isVictory
          ? 'bg-[radial-gradient(ellipse_at_center,rgba(140,45,25,0.28)_0%,rgba(12,8,5,0.88)_72%)]'
          : 'bg-[radial-gradient(ellipse_at_center,rgba(127,29,29,0.24)_0%,rgba(8,6,5,0.90)_72%)]'
      } backdrop-blur-md ${shaking ? 'animate-endgame-shake' : ''}`}
    >
      {/* Nút bỏ qua hoạt ảnh */}
      {!isFinished && (
        <button
          type="button"
          data-plain-btn=""
          onClick={handleSkip}
          className="fixed bottom-5 right-6 z-[2860] flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-black/60 px-3.5 py-1.5 text-xs font-bold text-[#fde68a] hover:bg-black/85 cursor-pointer transition"
        >
          <FastForward className="w-3.5 h-3.5" />
          <span>Bỏ qua hoạt ảnh</span>
        </button>
      )}

      {/* ===================================================================== */}
      {/* KỊCH BẢN 1: PHẤT CỜ KHỞI NGHĨA (CHIẾN THẮNG)                          */}
      {/* ===================================================================== */}
      {isVictory ? (
        <div className="relative w-full max-w-5xl mx-auto flex flex-col items-center">
          {/* Phase 0: Toàn bộ lá cờ thủy mặc "LÊ" phất vòng cung quét trọn màn hình + phấp phới */}
          {!skipped && phase === 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 z-[2840] overflow-hidden flex items-center justify-center"
            >
              {/* Vệt gió thủy mặc đỏ-vàng quét vòng cung rộng toàn màn hình */}
              <svg
                viewBox="0 0 1440 820"
                className="absolute inset-0 w-full h-full"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="flagWindArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#7f1d1d" stopOpacity="0" />
                    <stop offset="28%" stopColor="#b91c1c" stopOpacity="0.6" />
                    <stop offset="65%" stopColor="#facc15" stopOpacity="0.88" />
                    <stop offset="100%" stopColor="#fef08a" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M -60 720 Q 720 -40 1500 540"
                  fill="none"
                  stroke="url(#flagWindArcGrad)"
                  strokeWidth="34"
                  strokeLinecap="round"
                  className="animate-wind-arc"
                />
                <path
                  d="M 20 790 Q 720 70 1520 620"
                  fill="none"
                  stroke="url(#flagWindArcGrad)"
                  strokeWidth="12"
                  strokeLinecap="round"
                  className="animate-wind-arc"
                />
              </svg>

              {/* Toàn bộ lá cờ thủy mặc (cán giáo + thân cờ phấp phới) quét trọn màn hình */}
              <div className="animate-flag-arc-sweep w-[94vw] max-w-[1180px] aspect-[16/9] flex items-center justify-center">
                <img
                  src="/ui/uprising_flag_inkwash.png"
                  alt="Cờ khởi nghĩa Lam Sơn thủy mặc"
                  draggable={false}
                  className="w-full h-full object-contain animate-flag-flutter select-none"
                  style={{
                    filter:
                      'drop-shadow(0 24px 48px rgba(0,0,0,0.88)) drop-shadow(0 0 28px rgba(220,38,38,0.38))',
                  }}
                />
              </div>
            </div>
          )}

          {/* Phase 1+: Nội dung trực tiếp trên màn hình tối làm mờ */}
          <div
            className={`w-full transition-all duration-700 ${
              effPhase >= 1 ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
            }`}
          >
            <div className="text-center mb-7">
              <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.28em] text-[#facc15]/90 mb-1.5">
                <span className="h-px w-8 bg-amber-400/60" />
                <span>Hội Thề Lũng Nhai · Ngày {vResult.dateStr}</span>
                <span className="h-px w-8 bg-amber-400/60" />
              </div>
              <h2 className="text-3xl md:text-5xl font-black tracking-wider text-[#fef3c7] drop-shadow-[0_4px_18px_rgba(0,0,0,0.9)]">
                PHẤT CỜ KHỞI NGHĨA
              </h2>
              <p className="mt-1.5 text-sm md:text-base font-bold text-[#fde68a]/90 tracking-wide">
                {vResult.title}
              </p>
            </div>

            {/* Lưới 2 cột: Trái = 5 Thang đo tuần tự phá mốc | Phải = Con dấu xếp bậc + lời nhận xét */}
            <div className="grid grid-cols-1 md:grid-cols-[1.38fr_0.92fr] gap-8 items-center">
              <div className="space-y-6 min-h-[340px]">
                {/* Thanh 1: Binh lực đếm 2 lần (Binh thường -> chồng Tinh Nhuệ) */}
                <DoubleTroopsGaugeRow
                  regularTroops={regularTroops}
                  eliteTroops={vResult.eliteTroops}
                  totalTroops={vResult.troops}
                  max={Math.max(660, vResult.troops)}
                  milestones={[
                    { value: 300, label: '300' },
                    { value: 420, label: '420' },
                    { value: 550, label: '550' },
                  ]}
                  pass1Active={effPhase >= 1}
                  pass2Active={effPhase >= 1 && effSeq >= 1}
                  instant={skipped}
                  onPass1Done={() => advanceSeqTo(1)}
                  onPass2Done={() => advanceSeqTo(2)}
                  onMilestoneBreak={pulseShake}
                />

                {/* Thanh 2: Lương thảo (chỉ hiện sau khi Binh lực + Tinh nhuệ đếm xong) */}
                <ThresholdGaugeRow
                  label="Lương Thảo Hậu Cần"
                  unit="thạch"
                  value={vResult.food}
                  max={Math.max(9500, vResult.food)}
                  milestones={[
                    { value: 3000, label: '3K' },
                    { value: 5500, label: '5.5K' },
                    { value: 8000, label: '8K' },
                  ]}
                  active={effPhase >= 1 && effSeq >= 2}
                  durationMs={1350}
                  instant={skipped}
                  onComplete={() => advanceSeqTo(3)}
                  onMilestoneBreak={pulseShake}
                />

                {/* Thanh 3: Khí giới (chỉ hiện sau khi Lương thảo đếm xong) */}
                <ThresholdGaugeRow
                  label="Khí Giới & Giáp Trụ"
                  unit="bộ"
                  value={vResult.weapons}
                  max={Math.max(760, vResult.weapons)}
                  milestones={[
                    { value: 250, label: '250' },
                    { value: 450, label: '450' },
                    { value: 650, label: '650' },
                  ]}
                  active={effPhase >= 1 && effSeq >= 3}
                  durationMs={1250}
                  instant={skipped}
                  onComplete={() => advanceSeqTo(4)}
                  onMilestoneBreak={pulseShake}
                />

                {/* Thanh 4: Do thám & Chiến tích */}
                <ThresholdGaugeRow
                  label={`Do Thám (${vResult.scoutedCount}) · Đẩy Lùi Giặc (${vResult.raidsRepelled ?? 0}) · Hạ Thành (${vResult.citiesCaptured ?? 0})`}
                  unit="điểm"
                  value={featsScore}
                  max={Math.max(1200, featsScore)}
                  milestones={[
                    { value: 240, label: '240' },
                    { value: 560, label: '560' },
                    { value: 920, label: '920' },
                  ]}
                  active={effPhase >= 1 && effSeq >= 4}
                  durationMs={1250}
                  instant={skipped}
                  onComplete={() => advanceSeqTo(5)}
                  onMilestoneBreak={pulseShake}
                />

                {/* Thanh 5: Tổng điểm phá các bậc B / A / S */}
                {effPhase >= 1 && effSeq >= 5 && (
                  <div className="pt-2.5 border-t border-amber-200/20">
                    <ThresholdGaugeRow
                      label="Tổng Điểm Xếp Bậc Khởi Nghĩa"
                      unit="điểm"
                      value={vResult.score}
                      max={Math.max(4600, vResult.score)}
                      milestones={[
                        { value: 1600, label: 'Bậc B', breakTag: 'ĐẠT BẬC B!' },
                        { value: 2500, label: 'Bậc A', breakTag: 'ĐẠT BẬC A!' },
                        { value: 3600, label: 'Bậc S', breakTag: 'ĐẠT BẬC S!' },
                      ]}
                      active={effPhase >= 1 && effSeq >= 5}
                      durationMs={1650}
                      instant={skipped}
                      highlight
                      onComplete={handleVictoryTotalDone}
                      onMilestoneBreak={pulseShake}
                    />
                  </div>
                )}
              </div>

              {/* Cột Phải: Con Dấu Bậc Khởi Nghĩa đóng thẳng lên màn hình + Lời nhận xét */}
              <div className="flex flex-col items-center justify-center text-center min-h-[260px]">
                {effPhase >= 2 && (
                  <div className="relative animate-seal-stamp">
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-7 rounded-full blur-2xl opacity-50"
                      style={{
                        background: `radial-gradient(circle, ${rankMeta.accent} 0%, transparent 70%)`,
                      }}
                    />

                    <div
                      className="relative w-44 h-44 md:w-48 md:h-48 border-[5px] p-2 flex items-center justify-center shadow-[0_12px_36px_rgba(0,0,0,0.85)]"
                      style={{
                        borderColor: '#dc2626',
                        backgroundColor: 'rgba(127, 29, 29, 0.30)',
                        boxShadow:
                          'inset 0 0 24px rgba(220,38,38,0.48), 0 0 32px rgba(220,38,38,0.4)',
                      }}
                    >
                      <div className="w-full h-full border-2 border-[#ef4444]/90 flex flex-col items-center justify-center px-2">
                        <span className="text-[10px] font-black tracking-[0.26em] text-[#fecaca] uppercase">
                          BẬC KHỞI NGHĨA
                        </span>
                        <span
                          className="text-7xl md:text-8xl font-black leading-none my-0.5 drop-shadow-[0_4px_12px_rgba(0,0,0,0.9)]"
                          style={{ color: rankMeta.accent }}
                        >
                          {vResult.rank}
                        </span>
                        <span className="text-[11px] font-black tracking-[0.2em] text-[#fef08a] uppercase border-t border-red-400/50 pt-1">
                          {rankMeta.seal}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {effPhase >= 3 && (
                  <div className="mt-7 max-w-sm animate-endgame-reveal">
                    <p className="text-sm md:text-base italic leading-relaxed text-[#fef3c7] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                      &ldquo;{rankMeta.commentary}&rdquo;
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Các nút hành động vệt mực */}
            {effPhase >= 3 && (
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5 animate-endgame-reveal">
                <button
                  type="button"
                  onClick={() => setGameStatus('playing')}
                  className="relative group px-7 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)] group-hover:brightness-110"
                  />
                  <Play className="w-4 h-4 relative z-10 text-[#fef08a]" />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    Tiếp tục thống lĩnh
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => resetGame()}
                  className="relative group px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_1.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)] group-hover:brightness-125"
                  />
                  <RotateCcw className="w-4 h-4 relative z-10 text-[#fef08a]" />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    Khởi nghĩa lại từ đầu
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setGameStatus('playing');
                    setShowMainMenu(true);
                  }}
                  className="relative group px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_brown.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)] group-hover:brightness-125"
                  />
                  <Home className="w-4 h-4 relative z-10 text-[#fef08a]" />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    Về Menu Chính
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* =================================================================== */
        /* KỊCH BẢN 2: THẤT BẠI (VỠ THẺ LÊ LỢI -> DẤU ĐỎ -> ĐẾM TUẦN TỰ)       */
        /* =================================================================== */
        <div className="relative w-full max-w-4xl mx-auto flex flex-col items-center">
          <div className="grid grid-cols-1 md:grid-cols-[290px_1fr] gap-8 items-center w-full">
            {/* Cột Trái: Thẻ đồng Bình Định Vương Lê Lợi đập xuống -> Vỡ đôi -> Con dấu THẤT BẠI */}
            <div className="relative flex items-center justify-center min-h-[300px]">
              <div className={`relative ${!skipped ? 'animate-plaque-slam' : ''}`}>
                {leLoi ? (
                  <div className="relative w-[176px] h-[278px] flex items-center justify-center pointer-events-none">
                    <div
                      className={`absolute inset-0 flex items-center justify-center ${
                        effPhase >= 1 ? 'animate-plaque-split-tl' : ''
                      }`}
                      style={{
                        clipPath:
                          effPhase >= 1
                            ? 'polygon(0% 0%, 100% 0%, 100% 36%, 64% 49%, 44% 43%, 0% 62%)'
                            : 'none',
                      }}
                    >
                      <BronzePlaqueCard general={leLoi} size="md" />
                    </div>

                    {effPhase >= 1 && (
                      <div
                        className="absolute inset-0 flex items-center justify-center animate-plaque-split-br"
                        style={{
                          clipPath:
                            'polygon(0% 62%, 44% 43%, 64% 49%, 100% 36%, 100% 100%, 0% 100%)',
                        }}
                      >
                        <BronzePlaqueCard general={leLoi} size="md" />
                      </div>
                    )}

                    {!skipped && phase === 1 && (
                      <svg
                        viewBox="0 0 180 280"
                        className="pointer-events-none absolute inset-0 w-full h-full z-30 animate-crack-flash"
                      >
                        <polyline
                          points="0,174 79,120 115,137 180,101"
                          fill="none"
                          stroke="#fef08a"
                          strokeWidth="4.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                        <polyline
                          points="0,174 79,120 115,137 180,101"
                          fill="none"
                          stroke="#ef4444"
                          strokeWidth="9"
                          strokeOpacity="0.55"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                  </div>
                ) : null}

                {effPhase >= 2 && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-40">
                    <div
                      className="animate-seal-stamp border-[4px] border-[#dc2626] bg-[#450a0a]/75 px-4 py-2 shadow-[0_10px_30px_rgba(0,0,0,0.9)]"
                      style={{
                        boxShadow:
                          'inset 0 0 16px rgba(239,68,68,0.5), 0 0 24px rgba(185,28,28,0.6)',
                      }}
                    >
                      <div className="border border-[#fca5a5]/75 px-3 py-1 text-center">
                        <div className="text-[10px] font-black tracking-[0.28em] text-[#fecaca] uppercase">
                          ĐẠI NGHIỆP DANG DỞ
                        </div>
                        <div className="text-3xl md:text-4xl font-black tracking-[0.16em] text-[#ef4444] drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] whitespace-nowrap">
                          THẤT BẠI
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Cột Phải: Đếm thống kê từng mục một (đếm xong mục trước mới hiện mục sau) */}
            <div className="space-y-4 min-h-[340px]">
              {effPhase >= 2 && (
                <div className="animate-endgame-reveal">
                  <div className="text-[11px] font-black uppercase tracking-[0.24em] text-red-400/90 mb-1">
                    Bi Kịch Lam Sơn · Ngày {day}/{month}/{year}
                  </div>
                  <h2 className="text-2xl md:text-4xl font-black tracking-wide text-[#fef2f2] drop-shadow-[0_3px_14px_rgba(0,0,0,0.9)]">
                    CHÍ LỚN LAM SƠN DỞ DANG
                  </h2>
                  <p className="mt-2 text-sm italic leading-relaxed text-[#e7d8c2]">
                    {defeatReason ||
                      'Toàn bộ căn cứ địa nghĩa quân đã thất thủ, sĩ khí tiêu tan. Cuộc khởi nghĩa tạm gác lại đợi ngày hào kiệt muôn phương tái khởi...'}
                  </p>
                </div>
              )}

              <div className="pt-2">
                <DefeatStatRow
                  label="Thời gian cầm cự tại Lam Sơn"
                  value={daysSurvived}
                  suffix="ngày"
                  subText={`Từ ${START_DAY}/${START_MONTH}/${START_YEAR} đến ${day}/${month}/${year}`}
                  active={effPhase >= 3}
                  durationMs={1050}
                  instant={skipped}
                  onComplete={() => advanceSeqTo(1)}
                />
                <DefeatStatRow
                  label="Nghĩa binh còn lại"
                  value={Math.round(resources.troops)}
                  suffix="binh"
                  subText={`Quân Tinh Nhuệ: ${Math.round(resources.eliteTroops ?? 0)}`}
                  active={effPhase >= 3 && effSeq >= 1}
                  durationMs={950}
                  instant={skipped}
                  onComplete={() => advanceSeqTo(2)}
                />
                <DefeatStatRow
                  label="Lương thảo & Khí giới tồn kho"
                  value={Math.round(resources.food)}
                  suffix="thạch lương"
                  subText={`Khí giới: ${Math.round(resources.weapons).toLocaleString()} bộ`}
                  active={effPhase >= 3 && effSeq >= 2}
                  durationMs={950}
                  instant={skipped}
                  onComplete={() => advanceSeqTo(3)}
                />
                <DefeatStatRow
                  label="Công trình bản doanh đã dựng"
                  value={campaignStats?.buildingsConstructed ?? 0}
                  suffix="công trình"
                  active={effPhase >= 3 && effSeq >= 3}
                  durationMs={800}
                  instant={skipped}
                  onComplete={() => advanceSeqTo(4)}
                />
                <DefeatStatRow
                  label="Đợt càn quét giặc Minh đã đẩy lùi"
                  value={campaignStats?.raidsRepelled ?? 0}
                  suffix="trận"
                  active={effPhase >= 3 && effSeq >= 4}
                  durationMs={750}
                  instant={skipped}
                  onComplete={handleDefeatAllDone}
                />
              </div>
            </div>
          </div>

          {/* Các nút hành động vệt mực (chỉ hiện sau khi thống kê đếm xong toàn bộ) */}
          {effPhase >= 4 && (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3 animate-endgame-reveal">
              {latestCheckpoint && (
                <button
                  type="button"
                  onClick={() => loadCheckpoint(latestCheckpoint.id)}
                  className="relative group px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <img
                    src="/ink_stroke_red.png"
                    alt=""
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)] group-hover:brightness-110"
                  />
                  <History className="w-4 h-4 relative z-10 text-[#fef08a]" />
                  <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                    Quay lại mốc {latestCheckpoint.day}/{latestCheckpoint.month}/{latestCheckpoint.year}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => loadGame()}
                className="relative group px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <img
                  src="/ink_stroke_1.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)] group-hover:brightness-125"
                />
                <Save className="w-4 h-4 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  Tải lại quân cơ đã lưu
                </span>
              </button>

              <button
                type="button"
                onClick={() => resetGame()}
                className="relative group px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <img
                  src="/ink_stroke_1.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)] group-hover:brightness-125"
                />
                <RotateCcw className="w-4 h-4 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  Khởi nghĩa lại từ đầu
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  resetGame();
                  setShowMainMenu(true);
                }}
                className="relative group px-6 py-2.5 font-serif font-bold text-sm transition-transform hover:scale-105 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
              >
                <img
                  src="/ink_stroke_brown.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_3px_8px_rgba(0,0,0,0.6)] group-hover:brightness-125"
                />
                <Home className="w-4 h-4 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  Về Menu Chính
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
