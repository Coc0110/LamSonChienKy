import React, { useEffect, useMemo, useState } from 'react';
import { RotateCcw, Play, Save, History, Home, FastForward, Sparkles } from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { BronzePlaqueCard } from '../generals/BronzePlaqueCard';
import { START_DAY, START_MONTH, START_YEAR } from '../../data/mapData';
import { getCalendarAbsDay } from '../../utils/timelineUtils';
import type { UprisingResult } from '../../store/slices/regionSlice';

/** Đếm số mượt từ 0 lên target bằng rAF (ease-out cubic) */
function useAnimatedNumber(target: number, active: boolean, durationMs = 900, delayMs = 0): number {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!active || durationMs <= 0) return;
    let rafId = 0;
    let startTs = 0;
    const timeoutId = window.setTimeout(() => {
      const step = (ts: number) => {
        if (!startTs) startTs = ts;
        const t = Math.min(1, (ts - startTs) / durationMs);
        const eased = 1 - Math.pow(1 - t, 3);
        setVal(Math.round(target * eased));
        if (t < 1) {
          rafId = requestAnimationFrame(step);
        }
      };
      rafId = requestAnimationFrame(step);
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
    };
  }, [target, active, durationMs, delayMs]);

  if (!active) return 0;
  if (durationMs <= 0) return target;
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

interface GaugeMilestone {
  value: number;
  label: string;
}

interface ThresholdGaugeRowProps {
  label: string;
  unit: string;
  value: number;
  max: number;
  milestones: GaugeMilestone[];
  active: boolean;
  delayMs: number;
  instant: boolean;
  highlight?: boolean;
}

