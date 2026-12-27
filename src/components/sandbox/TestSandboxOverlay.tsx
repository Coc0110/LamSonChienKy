import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Award,
  Box,
  Castle,
  Clock,
  Compass,
  Coins,
  Eye,
  FastForward,
  FlaskConical,
  GitBranch,
  Grid3X3,
  Hammer,
  Map as MapIcon,
  Moon,
  Package,
  Presentation,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Sun,
  Sunset,
  Swords,
  Trees,
  Users,
  X,
} from 'lucide-react';
import { BASE_BUILDING_CATALOG, REGION_GRID_SIZE, getBuildingMaxHp } from '../../data/regionBuildings';
import { createInitialGarrisonSuspicion } from '../../utils/suspicionUtils';
import districtPolygonsJson from '../../data/districtPolygons.json';
import type { DistrictInfo } from '../../types/map';
import type { InkStream, IntelClue, MapIntelFragment, MingDoctrine } from '../../types/inkWar';
import type {
  BaseBuilding,
  BaseBuildingType,
  RegionCombatUnit,
  RegionLayout,
} from '../../types/region';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { canPlaceOnRegionGrid, generateLamSonStarterLayout } from '../../utils/regionLayoutGenerator';
import { generateDynamicMingCampaign } from '../../utils/inkFlowEngine';
import {
  animateSoldierChop,
  animateSoldierWalk,
  createBuildingGroup,
  createBushGroup,
  createDecorProp,
  createNaturalBoulder,
  createNpcGroup,
  createUnitGroup,
  createVietnameseTree,
  updateNightLighting,
  type VietnameseTreeKind,
} from '../../utils/region3DModels';
import { animateRiggedSoldierWalk, onSoldierBaseLoaded, preloadSoldierBaseModel } from '../../utils/soldierRigLoader';

type ModelCategory = 'buildings' | 'units' | 'nature' | 'gallery';

interface UnitCatalogEntry {
  id: string;
  kind: 'unit' | 'npc';
  label: string;
  unitType?: RegionCombatUnit['unitType'];
  npcRole?: 'farmer' | 'smith' | 'guard' | 'soldier_unarmed';
}

interface NatureCatalogEntry {
  id: string;
  label: string;
  kind: 'tree' | 'bush' | 'decor' | 'boulder';
  treeKind?: VietnameseTreeKind;
  decorKind?: 'woodpile' | 'drying_rack' | 'bamboo_fence' | 'rain_jar';
}

const BUILDING_LIST = Object.values(BASE_BUILDING_CATALOG);

const UNIT_CATALOG: UnitCatalogEntry[] = [
  { id: 'unit_swordsman', kind: 'unit', label: 'Đao Khiên Binh', unitType: 'swordsman' },
  { id: 'unit_spearman', kind: 'unit', label: 'Trường Giáo Binh', unitType: 'spearman' },
  { id: 'unit_archer', kind: 'unit', label: 'Cung Thủ', unitType: 'archer' },
  { id: 'unit_cavalry', kind: 'unit', label: 'Thiết Kỵ Binh', unitType: 'cavalry' },
  { id: 'unit_elephant', kind: 'unit', label: 'Tượng Binh', unitType: 'elephant' },
  { id: 'npc_farmer', kind: 'npc', label: 'Nông Đinh (NPC)', npcRole: 'farmer' },
  { id: 'npc_smith', kind: 'npc', label: 'Thợ Rèn (NPC)', npcRole: 'smith' },
  { id: 'npc_guard', kind: 'npc', label: 'Lính Canh (NPC)', npcRole: 'guard' },
  { id: 'npc_soldier_unarmed', kind: 'npc', label: 'Tân Binh (NPC)', npcRole: 'soldier_unarmed' },
];

const NATURE_CATALOG: NatureCatalogEntry[] = [
  { id: 'tree_bamboo', label: 'Bụi Tre Làng', kind: 'tree', treeKind: 'bamboo' },
  { id: 'tree_banana', label: 'Cây Chuối', kind: 'tree', treeKind: 'banana' },
  { id: 'tree_coconut', label: 'Cây Dừa', kind: 'tree', treeKind: 'coconut' },
  { id: 'tree_banyan', label: 'Cây Đa Cổ Thụ', kind: 'tree', treeKind: 'banyan' },
  { id: 'bush_1', label: 'Bụi Cây Rừng', kind: 'bush' },
  { id: 'decor_woodpile', label: 'Đống Gỗ Củi', kind: 'decor', decorKind: 'woodpile' },
  { id: 'decor_drying_rack', label: 'Giàn Phơi Áo', kind: 'decor', decorKind: 'drying_rack' },
  { id: 'decor_bamboo_fence', label: 'Hàng Rào Tre', kind: 'decor', decorKind: 'bamboo_fence' },
  { id: 'decor_rain_jar', label: 'Lu Nước Mưa', kind: 'decor', decorKind: 'rain_jar' },
  { id: 'boulder_1', label: 'Tảng Đá Tự Nhiên', kind: 'boulder' },
];

const ALL_DISTRICTS: DistrictInfo[] =
  (districtPolygonsJson as unknown as { districts?: DistrictInfo[] }).districts || [];

function buildShowcaseLayout(cityId = 'lam_son'): RegionLayout {
  const buildings: BaseBuilding[] = [];
  let idx = 1;
  const place = (type: BaseBuildingType, col: number, row: number, level = 1) => {
    const spec = BASE_BUILDING_CATALOG[type];
    if (!canPlaceOnRegionGrid(buildings, col, row, spec.spanCols, spec.spanRows)) return;
    const maxHp = getBuildingMaxHp(type, level);
    buildings.push({
      id: `${cityId}_test_${type}_${idx++}`,
      type,
      level: Math.min(spec.maxLevel, level),
      col,
      row,
      spanCols: spec.spanCols,
      spanRows: spec.spanRows,
      hp: maxHp,
      maxHp,
      status: 'active',
    });
  };

  place('main_hall', 13, 13, 3);
  place('food_storage', 19, 13, 1);
  place('armory', 19, 17, 1);
  place('farm', 7, 13, 2);
  place('forge', 9, 19, 2);
  place('barracks', 13, 7, 3);
  place('market', 19, 8, 2);
  place('house', 10, 9, 2);
  place('house', 16, 9, 2);
  place('watchtower', 6, 6, 3);
  place('watchtower', 24, 6, 3);
  place('watchtower', 6, 24, 3);
  place('watchtower', 24, 24, 3);

  for (let c = 5; c <= 26; c++) {
    if (c >= 14 && c <= 16) continue;
    place('wall', c, 5, 2);
    place('wall', c, 26, 2);
  }
  place('gate', 14, 5, 2);
  place('gate', 14, 26, 2);
  for (let r = 6; r <= 25; r++) {
    if (r >= 14 && r <= 16) continue;
    place('wall', 5, r, 2);
    place('wall', 26, r, 2);
  }
  place('spike_trap', 14, 27, 2);
  place('spike_trap', 15, 27, 2);
  place('spike_trap', 16, 27, 2);
  place('road', 15, 18, 1);
  place('road', 15, 19, 1);
  place('road', 15, 20, 1);
  place('road', 15, 21, 1);
  place('road', 15, 22, 1);
  place('road', 15, 23, 1);
  place('road', 15, 24, 1);
  place('road', 15, 25, 1);

  return {
    cityId,
    gridSize: REGION_GRID_SIZE,
    terrainSeed: 1418,
    buildings,
  };
}

