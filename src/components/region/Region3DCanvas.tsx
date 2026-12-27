import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { notify } from '../../store/dialogStore';
import type { BaseBuilding, RegionCombatUnit, RegionLayout } from '../../types/region';
import { CELL_SCALE_3D, createThanhHoa3DWorld, getThanhHoaElevationAtWorld } from '../../utils/thanhHoa3DTerrain';
import { isTerrainColorMapReady, preloadTerrainColorMap } from '../../utils/terrainColorMap';
import { BASE_BUILDING_CATALOG, getBuildableHalfRadius, getUpgradeCost } from '../../data/regionBuildings';
import {
  DIORAMA_PALETTE,
  animateSoldierChop,
  animateSoldierWalk,
  createBuildingGroup,
  createBushGroup,
  createDecorProp,
  createDetailedGroundTexture,
  createNaturalBoulder,
  createNpcGroup,
  createUnitGroup,
  updateNightLighting,
} from '../../utils/region3DModels';
import { isSoldierBaseReady, onSoldierBaseLoaded, preloadSoldierBaseModel } from '../../utils/soldierRigLoader';

if (typeof window !== 'undefined') {
  void preloadSoldierBaseModel();
}

interface PlacementPreviewConfig {
  buildingType: BaseBuilding['type'];
  level: number;
  rotation: 0 | 1 | 2 | 3;
  spanCols: number;
  spanRows: number;
  onRotate: (dir: 1 | -1) => void;
  canPlaceAt: (col: number, row: number) => boolean;
}

interface Region3DCanvasProps {
  layout: RegionLayout;
  cityCoord?: { x: number; y: number };
  isEnemy?: boolean;
  units?: RegionCombatUnit[];
  blockedTiles?: Array<{ col: number; row: number; kind: 'forest' | 'cliff' }>;
  exitZone?: { minCol: number; maxCol: number; minRow: number; maxRow: number };
  selectedBuildingId?: string | null;
  movingBuildingId?: string | null;
  selectedUnitId?: string | null;
  placementPreview?: PlacementPreviewConfig | null;
  showBuildGrid?: boolean;
  deployZoneHighlight?: boolean;
  onHoverCell?: (cell: { col: number; row: number } | null) => void;
  onClickCell?: (
    col: number,
    row: number,
    building: BaseBuilding | null,
    unit: RegionCombatUnit | null
  ) => void;
  /** Cho phép nhấn giữ chuột trái (~0.55s) lên công trình để nhấc vào chế độ di dời (click nhanh vẫn mở bảng công trình bình thường) */
  canHoldMoveBuildings?: boolean;
  onHoldMoveBuilding?: (building: BaseBuilding) => void;
  onZoomOutThreshold?: () => void;
  onSceneReady?: () => void;
}