const ThresholdGaugeRow: React.FC<ThresholdGaugeRowProps> = ({
  label,
  unit,
  value,
  max,
  milestones,
  active,
  delayMs,
  instant,
  highlight = false,
}) => {
  const animatedVal = useAnimatedNumber(value, active, instant ? 0 : 950, instant ? 0 : delayMs);
  const pct = Math.min(100, Math.max(0, (animatedVal / Math.max(1, max)) * 100));
  const brokenCount = milestones.filter((m) => animatedVal >= m.value).length;

  return (
    <div
      className={`transition-all duration-500 ${
        active ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-4 pointer-events-none'
      }`}
      style={{ transitionDelay: instant ? '0ms' : `${delayMs}ms` }}
    >
      <div className="flex items-baseline justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-2">
          <span
            className={`font-black tracking-wide uppercase ${
              highlight ? 'text-sm md:text-base text-[#fde68a]' : 'text-xs md:text-sm text-[#f4ead5]'
            }`}
          >
            {label}
          </span>
          {brokenCount > 0 && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-black text-amber-300">
              <Sparkles className="w-2.5 h-2.5" />
              Phá {brokenCount}/{milestones.length} mốc
            </span>
          )}
        </div>
        <span
          className={`font-black tabular-nums ${
            highlight ? 'text-lg md:text-xl text-[#facc15]' : 'text-sm md:text-base text-[#fde68a]'
          }`}
        >
          {animatedVal.toLocaleString()} <span className="text-[11px] font-bold text-[#d6c6ac]">{unit}</span>
        </span>
      </div>

      {/* Thanh thang đo + các vạch mốc vỡ sáng khi vượt qua */}
      <div className="relative h-3.5 w-full rounded-full bg-white/10 border border-amber-200/25 overflow-visible">
        <div
          className={`h-full rounded-full transition-[width] duration-75 ${
            highlight
              ? 'bg-gradient-to-r from-[#991b1b] via-[#dc2626] to-[#facc15] shadow-[0_0_16px_rgba(250,204,21,0.55)]'
              : 'bg-gradient-to-r from-[#8c2d19] via-[#d97706] to-[#fde047] shadow-[0_0_12px_rgba(245,158,11,0.45)]'
          }`}
          style={{ width: `${pct}%` }}
        />

        {milestones.map((m) => {
          const leftPct = Math.min(98, Math.max(4, (m.value / Math.max(1, max)) * 100));
          const broken = animatedVal >= m.value;
          return (
            <div
              key={`${label}_${m.value}`}
              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex flex-col items-center"
              style={{ left: `${leftPct}%` }}
            >
              <div
                className={`w-3.5 h-3.5 rotate-45 border-2 transition-colors ${
                  broken
                    ? 'bg-[#facc15] border-[#fff7d6] animate-milestone-break'
                    : 'bg-[#1c140e] border-amber-200/45'
                }`}
              />
              <span
                className={`mt-1.5 text-[9px] font-black whitespace-nowrap tracking-wide ${
                  broken ? 'text-[#fde68a]' : 'text-stone-400/80'
                }`}
              >
                {m.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface DefeatStatRowProps {
  label: string;
  value: number;
  suffix?: string;
  subText?: string;
  visible: boolean;
  delayMs: number;
  instant: boolean;
}

const DefeatStatRow: React.FC<DefeatStatRowProps> = ({
  label,
  value,
  suffix = '',
  subText,
  visible,
  delayMs,
  instant,
}) => {
  const animated = useAnimatedNumber(value, visible, instant ? 0 : 850, instant ? 0 : delayMs);
  return (
    <div
      className={`flex items-baseline justify-between gap-4 border-b border-amber-100/15 py-2 transition-all duration-500 ${
        visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-3'
      }`}
      style={{ transitionDelay: instant ? '0ms' : `${delayMs}ms` }}
    >
      <span className="text-xs md:text-sm font-bold text-[#d6c6ac]">{label}</span>
      <div className="text-right">
        <span className="text-base md:text-lg font-black text-[#fef3c7] tabular-nums">
          {animated.toLocaleString()}
          {suffix ? <span className="ml-1 text-xs font-bold text-[#d6c6ac]">{suffix}</span> : null}
        </span>
        {subText && <div className="text-[10px] font-semibold text-amber-200/70">{subText}</div>}
      </div>
    </div>
  );
};

export const EndgameModal: React.FC = () => {
  const gameStatus = useGameStore((s) => s.gameStatus);
  if (gameStatus === 'playing') return null;
  return <EndgameModalContent key={gameStatus} isVictory={gameStatus === 'victory'} />;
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

  const [step, setStep] = useState<number>(0);
  const [skipped, setSkipped] = useState<boolean>(false);
  const [shaking, setShaking] = useState<boolean>(false);

  // Khởi chạy kịch bản hoạt ảnh theo từng nhịp khi mở màn kết cục
  useEffect(() => {
    const timers: number[] = [];

    const triggerShake = (ms: number) => {
      timers.push(
        window.setTimeout(() => {
          setShaking(true);
          timers.push(window.setTimeout(() => setShaking(false), 380));
        }, ms)
      );
    };

    if (isVictory) {
      timers.push(window.setTimeout(() => setStep(1), 1150));
      timers.push(window.setTimeout(() => setStep(2), 3550));
      triggerShake(3720);
      timers.push(window.setTimeout(() => setStep(3), 4000));
    } else {
      triggerShake(320);
      timers.push(window.setTimeout(() => setStep(1), 600));
      triggerShake(620);
      timers.push(window.setTimeout(() => setStep(2), 1120));
      triggerShake(1300);
      timers.push(window.setTimeout(() => setStep(3), 1650));
    }

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [isVictory]);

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
  const effectiveStep = skipped ? 3 : step;

  const handleSkip = () => {
    setSkipped(true);
    setStep(3);
  };

  // Fallback dữ liệu thắng lợi nếu chiến thắng không qua uprisingResult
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

  const rankMeta = RANK_VERDICT[vResult.rank];
  const featsScore =
    vResult.eliteTroops * 5 +
    vResult.scoutedCount * 40 +
    (vResult.raidsRepelled ?? 0) * 120 +
    (vResult.citiesCaptured ?? 0) * 300;

  return (
    <div
      className={`fixed inset-0 z-[2800] flex items-center justify-center overflow-y-auto px-5 pt-14 pb-10 font-serif select-none ${
        isVictory
          ? 'bg-[radial-gradient(ellipse_at_center,rgba(140,45,25,0.28)_0%,rgba(12,8,5,0.86)_72%)]'
          : 'bg-[radial-gradient(ellipse_at_center,rgba(127,29,29,0.24)_0%,rgba(8,6,5,0.90)_72%)]'
      } backdrop-blur-md ${shaking ? 'animate-endgame-shake' : ''}`}
    >
      {/* Nút bỏ qua hoạt ảnh (chỉ hiện khi hoạt ảnh chưa chạy xong) */}
      {effectiveStep < 3 && (
        <button
          type="button"
          data-plain-btn=""
          onClick={handleSkip}
          className="fixed bottom-5 right-6 z-[2860] flex items-center gap-1.5 rounded-full border border-amber-300/35 bg-black/55 px-3.5 py-1.5 text-xs font-bold text-[#fde68a] hover:bg-black/80 cursor-pointer transition"
        >
          <FastForward className="w-3.5 h-3.5" />
          <span>Bỏ qua hoạt ảnh</span>
        </button>
      )}

      {/* ===================================================================== */}
      {/* KỊCH BẢN 1: PHẤT CỜ KHỞI NGHĨA (CHIẾN THẮNG)                          */}
      {/* ===================================================================== */}
      {isVictory ? (
        <div className="relative w-full max-w-4xl mx-auto flex flex-col items-center">
          {/* Phase 0: Ngọn cờ "LÊ" phất vòng cung qua màn hình */}
          {!skipped && step === 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none fixed inset-0 z-[2840] overflow-hidden"
            >
              {/* Vệt gió đỏ-vàng vẽ theo quỹ đạo vòng cung */}
              <svg
                viewBox="0 0 1200 720"
                className="absolute inset-0 w-full h-full"
                preserveAspectRatio="none"
              >
                <defs>
                  <linearGradient id="flagWindArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#991b1b" stopOpacity="0" />
                    <stop offset="35%" stopColor="#dc2626" stopOpacity="0.55" />
                    <stop offset="70%" stopColor="#facc15" stopOpacity="0.85" />
                    <stop offset="100%" stopColor="#fef08a" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M 40 650 Q 520 40 1160 360"
                  fill="none"
                  stroke="url(#flagWindArcGrad)"
                  strokeWidth="22"
                  strokeLinecap="round"
                  className="animate-wind-arc"
                />
                <path
                  d="M 110 690 Q 560 120 1180 430"
                  fill="none"
                  stroke="url(#flagWindArcGrad)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  className="animate-wind-arc"
                />
              </svg>

              {/* Cán cờ + lá cờ lụa đỏ thêu chữ "LÊ" phất vòng cung từ dưới-trái */}
              <div className="animate-flag-arc-sweep absolute left-[4%] bottom-[-18%] w-[520px] h-[680px]">
                <svg viewBox="0 0 520 680" className="w-full h-full overflow-visible drop-shadow-[0_18px_36px_rgba(0,0,0,0.8)]">
                  <defs>
                    <linearGradient id="uprisingSilkRed" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#b91c1c" />
                      <stop offset="55%" stopColor="#8c1d18" />
                      <stop offset="100%" stopColor="#5c100d" />
                    </linearGradient>
                    <linearGradient id="uprisingPoleWood" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#451a03" />
                      <stop offset="50%" stopColor="#92400e" />
                      <stop offset="100%" stopColor="#291202" />
                    </linearGradient>
                  </defs>

                  {/* Mũi giáo đồng vàng đỉnh cờ */}
                  <path
                    d="M 62 10 L 76 66 L 62 56 L 48 66 Z"
                    fill="#facc15"
                    stroke="#78350f"
                    strokeWidth="2.5"
                  />
                  {/* Tua đỏ dưới mũi giáo */}
                  <path d="M 62 62 Q 44 90 50 112 M 62 62 Q 78 92 72 114" stroke="#ef4444" strokeWidth="4" fill="none" strokeLinecap="round" />

                  {/* Cán cờ gỗ dài */}
                  <rect x="56" y="58" width="12" height="620" rx="5" fill="url(#uprisingPoleWood)" />

                  {/* Thân lá cờ lụa đỏ viền vàng bay phần phật */}
                  <g className="animate-flag-cloth">
                    <path
                      d="M 68 82 C 175 52, 290 118, 438 76 C 418 148, 424 218, 456 292 C 308 326, 186 258, 68 296 Z"
                      fill="url(#uprisingSilkRed)"
                      stroke="#facc15"
                      strokeWidth="7"
                      strokeLinejoin="round"
                    />
                    {/* Viền chỉ vàng bên trong */}
                    <path
                      d="M 82 96 C 178 70, 286 130, 418 94 C 402 154, 408 214, 434 276 C 300 306, 186 246, 82 280 Z"
                      fill="none"
                      stroke="#fde68a"
                      strokeOpacity="0.65"
                      strokeWidth="2.5"
                      strokeDasharray="10 6"
                    />
                    {/* Vòng tròn vàng + chữ LÊ nổi bật */}
                    <circle cx="242" cy="186" r="58" fill="#7f1d1d" stroke="#facc15" strokeWidth="4.5" />
                    <text
                      x="242"
                      y="206"
                      textAnchor="middle"
                      fill="#fef08a"
                      fontFamily="Georgia, serif"
                      fontWeight="900"
                      fontSize="58"
                      style={{ filter: 'drop-shadow(0 3px 5px rgba(0,0,0,0.75))' }}
                    >
                      LÊ
                    </text>
                  </g>
                </svg>
              </div>
            </div>
          )}

          {/* Phase 1+: Nội dung trực tiếp trên màn hình mờ (không nền giấy gió) */}
          <div
            className={`w-full transition-all duration-700 ${
              effectiveStep >= 1 ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
            }`}
          >
            {/* Tiêu đề trang trọng */}
            <div className="text-center mb-6">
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

            {/* Lưới 2 cột: Trái = Các thang đo phá mốc | Phải = Con dấu xếp hạng + lời nhận xét */}
            <div className="grid grid-cols-1 md:grid-cols-[1.35fr_0.95fr] gap-8 items-center">
              {/* Cột Trái: 4 Thang đo chi tiết + Thang Tổng Điểm phá bậc */}
              <div className="space-y-6">
                <ThresholdGaugeRow
                  label="Binh Lực Nghĩa Quân"
                  unit="binh"
                  value={vResult.troops}
                  max={Math.max(700, vResult.troops)}
                  milestones={[
                    { value: 300, label: '300' },
                    { value: 450, label: '450' },
                    { value: 600, label: '600' },
                  ]}
                  active={effectiveStep >= 1}
                  delayMs={150}
                  instant={skipped}
                />
                <ThresholdGaugeRow
                  label="Lương Thảo Hậu Cần"
                  unit="thạch"
                  value={vResult.food}
                  max={Math.max(10000, vResult.food)}
                  milestones={[
                    { value: 3000, label: '3K' },
                    { value: 5500, label: '5.5K' },
                    { value: 8000, label: '8K' },
                  ]}
                  active={effectiveStep >= 1}
                  delayMs={550}
                  instant={skipped}
                />
                <ThresholdGaugeRow
                  label="Khí Giới & Giáp Trụ"
                  unit="bộ"
                  value={vResult.weapons}
                  max={Math.max(800, vResult.weapons)}
                  milestones={[
                    { value: 250, label: '250' },
                    { value: 450, label: '450' },
                    { value: 650, label: '650' },
                  ]}
                  active={effectiveStep >= 1}
                  delayMs={950}
                  instant={skipped}
                />
                <ThresholdGaugeRow
                  label={`Tinh Nhuệ (${vResult.eliteTroops}) · Do Thám (${vResult.scoutedCount}) · Đẩy Lùi (${vResult.raidsRepelled ?? 0})`}
                  unit="điểm"
                  value={featsScore}
                  max={Math.max(1400, featsScore)}
                  milestones={[
                    { value: 300, label: '300' },
                    { value: 700, label: '700' },
                    { value: 1100, label: '1.1K' },
                  ]}
                  active={effectiveStep >= 1}
                  delayMs={1350}
                  instant={skipped}
                />

                <div className="pt-2 border-t border-amber-200/20">
                  <ThresholdGaugeRow
                    label="Tổng Điểm Xếp Bậc Khởi Nghĩa"
                    unit="điểm"
                    value={vResult.score}
                    max={Math.max(4200, vResult.score)}
                    milestones={[
                      { value: 1600, label: 'Bậc B' },
                      { value: 2500, label: 'Bậc A' },
                      { value: 3600, label: 'Bậc S' },
                    ]}
                    active={effectiveStep >= 1}
                    delayMs={1700}
                    instant={skipped}
                    highlight
                  />
                </div>
              </div>

              {/* Cột Phải: Con Dấu Bậc Khởi Nghĩa đóng thẳng lên màn hình + Lời nhận xét */}
              <div className="flex flex-col items-center justify-center text-center min-h-[260px]">
                {effectiveStep >= 2 && (
                  <div className="relative animate-seal-stamp">
                    {/* Vầng hào quang vàng dịu sau con dấu */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-6 rounded-full blur-2xl opacity-45"
                      style={{ background: `radial-gradient(circle, ${rankMeta.accent} 0%, transparent 70%)` }}
                    />

                    {/* Con dấu vuông cổ phong đóng trực tiếp lên màn hình */}
                    <div
                      className="relative w-44 h-44 md:w-48 md:h-48 border-[5px] p-2 flex items-center justify-center shadow-[0_12px_36px_rgba(0,0,0,0.85)]"
                      style={{
                        borderColor: '#dc2626',
                        backgroundColor: 'rgba(127, 29, 29, 0.28)',
                        boxShadow: 'inset 0 0 22px rgba(220,38,38,0.45), 0 0 28px rgba(220,38,38,0.35)',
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

                {effectiveStep >= 3 && (
                  <div className="mt-7 max-w-sm animate-endgame-reveal">
                    <p className="text-sm md:text-base italic leading-relaxed text-[#fef3c7] drop-shadow-[0_2px_8px_rgba(0,0,0,0.9)]">
                      &ldquo;{rankMeta.commentary}&rdquo;
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Các nút hành động dạng vệt mực thư pháp (hiện sau khi đóng dấu & lời nhận xét) */}
            {effectiveStep >= 3 && (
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
        /* KỊCH BẢN 2: THẤT BẠI (THẺ BÀI LÊ LỢI ĐẬP XUỐNG VỠ ĐÔI + DẤU ĐỎ)     */
        /* =================================================================== */
        <div className="relative w-full max-w-4xl mx-auto flex flex-col items-center">
          <div className="grid grid-cols-1 md:grid-cols-[290px_1fr] gap-8 items-center w-full">
            {/* Cột Trái: Thẻ đồng Bình Định Vương Lê Lợi đập xuống -> Vỡ đôi -> Con dấu THẤT BẠI dập lên */}
            <div className="relative flex items-center justify-center min-h-[300px]">
              <div className={`relative ${!skipped ? 'animate-plaque-slam' : ''}`}>
                {leLoi ? (
                  <div className="relative w-[176px] h-[278px] flex items-center justify-center pointer-events-none">
                    {/* Nửa trên-trái thẻ bài Lê Lợi */}
                    <div
                      className={`absolute inset-0 flex items-center justify-center ${
                        effectiveStep >= 1 ? 'animate-plaque-split-tl' : ''
                      }`}
                      style={{
                        clipPath:
                          effectiveStep >= 1
                            ? 'polygon(0% 0%, 100% 0%, 100% 36%, 64% 49%, 44% 43%, 0% 62%)'
                            : 'none',
                      }}
                    >
                      <BronzePlaqueCard general={leLoi} size="md" />
                    </div>

                    {/* Nửa dưới-phải thẻ bài Lê Lợi (tách ra khi vỡ đôi) */}
                    {effectiveStep >= 1 && (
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

                    {/* Tia nứt chớp đỏ-vàng dọc đường vỡ đôi */}
                    {!skipped && step === 1 && (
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

                {/* Con dấu đỏ THẤT BẠI dập mạnh trực tiếp lên trên thẻ vỡ */}
                {effectiveStep >= 2 && (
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

            {/* Cột Phải: Lời tường thuật & các chỉ số tăng dần từ 0 lên */}
            <div className="space-y-4">
              {effectiveStep >= 2 && (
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

              {/* Các thông số hiện lần lượt & tăng dần từ 0 */}
              <div className="pt-2">
                <DefeatStatRow
                  label="Thời gian cầm cự tại Lam Sơn"
                  value={daysSurvived}
                  suffix="ngày"
                  subText={`Từ ${START_DAY}/${START_MONTH}/${START_YEAR} đến ${day}/${month}/${year}`}
                  visible={effectiveStep >= 3}
                  delayMs={0}
                  instant={skipped}
                />
                <DefeatStatRow
                  label="Nghĩa binh còn lại"
                  value={Math.round(resources.troops)}
                  suffix="binh"
                  subText={`Quân Tinh Nhuệ: ${Math.round(resources.eliteTroops ?? 0)}`}
                  visible={effectiveStep >= 3}
                  delayMs={200}
                  instant={skipped}
                />
                <DefeatStatRow
                  label="Lương thảo & Khí giới tồn kho"
                  value={Math.round(resources.food)}
                  suffix="thạch lương"
                  subText={`Khí giới: ${Math.round(resources.weapons).toLocaleString()} bộ`}
                  visible={effectiveStep >= 3}
                  delayMs={400}
                  instant={skipped}
                />
                <DefeatStatRow
                  label="Công trình bản doanh đã dựng"
                  value={campaignStats?.buildingsConstructed ?? 0}
                  suffix="công trình"
                  visible={effectiveStep >= 3}
                  delayMs={600}
                  instant={skipped}
                />
                <DefeatStatRow
                  label="Đợt càn quét giặc Minh đã đẩy lùi"
                  value={campaignStats?.raidsRepelled ?? 0}
                  suffix="trận"
                  visible={effectiveStep >= 3}
                  delayMs={800}
                  instant={skipped}
                />
              </div>
            </div>
          </div>

          {/* Các nút hành động vệt mực (hiện sau khi chỉ số bắt đầu lộ diện) */}
          {effectiveStep >= 3 && (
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