export const TestSandboxOverlay: React.FC = () => {
  const setTestSandboxOpen = useUIStore((s) => s.setTestSandboxOpen);
  const setShowMainMenu = useUIStore((s) => s.setShowMainMenu);
  const setShowIntroCinematic = useUIStore((s) => s.setShowIntroCinematic);
  const setTutorialDismissed = useUIStore((s) => s.setTutorialDismissed);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);

  const setWarRoomOpen = useUIStore((s) => s.setWarRoomOpen);
  const activeTab = useUIStore((s) => s.testSandboxTab);
  const setActiveTab = useUIStore((s) => s.setTestSandboxTab);
  const setActiveDemoScenario = useUIStore((s) => s.setActiveDemoScenario);

  const day = useGameStore((s) => s.day);
  const month = useGameStore((s) => s.month);
  const year = useGameStore((s) => s.year);
  const timeMode = useGameStore((s) => s.timeMode);
  const setTimeMode = useGameStore((s) => s.setTimeMode);
  const resources = useGameStore((s) => s.resources);
  const suspicion = useGameStore((s) => s.suspicion);
  const generals = useGameStore((s) => s.generals);
  const inkStreams = useGameStore((s) => s.inkStreams);
  const intelClues = useGameStore((s) => s.intelClues);
  const tick = useGameStore((s) => s.tick);

  // === Tab 1: Model 3D State ===
  const [category, setCategory] = useState<ModelCategory>('buildings');
  const [selectedBuilding, setSelectedBuilding] = useState<BaseBuildingType>('food_storage');
  const [buildingLevel, setBuildingLevel] = useState<number>(1);
  const [isEnemy, setIsEnemy] = useState<boolean>(false);
  const [isConstructing, setIsConstructing] = useState<boolean>(false);
  const [wallMask, setWallMask] = useState<number>(5);
  const [gateOpen, setGateOpen] = useState<boolean>(false);

  const [selectedUnitId, setSelectedUnitId] = useState<string>('unit_swordsman');
  const [unitAnimMode, setUnitAnimMode] = useState<'idle' | 'walk' | 'chop'>('walk');

  const [selectedNatureId, setSelectedNatureId] = useState<string>('tree_bamboo');

  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showBounds, setShowBounds] = useState<boolean>(false);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [lightingMode, setLightingMode] = useState<'day' | 'dusk' | 'night'>('day');
  const [rigTick, setRigTick] = useState<number>(0);

  const [modelStats, setModelStats] = useState<{ meshes: number; tris: number; size: string }>({
    meshes: 0,
    tris: 0,
    size: '—',
  });

  // === Tab 2: Ink-Flow War Room Scenario State ===
  const [testLsTroops, setTestLsTroops] = useState<number>(900);
  const [testMingTroops, setTestMingTroops] = useState<number>(1800);
  const [testDoctrine, setTestDoctrine] = useState<'random' | MingDoctrine>('random');

  // === Three.js Refs ===
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRootRef = useRef<THREE.Group | null>(null);
  const gridHelperRef = useRef<THREE.GridHelper | null>(null);
  const boxHelperRef = useRef<THREE.Box3Helper | null>(null);
  const sunLightRef = useRef<THREE.DirectionalLight | null>(null);
  const hemiLightRef = useRef<THREE.HemisphereLight | null>(null);
  const ambientLightRef = useRef<THREE.AmbientLight | null>(null);
  const lightingModeRef = useRef<'day' | 'dusk' | 'night'>('day');

  const animConfigRef = useRef({
    autoRotate: false,
    gateOpen: false,
    unitAnimMode: 'walk' as 'idle' | 'walk' | 'chop',
    category: 'buildings' as ModelCategory,
  });

  useEffect(() => {
    animConfigRef.current = { autoRotate, gateOpen, unitAnimMode, category };
  }, [autoRotate, gateOpen, unitAnimMode, category]);

  // Preload rigged soldier base so 3D viewer renders rigged models as soon as ready
  useEffect(() => {
    void preloadSoldierBaseModel();
    return onSoldierBaseLoaded(() => setRigTick((n) => n + 1));
  }, []);

  // Initialize Three.js viewport when Tab 1 is mounted
  useEffect(() => {
    if (activeTab !== 'models') return;
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xdbe6d5);
    sceneRef.current = scene;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 200);
    camera.position.set(4.5, 4.2, 5.2);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.2;
    controls.maxDistance = 42;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.target.set(0, 0.8, 0);
    controls.update();
    controlsRef.current = controls;

    const ambient = new THREE.AmbientLight(0xffffff, 0.55);
    scene.add(ambient);
    ambientLightRef.current = ambient;

    const hemi = new THREE.HemisphereLight(0xf6f9e8, 0x5c6e46, 0.75);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const sun = new THREE.DirectionalLight(0xfff4d6, 1.55);
    sun.position.set(8, 14, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 45;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.bias = -0.0008;
    scene.add(sun);
    sunLightRef.current = sun;

    const lawnGeo = new THREE.CircleGeometry(24, 48);
    lawnGeo.rotateX(-Math.PI / 2);
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x679445, roughness: 0.96 });
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.receiveShadow = true;
    lawn.position.y = -0.005;
    scene.add(lawn);

    const grid = new THREE.GridHelper(32, 32, 0x334722, 0x486631);
    grid.position.y = 0.003;
    scene.add(grid);
    gridHelperRef.current = grid;

    const clock = new THREE.Clock();
    let rafId = 0;

    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const t = clock.getElapsedTime();
      const root = modelRootRef.current;
      const cfg = animConfigRef.current;

      if (root) {
        if (cfg.autoRotate) {
          root.rotation.y += 0.006;
        }
        root.traverse((obj) => {
          if (obj.name === 'animated_flag' && obj instanceof THREE.Mesh) {
            const pos = obj.geometry.getAttribute('position');
            const fw = (obj.geometry.userData.flagWidth as number) || 1.22;
            for (let i = 0; i < pos.count; i++) {
              const fx = pos.getX(i);
              const u = (fx + fw / 2) / fw;
              pos.setZ(i, Math.sin(u * Math.PI * 2.2 - t * 4.2) * 0.065 * u);
            }
            pos.needsUpdate = true;
          } else if (obj.name === 'gate_door_left') {
            const targetY = cfg.gateOpen ? -Math.PI * 0.44 : 0;
            obj.rotation.y += (targetY - obj.rotation.y) * 0.14;
          } else if (obj.name === 'gate_door_right') {
            const targetY = cfg.gateOpen ? Math.PI * 0.44 : 0;
            obj.rotation.y += (targetY - obj.rotation.y) * 0.14;
          } else if (obj.name === 'night_glow_halo' && obj instanceof THREE.Sprite) {
            const lMode = lightingModeRef.current;
            obj.visible = lMode !== 'day';
          } else if (obj.name === 'night_point_light' && obj instanceof THREE.PointLight) {
            const lMode = lightingModeRef.current;
            const nf = lMode === 'night' ? 1 : lMode === 'dusk' ? 0.55 : 0;
            obj.visible = nf > 0.03;
            if (obj.visible) {
              const base = (obj.userData.baseIntensity as number | undefined) ?? 1.8;
              const phase = (obj.userData.phase as number | undefined) ?? 0;
              obj.intensity = nf * base * (0.94 + Math.sin(t * 7.2 + phase) * 0.06);
            }
          }
        });
      }

      const lMode = lightingModeRef.current;
      updateNightLighting(lMode === 'night' ? 1 : lMode === 'dusk' ? 0.55 : 0, t);

      if (root) {

        if (cfg.category === 'units') {
          root.traverse((obj) => {
            if (obj.userData?.rig) {
              if (cfg.unitAnimMode === 'walk') {
                animateSoldierWalk(obj as THREE.Group, t * 5.2, true);
              } else if (cfg.unitAnimMode === 'chop') {
                animateSoldierChop(obj as THREE.Group, t * 4.2);
              } else {
                animateSoldierWalk(obj as THREE.Group, 0, false);
              }
            } else if (obj.userData?.rigV2) {
              animateRiggedSoldierWalk(obj as THREE.Group, t * 5.2, cfg.unitAnimMode !== 'idle');
            }
          });
        }
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 600;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleResize);
      controls.dispose();
      lawnGeo.dispose();
      lawnMat.dispose();
      grid.dispose();
      if (boxHelperRef.current) {
        boxHelperRef.current.dispose();
        boxHelperRef.current = null;
      }
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      renderer.dispose();
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      modelRootRef.current = null;
    };
  }, [activeTab]);

  // Toggle grid visibility
  useEffect(() => {
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = showGrid;
    }
  }, [showGrid]);

  // Toggle Day / Dusk / Night lighting
  useEffect(() => {
    lightingModeRef.current = lightingMode;
    const scene = sceneRef.current;
    const sun = sunLightRef.current;
    const hemi = hemiLightRef.current;
    const ambient = ambientLightRef.current;
    if (!scene || !sun || !hemi) return;
    if (lightingMode === 'night') {
      scene.background = new THREE.Color(0x111a2e);
      sun.color.setHex(0x8fb0e8);
      sun.intensity = 0.48;
      sun.position.set(-10, 12, -8);
      hemi.color.setHex(0x4b6294);
      hemi.groundColor.setHex(0x161f33);
      hemi.intensity = 0.35;
      if (ambient) ambient.intensity = 0.22;
    } else if (lightingMode === 'dusk') {
      scene.background = new THREE.Color(0x3a2b25);
      sun.color.setHex(0xff9d5c);
      sun.intensity = 1.35;
      sun.position.set(-10, 7, 10);
      hemi.color.setHex(0xffc99e);
      hemi.groundColor.setHex(0x2d241e);
      hemi.intensity = 0.55;
      if (ambient) ambient.intensity = 0.42;
    } else {
      scene.background = new THREE.Color(0xdbe6d5);
      sun.color.setHex(0xfff4d6);
      sun.intensity = 1.55;
      sun.position.set(8, 14, 9);
      hemi.color.setHex(0xf6f9e8);
      hemi.groundColor.setHex(0x5c6e46);
      hemi.intensity = 0.75;
      if (ambient) ambient.intensity = 0.55;
    }
  }, [lightingMode]);

  // Build / swap the inspected 3D model on the stage (never dispose cached region3DModels geometries/materials)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || activeTab !== 'models') return;

    if (modelRootRef.current) {
      scene.remove(modelRootRef.current);
      modelRootRef.current = null;
    }
    if (boxHelperRef.current) {
      scene.remove(boxHelperRef.current);
      boxHelperRef.current.dispose();
      boxHelperRef.current = null;
    }

    const root = new THREE.Group();

    if (category === 'buildings') {
      const bGroup = createBuildingGroup(
        selectedBuilding,
        buildingLevel,
        isEnemy,
        isConstructing,
        selectedBuilding === 'wall' ? wallMask : 0
      );
      root.add(bGroup);
    } else if (category === 'units') {
      const entry = UNIT_CATALOG.find((u) => u.id === selectedUnitId) ?? UNIT_CATALOG[0];
      if (entry.kind === 'unit' && entry.unitType) {
        root.add(createUnitGroup(entry.unitType, isEnemy ? 'ming' : 'lam_son'));
      } else if (entry.kind === 'npc' && entry.npcRole) {
        root.add(createNpcGroup(entry.npcRole));
      }
    } else if (category === 'nature') {
      const entry = NATURE_CATALOG.find((n) => n.id === selectedNatureId) ?? NATURE_CATALOG[0];
      if (entry.kind === 'tree' && entry.treeKind) {
        root.add(createVietnameseTree(entry.treeKind));
      } else if (entry.kind === 'bush') {
        root.add(createBushGroup(1));
      } else if (entry.kind === 'decor' && entry.decorKind) {
        root.add(createDecorProp(entry.decorKind));
      } else if (entry.kind === 'boulder') {
        const geo = createNaturalBoulder(0.55, 7);
        const mat = new THREE.MeshStandardMaterial({ color: 0x7a7e86, roughness: 0.92, flatShading: true });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.y = 0.28;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        root.add(mesh);
      }
    } else if (category === 'gallery') {
      const spacing = 6.2;
      const cols = 4;
      BUILDING_LIST.forEach((spec, idx) => {
        const colIdx = idx % cols;
        const rowIdx = Math.floor(idx / cols);
        const x = (colIdx - (cols - 1) / 2) * spacing;
        const z = (rowIdx - 1.5) * spacing;
        const clampedLvl = Math.min(spec.maxLevel, buildingLevel);
        const bGroup = createBuildingGroup(spec.type, clampedLvl, isEnemy, isConstructing, spec.type === 'wall' ? 5 : 0);
        bGroup.position.set(x, 0, z);
        root.add(bGroup);
      });
    }

    scene.add(root);
    modelRootRef.current = root;

    let meshes = 0;
    let tris = 0;
    root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshes++;
        const geo = obj.geometry;
        if (geo.index) tris += Math.round(geo.index.count / 3);
        else if (geo.attributes.position) tris += Math.round(geo.attributes.position.count / 3);
      }
    });

    const box = new THREE.Box3().setFromObject(root);
    const sz = new THREE.Vector3();
    box.getSize(sz);
    setModelStats({
      meshes,
      tris,
      size: `${sz.x.toFixed(2)} × ${sz.y.toFixed(2)} × ${sz.z.toFixed(2)}`,
    });

    if (showBounds) {
      const helper = new THREE.Box3Helper(box, 0xfacc15);
      scene.add(helper);
      boxHelperRef.current = helper;
    }

    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (camera && controls) {
      if (category === 'gallery') {
        camera.position.set(0, 14, 18);
        controls.target.set(0, 0.8, 0);
      } else if (category === 'units') {
        camera.position.set(1.9, 1.6, 2.3);
        controls.target.set(0, 0.55, 0);
      } else if (category === 'nature') {
        camera.position.set(2.5, 2.2, 3.0);
        controls.target.set(0, 0.7, 0);
      } else {
        const spec = BASE_BUILDING_CATALOG[selectedBuilding];
        const dist = Math.max(3.4, Math.max(spec.spanCols, spec.spanRows) * 1.15);
        camera.position.set(dist * 0.9, dist * 0.78, dist);
        controls.target.set(0, 0.85, 0);
      }
      controls.update();
    }
  }, [
    activeTab,
    category,
    selectedBuilding,
    buildingLevel,
    isEnemy,
    isConstructing,
    wallMask,
    selectedUnitId,
    selectedNatureId,
    showBounds,
    rigTick,
  ]);

  const handleResetCamera = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    if (category === 'gallery') {
      camera.position.set(0, 14, 18);
      controls.target.set(0, 0.8, 0);
    } else {
      camera.position.set(4.5, 4.2, 5.2);
      controls.target.set(0, 0.8, 0);
    }
    controls.update();
  };

  // === Tab 2: Ink-Flow War Room Scenario Launchers ===
  const openWarRoomFromSandbox = (demoInfo?: { id: string; badge: string; title: string }) => {
    setShowMainMenu(false);
    setShowIntroCinematic(false);
    setTutorialDismissed(true);
    setActiveRegion3D(null);
    setTestSandboxOpen(false);
    if (demoInfo) {
      setActiveDemoScenario({ ...demoInfo, returnTab: 'combat' });
    }
    setWarRoomOpen(true);
  };

  const launchStandardInkWar = () => {
    grantAbundantResources();
    const state = useGameStore.getState();
    const dateLabel = `${String(state.day).padStart(2, '0')}/${String(state.month).padStart(2, '0')}/${state.year}`;
    const totalDays = (state.year - 1418) * 365 + (state.month - 1) * 30 + state.day;
    const seed = (state.inkCampaignSeed || 1418) + 97;
    const { plan, streams: mingStreams, initialClue } = generateDynamicMingCampaign(
      state.cities,
      totalDays,
      dateLabel,
      ALL_DISTRICTS,
      seed
    );
    if (testDoctrine !== 'random') {
      plan.doctrine = testDoctrine;
    }
    if (mingStreams[0]) {
      mingStreams[0].troops = testMingTroops;
      mingStreams[0].maxTroops = testMingTroops;
    }
    const lamSonBase = state.cities.find(c => c.id === 'lam_son') || state.cities[0];
    const mainTroops = Math.round(testLsTroops * 0.65);
    const vanTroops = Math.max(150, testLsTroops - mainTroops);
    const playerStreams: InkStream[] = [
      {
        id: 'ink_test_ls_main',
        name: 'Trung Quân Lam Sơn',
        faction: 'lam_son',
        role: 'combat',
        troops: mainTroops,
        maxTroops: mainTroops,
        morale: 100,
        supplyLevel: 100,
        stamina: 100,
        formMode: 'balanced',
        speedMode: 'normal',
        trail: [{ x: lamSonBase.x, y: lamSonBase.y }],
        waypoints: [],
        ambushCharge: 0,
        isSupplyCut: false,
        isTrapped: false,
      },
      {
        id: 'ink_test_ls_van',
        name: 'Tiền Quân Phục Kích',
        faction: 'lam_son',
        role: 'combat',
        troops: vanTroops,
        maxTroops: vanTroops,
        morale: 100,
        supplyLevel: 100,
        stamina: 100,
        formMode: 'narrow',
        speedMode: 'normal',
        trail: [{ x: lamSonBase.x + 1.0, y: lamSonBase.y - 0.7 }],
        waypoints: [],
        ambushCharge: 0,
        isSupplyCut: false,
        isTrapped: false,
      },
    ];
    useGameStore.setState({
      inkStreams: [...playerStreams, ...mingStreams],
      mingCampaigns: [plan],
      intelClues: [initialClue],
      mapFragments: [],
      sketchStrokes: [],
      selectedInkStreamId: 'ink_test_ls_main',
      warRoomRealtime: false,
    });
    openWarRoomFromSandbox({ id: 'combat_std', badge: 'Chiến Sự 01', title: 'Sa Bàn Tiêu Chuẩn' });
  };

  const launchFlankAmbushScenario = () => {
    grantAbundantResources();
    const mingLong: InkStream = {
      id: 'ink_test_ming_column',
      name: 'Chủ Lực Minh Hành Quân',
      faction: 'ming',
      role: 'combat',
      troops: testMingTroops,
      maxTroops: testMingTroops,
      morale: 95,
      supplyLevel: 90,
      stamina: 100,
      formMode: 'wide',
      speedMode: 'normal',
      trail: [
        { x: 56.45, y: 47.62 },
        { x: 56.35, y: 47.67 },
        { x: 56.25, y: 47.72 },
        { x: 56.15, y: 47.77 },
        { x: 56.05, y: 47.82 },
        { x: 55.95, y: 47.87 },
      ],
      waypoints: [{ x: 54.4, y: 48.2 }],
      ambushCharge: 0,
      isSupplyCut: false,
      isTrapped: false,
    };
    const lsAmbush: InkStream = {
      id: 'ink_test_ls_ambush',
      name: 'Mũi Tập Kích Bắc Sườn',
      faction: 'lam_son',
      role: 'combat',
      troops: Math.round(testLsTroops * 0.55),
      maxTroops: Math.round(testLsTroops * 0.55),
      morale: 100,
      supplyLevel: 100,
      stamina: 100,
      formMode: 'narrow',
      speedMode: 'normal',
      trail: [{ x: 56.2, y: 47.42 }],
      waypoints: [{ x: 56.2, y: 47.72 }],
      ambushCharge: 0.95,
      isSupplyCut: false,
      isTrapped: false,
    };
    const lsPincer: InkStream = {
      id: 'ink_test_ls_pincer',
      name: 'Mũi Gọng Kìm Nam Sườn',
      faction: 'lam_son',
      role: 'combat',
      troops: Math.max(200, Math.round(testLsTroops * 0.45)),
      maxTroops: Math.max(200, Math.round(testLsTroops * 0.45)),
      morale: 100,
      supplyLevel: 100,
      stamina: 100,
      formMode: 'narrow',
      speedMode: 'fast',
      trail: [{ x: 56.0, y: 48.2 }],
      waypoints: [{ x: 56.0, y: 47.9 }],
      ambushCharge: 0,
      isSupplyCut: false,
      isTrapped: false,
    };
    const frag: MapIntelFragment = {
      id: 'frag_test_ambush',
      clueId: 'clue_test_ambush',
      label: 'Thọ Xuân (Mật báo)',
      capturedDateLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`,
      center: { x: 56.2, y: 47.8 },
      targetCenter: { x: 56.2, y: 47.8 },
      widthPct: 1.55,
      heightPct: 1.2,
      placed: true,
      radiusPct: 1.2,
      seed: 42,
      liveReveal: true,
      snapshotTrails: [],
    };
    useGameStore.setState({
      inkStreams: [lsAmbush, lsPincer, mingLong],
      mingCampaigns: [],
      intelClues: [],
      mapFragments: [frag],
      sketchStrokes: [],
      activeScoutPings: [],
      watchtowerBearingHint: null,
      warRoomSession: null,
      selectedInkStreamId: 'ink_test_ls_ambush',
      warRoomRealtime: false,
    });
    openWarRoomFromSandbox({ id: 'combat_flank', badge: 'Chiến Sự 02', title: 'Tập Kích Mạn Sườn & Gọng Kìm' });
  };

  const launchSupplyCutScenario = () => {
    grantAbundantResources();
    const mingMain: InkStream = {
      id: 'ink_test_ming_starve',
      name: 'Chủ Lực Minh Chờ Lương',
      faction: 'ming',
      role: 'combat',
      troops: testMingTroops,
      maxTroops: testMingTroops,
      morale: 90,
      supplyLevel: 65,
      stamina: 85,
      formMode: 'balanced',
      speedMode: 'slow',
      trail: [{ x: 56.2, y: 47.8 }, { x: 55.6, y: 48.0 }],
      waypoints: [{ x: 54.4, y: 48.2 }],
      ambushCharge: 0,
      isSupplyCut: false,
      isTrapped: false,
    };
    const mingSupply: InkStream = {
      id: 'ink_test_ming_supply',
      name: 'Mạch Lương Tây Đô',
      faction: 'ming',
      role: 'supply',
      troops: 240,
      maxTroops: 240,
      morale: 80,
      supplyLevel: 100,
      stamina: 100,
      formMode: 'narrow',
      speedMode: 'normal',
      trail: [{ x: 59.2, y: 47.0 }, { x: 58.4, y: 47.3 }],
      waypoints: [{ x: 55.8, y: 48.0 }],
      ambushCharge: 0,
      isSupplyCut: false,
      linkedTargetStreamId: 'ink_test_ming_starve',
      isTrapped: false,
    };
    const lsRaider: InkStream = {
      id: 'ink_test_ls_raider',
      name: 'Kỵ Binh Đoạn Lương',
      faction: 'lam_son',
      role: 'combat',
      troops: Math.max(300, Math.round(testLsTroops * 0.6)),
      maxTroops: Math.max(300, Math.round(testLsTroops * 0.6)),
      morale: 100,
      supplyLevel: 100,
      stamina: 100,
      formMode: 'narrow',
      speedMode: 'fast',
      trail: [{ x: 57.5, y: 48.8 }],
      waypoints: [{ x: 57.6, y: 47.4 }],
      ambushCharge: 0,
      isSupplyCut: false,
      isTrapped: false,
    };
    const frag: MapIntelFragment = {
      id: 'frag_test_supply',
      clueId: 'clue_test_supply',
      label: 'Tuyến Tây Đô (Vận lương)',
      capturedDateLabel: `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`,
      center: { x: 58.1, y: 47.4 },
      targetCenter: { x: 58.1, y: 47.4 },
      widthPct: 1.6,
      heightPct: 1.25,
      placed: true,
      radiusPct: 1.25,
      seed: 99,
      liveReveal: true,
      snapshotTrails: [],
    };
    useGameStore.setState({
      inkStreams: [lsRaider, mingMain, mingSupply],
      mingCampaigns: [],
      intelClues: [],
      mapFragments: [frag],
      sketchStrokes: [],
      activeScoutPings: [],
      watchtowerBearingHint: null,
      warRoomSession: null,
      selectedInkStreamId: 'ink_test_ls_raider',
      warRoomRealtime: false,
    });
    openWarRoomFromSandbox({ id: 'combat_supply', badge: 'Chiến Sự 03', title: 'Cắt Mạch Lương Thảo' });
  };

  const launchIntelPuzzleScenario = () => {
    launchStandardInkWar();
    setActiveDemoScenario({ id: 'combat_intel', badge: 'Chiến Sự 04', title: 'Giải Đố Tình Báo Sống', returnTab: 'combat' });
    const dateLabel = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
    const extraClues: IntelClue[] = [
      {
        id: 'clue_puzzle_camp',
        createdDayLabel: dateLabel,
        kind: 'camp_supply',
        title: 'Quân Minh hạ trại chờ lương ở Tây Đô',
        body: `Trinh sát Vọng Gác báo tin chủ lực Minh đang giảm tốc tại Tây Đô chờ đoàn vận lương tiếp tế.`,
        targetPos: { x: 59.29, y: 47.04 },
        districtName: 'Tây Đô',
        decoded: false,
      },
      {
        id: 'clue_puzzle_split',
        createdDayLabel: dateLabel,
        kind: 'split_hint',
        title: 'Dấu hiệu tách nhánh tại Ải Quan Du',
        body: `Phát hiện dấu vết chia hai dòng mực: một nhánh mỏng trải rộng nghi binh về hướng bắc, chủ lực ngoặt về Lam Sơn.`,
        targetPos: { x: 52.8, y: 43.3 },
        districtName: 'Ải Quan Du',
        decoded: false,
      },
    ];
    useGameStore.setState((s) => ({
      intelClues: [...extraClues, ...s.intelClues],
    }));
  };

  // === Tab 3: Live Mechanics Sandbox Helpers ===
  const grantAbundantResources = () => {
    useGameStore.setState((s) => ({
      resources: {
        ...s.resources,
        gold: s.resources.gold + 10000,
        food: s.resources.food + 10000,
        wood: (s.resources.wood ?? 0) + 10000,
        ironOre: (s.resources.ironOre ?? 0) + 10000,
        weapons: s.resources.weapons + 10000,
        swords: s.resources.swords + 3500,
        bows: s.resources.bows + 3500,
        spears: s.resources.spears + 3500,
        horses: s.resources.horses + 500,
        elephants: s.resources.elephants + 20,
        morale: 100,
      },
    }));
  };

  const grantTroopsAndPop = () => {
    useGameStore.setState((s) => ({
      resources: {
        ...s.resources,
        troops: s.resources.troops + 500,
        eliteTroops: (s.resources.eliteTroops ?? 0) + 100,
      },
      cities: s.cities.map((c) => {
        if (c.id !== 'lam_son') return c;
        const pop = c.population ?? {
          combatTroops: c.troops,
          trainedRoster: { swordsman: 0, spearman: 0, archer: 0, cavalry: 0, elephant: 0, scout: 0 },
          idleLaborers: 100,
          farmLaborers: 0,
          forgeLaborers: 0,
          swappedCombatants: 0,
          unfitPopulation: 80,
        };
        const prevRoster = pop.trainedRoster ?? {
          swordsman: 0,
          spearman: 0,
          archer: 0,
          cavalry: 0,
          elephant: 0,
          scout: 0,
        };
        return {
          ...c,
          troops: c.troops + 500,
          population: {
            ...pop,
            combatTroops: pop.combatTroops + 500,
            trainedRoster: {
              ...prevRoster,
              swordsman: (prevRoster.swordsman ?? 0) + 200,
              spearman: (prevRoster.spearman ?? 0) + 150,
              archer: (prevRoster.archer ?? 0) + 150,
            },
            idleLaborers: pop.idleLaborers + 300,
          },
        };
      }),
    }));
  };

  const unlockAllGenerals = () => {
    useGameStore.setState((s) => ({
      generals: s.generals.map((g) => ({ ...g, unlocked: true })),
    }));
  };

  const advanceDays = (count: number) => {
    for (let i = 0; i < count; i++) {
      tick();
    }
  };

  const setSuspicionLevel = (value: number) => {
    useGameStore.setState((s) => ({
      suspicion: value,
      garrisonSuspicion: Object.fromEntries(
        s.cities
          .filter((c) => c.faction === 'ming')
          .map((c) => [c.id, c.id === 'tay_do' ? value : Math.round(value * 0.72)])
      ),
    }));
  };

  const triggerTestMingCampaign = () => {
    useGameStore.getState().spawnNewMingCampaign();
    openWarRoomFromSandbox();
  };

  const scoutAllThanhHoa = () => {
    const revealed: Record<string, number> = {};
    for (const d of ALL_DISTRICTS) {
      revealed[d.id] = 1;
    }
    useGameStore.setState((s) => ({
      scoutedRegionIds: { ...s.scoutedRegionIds, ...revealed },
    }));
  };

  const enterWarRoomSandbox = () => {
    grantAbundantResources();
    grantTroopsAndPop();
    unlockAllGenerals();
    useGameStore.getState().initWarRoomSession();
    openWarRoomFromSandbox();
  };

  const enterShowcase3DBase = () => {
    grantAbundantResources();
    grantTroopsAndPop();
    const layout = buildShowcaseLayout('lam_son');
    useGameStore.setState((s) => ({
      regionLayouts: {
        ...s.regionLayouts,
        lam_son: layout,
      },
    }));
    setShowMainMenu(false);
    setShowIntroCinematic(false);
    setTutorialDismissed(true);
    setTestSandboxOpen(false);
    setActiveRegion3D({ cityId: 'lam_son', mode: 'base_build' });
  };

  const enterWorldMapSandbox = () => {
    grantAbundantResources();
    grantTroopsAndPop();
    unlockAllGenerals();
    setShowMainMenu(false);
    setShowIntroCinematic(false);
    setTutorialDismissed(true);
    setTestSandboxOpen(false);
  };

  // === Tab 4: Kịch bản Demo từng tiến độ cho Hội Đồng Bảo Vệ Đồ Án ===
  const buildProgressionLayout = (stage: 'early' | 'mid' | 'late' | 'max'): RegionLayout => {
    const buildings: BaseBuilding[] = [];
    let idx = 1;
    const place = (
      type: BaseBuildingType,
      col: number,
      row: number,
      level = 1,
      extra?: Partial<BaseBuilding>
    ) => {
      const spec = BASE_BUILDING_CATALOG[type];
      if (!canPlaceOnRegionGrid(buildings, col, row, spec.spanCols, spec.spanRows)) return;
      const clampedLv = Math.min(spec.maxLevel, level);
      const maxHp = getBuildingMaxHp(type, clampedLv);
      buildings.push({
        id: `lam_son_demo_${type}_${idx++}`,
        type,
        level: clampedLv,
        col,
        row,
        spanCols: spec.spanCols,
        spanRows: spec.spanRows,
        hp: maxHp,
        maxHp,
        status: 'active',
        ...extra,
      });
    };

    const mhLv = stage === 'early' ? 1 : stage === 'mid' ? 2 : stage === 'late' ? 3 : 4;
    place('main_hall', 13, 13, mhLv, { supervisorGeneralId: 'le_loi' });
    place('food_storage', 19, 13, Math.min(3, mhLv));
    place('armory', 19, 17, Math.min(3, mhLv));
    place('house', 10, 9, Math.min(3, mhLv));
    place('house', 16, 9, Math.min(3, mhLv));
    place('farm', 7, 13, Math.min(4, mhLv), {
      supervisorGeneralId: 'le_van_linh',
      assignedWorkers: 15,
      farmProgressDays: 100,
    });
    place('forge', 9, 19, Math.min(4, mhLv), {
      supervisorGeneralId: 'bui_quoc_hung',
      activeForgeOrder:
        stage === 'early'
          ? {
              weaponType: 'sword',
              quantity: 12,
              totalDays: 3,
              daysRemaining: 1,
              assignedSmiths: 4,
              oreCost: 10,
              goldCost: 15,
            }
          : undefined,
    });
    place('barracks', 13, 7, Math.min(4, mhLv), { supervisorGeneralId: 'le_lai' });

    if (stage !== 'early') {
      place('gate', 14, 24, Math.min(3, mhLv), { supervisorGeneralId: 'dinh_le' });
      place('market', 19, 8, Math.min(3, mhLv), { supervisorGeneralId: 'le_van_an' });
      place('watchtower', 6, 8, stage === 'late' || stage === 'max' ? 4 : 2, {
        supervisorGeneralId: 'luu_nhan_chu',
      });
      place('house', 10, 21, Math.min(3, mhLv));
      for (let r = 18; r <= 23; r++) place('road', 15, r, 1);
    }
    if (stage === 'late' || stage === 'max') {
      place('barracks', 20, 21, Math.min(4, mhLv), { supervisorGeneralId: 'le_sat' });
      place('house', 16, 21, Math.min(3, mhLv));
      place('watchtower', 24, 8, 4, { supervisorGeneralId: 'trinh_kha' });
      place('watchtower', 6, 23, 3);
      place('watchtower', 24, 23, 3);
      place('farm', 7, 18, Math.min(4, mhLv), { supervisorGeneralId: 'le_than', assignedWorkers: 25 });
      for (let c = 5; c <= 26; c++) {
        if (c >= 14 && c <= 16) continue;
        place('wall', c, 5, stage === 'max' ? 3 : 2);
        place('wall', c, 24, stage === 'max' ? 3 : 2);
      }
      place('gate', 14, 5, stage === 'max' ? 3 : 2);
      for (let r = 6; r <= 23; r++) {
        place('wall', 5, r, stage === 'max' ? 3 : 2);
        place('wall', 26, r, stage === 'max' ? 3 : 2);
      }
      place('spike_trap', 14, 25, stage === 'max' ? 3 : 2);
      place('spike_trap', 15, 25, stage === 'max' ? 3 : 2);
      place('spike_trap', 16, 25, stage === 'max' ? 3 : 2);
    }

    return {
      cityId: 'lam_son',
      gridSize: REGION_GRID_SIZE,
      terrainSeed: 1418,
      buildings,
    };
  };

  const applyDemoBaseState = (opts: {
    demoId: string;
    demoBadge: string;
    demoTitle: string;
    day: number;
    month: number;
    year: number;
    layout: RegionLayout;
    resourcesPatch: Partial<typeof resources>;
    troops: number;
    idleLaborers?: number;
    suspicion?: number;
    tutorialOn?: boolean;
    extraState?: Record<string, unknown>;
    openRegion3D?: boolean;
  }) => {
    const ui = useUIStore.getState();
    ui.resetTutorialAcks();
    ui.setActiveModal(null);
    ui.setMilitaryBookOpen(false);
    ui.set3DBuildPaletteOpen(false);
    ui.setWarRoomOpen(false);
    ui.setShowMainMenu(false);
    ui.setShowIntroCinematic(false);
    ui.setTutorialDismissed(!opts.tutorialOn);
    ui.setActiveDemoScenario({
      id: opts.demoId,
      badge: opts.demoBadge,
      title: opts.demoTitle,
      returnTab: 'demo',
    });

    useGameStore.setState((s) => ({
      day: opts.day,
      month: opts.month,
      year: opts.year,
      canhHour: 4,
      timeMode: 'hour',
      previousActiveTimeMode: 'hour',
      isPaused: false,
      isWarMode: true,
      gameStatus: 'playing',
      defeatReason: null,
      uprisingResult: null,
      pendingMingRaid: null,
      activeAmbushBattle: null,
      activeDefenseBattle: null,
      activeSiegeBattle: null,
      evacuationDaysRemaining: 0,
      suspicion: opts.suspicion ?? 12,
      garrisonSuspicion: createInitialGarrisonSuspicion(s.cities, opts.suspicion ?? 12),
      resources: {
        ...s.resources,
        troops: opts.troops,
        ...opts.resourcesPatch,
      },
      regionLayouts: {
        ...s.regionLayouts,
        lam_son: opts.layout,
      },
      cities: s.cities.map((c) => {
        if (c.id !== 'lam_son') return c;
        const basePop = c.population ?? {
          combatTroops: opts.troops,
          trainedRoster: { swordsman: opts.troops, spearman: 0, archer: 0, cavalry: 0, elephant: 0, scout: 0 },
          idleLaborers: opts.idleLaborers ?? 120,
          farmLaborers: 20,
          forgeLaborers: 8,
          swappedCombatants: 0,
          unfitPopulation: 40,
        };
        return {
          ...c,
          troops: opts.troops,
          training: null,
          population: {
            ...basePop,
            combatTroops: opts.troops,
            idleLaborers: opts.idleLaborers ?? basePop.idleLaborers,
            trainedRoster: {
              swordsman: Math.round(opts.troops * 0.45),
              spearman: Math.round(opts.troops * 0.3),
              archer: Math.max(0, opts.troops - Math.round(opts.troops * 0.45) - Math.round(opts.troops * 0.3)),
              cavalry: 0,
              elephant: 0,
              scout: 0,
            },
          },
        };
      }),
      ...(opts.extraState ?? {}),
    }));

    setTestSandboxOpen(false);
    if (opts.openRegion3D !== false) {
      setActiveRegion3D({ cityId: 'lam_son', mode: 'base_build' });
    } else {
      setActiveRegion3D(null);
    }
  };

  const demoScenarioTutorialStart = () => {
    applyDemoBaseState({
      demoId: 'm1',
      demoBadge: 'Mốc 01',
      demoTitle: 'Khởi Đầu & Hướng Dẫn Tân Thủ',
      day: 1,
      month: 2,
      year: 1416,
      layout: generateLamSonStarterLayout('lam_son'),
      resourcesPatch: {
        gold: 600,
        food: 3500,
        wood: 220,
        ironOre: 80,
        weapons: 150,
        swords: 60,
        spears: 50,
        bows: 40,
        clothes: 60,
        morale: 85,
        eliteTroops: 0,
      },
      troops: 70,
      idleLaborers: 160,
      suspicion: 8,
      tutorialOn: true,
      extraState: {
        pendingRefugees: [],
        activeWatchtowerScouts: {},
        activeNormalHunt: {},
        scoutedRegionIds: {},
      },
    });
  };

  const demoScenarioHarvestAndProduction = () => {
    applyDemoBaseState({
      demoId: 'm2',
      demoBadge: 'Mốc 02',
      demoTitle: 'Vụ Mùa Chiêm (15/5) & Lò Rèn',
      day: 14,
      month: 5,
      year: 1416,
      layout: buildProgressionLayout('early'),
      resourcesPatch: {
        gold: 520,
        food: 2400,
        wood: 180,
        ironOre: 95,
        weapons: 160,
        swords: 70,
        spears: 50,
        bows: 40,
        morale: 86,
        eliteTroops: 0,
      },
      troops: 110,
      idleLaborers: 140,
      suspicion: 22,
    });
  };

  const demoScenarioRefugeesAndAuction = () => {
    applyDemoBaseState({
      demoId: 'm3',
      demoBadge: 'Mốc 03',
      demoTitle: 'Cổng Thành, Lưu Dân & Đấu Giá',
      day: 10,
      month: 8,
      year: 1416,
      layout: buildProgressionLayout('mid'),
      resourcesPatch: {
        gold: 740,
        food: 3800,
        wood: 280,
        ironOre: 130,
        weapons: 210,
        swords: 90,
        spears: 60,
        bows: 60,
        morale: 88,
        eliteTroops: 0,
      },
      troops: 165,
      idleLaborers: 150,
      suspicion: 34,
      extraState: {
        lastAuctionMonthKey: null,
        foragedInventory: [
          { uid: 'demo_item_1', itemId: 'nhan_sam', name: 'Nhân Sâm Núi', rare: true, basePrice: 120 },
          { uid: 'demo_item_2', itemId: 'nhung_huou', name: 'Nhung Hươu Lam Sơn', rare: true, basePrice: 95 },
          { uid: 'demo_item_3', itemId: 'mat_ong_rung', name: 'Mật Ong Rừng', rare: false, basePrice: 28 },
          { uid: 'demo_item_4', itemId: 'thao_duoc', name: 'Thảo Dược Cổ Truyền', rare: false, basePrice: 22 },
        ],
        pendingRefugees: [
          {
            id: 'demo_ref_1',
            originName: 'huyện Lôi Dương',
            idleCount: 12,
            unfitCount: 4,
            totalCount: 16,
            foodCost: 24,
            daysRemaining: 28,
            arrivalDate: '10/8/1416',
          },
          {
            id: 'demo_ref_2',
            originName: 'huyện Nông Cống',
            idleCount: 9,
            unfitCount: 3,
            totalCount: 12,
            foodCost: 18,
            daysRemaining: 25,
            arrivalDate: '10/8/1416',
          },
        ],
      },
    });
  };

  const demoScenarioScoutAndRareHunt = () => {
    const scouted: Record<string, number> = {};
    for (const d of ALL_DISTRICTS.slice(0, 4)) {
      scouted[d.id] = 100;
    }
    applyDemoBaseState({
      demoId: 'm4',
      demoBadge: 'Mốc 04',
      demoTitle: 'Do Thám, Săn Cấp 4 & Tuần Tra',
      day: 2,
      month: 11,
      year: 1416,
      layout: buildProgressionLayout('late'),
      resourcesPatch: {
        gold: 1350,
        food: 5200,
        wood: 460,
        ironOre: 240,
        weapons: 340,
        swords: 140,
        spears: 110,
        bows: 90,
        morale: 90,
        eliteTroops: 35,
      },
      troops: 260,
      idleLaborers: 180,
      suspicion: 58,
      extraState: {
        scoutedRegionIds: scouted,
        watchtowerLastRareHuntDay: {},
      },
    });
  };

  const demoScenarioMingRaidModal = () => {
    applyDemoBaseState({
      demoId: 'm5',
      demoBadge: 'Mốc 05',
      demoTitle: 'Giặc Minh Càn Quét (3 Đối Sách 2D)',
      day: 18,
      month: 4,
      year: 1417,
      layout: buildProgressionLayout('late'),
      resourcesPatch: {
        gold: 2400,
        food: 15000,
        wood: 620,
        ironOre: 320,
        weapons: 960,
        swords: 380,
        spears: 310,
        bows: 270,
        morale: 88,
        eliteTroops: 150,
      },
      troops: 900,
      idleLaborers: 280,
      suspicion: 98,
      extraState: {
        garrisonSuspicion: {
          tay_do: 98,
          quan_du: 74,
          kinh_long: 62,
          da_cang: 58,
          nga_lac: 41,
        },
        pendingMingRaid: {
          cityId: 'lam_son',
          cityName: 'Lam Sơn',
          sourceName: 'Thành Tây Đô',
          sourceCityId: 'tay_do',
          enemyTroops: 1400,
        },
      },
    });
  };

  const demoScenarioAmbush3D = () => {
    applyDemoBaseState({
      demoId: 'm6',
      demoBadge: 'Mốc 06',
      demoTitle: 'Nghênh Chiến Sa Bàn (3 Ngày Bày Trận)',
      day: 20,
      month: 4,
      year: 1417,
      layout: buildProgressionLayout('late'),
      resourcesPatch: {
        gold: 2400,
        food: 15000,
        wood: 620,
        ironOre: 320,
        weapons: 960,
        swords: 380,
        spears: 310,
        bows: 270,
        morale: 88,
        eliteTroops: 150,
      },
      troops: 900,
      idleLaborers: 280,
      suspicion: 75,
      openRegion3D: false,
    });
    useGameStore.getState().startRaidInWarRoom(
      {
        cityId: 'lam_son',
        cityName: 'Lam Sơn',
        sourceCityId: 'quan_du',
        sourceName: 'Ải Quan Du',
        enemyTroops: 950,
      },
      'ambush'
    );
  };

  const demoScenarioDefense3D = () => {
    applyDemoBaseState({
      demoId: 'm7',
      demoBadge: 'Mốc 07',
      demoTitle: 'Cố Thủ Chấm Mực Lam Sơn',
      day: 22,
      month: 4,
      year: 1417,
      layout: buildProgressionLayout('late'),
      resourcesPatch: {
        gold: 2400,
        food: 15000,
        wood: 620,
        ironOre: 320,
        weapons: 960,
        swords: 380,
        spears: 310,
        bows: 270,
        morale: 88,
        eliteTroops: 160,
      },
      troops: 920,
      idleLaborers: 280,
      suspicion: 85,
      openRegion3D: false,
    });
    useGameStore.getState().startRaidInWarRoom(
      {
        cityId: 'lam_son',
        cityName: 'Lam Sơn',
        sourceCityId: 'tay_do',
        sourceName: 'Thành Tây Đô',
        enemyTroops: 1400,
      },
      'defense'
    );
  };

  const demoScenarioChiLinhEvacuation = () => {
    applyDemoBaseState({
      demoId: 'm8',
      demoBadge: 'Mốc 08',
      demoTitle: 'Rút Lui Lên Núi Chí Linh (Du Kích 2D)',
      day: 8,
      month: 9,
      year: 1417,
      layout: buildProgressionLayout('late'),
      resourcesPatch: {
        gold: 2200,
        food: 15000,
        wood: 560,
        ironOre: 280,
        weapons: 900,
        swords: 350,
        spears: 300,
        bows: 250,
        morale: 86,
        eliteTroops: 140,
      },
      troops: 900,
      idleLaborers: 260,
      suspicion: 65,
      openRegion3D: false,
    });
    useGameStore.getState().startRaidInWarRoom(
      {
        cityId: 'lam_son',
        cityName: 'Lam Sơn',
        sourceCityId: 'da_cang',
        sourceName: 'Đồn Đa Căng',
        enemyTroops: 1150,
      },
      'evacuate'
    );
  };

  const demoScenarioUprisingVictoryReady = () => {
    const scouted: Record<string, number> = {};
    for (const d of ALL_DISTRICTS) scouted[d.id] = 1;
    applyDemoBaseState({
      demoId: 'm9',
      demoBadge: 'Mốc 09',
      demoTitle: 'Đại Bản Doanh Lv.4 & Phất Cờ Hạng S',
      day: 2,
      month: 1,
      year: 1418,
      layout: buildProgressionLayout('max'),
      resourcesPatch: {
        gold: 6800,
        food: 38000,
        wood: 1800,
        ironOre: 920,
        weapons: 3200,
        swords: 1200,
        spears: 1050,
        bows: 950,
        clothes: 1200,
        morale: 95,
        eliteTroops: 850,
      },
      troops: 3200,
      idleLaborers: 420,
      suspicion: 42,
      extraState: {
        scoutedRegionIds: scouted,
        campaignStats: {
          raidsRepelled: 3,
          siegesAttempted: 1,
          citiesCaptured: 1,
          buildingsConstructed: 24,
          questsClaimed: 8,
        },
      },
    });
  };

  const demoScenarioUprisingCinematicNow = () => {
    demoScenarioUprisingVictoryReady();
    useUIStore.getState().setActiveDemoScenario({
      id: 'm11',
      badge: 'Mốc 11',
      title: 'Hoạt Ảnh Phất Cờ Khởi Nghĩa (Hạng S)',
      returnTab: 'demo',
    });
    useGameStore.getState().triggerPreUprisingVictory();
  };

  const demoScenarioDefeatAndCheckpoint = () => {
    applyDemoBaseState({
      demoId: 'm10',
      demoBadge: 'Mốc 10',
      demoTitle: 'Thất Bại & Phục Hồi Checkpoint',
      day: 1,
      month: 8,
      year: 1417,
      layout: buildProgressionLayout('mid'),
      resourcesPatch: { gold: 650, food: 3200, wood: 260, ironOre: 120, weapons: 220, morale: 82, eliteTroops: 20 },
      troops: 210,
      suspicion: 40,
      extraState: {
        campaignStats: {
          raidsRepelled: 2,
          siegesAttempted: 0,
          citiesCaptured: 0,
          buildingsConstructed: 12,
          questsClaimed: 5,
        },
      },
    });
    // Tạo sẵn mốc Auto-Checkpoint hợp lệ trước khi mô phỏng trạng thái Thất Bại
    useGameStore.getState().createAutoCheckpoint('Đầu Quý (1/8/1417)');
    useGameStore.setState({
      day: 19,
      month: 9,
      year: 1417,
      resources: {
        ...useGameStore.getState().resources,
        food: 0,
        morale: 10,
      },
      zeroFoodDays: 7,
      gameStatus: 'defeat',
      defeatReason: 'Bản doanh Lam Sơn bị giặc Minh san phẳng, Chúa công chiến tử giữa vòng vây trùng điệp...',
    });
  };

  const selectedBuildingSpec = useMemo(() => BASE_BUILDING_CATALOG[selectedBuilding], [selectedBuilding]);
  const unlockedGeneralsCount = useMemo(() => generals.filter((g) => g.unlocked).length, [generals]);

  return (
    <div className="fixed inset-0 z-[2950] flex flex-col bg-[#161310] text-[#f4ead5] font-serif select-none">
      {/* Top Header */}
      <header className="h-14 shrink-0 px-4 border-b border-[#8c6b44]/35 bg-[#1f1a15] flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <FlaskConical className="w-5 h-5 text-[#f59e0b]" />
          <div>
            <h1 className="text-sm md:text-base font-black tracking-wide text-[#fde68a]">
              KHU THỬ NGHIỆM (TEST SANDBOX)
            </h1>
            <p className="text-[11px] text-[#c2b299] hidden sm:block">
              Kiểm tra Model 3D · Giả lập Chiến đấu 3D · Thử nghiệm Cơ chế Game (Ctrl+Shift+T)
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1.5 bg-black/30 p-1 rounded-lg border border-[#8c6b44]/30">
          <button
            type="button"
            onClick={() => setActiveTab('models')}
            className={`px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === 'models' ? 'bg-[#8c2d19] text-[#fef08a]' : 'text-[#d6c6ac] hover:bg-white/5'
            }`}
          >
            <Box size={14} />
            <span>Model 3D</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('combat')}
            className={`px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === 'combat' ? 'bg-[#8c2d19] text-[#fef08a]' : 'text-[#d6c6ac] hover:bg-white/5'
            }`}
          >
            <Swords size={14} />
            <span>Dòng Mực Chiến Sự</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mechanics')}
            className={`px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === 'mechanics' ? 'bg-[#8c2d19] text-[#fef08a]' : 'text-[#d6c6ac] hover:bg-white/5'
            }`}
          >
            <Hammer size={14} />
            <span>Cơ Chế Game</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('demo')}
            className={`px-3 py-1.5 rounded text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              activeTab === 'demo' ? 'bg-[#8c2d19] text-[#fef08a]' : 'text-[#d6c6ac] hover:bg-white/5'
            }`}
          >
            <Presentation size={14} />
            <span>Kịch Bản Demo</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setTestSandboxOpen(false)}
          className="px-3 py-1.5 rounded border border-[#8c6b44]/50 bg-black/25 hover:bg-white/10 text-xs font-bold text-[#f4ead5] flex items-center gap-1.5 cursor-pointer"
        >
          <X size={14} />
          <span>Đóng</span>
        </button>
      </header>

      {/* Main Content */}
      {activeTab === 'models' && (
        <div className="flex-1 min-h-0 flex">
          {/* Left Catalog Sidebar */}
          <aside className="w-64 shrink-0 border-r border-[#8c6b44]/30 bg-[#1b1713] flex flex-col">
            <div className="p-2 grid grid-cols-2 gap-1.5 border-b border-[#8c6b44]/25">
              <button
                type="button"
                onClick={() => setCategory('buildings')}
                className={`px-2 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  category === 'buildings' ? 'bg-[#8c2d19] text-[#fef08a]' : 'bg-black/25 text-[#c9b99e] hover:bg-white/5'
                }`}
              >
                <Castle size={13} /> Công trình (13)
              </button>
              <button
                type="button"
                onClick={() => setCategory('units')}
                className={`px-2 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  category === 'units' ? 'bg-[#8c2d19] text-[#fef08a]' : 'bg-black/25 text-[#c9b99e] hover:bg-white/5'
                }`}
              >
                <Users size={13} /> Quân &amp; NPC (9)
              </button>
              <button
                type="button"
                onClick={() => setCategory('nature')}
                className={`px-2 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  category === 'nature' ? 'bg-[#8c2d19] text-[#fef08a]' : 'bg-black/25 text-[#c9b99e] hover:bg-white/5'
                }`}
              >
                <Trees size={13} /> Cảnh vật (10)
              </button>
              <button
                type="button"
                onClick={() => setCategory('gallery')}
                className={`px-2 py-1.5 rounded text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer ${
                  category === 'gallery' ? 'bg-[#8c2d19] text-[#fef08a]' : 'bg-black/25 text-[#c9b99e] hover:bg-white/5'
                }`}
              >
                <Grid3X3 size={13} /> Trưng bày hết
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {category === 'buildings' &&
                BUILDING_LIST.map((spec) => (
                  <button
                    key={spec.type}
                    type="button"
                    onClick={() => {
                      setSelectedBuilding(spec.type);
                      setBuildingLevel((lvl) => Math.min(lvl, spec.maxLevel));
                    }}
                    className={`w-full text-left px-2.5 py-2 rounded text-xs transition flex items-center justify-between cursor-pointer ${
                      selectedBuilding === spec.type
                        ? 'bg-[#8c2d19]/80 text-[#fef08a] font-bold border border-[#f59e0b]/40'
                        : 'hover:bg-white/5 text-[#e2d4bc]'
                    }`}
                  >
                    <span>{spec.name}</span>
                    <span className="text-[10px] opacity-75">
                      {spec.spanCols}×{spec.spanRows}
                    </span>
                  </button>
                ))}

              {category === 'units' &&
                UNIT_CATALOG.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setSelectedUnitId(u.id)}
                    className={`w-full text-left px-2.5 py-2 rounded text-xs transition cursor-pointer ${
                      selectedUnitId === u.id
                        ? 'bg-[#8c2d19]/80 text-[#fef08a] font-bold border border-[#f59e0b]/40'
                        : 'hover:bg-white/5 text-[#e2d4bc]'
                    }`}
                  >
                    {u.label}
                  </button>
                ))}

              {category === 'nature' &&
                NATURE_CATALOG.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedNatureId(n.id)}
                    className={`w-full text-left px-2.5 py-2 rounded text-xs transition cursor-pointer ${
                      selectedNatureId === n.id
                        ? 'bg-[#8c2d19]/80 text-[#fef08a] font-bold border border-[#f59e0b]/40'
                        : 'hover:bg-white/5 text-[#e2d4bc]'
                    }`}
                  >
                    {n.label}
                  </button>
                ))}

              {category === 'gallery' && (
                <div className="p-2.5 text-xs text-[#c9b99e] leading-relaxed space-y-2">
                  <p className="font-bold text-[#fde68a]">Trưng bày toàn bộ 13 công trình</p>
                  <p>
                    Xếp cạnh nhau trên lưới để so sánh tỷ lệ kích thước, độ cao mái tranh và bảng màu giữa các công trình.
                  </p>
                </div>
              )}
            </div>
          </aside>

          {/* Center 3D Viewport + Controls */}
          <div className="flex-1 min-w-0 flex flex-col">
            {/* Inspector Toolbar */}
            <div className="shrink-0 px-3 py-2 border-b border-[#8c6b44]/25 bg-[#1f1a15]/90 flex flex-wrap items-center gap-2 text-xs">
              {(category === 'buildings' || category === 'gallery') && (
                <>
                  <div className="flex items-center gap-1 bg-black/30 px-2 py-1 rounded border border-[#8c6b44]/30">
                    <span className="text-[11px] text-[#c2b299] mr-1">Cấp:</span>
                    {[1, 2, 3, 4]
                      .filter((lvl) => category === 'gallery' || lvl <= selectedBuildingSpec.maxLevel)
                      .map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setBuildingLevel(lvl)}
                          className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                            buildingLevel === lvl ? 'bg-[#f59e0b] text-[#1a1209]' : 'hover:bg-white/10 text-[#e2d4bc]'
                          }`}
                        >
                          Lv.{lvl}
                        </button>
                      ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsConstructing((v) => !v)}
                    className={`px-2.5 py-1 rounded border font-bold cursor-pointer ${
                      isConstructing
                        ? 'bg-[#b45309] border-[#fbbf24]/50 text-[#fef08a]'
                        : 'bg-black/30 border-[#8c6b44]/30 text-[#d6c6ac]'
                    }`}
                  >
                    {isConstructing ? 'Đang xây dựng' : 'Hoàn chỉnh'}
                  </button>
                </>
              )}

              {(category === 'buildings' || category === 'units' || category === 'gallery') && (
                <button
                  type="button"
                  onClick={() => setIsEnemy((v) => !v)}
                  className={`px-2.5 py-1 rounded border font-bold cursor-pointer ${
                    isEnemy
                      ? 'bg-[#1e3a8a] border-[#60a5fa]/50 text-[#dbeafe]'
                      : 'bg-[#7f1d1d] border-[#f87171]/40 text-[#fee2e2]'
                  }`}
                >
                  Phe: {isEnemy ? 'Quân Minh' : 'Lam Sơn'}
                </button>
              )}

              {category === 'buildings' && selectedBuilding === 'wall' && (
                <div className="flex items-center gap-1 bg-black/30 px-2 py-1 rounded border border-[#8c6b44]/30">
                  <span className="text-[11px] text-[#c2b299]">Kiểu nối tường:</span>
                  <input
                    type="range"
                    min={0}
                    max={15}
                    value={wallMask}
                    onChange={(e) => setWallMask(Number(e.target.value))}
                    className="w-20 accent-[#f59e0b]"
                  />
                  <span className="w-5 text-center font-bold">{wallMask}</span>
                </div>
              )}

              {category === 'buildings' && selectedBuilding === 'gate' && (
                <button
                  type="button"
                  onClick={() => setGateOpen((v) => !v)}
                  className={`px-2.5 py-1 rounded border font-bold cursor-pointer ${
                    gateOpen ? 'bg-[#065f46] border-[#34d399]/40 text-white' : 'bg-black/30 border-[#8c6b44]/30'
                  }`}
                >
                  {gateOpen ? 'Cổng: Mở' : 'Cổng: Đóng'}
                </button>
              )}

              {category === 'units' && (
                <div className="flex items-center gap-1 bg-black/30 px-2 py-1 rounded border border-[#8c6b44]/30">
                  <span className="text-[11px] text-[#c2b299] mr-1">Hoạt ảnh:</span>
                  {(['idle', 'walk', 'chop'] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setUnitAnimMode(mode)}
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                        unitAnimMode === mode ? 'bg-[#f59e0b] text-[#1a1209]' : 'hover:bg-white/10 text-[#e2d4bc]'
                      }`}
                    >
                      {mode === 'idle' ? 'Đứng' : mode === 'walk' ? 'Đi' : 'Chặt'}
                    </button>
                  ))}
                </div>
              )}

              <div className="ml-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setLightingMode((m) => (m === 'day' ? 'dusk' : m === 'dusk' ? 'night' : 'day'))
                  }
                  className="px-2.5 py-1 rounded bg-black/30 border border-[#8c6b44]/30 hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                >
                  {lightingMode === 'day' ? (
                    <Sun size={13} className="text-[#fde047]" />
                  ) : lightingMode === 'dusk' ? (
                    <Sunset size={13} className="text-[#fb923c]" />
                  ) : (
                    <Moon size={13} className="text-[#93c5fd]" />
                  )}
                  <span>{lightingMode === 'day' ? 'Ngày' : lightingMode === 'dusk' ? 'Hoàng hôn' : 'Đêm'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowGrid((v) => !v)}
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    showGrid ? 'bg-[#365314] border-[#84cc16]/40 text-[#ecfccb]' : 'bg-black/30 border-[#8c6b44]/30'
                  }`}
                >
                  Lưới
                </button>
                <button
                  type="button"
                  onClick={() => setShowBounds((v) => !v)}
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    showBounds ? 'bg-[#713f12] border-[#facc15]/50 text-[#fef08a]' : 'bg-black/30 border-[#8c6b44]/30'
                  }`}
                >
                  Khung đo
                </button>
                <button
                  type="button"
                  onClick={() => setAutoRotate((v) => !v)}
                  className={`px-2.5 py-1 rounded border flex items-center gap-1 cursor-pointer ${
                    autoRotate ? 'bg-[#8c2d19] border-[#f59e0b]/40 text-[#fef08a]' : 'bg-black/30 border-[#8c6b44]/30'
                  }`}
                >
                  <RotateCw size={13} /> Xoay
                </button>
                <button
                  type="button"
                  onClick={handleResetCamera}
                  className="px-2.5 py-1 rounded bg-black/30 border border-[#8c6b44]/30 hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw size={13} /> Góc nhìn
                </button>
              </div>
            </div>

            {/* 3D Canvas Container */}
            <div className="relative flex-1 min-h-0">
              <div ref={mountRef} className="w-full h-full" />

              {/* Model Info HUD */}
              <div className="pointer-events-none absolute bottom-3 left-3 px-3.5 py-2.5 rounded-lg bg-black/70 border border-[#8c6b44]/40 text-xs backdrop-blur-sm space-y-0.5">
                <div className="font-bold text-[#fde68a]">
                  {category === 'buildings'
                    ? `${selectedBuildingSpec.name} (Cấp ${buildingLevel})`
                    : category === 'units'
                    ? UNIT_CATALOG.find((u) => u.id === selectedUnitId)?.label
                    : category === 'nature'
                    ? NATURE_CATALOG.find((n) => n.id === selectedNatureId)?.label
                    : 'Trưng bày toàn bộ 13 công trình'}
                </div>
                <div className="text-[11px] text-[#d6c6ac]">
                  Meshes: <strong className="text-white">{modelStats.meshes}</strong> · Tam giác:{' '}
                  <strong className="text-white">{modelStats.tris.toLocaleString()}</strong> · Kích thước:{' '}
                  <strong className="text-white">{modelStats.size}</strong>
                </div>
                <div className="text-[10px] text-[#a8987e]">
                  Kéo chuột trái để xoay · Cuộn để zoom · Chuột phải để dịch chuyển
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'combat' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="p-4 rounded-lg bg-[#1f1a15] border border-[#8c6b44]/40 text-xs text-[#d6c6ac] space-y-2">
              <div>
                Khu vực thử nghiệm cơ chế <strong className="text-[#fde68a]">Sa Bàn Chiến Sự 2D — Dòng Mực Chảy &amp; Tình Báo Sống</strong>. Mỗi kịch bản sẽ nạp thẳng dữ liệu chiến sự mới vào Sa Bàn để test thực tế.
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2 border-t border-[#8c6b44]/25">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span>Quân Lam Sơn:</span>
                    <strong className="text-[#fde68a]">{testLsTroops}</strong>
                  </div>
                  <input
                    type="range"
                    min={300}
                    max={2500}
                    step={50}
                    value={testLsTroops}
                    onChange={(e) => setTestLsTroops(Number(e.target.value))}
                    className="w-full accent-[#f59e0b]"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span>Quân Minh:</span>
                    <strong className="text-[#fca5a5]">{testMingTroops}</strong>
                  </div>
                  <input
                    type="range"
                    min={600}
                    max={3500}
                    step={100}
                    value={testMingTroops}
                    onChange={(e) => setTestMingTroops(Number(e.target.value))}
                    className="w-full accent-[#ef4444]"
                  />
                </div>
                <div>
                  <div className="mb-1">Học thuyết Quân Minh:</div>
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        { id: 'random', label: 'Ngẫu nhiên' },
                        { id: 'pincer', label: 'Gọng kìm' },
                        { id: 'feint_flank', label: 'Nghi binh' },
                        { id: 'supply_march', label: 'Chờ lương' },
                        { id: 'blitz', label: 'Đánh nhanh' },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setTestDoctrine(d.id)}
                        className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                          testDoctrine === d.id
                            ? 'bg-[#f59e0b] text-[#1a1209]'
                            : 'bg-black/30 text-[#d6c6ac] hover:bg-white/10'
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* 1. Sa Bàn Tiêu Chuẩn */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/45 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#fde68a] font-black text-base">
                    <Compass className="w-5 h-5 text-[#f59e0b]" />
                    <span>1. Sa Bàn Chiến Sự Tiêu Chuẩn</span>
                  </div>
                  <p className="text-xs text-[#c2b299] leading-relaxed">
                    Khởi tạo đợt tiến công Minh theo học thuyết đã chọn cùng 2 dòng mực Lam Sơn, tạm dừng để bạn vẽ lộ trình, đổi hình thái và thử Real-time.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={launchStandardInkWar}
                  className="w-full py-2.5 rounded-lg bg-[#8c2d19] hover:bg-[#a6361f] text-[#fef08a] font-bold text-xs cursor-pointer transition"
                >
                  Vào Sa Bàn Tiêu Chuẩn
                </button>
              </div>

              {/* 2. Tập Kích Mạn Sườn & Gọng Kìm */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/45 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#fde68a] font-black text-base">
                    <GitBranch className="w-5 h-5 text-[#2dd4bf]" />
                    <span>2. Tập Kích Mạn Sườn &amp; Gọng Kìm</span>
                  </div>
                  <p className="text-xs text-[#c2b299] leading-relaxed">
                    Đặt sẵn dòng mực Minh kéo dài ngang Thọ Xuân và 2 mũi Lam Sơn (1 mũi đã tụ phục kích 95% ở sườn Bắc, 1 mũi ép sườn Nam). Bật Real-time để xem hiệu ứng ngấm mạn sườn, gọng kìm x2 và chẻ đôi!
                  </p>
                </div>
                <button
                  type="button"
                  onClick={launchFlankAmbushScenario}
                  className="w-full py-2.5 rounded-lg bg-[#0f766e] hover:bg-[#0d9488] text-[#fefce8] font-bold text-xs cursor-pointer transition"
                >
                  Mở Kịch Bản Tập Kích &amp; Gọng Kìm
                </button>
              </div>

              {/* 3. Cắt Mạch Lương Thảo */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/45 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#fde68a] font-black text-base">
                    <Package className="w-5 h-5 text-[#eab308]" />
                    <span>3. Cắt Mạch Lương Thảo (Mực Vàng)</span>
                  </div>
                  <p className="text-xs text-[#c2b299] leading-relaxed">
                    Chủ lực Minh đang đi chậm chờ tiếp tế từ Thành Tây Đô; đoàn vận lương mảnh màu vàng đang nối ra. Cho mũi kỵ binh Lam Sơn cắt ngang để thấy chủ lực địch bị khô mực.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={launchSupplyCutScenario}
                  className="w-full py-2.5 rounded-lg bg-[#a16207] hover:bg-[#ca8a04] text-[#fefce8] font-bold text-xs cursor-pointer transition"
                >
                  Mở Kịch Bản Cắt Mạch Lương
                </button>
              </div>

              {/* 4. Trinh Thám & Giải Mã Mảnh Bản Đồ */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/45 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-[#fde68a] font-black text-base">
                    <Eye className="w-5 h-5 text-[#38bdf8]" />
                    <span>4. Giải Đố Tình Báo &amp; Bút Vẽ Suy Luận</span>
                  </div>
                  <p className="text-xs text-[#c2b299] leading-relaxed">
                    Nạp sẵn 3 mật báo Vọng Gác chưa giải mã (xuất phát, hạ trại chờ lương, dấu hiệu tách nhánh) để test giải mã mảnh giấy xé, bút dự đoán địch và bút quân lương vàng.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={launchIntelPuzzleScenario}
                  className="w-full py-2.5 rounded-lg bg-[#1e3a8a] hover:bg-[#1d4ed8] text-[#dbeafe] font-bold text-xs cursor-pointer transition"
                >
                  Mở Kịch Bản Tình Báo Sống
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'mechanics' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-5xl mx-auto space-y-6">
            {/* Live Snapshot */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-[#1f1a15] border border-[#8c6b44]/35">
                <div className="text-[#a8987e]">Thời gian hiện tại</div>
                <div className="text-base font-black text-[#fde68a] mt-0.5">
                  {day}/{month}/{year}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#1f1a15] border border-[#8c6b44]/35">
                <div className="text-[#a8987e]">Vàng / Lương / Khí giới</div>
                <div className="text-sm font-bold text-[#f4ead5] mt-1">
                  {resources.gold.toLocaleString()} · {resources.food.toLocaleString()} · {resources.weapons.toLocaleString()}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#1f1a15] border border-[#8c6b44]/35">
                <div className="text-[#a8987e]">Độ nghi ngờ</div>
                <div className="text-base font-black text-[#fca5a5] mt-0.5">{Math.round(suspicion)}%</div>
              </div>
              <div className="p-3 rounded-lg bg-[#1f1a15] border border-[#8c6b44]/35">
                <div className="text-[#a8987e]">Danh tướng mở khóa</div>
                <div className="text-base font-black text-[#93c5fd] mt-0.5">
                  {unlockedGeneralsCount} / {generals.length}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#1f1a15] border border-[#8c6b44]/35">
                <div className="text-[#a8987e]">Dòng mực / Mật báo</div>
                <div className="text-base font-black text-[#fde68a] mt-0.5">
                  {inkStreams.length} dòng · {intelClues.length} tin
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Tài nguyên & Quân lực */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/40 space-y-3">
                <div className="flex items-center gap-2 font-black text-sm text-[#fde68a]">
                  <Coins size={16} /> <span>Tài Nguyên &amp; Lực Lượng</span>
                </div>
                <button
                  type="button"
                  onClick={grantAbundantResources}
                  className="w-full py-2 px-3 rounded bg-black/35 hover:bg-white/10 border border-[#8c6b44]/40 text-xs font-bold text-left cursor-pointer"
                >
                  +10.000 Vàng, Lương, Gỗ, Quặng, Binh khí
                </button>
                <button
                  type="button"
                  onClick={grantTroopsAndPop}
                  className="w-full py-2 px-3 rounded bg-black/35 hover:bg-white/10 border border-[#8c6b44]/40 text-xs font-bold text-left cursor-pointer"
                >
                  +500 Quân (Đao/Giáo/Cung) &amp; +300 Dân Lam Sơn
                </button>
                <button
                  type="button"
                  onClick={unlockAllGenerals}
                  className="w-full py-2 px-3 rounded bg-black/35 hover:bg-white/10 border border-[#8c6b44]/40 text-xs font-bold text-left cursor-pointer"
                >
                  Mở khóa toàn bộ Danh Tướng ({generals.length})
                </button>
              </div>

              {/* Thời gian, Trinh thám & Sự kiện */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/40 space-y-3">
                <div className="flex items-center gap-2 font-black text-sm text-[#fde68a]">
                  <FastForward size={16} /> <span>Thời Gian, Do Thám &amp; Chiến Sự</span>
                </div>
                <div className="p-2 rounded bg-black/30 border border-[#8c6b44]/30 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#c2b299]">
                    <Clock size={12} className="text-[#f59e0b]" />
                    <span>Chế độ dòng thời gian (Chỉ Dev):</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setTimeMode('hour')}
                      className={`py-1.5 rounded text-xs font-bold cursor-pointer border ${
                        timeMode === 'hour'
                          ? 'bg-[#8c2d19] text-[#fef08a] border-[#f59e0b]/50'
                          : 'bg-black/35 text-[#d6c6ac] border-[#8c6b44]/30 hover:bg-white/10'
                      }`}
                    >
                      Canh Giờ (Chuẩn)
                    </button>
                    <button
                      type="button"
                      onClick={() => setTimeMode('day')}
                      className={`py-1.5 rounded text-xs font-bold cursor-pointer border ${
                        timeMode === 'day'
                          ? 'bg-[#0f766e] text-[#fefce8] border-[#2dd4bf]/50'
                          : 'bg-black/35 text-[#d6c6ac] border-[#8c6b44]/30 hover:bg-white/10'
                      }`}
                    >
                      Theo Ngày (Test)
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[1, 10, 30].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => advanceDays(d)}
                      className="py-2 rounded bg-black/35 hover:bg-white/10 border border-[#8c6b44]/40 text-xs font-bold cursor-pointer"
                    >
                      +{d} Ngày
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSuspicionLevel(0)}
                    className="py-2 rounded bg-black/35 hover:bg-white/10 border border-[#8c6b44]/40 text-xs font-bold cursor-pointer"
                  >
                    Nghi ngờ = 0%
                  </button>
                  <button
                    type="button"
                    onClick={() => setSuspicionLevel(95)}
                    className="py-2 rounded bg-black/35 hover:bg-white/10 border border-[#8c6b44]/40 text-xs font-bold cursor-pointer"
                  >
                    Nghi ngờ = 95%
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowMainMenu(false);
                      setShowIntroCinematic(false);
                      useGameStore.setState({ activeStoryEventId: 'evt_1416_07_ming_patrol_skirmish' });
                      setTestSandboxOpen(false);
                    }}
                    className="py-2 rounded bg-amber-900/50 hover:bg-amber-800/60 border border-amber-500/40 text-xs font-bold text-amber-100 cursor-pointer"
                  >
                    Mở Sự Kiện Vệt Mực Sớm
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      useUIStore.getState().setPerfProfilerOpen(true);
                      setTestSandboxOpen(false);
                    }}
                    className="py-2 rounded bg-emerald-900/50 hover:bg-emerald-800/60 border border-emerald-500/40 text-xs font-bold text-emerald-100 cursor-pointer"
                  >
                    Bật Đo FPS / Heap
                  </button>
                </div>
                <button
                  type="button"
                  onClick={scoutAllThanhHoa}
                  className="w-full py-2 px-3 rounded bg-[#0f766e]/70 hover:bg-[#0d9488] border border-[#2dd4bf]/30 text-xs font-bold text-[#ccfbf1] text-left cursor-pointer"
                >
                  Do thám toàn bộ huyện Thanh Hóa ({ALL_DISTRICTS.length} huyện)
                </button>
                <button
                  type="button"
                  onClick={triggerTestMingCampaign}
                  className="w-full py-2 px-3 rounded bg-[#7f1d1d]/80 hover:bg-[#991b1b] border border-[#f87171]/40 text-xs font-bold text-[#fee2e2] text-left cursor-pointer"
                >
                  Sinh Đợt Tiến Công Minh Mới (Dòng Mực)
                </button>
              </div>

              {/* Vào Cảnh Thực Tế */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/40 space-y-3">
                <div className="flex items-center gap-2 font-black text-sm text-[#fde68a]">
                  <MapIcon size={16} /> <span>Vào Cảnh Thực Tế</span>
                </div>
                <button
                  type="button"
                  onClick={enterWarRoomSandbox}
                  className="w-full py-2.5 px-3 rounded bg-[#141b2d] hover:bg-[#1e293b] border border-[#f59e0b]/40 text-[#fef08a] text-xs font-bold text-left cursor-pointer"
                >
                  Mở Sa Bàn Chiến Sự 2D (Dòng Mực Chảy)
                </button>
                <button
                  type="button"
                  onClick={enterShowcase3DBase}
                  className="w-full py-2.5 px-3 rounded bg-[#8c2d19] hover:bg-[#a6361f] text-[#fef08a] text-xs font-bold text-left cursor-pointer"
                >
                  Mở Căn Cứ 3D Đầy Đủ (13 Công Trình)
                </button>
                <button
                  type="button"
                  onClick={enterWorldMapSandbox}
                  className="w-full py-2.5 px-3 rounded bg-[#1e3a8a]/80 hover:bg-[#1d4ed8] text-[#dbeafe] text-xs font-bold text-left cursor-pointer"
                >
                  Vào Bản Đồ 2D (Tài Nguyên &amp; Tướng Đầy Đủ)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'demo' && (
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-6xl mx-auto space-y-5">
            <div className="p-4 rounded-xl bg-[#1f1a15] border border-[#f59e0b]/40 text-xs text-[#e2d4bc] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="font-black text-sm text-[#fde68a] flex items-center gap-2">
                  <Presentation className="w-4 h-4 text-[#f59e0b]" />
                  <span>Bộ Kịch Bản Trình Diễn Hội Đồng Bảo Vệ Đồ Án (10 Mốc Toàn Diện)</span>
                </div>
                <p className="text-[#c2b299]">
                  Mỗi nút nạp sẵn dữ liệu chuẩn xác cho từng giai đoạn phát triển, sự kiện chiến đấu và kết cục Thắng/Thua để bạn chuyển cảnh ngay trong buổi bảo vệ mà không cần chờ thời gian chơi thật.
                </p>
              </div>
              <button
                type="button"
                onClick={enterWarRoomSandbox}
                className="px-3.5 py-2 rounded-lg bg-[#1e3a8a] hover:bg-[#1d4ed8] text-[#dbeafe] font-bold text-xs cursor-pointer flex items-center gap-1.5 shrink-0"
              >
                <Compass size={14} /> Mở nhanh Sa Bàn Chiến Sự 2D
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  badge: 'Mốc 01 · 01/02/1416',
                  title: 'Khởi Đầu & Hướng Dẫn Tân Thủ',
                  desc: 'Nhà Chính Lv.0, 2 Kho hư hại 45%, 2 Nhà Dân, chưa có Cổng Thành. Mở đầy đủ chuỗi chỉ dẫn 13 bước (gồm chuyển thẻ Sản xuất, cắt cử tướng, tự do tương tác lúc đang xây).',
                  btn: 'Chạy Mốc 1 (Tân Thủ)',
                  tone: 'bg-[#8c2d19] hover:bg-[#a6361f] text-[#fef08a]',
                  onClick: demoScenarioTutorialStart,
                },
                {
                  badge: 'Mốc 02 · 14/05/1416',
                  title: 'Vụ Mùa Chiêm (15/5) & Lò Rèn',
                  desc: 'Đại Bản Doanh Lv.1, Đồn Điền sát ngày gặt Vụ Chiêm (1 ngày nữa thu hoạch), Lò Rèn đang đúc mẻ Kiếm, Trại Luyện Binh (1 đoàn tuần tra) & 2 Nhà Dân (4 dân đi lại).',
                  btn: 'Chạy Mốc 2 (Sản Xuất)',
                  tone: 'bg-emerald-800 hover:bg-emerald-700 text-white',
                  onClick: demoScenarioHarvestAndProduction,
                },
                {
                  badge: 'Mốc 03 · 10/08/1416',
                  title: 'Cổng Thành, Lưu Dân & Đấu Giá',
                  desc: 'Căn cứ Lv.2 có Cổng Thành với 2 đoàn Lưu Dân chờ trực tiếp ngoài cổng 3D, Chợ Phiên Lv.2 và kho bảo vật quý (Nhân Sâm, Nhung Hươu) sẵn sàng mở phiên Đấu Giá.',
                  btn: 'Chạy Mốc 3 (Lưu Dân & Chợ)',
                  tone: 'bg-[#a16207] hover:bg-[#ca8a04] text-[#fefce8]',
                  onClick: demoScenarioRefugeesAndAuction,
                },
                {
                  badge: 'Mốc 04 · 02/11/1416',
                  title: 'Do Thám, Săn Cấp 4 & Tuần Tra',
                  desc: 'Căn cứ Lv.3 có Chòi Canh Lv.4 sẵn sàng Săn Bảo Vật Hiếm, đã mở 4 huyện lân cận để vào Chợ Huyện mua gỗ/quặng, 2 Trại Luyện Binh (2 đoàn tuần tra) & 4 Nhà Dân (8 dân).',
                  btn: 'Chạy Mốc 4 (Do Thám & Săn)',
                  tone: 'bg-[#0f766e] hover:bg-[#0d9488] text-[#fefce8]',
                  onClick: demoScenarioScoutAndRareHunt,
                },
                {
                  badge: 'Mốc 05 · Nghi Ngờ 100%',
                  title: 'Giặc Minh Càn Quét (3 Đối Sách 2D)',
                  desc: 'Kích hoạt cảnh báo càn quét với hệ thống độ nghi ngờ theo từng thành Minh (Tây Đô, Quan Du, Đa Căng...), mở bảng chọn 3 phương án Sa Bàn Chiến Sự 2D.',
                  btn: 'Mở Bảng 3 Đối Sách',
                  tone: 'bg-red-800 hover:bg-red-700 text-white',
                  onClick: demoScenarioMingRaidModal,
                },
                {
                  badge: 'Mốc 06 · Sa Bàn 2D',
                  title: 'Nghênh Chiến (3 Ngày Bày Trận)',
                  desc: 'Vào Sa Bàn 2D trước 3 ngày quân Minh rời Ải Quan Du. Trải nghiệm bảng đoàn quân & chiến lực, kéo đường trực tiếp, cử thám mã chủ động và ghép mảnh thủy mặc!',
                  btn: 'Vào Sa Bàn Nghênh Chiến',
                  tone: 'bg-[#7c2d12] hover:bg-[#9a3412] text-[#fef08a]',
                  onClick: demoScenarioAmbush3D,
                },
                {
                  badge: 'Mốc 07 · Sa Bàn 2D',
                  title: 'Cố Thủ Bản Doanh Lam Sơn',
                  desc: 'Toàn quân tụ thành chấm mực phòng thủ lớn ngay trong Lam Sơn (hưởng thưởng Tường, Cổng, Chòi, Chông) — có thể giữ thành hoặc tách nhánh xuất kích!',
                  btn: 'Vào Sa Bàn Cố Thủ',
                  tone: 'bg-[#7f1d1d] hover:bg-[#991b1b] text-[#fee2e2]',
                  onClick: demoScenarioDefense3D,
                },
                {
                  badge: 'Mốc 08 · Sa Bàn 2D',
                  title: 'Rút Lui Lên Núi Chí Linh',
                  desc: 'Nghĩa quân rút thành vệt mực lên Núi Chí Linh khi Đồn Đa Căng tiến vào đóng giữ Lam Sơn. Địch sẽ tự rút hoặc truy kích tùy động thái ẩn mình / cắt lương của bạn!',
                  btn: 'Vào Sa Bàn Chí Linh',
                  tone: 'bg-[#5c3e23] hover:bg-[#6e4927] text-[#fef08a]',
                  onClick: demoScenarioChiLinhEvacuation,
                },
                {
                  badge: 'Mốc 09 · 02/01/1418 · Hạng S',
                  title: 'Đại Bản Doanh Lv.4 & Phất Cờ Thắng',
                  desc: 'Đầy đủ 13 công trình nâng cấp tối đa, 18 thẻ đồng danh tướng hoàn chỉnh, 480 quân (90 Tinh Nhuệ), 8.500 lương, 680 binh khí — bấm "Phất Cờ Khởi Nghĩa" để xem Tổng Kết Hạng S!',
                  btn: 'Chạy Mốc 9 (Sẵn Sàng Phất Cờ)',
                  tone: 'bg-amber-600 hover:bg-amber-500 text-[#1a1209]',
                  onClick: demoScenarioUprisingVictoryReady,
                },
                {
                  badge: 'Mốc 10 · Thất Bại & Checkpoint',
                  title: 'Xử Thua & Phục Hồi Auto-Checkpoint',
                  desc: 'Mô phỏng Bản doanh bị san phẳng & Chúa công chiến tử (hoạt ảnh vỡ đôi thẻ Lê Lợi + đóng dấu Thất Bại + đếm chỉ số), kèm mốc Auto-Checkpoint để phục hồi.',
                  btn: 'Chạy Mốc 10 (Hoạt Ảnh Thất Bại)',
                  tone: 'bg-stone-700 hover:bg-stone-600 text-[#f4ead5]',
                  onClick: demoScenarioDefeatAndCheckpoint,
                },
                {
                  badge: 'Mốc 11 · Kết Cục Hạng S',
                  title: 'Hoạt Ảnh Phất Cờ Khởi Nghĩa Ngay',
                  desc: 'Chạy thẳng màn kết cục Phất Cờ Khởi Nghĩa: cờ chữ LÊ phất vòng cung, 5 thang đo phá mốc điểm, đóng dấu Bậc S & lời nhận xét.',
                  btn: 'Chạy Mốc 11 (Hoạt Ảnh Phất Cờ)',
                  tone: 'bg-[#8c2d19] hover:bg-[#b91c1c] text-[#fef08a]',
                  onClick: demoScenarioUprisingCinematicNow,
                },
              ].map((card) => (
                <div
                  key={card.badge}
                  className="p-4 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/40 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="px-2 py-0.5 rounded bg-black/40 border border-[#8c6b44]/35 text-[10px] font-bold text-[#fde68a]">
                        {card.badge}
                      </span>
                      {card.badge.includes('Hạng S') ? (
                        <Award size={15} className="text-[#f59e0b]" />
                      ) : card.badge.includes('100%') || card.badge.includes('Thất Bại') ? (
                        <ShieldAlert size={15} className="text-[#f87171]" />
                      ) : null}
                    </div>
                    <h3 className="text-sm font-black text-[#f4ead5]">{card.title}</h3>
                    <p className="text-[11px] text-[#c2b299] leading-relaxed">{card.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={card.onClick}
                    className={`w-full py-2 px-3 rounded-lg font-bold text-xs cursor-pointer transition ${card.tone}`}
                  >
                    {card.btn}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
