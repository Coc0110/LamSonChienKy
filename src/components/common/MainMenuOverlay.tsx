import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  FolderDown,
  History,
  Volume2,
  VolumeX,
  Swords,
  Shield,
  ScrollText,
  FlaskConical,
  ChevronDown,
  ArrowUp,
  Users,
  Wheat,
  Coins,
  Eye,
  Flame,
  Castle,
  CheckCircle2,
  Circle,
  Compass,
  Keyboard,
  Sparkles,
} from 'lucide-react';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { getSavedGameMeta } from '../../store/slices/saveSlice';
import { INITIAL_GENERALS } from '../../data/generalsData';
import { preloadTerrainColorMap } from '../../utils/terrainColorMap';
import { preloadSoldierBaseModel } from '../../utils/soldierRigLoader';
import { sounds } from '../../utils/soundEffects';

type ChapterId = 'home-hero' | 'home-campaign' | 'home-overview' | 'home-generals';

const CHAPTERS: Array<{ id: ChapterId; num: string; label: string }> = [
  { id: 'home-hero', num: '01', label: 'Khởi Nghĩa' },
  { id: 'home-campaign', num: '02', label: 'Quân Cơ' },
  { id: 'home-overview', num: '03', label: 'Thế Trận' },
  { id: 'home-generals', num: '04', label: 'Danh Tướng' },
];

const FEATURE_CARDS = [
  {
    num: 'CHƯƠNG I',
    title: 'Bản Doanh 3D & Nội Chính',
    image: '/intro/intro_4_lamson.jpg',
    desc: 'Kiến thiết căn cứ Lam Sơn trên nền địa hình Thanh Hóa 3D: dựng Nhà Chính, Kho Lương, Lò Rèn, Ruộng Lúa, Cổng Thành và cắt cử danh tướng giám sát theo sở trường.',
  },
  {
    num: 'CHƯƠNG II',
    title: 'Chiến Trường Mực Loang',
    image: '/intro/line_13_drawn_sword.jpg',
    desc: 'Vẽ đường hành quân bằng nét bút thủy mặc trên sa bàn, chia quân đánh bọc sườn, phối hợp gọng kìm, mai phục sơn lâm hoặc cắt đứt đường tiếp lương giặc Minh.',
  },
  {
    num: 'CHƯƠNG III',
    title: 'Tích Lương, Rèn Binh & Do Thám',
    image: '/intro/intro_5_lung_nhai.jpg',
    desc: 'Cân bằng canh tác, đúc kiếm cung thương giáp, thu nhận lưu dân qua Cổng Thành và phái thám mã từ Chòi Canh để mở sương mù trước khi địch kéo quân càn quét.',
  },
  {
    num: 'CHƯƠNG IV',
    title: 'Nghênh Chiến, Cố Thủ & Chí Linh',
    image: '/intro/intro_1_invasion.jpg',
    desc: 'Khi Độ Nghi Ngờ chạm ngưỡng, chọn nghênh chiến chặn địch ngoài thành, cố thủ sau tường lũy chông bẫy 3D hoặc rút về Chí Linh bảo toàn lực lượng chờ thời.',
  },
] as const;

