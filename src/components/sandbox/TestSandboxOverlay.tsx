import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  Castle,
  Compass,
  Coins,
  FastForward,
  Flame,
  FlaskConical,
  Grid3X3,
  Hammer,
  Map as MapIcon,
  RotateCcw,
  RotateCw,
  Shield,
  Sparkles,
  Sun,
  Sunset,
  Swords,
  Trees,
  Users,
  X,
} from 'lucide-react';
import { BASE_BUILDING_CATALOG, REGION_GRID_SIZE, getBuildingMaxHp } from '../../data/regionBuildings';
import type { CityNode } from '../../types';
import type { TacticalFormation } from '../../types/armyFormation';
import type {
  AmbushBattleState,
  BaseBuilding,
  BaseBuildingType,
  DefenseBattleState,
  RegionCombatUnit,
  RegionLayout,
  SiegeBattleState,
} from '../../types/region';
import { useGameStore } from '../../store/gameStore';
import { useUIStore } from '../../store/uiStore';
import { createAmbushBattle } from '../../utils/ambushCombatEngine';
import { createDefenseBattle } from '../../utils/defenseCombatEngine';
import { canPlaceOnRegionGrid, generateEnemyCityLayout } from '../../utils/regionLayoutGenerator';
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
  type VietnameseTreeKind,
} from '../../utils/region3DModels';
import { createSiegeBattle } from '../../utils/siegeCombatEngine';
import {
  createOutdoorIBL,
  getRealisticLawnMaterial,
  getRealisticPBRMaterial,
} from '../../utils/realisticPBRMaterials';
import { animateRiggedSoldierWalk, onSoldierBaseLoaded, preloadSoldierBaseModel } from '../../utils/soldierRigLoader';
import { Ambush3DModal } from '../region/Ambush3DModal';
import { Defense3DModal } from '../region/Defense3DModal';
import { Siege3DModal } from '../region/Siege3DModal';

type SandboxTab = 'models' | 'combat' | 'mechanics';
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

type ActiveTestBattle =
  | { type: 'ambush'; state: AmbushBattleState }
  | { type: 'defense'; state: DefenseBattleState }
  | { type: 'siege'; state: SiegeBattleState };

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

function createMockFormation(troops: number): TacticalFormation {
  const emptyGrid = Array.from({ length: 32 }, () => Array.from({ length: 32 }, () => null));
  return {
    id: 'test_formation_1',
    name: 'Đạo Quân Thử Nghiệm',
    cityId: 'lam_son',
    rows: 32,
    cols: 32,
    grid: emptyGrid,
    assignedGeneralIds: ['le_loi'],
    commanderGeneralId: 'le_loi',
    status: 'idle',
    createdAt: Date.now(),
    totalTroops: troops,
    totalWeapons: troops,
    totalHorses: Math.round(troops * 0.15),
    totalElephants: Math.max(0, Math.floor(troops / 250)),
    totalFoodCarried: 2000,
    faction: 'lam_son',
  };
}

function createMockCity(id: string, name: string, faction: 'lam_son' | 'ming', troops: number): CityNode {
  return {
    id,
    name,
    type: faction === 'ming' ? 'city' : 'camp',
    x: 50,
    y: 50,
    faction,
    troops,
    hasBase: faction === 'lam_son',
    level: troops >= 5000 ? 4 : troops >= 1800 ? 3 : troops >= 900 ? 2 : 1,
  };
}

