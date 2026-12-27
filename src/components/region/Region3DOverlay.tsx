import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { notify } from '../../store/dialogStore';
import { BASE_BUILDING_CATALOG, getBarracksTrainingSpec, getBasePopulationCap } from '../../data/regionBuildings';
import districtPolygonsJson from '../../data/districtPolygons.json';
import type { BaseBuilding, BaseBuildingType } from '../../types/region';
import { canPlaceOnRegionGrid } from '../../utils/regionLayoutGenerator';
import { getEligibleScoutDistricts, type DistrictPolygonEntry } from '../../utils/districtScoutUtils';
import { mapDistPct } from '../../utils/mapGeo';
import { Region3DCanvas } from './Region3DCanvas';
import { RegionBuildHUD } from './RegionBuildHUD';

export const Region3DOverlay: React.FC = () => {
  const activeRegion3D = useUIStore((s) => s.activeRegion3D);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);
  const setActiveModal = useUIStore((s) => s.setActiveModal);
  const is3DBuildPaletteOpen = useUIStore((s) => s.is3DBuildPaletteOpen);
  const set3DBuildPaletteOpen = useUIStore((s) => s.set3DBuildPaletteOpen);
  const setMarchDrawMode = useUIStore((s) => s.setMarchDrawMode);
  const pendingSelectBuildingType = useUIStore((s) => s.pendingSelectBuildingType);
  const setPendingSelectBuildingType = useUIStore((s) => s.setPendingSelectBuildingType);
  const setRegion3DReady = useUIStore((s) => s.setRegion3DReady);
  const tutorialCameraFocus = useUIStore((s) => s.tutorialCameraFocus);

  const cities = useGameStore((s) => s.cities);
  const resources = useGameStore((s) => s.resources);
  const generals = useGameStore((s) => s.generals);
  const regionLayouts = useGameStore((s) => s.regionLayouts);
  const baseAutomationMap = useGameStore((s) => s.baseAutomation);
  const setBaseAutomation = useGameStore((s) => s.setBaseAutomation);
  const scoutedRegionIds = useGameStore((s) => s.scoutedRegionIds);
  const activeWatchtowerScouts = useGameStore((s) => s.activeWatchtowerScouts);
  const startWatchtowerScout = useGameStore((s) => s.startWatchtowerScout);
  const activeNormalHunt = useGameStore((s) => s.activeNormalHunt);
  const activeRareHunt = useGameStore((s) => s.activeRareHunt);
  const watchtowerLastRareHuntDay = useGameStore((s) => s.watchtowerLastRareHuntDay);
  const startWatchtowerNormalHunt = useGameStore((s) => s.startWatchtowerNormalHunt);
  const startWatchtowerRareHunt = useGameStore((s) => s.startWatchtowerRareHunt);
  const buyFromDistrictMarket = useGameStore((s) => s.buyFromDistrictMarket);
  const triggerPreUprisingVictory = useGameStore((s) => s.triggerPreUprisingVictory);
  const craftWeaponAtForge3D = useGameStore((s) => s.craftWeaponAtForge3D);
  const cancelForgeOrder3D = useGameStore((s) => s.cancelForgeOrder3D);
  const toggleFarm3DActive = useGameStore((s) => s.toggleFarm3DActive);
  const setFarmTargetWorkers = useGameStore((s) => s.setFarmTargetWorkers);
  const pendingRefugees = useGameStore((s) => s.pendingRefugees);
  const openRefugeeModal = useGameStore((s) => s.openRefugeeModal);
  const acceptRefugeeWave = useGameStore((s) => s.acceptRefugeeWave);
  const dispatchRefugeeRecruit = useGameStore((s) => s.dispatchRefugeeRecruit);
  const day = useGameStore((s) => s.day);
  const formations = useGameStore((s) => s.formations);
  const defenseFormationIdsMap = useGameStore((s) => s.defenseFormationIds);
  const toggleDefenseFormation = useGameStore((s) => s.toggleDefenseFormation);
  const setActiveFormationId = useGameStore((s) => s.setActiveFormationId);
  const foragedInventory = useGameStore((s) => s.foragedInventory);
  const lastAuctionMonthKey = useGameStore((s) => s.lastAuctionMonthKey);
  const year = useGameStore((s) => s.year);
  const month = useGameStore((s) => s.month);
  const forageFromWatchtower = useGameStore((s) => s.forageFromWatchtower);
  const sellMarketGoods = useGameStore((s) => s.sellMarketGoods);
  const runMarketAuction = useGameStore((s) => s.runMarketAuction);
  const getOrCreateRegionLayout = useGameStore((s) => s.getOrCreateRegionLayout);
  const placeBaseBuilding = useGameStore((s) => s.placeBaseBuilding);
  const upgradeBaseBuilding = useGameStore((s) => s.upgradeBaseBuilding);
  const moveBaseBuilding = useGameStore((s) => s.moveBaseBuilding);
  const demolishBaseBuilding = useGameStore((s) => s.demolishBaseBuilding);
  const assignBuildingSupervisor = useGameStore((s) => s.assignBuildingSupervisor);
  const repairBaseBuilding = useGameStore((s) => s.repairBaseBuilding);
  const promoteToEliteTroops = useGameStore((s) => s.promoteToEliteTroops);

  const [selectedBuildingId, setSelectedBuildingId] = useState<string | null>(null);
  const [activeBuildType, setActiveBuildType] = useState<BaseBuildingType | null>(null);
  const [isMovingBuilding, setIsMovingBuilding] = useState(false);
  const [isDemolishMode, setIsDemolishMode] = useState(false);
  const [buildRotation, setBuildRotation] = useState<0 | 1 | 2 | 3>(0);
  const [readyRegionKey, setReadyRegionKey] = useState<string | null>(null);

  const regionKey = activeRegion3D ? `${activeRegion3D.cityId}:${activeRegion3D.mode}` : null;
  const is3DReady = Boolean(regionKey && readyRegionKey === regionKey);

  const city = useMemo(
    () => (activeRegion3D ? cities.find((c) => c.id === activeRegion3D.cityId) : undefined),
    [cities, activeRegion3D]
  );

  const layout = useMemo(() => {
    if (!activeRegion3D) return null;
    return regionLayouts[activeRegion3D.cityId] || getOrCreateRegionLayout(activeRegion3D.cityId);
  }, [activeRegion3D, regionLayouts, getOrCreateRegionLayout]);

  const selectedBuilding = useMemo(() => {
    if (!layout) return null;
    let found: BaseBuilding | null = null;
    if (selectedBuildingId) {
      found = layout.buildings.find((b) => b.id === selectedBuildingId && b.status !== 'destroyed') || null;
    } else if (pendingSelectBuildingType) {
      found = layout.buildings.find((b) => b.type === pendingSelectBuildingType && b.status !== 'destroyed') || null;
    }
    if (
      found &&
      tutorialCameraFocus?.lockCamera &&
      tutorialCameraFocus.buildingType &&
      found.type !== tutorialCameraFocus.buildingType
    ) {
      return null;
    }
    return found;
  }, [layout, selectedBuildingId, pendingSelectBuildingType, tutorialCameraFocus]);

  const scoutableDistricts = useMemo(() => {
    if (!activeRegion3D) return [];
    const allDistricts = (
      districtPolygonsJson as unknown as {
        districts: Array<DistrictPolygonEntry & { faction: string; center: [number, number] }>;
      }
    ).districts;
    const wtLevel = selectedBuilding?.type === 'watchtower' ? selectedBuilding.level : 1;
    const scoutedIds = Object.keys(scoutedRegionIds ?? {});
    const activeTargetIds = new Set(
      Object.values(activeWatchtowerScouts ?? {}).map((t) => t.targetId)
    );
    const eligible = getEligibleScoutDistricts(allDistricts, scoutedIds, wtLevel, cities).filter(
      (d) =>
        !activeTargetIds.has(d.id) &&
        !cities.some((c) => c.id === d.id && (c.faction === 'lam_son' || c.hasBase))
    );
    const centerById = new Map(allDistricts.map((d) => [d.id, d.center]));
    const bx = city?.x ?? 50.8;
    const by = city?.y ?? 47.6;
    return eligible.sort((a, b) => {
      const ca = centerById.get(a.id) ?? [bx, by];
      const cb = centerById.get(b.id) ?? [bx, by];
      return mapDistPct(ca[0], ca[1], bx, by) - mapDistPct(cb[0], cb[1], bx, by);
    });
  }, [activeRegion3D, selectedBuilding, scoutedRegionIds, activeWatchtowerScouts, cities, city]);

  const populationSummary = useMemo(() => {
    if (!activeRegion3D || !layout) {
      return { current: 0, cap: 0, combat: 0, laborers: 0, unfit: 0 };
    }
    const pop = city?.population;
    const targetCityId = city?.id ?? activeRegion3D.cityId;
    const totalTroopsInForms = formations
      .filter((f) => f.cityId === targetCityId)
      .reduce((sum, f) => sum + (f.totalTroops || 0), 0);
    const combat = (pop?.combatTroops ?? 0) + totalTroopsInForms;
    const laborers =
      (pop?.idleLaborers ?? 0) +
      (pop?.farmLaborers ?? 0) +
      (pop?.forgeLaborers ?? 0) +
      (pop?.swappedCombatants ?? 0) +
      (city?.training?.traineesCount ?? 0);
    const unfit = pop?.unfitPopulation ?? 0;
    return {
      current: combat + laborers + unfit,
      cap: getBasePopulationCap(layout),
      combat,
      laborers,
      unfit,
    };
  }, [activeRegion3D, layout, city, formations]);

  const bushesByCity = useGameStore((s) => s.bushes);
  const cityBushes = activeRegion3D ? bushesByCity?.[activeRegion3D.cityId] : undefined;

  const placementPreview = useMemo(() => {
    if (!activeRegion3D || activeRegion3D.mode !== 'base_build' || !layout) return null;
    const placeOpts = {
      allowOutside: true,
      basePctX: city?.x ?? 50.8,
      basePctY: city?.y ?? 47.6,
      bushes: cityBushes,
    };
    const onRotate = (dir: 1 | -1) =>
      setBuildRotation((r) => ((((r + dir) % 4) + 4) % 4) as 0 | 1 | 2 | 3);

    if (isMovingBuilding && selectedBuilding) {
      const baseSpec = BASE_BUILDING_CATALOG[selectedBuilding.type];
      const effCols = buildRotation % 2 === 1 ? baseSpec.spanRows : baseSpec.spanCols;
      const effRows = buildRotation % 2 === 1 ? baseSpec.spanCols : baseSpec.spanRows;
      return {
        buildingType: selectedBuilding.type,
        level: selectedBuilding.level,
        rotation: buildRotation,
        spanCols: effCols,
        spanRows: effRows,
        onRotate,
        canPlaceAt: (col: number, row: number) =>
          canPlaceOnRegionGrid(
            layout.buildings,
            col,
            row,
            effCols,
            effRows,
            selectedBuilding.id,
            placeOpts
          ),
      };
    }
    if (activeBuildType) {
      const spec = BASE_BUILDING_CATALOG[activeBuildType];
      const effCols = buildRotation % 2 === 1 ? spec.spanRows : spec.spanCols;
      const effRows = buildRotation % 2 === 1 ? spec.spanCols : spec.spanRows;
      return {
        buildingType: activeBuildType,
        level: 1,
        rotation: buildRotation,
        spanCols: effCols,
        spanRows: effRows,
        onRotate,
        canPlaceAt: (col: number, row: number) =>
          canPlaceOnRegionGrid(layout.buildings, col, row, effCols, effRows, undefined, placeOpts),
      };
    }
    return null;
  }, [activeRegion3D, layout, isMovingBuilding, selectedBuilding, activeBuildType, buildRotation, city, cityBushes]);

  if (!activeRegion3D || !layout) return null;

  const handleClickCell = (col: number, row: number, building: BaseBuilding | null) => {
    if (activeRegion3D.mode === 'base_build') {
      if (isMovingBuilding && selectedBuilding) {
        const res = moveBaseBuilding(activeRegion3D.cityId, selectedBuilding.id, col, row, buildRotation);
        if (res.success) {
          notify.success(res.message);
          setIsMovingBuilding(false);
          if (is3DBuildPaletteOpen) setSelectedBuildingId(null);
        } else {
          notify.warning(res.message);
        }
        return;
      }

      if (activeBuildType) {
        const res = placeBaseBuilding(activeRegion3D.cityId, activeBuildType, col, row, buildRotation);
        if (res.success) {
          notify.success(res.message);
          if (activeBuildType !== 'wall' && activeBuildType !== 'road') {
            setActiveBuildType(null);
          }
        } else {
          notify.warning(res.message);
        }
        return;
      }

      // Trong chế độ xây dựng: nếu đang bật Phá hủy thì nhấn trực tiếp công trình để tháo dỡ
      if (is3DBuildPaletteOpen && isDemolishMode) {
        if (building) {
          handleDemolish(building.id);
        }
        return;
      }

      // Trong chế độ xây dựng: click ra ngoài vùng thẻ xây dựng (đất trống hoặc mở 1 công trình) sẽ TỰ ĐỘNG đóng chế độ xây dựng cho đỡ vướng!
      if (is3DBuildPaletteOpen) {
        set3DBuildPaletteOpen(false);
        setIsDemolishMode(false);
      }
    }

    setSelectedBuildingId(building ? building.id : null);
    setPendingSelectBuildingType(null);
    setIsMovingBuilding(false);
  };

  const handleHoldMoveBuilding = (building: BaseBuilding) => {
    if (activeRegion3D.mode !== 'base_build') return;
    setSelectedBuildingId(building.id);
    setIsMovingBuilding(true);
    setBuildRotation(building.rotation ?? 0);
    notify.info(`Đã nhấc ${BASE_BUILDING_CATALOG[building.type].name} — chọn vị trí mới để đặt.`);
  };

  const barracksSpec = getBarracksTrainingSpec(layout ?? undefined, generals);
  const activePendingWaves = (pendingRefugees ?? []).filter(
    (w) => !w.departed && (w.daysRemaining ?? 0) > 0
  );

  const handleUpgrade = (buildingId: string) => {
    const res = upgradeBaseBuilding(activeRegion3D.cityId, buildingId);
    if (res.success) {
      notify.success(res.message);
      if (!useUIStore.getState().tutorialDismissed && selectedBuilding?.type === 'main_hall') {
        setSelectedBuildingId(null);
      }
    } else notify.warning(res.message);
  };

  const handleDemolish = (buildingId: string) => {
    const res = demolishBaseBuilding(activeRegion3D.cityId, buildingId);
    if (res.success) {
      notify.info(res.message);
      setSelectedBuildingId(null);
    } else {
      notify.warning(res.message);
    }
  };

  const handleZoomOut = () => {
    setSelectedBuildingId(null);
    setActiveBuildType(null);
    setIsMovingBuilding(false);
    setIsDemolishMode(false);
    setReadyRegionKey(null);
    setRegion3DReady(false);
    setActiveRegion3D(null);
  };

  return (
    <div className="fixed inset-0 z-[2300] bg-[#dbe6d5]">
      <Region3DCanvas
        layout={layout}
        cityCoord={city ? { x: city.x, y: city.y } : undefined}
        isEnemy={activeRegion3D.mode === 'scout_view'}
        selectedBuildingId={selectedBuildingId}
        movingBuildingId={isMovingBuilding ? selectedBuilding?.id ?? null : null}
        placementPreview={placementPreview}
        showBuildGrid={is3DBuildPaletteOpen || Boolean(placementPreview)}
        canHoldMoveBuildings={
          activeRegion3D.mode === 'base_build' &&
          is3DBuildPaletteOpen &&
          !isDemolishMode &&
          !isMovingBuilding &&
          !activeBuildType
        }
        onHoldMoveBuilding={handleHoldMoveBuilding}
        onClickCell={handleClickCell}
        onZoomOutThreshold={handleZoomOut}
        onSceneReady={() => {
          setReadyRegionKey(regionKey);
          setRegion3DReady(true);
        }}
      />
      {/* Hiệu ứng rèm 2 đám mây 2 bên khép vào che toàn bộ HUD và mở ra khi vào Bản Đồ 3D */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div
            role="status"
            aria-live="polite"
            aria-busy={!is3DReady}
            className={`fixed inset-0 z-[2880] overflow-hidden select-none ${
              is3DReady ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            {/* Đám mây bên trái */}
            <div
              className={`absolute inset-y-0 left-0 w-[68vw] transition-all duration-[850ms] ease-out will-change-transform motion-reduce:animate-none motion-reduce:transition-none ${
                !is3DReady
                  ? 'animate-cloud-close-left translate-x-0 opacity-100'
                  : '-translate-x-[110%] opacity-0'
              }`}
            >
          <div
            className="absolute inset-0 bg-cover bg-center opacity-95"
            style={{
              backgroundImage: "url('/cloud_fog_texture.png')",
              maskImage: 'linear-gradient(to right, black 58%, rgba(0,0,0,0.85) 80%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to right, black 58%, rgba(0,0,0,0.85) 80%, transparent 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to right, rgba(236, 232, 220, 0.96) 56%, rgba(226, 222, 208, 0.86) 80%, transparent 100%)',
            }}
          />
          <div
            className="absolute -right-[10%] top-[8%] h-[42%] w-[48%] rounded-full opacity-90"
            style={{
              background:
                'radial-gradient(circle, rgba(242, 238, 226, 0.95) 0%, rgba(232, 228, 214, 0.55) 55%, transparent 78%)',
            }}
          />
          <div
            className="absolute -right-[6%] bottom-[6%] h-[46%] w-[52%] rounded-full opacity-90"
            style={{
              background:
                'radial-gradient(circle, rgba(240, 236, 224, 0.95) 0%, rgba(228, 224, 210, 0.55) 55%, transparent 78%)',
            }}
          />
        </div>

        {/* Đám mây bên phải */}
        <div
          className={`absolute inset-y-0 right-0 w-[68vw] transition-all duration-[850ms] ease-out will-change-transform motion-reduce:animate-none motion-reduce:transition-none ${
            !is3DReady
              ? 'animate-cloud-close-right translate-x-0 opacity-100'
              : 'translate-x-[110%] opacity-0'
          }`}
        >
          <div
            className="absolute inset-0 bg-cover bg-center opacity-95"
            style={{
              backgroundImage: "url('/cloud_fog_texture.png')",
              maskImage: 'linear-gradient(to left, black 58%, rgba(0,0,0,0.85) 80%, transparent 100%)',
              WebkitMaskImage:
                'linear-gradient(to left, black 58%, rgba(0,0,0,0.85) 80%, transparent 100%)',
            }}
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to left, rgba(236, 232, 220, 0.96) 56%, rgba(226, 222, 208, 0.86) 80%, transparent 100%)',
            }}
          />
          <div
            className="absolute -left-[10%] top-[14%] h-[44%] w-[50%] rounded-full opacity-90"
            style={{
              background:
                'radial-gradient(circle, rgba(242, 238, 226, 0.95) 0%, rgba(232, 228, 214, 0.55) 55%, transparent 78%)',
            }}
          />
          <div
            className="absolute -left-[8%] bottom-[10%] h-[42%] w-[46%] rounded-full opacity-90"
            style={{
              background:
                'radial-gradient(circle, rgba(240, 236, 224, 0.95) 0%, rgba(228, 224, 210, 0.55) 55%, transparent 78%)',
            }}
          />
        </div>

        {/* Tên địa danh mảnh bằng nét mực giữa tầng mây */}
        <div
          className={`pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center transition-opacity duration-300 motion-reduce:transition-none ${
            is3DReady ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <div className="font-serif text-2xl sm:text-3xl font-black tracking-[0.14em] text-[#3a220f] drop-shadow-[0_1px_2px_rgba(255,255,255,0.8)]">
            {city?.name || activeRegion3D.cityId}
          </div>
            <div className="mt-1.5 font-desc text-xs font-medium tracking-[0.2em] uppercase text-[#6e4927]">
              Đang mở sơn hà 3D...
            </div>
          </div>
        </div>,
        document.body
      )}
      {!is3DBuildPaletteOpen && (
        <button
          onClick={() => {
            useGameStore.getState().initWarRoomSession();
            useUIStore.getState().setWarRoomOpen(true);
          }}
          className="fixed bottom-4 right-4 z-[2350] flex items-center gap-1.5 rounded-lg border border-[#7c5c36] bg-[#141b2d]/90 px-3.5 py-2 font-serif text-xs font-bold text-[#fcf4e4] shadow-lg hover:bg-[#1e293b] cursor-pointer"
          title="Mở Sa Bàn Chiến Sự 2D để điều chỉnh dòng mực"
        >
          <span>Sa Bàn Chiến Sự</span>
        </button>
      )}
      <RegionBuildHUD
        cityName={city?.name || activeRegion3D.cityId}
        mode={activeRegion3D.mode}
        layout={layout}
        gold={resources.gold}
        wood={resources.wood ?? 0}
        food={resources.food}
        regularTroopsCount={Math.max(0, Math.floor(resources.troops - (resources.eliteTroops ?? 0)))}
        eliteTroopsCount={Math.floor(resources.eliteTroops ?? 0)}
        generals={generals.filter((g) => g.unlocked)}
        onAssignSupervisor={(buildingId, generalId) => {
          const res = assignBuildingSupervisor(activeRegion3D.cityId, buildingId, generalId);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onRepairBuilding={(buildingId) => {
          const res = repairBaseBuilding(activeRegion3D.cityId, buildingId);
          if (res.success) {
            notify.success(res.message);
            if (
              !useUIStore.getState().tutorialDismissed &&
              (selectedBuilding?.type === 'food_storage' || selectedBuilding?.type === 'armory')
            ) {
              setSelectedBuildingId(null);
            }
          } else notify.warning(res.message);
        }}
        onPromoteElite={(count) => {
          const res = promoteToEliteTroops(activeRegion3D.cityId, count);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        selectedBuilding={selectedBuilding}
        activeBuildType={activeBuildType}
        isBuildPaletteOpen={is3DBuildPaletteOpen}
        isMovingBuilding={isMovingBuilding}
        isDemolishMode={isDemolishMode}
        onToggleDemolishMode={() => {
          setActiveBuildType(null);
          setIsMovingBuilding(false);
          setSelectedBuildingId(null);
          setIsDemolishMode((v) => !v);
        }}
        barracksMaxBatch={barracksSpec.maxBatch}
        barracksBonusBatch={barracksSpec.bonusBatch}
        pendingRefugees={activePendingWaves}
        onAcceptRefugeeWave={(waveId, policy) => {
          const res = acceptRefugeeWave(waveId, policy);
          if (!res.success) notify.warning(res.message);
        }}
        enemyTroops={city?.troops}
        baseAutomation={
          baseAutomationMap?.[activeRegion3D.cityId] ?? {
            dayNightLock: 'auto',
            autoClean: false,
            autoRefugees: false,
            autoTrain: false,
          }
        }
        onUpdateAutomation={(patch) => setBaseAutomation(activeRegion3D.cityId, patch)}
        scoutableDistricts={scoutableDistricts}
        activeWatchtowerScouts={activeWatchtowerScouts ?? {}}
        onScoutDistrict={(watchtowerId, targetId, targetName, scoutDays) => {
          const res = startWatchtowerScout(watchtowerId, targetId, targetName, scoutDays);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        formations={formations.filter((f) => f.faction === 'lam_son')}
        defenseFormationIds={defenseFormationIdsMap?.[activeRegion3D.cityId] ?? []}
        onToggleDefenseFormation={(formationId) => {
          toggleDefenseFormation(activeRegion3D.cityId, formationId);
        }}
        onDispatchMarch={(formationId) => {
          setActiveFormationId(formationId);
          setMarchDrawMode({ formationId });
          handleZoomOut();
        }}
        onOpenArmyModal={() => {
          setActiveModal('army');
        }}
        foragedInventory={foragedInventory ?? []}
        resourcesSummary={{
          food: resources.food,
          wood: resources.wood ?? 0,
          ironOre: resources.ironOre ?? 0,
          gold: resources.gold,
          clothes: resources.clothes,
          swords: resources.swords,
          spears: resources.spears,
          bows: resources.bows,
        }}
        isDistrictScouted={Boolean(scoutedRegionIds?.[activeRegion3D.cityId])}
        activeNormalHunt={activeNormalHunt ?? {}}
        activeRareHunt={activeRareHunt ?? {}}
        watchtowerLastRareHuntDay={watchtowerLastRareHuntDay ?? {}}
        currentAbsDay={(year - 1416) * 365 + (month - 1) * 30 + day}
        onStartNormalHunt={(watchtowerId, tier) => {
          const res = startWatchtowerNormalHunt(activeRegion3D.cityId, watchtowerId, tier);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onStartRareHunt={(watchtowerId, leaderGeneralId) => {
          const res = startWatchtowerRareHunt(activeRegion3D.cityId, watchtowerId, leaderGeneralId);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onBuyDistrictGood={(good, amount) => {
          const res = buyFromDistrictMarket(activeRegion3D.cityId, good, amount);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onRaiseUprisingFlag={() => {
          const res = triggerPreUprisingVictory();
          if (!res.success) notify.warning(res.message);
        }}
        onCraftForgeWeapon={(forgeId, weaponType, quantity) => {
          const res = craftWeaponAtForge3D(activeRegion3D.cityId, forgeId, weaponType, quantity);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onCancelForgeOrder={(forgeId) => {
          const res = cancelForgeOrder3D(activeRegion3D.cityId, forgeId);
          if (res.success) notify.info(res.message);
          else notify.warning(res.message);
        }}
        onToggleFarmActive={(farmId) => {
          const res = toggleFarm3DActive(activeRegion3D.cityId, farmId);
          if (res.success) notify.info(res.message);
          else notify.warning(res.message);
        }}
        onSetFarmTargetWorkers={(farmId, targetWorkers) => {
          setFarmTargetWorkers(activeRegion3D.cityId, farmId, targetWorkers);
        }}
        pendingRefugeesCount={activePendingWaves.length}
        populationSummary={populationSummary}
        onOpenRefugeeModal={() => {
          const gate = layout.buildings.find(
            (b) => b.type === 'gate' && b.status !== 'destroyed'
          );
          if (gate) {
            setSelectedBuildingId(gate.id);
            setIsMovingBuilding(false);
            setIsDemolishMode(false);
            setActiveBuildType(null);
          } else {
            openRefugeeModal();
          }
        }}
        onDispatchRefugeeRecruit={() => {
          const res = dispatchRefugeeRecruit(activeRegion3D.cityId);
          if (!res.success) notify.warning(res.message);
        }}
        onOpenGeneralsModal={() => setActiveModal('generals')}
        canAuctionThisMonth={lastAuctionMonthKey !== `${year}-${month}`}
        onForageWatchtower={(watchtowerId, level, forageMode) => {
          const res = forageFromWatchtower(watchtowerId, level, forageMode);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onSellMarketGoods={(payload) => {
          const res = sellMarketGoods(activeRegion3D.cityId, payload);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onRunMarketAuction={(payload) => {
          const res = runMarketAuction(activeRegion3D.cityId, payload);
          if (res.success) notify.success(res.message);
          else notify.warning(res.message);
        }}
        onSelectBuildType={(type) => {
          setIsMovingBuilding(false);
          setIsDemolishMode(false);
          setActiveBuildType(type);
          setBuildRotation(0);
          if (type) setSelectedBuildingId(null);
        }}
        onCloseBuildPalette={() => {
          set3DBuildPaletteOpen(false);
          setIsMovingBuilding(false);
          setIsDemolishMode(false);
          setSelectedBuildingId(null);
        }}
        onUpgradeBuilding={handleUpgrade}
        onStartMoveBuilding={() => {
          setActiveBuildType(null);
          setIsDemolishMode(false);
          setBuildRotation(selectedBuilding?.rotation ?? 0);
          setIsMovingBuilding((v) => !v);
        }}
        onOpenBuildingAction={(modal) => {
          setActiveModal(modal);
        }}
        onClearSelection={() => {
          setSelectedBuildingId(null);
          setPendingSelectBuildingType(null);
          setIsMovingBuilding(false);
        }}
        onZoomOut={handleZoomOut}
      />
    </div>
  );
};
