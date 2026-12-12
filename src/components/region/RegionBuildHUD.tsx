import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useUIStore } from '../../store/uiStore';
import {
  ArrowUpCircle,
  CheckCircle2,
  Coins,
  Eye,
  FileText,
  Gavel,
  Lock,
  Move,
  ScrollText,
  Shield,
  Sparkles,
  Store,
  Sun,
  Swords,
  Trash2,
  Trees,
  Users,
  Wheat,
  X,
  ZoomOut,
} from 'lucide-react';
import type { General, TacticalFormation } from '../../types';
import { BronzePlaqueCard } from '../generals/BronzePlaqueCard';
import { EmptyGeneralCardSlot, GeneralCardTile } from '../generals/GeneralCardTile';
import { GeneralCardPickerModal } from '../generals/GeneralCardPickerModal';
import type { BaseBuilding, BaseBuildingType, RegionLayout } from '../../types/region';
import type {
  BaseAutomationConfig,
  ForagedInventoryItem,
  WatchtowerScoutTask,
} from '../../store/slices/regionSlice';
import {
  BASE_BUILDING_CATALOG,
  FORAGED_ITEM_CATALOG,
  checkMainHallUpgradeRequirements,
  getBaseStorageCaps,
  getBuildableHalfRadius,
  getBuildingRepairCost,
  getFarmMaxWorkers,
  getForgeOrderSpec,
  getUpgradeCost,
} from '../../data/regionBuildings';

interface RegionBuildHUDProps {
  cityName: string;
  mode: 'base_build' | 'scout_view';
  layout: RegionLayout;
  gold: number;
  wood: number;
  food: number;
  regularTroopsCount: number;
  eliteTroopsCount: number;
  generals: General[];
  onAssignSupervisor: (buildingId: string, generalId: string | null) => void;
  onRepairBuilding: (buildingId: string) => void;
  onPromoteElite: (count: number) => void;
  selectedBuilding: BaseBuilding | null;
  activeBuildType: BaseBuildingType | null;
  isBuildPaletteOpen: boolean;
  isMovingBuilding: boolean;
  enemyTroops?: number;
  baseAutomation: BaseAutomationConfig;
  onUpdateAutomation: (patch: Partial<BaseAutomationConfig>) => void;
  scoutableDistricts: Array<{ id: string; name: string; scoutDays: number }>;
  activeWatchtowerScouts: Record<string, WatchtowerScoutTask>;
  onScoutDistrict: (
    watchtowerId: string,
    targetId: string,
    targetName: string,
    scoutDays: number
  ) => void;
  formations: TacticalFormation[];
  defenseFormationIds: string[];
  onToggleDefenseFormation: (formationId: string) => void;
  onDispatchMarch: (formationId: string) => void;
  onOpenArmyModal: () => void;
  foragedInventory: ForagedInventoryItem[];
  resourcesSummary: { food: number; wood: number; ironOre: number; gold: number; clothes: number; swords: number; spears: number; bows: number };
  isDistrictScouted: boolean;
  activeNormalHunt: Record<string, { tier: 1 | 2 | 3; totalDays: number; daysRemaining: number }>;
  activeRareHunt: Record<string, { leaderGeneralId: string; leaderName: string; totalDays: number; daysRemaining: number }>;
  watchtowerLastRareHuntDay: Record<string, number>;
  currentAbsDay: number;
  onStartNormalHunt: (watchtowerId: string, tier: 1 | 2 | 3) => void;
  onStartRareHunt: (watchtowerId: string, leaderGeneralId: string) => void;
  onBuyDistrictGood: (good: 'wood' | 'ironOre' | 'food', amount: number) => void;
  onRaiseUprisingFlag: () => void;
  onCraftForgeWeapon: (forgeId: string, weaponType: 'sword' | 'bow' | 'spear') => void;
  onCancelForgeOrder: (forgeId: string) => void;
  onToggleFarmActive: (farmId: string) => void;
  pendingRefugeesCount: number;
  populationSummary: {
    current: number;
    cap: number;
    combat: number;
    laborers: number;
    unfit: number;
  };
  onOpenRefugeeModal: () => void;
  onDispatchRefugeeRecruit: () => void;
  onOpenGeneralsModal: () => void;
  canAuctionThisMonth: boolean;
  onForageWatchtower: (
    watchtowerId: string,
    level: number,
    mode: 'gather' | 'hunt' | 'treasure'
  ) => void;
  onSellMarketGoods: (payload: {
    kind: 'item' | 'food' | 'wood' | 'ironOre' | 'swords' | 'spears' | 'bows';
    itemId?: string;
    amount: number;
    askPrice: number;
  }) => void;
  onRunMarketAuction: (payload: {
    kind: 'item' | 'food' | 'wood' | 'ironOre' | 'swords' | 'spears' | 'bows';
    uid?: string;
    itemId?: string;
    amount?: number;
    startPrice: number;
    bidStep: number;
    targetPrice: number;
  }) => void;
  onSelectBuildType: (type: BaseBuildingType | null) => void;
  onCloseBuildPalette: () => void;
  onUpgradeBuilding: (buildingId: string) => void;
  onStartMoveBuilding: () => void;
  onDemolishBuilding: (buildingId: string) => void;
  onOpenBuildingAction: (modal: 'training') => void;
  onClearSelection: () => void;
  onZoomOut: () => void;
}

type BuildTabKey = 'production' | 'facility' | 'road';

const BUILD_TABS: Array<{
  key: BuildTabKey;
  label: string;
  items: BaseBuildingType[];
}> = [
  { key: 'production', label: 'Sản xuất', items: ['farm', 'forge', 'market'] },
  { key: 'facility', label: 'Cơ sở', items: ['house', 'food_storage', 'armory', 'barracks', 'watchtower', 'spike_trap'] },
  { key: 'road', label: 'Đường', items: ['road', 'wall', 'gate'] },
];

const BUILDING_ICON: Partial<Record<BaseBuildingType, string>> = {
  farm: '/icons/structure_farm.png',
  forge: '/icons/structure_forge.png',
  food_storage: '/icons/rice_basket.png',
  armory: '/icons/weapon_crossed.png',
  market: '/icons/gold.png',
  barracks: '/icons/flag.png',
  house: '/icons/structure_camp.png',
  watchtower: '/icons/watchtower.png',
  wall: '/icons/palisade.png',
  gate: '/icons/gate.png',
  road: '/icons/road.png',
  spike_trap: '/icons/spike.png',
};

const BUILDING_MODAL_FRAME_CLASS = 'w-[min(88vw,780px)] h-[min(82vh,580px)]';

function getBuildingIconPath(type: BaseBuildingType): string {
  switch (type) {
    case 'main_hall':
    case 'house':
    case 'wall':
      return '/icons/structure_camp.png';
    case 'farm':
      return '/icons/structure_farm.png';
    case 'forge':
      return '/icons/structure_forge.png';
    case 'barracks':
      return '/icons/weapon_crossed.png';
    case 'food_storage':
      return '/icons/rice_basket.png';
    case 'armory':
      return '/icons/weapon_armor.png';
    case 'watchtower':
    case 'gate':
      return '/icons/structure_city.png';
    case 'market':
      return '/icons/gold.png';
    case 'spike_trap':
      return '/icons/weapon_spear.png';
    case 'road':
      return '/icons/scroll.png';
    default:
      return '/icons/structure_camp.png';
  }
}

