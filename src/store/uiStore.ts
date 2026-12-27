import { create } from 'zustand';
import type { StructureType, PlacedStructure } from '../types';
import type { TerrainType } from '../types/terrain';
import type { BaseBuildingType, Region3DViewState } from '../types/region';
import type { SketchTool } from '../types/inkWar';

export type ModalType = 'army' | 'tactical_grid' | 'supplies' | 'generals' | 'training' | 'scout' | 'market' | null;

export type SelectionType = 'base' | 'district';

export interface PlacementMode {
  type: StructureType;
  cityId: string;
  gridSize?: number;            // 3, 5, 6, 7
  farmTier?: 25 | 35 | 50;      // 15 (5x5), 30 (6x6), 50 (7x7)
  relocateStructureId?: string; // ID của công trình đang di dời nếu có
}

export interface BaseRelocateMode {
  baseId: string;
}

export interface MarchDrawMode {
  formationId: string;
  isDualRoute?: boolean;        // Chế độ vẽ lộ trình kép (Trá bại dụ địch: Tiến đánh -> Rút lui)
  isEmergencyRetreat?: boolean; // Đang giao chiến bấm Trá Bại Rút Lui để vẽ đường tháo chạy ngay
}

export interface TutorialCameraFocus {
  buildingType: BaseBuildingType | null;
  lockCamera: boolean;
}

interface UIState {
  activeModal: ModalType;
  isEditMode: boolean;
  selectionType: SelectionType;
  selectedCityId: string | null;
  placementMode: PlacementMode | null;
  baseRelocateMode: BaseRelocateMode | null;
  marchDrawMode: MarchDrawMode | null;
  selectedMapFormationId: string | null;
  activeForgeModalStructureId: string | null;
  selectedStructureModal: PlacedStructure | null;
  marketDistrictId: string | null;
  isMilitaryBookOpen: boolean;
  is3DBuildPaletteOpen: boolean;
  active3DBuildTab: 'production' | 'facility' | 'road';
  active3DBuildType: BaseBuildingType | null;
  active3DSelectedBuildingType: BaseBuildingType | null;
  isGeneralPickerOpen: boolean;
  pickerTutorialStage: {
    sortStat: 'command' | 'martial' | 'intellect' | null;
    previewGeneralId: string | null;
    flippedOnce: boolean;
  };
  tutorialAcks: {
    supervisorStatExplained: boolean;
    farmExplained: boolean;
    gateExplained: boolean;
  };
  isTimelineWheelOpen: boolean;
  showMainMenu: boolean;
  showIntroCinematic: boolean;
  tutorialDismissed: boolean;
  activeDropdown: 'troops' | 'weapons' | 'suspicion' | null;

  // Trạng thái Tấm Lưới Địa Hình & Sơn Địa Hình
  showGrid: boolean;
  showTerrainOverlay: boolean;
  show3DFog: boolean;
  isWarRoomOpen: boolean;
  warRoomTool: SketchTool;
  isTestSandboxOpen: boolean;
  isPerfProfilerOpen: boolean;
  testSandboxTab: 'models' | 'combat' | 'mechanics' | 'demo';
  activeDemoScenario: {
    id: string;
    badge: string;
    title: string;
    returnTab: 'demo' | 'combat';
  } | null;
  endgameReplayKey: number;
  terrainEditMode: boolean;
  brushTerrain: TerrainType;
  brushSize: 1 | 3 | 5 | 9;
  hoveredCell: { col: number; row: number } | null;
  flyToTarget: { x: number; y: number } | null;
  activeRegion3D: Region3DViewState | null;
  pendingSelectBuildingType: BaseBuildingType | null;
  isRegion3DReady: boolean;
  tutorialCameraFocus: TutorialCameraFocus | null;
  tutorialTargetAnchor: { x: number; y: number } | null;