export const TestSandboxOverlay: React.FC = () => {
  const setTestSandboxOpen = useUIStore((s) => s.setTestSandboxOpen);
  const setShowMainMenu = useUIStore((s) => s.setShowMainMenu);
  const setShowIntroCinematic = useUIStore((s) => s.setShowIntroCinematic);
  const setTutorialDismissed = useUIStore((s) => s.setTutorialDismissed);
  const setActiveRegion3D = useUIStore((s) => s.setActiveRegion3D);

  const day = useGameStore((s) => s.day);
  const month = useGameStore((s) => s.month);
  const year = useGameStore((s) => s.year);
  const resources = useGameStore((s) => s.resources);
  const suspicion = useGameStore((s) => s.suspicion);
  const generals = useGameStore((s) => s.generals);
  const tick = useGameStore((s) => s.tick);

  const [activeTab, setActiveTab] = useState<SandboxTab>('models');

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
  const [lightingMode, setLightingMode] = useState<'day' | 'dusk'>('day');
  const [realisticPBR, setRealisticPBR] = useState<boolean>(true);
  const [rigTick, setRigTick] = useState<number>(0);

  const [modelStats, setModelStats] = useState<{ meshes: number; tris: number; size: string }>({
    meshes: 0,
    tris: 0,
    size: '—',
  });

  // === Tab 2: Combat State ===
  const [ambushLsTroops, setAmbushLsTroops] = useState<number>(350);
  const [ambushMingTroops, setAmbushMingTroops] = useState<number>(400);
  const [defenseMingTroops, setDefenseMingTroops] = useState<number>(600);
  const [siegeLsTroops, setSiegeLsTroops] = useState<number>(800);
  const [siegeTier, setSiegeTier] = useState<1 | 2 | 3 | 4>(2);
  const [activeTestBattle, setActiveTestBattle] = useState<ActiveTestBattle | null>(null);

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
  const rimLightRef = useRef<THREE.DirectionalLight | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const lawnMeshRef = useRef<THREE.Mesh | null>(null);
  const flatLawnMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const envRTRef = useRef<THREE.WebGLRenderTarget | null>(null);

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

  // Initialize Three.js viewport when Tab 1 is mounted and no battle modal is overriding
  useEffect(() => {
    if (activeTab !== 'models' || activeTestBattle !== null) return;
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
    rendererRef.current = renderer;

    const envRT = createOutdoorIBL(renderer);
    envRTRef.current = envRT;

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

    const hemi = new THREE.HemisphereLight(0xf6f9e8, 0x5c6e46, 0.75);
    scene.add(hemi);
    hemiLightRef.current = hemi;

    const sun = new THREE.DirectionalLight(0xfff4d6, 1.55);
    sun.position.set(8, 14, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 45;
    sun.shadow.camera.left = -16;
    sun.shadow.camera.right = 16;
    sun.shadow.camera.top = 16;
    sun.shadow.camera.bottom = -16;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    sunLightRef.current = sun;

    const rim = new THREE.DirectionalLight(0xffe0b2, 0.5);
    rim.position.set(-8, 5, -9);
    scene.add(rim);
    rimLightRef.current = rim;

    const lawnGeo = new THREE.CircleGeometry(24, 48);
    lawnGeo.rotateX(-Math.PI / 2);
    const lawnMat = new THREE.MeshStandardMaterial({ color: 0x679445, roughness: 0.96 });
    const lawn = new THREE.Mesh(lawnGeo, lawnMat);
    lawn.receiveShadow = true;
    lawn.position.y = -0.005;
    scene.add(lawn);
    lawnMeshRef.current = lawn;
    flatLawnMatRef.current = lawnMat;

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
          } else if (obj.name === 'animated_rice') {
            const offset = (obj.userData.phaseOffset as number) || 0;
            obj.rotation.z = Math.sin(t * 2.1 + offset) * 0.03;
          } else if (obj.name === 'gate_door_left') {
            const targetY = cfg.gateOpen ? -Math.PI * 0.44 : 0;
            obj.rotation.y += (targetY - obj.rotation.y) * 0.14;
          } else if (obj.name === 'gate_door_right') {
            const targetY = cfg.gateOpen ? Math.PI * 0.44 : 0;
            obj.rotation.y += (targetY - obj.rotation.y) * 0.14;
          }
        });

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
      if (envRTRef.current) {
        envRTRef.current.dispose();
        envRTRef.current = null;
      }
      renderer.dispose();
      rendererRef.current = null;
      lawnMeshRef.current = null;
      flatLawnMatRef.current = null;
      rimLightRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      modelRootRef.current = null;
    };
  }, [activeTab, activeTestBattle]);

  // Toggle grid visibility
  useEffect(() => {
    if (gridHelperRef.current) {
      gridHelperRef.current.visible = showGrid;
    }
  }, [showGrid]);

  // Toggle Day / Dusk lighting
  useEffect(() => {
    const scene = sceneRef.current;
    const sun = sunLightRef.current;
    const hemi = hemiLightRef.current;
    if (!scene || !sun || !hemi) return;
    if (lightingMode === 'dusk') {
      scene.background = new THREE.Color(0x3a2b25);
      sun.color.setHex(0xff9d5c);
      sun.intensity = 1.35;
      sun.position.set(-10, 7, 10);
      hemi.color.setHex(0xffc99e);
      hemi.groundColor.setHex(0x2d241e);
      hemi.intensity = 0.55;
    } else {
      scene.background = new THREE.Color(0xdbe6d5);
      sun.color.setHex(0xfff4d6);
      sun.intensity = 1.55;
      sun.position.set(8, 14, 9);
      hemi.color.setHex(0xf6f9e8);
      hemi.groundColor.setHex(0x5c6e46);
      hemi.intensity = 0.75;
    }
  }, [lightingMode]);

  // Build / swap the inspected 3D model on the stage (never dispose cached region3DModels geometries/materials)
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || activeTab !== 'models' || activeTestBattle !== null) return;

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
    activeTestBattle,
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

  // Apply or revert Procedural PBR Materials + ACESFilmic + Outdoor IBL
  useEffect(() => {
    const scene = sceneRef.current;
    const renderer = rendererRef.current;
    const lawn = lawnMeshRef.current;
    const flatLawnMat = flatLawnMatRef.current;
    const rim = rimLightRef.current;
    const root = modelRootRef.current;
    if (!scene || !renderer || activeTab !== 'models' || activeTestBattle !== null) return;

    if (realisticPBR) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = lightingMode === 'dusk' ? 1.15 : 1.06;
      scene.environment = envRTRef.current?.texture ?? null;
      scene.fog = new THREE.FogExp2(lightingMode === 'dusk' ? 0x3a2b25 : 0xdbe6d5, 0.012);
      if (rim) rim.visible = true;
      if (lawn) lawn.material = getRealisticLawnMaterial();
      if (root) {
        const opacity = isConstructing ? 0.62 : 1;
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && typeof obj.userData.matKey === 'string') {
            if (!obj.userData.origMat) {
              obj.userData.origMat = obj.material;
            }
            const pbrMat = getRealisticPBRMaterial(obj.userData.matKey, isConstructing, opacity);
            if (pbrMat) {
              obj.material = pbrMat;
            }
          }
        });
      }
    } else {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = 1.0;
      scene.environment = null;
      scene.fog = null;
      if (rim) rim.visible = false;
      if (lawn && flatLawnMat) lawn.material = flatLawnMat;
      if (root) {
        root.traverse((obj) => {
          if (obj instanceof THREE.Mesh && obj.userData.origMat) {
            obj.material = obj.userData.origMat as THREE.Material;
          }
        });
      }
    }
  }, [
    realisticPBR,
    lightingMode,
    isConstructing,
    activeTab,
    activeTestBattle,
    category,
    selectedBuilding,
    buildingLevel,
    isEnemy,
    wallMask,
    selectedUnitId,
    selectedNatureId,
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

  // === Tab 2: Combat Launchers ===
  const launchAmbushTest = () => {
    const formation = createMockFormation(ambushLsTroops);
    const state = createAmbushBattle(formation, 'Rừng Mường Một (Test)', ambushMingTroops);
    setActiveTestBattle({ type: 'ambush', state });
  };

  const launchDefenseTest = () => {
    const city = createMockCity('test_lam_son', 'Lam Sơn (Test)', 'lam_son', 600);
    const layout = buildShowcaseLayout('test_lam_son');
    const state = createDefenseBattle(city, layout, defenseMingTroops);
    setActiveTestBattle({ type: 'defense', state });
  };

  const launchSiegeTest = () => {
    const tierTroops = siegeTier === 4 ? 5200 : siegeTier === 3 ? 2200 : siegeTier === 2 ? 1100 : 500;
    const enemyCity = createMockCity('test_tay_do', `Thành Tây Đô Cấp ${siegeTier} (Test)`, 'ming', tierTroops);
    const enemyLayout = generateEnemyCityLayout(enemyCity);
    const formation = createMockFormation(siegeLsTroops);
    const state = createSiegeBattle(enemyCity.id, enemyCity.name, formation, enemyLayout, tierTroops);
    setActiveTestBattle({ type: 'siege', state });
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
          idleLaborers: 100,
          farmLaborers: 0,
          forgeLaborers: 0,
          swappedCombatants: 0,
          unfitPopulation: 80,
        };
        return {
          ...c,
          troops: c.troops + 500,
          population: {
            ...pop,
            combatTroops: pop.combatTroops + 500,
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
    useGameStore.setState({ suspicion: value });
  };

  const triggerTestMingRaid = () => {
    setShowMainMenu(false);
    setShowIntroCinematic(false);
    setTutorialDismissed(true);
    setTestSandboxOpen(false);
    useGameStore.setState({
      pendingMingRaid: {
        sourceName: 'Thành Tây Đô (Test)',
        cityId: 'lam_son',
        cityName: 'Lam Sơn',
        enemyTroops: 650,
      },
    });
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

  const selectedBuildingSpec = useMemo(() => BASE_BUILDING_CATALOG[selectedBuilding], [selectedBuilding]);
  const unlockedGeneralsCount = useMemo(() => generals.filter((g) => g.unlocked).length, [generals]);

  // If a 3D test battle is running, render the battle modal + an immediate Abort button
  if (activeTestBattle) {
    return (
      <>
        {activeTestBattle.type === 'ambush' && (
          <Ambush3DModal
            initialState={activeTestBattle.state}
            onComplete={() => setActiveTestBattle(null)}
            onRetreatToDefense={() => setActiveTestBattle(null)}
          />
        )}
        {activeTestBattle.type === 'defense' && (
          <Defense3DModal
            initialState={activeTestBattle.state}
            onComplete={() => setActiveTestBattle(null)}
          />
        )}
        {activeTestBattle.type === 'siege' && (
          <Siege3DModal
            initialState={activeTestBattle.state}
            onComplete={() => setActiveTestBattle(null)}
            onClose={() => setActiveTestBattle(null)}
          />
        )}
        <button
          type="button"
          onClick={() => setActiveTestBattle(null)}
          className="fixed top-4 right-4 z-[2970] px-4 py-2 rounded-lg bg-[#8c2d19] hover:bg-[#a6361f] text-[#fcf4e4] text-xs font-bold shadow-xl border border-[#f59e0b]/40 flex items-center gap-2 cursor-pointer"
        >
          <X size={15} />
          <span>Thoát Trận Test</span>
        </button>
      </>
    );
  }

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
            <span>Chiến Đấu 3D</span>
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
                  onClick={() => setRealisticPBR((v) => !v)}
                  className={`px-2.5 py-1 rounded border font-bold flex items-center gap-1 cursor-pointer ${
                    realisticPBR
                      ? 'bg-[#b45309] border-[#fbbf24]/60 text-[#fef08a]'
                      : 'bg-black/30 border-[#8c6b44]/30 text-[#d6c6ac]'
                  }`}
                >
                  <Sparkles size={13} />
                  <span>{realisticPBR ? 'Chân thực (PBR)' : 'Nguyên bản'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLightingMode((m) => (m === 'day' ? 'dusk' : 'day'))}
                  className="px-2.5 py-1 rounded bg-black/30 border border-[#8c6b44]/30 hover:bg-white/10 flex items-center gap-1 cursor-pointer"
                >
                  {lightingMode === 'day' ? <Sun size={13} className="text-[#fde047]" /> : <Sunset size={13} className="text-[#fb923c]" />}
                  <span>{lightingMode === 'day' ? 'Ngày' : 'Hoàng hôn'}</span>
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
            <div className="p-4 rounded-lg bg-[#1f1a15] border border-[#8c6b44]/40 text-xs text-[#d6c6ac]">
              Các trận chiến dưới đây chạy hoàn toàn trên trạng thái giả lập cục bộ — <strong className="text-[#fde68a]">không ảnh hưởng bản lưu chính</strong>. Bấm <strong>Thoát Trận Test</strong> bất kỳ lúc nào để quay lại.
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* 1. Phục Kích 3D */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/45 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[#fde68a] font-black text-base">
                    <Compass className="w-5 h-5 text-[#f59e0b]" />
                    <span>1. Phục Kích 3D</span>
                  </div>
                  <p className="text-xs text-[#c2b299] leading-relaxed">
                    Địa hình rừng núi hẹp, điều khiển từng đội quân đánh chặn giặc Minh trên đường hành quân.
                  </p>
                  <div className="space-y-2 pt-2 text-xs">
                    <label className="flex items-center justify-between">
                      <span>Quân Lam Sơn:</span>
                      <strong className="text-[#fde68a]">{ambushLsTroops}</strong>
                    </label>
                    <input
                      type="range"
                      min={100}
                      max={1500}
                      step={50}
                      value={ambushLsTroops}
                      onChange={(e) => setAmbushLsTroops(Number(e.target.value))}
                      className="w-full accent-[#f59e0b]"
                    />
                    <label className="flex items-center justify-between">
                      <span>Quân Minh:</span>
                      <strong className="text-[#fca5a5]">{ambushMingTroops}</strong>
                    </label>
                    <input
                      type="range"
                      min={100}
                      max={1500}
                      step={50}
                      value={ambushMingTroops}
                      onChange={(e) => setAmbushMingTroops(Number(e.target.value))}
                      className="w-full accent-[#ef4444]"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={launchAmbushTest}
                  className="w-full py-2.5 rounded-lg bg-[#8c2d19] hover:bg-[#a6361f] text-[#fef08a] font-bold text-xs cursor-pointer transition"
                >
                  Bắt Đầu Phục Kích 3D
                </button>
              </div>

              {/* 2. Phòng Thủ Căn Cứ 3D */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/45 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[#fde68a] font-black text-base">
                    <Shield className="w-5 h-5 text-[#38bdf8]" />
                    <span>2. Phòng Thủ Căn Cứ 3D</span>
                  </div>
                  <p className="text-xs text-[#c2b299] leading-relaxed">
                    Thử nghiệm tường thành, cổng, chòi canh, bẫy chông và tung quân dự bị giữ căn cứ Lam Sơn mẫu.
                  </p>
                  <div className="space-y-2 pt-2 text-xs">
                    <label className="flex items-center justify-between">
                      <span>Quân Minh tấn công:</span>
                      <strong className="text-[#fca5a5]">{defenseMingTroops}</strong>
                    </label>
                    <input
                      type="range"
                      min={200}
                      max={2000}
                      step={100}
                      value={defenseMingTroops}
                      onChange={(e) => setDefenseMingTroops(Number(e.target.value))}
                      className="w-full accent-[#ef4444]"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={launchDefenseTest}
                  className="w-full py-2.5 rounded-lg bg-[#8c2d19] hover:bg-[#a6361f] text-[#fef08a] font-bold text-xs cursor-pointer transition"
                >
                  Bắt Đầu Phòng Thủ 3D
                </button>
              </div>

              {/* 3. Công Thành 3D */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/45 flex flex-col justify-between gap-4">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-[#fde68a] font-black text-base">
                    <Flame className="w-5 h-5 text-[#fb923c]" />
                    <span>3. Công Thành 3D</span>
                  </div>
                  <p className="text-xs text-[#c2b299] leading-relaxed">
                    Triển khai Đao/Giáo/Cung/Kỵ/Tượng Binh công phá thành lũy quân Minh theo từng cấp độ kiên cố.
                  </p>
                  <div className="space-y-2 pt-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span>Cấp Thành Minh:</span>
                      <div className="flex gap-1">
                        {([1, 2, 3, 4] as const).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => setSiegeTier(t)}
                            className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                              siegeTier === t ? 'bg-[#f59e0b] text-[#1a1209]' : 'bg-black/30 text-[#d6c6ac]'
                            }`}
                          >
                            {t}
                          </button>
                        ))}
                      </div>
                    </div>
                    <label className="flex items-center justify-between">
                      <span>Quân Lam Sơn:</span>
                      <strong className="text-[#fde68a]">{siegeLsTroops}</strong>
                    </label>
                    <input
                      type="range"
                      min={200}
                      max={3000}
                      step={100}
                      value={siegeLsTroops}
                      onChange={(e) => setSiegeLsTroops(Number(e.target.value))}
                      className="w-full accent-[#f59e0b]"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={launchSiegeTest}
                  className="w-full py-2.5 rounded-lg bg-[#8c2d19] hover:bg-[#a6361f] text-[#fef08a] font-bold text-xs cursor-pointer transition"
                >
                  Bắt Đầu Công Thành 3D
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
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
                  +500 Quân &amp; +300 Dân tại Lam Sơn
                </button>
                <button
                  type="button"
                  onClick={unlockAllGenerals}
                  className="w-full py-2 px-3 rounded bg-black/35 hover:bg-white/10 border border-[#8c6b44]/40 text-xs font-bold text-left cursor-pointer"
                >
                  Mở khóa toàn bộ Danh Tướng ({generals.length})
                </button>
              </div>

              {/* Thời gian & Sự kiện */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/40 space-y-3">
                <div className="flex items-center gap-2 font-black text-sm text-[#fde68a]">
                  <FastForward size={16} /> <span>Thời Gian &amp; Độ Nghi Ngờ</span>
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
                <button
                  type="button"
                  onClick={triggerTestMingRaid}
                  className="w-full py-2 px-3 rounded bg-[#7f1d1d]/80 hover:bg-[#991b1b] border border-[#f87171]/40 text-xs font-bold text-[#fee2e2] text-left cursor-pointer"
                >
                  Kích hoạt Đợt Càn Quét Giặc Minh ngay
                </button>
              </div>

              {/* Vào Cảnh Thực Tế */}
              <div className="p-5 rounded-xl bg-[#1f1a15] border border-[#8c6b44]/40 space-y-3">
                <div className="flex items-center gap-2 font-black text-sm text-[#fde68a]">
                  <MapIcon size={16} /> <span>Vào Cảnh Thực Tế</span>
                </div>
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
    </div>
  );
};