export const Region3DCanvas: React.FC<Region3DCanvasProps> = ({
  layout,
  cityCoord,
  isEnemy = false,
  units = [],
  blockedTiles = [],
  exitZone,
  selectedBuildingId = null,
  movingBuildingId = null,
  selectedUnitId = null,
  placementPreview = null,
  showBuildGrid = false,
  deployZoneHighlight = false,
  onHoverCell,
  onClickCell,
  canHoldMoveBuildings = false,
  onHoldMoveBuilding,
  onSceneReady,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [holdIndicator, setHoldIndicator] = useState<{
    x: number;
    y: number;
    progress: number;
    label: string;
  } | null>(null);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const unitsRef = useRef(units);
  unitsRef.current = units;

  const isEnemyRef = useRef(isEnemy);
  isEnemyRef.current = isEnemy;

  const selectedBuildingIdRef = useRef(selectedBuildingId);
  selectedBuildingIdRef.current = selectedBuildingId;

  const movingBuildingIdRef = useRef(movingBuildingId);
  movingBuildingIdRef.current = movingBuildingId;

  const selectedUnitIdRef = useRef(selectedUnitId);
  selectedUnitIdRef.current = selectedUnitId;

  const placementPreviewRef = useRef(placementPreview);
  placementPreviewRef.current = placementPreview;

  const showBuildGridRef = useRef(showBuildGrid);
  showBuildGridRef.current = showBuildGrid;

  const onHoverCellRef = useRef(onHoverCell);
  onHoverCellRef.current = onHoverCell;

  const onClickCellRef = useRef(onClickCell);
  onClickCellRef.current = onClickCell;

  const canHoldMoveBuildingsRef = useRef(canHoldMoveBuildings);
  canHoldMoveBuildingsRef.current = canHoldMoveBuildings;

  const onHoldMoveBuildingRef = useRef(onHoldMoveBuilding);
  onHoldMoveBuildingRef.current = onHoldMoveBuilding;

  const onSceneReadyRef = useRef(onSceneReady);
  onSceneReadyRef.current = onSceneReady;

  const sceneRefs = useRef<{
    buildingsGroup: THREE.Group;
    unitsGroup: THREE.Group;
    envGroup: THREE.Group;
    previewBox: THREE.Mesh;
    previewModelHolder: THREE.Group;
    syncPreviewModel: (preview: PlacementPreviewConfig | null) => void;
    selectionRing: THREE.Mesh;
    buildGridGroup: THREE.Group;
    syncBuildings: () => void;
    syncUnits: () => void;
  } | null>(null);

  const [colorMapReady, setColorMapReady] = useState(() => isTerrainColorMapReady());

  useEffect(() => {
    if (colorMapReady) return;
    let cancelled = false;
    void preloadTerrainColorMap().then(() => {
      if (!cancelled) setColorMapReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [colorMapReady]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !colorMapReady) return;

    let cancelled = false;
    let initTimer: number | undefined;
    let cleanupScene: (() => void) | null = null;

    const initScene = () => {
      if (cancelled) return;
      const gridSize = layout.gridSize || 24;
      const half = gridSize / 2;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbe6d5);
    scene.fog = new THREE.Fog(0xdbe6d5, 115, 360);

    const camera = new THREE.PerspectiveCamera(
      42,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.2,
      540
    );
    camera.position.set(16, 18, 20);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    // Phát hiện GPU tích hợp (Intel Iris Xe / UHD / Vega / Software) để tối ưu pixelRatio & shadow map
    let isIntegratedGPU = false;
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
      isIntegratedGPU = /intel|iris|uhd|hd graphics|vega|radeon\(tm\) graphics|swiftshader|llvmpipe/i.test(gpuName);
    } catch {
      isIntegratedGPU = false;
    }
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(
      isIntegratedGPU ? 1 : Math.min(window.devicePixelRatio || 1, 1.25)
    );
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minPolarAngle = 0.35;
    controls.maxPolarAngle = Math.PI / 2.25;
    controls.minDistance = 11;
    controls.maxDistance = 300;
    controls.target.set(0, 0, 0);

    // Ánh sáng Diorama ấm áp
    const hemi = new THREE.HemisphereLight(0xfff9ec, 0x6c7a5e, 0.85);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff1d6, 1.35);
    sun.position.set(18, 28, 14);
    sun.castShadow = true;
    const shadowRes = isIntegratedGPU ? 512 : 1024;
    sun.shadow.mapSize.width = shadowRes;
    sun.shadow.mapSize.height = shadowRes;
    sun.shadow.camera.near = 4;
    sun.shadow.camera.far = 70;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    scene.add(sun);

    // Mặt trời & Mặt trăng trên bầu trời 3D theo 12 Canh Giờ (quỹ đạo xa ngoài rìa bản đồ)
    const sunOrbGroup = new THREE.Group();
    const sunCore = new THREE.Mesh(
      new THREE.SphereGeometry(13, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xfff3a8, fog: false })
    );
    const sunHalo = new THREE.Mesh(
      new THREE.SphereGeometry(23, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xffb74d, transparent: true, opacity: 0.3, fog: false, depthWrite: false })
    );
    sunOrbGroup.add(sunCore, sunHalo);
    scene.add(sunOrbGroup);

    const moonOrbGroup = new THREE.Group();
    const moonCore = new THREE.Mesh(
      new THREE.SphereGeometry(10, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0xeef4ff, fog: false })
    );
    const moonHalo = new THREE.Mesh(
      new THREE.SphereGeometry(18, 24, 24),
      new THREE.MeshBasicMaterial({ color: 0x9cb8ff, transparent: true, opacity: 0.24, fog: false, depthWrite: false })
    );
    moonOrbGroup.add(moonCore, moonHalo);
    scene.add(moonOrbGroup);

    const initStore = useGameStore.getState();
    let lastCanhHour = initStore.canhHour;
    let elapsedInCanhMs = 0;
    let smoothCanhHour = initStore.timeMode === 'day' ? 6 : initStore.canhHour;
    const skyColorNight = new THREE.Color(0x131c33);
    const skyColorDawn = new THREE.Color(0xe8a87c);
    const skyColorDay = new THREE.Color(0xdbe6d5);
    const skyColorDusk = new THREE.Color(0xd47459);
    const lightColorDay = new THREE.Color(0xfff1d6);
    const lightColorWarm = new THREE.Color(0xff9e5e);
    const lightColorNight = new THREE.Color(0x8fb0e8);
    const hemiSkyDay = new THREE.Color(0xfff9ec);
    const hemiSkyWarm = new THREE.Color(0xffd4b8);
    const hemiSkyNight = new THREE.Color(0x5a73a8);
    const hemiGroundDay = new THREE.Color(0x6c7a5e);
    const hemiGroundNight = new THREE.Color(0x1f293d);
    const tmpSkyColor = new THREE.Color();
    const tmpLightColor = new THREE.Color();
    const tmpHemiSky = new THREE.Color();
    const tmpHemiGround = new THREE.Color();

    // Toàn bộ địa hình 3D tỉnh Thanh Hóa bao quanh căn cứ (tối ưu bằng 1 mesh + InstancedMesh)
    const basePctX = cityCoord?.x ?? 50.8;
    const basePctY = cityCoord?.y ?? 47.6;
    const initialHiddenKeys = new Set(initStore.clearedTerrainKeys?.[layout.cityId] ?? []);
    const buildExploredSet = (state: ReturnType<typeof useGameStore.getState>) => {
      const nextExplored = new Set<string>([layoutRef.current.cityId]);
      for (const c of state.cities) {
        if (c.faction === 'lam_son' || c.hasBase) nextExplored.add(c.id);
      }
      for (const sid of Object.keys(state.scoutedRegionIds ?? {})) {
        nextExplored.add(sid);
      }
      return nextExplored;
    };

    const exploredIds = buildExploredSet(initStore);
    const thanhHoaWorld = createThanhHoa3DWorld(
      basePctX,
      basePctY,
      initialHiddenKeys,
      useUIStore.getState().show3DFog ? exploredIds : undefined,
      { isIntegratedGPU }
    );
    scene.add(thanhHoaWorld.group);

    let prevScoutedRef = initStore.scoutedRegionIds;
    const unsubScouted = useGameStore.subscribe((state) => {
      if (state.scoutedRegionIds !== prevScoutedRef) {
        prevScoutedRef = state.scoutedRegionIds;
        thanhHoaWorld.refreshFog(
          useUIStore.getState().show3DFog ? buildExploredSet(state) : undefined
        );
      }
    });

    let prevShow3DFog = useUIStore.getState().show3DFog;
    const unsubFogToggle = useUIStore.subscribe((state) => {
      if (state.show3DFog !== prevShow3DFog) {
        prevShow3DFog = state.show3DFog;
        thanhHoaWorld.refreshFog(
          state.show3DFog ? buildExploredSet(useGameStore.getState()) : undefined
        );
      }
    });

    // Highlight ô rừng rậm (3x3) & cây đồng bằng khi di chuột
    const forestHighlightGroup = new THREE.Group();
    const forestFill = new THREE.Mesh(
      new THREE.PlaneGeometry(CELL_SCALE_3D, CELL_SCALE_3D),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    forestFill.rotation.x = -Math.PI / 2;
    const forestEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(CELL_SCALE_3D, 0.08, CELL_SCALE_3D)),
      new THREE.LineBasicMaterial({ color: 0xfacc15 })
    );
    forestHighlightGroup.add(forestFill, forestEdge);
    forestHighlightGroup.visible = false;
    scene.add(forestHighlightGroup);

    const treeHighlightRing = new THREE.Mesh(
      new THREE.RingGeometry(0.62, 0.92, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    treeHighlightRing.rotation.x = -Math.PI / 2;
    treeHighlightRing.visible = false;
    scene.add(treeHighlightRing);

    const workGroup = new THREE.Group();
    scene.add(workGroup);

    // Lưới xây dựng & ranh giới phạm vi quanh Nhà Chính (chỉ hiện khi ở chế độ xây dựng)
    const buildGridGroup = new THREE.Group();
    buildGridGroup.visible = showBuildGridRef.current;
    scene.add(buildGridGroup);

    // Model 3D nhấp nháy đi theo con trỏ khi đặt mới / di dời công trình
    const previewModelHolder = new THREE.Group();
    previewModelHolder.visible = false;
    scene.add(previewModelHolder);
    let previewModelKey = '';
    const previewModelMaterials: THREE.MeshStandardMaterial[] = [];

    const syncPreviewModel = (preview: PlacementPreviewConfig | null) => {
      if (!preview) {
        previewModelHolder.visible = false;
        return;
      }
      const nextKey = `${preview.buildingType}_${preview.level}`;
      if (nextKey !== previewModelKey) {
        previewModelKey = nextKey;
        while (previewModelHolder.children.length > 0) {
          previewModelHolder.remove(previewModelHolder.children[0]);
        }
        for (const m of previewModelMaterials) m.dispose();
        previewModelMaterials.length = 0;

        const ghostGroup = createBuildingGroup(preview.buildingType, preview.level, false, false, 0, 0);
        ghostGroup.traverse((obj) => {
          if (obj instanceof THREE.Mesh) {
            const orig = obj.material;
            const cloned =
              orig instanceof THREE.MeshStandardMaterial
                ? orig.clone()
                : new THREE.MeshStandardMaterial({ color: 0xd6c4a0, roughness: 0.85 });
            cloned.transparent = true;
            cloned.opacity = 0.65;
            cloned.depthWrite = false;
            obj.material = cloned;
            obj.castShadow = false;
            previewModelMaterials.push(cloned);
          }
        });
        previewModelHolder.add(ghostGroup);
      }
      previewModelHolder.rotation.y = -((preview.rotation ?? 0) * Math.PI) / 2;
    };

    // Con đường đất nện trong căn cứ (chỉ vẽ phần đường trong suốt, nằm khít lên địa hình 3D mới)
    const pathsGeo = new THREE.PlaneGeometry(gridSize, gridSize);
    pathsGeo.rotateX(-Math.PI / 2);
    const pathsMat = new THREE.MeshStandardMaterial({
      transparent: true,
      depthWrite: false,
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const pathsPlane = new THREE.Mesh(pathsGeo, pathsMat);
    pathsPlane.position.y = 0.015;
    pathsPlane.receiveShadow = true;
    scene.add(pathsPlane);

    // Bụi cây mọc quanh công trình (nhân dân/lính có thể dọn hoặc tự động dọn ở Nhà Chính Lv.3)
    const bushesGroup = new THREE.Group();
    scene.add(bushesGroup);
    const syncBushes = () => {
      while (bushesGroup.children.length > 0) {
        bushesGroup.remove(bushesGroup.children[0]);
      }
      const list = useGameStore.getState().bushes?.[layoutRef.current.cityId] ?? [];
      list.forEach((b, idx) => {
        const bushMesh = createBushGroup(idx + b.col * 7 + b.row * 13);
        const by = getThanhHoaElevationAtWorld(b.wx, b.wz, basePctX, basePctY);
        bushMesh.position.set(b.wx, by, b.wz);
        bushesGroup.add(bushMesh);
      });
    };
    syncBushes();
    let prevBushesRef = initStore.bushes?.[layout.cityId];
    const unsubBushes = useGameStore.subscribe((state) => {
      const next = state.bushes?.[layoutRef.current.cityId];
      if (next !== prevBushesRef) {
        prevBushesRef = next;
        syncBushes();
      }
    });

    interface ForestWorkSquad {
      key: string;
      kind: 'chop_tree' | 'clear_forest' | 'clear_bush';
      bushId?: string;
      spawnX: number;
      spawnZ: number;
      targetX: number;
      targetZ: number;
      gateIndex: number;
      gateInnerX: number;
      gateInnerZ: number;
      gateOuterX: number;
      gateOuterZ: number;
      pathToGate: Array<{ x: number; z: number }>;
      pathToTarget: Array<{ x: number; z: number }>;
      pathToBase: Array<{ x: number; z: number }>;
      state:
        | 'to_gate'
        | 'wait_gate'
        | 'to_target'
        | 'working'
        | 'to_gate_return'
        | 'wait_gate_return'
        | 'to_base';
      workElapsed: number;
      workDuration: number;
      soldiers: Array<{
        group: THREE.Group;
        offsetX: number;
        offsetZ: number;
        phase: number;
        pathIdx: number;
        stuckTime: number;
      }>;
    }
    const workSquads: ForestWorkSquad[] = [];
    const activeWorkKeys = new Set<string>();

    // Mặt phẳng vô hình phủ toàn Thanh Hóa dùng cho raycast đặt/chọn công trình trên địa hình 3D mới
    const groundGeo = new THREE.PlaneGeometry(1100, 1100);
    groundGeo.rotateX(-Math.PI / 2);
    const groundPlane = new THREE.Mesh(groundGeo, new THREE.MeshBasicMaterial({ visible: false }));
    scene.add(groundPlane);

    const envGroup = new THREE.Group();
    scene.add(envGroup);

    // Vùng rìa thả quân (nếu đang công thành)
    if (deployZoneHighlight) {
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xe6a23c,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
      });
      const strips: Array<[number, number, number, number]> = [
        [gridSize, 2, 0, -half + 1],
        [gridSize, 2, 0, half - 1],
        [2, gridSize - 4, -half + 1, 0],
        [2, gridSize - 4, half - 1, 0],
      ];
      for (const [w, d, px, pz] of strips) {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), ringMat);
        m.rotation.x = -Math.PI / 2;
        m.position.set(px, 0.025, pz);
        envGroup.add(m);
      }
    }

    // Vùng thoát hiểm (nếu đang phá vây ngoài đồng)
    if (exitZone) {
      const w = exitZone.maxCol - exitZone.minCol + 1;
      const d = exitZone.maxRow - exitZone.minRow + 1;
      const cx = exitZone.minCol + w / 2 - half;
      const cz = exitZone.minRow + d / 2 - half;
      const exitMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(w, d),
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
      );
      exitMesh.rotation.x = -Math.PI / 2;
      exitMesh.position.set(cx, 0.03, cz);
      envGroup.add(exitMesh);
    }

    // Địa hình rừng / vách đá (nếu có trong Ambush)
    if (blockedTiles.length > 0) {
      const trunkGeo = new THREE.CylinderGeometry(0.1, 0.14, 0.5, 6);
      const leafGeo = new THREE.ConeGeometry(0.42, 0.9, 6);
      const rockGeo = createNaturalBoulder(0.48, 3.7);
      const trunkMat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.woodDark, roughness: 0.9 });
      const leafMat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.leafMid, roughness: 0.85 });
      const rockMat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.stone, roughness: 0.95 });

      for (const t of blockedTiles) {
        const wx = t.col + 0.5 - half;
        const wz = t.row + 0.5 - half;
        if (t.kind === 'forest') {
          const trunk = new THREE.Mesh(trunkGeo, trunkMat);
          trunk.position.set(wx, 0.25, wz);
          const leaf = new THREE.Mesh(leafGeo, leafMat);
          leaf.position.set(wx, 0.85, wz);
          leaf.castShadow = true;
          envGroup.add(trunk, leaf);
        } else {
          const rock = new THREE.Mesh(rockGeo, rockMat);
          rock.position.set(wx, 0.35, wz);
          rock.scale.set(1, 1.3, 1);
          rock.castShadow = true;
          envGroup.add(rock);
        }
      }
    }

    const buildingsGroup = new THREE.Group();
    scene.add(buildingsGroup);

    const unitsGroup = new THREE.Group();
    scene.add(unitsGroup);

    // 1 Hộp Preview nổi duy nhất (không blur, viền rõ)
    const previewGeo = new THREE.BoxGeometry(1, 0.35, 1);
    const previewMat = new THREE.MeshBasicMaterial({
      color: 0x22c55e,
      transparent: true,
      opacity: 0.45,
      wireframe: false,
    });
    const previewBox = new THREE.Mesh(previewGeo, previewMat);
    previewBox.visible = false;
    scene.add(previewBox);

    // Vòng tròn chọn công trình/quân
    const selectionRing = new THREE.Mesh(
      new THREE.RingGeometry(0.65, 0.85, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    selectionRing.rotation.x = -Math.PI / 2;
    selectionRing.position.y = 0.04;
    selectionRing.visible = false;
    scene.add(selectionRing);

    const npcsGroup = new THREE.Group();
    scene.add(npcsGroup);

    interface BuildingAABB {
      minX: number;
      maxX: number;
      minZ: number;
      maxZ: number;
    }

    interface PatrolSquadState {
      waypoints: Array<{ x: number; z: number }>;
      segLengths: number[];
      totalLength: number;
      distance: number;
      members: Array<{
        mesh: THREE.Group;
        offsetRight: number;
        offsetBack: number;
        walkPhase: number;
      }>;
    }

    const animatedNpcs: Array<{
      mesh: THREE.Group;
      role: 'farmer' | 'smith' | 'soldier_unarmed';
      baseX: number;
      baseZ: number;
      phase: number;
      path?: Array<{ x: number; z: number }>;
      pathIdx?: number;
      pauseUntil?: number;
      walkPhase?: number;
      stuckTime?: number;
    }> = [];
    const patrolSquads: PatrolSquadState[] = [];
    let buildingAABBs: BuildingAABB[] = [];
    let walkableSpots: Array<{ x: number; z: number }> = [];
    let findWorldPath: (sx: number, sz: number, gx: number, gz: number) => Array<{ x: number; z: number }> = () => [];
    const animatedFlags: THREE.Mesh[] = [];
    const animatedWaters: THREE.Mesh[] = [];
    const animatedRices: THREE.Mesh[] = [];
    const nightPointLights: THREE.PointLight[] = [];
    const nightGlowHalos: THREE.Sprite[] = [];
    const animatedBillboards: THREE.Object3D[] = [];
    const animatedProgressRings: Array<{
      canvas: HTMLCanvasElement;
      tex: THREE.CanvasTexture;
      totalDays: number;
      daysLeft: number;
      isUpgrading: boolean;
      lastCanh: number;
    }> = [];
    const drawConstructionRingCanvas = (
      canvas: HTMLCanvasElement,
      totalDays: number,
      daysLeft: number,
      canhHourNow: number,
      isUpgrading: boolean
    ) => {
      const ctx2d = canvas.getContext('2d');
      if (!ctx2d) return;
      const w = canvas.width;
      const h = canvas.height;
      const cx2 = w / 2;
      const cy2 = h / 2;
      ctx2d.clearRect(0, 0, w, h);

      const totalCanh = Math.max(1, totalDays * 12);
      const canhLeft = Math.max(1, Math.min(totalCanh, Math.round((daysLeft - canhHourNow / 12) * 12)));
      const progress = Math.max(0.04, Math.min(1, 1 - canhLeft / totalCanh));

      // Nền tròn tối + viền vàng mảnh
      ctx2d.fillStyle = 'rgba(28, 25, 23, 0.86)';
      ctx2d.beginPath();
      ctx2d.arc(cx2, cy2, 56, 0, Math.PI * 2);
      ctx2d.fill();

      ctx2d.strokeStyle = '#fde68a';
      ctx2d.lineWidth = 4;
      ctx2d.beginPath();
      ctx2d.arc(cx2, cy2, 55, 0, Math.PI * 2);
      ctx2d.stroke();

      // Vòng nền tiến độ
      ctx2d.strokeStyle = '#44403c';
      ctx2d.lineWidth = 14;
      ctx2d.beginPath();
      ctx2d.arc(cx2, cy2, 42, 0, Math.PI * 2);
      ctx2d.stroke();

      // Cung tiến độ thuận chiều kim đồng hồ chuẩn xác theo từng canh giờ
      ctx2d.strokeStyle = isUpgrading ? '#22c55e' : '#f59e0b';
      ctx2d.lineWidth = 14;
      ctx2d.lineCap = 'round';
      ctx2d.beginPath();
      ctx2d.arc(cx2, cy2, 42, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2, false);
      ctx2d.stroke();

      // Chữ số còn lại (hiển thị theo canh khi < 1 ngày, hoặc ngày+canh)
      ctx2d.fillStyle = '#fef3c7';
      ctx2d.font = 'bold 26px serif';
      ctx2d.textAlign = 'center';
      ctx2d.textBaseline = 'middle';
      const label =
        canhLeft >= 12
          ? `${Math.floor(canhLeft / 12)}n${canhLeft % 12 > 0 ? `${canhLeft % 12}c` : ''}`
          : `${canhLeft}c`;
      ctx2d.fillText(label, cx2, cy2 + 2);
    };
    const animatedGates: Array<{
      wx: number;
      wz: number;
      leftDoor: THREE.Object3D;
      rightDoor: THREE.Object3D;
      openAmount: number;
    }> = [];
    const refugeeCrowdGroup = new THREE.Group();
    scene.add(refugeeCrowdGroup);
    let refugeeCrowdPos: { x: number; z: number } | null = null;
    let lastRefugeeCount = -1;

    const syncBuildings = () => {
      while (buildingsGroup.children.length > 0) {
        buildingsGroup.remove(buildingsGroup.children[0]);
      }
      while (npcsGroup.children.length > 0) {
        npcsGroup.remove(npcsGroup.children[0]);
      }
      animatedNpcs.length = 0;
      patrolSquads.length = 0;
      buildingAABBs = [];
      walkableSpots = [];
      animatedFlags.length = 0;
      animatedWaters.length = 0;
      animatedRices.length = 0;
      nightPointLights.length = 0;
      nightGlowHalos.length = 0;
      animatedBillboards.length = 0;
      animatedProgressRings.length = 0;
      animatedGates.length = 0;

      const currentLayout = layoutRef.current;
      const enemy = isEnemyRef.current;
      const selId = selectedBuildingIdRef.current;
      const movingId = movingBuildingIdRef.current;

      // Khôi phục lối mòn đất nện trong suốt kết nối các công trình căn cứ
      const nextPathsTex = createDetailedGroundTexture(gridSize, currentLayout.buildings, true);
      if (pathsMat.map !== nextPathsTex) {
        pathsMat.map = nextPathsTex;
        pathsMat.needsUpdate = true;
      }

      // Xây dựng lưới & khung ranh giới phạm vi xây dựng quanh Nhà Chính theo cấp độ
      while (buildGridGroup.children.length > 0) {
        const child = buildGridGroup.children[0];
        buildGridGroup.remove(child);
        if (child instanceof THREE.GridHelper || child instanceof THREE.LineSegments) {
          child.geometry.dispose();
          if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
          else child.material.dispose();
        }
      }
      const hallForGrid = currentLayout.buildings.find(
        (b) => b.type === 'main_hall' && b.status !== 'destroyed'
      );
      const halfR = getBuildableHalfRadius(hallForGrid?.level ?? 1);
      const mhCenterX = hallForGrid ? hallForGrid.col + hallForGrid.spanCols / 2 - half : 0;
      const mhCenterZ = hallForGrid ? hallForGrid.row + hallForGrid.spanRows / 2 - half : 0;
      const gridSpan = halfR * 2;
      const buildGrid = new THREE.GridHelper(gridSpan, gridSpan, 0xfacc15, 0xfef08a);
      buildGrid.position.set(mhCenterX, 0.04, mhCenterZ);
      (buildGrid.material as THREE.Material).transparent = true;
      (buildGrid.material as THREE.Material).opacity = 0.22;
      const boundaryEdges = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(gridSpan, 0.16, gridSpan)),
        new THREE.LineBasicMaterial({ color: 0xfacc15 })
      );
      boundaryEdges.position.set(mhCenterX, 0.08, mhCenterZ);
      buildGridGroup.add(buildGrid, boundaryEdges);

      // Xây map ô tường/cổng để tự động nối liền tường rào
      const wallOccupied = new Set<string>();
      for (const b of currentLayout.buildings) {
        if (b.status === 'destroyed' || (movingId && b.id === movingId)) continue;
        if (b.type === 'wall' || b.type === 'gate') {
          for (let c = b.col; c < b.col + b.spanCols; c++) {
            for (let r = b.row; r < b.row + b.spanRows; r++) {
              wallOccupied.add(`${c},${r}`);
            }
          }
        }
      }

      for (const b of currentLayout.buildings) {
        if (b.status === 'destroyed' || (movingId && b.id === movingId)) continue;

        let wallMask = 0;
        if (b.type === 'wall') {
          if (wallOccupied.has(`${b.col},${b.row - 1}`)) wallMask |= 1; // Bắc
          if (wallOccupied.has(`${b.col},${b.row + 1}`)) wallMask |= 2; // Nam
          if (wallOccupied.has(`${b.col + 1},${b.row}`)) wallMask |= 4; // Đông
          if (wallOccupied.has(`${b.col - 1},${b.row}`)) wallMask |= 8; // Tây
        }

        const isConstructing = b.status === 'building' || b.status === 'upgrading';
        const variant = b.type === 'wall' ? (b.col * 73 + b.row * 139) % 6 : 0;
        const group = createBuildingGroup(b.type, b.level, enemy, isConstructing, wallMask, variant);
        const cx = b.col + b.spanCols / 2 - half;
        const cz = b.row + b.spanRows / 2 - half;
        const elevY = getThanhHoaElevationAtWorld(cx, cz, basePctX, basePctY);
        group.position.set(cx, elevY, cz);
        group.rotation.y = -((b.rotation ?? 0) * Math.PI) / 2;
        group.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.name === 'animated_flag') {
            animatedFlags.push(obj);
          } else if (obj instanceof THREE.Mesh && obj.name === 'animated_water') {
            animatedWaters.push(obj);
          } else if (obj instanceof THREE.Mesh && obj.name === 'animated_rice') {
            animatedRices.push(obj);
          } else if (obj instanceof THREE.PointLight && obj.name === 'night_point_light') {
            nightPointLights.push(obj);
          } else if (obj instanceof THREE.Sprite && obj.name === 'night_glow_halo') {
            nightGlowHalos.push(obj);
          }
        });
        if (b.type === 'gate') {
          const leftDoor = group.getObjectByName('gate_door_left');
          const rightDoor = group.getObjectByName('gate_door_right');
          if (leftDoor && rightDoor) {
            animatedGates.push({ wx: cx, wz: cz, leftDoor, rightDoor, openAmount: 0 });
          }
        }
        buildingsGroup.add(group);

        // Vòng tròn tiến độ phía trên công trình chạy mượt chính xác theo từng CANH GIỜ
        if (isConstructing) {
          const totalDays =
            b.status === 'building'
              ? BASE_BUILDING_CATALOG[b.type].buildDays
              : getUpgradeCost(b.type, Math.max(0, b.level)).days;
          const daysLeft = Math.max(0, b.buildDaysRemaining ?? totalDays);
          const curCanh = useGameStore.getState().canhHour ?? 0;
          const box = new THREE.Box3().setFromObject(group);
          const ringY = elevY + Math.max(1.8, box.max.y - elevY) + 0.85;

          const ringCanvas = document.createElement('canvas');
          ringCanvas.width = 128;
          ringCanvas.height = 128;
          drawConstructionRingCanvas(ringCanvas, totalDays, daysLeft, curCanh, b.status === 'upgrading');
          const ringTex = new THREE.CanvasTexture(ringCanvas);
          ringTex.colorSpace = THREE.SRGBColorSpace;
          const ringMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(1.22, 1.22),
            new THREE.MeshBasicMaterial({ map: ringTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })
          );
          ringMesh.position.set(cx, ringY, cz);
          ringMesh.lookAt(camera.position);
          buildingsGroup.add(ringMesh);
          animatedBillboards.push(ringMesh);
          animatedProgressRings.push({
            canvas: ringCanvas,
            tex: ringTex,
            totalDays,
            daysLeft,
            isUpgrading: b.status === 'upgrading',
            lastCanh: curCanh,
          });
        }

        // Vật dụng trang trí & NPC hoạt động quanh công trình (chỉ sinh khi model người .glb đã sẵn sàng để tránh hiện dáng cũ)
        if (!isConstructing && isSoldierBaseReady()) {
          if (b.type === 'farm') {
            const farmer = createNpcGroup('farmer');
            farmer.position.set(cx + 0.8, 0.25, cz + 0.5);
            npcsGroup.add(farmer);
            animatedNpcs.push({ mesh: farmer, role: 'farmer', baseX: cx + 0.8, baseZ: cz + 0.5, phase: b.col });
          } else if (b.type === 'forge') {
            const smith = createNpcGroup('smith');
            smith.position.set(cx + 0.25, 0.14, cz + 0.72);
            npcsGroup.add(smith);
            animatedNpcs.push({ mesh: smith, role: 'smith', baseX: cx + 0.25, baseZ: cz + 0.72, phase: b.row });
            const woodpile = createDecorProp('woodpile');
            woodpile.position.set(cx - 1.05, 0.14, cz + 0.9);
            buildingsGroup.add(woodpile);
          } else if (b.type === 'barracks') {
            // Đạo cụ luyện binh đã được dựng chi tiết trực tiếp trong model 5x5 của trại
          } else if (b.type === 'main_hall') {
            const jar = createDecorProp('rain_jar');
            jar.position.set(cx + 2.0, 0.05, cz + 1.8);
            buildingsGroup.add(jar);
          }
        }

        // Thanh máu nếu bị tổn thương
        if (b.hp < b.maxHp) {
          const ratio = Math.max(0.05, b.hp / b.maxHp);
          const barBg = new THREE.Mesh(
            new THREE.PlaneGeometry(b.spanCols * 0.8, 0.14),
            new THREE.MeshBasicMaterial({ color: 0x1f2937, side: THREE.DoubleSide })
          );
          barBg.position.set(cx, 2.4, cz);
          barBg.lookAt(camera.position);
          buildingsGroup.add(barBg);

          const barFill = new THREE.Mesh(
            new THREE.PlaneGeometry(b.spanCols * 0.76 * ratio, 0.1),
            new THREE.MeshBasicMaterial({ color: enemy ? 0xef4444 : 0x22c55e, side: THREE.DoubleSide })
          );
          barFill.position.set(cx, 2.41, cz);
          barFill.lookAt(camera.position);
          buildingsGroup.add(barFill);
        }

        // Biển nổi chỉ dẫn trên công trình cần sửa chữa hoặc Nhà Chính cấp 0
        const badgeText = !enemy && b.status === 'active'
          ? (b.hp < b.maxHp ? '⚠ Cần Sửa Chữa' : b.type === 'main_hall' && b.level === 0 ? '★ Nâng Cấp Lv.1' : null)
          : null;
        if (badgeText) {
          const badgeCanvas = document.createElement('canvas');
          badgeCanvas.width = 256;
          badgeCanvas.height = 64;
          const bCtx = badgeCanvas.getContext('2d');
          if (bCtx) {
            bCtx.clearRect(0, 0, 256, 64);
            bCtx.fillStyle = b.hp < b.maxHp ? 'rgba(140, 45, 25, 0.92)' : 'rgba(180, 110, 14, 0.94)';
            bCtx.strokeStyle = '#fde68a';
            bCtx.lineWidth = 4;
            bCtx.beginPath();
            bCtx.roundRect(6, 8, 244, 48, 12);
            bCtx.fill();
            bCtx.stroke();
            bCtx.fillStyle = '#fffbeb';
            bCtx.font = 'bold 24px serif';
            bCtx.textAlign = 'center';
            bCtx.textBaseline = 'middle';
            bCtx.fillText(badgeText, 128, 34);
          }
          const badgeTex = new THREE.CanvasTexture(badgeCanvas);
          badgeTex.colorSpace = THREE.SRGBColorSpace;
          const badgeMesh = new THREE.Mesh(
            new THREE.PlaneGeometry(2.35, 0.58),
            new THREE.MeshBasicMaterial({ map: badgeTex, transparent: true, side: THREE.DoubleSide, depthWrite: false })
          );
          const badgeY = elevY + (b.type === 'main_hall' ? 3.55 : 2.95);
          badgeMesh.position.set(cx, badgeY, cz);
          badgeMesh.userData.baseY = badgeY;
          badgeMesh.userData.bobPhase = b.col + b.row;
          badgeMesh.lookAt(camera.position);
          buildingsGroup.add(badgeMesh);
          animatedBillboards.push(badgeMesh);
        }

        if (selId && b.id === selId) {
          const radius = Math.max(b.spanCols, b.spanRows) * 0.62;
          selectionRing.scale.set(radius, radius, 1);
          selectionRing.position.set(cx, 0.05, cz);
          selectionRing.visible = true;
        }
      }

      // Xây lưới ô vật cản & AABB công trình để binh lính đi vòng tránh công trình
      const solidGrid: boolean[][] = Array.from({ length: gridSize }, () => Array(gridSize).fill(false));
      for (const t of blockedTiles) {
        if (t.col >= 0 && t.col < gridSize && t.row >= 0 && t.row < gridSize) {
          solidGrid[t.row][t.col] = true;
        }
      }
      for (const b of currentLayout.buildings) {
        if (b.status === 'destroyed' || b.type === 'spike_trap' || b.type === 'road' || b.type === 'gate') continue;
        buildingAABBs.push({
          minX: b.col - half,
          maxX: b.col + b.spanCols - half,
          minZ: b.row - half,
          maxZ: b.row + b.spanRows - half,
        });
        for (let r = b.row; r < b.row + b.spanRows; r++) {
          for (let c = b.col; c < b.col + b.spanCols; c++) {
            if (r >= 0 && r < gridSize && c >= 0 && c < gridSize) {
              solidGrid[r][c] = true;
            }
          }
        }
      }

      const isCellFree = (c: number, r: number) =>
        c >= 1 && c < gridSize - 1 && r >= 1 && r < gridSize - 1 && !solidGrid[r][c];

      const nearestFreeCell = (col: number, row: number): { c: number; r: number } | null => {
        const sc = Math.max(1, Math.min(gridSize - 2, Math.round(col)));
        const sr = Math.max(1, Math.min(gridSize - 2, Math.round(row)));
        if (isCellFree(sc, sr)) return { c: sc, r: sr };
        for (let rad = 1; rad <= 6; rad++) {
          for (let dr = -rad; dr <= rad; dr++) {
            for (let dc = -rad; dc <= rad; dc++) {
              if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
              if (isCellFree(sc + dc, sr + dr)) return { c: sc + dc, r: sr + dr };
            }
          }
        }
        return null;
      };

      findWorldPath = (sx: number, sz: number, gx: number, gz: number) => {
        const start = nearestFreeCell(sx + half - 0.5, sz + half - 0.5);
        const goal = nearestFreeCell(gx + half - 0.5, gz + half - 0.5);
        if (!start || !goal) return [];
        if (start.c === goal.c && start.r === goal.r) {
          return [{ x: goal.c + 0.5 - half, z: goal.r + 0.5 - half }];
        }

        const total = gridSize * gridSize;
        const parent = new Int32Array(total).fill(-1);
        const visited = new Uint8Array(total);
        const queue: number[] = [];
        const startIdx = start.r * gridSize + start.c;
        const goalIdx = goal.r * gridSize + goal.c;
        visited[startIdx] = 1;
        queue.push(startIdx);

        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
          [1, 1],
          [1, -1],
          [-1, 1],
          [-1, -1],
        ];
        let head = 0;
        let found = false;
        while (head < queue.length) {
          const cur = queue[head++];
          if (cur === goalIdx) {
            found = true;
            break;
          }
          const cr = Math.floor(cur / gridSize);
          const cc = cur % gridSize;
          for (const [dc, dr] of dirs) {
            const nc = cc + dc;
            const nr = cr + dr;
            if (!isCellFree(nc, nr)) continue;
            if (dc !== 0 && dr !== 0 && (!isCellFree(cc + dc, cr) || !isCellFree(cc, cr + dr))) continue;
            const nIdx = nr * gridSize + nc;
            if (visited[nIdx]) continue;
            visited[nIdx] = 1;
            parent[nIdx] = cur;
            queue.push(nIdx);
          }
        }
        if (!found) return [];

        const pts: Array<{ x: number; z: number }> = [];
        let cur = goalIdx;
        while (cur !== -1 && cur !== startIdx) {
          const cr = Math.floor(cur / gridSize);
          const cc = cur % gridSize;
          pts.push({ x: cc + 0.5 - half, z: cr + 0.5 - half });
          cur = parent[cur];
        }
        pts.reverse();
        return pts;
      };

      // Tạo lộ trình tuần tra trên đường đất quanh làng (tránh hoàn toàn công trình)
      const mainHall = currentLayout.buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed');
      if (mainHall) {
        const anchors: Array<{ x: number; z: number }> = [];
        const mhFront = nearestFreeCell(mainHall.col + mainHall.spanCols / 2, mainHall.row + mainHall.spanRows + 0.5);
        if (mhFront) anchors.push({ x: mhFront.c + 0.5 - half, z: mhFront.r + 0.5 - half });

        for (const b of currentLayout.buildings) {
          if (b.id === mainHall.id || b.type === 'wall' || b.type === 'spike_trap' || b.status === 'destroyed') {
            continue;
          }
          const near = nearestFreeCell(b.col + b.spanCols / 2, b.row + b.spanRows + 0.5);
          if (near) anchors.push({ x: near.c + 0.5 - half, z: near.r + 0.5 - half });
        }

        if (anchors.length < 2) {
          const corners = [
            [mainHall.col + mainHall.spanCols + 1, mainHall.row + mainHall.spanRows + 1],
            [mainHall.col + mainHall.spanCols + 1, mainHall.row - 2],
            [mainHall.col - 2, mainHall.row - 2],
            [mainHall.col - 2, mainHall.row + mainHall.spanRows + 1],
          ];
          for (const [cc, rr] of corners) {
            const p = nearestFreeCell(cc, rr);
            if (p) anchors.push({ x: p.c + 0.5 - half, z: p.r + 0.5 - half });
          }
        }

        const waypoints: Array<{ x: number; z: number }> = [];
        for (let i = 0; i < anchors.length; i++) {
          const from = anchors[i];
          const to = anchors[(i + 1) % anchors.length];
          const seg = findWorldPath(from.x, from.z, to.x, to.z);
          for (const pt of seg) {
            const prev = waypoints[waypoints.length - 1];
            if (!prev || Math.hypot(pt.x - prev.x, pt.z - prev.z) > 0.2) {
              waypoints.push(pt);
            }
          }
        }
        walkableSpots = waypoints.length > 0 ? waypoints : anchors;

        if (waypoints.length >= 2) {
          const segLengths: number[] = [];
          let totalLength = 0;
          for (let i = 0; i < waypoints.length; i++) {
            const a = waypoints[i];
            const b = waypoints[(i + 1) % waypoints.length];
            const len = Math.max(0.1, Math.hypot(b.x - a.x, b.z - a.z));
            segLengths.push(len);
            totalLength += len;
          }

          const squadSlots = [
            { r: 0, b: 0 },
            { r: -0.28, b: 0.85 },
            { r: 0.28, b: 0.85 },
            { r: -0.28, b: 1.7 },
            { r: 0.28, b: 1.7 },
          ];
          const samplePath = (distAlong: number) => {
            const dWrapped = ((distAlong % totalLength) + totalLength) % totalLength;
            let rem = dWrapped;
            let idx = 0;
            while (idx < segLengths.length - 1 && rem > segLengths[idx]) {
              rem -= segLengths[idx];
              idx++;
            }
            const a = waypoints[idx];
            const b = waypoints[(idx + 1) % waypoints.length];
            const segLen = segLengths[idx];
            const frac = rem / segLen;
            const dirX = (b.x - a.x) / segLen;
            const dirZ = (b.z - a.z) / segLen;
            return {
              x: a.x + (b.x - a.x) * frac,
              z: a.z + (b.z - a.z) * frac,
              dirX,
              dirZ,
            };
          };
          // Số đoàn tuần tra phụ thuộc trực tiếp vào số Trại Luyện Binh đang hoạt động (0 trại = 0 đoàn tuần tra)
          const activeBarracksCount = currentLayout.buildings.filter(
            (b) => b.type === 'barracks' && b.status === 'active'
          ).length;
          const squadCount = Math.min(4, activeBarracksCount);
          if (isSoldierBaseReady() && squadCount > 0) {
            for (let sq = 0; sq < squadCount; sq++) {
              const startDist = (sq * totalLength) / squadCount;
              const members = squadSlots.map((slot, idx) => {
                const m = createNpcGroup('guard');
                const p0 = samplePath(startDist + totalLength - slot.b);
                const rightX = -p0.dirZ;
                const rightZ = p0.dirX;
                m.position.set(p0.x + rightX * slot.r, 0.02, p0.z + rightZ * slot.r);
                m.rotation.y = Math.atan2(p0.dirX, p0.dirZ);
                npcsGroup.add(m);
                return {
                  mesh: m,
                  offsetRight: slot.r,
                  offsetBack: slot.b,
                  walkPhase: idx * 0.35 + sq * 1.1,
                };
              });
              patrolSquads.push({ waypoints, segLengths, totalLength, distance: startDist, members });
            }
          }
        }

        // Số dân đi lại trong căn cứ phụ thuộc trực tiếp vào số Nhà Dân đang hoạt động (2 dân / nhà dân)
        const activeHouses = currentLayout.buildings.filter(
          (b) => b.type === 'house' && b.status === 'active'
        );
        if (isSoldierBaseReady() && activeHouses.length > 0 && walkableSpots.length > 0) {
          const wanderCount = Math.min(14, activeHouses.length * 2);
          for (let i = 0; i < wanderCount; i++) {
            const home = activeHouses[i % activeHouses.length];
            const homeFront = nearestFreeCell(home.col + home.spanCols / 2, home.row + home.spanRows + 0.5);
            const startWp = homeFront
              ? { x: homeFront.c + 0.5 - half, z: homeFront.r + 0.5 - half }
              : walkableSpots[(i * 3) % walkableSpots.length] || { x: 0, z: 0 };
            const goalWp = walkableSpots[(i * 3 + 5) % walkableSpots.length] || startWp;
            const stroller = createNpcGroup('soldier_unarmed');
            stroller.position.set(startWp.x, 0.02, startWp.z);
            npcsGroup.add(stroller);
            animatedNpcs.push({
              mesh: stroller,
              role: 'soldier_unarmed',
              baseX: startWp.x,
              baseZ: startWp.z,
              phase: i * 1.7,
              path: findWorldPath(startWp.x, startWp.z, goalWp.x, goalWp.z),
              pathIdx: 0,
              pauseUntil: 0,
              walkPhase: i * 0.5,
            });
          }
        }
      }

      if (!selId && !selectedUnitIdRef.current) {
        selectionRing.visible = false;
      }
    };

    const unitVisuals = new Map<
      string,
      { group: THREE.Group; targetX: number; targetZ: number; isMoving: boolean; phase: number }
    >();

    const syncUnits = () => {
      if (!isSoldierBaseReady()) return;
      const list = unitsRef.current;
      const selU = selectedUnitIdRef.current;
      const activeIds = new Set<string>();

      for (const u of list) {
        if (u.hp <= 0 || u.soldiers <= 0) continue;
        activeIds.add(u.id);
        const wx = u.x - half;
        const wz = u.z - half;
        const existing = unitVisuals.get(u.id);

        if (existing) {
          const dx = wx - existing.targetX;
          const dz = wz - existing.targetZ;
          const dist = Math.hypot(dx, dz);
          existing.isMoving = dist > 0.002;
          if (existing.isMoving) {
            existing.group.rotation.y = Math.atan2(dx, dz);
          }
          existing.targetX = wx;
          existing.targetZ = wz;
        } else {
          const unitMesh = createUnitGroup(u.unitType, u.faction);
          unitMesh.position.set(wx, 0, wz);
          unitsGroup.add(unitMesh);
          unitVisuals.set(u.id, {
            group: unitMesh,
            targetX: wx,
            targetZ: wz,
            isMoving: false,
            phase: (u.x + u.z) * 1.7,
          });
        }

        if (selU && u.id === selU) {
          selectionRing.scale.set(0.85, 0.85, 1);
          selectionRing.position.set(wx, 0.06, wz);
          selectionRing.visible = true;
        }
      }

      for (const [id, vis] of unitVisuals.entries()) {
        if (!activeIds.has(id)) {
          unitsGroup.remove(vis.group);
          unitVisuals.delete(id);
        }
      }
    };

    sceneRefs.current = {
      buildingsGroup,
      unitsGroup,
      envGroup,
      previewBox,
      previewModelHolder,
      syncPreviewModel,
      selectionRing,
      buildGridGroup,
      syncBuildings,
      syncUnits,
    };

    syncBuildings();
    syncUnits();

    void preloadSoldierBaseModel();
    const unsubSoldierBase = onSoldierBaseLoaded(() => {
      syncBuildings();
      for (const [id, vis] of unitVisuals.entries()) {
        unitsGroup.remove(vis.group);
        unitVisuals.delete(id);
      }
      syncUnits();
    });

    // Raycaster trên 1 mặt phẳng duy nhất (O(1) grid lookup), cache rect & coalesce 1 lần/frame
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const domEl = renderer.domElement;
    let cachedRect = domEl.getBoundingClientRect();
    let downX = 0;
    let downY = 0;
    let isPointerDown = false;
    let isDraggingView = false;
    let pendingPointer: { clientX: number; clientY: number } | null = null;
    let lastHoverCol = Number.NaN;
    let lastHoverRow = Number.NaN;

    const getCellFromPointer = (clientX: number, clientY: number) => {
      if (cachedRect.width <= 0 || cachedRect.height <= 0) {
        cachedRect = domEl.getBoundingClientRect();
      }
      if (cachedRect.width <= 0 || cachedRect.height <= 0) return null;
      pointer.x = ((clientX - cachedRect.left) / cachedRect.width) * 2 - 1;
      pointer.y = -((clientY - cachedRect.top) / cachedRect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObject(groundPlane, false);
      if (hits.length === 0) return null;
      const pt = hits[0].point;
      const col = Math.floor(pt.x + half);
      const row = Math.floor(pt.z + half);
      return { col, row, wx: pt.x, wz: pt.z };
    };

    const emitHoverCell = (cell: { col: number; row: number } | null) => {
      const nextCol = cell ? cell.col : Number.NaN;
      const nextRow = cell ? cell.row : Number.NaN;
      if (
        (Number.isNaN(nextCol) && Number.isNaN(lastHoverCol)) ||
        (nextCol === lastHoverCol && nextRow === lastHoverRow)
      ) {
        return;
      }
      lastHoverCol = nextCol;
      lastHoverRow = nextRow;
      onHoverCellRef.current?.(cell ? { col: cell.col, row: cell.row } : null);
    };

    const processHoverAt = (clientX: number, clientY: number) => {
      const cell = getCellFromPointer(clientX, clientY);
      emitHoverCell(cell);

      const preview = placementPreviewRef.current;
      if (preview && cell) {
        syncPreviewModel(preview);
        const valid = preview.canPlaceAt(cell.col, cell.row);
        const px = cell.col + preview.spanCols / 2 - half;
        const pz = cell.row + preview.spanRows / 2 - half;
        const groundElev = getThanhHoaElevationAtWorld(px, pz, basePctX, basePctY);
        const py = groundElev + 0.18;
        previewBox.visible = true;
        previewBox.scale.set(preview.spanCols, 1, preview.spanRows);
        previewBox.position.set(px, py, pz);
        (previewBox.material as THREE.MeshBasicMaterial).color.setHex(valid ? 0x22c55e : 0xef4444);

        previewModelHolder.visible = true;
        previewModelHolder.position.set(px, groundElev + 0.02, pz);
        previewModelHolder.rotation.y = -((preview.rotation ?? 0) * Math.PI) / 2;

        forestHighlightGroup.visible = false;
        treeHighlightRing.visible = false;
        domEl.style.cursor = '';
      } else {
        previewBox.visible = false;
        previewModelHolder.visible = false;
        if (cell) {
          const currentBushes = useGameStore.getState().bushes?.[layoutRef.current.cityId] ?? [];
          const bushHit = currentBushes.find((b) => Math.hypot(b.wx - cell.wx, b.wz - cell.wz) < 1.25);
          if (bushHit && !activeWorkKeys.has(bushHit.id)) {
            const by = getThanhHoaElevationAtWorld(bushHit.wx, bushHit.wz, basePctX, basePctY);
            treeHighlightRing.position.set(bushHit.wx, by + 0.16, bushHit.wz);
            treeHighlightRing.visible = true;
            forestHighlightGroup.visible = false;
            domEl.style.cursor = 'pointer';
            return;
          }
          const treeHit = thanhHoaWorld.findPlainsTreeAt(cell.wx, cell.wz, 1.75);
          if (treeHit && !activeWorkKeys.has(treeHit.key)) {
            treeHighlightRing.position.set(treeHit.wx, treeHit.elev + 0.18, treeHit.wz);
            treeHighlightRing.visible = true;
            forestHighlightGroup.visible = false;
            domEl.style.cursor = 'pointer';
            return;
          }
          const forestHit = thanhHoaWorld.getForestCellAt(cell.wx, cell.wz);
          if (forestHit && !activeWorkKeys.has(forestHit.key)) {
            forestHighlightGroup.position.set(forestHit.wx, forestHit.elev + 0.24, forestHit.wz);
            forestHighlightGroup.visible = true;
            treeHighlightRing.visible = false;
            domEl.style.cursor = 'pointer';
            return;
          }
        }
        forestHighlightGroup.visible = false;
        treeHighlightRing.visible = false;
        domEl.style.cursor = '';
      }
    };

    const HOLD_MOVE_DURATION_MS = 550;
    const HOLD_SHOW_DELAY_MS = 110;
    let holdBuildingTarget: BaseBuilding | null = null;
    let holdStartMs = 0;
    let holdScreenX = 0;
    let holdScreenY = 0;
    let holdRafId = 0;
    let didTriggerHoldMove = false;

    const cancelHoldMove = () => {
      holdBuildingTarget = null;
      if (holdRafId) {
        cancelAnimationFrame(holdRafId);
        holdRafId = 0;
      }
      setHoldIndicator(null);
    };

    const tickHoldMove = (now: number) => {
      if (!holdBuildingTarget || !isPointerDown || isDraggingView) {
        cancelHoldMove();
        return;
      }
      const elapsed = now - holdStartMs;
      if (elapsed >= HOLD_MOVE_DURATION_MS) {
        const picked = holdBuildingTarget;
        didTriggerHoldMove = true;
        cancelHoldMove();
        onHoldMoveBuildingRef.current?.(picked);
        return;
      }
      if (elapsed >= HOLD_SHOW_DELAY_MS) {
        const progress = Math.min(1, (elapsed - HOLD_SHOW_DELAY_MS) / (HOLD_MOVE_DURATION_MS - HOLD_SHOW_DELAY_MS));
        setHoldIndicator({
          x: holdScreenX,
          y: holdScreenY,
          progress,
          label: `Giữ để di dời ${BASE_BUILDING_CATALOG[holdBuildingTarget.type]?.shortName ?? 'công trình'}`,
        });
      }
      holdRafId = requestAnimationFrame(tickHoldMove);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (isPointerDown && !isDraggingView) {
        if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) {
          isDraggingView = true;
          cancelHoldMove();
        }
      }
      if (isDraggingView && !placementPreviewRef.current) {
        pendingPointer = null;
        return;
      }
      pendingPointer = { clientX: e.clientX, clientY: e.clientY };
    };

    const handlePointerDown = (e: PointerEvent) => {
      cachedRect = domEl.getBoundingClientRect();
      downX = e.clientX;
      downY = e.clientY;
      isPointerDown = true;
      isDraggingView = false;
      didTriggerHoldMove = false;
      cancelHoldMove();

      // Trong chế độ xây dựng: nhấn giữ chuột trái (~0.55s) lên công trình có tín hiệu vòng tròn mới nhấc để di dời
      if (e.button === 0 && canHoldMoveBuildingsRef.current && !placementPreviewRef.current) {
        const tutFocus = useUIStore.getState().tutorialCameraFocus;
        if (!tutFocus?.lockCamera) {
          const cell = getCellFromPointer(e.clientX, e.clientY);
          if (cell) {
            const hitB =
              layoutRef.current.buildings.find(
                (b) =>
                  b.status !== 'destroyed' &&
                  cell.col >= b.col &&
                  cell.col < b.col + b.spanCols &&
                  cell.row >= b.row &&
                  cell.row < b.row + b.spanRows
              ) || null;
            if (hitB) {
              holdBuildingTarget = hitB;
              holdStartMs = performance.now();
              holdScreenX = e.clientX;
              holdScreenY = e.clientY;
              holdRafId = requestAnimationFrame(tickHoldMove);
            }
          }
        }
      }
    };

    const handlePointerCancelOrLeave = () => {
      isPointerDown = false;
      isDraggingView = false;
      pendingPointer = null;
      cancelHoldMove();
    };

    const dispatchForestWork = (
      kind: 'chop_tree' | 'clear_forest' | 'clear_bush',
      key: string,
      targetX: number,
      targetZ: number,
      bushId?: string,
    ) => {
      if (activeWorkKeys.has(key)) return;
      const needed = kind === 'clear_forest' ? 5 : 1;
      const currentTroops = useGameStore.getState().resources.troops;
      if (currentTroops < needed) {
        notify.warning(
          kind === 'clear_forest'
            ? 'Cần ít nhất 5 lính để phái đi khai hoang ô rừng!'
            : 'Cần ít nhất 1 lính để phái đi chặt cây!'
        );
        return;
      }

      // Lính xuất phát từ Nhà Dân thay vì Nhà Chính
      const house = layoutRef.current.buildings.find(
        (b) => b.type === 'house' && b.status !== 'destroyed'
      );
      const spawnX = house ? house.col + house.spanCols / 2 - half : 0;
      const spawnZ = house ? house.row + house.spanRows / 2 - half + (house.spanRows / 2 + 0.6) : 0;

      // Tìm cổng thành gần hướng mục tiêu nhất để lính đi qua cổng (nếu mục tiêu ở ngoài thành)
      const isOutsideBase = Math.abs(targetX) > 13.5 || Math.abs(targetZ) > 13.5;
      let gateIndex = -1;
      if (isOutsideBase) {
        let bestGateScore = Infinity;
        animatedGates.forEach((g, idx) => {
          const d = Math.hypot(g.wx - spawnX, g.wz - spawnZ) + Math.hypot(targetX - g.wx, targetZ - g.wz);
          if (d < bestGateScore) {
            bestGateScore = d;
            gateIndex = idx;
          }
        });
      }

      let gateInnerX = spawnX;
      let gateInnerZ = spawnZ;
      let gateOuterX = spawnX;
      let gateOuterZ = spawnZ;
      if (gateIndex >= 0) {
        const g = animatedGates[gateIndex];
        const gl = Math.max(0.01, Math.hypot(g.wx, g.wz));
        const nx = g.wx / gl;
        const nz = g.wz / gl;
        gateInnerX = g.wx - nx * 1.25;
        gateInnerZ = g.wz - nz * 1.25;
        gateOuterX = g.wx + nx * 1.35;
        gateOuterZ = g.wz + nz * 1.35;
      }

      const pathToGate =
        gateIndex >= 0 ? findWorldPath(spawnX, spawnZ, gateInnerX, gateInnerZ) : [];
      // LUÔN tìm đường vòng né công trình & tường thành cho mọi bụi cây/cây (cả trong lẫn ngoài thành!)
      const pathToTarget =
        gateIndex >= 0
          ? findWorldPath(gateOuterX, gateOuterZ, targetX, targetZ)
          : findWorldPath(spawnX, spawnZ, targetX, targetZ);
      const pathToBase =
        gateIndex >= 0
          ? findWorldPath(gateInnerX, gateInnerZ, spawnX, spawnZ)
          : findWorldPath(targetX, targetZ, spawnX, spawnZ);

      activeWorkKeys.add(key);
      const soldiers: ForestWorkSquad['soldiers'] = [];
      for (let i = 0; i < needed; i++) {
        const g = createUnitGroup('swordsman', 'lam_son');
        const angle = (i / needed) * Math.PI * 2;
        const radius = needed === 1 ? 0.38 : 0.65 + (i % 2) * 0.35;
        const ox = Math.cos(angle) * radius;
        const oz = Math.sin(angle) * radius;
        const sx = spawnX + ox * 0.3;
        const sz = spawnZ + oz * 0.3;
        g.position.set(sx, getThanhHoaElevationAtWorld(sx, sz, basePctX, basePctY), sz);
        workGroup.add(g);
        soldiers.push({ group: g, offsetX: ox, offsetZ: oz, phase: i * 0.7, pathIdx: 0, stuckTime: 0 });
      }

      workSquads.push({
        key,
        kind,
        bushId,
        spawnX,
        spawnZ,
        targetX,
        targetZ,
        gateIndex,
        gateInnerX,
        gateInnerZ,
        gateOuterX,
        gateOuterZ,
        pathToGate,
        pathToTarget,
        pathToBase,
        state: gateIndex >= 0 ? 'to_gate' : 'to_target',
        workElapsed: 0,
        workDuration: kind === 'clear_forest' ? 4.8 : kind === 'clear_bush' ? 2.0 : 2.8,
        soldiers,
      });

      forestHighlightGroup.visible = false;
      treeHighlightRing.visible = false;
      notify.info(
        kind === 'clear_forest'
          ? 'Đã phái 5 lính từ nhà dân đi khai hoang ô rừng!'
          : kind === 'clear_bush'
          ? 'Đã phái 1 lính đi dọn bụi cây!'
          : 'Đã phái 1 lính từ nhà dân đi chặt cây!'
      );
    };

    const handlePointerUp = (e: PointerEvent) => {
      isPointerDown = false;
      isDraggingView = false;
      cancelHoldMove();
      if (didTriggerHoldMove) {
        didTriggerHoldMove = false;
        return;
      }
      const dist = Math.hypot(e.clientX - downX, e.clientY - downY);
      if (dist > 6) return; // Đang xoay camera, không tính là click

      const cell = getCellFromPointer(e.clientX, e.clientY);
      if (!cell) return;

      const hitBuilding =
        layoutRef.current.buildings.find(
          (b) =>
            b.status !== 'destroyed' &&
            cell.col >= b.col &&
            cell.col < b.col + b.spanCols &&
            cell.row >= b.row &&
            cell.row < b.row + b.spanRows
        ) || null;

      // Khi đang khóa hướng dẫn vào một công trình cụ thể, chặn bấm nhầm sang công trình khác / cây / bụi / đất
      const tutFocus = useUIStore.getState().tutorialCameraFocus;
      if (tutFocus?.lockCamera && tutFocus.buildingType) {
        if (!hitBuilding || hitBuilding.type !== tutFocus.buildingType) {
          return;
        }
        onClickCellRef.current?.(cell.col, cell.row, hitBuilding, null);
        return;
      }

      const hitUnit =
        unitsRef.current.find(
          (u) =>
            u.hp > 0 &&
            u.soldiers > 0 &&
            Math.hypot(u.x - (cell.col + 0.5), u.z - (cell.row + 0.5)) <= 0.9
        ) || null;

      const activeRegionView = useUIStore.getState().activeRegion3D;
      const gs = useGameStore.getState();
      const canInteractBaseEnv =
        !isEnemyRef.current &&
        activeRegionView?.mode === 'base_build' &&
        activeRegionView.cityId === layoutRef.current.cityId &&
        !gs.activeSiegeBattle &&
        !gs.activeAmbushBattle &&
        !gs.activeDefenseBattle;

      if (canInteractBaseEnv && !placementPreviewRef.current && !hitBuilding && !hitUnit) {
        if (refugeeCrowdPos) {
          const dRef = Math.hypot(cell.wx - refugeeCrowdPos.x, cell.wz - refugeeCrowdPos.z);
          if (dRef <= 2.6) {
            const southGate = layoutRef.current.buildings.find(
              (b) => b.type === 'gate' && b.status !== 'destroyed'
            );
            if (southGate) {
              onClickCellRef.current?.(southGate.col, southGate.row, southGate, null);
            }
            return;
          }
        }
        const currentBushes = gs.bushes?.[layoutRef.current.cityId] ?? [];
        const bushHit = currentBushes.find((b) => Math.hypot(b.wx - cell.wx, b.wz - cell.wz) < 1.25);
        if (bushHit) {
          dispatchForestWork('clear_bush', bushHit.id, bushHit.wx, bushHit.wz, bushHit.id);
          return;
        }
        const treeHit = thanhHoaWorld.findPlainsTreeAt(cell.wx, cell.wz, 1.75);
        if (treeHit) {
          dispatchForestWork('chop_tree', treeHit.key, treeHit.wx, treeHit.wz);
          return;
        }
        const forestHit = thanhHoaWorld.getForestCellAt(cell.wx, cell.wz);
        if (forestHit) {
          dispatchForestWork('clear_forest', forestHit.key, forestHit.wx, forestHit.wz);
          return;
        }
      }

      onClickCellRef.current?.(cell.col, cell.row, hitBuilding, hitUnit);
    };

    const handleWheel = (e: WheelEvent) => {
      const preview = placementPreviewRef.current;
      if (!preview) return;
      e.preventDefault();
      e.stopPropagation();
      preview.onRotate(e.deltaY > 0 ? 1 : -1);
    };

    domEl.addEventListener('pointermove', handlePointerMove);
    domEl.addEventListener('pointerdown', handlePointerDown);
    domEl.addEventListener('pointerup', handlePointerUp);
    domEl.addEventListener('pointercancel', handlePointerCancelOrLeave);
    domEl.addEventListener('pointerleave', handlePointerCancelOrLeave);
    domEl.addEventListener('wheel', handleWheel, { passive: false, capture: true });

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / Math.max(1, container.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
      cachedRect = domEl.getBoundingClientRect();
    };
    window.addEventListener('resize', handleResize);

    let rafId = 0;
    let lastTime = performance.now();
    let sceneReadyNotified = false;
    let lastFogTintHex = -1;
    let lastNightFactor = -1;

    type TutPhase = 'idle' | 'zoom_out' | 'pan_zoom_in' | 'locked' | 'release_zoom_out';
    let prevTutBuildingType: BaseBuilding['type'] | null = null;
    let tutPhase: TutPhase = 'idle';
    let tutPhaseTimer = 0;
    const tutTargetPos = new THREE.Vector3();
    const tutGoalTarget = new THREE.Vector3();
    const tutGoalCamPos = new THREE.Vector3();
    const tutZoomOutCamPos = new THREE.Vector3();
    const tutAnchorVec = new THREE.Vector3();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (pendingPointer) {
        const pt = pendingPointer;
        pendingPointer = null;
        processHoverAt(pt.clientX, pt.clientY);
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Hiệu ứng camera hướng dẫn tân thủ: zoom in, khóa xoay/kéo, zoom out chuyển công trình
      const tutFocus = useUIStore.getState().tutorialCameraFocus;
      const nextTutType = tutFocus?.buildingType ?? null;
      const tutBuilding = nextTutType
        ? layoutRef.current.buildings.find((bb) => bb.type === nextTutType && bb.status !== 'destroyed') ?? null
        : null;

      if (nextTutType !== prevTutBuildingType) {
        if (nextTutType && tutBuilding) {
          const wx = tutBuilding.col + tutBuilding.spanCols / 2 - half;
          const wz = tutBuilding.row + tutBuilding.spanRows / 2 - half;
          tutGoalTarget.set(wx, 0, wz);
          tutGoalCamPos.set(wx + 9.5, 11.5, wz + 11.5);
          if (prevTutBuildingType !== null) {
            tutZoomOutCamPos.set(controls.target.x + 16, 18, controls.target.z + 20);
            tutPhase = 'zoom_out';
            tutPhaseTimer = 0.42;
          } else {
            tutPhase = 'pan_zoom_in';
            tutPhaseTimer = 0.65;
          }
        } else if (prevTutBuildingType !== null) {
          tutZoomOutCamPos.set(controls.target.x + 16, 18, controls.target.z + 20);
          tutPhase = 'release_zoom_out';
          tutPhaseTimer = 0.45;
        }
        prevTutBuildingType = nextTutType;
      } else if (nextTutType && tutBuilding) {
        const wx = tutBuilding.col + tutBuilding.spanCols / 2 - half;
        const wz = tutBuilding.row + tutBuilding.spanRows / 2 - half;
        tutGoalTarget.set(wx, 0, wz);
        tutGoalCamPos.set(wx + 9.5, 11.5, wz + 11.5);
      }

      const isAnimatingTutCam =
        tutPhase === 'zoom_out' || tutPhase === 'pan_zoom_in' || tutPhase === 'release_zoom_out';
      controls.enabled = !(tutFocus?.lockCamera && nextTutType !== null) && !isAnimatingTutCam;

      if (tutPhase === 'zoom_out') {
        tutPhaseTimer -= dt;
        camera.position.lerp(tutZoomOutCamPos, Math.min(1, dt * 7.5));
        if (tutPhaseTimer <= 0) {
          tutPhase = 'pan_zoom_in';
          tutPhaseTimer = 0.65;
        }
      } else if (tutPhase === 'pan_zoom_in') {
        tutPhaseTimer -= dt;
        const alpha = Math.min(1, dt * 6.5);
        controls.target.lerp(tutGoalTarget, alpha);
        camera.position.lerp(tutGoalCamPos, alpha);
        if (tutPhaseTimer <= 0) {
          controls.target.copy(tutGoalTarget);
          camera.position.copy(tutGoalCamPos);
          tutPhase = 'locked';
        }
      } else if (tutPhase === 'locked' && tutFocus?.lockCamera && nextTutType) {
        const alpha = Math.min(1, dt * 8);
        controls.target.lerp(tutGoalTarget, alpha);
        camera.position.lerp(tutGoalCamPos, alpha);
      } else if (tutPhase === 'release_zoom_out') {
        tutPhaseTimer -= dt;
        camera.position.lerp(tutZoomOutCamPos, Math.min(1, dt * 6.5));
        if (tutPhaseTimer <= 0) {
          tutPhase = 'idle';
        }
      }

      controls.update();

      // Giới hạn camera chỉ di chuyển trong phạm vi khu vực Thanh Hóa
      const b = thanhHoaWorld.bounds;
      const clampedX = Math.max(b.minX, Math.min(b.maxX, controls.target.x));
      const clampedZ = Math.max(b.minZ, Math.min(b.maxZ, controls.target.z));
      if (clampedX !== controls.target.x || clampedZ !== controls.target.z) {
        camera.position.x += clampedX - controls.target.x;
        camera.position.z += clampedZ - controls.target.z;
        controls.target.x = clampedX;
        controls.target.z = clampedZ;
      }

      const t = now * 0.002;
      for (const flag of animatedFlags) {
        const pos = flag.geometry.getAttribute('position');
        const fw = (flag.geometry.userData.flagWidth as number | undefined) ?? 1.22;
        const halfFw = fw / 2;
        for (let i = 0; i < pos.count; i++) {
          const fx = pos.getX(i);
          const fy = pos.getY(i);
          const u = (fx + halfFw) / fw;
          pos.setZ(i, Math.sin(u * 6.2 - t * 2.4 + fy * 1.6) * 0.085 * u);
        }
        pos.needsUpdate = true;
      }
      for (const water of animatedWaters) {
        const pos = water.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const wx = pos.getX(i);
          const wy = pos.getY(i);
          const r = Math.hypot(wx, wy);
          pos.setZ(i, Math.sin(r * 28 - t * 3.2) * 0.009);
        }
        pos.needsUpdate = true;
      }
      // Lúa đung đưa tự nhiên bằng vertex shader (applyRiceWindShader) thông qua updateNightLighting(nightFactor, t),
      // không xoay cả khối mesh làm trồi sụt gốc lúa hay thúng phơi thóc.
      void animatedRices;

      for (const bb of animatedBillboards) {
        if (typeof bb.userData.baseY === 'number') {
          const ph = (bb.userData.bobPhase as number | undefined) ?? 0;
          bb.position.y = bb.userData.baseY + Math.sin(t * 2.4 + ph) * 0.12;
        }
        bb.lookAt(camera.position);
      }

      // Nhấp nháy nhẹ nhàng model 3D xem trước khi đặt mới / di dời công trình
      if (previewModelHolder.visible && previewModelMaterials.length > 0) {
        const blink = 0.46 + 0.34 * (0.5 + 0.5 * Math.sin(now * 0.0032));
        for (const m of previewModelMaterials) {
          m.opacity = blink;
        }
      }

      const pushOutOfBuildings = (pos: THREE.Vector3, radius: number) => {
        for (const box of buildingAABBs) {
          const nearX = Math.max(box.minX, Math.min(box.maxX, pos.x));
          const nearZ = Math.max(box.minZ, Math.min(box.maxZ, pos.z));
          const dx = pos.x - nearX;
          const dz = pos.z - nearZ;
          const dSq = dx * dx + dz * dz;
          if (dSq < radius * radius) {
            if (dSq > 1e-6) {
              const d = Math.sqrt(dSq);
              pos.x = nearX + (dx / d) * radius;
              pos.z = nearZ + (dz / d) * radius;
            } else {
              // Bên trong AABB: đẩy ra cạnh gần nhất
              const dL = Math.abs(pos.x - box.minX);
              const dR = Math.abs(box.maxX - pos.x);
              const dT = Math.abs(pos.z - box.minZ);
              const dB = Math.abs(box.maxZ - pos.z);
              const m = Math.min(dL, dR, dT, dB);
              if (m === dL) pos.x = box.minX - radius;
              else if (m === dR) pos.x = box.maxX + radius;
              else if (m === dT) pos.z = box.minZ - radius;
              else pos.z = box.maxZ + radius;
            }
          }
        }
      };

      const squadSoldiers: THREE.Group[] = [];

      // Các đoàn tuần tra (mỗi Trại Luyện Binh 1 đoàn 5 lính) bám sát đường đi BFS theo hàng đôi gọn gàng
      for (const squad of patrolSquads) {
        if (squad.waypoints.length < 2) continue;
        squad.distance = (squad.distance + dt * 0.62) % squad.totalLength;
        for (const member of squad.members) {
          const prevX = member.mesh.position.x;
          const prevZ = member.mesh.position.z;
          const dMember =
            (((squad.distance - member.offsetBack) % squad.totalLength) + squad.totalLength) %
            squad.totalLength;
          let rem = dMember;
          let segIdx = 0;
          while (segIdx < squad.segLengths.length - 1 && rem > squad.segLengths[segIdx]) {
            rem -= squad.segLengths[segIdx];
            segIdx++;
          }
          const a = squad.waypoints[segIdx];
          const b = squad.waypoints[(segIdx + 1) % squad.waypoints.length];
          const segLen = squad.segLengths[segIdx];
          const frac = rem / segLen;
          const dirX = (b.x - a.x) / segLen;
          const dirZ = (b.z - a.z) / segLen;
          const rightX = -dirZ;
          const rightZ = dirX;
          const targetX = a.x + (b.x - a.x) * frac + rightX * member.offsetRight;
          const targetZ = a.z + (b.z - a.z) * frac + rightZ * member.offsetRight;

          // Làm mượt chuyển hướng ở góc cua để chân vẫn bước tự nhiên
          const dx = targetX - prevX;
          const dz = targetZ - prevZ;
          const dist = Math.hypot(dx, dz);
          const step = Math.min(dist, dt * 0.78);
          if (step > 0.0001 && dist > 0.0001) {
            member.mesh.position.x = prevX + (dx / dist) * step;
            member.mesh.position.z = prevZ + (dz / dist) * step;
            member.mesh.rotation.y = Math.atan2(dirX, dirZ);
          }
          pushOutOfBuildings(member.mesh.position, 0.28);
          const actualDs = Math.hypot(member.mesh.position.x - prevX, member.mesh.position.z - prevZ);
          const scale = Math.max(0.3, member.mesh.scale.x);
          member.walkPhase += actualDs / (0.68 * scale);
          animateSoldierWalk(member.mesh, member.walkPhase, actualDs > 0.0003);
          squadSoldiers.push(member.mesh);
        }
      }

      const wanderers: Array<{ npc: (typeof animatedNpcs)[number]; prevX: number; prevZ: number }> = [];
      for (const npc of animatedNpcs) {
        if (npc.role === 'soldier_unarmed') {
          const prevX = npc.mesh.position.x;
          const prevZ = npc.mesh.position.z;
          if (now < (npc.pauseUntil ?? 0)) {
            animateSoldierWalk(npc.mesh, npc.walkPhase ?? 0, false);
            wanderers.push({ npc, prevX, prevZ });
            continue;
          }
          const path = npc.path ?? [];
          const idx = npc.pathIdx ?? 0;
          if (idx >= path.length) {
            npc.pauseUntil = now + 1800 + ((npc.phase * 700) % 1800);
            if (walkableSpots.length > 0) {
              const pickIdx = Math.floor((now * 0.017 + npc.phase * 5.3) % walkableSpots.length);
              const goal = walkableSpots[pickIdx];
              npc.path = findWorldPath(prevX, prevZ, goal.x, goal.z);
              npc.pathIdx = 0;
              npc.stuckTime = 0;
            }
            animateSoldierWalk(npc.mesh, npc.walkPhase ?? 0, false);
            wanderers.push({ npc, prevX, prevZ });
            continue;
          }
          const wp = path[idx];
          let dx = wp.x - prevX;
          let dz = wp.z - prevZ;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.16) {
            npc.pathIdx = idx + 1;
          } else {
            // Lái né sang ngang nếu phía trước có binh lính khác để không đâm đầu dậm chân tại chỗ
            let steerX = dx / dist;
            let steerZ = dz / dist;
            const others = [...squadSoldiers, ...wanderers.map((w) => w.npc.mesh)];
            for (const other of others) {
              if (other === npc.mesh) continue;
              const ox = other.position.x - prevX;
              const oz = other.position.z - prevZ;
              const od = Math.hypot(ox, oz);
              if (od > 0.01 && od < 0.9) {
                const dot = (ox / od) * steerX + (oz / od) * steerZ;
                if (dot > 0.1) {
                  // Né vuông góc về phía trống
                  const cross = steerX * oz - steerZ * ox;
                  const side = cross >= 0 ? -1 : 1;
                  const avoid = ((0.9 - od) / 0.9) * 1.1;
                  steerX += -steerZ * side * avoid;
                  steerZ += steerX * side * avoid;
                }
              }
            }
            const sLen = Math.max(0.001, Math.hypot(steerX, steerZ));
            steerX /= sLen;
            steerZ /= sLen;
            const step = Math.min(dist, dt * 0.54);
            npc.mesh.position.x = prevX + steerX * step;
            npc.mesh.position.z = prevZ + steerZ * step;
            npc.mesh.rotation.y = Math.atan2(steerX, steerZ);
            pushOutOfBuildings(npc.mesh.position, 0.32);
          }
          wanderers.push({ npc, prevX, prevZ });
        } else if (npc.role === 'smith') {
          npc.mesh.rotation.x = Math.sin(t * 3.5 + npc.phase) * 0.25;
        } else {
          npc.mesh.position.x = npc.baseX + Math.sin(t * 0.4 + npc.phase) * 0.45;
          npc.mesh.rotation.x = Math.abs(Math.sin(t * 1.8 + npc.phase)) * 0.22;
        }
      }

      // Đẩy tách lính đi dạo khỏi nhau & khỏi đội tuần tra (đội tuần tra giữ nguyên đội hình)
      const minSep = 0.56;
      for (let i = 0; i < wanderers.length; i++) {
        const w = wanderers[i];
        const a = w.npc.mesh.position;
        for (const sMesh of squadSoldiers) {
          const b = sMesh.position;
          const dx = a.x - b.x;
          const dz = a.z - b.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minSep * minSep) {
            const d = Math.max(0.001, Math.sqrt(dSq));
            a.x += (dx / d) * (minSep - d);
            a.z += (dz / d) * (minSep - d);
            pushOutOfBuildings(a, 0.32);
          }
        }
        for (let j = i + 1; j < wanderers.length; j++) {
          const b = wanderers[j].npc.mesh.position;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minSep * minSep) {
            const d = Math.max(0.001, Math.sqrt(dSq));
            const push = (minSep - d) * 0.5;
            a.x -= (dx / d) * push;
            a.z -= (dz / d) * push;
            b.x += (dx / d) * push;
            b.z += (dz / d) * push;
            pushOutOfBuildings(a, 0.32);
            pushOutOfBuildings(b, 0.32);
          }
        }
      }

      // Chỉ tiến pha bước chân theo quãng đường thực tế di chuyển (không bao giờ dậm chân tại chỗ)
      for (const w of wanderers) {
        const { npc, prevX, prevZ } = w;
        if (now < (npc.pauseUntil ?? 0)) continue;
        const actualDs = Math.hypot(npc.mesh.position.x - prevX, npc.mesh.position.z - prevZ);
        const scale = Math.max(0.3, npc.mesh.scale.x);
        if (actualDs > 0.0005) {
          npc.walkPhase = (npc.walkPhase ?? 0) + actualDs / (0.68 * scale);
          npc.stuckTime = 0;
          animateSoldierWalk(npc.mesh, npc.walkPhase, true);
        } else {
          npc.stuckTime = (npc.stuckTime ?? 0) + dt;
          animateSoldierWalk(npc.mesh, npc.walkPhase ?? 0, false);
          if (npc.stuckTime > 0.7 && walkableSpots.length > 0) {
            const pickIdx = Math.floor((now * 0.023 + npc.phase * 7.1) % walkableSpots.length);
            const goal = walkableSpots[pickIdx];
            npc.path = findWorldPath(npc.mesh.position.x, npc.mesh.position.z, goal.x, goal.z);
            npc.pathIdx = 0;
            npc.stuckTime = 0;
          }
        }
      }

      for (const vis of unitVisuals.values()) {
        const prevX = vis.group.position.x;
        const prevZ = vis.group.position.z;
        const nextX = prevX + (vis.targetX - prevX) * 0.14;
        const nextZ = prevZ + (vis.targetZ - prevZ) * 0.14;
        vis.group.position.x = nextX;
        vis.group.position.z = nextZ;
        const ds = Math.hypot(nextX - prevX, nextZ - prevZ);
        const moving = vis.isMoving || ds > 0.002;
        if (ds > 0.0001) {
          vis.phase += ds / (0.68 * Math.max(0.3, vis.group.scale.x));
        }
        animateSoldierWalk(vis.group, vis.phase, moving);
      }

      // Cập nhật đóng/mở cổng thành tự động khi toán lính đi chặt cây / khai hoang tiến lại gần
      for (const gate of animatedGates) {
        let soldierNear = false;
        for (const task of workSquads) {
          for (const s of task.soldiers) {
            if (Math.hypot(s.group.position.x - gate.wx, s.group.position.z - gate.wz) < 2.6) {
              soldierNear = true;
              break;
            }
          }
          if (soldierNear) break;
        }
        gate.openAmount = soldierNear
          ? Math.min(1, gate.openAmount + dt * 1.35)
          : Math.max(0, gate.openAmount - dt * 1.05);
        gate.leftDoor.rotation.y = -gate.openAmount * 1.35;
        gate.rightDoor.rotation.y = gate.openAmount * 1.35;
      }

      // Đồng bộ đoàn lưu dân đứng ngoài cổng căn cứ (chỉ hiện khi đã xây Cổng Thành)
      if (!isEnemyRef.current) {
        const pendingWaves = (useGameStore.getState().pendingRefugees ?? []).filter(
          (w) => !w.departed && (w.daysRemaining ?? 0) > 0
        );
        const waveCount = animatedGates.length > 0 ? pendingWaves.length : 0;
        if (waveCount !== lastRefugeeCount) {
          lastRefugeeCount = waveCount;
          while (refugeeCrowdGroup.children.length > 0) {
            refugeeCrowdGroup.remove(refugeeCrowdGroup.children[0]);
          }
          if (waveCount > 0) {
            const southGate =
              animatedGates.length > 0
                ? animatedGates.reduce((best, g) => (g.wz > best.wz ? g : best), animatedGates[0])
                : undefined;
            const rx = southGate ? southGate.wx : 0;
            const rz = southGate ? southGate.wz + 2.6 : 11.5;
            refugeeCrowdPos = { x: rx, z: rz };
            const ringGeo = new THREE.RingGeometry(1.3, 1.55, 24);
            ringGeo.rotateX(-Math.PI / 2);
            const ringMat = new THREE.MeshBasicMaterial({
              color: 0xf59e0b,
              transparent: true,
              opacity: 0.72,
              side: THREE.DoubleSide,
            });
            const ringMesh = new THREE.Mesh(ringGeo, ringMat);
            const ringY = getThanhHoaElevationAtWorld(rx, rz + 0.5, basePctX, basePctY) + 0.08;
            ringMesh.position.set(rx, ringY, rz + 0.5);
            refugeeCrowdGroup.add(ringMesh);
            const offsets = [
              [-0.8, 0],
              [0.8, 0.2],
              [0, 1.0],
              [-1.1, 1.1],
              [1.0, 1.2],
            ];
            for (let i = 0; i < Math.min(5, waveCount + 2); i++) {
              const [ox, oz] = offsets[i];
              const npc = createNpcGroup(i % 2 === 0 ? 'farmer' : 'soldier_unarmed');
              const ey = getThanhHoaElevationAtWorld(rx + ox, rz + oz, basePctX, basePctY);
              npc.position.set(rx + ox, ey, rz + oz);
              npc.rotation.y = Math.PI;
              refugeeCrowdGroup.add(npc);
            }
          } else {
            refugeeCrowdPos = null;
          }
        }
      }

      // Cập nhật các toán lính đi chặt cây / khai hoang rừng (xuất phát từ nhà dân, né tường/nhà, chờ mở cổng)
      for (let wi = workSquads.length - 1; wi >= 0; wi--) {
        const task = workSquads[wi];
        const moveSpeed = 1.15 * dt;
        const gate = task.gateIndex >= 0 ? animatedGates[task.gateIndex] : undefined;
        let allArrived = true;

        for (let si = 0; si < task.soldiers.length; si++) {
          const s = task.soldiers[si];
          const spreadX = s.offsetX * 0.3;
          const spreadZ = s.offsetZ * 0.3;

          if (task.state === 'working') {
            s.group.rotation.y = Math.atan2(task.targetX - s.group.position.x, task.targetZ - s.group.position.z);
            s.phase += dt * 10;
            animateSoldierChop(s.group, s.phase);
            continue;
          }

          if (task.state === 'wait_gate' || task.state === 'wait_gate_return') {
            s.group.rotation.y = Math.atan2(
              (gate?.wx ?? 0) - s.group.position.x,
              (gate?.wz ?? 0) - s.group.position.z
            );
            animateSoldierWalk(s.group, s.phase, false);
            continue;
          }

          let destX = task.spawnX + spreadX;
          let destZ = task.spawnZ + spreadZ;
          if (task.state === 'to_gate') {
            if (s.pathIdx < task.pathToGate.length) {
              const wp = task.pathToGate[s.pathIdx];
              destX = wp.x;
              destZ = wp.z;
            } else {
              destX = task.gateInnerX + spreadX;
              destZ = task.gateInnerZ + spreadZ;
            }
          } else if (task.state === 'to_target') {
            if (s.pathIdx < task.pathToTarget.length) {
              const wp = task.pathToTarget[s.pathIdx];
              destX = wp.x;
              destZ = wp.z;
            } else {
              destX = task.targetX + s.offsetX;
              destZ = task.targetZ + s.offsetZ;
            }
          } else if (task.state === 'to_gate_return') {
            destX = task.gateOuterX + spreadX;
            destZ = task.gateOuterZ + spreadZ;
          } else if (task.state === 'to_base') {
            if (s.pathIdx < task.pathToBase.length) {
              const wp = task.pathToBase[s.pathIdx];
              destX = wp.x;
              destZ = wp.z;
            } else {
              destX = task.spawnX + spreadX;
              destZ = task.spawnZ + spreadZ;
            }
          }

          const dx = destX - s.group.position.x;
          const dz = destZ - s.group.position.z;
          const dist = Math.hypot(dx, dz);

          if (dist > 0.2) {
            allArrived = false;
            const prevX = s.group.position.x;
            const prevZ = s.group.position.z;
            const step = Math.min(dist, moveSpeed);
            s.group.position.x += (dx / dist) * step;
            s.group.position.z += (dz / dist) * step;
            // Chỉ đẩy né tường/công trình khi chưa bị kẹt quá lâu (tránh cắm đầu mãi vào tường thành!)
            if (s.stuckTime < 1.6) {
              pushOutOfBuildings(s.group.position, 0.3);
            }
            const moved = Math.hypot(s.group.position.x - prevX, s.group.position.z - prevZ);
            if (moved < step * 0.22) {
              s.stuckTime += dt;
              // Kẹt 0.55s -> tự tìm lại đường vòng quanh tường/công trình; kẹt > 2.2s -> trượt thẳng tới điểm kế tiếp tránh treo lag
              if (s.stuckTime >= 0.55 && s.stuckTime < 0.7) {
                if (task.state === 'to_target') {
                  task.pathToTarget = findWorldPath(s.group.position.x, s.group.position.z, task.targetX, task.targetZ);
                  s.pathIdx = 0;
                } else if (task.state === 'to_base') {
                  task.pathToBase = findWorldPath(s.group.position.x, s.group.position.z, task.spawnX, task.spawnZ);
                  s.pathIdx = 0;
                } else if (task.state === 'to_gate') {
                  task.pathToGate = findWorldPath(s.group.position.x, s.group.position.z, task.gateInnerX, task.gateInnerZ);
                  s.pathIdx = 0;
                }
              }
              if (s.stuckTime >= 2.2) {
                s.group.position.x = destX;
                s.group.position.z = destZ;
                s.stuckTime = 0;
              }
            } else {
              s.stuckTime = 0;
            }
            s.group.position.y = getThanhHoaElevationAtWorld(
              s.group.position.x,
              s.group.position.z,
              basePctX,
              basePctY
            );
            s.group.rotation.y = Math.atan2(dx, dz);
            s.phase += step / 0.32;
            animateSoldierWalk(s.group, s.phase, true);
          } else if (task.state === 'to_gate' && s.pathIdx < task.pathToGate.length) {
            s.pathIdx++;
            s.stuckTime = 0;
            allArrived = false;
          } else if (task.state === 'to_target' && s.pathIdx < task.pathToTarget.length) {
            s.pathIdx++;
            s.stuckTime = 0;
            allArrived = false;
          } else if (task.state === 'to_base' && s.pathIdx < task.pathToBase.length) {
            s.pathIdx++;
            s.stuckTime = 0;
            allArrived = false;
          } else {
            s.stuckTime = 0;
            animateSoldierWalk(s.group, s.phase, false);
          }
        }

        if (task.state === 'to_gate' && allArrived) {
          for (const s of task.soldiers) s.pathIdx = 0;
          task.state = gate && gate.openAmount < 0.88 ? 'wait_gate' : 'to_target';
        } else if (task.state === 'wait_gate') {
          if (!gate || gate.openAmount >= 0.88) {
            for (const s of task.soldiers) s.pathIdx = 0;
            task.state = 'to_target';
          }
        } else if (task.state === 'to_target' && allArrived) {
          task.state = 'working';
          task.workElapsed = 0;
        } else if (task.state === 'working') {
          task.workElapsed += dt;
          if (task.workElapsed >= task.workDuration) {
            if (task.kind === 'clear_bush' && task.bushId) {
              useGameStore.getState().clearBush(layoutRef.current.cityId, task.bushId);
              notify.success('Đã dọn sạch bụi cây (+3 vàng, +3 lương)!');
            } else if (task.kind === 'chop_tree' || task.kind === 'clear_forest') {
              thanhHoaWorld.hideTreesByKey(task.key);
              useGameStore.getState().completeTerrainClearing(layoutRef.current.cityId, task.key, task.kind);
              notify.success(
                task.kind === 'clear_forest'
                  ? 'Đã khai hoang xong ô rừng (+35 vàng, +25 lương)!'
                  : 'Đã chặt xong cây (+8 vàng, +5 lương)!'
              );
            }
            for (const s of task.soldiers) s.pathIdx = 0;
            task.state = gate ? 'to_gate_return' : 'to_base';
          }
        } else if (task.state === 'to_gate_return' && allArrived) {
          task.state = gate && gate.openAmount < 0.88 ? 'wait_gate_return' : 'to_base';
        } else if (task.state === 'wait_gate_return') {
          if (!gate || gate.openAmount >= 0.88) {
            for (const s of task.soldiers) s.pathIdx = 0;
            task.state = 'to_base';
          }
        } else if (task.state === 'to_base' && allArrived) {
          for (const s of task.soldiers) {
            workGroup.remove(s.group);
          }
          activeWorkKeys.delete(task.key);
          workSquads.splice(wi, 1);
        }
      }

      // Cập nhật Mặt trời, Mặt trăng & vòng tròn tiến độ xây dựng theo từng CANH GIỜ
      const { canhHour, timeMode, isPaused, isWarMode, baseAutomation } = useGameStore.getState();
      if (animatedProgressRings.length > 0) {
        for (const pr of animatedProgressRings) {
          if (pr.lastCanh !== canhHour) {
            pr.lastCanh = canhHour;
            drawConstructionRingCanvas(pr.canvas, pr.totalDays, pr.daysLeft, canhHour, pr.isUpgrading);
            pr.tex.needsUpdate = true;
          }
        }
      }
      const dayNightLock = baseAutomation?.[layoutRef.current.cityId]?.dayNightLock ?? 'auto';
      const isHourRunning = (timeMode === 'hour' || isWarMode) && !isPaused;
      if (canhHour !== lastCanhHour) {
        lastCanhHour = canhHour;
        elapsedInCanhMs = 0;
      } else if (isHourRunning) {
        elapsedInCanhMs = Math.min(4995, elapsedInCanhMs + dt * 1000);
      }
      const targetHour =
        dayNightLock === 'day'
          ? 6
          : dayNightLock === 'night'
          ? 0
          : timeMode === 'day' && !isWarMode
          ? 6
          : (canhHour + elapsedInCanhMs / 5000) % 12;
      let hourDiff = targetHour - smoothCanhHour;
      if (hourDiff > 6) hourDiff -= 12;
      if (hourDiff < -6) hourDiff += 12;
      smoothCanhHour = ((smoothCanhHour + hourDiff * Math.min(1, dt * 6)) % 12 + 12) % 12;

      const sunAngle = ((smoothCanhHour - 3) / 6) * Math.PI;
      const sunX = Math.cos(sunAngle) * 460;
      const sunY = Math.sin(sunAngle) * 320;
      sunOrbGroup.position.set(sunX, sunY, -190);
      sunOrbGroup.visible = sunY > 6;

      const moonAngle = sunAngle - Math.PI;
      const moonX = Math.cos(moonAngle) * 460;
      const moonY = Math.sin(moonAngle) * 320;
      moonOrbGroup.position.set(moonX, moonY, -190);
      moonOrbGroup.visible = moonY > 6;

      const sunHeight = Math.sin(sunAngle); // +1 Ngọ (trưa), 0 Mão/Dậu (bình minh/hoàng hôn), -1 Tý (nửa đêm)
      const isMorningSide = Math.cos(sunAngle) >= 0;

      if (sunHeight >= 0.35) {
        // Ban ngày
        tmpSkyColor.copy(skyColorDay);
        tmpLightColor.copy(lightColorDay);
        tmpHemiSky.copy(hemiSkyDay);
        tmpHemiGround.copy(hemiGroundDay);
        sun.intensity = 1.35;
        hemi.intensity = 0.85;
      } else if (sunHeight >= -0.2) {
        // Chuyển tiếp Bình minh / Hoàng hôn
        const t = (sunHeight + 0.2) / 0.55; // 0 (tối) -> 1 (sáng)
        const tw = Math.sin(t * Math.PI); // đỉnh ấm lúc sunHeight ~ 0.075
        const horizonColor = isMorningSide ? skyColorDawn : skyColorDusk;
        tmpSkyColor.copy(skyColorNight).lerp(skyColorDay, t).lerp(horizonColor, tw * 0.72);
        tmpLightColor.copy(lightColorNight).lerp(lightColorDay, t).lerp(lightColorWarm, tw * 0.8);
        tmpHemiSky.copy(hemiSkyNight).lerp(hemiSkyDay, t).lerp(hemiSkyWarm, tw * 0.65);
        tmpHemiGround.copy(hemiGroundNight).lerp(hemiGroundDay, t);
        sun.intensity = 0.55 + t * 0.8;
        hemi.intensity = 0.42 + t * 0.43;
      } else {
        // Ban đêm
        tmpSkyColor.copy(skyColorNight);
        tmpLightColor.copy(lightColorNight);
        tmpHemiSky.copy(hemiSkyNight);
        tmpHemiGround.copy(hemiGroundNight);
        sun.intensity = 0.55;
        hemi.intensity = 0.42;
      }

      if (scene.background instanceof THREE.Color) {
        scene.background.copy(tmpSkyColor);
      }
      if (scene.fog instanceof THREE.Fog) {
        scene.fog.color.copy(tmpSkyColor);
      }
      sun.color.copy(tmpLightColor);
      hemi.color.copy(tmpHemiSky);
      hemi.groundColor.copy(tmpHemiGround);
      const nextFogHex = tmpHemiSky.getHex();
      if (nextFogHex !== lastFogTintHex) {
        lastFogTintHex = nextFogHex;
        thanhHoaWorld.setFogTint(tmpHemiSky);
      }

      if (sunHeight >= -0.05) {
        sun.position.set(Math.cos(sunAngle) * 20, Math.max(10, Math.sin(sunAngle) * 28), 14);
      } else {
        sun.position.set(Math.cos(moonAngle) * 20, Math.max(10, Math.sin(moonAngle) * 28), 14);
      }

      // Đèn đuốc phát sáng dần từ hoàng hôn sang ban đêm (chỉ cập nhật shader khi có thay đổi / về đêm)
      const nightFactor = sunHeight >= 0.35 ? 0 : sunHeight <= -0.2 ? 1 : 1 - (sunHeight + 0.2) / 0.55;
      const isNightLit = nightFactor > 0.03;
      if (isNightLit || Math.abs(nightFactor - lastNightFactor) > 0.005) {
        lastNightFactor = nightFactor;
        const nightTimeSec = now * 0.001;
        updateNightLighting(nightFactor, nightTimeSec);
        for (const halo of nightGlowHalos) {
          halo.visible = isNightLit;
        }
        for (const ptLight of nightPointLights) {
          ptLight.visible = isNightLit;
          if (isNightLit) {
            const base = (ptLight.userData.baseIntensity as number | undefined) ?? 1.8;
            const phase = (ptLight.userData.phase as number | undefined) ?? 0;
            ptLight.intensity = nightFactor * base * (0.94 + Math.sin(nightTimeSec * 7.2 + phase) * 0.06);
          }
        }
      }

      renderer.render(scene, camera);

      // Chiếu tọa độ 3D công trình đang hướng dẫn ra vị trí pixel trên màn hình
      if (tutBuilding && tutFocus?.buildingType) {
        const wx = tutBuilding.col + tutBuilding.spanCols / 2 - half;
        const wz = tutBuilding.row + tutBuilding.spanRows / 2 - half;
        tutTargetPos.set(wx, 0.25, wz);
        tutAnchorVec.copy(tutTargetPos).project(camera);
        if (tutAnchorVec.z < 1) {
          const rect = cachedRect ?? domEl.getBoundingClientRect();
          const px = Math.round(rect.left + ((tutAnchorVec.x + 1) * 0.5) * rect.width);
          const py = Math.round(rect.top + ((-tutAnchorVec.y + 1) * 0.5) * rect.height);
          useUIStore.getState().setTutorialTargetAnchor({ x: px, y: py });
        }
      } else if (useUIStore.getState().tutorialTargetAnchor !== null) {
        useUIStore.getState().setTutorialTargetAnchor(null);
      }

      if (!sceneReadyNotified) {
        sceneReadyNotified = true;
        onSceneReadyRef.current?.();
      }
    };
    rafId = requestAnimationFrame(animate);

    cleanupScene = () => {
      useUIStore.getState().setTutorialTargetAnchor(null);
      thanhHoaWorld.dispose();
      pathsGeo.dispose();
      pathsMat.dispose();
      for (const m of previewModelMaterials) m.dispose();
      unsubBushes();
      unsubScouted();
      unsubFogToggle();
      unsubSoldierBase();
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      domEl.removeEventListener('pointermove', handlePointerMove);
      domEl.removeEventListener('pointerdown', handlePointerDown);
      domEl.removeEventListener('pointerup', handlePointerUp);
      cancelHoldMove();
      domEl.removeEventListener('pointercancel', handlePointerCancelOrLeave);
      domEl.removeEventListener('pointerleave', handlePointerCancelOrLeave);
      domEl.removeEventListener('wheel', handleWheel, { capture: true });
      controls.dispose();
      renderer.dispose();
      if (domEl.parentNode === container) {
        container.removeChild(domEl);
      }
      sceneRefs.current = null;
    };
    };

    // Chờ đúng 700ms để 2 đám mây 2 bên kịp khép kín mượt ở 60 FPS trước khi dựng địa hình 3D
    initTimer = window.setTimeout(() => {
      if (!cancelled) initScene();
    }, 700);

    return () => {
      cancelled = true;
      if (initTimer !== undefined) {
        window.clearTimeout(initTimer);
      }
      cleanupScene?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout.cityId, layout.gridSize, deployZoneHighlight, colorMapReady]);

  useEffect(() => {
    sceneRefs.current?.syncBuildings();
  }, [layout, selectedBuildingId, movingBuildingId, isEnemy]);

  useEffect(() => {
    sceneRefs.current?.syncUnits();
  }, [units, selectedUnitId]);

  useEffect(() => {
    const refs = sceneRefs.current;
    if (!refs) return;
    if (!placementPreview) {
      refs.previewBox.visible = false;
      refs.previewModelHolder.visible = false;
    } else {
      refs.syncPreviewModel(placementPreview);
      refs.previewBox.scale.set(placementPreview.spanCols, 1, placementPreview.spanRows);
    }
  }, [placementPreview]);

  useEffect(() => {
    if (sceneRefs.current) {
      sceneRefs.current.buildGridGroup.visible = showBuildGrid;
    }
  }, [showBuildGrid]);

  return (
    <div className="relative w-full h-full select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing select-none" />
      {holdIndicator && (
        <div
          aria-hidden="true"
          style={{ left: holdIndicator.x, top: holdIndicator.y }}
          className="pointer-events-none fixed z-[2620] -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1"
        >
          <svg width="54" height="54" viewBox="0 0 54 54" className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
            <circle cx="27" cy="27" r="21" fill="rgba(28, 17, 10, 0.58)" stroke="rgba(254, 240, 138, 0.3)" strokeWidth="4" />
            <circle
              cx="27"
              cy="27"
              r="21"
              fill="none"
              stroke="#facc15"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeDasharray={2 * Math.PI * 21}
              strokeDashoffset={2 * Math.PI * 21 * (1 - holdIndicator.progress)}
              transform="rotate(-90 27 27)"
            />
          </svg>
          <span className="rounded bg-[#1c110a]/90 border border-amber-300/60 px-2 py-0.5 text-[10px] font-serif font-bold text-[#fef08a] whitespace-nowrap shadow">
            {holdIndicator.label}
          </span>
        </div>
      )}
    </div>
  );
};