  setActiveModal: (modal: ModalType) => void;
  setActiveRegion3D: (region: Region3DViewState | null) => void;
  setPendingSelectBuildingType: (type: BaseBuildingType | null) => void;
  setRegion3DReady: (ready: boolean) => void;
  setTutorialCameraFocus: (focus: TutorialCameraFocus | null) => void;
  setTutorialTargetAnchor: (pos: { x: number; y: number } | null) => void;
  set3DBuildPaletteOpen: (open: boolean) => void;
  setActive3DBuildTab: (tab: 'production' | 'facility' | 'road') => void;
  setActive3DBuildType: (type: BaseBuildingType | null) => void;
  setActive3DSelectedBuildingType: (type: BaseBuildingType | null) => void;
  setGeneralPickerOpen: (open: boolean) => void;
  setPickerTutorialStage: (
    patch: Partial<{
      sortStat: 'command' | 'martial' | 'intellect' | null;
      previewGeneralId: string | null;
      flippedOnce: boolean;
    }>
  ) => void;
  markTutorialAck: (key: 'supervisorStatExplained' | 'farmExplained' | 'gateExplained') => void;
  resetTutorialAcks: () => void;
  openDistrictMarket: (districtId: string) => void;
  setFlyToTarget: (target: { x: number; y: number } | null) => void;
  toggleEditMode: () => void;
  selectCity: (id: string | null) => void;
  selectBase: (baseId: string | null) => void;
  selectDistrict: (districtId: string | null) => void;
  setPlacementMode: (mode: PlacementMode | null) => void;
  setBaseRelocateMode: (mode: BaseRelocateMode | null) => void;
  setMarchDrawMode: (mode: MarchDrawMode | null) => void;
  setSelectedMapFormationId: (id: string | null) => void;
  setActiveForgeModalStructureId: (id: string | null) => void;
  setSelectedStructureModal: (s: PlacedStructure | null) => void;
  toggleMilitaryBook: () => void;
  setMilitaryBookOpen: (open: boolean) => void;
  setShowMainMenu: (show: boolean) => void;
  setShowIntroCinematic: (show: boolean) => void;
  setTutorialDismissed: (dismissed: boolean) => void;
  toggleTimelineWheel: () => void;
  setTimelineWheelOpen: (open: boolean) => void;
  toggleDropdown: (dropdown: 'troops' | 'weapons' | 'suspicion') => void;
  setActiveDropdown: (dropdown: 'troops' | 'weapons' | 'suspicion' | null) => void;