const FEATURED_GENERAL_IDS = ['le_loi', 'le_lai', 'dinh_le', 'luu_nhan_chu', 'trinh_kha'] as const;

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

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [activeChapter, setActiveChapter] = useState<ChapterId>('home-hero');
  const [soundOn, setSoundOn] = useState(sounds.enabled);
  const [selectedGeneralId, setSelectedGeneralId] = useState<string>('le_loi');

  const featuredGenerals = useMemo(
    () =>
      FEATURED_GENERAL_IDS.map((id) => INITIAL_GENERALS.find((g) => g.id === id)).filter(
        (g): g is NonNullable<typeof g> => Boolean(g)
      ),
    []
  );

  const activeGeneral = useMemo(
    () => featuredGenerals.find((g) => g.id === selectedGeneralId) ?? featuredGenerals[0],
    [featuredGenerals, selectedGeneralId]
  );

  // Tải trước bản đồ màu địa hình & model lính 3D khi người chơi đang ở trang chủ
  useEffect(() => {
    if (!showMainMenu) return;
    void preloadTerrainColorMap();
    void preloadSoldierBaseModel();
  }, [showMainMenu]);

  // Theo dõi Hồi đang hiển thị để làm nổi bật thanh mục lục
  useEffect(() => {
    if (!showMainMenu) return;
    const rootEl = scrollContainerRef.current;
    if (!rootEl) return;

    const sectionEls = CHAPTERS.map((ch) => rootEl.querySelector(`#${ch.id}`)).filter(
      (el): el is Element => Boolean(el)
    );
    if (sectionEls.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestEntry: IntersectionObserverEntry | null = null;
        for (const entry of entries) {
          if (entry.isIntersecting && (!bestEntry || entry.intersectionRatio > bestEntry.intersectionRatio)) {
            bestEntry = entry;
          }
        }
        if (bestEntry) {
          setActiveChapter(bestEntry.target.id as ChapterId);
        }
      },
      { root: rootEl, threshold: [0.3, 0.55, 0.8] }
    );

    for (const el of sectionEls) {
      observer.observe(el);
    }

    return () => observer.disconnect();
  }, [showMainMenu]);

  if (!showMainMenu) return null;

  const savedMeta = getSavedGameMeta();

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

  const handleLoadCheckpoint = (checkpointId: string) => {
    const res = loadCheckpoint(checkpointId);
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

  const scrollToChapter = (id: ChapterId) => {
    const rootEl = scrollContainerRef.current;
    const target = rootEl?.querySelector(`#${id}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const milestones = [
    {
      label: 'Nhà Chính Cấp 4',
      target: 'Tụ nghĩa quy mô lớn',
      done: Boolean(savedMeta && savedMeta.mainHallLevel >= 4),
      progress: savedMeta ? `Hiện tại: Cấp ${savedMeta.mainHallLevel}/4` : 'Khởi đầu: Cấp 0/4',
    },
    {
      label: '300 Nghĩa Binh',
      target: 'Lực lượng nòng cốt',
      done: Boolean(savedMeta && savedMeta.troops >= 300),
      progress: savedMeta ? `Hiện tại: ${savedMeta.troops.toLocaleString('vi-VN')} binh` : 'Mục tiêu: ≥ 300',
    },
    {
      label: '3.000 Lương Thảo',
      target: 'Đủ nuôi quân trường kỳ',
      done: Boolean(savedMeta && savedMeta.food >= 3000),
      progress: savedMeta ? `Hiện tại: ${Math.floor(savedMeta.food).toLocaleString('vi-VN')}` : 'Mục tiêu: ≥ 3.000',
    },
    {
      label: '60% Sĩ Khí & 250 Binh Khí',
      target: 'Khí thế xuất quân',
      done: Boolean(savedMeta && savedMeta.morale >= 60),
      progress: savedMeta ? `Sĩ khí: ${Math.round(savedMeta.morale)}%` : 'Điều kiện Phất Cờ',
    },
  ];

  return (
    <div
      ref={scrollContainerRef}
      className="fixed inset-0 z-[2900] overflow-y-auto scroll-smooth bg-[#0B0A08] text-[#F2E9D8] select-none pointer-events-auto"
    >
      {/* Thanh điều hướng cố định kiểu điện ảnh */}
      <header className="sticky top-0 z-40 border-b border-[#c9a463]/15 bg-[#0B0A08]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3.5 md:px-8">
          <button
            type="button"
            onClick={() => scrollToChapter('home-hero')}
            className="flex items-center gap-3 text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463] rounded"
          >
            <img
              src="/red_seal_stamp.png"
              alt=""
              aria-hidden="true"
              className="h-8 w-8 object-contain opacity-95"
              draggable={false}
            />
            <div>
              <div className="font-serif text-sm md:text-base font-black tracking-[0.14em] text-[#F2E9D8]">
                LAM SƠN CHIẾN KÝ
              </div>
              <div className="font-desc text-[10px] tracking-[0.18em] uppercase text-[#c9a463]">
                1416 – 1418 · Hội Thề Lũng Nhai
              </div>
            </div>
          </button>

          <nav aria-label="Điều hướng trang chủ" className="hidden md:flex items-center gap-1.5">
            {CHAPTERS.map((ch) => {
              const isActive = activeChapter === ch.id;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => scrollToChapter(ch.id)}
                  className={`px-3 py-1.5 rounded text-xs font-desc font-medium tracking-wide transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463] ${
                    isActive
                      ? 'bg-[#c9a463]/15 text-[#F2E9D8] border border-[#c9a463]/40'
                      : 'text-[#B8AC96] hover:text-[#F2E9D8] hover:bg-white/[0.04] border border-transparent'
                  }`}
                >
                  <span className="text-[#c9a463] mr-1.5">{ch.num}</span>
                  {ch.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                sounds.playClick();
                setTestSandboxOpen(true);
              }}
              className="flex items-center gap-1.5 rounded border border-[#c9a463]/35 bg-[#14120F] px-3 py-1.5 font-desc text-xs font-medium text-[#F2E9D8] hover:border-[#c9a463] hover:bg-[#1E1A14] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
            >
              <FlaskConical size={14} className="text-[#c9a463]" aria-hidden="true" />
              <span className="hidden sm:inline">Khu Thử Nghiệm</span>
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              aria-label={soundOn ? 'Tắt âm thanh' : 'Bật âm thanh'}
              className="flex h-9 w-9 items-center justify-center rounded border border-[#c9a463]/25 bg-[#14120F] text-[#F2E9D8] hover:border-[#c9a463] hover:bg-[#1E1A14] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
            >
              {soundOn ? (
                <Volume2 size={16} className="text-[#c9a463]" aria-hidden="true" />
              ) : (
                <VolumeX size={16} className="text-[#B8AC96]" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Thanh chỉ mục Hồi dọc bên phải trên màn hình rộng (phong cách Black Myth: Wukong) */}
      <aside
        aria-label="Mục lục các hồi"
        className="hidden xl:flex fixed right-6 top-1/2 -translate-y-1/2 z-30 flex-col items-end gap-3"
      >
        {CHAPTERS.map((ch) => {
          const isActive = activeChapter === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => scrollToChapter(ch.id)}
              className="group flex items-center gap-2.5 py-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463] rounded"
            >
              <span
                className={`font-desc text-[11px] tracking-wider transition-colors duration-200 ${
                  isActive ? 'text-[#F2E9D8] font-semibold' : 'text-[#B8AC96]/60 group-hover:text-[#F2E9D8]'
                }`}
              >
                {ch.label}
              </span>
              <span
                className={`h-px transition-all duration-200 ${
                  isActive ? 'w-7 bg-[#c9a463]' : 'w-3 bg-[#c9a463]/35 group-hover:w-5 group-hover:bg-[#c9a463]/75'
                }`}
              />
              <span
                className={`font-serif text-xs ${
                  isActive ? 'text-[#c9a463]' : 'text-[#B8AC96]/50 group-hover:text-[#c9a463]'
                }`}
              >
                {ch.num}
              </span>
            </button>
          );
        })}
      </aside>

      {/* ====================================================================
          HỒI 01: HERO TOÀN MÀN HÌNH
         ==================================================================== */}
      <section
        id="home-hero"
        className="relative flex min-h-[calc(100vh-61px)] flex-col justify-between overflow-hidden px-5 py-12 md:px-10 md:py-16"
      >
        {/* Nền tranh sử ký + phủ tối viền điện ảnh */}
        <div className="pointer-events-none absolute inset-0 z-0">
          <img
            src="/intro/intro_lung_nhai_hilltop.jpg"
            alt=""
            aria-hidden="true"
            className="h-full w-full object-cover object-center opacity-45"
            draggable={false}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#0B0A08]/85 via-[#0B0A08]/45 to-[#0B0A08]" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0B0A08]/90 via-[#0B0A08]/45 to-transparent" />
        </div>

        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2.5 border border-[#c9a463]/35 bg-[#14120F]/80 px-3.5 py-1.5 rounded-sm mb-5">
              <span className="h-1.5 w-1.5 rounded-full bg-[#A8261B]" />
              <span className="font-desc text-[11px] font-semibold uppercase tracking-[0.22em] text-[#c9a463]">
                Chiến Lược Lịch Sử · Đại Việt 1416 – 1418
              </span>
            </div>

            <h1 className="font-serif text-4xl sm:text-6xl md:text-7xl font-black tracking-wide text-[#F2E9D8] leading-[1.08]">
              KHỞI NGHĨA
              <span className="block text-[#c9a463] mt-1">LAM SƠN</span>
            </h1>

            <p className="mt-4 font-serif text-lg sm:text-xl text-[#E5D3B3] italic">
              Hội Thề Lũng Nhai — Tích Lương, Chiêu Hiền, Chờ Thời Phất Cờ
            </p>

            <p className="mt-4 max-w-xl font-desc text-sm sm:text-base leading-relaxed text-[#B8AC96]">
              Cùng Bình Định Vương Lê Lợi và 18 nghĩa sĩ dựng Bản Doanh 3D giữa núi rừng Thanh Hóa, âm thầm rèn binh
              tích thảo, do thám thành trì và đánh tan các đợt càn quét của quân Minh trước ngày xuất chinh toàn cõi.
            </p>

            {/* Cụm CTA chính */}
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <button
                type="button"
                onClick={handleNewCampaign}
                className="group flex items-center gap-2.5 rounded-sm border border-[#c9a463]/70 bg-[#A8261B] px-6 py-3.5 font-serif text-base font-bold tracking-wide text-[#FCF4E4] shadow-[0_12px_30px_rgba(168,38,27,0.35)] hover:bg-[#C23023] active:scale-[0.99] transition-all duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
              >
                <Play size={18} className="text-[#FDE68A] fill-current" aria-hidden="true" />
                <span>Khởi Nghĩa Mới</span>
              </button>

              <button
                type="button"
                disabled={!savedMeta}
                onClick={handleContinueSave}
                className={`flex items-center gap-2.5 rounded-sm border px-5 py-3.5 font-serif text-base font-bold tracking-wide transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-[#c9a463] ${
                  savedMeta
                    ? 'border-[#c9a463]/60 bg-[#14120F]/90 text-[#F2E9D8] hover:border-[#c9a463] hover:bg-[#1E1A14] cursor-pointer'
                    : 'border-[#c9a463]/20 bg-[#14120F]/50 text-[#B8AC96]/50 cursor-not-allowed'
                }`}
              >
                <FolderDown size={18} className={savedMeta ? 'text-[#c9a463]' : 'text-[#B8AC96]/50'} aria-hidden="true" />
                <span>
                  {savedMeta
                    ? `Tiếp Tục Quân Cơ (${savedMeta.day}/${savedMeta.month}/${savedMeta.year})`
                    : 'Chưa Có Bản Lưu'}
                </span>
              </button>
            </div>
          </div>
        </div>

        <div className="relative z-10 mx-auto mt-10 flex w-full max-w-6xl items-center justify-between border-t border-[#c9a463]/15 pt-5">
          <div className="font-desc text-xs text-[#B8AC96]">
            {savedMeta ? (
              <span>
                Bản lưu gần nhất: <strong className="text-[#F2E9D8]">{savedMeta.day}/{savedMeta.month}/{savedMeta.year}</strong> ·{' '}
                {savedMeta.troops.toLocaleString('vi-VN')} nghĩa binh
              </span>
            ) : (
              <span>Chưa có chiến dịch lưu — Bắt đầu từ tháng 2 năm Bính Thân (1416)</span>
            )}
          </div>

          <button
            type="button"
            onClick={() => scrollToChapter('home-campaign')}
            className="flex items-center gap-1.5 font-desc text-xs font-medium text-[#c9a463] hover:text-[#F2E9D8] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463] rounded px-2 py-1"
          >
            <span>Khám phá hồ sơ &amp; thế trận</span>
            <ChevronDown size={15} className="animate-bounce motion-reduce:animate-none" aria-hidden="true" />
          </button>
        </div>
      </section>

      {/* ====================================================================
          HỒI 02: HỒ SƠ QUÂN CƠ & TIẾN TRÌNH
         ==================================================================== */}
      <section id="home-campaign" className="mx-auto max-w-6xl px-5 py-16 md:px-10 md:py-24 border-t border-[#c9a463]/15">
        <div className="mb-10 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-desc text-xs font-semibold uppercase tracking-[0.2em] text-[#c9a463]">
              Hồi 02 · Quân Cơ Đã Lưu
            </div>
            <h2 className="mt-1 font-serif text-2xl sm:text-3xl font-black text-[#F2E9D8]">
              Hồ Sơ Khởi Nghĩa &amp; Tiến Trình
            </h2>
          </div>
          <p className="font-desc text-xs sm:text-sm text-[#B8AC96] max-w-md">
            Theo dõi lực lượng hiện tại từ chiến dịch cũ hoặc khôi phục lại từ các mốc tự động đầu mỗi quý.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Cột trái: Bản lưu chính */}
          <div className="lg:col-span-7 rounded-sm border border-[#c9a463]/25 bg-[#14120F] p-6 flex flex-col justify-between">
            {savedMeta ? (
              <>
                <div>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#c9a463]/15 pb-4">
                    <div>
                      <div className="font-desc text-[11px] uppercase tracking-[0.18em] text-[#c9a463]">
                        {savedMeta.hasUprising ? 'Giai đoạn Phất Cờ Khởi Nghĩa' : 'Thời kỳ Tiền Khởi Nghĩa'}
                      </div>
                      <h3 className="mt-1 font-serif text-xl font-black text-[#F2E9D8]">
                        Ngày {savedMeta.day} Tháng {savedMeta.month} Năm {savedMeta.year}
                      </h3>
                      {savedMeta.savedAt && (
                        <div className="mt-0.5 font-desc text-xs text-[#B8AC96]">Lưu lúc: {savedMeta.savedAt}</div>
                      )}
                    </div>
                    <span className="rounded-sm border border-[#c9a463]/35 bg-[#c9a463]/10 px-2.5 py-1 font-desc text-xs font-semibold text-[#c9a463]">
                      {savedMeta.lamSonCitiesCount} cứ điểm Lam Sơn
                    </span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="rounded-sm border border-white/[0.06] bg-[#0B0A08]/60 p-3">
                      <div className="flex items-center gap-1.5 font-desc text-[11px] text-[#B8AC96]">
                        <Users size={13} className="text-[#c9a463]" aria-hidden="true" />
                        <span>Nghĩa binh</span>
                      </div>
                      <div className="mt-1 font-serif text-lg font-bold text-[#F2E9D8]">
                        {savedMeta.troops.toLocaleString('vi-VN')}
                      </div>
                    </div>

                    <div className="rounded-sm border border-white/[0.06] bg-[#0B0A08]/60 p-3">
                      <div className="flex items-center gap-1.5 font-desc text-[11px] text-[#B8AC96]">
                        <Wheat size={13} className="text-[#c9a463]" aria-hidden="true" />
                        <span>Lương thảo</span>
                      </div>
                      <div className="mt-1 font-serif text-lg font-bold text-[#F2E9D8]">
                        {Math.floor(savedMeta.food).toLocaleString('vi-VN')}
                      </div>
                    </div>

                    <div className="rounded-sm border border-white/[0.06] bg-[#0B0A08]/60 p-3">
                      <div className="flex items-center gap-1.5 font-desc text-[11px] text-[#B8AC96]">
                        <Coins size={13} className="text-[#c9a463]" aria-hidden="true" />
                        <span>Ngân lượng</span>
                      </div>
                      <div className="mt-1 font-serif text-lg font-bold text-[#F2E9D8]">
                        {Math.floor(savedMeta.gold).toLocaleString('vi-VN')}
                      </div>
                    </div>

                    <div className="rounded-sm border border-white/[0.06] bg-[#0B0A08]/60 p-3">
                      <div className="flex items-center gap-1.5 font-desc text-[11px] text-[#B8AC96]">
                        <Eye size={13} className="text-[#A8261B]" aria-hidden="true" />
                        <span>Độ nghi ngờ</span>
                      </div>
                      <div className="mt-1 font-serif text-lg font-bold text-[#F2E9D8]">
                        {Math.round(savedMeta.suspicion)}%
                      </div>
                    </div>

                    <div className="rounded-sm border border-white/[0.06] bg-[#0B0A08]/60 p-3">
                      <div className="flex items-center gap-1.5 font-desc text-[11px] text-[#B8AC96]">
                        <Flame size={13} className="text-[#c9a463]" aria-hidden="true" />
                        <span>Sĩ khí</span>
                      </div>
                      <div className="mt-1 font-serif text-lg font-bold text-[#F2E9D8]">
                        {Math.round(savedMeta.morale)}%
                      </div>
                    </div>

                    <div className="rounded-sm border border-white/[0.06] bg-[#0B0A08]/60 p-3">
                      <div className="flex items-center gap-1.5 font-desc text-[11px] text-[#B8AC96]">
                        <Castle size={13} className="text-[#c9a463]" aria-hidden="true" />
                        <span>Nhà Chính · Quân vụ</span>
                      </div>
                      <div className="mt-1 font-serif text-lg font-bold text-[#F2E9D8]">
                        Cấp {savedMeta.mainHallLevel} · {savedMeta.claimedQuestsCount} xong
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#c9a463]/15 pt-4">
                  <span className="font-desc text-xs text-[#B8AC96]">
                    Tiếp tục từ trạng thái tạm ngưng an toàn khi mở lại bản lưu.
                  </span>
                  <button
                    type="button"
                    onClick={handleContinueSave}
                    className="flex items-center gap-2 rounded-sm bg-[#A8261B] px-5 py-2.5 font-serif text-sm font-bold text-[#FCF4E4] hover:bg-[#C23023] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
                  >
                    <FolderDown size={16} aria-hidden="true" />
                    <span>Tiếp Tục Chiến Dịch</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="flex h-full flex-col items-start justify-between gap-6 py-2">
                <div>
                  <div className="font-desc text-[11px] uppercase tracking-[0.18em] text-[#c9a463]">
                    Chưa Có Hồ Sơ Quân Cơ
                  </div>
                  <h3 className="mt-2 font-serif text-2xl font-black text-[#F2E9D8]">
                    Bắt Đầu Sự Nghiệp Từ Năm Bính Thân (1416)
                  </h3>
                  <p className="mt-3 font-desc text-sm leading-relaxed text-[#B8AC96]">
                    Bạn sẽ khởi đầu tại vùng rừng núi Lam Sơn với Lê Lợi, Lê Lai cùng lực lượng sơ khai. Hãy bấm{' '}
                    <strong className="text-[#F2E9D8]">Lưu Quân Cơ</strong> trong lúc chơi để tiến trình được ghi lại tại đây.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleNewCampaign}
                  className="flex items-center gap-2 rounded-sm bg-[#A8261B] px-5 py-2.5 font-serif text-sm font-bold text-[#FCF4E4] hover:bg-[#C23023] transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
                >
                  <Play size={16} aria-hidden="true" />
                  <span>Bắt Đầu Từ 1416</span>
                </button>
              </div>
            )}
          </div>

          {/* Cột phải: Mốc Tự Động (Checkpoints) */}
          <div className="lg:col-span-5 rounded-sm border border-[#c9a463]/20 bg-[#14120F] p-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-[#c9a463]/15 pb-4">
              <div className="flex items-center gap-2">
                <History size={17} className="text-[#c9a463]" aria-hidden="true" />
                <h3 className="font-serif text-lg font-bold text-[#F2E9D8]">Mốc Tự Động (Checkpoints)</h3>
              </div>
              <span className="font-desc text-xs text-[#B8AC96]">{checkpoints.length}/3 mốc</span>
            </div>

            <div className="mt-4 flex-1 space-y-3">
              {checkpoints.length > 0 ? (
                checkpoints.slice(0, 3).map((cp) => (
                  <div
                    key={cp.id}
                    className="flex items-center justify-between gap-3 rounded-sm border border-white/[0.07] bg-[#0B0A08]/60 p-3.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-serif text-sm font-bold text-[#F2E9D8]">{cp.label}</div>
                      <div className="mt-0.5 font-desc text-xs text-[#B8AC96]">
                        {cp.day}/{cp.month}/{cp.year}
                        {cp.savedAt ? ` · ${cp.savedAt}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleLoadCheckpoint(cp.id)}
                      className="shrink-0 rounded-sm border border-[#c9a463]/45 bg-[#1B1712] px-3 py-1.5 font-desc text-xs font-semibold text-[#F2E9D8] hover:border-[#c9a463] hover:bg-[#262018] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
                    >
                      Tải Mốc
                    </button>
                  </div>
                ))
              ) : (
                <div className="flex h-full min-h-[160px] items-center justify-center rounded-sm border border-dashed border-[#c9a463]/20 bg-[#0B0A08]/40 p-5 text-center font-desc text-xs leading-relaxed text-[#B8AC96]">
                  Hệ thống sẽ tự động ghi lại tối đa 3 mốc thời gian đầu mỗi quý trong quá trình bạn điều hành căn cứ.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Lộ trình mục tiêu Phất Cờ Khởi Nghĩa */}
        <div className="mt-6 rounded-sm border border-[#c9a463]/20 bg-[#14120F]/90 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="font-serif text-sm font-bold text-[#E5D3B3]">
              Lộ Trình Điều Kiện Phất Cờ Khởi Nghĩa (1416 → 1418)
            </div>
            <div className="font-desc text-xs text-[#B8AC96]">Hoàn tất trước năm 1419 để tổng kết quân công (S / A / B / C)</div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {milestones.map((m) => (
              <div
                key={m.label}
                className={`rounded-sm border p-3.5 transition-colors ${
                  m.done
                    ? 'border-[#c9a463]/55 bg-[#c9a463]/10'
                    : 'border-white/[0.06] bg-[#0B0A08]/50'
                }`}
              >
                <div className="flex items-center gap-2">
                  {m.done ? (
                    <CheckCircle2 size={15} className="text-[#c9a463] shrink-0" aria-hidden="true" />
                  ) : (
                    <Circle size={15} className="text-[#B8AC96]/50 shrink-0" aria-hidden="true" />
                  )}
                  <span className="font-serif text-sm font-bold text-[#F2E9D8]">{m.label}</span>
                </div>
                <div className="mt-1 font-desc text-[11px] text-[#B8AC96]">{m.target}</div>
                <div className={`mt-1.5 font-desc text-[11px] font-semibold ${m.done ? 'text-[#c9a463]' : 'text-[#E5D3B3]/80'}`}>
                  {m.progress}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ====================================================================
          HỒI 03: TỔNG QUAN THẾ TRẬN & CƠ CHẾ CỐT LÕI
         ==================================================================== */}
      <section id="home-overview" className="mx-auto max-w-6xl px-5 py-16 md:px-10 md:py-24 border-t border-[#c9a463]/15">
        <div className="mb-10 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-desc text-xs font-semibold uppercase tracking-[0.2em] text-[#c9a463]">
              Hồi 03 · Thế Trận Toàn Cảnh
            </div>
            <h2 className="mt-1 font-serif text-2xl sm:text-3xl font-black text-[#F2E9D8]">
              Bốn Trụ Cột Của Lam Sơn Chiến Ký
            </h2>
          </div>
          <p className="font-desc text-xs sm:text-sm text-[#B8AC96] max-w-md">
            Kết hợp mô phỏng xây dựng 3D, hoạch định sa bàn thủy mặc và quản trị hậu cần thời loạn.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {FEATURE_CARDS.map((card) => (
            <article
              key={card.num}
              className="group overflow-hidden rounded-sm border border-[#c9a463]/20 bg-[#14120F] flex flex-col"
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#0B0A08]">
                <img
                  src={card.image}
                  alt={card.title}
                  loading="lazy"
                  className="h-full w-full object-cover opacity-85 transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  draggable={false}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#14120F] via-transparent to-black/30" />
                <span className="absolute left-4 top-3 rounded-sm border border-[#c9a463]/40 bg-[#0B0A08]/80 px-2.5 py-0.5 font-desc text-[10px] font-semibold tracking-[0.18em] text-[#c9a463]">
                  {card.num}
                </span>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <h3 className="font-serif text-lg font-bold text-[#F2E9D8]">{card.title}</h3>
                  <p className="mt-2 font-desc text-xs sm:text-sm leading-relaxed text-[#B8AC96]">{card.desc}</p>
                </div>
              </div>
            </article>
          ))}
        </div>

        {/* Dải giới thiệu Khu Thử Nghiệm */}
        <div className="mt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-sm border border-[#c9a463]/25 bg-[#14120F] p-5">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-sm border border-[#c9a463]/35 bg-[#c9a463]/10 text-[#c9a463]">
              <FlaskConical size={18} aria-hidden="true" />
            </div>
            <div>
              <h3 className="font-serif text-base font-bold text-[#F2E9D8]">Khu Thử Nghiệm Riêng Biệt (Sandbox)</h3>
              <p className="mt-0.5 font-desc text-xs text-[#B8AC96]">
                Thử trực tiếp các mô hình công trình 3D theo từng cấp, dàn trận chiến đấu và cơ chế mới mà không ảnh hưởng bản lưu chính.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              sounds.playClick();
              setTestSandboxOpen(true);
            }}
            className="shrink-0 rounded-sm border border-[#c9a463]/55 bg-[#1B1712] px-4 py-2 font-desc text-xs font-semibold text-[#F2E9D8] hover:border-[#c9a463] hover:bg-[#262018] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
          >
            Mở Khu Thử Nghiệm
          </button>
        </div>
      </section>

      {/* ====================================================================
          HỒI 04: DANH TƯỚNG MỞ ĐẦU & BINH PHÁP NHẬP MÔN
         ==================================================================== */}
      <section id="home-generals" className="mx-auto max-w-6xl px-5 py-16 md:px-10 md:py-24 border-t border-[#c9a463]/15">
        <div className="mb-10 flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="font-desc text-xs font-semibold uppercase tracking-[0.2em] text-[#c9a463]">
              Hồi 04 · Tướng Lĩnh &amp; Binh Pháp
            </div>
            <h2 className="mt-1 font-serif text-2xl sm:text-3xl font-black text-[#F2E9D8]">
              Danh Tướng Hội Thề &amp; Cẩm Nang Nhập Môn
            </h2>
          </div>
          <p className="font-desc text-xs sm:text-sm text-[#B8AC96] max-w-md">
            Chọn từng vị tướng Lũng Nhai để xem sở trường cầm quân, giám sát công trình và quy tắc sinh tồn.
          </p>
        </div>

        {/* Trình xem nhanh 5 danh tướng khởi đầu */}
        {activeGeneral && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 flex flex-col gap-2.5">
              {featuredGenerals.map((g) => {
                const isSelected = g.id === activeGeneral.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      sounds.playClick();
                      setSelectedGeneralId(g.id);
                    }}
                    className={`flex items-center gap-3.5 rounded-sm border p-3 text-left transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463] ${
                      isSelected
                        ? 'border-[#c9a463] bg-[#1E1A14]'
                        : 'border-white/[0.07] bg-[#14120F] hover:border-[#c9a463]/45'
                    }`}
                  >
                    <img
                      src={g.portraitUrl}
                      alt={g.name}
                      loading="lazy"
                      className="h-12 w-12 rounded-sm border border-[#c9a463]/35 object-cover bg-[#0B0A08] shrink-0"
                      draggable={false}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-serif text-base font-bold text-[#F2E9D8]">{g.name}</span>
                        <span className="font-serif text-xs text-[#c9a463]">{g.hanzi}</span>
                      </div>
                      <div className="truncate font-desc text-xs text-[#B8AC96]">{g.title} · {g.epithet}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="lg:col-span-7 rounded-sm border border-[#c9a463]/25 bg-[#14120F] p-6 flex flex-col sm:flex-row gap-6">
              <div className="w-full sm:w-44 shrink-0">
                <div className="aspect-[3/4] overflow-hidden rounded-sm border border-[#c9a463]/40 bg-[#0B0A08]">
                  <img
                    src={activeGeneral.portraitUrl}
                    alt={activeGeneral.name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                    draggable={false}
                  />
                </div>
              </div>

              <div className="flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-desc text-[11px] font-semibold uppercase tracking-[0.18em] text-[#c9a463]">
                      {activeGeneral.title}
                    </span>
                    <span className="font-serif text-sm text-[#c9a463]/80">{activeGeneral.hanzi}</span>
                  </div>
                  <h3 className="mt-1 font-serif text-2xl font-black text-[#F2E9D8]">{activeGeneral.name}</h3>
                  <div className="font-serif text-sm italic text-[#E5D3B3]">{activeGeneral.epithet}</div>

                  {/* 3 thanh chỉ số */}
                  <div className="mt-4 space-y-2.5">
                    {[
                      { label: 'Thống Lĩnh', value: activeGeneral.stats.command },
                      { label: 'Võ Nghệ', value: activeGeneral.stats.martial },
                      { label: 'Mưu Lược', value: activeGeneral.stats.intellect },
                    ].map((stat) => (
                      <div key={stat.label}>
                        <div className="flex justify-between font-desc text-xs">
                          <span className="text-[#B8AC96]">{stat.label}</span>
                          <span className="font-semibold text-[#F2E9D8]">{stat.value}/100</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full bg-[#c9a463]"
                            style={{ width: `${Math.min(100, Math.max(0, stat.value))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Đặc kỹ */}
                  <div className="mt-4 rounded-sm border border-[#c9a463]/25 bg-[#0B0A08]/60 p-3">
                    <div className="flex items-center gap-1.5 font-desc text-[11px] font-semibold uppercase tracking-wider text-[#c9a463]">
                      <Sparkles size={13} aria-hidden="true" />
                      <span>Đặc kỹ: {activeGeneral.buffName}</span>
                    </div>
                    <p className="mt-1 font-desc text-xs leading-relaxed text-[#F2E9D8]">
                      {activeGeneral.buffDescription}
                    </p>
                  </div>
                </div>

                {activeGeneral.lore && (
                  <p className="mt-4 border-t border-[#c9a463]/15 pt-3 font-desc text-xs leading-relaxed text-[#B8AC96]">
                    {activeGeneral.lore}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Binh Pháp & Phím Tắt */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-sm border border-white/[0.08] bg-[#14120F] p-4">
            <div className="flex items-center gap-2 font-serif text-sm font-bold text-[#c9a463]">
              <Keyboard size={15} aria-hidden="true" />
              <span>Phím Tắt Nhanh</span>
            </div>
            <ul className="mt-2.5 space-y-1.5 font-desc text-xs text-[#B8AC96]">
              <li><strong className="text-[#F2E9D8]">B</strong>: Vào / Thoát Bản Doanh 3D</li>
              <li><strong className="text-[#F2E9D8]">R</strong>: Xoay hướng công trình</li>
              <li><strong className="text-[#F2E9D8]">Space</strong>: Tạm ngưng / Chạy</li>
              <li><strong className="text-[#F2E9D8]">M</strong>: Mở Quân Thư · <strong className="text-[#F2E9D8]">Esc</strong>: Đóng bảng</li>
            </ul>
          </div>

          <div className="rounded-sm border border-white/[0.08] bg-[#14120F] p-4">
            <div className="flex items-center gap-2 font-serif text-sm font-bold text-[#c9a463]">
              <Shield size={15} aria-hidden="true" />
              <span>Nghi Ngờ &amp; Càn Quét</span>
            </div>
            <p className="mt-2.5 font-desc text-xs leading-relaxed text-[#B8AC96]">
              Rèn binh khí và luyện quân làm tăng Độ Nghi Ngờ. Chạm 100%, quân Minh kéo tới — hãy chọn Nghênh Chiến 3D, Cố Thủ 3D hoặc sơ tán Chí Linh.
            </p>
          </div>

          <div className="rounded-sm border border-white/[0.08] bg-[#14120F] p-4">
            <div className="flex items-center gap-2 font-serif text-sm font-bold text-[#c9a463]">
              <Swords size={15} aria-hidden="true" />
              <span>Hành Quân &amp; Công Thành</span>
            </div>
            <p className="mt-2.5 font-desc text-xs leading-relaxed text-[#B8AC96]">
              Tổ chức đạo quân tại Trại Lính, mang đủ lương thảo theo đoàn và vẽ lộ trình trên bản đồ. Áp sát thành Minh sẽ mở trận Công Thành 3D.
            </p>
          </div>

          <div className="rounded-sm border border-white/[0.08] bg-[#14120F] p-4">
            <div className="flex items-center gap-2 font-serif text-sm font-bold text-[#c9a463]">
              <Compass size={15} aria-hidden="true" />
              <span>Sinh Tồn &amp; Phất Cờ</span>
            </div>
            <p className="mt-2.5 font-desc text-xs leading-relaxed text-[#B8AC96]">
              Tránh để cạn lương hay sĩ khí xuống dưới 15% quá 7 ngày. Hãy hoàn thiện Nhà Chính Cấp 4 trước năm 1419 để Phất Cờ Khởi Nghĩa.
            </p>
          </div>
        </div>
      </section>

      {/* Footer tối giản */}
      <footer className="border-t border-[#c9a463]/15 bg-[#080705] px-5 py-10 md:px-10">
        <div className="mx-auto flex max-w-6xl flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-center sm:text-left">
            <ScrollText size={18} className="text-[#c9a463] hidden sm:block" aria-hidden="true" />
            <span className="font-serif text-sm italic text-[#B8AC96]">
              “Đem đại nghĩa để thắng hung tàn, lấy chí nhân để thay cường bạo.”
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleNewCampaign}
              className="rounded-sm bg-[#A8261B] px-4 py-2 font-serif text-xs font-bold text-[#FCF4E4] hover:bg-[#C23023] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
            >
              Khởi Nghĩa Mới
            </button>
            <button
              type="button"
              onClick={() => scrollToChapter('home-hero')}
              className="flex items-center gap-1 rounded-sm border border-[#c9a463]/35 bg-[#14120F] px-3 py-2 font-desc text-xs text-[#F2E9D8] hover:border-[#c9a463] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#c9a463]"
            >
              <ArrowUp size={13} aria-hidden="true" />
              <span>Đầu trang</span>
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