export const RegionBuildHUD: React.FC<RegionBuildHUDProps> = ({
  cityName,
  mode,
  layout,
  gold,
  wood,
  food,
  regularTroopsCount,
  eliteTroopsCount,
  generals,
  onAssignSupervisor,
  onRepairBuilding,
  onPromoteElite,
  selectedBuilding,
  activeBuildType,
  isBuildPaletteOpen,
  isMovingBuilding,
  baseAutomation,
  onUpdateAutomation,
  scoutableDistricts,
  activeWatchtowerScouts,
  onScoutDistrict,
  formations,
  defenseFormationIds,
  onToggleDefenseFormation,
  onDispatchMarch,
  onOpenArmyModal,
  foragedInventory,
  resourcesSummary,
  isDistrictScouted,
  activeNormalHunt,
  activeRareHunt,
  watchtowerLastRareHuntDay,
  currentAbsDay,
  onStartNormalHunt,
  onStartRareHunt,
  onBuyDistrictGood,
  onRaiseUprisingFlag,
  onCraftForgeWeapon,
  onCancelForgeOrder,
  onToggleFarmActive,
  pendingRefugeesCount,
  populationSummary,
  onOpenRefugeeModal,
  onDispatchRefugeeRecruit,
  onOpenGeneralsModal,
  canAuctionThisMonth,
  onForageWatchtower: _onForageWatchtower,
  onSellMarketGoods,
  onRunMarketAuction,
  onSelectBuildType,
  onCloseBuildPalette,
  onUpgradeBuilding,
  onStartMoveBuilding,
  onDemolishBuilding,
  onOpenBuildingAction,
  onClearSelection,
  onZoomOut,
}) => {
  const isScout = mode === 'scout_view';
  const [activeTab, setActiveTab] = useState<BuildTabKey>('facility');
  const [mainHallTab, setMainHallTab] = useState<'info' | 'commands' | 'military' | 'generals'>('info');
  const [leLoiFlipped, setLeLoiFlipped] = useState(false);
  const [generalPickerMode, setGeneralPickerMode] = useState<'supervisor' | 'rare_hunt' | null>(null);
  const [generalSearch, setGeneralSearch] = useState<string>('');
  const [storageTab, setStorageTab] = useState<'rack' | 'treasures'>('rack');
  const [watchtowerTab, setWatchtowerTab] = useState<'scout' | 'hunt'>('scout');
  const [rareLeaderId, setRareLeaderId] = useState<string>('');
  const [districtBuyGood, setDistrictBuyGood] = useState<'wood' | 'ironOre' | 'food'>('wood');
  const [districtBuyAmount, setDistrictBuyAmount] = useState<number>(30);
  const [marketTab, setMarketTab] = useState<'trade' | 'auction'>('trade');
  const [tradeSelection, setTradeSelection] = useState<string>('food');
  const [tradeAmount, setTradeAmount] = useState<number>(100);
  const [tradePrice, setTradePrice] = useState<number>(20);
  const [auctionSelection, setAuctionSelection] = useState<string>('food');
  const [auctionAmount, setAuctionAmount] = useState<number>(100);
  const [auctionStartPrice, setAuctionStartPrice] = useState<number>(20);
  const [auctionBidStep, setAuctionBidStep] = useState<number>(5);
  const [auctionTargetPrice, setAuctionTargetPrice] = useState<number>(40);
  const mainHall = layout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed');
  const mainLevel = mainHall?.level ?? 1;
  const buildSpan = getBuildableHalfRadius(mainLevel) * 2;
  const currentTabItems = BUILD_TABS.find((t) => t.key === activeTab)?.items ?? [];

  useEffect(() => {
    if (!selectedBuilding || isMovingBuilding) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (useUIStore.getState().activeModal || useUIStore.getState().isMilitaryBookOpen) return;
      onClearSelection();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedBuilding, isMovingBuilding, onClearSelection]);

  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex flex-col justify-between pt-[84px] pb-4 pl-[104px] pr-4 font-serif">
      {/* Top Bar */}
      <div className="flex items-start justify-between gap-3">
        {!isScout ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="pointer-events-auto relative px-3.5 py-1.5 text-xs font-bold text-[#261304] filter drop-shadow-[0_6px_14px_rgba(0,0,0,0.55)] flex items-center gap-3">
              <img
                src="/parchment_torn_horizontal.png"
                alt="Nguyên liệu"
                className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
                draggable={false}
              />
              <span className="relative z-10" title="Gỗ rừng dùng xây dựng & nâng cấp công trình">
                🪵 Gỗ: <strong>{Math.floor(wood).toLocaleString()}</strong>
              </span>
              <span className="relative z-10 text-[#8c6b44]/60">|</span>
              <span className="relative z-10" title="Quặng thô dùng rèn vũ khí tại Lò Rèn">
                ⛏️ Quặng: <strong>{Math.floor(resourcesSummary.ironOre).toLocaleString()}</strong>
              </span>
              <span className="relative z-10 text-[#8c6b44]/60">|</span>
              <span className="relative z-10" title="Tổng nhân khẩu / Sức chứa từ Nhà Chính & Nhà Dân">
                👥 Dân: <strong>{populationSummary.current}/{populationSummary.cap}</strong>
              </span>
            </div>

            {pendingRefugeesCount > 0 && (
              <button
                type="button"
                onClick={onOpenRefugeeModal}
                className="pointer-events-auto relative group px-3.5 py-1.5 text-xs font-black transition-transform hover:scale-105 active:scale-95 cursor-pointer flex items-center gap-1.5 animate-pulse"
                title="Đoàn lưu dân đang chờ trước cổng Nam Lam Sơn — Nhấn để tiếp nhận!"
              >
                <img
                  src="/ink_stroke_red.png"
                  alt=""
                  className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]"
                />
                <Users className="h-3.5 w-3.5 relative z-10 text-[#fef08a]" />
                <span className="relative z-10 text-[#fcf4e4]">
                  Lưu Dân Trước Cổng ({pendingRefugeesCount})
                </span>
              </button>
            )}
          </div>
        ) : (
          <div />
        )}
        <div className="flex items-start justify-end gap-3">
        {isMovingBuilding && selectedBuilding && (
          <div className="pointer-events-auto relative px-6 py-2.5 text-xs font-bold text-[#261304] filter drop-shadow-[0_10px_20px_rgba(0,0,0,0.65)] flex items-center gap-2">
            <img
              src="/parchment_torn_horizontal.png"
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <Move className="h-4 w-4 text-[#8c2d19] relative z-10" />
            <span className="relative z-10">
              Nhấn vào vị trí mới trên bản đồ để dời {BASE_BUILDING_CATALOG[selectedBuilding.type].name}
            </span>
            <button
              onClick={onStartMoveBuilding}
              className="relative z-10 ml-1 rounded bg-[#8c2d19] px-2.5 py-0.5 text-[11px] font-bold text-[#fcf4e4] hover:bg-[#6e1e0d] cursor-pointer"
            >
              Hủy
            </button>
          </div>
        )}
        {!isScout && (
          <button
            onClick={onRaiseUprisingFlag}
            className="pointer-events-auto relative group h-10 px-5 flex items-center gap-2 text-sm font-black transition-transform hover:scale-105 active:scale-95 cursor-pointer"
            title="Cần >= 300 quân, 3.000 lương, 250 khí giới, 60% sĩ khí"
          >
            <img
              src="/ink_stroke_red.png"
              alt=""
              className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)] group-hover:brightness-110"
            />
            <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
              Phất Cờ Khởi Nghĩa
            </span>
          </button>
        )}
        <button
          onClick={onZoomOut}
          className="pointer-events-auto relative group h-10 px-5 flex items-center gap-2 text-sm font-bold transition-transform hover:scale-105 active:scale-95 cursor-pointer"
        >
          <img
            src="/ink_stroke_1.png"
            alt=""
            className="absolute inset-0 w-full h-full object-fill pointer-events-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)] group-hover:brightness-125"
          />
          <ZoomOut className="h-4 w-4 relative z-10 text-[#fef08a]" />
          <span className="relative z-10 text-[#fcf4e4] drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
            Thu nhỏ ra bản đồ
          </span>
        </button>
        </div>
      </div>

      {/* Chợ Huyện tại thành trì lân cận (chỉ Mua vào nguyên liệu) */}
      {isScout && (
        <div className="pointer-events-auto self-end relative w-76 text-[#261304] font-serif filter drop-shadow-[0_14px_26px_rgba(0,0,0,0.7)]">
          <img
            src="/parchment_torn_panel.png"
            alt="Giấy gió chợ huyện"
            className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
            draggable={false}
          />
          <div className="relative z-10 p-5">
            <div className="flex items-center justify-between border-b border-[#8c6b44]/35 pb-1.5 mb-2.5">
              <h4 className="text-xs font-black text-[#8c2d19]">
                Chợ Huyện {cityName} (Mua Nguyên Liệu)
              </h4>
            </div>
            {!isDistrictScouted ? (
              <p className="text-[11px] text-[#5c3e23]">
                Cần cử Chòi Canh do thám mở huyện thành này trước mới có thể giao thương.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { key: 'wood', label: '🪵 Gỗ (1.4V)' },
                      { key: 'ironOre', label: '⛏️ Quặng (2.2V)' },
                      { key: 'food', label: '🌾 Lương (0.35V)' },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.key}
                      onClick={() => setDistrictBuyGood(g.key)}
                      className={`rounded border px-1.5 py-1 text-[10px] font-bold cursor-pointer ${
                        districtBuyGood === g.key
                          ? 'border-[#8c2d19] bg-[#8c2d19] text-[#fff3db]'
                          : 'border-[#8c6b44]/35 bg-[#f7eed8]/80 text-[#261304]'
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDistrictBuyAmount(Math.max(5, districtBuyAmount - 10))}
                    className="rounded border border-[#8c6b44]/40 bg-[#f4e4bc] px-2 py-1 font-black hover:bg-[#e7d09c] cursor-pointer"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={districtBuyAmount}
                    onChange={(e) => setDistrictBuyAmount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-2 py-1 text-center font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => setDistrictBuyAmount(districtBuyAmount + 10)}
                    className="rounded border border-[#8c6b44]/40 bg-[#f4e4bc] px-2 py-1 font-black hover:bg-[#e7d09c] cursor-pointer"
                  >
                    +
                  </button>
                </div>
                {(() => {
                  const unitCost = districtBuyGood === 'wood' ? 1.4 : districtBuyGood === 'ironOre' ? 2.2 : 0.35;
                  const totalGold = Math.max(1, Math.round(districtBuyAmount * unitCost));
                  const suspGain = Math.min(8, Math.max(0.5, Number((districtBuyAmount * 0.04).toFixed(2))));
                  return (
                    <button
                      disabled={gold < totalGold}
                      onClick={() => onBuyDistrictGood(districtBuyGood, districtBuyAmount)}
                      className="w-full rounded-lg bg-[#8c5828] py-1.5 text-xs font-bold text-[#fff3db] hover:bg-[#6e421a] disabled:opacity-40 cursor-pointer shadow"
                    >
                      Mua ngay (-{totalGold}V · +{suspGain}% nghi ngờ)
                    </button>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cửa sổ Nhà Chính kiểu Cuộn Thư (2 tab bên phải: Thông tin & Chỉ lệnh) */}
      {selectedBuilding && !isMovingBuilding && selectedBuilding.type === 'main_hall' &&
        createPortal(
          <div
            onClick={onClearSelection}
            className="pointer-events-auto fixed inset-0 z-[2520] flex items-center justify-center bg-black/50 p-4 pt-[76px] font-serif"
          >
            {(() => {
            const spec = BASE_BUILDING_CATALOG.main_hall;
            const lv = selectedBuilding.level;
            const isMax = lv >= spec.maxLevel;
            const isBusy =
              selectedBuilding.status === 'building' || selectedBuilding.status === 'upgrading';
            const upgradeCost = getUpgradeCost('main_hall', lv);
            const reqChecks = !isMax ? checkMainHallUpgradeRequirements(layout.buildings, lv + 1) : [];
            const allReqsMet = reqChecks.every((c) => c.met);
            const nextSpan = !isMax ? getBuildableHalfRadius(lv + 1) * 2 : buildSpan;
            const nextUnlocks = !isMax
              ? Object.values(BASE_BUILDING_CATALOG).filter(
                  (b) => b.requiredMainHallLevel === lv + 1
                )
              : [];

            const commandCards = [
              {
                key: 'dayNight',
                title: 'Ngày Đêm Luân Chuyển',
                minLv: 2,
                icon: <Sun className="h-5 w-5 text-amber-700" />,
                desc: 'Giữ cố định ánh sáng ban ngày hoặc ban đêm trên bản đồ 3D.',
                isOn: baseAutomation.dayNightLock !== 'auto',
                onToggle: () =>
                  onUpdateAutomation({
                    dayNightLock: baseAutomation.dayNightLock === 'auto' ? 'day' : 'auto',
                  }),
                extra:
                  lv >= 2 ? (
                    <div className="mt-2 flex gap-1">
                      {(
                        [
                          ['day', 'Ban Ngày'],
                          ['night', 'Ban Đêm'],
                          ['auto', 'Tự nhiên'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          onClick={() => onUpdateAutomation({ dayNightLock: val })}
                          className={`flex-1 rounded px-1.5 py-1 text-[10px] font-bold border cursor-pointer ${
                            baseAutomation.dayNightLock === val
                              ? 'bg-[#8b4513] text-amber-50 border-[#5c2c0c]'
                              : 'bg-[#fff9eb] text-stone-700 border-amber-900/25 hover:bg-amber-100'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  ) : null,
              },
              {
                key: 'autoClean',
                title: 'Tự Động Dọn Dẹp',
                minLv: 3,
                icon: <Sparkles className="h-5 w-5 text-emerald-700" />,
                desc: 'Khi bụi cây mọc quanh căn cứ, quân dân sẽ tự động phát quang mỗi ngày.',
                isOn: baseAutomation.autoClean,
                onToggle: () => onUpdateAutomation({ autoClean: !baseAutomation.autoClean }),
                extra: null,
              },
              {
                key: 'autoRefugees',
                title: 'Tự Động Thu Nhận Lưu Dân',
                minLv: 4,
                icon: <Users className="h-5 w-5 text-sky-700" />,
                desc: 'Tự động tiếp nhận các đoàn lưu dân tìm đến căn cứ đầu quân.',
                isOn: baseAutomation.autoRefugees,
                onToggle: () => onUpdateAutomation({ autoRefugees: !baseAutomation.autoRefugees }),
                extra: null,
              },
              {
                key: 'autoTrain',
                title: 'Tự Động Luyện Binh',
                minLv: 4,
                icon: <Swords className="h-5 w-5 text-red-700" />,
                desc: 'Mỗi ngày tự động chiêu luyện +5 lính (15V, 10L) nếu có Trại Lính.',
                isOn: baseAutomation.autoTrain,
                onToggle: () => onUpdateAutomation({ autoTrain: !baseAutomation.autoTrain }),
                extra: null,
              },
            ];

            return (
              <div
                onClick={(e) => e.stopPropagation()}
                className="relative flex items-stretch"
              >
                {/* Thân giấy gió kích thước chuẩn thống nhất */}
                <div
                  data-building-modal="true"
                  data-building-type={selectedBuilding.type}
                  className={`relative ${BUILDING_MODAL_FRAME_CLASS} flex flex-col min-h-0 px-8 py-6 text-[#261304] filter drop-shadow-[0_18px_30px_rgba(0,0,0,0.7)] drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]`}
                >
                  <img
                    src="/parchment_torn_horizontal.png"
                    alt="Giấy gió Nhà Chính"
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
                    draggable={false}
                  />

                  {/* Zone 1: Header cố định */}
                  <div className="relative z-10 flex items-center justify-between border-b border-[#8c6b44]/35 pb-2.5 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-lg font-black text-[#4a260a] tracking-wide truncate">
                        {lv === 0 ? 'Nhà Sàn Chúa Công' : spec.name}
                      </h3>
                      <span className="shrink-0 rounded-full bg-[#8c6b44]/15 border border-[#8c6b44]/30 px-2.5 py-0.5 text-xs font-bold text-[#6e380e]">
                        Cấp {lv}/{spec.maxLevel}
                      </span>
                      <span className="shrink-0 text-xs font-bold text-[#6e4927]">
                        ({cityName})
                      </span>
                      {isBusy && (
                        <span className="shrink-0 text-xs font-semibold text-[#8c2d19]">
                          (Còn {selectedBuilding.buildDaysRemaining} ngày)
                        </span>
                      )}
                    </div>
                    <button
                      onClick={onClearSelection}
                      className="rounded-lg p-1 text-[#6e4927] hover:text-[#261304] hover:bg-[#8c6b44]/15 transition cursor-pointer shrink-0"
                      title="Đóng"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Zone 2: Thân nội dung linh hoạt */}
                  <div className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar py-3 pr-1">
                    {/* TAB 1: THÔNG TIN */}
                    {mainHallTab === 'info' && (() => {
                      const leLoi = generals.find((g) => g.id === 'le_loi') || generals[0];
                      return (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-[180px_1fr] gap-3 items-center">
                          <div className="rounded-xl border-2 border-[#8c6b44]/50 bg-[#f7eed8]/90 p-2 flex flex-col items-center text-center shadow-inner">
                            {leLoi ? (
                              <div className="scale-[0.82] -my-5">
                                <BronzePlaqueCard
                                  general={leLoi}
                                  size="sm"
                                  selected={leLoiFlipped}
                                  flipped={leLoiFlipped}
                                  onClick={() => setLeLoiFlipped((v) => !v)}
                                />
                              </div>
                            ) : (
                              <div className="text-xs font-black text-[#261304] py-4">Lê Lợi</div>
                            )}
                          </div>

                          <div className="rounded-xl border border-[#8c6b44]/40 bg-black/[0.04] p-3 flex flex-col justify-center gap-2">
                            <div className="flex items-start gap-3">
                              <img
                                src={getBuildingIconPath('main_hall')}
                                alt="Nhà Chính"
                                className="w-14 h-14 object-contain shrink-0 drop-shadow"
                              />
                              <div className="text-xs space-y-1 flex-1">
                                <div className="font-black text-sm text-[#8c2d19]">
                                  {lv === 0 ? 'Tư Gia Chúa Công (Cấp 0)' : `Đại Bản Doanh Cấp ${lv}/${spec.maxLevel}`}
                                </div>
                                <div className="text-[#4a260a]">
                                  • Độ bền thành lũy: <strong>{selectedBuilding.hp}/{selectedBuilding.maxHp}</strong>
                                </div>
                                <div className="text-[#4a260a]">
                                  • Phạm vi xây dựng: <strong>{buildSpan} × {buildSpan} ô</strong>
                                </div>
                                <div className="text-[#4a260a]">
                                  • Hiệu ứng: <strong>{spec.effectLabel(lv)}</strong>
                                </div>
                                <div className="text-[#4a260a]">
                                  • Công trình hiện có: <strong>{layout.buildings.filter((b) => b.status !== 'destroyed').length}</strong> · Tướng: <strong>{generals.length}</strong>
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>

                        {!isMax ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                            {/* Khung Yêu cầu nâng cấp */}
                            <div className="rounded-xl border border-[#8c6b44]/35 bg-black/[0.04] p-3">
                              <h4 className="text-xs font-black uppercase tracking-wider text-[#6e380e] mb-2">
                                Yêu cầu nâng lên Cấp {lv + 1}
                              </h4>
                              <div className="space-y-1.5">
                                {reqChecks.map(({ req, current, met }) => (
                                  <div
                                    key={req.type}
                                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1 text-xs ${
                                      met
                                        ? 'border-emerald-700/35 bg-emerald-700/10 text-emerald-900'
                                        : 'border-[#8c2d19]/35 bg-[#8c2d19]/10 text-[#8c2d19]'
                                    }`}
                                  >
                                    <span className="font-bold">
                                      {BASE_BUILDING_CATALOG[req.type].name}{' '}
                                      {req.requireRepaired ? '(Đã sửa chữa)' : `(Lv.${req.minLevel}+)`}
                                    </span>
                                    <span className="flex items-center gap-1 font-black">
                                      {current}/{req.count}
                                      {met && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />}
                                    </span>
                                  </div>
                                ))}
                                <div className="flex items-center justify-between rounded-lg border border-[#8c6b44]/30 bg-[#8c6b44]/10 px-2.5 py-1 text-xs font-bold text-[#4a260a]">
                                  <span>Tài nguyên thi công</span>
                                  <span>
                                    {upgradeCost.gold} Vàng · {upgradeCost.wood} Gỗ ({upgradeCost.days} ngày)
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Khung Mở khóa ở cấp tiếp theo */}
                            <div className="rounded-xl border border-[#8c6b44]/35 bg-black/[0.04] p-3">
                              <h4 className="text-xs font-black uppercase tracking-wider text-[#6e380e] mb-2">
                                Mở khóa ở Cấp {lv + 1}
                              </h4>
                              <ul className="space-y-1.5 text-xs text-[#261304]">
                                <li className="rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8]/60 px-2.5 py-1">
                                  Mở rộng phạm vi xây dựng:{' '}
                                  <strong className="text-[#8c2d19]">
                                    {nextSpan} × {nextSpan} ô
                                  </strong>
                                </li>
                                {lv + 1 === 2 && (
                                  <li className="rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8]/60 px-2.5 py-1">
                                    Chỉ lệnh mới: <strong>Ngày Đêm Luân Chuyển</strong> (cố định ngày/đêm)
                                  </li>
                                )}
                                {lv + 1 === 3 && (
                                  <li className="rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8]/60 px-2.5 py-1">
                                    Chỉ lệnh mới: <strong>Tự Động Dọn Dẹp</strong> bụi cây
                                  </li>
                                )}
                                {lv + 1 === 4 && (
                                  <>
                                    <li className="rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8]/60 px-2.5 py-1">
                                      Chỉ lệnh mới: <strong>Tự Động Thu Nhận Lưu Dân</strong>
                                    </li>
                                    <li className="rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8]/60 px-2.5 py-1">
                                      Chỉ lệnh mới: <strong>Tự Động Luyện Binh</strong>
                                    </li>
                                  </>
                                )}
                                {nextUnlocks.map((b) => (
                                  <li
                                    key={b.type}
                                    className="rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8]/60 px-2.5 py-1"
                                  >
                                    Công trình mới: <strong>{b.name}</strong> — {b.description}
                                  </li>
                                ))}
                                {nextUnlocks.length === 0 && lv + 1 === 5 && (
                                  <li className="rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8]/60 px-2.5 py-1">
                                    Đạt đỉnh cao quy mô Đại Bản Doanh Lam Sơn ({nextSpan}×{nextSpan} ô).
                                  </li>
                                )}
                              </ul>
                            </div>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-emerald-700/35 bg-emerald-700/10 p-4 text-center text-xs font-bold text-emerald-900">
                            Nhà Chính đã đạt cấp độ tối đa ({spec.maxLevel})!
                          </div>
                        )}
                      </div>
                      );
                    })()}

                    {/* TAB 2: CHỈ LỆNH (2×2 lấp đầy khung chuẩn) */}
                    {mainHallTab === 'commands' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 h-full">
                        {commandCards.map((card) => {
                          const unlocked = lv >= card.minLv;
                          return (
                            <div
                              key={card.key}
                              className={`flex flex-col justify-between rounded-xl border p-3 text-center shadow-sm ${
                                unlocked
                                  ? 'border-[#8c6b44]/45 bg-black/[0.04]'
                                  : 'border-[#8c6b44]/25 bg-black/[0.06] opacity-70'
                              }`}
                            >
                              <div>
                                <div className="rounded-t-lg bg-[#8c6b44]/15 px-2 py-1.5 border-b border-[#8c6b44]/30">
                                  <h5 className="text-xs font-black text-[#4d270a] leading-tight">
                                    {card.title}
                                  </h5>
                                </div>
                                <div className="mx-auto my-2 flex h-11 w-11 items-center justify-center rounded-full border-2 border-[#8c6b44]/60 bg-[#f7eed8]/80 shadow-inner">
                                  {card.icon}
                                </div>
                                <p className="text-[11px] text-[#5c3e23] leading-snug px-1">
                                  {card.desc}
                                </p>
                                {card.extra}
                              </div>

                              <div className="mt-2.5 pt-2 border-t border-[#8c6b44]/25">
                                {unlocked ? (
                                  <button
                                    onClick={card.onToggle}
                                    className={`w-full rounded-full py-1.5 text-xs font-black border cursor-pointer transition-colors ${
                                      card.isOn
                                        ? 'bg-[#8c2d19] text-[#fff3db] border-[#6e1e0d] shadow-sm'
                                        : 'bg-[#8c6b44]/20 text-[#261304] border-[#8c6b44]/40 hover:bg-[#8c6b44]/30'
                                    }`}
                                  >
                                    {card.isOn ? 'Mở' : 'Đóng'}
                                  </button>
                                ) : (
                                  <div className="flex items-center justify-center gap-1 rounded-full bg-black/10 py-1.5 text-[11px] font-bold text-[#5c3e23]">
                                    <Lock className="h-3 w-3" /> Mở ở Cấp {card.minLv}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* TAB 3: QUÂN SỰ (Xếp đội hình phòng thủ & tiến quân) */}
                    {mainHallTab === 'military' && (
                      <div className="flex flex-col h-full gap-2.5">
                        <div className="flex items-center justify-between shrink-0">
                          <h4 className="text-xs font-black uppercase tracking-wider text-[#8c2d19]">
                            Điều Động & Phòng Thủ Căn Cứ ({defenseFormationIds.length} đội thủ)
                          </h4>
                          <button
                            onClick={() => {
                              onClearSelection();
                              onOpenArmyModal();
                            }}
                            className="flex items-center gap-1.5 rounded-lg bg-[#8c2d19] px-3 py-1.5 text-[11px] font-bold text-[#fff3db] hover:bg-[#6e1e0d] cursor-pointer shadow"
                          >
                            <Swords className="h-3.5 w-3.5" />
                            Mở Bố Trận Sa Bàn
                          </button>
                        </div>

                        {formations.length === 0 ? (
                          <div className="flex-1 flex items-center justify-center rounded-lg border border-[#8c6b44]/30 bg-black/[0.04] p-4 text-center text-xs text-[#5c3e23]">
                            Chưa có đội hình nào. Hãy mở Bố Trận Sa Bàn để lập đội hình mới!
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1 min-h-0 overflow-y-auto pr-1 content-start">
                            {formations.map((f) => {
                              const isDefending = defenseFormationIds.includes(f.id);
                              const isMarching = f.status === 'marching' || f.status === 'retreating';
                              return (
                                <div
                                  key={f.id}
                                  className={`rounded-lg border p-3 shadow-sm flex flex-col justify-between ${
                                    isDefending
                                      ? 'border-emerald-700/50 bg-emerald-900/10'
                                      : 'border-[#8c6b44]/35 bg-black/[0.04]'
                                  }`}
                                >
                                  <div>
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-black text-[#261304] truncate">
                                        {f.name}
                                      </span>
                                      <span className="rounded bg-[#8c5828]/15 px-1.5 py-0.5 text-[10px] font-bold text-[#5c3e23]">
                                        {f.totalTroops} quân
                                      </span>
                                    </div>
                                    <div className="mt-1 text-[11px] text-[#5c3e23]">
                                      Trạng thái:{' '}
                                      <strong className={isDefending ? 'text-emerald-800' : ''}>
                                        {isMarching
                                          ? 'Đang hành quân'
                                          : isDefending
                                          ? 'Phòng thủ căn cứ'
                                          : 'Sẵn sàng'}
                                      </strong>
                                    </div>
                                  </div>

                                  <div className="mt-2.5 flex gap-1.5">
                                    <button
                                      disabled={isMarching}
                                      onClick={() => onToggleDefenseFormation(f.id)}
                                      className={`flex-1 flex items-center justify-center gap-1 rounded py-1.5 text-[11px] font-bold border cursor-pointer disabled:opacity-45 ${
                                        isDefending
                                          ? 'bg-emerald-700 text-white border-emerald-800'
                                          : 'bg-[#f7eed8]/75 text-[#261304] border-[#8c6b44]/40 hover:bg-amber-100'
                                      }`}
                                    >
                                      <Shield className="h-3 w-3" />
                                      {isDefending ? 'Đang thủ' : 'Phòng thủ'}
                                    </button>
                                    <button
                                      disabled={f.totalTroops <= 0 || isMarching}
                                      onClick={() => onDispatchMarch(f.id)}
                                      className="flex-1 flex items-center justify-center gap-1 rounded bg-[#8c2d19] py-1.5 text-[11px] font-bold text-[#fff3db] hover:bg-[#6e1e0d] disabled:opacity-45 cursor-pointer"
                                    >
                                      <Swords className="h-3 w-3" />
                                      Tiến quân
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    {/* TAB 4: DANH TƯỚNG (6×3 lấp đầy khung chuẩn) */}
                    {mainHallTab === 'generals' && (() => {
                      const filteredGens = generals.filter((g) =>
                        g.name.toLowerCase().includes(generalSearch.trim().toLowerCase())
                      );
                      return (
                        <div className="flex flex-col h-full gap-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
                            <h4 className="text-xs font-black uppercase tracking-wider text-[#8c2d19]">
                              18 Tướng Hội Thề Lũng Nhai ({filteredGens.length}/{generals.length})
                            </h4>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="Tìm tên tướng..."
                                value={generalSearch}
                                onChange={(e) => setGeneralSearch(e.target.value)}
                                className="w-36 rounded-lg border border-[#8c6b44]/45 bg-[#f7eed8]/80 px-2.5 py-1 text-[11px] font-bold text-[#261304]"
                              />
                              <button
                                onClick={onOpenGeneralsModal}
                                className="rounded-lg bg-[#8c2d19] px-3 py-1.5 text-[11px] font-bold text-[#fff3db] hover:bg-[#6e1e0d] cursor-pointer shadow"
                              >
                                Thẻ Đồng 3D
                              </button>
                            </div>
                          </div>
                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5 flex-1 min-h-0 overflow-y-auto pr-1 pt-1.5 justify-items-center content-start">
                            {filteredGens.map((g) => {
                              const supervised = layout.buildings.find((b) => b.supervisorGeneralId === g.id);
                              return (
                                <GeneralCardTile
                                  key={g.id}
                                  general={g}
                                  size="sm"
                                  badgeText={supervised ? BASE_BUILDING_CATALOG[supervised.type].shortName : 'Rảnh'}
                                  badgeTone={supervised ? 'emerald' : 'neutral'}
                                  subLabel={`TL:${g.stats.command} · VN:${g.stats.martial}`}
                                  onClick={onOpenGeneralsModal}
                                />
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Zone 3: Chân trang cố định */}
                  <div className="relative z-10 shrink-0 pt-2.5 border-t border-[#8c6b44]/35">
                    {!isScout ? (
                      <div className="flex gap-2.5">
                        <button
                          disabled={isMax || isBusy || !allReqsMet}
                          onClick={() => onUpgradeBuilding(selectedBuilding.id)}
                          className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#8c2d19] px-4 py-2 text-xs font-bold text-[#fff3db] hover:bg-[#6e1e0d] disabled:opacity-45 cursor-pointer shadow"
                        >
                          <ArrowUpCircle className="h-4 w-4" />
                          {isMax
                            ? 'Đã đạt cấp tối đa'
                            : isBusy
                            ? `Đang nâng cấp (còn ${selectedBuilding.buildDaysRemaining} ngày)`
                            : !allReqsMet
                            ? 'Chưa đủ điều kiện nâng cấp'
                            : lv === 0
                            ? `Lập Đại Bản Doanh (Nâng Cấp 1 — ${upgradeCost.gold}V / ${upgradeCost.wood}G)`
                            : `Nâng cấp lên Cấp ${lv + 1} (${upgradeCost.gold}V / ${upgradeCost.wood}G)`}
                        </button>
                        <button
                          onClick={onStartMoveBuilding}
                          className="flex items-center justify-center gap-1 rounded-xl border border-[#8c6b44]/50 bg-[#8c6b44]/15 px-4 py-2 text-xs font-bold text-[#261304] hover:bg-[#8c6b44]/25 cursor-pointer"
                        >
                          <Move className="h-4 w-4" />
                          Di dời
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-[#8c6b44]/30 bg-black/[0.04] px-3 py-2 text-center text-xs font-semibold text-[#5c3e23]">
                        Đang trinh sát thành trì địch — Chỉ xem thông tin
                      </div>
                    )}
                  </div>
                </div>

                {/* 4 thẻ tab giấy gió gắn bên phải cuộn thư: Thông tin, Chỉ lệnh, Quân sự, Danh tướng */}
                <div className="absolute left-full top-10 -ml-2 z-10 flex flex-col gap-2">
                  <button
                    onClick={() => setMainHallTab('info')}
                    className={`relative flex flex-col items-center gap-1 rounded-r-xl border border-l-0 px-2.5 py-3 text-[11px] font-black shadow-md cursor-pointer transition-all overflow-hidden ${
                      mainHallTab === 'info'
                        ? 'border-[#8c6b44] text-[#8c2d19] translate-x-0.5'
                        : 'border-[#8c6b44]/50 text-[#5c3e23] opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundImage: "url('/parchment_clean.png')", backgroundSize: 'cover' }}
                  >
                    <FileText className="h-4 w-4 relative z-10" />
                    <span className="relative z-10 whitespace-nowrap">Thông tin</span>
                  </button>
                  <button
                    onClick={() => setMainHallTab('commands')}
                    className={`relative flex flex-col items-center gap-1 rounded-r-xl border border-l-0 px-2.5 py-3 text-[11px] font-black shadow-md cursor-pointer transition-all overflow-hidden ${
                      mainHallTab === 'commands'
                        ? 'border-[#8c6b44] text-[#8c2d19] translate-x-0.5'
                        : 'border-[#8c6b44]/50 text-[#5c3e23] opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundImage: "url('/parchment_clean.png')", backgroundSize: 'cover' }}
                  >
                    <ScrollText className="h-4 w-4 relative z-10" />
                    <span className="relative z-10 whitespace-nowrap">Chỉ lệnh</span>
                  </button>
                  <button
                    onClick={() => setMainHallTab('military')}
                    className={`relative flex flex-col items-center gap-1 rounded-r-xl border border-l-0 px-2.5 py-3 text-[11px] font-black shadow-md cursor-pointer transition-all overflow-hidden ${
                      mainHallTab === 'military'
                        ? 'border-[#8c6b44] text-[#8c2d19] translate-x-0.5'
                        : 'border-[#8c6b44]/50 text-[#5c3e23] opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundImage: "url('/parchment_clean.png')", backgroundSize: 'cover' }}
                  >
                    <Swords className="h-4 w-4 relative z-10" />
                    <span className="relative z-10 whitespace-nowrap">Quân sự</span>
                  </button>
                  <button
                    onClick={() => setMainHallTab('generals')}
                    className={`relative flex flex-col items-center gap-1 rounded-r-xl border border-l-0 px-2.5 py-3 text-[11px] font-black shadow-md cursor-pointer transition-all overflow-hidden ${
                      mainHallTab === 'generals'
                        ? 'border-[#8c6b44] text-[#8c2d19] translate-x-0.5'
                        : 'border-[#8c6b44]/50 text-[#5c3e23] opacity-80 hover:opacity-100'
                    }`}
                    style={{ backgroundImage: "url('/parchment_clean.png')", backgroundSize: 'cover' }}
                  >
                    <Shield className="h-4 w-4 relative z-10" />
                    <span className="relative z-10 whitespace-nowrap">Danh tướng</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>,
          document.body
        )}

      {/* Cửa sổ chức năng các công trình khác (cố định kích thước chuẩn thống nhất) */}
      {selectedBuilding && !isMovingBuilding && selectedBuilding.type !== 'main_hall' &&
        createPortal(
          <div
            onClick={onClearSelection}
            className="pointer-events-auto fixed inset-0 z-[2520] flex items-center justify-center bg-black/50 p-4 pt-[76px] font-serif"
          >
            <div
              data-building-modal="true"
              data-building-type={selectedBuilding.type}
              onClick={(e) => e.stopPropagation()}
              className={`relative ${BUILDING_MODAL_FRAME_CLASS} flex flex-col min-h-0 px-8 py-6 text-[#261304] filter drop-shadow-[0_18px_30px_rgba(0,0,0,0.7)] drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]`}
            >
            <img
              src="/parchment_torn_horizontal.png"
              alt="Giấy gió công trình"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            {(() => {
              const spec = BASE_BUILDING_CATALOG[selectedBuilding.type];
              const upgradeCost = getUpgradeCost(selectedBuilding.type, selectedBuilding.level);
              const isMax = selectedBuilding.level >= spec.maxLevel;
              const isBusy =
                selectedBuilding.status === 'building' || selectedBuilding.status === 'upgrading';
              const lv = selectedBuilding.level;
              const hpPct = Math.min(
                100,
                Math.round((selectedBuilding.hp / Math.max(1, selectedBuilding.maxHp)) * 100)
              );
              const isDamaged = selectedBuilding.hp < selectedBuilding.maxHp;
              const supervisor = generals.find((g) => g.id === selectedBuilding.supervisorGeneralId);
              const supportsSupervisor =
                selectedBuilding.type !== 'wall' &&
                selectedBuilding.type !== 'gate' &&
                selectedBuilding.type !== 'spike_trap' &&
                selectedBuilding.type !== 'road';

              return (
                <>
                  {/* Zone 1: Header cố định */}
                  <div className="relative z-10 flex items-center justify-between border-b border-[#8c6b44]/35 pb-2.5 shrink-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="text-lg font-black text-[#4a260a] tracking-wide truncate">
                        {spec.name}
                      </h3>
                      <span className="shrink-0 rounded-full bg-[#8c6b44]/15 border border-[#8c6b44]/30 px-2.5 py-0.5 text-xs font-bold text-[#6e380e]">
                        Cấp {lv}/{spec.maxLevel}
                      </span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                          isDamaged
                            ? 'bg-[#8c2d19]/15 border-[#8c2d19]/40 text-[#8c2d19]'
                            : 'bg-emerald-700/10 border-emerald-700/30 text-emerald-900'
                        }`}
                      >
                        HP {selectedBuilding.hp}/{selectedBuilding.maxHp}
                      </span>
                      {isBusy && (
                        <span className="shrink-0 text-xs font-semibold text-[#8c2d19]">
                          (Còn {selectedBuilding.buildDaysRemaining} ngày)
                        </span>
                      )}
                    </div>
                    <button
                      onClick={onClearSelection}
                      className="rounded-lg p-1 text-[#6e4927] hover:text-[#261304] hover:bg-[#8c6b44]/15 cursor-pointer shrink-0"
                      title="Đóng"
                    >
                      <X className="h-5 w-5" />
                    </button>
                  </div>

                  {/* Zone 2: Thân nội dung linh hoạt */}
                  <div className="relative z-10 flex-1 min-h-0 overflow-y-auto no-scrollbar py-3 pr-1">
                    {isScout ? (
                      <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 h-full">
                        <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                          <span className="rounded-full bg-[#8c2d19]/15 border border-[#8c2d19]/30 px-2.5 py-0.5 text-[10px] font-black text-[#8c2d19]">
                            Công trình địch · Cấp {lv}
                          </span>
                          <img
                            src={getBuildingIconPath(selectedBuilding.type)}
                            alt={spec.name}
                            className="w-20 h-20 object-contain my-2 drop-shadow"
                          />
                          <div className="text-[11px] font-bold text-[#5c3e23]">
                            Kích thước: {spec.spanCols}×{spec.spanRows} ô
                          </div>
                        </div>

                        <div className="flex flex-col justify-between gap-2.5">
                          <div className="rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/75 p-3 text-xs space-y-2">
                            <div className="font-black text-[#4a260a]">Mô tả trinh sát</div>
                            <p className="text-[#5c3e23] leading-relaxed">{spec.description}</p>
                            <div className="rounded-lg border border-[#8c6b44]/25 bg-black/[0.04] px-2.5 py-1.5 font-semibold text-[#3a220f]">
                              Công năng: <strong>{spec.effectLabel(lv)}</strong>
                            </div>
                          </div>

                          <div className="rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/75 p-3 text-xs space-y-1.5">
                            <div className="flex items-center justify-between font-bold text-[#4a260a]">
                              <span>Độ bền kết cấu</span>
                              <span>
                                {selectedBuilding.hp}/{selectedBuilding.maxHp} ({hpPct}%)
                              </span>
                            </div>
                            <div className="h-2.5 w-full rounded-full bg-stone-300 overflow-hidden border border-[#8c6b44]/35">
                              <div
                                className="h-full bg-gradient-to-r from-[#8c2d19] to-amber-600 transition-all"
                                style={{ width: `${hpPct}%` }}
                              />
                            </div>
                            <p className="text-[11px] text-[#6e4927]">
                              Đây là công trình thuộc thành trì địch. Dùng đội quân bao vây hoặc công thành để phá hủy.
                            </p>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="h-full">
                        {selectedBuilding.type === 'barracks' && (
                          <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 h-full">
                            <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                              <div className="flex flex-col items-center gap-1">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e4927]">
                                  Tướng Giám Sát
                                </span>
                                {supervisor ? (
                                  <GeneralCardTile
                                    general={supervisor}
                                    size="xs"
                                    onClick={() => setGeneralPickerMode('supervisor')}
                                  />
                                ) : (
                                  <EmptyGeneralCardSlot
                                    size="xs"
                                    label="Cắt cử Tướng"
                                    onClick={() => setGeneralPickerMode('supervisor')}
                                  />
                                )}
                              </div>
                              <div className="space-y-1 w-full">
                                <span className="inline-block rounded bg-[#8c2d19]/15 px-2.5 py-0.5 text-[10px] font-black text-[#8c2d19]">
                                  Trại Luyện Binh Lv.{lv}
                                </span>
                                <div className="text-[10px] font-semibold text-[#5c3e23] leading-snug">
                                  {spec.effectLabel(lv)}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-col justify-between gap-2.5">
                              <div className="rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/80 p-3 space-y-2.5">
                                <div className="text-xs font-black text-[#261304]">
                                  Biên Chế Hiện Có Trong Căn Cứ
                                </div>
                                <div className="grid grid-cols-2 gap-2.5 text-center">
                                  <div className="rounded-lg border border-[#8c6b44]/25 bg-black/[0.04] p-2">
                                    <div className="text-[11px] font-bold text-[#5c3e23]">Binh Sĩ</div>
                                    <div className="text-base font-black text-[#261304]">
                                      {regularTroopsCount.toLocaleString()}
                                    </div>
                                  </div>
                                  <div className="rounded-lg border border-amber-700/30 bg-amber-700/10 p-2">
                                    <div className="text-[11px] font-bold text-[#6e380e]">Tinh Nhuệ</div>
                                    <div className="text-base font-black text-[#8c2d19]">
                                      {eliteTroopsCount.toLocaleString()}
                                    </div>
                                  </div>
                                </div>
                                <button
                                  onClick={() => onOpenBuildingAction('training')}
                                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#8c2d19] px-3 py-2 text-xs font-bold text-[#fff3db] hover:bg-[#6e1e0d] cursor-pointer shadow"
                                >
                                  <Swords className="h-4 w-4" />
                                  Mở Thao Trường Luyện Binh
                                </button>
                              </div>

                              <div className="rounded-xl border border-[#8c6b44]/35 bg-black/[0.04] p-3 text-xs">
                                <div className="font-black text-[#4a260a] mb-1.5">
                                  Tinh Tuyển Quân Tinh Nhuệ
                                </div>
                                {selectedBuilding.level >= 3 ? (() => {
                                  const goldEach = selectedBuilding.supervisorGeneralId ? 12 : 15;
                                  return (
                                    <div className="flex items-center gap-2">
                                      <button
                                        disabled={regularTroopsCount < 5}
                                        onClick={() => onPromoteElite(5)}
                                        className="flex-1 rounded-lg bg-amber-800 px-2.5 py-2 text-[11px] font-bold text-amber-50 hover:bg-amber-900 disabled:opacity-40 cursor-pointer"
                                      >
                                        Tinh tuyển +5 Tinh Nhuệ ({5 * goldEach}V · 5 khí giới)
                                      </button>
                                      <button
                                        disabled={regularTroopsCount < 10}
                                        onClick={() => onPromoteElite(10)}
                                        className="flex-1 rounded-lg bg-[#8c2d19] px-2.5 py-2 text-[11px] font-bold text-[#fff3db] hover:bg-[#6e1e0d] disabled:opacity-40 cursor-pointer"
                                      >
                                        +10 Tinh Nhuệ ({10 * goldEach}V · 10 khí giới)
                                      </button>
                                    </div>
                                  );
                                })() : (
                                  <p className="text-[11px] text-[#6e4927]">
                                    Nâng Trại Luyện Binh lên Cấp 3 để mở khóa tinh tuyển quân Tinh Nhuệ.
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {selectedBuilding.type === 'forge' && (() => {
                          const forgeSpec = getForgeOrderSpec(lv, Boolean(selectedBuilding.supervisorGeneralId));
                          const activeOrder = selectedBuilding.activeForgeOrder;
                          return (
                            <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 h-full">
                              {/* Cột trái: Thẻ Bài Tướng Giám Sát + Lò Rèn */}
                              <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e4927]">
                                    Tướng Giám Sát
                                  </span>
                                  {supervisor ? (
                                    <GeneralCardTile
                                      general={supervisor}
                                      size="xs"
                                      onClick={() => setGeneralPickerMode('supervisor')}
                                    />
                                  ) : (
                                    <EmptyGeneralCardSlot
                                      size="xs"
                                      label="Cắt cử Tướng"
                                      onClick={() => setGeneralPickerMode('supervisor')}
                                    />
                                  )}
                                </div>
                                <div className="space-y-1 w-full">
                                  <span className="inline-block rounded bg-amber-700/15 px-2.5 py-0.5 text-[10px] font-black text-amber-900">
                                    Thời gian đúc: {forgeSpec.totalDays} ngày{supervisor ? ' (-1 ngày)' : ''}
                                  </span>
                                  <div className="text-[10px] font-semibold text-[#5c3e23]">
                                    {spec.effectLabel(lv)}
                                  </div>
                                </div>
                              </div>
                              {/* Cột phải: Trạng thái đơn hàng hoặc các hàng Sản xuất */}
                              {activeOrder ? (
                                <div className="rounded-xl border border-amber-700/40 bg-[#f7eed8]/85 p-4 flex flex-col justify-between gap-3 h-full">
                                  <div className="space-y-2.5">
                                    <div className="text-sm font-black text-[#8c2d19]">
                                      Đang đúc +{activeOrder.quantity}{' '}
                                      {activeOrder.weaponType === 'sword'
                                        ? 'Kiếm'
                                        : activeOrder.weaponType === 'bow'
                                        ? 'Cung'
                                        : 'Giáo'}
                                    </div>
                                    <div className="text-xs font-semibold text-[#5c3e23]">
                                      Tiến độ: Còn <strong>{activeOrder.daysRemaining}</strong> / {activeOrder.totalDays} ngày
                                    </div>
                                    <div className="h-3 w-full rounded-full bg-stone-300 overflow-hidden border border-[#8c6b44]/35">
                                      <div
                                        className="h-full bg-gradient-to-r from-amber-600 to-orange-500 transition-all"
                                        style={{
                                          width: `${Math.min(
                                            100,
                                            Math.round(
                                              ((activeOrder.totalDays - activeOrder.daysRemaining) /
                                                Math.max(1, activeOrder.totalDays)) *
                                                100
                                            )
                                          )}%`,
                                        }}
                                      />
                                    </div>
                                    <p className="text-[11px] text-[#6e4927]">
                                      Thợ rèn đang giữ lửa lò thâu đêm để hoàn thành lô binh khí.
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onCancelForgeOrder(selectedBuilding.id)}
                                    className="w-full rounded-lg border border-[#8c2d19]/50 bg-[#8c2d19]/10 py-2 text-xs font-bold text-[#8c2d19] hover:bg-[#8c2d19]/20 cursor-pointer"
                                  >
                                    Hủy Lệnh (Hoàn {activeOrder.oreCost} Quặng · {activeOrder.goldCost} Vàng)
                                  </button>
                                </div>
                              ) : (
                                <div className="flex flex-col justify-between gap-2 h-full">
                                  {[
                                    { type: 'sword' as const, icon: '⚔️', name: `Đúc +${forgeSpec.batch} Kiếm`, minLv: 1 },
                                    { type: 'bow' as const, icon: '🏹', name: `Đúc +${forgeSpec.batch} Cung`, minLv: 2 },
                                    { type: 'spear' as const, icon: '🔱', name: `Đúc +${forgeSpec.batch} Giáo`, minLv: 2 },
                                  ].map((row) => {
                                    const locked = lv < row.minLv;
                                    return (
                                      <div
                                        key={row.type}
                                        className="flex flex-1 items-center justify-between gap-2 rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/80 px-3.5 py-2.5"
                                      >
                                        <div className="flex items-center gap-3 min-w-0">
                                          <span className="text-2xl leading-none">{row.icon}</span>
                                          <div className="min-w-0">
                                            <div className="text-xs font-black text-[#261304] truncate">{row.name}</div>
                                            <div className="text-[11px] font-semibold text-[#5c3e23]">
                                              {forgeSpec.smithsNeeded} Thợ rèn · {forgeSpec.oreCost} Quặng · {forgeSpec.goldCost} Vàng · {forgeSpec.totalDays} ngày
                                            </div>
                                          </div>
                                        </div>
                                        <button
                                          disabled={locked}
                                          onClick={() => onCraftForgeWeapon(selectedBuilding.id, row.type)}
                                          className="shrink-0 rounded-lg bg-[#d97706] px-3.5 py-2 text-xs font-black text-white hover:bg-[#b45309] disabled:opacity-40 cursor-pointer shadow"
                                        >
                                          {locked ? `Lv.${row.minLv}` : 'Khởi Công'}
                                        </button>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {selectedBuilding.type === 'farm' && (() => {
                          const maxWorkers = getFarmMaxWorkers(lv);
                          const assignedWorkers = selectedBuilding.assignedWorkers ?? 0;
                          const progressDays = selectedBuilding.farmProgressDays ?? 0;
                          const supMult = supervisor
                            ? 1 + (supervisor.stats.intellect ?? 60) / 300
                            : 1;
                          const pct = Math.min(100, Math.round((progressDays / 150) * 100));
                          const isPausedFarm = Boolean(selectedBuilding.farmPaused);
                          return (
                            <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 h-full">
                              <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e4927]">
                                    Tướng Giám Sát
                                  </span>
                                  {supervisor ? (
                                    <GeneralCardTile
                                      general={supervisor}
                                      size="xs"
                                      onClick={() => setGeneralPickerMode('supervisor')}
                                    />
                                  ) : (
                                    <EmptyGeneralCardSlot
                                      size="xs"
                                      label="Cắt cử Tướng"
                                      onClick={() => setGeneralPickerMode('supervisor')}
                                    />
                                  )}
                                </div>
                                <div className="space-y-1 w-full">
                                  <span className="inline-block rounded bg-emerald-700/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-900">
                                    Đồn Điền Lv.{lv}
                                  </span>
                                  <div className="text-[10px] font-semibold text-[#5c3e23] leading-snug">
                                    {spec.effectLabel(lv)}
                                  </div>
                                </div>
                              </div>
                              <div className="flex flex-col justify-between gap-2.5">
                                <div className="rounded-xl border border-emerald-700/35 bg-[#f7eed8]/80 p-3.5 text-xs space-y-2.5 flex-1">
                                  <div className="font-black text-emerald-950 flex items-center justify-between">
                                    <span>Nông đinh canh tác</span>
                                    <span className="text-[#8c2d19]">
                                      {assignedWorkers} / {maxWorkers} người
                                    </span>
                                  </div>
                                  <div className="text-[11px] font-semibold text-[#5c3e23]">
                                    Đại vụ thu hoạch: <strong>15/5 (Vụ Chiêm)</strong> &amp; <strong>15/10 (Vụ Mùa)</strong>
                                    {supervisor ? ` · Giám sát +${Math.round((supMult - 1) * 100)}%` : ''} (Thuế 10%)
                                  </div>
                                  <div>
                                    <div className="flex items-center justify-between text-[11px] font-bold text-[#5c3e23] mb-1">
                                      <span>{isPausedFarm ? 'Đang tạm nghỉ' : 'Ngày cấy vụ này'}</span>
                                      <span>{progressDays} ngày</span>
                                    </div>
                                    <div className="h-2.5 w-full rounded-full bg-stone-300 overflow-hidden border border-emerald-800/30">
                                      <div
                                        className="h-full bg-gradient-to-r from-emerald-600 to-lime-500 transition-all"
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                  </div>
                                  {typeof selectedBuilding.lastHarvestYield === 'number' && (
                                    <div className="text-[11px] font-semibold text-emerald-900">
                                      Vụ gần nhất thu: +{selectedBuilding.lastHarvestYield.toLocaleString()} Lương
                                    </div>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() => onToggleFarmActive(selectedBuilding.id)}
                                  className={`flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-black text-white cursor-pointer shadow ${
                                    isPausedFarm
                                      ? 'bg-emerald-700 hover:bg-emerald-800'
                                      : 'bg-[#8c5828] hover:bg-[#6e421a]'
                                  }`}
                                >
                                  <Wheat className="h-4 w-4" />
                                  {isPausedFarm ? 'Tiếp Tục Canh Tác' : 'Tạm Dừng Canh Tác'}
                                </button>
                              </div>
                            </div>
                          );
                        })()}

                        {selectedBuilding.type === 'house' && (() => {
                          const houseCapTable = [40, 85, 140];
                          const thisHouseCap = houseCapTable[Math.min(2, Math.max(0, lv - 1))];
                          const effectiveCap = supervisor ? Math.round(thisHouseCap * 1.2) : thisHouseCap;
                          const activeHouseLevels = layout.buildings
                            .filter((b) => b.type === 'house' && b.status === 'active')
                            .reduce((sum, b) => sum + b.level, 0);
                          return (
                            <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 h-full">
                              <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e4927]">
                                    Tướng Giám Sát
                                  </span>
                                  {supervisor ? (
                                    <GeneralCardTile
                                      general={supervisor}
                                      size="xs"
                                      onClick={() => setGeneralPickerMode('supervisor')}
                                    />
                                  ) : (
                                    <EmptyGeneralCardSlot
                                      size="xs"
                                      label="Cắt cử Tướng"
                                      onClick={() => setGeneralPickerMode('supervisor')}
                                    />
                                  )}
                                </div>
                                <div className="space-y-1 w-full">
                                  <span className="inline-block rounded bg-[#8c6b44]/20 px-2.5 py-0.5 text-[10px] font-black text-[#4a260a]">
                                    Nhà Dân Lv.{lv}
                                  </span>
                                  <div className="text-[11px] font-black text-emerald-900">
                                    +{effectiveCap} chỗ ở
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-col justify-between gap-2.5">
                                <div className="rounded-xl border border-[#8c6b44]/40 bg-[#f7eed8]/80 p-3.5 space-y-2.5 text-xs flex-1">
                                  <div className="flex items-center justify-between font-black text-[#261304]">
                                    <span>Tổng Dân Số Căn Cứ</span>
                                    <span className="text-[#8c2d19]">
                                      {populationSummary.current.toLocaleString()} / {populationSummary.cap.toLocaleString()} người
                                    </span>
                                  </div>
                                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                                    <div className="rounded-lg bg-black/[0.05] p-2">
                                      <div className="text-[#5c3e23]">Nghĩa binh</div>
                                      <div className="text-sm font-black text-[#8c2d19]">{populationSummary.combat}</div>
                                    </div>
                                    <div className="rounded-lg bg-black/[0.05] p-2">
                                      <div className="text-[#5c3e23]">Tráng đinh</div>
                                      <div className="text-sm font-black text-emerald-900">{populationSummary.laborers}</div>
                                    </div>
                                    <div className="rounded-lg bg-black/[0.05] p-2">
                                      <div className="text-[#5c3e23]">Lão ấu</div>
                                      <div className="text-sm font-black text-[#5c3e23]">{populationSummary.unfit}</div>
                                    </div>
                                  </div>
                                  <div className="text-[11px] text-[#3a220f] space-y-1">
                                    <div>
                                      • Nhà Dân này đóng góp: <strong>+{effectiveCap} chỗ</strong>
                                      {supervisor ? ' (+20% nhờ Tướng Giám Sát)' : ''}
                                    </div>
                                    <div>
                                      • Tăng trưởng tự nhiên: <strong>+{activeHouseLevels * 2} tráng đinh / 5 ngày</strong> (khi Lương &gt; 500 &amp; Sĩ khí &ge; 60%)
                                    </div>
                                  </div>
                                </div>

                                <div className="flex gap-2">
                                  {pendingRefugeesCount > 0 && (
                                    <button
                                      type="button"
                                      onClick={onOpenRefugeeModal}
                                      className="flex-1 rounded-lg bg-[#8c2d19] px-3 py-2.5 text-xs font-bold text-[#fff3db] hover:bg-[#6e1e0d] cursor-pointer shadow"
                                    >
                                      Đón Lưu Dân ({pendingRefugeesCount})
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={onDispatchRefugeeRecruit}
                                    className="flex-1 rounded-lg bg-emerald-700 px-3 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer shadow"
                                  >
                                    Chiêu Tập Lưu Dân (-20 Lương)
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {(selectedBuilding.type === 'food_storage' || selectedBuilding.type === 'armory') && (() => {
                          const caps = getBaseStorageCaps(layout);
                          const capFood = caps.foodCap;
                          const capMat = caps.materialCap;
                          const drawers =
                            selectedBuilding.type === 'food_storage'
                              ? [
                                  { icon: '🌾', name: 'Lương Thực', val: Math.floor(resourcesSummary.food), max: capFood },
                                  { icon: '🌿', name: 'Thảo Dược', val: foragedInventory.filter((i) => i.itemId === 'thao_duoc').length, max: 50 },
                                  { icon: '🍯', name: 'Mật Ong Rừng', val: foragedInventory.filter((i) => i.itemId === 'mat_ong_rung').length, max: 50 },
                                  { icon: '🦌', name: 'Nhung Hươu', val: foragedInventory.filter((i) => i.itemId === 'nhung_huou').length, max: 20 },
                                  { icon: '🌱', name: 'Nhân Sâm', val: foragedInventory.filter((i) => i.itemId === 'nhan_sam').length, max: 20 },
                                  { icon: '🪙', name: 'Ngân Khố', val: Math.floor(resourcesSummary.gold), max: capFood },
                                ]
                              : [
                                  { icon: '🪵', name: 'Gỗ Rừng', val: Math.floor(resourcesSummary.wood), max: capMat },
                                  { icon: '⛏️', name: 'Quặng Thô', val: Math.floor(resourcesSummary.ironOre), max: capMat },
                                  { icon: '⚔️', name: 'Kiếm', val: Math.floor(resourcesSummary.swords), max: capMat },
                                  { icon: '🔱', name: 'Giáo', val: Math.floor(resourcesSummary.spears), max: capMat },
                                  { icon: '🏹', name: 'Cung', val: Math.floor(resourcesSummary.bows), max: capMat },
                                  { icon: '🛡️', name: 'Giáp Trụ', val: Math.floor(resourcesSummary.clothes), max: capMat },
                                ];

                          return (
                            <div className="flex flex-col gap-2.5 h-full">
                              <div className="flex items-center gap-2 border-b border-[#8c6b44]/25 pb-2 shrink-0">
                                <button
                                  onClick={() => setStorageTab('rack')}
                                  className={`flex-1 rounded-lg py-1.5 text-xs font-black cursor-pointer ${
                                    storageTab === 'rack'
                                      ? 'bg-[#8c5828] text-[#fff3db] shadow'
                                      : 'bg-[#f7eed8]/65 text-[#5c3e23]'
                                  }`}
                                >
                                  Ngăn Kho Dự Trữ (Cấp {lv})
                                </button>
                                <button
                                  onClick={() => setStorageTab('treasures')}
                                  className={`flex-1 rounded-lg py-1.5 text-xs font-black cursor-pointer ${
                                    storageTab === 'treasures'
                                      ? 'bg-[#8c2d19] text-[#fff3db] shadow'
                                      : 'bg-[#f7eed8]/65 text-[#5c3e23]'
                                  }`}
                                >
                                  Sưu Tầm Bảo Vật ({foragedInventory.length})
                                </button>
                                <span className="hidden sm:inline-block rounded-lg border border-[#8c6b44]/30 bg-[#f7eed8]/75 px-2.5 py-1.5 text-[11px] font-bold text-[#6e380e] shrink-0">
                                  {spec.effectLabel(lv)}
                                </span>
                              </div>

                              {storageTab === 'rack' ? (
                                <div className="rounded-xl border-2 border-[#6e421a]/60 bg-[#e7d4b3]/80 p-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1 content-start">
                                  {drawers.map((d) => {
                                    const pct = Math.min(100, Math.round((d.val / Math.max(1, d.max)) * 100));
                                    return (
                                      <div
                                        key={d.name}
                                        className="rounded-lg border border-[#8c6b44]/40 bg-[#f7eed8] px-3 py-2.5 flex items-center gap-3 shadow-sm"
                                      >
                                        <div className="w-10 h-10 rounded-lg border border-[#8c6b44]/35 bg-[#f7eed8]/80 flex items-center justify-center text-xl shrink-0">
                                          {d.icon}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                          <div className="flex items-center justify-between text-xs font-black text-[#261304]">
                                            <span className="truncate">{d.name}</span>
                                            <span className="text-[#8c2d19]">
                                              {d.val.toLocaleString()}/{d.max.toLocaleString()}
                                            </span>
                                          </div>
                                          <div className="mt-1.5 h-2 w-full rounded-full bg-stone-300/90 overflow-hidden border border-[#8c6b44]/30">
                                            <div
                                              className="h-full bg-gradient-to-r from-amber-500 to-orange-500 transition-all"
                                              style={{ width: `${pct}%` }}
                                            />
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="rounded-xl border border-[#8c6b44]/40 bg-[#f7eed8]/80 p-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 flex-1 content-start">
                                  {FORAGED_ITEM_CATALOG.map((specItem) => {
                                    const owned = foragedInventory.filter((it) => it.itemId === specItem.id).length;
                                    const icon =
                                      specItem.id === 'thao_duoc'
                                        ? '🌿'
                                        : specItem.id === 'mat_ong_rung'
                                        ? '🍯'
                                        : specItem.id === 'da_thu'
                                        ? '🦊'
                                        : specItem.id === 'nhung_huou'
                                        ? '🦌'
                                        : specItem.id === 'nhan_sam'
                                        ? '🌱'
                                        : specItem.id === 'ngoc_bich'
                                        ? '💎'
                                        : '🪵';
                                    return (
                                      <div
                                        key={specItem.id}
                                        className={`relative rounded-xl border p-2.5 text-center flex flex-col items-center justify-between ${
                                          owned > 0
                                            ? 'border-amber-600/60 bg-[#f7eed8]/90 shadow-sm'
                                            : 'border-[#8c6b44]/25 bg-stone-200/50 opacity-60'
                                        }`}
                                      >
                                        {specItem.rare && (
                                          <span className="self-end rounded bg-[#8c2d19] px-1.5 py-0.5 text-[8px] font-black text-[#fff3db]">
                                            Đặc thù
                                          </span>
                                        )}
                                        <div className="text-2xl my-1">{icon}</div>
                                        <div className="text-[11px] font-black text-[#261304] leading-tight">
                                          {specItem.name}
                                        </div>
                                        <div className="mt-1.5 w-full rounded bg-[#8c6b44]/15 py-0.5 text-[10px] font-black text-[#8c2d19]">
                                          {owned > 0 ? `×${owned}` : 'Chưa có'}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {selectedBuilding.type === 'watchtower' && (
                          <div className="flex flex-col gap-2.5 h-full">
                            <div className="flex gap-1.5 border-b border-[#8c6b44]/25 pb-2 shrink-0">
                              <button
                                onClick={() => setWatchtowerTab('scout')}
                                className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black cursor-pointer ${
                                  watchtowerTab === 'scout'
                                    ? 'bg-[#8c2d19] text-[#fff3db] shadow'
                                    : 'bg-[#f7eed8]/65 text-[#5c3e23] hover:bg-amber-100'
                                }`}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Do Thám
                              </button>
                              <button
                                onClick={() => setWatchtowerTab('hunt')}
                                className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black cursor-pointer ${
                                  watchtowerTab === 'hunt'
                                    ? 'bg-emerald-700 text-white shadow'
                                    : 'bg-[#f7eed8]/65 text-[#5c3e23] hover:bg-amber-100'
                                }`}
                              >
                                <Trees className="h-3.5 w-3.5" />
                                Đi Săn & Hái Lượm
                              </button>
                            </div>

                            {watchtowerTab === 'scout' ? (
                              <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 flex-1 min-h-0">
                                <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                                  <div className="flex flex-col items-center gap-1">
                                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e4927]">
                                      Tướng Giám Sát
                                    </span>
                                    {supervisor ? (
                                      <GeneralCardTile
                                        general={supervisor}
                                        size="xs"
                                        onClick={() => setGeneralPickerMode('supervisor')}
                                      />
                                    ) : (
                                      <EmptyGeneralCardSlot
                                        size="xs"
                                        label="Cắt cử Tướng"
                                        onClick={() => setGeneralPickerMode('supervisor')}
                                      />
                                    )}
                                  </div>
                                  <div className="space-y-1 w-full">
                                    <span className="inline-block rounded bg-emerald-700/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-900">
                                      Chòi Canh Lv.{lv}
                                    </span>
                                    <div className="text-[10px] font-semibold text-[#5c3e23] leading-snug">
                                      {spec.effectLabel(lv)}
                                    </div>
                                  </div>
                                </div>

                                <div className="rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/75 p-3 flex flex-col min-h-0">
                                  {activeWatchtowerScouts[selectedBuilding.id] ? (
                                    <div className="flex-1 flex flex-col items-center justify-center text-center">
                                      <p className="text-sm font-black text-[#8c2d19]">
                                        Đang do thám {activeWatchtowerScouts[selectedBuilding.id].targetName}
                                      </p>
                                      <p className="mt-1.5 text-xs font-semibold text-[#5c3e23]">
                                        Còn {activeWatchtowerScouts[selectedBuilding.id].daysRemaining}/
                                        {activeWatchtowerScouts[selectedBuilding.id].totalDays} ngày
                                      </p>
                                    </div>
                                  ) : scoutableDistricts.length === 0 ? (
                                    <div className="flex-1 flex items-center justify-center text-xs text-emerald-800 font-semibold text-center">
                                      Không còn khu vực hợp lệ để do thám ở cấp hiện tại.
                                    </div>
                                  ) : (
                                    <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-1">
                                      {scoutableDistricts.map((d) => (
                                        <div
                                          key={d.id}
                                          className="flex items-center justify-between rounded-lg border border-[#8c6b44]/25 bg-[#f7eed8] px-3 py-2 text-xs"
                                        >
                                          <div className="flex items-center gap-1.5">
                                            <span className="font-bold text-[#261304]">{d.name}</span>
                                            <span className="text-[10px] font-semibold text-[#6e4927]">
                                              ({d.scoutDays} ngày)
                                            </span>
                                          </div>
                                          <button
                                            onClick={() =>
                                              onScoutDistrict(selectedBuilding.id, d.id, d.name, d.scoutDays)
                                            }
                                            className="rounded-lg bg-[#8c2d19] px-3 py-1 text-[11px] font-bold text-[#fff3db] hover:bg-[#6e1e0d] cursor-pointer"
                                          >
                                            Do thám
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ) : (() => {
                              const normalTask = activeNormalHunt[selectedBuilding.id];
                              const rareTask = activeRareHunt[selectedBuilding.id];
                              const lastRare = watchtowerLastRareHuntDay[selectedBuilding.id] ?? -99;
                              const rareCooldown = Math.max(0, 7 - (currentAbsDay - lastRare));
                              const chosenLeader = rareLeaderId || selectedBuilding.supervisorGeneralId || generals[0]?.id || '';
                              const hasSupervisor = Boolean(selectedBuilding.supervisorGeneralId);

                              return (
                                <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 flex-1 min-h-0">
                                  {/* Cột trái: Thẻ Bài Tướng Giám Sát + Chòi Canh */}
                                  <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                                    <div className="flex flex-col items-center gap-1">
                                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#6e4927]">
                                        Tướng Giám Sát
                                      </span>
                                      {supervisor ? (
                                        <GeneralCardTile
                                          general={supervisor}
                                          size="xs"
                                          onClick={() => setGeneralPickerMode('supervisor')}
                                        />
                                      ) : (
                                        <EmptyGeneralCardSlot
                                          size="xs"
                                          label="Cắt cử Tướng"
                                          onClick={() => setGeneralPickerMode('supervisor')}
                                        />
                                      )}
                                    </div>
                                    <div className="space-y-1 w-full">
                                      <span className="inline-block rounded bg-emerald-700/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-900">
                                        Chòi Canh Lv.{lv}
                                      </span>
                                      <div className="text-[10px] font-semibold text-[#5c3e23] leading-snug">
                                        {spec.effectLabel(lv)}
                                      </div>
                                    </div>
                                  </div>

                                  {/* Cột phải: Các hàng Thi hành Đi săn Cấp 1-3 & Cấp 4 */}
                                  <div className="flex flex-col justify-between gap-1.5">
                                    {normalTask ? (
                                      <div className="flex-1 flex items-center justify-center rounded-xl border border-emerald-700/35 bg-emerald-50/85 px-3 py-3 text-center text-xs">
                                        <strong className="text-emerald-900">
                                          Đang đi săn Cấp {normalTask.tier}
                                        </strong>{' '}
                                        · Còn {normalTask.daysRemaining}/{normalTask.totalDays} ngày
                                      </div>
                                    ) : (
                                      (
                                        [
                                          { tier: 1 as const, icon: '🍖', title: 'Săn Bắn Cấp 1', desc: 'Lương thực · 2 ngày' },
                                          { tier: 2 as const, icon: '🪵', title: 'Săn Bắn Cấp 2', desc: 'Lương + Gỗ · 3 ngày' },
                                          { tier: 3 as const, icon: '⛏️', title: 'Săn Bắn Cấp 3', desc: 'Lương + Gỗ + Quặng · 4 ngày' },
                                        ]
                                      ).map((t) => {
                                        const locked = !hasSupervisor || lv < t.tier;
                                        return (
                                          <div
                                            key={t.tier}
                                            className="flex items-center justify-between gap-2 rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/75 px-3 py-1.5"
                                          >
                                            <div className="flex items-center gap-2 min-w-0">
                                              <span className="text-lg leading-none">{t.icon}</span>
                                              <div className="min-w-0">
                                                <div className="text-xs font-black text-[#261304] truncate">{t.title}</div>
                                                <div className="text-[10px] font-semibold text-[#5c3e23]">{t.desc}</div>
                                              </div>
                                            </div>
                                            <button
                                              disabled={locked}
                                              onClick={() => onStartNormalHunt(selectedBuilding.id, t.tier)}
                                              className="shrink-0 rounded-lg bg-[#d97706] px-2.5 py-1 text-[11px] font-black text-white hover:bg-[#b45309] disabled:opacity-40 cursor-pointer shadow"
                                            >
                                              {lv < t.tier ? `Lv.${t.tier}` : !hasSupervisor ? 'Cần tướng' : 'Thi hành'}
                                            </button>
                                          </div>
                                        );
                                      })
                                    )}

                                    {/* Hàng Cấp 4: Săn Bảo Vật Hiếm (tách riêng, 1 tuần/lần) */}
                                    <div className="rounded-xl border border-amber-700/40 bg-[#f7eed8]/80 px-3 py-2 space-y-1.5">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <span className="text-lg leading-none">💎</span>
                                          <div className="min-w-0">
                                            <div className="text-xs font-black text-[#8c2d19] truncate">
                                              Săn Bảo Vật Cấp 4
                                            </div>
                                            <div className="text-[10px] font-semibold text-[#5c3e23]">
                                              Vật phẩm hiếm · 1 tuần/lần · 6 ngày
                                            </div>
                                          </div>
                                        </div>
                                        {rareTask ? (
                                          <span className="shrink-0 rounded bg-[#8c2d19]/15 px-2 py-1 text-[10px] font-black text-[#8c2d19]">
                                            {rareTask.leaderName} ({rareTask.daysRemaining}N)
                                          </span>
                                        ) : (
                                          <button
                                            disabled={lv < 4 || rareCooldown > 0 || !chosenLeader}
                                            onClick={() => onStartRareHunt(selectedBuilding.id, chosenLeader)}
                                            className="shrink-0 rounded-lg bg-[#8c2d19] px-2.5 py-1 text-[11px] font-black text-[#fff3db] hover:bg-[#6e1e0d] disabled:opacity-40 cursor-pointer shadow"
                                          >
                                            {lv < 4 ? 'Lv.4' : rareCooldown > 0 ? `Hồi ${rareCooldown}N` : 'Thi hành'}
                                          </button>
                                        )}
                                      </div>
                                      {!rareTask && lv >= 4 && rareCooldown === 0 && (() => {
                                        const leaderGen = generals.find((g) => g.id === chosenLeader);
                                        return (
                                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#8c6b44]/20">
                                            <span className="text-[11px] font-bold text-[#5c3e23]">
                                              Lĩnh đội:{' '}
                                              <strong className="text-[#8c2d19]">
                                                {leaderGen ? leaderGen.name : 'Chưa chọn'}
                                              </strong>
                                            </span>
                                            <button
                                              type="button"
                                              onClick={() => setGeneralPickerMode('rare_hunt')}
                                              className="rounded-lg border border-[#8c6b44]/45 bg-[#f7eed8] px-2.5 py-1 text-[11px] font-black text-[#261304] hover:bg-[#f4e4bc] cursor-pointer"
                                            >
                                              Chọn Thẻ Tướng
                                            </button>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {selectedBuilding.type === 'market' && (() => {
                          const bonus = 1 + (lv - 1) * 0.15;
                          const groupedForaged = new Map<
                            string,
                            { itemId: string; name: string; rare: boolean; basePrice: number; count: number }
                          >();
                          for (const it of foragedInventory) {
                            const existing = groupedForaged.get(it.itemId);
                            if (existing) {
                              existing.count += 1;
                            } else {
                              groupedForaged.set(it.itemId, {
                                itemId: it.itemId,
                                name: it.name,
                                rare: it.rare,
                                basePrice: it.basePrice,
                                count: 1,
                              });
                            }
                          }

                          const marketCards: Array<{
                            id: string;
                            kind: 'item' | 'food' | 'wood' | 'ironOre' | 'swords' | 'spears' | 'bows';
                            itemId?: string;
                            name: string;
                            avail: number;
                            unitBase: number;
                            step: number;
                            defaultAmt: number;
                            isRare: boolean;
                          }> = [
                            { id: 'food', kind: 'food', name: 'Lương thực', avail: resourcesSummary.food, unitBase: 0.2, step: 10, defaultAmt: Math.min(100, Math.max(10, resourcesSummary.food)), isRare: false },
                            { id: 'wood', kind: 'wood', name: 'Gỗ', avail: resourcesSummary.wood, unitBase: 0.8, step: 5, defaultAmt: Math.min(20, Math.max(1, resourcesSummary.wood)), isRare: false },
                            { id: 'ironOre', kind: 'ironOre', name: 'Quặng thô', avail: resourcesSummary.ironOre, unitBase: 1.2, step: 5, defaultAmt: Math.min(20, Math.max(1, resourcesSummary.ironOre)), isRare: false },
                            { id: 'swords', kind: 'swords', name: 'Kiếm', avail: resourcesSummary.swords, unitBase: 3, step: 1, defaultAmt: Math.min(10, Math.max(1, resourcesSummary.swords)), isRare: false },
                            { id: 'spears', kind: 'spears', name: 'Giáo', avail: resourcesSummary.spears, unitBase: 3.2, step: 1, defaultAmt: Math.min(10, Math.max(1, resourcesSummary.spears)), isRare: false },
                            { id: 'bows', kind: 'bows', name: 'Cung', avail: resourcesSummary.bows, unitBase: 3.5, step: 1, defaultAmt: Math.min(10, Math.max(1, resourcesSummary.bows)), isRare: false },
                            ...Array.from(groupedForaged.values()).map((g) => ({
                              id: `item_${g.itemId}`,
                              kind: 'item' as const,
                              itemId: g.itemId,
                              name: g.name,
                              avail: g.count,
                              unitBase: g.basePrice,
                              step: 1,
                              defaultAmt: 1,
                              isRare: g.rare,
                            })),
                          ];

                          const isTrade = marketTab === 'trade';
                          const activeId = isTrade ? tradeSelection : auctionSelection;
                          const activeCard = marketCards.find((c) => c.id === activeId) ?? marketCards[0];
                          const maxAmt = Math.max(1, activeCard.avail);
                          const rawAmt = isTrade ? tradeAmount : auctionAmount;
                          const clampedAmt = Math.max(1, Math.min(maxAmt, rawAmt));
                          const fairValue = Math.max(1, Math.round(clampedAmt * activeCard.unitBase * bonus));
                          const tradeMaxAcceptable = Math.max(
                            fairValue + 3,
                            Math.round(fairValue * (activeCard.isRare ? 1.8 : 1.35))
                          );
                          const auctionFilterMax = Math.round(
                            fairValue * (activeCard.isRare ? 2.6 : 1.55)
                          );

                          const handleSelectCard = (card: typeof activeCard) => {
                            const nextAmt = Math.max(1, Math.min(Math.max(1, card.avail), card.defaultAmt));
                            const nextFair = Math.max(1, Math.round(nextAmt * card.unitBase * bonus));
                            if (isTrade) {
                              setTradeSelection(card.id);
                              setTradeAmount(nextAmt);
                              setTradePrice(nextFair);
                            } else {
                              setAuctionSelection(card.id);
                              setAuctionAmount(nextAmt);
                              setAuctionStartPrice(Math.max(5, Math.round(nextFair * 0.9)));
                              setAuctionTargetPrice(Math.round(nextFair * (card.isRare ? 2.4 : 1.5)));
                            }
                          };

                          const handleChangeAmt = (nextRaw: number) => {
                            const nextAmt = Math.max(1, Math.min(maxAmt, Math.round(nextRaw) || 1));
                            const nextFair = Math.max(1, Math.round(nextAmt * activeCard.unitBase * bonus));
                            if (isTrade) {
                              setTradeAmount(nextAmt);
                              setTradePrice(nextFair);
                            } else {
                              setAuctionAmount(nextAmt);
                              setAuctionStartPrice(Math.max(5, Math.round(nextFair * 0.9)));
                              setAuctionTargetPrice(Math.round(nextFair * (activeCard.isRare ? 2.4 : 1.5)));
                            }
                          };

                          return (
                            <div className="flex flex-col gap-2.5 h-full">
                              <div className="flex gap-1.5 border-b border-[#8c6b44]/25 pb-2 shrink-0">
                                <button
                                  onClick={() => setMarketTab('trade')}
                                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black cursor-pointer ${
                                    isTrade
                                      ? 'bg-[#8c5828] text-[#fff3db] shadow'
                                      : 'bg-[#f7eed8]/65 text-[#5c3e23] hover:bg-amber-100'
                                  }`}
                                >
                                  <Store className="h-3.5 w-3.5" />
                                  Buôn Bán
                                </button>
                                <button
                                  onClick={() => setMarketTab('auction')}
                                  className={`flex-1 flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black cursor-pointer ${
                                    !isTrade
                                      ? 'bg-[#8c2d19] text-[#fff3db] shadow'
                                      : 'bg-[#f7eed8]/65 text-[#5c3e23] hover:bg-amber-100'
                                  }`}
                                >
                                  <Gavel className="h-3.5 w-3.5" />
                                  Đấu Giá ({canAuctionThisMonth ? '1/1' : '0/1'})
                                </button>
                              </div>

                              <div className="grid grid-cols-1 md:grid-cols-[1.1fr_1fr] gap-3 flex-1 min-h-0">
                                {/* Cột trái: Danh sách hàng hóa */}
                                <div className="grid grid-cols-2 gap-1.5 overflow-y-auto no-scrollbar content-start pr-0.5">
                                  {marketCards.map((card) => {
                                    const selected = card.id === activeCard.id;
                                    const unitHint =
                                      card.kind === 'food'
                                        ? `${Math.max(1, Math.round(10 * card.unitBase * bonus))}V / 10`
                                        : `${Math.max(1, Math.round(card.unitBase * bonus))}V / cái`;
                                    return (
                                      <button
                                        key={card.id}
                                        type="button"
                                        onClick={() => handleSelectCard(card)}
                                        className={`flex flex-col justify-between rounded-lg border p-2 text-left transition cursor-pointer ${
                                          selected
                                            ? 'border-[#8c2d19] bg-[#f4e4bc] ring-1 ring-[#8c2d19]/40 shadow-sm'
                                            : card.isRare
                                            ? 'border-amber-600/40 bg-[#f7eed8]/65 hover:bg-[#f4e4bc]'
                                            : 'border-[#8c6b44]/25 bg-[#f7eed8]/70 hover:bg-[#f4e4bc]'
                                        }`}
                                      >
                                        <div className="flex items-center justify-between gap-1">
                                          <span className="text-[11px] font-black text-[#261304] truncate">
                                            {card.name}
                                          </span>
                                          {card.isRare && (
                                            <span className="rounded bg-amber-600 px-1 py-0.5 text-[8px] font-black text-white shrink-0">
                                              HIẾM
                                            </span>
                                          )}
                                        </div>
                                        <div className="mt-1 flex items-center justify-between text-[10px] text-[#5c3e23]">
                                          <span className={card.avail === 0 ? 'text-red-700 font-bold' : ''}>
                                            Kho: {card.avail}
                                          </span>
                                          <span className="font-bold text-[#8c5828]">~{unitHint}</span>
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Cột phải: Bảng điều chỉnh số lượng & giá */}
                                <div className="flex flex-col justify-between gap-2 rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/80 p-3 text-xs">
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between border-b border-[#8c6b44]/20 pb-1.5">
                                      <span className="font-black text-[#261304]">
                                        {activeCard.name}
                                      </span>
                                      <span className="text-[10px] font-semibold text-[#5c3e23]">
                                        Tối đa: {activeCard.avail}
                                      </span>
                                    </div>

                                    <div>
                                      <label className="block text-[10px] font-bold text-[#5c3e23] mb-0.5">
                                        Số lượng
                                      </label>
                                      <div className="flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={activeCard.avail <= 0}
                                          onClick={() => handleChangeAmt(clampedAmt - activeCard.step)}
                                          className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-2.5 py-1 text-xs font-black text-[#261304] hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                                        >
                                          -
                                        </button>
                                        <input
                                          type="number"
                                          min={1}
                                          max={maxAmt}
                                          value={clampedAmt}
                                          onChange={(e) => handleChangeAmt(Number(e.target.value))}
                                          className="w-full rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-2 py-1 text-center text-xs font-bold text-[#261304]"
                                        />
                                        <button
                                          type="button"
                                          disabled={activeCard.avail <= 0}
                                          onClick={() => handleChangeAmt(clampedAmt + activeCard.step)}
                                          className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-2.5 py-1 text-xs font-black text-[#261304] hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                                        >
                                          +
                                        </button>
                                        <button
                                          type="button"
                                          disabled={activeCard.avail <= 0}
                                          onClick={() => handleChangeAmt(activeCard.avail)}
                                          className="rounded border border-[#8c6b44]/40 bg-[#f4e4bc] px-2 py-1 text-[10px] font-bold text-[#6e380e] hover:bg-amber-100 disabled:opacity-40 cursor-pointer shrink-0"
                                        >
                                          Tất cả
                                        </button>
                                      </div>
                                    </div>

                                    {isTrade ? (
                                      <>
                                        <div>
                                          <label className="block text-[10px] font-bold text-[#5c3e23] mb-0.5">
                                            Giá bán (Vàng)
                                          </label>
                                          <div className="flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => setTradePrice(Math.max(1, tradePrice - 5))}
                                              className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-2.5 py-1 text-xs font-black text-[#261304] hover:bg-amber-100 cursor-pointer"
                                            >
                                              -
                                            </button>
                                            <input
                                              type="number"
                                              min={1}
                                              value={tradePrice}
                                              onChange={(e) => setTradePrice(Math.max(1, Number(e.target.value) || 1))}
                                              className="w-full rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-2 py-1 text-center text-xs font-bold text-[#261304]"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => setTradePrice(tradePrice + 5)}
                                              className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-2.5 py-1 text-xs font-black text-[#261304] hover:bg-amber-100 cursor-pointer"
                                            >
                                              +
                                            </button>
                                          </div>
                                        </div>

                                        <div className="rounded border border-amber-700/25 bg-[#f7eed8]/90 px-2.5 py-1.5 text-[10px] text-[#5c3e23]">
                                          Định giá thị trường: ~<strong>{fairValue}V</strong> · Thương nhân chấp nhận tối đa ~<strong>{tradeMaxAcceptable}V</strong>
                                        </div>
                                      </>
                                    ) : (
                                      <>
                                        <div className="grid grid-cols-3 gap-1.5">
                                          <div>
                                            <label className="block text-[10px] font-bold text-[#5c3e23] mb-0.5">
                                              Giá sàn (V)
                                            </label>
                                            <div className="flex items-center gap-0.5">
                                              <button
                                                type="button"
                                                onClick={() => setAuctionStartPrice(Math.max(1, auctionStartPrice - 5))}
                                                className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1.5 py-1 text-[11px] font-black hover:bg-amber-100 cursor-pointer"
                                              >
                                                -
                                              </button>
                                              <input
                                                type="number"
                                                min={1}
                                                value={auctionStartPrice}
                                                onChange={(e) => setAuctionStartPrice(Math.max(1, Number(e.target.value) || 1))}
                                                className="w-full min-w-0 rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1 py-1 text-center text-[11px] font-bold"
                                              />
                                              <button
                                                type="button"
                                                onClick={() => setAuctionStartPrice(auctionStartPrice + 5)}
                                                className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1.5 py-1 text-[11px] font-black hover:bg-amber-100 cursor-pointer"
                                              >
                                                +
                                              </button>
                                            </div>
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-bold text-[#5c3e23] mb-0.5">
                                              Bước nhảy (V)
                                            </label>
                                            <div className="flex items-center gap-0.5">
                                              <button
                                                type="button"
                                                onClick={() => setAuctionBidStep(Math.max(1, auctionBidStep - 1))}
                                                className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1.5 py-1 text-[11px] font-black hover:bg-amber-100 cursor-pointer"
                                              >
                                                -
                                              </button>
                                              <input
                                                type="number"
                                                min={1}
                                                value={auctionBidStep}
                                                onChange={(e) => setAuctionBidStep(Math.max(1, Number(e.target.value) || 1))}
                                                className="w-full min-w-0 rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1 py-1 text-center text-[11px] font-bold"
                                              />
                                              <button
                                                type="button"
                                                onClick={() => setAuctionBidStep(auctionBidStep + 1)}
                                                className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1.5 py-1 text-[11px] font-black hover:bg-amber-100 cursor-pointer"
                                              >
                                                +
                                              </button>
                                            </div>
                                          </div>
                                          <div>
                                            <label className="block text-[10px] font-bold text-[#5c3e23] mb-0.5">
                                              Giá thắng (V)
                                            </label>
                                            <div className="flex items-center gap-0.5">
                                              <button
                                                type="button"
                                                onClick={() => setAuctionTargetPrice(Math.max(1, auctionTargetPrice - 5))}
                                                className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1.5 py-1 text-[11px] font-black hover:bg-amber-100 cursor-pointer"
                                              >
                                                -
                                              </button>
                                              <input
                                                type="number"
                                                min={1}
                                                value={auctionTargetPrice}
                                                onChange={(e) => setAuctionTargetPrice(Math.max(1, Number(e.target.value) || 1))}
                                                className="w-full min-w-0 rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1 py-1 text-center text-[11px] font-bold"
                                              />
                                              <button
                                                type="button"
                                                onClick={() => setAuctionTargetPrice(auctionTargetPrice + 5)}
                                                className="rounded border border-[#8c6b44]/40 bg-[#f7eed8] px-1.5 py-1 text-[11px] font-black hover:bg-amber-100 cursor-pointer"
                                              >
                                                +
                                              </button>
                                            </div>
                                          </div>
                                        </div>

                                        <div className="rounded border border-amber-700/25 bg-[#f7eed8]/90 px-2.5 py-1.5 text-[10px] text-[#5c3e23]">
                                          <strong>Bộ lọc định giá:</strong> Giá trị thực ~{fairValue}V · Trần thương nhân trả tối đa ~<strong>{auctionFilterMax}V</strong>
                                        </div>
                                      </>
                                    )}
                                  </div>

                                  {isTrade ? (
                                    <button
                                      disabled={activeCard.avail < clampedAmt || activeCard.avail <= 0}
                                      onClick={() =>
                                        onSellMarketGoods({
                                          kind: activeCard.kind,
                                          itemId: activeCard.itemId,
                                          amount: clampedAmt,
                                          askPrice: tradePrice,
                                        })
                                      }
                                      className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#8c5828] py-2 text-xs font-bold text-[#fff3db] hover:bg-[#6e421a] disabled:opacity-40 cursor-pointer shadow"
                                    >
                                      <Coins className="h-3.5 w-3.5" />
                                      Bán Ngay (+{tradePrice}V)
                                    </button>
                                  ) : (
                                    <button
                                      disabled={!canAuctionThisMonth || activeCard.avail < clampedAmt || activeCard.avail <= 0}
                                      onClick={() =>
                                        onRunMarketAuction({
                                          kind: activeCard.kind,
                                          itemId: activeCard.itemId,
                                          amount: clampedAmt,
                                          startPrice: auctionStartPrice,
                                          bidStep: auctionBidStep,
                                          targetPrice: auctionTargetPrice,
                                        })
                                      }
                                      className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#8c2d19] py-2 text-xs font-bold text-[#fff3db] hover:bg-[#6e1e0d] disabled:opacity-40 cursor-pointer shadow"
                                    >
                                      <Gavel className="h-3.5 w-3.5" />
                                      {canAuctionThisMonth ? 'Mở Phiên Đấu Giá' : 'Tháng này đã đấu giá rồi'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {(selectedBuilding.type === 'wall' ||
                          selectedBuilding.type === 'gate' ||
                          selectedBuilding.type === 'spike_trap' ||
                          selectedBuilding.type === 'road') && (
                          <div className="grid grid-cols-1 md:grid-cols-[205px_1fr] gap-3 h-full">
                            <div className="rounded-xl border border-[#8c6b44]/45 bg-[#f7eed8]/85 p-3 flex flex-col justify-between items-center text-center">
                              <span className="rounded-full bg-[#8c6b44]/20 border border-[#8c6b44]/35 px-2.5 py-0.5 text-[10px] font-black text-[#4a260a]">
                                {selectedBuilding.type === 'road' ? 'Hạ tầng' : 'Phòng thủ'}
                              </span>
                              <img
                                src={getBuildingIconPath(selectedBuilding.type)}
                                alt={spec.name}
                                className="w-20 h-20 object-contain my-2 drop-shadow"
                              />
                              <div className="space-y-1 w-full">
                                <div className="text-xs font-black text-[#261304]">{spec.name}</div>
                                <div className="text-[11px] font-semibold text-[#5c3e23]">
                                  Kích thước: {spec.spanCols}×{spec.spanRows} ô
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-col justify-between gap-2.5">
                              <div className="rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/80 p-3.5 text-xs space-y-2">
                                <div className="font-black text-[#4a260a]">Đặc điểm kiến trúc</div>
                                <p className="text-[#3a220f] leading-relaxed">{spec.description}</p>
                              </div>

                              <div className="rounded-xl border border-[#8c6b44]/35 bg-[#f7eed8]/80 p-3.5 text-xs space-y-1.5">
                                <div className="flex items-center justify-between font-bold text-[#4a260a]">
                                  <span>Độ bền kết cấu</span>
                                  <span>
                                    {selectedBuilding.hp}/{selectedBuilding.maxHp} ({hpPct}%)
                                  </span>
                                </div>
                                <div className="h-2.5 w-full rounded-full bg-stone-300 overflow-hidden border border-[#8c6b44]/35">
                                  <div
                                    className="h-full bg-gradient-to-r from-emerald-600 to-lime-500 transition-all"
                                    style={{ width: `${hpPct}%` }}
                                  />
                                </div>
                              </div>

                              <div className="grid grid-cols-2 gap-2.5 text-xs">
                                <div className="rounded-xl border border-[#8c6b44]/35 bg-black/[0.04] p-3">
                                  <div className="text-[10px] font-bold uppercase tracking-wide text-[#6e4927]">
                                    Hiệu ứng hiện tại
                                  </div>
                                  <div className="mt-1 font-black text-[#261304]">
                                    {spec.effectLabel(lv)}
                                  </div>
                                </div>
                                <div className="rounded-xl border border-[#8c6b44]/35 bg-black/[0.04] p-3">
                                  <div className="text-[10px] font-bold uppercase tracking-wide text-[#6e4927]">
                                    Cấp tiếp theo
                                  </div>
                                  <div className="mt-1 font-black text-[#8c2d19]">
                                    {!isMax ? spec.effectLabel(lv + 1) : 'Đã đạt tối đa'}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Zone 3: Chân trang cố định */}
                  <div className="relative z-10 shrink-0 pt-2.5 border-t border-[#8c6b44]/35 space-y-2">
                    {!isScout ? (
                      <>
                        {supportsSupervisor && (
                          <div className="rounded-lg border border-[#8c6b44]/35 bg-black/[0.04] px-3 py-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-xs font-black text-[#5c3e23] shrink-0">
                                  Tướng Giám Sát:
                                </span>
                                {supervisor ? (
                                  <span className="text-xs font-black text-[#8c2d19] truncate">
                                    {supervisor.name}{' '}
                                    <span className="font-semibold text-[#5c3e23]">
                                      (TL:{supervisor.stats.command} · VN:{supervisor.stats.martial} · TR:{supervisor.stats.intellect})
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-xs italic text-[#6e4927]">
                                    Chưa cắt cử
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {supervisor && (
                                  <button
                                    type="button"
                                    onClick={() => onAssignSupervisor(selectedBuilding.id, null)}
                                    className="rounded-md border border-[#8c2d19]/35 bg-[#8c2d19]/10 px-2 py-1 text-[11px] font-bold text-[#8c2d19] hover:bg-[#8c2d19]/20 cursor-pointer"
                                  >
                                    Bỏ
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setGeneralPickerMode('supervisor')}
                                  className="rounded-md border border-[#8c6b44]/50 bg-[#f7eed8] px-2.5 py-1 text-[11px] font-black text-[#261304] hover:bg-[#f4e4bc] cursor-pointer shadow-xs"
                                >
                                  {supervisor ? 'Đổi Thẻ Tướng' : 'Chọn Thẻ Tướng'}
                                </button>
                              </div>
                            </div>
                          </div>
                        )}

                        {isDamaged && (() => {
                          const repairCost = getBuildingRepairCost(
                            selectedBuilding.type,
                            selectedBuilding.hp,
                            selectedBuilding.maxHp
                          );
                          return (
                            <button
                              onClick={() => onRepairBuilding(selectedBuilding.id)}
                              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-black text-white hover:bg-emerald-800 cursor-pointer shadow-md ring-2 ring-amber-400/75 animate-pulse"
                            >
                              🔧 Sửa chữa công trình ({repairCost.goldCost}V · {repairCost.woodCost}G · {selectedBuilding.hp}/{selectedBuilding.maxHp} HP)
                            </button>
                          );
                        })()}

                        <div className="flex gap-2">
                          <button
                            disabled={isMax || isBusy}
                            onClick={() => onUpgradeBuilding(selectedBuilding.id)}
                            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#8c5828] px-3 py-2 text-xs font-bold text-[#fff3db] hover:bg-[#6e421a] disabled:opacity-45 cursor-pointer shadow"
                          >
                            <ArrowUpCircle className="h-3.5 w-3.5" />
                            {isMax
                              ? 'Đã đạt cấp tối đa'
                              : isBusy
                              ? `Đang nâng cấp (còn ${selectedBuilding.buildDaysRemaining} ngày)`
                              : `Nâng cấp (${upgradeCost.gold}V / ${upgradeCost.wood}G)`}
                          </button>
                          <button
                            onClick={onStartMoveBuilding}
                            className="flex items-center justify-center gap-1 rounded-lg border border-[#8c6b44]/50 bg-[#8c6b44]/15 px-3 py-2 text-xs font-bold text-[#261304] hover:bg-[#8c6b44]/25 cursor-pointer"
                          >
                            <Move className="h-3.5 w-3.5" />
                            Di dời
                          </button>
                          <button
                            onClick={() => onDemolishBuilding(selectedBuilding.id)}
                            className="flex items-center justify-center rounded-lg border border-[#8c2d19]/40 bg-[#8c2d19]/15 px-3 py-2 text-xs font-bold text-[#8c2d19] hover:bg-[#8c2d19]/25 cursor-pointer"
                            title="Tháo dỡ"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="rounded-lg border border-[#8c6b44]/30 bg-black/[0.04] px-3 py-2 text-center text-xs font-semibold text-[#5c3e23]">
                        Đang trinh sát thành trì địch — Chỉ xem thông tin
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        </div>,
          document.body
        )}

      {/* Giao diện Xây dựng: Thẻ phân loại giấy gió bên trái + Thẻ bài công trình giấy gió phía dưới */}
      {!isScout && isBuildPaletteOpen && (
        <div className="pointer-events-none flex items-end justify-between gap-3 w-full">
          {/* Cuộn giấy gió dọc chọn nhóm: Sản xuất / Cơ sở / Đường */}
          <div className="pointer-events-auto relative flex flex-col items-center w-[136px] shrink-0 font-serif select-none filter drop-shadow-[0_12px_24px_rgba(0,0,0,0.65)]">
            <img
              src="/parchment_torn_panel.png"
              alt="Giấy gió danh mục xây dựng"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <div className="relative z-10 w-full px-3.5 py-4 flex flex-col gap-1.5">
              {BUILD_TABS.map((tab) => {
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`w-full rounded-lg py-2 px-2 text-center text-xs font-black tracking-wide transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-[#8c2d19]/15 text-[#8c2d19] border-[#8c2d19]/50 shadow-inner'
                        : 'bg-transparent text-[#3a220f] border-transparent hover:bg-[#8c6b44]/15'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
              <div className="mt-1 border-t border-[#8c6b44]/30 pt-1.5 text-center text-[10px] font-bold text-[#5c3e23]">
                Phạm vi: {buildSpan}×{buildSpan}
                <div className="text-[9px] font-normal text-[#704d2e]">Nhà Chính Lv.{mainLevel}</div>
              </div>
            </div>
          </div>

          {/* Hàng thẻ bài công trình giấy gió nằm ngang phía dưới */}
          <div className="pointer-events-auto flex-1 flex items-end gap-2.5 overflow-x-auto pb-1 pr-2">
            {currentTabItems.map((type) => {
              const spec = BASE_BUILDING_CATALOG[type];
              const count = layout.buildings.filter(
                (b) => b.type === type && b.status !== 'destroyed'
              ).length;
              const isFull = count >= spec.maxPerBase;
              const isSelected = activeBuildType === type;
              const canAfford = gold >= spec.goldCost && wood >= spec.woodCost && food >= spec.foodCost;
              const lockedByHall = mainLevel < spec.requiredMainHallLevel;
              const disabled = isFull || lockedByHall;
              const iconSrc = BUILDING_ICON[type] || '/icons/structure_camp.png';

              return (
                <div
                  key={type}
                  onClick={() => {
                    if (!disabled) onSelectBuildType(isSelected ? null : type);
                  }}
                  className={`relative flex flex-col items-center justify-between w-[142px] h-[164px] shrink-0 px-3.5 py-3.5 font-serif transition-all select-none filter ${
                    disabled
                      ? 'opacity-70 grayscale-[0.3] cursor-not-allowed drop-shadow-[0_6px_12px_rgba(0,0,0,0.45)]'
                      : isSelected
                      ? '-translate-y-2 drop-shadow-[0_12px_22px_rgba(140,45,25,0.65)] cursor-pointer'
                      : 'hover:-translate-y-1 drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)] cursor-pointer'
                  }`}
                >
                  <img
                    src="/parchment_torn_panel.png"
                    alt={spec.name}
                    className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
                    draggable={false}
                  />

                  {/* Góc trên phải: số lượng hiện tại / tối đa */}
                  <span className="relative z-10 self-end rounded bg-[#5c3a18]/10 px-1.5 py-0.5 text-[10px] font-black text-[#4b321a]">
                    {count}/{spec.maxPerBase}
                  </span>

                  {/* Minh họa công trình ở giữa */}
                  <div className="relative z-10 flex items-center justify-center h-14 w-full my-0.5">
                    <img
                      src={iconSrc}
                      alt={spec.name}
                      onError={(e) => {
                        e.currentTarget.src = '/icons/structure_camp.png';
                      }}
                      className="h-12 w-12 object-contain drop-shadow-[0_2px_3px_rgba(0,0,0,0.28)] pointer-events-none"
                    />
                  </div>

                  {/* Nút trạng thái + chi phí */}
                  <div
                    className={`relative z-10 w-full rounded-md py-1 px-1.5 text-center text-[11px] font-black border ${
                      isFull
                        ? 'bg-[#8c5828]/85 text-[#fff3db] border-[#6e421a]'
                        : lockedByHall
                        ? 'bg-stone-600/85 text-stone-100 border-stone-700'
                        : isSelected
                        ? 'bg-[#8c2d19] text-[#fff3db] border-[#6e1e0d]'
                        : canAfford
                        ? 'bg-[#8c6b44]/20 text-[#261304] border-[#8c6b44]/50'
                        : 'bg-black/10 text-[#6e4927] border-[#8c6b44]/30'
                    }`}
                  >
                    {isFull
                      ? 'Đã xây xong'
                      : lockedByHall
                      ? `Mở Lv.${spec.requiredMainHallLevel}`
                      : isSelected
                      ? 'Đang chọn'
                      : `${spec.goldCost}V · ${spec.woodCost}G`}
                  </div>

                  {/* Tên công trình ở chân thẻ */}
                  <span className="relative z-10 mt-1 text-xs font-black text-[#261304] text-center leading-tight truncate w-full">
                    {spec.name}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Nút Đóng chế độ xây dựng bên phải */}
          <button
            onClick={() => {
              onSelectBuildType(null);
              onCloseBuildPalette();
            }}
            className="pointer-events-auto relative self-end flex items-center gap-1.5 px-5 py-3 text-xs font-black text-[#4b2b10] hover:text-[#8c2d19] cursor-pointer shrink-0 font-serif filter drop-shadow-[0_10px_18px_rgba(0,0,0,0.55)] transition-transform hover:scale-105 active:scale-95"
          >
            <img
              src="/parchment_torn_panel.png"
              alt="Đóng"
              className="absolute inset-0 w-full h-full object-fill pointer-events-none select-none z-0"
              draggable={false}
            />
            <X className="h-4 w-4 relative z-10" />
            <span className="relative z-10">Đóng</span>
          </button>
        </div>
      )}
      {selectedBuilding && generalPickerMode !== null && (
        <GeneralCardPickerModal
          isOpen
          title={
            generalPickerMode === 'supervisor'
              ? `Cắt Cử Tướng Giám Sát · ${BASE_BUILDING_CATALOG[selectedBuilding.type].name}`
              : 'Chọn Danh Tướng Lĩnh Đội Săn Bảo Vật'
          }
          subtitle="Nhấn vào thẻ bài danh tướng để chỉ định"
          selectedGeneralId={
            generalPickerMode === 'supervisor'
              ? selectedBuilding.supervisorGeneralId ?? null
              : rareLeaderId || selectedBuilding.supervisorGeneralId || generals[0]?.id || null
          }
          allowClear={generalPickerMode === 'supervisor'}
          clearLabel="Bỏ cắt cử"
          options={generals.map((g) => {
            const supervised = layout.buildings.find((b) => b.supervisorGeneralId === g.id);
            return {
              general: g,
              badgeText: supervised ? BASE_BUILDING_CATALOG[supervised.type].shortName : 'Rảnh',
              badgeTone: supervised ? ('emerald' as const) : ('neutral' as const),
              subLabel: `TL:${g.stats.command} · VN:${g.stats.martial} · TR:${g.stats.intellect}`,
            };
          })}
          onSelect={(generalId) => {
            if (generalPickerMode === 'supervisor') {
              onAssignSupervisor(selectedBuilding.id, generalId);
            } else if (generalId) {
              setRareLeaderId(generalId);
            }
          }}
          onClose={() => setGeneralPickerMode(null)}
        />
      )}
    </div>
  );
};