  toggleGrid: () => void;
  toggleTerrainOverlay: () => void;
  toggle3DFog: () => void;
  setWarRoomOpen: (open: boolean) => void;
  toggleWarRoom: () => void;
  setWarRoomTool: (tool: SketchTool) => void;
  setTestSandboxOpen: (open: boolean) => void;
  setPerfProfilerOpen: (open: boolean) => void;
  togglePerfProfiler: () => void;
  setTestSandboxTab: (tab: 'models' | 'combat' | 'mechanics' | 'demo') => void;
  setActiveDemoScenario: (
    scenario: {
      id: string;
      badge: string;
      title: string;
      returnTab: 'demo' | 'combat';
    } | null
  ) => void;
  bumpEndgameReplay: () => void;
  setTerrainEditMode: (active: boolean) => void;
  setBrushTerrain: (type: TerrainType) => void;
  setBrushSize: (size: 1 | 3 | 5 | 9) => void;
  setHoveredCell: (cell: { col: number; row: number } | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  activeModal: null,
  isEditMode: false,
  selectionType: 'base',
  selectedCityId: 'lam_son',
  placementMode: null,
  baseRelocateMode: null,
  marchDrawMode: null,
  selectedMapFormationId: null,
  activeForgeModalStructureId: null,
  selectedStructureModal: null,
  marketDistrictId: null,
  isMilitaryBookOpen: false,
  is3DBuildPaletteOpen: false,
  active3DBuildTab: 'facility',
  active3DBuildType: null,
  active3DSelectedBuildingType: null,
  isGeneralPickerOpen: false,
  pickerTutorialStage: {
    sortStat: null,
    previewGeneralId: null,
    flippedOnce: false,
  },
  tutorialAcks: {
    supervisorStatExplained: false,
    farmExplained: false,
    gateExplained: false,
  },
  isTimelineWheelOpen: false,
  showMainMenu: true,
  showIntroCinematic: false,
  tutorialDismissed: false,
  activeDropdown: null,

  showGrid: false,            // Mặc định ẩn lưới, chỉ hiện khi xây dựng, sửa map hoặc hành quân
  showTerrainOverlay: false,  // Màu địa hình tổng thể tắt ban đầu, có nút bật
  show3DFog: true,            // Mặc định bật mây mù 3D che vùng chưa do thám
  isWarRoomOpen: false,       // Chế độ Sa Bàn Chiến Sự 2D (Dòng mực chảy & Tình báo sống)
  warRoomTool: 'select',      // Công cụ đang chọn trong Sa bàn Chiến sự
  isTestSandboxOpen: false,   // Khu vực Test Sandbox (Models 3D, Chiến đấu 3D, Cơ chế game)
  isPerfProfilerOpen: false,  // Bảng đo hiệu năng thực tế (Ctrl+Shift+P)
  testSandboxTab: 'models',
  activeDemoScenario: null,
  endgameReplayKey: 0,
  terrainEditMode: false,
  brushTerrain: 'forest',
  brushSize: 1,
  hoveredCell: null,
  flyToTarget: null,
  activeRegion3D: null,
  pendingSelectBuildingType: null,
  isRegion3DReady: false,
  tutorialCameraFocus: null,
  tutorialTargetAnchor: null,

  openDistrictMarket: (districtId) => set({
    activeModal: 'market',
    marketDistrictId: districtId,
    selectedCityId: null,
    isMilitaryBookOpen: false,
    placementMode: null,
    baseRelocateMode: null,
  }),
  setActiveModal: (modal) => set({ 
    activeModal: modal,
    ...(modal ? { 
      selectedCityId: null,
      isMilitaryBookOpen: false,
      placementMode: null,
      baseRelocateMode: null,
    } : {}),
  }),
  setFlyToTarget: (target) => set({ flyToTarget: target }),
  setActiveRegion3D: (region) => set({
    activeRegion3D: region,
    ...(region
      ? {
          selectedCityId: null,
          activeDropdown: null,
          isMilitaryBookOpen: false,
          isTimelineWheelOpen: false,
          isRegion3DReady: false,
        }
      : {
          is3DBuildPaletteOpen: false,
          pendingSelectBuildingType: null,
          isRegion3DReady: false,
          tutorialTargetAnchor: null,
        }),
  }),
  setPendingSelectBuildingType: (type) => set({ pendingSelectBuildingType: type }),
  setRegion3DReady: (ready) => set({ isRegion3DReady: ready }),
  setTutorialCameraFocus: (focus) => set((state) => {
    if (!focus && !state.tutorialCameraFocus) return state;
    if (
      focus &&
      state.tutorialCameraFocus &&
      focus.buildingType === state.tutorialCameraFocus.buildingType &&
      focus.lockCamera === state.tutorialCameraFocus.lockCamera
    ) {
      return state;
    }
    return { tutorialCameraFocus: focus };
  }),
  setTutorialTargetAnchor: (pos) => set((state) => {
    if (!pos && !state.tutorialTargetAnchor) return state;
    if (
      pos &&
      state.tutorialTargetAnchor &&
      Math.abs(pos.x - state.tutorialTargetAnchor.x) < 2 &&
      Math.abs(pos.y - state.tutorialTargetAnchor.y) < 2
    ) {
      return state;
    }
    return { tutorialTargetAnchor: pos };
  }),
  set3DBuildPaletteOpen: (open) => set({ is3DBuildPaletteOpen: open }),
  setActive3DBuildTab: (tab) => set({ active3DBuildTab: tab }),
  setActive3DBuildType: (type) => set({ active3DBuildType: type }),
  setActive3DSelectedBuildingType: (type) => set({ active3DSelectedBuildingType: type }),
  setGeneralPickerOpen: (open) =>
    set((state) => ({
      isGeneralPickerOpen: open,
      ...(!open
        ? {
            pickerTutorialStage: {
              sortStat: null,
              previewGeneralId: null,
              flippedOnce: false,
            },
          }
        : { pickerTutorialStage: state.pickerTutorialStage }),
    })),
  setPickerTutorialStage: (patch) =>
    set((state) => ({
      pickerTutorialStage: { ...state.pickerTutorialStage, ...patch },
    })),
  markTutorialAck: (key) =>
    set((state) => ({
      tutorialAcks: { ...state.tutorialAcks, [key]: true },
    })),
  resetTutorialAcks: () =>
    set({
      tutorialAcks: { supervisorStatExplained: false, farmExplained: false, gateExplained: false },
      pickerTutorialStage: { sortStat: null, previewGeneralId: null, flippedOnce: false },
    }),
  toggleEditMode: () => set((state) => ({ 
    isEditMode: !state.isEditMode, 
    terrainEditMode: false,
    selectionType: 'district' 
  })),
  selectCity: (id) => set({ 
    selectedCityId: id,
    ...(id ? { activeModal: null, isMilitaryBookOpen: false } : {}),
  }),
  selectBase: (baseId) => set({ 
    selectedCityId: baseId, 
    selectionType: 'base',
    ...(baseId ? { activeModal: null, isMilitaryBookOpen: false } : {}),
  }),
  selectDistrict: (districtId) => set({ 
    selectedCityId: districtId, 
    selectionType: 'district',
    ...(districtId ? { activeModal: null, isMilitaryBookOpen: false } : {}),
  }),
  setPlacementMode: (mode) => set({ placementMode: mode }),
  setBaseRelocateMode: (mode) => set({ baseRelocateMode: mode }),
  setMarchDrawMode: (mode) => set((state) => ({
    marchDrawMode: mode,
    selectedMapFormationId: mode ? mode.formationId : state.selectedMapFormationId,
    showGrid: mode ? true : false,
    ...(mode ? {
      activeModal: null,
      placementMode: null,
      baseRelocateMode: null,
      isMilitaryBookOpen: false,
    } : {}),
  })),
  setSelectedMapFormationId: (id) => set({ selectedMapFormationId: id }),
  setActiveForgeModalStructureId: (id) => set({ activeForgeModalStructureId: id }),
  setSelectedStructureModal: (s) => set({ selectedStructureModal: s }),
  toggleMilitaryBook: () => set((state) => {
    const nextOpen = !state.isMilitaryBookOpen;
    return {
      isMilitaryBookOpen: nextOpen,
      ...(nextOpen ? { activeModal: null, placementMode: null, baseRelocateMode: null } : {}),
    };
  }),
  setMilitaryBookOpen: (open) => set(() => ({ 
    isMilitaryBookOpen: open,
    ...(open ? { activeModal: null, placementMode: null, baseRelocateMode: null } : {}),
  })),
  setShowMainMenu: (show) => set({ showMainMenu: show }),
  setShowIntroCinematic: (show) => set({ showIntroCinematic: show }),
  setTutorialDismissed: (dismissed) => set({ tutorialDismissed: dismissed }),
  toggleTimelineWheel: () => set((state) => ({ isTimelineWheelOpen: !state.isTimelineWheelOpen })),
  setTimelineWheelOpen: (open) => set({ isTimelineWheelOpen: open }),
  toggleDropdown: (dropdown) => set((state) => ({
    activeDropdown: state.activeDropdown === dropdown ? null : dropdown
  })),
  setActiveDropdown: (dropdown) => set({ activeDropdown: dropdown }),

  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
  toggleTerrainOverlay: () => set((state) => ({ showTerrainOverlay: !state.showTerrainOverlay })),
  toggle3DFog: () => set((state) => ({ show3DFog: !state.show3DFog })),
  setWarRoomOpen: (open) => set(() => ({
    isWarRoomOpen: open,
    ...(!open ? { warRoomTool: 'select' as SketchTool } : {}),
    ...(open ? {
      activeModal: null,
      placementMode: null,
      baseRelocateMode: null,
      marchDrawMode: null,
      isMilitaryBookOpen: false,
      activeRegion3D: null,
    } : {}),
  })),
  toggleWarRoom: () => set((state) => {
    const next = !state.isWarRoomOpen;
    return {
      isWarRoomOpen: next,
      ...(!next ? { warRoomTool: 'select' as SketchTool } : {}),
      ...(next ? {
        activeModal: null,
        placementMode: null,
        baseRelocateMode: null,
        marchDrawMode: null,
        isMilitaryBookOpen: false,
        activeRegion3D: null,
      } : {}),
    };
  }),
  setWarRoomTool: (tool) => set({ warRoomTool: tool }),
  setTestSandboxOpen: (open) => set({ isTestSandboxOpen: open }),
  setPerfProfilerOpen: (open) => set({ isPerfProfilerOpen: open }),
  togglePerfProfiler: () => set((state) => ({ isPerfProfilerOpen: !state.isPerfProfilerOpen })),
  setTestSandboxTab: (tab) => set({ testSandboxTab: tab }),
  setActiveDemoScenario: (scenario) => set({ activeDemoScenario: scenario }),
  bumpEndgameReplay: () => set((state) => ({ endgameReplayKey: state.endgameReplayKey + 1 })),
  setTerrainEditMode: (active) => set({ terrainEditMode: active }),
  setBrushTerrain: (type) => set({ brushTerrain: type }),
  setBrushSize: (size) => set({ brushSize: size }),
  setHoveredCell: (cell) => set((state) => {
    if (!cell && !state.hoveredCell) return state;
    if (cell && state.hoveredCell && cell.col === state.hoveredCell.col && cell.row === state.hoveredCell.row) {
      return state;
    }
    return { hoveredCell: cell };
  }),
}));
