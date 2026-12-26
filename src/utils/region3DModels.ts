import * as THREE from 'three';
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { BaseBuilding, BaseBuildingType, RegionCombatUnit } from '../types/region';
import { BASE_BUILDING_CATALOG } from '../data/regionBuildings';
import {
  animateRiggedSoldierWalk,
  createRiggedLeSoldier,
  isSoldierBaseReady,
} from './soldierRigLoader';

export const DIORAMA_PALETTE = {
  ground: 0x679445,
  groundAlt: 0x578038,
  cliff: 0x7c6548,
  earth: 0x9b7e56,
  earthDark: 0x755c3c,
  wood: 0x875935,
  woodDark: 0x52341d,
  woodLight: 0xa27147,
  woodWarm: 0x6e4225,
  bamboo: 0x859e48,
  bambooDry: 0xb8a363,
  plaster: 0xede0c8,
  thatch: 0xd6b365,
  thatchDark: 0xb89348,
  tileRed: 0xb33b2e,
  tileBlue: 0x35587c,
  stone: 0x8d9198,
  stoneDark: 0x5f636b,
  gold: 0xe6b83a,
  iron: 0x3b4048,
  ember: 0xff5e14,
  lanternGlow: 0xf4d292,
  charcoal: 0x242426,
  water: 0x4aa3c4,
  riceYoung: 0x84cc43,
  riceLush: 0x4d942e,
  riceRipe: 0xe3b83b,
  sack: 0xc8ad7f,
  ceramic: 0x78442a,
  leafDeep: 0x3d7335,
  leafMid: 0x569443,
  leafBright: 0x74b352,
  lamSonBanner: 0xcf2925,
  mingBanner: 0x26538d,
};

type MaterialKey =
  | 'stone'
  | 'stoneDark'
  | 'stoneWarm'
  | 'stonePale'
  | 'stoneMoss'
  | 'earth'
  | 'earthDark'
  | 'wood'
  | 'woodDark'
  | 'woodLight'
  | 'woodWarm'
  | 'bamboo'
  | 'bambooDry'
  | 'plaster'
  | 'thatch'
  | 'thatchDark'
  | 'thatchWarm'
  | 'thatchSoft'
  | 'roofRed'
  | 'roofBlue'
  | 'gold'
  | 'iron'
  | 'steel'
  | 'ember'
  | 'lanternGlow'
  | 'charcoal'
  | 'water'
  | 'riceYoung'
  | 'riceLush'
  | 'riceRipe'
  | 'grain'
  | 'sack'
  | 'ceramic'
  | 'bannerLS'
  | 'bannerMing'
  | 'targetWhite'
  | 'skin';

const cachedMaterials = new Map<string, THREE.MeshStandardMaterial>();
const cachedPartGeometries = new Map<string, Array<{ matKey: MaterialKey; geo: THREE.BufferGeometry }>>();
const cachedUnitPartGeometries = new Map<
  string,
  Array<{ matKey: 'body' | 'armor' | 'wood' | 'iron' | 'steel' | 'gold' | 'skin'; geo: THREE.BufferGeometry }>
>();

let woodGrainTexCache: Map<string, THREE.CanvasTexture> | null = null;
function getWoodGrainTexture(baseHex: string, grainHex: string): THREE.CanvasTexture {
  if (!woodGrainTexCache) woodGrainTexCache = new Map();
  const key = `${baseHex}_${grainHex}`;
  const hit = woodGrainTexCache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    ctx.strokeStyle = grainHex;
    for (let i = 0; i < 32; i++) {
      const x = (i * 4) + (i % 3);
      ctx.lineWidth = (i % 3 === 0) ? 1.8 : 0.9;
      ctx.globalAlpha = 0.25 + (i % 4) * 0.1;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.bezierCurveTo(x + Math.sin(i) * 4, 42, x - Math.cos(i) * 4, 86, x, 128);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = grainHex;
    ctx.beginPath();
    ctx.ellipse(64, 52, 6, 14, 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  woodGrainTexCache.set(key, tex);
  return tex;
}

const stoneTexCache = new Map<string, THREE.CanvasTexture>();
const roofTileTexCache = new Map<string, THREE.CanvasTexture>();
const earthTexCache = new Map<string, THREE.CanvasTexture>();
let cachedEarthBumpTex: THREE.CanvasTexture | null = null;

function getNaturalEarthTexture(baseHex: string, darkHex: string, lightHex: string): THREE.CanvasTexture {
  const key = `${baseHex}_${darkHex}_${lightHex}`;
  const hit = earthTexCache.get(key);
  if (hit) return hit;

  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    // 1. Mảng đất ẩm / khô loang tự nhiên (seamless wrapping)
    for (let i = 0; i < 140; i++) {
      const rx = ((Math.sin(i * 19.31) * 43758.54) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 73.17) * 43758.54) % 1 + 1) % 1;
      const rad = 14 + (i % 26);
      const cx = rx * size;
      const cy = ry * size;
      const color = i % 2 === 0 ? darkHex : lightHex;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          if (cx + ox + rad < 0 || cx + ox - rad > size || cy + oy + rad < 0 || cy + oy - rad > size) continue;
          const grad = ctx.createRadialGradient(cx + ox, cy + oy, 1, cx + ox, cy + oy, rad);
          grad.addColorStop(0, color);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.globalAlpha = 0.16 + (i % 3) * 0.05;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(cx + ox, cy + oy, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // 2. Hạt đất mịn & cát sỏi li ti (micro-grain, không dùng chấm tròn to)
    for (let i = 0; i < 2200; i++) {
      const rx = ((Math.sin(i * 37.91) * 19283.71) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 89.43) * 19283.71) % 1 + 1) % 1;
      const w = 1 + (i % 2);
      const h = 1 + ((i >> 1) % 2);
      ctx.globalAlpha = 0.18 + (i % 4) * 0.07;
      ctx.fillStyle = i % 3 === 0 ? darkHex : i % 3 === 1 ? lightHex : '#5c462c';
      ctx.fillRect(rx * size, ry * size, w, h);
    }

    // 3. Các vết nứt chân chim / rễ cỏ khô siêu mảnh trên mặt đất nện
    ctx.strokeStyle = darkHex;
    ctx.lineWidth = 0.8;
    for (let i = 0; i < 45; i++) {
      const x0 = (((Math.sin(i * 51.7) * 43758.5) % 1 + 1) % 1) * size;
      const y0 = (((Math.sin(i * 97.3) * 43758.5) % 1 + 1) % 1) * size;
      const ang = (i * 2.399) % (Math.PI * 2);
      const len = 6 + (i % 10);
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(
        x0 + Math.cos(ang + 0.4) * len * 0.5,
        y0 + Math.sin(ang + 0.4) * len * 0.5,
        x0 + Math.cos(ang) * len,
        y0 + Math.sin(ang) * len
      );
      ctx.stroke();
    }

    // 4. Vài viên sỏi nhỏ lấm tấm có bóng đổ nhẹ
    for (let i = 0; i < 85; i++) {
      const px = (((Math.sin(i * 113.1) * 31415.9) % 1 + 1) % 1) * size;
      const py = (((Math.sin(i * 157.7) * 31415.9) % 1 + 1) % 1) * size;
      const pr = 1.2 + (i % 3) * 0.6;
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#3f2e1b';
      ctx.fillRect(px + 0.6, py + 0.6, pr, pr * 0.8);
      ctx.fillStyle = i % 2 === 0 ? '#b89f7d' : '#8a7962';
      ctx.fillRect(px, py, pr, pr * 0.8);
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  earthTexCache.set(key, tex);
  return tex;
}

function getEarthBumpTexture(): THREE.CanvasTexture {
  if (cachedEarthBumpTex) return cachedEarthBumpTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 2600; i++) {
      const rx = ((Math.sin(i * 41.23) * 29381.5) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 83.67) * 29381.5) % 1 + 1) % 1;
      const sz = 1 + (i % 3);
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(0,0,0,0.24)';
      ctx.fillRect(rx * size, ry * size, sz, sz);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedEarthBumpTex = tex;
  return tex;
}
function getStoneTexture(baseHex: string, speckHex: string): THREE.CanvasTexture {
  const key = `${baseHex}_${speckHex}`;
  const hit = stoneTexCache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 220; i++) {
      const rx = ((Math.sin(i * 17.13) * 43758.54) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 63.71) * 43758.54) % 1 + 1) % 1;
      const r = 1.5 + (i % 5);
      ctx.fillStyle = i % 7 === 0 ? 'rgba(92, 114, 62, 0.28)' : speckHex;
      ctx.globalAlpha = 0.22 + (i % 4) * 0.08;
      ctx.beginPath();
      ctx.arc(rx * 128, ry * 128, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  stoneTexCache.set(key, tex);
  return tex;
}

function getRoofTileTexture(baseHex: string, darkHex: string, lightHex: string): THREE.CanvasTexture {
  const key = `${baseHex}_${darkHex}_${lightHex}`;
  const hit = roofTileTexCache.get(key);
  if (hit) return hit;

  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    const rows = 8;
    const cols = 6;
    const rowH = size / rows;
    const colW = size / cols;

    for (let r = 0; r < rows; r++) {
      const yBase = r * rowH;
      const offset = (r % 2) * (colW * 0.5);
      for (let c = -1; c <= cols; c++) {
        const xCenter = c * colW + colW * 0.5 + offset;
        const yEdge = yBase + rowH;

        // Bóng đổ rãnh dưới viên ngói mũi hài / âm dương
        ctx.strokeStyle = darkHex;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(xCenter, yEdge - rowH * 0.36, colW * 0.48, 0.14 * Math.PI, 0.86 * Math.PI);
        ctx.stroke();

        // Viền sáng gờ ngói
        ctx.strokeStyle = lightHex;
        ctx.lineWidth = 1.2;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.arc(xCenter, yEdge - rowH * 0.42, colW * 0.45, 0.18 * Math.PI, 0.82 * Math.PI);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Khe dọc chia rãnh ngói
        ctx.strokeStyle = darkHex;
        ctx.lineWidth = 1.0;
        ctx.globalAlpha = 0.42;
        ctx.beginPath();
        ctx.moveTo(xCenter - colW * 0.48, yBase);
        ctx.lineTo(xCenter - colW * 0.48, yEdge - 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // Vệt rêu phong / đất nung loang nhẹ tự nhiên
    for (let i = 0; i < 90; i++) {
      const rx = ((Math.sin(i * 31.7) * 43758.54) % 1 + 1) % 1;
      const ry = ((Math.sin(i * 71.3) * 43758.54) % 1 + 1) % 1;
      ctx.fillStyle = i % 5 === 0 ? 'rgba(65, 82, 42, 0.22)' : darkHex;
      ctx.globalAlpha = 0.16;
      ctx.fillRect(rx * size, ry * size, 2 + (i % 3), 2 + (i % 2));
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  roofTileTexCache.set(key, tex);
  return tex;
}

let cachedBambooTex: THREE.CanvasTexture | null = null;
function getBambooCulmTexture(): THREE.CanvasTexture {
  if (cachedBambooTex) return cachedBambooTex;
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#73913b';
    ctx.fillRect(0, 0, 128, 256);

    // Thớ tre dọc tự nhiên
    for (let i = 0; i < 40; i++) {
      const x = i * 3.2;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(54, 78, 24, 0.22)' : 'rgba(155, 186, 84, 0.16)';
      ctx.fillRect(x, 0, 1.5, 256);
    }

    // Một vệt mắt tre duy nhất ở biên v = 0 / 1 (khi lặp UV theo số đốt sẽ khớp 100% vị trí gờ nhô)
    ctx.fillStyle = 'rgba(40, 56, 16, 0.58)';
    ctx.fillRect(0, 0, 128, 12);
    ctx.fillRect(0, 244, 128, 12);
    ctx.fillStyle = 'rgba(182, 206, 120, 0.45)';
    ctx.fillRect(0, 12, 128, 4);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  cachedBambooTex = tex;
  return tex;
}

const riceWindTimeUniform = { value: 0 };

function applyRiceWindShader(mat: THREE.MeshStandardMaterial): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uRiceWindTime = riceWindTimeUniform;
    shader.vertexShader =
      'uniform float uRiceWindTime;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float rSway = uv.y * uv.y;
        float rWave = sin(uRiceWindTime * 1.65 + transformed.x * 2.1 + transformed.z * 1.5);
        transformed.x += rWave * 0.032 * rSway;
        transformed.z += cos(uRiceWindTime * 1.25 + transformed.z * 1.8 + transformed.x * 1.1) * 0.020 * rSway;`
      );
  };
  mat.customProgramCacheKey = () => 'rice_wind_sway_v1';
}

function getSharedMaterial(key: MaterialKey, transparent = false, opacity = 1): THREE.MeshStandardMaterial {
  const cacheKey = `${key}_${transparent ? 't' : 'o'}_${opacity}`;
  const hit = cachedMaterials.get(cacheKey);
  if (hit) return hit;

  let mat: THREE.MeshStandardMaterial;
  switch (key) {
    case 'stone':
      mat = new THREE.MeshStandardMaterial({
        map: getStoneTexture('#8d9198', '#686d75'),
        roughness: 0.9,
      });
      break;
    case 'stoneDark':
      mat = new THREE.MeshStandardMaterial({
        map: getStoneTexture('#646870', '#45484f'),
        roughness: 0.93,
      });
      break;
    case 'stoneWarm':
      mat = new THREE.MeshStandardMaterial({
        map: getStoneTexture('#777c84', '#565a61'),
        roughness: 0.91,
      });
      break;
    case 'stonePale':
      mat = new THREE.MeshStandardMaterial({
        map: getStoneTexture('#a2a6ac', '#7a7f87'),
        roughness: 0.89,
      });
      break;
    case 'stoneMoss':
      mat = new THREE.MeshStandardMaterial({
        map: getStoneTexture('#838890', '#60656d'),
        roughness: 0.9,
      });
      break;
    case 'earth':
      mat = new THREE.MeshStandardMaterial({
        map: getNaturalEarthTexture('#947750', '#6d5333', '#b3956b'),
        bumpMap: getEarthBumpTexture(),
        bumpScale: 0.018,
        roughness: 0.96,
      });
      break;
    case 'earthDark':
      mat = new THREE.MeshStandardMaterial({
        map: getNaturalEarthTexture('#73593a', '#4f3b24', '#8e714c'),
        bumpMap: getEarthBumpTexture(),
        bumpScale: 0.02,
        roughness: 0.97,
      });
      break;
    case 'wood':
      mat = new THREE.MeshStandardMaterial({
        map: getWoodGrainTexture('#8c5d38', '#543318'),
        roughness: 0.84,
      });
      break;
    case 'woodDark':
      mat = new THREE.MeshStandardMaterial({
        map: getWoodGrainTexture('#583720', '#2e1a0d'),
        roughness: 0.88,
      });
      break;
    case 'woodLight':
      mat = new THREE.MeshStandardMaterial({
        map: getWoodGrainTexture('#a9784c', '#6e4726'),
        roughness: 0.82,
      });
      break;
    case 'woodWarm':
      mat = new THREE.MeshStandardMaterial({
        map: getWoodGrainTexture('#724426', '#3d210f'),
        roughness: 0.86,
      });
      break;
    case 'bamboo': {
      mat = new THREE.MeshStandardMaterial({ map: getBambooCulmTexture(), roughness: 0.65 });
      break;
    }
    case 'bambooDry':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.bambooDry, roughness: 0.85 });
      break;
    case 'plaster':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.plaster, roughness: 0.78 });
      break;
    case 'thatch':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.thatch, roughness: 0.92 });
      break;
    case 'thatchDark':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.thatchDark, roughness: 0.94 });
      break;
    case 'thatchWarm':
      mat = new THREE.MeshStandardMaterial({ color: 0xcba85d, roughness: 0.92 });
      break;
    case 'thatchSoft':
      mat = new THREE.MeshStandardMaterial({ color: 0xddbd73, roughness: 0.91 });
      break;
    case 'roofRed':
      mat = new THREE.MeshStandardMaterial({
        map: getRoofTileTexture('#a84632', '#5b1e13', '#cc6b50'),
        roughness: 0.72,
      });
      break;
    case 'roofBlue':
      mat = new THREE.MeshStandardMaterial({
        map: getRoofTileTexture('#3d5a73', '#1d2f3f', '#6083a1'),
        roughness: 0.70,
      });
      break;
    case 'gold':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.gold, roughness: 0.35, metalness: 0.5 });
      break;
    case 'iron':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.iron, roughness: 0.45, metalness: 0.6 });
      break;
    case 'steel':
      mat = new THREE.MeshStandardMaterial({ color: 0xcfd6de, roughness: 0.28, metalness: 0.72 });
      break;
    case 'ember':
      mat = new THREE.MeshStandardMaterial({
        color: DIORAMA_PALETTE.ember,
        emissive: 0xff4500,
        emissiveIntensity: 0.95,
        roughness: 0.4,
      });
      break;
    case 'lanternGlow':
      mat = new THREE.MeshStandardMaterial({
        color: DIORAMA_PALETTE.lanternGlow,
        emissive: 0xff9f28,
        emissiveIntensity: 0.1,
        roughness: 0.52,
      });
      break;
    case 'charcoal':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.charcoal, roughness: 0.95 });
      break;
    case 'water':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.water, roughness: 0.22, metalness: 0.15 });
      break;
    case 'riceYoung':
      mat = new THREE.MeshStandardMaterial({
        color: DIORAMA_PALETTE.riceYoung,
        roughness: 0.84,
        side: THREE.DoubleSide,
      });
      applyRiceWindShader(mat);
      break;
    case 'riceLush':
      mat = new THREE.MeshStandardMaterial({
        color: DIORAMA_PALETTE.riceLush,
        roughness: 0.86,
        side: THREE.DoubleSide,
      });
      applyRiceWindShader(mat);
      break;
    case 'riceRipe':
      mat = new THREE.MeshStandardMaterial({
        color: DIORAMA_PALETTE.riceRipe,
        roughness: 0.82,
        side: THREE.DoubleSide,
      });
      applyRiceWindShader(mat);
      break;
    case 'grain':
      mat = new THREE.MeshStandardMaterial({
        color: DIORAMA_PALETTE.riceRipe,
        roughness: 0.84,
      });
      break;
    case 'sack':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.sack, roughness: 0.94 });
      break;
    case 'ceramic':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.ceramic, roughness: 0.55 });
      break;
    case 'bannerLS':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.lamSonBanner, roughness: 0.68 });
      break;
    case 'bannerMing':
      mat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.mingBanner, roughness: 0.68 });
      break;
    case 'targetWhite':
      mat = new THREE.MeshStandardMaterial({ color: 0xfafaf9, roughness: 0.75 });
      break;
    case 'skin':
      mat = new THREE.MeshStandardMaterial({ color: 0xe6be9a, roughness: 0.75 });
      break;
  }

  if (transparent) {
    mat = mat.clone();
    mat.transparent = true;
    mat.opacity = opacity;
  }

  cachedMaterials.set(cacheKey, mat);
  return mat;
}

let cachedLeFlagMat: THREE.MeshStandardMaterial | null = null;
let cachedMingFlagMat: THREE.MeshStandardMaterial | null = null;

function getFlagBannerMaterial(isEnemy: boolean): THREE.MeshStandardMaterial {
  if (!isEnemy && cachedLeFlagMat) return cachedLeFlagMat;
  if (isEnemy && cachedMingFlagMat) return cachedMingFlagMat;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 352;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 512, 352);

    // Quai vải & móc đồng treo cờ trên thanh ngang
    for (const lx of [44, 134, 224, 314, 404]) {
      ctx.fillStyle = '#92400e';
      ctx.fillRect(lx, 0, 20, 32);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(lx + 4, 4, 12, 22);
    }

    // Thân cờ đuôi nheo
    ctx.beginPath();
    ctx.moveTo(16, 26);
    ctx.lineTo(492, 26);
    ctx.lineTo(416, 178);
    ctx.lineTo(492, 326);
    ctx.lineTo(16, 326);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, 26, 492, 326);
    if (isEnemy) {
      grad.addColorStop(0, '#1e3a8a');
      grad.addColorStop(1, '#172554');
    } else {
      grad.addColorStop(0, '#b91c1c');
      grad.addColorStop(0.5, '#991b1b');
      grad.addColorStop(1, '#7f1d1d');
    }
    ctx.fillStyle = grad;
    ctx.fill();

    // Sợi dệt lụa ngang dọc mờ
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let y = 32; y < 320; y += 6) {
      ctx.fillRect(22, y, 400, 1.5);
    }

    // Viền gấm vàng kép
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#d97706';
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    // Tua rua vàng dọc mép dưới cờ
    ctx.fillStyle = '#facc15';
    for (let tx = 24; tx <= 478; tx += 12) {
      ctx.fillRect(tx, 328, 6, 20);
    }

    // Khung gấm họa tiết góc bên trong
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.strokeRect(46, 56, 310, 240);
    for (const [cx, cy] of [[60, 70], [342, 70], [60, 282], [342, 282]]) {
      ctx.beginPath();
      ctx.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Vòng tròn kim tuyến trung tâm
    ctx.beginPath();
    ctx.arc(201, 176, 94, 0, Math.PI * 2);
    ctx.fillStyle = isEnemy ? 'rgba(30, 58, 138, 0.7)' : 'rgba(127, 29, 29, 0.85)';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#fde047';
    ctx.stroke();

    // Chữ Hán (Hanzi) "黎" (Lê) nét thư pháp đậm
    ctx.fillStyle = '#fef08a';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
    ctx.shadowBlur = 8;
    ctx.font = 'bold 138px "KaiTi", "DFKai-SB", "Noto Serif SC", "SimSun", "PMingLiU", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isEnemy ? '明' : '黎', 201, 182);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    alphaTest: 0.2,
    roughness: 0.55,
    side: THREE.DoubleSide,
  });

  if (isEnemy) cachedMingFlagMat = mat;
  else cachedLeFlagMat = mat;
  return mat;
}

/**
 * Tạo texture mặt cỏ chi tiết kiểu làng quê Việt Nam + lối mòn đất nện nối các công trình
 */
// === NHIỄU FBM HỮU CƠ CHO THẢM CỎ & ĐẤT TỰ NHIÊN ===
function hash2D(ix: number, iy: number): number {
  const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise2D(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(ix, iy);
  const b = hash2D(ix + 1, iy);
  const c = hash2D(ix, iy + 1);
  const d = hash2D(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x: number, y: number): number {
  let val = 0;
  let amp = 0.52;
  let freq = 1;
  for (let o = 0; o < 4; o++) {
    val += valueNoise2D(x * freq, y * freq) * amp;
    freq *= 2.04;
    amp *= 0.48;
  }
  return val;
}

function buildRoadGrid(gridSize: number, buildings: BaseBuilding[]): Uint8Array {
  const solid = new Uint8Array(gridSize * gridSize);
  const road = new Uint8Array(gridSize * gridSize);

  for (const b of buildings) {
    if (b.status === 'destroyed' || b.type === 'spike_trap' || b.type === 'gate' || b.type === 'road') {
      if (b.type === 'road' && b.status !== 'destroyed') {
        for (let r = b.row; r < b.row + b.spanRows; r++) {
          for (let c = b.col; c < b.col + b.spanCols; c++) {
            if (r >= 0 && r < gridSize && c >= 0 && c < gridSize) {
              road[r * gridSize + c] = 1;
            }
          }
        }
      }
      continue;
    }
    for (let r = b.row; r < b.row + b.spanRows; r++) {
      for (let c = b.col; c < b.col + b.spanCols; c++) {
        if (r >= 0 && r < gridSize && c >= 0 && c < gridSize) {
          solid[r * gridSize + c] = 1;
        }
      }
    }
  }

  const isFree = (c: number, r: number) =>
    c >= 0 && c < gridSize && r >= 0 && r < gridSize && solid[r * gridSize + c] === 0;

  const nearestFree = (col: number, row: number): { c: number; r: number } | null => {
    const sc = Math.max(0, Math.min(gridSize - 1, Math.round(col)));
    const sr = Math.max(0, Math.min(gridSize - 1, Math.round(row)));
    if (isFree(sc, sr)) return { c: sc, r: sr };
    for (let rad = 1; rad <= 5; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          if (isFree(sc + dc, sr + dr)) return { c: sc + dc, r: sr + dr };
        }
      }
    }
    return null;
  };

  const mainHall = buildings.find((b) => b.type === 'main_hall' && b.status !== 'destroyed');
  if (!mainHall) return road;

  const hub = nearestFree(mainHall.col + Math.floor(mainHall.spanCols / 2), mainHall.row + mainHall.spanRows);
  if (!hub) return road;
  road[hub.r * gridSize + hub.c] = 1;

  // Nối cửa từng công trình về sân trước Nhà Chính bằng BFS 4 hướng theo ô lưới (không cắt xuyên công trình)
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const total = gridSize * gridSize;

  for (const b of buildings) {
    if (b.id === mainHall.id || b.type === 'wall' || b.type === 'spike_trap' || b.status === 'destroyed') {
      continue;
    }
    const target =
      b.type === 'gate'
        ? nearestFree(b.col + Math.floor(b.spanCols / 2), b.row)
        : nearestFree(b.col + Math.floor(b.spanCols / 2), b.row + b.spanRows);
    if (!target) continue;

    const startIdx = hub.r * gridSize + hub.c;
    const goalIdx = target.r * gridSize + target.c;
    const parent = new Int32Array(total).fill(-1);
    const visited = new Uint8Array(total);
    const queue: number[] = [startIdx];
    visited[startIdx] = 1;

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
        if (!isFree(nc, nr)) continue;
        const nIdx = nr * gridSize + nc;
        if (visited[nIdx]) continue;
        visited[nIdx] = 1;
        parent[nIdx] = cur;
        queue.push(nIdx);
      }
    }

    if (found) {
      let cur = goalIdx;
      while (cur !== -1) {
        road[cur] = 1;
        cur = parent[cur];
      }
    }
  }

  return road;
}

let cachedGroundKey = '';
let cachedGroundTex: THREE.CanvasTexture | null = null;
let cachedNoiseLUTs: { macro: Float32Array; med: Float32Array; fine: Float32Array } | null = null;

function getGroundNoiseLUTs() {
  if (cachedNoiseLUTs) return cachedNoiseLUTs;
  const N = 256;
  const macro = new Float32Array(N * N);
  const med = new Float32Array(N * N);
  const fine = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Nhiễu tuần hoàn mượt (toroidal) để lặp không vết nối
      const wx = (x / N) * 32;
      const wz = (y / N) * 32;
      const idx = y * N + x;
      macro[idx] = fbm2D(wx * 0.24 + 3.1, wz * 0.24 + 7.4);
      med[idx] = fbm2D(wx * 0.95 + 17.3, wz * 0.95 - 9.1);
      fine[idx] = valueNoise2D(wx * 5.4 + 41.2, wz * 5.4 + 23.7);
    }
  }
  cachedNoiseLUTs = { macro, med, fine };
  return cachedNoiseLUTs;
}

/**
 * Tạo texture đồng cỏ tự nhiên bằng nhiễu fBm đa tầng, đường đất theo từng ô lưới hữu cơ
 * và vùng chuyển tiếp mềm mại giữa thảm cỏ với ụ đất nền công trình (có cache + LUT tốc độ cao).
 */
export function createDetailedGroundTexture(
  gridSize: number,
  buildings: BaseBuilding[],
  pathsOnly = false
): THREE.CanvasTexture {
  const layoutKey =
    `${pathsOnly ? 'P' : 'G'}|${gridSize}|` +
    buildings
      .filter((b) => b.status !== 'destroyed')
      .map((b) => `${b.type}:${b.col},${b.row},${b.spanCols},${b.spanRows}`)
      .join(';');
  if (cachedGroundTex && cachedGroundKey === layoutKey) {
    return cachedGroundTex;
  }

  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const roadGrid = buildRoadGrid(gridSize, buildings);
  const { macro: macroLUT, med: medLUT, fine: fineLUT } = getGroundNoiseLUTs();

  // Tính sẵn trường khoảng cách đường đất bằng 2-pass Chamfer O(N) (< 2ms), nối liền các ô đường kề nhau
  const totalPx = size * size;
  const roadDist = new Float32Array(totalPx);
  roadDist.fill(999);
  const pxPerCell = size / gridSize;
  const halfCore = 0.22 * pxPerCell;
  for (let py = 0; py < size; py++) {
    const wz = (py / size) * gridSize;
    const r = Math.min(gridSize - 1, Math.floor(wz));
    for (let px = 0; px < size; px++) {
      const wx = (px / size) * gridSize;
      const c = Math.min(gridSize - 1, Math.floor(wx));
      if (roadGrid[r * gridSize + c] === 1) {
        const dx = px - (c + 0.5) * pxPerCell;
        const dz = py - (r + 0.5) * pxPerCell;
        const adx = Math.abs(dx);
        const adz = Math.abs(dz);
        const hasN = r > 0 && roadGrid[(r - 1) * gridSize + c] === 1;
        const hasS = r < gridSize - 1 && roadGrid[(r + 1) * gridSize + c] === 1;
        const hasW = c > 0 && roadGrid[r * gridSize + (c - 1)] === 1;
        const hasE = c < gridSize - 1 && roadGrid[r * gridSize + (c + 1)] === 1;
        if (
          (adx <= halfCore && adz <= halfCore) ||
          (adx <= halfCore && ((dz < 0 && hasN) || (dz > 0 && hasS))) ||
          (adz <= halfCore && ((dx < 0 && hasW) || (dx > 0 && hasE)))
        ) {
          roadDist[py * size + px] = 0;
        }
      }
    }
  }
  const d1 = 1;
  const d2 = 1.414;
  for (let py = 0; py < size; py++) {
    const rowOff = py * size;
    for (let px = 0; px < size; px++) {
      const idx = rowOff + px;
      let v = roadDist[idx];
      if (px > 0) v = Math.min(v, roadDist[idx - 1] + d1);
      if (py > 0) {
        v = Math.min(v, roadDist[idx - size] + d1);
        if (px > 0) v = Math.min(v, roadDist[idx - size - 1] + d2);
        if (px < size - 1) v = Math.min(v, roadDist[idx - size + 1] + d2);
      }
      roadDist[idx] = v;
    }
  }
  for (let py = size - 1; py >= 0; py--) {
    const rowOff = py * size;
    for (let px = size - 1; px >= 0; px--) {
      const idx = rowOff + px;
      let v = roadDist[idx];
      if (px < size - 1) v = Math.min(v, roadDist[idx + 1] + d1);
      if (py < size - 1) {
        v = Math.min(v, roadDist[idx + size] + d1);
        if (px > 0) v = Math.min(v, roadDist[idx + size - 1] + d2);
        if (px < size - 1) v = Math.min(v, roadDist[idx + size + 1] + d2);
      }
      roadDist[idx] = v;
    }
  }

  // Trường chuyển tiếp ụ đất nền công trình (chỉ duyệt các pixel nằm quanh bounding box từng công trình)
  const moundDirtArr = new Float32Array(totalPx);
  const moundAOArr = new Float32Array(totalPx);
  for (const b of buildings) {
    if (b.type === 'wall' || b.type === 'spike_trap' || b.status === 'destroyed') continue;
    const cx = b.col + b.spanCols / 2;
    const cz = b.row + b.spanRows / 2;
    const rx = b.spanCols * 0.47;
    const rz = b.spanRows * 0.47;
    const pMinX = Math.max(0, Math.floor((cx - rx - 0.55) * pxPerCell));
    const pMaxX = Math.min(size - 1, Math.ceil((cx + rx + 0.55) * pxPerCell));
    const pMinZ = Math.max(0, Math.floor((cz - rz - 0.55) * pxPerCell));
    const pMaxZ = Math.min(size - 1, Math.ceil((cz + rz + 0.55) * pxPerCell));

    for (let py = pMinZ; py <= pMaxZ; py++) {
      const wz = (py / size) * gridSize;
      const ly = (py >> 1) & 255;
      for (let px = pMinX; px <= pMaxX; px++) {
        const wx = (px / size) * gridSize;
        const dx = Math.max(0, Math.abs(wx - cx) - rx);
        const dz = Math.max(0, Math.abs(wz - cz) - rz);
        const dEdge = Math.hypot(dx, dz);
        if (dEdge >= 0.52) continue;

        const lIdx = (ly << 8) | ((px >> 1) & 255);
        const dW = dEdge + (medLUT[lIdx] - 0.5) * 0.18 + (fineLUT[lIdx] - 0.5) * 0.07;
        const kDirt = Math.max(0, Math.min(1, (0.3 - dW) / 0.26));
        const kAO = Math.max(0, Math.min(1, (0.36 - dEdge) / 0.36)) * 0.22;
        const pIdx = py * size + px;
        if (kDirt > moundDirtArr[pIdx]) moundDirtArr[pIdx] = kDirt;
        if (kAO > moundAOArr[pIdx]) moundAOArr[pIdx] = kAO;
      }
    }
  }

  const invPxPerCell = 1 / pxPerCell;
  for (let py = 0; py < size; py++) {
    const ly = (py >> 1) & 255;
    const fy = (py * 2) & 255;
    const rowOff = py * size;
    for (let px = 0; px < size; px++) {
      const pIdx = rowOff + px;
      const lIdx = (ly << 8) | ((px >> 1) & 255);
      const fIdx = (fy << 8) | ((px * 2) & 255);

      const macro = macroLUT[lIdx];
      const med = medLUT[lIdx];
      const fine = fineLUT[fIdx];

      // 1. Màu đồng cỏ tự nhiên (nếu pathsOnly = true thì để trong suốt hoàn toàn, chỉ giữ đường đất)
      let r = 72 + macro * 42 + (med - 0.5) * 26;
      let g = 100 + macro * 44 + (med - 0.5) * 24;
      let b = 44 + macro * 20 + (med - 0.5) * 14;
      let alpha = pathsOnly ? 0 : 255;

      if (!pathsOnly) {
        const dryMask = Math.max(0, (med - 0.58) * 2.2) * (1 - macro * 0.5);
        r = r * (1 - dryMask * 0.35) + 124 * (dryMask * 0.35);
        g = g * (1 - dryMask * 0.35) + 112 * (dryMask * 0.35);
        b = b * (1 - dryMask * 0.35) + 64 * (dryMask * 0.35);

        const grain = (fine - 0.5) * 24;
        r += grain * 0.95;
        g += grain * 1.1;
        b += grain * 0.55;
      }

      // 2. Đường đất theo ô lưới nối liền mạch
      const rDistCells = roadDist[pIdx] * invPxPerCell;
      if (rDistCells < 0.36) {
        const dEff = rDistCells + (med - 0.5) * 0.1 + (fine - 0.5) * 0.04;
        const roadAlpha = Math.max(0, Math.min(1, (0.24 - dEff) / 0.14));
        if (roadAlpha > 0.001) {
          const centerBright = Math.max(0, 1 - dEff * 3.2);
          const pebble = fine > 0.84 ? 16 : fine < 0.14 ? -14 : 0;
          const rr = 118 + centerBright * 34 + (fine - 0.5) * 20 + pebble;
          const rg = 95 + centerBright * 28 + (fine - 0.5) * 16 + pebble * 0.85;
          const rb = 63 + centerBright * 20 + (fine - 0.5) * 12 + pebble * 0.65;
          if (pathsOnly) {
            r = rr;
            g = rg;
            b = rb;
            alpha = Math.round(roadAlpha * 240);
          } else {
            r += (rr - r) * roadAlpha;
            g += (rg - g) * roadAlpha;
            b += (rb - b) * roadAlpha;
          }
        }
      }

      // 3. Giao giữa thảm cỏ và chân ụ đất (bỏ qua nếu chỉ vẽ đường đất trong suốt)
      if (!pathsOnly) {
        const mDirt = moundDirtArr[pIdx];
        if (mDirt > 0.001) {
          const dr = 104 + (fine - 0.5) * 22 + (med - 0.5) * 16;
          const dg = 83 + (fine - 0.5) * 18 + (med - 0.5) * 12;
          const db = 54 + (fine - 0.5) * 14 + (med - 0.5) * 8;
          r += (dr - r) * mDirt * 0.85;
          g += (dg - g) * mDirt * 0.85;
          b += (db - b) * mDirt * 0.85;
        }
        const mAO = moundAOArr[pIdx];
        if (mAO > 0.001) {
          r *= 1 - mAO;
          g *= 1 - mAO;
          b *= 1 - mAO;
        }
      }

      const idx = pIdx * 4;
      data[idx] = r < 0 ? 0 : r > 255 ? 255 : r;
      data[idx + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      data[idx + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
      data[idx + 3] = pathsOnly ? alpha : 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  if (cachedGroundTex && cachedGroundTex !== null) {
    cachedGroundTex.dispose();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cachedGroundKey = layoutKey;
  cachedGroundTex = tex;
  return tex;
}

let cachedMeadowNormalTex: THREE.CanvasTexture | null = null;
export function getMeadowBumpTexture(): THREE.CanvasTexture {
  if (cachedMeadowNormalTex) return cachedMeadowNormalTex;
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const hMap = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        // Nhiễu tuần hoàn liền mạch cho normal map thảm cỏ
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const nx = Math.cos(u) * 2.2 + Math.sin(u) * 2.2;
        const ny = Math.cos(v) * 2.2 + Math.sin(v) * 2.2;
        const n1 = valueNoise2D(nx * 2.5 + 5, ny * 2.5 + 8);
        const n2 = valueNoise2D((x * 0.28) % 32, (y * 0.14) % 32);
        const n3 = hash2D(x, y) * 0.35;
        hMap[y * size + x] = n1 * 0.45 + n2 * 0.35 + n3 * 0.2;
      }
    }
    const strength = 2.4;
    for (let y = 0; y < size; y++) {
      const ym = (y - 1 + size) % size;
      const yp = (y + 1) % size;
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size;
        const xp = (x + 1) % size;
        const dx = (hMap[y * size + xp] - hMap[y * size + xm]) * strength;
        const dy = (hMap[yp * size + x] - hMap[ym * size + x]) * strength;
        const len = Math.sqrt(dx * dx + dy * dy + 1);
        const idx = (y * size + x) * 4;
        data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
        data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
        data[idx + 2] = Math.round(((1 / len) * 0.5 + 0.5) * 255);
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(18, 18);
  cachedMeadowNormalTex = tex;
  return tex;
}

function safeMerge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const nonIndexed = parts.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g;
    if (!ni.getAttribute('normal')) ni.computeVertexNormals();
    if (!ni.getAttribute('uv')) {
      const count = ni.getAttribute('position').count;
      ni.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    return ni;
  });
  const merged = BufferGeometryUtils.mergeGeometries(nonIndexed, false);
  return merged || nonIndexed[0];
}

function rbox(
  w: number,
  h: number,
  d: number,
  radius: number,
  x: number,
  y: number,
  z: number
): THREE.BufferGeometry {
  const g = new RoundedBoxGeometry(w, h, d, 2, radius);
  g.translate(x, y, z);
  return g;
}

function torus(
  r: number,
  tubeRadius: number,
  radialSeg: number,
  tubularSeg: number
): THREE.BufferGeometry {
  return new THREE.TorusGeometry(r, tubeRadius, radialSeg, tubularSeg);
}

function extrudeGableTriangle(width: number, height: number, depth: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  g.center();
  return g;
}

function extrudeCurvedHorn(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.045, -0.34);
  shape.quadraticCurveTo(-0.08, 0.05, -0.02, 0.42);
  shape.lineTo(0.055, 0.39);
  shape.quadraticCurveTo(0.02, 0.05, 0.045, -0.34);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 2,
  });
  g.center();
  return g;
}

function createBraidedRidgeTube(length: number, phaseOffset: number): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const steps = 28;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = -length / 2 + t * length;
    const angle = t * Math.PI * 10 + phaseOffset;
    const y = Math.sin(angle) * 0.045;
    const z = Math.cos(angle) * 0.045;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  return new THREE.TubeGeometry(curve, 36, 0.075, 7, false);
}

function createDrumBarrelLathe(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.32),
    new THREE.Vector2(0.27, -0.31),
    new THREE.Vector2(0.35, -0.15),
    new THREE.Vector2(0.38, 0.0),
    new THREE.Vector2(0.35, 0.15),
    new THREE.Vector2(0.27, 0.31),
    new THREE.Vector2(0.0, 0.32),
  ];
  return new THREE.LatheGeometry(pts, 18);
}

function createTorchFlameLathe(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.075, 0.04),
    new THREE.Vector2(0.085, 0.09),
    new THREE.Vector2(0.04, 0.16),
    new THREE.Vector2(0.0, 0.22),
  ];
  return new THREE.LatheGeometry(pts, 10);
}

function createStonePlinthLathe(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.2, 0.0),
    new THREE.Vector2(0.18, 0.08),
    new THREE.Vector2(0.13, 0.16),
    new THREE.Vector2(0.0, 0.16),
  ];
  return new THREE.LatheGeometry(pts, 8);
}

/**
 * Tạo gò đất nện tự nhiên (dốc thoải tự nhiên, mép uốn lượn, mặt đất lồi lõm nhẹ như đất đầm thật)
 */
function createOrganicEarthMound(width: number, depth: number, height: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(width, height, depth, 14, 3, 14);
  const pos = g.getAttribute('position');
  const hw = width / 2;
  const hd = depth / 2;
  const hh = height / 2;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const ty = (y + hh) / Math.max(0.001, height); // 0 (đáy) .. 1 (mặt trên)
    const rx = Math.abs(x) / hw;
    const rz = Math.abs(z) / hd;
    const edge = Math.max(rx, rz);

    // Chân ụ đất loe rộng thoải nhẹ xuống mặt cỏ, mặt trên thu hẹp êm tạo sườn dốc tự nhiên
    const baseFlare = 1 + (1 - ty) * 0.08 * Math.max(0, edge - 0.55) * 2.2;
    const topShrink = 1 - ty * 0.065 * Math.max(0, edge - 0.6) * 2.5;
    const ang = Math.atan2(z, x);
    const rimWave = (Math.sin(ang * 5 + seed) * 0.065 + Math.cos(ang * 9 - seed * 1.4) * 0.035) * edge;

    x = x * baseFlare * topShrink + Math.cos(ang) * rimWave;
    z = z * baseFlare * topShrink + Math.sin(ang) * rimWave;

    // Mặt trên lồi lõm nhẹ tự nhiên và vuốt dốc êm xuống mặt cỏ ở viền ngoài
    if (y > hh * 0.45) {
      const undulate =
        Math.sin(x * 2.3 + seed) * Math.cos(z * 2.1 - seed * 0.7) * 0.014 +
        Math.sin((x + z) * 4.5 + seed * 1.3) * 0.006;
      const edgeT = Math.max(0, (edge - 0.76) / 0.24);
      const edgeDrop = -(edgeT * edgeT) * height * 0.58;
      y = hh + undulate + edgeDrop;
    }

    pos.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  g.translate(0, hh, 0);
  return g;
}

/**
 * Tảng đá tự nhiên mài mòn (IcosahedronGeometry bậc 2 + biến dạng nhiễu mượt, không góc cạnh thô)
 */
export function createNaturalBoulder(radius: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(radius, 2);
  const pos = g.getAttribute('position');

  // 3 mặt cắt phong hóa bất đối xứng giúp đá có mặt phẳng gãy tự nhiên xen lẫn cạnh tròn
  const planes = [
    new THREE.Vector3(Math.sin(seed * 1.3), 0.7, Math.cos(seed * 1.3)).normalize(),
    new THREE.Vector3(Math.cos(seed * 2.1), -0.35, Math.sin(seed * 2.1)).normalize(),
    new THREE.Vector3(-Math.sin(seed * 3.4), 0.25, Math.cos(seed * 1.9)).normalize(),
  ];

  const sx = 0.85 + Math.abs(Math.sin(seed * 1.7)) * 0.45;
  const sy = 0.58 + Math.abs(Math.cos(seed * 2.3)) * 0.35;
  const sz = 0.85 + Math.abs(Math.sin(seed * 2.9)) * 0.45;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    let disp = 1 + Math.sin(nx * 3.7 + seed) * Math.cos(nz * 3.3 - seed) * 0.14;
    for (let p = 0; p < planes.length; p++) {
      const dot = nx * planes[p].x + ny * planes[p].y + nz * planes[p].z;
      const limit = 0.62 + (p * 0.08);
      if (dot > limit) {
        disp -= (dot - limit) * 0.42;
      }
    }

    let fx = x * disp * sx;
    let fy = y * disp * sy;
    let fz = z * disp * sz;

    if (fy < -radius * 0.24) {
      fy = -radius * 0.24 + (fy + radius * 0.24) * 0.2;
    }

    pos.setXYZ(i, fx, fy, fz);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Khối đá tự nhiên đa giác méo (crazy-paving) chia sẻ cạnh chung với viên kế bên:
 * - Không vuông vức (góc xiên & cạnh gãy khúc ngẫu nhiên)
 * - Khớp khít 100% không hở lỗ tam giác
 * - Mặt trên có lồi lõm nhẹ tự nhiên
 */
function createCrazyPavingStone(
  cornersXZ: [[number, number], [number, number], [number, number], [number, number]],
  height: number,
  seed: number
): THREE.BufferGeometry {
  const edgeHash = (ax: number, az: number, bx: number, bz: number, salt: number) => {
    // Đảm bảo cạnh (A->B) và (B->A) cho cùng 1 độ lệch tại tâm cạnh
    const k1 = Math.round(ax * 100) * 73856093 + Math.round(az * 100) * 19349663;
    const k2 = Math.round(bx * 100) * 73856093 + Math.round(bz * 100) * 19349663;
    const sym = (k1 + k2) ^ (Math.min(k1, k2) * 31);
    const v = Math.sin(sym * 0.0001 + salt) * 43758.5453;
    return v - Math.floor(v);
  };

  // Xây dựng đa giác 12 đỉnh từ 4 góc + 2 điểm gãy trên mỗi cạnh
  const rawPts: Array<[number, number]> = [];
  for (let i = 0; i < 4; i++) {
    const [ax, az] = cornersXZ[i];
    const [bx, bz] = cornersXZ[(i + 1) % 4];
    rawPts.push([ax, az]);

    const ex = bx - ax;
    const ez = bz - az;
    const len = Math.hypot(ex, ez) || 1;
    const nx = -ez / len;
    const nz = ex / len;
    // Điểm gãy 1/3 và 2/3 cạnh (đối xứng theo hướng cạnh)
    const dirSign = ax < bx || (ax === bx && az < bz) ? 1 : -1;
    const off1 = (edgeHash(ax, az, bx, bz, 1.7) - 0.5) * 0.036 * dirSign;
    const off2 = (edgeHash(ax, az, bx, bz, 5.3) - 0.5) * 0.036 * dirSign;
    const p1t = dirSign > 0 ? 0.34 : 0.66;
    const p2t = dirSign > 0 ? 0.66 : 0.34;
    if (dirSign > 0) {
      rawPts.push([ax + ex * p1t + nx * off1, az + ez * p1t + nz * off1]);
      rawPts.push([ax + ex * p2t + nx * off2, az + ez * p2t + nz * off2]);
    } else {
      rawPts.push([ax + ex * 0.34 + nx * off2, az + ez * 0.34 + nz * off2]);
      rawPts.push([ax + ex * 0.66 + nx * off1, az + ez * 0.66 + nz * off1]);
    }
  }

  // Tính tâm & thu vào 9mm tạo khe hở mảnh tự nhiên
  let cx = 0;
  let cz = 0;
  for (const [px, pz] of rawPts) {
    cx += px;
    cz += pz;
  }
  cx /= rawPts.length;
  cz /= rawPts.length;

  const shape = new THREE.Shape();
  for (let i = 0; i < rawPts.length; i++) {
    const [px, pz] = rawPts[i];
    const dx = px - cx;
    const dz = pz - cz;
    const d = Math.hypot(dx, dz) || 1;
    const inset = Math.max(0.05, d - 0.009) / d;
    // Shape dùng (x, -z) để khi rotateX(-PI/2) khớp đúng (x, +z)
    const sx = cx + dx * inset;
    const sy = -(cz + dz * inset);
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  }
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    steps: 3,
    bevelEnabled: true,
    bevelThickness: Math.min(0.026, height * 0.3),
    bevelSize: 0.011,
    bevelSegments: 2,
  });
  g.rotateX(-Math.PI / 2);

  // Làm mặt trên và cạnh bên lồi lõm ngẫu nhiên theo từng viên (không dùng sóng sin lặp hoa văn)
  const pos = g.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const y = pos.getY(i);
    const vz = pos.getZ(i);
    if (y > height * 0.72) {
      const n1 = Math.sin((vx - cx) * (8.5 + (seed % 5)) + seed * 1.9);
      const n2 = Math.cos((vz - cz) * (9.2 + (seed % 4)) - seed * 2.3);
      const bump = n1 * n2 * 0.012;
      pos.setY(i, y + bump);
    } else if (y > 0.015) {
      const dx = vx - cx;
      const dz = vz - cz;
      const d = Math.hypot(dx, dz) || 1;
      const ang = Math.atan2(dz, dx);
      const yBand = Math.round(y * 40);
      const hVal = Math.sin(ang * 3.7 + yBand * 17.3 + seed * 5.1) * 43758.5453;
      const rnd = (hVal - Math.floor(hVal)) - 0.5;
      const sideBump = rnd * 0.018;
      pos.setX(i, vx + (dx / d) * sideBump);
      pos.setZ(i, vz + (dz / d) * sideBump);
    }
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Phiến đá tự nhiên (lát sân / bậc tam cấp) với mép lượn hữu cơ thay vì hình chữ nhật
 */
function createNaturalFlagstone(width: number, height: number, depth: number, seed: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const pts = 10;
  const hw = width / 2;
  const hd = depth / 2;
  for (let i = 0; i < pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const rMod = 0.88 + Math.sin(i * 2.7 + seed) * 0.11 + Math.cos(i * 4.3 + seed) * 0.06;
    const px = Math.cos(a) * hw * rMod;
    const py = Math.sin(a) * hd * rMod;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: Math.min(0.025, height * 0.3),
    bevelSize: 0.022,
    bevelSegments: 2,
  });
  g.rotateX(-Math.PI / 2);
  return g;
}

/**
 * Thân tre đúc liền khối bằng LatheGeometry (thon dần lên ngọn, mắt tre nổi rõ tự nhiên)
 */
function createBambooCulmLathe(radius: number, height: number, nodes: number): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const steps = Math.max(12, (nodes + 1) * 7);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = t * height;
    const taper = 1 - t * 0.16;
    let nodeOffset = 0;
    for (let n = 1; n <= nodes; n++) {
      const nt = n / (nodes + 1);
      const d = t - nt;
      if (Math.abs(d) < 0.032) {
        if (d < 0) {
          nodeOffset = -radius * 0.07 * (1 + d / 0.032);
        } else {
          nodeOffset = radius * 0.28 * (1 - d / 0.032);
        }
      }
    }
    pts.push(new THREE.Vector2(Math.max(0.006, radius * taper + nodeOffset), y));
  }
  const geo = new THREE.LatheGeometry(pts, 10);
  // Đồng bộ UV.y theo (nodes + 1) để vệt mắt tre trên texture khớp 100% vào vị trí gờ nhô
  const pos = geo.getAttribute('position');
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, pos.getY(i) / Math.max(0.001, height)));
    uv.setY(i, t * (nodes + 1));
  }
  uv.needsUpdate = true;
  return geo;
}

/**
 * Đầu cọc tre vạt chéo rỗng ruột (không phải cọc gỗ đặc)
 */
function createSlicedHollowBambooTip(radius: number): {
  outerGreen: THREE.BufferGeometry;
  innerWall: THREE.BufferGeometry;
  hollowCore: THREE.BufferGeometry;
} {
  const outerR = radius;
  const innerR = outerR * 0.64;
  const cutH = outerR * 3.1;
  const segs = 12;

  // Mặt phẳng cắt chéo thống nhất cho cả vỏ ngoài và ruột trong (cùng độ dốc, không lệch)
  const sliceAtZ = (z: number) => ((z + outerR) / (2 * outerR)) * cutH * 0.72;

  // Vỏ tre ngoài vạt chéo 45 độ (khớp khít 100% bán kính thân tre)
  const outerGreen = new THREE.CylinderGeometry(outerR, outerR, cutH, segs, 1, true);
  const posOut = outerGreen.getAttribute('position');
  for (let i = 0; i < posOut.count; i++) {
    const y = posOut.getY(i);
    if (y > 0) {
      const z = posOut.getZ(i);
      posOut.setY(i, y - sliceAtZ(z));
    }
  }
  outerGreen.computeVertexNormals();
  outerGreen.translate(0, cutH / 2, 0);

  // Vách trong tre màu vàng ngà lộ ra khi vạt chéo + mặt cắt vành nối liền vỏ ngoài và ruột trong
  const innerPos: number[] = [];
  const yBot = 0;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const c0 = Math.cos(a0);
    const s0 = Math.sin(a0);
    const c1 = Math.cos(a1);
    const s1 = Math.sin(a1);

    const ox0 = outerR * s0;
    const oz0 = outerR * c0;
    const ox1 = outerR * s1;
    const oz1 = outerR * c1;
    const ix0 = innerR * s0;
    const iz0 = innerR * c0;
    const ix1 = innerR * s1;
    const iz1 = innerR * c1;

    const oy0 = cutH - sliceAtZ(oz0);
    const oy1 = cutH - sliceAtZ(oz1);
    const iy0 = cutH - sliceAtZ(iz0);
    const iy1 = cutH - sliceAtZ(iz1);

    // 1. Mặt cắt chéo hướng lên trên (+Y), nối kín từ mép vỏ ngoài tới mép ruột trong
    innerPos.push(ox0, oy0, oz0, ix1, iy1, iz1, ix0, iy0, iz0);
    innerPos.push(ox0, oy0, oz0, ox1, oy1, oz1, ix1, iy1, iz1);

    // 2. Mặt trong ống tre (pháp tuyến hướng vào tâm ống để nhìn thấy khi soi từ trên xuống)
    innerPos.push(ix0, yBot, iz0, ix0, iy0, iz0, ix1, iy1, iz1);
    innerPos.push(ix0, yBot, iz0, ix1, iy1, iz1, ix1, yBot, iz1);
  }
  const innerWall = new THREE.BufferGeometry();
  innerWall.setAttribute('position', new THREE.Float32BufferAttribute(innerPos, 3));
  innerWall.computeVertexNormals();

  // Lõi rỗng tối màu bên trong ống tre
  const hollowCore = new THREE.CylinderGeometry(innerR * 0.94, innerR * 0.94, cutH * 0.28, 8);
  hollowCore.translate(0, cutH * 0.14, 0);

  return { outerGreen, innerWall, hollowCore };
}

/**
 * Cụm lá tre gồm nhiều phiến lá thon dài nhọn đầu rủ tự nhiên
 */
function createBambooLeafSprayGeo(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const count = 6;
  for (let i = 0; i < count; i++) {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.035, 0.14, 0.012, 0.34);
    shape.lineTo(0, 0.42);
    shape.lineTo(-0.012, 0.34);
    shape.quadraticCurveTo(-0.035, 0.14, 0, 0);

    const blade = new THREE.ShapeGeometry(shape, 4);
    const angleY = (i / count) * Math.PI * 2 + (i % 2) * 0.25;
    const droop = 0.72 + (i % 3) * 0.16;
    blade.rotateX(droop);
    blade.rotateY(angleY);
    blades.push(blade);
  }
  return safeMerge(blades);
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Tán tranh chi tiết (bó lá tranh thuôn xòe có nhiều răng sợi tranh mịn)
 */
function createThatchBundle(width: number, length: number, thickness: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const hw = width / 2;
  const hl = length / 2;
  shape.moveTo(-hw * 0.68, hl);
  shape.lineTo(hw * 0.68, hl);
  shape.lineTo(hw, -hl);
  const teeth = 7;
  for (let i = teeth; i >= 0; i--) {
    const x = -hw + (width * i) / teeth;
    const jag = i % 2 === 0 ? -0.065 : 0.028;
    shape.lineTo(x, -hl + jag);
  }
  shape.closePath();

  const g = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  g.center();
  g.rotateX(-Math.PI / 2);
  return g;
}

/**
 * Mũi giáo lá liễu sắc nhọn (ExtrudeGeometry)
 */
function extrudeSpearHead(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.055, 0.08, 0.025, 0.16);
  shape.lineTo(0, 0.28);
  shape.lineTo(-0.025, 0.16);
  shape.quadraticCurveTo(-0.055, 0.08, 0, 0);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  g.center();
  return g;
}

/**
 * Lưỡi đại đao / kích có ngạnh móc phía sau
 */
function extrudeDetailedHalberd(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.02);
  shape.lineTo(0.02, 0.34);
  shape.quadraticCurveTo(0.16, 0.24, 0.13, 0.05);
  shape.quadraticCurveTo(0.06, 0.08, 0.02, 0.02);
  // Ngạnh móc nhỏ phía lưng
  shape.lineTo(-0.06, 0.12);
  shape.lineTo(-0.01, 0.16);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 1,
  });
  g.center();
  return g;
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(x, y, z);
  return g;
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y, z);
  return g;
}

function cone(r: number, h: number, seg: number, x: number, y: number, z: number, rotY = 0): THREE.BufferGeometry {
  const g = new THREE.ConeGeometry(r, h, seg);
  if (rotY !== 0) g.rotateY(rotY);
  g.translate(x, y, z);
  return g;
}

function sphere(r: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 8, 6);
  g.translate(x, y, z);
  return g;
}

/**
 * Đế ruộng đất tối low-poly với mép ngoài gồ ghề tự nhiên, đáy phẳng y = 0,
 * giới hạn chặt trong khung [-width/2, width/2] × [-depth/2, depth/2].
 */
function createPaddyBaseGeo(
  width: number,
  depth: number,
  height: number,
  seed: number,
  segs = 8
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(width, height, depth, segs, 1, segs);
  const pos = g.getAttribute('position');
  const hw = width / 2;
  const hd = depth / 2;
  const hh = height / 2;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const isTop = y > 0;
    const rx = Math.abs(x) / hw;
    const rz = Math.abs(z) / hd;
    const edge = Math.max(rx, rz);

    if (edge > 0.72) {
      const ang = Math.atan2(z, x);
      const wave =
        (Math.sin(ang * 5 + seed) * 0.045 + Math.cos(ang * 9 - seed * 1.3) * 0.025) *
        ((edge - 0.72) / 0.28);
      const topInset = isTop ? 0.965 : 1.0;
      x = Math.max(-hw, Math.min(hw, x * topInset + Math.cos(ang) * wave));
      z = Math.max(-hd, Math.min(hd, z * topInset + Math.sin(ang) * wave));
    }

    if (isTop) {
      const bump =
        Math.sin(x * 2.6 + seed) * Math.cos(z * 2.4 - seed * 0.8) * 0.012 +
        Math.cos((x - z) * 4.2 + seed) * 0.006;
      y = hh + bump;
    } else {
      y = -hh;
    }

    pos.setXYZ(i, x, y, z);
  }
  g.translate(0, hh, 0);
  g.computeVertexNormals();
  return g;
}

/**
 * Bờ đất đắp uốn nhẹ tiết diện hình thang (low-poly), dùng chia ô ruộng bậc thang.
 */
function createCurvedBundGeo(
  points: Array<[number, number]>,
  baseHalfW: number,
  topHalfW: number,
  height: number,
  yBase: number,
  seed: number
): THREE.BufferGeometry {
  const n = points.length;
  const positions: number[] = [];
  const pushTri = (a: number[], b: number[], c: number[]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushQuad = (a: number[], b: number[], c: number[], d: number[]) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  // Tính 4 đỉnh mặt cắt [BL, TL, TR, BR] tại từng điểm
  const rings: Array<[number[], number[], number[], number[]]> = [];
  for (let i = 0; i < n; i++) {
    const [px, pz] = points[i];
    const [ax, az] = points[Math.max(0, i - 1)];
    const [bx, bz] = points[Math.min(n - 1, i + 1)];
    let tx = bx - ax;
    let tz = bz - az;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    // Pháp tuyến phải (nx, nz)
    const nx = -tz;
    const nz = tx;

    const endTaper = i === 0 || i === n - 1 ? 0.78 : 1.0;
    const hVar =
      height * (0.94 + Math.sin(i * 1.9 + seed) * 0.07) * (i === 0 || i === n - 1 ? 0.82 : 1.0);
    const bw = baseHalfW * endTaper;
    const tw = topHalfW * endTaper;

    const bl = [px - nx * bw, yBase, pz - nz * bw];
    const tl = [px - nx * tw, yBase + hVar, pz - nz * tw];
    const tr = [px + nx * tw, yBase + hVar, pz + nz * tw];
    const br = [px + nx * bw, yBase, pz + nz * bw];
    rings.push([bl, tl, tr, br]);
  }

  for (let i = 0; i < n - 1; i++) {
    const r0 = rings[i];
    const r1 = rings[i + 1];
    // Mặt trái, mặt trên, mặt phải
    pushQuad(r0[0], r1[0], r1[1], r0[1]);
    pushQuad(r0[1], r1[1], r1[2], r0[2]);
    pushQuad(r0[2], r1[2], r1[3], r0[3]);
  }
  // Nắp đầu & đuôi bờ
  const first = rings[0];
  pushQuad(first[3], first[2], first[1], first[0]);
  const last = rings[n - 1];
  pushQuad(last[0], last[1], last[2], last[3]);

  const uvs: number[] = [
    0, 0.65, 1, 0.65, 1, 0.96,
    0, 0.65, 1, 0.96, 0, 0.96,
    0, 0.96, 1, 0.96, 0.5, 1.0,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Bông lúa vàng trĩu hạt cong rũ tự nhiên (3 tris/bông, DoubleSide).
 */
function createRicePanicleGeo(height: number, yaw: number): THREE.BufferGeometry {
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const px = -sinY;
  const pz = cosY;

  const p0 = [cosY * 0.02, height * 0.68, sinY * 0.02];
  const p1 = [cosY * 0.11, height * 1.02, sinY * 0.11];
  const p2 = [cosY * 0.22, height * 0.74, sinY * 0.22];

  const w0 = 0.013;
  const w1 = 0.028;

  const positions: number[] = [
    // Đoạn cuống vươn lên đỉnh cong (2 tris)
    p0[0] - px * w0, p0[1], p0[2] - pz * w0,
    p0[0] + px * w0, p0[1], p0[2] + pz * w0,
    p1[0] + px * w1, p1[1], p1[2] + pz * w1,
    p0[0] - px * w0, p0[1], p0[2] - pz * w0,
    p1[0] + px * w1, p1[1], p1[2] + pz * w1,
    p1[0] - px * w1, p1[1], p1[2] - pz * w1,
    // Bông lúa trĩu nặng rũ xuống (1 tri)
    p1[0] - px * w1, p1[1], p1[2] - pz * w1,
    p1[0] + px * w1, p1[1], p1[2] + pz * w1,
    p2[0], p2[1], p2[2],
  ];

  const uvs: number[] = [
    0, 0.65, 1, 0.65, 1, 0.96,
    0, 0.65, 1, 0.96, 0, 0.96,
    0, 0.96, 1, 0.96, 0.5, 1.0,
  ];

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Lu nước sành bầu tròn có miệng loe nhẹ (low-poly LatheGeometry).
 */
function createCeramicJarLathe(radius: number, height: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius * 0.68, 0.0),
    new THREE.Vector2(radius * 0.96, height * 0.34),
    new THREE.Vector2(radius * 1.0, height * 0.62),
    new THREE.Vector2(radius * 0.78, height * 0.88),
    new THREE.Vector2(radius * 0.86, height * 0.96),
    new THREE.Vector2(radius * 0.72, height),
    new THREE.Vector2(radius * 0.66, height * 0.86),
  ];
  return new THREE.LatheGeometry(pts, 8);
}

/**
 * Thúng tre đan dáng tròn miệng rộng (low-poly LatheGeometry).
 */
function createBambooBasketLathe(topR: number, botR: number, height: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(botR, 0.0),
    new THREE.Vector2(topR * 0.92, height * 0.58),
    new THREE.Vector2(topR, height),
    new THREE.Vector2(topR * 0.88, height),
    new THREE.Vector2(botR * 0.86, height * 0.14),
    new THREE.Vector2(0.0, height * 0.12),
  ];
  return new THREE.LatheGeometry(pts, 8);
}

/**
 * Khiên gỗ dáng giọt lệ/hình khiên cổ điển (ExtrudeGeometry low-poly).
 */
function createHeaterShieldGeo(width: number, height: number, depth: number): THREE.BufferGeometry {
  const hw = width / 2;
  const hh = height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, hh * 0.88);
  shape.quadraticCurveTo(0, hh * 1.06, hw, hh * 0.88);
  shape.lineTo(hw * 0.94, 0.02);
  shape.quadraticCurveTo(hw * 0.62, -hh * 0.72, 0, -hh);
  shape.quadraticCurveTo(-hw * 0.62, -hh * 0.72, -hw * 0.94, 0.02);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  g.center();
  return g;
}

let cachedNightGlowHaloMat: THREE.SpriteMaterial | null = null;

function getNightGlowHaloMaterial(): THREE.SpriteMaterial {
  if (cachedNightGlowHaloMat) return cachedNightGlowHaloMat;
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255, 224, 145, 0.95)');
    grad.addColorStop(0.28, 'rgba(255, 166, 56, 0.56)');
    grad.addColorStop(0.62, 'rgba(255, 108, 24, 0.18)');
    grad.addColorStop(1, 'rgba(255, 80, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedNightGlowHaloMat = new THREE.SpriteMaterial({
    map: tex,
    color: 0xffcf78,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return cachedNightGlowHaloMat;
}

export function updateNightLighting(nightFactor: number, timeSec: number): void {
  riceWindTimeUniform.value = timeSec;
  const nf = Math.max(0, Math.min(1, nightFactor));
  const flicker = Math.sin(timeSec * 6.5) * 0.05 + Math.sin(timeSec * 14.3) * 0.03;

  const lanternMat = cachedMaterials.get('lanternGlow_o_1');
  if (lanternMat) {
    lanternMat.emissiveIntensity = 0.08 + nf * (2.25 + flicker * 1.35);
  }
  const emberMat = cachedMaterials.get('ember_o_1');
  if (emberMat) {
    emberMat.emissiveIntensity = 0.95 + nf * (1.65 + flicker * 2.1);
  }
  if (cachedNightGlowHaloMat) {
    cachedNightGlowHaloMat.opacity = nf > 0.02 ? Math.min(1, nf * (0.82 + flicker)) : 0;
  }
}

function getWatchtowerDeckY(tier: number): number {
  if (tier <= 1) return 1.56;
  if (tier === 2) return 1.78;
  return 1.92;
}

function getMainHallFlagAnchor(tier: number): {
  poleX: number;
  poleZ: number;
  crossbarY: number;
} {
  if (tier <= 1) return { poleX: -1.85, poleZ: 1.65, crossbarY: 2.94 };
  if (tier === 2) return { poleX: -1.92, poleZ: 1.72, crossbarY: 3.22 };
  if (tier === 3) return { poleX: -1.96, poleZ: 1.84, crossbarY: 3.36 };
  return { poleX: -0.84, poleZ: 2.04, crossbarY: 3.44 };
}

function getBuildingParts(
  type: BaseBuildingType,
  level: number,
  isEnemy: boolean,
  wallMask = 0,
  variant = 0
): Array<{ matKey: MaterialKey; geo: THREE.BufferGeometry }> {
  const tier = Math.min(5, Math.max(1, level));
  const vKey = type === 'wall' ? `_v${variant}` : '';
  const key = `${type}_${tier}_${isEnemy ? 'e' : 'p'}_m${wallMask}${vKey}`;
  const hit = cachedPartGeometries.get(key);
  if (hit) return hit;

  const bannerMat: MaterialKey = isEnemy ? 'bannerMing' : 'bannerLS';
  const tileRoofMat: MaterialKey = isEnemy ? 'roofBlue' : 'roofRed';

  // Helper: Đèn lồng lụa khung gỗ cổ truyền (treo mái hiên hoặc cắm cột tay vươn)
  const addVietnameseLantern = (
    x: number,
    y: number,
    z: number,
    scale = 1,
    style: 'hanging' | 'pole' = 'hanging',
    poleBaseY = 0.06,
    poleOffX = 0
  ) => {
    const s = scale;
    // Bầu đèn lụa 6 múi + 4 nẹp khung gỗ tối + 2 nắp gỗ lục giác
    const body = cyl(0.058 * s, 0.054 * s, 0.145 * s, 6, x, y, z);
    push('lanternGlow', body);
    push('woodDark', cyl(0.066 * s, 0.072 * s, 0.026 * s, 6, x, y + 0.082 * s, z));
    push('woodDark', cyl(0.068 * s, 0.060 * s, 0.024 * s, 6, x, y - 0.082 * s, z));
    for (const [rx, rz] of [[-0.056, 0], [0.056, 0], [0, -0.056], [0, 0.056]] as const) {
      push('woodDark', box(0.014 * s, 0.155 * s, 0.014 * s, x + rx * s, y, z + rz * s));
    }
    push('gold', cyl(0.022 * s, 0.032 * s, 0.024 * s, 6, x, y + 0.104 * s, z));
    // Tua rua đỏ/xanh phía đáy đèn + hạt đồng
    push('gold', sphere(0.018 * s, x, y - 0.104 * s, z));
    push(bannerMat, cone(0.024 * s, 0.065 * s, 6, x, y - 0.145 * s, z));

    if (style === 'hanging') {
      push('iron', cyl(0.009 * s, 0.009 * s, 0.11 * s, 5, x, y + 0.16 * s, z));
    } else {
      const px = x + poleOffX;
      const pz = z + (poleOffX === 0 ? -0.15 * s : 0);
      const topArmY = y + 0.18 * s;
      const postH = Math.max(0.35, topArmY - poleBaseY + 0.08 * s);
      push('stoneDark', rbox(0.14 * s, 0.08 * s, 0.14 * s, 0.015 * s, px, poleBaseY + 0.03 * s, pz));
      push('woodDark', cyl(0.026 * s, 0.034 * s, postH, 7, px, poleBaseY + postH / 2, pz));
      push('iron', torus(0.03 * s, 0.008 * s, 5, 8).rotateX(Math.PI / 2).translate(px, poleBaseY + postH * 0.65, pz));
      push('woodDark', cone(0.085 * s, 0.065 * s, 4, px, poleBaseY + postH + 0.025 * s, pz, Math.PI / 4));
      // Tay vươn sắt ra điểm treo đèn (x, topArmY, z)
      const dx = x - px;
      const dz = z - pz;
      const armLen = Math.hypot(dx, dz);
      const yaw = Math.atan2(dx, dz);
      const arm = box(0.022 * s, 0.024 * s, armLen + 0.03 * s, 0, 0, 0);
      arm.rotateY(yaw);
      arm.translate((x + px) / 2, topArmY, (z + pz) / 2);
      push('iron', arm);
      push('iron', cyl(0.008 * s, 0.008 * s, 0.09 * s, 5, x, y + 0.138 * s, z));
    }
  };

  // Helper: Hỏa Lò / Đài Lửa Sắt Rèn 3 chân kiềng trên bệ đá
  const addFireBrazier = (x: number, baseY: number, z: number, scale = 1) => {
    const s = scale;
    push('stoneDark', rbox(0.26 * s, 0.10 * s, 0.26 * s, 0.015 * s, x, baseY + 0.05 * s, z));
    const bowlY = baseY + 0.18 * s;
    for (let leg = 0; leg < 3; leg++) {
      const ang = (leg / 3) * Math.PI * 2;
      const lx = x + Math.cos(ang) * 0.085 * s;
      const lz = z + Math.sin(ang) * 0.085 * s;
      push('iron', cyl(0.016 * s, 0.02 * s, 0.11 * s, 6, lx, baseY + 0.12 * s, lz));
    }
    push('iron', cyl(0.155 * s, 0.085 * s, 0.14 * s, 10, x, bowlY, z));
    push('iron', torus(0.155 * s, 0.016 * s, 6, 12).rotateX(Math.PI / 2).translate(x, bowlY + 0.068 * s, z));
    push('charcoal', cyl(0.12 * s, 0.095 * s, 0.045 * s, 8, x, bowlY + 0.055 * s, z));
    const flame = createTorchFlameLathe();
    flame.scale(1.12 * s, 1.08 * s, 1.12 * s);
    flame.translate(x, bowlY + 0.07 * s, z);
    push('ember', flame);
  };

  // Helper: Mái Ngói Cổ Truyền 3D Thực Sự (nhiều bậc ngói chồng lớp, sống ngói ống, ngói diềm, bờ chảy & bờ nóc)
  const addVietnameseTiledRoof = (
    width: number,
    frontRun: number,
    backRun: number,
    rise: number,
    cx: number,
    eaveY: number,
    cz: number,
    opts?: {
      courses?: number;
      ribSpacing?: number;
      ridgeMat?: MaterialKey;
      goldFinials?: boolean;
      upturnedCorners?: boolean;
      rotY?: number;
    }
  ) => {
    const courses = opts?.courses ?? 3;
    const ribSpacing = opts?.ribSpacing ?? 0.21;
    const ridgeMat: MaterialKey = opts?.ridgeMat ?? 'stonePale';
    const rotY = opts?.rotY ?? 0;
    const ribCount = Math.max(4, Math.round((width - 0.14) / ribSpacing) + 1);

    const placeRoofGeo = (m: MaterialKey, g: THREE.BufferGeometry) => {
      if (rotY !== 0) g.rotateY(rotY);
      g.translate(cx, eaveY, cz);
      push(m, g);
    };

    const addSlope = (run: number, zSign: 1 | -1) => {
      const slopeLen = Math.hypot(run, rise);
      const pitch = Math.atan2(rise, run);
      const midY = rise * 0.5;
      const midZ = zSign * run * 0.5;
      const finalize = (g: THREE.BufferGeometry) => {
        g.rotateX(pitch);
        if (zSign < 0) g.rotateY(Math.PI);
        g.translate(0, midY, midZ);
        return g;
      };

      // Lớp ván lót mái tối & rui mè dưới hiên
      placeRoofGeo('stoneDark', finalize(box(width - 0.06, 0.036, slopeLen - 0.02, 0, -0.028, 0)));
      const rafterCount = Math.max(3, Math.round(width / 0.42));
      for (let i = 0; i < rafterCount; i++) {
        const rx = -width / 2 + 0.12 + (i / Math.max(1, rafterCount - 1)) * (width - 0.24);
        placeRoofGeo('woodDark', finalize(box(0.036, 0.038, slopeLen - 0.04, rx, -0.048, 0.01)));
      }

      // Các bậc ngói xếp chồng lớp rõ nét từ đỉnh nóc xuống diềm mái
      for (let c = 0; c < courses; c++) {
        const courseLen = slopeLen / courses + 0.055;
        const localZ = ((c + 0.5) / courses - 0.5) * slopeLen;
        const tileTier = box(width, 0.038, courseLen, 0, 0, 0);
        tileTier.rotateX(0.055);
        tileTier.translate(0, 0.008, localZ);
        placeRoofGeo(tileRoofMat, finalize(tileTier));
      }

      // Sống ngói ống chạy dọc dốc mái + đầu ngói diềm trắng/đá ở mép mái
      for (let r = 0; r < ribCount; r++) {
        const rx = -width / 2 + 0.08 + (r / Math.max(1, ribCount - 1)) * (width - 0.16);
        const rib = cyl(0.02, 0.024, slopeLen + 0.03, 6, 0, 0, 0);
        rib.rotateX(Math.PI / 2);
        rib.translate(rx, 0.032, 0.01);
        placeRoofGeo(tileRoofMat, finalize(rib));

        const drip = cyl(0.024, 0.024, 0.026, 6, 0, 0, 0);
        drip.rotateX(Math.PI / 2);
        drip.translate(rx, 0.026, slopeLen * 0.5 + 0.022);
        placeRoofGeo(ridgeMat, finalize(drip));
      }

      // Bờ chảy 2 bên hồi mái
      for (const sx of [-1, 1] as const) {
        placeRoofGeo(
          ridgeMat,
          finalize(rbox(0.06, 0.065, slopeLen + 0.05, 0.01, sx * (width * 0.5 - 0.02), 0.034, 0.01))
        );
      }

      // Đầu đao cong nhẹ 4 góc mái cổ truyền
      if (opts?.upturnedCorners) {
        for (const sx of [-1, 1] as const) {
          const tip = cone(0.052, 0.16, 4, 0, 0, 0, Math.PI / 4);
          tip.rotateX(-0.55);
          tip.rotateZ(sx * -0.45);
          tip.translate(sx * (width * 0.5 + 0.02), 0.065, zSign * (run + 0.02));
          placeRoofGeo(tileRoofMat, tip);
        }
      }
    };

    addSlope(frontRun, 1);
    addSlope(backRun, -1);

    // Bờ nóc đắp vôi đá & đầu kìm 2 đầu hồi
    placeRoofGeo('stoneWarm', rbox(width + 0.04, 0.075, 0.11, 0.015, 0, rise + 0.025, 0));
    placeRoofGeo(ridgeMat, rbox(width - 0.06, 0.045, 0.075, 0.01, 0, rise + 0.065, 0));
    for (const sx of [-1, 1] as const) {
      const horn = rbox(0.065, 0.095, 0.095, 0.012, 0, 0, 0);
      horn.rotateZ(sx * -0.25);
      horn.translate(sx * (width * 0.5 - 0.03), rise + 0.075, 0);
      placeRoofGeo('stoneWarm', horn);
      if (opts?.goldFinials) {
        placeRoofGeo('gold', sphere(0.04, sx * (width * 0.5 - 0.03), rise + 0.145, 0));
      }
    }
    if (opts?.goldFinials) {
      placeRoofGeo('gold', cyl(0.026, 0.048, 0.08, 7, 0, rise + 0.11, 0));
      placeRoofGeo('gold', sphere(0.055, 0, rise + 0.175, 0));
    }
  };

  // Helper: Thanh nối chính xác giữa 2 điểm 3D (dùng cho bờ quyết, sống ngói mái 4 mặt & đầu đao)
  const addRodBetween = (
    m: MaterialKey,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    rTop: number,
    rBot = rTop,
    seg = 6
  ) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dy, dz);
    if (len < 0.005) return;
    const g = new THREE.CylinderGeometry(rTop, rBot, len, seg);
    const dir = new THREE.Vector3(dx / len, dy / len, dz / len);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.applyQuaternion(q);
    g.translate((x1 + x2) * 0.5, (y1 + y2) * 0.5, (z1 + z2) * 0.5);
    push(m, g);
  };

  // Helper: Mái Ngói 4 Mặt Cổ Truyền Việt Nam (mái đao cong kín khối, sống ngói 3D, bờ quyết, đầu đao & bờ nóc)
  const addVietnameseHippedRoof = (
    baseW: number,
    baseD: number,
    ridgeW: number,
    rise: number,
    cx: number,
    eaveY: number,
    cz: number,
    opts?: {
      ribSpacing?: number;
      ridgeMat?: MaterialKey;
      goldFinials?: boolean;
      upturnedCorners?: boolean;
      dragonRidge?: boolean;
      eaveSkirtOnly?: { topW: number; topD: number };
    }
  ) => {
    const bw2 = baseW * 0.5;
    const bd2 = baseD * 0.5;
    const skirt = opts?.eaveSkirtOnly;
    const rw2 = skirt ? skirt.topW * 0.5 : Math.min(ridgeW * 0.5, bw2 - 0.12);
    const td2 = skirt ? skirt.topD * 0.5 : 0;
    const ribSpacing = opts?.ribSpacing ?? 0.21;
    const ridgeMat: MaterialKey = opts?.ridgeMat ?? 'stonePale';
    const upturned = opts?.upturnedCorners ?? true;

    const posArr: number[] = [];
    const uvArr: number[] = [];
    const pushTri = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      ua: [number, number],
      ub: [number, number],
      uc: [number, number]
    ) => {
      posArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      uvArr.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    };
    const pushQuad = (
      bl: [number, number, number],
      br: [number, number, number],
      tr: [number, number, number],
      tl: [number, number, number],
      slopeLen: number,
      spanU: number,
      topSpanU: number
    ) => {
      const offU = (spanU - topSpanU) * 0.5;
      pushTri(bl, br, tr, [0, 0], [spanU, 0], [spanU - offU, slopeLen]);
      pushTri(bl, tr, tl, [0, 0], [spanU - offU, slopeLen], [offU, slopeLen]);
    };

    const frontSlopeLen = Math.hypot(bd2 - td2, rise);
    const sideSlopeLen = Math.hypot(bw2 - rw2, rise);

    pushQuad(
      [-bw2, 0, bd2],
      [bw2, 0, bd2],
      [rw2, rise, td2],
      [-rw2, rise, td2],
      frontSlopeLen * 0.9,
      baseW * 0.85,
      rw2 * 2 * 0.85
    );
    pushQuad(
      [bw2, 0, -bd2],
      [-bw2, 0, -bd2],
      [-rw2, rise, -td2],
      [rw2, rise, -td2],
      frontSlopeLen * 0.9,
      baseW * 0.85,
      rw2 * 2 * 0.85
    );
    pushQuad(
      [bw2, 0, bd2],
      [bw2, 0, -bd2],
      [rw2, rise, -td2],
      [rw2, rise, td2],
      sideSlopeLen * 0.9,
      baseD * 0.85,
      td2 * 2 * 0.85
    );
    pushQuad(
      [-bw2, 0, -bd2],
      [-bw2, 0, bd2],
      [-rw2, rise, td2],
      [-rw2, rise, -td2],
      sideSlopeLen * 0.9,
      baseD * 0.85,
      td2 * 2 * 0.85
    );

    const roofBody = new THREE.BufferGeometry();
    roofBody.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    roofBody.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    roofBody.computeVertexNormals();
    roofBody.translate(cx, eaveY, cz);
    push(tileRoofMat, roofBody);

    // Tấm ván lót gầm mái kín (không lộ khoảng hở khi nhìn từ dưới góc thấp)
    push('woodDark', box(baseW - 0.08, 0.045, baseD - 0.08, cx, eaveY - 0.022, cz));

    const fbRibs = Math.max(4, Math.round((baseW - 0.18) / ribSpacing));
    for (let i = 0; i <= fbRibs; i++) {
      const rx = -bw2 + 0.09 + (i / fbRibs) * (baseW - 0.18);
      const ax = Math.abs(rx);
      const tTop = ax <= rw2 ? 0 : Math.min(0.92, (ax - rw2) / Math.max(0.05, bw2 - rw2));
      const yTop = rise * (1 - tTop);
      const zTop = td2 + (bd2 - td2) * tTop;
      if (1 - tTop > 0.12) {
        addRodBetween(tileRoofMat, cx + rx, eaveY + yTop + 0.022, cz + zTop, cx + rx, eaveY + 0.018, cz + bd2, 0.019, 0.023, 5);
        addRodBetween(tileRoofMat, cx + rx, eaveY + yTop + 0.022, cz - zTop, cx + rx, eaveY + 0.018, cz - bd2, 0.019, 0.023, 5);
      }
      push(ridgeMat, box(0.048, 0.036, 0.04, cx + rx, eaveY + 0.008, cz + bd2 + 0.01));
      push(ridgeMat, box(0.048, 0.036, 0.04, cx + rx, eaveY + 0.008, cz - bd2 - 0.01));
    }

    const lrRibs = Math.max(3, Math.round((baseD - 0.18) / ribSpacing));
    for (let i = 0; i <= lrRibs; i++) {
      const rz = -bd2 + 0.09 + (i / lrRibs) * (baseD - 0.18);
      const az = Math.abs(rz);
      const tTop = az <= td2 ? 0 : Math.min(0.92, (az - td2) / Math.max(0.05, bd2 - td2));
      const yTop = rise * (1 - tTop);
      const xTop = rw2 + (bw2 - rw2) * tTop;
      if (1 - tTop > 0.12) {
        addRodBetween(tileRoofMat, cx + xTop, eaveY + yTop + 0.022, cz + rz, cx + bw2, eaveY + 0.018, cz + rz, 0.019, 0.023, 5);
        addRodBetween(tileRoofMat, cx - xTop, eaveY + yTop + 0.022, cz + rz, cx - bw2, eaveY + 0.018, cz + rz, 0.019, 0.023, 5);
      }
      push(ridgeMat, box(0.04, 0.036, 0.048, cx + bw2 + 0.01, eaveY + 0.008, cz + rz));
      push(ridgeMat, box(0.04, 0.036, 0.048, cx - bw2 - 0.01, eaveY + 0.008, cz + rz));
    }

    for (const sx of [-1, 1] as const) {
      for (const sz of [-1, 1] as const) {
        const x1 = cx + sx * rw2;
        const y1 = eaveY + rise + 0.025;
        const z1 = cz + sz * td2;
        const x2 = cx + sx * bw2;
        const y2 = eaveY + 0.028;
        const z2 = cz + sz * bd2;
        addRodBetween(ridgeMat, x1, y1, z1, x2, y2, z2, 0.032, 0.036, 6);

        if (upturned) {
          const outLen = Math.hypot(bw2 - rw2, bd2 - td2) || 1;
          const ox = (sx * (bw2 - rw2)) / outLen;
          const oz = (sz * (bd2 - td2)) / outLen;
          const tipX = x2 + ox * 0.20;
          const tipY = eaveY + 0.15;
          const tipZ = z2 + oz * 0.20;
          addRodBetween(tileRoofMat, x2 - ox * 0.04, eaveY + 0.02, z2 - oz * 0.04, tipX, tipY, tipZ, 0.016, 0.046, 5);
          addRodBetween(ridgeMat, x2, eaveY + 0.04, z2, tipX, tipY + 0.03, tipZ, 0.014, 0.028, 5);
          if (opts?.goldFinials) {
            push('gold', sphere(0.026, tipX, tipY + 0.035, tipZ));
          }
        }
      }
    }

    if (!skirt) {
      if (rw2 > 0.04) {
        push('stoneWarm', rbox(rw2 * 2 + 0.08, 0.08, 0.11, 0.015, cx, eaveY + rise + 0.03, cz));
        push(ridgeMat, rbox(rw2 * 2 - 0.04, 0.048, 0.075, 0.012, cx, eaveY + rise + 0.072, cz));
        for (const sx of [-1, 1] as const) {
          const k = rbox(0.07, 0.11, 0.09, 0.014, 0, 0, 0);
          k.rotateZ(sx * -0.28);
          k.translate(cx + sx * (rw2 + 0.01), eaveY + rise + 0.095, cz);
          push('stoneWarm', k);
          if (opts?.goldFinials || opts?.dragonRidge) {
            push('gold', sphere(0.036, cx + sx * (rw2 + 0.03), eaveY + rise + 0.165, cz));
          }
        }
        if (opts?.dragonRidge) {
          push('gold', cyl(0.028, 0.056, 0.09, 8, cx, eaveY + rise + 0.125, cz));
          push('gold', sphere(0.068, cx, eaveY + rise + 0.215, cz));
          push('gold', torus(0.092, 0.016, 6, 14).translate(cx, eaveY + rise + 0.215, cz));
          for (const sx of [-1, 1] as const) {
            addRodBetween('gold', cx + sx * 0.14, eaveY + rise + 0.11, cz, cx + sx * 0.34, eaveY + rise + 0.19, cz, 0.022, 0.03, 6);
            addRodBetween('gold', cx + sx * 0.34, eaveY + rise + 0.19, cz, cx + sx * 0.56, eaveY + rise + 0.11, cz, 0.018, 0.024, 6);
          }
        } else if (opts?.goldFinials) {
          push('gold', cyl(0.022, 0.042, 0.075, 7, cx, eaveY + rise + 0.115, cz));
          push('gold', sphere(0.048, cx, eaveY + rise + 0.175, cz));
        }
      } else {
        push(ridgeMat, cyl(0.05, 0.10, 0.08, 8, cx, eaveY + rise + 0.02, cz));
        push('gold', cyl(0.018, 0.044, 0.12, 8, cx, eaveY + rise + 0.10, cz));
        push('gold', sphere(0.052, cx, eaveY + rise + 0.18, cz));
        push('gold', cone(0.028, 0.085, 6, cx, eaveY + rise + 0.245, cz));
      }
    }
  };
  const buckets = new Map<MaterialKey, THREE.BufferGeometry[]>();
  const push = (m: MaterialKey, g: THREE.BufferGeometry) => {
    if (m === 'earth' || m === 'earthDark') {
      const pos = g.getAttribute('position');
      if (pos) {
        const uvs = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          const px = pos.getX(i);
          const py = pos.getY(i);
          const pz = pos.getZ(i);
          uvs[i * 2] = (px + py * 0.45) * 0.72;
          uvs[i * 2 + 1] = (pz + py * 0.45) * 0.72;
        }
        g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      }
    }
    const arr = buckets.get(m);
    if (arr) arr.push(g);
    else buckets.set(m, [g]);
  };

  switch (type) {
    case 'main_hall': {
      // Helper nội bộ dùng chung cho Trống Trận & Cột Đại Kỳ ở các cấp Nhà Chính độc lập
      const addWarDrumProp = (dx: number, baseY: number, dz: number, s = 1, rotY = -0.35) => {
        const halfSpan = 0.17 * s;
        for (const off of [-halfSpan, halfSpan]) {
          const sx = dx + Math.sin(rotY) * off;
          const sz = dz + Math.cos(rotY) * off;
          const l1 = rbox(0.062 * s, 0.66 * s, 0.062 * s, 0.012 * s, 0, 0, 0);
          l1.rotateZ(0.52);
          l1.rotateY(rotY);
          l1.translate(sx, baseY + 0.27 * s, sz);
          const l2 = rbox(0.062 * s, 0.66 * s, 0.062 * s, 0.012 * s, 0, 0, 0);
          l2.rotateZ(-0.52);
          l2.rotateY(rotY);
          l2.translate(sx, baseY + 0.27 * s, sz);
          push('woodDark', l1);
          push('woodDark', l2);
        }
        const barrel = createDrumBarrelLathe();
        barrel.scale(s, s, s);
        barrel.rotateZ(Math.PI / 2);
        barrel.rotateY(rotY);
        barrel.translate(dx, baseY + 0.54 * s, dz);
        push(bannerMat, barrel);

        const skin = cyl(0.274 * s, 0.274 * s, 0.65 * s, 14, 0, 0, 0);
        skin.rotateZ(Math.PI / 2);
        skin.rotateY(rotY);
        skin.translate(dx, baseY + 0.54 * s, dz);
        push('plaster', skin);

        for (const rimOff of [-0.25 * s, 0.25 * s]) {
          const ring = torus(0.29 * s, 0.02 * s, 6, 14);
          ring.rotateY(Math.PI / 2 + rotY);
          ring.translate(dx + Math.cos(rotY) * rimOff, baseY + 0.54 * s, dz - Math.sin(rotY) * rimOff);
          push('gold', ring);
        }
      };

      const addCommandFlagpole = (
        px: number,
        baseY: number,
        pz: number,
        crossbarY: number,
        pedestalMat: MaterialKey = 'stoneDark'
      ) => {
        push(pedestalMat, rbox(0.42, 0.14, 0.42, 0.025, px, baseY + 0.07, pz));
        push('stonePale', rbox(0.28, 0.14, 0.28, 0.02, px, baseY + 0.21, pz));
        const poleStartY = baseY + 0.26;
        const poleTopY = crossbarY + 0.16;
        const poleH = poleTopY - poleStartY;
        push('woodDark', cyl(0.048, 0.064, poleH, 8, px, poleStartY + poleH * 0.5, pz));
        push('gold', torus(0.062, 0.014, 6, 10).rotateX(Math.PI / 2).translate(px, poleStartY + 0.16, pz));
        push('gold', torus(0.052, 0.012, 6, 10).rotateX(Math.PI / 2).translate(px, crossbarY - 0.04, pz));
        push('gold', sphere(0.09, px, poleTopY + 0.05, pz));
        const bar = cyl(0.024, 0.028, 1.28, 6, 0, 0, 0);
        bar.rotateZ(Math.PI / 2);
        bar.translate(px + 0.61, crossbarY, pz);
        push('woodWarm', bar);
        push('gold', sphere(0.036, px + 1.25, crossbarY, pz));
      };

      const addCompactWeaponRack = (wx: number, baseY: number, wz: number, rotY = 0) => {
        const placeLocal = (m: MaterialKey, g: THREE.BufferGeometry) => {
          if (rotY !== 0) g.rotateY(rotY);
          g.translate(wx, baseY, wz);
          push(m, g);
        };
        placeLocal('woodDark', rbox(1.02, 0.055, 0.075, 0.012, 0, 0.52, 0));
        placeLocal('woodDark', rbox(1.02, 0.055, 0.075, 0.012, 0, 0.24, 0));
        for (const lx of [-0.46, 0.46]) {
          const lf = rbox(0.055, 0.62, 0.055, 0.01, 0, 0, 0);
          lf.rotateX(-0.22);
          lf.translate(lx, 0.31, 0.07);
          const lb = rbox(0.055, 0.62, 0.055, 0.01, 0, 0, 0);
          lb.rotateX(0.22);
          lb.translate(lx, 0.31, -0.07);
          placeLocal('woodDark', lf);
          placeLocal('woodDark', lb);
        }
        for (const [ox, isHalberd] of [[-0.32, false], [-0.11, true], [0.11, true], [0.32, false]] as const) {
          placeLocal('woodWarm', cyl(0.016, 0.022, 1.08, 6, ox, 0.58, 0));
          placeLocal('gold', cyl(0.026, 0.026, 0.045, 7, ox, 1.12, 0));
          placeLocal(bannerMat, cone(0.04, 0.12, 6, ox, 1.05, 0));
          if (isHalberd) {
            const blade = extrudeDetailedHalberd();
            blade.rotateY(Math.PI / 2);
            blade.translate(ox, 1.26, 0.02);
            placeLocal('steel', blade);
          } else {
            const spear = extrudeSpearHead();
            spear.translate(ox, 1.25, 0);
            placeLocal('steel', spear);
          }
        }
      };

      if (tier === 1) {
      const addBambooPole = (
        r: number,
        h: number,
        nodes: number,
        bx: number,
        byBase: number,
        bz: number,
        withTip = false
      ) => {
        const culm = createBambooCulmLathe(r, h, nodes);
        culm.translate(bx, byBase, bz);
        push('bamboo', culm);
        if (withTip) {
          const tip = createSlicedHollowBambooTip(r);
          tip.outerGreen.translate(bx, byBase + h, bz);
          tip.innerWall.translate(bx, byBase + h, bz);
          tip.hollowCore.translate(bx, byBase + h, bz);
          push('bamboo', tip.outerGreen);
          push('bambooDry', tip.innerWall);
          push('earthDark', tip.hollowCore);
        }
      };

      // === 1. LỚP MÓNG ĐÁ TỰ NHIÊN (ĐA GIÁC MÉO KHÍT NHAU KIỂU CRAZY-PAVING, KHÔNG VUÔNG VỨC) ===
      const stoneTones: MaterialKey[] = ['stone', 'stoneDark', 'stoneWarm', 'stonePale', 'stoneMoss'];
      const mixHash = (n: number): number => {
        let h = (Math.floor(n * 1000) ^ 0x9e3779b9) >>> 0;
        h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
        h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
      };
      const pickStone = (seed: number): MaterialKey =>
        stoneTones[Math.floor(mixHash(seed) * stoneTones.length) % stoneTones.length];

      // Lưới đỉnh chia sẻ kích thước không đều (có viên to viên nhỏ, biên độ lệch vừa phải)
      const buildNonUniformAxis = (minVal: number, maxVal: number, seedBase: number) => {
        const coords = [minVal];
        let cur = minVal;
        let k = 0;
        while (cur < maxVal - 0.34) {
          const step = 0.24 + mixHash(seedBase + k * 19.3) * 0.22;
          cur = Math.min(maxVal, cur + step);
          coords.push(cur);
          k++;
        }
        if (coords[coords.length - 1] < maxVal - 0.05) {
          coords[coords.length - 1] = maxVal;
        }
        return coords;
      };

      const xLeft = buildNonUniformAxis(-2.42, -0.54, 31);
      const xRight = buildNonUniformAxis(0.54, 2.42, 61);
      const xAxis = [...xLeft, -0.18, 0.18, ...xRight];
      const zAxis = buildNonUniformAxis(-2.42, 2.42, 97);
      const nx = xAxis.length - 1;
      const nz = zAxis.length - 1;

      const vLattice: Array<Array<[number, number]>> = [];
      for (let rz = 0; rz <= nz; rz++) {
        const rowPts: Array<[number, number]> = [];
        for (let cx = 0; cx <= nx; cx++) {
          const bx = xAxis[cx];
          const bz = zAxis[rz];
          const s = rz * 131 + cx * 37;
          const isStairEdge = rz >= nz - 1 && (Math.abs(bx - -0.54) < 0.01 || Math.abs(bx - 0.54) < 0.01);
          const jx = isStairEdge ? 0 : (mixHash(s + 1.3) - 0.5) * 0.1;
          const jz = (mixHash(s + 4.9) - 0.5) * 0.1;
          rowPts.push([bx + jx, bz + jz]);
        }
        vLattice.push(rowPts);
      }

      const usedCell: boolean[][] = Array.from({ length: nz }, () => Array(nx).fill(false));

      for (let rz = 0; rz < nz; rz++) {
        for (let cx = 0; cx < nx; cx++) {
          if (usedCell[rz][cx]) continue;
          const isRim = rz === 0 || rz === nz - 1 || cx === 0 || cx === nx - 1;
          const isSecondBand = rz === 1 || rz === nz - 2 || cx === 1 || cx === nx - 2;
          if (!isRim && !isSecondBand) continue;

          const cellMidX = (xAxis[cx] + xAxis[cx + 1]) / 2;
          if (rz === nz - 1 && cellMidX > -0.53 && cellMidX < 0.53) {
            usedCell[rz][cx] = true;
            continue;
          }

          const seed = rz * 197 + cx * 43.1;
          let cxEnd = cx + 1;
          let rzEnd = rz + 1;

          // Gộp ngẫu nhiên ~28% ô liền kề cùng vành (không gộp xuyên qua mép cầu thang)
          const mergeRoll = mixHash(seed + 15.1);
          const nextCellMidX = cx + 1 < nx ? (xAxis[cx + 1] + xAxis[cx + 2]) / 2 : 99;
          const crossStairBoundary = rz === nz - 1 && Math.abs(nextCellMidX) < 0.53;
          if (
            !crossStairBoundary &&
            mergeRoll < 0.18 &&
            cx + 1 < nx &&
            !usedCell[rz][cx + 1] &&
            ((rz === 0 || rz === nz - 1) || (cx > 0 && cx + 1 < nx - 1))
          ) {
            cxEnd = cx + 2;
            usedCell[rz][cx + 1] = true;
          } else if (
            mergeRoll >= 0.18 &&
            mergeRoll < 0.3 &&
            rz + 1 < nz &&
            !usedCell[rz + 1][cx] &&
            ((cx === 0 || cx === nx - 1) || (rz > 0 && rz + 1 < nz - 1))
          ) {
            rzEnd = rz + 2;
            usedCell[rz + 1][cx] = true;
          }
          usedCell[rz][cx] = true;

          const pTL = vLattice[rz][cx];
          const pTR = vLattice[rz][cxEnd];
          const pBR = vLattice[rzEnd][cxEnd];
          const pBL = vLattice[rzEnd][cx];

          const h = isRim
            ? 0.14 + mixHash(seed + 2) * 0.045
            : 0.08 + mixHash(seed + 2) * 0.03;
          const baseY = isRim ? 0.04 : 0.12;

          const stoneGeo = createCrazyPavingStone([pTL, pBL, pBR, pTR], h, seed);
          stoneGeo.translate(0, baseY, 0);
          push(pickStone(seed + 8.3), stoneGeo);
        }
      }

      // Nền đất nện tầng 2 tràn ra khít đến tận chân hàng rào tre (±2.22)
      const moundTop = createOrganicEarthMound(4.48, 4.48, 0.16, 4.7);
      moundTop.translate(0, 0.21, 0);
      push('earth', moundTop);

      // Bậc tam cấp trước ghép từ các phiến đá đa giác méo khít nhau
      for (let st = 0; st < 3; st++) {
        const yStep = 0.06 + st * 0.11;
        const zBack = 2.54 - st * 0.22;
        const zFront = zBack + 0.22;
        const xs = [-0.54, -0.18 + (mixHash(st * 11) - 0.5) * 0.08, 0.18 + (mixHash(st * 23) - 0.5) * 0.08, 0.54];
        for (let subIdx = 0; subIdx < 3; subIdx++) {
          const sSeed = st * 41 + subIdx * 17 + 3;
          const xL = xs[subIdx];
          const xR = xs[subIdx + 1];
          const j1 = (mixHash(sSeed + 1) - 0.5) * 0.05;
          const j2 = (mixHash(sSeed + 2) - 0.5) * 0.05;
          const stepGeo = createCrazyPavingStone(
            [
              [xL, zBack + j1],
              [xL, zFront + j2],
              [xR, zFront - j1],
              [xR, zBack - j2],
            ],
            0.075,
            sSeed
          );
          stepGeo.translate(0, yStep, 0);
          push(pickStone(sSeed + 5.3), stepGeo);
        }
      }
      // Lối lát đá nhỏ dẫn vào chân cầu thang
      for (const [idx, [px, pz, pw, pd, rot]] of ([
        [-0.2, 2.1, 0.34, 0.24, 0.08],
        [0.18, 2.08, 0.32, 0.22, -0.07],
        [-0.02, 1.84, 0.38, 0.22, 0.05],
        [-0.18, 1.6, 0.32, 0.2, -0.09],
        [0.16, 1.58, 0.3, 0.2, 0.08],
        [0.0, 1.38, 0.36, 0.19, -0.04],
      ] as const).entries()) {
        const slab = createNaturalFlagstone(pw, 0.045, pd, idx * 6.3 + 2.1);
        slab.rotateY(rot);
        slab.translate(px, 0.36, pz);
        push(pickStone(idx * 19.7 + 4.2), slab);
      }

      // === 2. HÀNG RÀO TRE (KHÔNG BỊ DOUBLE Ở 4 GÓC) + 2 CỘT ĐÈN LỐI VÀO CHI TIẾT ===
      const addBambooRow = (
        x1: number,
        z1: number,
        x2: number,
        z2: number,
        count: number,
        railPad = 0.06
      ) => {
        for (let i = 0; i < count; i++) {
          const t = count === 1 ? 0.5 : i / (count - 1);
          const bx = x1 + (x2 - x1) * t;
          const bz = z1 + (z2 - z1) * t;
          const rnd = hash01(i * 19.7 + x1 * 3.1 + z1 * 5.7);
          const h = 0.66 + (rnd - 0.5) * 0.065;
          addBambooPole(0.033, h, 3, bx, 0.14, bz, true);
        }
        const len = Math.hypot(x2 - x1, z2 - z1);
        const mx = (x1 + x2) / 2;
        const mz = (z1 + z2) / 2;
        const isHoriz = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
        for (const ry of [0.38, 0.62]) {
          push('bambooDry', cyl(0.024, 0.024, len + railPad, 6, 0, 0, 0)
            .rotateZ(isHoriz ? Math.PI / 2 : 0)
            .rotateX(isHoriz ? 0 : Math.PI / 2)
            .translate(mx, ry, mz));
        }
      };
      // Mặt trước & mặt sau giữ 4 góc; 2 cạnh bên thụt vào (-2.08..+2.08) để không trùng cột góc
      addBambooRow(-2.22, 2.22, -0.6, 2.22, 16, 0.06);
      addBambooRow(0.6, 2.22, 2.22, 2.22, 16, 0.06);
      addBambooRow(-2.22, -2.22, 2.22, -2.22, 36, 0.06);
      addBambooRow(-2.22, -2.09, -2.22, 2.09, 31, 0.28);
      addBambooRow(2.22, -2.09, 2.22, 2.09, 31, 0.28);

      // 2 Cột đèn lồng lối vào chi tiết thay thế cột đuốc cũ
      for (const tx of [-0.54, 0.54]) {
        addVietnameseLantern(tx, 1.06, 2.24, 1.02, 'pole', 0.09, tx < 0 ? -0.18 : 0.18);
      }

      // === 3. NHÀ TRỆT GỖ MÁI TRANH (NỀN ĐÁ THẤP + SÀN GỖ TRỆT + HIÊN CỘT GỖ, KHÔNG CÒN CỘT SÀN CAO) ===
      // Bệ móng đá thấp kê nền nhà trệt trực tiếp trên gò đất (chống ẩm & nối mượt lên cấp 2)
      push('stoneDark', rbox(3.64, 0.14, 2.66, 0.02, 0, 0.38, -0.44));
      push('woodDark', rbox(3.52, 0.06, 2.58, 0.015, 0, 0.45, -0.44));

      // Sàn hiên & nền nhà ghép từng thanh ván gỗ dài ngắn & màu sắc ngẫu nhiên (hạ xuống y = 0.49)
      const woodTones: MaterialKey[] = ['wood', 'woodLight', 'woodWarm', 'woodDark'];
      const pickWood = (seed: number): MaterialKey =>
        woodTones[Math.floor(hash01(seed) * woodTones.length) % woodTones.length];

      for (let p = 0; p < 12; p++) {
        const pz = -1.72 + p * 0.23;
        const split = hash01(p * 7.3 + 1.1) > 0.4;
        if (split) {
          const splitX = -0.7 + hash01(p * 3.9) * 1.4;
          const wL = splitX + 1.81;
          const wR = 1.81 - splitX;
          push(pickWood(p * 11 + 1), rbox(wL - 0.02, 0.065, 0.21, 0.01, -1.81 + wL / 2, 0.49, pz));
          push(pickWood(p * 17 + 3), rbox(wR - 0.02, 0.065, 0.21, 0.01, 1.81 - wR / 2, 0.49, pz));
        } else {
          push(pickWood(p * 13 + 5), rbox(3.62, 0.065, 0.21, 0.01, 0, 0.49, pz));
        }
      }

      // 4 cột hiên gỗ đứng trên đá chân tảng đỡ mái hiên trước + xà ngang hiên
      for (const cx of [-1.54, -0.52, 0.52, 1.54]) {
        const plinth = createStonePlinthLathe();
        plinth.scale(0.74, 0.52, 0.74);
        plinth.translate(cx, 0.50, 0.74);
        push('stoneDark', plinth);
        push('woodDark', cyl(0.056, 0.064, 0.94, 8, cx, 1.00, 0.74));
      }
      push('woodDark', rbox(3.28, 0.085, 0.09, 0.015, 0, 1.46, 0.74));

      // Lan can gỗ thấp 2 bên hiên + 2 bậc thềm gỗ-đá gọn bước thẳng từ lối lát đá lên hiên trệt
      push('woodDark', rbox(1.06, 0.055, 0.065, 0.012, -1.16, 0.80, 0.86));
      push('woodDark', rbox(1.06, 0.055, 0.065, 0.012, 1.16, 0.80, 0.86));
      for (const rx of [-1.62, -1.30, -0.98, -0.66, 0.66, 0.98, 1.30, 1.62]) {
        push('woodWarm', cyl(0.026, 0.026, 0.28, 6, rx, 0.66, 0.86));
      }
      push('woodWarm', rbox(0.96, 0.075, 0.22, 0.014, 0, 0.44, 0.98));
      push('stoneWarm', rbox(1.06, 0.075, 0.22, 0.014, 0, 0.37, 1.18));

      // Tường gỗ ghép từng miếng ván dài ngắn khác nhau, màu sắc phân bổ ngẫu nhiên (trệt: y = 0.52..1.48)
      const addRandomPlankColumn = (
        px: number,
        pz: number,
        totalH: number,
        baseY: number,
        w: number,
        d: number,
        seed: number
      ) => {
        const r = hash01(seed);
        if (r < 0.35) {
          push(pickWood(seed + 1.7), box(w, totalH, d, px, baseY, pz));
        } else if (r < 0.72) {
          const ratio = 0.35 + hash01(seed + 2.9) * 0.3;
          const h1 = totalH * ratio;
          const h2 = totalH - h1;
          push(pickWood(seed + 3.1), box(w, h1 - 0.012, d, px, baseY - totalH / 2 + h1 / 2, pz));
          push(pickWood(seed + 5.7), box(w, h2 - 0.012, d, px, baseY + totalH / 2 - h2 / 2, pz));
        } else {
          const h1 = totalH * (0.25 + hash01(seed + 4.1) * 0.15);
          const h2 = totalH * (0.25 + hash01(seed + 6.3) * 0.15);
          const h3 = totalH - h1 - h2;
          const yBot = baseY - totalH / 2;
          push(pickWood(seed + 7.1), box(w, h1 - 0.012, d, px, yBot + h1 / 2, pz));
          push(pickWood(seed + 8.3), box(w, h2 - 0.012, d, px, yBot + h1 + h2 / 2, pz));
          push(pickWood(seed + 9.7), box(w, h3 - 0.012, d, px, yBot + h1 + h2 + h3 / 2, pz));
        }
      };

      const frontPlankCount = 18;
      for (let i = 0; i < frontPlankCount; i++) {
        const px = -1.5 + i * (3.0 / (frontPlankCount - 1));
        const inDoor = Math.abs(px) < 0.36;
        const inWin = Math.abs(Math.abs(px) - 1.02) < 0.24;
        const pzOff = (hash01(i * 4.3) - 0.5) * 0.028;
        const pw = 0.145 + hash01(i * 9.1) * 0.025;
        if (inDoor) {
          addRandomPlankColumn(px, 0.28 + pzOff, 0.22, 1.38, pw, 0.08, i * 11 + 1);
        } else if (inWin) {
          addRandomPlankColumn(px, 0.28 + pzOff, 0.32, 0.68, pw, 0.08, i * 11 + 2);
          addRandomPlankColumn(px, 0.28 + pzOff, 0.22, 1.38, pw, 0.08, i * 11 + 3);
        } else {
          addRandomPlankColumn(px, 0.28 + pzOff, 0.96, 1.00, pw, 0.08, i * 11 + 4);
        }
        // Tường sau
        addRandomPlankColumn(px, -1.44 - pzOff, 0.96, 1.00, pw, 0.08, i * 13 + 9);
      }

      // Tường 2 bên hông ghép miếng gỗ dài ngắn & màu ngẫu nhiên
      const sidePlankCount = 10;
      for (let i = 0; i < sidePlankCount; i++) {
        const pz = -1.36 + i * (1.56 / (sidePlankCount - 1));
        const inSideWin = Math.abs(pz + 0.58) < 0.26;
        const pd = 0.145 + hash01(i * 6.7) * 0.025;
        for (const sx of [-1.56, 1.56]) {
          const pxOff = (hash01(i * 5.1 + sx) - 0.5) * 0.028;
          const seed = i * 19 + (sx > 0 ? 7 : 3);
          if (inSideWin) {
            addRandomPlankColumn(sx + pxOff, pz, 0.32, 0.68, 0.08, pd, seed + 1);
            addRandomPlankColumn(sx + pxOff, pz, 0.22, 1.38, 0.08, pd, seed + 2);
          } else {
            addRandomPlankColumn(sx + pxOff, pz, 0.96, 1.00, 0.08, pd, seed + 3);
          }
        }
      }

      // Cột góc & dầm khung nhà gỗ tối
      for (const px of [-1.54, -0.52, 0.52, 1.54]) {
        push('woodDark', rbox(0.11, 0.98, 0.1, 0.02, px, 1.00, 0.32));
      }
      // Cửa chính 2 cánh gỗ ghép (trái/phải khác vân nhẹ) + vòng đồng Torus
      push('woodWarm', rbox(0.37, 0.78, 0.08, 0.015, -0.2, 0.90, 0.32));
      push('woodDark', rbox(0.37, 0.78, 0.08, 0.015, 0.2, 0.90, 0.32));
      push('gold', torus(0.048, 0.014, 6, 12).translate(-0.1, 0.90, 0.38));
      push('gold', torus(0.048, 0.014, 6, 12).translate(0.1, 0.90, 0.38));

      // Cửa sổ khung tre có đốt tre + cánh liếp chống lên
      for (const wx of [-1.02, 1.02]) {
        push('bamboo', rbox(0.58, 0.46, 0.075, 0.015, wx, 1.04, 0.32));
        push('earthDark', box(0.46, 0.36, 0.08, wx, 1.04, 0.32));
        for (const bx of [-0.15, -0.05, 0.05, 0.15]) {
          addBambooPole(0.016, 0.36, 2, wx + bx, 0.86, 0.355);
        }
        const shutter = rbox(0.52, 0.045, 0.36, 0.01, 0, 0, 0);
        shutter.rotateX(-0.55);
        shutter.translate(wx, 1.24, 0.52);
        push('thatch', shutter);
      }
      for (const sx of [-1.58, 1.58]) {
        push('bamboo', rbox(0.075, 0.44, 0.66, 0.015, sx, 1.04, -0.58));
        push('earthDark', box(0.08, 0.34, 0.54, sx, 1.04, -0.58));
        for (const bz of [-0.18, -0.06, 0.06, 0.18]) {
          addBambooPole(0.016, 0.34, 2, sx + (sx > 0 ? 0.03 : -0.03), 0.87, -0.58 + bz);
        }
      }

      // === 4. MÁI TRANH NHIỀU LỚP PHỦ KÍN HIÊN TRỆT ===
      const roofSlope = 0.62;
      const thatchTones: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft'];
      const pickThatch = (seed: number): MaterialKey =>
        thatchTones[Math.floor(hash01(seed) * thatchTones.length) % thatchTones.length];

      for (const gx of [-1.52, 1.52]) {
        const gable = extrudeGableTriangle(1.9, 1.08, 0.08);
        gable.rotateY(Math.PI / 2);
        gable.translate(gx, 2.00, -0.58);
        push('woodWarm', gable);
      }

      // Cấp 1: Lợp từng tán tranh dày dặn (5 hàng x 15 tán mỗi mặt mái) + sống nóc bện rơm & sừng trâu gỗ
      for (let layer = 0; layer < 5; layer++) {
        const t = layer / 4;
        const yPos = 1.54 + t * 0.92;
        const zOff = 1.04 - t * 0.80;
        const cols = 15;
        const totalW = 3.76 - t * 0.12;
        const bundleW = totalW / cols + 0.04;

        for (let c = 0; c < cols; c++) {
          const seedF = layer * 101 + c * 17.3;
          const seedB = layer * 137 + c * 23.1;
          const bx = -totalW / 2 + (c + 0.5) * (totalW / cols) + (hash01(seedF) - 0.5) * 0.03;
          const staggerY = (hash01(seedF + 1) - 0.5) * 0.025;
          const tiltZ = (hash01(seedF + 2) - 0.5) * 0.07;
          const lenScale = 0.92 + hash01(seedF + 3) * 0.18;

          const bundleF = createThatchBundle(bundleW, 0.48 * lenScale, 0.07);
          bundleF.rotateZ(tiltZ);
          bundleF.rotateX(roofSlope);
          bundleF.translate(bx, yPos + staggerY, -0.58 + zOff);
          push(pickThatch(seedF + 5), bundleF);

          const bundleB = createThatchBundle(bundleW, 0.48 * lenScale, 0.07);
          bundleB.rotateY(Math.PI);
          bundleB.rotateZ(-tiltZ);
          bundleB.rotateX(-roofSlope);
          bundleB.translate(bx, yPos + staggerY, -0.58 - zOff);
          push(pickThatch(seedB + 7), bundleB);

          for (let f = 0; f < 3; f++) {
            const fiberOff = -0.09 + f * 0.09 + (hash01(seedF + f * 9) - 0.5) * 0.03;
            const fLen = 0.18 + hash01(seedF + f * 13) * 0.1;
            const fF = cyl(0.006, 0.012, fLen, 4, 0, 0, 0);
            fF.rotateX(roofSlope + Math.PI / 2 - 0.12);
            fF.rotateZ(fiberOff * 1.6);
            fF.translate(bx + fiberOff, yPos - 0.12, -0.58 + zOff + 0.21);
            push(pickThatch(seedF + f * 3), fF);

            const fB = cyl(0.006, 0.012, fLen, 4, 0, 0, 0);
            fB.rotateX(-roofSlope - Math.PI / 2 + 0.12);
            fB.rotateZ(-fiberOff * 1.6);
            fB.translate(bx + fiberOff, yPos - 0.12, -0.58 - zOff - 0.21);
            push(pickThatch(seedB + f * 3), fB);
          }
        }
      }

      const braidA = createBraidedRidgeTube(3.3, 0);
      braidA.translate(0, 2.58, -0.58);
      const braidB = createBraidedRidgeTube(3.3, Math.PI);
      braidB.translate(0, 2.58, -0.58);
      push('thatchDark', braidA);
      push('thatch', braidB);

      for (const hx of [-1.62, 1.62]) {
        const h1 = extrudeCurvedHorn();
        h1.rotateY(Math.PI / 2);
        h1.rotateX(0.55);
        h1.translate(hx, 2.78, -0.58);
        const h2 = extrudeCurvedHorn();
        h2.rotateY(-Math.PI / 2);
        h2.rotateX(-0.55);
        h2.translate(hx, 2.78, -0.58);
        push('woodDark', h1);
        push('woodDark', h2);
      }

      // === 5. TRỐNG TRẬN ĐỎ BO CONG (LatheGeometry + Torus đồng vàng) ===
      for (const gz of [1.14, 1.48]) {
        const l1 = rbox(0.07, 0.72, 0.07, 0.015, 0, 0, 0);
        l1.rotateZ(0.55);
        l1.translate(-1.3, 0.64, gz);
        const l2 = rbox(0.07, 0.72, 0.07, 0.015, 0, 0, 0);
        l2.rotateZ(-0.55);
        l2.translate(-1.3, 0.64, gz);
        push('woodDark', l1);
        push('woodDark', l2);
      }
      const barrel = createDrumBarrelLathe();
      barrel.rotateZ(Math.PI / 2);
      barrel.rotateY(-0.35);
      barrel.translate(-1.3, 0.94, 1.31);
      push(bannerMat, barrel);

      const drumSkin = cyl(0.275, 0.275, 0.64, 16, 0, 0, 0);
      drumSkin.rotateZ(Math.PI / 2);
      drumSkin.rotateY(-0.35);
      drumSkin.translate(-1.3, 0.94, 1.31);
      push('plaster', drumSkin);

      for (const rimOff of [-0.26, 0.26]) {
        const ring = torus(0.3, 0.022, 7, 16);
        ring.rotateY(Math.PI / 2 - 0.35);
        ring.translate(-1.3 + Math.cos(-0.35) * rimOff, 0.94, 1.31 - Math.sin(-0.35) * rimOff);
        push('gold', ring);
      }

      for (const dz of [1.66, 1.78]) {
        const stick = cyl(0.018, 0.018, 0.36, 6, 0, 0, 0);
        stick.rotateZ(Math.PI / 2);
        stick.translate(-1.05, 0.4, dz);
        push('wood', stick);
        push(bannerMat, sphere(0.04, -1.24, 0.41, dz));
      }

      // === 6. GIÁ BINH KHÍ CHI TIẾT: GIÁO LÁ LIỄU + ĐẠI ĐAO CÓ NGẠNH + KHÂU ĐỒNG + TUA ĐỎ ===
      push('woodDark', rbox(1.16, 0.06, 0.08, 0.015, 1.28, 0.88, 1.32));
      push('woodDark', rbox(1.16, 0.06, 0.08, 0.015, 1.28, 0.56, 1.32));
      for (const rx of [0.76, 1.8]) {
        const legF = rbox(0.06, 0.66, 0.06, 0.01, 0, 0, 0);
        legF.rotateX(-0.22);
        legF.translate(rx, 0.68, 1.4);
        const legB = rbox(0.06, 0.66, 0.06, 0.01, 0, 0, 0);
        legB.rotateX(0.22);
        legB.translate(rx, 0.68, 1.24);
        push('woodDark', legF);
        push('woodDark', legB);
      }
      for (const [wx, isHalberd] of [[0.9, false], [1.14, true], [1.38, true], [1.62, false]] as const) {
        // Cán gỗ thuôn + đốc kim loại + khâu đồng + tua đỏ + lưỡi thép sáng
        push('woodWarm', cyl(0.018, 0.025, 1.14, 7, wx, 0.94, 1.32));
        push('steel', cone(0.024, 0.08, 6, wx, 0.35, 1.32).rotateX(Math.PI));
        push('gold', cyl(0.028, 0.028, 0.05, 8, wx, 1.5, 1.32));
        push(bannerMat, cone(0.045, 0.14, 7, wx, 1.43, 1.32));
        if (isHalberd) {
          const blade = extrudeDetailedHalberd();
          blade.rotateY(Math.PI / 2);
          blade.translate(wx, 1.66, 1.34);
          push('steel', blade);
        } else {
          const spearHead = extrudeSpearHead();
          spearHead.translate(wx, 1.65, 1.32);
          push('steel', spearHead);
        }
      }
      const rattanShield = cyl(0.26, 0.26, 0.05, 16, 0, 0, 0);
      rattanShield.rotateX(Math.PI / 2 - 0.25);
      rattanShield.translate(1.48, 0.62, 1.52);
      push('bambooDry', rattanShield);
      push('woodDark', sphere(0.055, 1.48, 0.62, 1.55));

      // === 7. CỘT CỜ KHỞI NGHĨA ("LÊ") CÓ ĐỐT TRE RÕ RỆT ===
      push('stoneDark', rbox(0.46, 0.16, 0.46, 0.03, -1.85, 0.46, 1.65));
      push('stone', rbox(0.32, 0.18, 0.32, 0.03, -1.85, 0.62, 1.65));
      addBambooPole(0.062, 2.40, 5, -1.85, 0.68, 1.65);
      push('gold', sphere(0.092, -1.85, 3.11, 1.65));
      const crossbar = cyl(0.028, 0.032, 1.28, 6, 0, 0, 0);
      crossbar.rotateZ(Math.PI / 2);
      crossbar.translate(-1.25, 2.94, 1.65);
      push('bambooDry', crossbar);

      } else if (tier === 2) {
        // =========================================================================
        // CẤP 2 (KIẾN TRÚC ĐỘC LẬP): ĐÌNH NGHỊ SỰ BA GIAN HAI CHÁI — MÁI ĐAO CONG 4 MẶT
        // Bỏ hẳn nhà sàn & hàng rào tre; chuyển sang đình gỗ trệt ngang rộng trên bệ đá 2 bậc + sân lát đá thoáng đãng
        // =========================================================================
        const yardStones: MaterialKey[] = ['stone', 'stoneWarm', 'stonePale', 'stoneMoss'];

        // 1. Nền đất gọn + sân lát đá phiến chữ nhật thoáng trước đình
        const baseMound = createOrganicEarthMound(4.68, 4.68, 0.055, 22.4);
        baseMound.translate(0, 0.025, 0);
        push('earth', baseMound);

        // Sân lát đá phẳng phía trước (x: -2.08..2.08, z: 0.62..2.18)
        for (let rz = 0; rz < 4; rz++) {
          const pz = 0.80 + rz * 0.42;
          for (let cx = 0; cx < 9; cx++) {
            const px = -1.84 + cx * 0.46;
            const isCenterPath = cx >= 3 && cx <= 5;
            const mat: MaterialKey = isCenterPath
              ? (rz + cx) % 2 === 0 ? 'stonePale' : 'stoneWarm'
              : yardStones[(rz * 5 + cx * 3) % yardStones.length];
            const slab = rbox(0.43, 0.06, 0.39, 0.01, px, 0.095, pz);
            push(mat, slab);
          }
        }
        // Bó vỉa đá thấp 2 mép sân + 4 cột đá mốc góc tạo ranh giới gọn gàng không bí bách
        for (const sx of [-1, 1] as const) {
          push('stoneDark', rbox(0.14, 0.10, 4.24, 0.015, sx * 2.16, 0.11, -0.02));
          push('stonePale', rbox(0.22, 0.28, 0.22, 0.02, sx * 2.14, 0.20, 2.10));
          push('stoneDark', rbox(0.22, 0.28, 0.22, 0.02, sx * 2.14, 0.20, -2.08));
        }
        push('stoneDark', rbox(4.42, 0.10, 0.14, 0.015, 0, 0.11, -2.10));

        // 2. Bệ móng đá xanh 2 bậc nâng toàn khối Đình Nghị Sự
        push('stoneDark', rbox(4.24, 0.14, 2.28, 0.02, 0, 0.12, -0.58));
        push('stone', rbox(4.02, 0.13, 2.04, 0.02, 0, 0.245, -0.58));
        push('stonePale', rbox(4.06, 0.035, 2.08, 0.01, 0, 0.31, -0.58));

        // Tam cấp đá rộng chính giữa dẫn lên hiên đình + 2 tay vịn đá thấp
        for (let st = 0; st < 3; st++) {
          const sy = 0.255 - st * 0.075;
          const sz = 0.56 + st * 0.22;
          push(st === 0 ? 'stonePale' : 'stoneWarm', rbox(1.38, 0.08, 0.24, 0.014, 0, sy, sz));
        }
        for (const cx of [-0.74, 0.74]) {
          push('stoneDark', rbox(0.13, 0.26, 0.68, 0.015, cx, 0.21, 0.74));
          push('stonePale', rbox(0.16, 0.05, 0.70, 0.012, cx, 0.35, 0.74));
        }

        // 3. Hàng 6 cột gỗ lim mặt hiên + cột hồi & thân Đình 3 gian 2 chái (hiên sâu 0.48)
        const frontColXs = [-1.78, -1.06, -0.44, 0.44, 1.06, 1.78];
        for (const cx of frontColXs) {
          const plinth = createStonePlinthLathe();
          plinth.scale(0.82, 0.65, 0.82);
          plinth.translate(cx, 0.325, 0.30);
          push('stoneDark', plinth);
          push('woodDark', cyl(0.068, 0.08, 1.20, 8, cx, 0.96, 0.30));
          // Đầu kẻ hiên gỗ đỡ tàu mái
          push('woodWarm', rbox(0.075, 0.09, 0.36, 0.012, cx, 1.48, 0.16));
        }
        // Cột sau & cột 2 hồi
        for (const cx of [-1.78, -0.62, 0.62, 1.78]) {
          push('woodDark', cyl(0.068, 0.078, 1.22, 8, cx, 0.94, -1.46));
        }
        for (const sx of [-1.78, 1.78]) {
          push('woodDark', cyl(0.068, 0.078, 1.22, 8, sx, 0.94, -0.58));
        }
        // Hệ xà ngang & câu đầu đỡ mái quanh 4 mặt
        push('woodDark', rbox(3.72, 0.11, 0.12, 0.015, 0, 1.50, 0.30));
        push('woodDark', rbox(3.72, 0.11, 0.12, 0.015, 0, 1.50, -1.46));
        push('woodDark', rbox(0.12, 0.11, 1.88, 0.015, -1.78, 1.50, -0.58));
        push('woodDark', rbox(0.12, 0.11, 1.88, 0.015, 1.78, 1.50, -0.58));

        // Thân tường Đình thụt lùi tạo hiên sâu (z: -1.44..-0.16): vôi kem phối khung gỗ lim
        push('plaster', rbox(3.48, 1.18, 1.26, 0.015, 0, 0.92, -0.80));
        // Chân tường gạch/đá tối chống ẩm
        push('stoneDark', rbox(3.52, 0.24, 1.30, 0.012, 0, 0.44, -0.80));
        // Nẹp khung gỗ mặt trước chia rõ 3 gian
        for (const px of [-1.68, -0.52, 0.52, 1.68]) {
          push('woodDark', rbox(0.095, 1.20, 0.08, 0.012, px, 0.92, -0.16));
        }
        push('woodDark', rbox(3.52, 0.09, 0.08, 0.012, 0, 1.46, -0.16));

        // Gian giữa: Cửa bức bàn 4 cánh sơn son khung gỗ lim + vòng đồng vàng
        for (const dx of [-0.34, -0.12, 0.12, 0.34]) {
          push('woodDark', rbox(0.20, 0.96, 0.075, 0.01, dx, 0.84, -0.15));
          push(bannerMat, box(0.14, 0.78, 0.085, dx, 0.86, -0.148));
        }
        push('gold', torus(0.036, 0.011, 6, 10).translate(-0.08, 0.84, -0.10));
        push('gold', torus(0.036, 0.011, 6, 10).translate(0.08, 0.84, -0.10));

        // Hoành phi sơn son thếp vàng treo trang trọng giữa hiên trước
        push('gold', rbox(0.88, 0.24, 0.055, 0.01, 0, 1.38, 0.31));
        push(bannerMat, box(0.78, 0.16, 0.065, 0, 1.38, 0.312));

        // 2 gian bên: Cửa sổ song con tiện gỗ ấm
        for (const wx of [-1.10, 1.10]) {
          push('woodDark', rbox(0.76, 0.52, 0.075, 0.012, wx, 0.98, -0.15));
          push('earthDark', box(0.66, 0.42, 0.08, wx, 0.98, -0.15));
          for (const sx of [-0.22, -0.07, 0.07, 0.22]) {
            push('woodWarm', cyl(0.015, 0.015, 0.42, 6, wx + sx, 0.98, -0.12));
          }
        }
        // Cửa sổ hông 2 bên
        for (const sx of [-1.74, 1.74]) {
          push('woodDark', rbox(0.075, 0.48, 0.64, 0.012, sx, 0.98, -0.80));
          push('earthDark', box(0.08, 0.38, 0.54, sx, 0.98, -0.80));
        }

        // 4. Mái Đình 4 Mặt Đao Cong rộng và thấp (đậm dáng đình làng Đại Việt)
        addVietnameseHippedRoof(4.44, 2.74, 2.08, 1.12, 0, 1.54, -0.58, {
          ribSpacing: 0.21,
          upturnedCorners: true,
          goldFinials: false,
        });

        // 5. Tiểu cảnh sân trước tinh gọn, cân đối & không chồng lấn
        addWarDrumProp(-1.32, 0.12, 1.48, 0.96, -0.58);
        addCompactWeaponRack(1.36, 0.12, 1.46, 0.24);
        const flag2 = getMainHallFlagAnchor(2);
        addCommandFlagpole(flag2.poleX, 0.10, flag2.poleZ, flag2.crossbarY, 'stoneDark');

        // Đèn lồng treo hiên chính & 2 cột đèn đầu sân
        for (const lx of [-0.62, 0.62]) {
          addVietnameseLantern(lx, 1.30, 0.36, 0.92, 'hanging');
        }
        for (const lx of [-1.05, 1.05]) {
          addVietnameseLantern(lx, 0.92, 2.08, 0.95, 'pole', 0.10, lx < 0 ? -0.16 : 0.16);
        }

      } else if (tier === 3) {
        // =========================================================================
        // CẤP 3 (KIẾN TRÚC ĐỘC LẬP): PHỦ ĐƯỜNG CHỮ MÔN (⊔) ÔM SÂN DUYỆT BINH
        // Quần thể gồm Chính Đường mái cổ diêm 2 tầng mái + 2 cánh hành lang Tả/Hữu Vu + Nghi Môn Trụ Biểu
        // =========================================================================
        // 1. Nền Phủ Đường lát đá vuông vức + trục thần đạo sáng màu chính giữa
        push('stoneDark', rbox(4.64, 0.14, 4.64, 0.02, 0, 0.07, 0));
        push('stone', rbox(4.42, 0.04, 4.42, 0.01, 0, 0.145, 0));
        // Trục lát đá sáng dẫn từ Nghi Môn thẳng tới bậc tam cấp Chính Đường
        for (let i = 0; i < 6; i++) {
          push(i % 2 === 0 ? 'stonePale' : 'stoneWarm', rbox(1.16, 0.03, 0.36, 0.008, 0, 0.165, 2.06 - i * 0.40));
        }
        // Bậc thềm cửa Nghi Môn
        push('stoneWarm', rbox(1.66, 0.09, 0.24, 0.012, 0, 0.06, 2.38));

        // 2. CHÍNH ĐƯỜNG (PHÍA SAU: z ∈ [-2.08, -0.46]) — BỆ ĐÁ CAO + MÁI CỔ DIÊM 2 TẦNG
        push('stoneDark', rbox(3.64, 0.30, 1.72, 0.02, 0, 0.30, -1.26));
        push('stonePale', rbox(3.70, 0.045, 1.78, 0.01, 0, 0.455, -1.26));

        // Tam cấp đá dẫn từ sân duyệt binh lên Chính Đường
        for (let st = 0; st < 3; st++) {
          push(st === 0 ? 'stonePale' : 'stoneWarm', rbox(1.16, 0.10, 0.18, 0.012, 0, 0.39 - st * 0.10, -0.34 + st * 0.16));
        }
        for (const cx of [-0.65, 0.65]) {
          push('stoneDark', rbox(0.13, 0.30, 0.52, 0.015, cx, 0.31, -0.20));
          push('stonePale', rbox(0.16, 0.05, 0.54, 0.01, cx, 0.46, -0.20));
        }

        // Thân tầng trệt Chính Đường (tường vôi kem + hệ cột gỗ lim + hiên trước)
        push('plaster', rbox(3.16, 1.06, 1.18, 0.015, 0, 1.00, -1.32));
        push('stoneDark', rbox(3.20, 0.20, 1.22, 0.01, 0, 0.56, -1.32));
        for (const cx of [-1.58, -0.78, 0.78, 1.58]) {
          push('woodDark', cyl(0.062, 0.072, 1.08, 8, cx, 1.00, -0.52));
          push('woodDark', cyl(0.062, 0.072, 1.08, 8, cx, 1.00, -1.92));
        }
        push('woodDark', rbox(3.32, 0.095, 0.11, 0.012, 0, 1.50, -0.52));

        // Cửa sơn son thếp vàng Chính Đường + cửa sổ hông
        push('woodDark', rbox(1.06, 0.88, 0.08, 0.012, 0, 0.92, -0.72));
        for (const dx of [-0.25, 0.25]) {
          push(bannerMat, box(0.42, 0.76, 0.09, dx, 0.92, -0.715));
        }
        push('gold', torus(0.036, 0.011, 6, 10).translate(-0.08, 0.90, -0.66));
        push('gold', torus(0.036, 0.011, 6, 10).translate(0.08, 0.90, -0.66));
        for (const wx of [-1.14, 1.14]) {
          push('woodDark', rbox(0.54, 0.44, 0.075, 0.01, wx, 1.02, -0.72));
          push('earthDark', box(0.44, 0.34, 0.08, wx, 1.02, -0.72));
          // Cửa sổ hậu đối xứng mặt sau Chính Đường
          push('woodDark', rbox(0.58, 0.44, 0.075, 0.01, wx, 1.02, -1.91));
          push('earthDark', box(0.48, 0.34, 0.08, wx, 1.02, -1.91));
          for (const bx of [-0.14, 0, 0.14]) {
            push('woodWarm', cyl(0.014, 0.014, 0.34, 5, wx + bx, 1.02, -1.94));
          }
        }
        // Trụ gỗ chia gian mặt sau Chính Đường
        for (const bx of [-0.54, 0.54]) {
          push('woodDark', rbox(0.09, 1.06, 0.08, 0.01, bx, 1.00, -1.92));
        }

        // Tầng mái dưới (Mái Hiên Cổ Diêm chạy quanh 4 mặt)
        addVietnameseHippedRoof(3.84, 1.92, 2.74, 0.36, 0, 1.50, -1.26, {
          ribSpacing: 0.21,
          upturnedCorners: true,
          eaveSkirtOnly: { topW: 2.76, topD: 1.00 },
        });
        // Cổ diêm gỗ tối kín khối giữa 2 tầng mái (hoàn toàn không hở sáng)
        push('woodDark', rbox(2.74, 0.34, 0.98, 0.012, 0, 1.99, -1.26));
        for (const vx of [-0.95, -0.48, 0, 0.48, 0.95]) {
          push('woodWarm', box(0.28, 0.16, 1.01, vx, 1.99, -1.26));
        }
        // Hoành phi trung tâm trên cổ diêm
        push('gold', rbox(0.76, 0.22, 0.06, 0.01, 0, 1.99, -0.75));
        push(bannerMat, box(0.68, 0.14, 0.07, 0, 1.99, -0.746));

        // Tầng mái trên Chính Đường (4 mái đao cong + chóp vàng)
        addVietnameseHippedRoof(3.32, 1.54, 1.66, 0.90, 0, 2.14, -1.26, {
          ribSpacing: 0.21,
          upturnedCorners: true,
          goldFinials: true,
        });

        // 3. HAI DÃY HÀNH LANG TẢ VU & HỮU VU ĐỐI XỨNG (z ∈ [-0.18, 1.54], x = ±1.76)
        for (const sgn of [-1, 1] as const) {
          const wx = sgn * 1.76;
          const wz = 0.69;
          // Nền đá cánh nhà
          push('stoneDark', rbox(0.96, 0.16, 1.78, 0.015, wx, 0.22, wz));
          push('stonePale', rbox(1.00, 0.035, 1.82, 0.01, wx, 0.305, wz));
          // Tường hậu quay ra ngoài + khung cột gỗ, cửa sổ song con tiện + tường đầu hồi khép kín
          push('plaster', rbox(0.14, 0.94, 1.66, 0.012, sgn * 2.12, 0.78, wz));
          push('stoneDark', rbox(0.16, 0.20, 1.68, 0.01, sgn * 2.12, 0.41, wz));
          for (const pz of [wz - 0.78, wz - 0.28, wz + 0.28, wz + 0.78]) {
            push('woodDark', rbox(0.17, 0.94, 0.075, 0.01, sgn * 2.12, 0.78, pz));
          }
          push('woodDark', rbox(0.17, 0.075, 1.68, 0.01, sgn * 2.12, 1.22, wz));
          // Cửa sổ song gỗ trên vách ngoài hành lang
          push('woodDark', rbox(0.18, 0.40, 0.56, 0.01, sgn * 2.13, 0.86, wz));
          push('earthDark', box(0.19, 0.30, 0.46, sgn * 2.13, 0.86, wz));
          for (const oz of [-0.14, 0, 0.14]) {
            push('woodWarm', cyl(0.013, 0.013, 0.30, 5, sgn * 2.21, 0.86, wz + oz));
          }
          for (const ez of [wz - 0.80, wz + 0.80]) {
            push('plaster', rbox(0.76, 0.94, 0.12, 0.012, wx + sgn * 0.02, 0.78, ez));
            push('woodDark', rbox(0.78, 0.07, 0.14, 0.01, wx + sgn * 0.02, 1.22, ez));
            const wg = extrudeGableTriangle(0.84, 0.42, 0.07);
            wg.translate(wx, 1.47, ez);
            push('plaster', wg);
          }
          // Hành lang cột gỗ mở hướng vào sân duyệt binh
          for (const pz of [wz - 0.78, wz - 0.26, wz + 0.26, wz + 0.78]) {
            push('woodDark', cyl(0.044, 0.052, 0.96, 7, sgn * 1.38, 0.79, pz));
          }
          push('woodDark', rbox(0.09, 0.09, 1.72, 0.01, sgn * 1.38, 1.24, wz));

          // Mái ngói 3D dốc vào sân (xoay dọc theo trục Z)
          addVietnameseTiledRoof(1.82, 0.56, 0.56, 0.44, wx, 1.26, wz, {
            courses: 3,
            ribSpacing: 0.20,
            rotY: Math.PI / 2,
            upturnedCorners: true,
          });
          // Đèn lồng treo hành lang hướng vào sân giữa
          addVietnameseLantern(sgn * 1.30, 1.08, wz, 0.82, 'hanging');
        }
        // Đặt Trống Trận & Giá Binh Khí gọn gàng dưới mái hiên Tả Vu / Hữu Vu (giữ sân giữa tuyệt đối thoáng)
        addWarDrumProp(-1.72, 0.32, 0.68, 0.78, Math.PI / 2);
        addCompactWeaponRack(1.74, 0.32, 0.68, -Math.PI / 2);

        // 4. NGHI MÔN TRỤ BIỂU + TƯỜNG THẤP LỢP NGÓI + HỎA ĐÀI SÂN
        for (const sgn of [-1, 1] as const) {
          // Cột đồng trụ đá Trụ Biểu uy nghiêm 2 bên lối vào
          const px = sgn * 0.88;
          push('stoneDark', rbox(0.32, 0.22, 0.32, 0.02, px, 0.25, 2.12));
          push('stonePale', rbox(0.22, 1.02, 0.22, 0.015, px, 0.86, 2.12));
          push('stoneDark', rbox(0.28, 0.10, 0.28, 0.015, px, 1.40, 2.12));
          push('gold', sphere(0.075, px, 1.52, 2.12));
          // Tường lửng lợp ngói nối ra 2 góc trước
          push('stoneDark', rbox(1.18, 0.42, 0.16, 0.012, sgn * 1.58, 0.35, 2.12));
          push(tileRoofMat, rbox(1.24, 0.09, 0.26, 0.012, sgn * 1.58, 0.60, 2.12));
          push('stonePale', rbox(0.24, 0.56, 0.24, 0.015, sgn * 2.18, 0.42, 2.12));
          // Cặp hỏa đài đồng rèn trước lối vào sân
          addFireBrazier(sgn * 0.88, 0.14, 1.62, 0.96);
        }
        // 2 đèn lồng treo hiên Chính Đường
        for (const lx of [-0.62, 0.62]) {
          addVietnameseLantern(lx, 1.32, -0.46, 0.88, 'hanging');
        }
        // Cột Đại Kỳ đứng hiên ngang góc trước trái
        const flag3 = getMainHallFlagAnchor(3);
        addCommandFlagpole(flag3.poleX, 0.14, flag3.poleZ, flag3.crossbarY, 'stoneDark');

      } else {
        // =========================================================================
        // CẤP 4 (KIẾN TRÚC ĐỘC LẬP): ĐIỆN LAM KINH — TRÙNG THIỀM ĐIỆP ỐC & SONG LẦU
        // Bố cục Hoàng Thành Lê Sơ: Đài đá 2 tầng lan can trắng + Thềm Rồng chính diện
        // + Tiền Đường & Chính Điện song mái 4 mặt đao cong Lưỡng Long Chầu Nguyệt + Lầu Trống & Lầu Lệnh 2 góc trước
        // =========================================================================

        // 1. ĐÀI ĐÁ HOÀNG THÀNH 2 TẦNG CÓ LAN CAN ĐÁ TRẮNG & THỀM RỒNG CHÍNH DIỆN
        // Đài hạ (4.64 × 4.64, cao 0.28)
        push('stoneDark', rbox(4.64, 0.24, 4.64, 0.02, 0, 0.12, 0));
        push('stonePale', rbox(4.70, 0.05, 4.70, 0.012, 0, 0.265, 0));

        // Lan can đá chạm bao quanh Đài hạ (mở rộng chính diện cho Thềm Rồng x ∈ [-0.74, 0.74])
        const addStoneBalustrade = (x1: number, z1: number, x2: number, z2: number, posts: number, baseY: number) => {
          const len = Math.hypot(x2 - x1, z2 - z1);
          const mx = (x1 + x2) * 0.5;
          const mz = (z1 + z2) * 0.5;
          const isHoriz = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
          push('stonePale', box(isHoriz ? len : 0.08, 0.055, isHoriz ? 0.08 : len, mx, baseY + 0.22, mz));
          push('stone', box(isHoriz ? len : 0.07, 0.10, isHoriz ? 0.07 : len, mx, baseY + 0.10, mz));
          for (let i = 0; i < posts; i++) {
            const t = posts === 1 ? 0.5 : i / (posts - 1);
            const px = x1 + (x2 - x1) * t;
            const pz = z1 + (z2 - z1) * t;
            push('stonePale', rbox(0.11, 0.28, 0.11, 0.012, px, baseY + 0.14, pz));
            push('stoneWarm', sphere(0.042, px, baseY + 0.30, pz));
          }
        };
        addStoneBalustrade(-2.24, 2.24, -0.74, 2.24, 4, 0.28);
        addStoneBalustrade(0.74, 2.24, 2.24, 2.24, 4, 0.28);
        addStoneBalustrade(-2.24, -2.24, 2.24, -2.24, 9, 0.28);
        addStoneBalustrade(-2.24, -2.24, -2.24, 2.24, 9, 0.28);
        addStoneBalustrade(2.24, -2.24, 2.24, 2.24, 9, 0.28);

        // Đài thượng nâng khối Điện Chính (z ∈ [-2.03, 0.55], y: 0.28 → 0.58)
        push('stoneDark', rbox(4.10, 0.25, 2.56, 0.02, 0, 0.405, -0.74));
        push('stoneWarm', rbox(4.14, 0.045, 2.60, 0.01, 0, 0.44, -0.74));
        push('stonePale', rbox(4.18, 0.05, 2.64, 0.012, 0, 0.56, -0.74));

        // Thềm Rồng 2 đợt (đợt dưới nối mặt đất lên Đài hạ; đợt trên nối Đài hạ lên Đài thượng)
        const addDragonStairs = (zTop: number, zBot: number, yTop: number, yBot: number, width: number, steps: number) => {
          const run = zBot - zTop;
          const rise = yTop - yBot;
          const halfW = width * 0.5;
          for (let s = 0; s < steps; s++) {
            const t = (s + 0.5) / steps;
            const sy = yTop - t * rise;
            const sz = zTop + t * run;
            push('stonePale', rbox(width, rise / steps + 0.04, run / steps + 0.04, 0.01, 0, sy, sz));
          }
          // Thành bậc 2 bên + phiến đá Rồng nghiêng ở giữa chia đôi lối đi
          for (const sx of [-halfW - 0.07, halfW + 0.07]) {
            push('stoneDark', rbox(0.14, rise + 0.08, run + 0.06, 0.014, sx, yBot + rise * 0.5, zTop + run * 0.5));
            push('stonePale', rbox(0.16, 0.05, run + 0.08, 0.01, sx, yTop + 0.04, zTop + run * 0.5));
          }
          const slabLen = Math.hypot(run, rise);
          const pitch = Math.atan2(rise, run);
          const dragonSlab = rbox(0.36, 0.075, slabLen, 0.012, 0, 0, 0);
          dragonSlab.rotateX(pitch);
          dragonSlab.translate(0, (yTop + yBot) * 0.5 + 0.068, (zTop + zBot) * 0.5);
          push('stoneWarm', dragonSlab);
          const dragonSpine = box(0.12, 0.042, slabLen * 0.88, 0, 0, 0);
          dragonSpine.rotateX(pitch);
          dragonSpine.translate(0, (yTop + yBot) * 0.5 + 0.115, (zTop + zBot) * 0.5);
          push('gold', dragonSpine);
        };
        addDragonStairs(2.22, 2.52, 0.28, 0.0, 1.32, 3);
        addDragonStairs(0.54, 1.12, 0.58, 0.28, 1.24, 4);

        // Đường thần đạo lát đá vàng-trắng nối 2 đợt Thềm Rồng
        push('stonePale', rbox(1.24, 0.03, 1.12, 0.01, 0, 0.295, 1.66));

        // 2. ĐẠI ĐIỆN CHỒNG DIÊM 4 MẶT HÀNH LANG CỘT SON (KIỂU ĐIỆN KÍNH THIÊN / LAM KINH — THANH THOÁT, KHÔNG CHỒNG LẤN MÁI)
        const hallZ = -0.80;

        // Hàng cột son 4 mặt bao quanh tạo hành lang sâu thoáng (peristyle colonnade)
        const colXs = [-1.72, -1.06, -0.46, 0.46, 1.06, 1.72];
        for (const cx of colXs) {
          for (const cz of [0.14, -1.74]) {
            const pl = createStonePlinthLathe();
            pl.scale(0.80, 0.52, 0.80);
            pl.translate(cx, 0.585, cz);
            push('stonePale', pl);
            push(bannerMat, cyl(0.056, 0.066, 0.90, 8, cx, 1.06, cz));
            push('gold', torus(0.062, 0.013, 6, 10).rotateX(Math.PI / 2).translate(cx, 1.40, cz));
            // Đấu củng gỗ-vàng đỡ mái hiên trên mỗi đầu cột
            push('woodWarm', rbox(0.14, 0.075, 0.22, 0.01, cx, 1.45, cz));
          }
        }
        // Cột giữa 2 mặt hông hành lang
        for (const sx of [-1.72, 1.72]) {
          for (const cz of [-1.24, -0.36]) {
            const pl = createStonePlinthLathe();
            pl.scale(0.80, 0.52, 0.80);
            pl.translate(sx, 0.585, cz);
            push('stonePale', pl);
            push(bannerMat, cyl(0.056, 0.066, 0.90, 8, sx, 1.06, cz));
            push('gold', torus(0.062, 0.013, 6, 10).rotateX(Math.PI / 2).translate(sx, 1.40, cz));
            push('woodWarm', rbox(0.22, 0.075, 0.14, 0.01, sx, 1.45, cz));
          }
        }
        // Khung dầm hiên gỗ tối viền quanh 4 mặt hành lang
        push('woodDark', rbox(3.60, 0.095, 0.11, 0.012, 0, 1.47, 0.14));
        push('woodDark', rbox(3.60, 0.095, 0.11, 0.012, 0, 1.47, -1.74));
        push('woodDark', rbox(0.11, 0.095, 1.98, 0.012, -1.72, 1.47, hallZ));
        push('woodDark', rbox(0.11, 0.095, 1.98, 0.012, 1.72, 1.47, hallZ));

        // Lan can gỗ son thấp chạy giữa các cột hành lang (mở rộng gian giữa chính diện Thềm Rồng)
        for (const sgn of [-1, 1] as const) {
          push('woodDark', rbox(1.18, 0.055, 0.065, 0.01, sgn * 1.10, 0.84, 0.14));
          push(bannerMat, box(1.14, 0.12, 0.045, sgn * 1.10, 0.72, 0.14));
          push('woodDark', rbox(0.065, 0.055, 1.82, 0.01, sgn * 1.72, 0.84, hallZ));
          push(bannerMat, box(0.045, 0.12, 1.78, sgn * 1.72, 0.72, hallZ));
        }
        push('woodDark', rbox(3.40, 0.055, 0.065, 0.01, 0, 0.84, -1.74));
        push(bannerMat, box(3.36, 0.12, 0.045, 0, 0.72, -1.74));

        // Lõi nội điện thụt sâu vào trong hành lang (tạo chiều sâu bóng đổ tinh tế)
        push('plaster', rbox(2.84, 0.96, 1.24, 0.015, 0, 1.06, hallZ));
        push('stoneDark', rbox(2.88, 0.18, 1.28, 0.01, 0, 0.67, hallZ));
        // Cửa Ngự Triều 4 cánh sơn son khung gỗ tối + vòng đồng vàng
        push('woodDark', rbox(1.12, 0.84, 0.08, 0.012, 0, 1.01, -0.17));
        for (const dx of [-0.36, -0.12, 0.12, 0.36]) {
          push(bannerMat, box(0.20, 0.72, 0.09, dx, 1.01, -0.165));
        }
        push('gold', torus(0.036, 0.011, 6, 10).translate(-0.08, 1.00, -0.11));
        push('gold', torus(0.036, 0.011, 6, 10).translate(0.08, 1.00, -0.11));
        // Cửa sổ song gỗ tinh xảo mặt trước, 2 hông & 3 ô mặt hậu
        for (const wx of [-0.98, 0.98]) {
          push('woodDark', rbox(0.56, 0.44, 0.075, 0.01, wx, 1.10, -0.17));
          push('earthDark', box(0.46, 0.34, 0.08, wx, 1.10, -0.17));
          for (const ox of [-0.14, 0, 0.14]) {
            push('woodWarm', cyl(0.013, 0.013, 0.34, 5, wx + ox, 1.10, -0.135));
          }
        }
        for (const sx of [-1.42, 1.42]) {
          push('woodDark', rbox(0.075, 0.44, 0.66, 0.01, sx, 1.10, hallZ));
          push('earthDark', box(0.08, 0.34, 0.56, sx, 1.10, hallZ));
          for (const oz of [-0.16, 0, 0.16]) {
            push('woodWarm', cyl(0.013, 0.013, 0.34, 5, sx + (sx > 0 ? 0.036 : -0.036), 1.10, hallZ + oz));
          }
        }
        for (const wx of [-0.96, 0, 0.96]) {
          push('woodDark', rbox(0.58, 0.44, 0.075, 0.01, wx, 1.10, -1.42));
          push('earthDark', box(0.48, 0.34, 0.08, wx, 1.10, -1.42));
          for (const ox of [-0.14, 0, 0.14]) {
            push('woodWarm', cyl(0.013, 0.013, 0.34, 5, wx + ox, 1.10, -1.455));
          }
        }

        // Đôi Đỉnh Đồng Hoàng Thành trên thềm thượng hai bên lối lên Thềm Rồng
        for (const sx of [-1.08, 1.08]) {
          push('stonePale', rbox(0.28, 0.07, 0.28, 0.012, sx, 0.615, 0.36));
          push('iron', cyl(0.095, 0.072, 0.18, 10, sx, 0.74, 0.36));
          push('gold', torus(0.098, 0.015, 6, 12).rotateX(Math.PI / 2).translate(sx, 0.82, 0.36));
          push('gold', cyl(0.045, 0.08, 0.07, 8, sx, 0.86, 0.36));
          push('gold', sphere(0.028, sx, 0.91, 0.36));
        }

        // 3. HỆ MÁI CHỒNG DIÊM THU DẦN TỶ LỆ VÀNG (TẦNG HẠ -> CỔ DIÊM SON VÀNG -> TẦNG THƯỢNG LƯỠNG LONG CHẦU NGUYỆT)
        // Tầng mái hạ thanh thoát (4.14 × 2.44)
        addVietnameseHippedRoof(4.14, 2.44, 2.60, 0.42, 0, 1.50, hallZ, {
          ribSpacing: 0.20,
          upturnedCorners: true,
          goldFinials: true,
          eaveSkirtOnly: { topW: 2.62, topD: 1.14 },
        });

        // Tầng Cổ Diêm sơn son thếp vàng tinh xảo nối liền 2 tầng mái (tuyệt đối kín khít)
        push('woodDark', rbox(2.52, 0.46, 1.06, 0.012, 0, 2.11, hallZ));
        push('gold', rbox(2.58, 0.045, 1.12, 0.008, 0, 1.91, hallZ));
        push('gold', rbox(2.58, 0.045, 1.12, 0.008, 0, 2.31, hallZ));
        // Cột son nhỏ & ô hộc gỗ ấm quanh 4 mặt cổ diêm
        for (const cx of [-1.24, -0.62, 0.62, 1.24]) {
          for (const cz of [hallZ + 0.52, hallZ - 0.52]) {
            push(bannerMat, cyl(0.036, 0.04, 0.42, 7, cx, 2.11, cz));
          }
        }
        for (const vx of [-0.93, 0, 0.93]) {
          push('woodWarm', box(0.42, 0.22, 1.09, vx, 2.11, hallZ));
        }
        for (const vz of [hallZ - 0.24, hallZ + 0.24]) {
          push('woodWarm', box(2.55, 0.22, 0.32, 0, 2.11, vz));
        }
        // Hoành phi Đại Tự sơn son viền vàng nổi bật ngay trục Thềm Rồng
        push('gold', rbox(0.86, 0.25, 0.065, 0.01, 0, 2.11, hallZ + 0.56));
        push(bannerMat, box(0.76, 0.17, 0.075, 0, 2.11, hallZ + 0.565));

        // Tầng mái thượng vút cao thanh lịch (3.26 × 1.72, thu gọn tỷ lệ so với tầng hạ 4.14)
        addVietnameseHippedRoof(3.26, 1.72, 1.46, 0.84, 0, 2.32, hallZ, {
          ribSpacing: 0.20,
          upturnedCorners: true,
          goldFinials: true,
          dragonRidge: true,
        });

        // 4. SONG LẦU ĐỐI XỨNG HAI GÓC TRƯỚC: LẦU TRỐNG (TRÁI) & LẦU LỆNH (PHẢI)
        for (const sgn of [-1, 1] as const) {
          const lx = sgn * 1.74;
          const lz = 1.34;
          // Nền đá vuông của Lầu
          push('stoneDark', rbox(0.92, 0.09, 0.92, 0.015, lx, 0.325, lz));
          push('stonePale', rbox(0.96, 0.03, 0.96, 0.01, lx, 0.375, lz));
          // 4 cột sơn son chống mái lầu + xà ngang gỗ tối
          for (const ox of [-0.36, 0.36]) {
            for (const oz of [-0.36, 0.36]) {
              push(bannerMat, cyl(0.044, 0.052, 0.90, 7, lx + ox, 0.83, lz + oz));
            }
          }
          push('woodDark', rbox(0.84, 0.08, 0.84, 0.012, lx, 1.24, lz));
          // Mái vuông 4 mặt nhọn chóp sen đồng vàng (ridgeW = 0)
          addVietnameseHippedRoof(1.14, 1.14, 0, 0.58, lx, 1.26, lz, {
            ribSpacing: 0.19,
            upturnedCorners: true,
            goldFinials: true,
          });
          // Đèn lồng treo trong lòng mỗi Lầu
          addVietnameseLantern(lx, 1.10, lz, 0.72, 'hanging');
        }
        // Lầu Trống (trái): Trống Trận Đại đặt trang trọng bên trong
        addWarDrumProp(-1.74, 0.39, 1.34, 0.72, -0.55);
        // Lầu Lệnh (phải): Chiêng Đồng Lệnh Hoàng Thành treo giữa khung gỗ
        push('woodDark', rbox(0.54, 0.055, 0.06, 0.01, 1.74, 0.98, 1.34));
        for (const ox of [-0.24, 0.24]) {
          push('woodDark', cyl(0.026, 0.032, 0.62, 6, 1.74 + ox, 0.69, 1.34));
        }
        const gong = cyl(0.20, 0.20, 0.045, 16, 0, 0, 0);
        gong.rotateX(Math.PI / 2);
        gong.translate(1.74, 0.74, 1.34);
        push('gold', gong);
        push('gold', sphere(0.065, 1.74, 0.74, 1.37));

        // 5. HỎA ĐÀI ĐỒNG, ĐÈN LỒNG HÀNH LANG ĐIỆN CHÍNH & CỘT ĐẠI KỲ HOÀNG THÀNH
        for (const sx of [-0.92, 0.92]) {
          addFireBrazier(sx, 0.28, 1.44, 0.98);
        }
        for (const lx of [-0.68, 0.68]) {
          addVietnameseLantern(lx, 1.32, 0.20, 0.88, 'hanging');
        }
        const flag4 = getMainHallFlagAnchor(4);
        addCommandFlagpole(flag4.poleX, 0.28, flag4.poleZ, flag4.crossbarY, 'stoneDark');
      }
      break;
    }

    case 'farm': {
      // === RUỘNG LÚA / ĐỒN ĐIỀN THẾ KỶ XV — LOW-POLY STYLIZED DIORAMA (5×5) ===
      // Helper dựng các luống lúa mảnh uốn cong 2 đốt (tự động gắn animation đung đưa 'animated_rice')
      const addPaddyPlotRows = (
        xStart: number,
        xEnd: number,
        zRows: number[],
        clumpsPerRow: number,
        plotSeed: number,
        baseY = 0.13,
        ripeChanceOverride?: number
      ) => {
        const spanX = xEnd - xStart;
        const cx = (xStart + xEnd) / 2;
        const ripeChance =
          ripeChanceOverride ?? (tier >= 4 ? 0.74 : tier === 3 ? 0.52 : tier === 2 ? 0.24 : 0);
        for (let r = 0; r < zRows.length; r++) {
          const rz = zRows[r];
          push('earthDark', box(spanX + 0.16, 0.04, 0.18, cx, baseY - 0.005, rz));

          for (let k = 0; k < clumpsPerRow; k++) {
            const t = clumpsPerRow > 1 ? k / (clumpsPerRow - 1) : 0.5;
            const s = plotSeed + r * 31.7 + k * 13.3;
            const jx = (hash01(s + 1.1) - 0.5) * 0.065;
            const jz = (hash01(s + 2.3) - 0.5) * 0.055;
            const px = xStart + t * spanX + jx;
            const pz = rz + jz;

            const clumpH = 0.30 + tier * 0.03 + (hash01(s + 3.7) - 0.5) * 0.065;
            const isYoung = (r + k) % 2 === 0 ? hash01(s + 6.1) > 0.2 : hash01(s + 6.1) > 0.78;
            const riceMat: MaterialKey = isYoung ? 'riceYoung' : 'riceLush';
            const posArr: number[] = [];
            const uvArr: number[] = [];
            const blades = 5;
            for (let bi = 0; bi < blades; bi++) {
              const yaw = (bi / blades) * Math.PI * 2 + (hash01(s + bi * 7.1) - 0.5) * 0.55;
              const cosY = Math.cos(yaw);
              const sinY = Math.sin(yaw);
              const perpX = -sinY;
              const perpZ = cosY;
              const bh = clumpH * (0.82 + hash01(s + bi * 11.3) * 0.28);
              const archOut = 0.045 + hash01(s + bi * 17.9) * 0.035;
              const w0 = 0.009;
              const w1 = 0.006;

              const x0 = cosY * 0.008;
              const z0 = sinY * 0.008;
              const xMid = cosY * (0.008 + archOut * 0.45);
              const yMid = bh * 0.58;
              const zMid = sinY * (0.008 + archOut * 0.45);
              const xTip = cosY * (0.008 + archOut);
              const yTip = bh * 0.92;
              const zTip = sinY * (0.008 + archOut);

              const bL = [x0 - perpX * w0, 0, z0 - perpZ * w0];
              const bR = [x0 + perpX * w0, 0, z0 + perpZ * w0];
              const mL = [xMid - perpX * w1, yMid, zMid - perpZ * w1];
              const mR = [xMid + perpX * w1, yMid, zMid + perpZ * w1];
              const tip = [xTip, yTip, zTip];

              posArr.push(
                bL[0], bL[1], bL[2], bR[0], bR[1], bR[2], mR[0], mR[1], mR[2],
                bL[0], bL[1], bL[2], mR[0], mR[1], mR[2], mL[0], mL[1], mL[2],
                mL[0], mL[1], mL[2], mR[0], mR[1], mR[2], tip[0], tip[1], tip[2]
              );
              // uv.y = 0 ở gốc cắm bùn (đứng yên tuyệt đối), 0.58 ở giữa thân, 1.0 ở ngọn đung đưa theo gió
              uvArr.push(
                0, 0.0, 1, 0.0, 1, 0.58,
                0, 0.0, 1, 0.58, 0, 0.58,
                0, 0.58, 1, 0.58, 0.5, 1.0
              );
            }
            const clumpGeo = new THREE.BufferGeometry();
            clumpGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
            clumpGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
            clumpGeo.computeVertexNormals();
            clumpGeo.translate(px, baseY, pz);
            push(riceMat, clumpGeo);

            if (ripeChance > 0 && hash01(s + 9.4) < ripeChance) {
              const yaw1 = hash01(s + 11.2) * Math.PI * 2;
              const ear1 = createRicePanicleGeo(clumpH * 1.02, yaw1);
              ear1.translate(px, baseY, pz);
              push('riceRipe', ear1);

              if (tier >= 3 && hash01(s + 14.8) < 0.52) {
                const ear2 = createRicePanicleGeo(clumpH * 0.94, yaw1 + 2.1 + hash01(s + 16.5) * 1.2);
                ear2.translate(px, baseY, pz);
                push('riceRipe', ear2);
              }
            }
          }
        }
      };

      if (tier <= 2) {
      // === CẤP 1 & CẤP 2 (GIỮ NGUYÊN BỐ CỤC CHÒI TRE MÁI TRANH + RUỘNG BỜ ĐẤT MỘC MẠC) ===
      // 1. NỀN RUỘNG BẬC THANG & BỜ ĐẮP
      push('earthDark', createPaddyBaseGeo(4.78, 4.78, 0.14, 1.7, 6));
      push('water', box(4.32, 0.04, 4.32, 0, 0.115, 0));

      push(
        'earth',
        createCurvedBundGeo(
          [[-2.18, -2.18], [-1.08, -2.21], [0.05, -2.16], [1.14, -2.2], [2.18, -2.16]],
          0.14, 0.08, 0.14, 0.1, 1.1
        )
      );
      push(
        'earth',
        createCurvedBundGeo(
          [[-2.18, 2.18], [-1.04, 2.2], [0.12, 2.16], [1.18, 2.2], [2.18, 2.16]],
          0.14, 0.08, 0.13, 0.1, 2.3
        )
      );
      push(
        'earth',
        createCurvedBundGeo(
          [[-2.18, -2.18], [-2.21, -1.06], [-2.16, 0.06], [-2.2, 1.14], [-2.18, 2.18]],
          0.14, 0.08, 0.13, 0.1, 3.5
        )
      );
      push(
        'earth',
        createCurvedBundGeo(
          [[2.18, -2.16], [2.2, -1.04], [2.16, 0.1], [2.2, 1.14], [2.18, 2.16]],
          0.14, 0.08, 0.13, 0.1, 4.7
        )
      );

      push(
        'earth',
        createCurvedBundGeo(
          [[-2.18, -0.06], [-1.45, -0.11], [-0.65, -0.05], [0.02, -0.09], [0.6, -0.06]],
          0.16, 0.085, 0.125, 0.1, 5.2
        )
      );
      push(
        'earth',
        createCurvedBundGeo(
          [[0.92, -0.08], [1.56, -0.04], [2.18, -0.09]],
          0.15, 0.085, 0.125, 0.1, 6.1
        )
      );
      push(
        'earth',
        createCurvedBundGeo(
          [[-0.08, -0.05], [-0.04, 0.42], [-0.09, 0.86]],
          0.15, 0.08, 0.12, 0.1, 7.4
        )
      );
      push(
        'earth',
        createCurvedBundGeo(
          [[-0.09, 1.18], [-0.05, 1.68], [-0.08, 2.18]],
          0.15, 0.08, 0.12, 0.1, 8.2
        )
      );
      push(
        'earth',
        createCurvedBundGeo(
          [[-0.36, -2.18], [-0.32, -1.42], [-0.37, -0.64]],
          0.15, 0.085, 0.13, 0.1, 9.1
        )
      );

      const pipe1 = cyl(0.032, 0.032, 0.36, 6, 0, 0, 0);
      pipe1.rotateX(Math.PI / 2);
      pipe1.translate(0.76, 0.15, -0.07);
      push('bamboo', pipe1);

      const pipe2 = cyl(0.03, 0.03, 0.34, 6, 0, 0, 0);
      pipe2.rotateZ(Math.PI / 2);
      pipe2.translate(-0.08, 0.15, 1.02);
      push('bamboo', pipe2);

      push('earth', createPaddyBaseGeo(1.74, 1.74, 0.19, 4.4, 4).translate(-1.36, 0.01, -1.36));

      // Ô ruộng 1 (Đông Bắc — 5 hàng × 15 khóm mảnh dày đặc)
      addPaddyPlotRows(0.0, 2.02, [-1.92, -1.56, -1.20, -0.84, -0.48], 15, 100);
      // Ô ruộng 2 (Đông Nam — 5 hàng × 13 khóm mảnh dày đặc)
      addPaddyPlotRows(0.22, 2.02, [0.28, 0.68, 1.08, 1.48, 1.88], 13, 300);
      // Ô ruộng 3 (Tây Nam — 5 hàng × 13 khóm mảnh dày đặc)
      addPaddyPlotRows(-2.0, -0.32, [0.28, 0.68, 1.08, 1.48, 1.88], 13, 500);

      // 3. CHÒI CANH ĐIỀN (GÓC SAU BÊN TRÁI: tâm (-1.52, y, -1.52))
      const hx = -1.52;
      const hz = -1.52;
      const floorY = 0.54;
      const eaveY = 1.22;
      const pillarOff = 0.42;

      // 4 cột tre đứng dùng đúng model tre dự án (createBambooCulmLathe)
      for (const [ox, oz] of [
        [-pillarOff, -pillarOff],
        [pillarOff, -pillarOff],
        [-pillarOff, pillarOff],
        [pillarOff, pillarOff],
      ]) {
        const px = hx + ox;
        const pz = hz + oz;
        const post = createBambooCulmLathe(0.044, 1.12, 5);
        post.translate(px, 0.14, pz);
        push('bamboo', post);
      }

      // Khung xà đỡ tre & giằng chéo gầm sàn tre
      for (const bz of [hz - pillarOff, hz + pillarOff]) {
        const beam = createBambooCulmLathe(0.032, 0.96, 4);
        beam.rotateZ(Math.PI / 2);
        beam.translate(hx + 0.48, floorY - 0.045, bz);
        push('bambooDry', beam);
      }
      const brace1 = createBambooCulmLathe(0.02, 0.88, 3);
      brace1.rotateZ(1.16);
      brace1.translate(hx + 0.4, 0.2, hz - pillarOff);
      push('bambooDry', brace1);
      const brace2 = createBambooCulmLathe(0.02, 0.88, 3);
      brace2.rotateX(1.16);
      brace2.translate(hx - pillarOff, 0.2, hz - 0.4);
      push('bambooDry', brace2);

      // Sàn nhà chòi bằng TRE (ghép 11 thanh tre tròn song song, không dùng ván gỗ)
      for (let s = 0; s < 11; s++) {
        const slatX = hx - 0.44 + s * 0.088;
        const slat = createBambooCulmLathe(0.036, 1.0, 4);
        slat.rotateX(Math.PI / 2);
        slat.translate(slatX, floorY, hz - 0.5);
        push(s % 2 === 0 ? 'bamboo' : 'bambooDry', slat);
      }

      // Lan can tre thấp 3 mặt dùng createBambooCulmLathe
      const railMidY = floorY + 0.14;
      const railTopY = floorY + 0.27;
      for (const [ry, rMat] of [[railTopY, 'bambooDry'], [railMidY, 'bamboo']] as const) {
        const backRail = createBambooCulmLathe(0.02, 0.9, 3);
        backRail.rotateZ(Math.PI / 2);
        backRail.translate(hx + 0.45, ry, hz - pillarOff);
        push(rMat, backRail);

        const leftRail = createBambooCulmLathe(0.02, 0.9, 3);
        leftRail.rotateX(Math.PI / 2);
        leftRail.translate(hx - pillarOff, ry, hz - 0.45);
        push(rMat, leftRail);

        const rightRail = createBambooCulmLathe(0.02, 0.9, 3);
        rightRail.rotateX(Math.PI / 2);
        rightRail.translate(hx + pillarOff, ry, hz - 0.45);
        push(rMat, rightRail);
      }
      for (const [px, pz] of [[hx, hz - pillarOff], [hx - pillarOff, hz], [hx + pillarOff, hz]]) {
        const post = createBambooCulmLathe(0.018, 0.28, 2);
        post.translate(px, floorY, pz);
        push('bambooDry', post);
      }

      // Thang tre nhỏ bắc nghiêng từ sàn chòi xuống bờ đất mặt trước (+Z)
      const ladTilt = -0.44;
      for (const lx of [hx - 0.15, hx + 0.15]) {
        const rail = createBambooCulmLathe(0.022, 0.56, 3);
        rail.rotateX(ladTilt);
        rail.translate(lx, 0.12, hz + 0.68);
        push('bambooDry', rail);
      }
      for (let rung = 0; rung < 4; rung++) {
        const rt = (rung + 0.5) / 4;
        const ry = 0.19 + rt * 0.35;
        const rz = hz + 0.68 - rt * 0.24;
        const step = createBambooCulmLathe(0.016, 0.34, 2);
        step.rotateZ(Math.PI / 2);
        step.translate(hx + 0.17, ry, rz);
        push('bamboo', step);
      }

      // Xà mái tre đỡ mái tranh
      for (const bz of [hz - pillarOff, hz + pillarOff]) {
        const eaveB = createBambooCulmLathe(0.026, 0.96, 3);
        eaveB.rotateZ(Math.PI / 2);
        eaveB.translate(hx + 0.48, eaveY, bz);
        push('bambooDry', eaveB);
      }
      for (const bx of [hx - pillarOff, hx + pillarOff]) {
        const eaveS = createBambooCulmLathe(0.026, 0.96, 3);
        eaveS.rotateX(Math.PI / 2);
        eaveS.translate(bx, eaveY, hz - 0.48);
        push('bambooDry', eaveS);
      }

      // Mái tranh nhà chòi dùng đúng công thức Nhà Chính (createThatchBundle + sợi tranh rủ mép + sống nóc bện rơm)
      const farmRoofSlope = 0.62;
      const farmThatchTones: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft'];
      const pickFarmThatch = (seed: number): MaterialKey =>
        farmThatchTones[Math.floor(hash01(seed) * farmThatchTones.length) % farmThatchTones.length];

      for (let layer = 0; layer < 4; layer++) {
        const t = layer / 3;
        const yPos = eaveY + 0.03 + t * 0.36;
        const zOff = 0.44 - t * 0.34;
        const cols = 6;
        const totalW = 1.24 - t * 0.04;
        const bundleW = totalW / cols + 0.03;

        for (let c = 0; c < cols; c++) {
          const seedF = layer * 101 + c * 17.3;
          const seedB = layer * 137 + c * 23.1;
          const bx = hx - totalW / 2 + (c + 0.5) * (totalW / cols) + (hash01(seedF) - 0.5) * 0.018;
          const staggerY = (hash01(seedF + 1) - 0.5) * 0.014;
          const tiltZ = (hash01(seedF + 2) - 0.5) * 0.06;
          const lenScale = 0.92 + hash01(seedF + 3) * 0.16;

          const bundleF = createThatchBundle(bundleW, 0.24 * lenScale, 0.045);
          bundleF.rotateZ(tiltZ);
          bundleF.rotateX(farmRoofSlope);
          bundleF.translate(bx, yPos + staggerY, hz + zOff);
          push(pickFarmThatch(seedF + 5), bundleF);

          const bundleB = createThatchBundle(bundleW, 0.24 * lenScale, 0.045);
          bundleB.rotateY(Math.PI);
          bundleB.rotateZ(-tiltZ);
          bundleB.rotateX(-farmRoofSlope);
          bundleB.translate(bx, yPos + staggerY, hz - zOff);
          push(pickFarmThatch(seedB + 7), bundleB);

          // Sợi tranh mảnh nhô ra ở mép mỗi tán tranh giống hệt Nhà Chính
          for (let f = 0; f < 2; f++) {
            const fiberOff = -0.04 + f * 0.08 + (hash01(seedF + f * 9) - 0.5) * 0.02;
            const fLen = 0.1 + hash01(seedF + f * 13) * 0.06;
            const fF = cyl(0.004, 0.008, fLen, 4, 0, 0, 0);
            fF.rotateX(farmRoofSlope + Math.PI / 2 - 0.12);
            fF.rotateZ(fiberOff * 1.6);
            fF.translate(bx + fiberOff, yPos - 0.06, hz + zOff + 0.11);
            push(pickFarmThatch(seedF + f * 3), fF);

            const fB = cyl(0.004, 0.008, fLen, 4, 0, 0, 0);
            fB.rotateX(-farmRoofSlope - Math.PI / 2 + 0.12);
            fB.rotateZ(-fiberOff * 1.6);
            fB.translate(bx + fiberOff, yPos - 0.06, hz - zOff - 0.11);
            push(pickFarmThatch(seedB + f * 3), fB);
          }
        }
      }
      // Sống nóc bện rơm TubeGeometry xoắn kép giống Nhà Chính
      const farmBraidA = createBraidedRidgeTube(1.24, 0);
      farmBraidA.scale(1, 0.72, 0.72);
      farmBraidA.translate(hx, eaveY + 0.43, hz);
      const farmBraidB = createBraidedRidgeTube(1.24, Math.PI);
      farmBraidB.scale(1, 0.72, 0.72);
      farmBraidB.translate(hx, eaveY + 0.43, hz);
      push('thatchDark', farmBraidA);
      push('thatch', farmBraidB);

      // 4. VẬT DỤNG BÊN CẠNH CHÒI (LU NƯỚC SÀNH, ĐÔI THÚNG TRE, CÂY CUỐC TỰA CỘT)
      // 1 lu nước sành đặt cạnh chòi (phải chòi trên gò khô) có mặt nước phản chiếu
      const jarX = -0.74;
      const jarZ = -1.56;
      push('ceramic', createCeramicJarLathe(0.18, 0.36).translate(jarX, 0.19, jarZ));
      const jarWater = new THREE.CircleGeometry(0.125, 10);
      jarWater.rotateX(-Math.PI / 2);
      jarWater.translate(jarX, 0.515, jarZ);
      push('water', jarWater);

      // Đôi thúng tre đặt cạnh nhau gần lu nước & lối lên thang
      const b1x = -0.74;
      const b1z = -1.10;
      push('bambooDry', createBambooBasketLathe(0.16, 0.10, 0.14).translate(b1x, 0.19, b1z));
      const rim1 = torus(0.155, 0.014, 4, 8);
      rim1.rotateX(Math.PI / 2);
      rim1.translate(b1x, 0.33, b1z);
      push('bamboo', rim1);

      const b2x = -0.92;
      const b2z = -0.78;
      push('bambooDry', createBambooBasketLathe(0.145, 0.095, 0.13).translate(b2x, 0.19, b2z));
      const rim2 = torus(0.14, 0.013, 4, 8);
      rim2.rotateX(Math.PI / 2);
      rim2.translate(b2x, 0.32, b2z);
      push('bamboo', rim2);

      // Ở cấp cao, có thóc vàng đong đầy trong 1 thúng tre (tĩnh, không đung đưa theo gió)
      if (tier >= 2) {
        push('grain', cone(0.135, 0.08, 8, b1x, 0.35, b1z));
      }

      // 1 cây cuốc sắt cán gỗ dựng tựa vào cột trước-phải của chòi
      const hoeHandle = cyl(0.018, 0.02, 0.84, 6, 0, 0, 0);
      hoeHandle.rotateZ(0.24);
      hoeHandle.rotateY(-0.2);
      hoeHandle.translate(-0.98, 0.58, -1.04);
      push('wood', hoeHandle);

      const hoeBlade = box(0.18, 0.035, 0.11, 0, 0, 0);
      hoeBlade.rotateZ(-0.35);
      hoeBlade.rotateY(-0.2);
      hoeBlade.translate(-1.09, 0.96, -1.04);
      push('iron', hoeBlade);

      // Đèn lồng treo dưới mái chòi canh điền mặt trước
      addVietnameseLantern(-1.52, 1.04, -1.06, 0.78, 'hanging');

      // Nâng cấp Đồn Điền Cấp 2 (giữ nguyên)
      if (tier === 2) {
        // Cây rơm vàng sau chòi canh & bao thóc thu hoạch
        push('bambooDry', cyl(0.03, 0.035, 0.95, 6, 1.38, 0.58, -1.28));
        push('thatchWarm', cyl(0.26, 0.34, 0.38, 10, 1.38, 0.34, -1.28));
        push('thatch', cone(0.32, 0.44, 10, 1.38, 0.72, -1.28));
        push('sack', rbox(0.22, 0.16, 0.16, 0.04, -1.36, 0.22, -1.22));
        push('sack', rbox(0.20, 0.15, 0.16, 0.04, -1.18, 0.21, -1.36));
      }

      } else if (tier === 3) {
        // =========================================================================
        // CẤP 3 (KIẾN TRÚC ĐỘC LẬP, THUẦN BỜ ĐẤT & KÈ GỖ TRE): ĐỒN ĐIỀN THỦY LỢI
        // Bờ ruộng đắp đất tự nhiên đồng bộ Lv.1–2 + Mương thủy lợi kè cọc tre gỗ có Guồng Nước & Cầu Gỗ + Nhà Kho mái ngói
        // =========================================================================
        // 1. Nền đất tự nhiên + bờ bao đất đắp uốn nhẹ 4 cạnh (không dùng đá/bê tông cứng)
        push('earthDark', createPaddyBaseGeo(4.78, 4.78, 0.13, 3.1, 6));
        push('water', box(4.34, 0.04, 4.34, 0, 0.132, 0));

        push(
          'earth',
          createCurvedBundGeo(
            [[-2.18, -2.18], [-1.06, -2.20], [0.06, -2.16], [1.14, -2.20], [2.18, -2.16]],
            0.15, 0.085, 0.14, 0.10, 11.1
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.18, 2.18], [-1.02, 2.20], [0.10, 2.16], [1.16, 2.20], [2.18, 2.16]],
            0.15, 0.085, 0.14, 0.10, 12.3
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.18, -2.18], [-2.20, -1.04], [-2.16, 0.08], [-2.20, 1.14], [-2.18, 2.18]],
            0.15, 0.085, 0.14, 0.10, 13.5
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[2.18, -2.16], [2.20, -1.04], [2.16, 0.10], [2.20, 1.14], [2.18, 2.16]],
            0.15, 0.085, 0.14, 0.10, 14.7
          )
        );

        // Mương thủy lợi chạy dọc (x = -0.42, rộng 0.52): bờ đất nện gia cố bằng kè ván gỗ & hàng cọc tre chống sạt
        for (const bankX of [-0.74, -0.10]) {
          push(
            'earth',
            createCurvedBundGeo(
              [[bankX, -2.14], [bankX + 0.02, -1.06], [bankX - 0.01, 0.04], [bankX + 0.02, 1.10], [bankX, 2.14]],
              0.15, 0.08, 0.13, 0.10, bankX * 17
            )
          );
          const waterSideX = bankX < -0.4 ? bankX + 0.065 : bankX - 0.065;
          push('woodDark', rbox(0.045, 0.12, 4.24, 0.008, waterSideX, 0.16, 0));
          for (let i = 0; i <= 14; i++) {
            const sz = -2.06 + (i / 14) * 4.12;
            push(i % 2 === 0 ? 'woodDark' : 'bambooDry', cyl(0.022, 0.026, 0.22, 5, waterSideX, 0.18, sz));
          }
        }
        // Bờ đất ngăn 2 ô ruộng phía Đông + bờ đất ngăn sân kho với ô ruộng Tây Nam
        push(
          'earth',
          createCurvedBundGeo(
            [[-0.08, -0.02], [0.64, -0.05], [1.42, 0.01], [2.16, -0.03]],
            0.16, 0.085, 0.13, 0.10, 15.2
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.16, -0.06], [-1.52, -0.08], [-0.80, -0.05]],
            0.16, 0.085, 0.13, 0.10, 16.4
          )
        );

        // 2. GUỒNG NƯỚC THỦY LỢI ĐẶT ĐÚNG TRONG LÒNG MƯƠNG (x = -0.42, z = -1.52) + MÁNG TRE DẪN NƯỚC
        const wx = -0.42;
        const wz = -1.52;
        const wy = 0.44;
        for (const sx of [-0.66, -0.18]) {
          push('woodDark', cyl(0.03, 0.036, 0.56, 6, sx, 0.34, wz));
        }
        const axle = cyl(0.026, 0.026, 0.54, 6, 0, 0, 0);
        axle.rotateZ(Math.PI / 2);
        axle.translate(wx, wy, wz);
        push('woodDark', axle);
        for (const ox of [-0.11, 0.11]) {
          const rim = torus(0.32, 0.022, 6, 14);
          rim.rotateY(Math.PI / 2);
          rim.translate(wx + ox, wy, wz);
          push('woodDark', rim);
        }
        for (let sp = 0; sp < 8; sp++) {
          const ang = (sp / 8) * Math.PI * 2;
          const spoke = box(0.022, 0.62, 0.03, 0, 0, 0).rotateX(ang);
          spoke.translate(wx, wy, wz);
          push('woodWarm', spoke);
          // Ống tre múc nước gắn đều quanh vành guồng
          const bucket = cyl(0.028, 0.028, 0.24, 6, 0, 0, 0);
          bucket.rotateZ(Math.PI / 2);
          bucket.translate(wx, wy + Math.cos(ang) * 0.32, wz + Math.sin(ang) * 0.32);
          push('bamboo', bucket);
        }
        // Máng tre đỡ trên cột dẫn nước từ guồng đổ sang ruộng Đông
        const flume = createBambooCulmLathe(0.034, 0.66, 3);
        flume.rotateZ(Math.PI / 2 + 0.12);
        flume.translate(0.30, 0.44, wz);
        push('bamboo', flume);
        push('bambooDry', cyl(0.024, 0.028, 0.34, 6, 0.08, 0.28, wz));

        // 3. CẦU GỖ NHỎ BẮC NGANG MƯƠNG THỦY LỢI (x = -0.42, z = 0.16)
        push('woodDark', rbox(0.84, 0.055, 0.52, 0.012, -0.42, 0.27, 0.16));
        for (let pl = 0; pl < 5; pl++) {
          push(pl % 2 === 0 ? 'woodWarm' : 'wood', rbox(0.14, 0.03, 0.48, 0.008, -0.72 + pl * 0.15, 0.30, 0.16));
        }
        for (const bz of [-0.08, 0.40]) {
          push('woodDark', rbox(0.84, 0.035, 0.04, 0.008, -0.42, 0.46, bz));
          for (const bx of [-0.76, -0.42, -0.08]) {
            push('woodDark', cyl(0.02, 0.024, 0.22, 6, bx, 0.36, bz));
          }
        }

        // 4. NHÀ KHO ĐIỀN TRANG MÁI NGÓI TRÊN GÒ ĐẤT NỆN KÈ GỖ (GÓC TÂY BẮC: x ∈ [-2.12, -0.84], z ∈ [-2.12, -0.14])
        const gx = -1.48;
        const gz = -1.52;
        // Gò đất nện khô + viền kè thanh gỗ lim chống sạt (không dùng nền bê tông)
        push('earth', createPaddyBaseGeo(1.36, 2.02, 0.22, 6.2, 4).translate(gx, 0.02, -1.12));
        push('woodDark', rbox(1.30, 0.08, 0.08, 0.012, gx, 0.22, -0.14));
        push('woodDark', rbox(0.08, 0.08, 1.98, 0.012, -0.84, 0.22, -1.12));
        // Thân nhà kho vách đất-vôi khung gỗ lim + ngưỡng gỗ chống ẩm
        push('woodDark', rbox(1.14, 0.12, 1.02, 0.014, gx, 0.28, gz));
        push('plaster', rbox(1.06, 0.76, 0.94, 0.014, gx, 0.68, gz));
        for (const ox of [-0.52, 0.52]) {
          for (const oz of [-0.46, 0.46]) {
            push('woodDark', cyl(0.042, 0.048, 0.82, 7, gx + ox, 0.67, gz + oz));
          }
        }
        push('woodDark', rbox(0.46, 0.58, 0.06, 0.01, gx, 0.60, gz + 0.47));
        push('woodWarm', box(0.38, 0.50, 0.07, gx, 0.60, gz + 0.475));
        // Cửa sổ song gỗ thoáng gió bên hông nhà kho nhìn ra mương & guồng nước
        for (const sx of [-0.53, 0.53]) {
          push('woodDark', rbox(0.07, 0.34, 0.42, 0.01, gx + sx, 0.72, gz));
          push('earthDark', box(0.075, 0.24, 0.32, gx + sx, 0.72, gz));
          for (const oz of [-0.09, 0, 0.09]) {
            push('woodWarm', cyl(0.011, 0.011, 0.24, 5, gx + sx + (sx > 0 ? 0.032 : -0.032), 0.72, gz + oz));
          }
        }
        for (const sx of [-0.52, 0.52]) {
          const wg = extrudeGableTriangle(0.96, 0.42, 0.055);
          wg.rotateY(Math.PI / 2);
          wg.translate(gx + sx, 1.27, gz);
          push('plaster', wg);
        }
        addVietnameseTiledRoof(1.38, 0.64, 0.64, 0.44, gx, 1.06, gz, {
          courses: 3,
          ribSpacing: 0.19,
          upturnedCorners: true,
        });
        addVietnameseLantern(gx, 0.96, gz + 0.56, 0.72, 'hanging');

        // Sân đất nện trước kho cực sạch: chỉ 2 bao thóc + 1 nong phơi thóc vàng
        push('sack', rbox(0.24, 0.16, 0.18, 0.04, -1.82, 0.31, -0.56));
        push('sack', rbox(0.22, 0.15, 0.16, 0.04, -1.66, 0.30, -0.38));
        push('bambooDry', cyl(0.26, 0.24, 0.04, 12, -1.16, 0.25, -0.46));
        push('grain', cyl(0.22, 0.23, 0.045, 12, -1.16, 0.275, -0.46));
        // Đèn cột gỗ thấp bên bờ mương chiếu sáng cầu gỗ ban đêm
        addVietnameseLantern(-0.10, 0.72, 0.74, 0.72, 'pole', 0.22, 0.02);

        // 5. BA Ô RUỘNG LÚA SẠCH RỘNG KHÔNG VƯỚNG BẤT KỲ VẬT CẢN NÀO
        addPaddyPlotRows(0.14, 2.00, [-1.92, -1.54, -1.16, -0.78, -0.40], 13, 120, 0.148, 0.52);
        addPaddyPlotRows(0.14, 2.00, [0.34, 0.72, 1.10, 1.48, 1.86], 13, 320, 0.148, 0.54);
        addPaddyPlotRows(-1.98, -0.96, [0.28, 0.68, 1.08, 1.48, 1.88], 7, 520, 0.148, 0.50);

      } else {
        // =========================================================================
        // CẤP 4 (KIẾN TRÚC ĐỘC LẬP, THUẦN ĐẤT & GỖ TRE): ĐẠI ĐỒN ĐIỀN RUỘNG BẬC THANG
        // 2 tầng ruộng bậc thang bờ đất tự nhiên kè gỗ tre + Điền Phủ mái đao 4 mặt + Sân phơi đất nện kè gỗ
        // =========================================================================
        // 1. HỆ RUỘNG BẬC THANG 2 CAO ĐỘ BỜ ĐẤT ĐẮP TỰ NHIÊN & KÈ GỖ TRE (KHÔNG DÙNG BÊ TÔNG / ĐÁ XÁM)
        // Nền đất tầng hạ (4.78 × 4.78, mặt nước y = 0.145)
        push('earthDark', createPaddyBaseGeo(4.78, 4.78, 0.14, 5.1, 6));
        push('water', box(4.36, 0.04, 4.36, 0, 0.125, 0));

        // Bờ đất đắp tự nhiên viền ngoài tầng hạ (mặt trước & 2 cạnh phần hạ)
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.18, 2.18], [-1.06, 2.21], [0.06, 2.16], [1.14, 2.20], [2.18, 2.17]],
            0.16, 0.09, 0.14, 0.10, 21.3
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.18, -0.14], [-2.20, 0.64], [-2.16, 1.42], [-2.18, 2.18]],
            0.15, 0.085, 0.14, 0.10, 22.4
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[2.18, -0.14], [2.20, 0.64], [2.16, 1.42], [2.18, 2.18]],
            0.15, 0.085, 0.14, 0.10, 23.5
          )
        );

        // Khối đất đắp ruộng bậc thang tầng thượng (nửa sau z ∈ [-2.22, -0.14], cao hơn tầng hạ +0.20, mặt nước y = 0.36)
        push('earthDark', createPaddyBaseGeo(4.62, 2.18, 0.33, 7.3, 5).translate(0, 0.01, -1.18));
        push('water', box(4.24, 0.04, 1.88, 0, 0.345, -1.18));

        // Bờ đất đắp tự nhiên viền tầng thượng (sau, trái, phải, và bờ chắn bậc thang giữa)
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.18, -2.18], [-1.04, -2.20], [0.08, -2.16], [1.14, -2.20], [2.18, -2.16]],
            0.16, 0.09, 0.14, 0.30, 24.1
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.18, -2.18], [-2.20, -1.16], [-2.16, -0.14]],
            0.15, 0.085, 0.14, 0.30, 25.2
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[2.18, -2.16], [2.20, -1.16], [2.16, -0.14]],
            0.15, 0.085, 0.14, 0.30, 26.3
          )
        );
        push(
          'earth',
          createCurvedBundGeo(
            [[-2.16, -0.14], [-1.12, -0.16], [0.02, -0.12], [1.10, -0.15], [2.16, -0.13]],
            0.18, 0.095, 0.14, 0.30, 27.4
          )
        );

        // Kè gỗ & cọc tre giữ taluy đất bậc thang dọc mặt đứng giữa (z = -0.06, y: 0.14..0.38)
        for (const ly of [0.22, 0.32]) {
          const logEast = cyl(0.036, 0.038, 2.38, 6, 0, 0, 0);
          logEast.rotateZ(Math.PI / 2);
          logEast.translate(0.96, ly, -0.07);
          push(ly > 0.28 ? 'wood' : 'woodDark', logEast);
          const logWestL = cyl(0.036, 0.038, 0.56, 6, 0, 0, 0);
          logWestL.rotateZ(Math.PI / 2);
          logWestL.translate(-1.90, ly, -0.07);
          push(ly > 0.28 ? 'wood' : 'woodDark', logWestL);
          const logWestR = cyl(0.036, 0.038, 0.58, 6, 0, 0, 0);
          logWestR.rotateZ(Math.PI / 2);
          logWestR.translate(-0.56, ly, -0.07);
          push(ly > 0.28 ? 'wood' : 'woodDark', logWestR);
        }
        for (let i = 0; i <= 14; i++) {
          const sx = -2.12 + (i / 14) * 4.24;
          if (sx > -1.62 && sx < -0.86) continue; // chừa khoảng cho cầu thang gỗ đất
          push(i % 2 === 0 ? 'woodDark' : 'bambooDry', cyl(0.024, 0.028, 0.30, 5, sx, 0.27, -0.04));
        }

        // 2 ống tre máng tràn nước từ bậc ruộng trên đổ xuống bậc ruộng dưới
        for (const spx of [0.56, 1.48]) {
          const sp = createBambooCulmLathe(0.032, 0.42, 2);
          sp.rotateX(Math.PI / 2 + 0.16);
          sp.translate(spx, 0.39, -0.22);
          push('bamboo', sp);
        }

        // 2. ĐIỀN PHỦ MÁI ĐAO 4 MẶT TRÊN GÒ ĐẤT NỆN KHÔ TẦNG THƯỢNG (GÓC TÂY BẮC)
        const px = -1.24;
        const pz = -1.36;
        // Gò đất nện khô tầng thượng ôm gọn góc Tây Bắc + kè bờ gỗ lim tách biệt mặt ruộng Đông
        push('earth', createPaddyBaseGeo(1.98, 2.02, 0.12, 8.4, 4).translate(-1.22, 0.32, -1.18));
        push('woodDark', rbox(0.09, 0.09, 1.98, 0.012, -0.24, 0.41, -1.18));
        // Bệ gỗ nền Điền Phủ kê cao chống ẩm (chỉ giữ đá chân tảng mộc dưới 4 cột hiên gỗ)
        push('woodDark', rbox(1.76, 0.10, 1.48, 0.014, px, 0.46, pz));
        push('wood', rbox(1.70, 0.04, 1.42, 0.01, px, 0.515, pz));
        // Thân Điền Phủ tường vôi kem + khung gỗ lim + cửa sơn son + cửa sổ hậu/hông
        push('plaster', rbox(1.48, 0.74, 1.02, 0.014, px, 0.90, pz - 0.08));
        push('woodDark', rbox(1.52, 0.13, 1.06, 0.01, px, 0.59, pz - 0.08));
        for (const cx of [px - 0.76, px - 0.28, px + 0.28, px + 0.76]) {
          const pl = createStonePlinthLathe();
          pl.scale(0.62, 0.42, 0.62);
          pl.translate(cx, 0.535, pz + 0.64);
          push('stoneDark', pl);
          push('woodDark', cyl(0.046, 0.054, 0.74, 7, cx, 0.92, pz + 0.64));
        }
        for (const cx of [px - 0.76, px + 0.76]) {
          push('woodDark', cyl(0.046, 0.054, 0.78, 7, cx, 0.91, pz - 0.60));
        }
        push('woodDark', rbox(1.64, 0.085, 0.09, 0.01, px, 1.27, pz + 0.64));
        // Cửa Điền Phủ sơn son nạm vòng đồng
        push('woodDark', rbox(0.58, 0.60, 0.065, 0.01, px, 0.85, pz + 0.43));
        for (const dx of [-0.13, 0.13]) {
          push(bannerMat, box(0.22, 0.52, 0.075, px + dx, 0.85, pz + 0.435));
        }
        push('gold', torus(0.026, 0.008, 5, 8).translate(px - 0.05, 0.85, pz + 0.48));
        push('gold', torus(0.026, 0.008, 5, 8).translate(px + 0.05, 0.85, pz + 0.48));
        // Cửa sổ song gỗ hông & mặt hậu Điền Phủ
        for (const sx of [-0.74, 0.74]) {
          push('woodDark', rbox(0.07, 0.34, 0.46, 0.01, px + sx, 0.96, pz - 0.08));
          push('earthDark', box(0.075, 0.24, 0.36, px + sx, 0.96, pz - 0.08));
        }
        for (const wx of [px - 0.36, px + 0.36]) {
          push('woodDark', rbox(0.46, 0.34, 0.07, 0.01, wx, 0.96, pz - 0.59));
          push('earthDark', box(0.36, 0.24, 0.075, wx, 0.96, pz - 0.59));
          for (const ox of [-0.10, 0, 0.10]) {
            push('woodWarm', cyl(0.011, 0.011, 0.24, 5, wx + ox, 0.96, pz - 0.625));
          }
        }
        // Mái ngói 4 mặt đao cong + chóp vàng
        addVietnameseHippedRoof(1.96, 1.56, 0.76, 0.58, px, 1.29, pz, {
          ribSpacing: 0.19,
          upturnedCorners: true,
          goldFinials: true,
        });
        for (const lx of [px - 0.40, px + 0.40]) {
          addVietnameseLantern(lx, 1.17, pz + 0.68, 0.74, 'hanging');
        }

        // Bậc thang gỗ chèn đất nện bước từ sân thượng Điền Phủ xuống Sân Phơi Thóc tầng hạ
        for (let st = 0; st < 3; st++) {
          const sy = 0.40 - st * 0.075;
          const sz = -0.06 + st * 0.17;
          push('woodDark', rbox(0.78, 0.07, 0.06, 0.01, px, sy, sz + 0.07));
          push('earth', rbox(0.74, 0.065, 0.16, 0.008, px, sy - 0.005, sz));
        }

        // 3. SÂN PHƠI THÓC ĐẤT NỆN KÈ GỖ THOÁNG ĐÃNG (GÓC TÂY NAM TẦNG HẠ: nối khít bờ ngoài, không đọng nước rìa)
        push('earth', createPaddyBaseGeo(2.04, 2.22, 0.21, 9.2, 4).translate(-1.32, 0.03, 1.12));
        // Kè thanh gỗ lim & cọc tre phân ranh giới sân đất nện với ruộng nước tầng hạ
        push('woodDark', rbox(0.09, 0.09, 1.94, 0.012, -0.34, 0.22, 1.14));
        for (let i = 0; i <= 6; i++) {
          const sz = 0.22 + (i / 6) * 1.84;
          push('bambooDry', cyl(0.022, 0.026, 0.20, 5, -0.29, 0.19, sz));
        }

        // 2 nong tre lớn phơi thóc chín vàng bố trí thoáng mắt trên sân đất nện (tĩnh, không trồi sụt)
        for (const [mx, mz] of [[-1.62, 0.92], [-1.18, 1.62]] as const) {
          push('bambooDry', cyl(0.35, 0.33, 0.045, 14, mx, 0.255, mz));
          push('bamboo', torus(0.34, 0.016, 5, 14).rotateX(Math.PI / 2).translate(mx, 0.275, mz));
          push('grain', cone(0.31, 0.075, 12, mx, 0.295, mz));
        }
        // Chồng 3 bao thóc gọn gàng trên kệ gỗ sát chân cầu thang
        push('woodDark', rbox(0.56, 0.05, 0.34, 0.01, -0.68, 0.26, 0.56));
        push('sack', rbox(0.24, 0.16, 0.18, 0.04, -0.78, 0.36, 0.56));
        push('sack', rbox(0.24, 0.16, 0.18, 0.04, -0.56, 0.36, 0.56));
        push('sack', rbox(0.23, 0.15, 0.17, 0.04, -0.67, 0.49, 0.56));

        // Cờ hiệu Quân Nhu góc Tây Nam sân phơi (đế gỗ) + đèn cột góc Đông Nam sân phơi
        push('woodDark', rbox(0.24, 0.12, 0.24, 0.015, -1.96, 0.28, 1.90));
        push('woodDark', cyl(0.026, 0.032, 1.52, 6, -1.96, 1.08, 1.90));
        push(bannerMat, box(0.42, 0.26, 0.03, -1.75, 1.64, 1.90));
        push('gold', sphere(0.048, -1.96, 1.86, 1.90));
        addVietnameseLantern(-0.50, 0.78, 1.94, 0.78, 'pole', 0.22, 0.02);

        // 4. HAI TẦNG RUỘNG BẬC THANG RỰC SẮC LÚA CHÍN VÀNG (KHÔNG BỊ VƯỚNG VẬT CẢN)
        // Tầng thượng phía Đông (y = 0.362)
        addPaddyPlotRows(-0.02, 2.00, [-1.96, -1.58, -1.20, -0.82, -0.44], 13, 140, 0.362, 0.74);
        // Tầng hạ phía Đông (y = 0.145)
        addPaddyPlotRows(-0.06, 2.00, [0.24, 0.64, 1.04, 1.44, 1.84], 14, 340, 0.145, 0.76);
      }
      break;
    }

    case 'forge': {
      // === 3×3 LÒ RÈN: CẤP 1 LỘ THIÊN (GIỮ NGUYÊN) -> CẤP 2 XƯỞNG RÈN MÁI NGÓI -> CẤP 3 BINH XƯỞNG LÒ ĐÔI -> CẤP 4 CỤC TÁC KHÍ GIỚI ===
      const floorY = 0.17;
      const addAnvilOnStump = (ax: number, baseY: number, az: number, rotY = 0) => {
        const p = (m: MaterialKey, g: THREE.BufferGeometry) => {
          if (rotY !== 0) g.rotateY(rotY);
          g.translate(ax, baseY, az);
          push(m, g);
        };
        p('woodDark', cyl(0.14, 0.16, 0.30, 8, 0, 0.15, 0));
        p('iron', torus(0.148, 0.014, 5, 10).rotateX(Math.PI / 2).translate(0, 0.24, 0));
        p('iron', rbox(0.24, 0.07, 0.14, 0.01, 0, 0.33, 0));
        p('iron', rbox(0.16, 0.09, 0.10, 0.01, 0, 0.40, 0));
        p('steel', rbox(0.32, 0.08, 0.15, 0.012, 0, 0.48, 0));
        const horn = cone(0.055, 0.16, 6, 0, 0, 0);
        horn.rotateZ(-Math.PI / 2);
        horn.translate(0.21, 0.48, 0);
        p('steel', horn);
      };

      const addForgeWeaponRack = (rx: number, baseY: number, rz: number, rotY = 0) => {
        const p = (m: MaterialKey, g: THREE.BufferGeometry) => {
          if (rotY !== 0) g.rotateY(rotY);
          g.translate(rx, baseY, rz);
          push(m, g);
        };
        for (const ox of [-0.26, 0.26]) {
          p('woodDark', cyl(0.024, 0.028, 0.62, 6, ox, 0.31, 0));
        }
        p('woodDark', rbox(0.62, 0.045, 0.055, 0.008, 0, 0.54, 0));
        p('woodDark', rbox(0.62, 0.045, 0.08, 0.008, 0, 0.08, 0));
        for (const [wx, isSpear] of [[-0.17, true], [-0.05, false], [0.07, false], [0.18, true]] as const) {
          if (isSpear) {
            p('woodWarm', cyl(0.012, 0.015, 0.78, 5, wx, 0.44, 0.02));
            const h = extrudeSpearHead();
            h.scale(0.55, 0.55, 0.55);
            h.translate(wx, 0.86, 0.02);
            p('steel', h);
          } else {
            p('steel', box(0.032, 0.50, 0.016, wx, 0.36, 0.02));
            p('gold', box(0.085, 0.026, 0.032, wx, 0.58, 0.02));
            p('woodDark', cyl(0.014, 0.014, 0.12, 5, wx, 0.65, 0.02));
          }
        }
      };

      if (tier === 1) {
      const fStoneTones: MaterialKey[] = ['stone', 'stoneWarm', 'stonePale'];
      const pickStone = (s: number): MaterialKey =>
        fStoneTones[Math.floor(hash01(s) * fStoneTones.length) % fStoneTones.length];
      // Cục đá/than đa diện low-poly (20 tris thay vì 96 tris, dáng góc cạnh tự nhiên)
      const rockChunk = (r: number, x: number, y: number, z: number, seed: number): THREE.BufferGeometry => {
        const g = new THREE.IcosahedronGeometry(r, 0);
        g.scale(
          0.9 + hash01(seed + 1) * 0.25,
          0.75 + hash01(seed + 2) * 0.25,
          0.9 + hash01(seed + 3) * 0.25
        );
        g.rotateY(hash01(seed + 4) * Math.PI);
        g.translate(x, y, z);
        return g;
      };

      // 1. NỀN SÂN ĐẤT NỆN 2 BẬC & ĐÁ TẢNG 3 GÓC (vừa khít ô 3×3: ≤ 2.90 × 2.90)
      push('earthDark', box(2.76, 0.08, 2.76, 0, 0.04, 0));
      push('earth', box(2.62, 0.10, 2.62, 0, 0.12, 0));
      // Viền gờ gỗ/đất thấp bao mặt mở phía trước-phải
      push('woodLight', box(0.06, 0.06, 2.40, 1.20, floorY + 0.02, 0));

      // 3 cụm đá tảng góc ngoài nền sân (góc trái, góc trước, góc phải)
      for (const [bx, bz, r, sd] of [
        [-1.30, 1.30, 0.145, 11.2],
        [1.30, 1.30, 0.15, 23.7],
        [1.30, -1.30, 0.135, 37.4],
      ] as Array<[number, number, number, number]>) {
        push('stoneWarm', rockChunk(r, bx, 0.08, bz, sd));
        push('stone', rockChunk(r * 0.52, bx - Math.sign(bx) * 0.14, 0.05, bz + (bx > 0 ? -0.12 : 0.04), sd + 5.1));
      }

      // 2. TƯỜNG RÀO THẤP ĐÁ + GỖ BAO 3 MẶT & TRỤ ĐÁ
      const addStonePillar = (px: number, pz: number, h = 0.34) => {
        push('stoneWarm', box(0.13, h, 0.13, px, floorY + h / 2, pz));
        push('stonePale', box(0.155, 0.045, 0.155, px, floorY + h + 0.01, pz));
      };
      addStonePillar(-1.20, -1.20, 0.36);
      addStonePillar(-1.20, 0.02, 0.32);
      addStonePillar(-1.20, 1.20, 0.34);
      addStonePillar(-0.40, 1.20, 0.28);
      addStonePillar(0.40, 1.20, 0.28);
      addStonePillar(1.20, 1.20, 0.28);
      addStonePillar(0.02, -1.20, 0.36);
      addStonePillar(1.20, -1.20, 0.34);

      // Tường sau-trái (x = -1.20): chân đá thấp + thanh ván gỗ trên
      push('stoneWarm', box(0.10, 0.16, 2.34, -1.20, floorY + 0.08, 0));
      push('woodLight', box(0.075, 0.14, 2.30, -1.20, floorY + 0.22, 0));

      // Tường sau-phải (z = -1.20): hàng đá dưới + vách ván gỗ so le phía trên
      for (let i = 0; i < 9; i++) {
        const sx = -1.03 + i * 0.256;
        push(pickStone(i * 17.3 + 2), box(0.23, 0.17, 0.11, sx, floorY + 0.085, -1.20));
      }
      push('woodLight', box(1.12, 0.15, 0.072, -0.58, floorY + 0.24, -1.20));
      for (let p = 0; p < 8; p++) {
        const px = 0.14 + p * 0.13;
        const ph = 0.14 + (hash01(p * 11.7 + 3) - 0.3) * 0.09;
        push(p % 2 === 0 ? 'woodLight' : 'wood', box(0.11, ph, 0.062, px, floorY + 0.16 + ph / 2, -1.20));
      }

      // Tường trước-trái (z = +1.20): tường đá thấp chia 3 nhịp có đá bo nóc
      for (const segX of [-0.80, 0.0, 0.80]) {
        push('stoneWarm', box(0.68, 0.15, 0.10, segX, floorY + 0.075, 1.20));
        push('stonePale', box(0.70, 0.045, 0.12, segX, floorY + 0.165, 1.20));
      }

      // 3. BẾP LÒ ĐÁ VÒM LỬA & ỐNG KHÓI LOE (góc sau-trái (-0.78, -0.78), xoay 45° hướng vào sân)
      const fRot = Math.PI / 4;
      const fx = -0.78;
      const fz = -0.78;
      const placeForgePart = (m: MaterialKey, g: THREE.BufferGeometry) => {
        g.rotateY(fRot);
        g.translate(fx, floorY, fz);
        push(m, g);
      };

      // Phiến đá phẳng lót cửa lò trên mặt sân
      placeForgePart('stonePale', box(0.40, 0.032, 0.22, 0, 0.016, 0.54));

      // Bệ lò đá bán nguyệt 3 tầng xếp gạch đá bo tròn
      for (let row = 0; row < 3; row++) {
        const ry = 0.055 + row * 0.105;
        const rad = 0.43 - row * 0.024;
        const count = 8;
        for (let a = 0; a < count; a++) {
          const ang = -Math.PI * 0.90 + (a / (count - 1)) * Math.PI * 1.80 + (row % 2) * 0.12;
          const blk = box(0.175, 0.10, 0.135, 0, 0, 0);
          blk.rotateY(-ang);
          blk.translate(Math.sin(ang) * rad, ry, Math.cos(ang) * rad);
          placeForgePart(pickStone(row * 41 + a * 13 + 7), blk);
        }
      }
      // Lõi bệ lò & bàn than đỏ rực
      placeForgePart('stoneDark', cyl(0.37, 0.40, 0.30, 8, 0, 0.15, 0));
      placeForgePart('charcoal', cyl(0.24, 0.27, 0.08, 8, 0, 0.33, 0.08));

      // Thân chóp lò vát thuôn lên cao (tầng giữa) + các viên gạch đất nung điểm xuyết
      const hoodH = 0.62 + tier * 0.035;
      const hood = new THREE.CylinderGeometry(0.18, 0.41, hoodH, 4);
      hood.rotateY(Math.PI / 4);
      hood.translate(0, 0.32 + hoodH / 2, -0.04);
      placeForgePart('stoneWarm', hood);

      for (const [bx, by, bz, bw] of [
        [-0.21, 0.56, 0.14, 0.105],
        [-0.17, 0.68, 0.11, 0.085],
        [0.19, 0.62, 0.12, 0.095],
        [0.13, 0.78, 0.07, 0.085],
        [-0.11, 0.84, 0.04, 0.08],
      ] as Array<[number, number, number, number]>) {
        placeForgePart('ceramic', box(bw, 0.052, 0.055, bx, by, bz));
      }

      // Vòm miệng lò (khung gạch đỏ + khoang tối + than hồng + ngọn lửa sáng)
      placeForgePart('charcoal', box(0.31, 0.23, 0.15, 0, 0.43, 0.23));
      for (let v = 0; v < 7; v++) {
        const ang = -Math.PI * 0.46 + (v / 6) * Math.PI * 0.92;
        const archBrick = box(0.072, 0.062, 0.105, 0, 0, 0);
        archBrick.rotateZ(-ang);
        archBrick.translate(Math.sin(ang) * 0.195, 0.40 + Math.cos(ang) * 0.165, 0.27);
        placeForgePart(v % 2 === 0 ? 'ceramic' : 'stoneWarm', archBrick);
      }
      placeForgePart('ember', box(0.24, 0.075, 0.13, 0, 0.37, 0.24));
      for (const [lx, h, lz] of [[-0.06, 0.11, 0.24], [0.01, 0.15, 0.23], [0.07, 0.10, 0.25]]) {
        placeForgePart('ember', cone(0.045, h, 5, lx, 0.40 + h / 2, lz));
      }

      // Cổ ống khói vuông + vành loe trên đỉnh + lõi tối
      const chimY = 0.32 + hoodH;
      placeForgePart('stoneWarm', box(0.25, 0.22, 0.25, 0, chimY + 0.10, -0.04));
      placeForgePart('stonePale', box(0.32, 0.08, 0.32, 0, chimY + 0.23, -0.04));
      placeForgePart('charcoal', box(0.20, 0.05, 0.20, 0, chimY + 0.26, -0.04));

      // 4. BỄ THỔI GIÓ XẾP NẾP (bên trái-trước lò: (-0.88, floorY, -0.14))
      const belRot = 0.45;
      const placeBellows = (m: MaterialKey, g: THREE.BufferGeometry) => {
        g.rotateY(belRot);
        g.translate(-0.88, floorY, -0.14);
        push(m, g);
      };
      placeBellows('woodDark', box(0.11, 0.11, 0.13, 0, 0.055, 0.06));
      for (let f = 0; f < 3; f++) {
        const fy = 0.11 + f * 0.054;
        const sc = 1 - f * 0.06;
        const fold = new THREE.CylinderGeometry(0.135 * sc, 0.155 * sc, 0.046, 6);
        fold.scale(0.85, 1, 1.35);
        fold.translate(0, fy, 0);
        placeBellows(f % 2 === 0 ? 'sack' : 'thatchDark', fold);
      }
      const topBoard = new THREE.CylinderGeometry(0.125, 0.125, 0.026, 6);
      topBoard.scale(0.85, 1, 1.45);
      topBoard.rotateX(0.16);
      topBoard.translate(0, 0.255, -0.02);
      placeBellows('woodLight', topBoard);
      for (const hx of [-0.042, 0.042]) {
        const handle = cyl(0.014, 0.017, 0.21, 5, 0, 0, 0);
        handle.rotateX(-0.35);
        handle.translate(hx, 0.33, 0.17);
        placeBellows('wood', handle);
      }
      const nozzle = cyl(0.018, 0.035, 0.22, 6, 0, 0, 0);
      nozzle.rotateX(Math.PI / 2);
      nozzle.translate(0, 0.15, -0.25);
      placeBellows('iron', nozzle);

      // 5. GỐC CÂY LỚN & ĐE SẮT CÓ SỪNG + BÚA RÈN (trung tâm sân: (0.04, floorY, -0.14))
      const ax = 0.04;
      const az = -0.14;
      push('wood', cyl(0.165, 0.215, 0.32, 8, ax, floorY + 0.16, az));
      push('woodLight', cyl(0.16, 0.16, 0.02, 8, ax, floorY + 0.32, az));
      for (let r = 0; r < 5; r++) {
        const ra = (r / 5) * Math.PI * 2 + 0.3;
        const root = box(0.075, 0.11, 0.15, 0, 0, 0);
        root.rotateX(0.32);
        root.rotateY(ra);
        root.translate(ax + Math.sin(ra) * 0.175, floorY + 0.055, az + Math.cos(ra) * 0.175);
        push('woodDark', root);
      }

      const anvRot = -0.35;
      const placeAnvil = (m: MaterialKey, g: THREE.BufferGeometry) => {
        g.rotateY(anvRot);
        g.translate(ax, floorY + 0.33, az);
        push(m, g);
      };
      placeAnvil('iron', box(0.27, 0.06, 0.155, 0, 0.03, 0)); // Chân đe
      placeAnvil('iron', box(0.155, 0.11, 0.105, 0, 0.105, 0)); // Eo đe
      placeAnvil('steel', box(0.31, 0.092, 0.145, 0.02, 0.195, 0)); // Mặt đe phẳng
      const horn = new THREE.ConeGeometry(0.066, 0.21, 6);
      horn.rotateZ(Math.PI / 2);
      horn.translate(-0.21, 0.20, 0);
      placeAnvil('steel', horn);
      const hmHandle = cyl(0.014, 0.016, 0.25, 5, 0, 0, 0);
      hmHandle.rotateZ(Math.PI / 2);
      hmHandle.rotateY(0.45);
      hmHandle.translate(0.06, 0.26, 0.02);
      placeAnvil('wood', hmHandle);
      const hmHead = box(0.062, 0.048, 0.09, 0, 0, 0);
      hmHead.rotateY(0.45);
      hmHead.translate(-0.04, 0.27, -0.02);
      placeAnvil('iron', hmHead);

      // 6. CỤM TƯỜNG SAU-PHẢI: ĐỐNG CỦI, KHIÊN GỖ VIỀN SẮT & KIẾM DỰNG TỰA TƯỜNG
      for (let i = 0; i < 6; i++) {
        const log = cyl(0.034, 0.038, 0.26, 6, 0, 0, 0);
        log.rotateX(Math.PI / 2 - 0.12);
        log.rotateY(0.35 + (i % 2) * 0.15);
        log.translate(-0.34 + (i % 3) * 0.072, floorY + 0.038 + Math.floor(i / 3) * 0.062, -0.95);
        push(i % 2 === 0 ? 'woodDark' : 'wood', log);
      }

      const addWallShield = (sx: number, sz: number) => {
        const body = createHeaterShieldGeo(0.23, 0.29, 0.028);
        body.rotateX(-0.22);
        body.translate(sx, floorY + 0.175, sz);
        push('wood', body);
        const rim = createHeaterShieldGeo(0.26, 0.32, 0.016);
        rim.rotateX(-0.22);
        rim.translate(sx, floorY + 0.175, sz - 0.012);
        push('iron', rim);
        push('steel', rockChunk(0.032, sx, floorY + 0.185, sz + 0.02, sx * 31));
      };
      const addWallSword = (sx: number, sz: number, tiltZ: number) => {
        const blade = box(0.04, 0.37, 0.015, 0, 0.215, 0);
        const guard = box(0.135, 0.024, 0.026, 0, 0.41, 0);
        const hilt = cyl(0.014, 0.016, 0.10, 5, 0, 0.47, 0);
        for (const [mat, part] of [
          ['steel', blade],
          ['iron', guard],
          ['woodDark', hilt],
        ] as Array<[MaterialKey, THREE.BufferGeometry]>) {
          part.rotateX(-0.18);
          part.rotateZ(tiltZ);
          part.translate(sx, floorY, sz);
          push(mat, part);
        }
      };
      addWallShield(-0.04, -1.01);
      addWallSword(0.16, -1.03, -0.08);
      addWallShield(0.32, -1.01);
      addWallSword(0.49, -1.03, 0.06);

      // 7. CỤM GÓC PHẢI: THÙNG NƯỚC TÔI KIẾM + GIÁ TREO DỤNG CỤ + CHỒNG PHÔI SẮT
      const bx = 0.85;
      const bz = -0.58;
      push('wood', cyl(0.185, 0.165, 0.33, 10, bx, floorY + 0.165, bz));
      for (const hy of [0.09, 0.24]) {
        const hoop = torus(0.182, 0.013, 4, 10);
        hoop.rotateX(Math.PI / 2);
        hoop.translate(bx, floorY + hy, bz);
        push('iron', hoop);
      }
      const wDisc = new THREE.CircleGeometry(0.16, 10);
      wDisc.rotateX(-Math.PI / 2);
      wDisc.translate(bx, floorY + 0.32, bz);
      push('water', wDisc);
      push('steel', cyl(0.062, 0.052, 0.052, 8, bx - 0.02, floorY + 0.35, bz));
      const ladleHandle = cyl(0.01, 0.01, 0.23, 5, 0, 0, 0);
      ladleHandle.rotateZ(Math.PI / 2);
      ladleHandle.translate(bx + 0.095, floorY + 0.36, bz);
      push('steel', ladleHandle);

      // Giá treo dụng cụ rèn bằng gỗ (kìm sắt, búa, đục)
      const rx = 0.60;
      const rz = 0.08;
      push('woodDark', box(0.042, 0.37, 0.042, rx - 0.19, floorY + 0.185, rz));
      push('woodDark', box(0.042, 0.37, 0.042, rx + 0.19, floorY + 0.185, rz));
      push('woodDark', box(0.042, 0.038, 0.17, rx - 0.19, floorY + 0.019, rz));
      push('woodDark', box(0.042, 0.038, 0.17, rx + 0.19, floorY + 0.019, rz));
      push('wood', box(0.44, 0.038, 0.036, rx, floorY + 0.31, rz));
      push('wood', box(0.42, 0.03, 0.03, rx, floorY + 0.15, rz));
      for (let t = 0; t < 4; t++) {
        const tx = rx - 0.125 + t * 0.084;
        push('iron', box(0.022, 0.21, 0.016, tx, floorY + 0.195, rz + 0.024));
        push('steel', box(0.048, 0.03, 0.024, tx, floorY + 0.30, rz + 0.026));
      }

      // Chồng phôi thanh sắt góc phải cạnh thùng nước
      const addIngotStack = (ix: number, iz: number, rotY: number, rows: number) => {
        for (let row = 0; row < rows; row++) {
          const cols = rows - row;
          for (let c = 0; c < cols; c++) {
            const bar = box(0.31, 0.058, 0.072, 0, 0, 0);
            bar.translate(0, row * 0.058 + 0.03, (c - (cols - 1) / 2) * 0.08);
            bar.rotateY(rotY);
            bar.translate(ix, floorY, iz);
            push((row + c) % 2 === 0 ? 'steel' : 'iron', bar);
          }
        }
      };
      addIngotStack(0.93, -0.06, 0.15, tier >= 3 ? 3 : 2);

      // 8. CỤM DỌC TƯỜNG TRƯỚC-TRÁI: 2 THÙNG THAN, CHỒNG PHÔI THÉP & ĐỐNG QUẶNG
      const addCoalCrate = (cx: number, cz: number, w: number, h: number, d: number, seed: number) => {
        push('wood', box(w, h, 0.032, cx, floorY + h / 2, cz - d / 2));
        push('wood', box(w, h, 0.032, cx, floorY + h / 2, cz + d / 2));
        push('woodDark', box(0.032, h, d, cx - w / 2, floorY + h / 2, cz));
        push('woodDark', box(0.032, h, d, cx + w / 2, floorY + h / 2, cz));
        push('woodDark', box(w - 0.04, 0.03, d - 0.04, cx, floorY + 0.02, cz));
        for (let k = 0; k < 7; k++) {
          const kx = cx + (hash01(seed + k * 3.1) - 0.5) * (w * 0.62);
          const kz = cz + (hash01(seed + k * 7.3) - 0.5) * (d * 0.62);
          const ky = floorY + h * 0.62 + hash01(seed + k * 11.7) * 0.055;
          push('charcoal', rockChunk(0.044 + hash01(seed + k * 5.3) * 0.018, kx, ky, kz, seed + k * 19));
        }
      };
      addCoalCrate(-0.90, 0.42, 0.33, 0.23, 0.31, 101);
      addCoalCrate(-0.55, 0.86, 0.31, 0.19, 0.29, 202);

      addIngotStack(-0.08, 0.91, Math.PI / 2 - 0.06, 3);

      const addOrePile = (ox: number, oz: number, matA: MaterialKey, matB: MaterialKey, count: number, seed: number) => {
        for (let k = 0; k < count; k++) {
          const ang = hash01(seed + k * 4.7) * Math.PI * 2;
          const dist = hash01(seed + k * 8.3) * 0.135;
          const r = 0.028 + hash01(seed + k * 12.1) * 0.018;
          const py = floorY + r * 0.7 + (dist < 0.06 ? 0.032 : 0);
          push(k % 3 === 0 ? matB : matA, rockChunk(r, ox + Math.cos(ang) * dist, py, oz + Math.sin(ang) * dist, seed + k * 23));
        }
      };
      addOrePile(0.34, 0.93, 'iron', 'steel', 8, 301);
      addOrePile(0.75, 0.93, 'ceramic', 'charcoal', 10, 401);
      addOrePile(0.38, 0.43, 'ceramic', 'earthDark', 7, 501);
      addOrePile(-0.24, -0.65, 'ceramic', 'charcoal', 6, 601);
      addOrePile(-0.08, 0.28, 'charcoal', 'stoneDark', 4, 701);

      // Cột đèn lồng sân phải lộ thiên cho Lò Rèn (tránh xa bể đá, giá dụng cụ & chồng sắt)
      addVietnameseLantern(1.06, floorY + 0.82, 0.56, 0.86, 'pole', floorY, 0.10);

      } else if (tier === 2) {
        // CẤP 2 (KIẾN TRÚC ĐỘC LẬP): XƯỞNG RÈN CÓ MÁI NGÓI 2 DỐC HỞ SƯỜN + ỐNG KHÓI ĐÁ CAO + BỂ TÔI THÉP
        push('earthDark', createOrganicEarthMound(2.84, 2.84, 0.08, 17.3).translate(0, 0.02, 0));
        push('stoneDark', rbox(2.58, 0.10, 2.58, 0.016, 0, 0.11, 0));
        push('stoneWarm', rbox(2.44, 0.035, 2.44, 0.01, 0, 0.165, 0));

        // Bếp lò đá xanh & ống khói cao vươn hẳn lên trên mái ngói (góc Tây Bắc: (-0.82, y, -0.78))
        push('stoneDark', rbox(0.84, 0.62, 0.78, 0.02, -0.82, 0.49, -0.78));
        push('stone', rbox(0.74, 0.46, 0.68, 0.018, -0.82, 0.96, -0.78));
        push('stoneDark', rbox(0.46, 0.96, 0.46, 0.016, -0.86, 1.56, -0.86));
        push('stonePale', rbox(0.54, 0.08, 0.54, 0.012, -0.86, 2.06, -0.86));
        // Cửa lò rực hồng than đỏ hướng ra sân rèn
        push('charcoal', box(0.40, 0.24, 0.12, -0.82, 0.52, -0.38));
        push('ember', box(0.32, 0.18, 0.14, -0.82, 0.50, -0.37));
        // Bễ gỗ thổi lò đặt gọn cạnh bếp
        push('woodWarm', rbox(0.38, 0.20, 0.28, 0.012, -0.22, 0.28, -0.86));
        push('woodDark', rbox(0.32, 0.04, 0.26, 0.008, -0.22, 0.40, -0.86));

        // 4 cột gỗ lim chống mái xưởng rèn 2 dốc lợp ngói 3D thoáng 3 mặt (tâm (0.04, y, -0.28))
        for (const [px, pz] of [[-1.08, -1.04], [1.06, -1.04], [-1.08, 0.36], [1.06, 0.36]] as const) {
          push('woodDark', cyl(0.05, 0.058, 1.06, 7, px, 0.71, pz));
        }
        for (const gx of [-1.06, 1.04]) {
          const fg = extrudeGableTriangle(1.42, 0.46, 0.05);
          fg.rotateY(Math.PI / 2);
          fg.translate(gx, 1.46, -0.34);
          push('woodWarm', fg);
        }
        addVietnameseTiledRoof(2.38, 0.84, 0.84, 0.48, 0, 1.24, -0.34, {
          courses: 3,
          ribSpacing: 0.20,
          upturnedCorners: true,
        });

        // Bố trí sân làm việc tinh gọn dưới mái & trước hiên: Đe, Bể nước tôi thép, Hòm than, Giá binh khí
        addAnvilOnStump(-0.08, 0.18, -0.14, -0.25);
        push('stoneWarm', rbox(0.56, 0.24, 0.36, 0.018, 0.62, 0.30, -0.44));
        push('water', box(0.44, 0.05, 0.24, 0.62, 0.41, -0.44));
        // Hòm than gỗ bên trái
        push('woodDark', rbox(0.46, 0.24, 0.36, 0.012, -0.82, 0.30, 0.76));
        push('charcoal', rbox(0.38, 0.12, 0.28, 0.02, -0.82, 0.42, 0.76));
        // Giá trưng bày gươm giáo vừa đúc + đèn cột
        addForgeWeaponRack(0.58, 0.18, 0.78, -0.20);
        addVietnameseLantern(1.06, 0.96, 0.62, 0.84, 'pole', 0.18, 0.10);

      } else if (tier === 3) {
        // CẤP 3 (KIẾN TRÚC ĐỘC LẬP): BINH XƯỞNG LÒ ĐÔI — TƯỜNG ĐÁ CHẮN GIÓ + LÒ LUYỆN KIM ĐÔI + MÁI NGÓI 3D BỀ THẾ
        push('stoneDark', rbox(2.78, 0.14, 2.78, 0.018, 0, 0.07, 0));
        push('stone', rbox(2.64, 0.04, 2.64, 0.01, 0, 0.15, 0));

        // Tường đá chắn gió mặt hậu & vách trái
        push('stoneDark', rbox(2.36, 0.94, 0.20, 0.015, 0, 0.62, -1.08));
        push('stone', rbox(0.20, 0.94, 1.56, 0.015, -1.12, 0.62, -0.34));

        // Lò Luyện Kim Đôi dọc tường hậu (-0.54 & +0.34) với 2 miệng lửa rực & ống khói đôi vươn cao
        for (const fx of [-0.52, 0.34]) {
          push('stoneDark', rbox(0.68, 0.76, 0.56, 0.018, fx, 0.54, -0.78));
          push('stoneWarm', rbox(0.40, 1.18, 0.40, 0.015, fx, 1.52, -0.92));
          push('stonePale', rbox(0.48, 0.07, 0.48, 0.012, fx, 2.13, -0.92));
          push('charcoal', box(0.36, 0.24, 0.10, fx, 0.48, -0.49));
          push('ember', box(0.28, 0.18, 0.12, fx, 0.47, -0.48));
        }

        // Hàng cột gỗ lim mặt trước & mái ngói 3D dốc rộng che kín phân xưởng
        for (const cx of [-1.12, 0.0, 1.12]) {
          push('woodDark', cyl(0.052, 0.06, 1.08, 7, cx, 0.70, 0.38));
        }
        push('woodDark', cyl(0.052, 0.06, 1.08, 7, 1.12, 0.70, -1.04));
        push('woodDark', rbox(2.38, 0.10, 0.11, 0.012, 0, 1.22, 0.38));
        for (const gx of [-1.10, 1.10]) {
          const fg3 = extrudeGableTriangle(1.52, 0.52, 0.055);
          fg3.rotateY(Math.PI / 2);
          fg3.translate(gx, 1.50, -0.34);
          push('plaster', fg3);
        }
        addVietnameseTiledRoof(2.50, 0.90, 0.90, 0.54, 0, 1.24, -0.34, {
          courses: 3,
          ribSpacing: 0.20,
          upturnedCorners: true,
          goldFinials: false,
        });

        // Sân rèn trước hiên sạch thoáng: Đe chính giữa, bể nước tôi thép trái, chồng thép & giá vũ khí phải
        addAnvilOnStump(0.0, 0.17, 0.64, 0.12);
        push('stoneDark', rbox(0.58, 0.24, 0.36, 0.016, -0.78, 0.29, 0.74));
        push('water', box(0.46, 0.05, 0.24, -0.78, 0.40, 0.74));
        // Chồng phôi thép tinh luyện & giá gươm giáo
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 3 - r; c++) {
            push('steel', rbox(0.11, 0.055, 0.26, 0.008, 0.62 + c * 0.13 + r * 0.065, 0.20 + r * 0.055, 0.88));
          }
        }
        addForgeWeaponRack(0.84, 0.17, 0.06, -Math.PI / 2);
        // 2 đèn lồng treo hiên phân xưởng
        for (const lx of [-0.66, 0.66]) {
          addVietnameseLantern(lx, 1.08, 0.44, 0.82, 'hanging');
        }

      } else {
        // CẤP 4 (KIẾN TRÚC ĐỘC LẬP): CỤC TÁC KHÍ GIỚI HOÀNG THÀNH — ĐẠI XƯỞNG MÁI ĐAO 4 MẶT & THÁP LÒ CAO LUYỆN THÉP
        push('stoneDark', rbox(2.82, 0.16, 2.82, 0.018, 0, 0.08, 0));
        push('stonePale', rbox(2.74, 0.04, 2.74, 0.01, 0, 0.175, 0));

        // Tháp Lò Cao Luyện Thép đứng hiên ngang góc Tây Bắc (-0.98, y, -0.84), vươn vượt mái xưởng, chụp đồng vàng
        push('stoneDark', rbox(0.76, 0.88, 0.76, 0.02, -0.98, 0.62, -0.84));
        push('stone', rbox(0.58, 0.78, 0.58, 0.018, -0.98, 1.38, -0.84));
        push('stoneDark', rbox(0.46, 0.56, 0.46, 0.015, -0.98, 1.98, -0.84));
        push('stonePale', rbox(0.54, 0.08, 0.54, 0.012, -0.98, 2.28, -0.84));
        push('gold', rbox(0.40, 0.05, 0.40, 0.01, -0.98, 2.34, -0.84));
        // Cửa lò thép nóng chảy rực lửa
        push('charcoal', box(0.36, 0.28, 0.12, -0.98, 0.46, -0.45));
        push('ember', box(0.28, 0.20, 0.14, -0.98, 0.44, -0.44));

        // Đại Xưởng Chế Tác cột son + tường vôi hậu/hông + Hoành Phi + mái ngói 4 mặt đao cong nạm vàng
        push('plaster', rbox(1.96, 0.96, 0.18, 0.014, 0.18, 0.68, -0.96));
        push('plaster', rbox(0.18, 0.96, 1.32, 0.014, 1.10, 0.68, -0.34));
        for (const cx of [-0.62, 0.24, 1.10]) {
          push(bannerMat, cyl(0.054, 0.062, 1.06, 8, cx, 0.72, 0.34));
          push('gold', torus(0.058, 0.012, 5, 8).rotateX(Math.PI / 2).translate(cx, 1.16, 0.34));
        }
        push('woodDark', rbox(2.24, 0.10, 0.12, 0.012, 0.08, 1.24, 0.34));
        push('gold', rbox(0.76, 0.20, 0.06, 0.01, 0.24, 1.14, 0.38));
        push(bannerMat, box(0.66, 0.13, 0.07, 0.24, 1.14, 0.384));

        addVietnameseHippedRoof(2.38, 1.66, 1.06, 0.62, 0.10, 1.28, -0.32, {
          ribSpacing: 0.19,
          upturnedCorners: true,
          goldFinials: true,
        });

        // Sân chế tác trước đại xưởng: Đe rèn chính giữa, bể tôi thép đá trắng trái, giá gươm giáo tinh xảo phải
        addAnvilOnStump(0.02, 0.19, 0.72, 0.08);
        push('stonePale', rbox(0.56, 0.24, 0.36, 0.016, -0.78, 0.31, 0.80));
        push('water', box(0.44, 0.05, 0.24, -0.78, 0.42, 0.80));
        addForgeWeaponRack(0.76, 0.19, 0.82, -0.18);
        // 2 đèn lồng treo hiên đại xưởng + cờ hiệu Cục Tác Khí Giới góc Đông Bắc
        for (const lx of [-0.36, 0.78]) {
          addVietnameseLantern(lx, 1.10, 0.42, 0.82, 'hanging');
        }
        push('woodDark', cyl(0.032, 0.038, 1.82, 6, 1.20, 1.08, -1.04));
        push(bannerMat, box(0.44, 0.28, 0.032, 0.98, 1.80, -1.04));
        push('gold', sphere(0.056, 1.20, 2.02, -1.04));
      }
      break;
    }

    case 'food_storage': {
      // === 3×3 KHO LƯƠNG: CẤP 1 NHÀ SÀN MÁI TRANH (GIỮ NGUYÊN) -> CẤP 2 KHO THÓC ĐẾ ĐÁ MÁI NGÓI -> CẤP 3 THÁI THƯƠNG MÁI ĐAO 4 MẶT ===
      const addGrainSack = (sx: number, baseY: number, sz: number, rotY = 0, sc = 1) => {
        const s = new THREE.SphereGeometry(0.145 * sc, 7, 5);
        s.scale(1.1, 0.72, 0.88);
        s.rotateY(rotY);
        s.translate(sx, baseY + 0.095 * sc, sz);
        push('sack', s);
        const knot = cone(0.05 * sc, 0.06 * sc, 6, sx, baseY + 0.185 * sc, sz);
        push('bambooDry', knot);
      };

      if (tier === 1) {
      const gCenterZ = -0.22;
      const deckY = 0.56;
      const wallH = 0.78;
      const eaveY = deckY + wallH; // 1.34
      const roofSlope = 0.62;
      const woodTones: MaterialKey[] = ['wood', 'woodLight', 'woodWarm'];
      const pickFoodWood = (seed: number): MaterialKey =>
        woodTones[Math.floor(hash01(seed) * woodTones.length) % woodTones.length];
      const thatchTones: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft'];
      const pickFoodThatch = (seed: number): MaterialKey =>
        thatchTones[Math.floor(hash01(seed) * thatchTones.length) % thatchTones.length];

      // 1. Nền đất nện hữu cơ & đá chèn góc
      push('earthDark', createOrganicEarthMound(2.76, 2.76, 0.11, 8.4));
      push('earth', createOrganicEarthMound(2.46, 2.46, 0.09, 12.1));
      for (const [rx, rz, sd] of [
        [-1.24, -1.22, 3.1],
        [1.22, -1.20, 7.4],
        [-1.22, 1.22, 11.7],
        [1.24, 1.20, 15.2],
      ] as Array<[number, number, number]>) {
        const rock = new THREE.IcosahedronGeometry(0.11 + hash01(sd) * 0.03, 0);
        rock.scale(1.2, 0.65, 1.05);
        rock.rotateY(hash01(sd + 2) * Math.PI);
        rock.translate(rx, 0.055, rz);
        push(hash01(sd + 5) > 0.5 ? 'stoneWarm' : 'stone', rock);
      }

      // 2. Chân sàn: 6 cột gỗ tròn kê đá chân tảng chống ẩm + dầm + sàn ván gỗ
      for (const sx of [-0.76, 0, 0.76]) {
        for (const sz of [-0.88, 0.44]) {
          const plinth = createStonePlinthLathe();
          plinth.scale(0.78, 0.78, 0.78);
          plinth.translate(sx, 0.04, sz);
          push((sx + sz) > 0 ? 'stoneWarm' : 'stone', plinth);
          push('woodDark', cyl(0.064, 0.074, 0.42, 7, sx, 0.34, sz));
        }
      }
      // Dầm ngang & dầm dọc đỡ sàn
      for (const sz of [-0.88, -0.22, 0.44]) {
        push('woodDark', rbox(1.88, 0.08, 0.1, 0.015, 0, 0.50, sz));
      }
      for (const sx of [-0.76, 0, 0.76]) {
        push('woodDark', rbox(0.09, 0.075, 1.62, 0.015, sx, 0.50, -0.14));
      }
      // Mặt sàn ván gỗ (nhô nhẹ ra phía trước z = 0.58 làm hiên hẹp đón cầu thang)
      const deckPlanks = 11;
      for (let i = 0; i < deckPlanks; i++) {
        const px = -0.92 + i * (1.84 / (deckPlanks - 1));
        const pLen = Math.abs(px) < 0.45 ? 1.62 : 1.46;
        const pCenterZ = Math.abs(px) < 0.45 ? -0.15 : -0.23;
        push(pickFoodWood(i * 13.7 + 2), rbox(0.152, 0.055, pLen, 0.01, px, deckY, pCenterZ));
      }

      // 3. Thân kho gỗ mộc: khung cột, vách ván dọc, nẹp ngang & ô nan tre thoáng khí
      for (const cx of [-0.82, 0.82]) {
        for (const cz of [-0.84, 0.40]) {
          push('woodDark', rbox(0.10, wallH + 0.04, 0.10, 0.018, cx, deckY + wallH / 2, cz));
        }
      }
      for (const dx of [-0.34, 0.34]) {
        push('woodDark', rbox(0.085, wallH, 0.09, 0.015, dx, deckY + wallH / 2, 0.40));
      }
      // Xà chân & xà mái
      push('woodDark', rbox(1.74, 0.07, 0.09, 0.015, 0, deckY + 0.04, -0.84));
      push('woodDark', rbox(1.74, 0.07, 0.09, 0.015, 0, eaveY - 0.02, -0.84));
      push('woodDark', rbox(1.74, 0.07, 0.09, 0.015, 0, eaveY - 0.02, 0.40));
      for (const sx of [-0.82, 0.82]) {
        push('woodDark', rbox(0.09, 0.07, 1.34, 0.015, sx, deckY + 0.04, gCenterZ));
        push('woodDark', rbox(0.09, 0.07, 1.34, 0.015, sx, eaveY - 0.02, gCenterZ));
      }

      // Vách sau & mặt trước (hai bên cửa) ghép ván dọc
      const fbPlanks = 12;
      for (let i = 0; i < fbPlanks; i++) {
        const px = -0.75 + i * (1.50 / (fbPlanks - 1));
        const jitter = (hash01(i * 11.3) - 0.5) * 0.018;
        push(pickFoodWood(i * 19.1 + 5), rbox(0.125, wallH - 0.06, 0.06, 0.008, px, deckY + wallH / 2, -0.84 + jitter));

        const inDoor = Math.abs(px) < 0.32;
        if (!inDoor) {
          // Vách trước: phần dưới kín, phần trên có ô nan tre thoáng khí
          push(pickFoodWood(i * 23.7 + 9), rbox(0.125, 0.48, 0.06, 0.008, px, deckY + 0.25, 0.40 + jitter));
          push('earthDark', box(0.13, 0.20, 0.045, px, deckY + 0.59, 0.40));
          push('bamboo', createBambooCulmLathe(0.014, 0.21, 2).translate(px, deckY + 0.49, 0.415));
          push(pickFoodWood(i * 7.9 + 1), rbox(0.125, 0.09, 0.06, 0.008, px, eaveY - 0.06, 0.40));
        } else {
          push('woodDark', rbox(0.125, 0.14, 0.07, 0.008, px, eaveY - 0.09, 0.40));
        }
      }

      // Vách 2 bên hông ghép ván dọc + ô nan tre thoáng khí trên cao
      const sidePlanks = 9;
      for (let i = 0; i < sidePlanks; i++) {
        const pz = -0.76 + i * (1.08 / (sidePlanks - 1));
        const inVent = Math.abs(pz - gCenterZ) < 0.32;
        for (const sx of [-0.82, 0.82]) {
          const jitter = (hash01(i * 17.3 + sx) - 0.5) * 0.016;
          if (inVent) {
            push(pickFoodWood(i * 29.3 + sx), rbox(0.06, 0.48, 0.12, 0.008, sx + jitter, deckY + 0.25, pz));
            push('earthDark', box(0.045, 0.20, 0.125, sx, deckY + 0.59, pz));
            push('bamboo', createBambooCulmLathe(0.014, 0.21, 2).translate(sx + (sx > 0 ? 0.015 : -0.015), deckY + 0.49, pz));
            push(pickFoodWood(i * 11.1 + sx), rbox(0.06, 0.09, 0.12, 0.008, sx, eaveY - 0.06, pz));
          } else {
            push(pickFoodWood(i * 31.7 + sx), rbox(0.06, wallH - 0.06, 0.12, 0.008, sx + jitter, deckY + wallH / 2, pz));
          }
        }
      }
      // Nẹp gỗ ngang giữ vách
      push('woodDark', rbox(1.68, 0.045, 0.03, 0.008, 0, deckY + 0.46, -0.87));
      for (const sx of [-0.85, 0.85]) {
        push('woodDark', rbox(0.03, 0.045, 1.24, 0.008, sx, deckY + 0.46, gCenterZ));
      }

      // Cửa kho 2 cánh gỗ mộc + then cài ngang + bản lề sắt nhỏ
      push('woodWarm', rbox(0.28, 0.62, 0.055, 0.01, -0.15, deckY + 0.33, 0.39));
      push('woodLight', rbox(0.28, 0.62, 0.055, 0.01, 0.15, deckY + 0.33, 0.39));
      push('woodDark', rbox(0.46, 0.055, 0.04, 0.008, 0, deckY + 0.32, 0.425));
      for (const hy of [deckY + 0.18, deckY + 0.48]) {
        push('iron', box(0.08, 0.032, 0.025, -0.26, hy, 0.42));
        push('iron', box(0.08, 0.032, 0.025, 0.26, hy, 0.42));
      }

      // 4. Mái Kho Lương: Cấp 1 Mái Tranh nhiều lớp <-> Cấp 2+ Mái Ngói 3D thực sự (không chồng ngói lên rơm)
      for (const gx of [-0.81, 0.81]) {
        const gable = extrudeGableTriangle(1.30, 0.72, 0.065);
        gable.rotateY(Math.PI / 2);
        gable.translate(gx, eaveY + 0.35, gCenterZ);
        push(tier >= 2 ? 'plaster' : 'woodWarm', gable);
      }

      if (tier === 1) {
        // Đòn nóc & đòn tay nhô nhẹ hai đầu hồi
        push('woodDark', cyl(0.04, 0.04, 2.04, 7, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, eaveY + 0.72, gCenterZ));
        for (const ez of [-0.90, 0.46]) {
          push('woodDark', cyl(0.032, 0.032, 1.96, 6, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, eaveY + 0.01, ez));
        }
        // Tấm lót mái chống lọt sáng
        const backSlopeF = box(2.04, 0.04, 0.96, 0, 0, 0);
        backSlopeF.rotateX(roofSlope);
        backSlopeF.translate(0, eaveY + 0.34, gCenterZ + 0.38);
        push('thatchDark', backSlopeF);
        const backSlopeB = box(2.04, 0.04, 0.96, 0, 0, 0);
        backSlopeB.rotateX(-roofSlope);
        backSlopeB.translate(0, eaveY + 0.34, gCenterZ - 0.38);
        push('thatchDark', backSlopeB);

        // 4 lớp tán tranh lợp so le
        for (let layer = 0; layer < 4; layer++) {
          const t = layer / 3;
          const yPos = eaveY + 0.07 + t * 0.56;
          const zOff = 0.68 - t * 0.49;
          const cols = 9;
          const totalW = 2.08 - t * 0.08;
          const bundleW = totalW / cols + 0.035;

          for (let c = 0; c < cols; c++) {
            const seedF = layer * 97 + c * 19.3;
            const seedB = layer * 131 + c * 23.7;
            const bx = -totalW / 2 + (c + 0.5) * (totalW / cols) + (hash01(seedF) - 0.5) * 0.024;
            const staggerY = (hash01(seedF + 1) - 0.5) * 0.018;
            const tiltZ = (hash01(seedF + 2) - 0.5) * 0.06;
            const lenScale = 0.94 + hash01(seedF + 3) * 0.14;

            const bundleF = createThatchBundle(bundleW, 0.38 * lenScale, 0.055);
            bundleF.rotateZ(tiltZ);
            bundleF.rotateX(roofSlope);
            bundleF.translate(bx, yPos + staggerY, gCenterZ + zOff);
            push(pickFoodThatch(seedF + 5), bundleF);

            const bundleB = createThatchBundle(bundleW, 0.38 * lenScale, 0.055);
            bundleB.rotateY(Math.PI);
            bundleB.rotateZ(-tiltZ);
            bundleB.rotateX(-roofSlope);
            bundleB.translate(bx, yPos + staggerY, gCenterZ - zOff);
            push(pickFoodThatch(seedB + 7), bundleB);
          }
        }

        // Sống nóc bện rơm & kẹp tre chữ X giữ nóc mái tranh
        push('thatchDark', createBraidedRidgeTube(1.98, 0).translate(0, eaveY + 0.74, gCenterZ));
        push('thatchDark', createBraidedRidgeTube(1.98, Math.PI).translate(0, eaveY + 0.74, gCenterZ));
        for (const rx of [-0.72, -0.24, 0.24, 0.72]) {
          for (const sgn of [-1, 1]) {
            const peg = cyl(0.012, 0.012, 0.22, 5, 0, 0, 0);
            peg.rotateX(sgn * 0.58);
            peg.translate(rx, eaveY + 0.77, gCenterZ + sgn * 0.04);
            push('bambooDry', peg);
          }
        }
      } else {
        // Cấp 2+: Mái ngói 3D dốc rõ từng hàng ngói ống & ngói diềm
        addVietnameseTiledRoof(2.14, 0.88, 0.84, 0.70, 0, eaveY - 0.02, gCenterZ, {
          courses: 3,
          ribSpacing: 0.20,
          upturnedCorners: tier >= 3,
          goldFinials: tier >= 3,
        });
      }

      // 5. Cầu thang gỗ mộc dẫn lên hiên kho
      const ladderSlope = -0.46;
      for (const lx of [-0.20, 0.20]) {
        const rail = rbox(0.055, 0.62, 0.065, 0.01, 0, 0, 0);
        rail.rotateX(ladderSlope);
        rail.translate(lx, 0.31, 0.74);
        push('woodDark', rail);
      }
      for (let step = 0; step < 4; step++) {
        const st = step / 3;
        const tread = rbox(0.42, 0.04, 0.08, 0.008, 0, 0, 0);
        tread.rotateX(ladderSlope);
        tread.translate(0, 0.14 + st * 0.36, 0.83 - st * 0.18);
        push('woodLight', tread);
      }

      // 6. Tiểu cảnh sân trước: bao tải gạo buộc miệng, thúng lúa vàng, nong phơi thóc & lu sành
      const addRiceSack = (sx: number, sy: number, sz: number, rotY: number, scale = 1) => {
        const body = new THREE.SphereGeometry(0.145 * scale, 8, 6);
        body.scale(1.12, 0.74, 0.92);
        body.rotateY(rotY);
        body.translate(sx, sy, sz);
        push('sack', body);
        const neck = cone(0.06 * scale, 0.07 * scale, 7, sx, sy + 0.10 * scale, sz);
        push('sack', neck);
        const twine = torus(0.042 * scale, 0.01 * scale, 5, 10);
        twine.rotateX(Math.PI / 2);
        twine.translate(sx, sy + 0.085 * scale, sz);
        push('woodDark', twine);
      };
      addRiceSack(-0.88, 0.13, 0.94, 0.35, 1.05);
      addRiceSack(-0.62, 0.13, 0.98, -0.42, 1.0);
      addRiceSack(-0.76, 0.13, 0.72, 0.85, 0.96);
      addRiceSack(-0.75, 0.27, 0.88, 0.15, 0.92);

      // 2 thúng tre đan đầy ắp thóc vàng
      for (const [bx, bz, sc] of [[-0.44, 1.08, 0.95], [0.52, 0.96, 1.05]] as Array<[number, number, number]>) {
        const basket = createBambooBasketLathe(0.18 * sc, 0.12 * sc, 0.17 * sc);
        basket.translate(bx, 0.06, bz);
        push('bambooDry', basket);
        const grain = new THREE.SphereGeometry(0.155 * sc, 8, 5);
        grain.scale(1.0, 0.42, 1.0);
        grain.translate(bx, 0.06 + 0.16 * sc, bz);
        push('grain', grain);
      }

      // Nong phơi thóc tròn đặt trên kệ gỗ thấp bên phải sân
      push('woodDark', rbox(0.46, 0.04, 0.05, 0.008, 0.92, 0.11, 0.88));
      push('woodDark', rbox(0.05, 0.04, 0.46, 0.008, 0.92, 0.11, 0.88));
      const trayRim = torus(0.24, 0.02, 6, 16);
      trayRim.rotateX(Math.PI / 2);
      trayRim.translate(0.92, 0.145, 0.88);
      push('bambooDry', trayRim);
      push('grain', cyl(0.22, 0.22, 0.025, 12, 0.92, 0.135, 0.88));

      // Lu sành đựng gạo góc phải & cột đèn lồng sân trước soi kho lương (nằm hẳn ngoài mái hiên & thúng lúa)
      const jar = createCeramicJarLathe(0.13, 0.26);
      jar.translate(1.12, 0.05, 0.44);
      push('ceramic', jar);
      push('woodDark', cyl(0.10, 0.11, 0.035, 8, 1.12, 0.32, 0.44));
      addVietnameseLantern(0.18, 0.88, 1.18, 0.86, 'pole', 0.06, 0.14);

      } else if (tier === 2) {
        // CẤP 2 (KIẾN TRÚC ĐỘC LẬP): KHO THÓC ĐẾ ĐÁ THOÁNG KHÍ & MÁI NGÓI 2 DỐC 3D
        push('earthDark', createOrganicEarthMound(2.84, 2.84, 0.08, 8.4).translate(0, 0.02, 0));
        push('stoneDark', rbox(2.58, 0.08, 2.58, 0.015, 0, 0.10, 0));
        push('stoneWarm', rbox(2.44, 0.035, 2.44, 0.01, 0, 0.145, 0));

        // Nền đá kê cao chống ẩm có lỗ thoáng khí gầm kho + 2 bậc đá gọn
        const gz = -0.28;
        push('stoneDark', rbox(2.02, 0.30, 1.44, 0.016, 0, 0.30, gz));
        push('stonePale', rbox(2.08, 0.04, 1.50, 0.01, 0, 0.46, gz));
        for (const vx of [-0.62, 0.62]) {
          push('earthDark', box(0.28, 0.12, 1.46, vx, 0.30, gz));
        }
        push('stonePale', rbox(0.76, 0.12, 0.22, 0.012, 0, 0.36, 0.52));
        push('stoneWarm', rbox(0.84, 0.10, 0.22, 0.012, 0, 0.22, 0.70));

        // Thân kho tường vôi kem + khung gỗ lim + cửa kho 2 cánh nẹp sắt + ô thông gió tre trên cao
        push('plaster', rbox(1.86, 0.78, 1.28, 0.014, 0, 0.86, gz));
        for (const cx of [-0.93, -0.34, 0.34, 0.93]) {
          push('woodDark', rbox(0.09, 0.80, 0.09, 0.012, cx, 0.86, gz + 0.64));
          push('woodDark', rbox(0.09, 0.80, 0.09, 0.012, cx, 0.86, gz - 0.64));
        }
        // Cửa kho gỗ 2 cánh nẹp sắt
        push('woodDark', rbox(0.62, 0.66, 0.07, 0.01, 0, 0.80, gz + 0.65));
        push('woodWarm', box(0.52, 0.58, 0.08, 0, 0.80, gz + 0.654));
        push('iron', box(0.56, 0.045, 0.09, 0, 0.94, gz + 0.656));
        push('iron', box(0.56, 0.045, 0.09, 0, 0.66, gz + 0.656));
        // Cửa thông gió nan tre 2 bên cửa & 2 mặt hông
        for (const wx of [-0.64, 0.64]) {
          push('woodDark', rbox(0.36, 0.24, 0.07, 0.008, wx, 1.02, gz + 0.65));
          push('earthDark', box(0.28, 0.16, 0.08, wx, 1.02, gz + 0.65));
        }
        for (const sx of [-0.94, 0.94]) {
          push('woodDark', rbox(0.07, 0.28, 0.58, 0.008, sx, 0.98, gz));
          push('earthDark', box(0.08, 0.20, 0.48, sx, 0.98, gz));
        }

        // Hồi & Mái ngói 2 dốc 3D cổ truyền sắc nét
        for (const gx of [-0.92, 0.92]) {
          const gg = extrudeGableTriangle(1.32, 0.54, 0.055);
          gg.rotateY(Math.PI / 2);
          gg.translate(gx, 1.52, gz);
          push('plaster', gg);
        }
        addVietnameseTiledRoof(2.26, 0.84, 0.84, 0.56, 0, 1.24, gz, {
          courses: 3,
          ribSpacing: 0.20,
          upturnedCorners: true,
        });

        // Sân bốc dỡ lương phía trước tinh gọn: kệ gỗ 3 bao thóc trái + thúng gạo ('grain') phải + đèn cột
        push('woodDark', rbox(0.56, 0.05, 0.38, 0.01, -0.78, 0.18, 0.86));
        addGrainSack(-0.88, 0.20, 0.86, 0.15, 0.92);
        addGrainSack(-0.68, 0.20, 0.86, -0.20, 0.90);
        addGrainSack(-0.78, 0.34, 0.86, 0.08, 0.84);

        push('bambooDry', createBambooBasketLathe(0.18, 0.12, 0.15).translate(0.72, 0.16, 0.82));
        push('grain', cone(0.16, 0.07, 8, 0.72, 0.32, 0.82));
        push('ceramic', createCeramicJarLathe(0.11, 0.24).translate(1.04, 0.16, 0.52));
        addVietnameseLantern(0.96, 0.88, 0.98, 0.84, 'pole', 0.16, 0.10);

      } else {
        // CẤP 3 (KIẾN TRÚC ĐỘC LẬP): THÁI THƯƠNG ĐẠI KHO LƯƠNG MÁI ĐAO 4 MẶT & XE THỒ TIẾP TẾ
        push('stoneDark', rbox(2.80, 0.14, 2.80, 0.018, 0, 0.07, 0));
        push('stonePale', rbox(2.70, 0.04, 2.70, 0.01, 0, 0.155, 0));

        // Bệ đá thông gió cao + bậc tam cấp rộng
        const gz = -0.26;
        push('stoneDark', rbox(2.24, 0.34, 1.56, 0.018, 0, 0.34, gz));
        push('stonePale', rbox(2.30, 0.045, 1.62, 0.01, 0, 0.52, gz));
        for (const vx of [-0.72, 0.72]) {
          push('earthDark', box(0.30, 0.12, 1.58, vx, 0.34, gz));
        }
        for (let st = 0; st < 3; st++) {
          push('stonePale', rbox(0.86, 0.10, 0.18, 0.01, 0, 0.44 - st * 0.11, 0.56 + st * 0.16));
        }

        // Thân Đại Kho Lương có hiên 4 cột sơn son + tường vôi khung gỗ + cửa kho sơn son khóa đồng + Hoành Phi
        push('plaster', rbox(1.94, 0.80, 1.08, 0.014, 0, 0.94, gz - 0.16));
        for (const cx of [-0.98, -0.36, 0.36, 0.98]) {
          push(bannerMat, cyl(0.048, 0.056, 0.84, 7, cx, 0.95, gz + 0.68));
          push('gold', torus(0.052, 0.011, 5, 8).rotateX(Math.PI / 2).translate(cx, 1.29, gz + 0.68));
        }
        for (const cx of [-0.98, 0.98]) {
          push('woodDark', cyl(0.048, 0.054, 0.84, 7, cx, 0.95, gz - 0.70));
        }
        push('woodDark', rbox(2.12, 0.09, 0.10, 0.012, 0, 1.35, gz + 0.68));
        // Cửa Đại Kho & Hoành Phi Thái Thương
        push('woodDark', rbox(0.68, 0.68, 0.07, 0.01, 0, 0.88, gz + 0.38));
        for (const dx of [-0.15, 0.15]) {
          push(bannerMat, box(0.26, 0.58, 0.08, dx, 0.88, gz + 0.385));
        }
        push('gold', box(0.08, 0.08, 0.04, 0, 0.88, gz + 0.43));
        push('gold', rbox(0.76, 0.20, 0.06, 0.01, 0, 1.24, gz + 0.70));
        push(bannerMat, box(0.66, 0.13, 0.07, 0, 1.24, gz + 0.704));

        // Mái ngói 4 mặt đao cong nạm vàng đỉnh nóc
        addVietnameseHippedRoof(2.50, 1.78, 1.14, 0.64, 0, 1.36, gz, {
          ribSpacing: 0.19,
          upturnedCorners: true,
          goldFinials: true,
        });
        for (const lx of [-0.56, 0.56]) {
          addVietnameseLantern(lx, 1.18, 0.48, 0.78, 'hanging');
        }

        // Xe thồ chở lương 2 bánh gỗ bên trái sân + chồng bao thóc & cờ tiếp tế bên phải
        const cx = -0.84;
        const cz = 0.92;
        push('woodDark', rbox(0.42, 0.08, 0.56, 0.01, cx, 0.29, cz));
        for (const wx of [cx - 0.24, cx + 0.24]) {
          const rim = torus(0.15, 0.018, 5, 12);
          rim.rotateY(Math.PI / 2);
          rim.translate(wx, 0.28, cz);
          push('woodDark', rim);
          push('woodWarm', cyl(0.03, 0.03, 0.05, 6, wx, 0.28, cz).rotateZ(Math.PI / 2));
        }
        for (const sx of [cx - 0.14, cx + 0.14]) {
          push('woodDark', rbox(0.035, 0.035, 0.34, 0.006, sx, 0.29, cz + 0.40));
        }
        addGrainSack(cx, 0.33, cz - 0.08, 0.15, 0.82);
        addGrainSack(cx, 0.33, cz + 0.10, -0.22, 0.80);

        // Chồng bao thóc + lu gốm bên phải + cờ hiệu tiếp tế
        push('woodDark', rbox(0.48, 0.05, 0.34, 0.01, 0.74, 0.20, 0.92));
        addGrainSack(0.64, 0.22, 0.92, 0.1, 0.85);
        addGrainSack(0.84, 0.22, 0.92, -0.15, 0.85);
        push('woodDark', cyl(0.032, 0.038, 1.72, 6, 1.18, 1.02, 1.08));
        push(bannerMat, box(0.42, 0.28, 0.032, 0.97, 1.70, 1.08));
        push('gold', sphere(0.054, 1.18, 1.90, 1.08));
      }
      break;
    }

    case 'armory': {
      // === 3×3 KHO BẠC & QUÂN NHU: CẤP 1 GỖ LIM NẸP SẮT MÁI TRANH (GIỮ NGUYÊN) -> CẤP 2 KHO TƯỜNG ĐÁ MÁI NGÓI -> CẤP 3 NGÂN KHỐ HOÀNG THÀNH ===
      const addTreasureChest = (cx: number, baseY: number, cz: number, rotY: number, scale: number, openLid: boolean) => {
        const placeChestPart = (m: MaterialKey, g: THREE.BufferGeometry) => {
          g.scale(scale, scale, scale);
          g.rotateY(rotY);
          g.translate(cx, baseY, cz);
          push(m, g);
        };
        placeChestPart('woodDark', rbox(0.42, 0.22, 0.28, 0.015, 0, 0.11, 0));
        placeChestPart('iron', box(0.44, 0.035, 0.30, 0, 0.04, 0));
        placeChestPart('iron', box(0.44, 0.035, 0.30, 0, 0.19, 0));
        for (const sx of [-0.14, 0.14]) {
          placeChestPart('iron', box(0.035, 0.23, 0.29, sx, 0.11, 0));
        }
        placeChestPart('gold', box(0.07, 0.07, 0.03, 0, 0.18, 0.148));
        if (openLid) {
          for (const [gx, gy, gz] of [[-0.08, 0.23, -0.02], [0.06, 0.23, 0.01], [-0.01, 0.265, 0]] as Array<[number, number, number]>) {
            placeChestPart('gold', box(0.10, 0.045, 0.055, gx, gy, gz));
          }
          const lid = rbox(0.42, 0.08, 0.28, 0.02, 0, 0.04, 0.13);
          lid.rotateX(-0.55);
          lid.translate(0, 0.22, -0.13);
          placeChestPart('woodWarm', lid);
          const lidBand = box(0.43, 0.085, 0.04, 0, 0.04, 0.13);
          lidBand.rotateX(-0.55);
          lidBand.translate(0, 0.22, -0.13);
          placeChestPart('iron', lidBand);
        } else {
          placeChestPart('woodWarm', rbox(0.42, 0.08, 0.28, 0.025, 0, 0.25, 0));
          for (const sx of [-0.14, 0.14]) {
            placeChestPart('iron', box(0.035, 0.09, 0.295, sx, 0.25, 0));
          }
        }
      };

      if (tier === 1) {
      const aCenterZ = -0.24;
      const baseTopY = 0.22;
      const wallH = 0.94;
      const eaveY = baseTopY + wallH; // 1.16
      const roofSlope = 0.56;
      const armWoodTones: MaterialKey[] = ['woodDark', 'woodWarm', 'wood'];
      const pickArmWood = (seed: number): MaterialKey =>
        armWoodTones[Math.floor(hash01(seed) * armWoodTones.length) % armWoodTones.length];
      const armStoneTones: MaterialKey[] = ['stone', 'stoneWarm', 'stonePale', 'stoneDark'];
      const pickArmStone = (seed: number): MaterialKey =>
        armStoneTones[Math.floor(hash01(seed) * armStoneTones.length) % armStoneTones.length];
      const armThatchTones: MaterialKey[] = ['thatchWarm', 'thatchDark', 'thatch'];
      const pickArmThatch = (seed: number): MaterialKey =>
        armThatchTones[Math.floor(hash01(seed) * armThatchTones.length) % armThatchTones.length];

      // 1. Nền đất nện & bệ móng bó đá hộc thấp + 2 bậc đá trước cửa
      push('earthDark', createOrganicEarthMound(2.78, 2.78, 0.09, 21.6));
      push('earth', createOrganicEarthMound(2.48, 2.48, 0.075, 29.4));

      // Lõi bệ đá nền nhà kho & hàng đá hộc bo viền 4 cạnh
      push('stoneDark', rbox(2.02, 0.16, 1.54, 0.02, 0, 0.14, aCenterZ));
      for (let i = 0; i < 9; i++) {
        const sx = -0.94 + i * (1.88 / 8);
        push(pickArmStone(i * 13.1 + 1), rbox(0.22, 0.17, 0.14, 0.02, sx, 0.135, -0.98));
        if (Math.abs(sx) > 0.38) {
          push(pickArmStone(i * 17.7 + 3), rbox(0.22, 0.17, 0.14, 0.02, sx, 0.135, 0.50));
        }
      }
      for (let i = 0; i < 6; i++) {
        const sz = -0.84 + i * (1.20 / 5);
        push(pickArmStone(i * 23.3 + 5), rbox(0.14, 0.17, 0.22, 0.02, -0.98, 0.135, sz));
        push(pickArmStone(i * 29.9 + 7), rbox(0.14, 0.17, 0.22, 0.02, 0.98, 0.135, sz));
      }
      // 2 bậc đá trước cửa chính
      push('stoneWarm', rbox(0.84, 0.10, 0.20, 0.015, 0, 0.13, 0.58));
      push('stonePale', rbox(0.90, 0.07, 0.18, 0.012, 0, 0.075, 0.72));

      // 2. Thân kho gỗ tối kiên cố: chân đá thấp, khung cột dày nẹp sắt, cửa lim khóa đồng
      // Bờ chân tường đá thấp (wainscot) chống ẩm & cạy phá
      push('stoneWarm', rbox(1.94, 0.18, 1.44, 0.015, 0, baseTopY + 0.09, aCenterZ));

      // Cột góc & cột cửa gỗ lim tối + nẹp sắt góc
      for (const cx of [-0.92, 0.92]) {
        for (const cz of [-0.92, 0.44]) {
          push('woodDark', rbox(0.12, wallH + 0.04, 0.12, 0.018, cx, baseTopY + wallH / 2, cz));
          push('iron', box(0.135, 0.06, 0.135, cx, baseTopY + 0.24, cz));
          push('iron', box(0.135, 0.055, 0.135, cx, eaveY - 0.10, cz));
        }
      }
      for (const dx of [-0.38, 0.38]) {
        push('woodDark', rbox(0.095, wallH, 0.10, 0.015, dx, baseTopY + wallH / 2, 0.44));
      }
      // Xà trên & đòn ngang gia cố
      push('woodDark', rbox(1.94, 0.08, 0.10, 0.015, 0, eaveY - 0.02, -0.92));
      push('woodDark', rbox(1.94, 0.08, 0.10, 0.015, 0, eaveY - 0.02, 0.44));
      for (const sx of [-0.92, 0.92]) {
        push('woodDark', rbox(0.10, 0.08, 1.46, 0.015, sx, eaveY - 0.02, aCenterZ));
      }

      // Vách gỗ dày ghép kín phía trước & phía sau
      const fbBoards = 13;
      for (let i = 0; i < fbBoards; i++) {
        const px = -0.84 + i * (1.68 / (fbBoards - 1));
        const jitter = (hash01(i * 15.7) - 0.5) * 0.012;
        push(pickArmWood(i * 19.3 + 4), rbox(0.13, wallH - 0.20, 0.075, 0.008, px, baseTopY + 0.54, -0.92 + jitter));

        const inDoor = Math.abs(px) < 0.35;
        if (!inDoor) {
          push(pickArmWood(i * 27.1 + 8), rbox(0.13, wallH - 0.20, 0.075, 0.008, px, baseTopY + 0.54, 0.44 + jitter));
        } else {
          push('woodDark', rbox(0.13, 0.15, 0.085, 0.008, px, eaveY - 0.11, 0.44));
        }
      }
      // Vách hông gỗ dày + ô thông gió nhỏ có song sắt trên cao
      const sideBoards = 10;
      for (let i = 0; i < sideBoards; i++) {
        const pz = -0.84 + i * (1.20 / (sideBoards - 1));
        const inSlit = Math.abs(pz - aCenterZ) < 0.24;
        for (const sx of [-0.92, 0.92]) {
          const jitter = (hash01(i * 13.9 + sx) - 0.5) * 0.012;
          if (inSlit) {
            push(pickArmWood(i * 21.1 + sx), rbox(0.075, 0.44, 0.125, 0.008, sx + jitter, baseTopY + 0.39, pz));
            push('charcoal', box(0.055, 0.18, 0.13, sx, baseTopY + 0.70, pz));
            push('iron', cyl(0.012, 0.012, 0.20, 5, sx + (sx > 0 ? 0.018 : -0.018), baseTopY + 0.70, pz));
            push(pickArmWood(i * 9.3 + sx), rbox(0.075, 0.10, 0.125, 0.008, sx, eaveY - 0.09, pz));
          } else {
            push(pickArmWood(i * 33.7 + sx), rbox(0.075, wallH - 0.20, 0.125, 0.008, sx + jitter, baseTopY + 0.54, pz));
          }
        }
      }
      // Nẹp gỗ ngang giữa tường giữ ván kín
      push('woodDark', rbox(1.88, 0.055, 0.04, 0.008, 0, baseTopY + 0.55, -0.95));
      for (const sx of [-0.95, 0.95]) {
        push('woodDark', rbox(0.04, 0.055, 1.38, 0.008, sx, baseTopY + 0.55, aCenterZ));
      }

      // Cửa gỗ lim 2 cánh nẹp 2 đai sắt ngang + ổ khóa/vòng đồng nổi bật
      push('woodDark', rbox(0.33, 0.74, 0.07, 0.012, -0.175, baseTopY + 0.40, 0.43));
      push('woodWarm', rbox(0.33, 0.74, 0.07, 0.012, 0.175, baseTopY + 0.40, 0.43));
      for (const bandY of [baseTopY + 0.24, baseTopY + 0.58]) {
        push('iron', box(0.68, 0.06, 0.035, 0, bandY, 0.465));
        for (const rx of [-0.28, -0.14, 0.14, 0.28]) {
          push('steel', box(0.025, 0.025, 0.02, rx, bandY, 0.482));
        }
      }
      push('gold', rbox(0.13, 0.14, 0.035, 0.01, 0, baseTopY + 0.41, 0.475));
      for (const tx of [-0.075, 0.075]) {
        const ring = torus(0.035, 0.011, 5, 10);
        ring.translate(tx, baseTopY + 0.41, 0.485);
        push('gold', ring);
      }

      // 2 cột hiên trước đỡ mái tranh nhô che rương vàng
      for (const px of [-0.88, 0.88]) {
        const plinth = createStonePlinthLathe();
        plinth.scale(0.65, 0.65, 0.65);
        plinth.translate(px, 0.04, 0.86);
        push('stoneWarm', plinth);
        push('woodDark', cyl(0.052, 0.06, 0.96, 7, px, 0.58, 0.86));
      }
      push('woodDark', rbox(1.94, 0.075, 0.085, 0.012, 0, eaveY - 0.08, 0.86));

      // 3. Mái Kho Bạc: Cấp 1 Mái Tranh nhiều lớp <-> Cấp 2+ Mái Ngói 3D dốc vươn che hiên rương vàng
      for (const gx of [-0.91, 0.91]) {
        const gable = extrudeGableTriangle(1.48, 0.74, 0.07);
        gable.rotateY(Math.PI / 2);
        gable.translate(gx, eaveY + 0.35, aCenterZ);
        push(tier >= 2 ? 'stoneDark' : 'woodDark', gable);
      }

      if (tier === 1) {
        push('woodDark', cyl(0.044, 0.044, 2.26, 7, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, eaveY + 0.73, aCenterZ));

        // Tấm lót mái chống lọt sáng
        const armSlopeF = box(2.28, 0.04, 1.24, 0, 0, 0);
        armSlopeF.rotateX(roofSlope);
        armSlopeF.translate(0, eaveY + 0.30, aCenterZ + 0.50);
        push('thatchDark', armSlopeF);
        const armSlopeB = box(2.28, 0.04, 1.02, 0, 0, 0);
        armSlopeB.rotateX(-roofSlope);
        armSlopeB.translate(0, eaveY + 0.35, aCenterZ - 0.40);
        push('thatchDark', armSlopeB);

        // 4 lớp tán tranh lợp mái trước (vươn tới hiên) & mái sau
        for (let layer = 0; layer < 4; layer++) {
          const t = layer / 3;
          const yFront = eaveY - 0.02 + t * 0.66;
          const zFront = 0.92 - t * 0.72;
          const yBack = eaveY + 0.06 + t * 0.58;
          const zBack = 0.68 - t * 0.49;
          const cols = 10;
          const totalW = 2.30 - t * 0.08;
          const bundleW = totalW / cols + 0.035;

          for (let c = 0; c < cols; c++) {
            const seedF = layer * 103 + c * 17.9;
            const seedB = layer * 139 + c * 21.3;
            const bx = -totalW / 2 + (c + 0.5) * (totalW / cols) + (hash01(seedF) - 0.5) * 0.022;
            const staggerY = (hash01(seedF + 1) - 0.5) * 0.018;
            const tiltZ = (hash01(seedF + 2) - 0.5) * 0.055;
            const lenScale = 0.94 + hash01(seedF + 3) * 0.14;

            const bundleF = createThatchBundle(bundleW, 0.40 * lenScale, 0.055);
            bundleF.rotateZ(tiltZ);
            bundleF.rotateX(roofSlope);
            bundleF.translate(bx, yFront + staggerY, aCenterZ + zFront);
            push(pickArmThatch(seedF + 5), bundleF);

            const bundleB = createThatchBundle(bundleW, 0.38 * lenScale, 0.055);
            bundleB.rotateY(Math.PI);
            bundleB.rotateZ(-tiltZ);
            bundleB.rotateX(-roofSlope);
            bundleB.translate(bx, yBack + staggerY, aCenterZ - zBack);
            push(pickArmThatch(seedB + 7), bundleB);
          }
        }

        // Sống nóc bện rơm & kẹp tre
        push('thatchDark', createBraidedRidgeTube(2.22, 0).translate(0, eaveY + 0.75, aCenterZ));
        push('thatchDark', createBraidedRidgeTube(2.22, Math.PI).translate(0, eaveY + 0.75, aCenterZ));
        for (const rx of [-0.82, -0.28, 0.28, 0.82]) {
          for (const sgn of [-1, 1]) {
            const peg = cyl(0.012, 0.012, 0.22, 5, 0, 0, 0);
            peg.rotateX(sgn * 0.58);
            peg.translate(rx, eaveY + 0.78, aCenterZ + sgn * 0.04);
            push('bambooDry', peg);
          }
        }
      } else {
        // Cấp 2+: Mái ngói 3D dốc vươn che hiên trước, gân ngói ống & bờ nóc đá
        addVietnameseTiledRoof(2.36, 1.14, 0.86, 0.74, 0, eaveY - 0.02, aCenterZ, {
          courses: 3,
          ribSpacing: 0.20,
          upturnedCorners: tier >= 3,
          goldFinials: tier >= 3,
        });
      }

      // 4. Tiểu cảnh hiên & sân trước: rương vàng hé nắp, rương đóng, gỗ/quặng dự trữ, giá giáo & đuốc canh
      // Rương kho báu chính (nắp hé lộ thỏi vàng) bên trái hiên
      const addChest = (cx: number, cz: number, rotY: number, scale: number, openLid: boolean) => {
        const placeChestPart = (m: MaterialKey, g: THREE.BufferGeometry) => {
          g.scale(scale, scale, scale);
          g.rotateY(rotY);
          g.translate(cx, 0.06, cz);
          push(m, g);
        };
        placeChestPart('woodDark', rbox(0.42, 0.22, 0.28, 0.015, 0, 0.11, 0));
        placeChestPart('iron', box(0.44, 0.035, 0.30, 0, 0.04, 0));
        placeChestPart('iron', box(0.44, 0.035, 0.30, 0, 0.19, 0));
        for (const sx of [-0.14, 0.14]) {
          placeChestPart('iron', box(0.035, 0.23, 0.29, sx, 0.11, 0));
        }
        placeChestPart('gold', box(0.07, 0.07, 0.03, 0, 0.18, 0.148));
        if (openLid) {
          // Thỏi vàng xếp trong rương
          for (const [gx, gy, gz] of [[-0.08, 0.23, -0.02], [0.06, 0.23, 0.01], [-0.01, 0.265, 0]] as Array<[number, number, number]>) {
            placeChestPart('gold', box(0.10, 0.045, 0.055, gx, gy, gz));
          }
          const lid = rbox(0.42, 0.08, 0.28, 0.02, 0, 0.04, 0.13);
          lid.rotateX(-0.55);
          lid.translate(0, 0.22, -0.13);
          placeChestPart('woodWarm', lid);
          const lidBand = box(0.43, 0.085, 0.04, 0, 0.04, 0.13);
          lidBand.rotateX(-0.55);
          lidBand.translate(0, 0.22, -0.13);
          placeChestPart('iron', lidBand);
        } else {
          placeChestPart('woodWarm', rbox(0.42, 0.08, 0.28, 0.025, 0, 0.25, 0));
          for (const sx of [-0.14, 0.14]) {
            placeChestPart('iron', box(0.035, 0.09, 0.295, sx, 0.25, 0));
          }
        }
      };
      addChest(-0.62, 0.90, 0.26, 0.92, true);
      addChest(-1.02, 0.72, 0.58, 0.72, false);

      // Đống gỗ tròn & quặng thô dự trữ bên phải sân
      for (const [lx, ly] of [[0.78, 0.10], [0.94, 0.10], [0.86, 0.21]] as Array<[number, number]>) {
        const log = cyl(0.062, 0.068, 0.44, 6, 0, 0, 0);
        log.rotateZ(Math.PI / 2);
        log.rotateY(-0.28);
        log.translate(lx, ly, 0.98);
        push(ly > 0.15 ? 'woodLight' : 'wood', log);
      }
      for (const [ox, oz, r, m, sd] of [
        [1.06, 0.68, 0.09, 'stoneDark', 1.2],
        [0.95, 0.62, 0.075, 'iron', 4.5],
        [1.10, 0.55, 0.07, 'steel', 8.1],
      ] as Array<[number, number, number, MaterialKey, number]>) {
        const ore = new THREE.IcosahedronGeometry(r, 0);
        ore.scale(1.15, 0.78, 1.0);
        ore.rotateY(hash01(sd) * Math.PI);
        ore.translate(ox, 0.075, oz);
        push(m, ore);
      }

      // Giá cắm giáo mộc bên phải hiên
      for (const rx of [0.56, 0.84]) {
        push('woodDark', cyl(0.024, 0.028, 0.58, 6, rx, 0.34, 0.68));
      }
      push('woodDark', rbox(0.36, 0.04, 0.04, 0.008, 0.70, 0.52, 0.68));
      push('woodDark', rbox(0.36, 0.04, 0.06, 0.008, 0.70, 0.10, 0.68));
      for (const sx of [0.61, 0.70, 0.79]) {
        push('wood', cyl(0.013, 0.015, 0.74, 5, sx, 0.46, 0.69));
        const head = extrudeSpearHead();
        head.scale(0.55, 0.55, 0.55);
        head.translate(sx, 0.86, 0.69);
        push('steel', head);
      }

      // Cột đèn lồng canh bên bậc đá phải
      addVietnameseLantern(0.44, 0.94, 1.10, 0.88, 'pole', 0.06, 0.12);

      } else if (tier === 2) {
        // CẤP 2 (KIẾN TRÚC ĐỘC LẬP): KHO QUÂN NHU TƯỜNG ĐÁ XANH & MÁI NGÓI 2 DỐC 3D (KHÔNG TÔ MÀU LÊN RƠM)
        push('earthDark', createOrganicEarthMound(2.84, 2.84, 0.08, 21.6).translate(0, 0.02, 0));
        push('stoneDark', rbox(2.58, 0.08, 2.58, 0.015, 0, 0.10, 0));
        push('stone', rbox(2.44, 0.035, 2.44, 0.01, 0, 0.145, 0));

        const az = -0.24;
        // Bệ đá vững chắc + 2 bậc đá lối vào
        push('stoneDark', rbox(2.08, 0.18, 1.50, 0.016, 0, 0.24, az));
        push('stonePale', rbox(0.84, 0.09, 0.20, 0.012, 0, 0.22, 0.58));
        push('stoneWarm', rbox(0.90, 0.07, 0.18, 0.01, 0, 0.15, 0.74));

        // Thân kho xây tường đá xanh dày kiên cố + 4 trụ góc đá tối + song sắt thông gió
        push('stone', rbox(1.94, 0.92, 1.36, 0.015, 0, 0.78, az));
        for (const [qx, qz] of [[-0.96, az - 0.67], [0.96, az - 0.67], [-0.96, az + 0.67], [0.96, az + 0.67]] as const) {
          push('stoneDark', rbox(0.18, 0.96, 0.18, 0.014, qx, 0.79, qz));
        }
        // Cửa sắt-gỗ lim kiên cố nẹp 2 đai sắt đinh tán + khóa đồng lớn
        push('stoneDark', rbox(0.76, 0.80, 0.09, 0.012, 0, 0.73, az + 0.68));
        push('woodDark', rbox(0.62, 0.72, 0.08, 0.01, 0, 0.71, az + 0.70));
        push('iron', box(0.60, 0.055, 0.095, 0, 0.88, az + 0.704));
        push('iron', box(0.60, 0.055, 0.095, 0, 0.56, az + 0.704));
        push('gold', box(0.10, 0.10, 0.04, 0, 0.72, az + 0.75));
        // Cửa thông gió song sắt 2 bên cửa & hông
        for (const wx of [-0.66, 0.66]) {
          push('stoneDark', rbox(0.32, 0.24, 0.07, 0.008, wx, 0.98, az + 0.69));
          push('earthDark', box(0.24, 0.16, 0.08, wx, 0.98, az + 0.69));
          push('iron', cyl(0.01, 0.01, 0.16, 4, wx, 0.98, az + 0.72));
        }

        // Hồi & Mái ngói 2 dốc 3D thật
        for (const gx of [-0.95, 0.95]) {
          const ag = extrudeGableTriangle(1.40, 0.54, 0.055);
          ag.rotateY(Math.PI / 2);
          ag.translate(gx, 1.52, az);
          push('stoneWarm', ag);
        }
        addVietnameseTiledRoof(2.30, 0.88, 0.88, 0.56, 0, 1.24, az, {
          courses: 3,
          ribSpacing: 0.20,
          upturnedCorners: true,
        });

        // Sân trước kho tinh gọn: Rương vàng hé nắp trái + gỗ & quặng sắt phải + đôi đèn cột đối xứng
        addTreasureChest(-0.76, 0.16, 0.88, 0.26, 0.92, true);
        for (const [lx, ly] of [[0.72, 0.22], [0.88, 0.22], [0.80, 0.33]] as const) {
          push(ly > 0.28 ? 'woodLight' : 'wood', cyl(0.058, 0.062, 0.44, 6, 0, 0, 0).rotateZ(Math.PI / 2).rotateY(-0.22).translate(lx, ly, 0.92));
        }
        for (let i = 0; i < 3; i++) {
          push('steel', rbox(0.11, 0.055, 0.24, 0.008, 0.68 + i * 0.13, 0.19, 0.58));
        }
        addVietnameseLantern(-0.46, 0.90, 1.12, 0.84, 'pole', 0.16, -0.10);
        addVietnameseLantern(0.46, 0.90, 1.12, 0.84, 'pole', 0.16, 0.10);

      } else {
        // CẤP 3 (KIẾN TRÚC ĐỘC LẬP): NGÂN KHỐ & VŨ KHỐ HOÀNG THÀNH MÁI ĐAO 4 MẶT + TƯỜNG BẢO VỆ
        push('stoneDark', rbox(2.82, 0.16, 2.82, 0.018, 0, 0.08, 0));
        push('stonePale', rbox(2.72, 0.04, 2.72, 0.01, 0, 0.175, 0));

        // Tường đá bảo vệ thấp ôm 2 bên sân trước kho bạc + trụ đá cổng
        for (const sgn of [-1, 1] as const) {
          push('stoneDark', rbox(0.16, 0.44, 1.24, 0.014, sgn * 1.26, 0.40, 0.62));
          push('stonePale', rbox(0.20, 0.06, 1.28, 0.01, sgn * 1.26, 0.64, 0.62));
          push('stoneDark', rbox(0.68, 0.44, 0.16, 0.014, sgn * 0.92, 0.40, 1.22));
          push('stonePale', rbox(0.72, 0.06, 0.20, 0.01, sgn * 0.92, 0.64, 1.22));
          push('stonePale', rbox(0.24, 0.56, 0.24, 0.014, sgn * 0.56, 0.46, 1.22));
          // Cờ hiệu bảo vệ Ngân Khố tại 2 góc tường trước
          push('woodDark', cyl(0.028, 0.034, 1.48, 6, sgn * 1.22, 1.12, 1.18));
          push(bannerMat, box(0.38, 0.26, 0.03, sgn * 1.03, 1.68, 1.18));
          push('gold', sphere(0.048, sgn * 1.22, 1.88, 1.18));
        }

        // Thân Ngân Khố Hoàng Thành trên bệ đá cao + cửa sắt-sơn son khóa vàng + Hoành Phi
        const az = -0.26;
        push('stoneDark', rbox(2.26, 0.24, 1.56, 0.016, 0, 0.30, az));
        push('stonePale', rbox(2.32, 0.045, 1.62, 0.01, 0, 0.43, az));
        push('stonePale', rbox(0.84, 0.10, 0.20, 0.01, 0, 0.34, 0.58));
        push('stoneWarm', rbox(0.92, 0.08, 0.20, 0.01, 0, 0.23, 0.74));

        push('stone', rbox(2.04, 0.92, 1.34, 0.015, 0, 0.90, az));
        for (const [qx, qz] of [[-1.02, az - 0.66], [1.02, az - 0.66], [-1.02, az + 0.66], [1.02, az + 0.66]] as const) {
          push('stonePale', rbox(0.18, 0.96, 0.18, 0.014, qx, 0.91, qz));
        }
        // Cửa Ngân Khố bọc sắt-sơn son khóa đồng vàng + Hoành Phi
        push('stoneDark', rbox(0.82, 0.80, 0.09, 0.012, 0, 0.84, az + 0.67));
        for (const dx of [-0.16, 0.16]) {
          push(bannerMat, box(0.28, 0.68, 0.08, dx, 0.82, az + 0.69));
        }
        push('iron', box(0.68, 0.055, 0.095, 0, 0.98, az + 0.695));
        push('iron', box(0.68, 0.055, 0.095, 0, 0.66, az + 0.695));
        push('gold', box(0.11, 0.11, 0.045, 0, 0.82, az + 0.74));
        push('gold', rbox(0.76, 0.20, 0.06, 0.01, 0, 1.24, az + 0.71));
        push(bannerMat, box(0.66, 0.13, 0.07, 0, 1.24, az + 0.714));

        // Mái ngói 4 mặt đao cong nạm vàng đỉnh nóc
        addVietnameseHippedRoof(2.50, 1.78, 1.16, 0.64, 0, 1.36, az, {
          ribSpacing: 0.19,
          upturnedCorners: true,
          goldFinials: true,
        });
        for (const lx of [-0.58, 0.58]) {
          addVietnameseLantern(lx, 1.18, 0.48, 0.80, 'hanging');
        }

        // Bệ trưng thỏi vàng + rương kho báu (trái) & giá vũ khí thép (phải) gọn trong sân bảo vệ
        addTreasureChest(-0.78, 0.19, 0.82, 0.22, 0.84, true);
        push('woodDark', rbox(0.46, 0.05, 0.34, 0.01, 0.78, 0.22, 0.84));
        for (const sx of [0.64, 0.78, 0.92]) {
          push('woodWarm', cyl(0.013, 0.016, 0.74, 5, sx, 0.56, 0.84));
          const sh = extrudeSpearHead();
          sh.scale(0.55, 0.55, 0.55);
          sh.translate(sx, 0.96, 0.84);
          push('steel', sh);
        }
      }
      break;
    }

    case 'house': {
      // === 2x2 NHÀ DÂN: Cấp 1 Nhà Tranh Vách Đất -> Cấp 2 Nhà Ngói 3 Gian -> Cấp 3 Nhà Hào Trưởng Mái Chồng Diêm ===
      push('earthDark', createOrganicEarthMound(1.84, 1.84, 0.095, 11.2));
      push('earth', createOrganicEarthMound(1.62, 1.62, 0.075, 16.7));
      const hCenterZ = -0.16;
      const houseThatchTones: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft'];
      const pickHouseThatch = (seed: number): MaterialKey =>
        houseThatchTones[Math.floor(hash01(seed) * houseThatchTones.length) % houseThatchTones.length];

      if (tier === 1) {
        // CẤP 1: Nhà Tranh Vách Đất 3 gian nhỏ, hiên gỗ, mái tranh rạ nhiều lớp & sân tiểu cảnh
        const baseY = 0.12;
        const wallH = 0.56;
        const eaveY = baseY + wallH; // 0.68
        const roofSlope = 0.62;

        // Nền đất đắp thấp + đá ngưỡng cửa & đá hộc góc
        push('earthDark', rbox(1.36, 0.10, 0.94, 0.02, 0, 0.08, hCenterZ));
        push('stoneWarm', rbox(0.46, 0.07, 0.22, 0.015, 0, 0.085, 0.36));
        for (const [rx, rz, sd] of [[-0.78, -0.68, 2.1], [0.76, -0.64, 5.4], [0.78, 0.58, 9.8]] as const) {
          const rock = new THREE.IcosahedronGeometry(0.075, 0);
          rock.scale(1.2, 0.65, 1.0);
          rock.rotateY(hash01(sd) * Math.PI);
          rock.translate(rx, 0.06, rz);
          push(hash01(sd + 3) > 0.5 ? 'stoneWarm' : 'stone', rock);
        }

        // Vách đất nện 3 gian & khung cột gỗ tròn kê đá tảng thấp
        push('plaster', rbox(1.18, wallH - 0.04, 0.78, 0.015, 0, baseY + wallH / 2 - 0.01, hCenterZ));
        push('earthDark', rbox(1.22, 0.12, 0.82, 0.012, 0, baseY + 0.05, hCenterZ)); // Chân tường đất tránh ẩm
        for (const px of [-0.59, -0.22, 0.22, 0.59]) {
          push('stone', cyl(0.046, 0.055, 0.06, 6, px, baseY - 0.01, 0.23));
          push('woodDark', cyl(0.036, 0.042, wallH + 0.02, 7, px, baseY + wallH / 2, 0.23));
          push('woodDark', cyl(0.036, 0.042, wallH + 0.02, 7, px, baseY + wallH / 2, -0.55));
        }
        // 2 cột hiên nhỏ đỡ mái trước
        for (const px of [-0.58, 0.58]) {
          push('stone', cyl(0.042, 0.05, 0.055, 6, px, baseY - 0.015, 0.44));
          push('woodDark', cyl(0.03, 0.034, wallH - 0.04, 6, px, baseY + (wallH - 0.04) / 2, 0.44));
        }
        push('woodDark', rbox(1.30, 0.045, 0.055, 0.01, 0, eaveY - 0.04, 0.44));

        // Cửa chính 2 cánh gỗ mộc & 2 cửa sổ song tre hai bên
        push('earthDark', box(0.32, 0.42, 0.04, 0, baseY + 0.22, 0.225));
        push('woodWarm', rbox(0.145, 0.40, 0.04, 0.008, -0.075, baseY + 0.22, 0.235));
        push('woodLight', rbox(0.145, 0.40, 0.04, 0.008, 0.075, baseY + 0.22, 0.235));
        push('woodDark', rbox(0.35, 0.045, 0.055, 0.008, 0, baseY + 0.43, 0.235));
        for (const wx of [-0.40, 0.40]) {
          push('earthDark', box(0.20, 0.18, 0.04, wx, baseY + 0.34, 0.235));
          push('woodDark', rbox(0.23, 0.032, 0.045, 0.006, wx, baseY + 0.44, 0.24));
          push('woodDark', rbox(0.23, 0.032, 0.045, 0.006, wx, baseY + 0.24, 0.24));
          for (const bx of [-0.05, 0, 0.05]) {
            push('bamboo', cyl(0.011, 0.011, 0.18, 5, wx + bx, baseY + 0.34, 0.245));
          }
        }

        // Hồi gỗ & xà nóc/xà mái (xoay quanh gốc rồi mới translate)
        for (const gx of [-0.59, 0.59]) {
          const gable = extrudeGableTriangle(0.84, 0.46, 0.05);
          gable.rotateY(Math.PI / 2);
          gable.translate(gx, eaveY + 0.23, hCenterZ);
          push('woodWarm', gable);
        }
        push('woodDark', cyl(0.032, 0.032, 1.46, 6, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, eaveY + 0.47, hCenterZ));
        for (const ez of [-0.62, 0.44]) {
          push('woodDark', cyl(0.024, 0.024, 1.40, 6, 0, 0, 0).rotateZ(Math.PI / 2).translate(0, eaveY - 0.01, ez));
        }

        // Tấm lót mái tối + 3 lớp bó tranh rạ lợp so le
        push('thatchDark', box(1.48, 0.035, 0.72, 0, 0, 0).rotateX(roofSlope).translate(0, eaveY + 0.20, hCenterZ + 0.32));
        push('thatchDark', box(1.48, 0.035, 0.62, 0, 0, 0).rotateX(-roofSlope).translate(0, eaveY + 0.23, hCenterZ - 0.25));
        for (let layer = 0; layer < 3; layer++) {
          const t = layer / 2;
          const yF = eaveY - 0.01 + t * 0.42;
          const zF = 0.56 - t * 0.42;
          const yB = eaveY + 0.04 + t * 0.38;
          const zB = 0.44 - t * 0.31;
          const cols = 6;
          const totalW = 1.48 - t * 0.06;
          const bundleW = totalW / cols + 0.03;
          for (let c = 0; c < cols; c++) {
            const seedF = layer * 79 + c * 17.3;
            const seedB = layer * 107 + c * 21.1;
            const bx = -totalW / 2 + (c + 0.5) * (totalW / cols) + (hash01(seedF) - 0.5) * 0.02;
            const staggerY = (hash01(seedF + 1) - 0.5) * 0.014;
            const tiltZ = (hash01(seedF + 2) - 0.5) * 0.05;
            const bF = createThatchBundle(bundleW, 0.32, 0.045);
            bF.rotateZ(tiltZ);
            bF.rotateX(roofSlope);
            bF.translate(bx, yF + staggerY, hCenterZ + zF);
            push(pickHouseThatch(seedF + 4), bF);

            const bB = createThatchBundle(bundleW, 0.30, 0.045);
            bB.rotateY(Math.PI);
            bB.rotateZ(-tiltZ);
            bB.rotateX(-roofSlope);
            bB.translate(bx, yB + staggerY, hCenterZ - zB);
            push(pickHouseThatch(seedB + 6), bB);
          }
        }
        // Bờ nóc rơm bện & nẹp tre chữ X
        push('thatchDark', createBraidedRidgeTube(1.42, 0).translate(0, eaveY + 0.48, hCenterZ));
        push('thatchDark', createBraidedRidgeTube(1.42, Math.PI).translate(0, eaveY + 0.48, hCenterZ));
        for (const rx of [-0.46, 0, 0.46]) {
          for (const sgn of [-1, 1]) {
            push('bambooDry', cyl(0.01, 0.01, 0.16, 5, 0, 0, 0).rotateX(sgn * 0.58).translate(rx, eaveY + 0.50, hCenterZ + sgn * 0.03));
          }
        }

        // Tiểu cảnh sân nhà: lu nước sành có nắp gỗ, bó củi xếp bên trái, thúng thóc & rào tre sau vườn
        const jar = createCeramicJarLathe(0.095, 0.20);
        jar.translate(0.66, 0.05, 0.46);
        push('ceramic', jar);
        push('woodDark', cyl(0.075, 0.082, 0.028, 8, 0.66, 0.26, 0.46));

        for (const [lx, ly, lz] of [[-0.68, 0.08, 0.22], [-0.58, 0.08, 0.24], [-0.63, 0.145, 0.23]] as const) {
          push(ly > 0.12 ? 'woodLight' : 'wood', cyl(0.036, 0.04, 0.28, 6, 0, 0, 0).rotateX(Math.PI / 2).translate(lx, ly, lz));
        }

        const basket = createBambooBasketLathe(0.12, 0.08, 0.11);
        basket.translate(-0.46, 0.055, 0.62);
        push('bambooDry', basket);
        const grain = new THREE.SphereGeometry(0.105, 7, 5);
        grain.scale(1.0, 0.42, 1.0);
        grain.translate(-0.46, 0.16, 0.62);
        push('grain', grain);

        // Rào tre mộc phía sau vườn & đèn lồng tre nhỏ trước hiên
        addVietnameseLantern(-0.28, eaveY - 0.14, 0.44, 0.68, 'hanging');
        for (const fx of [-0.72, -0.24, 0.24, 0.72]) {
          push('bamboo', cyl(0.024, 0.028, 0.34, 6, fx, 0.21, -0.78));
        }
        push('bambooDry', rbox(1.52, 0.03, 0.03, 0.008, 0, 0.28, -0.78));
        push('bambooDry', rbox(1.52, 0.03, 0.03, 0.008, 0, 0.15, -0.78));
      } else if (tier === 2) {
        // CẤP 2: Nhà Ngói 3 Gian Cổ Truyền — sân lát đá xanh, bậc thềm, cửa bức bàn & mái ngói có sống ngói nổi
        const baseY = 0.20;
        const wallH = 0.64;
        const eaveY = baseY + wallH; // 0.84

        // Sân lát đá & nền móng nhà bó đá + bậc thềm
        push('stoneDark', rbox(1.66, 0.06, 1.48, 0.02, 0, 0.065, 0.02));
        push('stonePale', rbox(1.54, 0.045, 0.72, 0.015, 0, 0.085, 0.40));
        push('stoneWarm', rbox(1.50, 0.14, 1.08, 0.02, 0, 0.14, hCenterZ + 0.04));
        push('stonePale', rbox(0.56, 0.08, 0.18, 0.012, 0, 0.11, 0.52));

        // Tường vôi trắng khung gỗ lim 3 gian + chân đá chống ẩm
        push('plaster', rbox(1.38, wallH - 0.04, 0.88, 0.015, 0, baseY + wallH / 2 - 0.01, hCenterZ));
        push('stoneWarm', rbox(1.42, 0.14, 0.92, 0.012, 0, baseY + 0.06, hCenterZ));
        for (const px of [-0.68, -0.23, 0.23, 0.68]) {
          const pFront = createStonePlinthLathe();
          pFront.scale(0.56, 0.56, 0.56);
          pFront.translate(px, baseY - 0.02, 0.28);
          push('stoneWarm', pFront);
          push('woodDark', cyl(0.038, 0.044, wallH + 0.02, 7, px, baseY + wallH / 2, 0.28));
          push('woodDark', cyl(0.038, 0.044, wallH + 0.02, 7, px, baseY + wallH / 2, -0.60));
        }
        // Cột hiên trước + xà mái
        for (const px of [-0.66, 0.66]) {
          const pPorch = createStonePlinthLathe();
          pPorch.scale(0.52, 0.52, 0.52);
          pPorch.translate(px, baseY - 0.02, 0.48);
          push('stoneWarm', pPorch);
          push('woodDark', cyl(0.032, 0.038, wallH - 0.04, 7, px, baseY + (wallH - 0.04) / 2, 0.48));
        }
        push('woodDark', rbox(1.48, 0.06, 0.065, 0.012, 0, eaveY - 0.03, 0.48));

        // Cửa bức bàn gian giữa + 2 cửa sổ song gỗ hai bên
        push('earthDark', box(0.36, 0.48, 0.04, 0, baseY + 0.26, 0.275));
        push('woodWarm', rbox(0.165, 0.46, 0.045, 0.008, -0.088, baseY + 0.26, 0.285));
        push('woodWarm', rbox(0.165, 0.46, 0.045, 0.008, 0.088, baseY + 0.26, 0.285));
        push('gold', box(0.03, 0.04, 0.02, -0.022, baseY + 0.26, 0.308));
        push('gold', box(0.03, 0.04, 0.02, 0.022, baseY + 0.26, 0.308));
        push('woodDark', rbox(0.40, 0.05, 0.06, 0.008, 0, baseY + 0.51, 0.29));
        for (const wx of [-0.455, 0.455]) {
          push('earthDark', box(0.24, 0.22, 0.04, wx, baseY + 0.38, 0.285));
          push('woodDark', rbox(0.27, 0.035, 0.05, 0.008, wx, baseY + 0.50, 0.29));
          push('woodDark', rbox(0.27, 0.035, 0.05, 0.008, wx, baseY + 0.26, 0.29));
          for (const bx of [-0.06, 0, 0.06]) {
            push('woodWarm', box(0.022, 0.22, 0.035, wx + bx, baseY + 0.38, 0.292));
          }
        }

        // Hồi tường vôi nẹp gỗ + mái ngói 3D nhiều bậc có sống ngói ống, ngói diềm & bờ nóc
        for (const gx of [-0.67, 0.67]) {
          const gable = extrudeGableTriangle(0.92, 0.44, 0.06);
          gable.rotateY(Math.PI / 2);
          gable.translate(gx, eaveY + 0.21, hCenterZ);
          push('plaster', gable);
        }
        addVietnameseTiledRoof(1.62, 0.64, 0.56, 0.44, 0, eaveY - 0.02, hCenterZ, {
          courses: 3,
          ribSpacing: 0.18,
          upturnedCorners: false,
        });

        // Chõng gỗ hiên trái, chum sành góc phải & rào gỗ tre phía sau
        push('woodWarm', rbox(0.36, 0.035, 0.22, 0.008, -0.48, 0.18, 0.62));
        for (const [lx, lz] of [[-0.62, 0.54], [-0.34, 0.54], [-0.62, 0.70], [-0.34, 0.70]] as const) {
          push('woodDark', cyl(0.018, 0.02, 0.10, 5, lx, 0.13, lz));
        }
        const jar2 = createCeramicJarLathe(0.10, 0.22);
        jar2.translate(0.62, 0.085, 0.58);
        push('ceramic', jar2);
        push('woodDark', cyl(0.08, 0.085, 0.03, 8, 0.62, 0.31, 0.58));

        for (const fx of [-0.76, -0.25, 0.25, 0.76]) {
          push('woodDark', rbox(0.055, 0.36, 0.055, 0.01, fx, 0.22, -0.78));
        }
        addVietnameseLantern(0.32, eaveY - 0.14, 0.48, 0.74, 'hanging');
        push('bambooDry', rbox(1.56, 0.04, 0.035, 0.008, 0, 0.30, -0.78));
        push('bambooDry', rbox(1.56, 0.04, 0.035, 0.008, 0, 0.16, -0.78));
      } else {
        // CẤP 3+: Nhà Hào Trưởng 2 Tầng Mái Chồng Diêm — sân đá tam cấp, tường vôi cột lim, lầu thượng cổ diêm & đèn lồng
        const baseY = 0.22;
        const wallH = 0.68;
        const eaveY = baseY + wallH; // 0.90

        // Sân lát đá rộng toàn ô + bậc tam cấp 3 tầng
        push('stoneDark', rbox(1.74, 0.06, 1.66, 0.02, 0, 0.065, 0.02));
        push('stonePale', rbox(1.62, 0.05, 1.54, 0.015, 0, 0.085, 0.02));
        push('stoneWarm', rbox(1.54, 0.16, 1.12, 0.02, 0, 0.15, hCenterZ + 0.04));
        push('stoneDark', rbox(0.64, 0.11, 0.18, 0.012, 0, 0.125, 0.52));
        push('stonePale', rbox(0.70, 0.065, 0.18, 0.01, 0, 0.095, 0.64));

        // Thân nhà tầng trệt: tường vôi trắng, trụ góc đá xanh, hệ 4x2 cột lim & hiên trước
        push('plaster', rbox(1.44, wallH - 0.04, 0.94, 0.015, 0, baseY + wallH / 2 - 0.01, hCenterZ));
        push('stoneDark', rbox(1.48, 0.15, 0.98, 0.012, 0, baseY + 0.065, hCenterZ));
        for (const qx of [-0.71, 0.71]) {
          for (const qz of [-0.62, 0.30]) {
            push('stoneDark', rbox(0.11, wallH + 0.02, 0.11, 0.012, qx, baseY + wallH / 2, qz));
          }
        }
        for (const px of [-0.24, 0.24]) {
          const pFront = createStonePlinthLathe();
          pFront.scale(0.58, 0.58, 0.58);
          pFront.translate(px, baseY - 0.02, 0.31);
          push('stoneWarm', pFront);
          push('woodDark', cyl(0.04, 0.046, wallH + 0.02, 7, px, baseY + wallH / 2, 0.31));
        }
        for (const px of [-0.68, 0.68]) {
          const pPorch = createStonePlinthLathe();
          pPorch.scale(0.54, 0.54, 0.54);
          pPorch.translate(px, baseY - 0.02, 0.52);
          push('stoneWarm', pPorch);
          push('woodDark', cyl(0.036, 0.042, wallH - 0.02, 7, px, baseY + (wallH - 0.02) / 2, 0.52));
        }
        push('woodDark', rbox(1.56, 0.065, 0.075, 0.012, 0, eaveY - 0.03, 0.52));

        // Cửa bức bàn lớn có khung chạm vàng + 2 cửa sổ gỗ hông & mặt tiền
        push('earthDark', box(0.38, 0.52, 0.04, 0, baseY + 0.28, 0.305));
        push('woodWarm', rbox(0.175, 0.50, 0.048, 0.008, -0.092, baseY + 0.28, 0.315));
        push('woodWarm', rbox(0.175, 0.50, 0.048, 0.008, 0.092, baseY + 0.28, 0.315));
        push('gold', box(0.034, 0.046, 0.02, -0.024, baseY + 0.28, 0.34));
        push('gold', box(0.034, 0.046, 0.02, 0.024, baseY + 0.28, 0.34));
        push('woodDark', rbox(0.42, 0.055, 0.065, 0.008, 0, baseY + 0.55, 0.32));
        for (const wx of [-0.47, 0.47]) {
          push('earthDark', box(0.25, 0.24, 0.04, wx, baseY + 0.40, 0.315));
          push('woodDark', rbox(0.28, 0.035, 0.055, 0.008, wx, baseY + 0.53, 0.32));
          push('woodDark', rbox(0.28, 0.035, 0.055, 0.008, wx, baseY + 0.27, 0.32));
          for (const bx of [-0.06, 0, 0.06]) {
            push('woodWarm', box(0.024, 0.24, 0.035, wx + bx, baseY + 0.40, 0.322));
          }
        }

        // Hồi tường & Mái ngói tầng 1 nhiều bậc 3D sắc nét
        for (const gx of [-0.70, 0.70]) {
          const gable = extrudeGableTriangle(0.98, 0.45, 0.06);
          gable.rotateY(Math.PI / 2);
          gable.translate(gx, eaveY + 0.21, hCenterZ);
          push('plaster', gable);
        }
        addVietnameseTiledRoof(1.72, 0.68, 0.60, 0.46, 0, eaveY - 0.02, hCenterZ, {
          courses: 3,
          ribSpacing: 0.18,
          upturnedCorners: true,
        });

        // Tầng thượng Cổ Diêm (bịt kín hoàn toàn hồi tam giác 2 bên để không bị hở trời!) + Mái ngói tầng 2
        const upY = eaveY + 0.34;
        const upWallH = 0.34;
        const upEaveY = upY + upWallH;
        push('plaster', rbox(0.96, upWallH, 0.58, 0.012, 0, upY + upWallH / 2, hCenterZ));
        for (const ux of [-0.46, 0, 0.46]) {
          for (const uz of [-0.27, 0.27]) {
            push('woodDark', rbox(0.06, upWallH + 0.03, 0.06, 0.01, ux, upY + upWallH / 2, hCenterZ + uz));
          }
        }
        // Ô cửa sổ thông gió cổ diêm
        for (const wx of [-0.23, 0.23]) {
          push('earthDark', box(0.18, 0.14, 0.035, wx, upY + 0.18, hCenterZ + 0.29));
          push('woodWarm', box(0.02, 0.14, 0.04, wx, upY + 0.18, hCenterZ + 0.295));
        }
        // Hồi tường tam giác tầng 2 bịt kín phần tam giác dưới mái (fix lỗi hở ảnh người dùng gửi)
        const upRise = 0.25;
        for (const gx of [-0.46, 0.46]) {
          const upGable = extrudeGableTriangle(0.60, upRise, 0.055);
          upGable.rotateY(Math.PI / 2);
          upGable.translate(gx, upEaveY + upRise * 0.46, hCenterZ);
          push('plaster', upGable);
        }
        // Mái tầng 2 3D nhiều bậc + sống ngói + bờ nóc & chóp vàng vừa vặn (không thô)
        addVietnameseTiledRoof(1.16, 0.36, 0.36, upRise, 0, upEaveY - 0.01, hCenterZ, {
          courses: 2,
          ribSpacing: 0.17,
          upturnedCorners: false,
          goldFinials: true,
        });

        // Cặp đèn lồng lụa khung gỗ dưới hiên trước
        for (const lx of [-0.40, 0.40]) {
          addVietnameseLantern(lx, eaveY - 0.14, 0.52, 0.78, 'hanging');
        }

        // Cặp chum gốm hai bên thềm đá & chậu cây cảnh sân trước
        for (const jx of [-0.66, 0.66]) {
          const urn = createCeramicJarLathe(0.095, 0.21);
          urn.translate(jx, 0.085, 0.58);
          push('ceramic', urn);
          push('woodDark', cyl(0.075, 0.082, 0.025, 8, jx, 0.30, 0.58));
        }
        push('ceramic', cyl(0.11, 0.08, 0.11, 8, -0.68, 0.145, 0.24));
        push('woodDark', cyl(0.022, 0.028, 0.14, 6, -0.68, 0.24, 0.24));
        push('riceLush', sphere(0.10, -0.68, 0.33, 0.24));
        push('riceLush', sphere(0.07, -0.62, 0.30, 0.22));

        // Tường bao vôi lợp ngói thấp phía sau sân
        push('plaster', rbox(1.58, 0.28, 0.08, 0.01, 0, 0.21, -0.78));
        push(tileRoofMat, rbox(1.62, 0.055, 0.14, 0.01, 0, 0.37, -0.78));
        for (const px of [-0.79, 0.79]) {
          push('stoneDark', rbox(0.12, 0.38, 0.12, 0.012, px, 0.24, -0.78));
        }
      }
      break;
    }

    case 'barracks': {
      // === 5×5 TRẠI LUYỆN BINH: CẤP 1 BÃI TẬP RÀO TRE (GIỮ NGUYÊN) -> CẤP 2 DOANH TRẠI GỖ LIM -> CẤP 3 VÕ TRƯỜNG ĐIỂM BINH -> CẤP 4 ĐẠI QUÂN DOANH ===
      const addTargetStand = (tx: number, baseY: number, tz: number, rotY = 0) => {
        const p = (m: MaterialKey, g: THREE.BufferGeometry) => {
          if (rotY !== 0) g.rotateY(rotY);
          g.translate(tx, baseY, tz);
          push(m, g);
        };
        const pL = cyl(0.026, 0.032, 0.80, 6, 0, 0, 0);
        pL.rotateZ(0.20);
        pL.translate(-0.14, 0.40, 0);
        const pR = cyl(0.026, 0.032, 0.80, 6, 0, 0, 0);
        pR.rotateZ(-0.20);
        pR.translate(0.14, 0.40, 0);
        const pB = cyl(0.026, 0.032, 0.84, 6, 0, 0, 0);
        pB.rotateX(0.30);
        pB.translate(0, 0.38, -0.15);
        p('woodDark', pL);
        p('woodDark', pR);
        p('woodDark', pB);
        p('bambooDry', cyl(0.25, 0.25, 0.075, 14, 0, 0, 0).rotateX(Math.PI / 2 - 0.14).translate(0, 0.58, 0.02));
        for (const [rad, depth, rMat] of [
          [0.20, 0.085, 'targetWhite'],
          [0.135, 0.095, 'woodDark'],
          [0.088, 0.105, bannerMat],
          [0.038, 0.115, 'gold'],
        ] as const) {
          p(rMat, cyl(rad, rad, depth, 14, 0, 0, 0).rotateX(Math.PI / 2 - 0.14).translate(0, 0.58, 0.03));
        }
      };

      const addBarracksRack = (rx: number, baseY: number, rz: number, rotY = 0) => {
        const p = (m: MaterialKey, g: THREE.BufferGeometry) => {
          if (rotY !== 0) g.rotateY(rotY);
          g.translate(rx, baseY, rz);
          push(m, g);
        };
        p('woodDark', rbox(0.84, 0.055, 0.08, 0.01, 0, 0.50, 0));
        p('woodDark', rbox(0.84, 0.055, 0.08, 0.01, 0, 0.84, 0));
        for (const ox of [-0.36, 0.36]) {
          p('woodDark', cyl(0.03, 0.036, 0.94, 6, ox, 0.47, 0));
        }
        for (const [ox, isHalb] of [[-0.22, false], [0, true], [0.22, false]] as const) {
          p('woodWarm', cyl(0.015, 0.02, 1.04, 6, ox, 0.62, 0));
          p('gold', cyl(0.024, 0.024, 0.04, 7, ox, 1.12, 0));
          p(bannerMat, cone(0.036, 0.10, 6, ox, 1.06, 0));
          if (isHalb) {
            const bl = extrudeDetailedHalberd();
            bl.rotateY(Math.PI / 2);
            bl.translate(ox, 1.24, 0.02);
            p('steel', bl);
          } else {
            const sp = extrudeSpearHead();
            sp.translate(ox, 1.24, 0);
            p('steel', sp);
          }
        }
        const sh = cyl(0.22, 0.22, 0.04, 14, 0, 0, 0);
        sh.rotateX(Math.PI / 2 - 0.35);
        sh.translate(0, 0.26, 0.14);
        p('woodWarm', sh);
        p('gold', sphere(0.045, 0, 0.27, 0.17));
      };

      const addDrillDrum = (dx: number, baseY: number, dz: number, s = 0.84, rotY = -0.35) => {
        for (const off of [-0.15 * s, 0.15 * s]) {
          const sx = dx + Math.sin(rotY) * off;
          const sz = dz + Math.cos(rotY) * off;
          const l1 = rbox(0.058 * s, 0.62 * s, 0.058 * s, 0.01 * s, 0, 0, 0).rotateZ(0.52).rotateY(rotY).translate(sx, baseY + 0.26 * s, sz);
          const l2 = rbox(0.058 * s, 0.62 * s, 0.058 * s, 0.01 * s, 0, 0, 0).rotateZ(-0.52).rotateY(rotY).translate(sx, baseY + 0.26 * s, sz);
          push('woodDark', l1);
          push('woodDark', l2);
        }
        const b = createDrumBarrelLathe();
        b.scale(s, s, s);
        b.rotateZ(Math.PI / 2);
        b.rotateY(rotY);
        b.translate(dx, baseY + 0.52 * s, dz);
        push(bannerMat, b);
        const sk = cyl(0.274 * s, 0.274 * s, 0.65 * s, 14, 0, 0, 0).rotateZ(Math.PI / 2).rotateY(rotY).translate(dx, baseY + 0.52 * s, dz);
        push('plaster', sk);
        for (const ro of [-0.25 * s, 0.25 * s]) {
          const r = torus(0.29 * s, 0.018 * s, 6, 14).rotateY(Math.PI / 2 + rotY).translate(dx + Math.cos(rotY) * ro, baseY + 0.52 * s, dz - Math.sin(rotY) * ro);
          push('gold', r);
        }
      };

      if (tier === 1) {
      // 1. Nền bãi đất nện hữu cơ 5x5 dốc thoải tự nhiên ở viền & lồi lõm vi mô trên mặt sân
      push('earthDark', createOrganicEarthMound(4.86, 4.86, 0.055, 14.3));
      push('earth', createOrganicEarthMound(4.64, 4.64, 0.068, 19.7));

      // Đá tảng chèn 4 góc bãi tập
      for (const [sx, sz] of [[-2.32, -2.32], [2.32, -2.32], [-2.32, 2.32], [2.32, 2.32]]) {
        push('stone', rbox(0.28, 0.14, 0.28, 0.04, sx, 0.08, sz));
      }

      // 2. Hàng rào tre thưa bao quanh bãi tập (đặt cọc góc 1 lần duy nhất để không bị double)
      const addBambooPost = (r: number, h: number, segs: number, x: number, y: number, z: number, hollowTop = false) => {
        push('bamboo', cyl(r, r * 1.04, h, 8, x, y + h / 2, z));
        for (let s = 1; s <= segs; s++) {
          const ny = y + (s / (segs + 1)) * h;
          push('bambooDry', torus(r * 1.05, r * 0.24, 5, 10).rotateX(Math.PI / 2).translate(x, ny, z));
        }
        if (hollowTop) {
          push('earthDark', cyl(r * 0.65, r * 0.65, 0.014, 7, x, y + h + 0.005, z));
        }
      };
      // 4 cọc tre góc & 2 cọc đầu hàng rào cạnh cổng
      for (const [cx, cz] of [
        [-2.3, -2.3],
        [2.3, -2.3],
        [-2.3, 2.3],
        [2.3, 2.3],
        [-1.05, 2.3],
        [1.05, 2.3],
      ]) {
        addBambooPost(0.038, 0.58, 3, cx, 0.06, cz, true);
      }
      const addBambooFenceSegment = (x0: number, z0: number, x1: number, z1: number) => {
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz);
        const steps = Math.max(2, Math.round(len / 0.58));
        const ang = Math.atan2(dx, dz);
        for (let i = 1; i < steps; i++) {
          const t = i / steps;
          addBambooPost(0.036, 0.56, 3, x0 + dx * t, 0.06, z0 + dz * t, true);
        }
        for (const ry of [0.22, 0.44]) {
          const rail = rbox(0.036, 0.038, len, 0.01, 0, 0, 0);
          rail.rotateY(ang);
          rail.translate((x0 + x1) / 2, ry, (z0 + z1) / 2);
          push('bambooDry', rail);
        }
      };
      addBambooFenceSegment(-2.3, -2.3, 2.3, -2.3);   // Mặt sau
      addBambooFenceSegment(-2.3, -2.3, -2.3, 2.3);   // Cạnh trái
      addBambooFenceSegment(2.3, -2.3, 2.3, 2.3);     // Cạnh phải
      addBambooFenceSegment(-2.3, 2.3, -1.05, 2.3);   // Mặt trước trái
      addBambooFenceSegment(1.05, 2.3, 2.3, 2.3);     // Mặt trước phải

      // Hai cột đèn lồng lối vào bãi tập (chỉ đặt ở Cấp 1 để không chồng lấn trụ cổng trại Cấp 2+)
      if (tier === 1) {
        for (const gx of [-0.92, 0.92]) {
          addVietnameseLantern(gx, 1.04, 2.30, 0.98, 'pole', 0.07, gx < 0 ? -0.14 : 0.14);
        }
      }

      // 3. Trống trận đặt trực tiếp trên nền đất (không nền gỗ, không cột cờ)
      const drumScale = 0.78;
      for (const gz of [-1.62, -1.34]) {
        const l1 = rbox(0.055, 0.56, 0.055, 0.012, 0, 0, 0);
        l1.rotateZ(0.55);
        l1.translate(-1.45, 0.33, gz);
        const l2 = rbox(0.055, 0.56, 0.055, 0.012, 0, 0, 0);
        l2.rotateZ(-0.55);
        l2.translate(-1.45, 0.33, gz);
        push('woodDark', l1);
        push('woodDark', l2);
      }
      const bBarrel = createDrumBarrelLathe();
      bBarrel.scale(drumScale, drumScale, drumScale);
      bBarrel.rotateZ(Math.PI / 2);
      bBarrel.rotateY(-0.35);
      bBarrel.translate(-1.45, 0.56, -1.48);
      push(bannerMat, bBarrel);

      const bDrumSkin = cyl(0.275 * drumScale, 0.275 * drumScale, 0.64 * drumScale, 16, 0, 0, 0);
      bDrumSkin.rotateZ(Math.PI / 2);
      bDrumSkin.rotateY(-0.35);
      bDrumSkin.translate(-1.45, 0.56, -1.48);
      push('plaster', bDrumSkin);

      for (const rimOff of [-0.26 * drumScale, 0.26 * drumScale]) {
        const ring = torus(0.3 * drumScale, 0.018, 7, 16);
        ring.rotateY(Math.PI / 2 - 0.35);
        ring.translate(-1.45 + Math.cos(-0.35) * rimOff, 0.56, -1.48 - Math.sin(-0.35) * rimOff);
        push('gold', ring);
      }
      for (const dz of [-1.18, -1.08]) {
        const stick = cyl(0.014, 0.014, 0.28, 6, 0, 0, 0);
        stick.rotateZ(Math.PI / 2);
        stick.translate(-1.26, 0.1, dz);
        push('wood', stick);
        push(bannerMat, sphere(0.032, -1.41, 0.11, dz));
      }

      // 4. Trường bắn cung 3 bia rơm chi tiết ở góc sau-phải (vành rơm bện xoắn + nhiều vòng tâm + nhiều mũi tên có lông vũ)
      for (const [tIdx, tx] of ([0.55, 1.18, 1.8] as const).entries()) {
        // Chân kiềng gỗ chữ A + thanh giằng ngang + dây buộc
        const postL = cyl(0.03, 0.035, 0.84, 6, 0, 0, 0);
        postL.rotateZ(0.22);
        postL.translate(tx - 0.15, 0.42, -1.78);
        const postR = cyl(0.03, 0.035, 0.84, 6, 0, 0, 0);
        postR.rotateZ(-0.22);
        postR.translate(tx + 0.15, 0.42, -1.78);
        const postB = cyl(0.03, 0.035, 0.88, 6, 0, 0, 0);
        postB.rotateX(0.32);
        postB.translate(tx, 0.4, -1.94);
        push('woodDark', postL);
        push('woodDark', postR);
        push('woodDark', postB);
        push('wood', rbox(0.42, 0.035, 0.035, 0.008, tx, 0.28, -1.78));
        push('bambooDry', torus(0.055, 0.015, 5, 10).translate(tx, 0.84, -1.8));

        // Đế rơm cuộn tròn nhiều vòng
        for (const [rCoil, cMat] of [
          [0.26, 'thatchWarm'],
          [0.21, 'bambooDry'],
          [0.16, 'thatch'],
        ] as const) {
          const coil = torus(rCoil, 0.034, 7, 16);
          coil.rotateX(-0.15);
          coil.translate(tx, 0.62, -1.76);
          push(cMat, coil);
        }
        const strawBack = cyl(0.27, 0.27, 0.08, 16, 0, 0, 0);
        strawBack.rotateX(Math.PI / 2 - 0.15);
        strawBack.translate(tx, 0.62, -1.78);
        push('bambooDry', strawBack);

        // Các vòng bia đồng tâm: Trắng -> Xanh sẫm -> Đỏ -> Tâm vàng
        for (const [rad, depth, rMat] of [
          [0.21, 0.09, 'targetWhite'],
          [0.145, 0.1, 'woodDark'],
          [0.095, 0.11, bannerMat],
          [0.042, 0.12, 'gold'],
        ] as const) {
          const disc = cyl(rad, rad, depth, 14, 0, 0, 0);
          disc.rotateX(Math.PI / 2 - 0.15);
          disc.translate(tx, 0.62, -1.75);
          push(rMat, disc);
        }

        // 2-3 mũi tên có mũi thép và lông đuôi găm trên bia
        const arrowOffsets =
          tIdx % 2 === 0
            ? [[-0.03, 0.04, 0.08], [0.05, -0.02, -0.1]]
            : [[0.01, 0.01, 0.04], [-0.07, -0.04, 0.12], [0.06, 0.06, -0.06]];
        for (const [ax, ay, yaw] of arrowOffsets) {
          const arrow = cyl(0.01, 0.01, 0.38, 5, 0, 0, 0);
          arrow.rotateX(Math.PI / 2 - 0.24);
          arrow.rotateY(yaw);
          arrow.translate(tx + ax, 0.62 + ay, -1.56);
          push('woodWarm', arrow);
          const fletch = rbox(0.036, 0.008, 0.06, 0.002, 0, 0, 0);
          fletch.rotateX(-0.24);
          fletch.rotateY(yaw);
          fletch.translate(tx + ax + Math.sin(yaw) * 0.14, 0.66 + ay, -1.4);
          push('targetWhite', fletch);
        }
      }

      // 5. Hai giá binh khí & khiên mây dựa vào giá dọc cạnh trái sân tập
      for (const rz of [0.1, 1.15]) {
        push('woodDark', rbox(0.1, 0.06, 0.82, 0.01, -1.92, 0.52, rz));
        push('woodDark', rbox(0.1, 0.06, 0.82, 0.01, -1.92, 0.88, rz));
        for (const pz of [rz - 0.34, rz + 0.34]) {
          push('woodDark', cyl(0.032, 0.04, 0.96, 6, -1.92, 0.5, pz));
        }
        for (const [wz, isHalberd] of [[rz - 0.22, false], [rz, true], [rz + 0.22, false]] as const) {
          push('woodWarm', cyl(0.016, 0.022, 1.05, 6, -1.92, 0.65, wz));
          push('gold', cyl(0.025, 0.025, 0.04, 7, -1.92, 1.16, wz));
          push(bannerMat, cone(0.038, 0.11, 6, -1.92, 1.1, wz));
          if (isHalberd) {
            const blade = extrudeDetailedHalberd();
            blade.translate(-1.92, 1.28, wz);
            push('steel', blade);
          } else {
            const head = extrudeSpearHead();
            head.translate(-1.92, 1.28, wz);
            push('steel', head);
          }
        }
        // Khiên tròn nghiêng dựa hẳn vào thanh ngang của giá binh khí (chân trên đất -1.68, đỉnh tựa giá -1.87)
        const shield = cyl(0.24, 0.24, 0.042, 14, 0, 0, 0);
        shield.rotateZ(-Math.PI / 2 + 0.38);
        shield.translate(-1.78, 0.28, rz);
        push('woodWarm', shield);
        const shieldRim = torus(0.24, 0.016, 6, 14);
        shieldRim.rotateY(Math.PI / 2);
        shieldRim.rotateZ(0.38);
        shieldRim.translate(-1.78, 0.28, rz);
        push('woodDark', shieldRim);
        push('gold', sphere(0.048, -1.75, 0.29, rz));
      }

      // 6. Ba hình nhân rơm siêu chi tiết với hàng chục sợi rơm cong tự nhiên (dùng 6 mẫu TubeGeometry clone để khởi tạo tức thì)
      const strawTemplates = Array.from({ length: 6 }, (_, ti) => {
        const bend = ((ti % 3) - 1) * 0.032;
        const twist = ((Math.floor(ti / 3) % 2) * 2 - 1) * 0.025;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, -0.25, 0),
          new THREE.Vector3(bend * 0.35, -0.06, twist * 0.35),
          new THREE.Vector3(-bend * 0.15, 0.11, -twist * 0.25),
          new THREE.Vector3(bend, 0.25, twist),
        ]);
        return new THREE.TubeGeometry(curve, 5, 0.012, 4, false);
      });
      const makeCurvedStraw = (len: number, radius: number, seed: number) => {
        const g = strawTemplates[Math.floor(Math.abs(seed)) % strawTemplates.length].clone();
        const rScale = radius / 0.012;
        g.scale(rScale, len / 0.5, rScale);
        return g;
      };

      const strawDummyMats: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft', 'bambooDry'];
      for (const [dIdx, [dx, dz]] of ([[1.75, -0.35], [1.75, 0.45], [1.75, 1.25]] as const).entries()) {
        // Cọc gỗ & thanh vai ngang
        push('woodDark', cyl(0.036, 0.045, 1.04, 6, dx, 0.52, dz));
        push('wood', rbox(0.05, 0.05, 0.6, 0.01, dx, 0.8, dz));

        // Lõi rơm bện dày bên trong
        push('thatchWarm', cyl(0.095, 0.135, 0.5, 10, dx, 0.62, dz));
        push('thatch', sphere(0.095, dx, 1.0, dz));

        // 48 sợi rơm cong uốn lượn tự nhiên xếp 2 lớp quanh thân & tà loe
        for (let s = 0; s < 48; s++) {
          const seed = dIdx * 97 + s * 13.7;
          const ang = (s / 48) * Math.PI * 2 + (hash01(seed) - 0.5) * 0.12;
          const isOuter = s % 2 === 0;
          const sr = (isOuter ? 0.118 : 0.098) + (hash01(seed + 1) - 0.5) * 0.018;
          const len = (isOuter ? 0.52 : 0.46) + hash01(seed + 2) * 0.08;
          const stalk = makeCurvedStraw(len, 0.011 + hash01(seed + 5) * 0.004, s + dIdx);
          stalk.rotateZ(-Math.cos(ang) * (isOuter ? 0.2 : 0.11));
          stalk.rotateX(Math.sin(ang) * (isOuter ? 0.2 : 0.11));
          stalk.translate(dx + Math.cos(ang) * sr, 0.62 + (hash01(seed + 6) - 0.5) * 0.03, dz + Math.sin(ang) * sr);
          push(strawDummyMats[(s + dIdx) % 4], stalk);
        }
        // Dây thừng siết eo, ngực & cổ
        push('woodDark', torus(0.132, 0.016, 6, 14).rotateX(Math.PI / 2).translate(dx, 0.54, dz));
        push('woodDark', torus(0.122, 0.015, 6, 14).rotateX(Math.PI / 2).translate(dx, 0.71, dz));
        push('woodDark', torus(0.094, 0.015, 6, 12).rotateX(Math.PI / 2).translate(dx, 0.88, dz));

        // Bó 14 sợi rơm cong mỗi bên cánh tay ngang + dây buộc cổ tay
        for (const side of [-1, 1]) {
          for (let a = 0; a < 14; a++) {
            const seed = dIdx * 53 + a * 11.3 + (side > 0 ? 7 : 0);
            const aa = (a / 14) * Math.PI * 2;
            const rr = a < 2 ? 0.012 : 0.034 + hash01(seed) * 0.012;
            const armStraw = makeCurvedStraw(0.27 + hash01(seed + 1) * 0.05, 0.011, a + dIdx);
            armStraw.rotateX(Math.PI / 2 + (hash01(seed + 4) - 0.5) * 0.18);
            armStraw.rotateZ((hash01(seed + 5) - 0.5) * 0.18);
            armStraw.translate(dx + Math.cos(aa) * rr, 0.8 + Math.sin(aa) * rr, dz + side * 0.2);
            push(strawDummyMats[(a + dIdx) % 4], armStraw);
          }
          push('woodDark', torus(0.048, 0.011, 5, 10).rotateY(Math.PI / 2).translate(dx, 0.8, dz + side * 0.26));
        }

        // Đầu bó 24 sợi rơm cong ôm tròn & chỏm rơm tua tủa tự nhiên trên đỉnh
        for (let h = 0; h < 24; h++) {
          const seed = dIdx * 71 + h * 19.1;
          const ang = (h / 24) * Math.PI * 2;
          const hStalk = makeCurvedStraw(0.27 + hash01(seed) * 0.06, 0.01, h + dIdx);
          hStalk.rotateZ(-Math.cos(ang) * (0.18 + hash01(seed + 3) * 0.12));
          hStalk.rotateX(Math.sin(ang) * (0.18 + hash01(seed + 3) * 0.12));
          hStalk.translate(dx + Math.cos(ang) * 0.072, 1.0, dz + Math.sin(ang) * 0.072);
          push(strawDummyMats[(h + dIdx) % 4], hStalk);
        }
        push('woodDark', torus(0.085, 0.014, 5, 12).rotateX(Math.PI / 2).translate(dx, 1.09, dz));
      }

      // 7. Tạ đá tập thể lực đặt gọn bên phải lối vào (giữ lối cổng vào thông thoáng hoàn toàn)
      for (const [wx, wz] of [[1.35, 1.72], [1.72, 1.78]]) {
        push('stone', rbox(0.24, 0.16, 0.24, 0.03, wx, 0.14, wz));
        const bar = cyl(0.022, 0.022, 0.28, 6, 0, 0, 0);
        bar.rotateZ(Math.PI / 2);
        bar.translate(wx, 0.25, wz);
        push('woodDark', bar);
      }

      // 8. Thùng nước ghép từ 14 mảnh gỗ + đai sắt + gáo múc nước đặt gọn bên trái sân
      push('stoneDark', cyl(0.23, 0.25, 0.05, 10, -1.42, 0.08, 1.88));
      const staveCount = 14;
      for (let i = 0; i < staveCount; i++) {
        const ang = (i / staveCount) * Math.PI * 2;
        const stave = rbox(0.082, 0.42, 0.028, 0.006, 0, 0, 0);
        stave.rotateY(-ang + Math.PI / 2);
        stave.translate(-1.42 + Math.cos(ang) * 0.2, 0.31, 1.88 + Math.sin(ang) * 0.2);
        push(i % 2 === 0 ? 'wood' : 'woodWarm', stave);
      }
      push('iron', torus(0.218, 0.012, 6, 16).rotateX(Math.PI / 2).translate(-1.42, 0.18, 1.88));
      push('iron', torus(0.218, 0.012, 6, 16).rotateX(Math.PI / 2).translate(-1.42, 0.43, 1.88));
      const ladle = cyl(0.012, 0.012, 0.34, 5, 0, 0, 0);
      ladle.rotateZ(Math.PI / 2);
      ladle.rotateY(0.4);
      ladle.translate(-1.42, 0.53, 1.88);
      push('woodWarm', ladle);

      } else if (tier === 2) {
        // =========================================================================
        // CẤP 2 (KIẾN TRÚC ĐỘC LẬP): DOANH TRẠI THAO TRƯỜNG GỖ LIM — NHÀ LÍNH MÁI NGÓI + SÂN TẬP QUY CỦ
        // =========================================================================
        push('earthDark', createOrganicEarthMound(4.78, 4.78, 0.07, 15.2).translate(0, 0.02, 0));
        push('earth', createOrganicEarthMound(4.56, 4.56, 0.065, 20.4).translate(0, 0.045, 0));

        // Hàng rào gỗ lim thấp quy củ bao quanh thao trường (bỏ rào tre Cấp 1)
        const addTimberFence = (x1: number, z1: number, x2: number, z2: number, posts: number) => {
          const len = Math.hypot(x2 - x1, z2 - z1);
          const mx = (x1 + x2) * 0.5;
          const mz = (z1 + z2) * 0.5;
          const isH = Math.abs(x2 - x1) >= Math.abs(z2 - z1);
          for (const ry of [0.24, 0.46]) {
            push('woodWarm', box(isH ? len : 0.055, 0.055, isH ? 0.055 : len, mx, ry, mz));
          }
          for (let i = 0; i < posts; i++) {
            const t = posts === 1 ? 0.5 : i / (posts - 1);
            push('woodDark', rbox(0.09, 0.62, 0.09, 0.012, x1 + (x2 - x1) * t, 0.34, z1 + (z2 - z1) * t));
          }
        };
        addTimberFence(-2.22, -2.22, 2.22, -2.22, 7);
        addTimberFence(-2.22, -2.22, -2.22, 2.22, 7);
        addTimberFence(2.22, -2.22, 2.22, 2.22, 7);
        addTimberFence(-2.22, 2.22, -1.06, 2.22, 3);
        addTimberFence(1.06, 2.22, 2.22, 2.22, 3);

        // Cổng Trại Gỗ Lim Lợp Ngói 3D phía trước (z = 2.22)
        for (const px of [-1.04, 1.04]) {
          push('stoneDark', rbox(0.24, 0.16, 0.24, 0.015, px, 0.12, 2.22));
          push('woodDark', rbox(0.14, 1.40, 0.14, 0.014, px, 0.82, 2.22));
        }
        push('woodDark', rbox(2.38, 0.13, 0.20, 0.014, 0, 1.46, 2.22));
        addVietnameseTiledRoof(2.58, 0.38, 0.38, 0.28, 0, 1.52, 2.22, { courses: 2, ribSpacing: 0.20, upturnedCorners: true });
        addVietnameseLantern(-0.62, 1.26, 2.22, 0.84, 'hanging');
        addVietnameseLantern(0.62, 1.26, 2.22, 0.84, 'hanging');

        // Nhà Lính Doanh Trại phía sau (z = -1.36, w = 3.52, d = 1.18) lợp mái ngói 2 dốc 3D
        const bz = -1.36;
        push('stoneDark', rbox(3.64, 0.18, 1.32, 0.016, 0, 0.15, bz));
        push('stonePale', rbox(0.92, 0.08, 0.24, 0.01, 0, 0.14, bz + 0.72));
        push('plaster', rbox(3.38, 0.86, 1.06, 0.014, 0, 0.68, bz));
        for (const cx of [-1.68, -0.56, 0.56, 1.68]) {
          push('woodDark', cyl(0.048, 0.056, 0.90, 7, cx, 0.69, bz + 0.54));
          push('woodDark', cyl(0.048, 0.056, 0.90, 7, cx, 0.69, bz - 0.54));
        }
        push('woodDark', rbox(0.76, 0.74, 0.07, 0.01, 0, 0.62, bz + 0.54));
        push('woodWarm', box(0.64, 0.64, 0.08, 0, 0.62, bz + 0.544));
        for (const wx of [-1.12, 1.12]) {
          push('woodDark', rbox(0.62, 0.38, 0.07, 0.01, wx, 0.76, bz + 0.54));
          push('earthDark', box(0.52, 0.28, 0.08, wx, 0.76, bz + 0.54));
        }
        for (const gx of [-1.68, 1.68]) {
          const g = extrudeGableTriangle(1.12, 0.48, 0.055);
          g.rotateY(Math.PI / 2);
          g.translate(gx, 1.36, bz);
          push('plaster', g);
        }
        addVietnameseTiledRoof(3.74, 0.78, 0.78, 0.50, 0, 1.12, bz, { courses: 3, ribSpacing: 0.21, upturnedCorners: true });

        // Bố trí sân tập gọn & thoáng giữa trung tâm: 2 giá binh khí bên trái, 3 bia cung bên phải, trống lệnh cạnh thềm nhà lính
        addBarracksRack(-1.74, 0.10, 0.34, Math.PI / 2);
        addBarracksRack(-1.74, 0.10, 1.32, Math.PI / 2);
        addTargetStand(1.74, 0.10, -0.02, -Math.PI / 2);
        addTargetStand(1.74, 0.10, 0.74, -Math.PI / 2);
        addTargetStand(1.74, 0.10, 1.50, -Math.PI / 2);
        addDrillDrum(-1.26, 0.10, -0.42, 0.80, -0.55);

      } else if (tier === 3) {
        // =========================================================================
        // CẤP 3 (KIẾN TRÚC ĐỘC LẬP): VÕ TRƯỜNG ĐIỂM BINH — ĐÀI CHỈ HUY MÁI ĐAO 4 MẶT + NHÀ KHÍ GIỚI & BÃI TẬP
        // =========================================================================
        push('stoneDark', rbox(4.68, 0.12, 4.68, 0.018, 0, 0.06, 0));
        push('earth', rbox(4.36, 0.04, 4.36, 0.01, 0, 0.125, 0));
        // Đường trục lát đá xanh dẫn thẳng từ cửa Võ Trường lên Đài Điểm Binh
        push('stoneWarm', rbox(1.12, 0.03, 2.74, 0.008, 0, 0.145, 0.78));

        // Tường bao đá thấp & đôi trụ cổng Võ Trường + hỏa đài rực lửa hai bên lối vào
        for (const sgn of [-1, 1] as const) {
          push('stoneDark', rbox(1.26, 0.42, 0.16, 0.012, sgn * 1.62, 0.33, 2.22));
          push('stonePale', rbox(1.30, 0.055, 0.20, 0.01, sgn * 1.62, 0.56, 2.22));
          push('stoneDark', rbox(0.16, 0.42, 4.44, 0.012, sgn * 2.22, 0.33, 0));
          push('stonePale', rbox(0.20, 0.055, 4.48, 0.01, sgn * 2.22, 0.56, 0));
          // Trụ cổng Võ Trường + hỏa đài
          push('stonePale', rbox(0.26, 0.96, 0.26, 0.015, sgn * 0.96, 0.58, 2.22));
          push('gold', sphere(0.065, sgn * 0.96, 1.12, 2.22));
          addFireBrazier(sgn * 0.96, 0.14, 1.72, 0.92);
        }
        push('stoneDark', rbox(4.56, 0.42, 0.16, 0.012, 0, 0.33, -2.22));
        push('stonePale', rbox(4.60, 0.055, 0.20, 0.01, 0, 0.56, -2.22));

        // ĐÀI ĐIỂM BINH TRUNG TÂM PHÍA SAU (z = -1.36) — Bệ đá cao + 4 cột gỗ lim + Mái ngói 4 mặt đao cong + Đôi cờ hiệu
        const tz = -1.36;
        push('stoneDark', rbox(2.58, 0.34, 1.46, 0.018, 0, 0.30, tz));
        push('stonePale', rbox(2.64, 0.045, 1.52, 0.01, 0, 0.48, tz));
        for (let st = 0; st < 3; st++) {
          push('stonePale', rbox(1.06, 0.10, 0.18, 0.01, 0, 0.41 - st * 0.10, -0.52 + st * 0.16));
        }
        for (const cx of [-1.06, 1.06]) {
          for (const cz of [tz - 0.54, tz + 0.54]) {
            push('woodDark', cyl(0.056, 0.066, 1.06, 8, cx, 1.02, cz));
          }
        }
        // Bình phong gỗ-son chắn lưng Đài Điểm Binh
        push('woodDark', rbox(1.88, 0.78, 0.10, 0.012, 0, 0.90, tz - 0.54));
        push(bannerMat, box(1.66, 0.60, 0.11, 0, 0.92, tz - 0.535));
        addVietnameseHippedRoof(2.74, 1.66, 1.38, 0.68, 0, 1.54, tz, {
          ribSpacing: 0.20,
          upturnedCorners: true,
          goldFinials: true,
        });
        for (const lx of [-0.62, 0.62]) {
          addVietnameseLantern(lx, 1.36, tz + 0.56, 0.82, 'hanging');
        }
        // Trống lệnh trên bệ Đài Điểm Binh & đôi cờ chiến lệnh 2 bên
        addDrillDrum(-0.62, 0.50, tz + 0.16, 0.72, -0.45);
        for (const fx of [-1.52, 1.52]) {
          push('woodDark', cyl(0.032, 0.038, 2.08, 6, fx, 1.18, tz + 0.52));
          push(bannerMat, box(0.46, 0.30, 0.032, fx + (fx < 0 ? 0.23 : -0.23), 1.98, tz + 0.52));
          push('gold', sphere(0.058, fx, 2.24, tz + 0.52));
        }

        // Nhà Khí Giới mở mặt bên Tây (x = -1.72, z = 0.56) che giá giáo mác & khiên
        push('stoneDark', rbox(0.84, 0.14, 1.92, 0.014, -1.72, 0.20, 0.56));
        for (const pz of [-0.30, 0.56, 1.42]) {
          push('woodDark', cyl(0.04, 0.046, 0.96, 6, -1.36, 0.74, pz));
          push('woodDark', cyl(0.04, 0.046, 0.84, 6, -2.06, 0.68, pz));
        }
        addVietnameseTiledRoof(2.04, 0.48, 0.48, 0.34, -1.72, 1.18, 0.56, {
          courses: 2,
          ribSpacing: 0.20,
          rotY: Math.PI / 2,
          upturnedCorners: true,
        });
        addBarracksRack(-1.68, 0.28, 0.12, Math.PI / 2);
        addBarracksRack(-1.68, 0.28, 1.04, Math.PI / 2);

        // Khu bắn cung & cọc gỗ luyện võ bên Đông (gọn, không rối)
        addTargetStand(1.76, 0.14, -0.06, -Math.PI / 2);
        addTargetStand(1.76, 0.14, 0.66, -Math.PI / 2);
        addTargetStand(1.76, 0.14, 1.38, -Math.PI / 2);

      } else {
        // =========================================================================
        // CẤP 4 (KIẾN TRÚC ĐỘC LẬP): ĐẠI QUÂN DOANH TINH NHUỆ — CẤM QUÂN VÕ TRƯỜNG HOÀNG THÀNH
        // =========================================================================
        push('stoneDark', rbox(4.70, 0.16, 4.70, 0.018, 0, 0.08, 0));
        push('stoneWarm', rbox(4.46, 0.04, 4.46, 0.01, 0, 0.17, 0));
        // Sân duyệt quân tinh nhuệ lát đá sáng chính giữa
        push('stonePale', rbox(2.12, 0.03, 2.18, 0.01, 0, 0.19, 0.74));

        // Tường đá có mái ngói che bao quanh doanh trại + Cổng Võ Trường mái ngói 3D phía trước
        for (const sgn of [-1, 1] as const) {
          push('stoneDark', rbox(1.36, 0.46, 0.16, 0.012, sgn * 1.60, 0.40, 2.22));
          push(tileRoofMat, rbox(1.42, 0.08, 0.26, 0.01, sgn * 1.60, 0.66, 2.22));
          push('stoneDark', rbox(0.16, 0.46, 4.46, 0.012, sgn * 2.24, 0.40, 0));
          push(tileRoofMat, rbox(0.26, 0.08, 4.52, 0.01, sgn * 2.24, 0.66, 0));
          // Cột cổng & hỏa đài
          push('stonePale', rbox(0.28, 1.32, 0.28, 0.015, sgn * 0.84, 0.82, 2.22));
          addFireBrazier(sgn * 0.92, 0.18, 1.66, 0.96);
        }
        push('stoneDark', rbox(4.56, 0.48, 0.16, 0.012, 0, 0.40, -2.24));
        push(tileRoofMat, rbox(4.62, 0.08, 0.26, 0.01, 0, 0.68, -2.24));
        // Mái cổng Võ Trường 3D
        push('woodDark', rbox(2.04, 0.14, 0.24, 0.012, 0, 1.46, 2.22));
        addVietnameseTiledRoof(2.26, 0.42, 0.42, 0.34, 0, 1.52, 2.22, {
          courses: 2,
          ribSpacing: 0.20,
          upturnedCorners: true,
          goldFinials: true,
        });

        // VÕ ĐƯỜNG HOÀNG THÀNH PHÍA SAU (z = -1.32) — Bệ đá cao + Hàng cột son + Hoành Phi + Mái ngói 4 mặt đao cong nạm vàng
        const hz = -1.32;
        push('stoneDark', rbox(3.48, 0.34, 1.56, 0.018, 0, 0.34, hz));
        push('stonePale', rbox(3.56, 0.045, 1.64, 0.01, 0, 0.52, hz));
        for (let st = 0; st < 3; st++) {
          push('stonePale', rbox(1.18, 0.10, 0.18, 0.01, 0, 0.45 - st * 0.10, -0.44 + st * 0.16));
        }
        push('plaster', rbox(3.04, 1.02, 1.04, 0.014, 0, 1.05, hz - 0.14));
        for (const cx of [-1.54, -0.78, 0.78, 1.54]) {
          push(bannerMat, cyl(0.056, 0.066, 1.06, 8, cx, 1.06, hz + 0.64));
          push('gold', torus(0.06, 0.012, 5, 8).rotateX(Math.PI / 2).translate(cx, 1.50, hz + 0.64));
        }
        push('woodDark', rbox(3.24, 0.10, 0.12, 0.012, 0, 1.58, hz + 0.64));
        // Cửa Võ Đường sơn son & Hoành Phi đại tự
        push('woodDark', rbox(1.02, 0.88, 0.075, 0.01, 0, 0.98, hz + 0.38));
        for (const dx of [-0.24, 0.24]) {
          push(bannerMat, box(0.40, 0.76, 0.085, dx, 0.98, hz + 0.385));
        }
        push('gold', rbox(0.86, 0.23, 0.06, 0.01, 0, 1.44, hz + 0.66));
        push(bannerMat, box(0.76, 0.15, 0.07, 0, 1.44, hz + 0.664));

        addVietnameseHippedRoof(3.74, 1.84, 1.88, 0.86, 0, 1.60, hz, {
          ribSpacing: 0.20,
          upturnedCorners: true,
          goldFinials: true,
        });
        for (const lx of [-0.74, 0.74]) {
          addVietnameseLantern(lx, 1.40, hz + 0.68, 0.86, 'hanging');
        }

        // Hành lang Khí Giới Tinh Nhuệ bên Tây (x = -1.78, z = 0.56) cột son mái ngói + Trống Trận & Giá Vũ Khí
        push('stoneDark', rbox(0.84, 0.14, 1.88, 0.014, -1.78, 0.24, 0.56));
        for (const pz of [-0.28, 0.56, 1.40]) {
          push(bannerMat, cyl(0.042, 0.048, 0.98, 7, -1.42, 0.78, pz));
        }
        addVietnameseTiledRoof(1.98, 0.48, 0.48, 0.34, -1.78, 1.24, 0.56, {
          courses: 2,
          ribSpacing: 0.20,
          rotY: Math.PI / 2,
          upturnedCorners: true,
          goldFinials: true,
        });
        addDrillDrum(-1.74, 0.32, 0.14, 0.68, Math.PI / 2);
        addBarracksRack(-1.74, 0.32, 1.04, Math.PI / 2);

        // Trường Bắn Cung & Luyện Võ Tinh Nhuệ bên Đông (x = +1.76) + đôi cờ đại kỳ 2 góc trước Võ Đường
        addTargetStand(1.76, 0.18, -0.02, -Math.PI / 2);
        addTargetStand(1.76, 0.18, 0.68, -Math.PI / 2);
        addTargetStand(1.76, 0.18, 1.38, -Math.PI / 2);
        for (const fx of [-1.86, 1.86]) {
          push('woodDark', cyl(0.034, 0.04, 2.24, 6, fx, 1.30, -0.46));
          push(bannerMat, box(0.48, 0.32, 0.034, fx + (fx < 0 ? 0.24 : -0.24), 2.18, -0.46));
          push('gold', sphere(0.06, fx, 2.44, -0.46));
        }
      }
      break;
    }

    case 'wall': {
      // 1x1 Tường/Lũy: Cấp 1 (Lũy tre 2 lớp), Cấp 2 (Lũy đất kè gỗ & sàn đứng), Cấp 3+ (Tường đá xây lỗ châu mai)
      if (tier >= 2) {
        const isStoneWall = tier >= 3;
        const bodyMat: MaterialKey = isStoneWall ? 'stone' : 'earthDark';
        const capMat: MaterialKey = isStoneWall ? 'stonePale' : 'woodDark';
        const trimMat: MaterialKey = isStoneWall ? 'stoneDark' : 'wood';
        const wallH = isStoneWall ? 1.12 : 0.92;
        const wallThick = isStoneWall ? 0.52 : 0.46;

        const addRampartSpan = (axis: 'x' | 'z', len: number, offX: number, offZ: number) => {
          const w = axis === 'x' ? len : wallThick;
          const d = axis === 'z' ? len : wallThick;
          push(bodyMat, box(w, wallH, d, offX, wallH * 0.5, offZ));
          push(trimMat, box(w + 0.04, 0.14, d + 0.04, offX, 0.07, offZ));
          if (isStoneWall) {
            // Sàn đi tuần & lỗ châu mai trên đỉnh thành đá
            push(capMat, box(w, 0.06, d * 0.65, offX, wallH + 0.02, offZ));
            const count = Math.max(1, Math.round(len / 0.32));
            for (let i = 0; i < count; i++) {
              const along = -len * 0.5 + ((i + 0.5) / count) * len;
              for (const side of [-1, 1]) {
                if (axis === 'x') {
                  push('stoneDark', box(0.18, 0.22, 0.11, offX + along, wallH + 0.12, offZ + side * (wallThick * 0.42)));
                } else {
                  push('stoneDark', box(0.11, 0.22, 0.18, offX + side * (wallThick * 0.42), wallH + 0.12, offZ + along));
                }
              }
            }
          } else {
            // Sàn gỗ + cọc gỗ vót nhọn gia cố trên bờ lũy đất
            push(capMat, box(w, 0.07, d * 0.85, offX, wallH + 0.02, offZ));
            const count = Math.max(1, Math.round(len / 0.24));
            for (let i = 0; i < count; i++) {
              const along = -len * 0.5 + ((i + 0.5) / count) * len;
              if (axis === 'x') {
                push('woodDark', cyl(0.04, 0.048, 0.42, 6, offX + along, wallH + 0.22, offZ));
                push('iron', cone(0.042, 0.10, 6, offX + along, wallH + 0.46, offZ));
              } else {
                push('woodDark', cyl(0.04, 0.048, 0.42, 6, offX, wallH + 0.22, offZ + along));
                push('iron', cone(0.042, 0.10, 6, offX, wallH + 0.46, offZ + along));
              }
            }
          }
        };

        // Trụ góc trung tâm nối khít mọi hướng tường
        push(bodyMat, box(wallThick + 0.04, wallH + 0.04, wallThick + 0.04, 0, (wallH + 0.04) * 0.5, 0));
        push(capMat, box(wallThick + 0.08, 0.08, wallThick + 0.08, 0, wallH + 0.05, 0));

        if (wallMask === 0) {
          addRampartSpan('x', 0.88, 0, 0);
        } else {
          if (wallMask & 1) addRampartSpan('z', 0.52, 0, -0.26);
          if (wallMask & 2) addRampartSpan('z', 0.52, 0, 0.26);
          if (wallMask & 4) addRampartSpan('x', 0.52, 0.26, 0);
          if (wallMask & 8) addRampartSpan('x', 0.52, -0.26, 0);
        }
        break;
      }

      // Cấp 1: Lũy tre 2 lớp dựa sát khít vào kẽ nhau, thân tre biến thiên ngẫu nhiên tự nhiên, không đúp góc / không xuyên nhau
      const poleH = 0.88 + tier * 0.07;
      const rPole = 0.06;
      const rowOff = 0.058; // Hai hàng dựa sát khít: cây hàng đối diện lọt vào kẽ giữa 2 cây hàng này mà không xuyên nhau

      // Ụ đất chân tường nối liền mạch theo các hướng wallMask
      push('earthDark', createOrganicEarthMound(0.76, 0.76, 0.14, 21.5 + wallMask));
      if (wallMask & 1) {
        push('earthDark', createOrganicEarthMound(0.72, 0.64, 0.135, 22.1).translate(0, 0, -0.26));
      }
      if (wallMask & 2) {
        push('earthDark', createOrganicEarthMound(0.72, 0.64, 0.135, 22.7).translate(0, 0, 0.26));
      }
      if (wallMask & 4) {
        push('earthDark', createOrganicEarthMound(0.64, 0.72, 0.135, 23.3).translate(0.26, 0, 0));
      }
      if (wallMask & 8) {
        push('earthDark', createOrganicEarthMound(0.64, 0.72, 0.135, 23.9).translate(-0.26, 0, 0));
      }

      // Hàm dựng cây tre chuẩn mẫu ngẫu nhiên nhẹ (nghiêng nhẹ ra ngoài hoặc dọc hàng để 2 hàng không xuyên qua nhau)
      const addBeveledBamboo = (
        r: number,
        h: number,
        joints: number,
        x: number,
        y: number,
        z: number,
        inwardX: number,
        inwardZ: number,
        seed: number
      ) => {
        // Chỉ nghiêng nhẹ dọc hàng hoặc hơi ngả ra ngoài (không bao giờ ngả vào tâm xuyên sang hàng đối diện)
        const alongLean = (hash01(seed + 2) - 0.5) * 0.035;
        const outLean = hash01(seed + 3) * 0.024;
        const leanX = inwardZ !== 0 ? -inwardZ * outLean : alongLean;
        const leanZ = inwardX !== 0 ? inwardX * outLean : -alongLean;
        const yawJitter = (hash01(seed + 4) - 0.5) * 0.36;

        const culm = createBambooCulmLathe(r, h, joints);
        culm.rotateX(leanX);
        culm.rotateZ(leanZ);
        culm.translate(x, y, z);
        push('bamboo', culm);

        const tip = createSlicedHollowBambooTip(r);
        // Trong createSlicedHollowBambooTip, cạnh cao nhất nằm ở -Z => xoay +PI quanh Y để quay về (inwardX, inwardZ)
        const yaw = Math.atan2(inwardX, inwardZ) + Math.PI + yawJitter;
        for (const part of [tip.outerGreen, tip.innerWall, tip.hollowCore]) {
          part.rotateY(yaw);
          // Đặt lên đỉnh thân tre ở hệ tọa độ thẳng đứng TRƯỚC khi nghiêng cùng góc leanX/leanZ để khớp 100%
          part.translate(0, h - 0.005, 0);
          part.rotateX(leanX);
          part.rotateZ(leanZ);
          part.translate(x, y, z);
        }

        push('bamboo', tip.outerGreen);
        push('bambooDry', tip.innerWall);
        push('earthDark', tip.hollowCore);
      };

      const addStaggeredWallSpan = (
        axis: 'x' | 'z',
        start: number,
        end: number,
        railStart = start,
        railEnd = end
      ) => {
        const len = Math.abs(end - start);
        const dir = end >= start ? 1 : -1;
        // Dùng bước chia đều 1.0 / 7 = 0.14286 để cây cuối ô N nối khít cây đầu ô N+1 không bao giờ hở khe
        const step = 1 / 7;
        const count = Math.max(1, Math.round(len / step));
        for (const rowSide of [-1, 1] as const) {
          const perp = rowSide * rowOff;
          // Xếp so le nửa bước để cây hàng đối diện lọt khít vào kẽ giữa 2 cây hàng này
          const stagger = rowSide === 1 ? step * 0.5 : 0;
          for (let i = 0; i < count; i++) {
            const along = start + dir * ((i + 0.5) * step + stagger);
            if (dir > 0 ? along > end + 0.02 : along < end - 0.02) continue;
            const seed = variant * 131 + i * 37 + (rowSide > 0 ? 19 : 7) + (axis === 'x' ? 3 : 53);
            const h = poleH * (0.85 + hash01(seed) * 0.26);
            const r = rPole * (0.9 + hash01(seed + 1) * 0.16);
            const joints = 3 + Math.floor(hash01(seed + 5) * 2);
            const alongJit = (hash01(seed + 6) - 0.5) * 0.008;
            if (axis === 'x') {
              addBeveledBamboo(r, h, joints, along + alongJit, 0.09, perp, 0, -rowSide, seed);
            } else {
              addBeveledBamboo(r, h, joints, perp, 0.09, along + alongJit, -rowSide, 0, seed);
            }
          }
          // 2 thanh giằng tre ngang buộc sát ngoài mỗi hàng
          const railPerp = rowSide * (rowOff + rPole * 0.94);
          const railLen = Math.abs(railEnd - railStart);
          const railMid = (railStart + railEnd) / 2;
          for (const ry of [0.38, 0.68]) {
            if (axis === 'x') {
              push('bambooDry', cyl(0.024, 0.024, railLen + 0.08, 6, 0, 0, 0).rotateZ(Math.PI / 2).translate(railMid, ry, railPerp));
            } else {
              push('bambooDry', cyl(0.024, 0.024, railLen + 0.08, 6, 0, 0, 0).rotateX(Math.PI / 2).translate(railPerp, ry, railMid));
            }
          }
        }
      };

      if (wallMask === 0) {
        addStaggeredWallSpan('x', -0.36, 0.36);
      } else {
        const hasN = (wallMask & 1) !== 0;
        const hasS = (wallMask & 2) !== 0;
        const hasE = (wallMask & 4) !== 0;
        const hasW = (wallMask & 8) !== 0;
        const isCorner = (hasE || hasW) && (hasN || hasS);

        if (isCorner) {
          // Ô góc: đặt đúng 4 cây tre cụm góc không chồng lấn + các nhánh bắt đầu từ ±0.16 để không đúp / không xuyên nhau
          const cornerSignX = hasE && !hasW ? 1 : hasW && !hasE ? -1 : 0;
          const cornerSignZ = hasS && !hasN ? 1 : hasN && !hasS ? -1 : 0;
          for (const [ci, [cx, cz]] of ([
            [-0.065, -0.065],
            [0.065, -0.065],
            [-0.065, 0.065],
            [0.065, 0.065],
          ] as const).entries()) {
            const cSeed = variant * 97 + ci * 29 + 11;
            const ch = poleH * (0.88 + hash01(cSeed) * 0.22);
            const cr = rPole * 0.96;
            const inX = cornerSignX !== 0 ? cornerSignX : -Math.sign(cx);
            const inZ = cornerSignZ !== 0 ? cornerSignZ : -Math.sign(cz);
            addBeveledBamboo(cr, ch, 4, cx, 0.09, cz, inX, inZ, cSeed);
          }
          if (hasW) addStaggeredWallSpan('x', -0.5, -0.15, -0.5, 0.06);
          if (hasE) addStaggeredWallSpan('x', 0.15, 0.5, -0.06, 0.5);
          if (hasN) addStaggeredWallSpan('z', -0.5, -0.15, -0.5, 0.06);
          if (hasS) addStaggeredWallSpan('z', 0.15, 0.5, -0.06, 0.5);
        } else {
          if (hasE && hasW) {
            addStaggeredWallSpan('x', -0.5, 0.5);
          } else {
            if (hasW) addStaggeredWallSpan('x', -0.5, 0.04);
            if (hasE) addStaggeredWallSpan('x', -0.04, 0.5);
          }
          if (hasN && hasS) {
            addStaggeredWallSpan('z', -0.5, 0.5);
          } else {
            if (hasN) addStaggeredWallSpan('z', -0.5, 0.04);
            if (hasS) addStaggeredWallSpan('z', -0.04, 0.5);
          }
        }
      }
      break;
    }

    case 'gate': {
      // === 3×1 CỔNG THÀNH (THIẾT KẾ MỚI ĐỘC LẬP TỪ CẤP 1 ĐẾN CẤP 3, KHỚP CHẶT 2 CÁNH CỔNG ĐÓNG MỞ) ===
      push('earthDark', createOrganicEarthMound(2.96, 0.96, 0.08, 25.1).translate(0, 0.03, 0));
      // Phiến đá lối đi giữa lòng cổng
      for (const [fx, fz] of [[-0.28, 0.16], [0.28, -0.14], [0.0, 0.02], [-0.32, -0.22], [0.30, 0.22]] as const) {
        push('stoneWarm', createNaturalFlagstone(0.42, 0.035, 0.32, fx * 11 + fz * 7).translate(fx, 0.08, fz));
      }

      if (tier === 1) {
        // CẤP 1: CỔNG LŨY TRE GỖ DU KÍCH — 2 chòi trụ gỗ-tre kết bó + cầu gác gỗ + mái tranh nhiều lớp (không dùng chóp nón)
        for (const sgn of [-1, 1] as const) {
          const bx = sgn * 1.14;
          // Trụ gỗ lim chính + hàng cọc tre vát nhọn hai bên khớp lũy tre cấp 1
          for (const [ox, oz] of [[-0.22, -0.26], [0.22, -0.26], [-0.22, 0.26], [0.22, 0.26]] as const) {
            push('woodDark', cyl(0.068, 0.078, 1.28, 7, bx + ox, 0.68, oz));
          }
          push('wood', rbox(0.56, 1.08, 0.62, 0.015, bx, 0.60, 0));
          // Ốp hàng cọc tre có đốt ở mặt ngoài hai trụ cổng
          for (let i = 0; i < 5; i++) {
            const tz = -0.32 + i * 0.16;
            const p = createBambooCulmLathe(0.034, 0.92 + (i % 2) * 0.08, 4);
            p.translate(bx + sgn * 0.30, 0.08, tz);
            push('bamboo', p);
            const tip = createSlicedHollowBambooTip(0.034);
            tip.outerGreen.translate(bx + sgn * 0.30, 1.00 + (i % 2) * 0.08, tz);
            tip.innerWall.translate(bx + sgn * 0.30, 1.00 + (i % 2) * 0.08, tz);
            tip.hollowCore.translate(bx + sgn * 0.30, 1.00 + (i % 2) * 0.08, tz);
            push('bamboo', tip.outerGreen);
            push('bambooDry', tip.innerWall);
            push('earthDark', tip.hollowCore);
          }
          // Đai gỗ ngang & đèn cột lối vào
          push('bambooDry', rbox(0.64, 0.06, 0.68, 0.01, bx, 0.42, 0));
          push('bambooDry', rbox(0.64, 0.06, 0.68, 0.01, bx, 0.88, 0));
          addVietnameseLantern(sgn * 1.08, 0.92, 0.58, 0.84, 'pole', 0.08, sgn * 0.14);
        }

        // Xà ngang gỗ lim & sàn gác ván gỗ bắc ngang cổng
        push('woodDark', rbox(2.74, 0.12, 0.78, 0.015, 0, 1.24, 0));
        push('woodWarm', rbox(2.82, 0.06, 0.88, 0.012, 0, 1.32, 0));
        // Lan can gỗ-tre bảo vệ trên mặt cầu gác
        for (const rz of [-0.40, 0.40]) {
          push('woodDark', rbox(2.76, 0.05, 0.055, 0.01, 0, 1.60, rz));
          push('bambooDry', rbox(2.76, 0.04, 0.045, 0.008, 0, 1.46, rz));
          for (const rx of [-1.32, -0.66, 0, 0.66, 1.32]) {
            push('woodDark', cyl(0.028, 0.032, 0.32, 6, rx, 1.48, rz));
          }
        }
        // 4 cột gỗ đỡ mái tranh chòi gác cổng
        for (const px of [-0.96, 0.96]) {
          for (const pz of [-0.32, 0.32]) {
            push('woodDark', cyl(0.046, 0.054, 0.68, 7, px, 1.68, pz));
          }
          const gTri = extrudeGableTriangle(0.76, 0.42, 0.05);
          gTri.rotateY(Math.PI / 2);
          gTri.translate(px, 2.22, 0);
          push('woodWarm', gTri);
        }
        // Mái tranh nhiều lớp (createThatchBundle + sống nóc bện rơm) thay thế chóp nón cũ
        const gThatchTones: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft'];
        for (let layer = 0; layer < 3; layer++) {
          const t = layer / 2;
          const yPos = 1.98 + t * 0.34;
          const zOff = 0.44 - t * 0.32;
          const cols = 10;
          const totalW = 2.52 - t * 0.08;
          const bundleW = totalW / cols + 0.035;
          for (let c = 0; c < cols; c++) {
            const seed = layer * 61 + c * 13.7;
            const bx = -totalW / 2 + (c + 0.5) * (totalW / cols);
            const bf = createThatchBundle(bundleW, 0.24, 0.048);
            bf.rotateX(0.62);
            bf.translate(bx, yPos, zOff);
            push(gThatchTones[(layer + c) % 3], bf);
            const bb = createThatchBundle(bundleW, 0.24, 0.048);
            bb.rotateY(Math.PI);
            bb.rotateX(-0.62);
            bb.translate(bx, yPos, -zOff);
            push(gThatchTones[(layer + c + 1) % 3], bb);
            void seed;
          }
        }
        const gBraid = createBraidedRidgeTube(2.42, 0);
        gBraid.scale(1, 0.72, 0.72);
        gBraid.translate(0, 2.40, 0);
        push('thatchDark', gBraid);
        // Cờ lệnh nhỏ trên góc trái lầu cổng
        push('woodDark', cyl(0.022, 0.026, 0.88, 6, -1.28, 1.88, 0.34));
        push(bannerMat, box(0.36, 0.24, 0.03, -1.10, 2.18, 0.34));

      } else if (tier === 2) {
        // CẤP 2: CỔNG THÀNH GỖ LIM ĐẾ ĐÁ — LẦU GÁC MÁI NGÓI 4 MẶT ĐAO CONG
        for (const sgn of [-1, 1] as const) {
          const bx = sgn * 1.14;
          // Trụ pháo đài đá xanh 2 bậc vững chắc + đá ốp góc sáng màu
          push('stoneDark', rbox(0.72, 0.78, 0.94, 0.018, bx, 0.43, 0));
          push('stone', rbox(0.64, 0.62, 0.86, 0.016, bx, 1.04, 0));
          push('stonePale', rbox(0.76, 0.06, 0.98, 0.012, bx, 0.82, 0));
          // Con sơn gỗ lim vươn đỡ sàn vọng lâu
          for (const cz of [-0.34, 0.34]) {
            push('woodDark', rbox(0.28, 0.14, 0.12, 0.012, sgn * 0.76, 1.24, cz));
          }
          addVietnameseLantern(sgn * 0.88, 1.12, 0.48, 0.82, 'hanging');
        }
        // Dầm gỗ lim vượt nhịp cổng + sàn vọng lâu nhô rộng
        push('woodDark', rbox(2.84, 0.16, 0.96, 0.015, 0, 1.38, 0));
        push('stonePale', rbox(2.90, 0.06, 1.04, 0.012, 0, 1.49, 0));
        // Lan can gỗ son bảo vệ mặt trước & sau lầu cổng
        for (const rz of [-0.46, 0.46]) {
          push('woodDark', rbox(2.84, 0.06, 0.07, 0.01, 0, 1.76, rz));
          push('woodWarm', box(2.76, 0.14, 0.05, 0, 1.62, rz));
          for (const rx of [-1.36, -0.68, 0, 0.68, 1.36]) {
            push('woodDark', rbox(0.08, 0.28, 0.09, 0.01, rx, 1.66, rz));
          }
        }
        // Vọng lâu gác cổng tường vôi kem + 6 cột gỗ lim + hoành phi cửa thành
        push('plaster', rbox(2.04, 0.64, 0.68, 0.014, 0, 1.84, 0));
        for (const cx of [-1.02, -0.34, 0.34, 1.02]) {
          for (const cz of [-0.34, 0.34]) {
            push('woodDark', cyl(0.044, 0.05, 0.68, 7, cx, 1.86, cz));
          }
        }
        // Ô cửa quan sát mặt trước & sau lầu gác
        for (const wx of [-0.66, 0.66]) {
          push('woodDark', rbox(0.38, 0.30, 0.72, 0.01, wx, 1.88, 0));
          push('earthDark', box(0.28, 0.20, 0.74, wx, 1.88, 0));
        }
        // Hoành phi cửa thành đặt giữa mặt tiền lầu gác
        push('gold', rbox(0.66, 0.20, 0.06, 0.01, 0, 1.86, 0.37));
        push(bannerMat, box(0.58, 0.13, 0.07, 0, 1.86, 0.374));

        // Mái ngói 4 mặt đao cong sắc nét
        addVietnameseHippedRoof(2.82, 1.24, 1.62, 0.56, 0, 2.16, 0, {
          ribSpacing: 0.20,
          upturnedCorners: true,
        });
        // Đôi cờ hiệu hai đầu lầu cổng (đặt gọn ngoài mép mái đao)
        for (const bx of [-1.38, 1.38]) {
          push('woodDark', cyl(0.025, 0.03, 0.96, 6, bx, 2.02, 0.44));
          push(bannerMat, box(0.36, 0.24, 0.03, bx + (bx < 0 ? 0.18 : -0.18), 2.34, 0.44));
          push('gold', sphere(0.044, bx, 2.52, 0.44));
        }

      } else {
        // CẤP 3: THÀNH MÔN ĐÁ XANH VỌNG LÂU — KIẾN TRÚC PHÁO ĐÀI THÀNH TÂY ĐÔ / ĐẠI LA
        for (const sgn of [-1, 1] as const) {
          const bx = sgn * 1.14;
          // Đài pháo đài đá xanh bề thế có bậc chân đế và viền đá trắng
          push('stoneDark', rbox(0.80, 0.44, 1.08, 0.018, bx, 0.24, 0));
          push('stone', rbox(0.74, 1.08, 1.00, 0.016, bx, 0.98, 0));
          push('stonePale', rbox(0.82, 0.06, 1.08, 0.012, bx, 1.50, 0));
          // Cặp hỏa đài sắt rèn rực lửa gác hai bên cửa thành
          addFireBrazier(bx, 0.08, 0.66, 0.90);
        }
        // Vòm đá giật cấp vượt qua cửa thành (đủ cao trên đỉnh 2 cánh cổng y = 1.06)
        push('stoneDark', rbox(1.76, 0.34, 0.96, 0.016, 0, 1.34, 0));
        push('stonePale', rbox(0.56, 0.14, 1.00, 0.012, 0, 1.24, 0));
        push('stonePale', rbox(2.96, 0.12, 1.12, 0.014, 0, 1.56, 0));

        // Tường răng cưa đá (nữ tường châu đầu) chạy quanh mặt thành
        for (const mx of [-1.32, -0.88, -0.44, 0, 0.44, 0.88, 1.32]) {
          push('stoneDark', rbox(0.28, 0.24, 0.11, 0.01, mx, 1.74, 0.50));
          push('stoneDark', rbox(0.28, 0.24, 0.11, 0.01, mx, 1.74, -0.50));
        }

        // Lầu Cổng Hoàng Thành cột son + tường vôi + cửa sổ song gỗ + Hoành Phi đại tự
        push('plaster', rbox(1.94, 0.66, 0.72, 0.014, 0, 1.94, 0));
        for (const cx of [-0.98, -0.34, 0.34, 0.98]) {
          for (const cz of [-0.36, 0.36]) {
            push(bannerMat, cyl(0.046, 0.052, 0.70, 7, cx, 1.96, cz));
            push('gold', torus(0.05, 0.011, 5, 8).rotateX(Math.PI / 2).translate(cx, 2.24, cz));
          }
        }
        for (const wx of [-0.66, 0.66]) {
          push('woodDark', rbox(0.40, 0.32, 0.76, 0.01, wx, 1.96, 0));
          push('earthDark', box(0.30, 0.22, 0.78, wx, 1.96, 0));
        }
        push('gold', rbox(0.74, 0.22, 0.065, 0.01, 0, 1.96, 0.39));
        push(bannerMat, box(0.64, 0.14, 0.075, 0, 1.96, 0.394));

        // Mái ngói 4 mặt đao cong nạm vàng đỉnh nóc uy nghi
        addVietnameseHippedRoof(2.58, 1.24, 1.32, 0.60, 0, 2.28, 0, {
          ribSpacing: 0.19,
          upturnedCorners: true,
          goldFinials: true,
        });
        // Đôi đèn lồng treo lầu cổng + 2 cột chiến kỳ góc thành (thoáng hẳn ngoài mái đao)
        for (const sgn of [-1, 1] as const) {
          addVietnameseLantern(sgn * 0.56, 2.12, 0.44, 0.74, 'hanging');
          const fx = sgn * 1.40;
          push('woodDark', cyl(0.028, 0.034, 1.24, 6, fx, 2.20, 0.44));
          push(bannerMat, box(0.42, 0.28, 0.032, fx + (sgn < 0 ? 0.21 : -0.21), 2.64, 0.44));
          push('gold', sphere(0.052, fx, 2.84, 0.44));
        }
      }
      break;
    }

    case 'watchtower': {
      // === 2x2 CHÒI CANH: 4 CẤP KIẾN TRÚC KHÁC BIỆT HOÀN TOÀN (KHÔNG ĐẺ TẦNG TRÊN NÓC) ===
      // Cấp 1: Chòi tre du kích 4 chân choãi mái tranh 2 dốc
      // Cấp 2: Tháp canh gỗ lim tầng trệt kín + sàn vươn rộng mái ngói 2 dốc cổ truyền
      // Cấp 3: Pháo đài đá xanh hình thang + tường răng cưa + mái hiên che cung thủ & Phong Hỏa Đài
      // Cấp 4: Đại pháo đài đá có vọng gác góc + nỏ liên châu phòng thủ
      const deckY = getWatchtowerDeckY(tier);
      const towerWoodTones: MaterialKey[] = ['wood', 'woodLight', 'woodWarm'];
      const pickTowerWood = (seed: number): MaterialKey =>
        towerWoodTones[Math.floor(hash01(seed) * towerWoodTones.length) % towerWoodTones.length];
      const towerThatchTones: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft'];
      const pickTowerThatch = (seed: number): MaterialKey =>
        towerThatchTones[Math.floor(hash01(seed) * towerThatchTones.length) % towerThatchTones.length];

      // 1. Nền đất nện hữu cơ & đá tảng góc
      push('earthDark', createOrganicEarthMound(1.84, 1.84, 0.10, 29.4));
      push('earth', createOrganicEarthMound(1.58, 1.58, 0.075, 34.1));
      for (const [rx, rz, sd] of [
        [-0.78, -0.78, 2.3], [0.78, -0.78, 6.7], [-0.78, 0.76, 11.4], [0.78, 0.76, 15.9],
      ] as const) {
        const rock = new THREE.IcosahedronGeometry(0.085, 0);
        rock.scale(1.15, 0.65, 1.0);
        rock.rotateY(hash01(sd) * Math.PI);
        rock.translate(rx, 0.06, rz);
        push(hash01(sd + 2) > 0.5 ? 'stoneWarm' : 'stone', rock);
      }

      // Helper dựng cây tre chuẩn createBambooCulmLathe nối giữa 2 điểm (có mắt tre thật)
      const addBambooSegment = (
        x0: number, y0: number, z0: number,
        x1: number, y1: number, z1: number,
        radius: number,
        nodes: number,
        mat: MaterialKey = 'bamboo'
      ) => {
        const dx = x1 - x0;
        const dy = y1 - y0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dy, dz);
        if (len < 0.001) return;
        const g = createBambooCulmLathe(radius, len, nodes);
        g.translate(0, -len / 2, 0);
        const dir = new THREE.Vector3(dx, dy, dz).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(quat));
        g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        push(mat, g);
      };

      if (tier === 1) {
        // ============================================================
        // CẤP 1: CHÒI CANH TRE DU KÍCH (TRE THẬT + MÁI TRANH 2 DỐC)
        // ============================================================
        const botSpan = 0.62;
        const topSpan = 0.48;
        const baseFootY = 0.09;
        const midY = 0.14 + (deckY - 0.14) * 0.50;
        const midSpan = (botSpan + topSpan) * 0.5;

        // 4 cọc đá hộc kê chân cột tre & 4 thân tre chính choãi chân vững chãi
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          push('stone', cyl(0.095, 0.115, 0.08, 7, sx * botSpan, 0.10, sz * botSpan));
          addBambooSegment(sx * botSpan, baseFootY, sz * botSpan, sx * topSpan, deckY + 0.02, sz * topSpan, 0.052, 6, 'bamboo');
          // Dây mây buộc khớp giữa & khớp sàn
          const knotMid = torus(0.055, 0.014, 5, 10);
          knotMid.rotateX(Math.PI / 2);
          knotMid.translate(sx * midSpan, midY, sz * midSpan);
          push('woodDark', knotMid);
          const knotTop = torus(0.052, 0.014, 5, 10);
          knotTop.rotateX(Math.PI / 2);
          knotTop.translate(sx * topSpan, deckY - 0.06, sz * topSpan);
          push('woodDark', knotTop);
        }

        // Hệ đà ngang bằng tre thật ở tầng giữa & dưới sàn
        addBambooSegment(-midSpan, midY, -midSpan, midSpan, midY, -midSpan, 0.036, 4);
        addBambooSegment(-midSpan, midY, midSpan, midSpan, midY, midSpan, 0.036, 4);
        addBambooSegment(-midSpan, midY, -midSpan, -midSpan, midY, midSpan, 0.036, 4);
        addBambooSegment(midSpan, midY, -midSpan, midSpan, midY, midSpan, 0.036, 4);

        // Giằng chéo X bằng tre ở 3 mặt (sau, trái, phải)
        for (const [ya, yb, sa, sb] of [[baseFootY + 0.05, midY, botSpan, midSpan], [midY, deckY - 0.05, midSpan, topSpan]] as const) {
          addBambooSegment(-sa, ya, -sa, sb, yb, -sb, 0.024, 3);
          addBambooSegment(sa, ya, -sa, -sb, yb, -sb, 0.024, 3);
          addBambooSegment(-sa, ya, -sa, -sb, yb, sb, 0.024, 3);
          addBambooSegment(-sa, ya, sa, -sb, yb, -sb, 0.024, 3);
          addBambooSegment(sa, ya, -sa, sb, yb, sb, 0.024, 3);
          addBambooSegment(sa, ya, sa, sb, yb, -sb, 0.024, 3);
        }

        // Chông tre vạt chéo bảo vệ góc dưới & bao tải tiếp tế
        for (const [cx, cz] of [[-0.72, -0.72], [0.72, -0.72]] as const) {
          const tip = createSlicedHollowBambooTip(0.036);
          const ang = -0.45;
          const rotZ = cx < 0 ? 0.35 : -0.35;
          const stake = createBambooCulmLathe(0.036, 0.34, 2);
          stake.rotateX(ang);
          stake.rotateZ(rotZ);
          stake.translate(cx, 0.06, cz);
          push('bamboo', stake);
          for (const gPart of [tip.outerGreen, tip.innerWall, tip.hollowCore]) {
            gPart.translate(0, 0.34, 0);
            gPart.rotateX(ang);
            gPart.rotateZ(rotZ);
            gPart.translate(cx, 0.06, cz);
          }
          push('bamboo', tip.outerGreen);
          push('bambooDry', tip.innerWall);
          push('earthDark', tip.hollowCore);
        }
        push('sack', rbox(0.24, 0.16, 0.18, 0.05, -0.18, 0.15, -0.20));
        push('sack', rbox(0.20, 0.14, 0.16, 0.05, 0.04, 0.14, -0.26));

        // Dầm sàn bằng tre + mặt sàn ván gỗ/nứa ghép (1.36 x 1.36)
        for (const jz of [-0.50, 0, 0.50]) {
          addBambooSegment(-0.66, deckY - 0.05, jz, 0.66, deckY - 0.05, jz, 0.034, 4);
        }
        const planks1 = 9;
        for (let i = 0; i < planks1; i++) {
          const px = -0.58 + i * (1.16 / (planks1 - 1));
          push(pickTowerWood(i * 11.3), rbox(0.125, 0.045, 1.34, 0.008, px, deckY, 0));
        }

        // Lan can tre thật + phên nứa đan thấp
        for (const sgn of [-1, 1]) {
          for (const k of [-0.56, -0.28, 0, 0.28, 0.56]) {
            addBambooSegment(k, deckY + 0.02, sgn * 0.62, k, deckY + 0.30, sgn * 0.62, 0.022, 2);
            addBambooSegment(sgn * 0.62, deckY + 0.02, k, sgn * 0.62, deckY + 0.30, k, 0.022, 2);
          }
          addBambooSegment(-0.63, deckY + 0.26, sgn * 0.62, 0.63, deckY + 0.26, sgn * 0.62, 0.022, 4);
          addBambooSegment(sgn * 0.62, deckY + 0.26, -0.63, sgn * 0.62, deckY + 0.26, 0.63, 0.022, 4);
          push('bambooDry', rbox(1.18, 0.15, 0.025, 0.005, 0, deckY + 0.12, sgn * 0.60));
          push('bambooDry', rbox(0.025, 0.15, 1.18, 0.005, sgn * 0.60, deckY + 0.12, 0));
        }

        // Thang tre thật phía trước (2 thân tre có đốt + 6 bậc tre buộc dây)
        addBambooSegment(-0.18, 0.08, 0.80, -0.18, deckY + 0.05, 0.58, 0.028, 5);
        addBambooSegment(0.18, 0.08, 0.80, 0.18, deckY + 0.05, 0.58, 0.028, 5);
        for (let s = 0; s < 6; s++) {
          const t = (s + 0.6) / 6.2;
          const ry = 0.08 + t * (deckY - 0.05);
          const rz = 0.80 - t * 0.22;
          addBambooSegment(-0.22, ry, rz, 0.22, ry, rz, 0.018, 1);
        }

        // 4 cột tre đỡ mái + mái tranh 2 dốc truyền thống lợp nhiều lớp (không dùng nón úp)
        const roofPostsH = 0.96;
        const roofEaveY = deckY + roofPostsH;
        const roofSlope = 0.62;
        for (const [cx, cz] of [[-0.50, -0.50], [0.50, -0.50], [-0.50, 0.50], [0.50, 0.50]]) {
          addBambooSegment(cx, deckY + 0.02, cz, cx, roofEaveY + 0.02, cz, 0.036, 4);
        }
        addBambooSegment(-0.56, roofEaveY, 0.50, 0.56, roofEaveY, 0.50, 0.028, 3);
        addBambooSegment(-0.56, roofEaveY, -0.50, 0.56, roofEaveY, -0.50, 0.028, 3);
        addBambooSegment(-0.50, roofEaveY, -0.56, -0.50, roofEaveY, 0.56, 0.028, 3);
        addBambooSegment(0.50, roofEaveY, -0.56, 0.50, roofEaveY, 0.56, 0.028, 3);

        // Hồi tranh gỗ & đòn nóc tre
        for (const gx of [-0.50, 0.50]) {
          const gable = extrudeGableTriangle(1.02, 0.44, 0.04);
          gable.rotateY(Math.PI / 2);
          gable.translate(gx, roofEaveY + 0.21, 0);
          push('woodWarm', gable);
        }
        addBambooSegment(-0.68, roofEaveY + 0.44, 0, 0.68, roofEaveY + 0.44, 0, 0.028, 4);

        // Tấm lót mái tối + 4 lớp bó rơm createThatchBundle lợp so le dày dặn
        push('thatchDark', box(1.38, 0.035, 0.72, 0, 0, 0).rotateX(roofSlope).translate(0, roofEaveY + 0.19, 0.30));
        push('thatchDark', box(1.38, 0.035, 0.72, 0, 0, 0).rotateX(-roofSlope).translate(0, roofEaveY + 0.19, -0.30));
        for (let layer = 0; layer < 4; layer++) {
          const t = layer / 3;
          const yL = roofEaveY - 0.02 + t * 0.40;
          const zL = 0.54 - t * 0.38;
          const cols = 6;
          const totalW = 1.40 - t * 0.05;
          const bundleW = totalW / cols + 0.035;
          for (let c = 0; c < cols; c++) {
            const seedF = layer * 89 + c * 17.3;
            const seedB = layer * 113 + c * 21.7;
            const bx = -totalW / 2 + (c + 0.5) * (totalW / cols) + (hash01(seedF) - 0.5) * 0.02;
            const staggerY = (hash01(seedF + 1) - 0.5) * 0.012;
            const tiltZ = (hash01(seedF + 2) - 0.5) * 0.05;
            const bF = createThatchBundle(bundleW, 0.28, 0.045);
            bF.rotateZ(tiltZ);
            bF.rotateX(roofSlope);
            bF.translate(bx, yL + staggerY, zL);
            push(pickTowerThatch(seedF + 3), bF);

            const bB = createThatchBundle(bundleW, 0.28, 0.045);
            bB.rotateY(Math.PI);
            bB.rotateZ(-tiltZ);
            bB.rotateX(-roofSlope);
            bB.translate(bx, yL + staggerY, -zL);
            push(pickTowerThatch(seedB + 5), bB);
          }
        }
        // Sống nóc rơm bện & nẹp tre chữ X giữ mái
        push('thatchDark', createBraidedRidgeTube(1.34, 0).translate(0, roofEaveY + 0.45, 0));
        push('thatchDark', createBraidedRidgeTube(1.34, Math.PI).translate(0, roofEaveY + 0.45, 0));
        for (const rx of [-0.42, 0, 0.42]) {
          for (const sgn of [-1, 1]) {
            push('bambooDry', cyl(0.01, 0.01, 0.17, 5, 0, 0, 0).rotateX(sgn * 0.58).translate(rx, roofEaveY + 0.47, sgn * 0.03));
          }
        }
        // Đèn lồng nhỏ treo dưới mái tranh mặt trước chòi canh cấp 1
        addVietnameseLantern(0, roofEaveY - 0.18, 0.50, 0.74, 'hanging');
      } else if (tier === 2) {
        // ============================================================
        // CẤP 2: THÁP CANH GỖ LIM CHIẾN TRẬN (THÂN KÍN + MÁI NGÓI 2 DỐC ĐƠN)
        // ============================================================
        const roomW = 1.06;
        const roomH = deckY - 0.18;
        // Bệ đá xanh kê thân gỗ & 4 chân tảng cột góc
        push('stoneDark', rbox(1.24, 0.16, 1.24, 0.02, 0, 0.14, 0));
        for (const [cx, cz] of [[-0.50, -0.50], [0.50, -0.50], [-0.50, 0.50], [0.50, 0.50]]) {
          const plinth = createStonePlinthLathe();
          plinth.scale(0.68, 0.64, 0.68);
          plinth.translate(cx, 0.20, cz);
          push('stoneWarm', plinth);
          push('woodDark', cyl(0.056, 0.066, roomH + 0.04, 8, cx, 0.20 + roomH / 2, cz));
        }

        // Thân phòng gác dưới ghép ván gỗ kín + cửa gác + khe thoáng + dầm công-xôn vươn sàn trên
        push('woodWarm', rbox(roomW - 0.04, roomH - 0.16, roomW - 0.04, 0.015, 0, 0.22 + (roomH - 0.16) / 2, 0));
        for (let i = 0; i < 6; i++) {
          const offset = -0.36 + i * (0.72 / 5);
          push(pickTowerWood(i * 17.1), rbox(0.115, roomH - 0.20, 0.04, 0.008, offset, 0.22 + (roomH - 0.20) / 2, -roomW / 2 + 0.01));
          push(pickTowerWood(i * 23.3), rbox(0.04, roomH - 0.20, 0.115, 0.008, -roomW / 2 + 0.01, 0.22 + (roomH - 0.20) / 2, offset));
          push(pickTowerWood(i * 29.7), rbox(0.04, roomH - 0.20, 0.115, 0.008, roomW / 2 - 0.01, 0.22 + (roomH - 0.20) / 2, offset));
        }
        // Cửa phòng gác mặt trước & bậc đá
        push('stonePale', rbox(0.46, 0.07, 0.18, 0.01, 0, 0.10, 0.60));
        push('woodDark', rbox(0.32, 0.64, 0.05, 0.01, 0, 0.54, roomW / 2));
        push('iron', box(0.34, 0.04, 0.06, 0, 0.36, roomW / 2 + 0.005));
        push('iron', box(0.34, 0.04, 0.06, 0, 0.68, roomW / 2 + 0.005));

        // 8 thanh chống chéo đỡ sàn vươn rộng (corbel struts)
        for (const sgn of [-1, 1]) {
          for (const k of [-0.46, 0.46]) {
            push('woodDark', rbox(0.065, 0.34, 0.065, 0.008, 0, 0, 0).rotateX(sgn * 0.62).translate(k, deckY - 0.18, sgn * 0.58));
            push('woodDark', rbox(0.065, 0.34, 0.065, 0.008, 0, 0, 0).rotateZ(-sgn * 0.62).translate(sgn * 0.58, deckY - 0.18, k));
          }
        }

        // Sàn chiến đấu vươn rộng (1.54 x 1.54) + lan can gỗ có lỗ châu mai & khiên treo
        for (const jz of [-0.56, 0, 0.56]) {
          push('woodDark', rbox(1.52, 0.08, 0.09, 0.012, 0, deckY - 0.06, jz));
        }
        for (let i = 0; i < 9; i++) {
          const px = -0.68 + i * (1.36 / 8);
          push(pickTowerWood(i * 19.3), rbox(0.145, 0.055, 1.54, 0.008, px, deckY, 0));
        }
        for (const sgn of [-1, 1]) {
          push('woodDark', rbox(1.56, 0.14, 0.075, 0.01, 0, deckY + 0.10, sgn * 0.72));
          push('woodDark', rbox(0.075, 0.14, 1.56, 0.01, sgn * 0.72, deckY + 0.10, 0));
          for (const seg of [-0.52, 0, 0.52]) {
            push('woodWarm', rbox(0.32, 0.15, 0.07, 0.008, seg, deckY + 0.24, sgn * 0.72));
            push('woodWarm', rbox(0.07, 0.15, 0.32, 0.008, sgn * 0.72, deckY + 0.24, seg));
          }
        }
        for (const sx of [-0.42, 0.42]) {
          for (const [bx, bz, rotY] of [[sx, 0.78, 0], [sx, -0.78, Math.PI], [-0.78, sx, -Math.PI / 2], [0.78, sx, Math.PI / 2]] as const) {
            const shield = createHeaterShieldGeo(0.22, 0.28, 0.035);
            shield.rotateY(rotY);
            shield.translate(bx, deckY + 0.16, bz);
            push('woodWarm', shield);
            push('iron', sphere(0.028, bx, deckY + 0.16, bz));
          }
        }

        // Thang gỗ leo lên sàn canh ở góc phải mặt trước (không chắn cửa phòng trệt)
        const ladH = deckY - 0.10;
        const ladLen = Math.hypot(ladH, 0.26);
        const ladTilt = -Math.atan2(0.26, ladH);
        for (const lx of [0.34, 0.62]) {
          push('woodDark', cyl(0.026, 0.03, ladLen, 6, 0, 0, 0).rotateX(ladTilt).translate(lx, 0.10 + ladH / 2, 0.80));
        }
        for (let s = 0; s < 7; s++) {
          const t = (s + 0.5) / 7.2;
          push('woodLight', rbox(0.30, 0.032, 0.045, 0.006, 0.48, 0.10 + t * ladH, 0.92 - t * 0.24));
        }

        // 4 cột mái lim + mái ngói 4 mặt đao cong sắc nét (nâng cấp từ mái 2 dốc cũ)
        const roofPostsH = 1.02;
        const roofEaveY = deckY + roofPostsH;
        for (const [cx, cz] of [[-0.58, -0.58], [0.58, -0.58], [-0.58, 0.58], [0.58, 0.58]]) {
          push('woodDark', cyl(0.044, 0.05, roofPostsH, 7, cx, deckY + roofPostsH / 2 + 0.02, cz));
        }
        push('woodDark', rbox(1.26, 0.08, 1.26, 0.012, 0, roofEaveY - 0.02, 0));
        addVietnameseHippedRoof(1.74, 1.74, 0.36, 0.56, 0, roofEaveY, 0, {
          ribSpacing: 0.19,
          upturnedCorners: true,
        });

        // Dải tường vôi kem phía trên thân tháp gỗ chạy đều cả 4 mặt tạo độ tương phản kiến trúc
        push('plaster', rbox(roomW + 0.04, 0.34, roomW + 0.04, 0.01, 0, deckY - 0.34, 0));
        push('woodDark', rbox(roomW + 0.06, 0.045, roomW + 0.06, 0.008, 0, deckY - 0.52, 0));
        for (const [ax, az, rw, rd] of [[0, -roomW / 2 - 0.02, 0.10, 0.06], [-roomW / 2 - 0.02, 0, 0.06, 0.10], [roomW / 2 + 0.02, 0, 0.06, 0.10]] as const) {
          push('charcoal', box(rw, 0.24, rd, ax, deckY - 0.34, az));
        }

        // Trống lệnh + ống tên + đèn lồng hiên + cờ hiệu
        push('woodDark', rbox(0.24, 0.12, 0.05, 0.008, -0.46, deckY + 0.10, -0.44));
        push('woodWarm', cyl(0.11, 0.11, 0.20, 10, 0, 0, 0).rotateX(Math.PI / 2).translate(-0.46, deckY + 0.22, -0.44));
        push('woodDark', cyl(0.085, 0.08, 0.26, 8, 0.46, deckY + 0.15, -0.44));
        addVietnameseLantern(0, roofEaveY - 0.18, 0.58, 0.82, 'hanging');
        push('woodDark', cyl(0.026, 0.032, 0.92, 6, -0.64, deckY + 0.46, 0.64));
        push(bannerMat, box(0.36, 0.24, 0.03, -0.64, deckY + 0.78, 0.64));
        push('gold', sphere(0.045, -0.64, deckY + 0.93, 0.64));
      } else {
        // ============================================================
        // CẤP 3 & 4: PHÁO ĐÀI ĐÁ XANH HÌNH THANG TINH XẢO + SÂN THƯỢNG RĂNG CƯA + PHONG HỎA ĐÀI
        // ============================================================
        const keepH = deckY - 0.16;
        // Chân thành đá vát + 2 cấp đá giật chỉ trắng + trụ góc đá xanh nổi khối
        push('stoneDark', rbox(1.58, 0.24, 1.58, 0.02, 0, 0.18, 0));
        push('stonePale', rbox(1.62, 0.045, 1.62, 0.01, 0, 0.31, 0));
        push('stone', rbox(1.36, keepH * 0.54, 1.36, 0.02, 0, 0.30 + keepH * 0.27, 0));
        push('stonePale', rbox(1.40, 0.045, 1.40, 0.01, 0, 0.30 + keepH * 0.54, 0));
        push('stoneWarm', rbox(1.24, keepH * 0.44, 1.24, 0.02, 0, 0.30 + keepH * 0.76, 0));
        for (const [qx, qz] of [[-0.64, -0.64], [0.64, -0.64], [-0.64, 0.64], [0.64, 0.64]]) {
          push('stoneDark', rbox(0.20, keepH, 0.20, 0.015, qx, 0.24 + keepH / 2, qz));
        }
        // Vành đá công-xôn nâng đỡ sàn thượng pháo đài (machicolation corbels)
        push('stoneDark', rbox(1.58, 0.14, 1.58, 0.02, 0, deckY - 0.09, 0));
        push('stonePale', rbox(1.62, 0.04, 1.62, 0.01, 0, deckY - 0.01, 0));
        for (const cx of [-0.54, 0, 0.54]) {
          for (const sgn of [-1, 1]) {
            push('stoneDark', rbox(0.12, 0.16, 0.14, 0.01, cx, deckY - 0.20, sgn * 0.70));
            push('stoneDark', rbox(0.14, 0.16, 0.12, 0.01, sgn * 0.70, deckY - 0.20, cx));
          }
        }

        // Khung cửa đá vòm + cửa pháo đài gỗ lim nẹp sắt + 2 bậc đá + 2 đèn lồng canh cổng + lỗ châu mai 3 mặt
        push('stonePale', rbox(0.62, 0.08, 0.24, 0.01, 0, 0.11, 0.80));
        push('stoneDark', rbox(0.54, 0.76, 0.12, 0.014, 0, 0.52, 0.67));
        push('woodDark', rbox(0.38, 0.64, 0.08, 0.01, 0, 0.48, 0.70));
        push('iron', box(0.40, 0.05, 0.09, 0, 0.34, 0.705));
        push('iron', box(0.40, 0.05, 0.09, 0, 0.64, 0.705));
        push('gold', sphere(0.025, 0.10, 0.48, 0.75));
        for (const bx of [-0.42, 0.42]) {
          addVietnameseLantern(bx, 0.78, 0.84, 0.74, 'pole', 0.06, bx < 0 ? -0.10 : 0.10);
        }
        push('charcoal', box(0.10, 0.36, 0.08, 0, 0.30 + keepH * 0.48, -0.66));
        push('charcoal', box(0.08, 0.36, 0.10, -0.66, 0.30 + keepH * 0.48, 0));
        push('charcoal', box(0.08, 0.36, 0.10, 0.66, 0.30 + keepH * 0.48, 0));

        // Mặt sân thượng lát đá xanh + tường răng cưa đá viền trắng + khiên treo
        push('stonePale', rbox(1.52, 0.06, 1.52, 0.015, 0, deckY, 0));
        for (const sgn of [-1, 1]) {
          push('stoneDark', rbox(1.62, 0.14, 0.10, 0.01, 0, deckY + 0.09, sgn * 0.76));
          push('stoneDark', rbox(0.10, 0.14, 1.62, 0.01, sgn * 0.76, deckY + 0.09, 0));
          for (const mx of [-0.68, -0.24, 0.24, 0.68]) {
            push('stone', rbox(0.24, 0.22, 0.11, 0.01, mx, deckY + 0.24, sgn * 0.76));
            push('stonePale', rbox(0.26, 0.035, 0.13, 0.006, mx, deckY + 0.36, sgn * 0.76));
            push('stone', rbox(0.11, 0.22, 0.24, 0.01, sgn * 0.76, deckY + 0.24, mx));
            push('stonePale', rbox(0.13, 0.035, 0.26, 0.006, sgn * 0.76, deckY + 0.36, mx));
          }
        }
        for (const sx of [-0.46, 0.46]) {
          for (const [bx, bz, rotY] of [[sx, 0.83, 0], [-0.83, sx, -Math.PI / 2], [0.83, sx, Math.PI / 2]] as const) {
            const shield = createHeaterShieldGeo(0.22, 0.28, 0.035);
            shield.rotateY(rotY);
            shield.translate(bx, deckY + 0.18, bz);
            push(tier >= 4 ? bannerMat : 'woodDark', shield);
            push(tier >= 4 ? 'gold' : 'iron', sphere(0.032, bx, deckY + 0.18, bz));
          }
        }

        // Lầu che cung thủ tinh xảo ở NỬA SAU sân thượng (mái ngói 3D có rui mè & đầu đao cong, Cấp 4 dùng cột son nạm vàng)
        const postMat: MaterialKey = tier >= 4 ? bannerMat : 'woodDark';
        for (const [cx, cz] of [[-0.62, -0.10], [0.62, -0.10], [-0.62, -0.68], [0.62, -0.68]] as const) {
          push(postMat, cyl(0.046, 0.052, 0.88, 7, cx, deckY + 0.46, cz));
        }
        push('woodDark', rbox(1.36, 0.075, 0.68, 0.01, 0, deckY + 0.88, -0.39));
        addVietnameseHippedRoof(1.66, 0.96, 0.84, 0.42, 0, deckY + 0.90, -0.39, {
          ribSpacing: 0.19,
          upturnedCorners: true,
          goldFinials: tier >= 4,
        });

        // Hỏa lò Phong Hỏa Đài góc trái trước + cột đại kỳ góc phải trước + ống tên
        addFireBrazier(-0.56, deckY + 0.02, 0.54, 0.95);

        push('woodDark', cyl(0.028, 0.034, 1.12, 6, 0.62, deckY + 0.56, 0.60));
        push(bannerMat, box(0.42, 0.28, 0.03, 0.62, deckY + 0.94, 0.60));
        push('gold', sphere(0.052, 0.62, deckY + 1.14, 0.60));
        push('woodDark', cyl(0.085, 0.08, 0.26, 8, 0.44, deckY + 0.15, -0.44));

        if (tier >= 4) {
          // Cấp 4: 4 trụ vọng gác đá chạm viền trắng + chóp vàng + hỏa đài thứ 2 + Nỏ Liên Châu tinh xảo
          for (const [bx, bz] of [[-0.80, -0.80], [0.80, -0.80], [-0.80, 0.80], [0.80, 0.80]]) {
            push('stoneDark', rbox(0.24, 0.36, 0.24, 0.015, bx, deckY + 0.16, bz));
            push('stonePale', rbox(0.28, 0.05, 0.28, 0.01, bx, deckY + 0.36, bz));
            push('gold', sphere(0.048, bx, deckY + 0.43, bz));
          }
          addFireBrazier(0.54, deckY + 0.02, 0.42, 0.88);
          // Nỏ liên châu (Ballista) bọc đồng vàng đặt giữa bệ trước
          push('woodDark', cyl(0.055, 0.075, 0.24, 8, 0, deckY + 0.14, 0.50));
          push('woodDark', rbox(0.11, 0.065, 0.48, 0.01, 0, deckY + 0.27, 0.50));
          push('gold', rbox(0.56, 0.048, 0.065, 0.01, 0, deckY + 0.28, 0.64));
          push('iron', box(0.14, 0.055, 0.08, 0, deckY + 0.29, 0.36));
          push('steel', cyl(0.012, 0.012, 0.46, 5, 0, 0, 0).rotateX(Math.PI / 2).translate(0, deckY + 0.31, 0.58));
          push('steel', cone(0.028, 0.08, 4, 0, 0, 0).rotateX(Math.PI / 2).translate(0, deckY + 0.31, 0.83));
        }
      }
      break;
    }

    case 'spike_trap': {
      // Bẫy Chông: Cấp 1 5 cọc tre -> Cấp 2 khung gỗ 9 cọc mũi sắt -> Cấp 3 hố chông đá bọc thép rèn dày đặc
      push('earthDark', createOrganicEarthMound(0.88, 0.88, 0.07, 33.8));
      if (tier === 1) {
        for (const [ox, oz] of [[-0.24, -0.24], [0.24, -0.24], [-0.24, 0.24], [0.24, 0.24], [0, 0]]) {
          push('bamboo', cone(0.08, 0.34 + tier * 0.04, 6, ox, 0.22, oz));
          push('iron', cone(0.05, 0.15, 6, ox, 0.42, oz));
        }
      } else if (tier === 2) {
        // Cấp 2: Khung giằng gỗ chéo giữ chặt 9 mũi chông dài bịt sắt
        push('woodDark', box(0.82, 0.05, 0.08, 0, 0.09, 0.26));
        push('woodDark', box(0.82, 0.05, 0.08, 0, 0.09, -0.26));
        push('woodDark', box(0.08, 0.05, 0.82, 0.26, 0.09, 0));
        push('woodDark', box(0.08, 0.05, 0.82, -0.26, 0.09, 0));
        for (const [ox, oz] of [
          [-0.26, -0.26], [0, -0.26], [0.26, -0.26],
          [-0.26, 0], [0, 0], [0.26, 0],
          [-0.26, 0.26], [0, 0.26], [0.26, 0.26],
        ]) {
          const isCenter = ox === 0 && oz === 0;
          push('woodWarm', cone(0.065, isCenter ? 0.42 : 0.34, 6, ox, 0.22, oz));
          push('iron', cone(0.048, isCenter ? 0.2 : 0.16, 6, ox, isCenter ? 0.46 : 0.4, oz));
        }
      } else {
        // Cấp 3: Viền hầm đá xanh + 9 mũi thương thép rèn bén ngót + chông góc chĩa ra
        push('stoneDark', box(0.86, 0.08, 0.1, 0, 0.09, 0.38));
        push('stoneDark', box(0.86, 0.08, 0.1, 0, 0.09, -0.38));
        push('stoneDark', box(0.1, 0.08, 0.86, 0.38, 0.09, 0));
        push('stoneDark', box(0.1, 0.08, 0.86, -0.38, 0.09, 0));
        push('charcoal', box(0.68, 0.03, 0.68, 0, 0.08, 0));
        for (const [ox, oz] of [
          [-0.24, -0.24], [0, -0.25], [0.24, -0.24],
          [-0.25, 0], [0, 0], [0.25, 0],
          [-0.24, 0.24], [0, 0.25], [0.24, 0.24],
        ]) {
          const isCenter = ox === 0 && oz === 0;
          push('woodDark', cone(0.062, isCenter ? 0.42 : 0.35, 6, ox, 0.24, oz));
          push('steel', cone(0.052, isCenter ? 0.24 : 0.18, 4, ox, isCenter ? 0.5 : 0.44, oz, Math.PI / 4));
        }
      }
      break;
    }

    case 'road': {
      // Mặt đường đất nện phẳng 1x1 nối liền mượt mà, không tạo ụ đất gồ ghề
      push('earth', box(1.0, 0.022, 1.0, 0, 0.011, 0));
      push('earthDark', box(0.92, 0.008, 0.92, 0, 0.024, 0));
      break;
    }

    case 'market': {
      // === 3×3 CHỢ PHIÊN (THIẾT KẾ MỚI ĐỘC LẬP TỪ CẤP 1 ĐẾN CẤP 3 — PHONG CÁCH CHỢ QUÊ & THƯƠNG QUÁN ĐẠI VIỆT) ===
      const addHandcart = (cx: number, baseY: number, cz: number, rotY = 0) => {
        const place = (m: MaterialKey, g: THREE.BufferGeometry) => {
          if (rotY !== 0) g.rotateY(rotY);
          g.translate(cx, baseY, cz);
          push(m, g);
        };
        // Thùng xe gỗ + 2 càng kéo
        place('wood', rbox(0.56, 0.06, 0.38, 0.01, 0, 0.22, 0));
        place('woodDark', rbox(0.56, 0.14, 0.04, 0.008, 0, 0.30, -0.17));
        place('woodDark', rbox(0.56, 0.14, 0.04, 0.008, 0, 0.30, 0.17));
        place('woodDark', rbox(0.04, 0.14, 0.36, 0.008, -0.26, 0.30, 0));
        for (const hz of [-0.14, 0.14]) {
          place('woodDark', rbox(0.36, 0.035, 0.035, 0.006, 0.42, 0.22, hz));
        }
        // 2 bánh xe nan gỗ
        for (const wz of [-0.21, 0.21]) {
          const rim = torus(0.16, 0.018, 5, 12);
          rim.translate(0, 0.16, wz);
          place('woodDark', rim);
          for (let sp = 0; sp < 4; sp++) {
            const s = box(0.02, 0.30, 0.02, 0, 0, 0).rotateZ((sp / 4) * Math.PI);
            s.translate(0, 0.16, wz);
            place('woodWarm', s);
          }
        }
        // Hàng trên xe: 2 bao thóc & 1 chum sành
        place('sack', rbox(0.22, 0.15, 0.16, 0.035, -0.10, 0.33, -0.05));
        place('sack', rbox(0.20, 0.14, 0.16, 0.035, 0.08, 0.32, 0.05));
        place('ceramic', createCeramicJarLathe(0.085, 0.18).translate(-0.08, 0.25, 0.08));
      };

      if (tier === 1) {
        // CẤP 1: CHỢ QUÊ MÁI LÁ — Nền đất nện + 2 sạp tre lợp tán tranh tạo chữ L ôm khoảng sân mộc thoáng
        push('earth', createOrganicEarthMound(2.86, 2.86, 0.09, 41.2).translate(0, 0.035, 0));
        for (const [fx, fz, rot] of [
          [0.05, 0.42, 0.08], [0.46, 0.56, -0.12], [0.22, 0.88, 0.05], [-0.14, 0.86, -0.06], [0.66, 0.22, 0.10],
        ] as const) {
          const sl = createNaturalFlagstone(0.36, 0.035, 0.28, fx * 17 + fz * 13);
          sl.rotateY(rot);
          sl.translate(fx, 0.10, fz);
          push('stoneWarm', sl);
        }

        // Helper sạp chợ tre mái tranh nhiều lớp (createThatchBundle + khung cột tre có đốt)
        const addBambooMarketStall = (sx: number, sz: number, w: number, d: number, rotY: number) => {
          const place = (m: MaterialKey, g: THREE.BufferGeometry) => {
            if (rotY !== 0) g.rotateY(rotY);
            g.translate(sx, 0, sz);
            push(m, g);
          };
          const hw = w * 0.5;
          const hd = d * 0.5;
          for (const [px, pz, h] of [
            [-hw + 0.06, -hd + 0.06, 0.78], [hw - 0.06, -hd + 0.06, 0.78],
            [-hw + 0.06, hd - 0.06, 0.94], [hw - 0.06, hd - 0.06, 0.94],
          ] as const) {
            place('bamboo', createBambooCulmLathe(0.032, h, 3).translate(px, 0.10, pz));
          }
          // Xà tre ngang
          const topF = createBambooCulmLathe(0.024, w, 3).rotateZ(Math.PI / 2).translate(hw, 1.02, hd - 0.06);
          const topB = createBambooCulmLathe(0.024, w, 3).rotateZ(Math.PI / 2).translate(hw, 0.86, -hd + 0.06);
          place('bambooDry', topF);
          place('bambooDry', topB);
          // Mái tranh 2 lớp dốc nghiêng từ trước ra sau
          const cols = Math.max(4, Math.round(w / 0.26));
          const thatchTones: MaterialKey[] = ['thatch', 'thatchWarm', 'thatchSoft'];
          for (let layer = 0; layer < 2; layer++) {
            const zPos = layer === 0 ? -0.18 : 0.18;
            const yPos = layer === 0 ? 0.92 : 1.01;
            for (let c = 0; c < cols; c++) {
              const bx = -hw + (c + 0.5) * (w / cols);
              const b = createThatchBundle(w / cols + 0.04, d * 0.62, 0.045);
              b.rotateX(-0.22);
              b.translate(bx, yPos, zPos);
              place(thatchTones[(layer + c) % 3], b);
            }
          }
          // Quầy gỗ + phản tre bày hàng
          place('woodDark', rbox(w - 0.14, 0.05, 0.34, 0.01, 0, 0.42, 0.08));
          for (const lx of [-hw + 0.16, hw - 0.16]) {
            place('woodDark', cyl(0.026, 0.03, 0.34, 6, lx, 0.25, 0.08));
          }
          // Hàng hóa trên quầy: thúng thóc vàng ('grain' tĩnh), chum gốm & bao vải
          place('bambooDry', createBambooBasketLathe(0.14, 0.09, 0.11).translate(-hw * 0.45, 0.44, 0.08));
          place('grain', cone(0.12, 0.06, 8, -hw * 0.45, 0.55, 0.08));
          place('ceramic', createCeramicJarLathe(0.09, 0.18).translate(0, 0.44, 0.08));
          place('sack', rbox(0.22, 0.14, 0.16, 0.035, hw * 0.45, 0.51, 0.08));
        };

        // 2 sạp chữ L gọn mắt
        addBambooMarketStall(-0.18, -0.76, 1.72, 0.84, 0);
        addBambooMarketStall(-0.84, 0.46, 1.12, 0.74, Math.PI / 2);

        // Chum nước & thúng gạo mộc dưới đất cạnh quầy + đèn cột tre + cờ hiệu chợ quê
        push('ceramic', createCeramicJarLathe(0.13, 0.26).translate(0.92, 0.11, -0.68));
        push('sack', rbox(0.24, 0.16, 0.18, 0.04, 0.88, 0.19, -0.36));
        addVietnameseLantern(0.62, 0.84, 0.82, 0.80, 'pole', 0.10, 0.14);
        push('bamboo', createBambooCulmLathe(0.032, 1.48, 4).translate(1.06, 0.10, -0.96));
        push(bannerMat, box(0.38, 0.26, 0.03, 0.88, 1.42, -0.96));
        push('gold', sphere(0.045, 1.06, 1.60, -0.96));

      } else if (tier === 2) {
        // CẤP 2: PHỐ CHỢ MÁI NGÓI SÂN ĐÁ — 2 dãy quán gỗ-ngói 3D chữ L + xe hàng gỗ & bạt vải chợ phiên
        push('earthDark', createOrganicEarthMound(2.88, 2.88, 0.08, 42.1).translate(0, 0.025, 0));
        push('stoneDark', rbox(2.58, 0.08, 2.58, 0.015, 0, 0.10, 0));
        push('stoneWarm', rbox(2.44, 0.035, 2.44, 0.01, 0, 0.145, 0));

        // Dãy quán chính phía Bắc (w = 2.26, d = 0.84) lợp mái ngói 3D thật + bạt vải màu
        push('plaster', rbox(2.14, 0.74, 0.10, 0.012, 0, 0.53, -1.08));
        for (const cx of [-1.06, -0.35, 0.35, 1.06]) {
          push('woodDark', cyl(0.04, 0.046, 0.78, 7, cx, 0.55, -0.34));
          push('woodDark', cyl(0.04, 0.046, 0.78, 7, cx, 0.55, -1.06));
        }
        for (const gx of [-1.06, 1.06]) {
          const g = extrudeGableTriangle(0.80, 0.36, 0.05);
          g.rotateY(Math.PI / 2);
          g.translate(gx, 1.12, -0.70);
          push('plaster', g);
        }
        addVietnameseTiledRoof(2.38, 0.50, 0.50, 0.38, 0, 0.94, -0.70, {
          courses: 2,
          ribSpacing: 0.19,
          upturnedCorners: true,
        });
        // Quầy bày hàng 2 gian dưới mái ngói (gốm, lụa, thóc vàng)
        push('wood', rbox(1.98, 0.24, 0.34, 0.012, 0, 0.28, -0.52));
        push('ceramic', createCeramicJarLathe(0.09, 0.19).translate(-0.72, 0.40, -0.52));
        push('ceramic', createCeramicJarLathe(0.08, 0.16).translate(-0.50, 0.40, -0.52));
        push('bambooDry', createBambooBasketLathe(0.15, 0.10, 0.12).translate(-0.08, 0.40, -0.52));
        push('grain', cone(0.13, 0.06, 8, -0.08, 0.52, -0.52));
        // Cuộn vải lụa màu trên quầy phải
        push(bannerMat, cyl(0.06, 0.06, 0.26, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.56, 0.46, -0.56));
        push('gold', cyl(0.055, 0.055, 0.26, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.56, 0.46, -0.44));
        push('plaster', cyl(0.055, 0.055, 0.26, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.56, 0.55, -0.50));

        // Gian quán phụ bên Tây (x = -0.84, z = 0.48) xoay vào sân chợ
        push('plaster', rbox(0.10, 0.72, 1.12, 0.012, -1.12, 0.52, 0.48));
        for (const cz of [-0.06, 1.02]) {
          push('woodDark', cyl(0.038, 0.044, 0.76, 7, -0.52, 0.54, cz));
          push('woodDark', cyl(0.038, 0.044, 0.76, 7, -1.10, 0.54, cz));
        }
        for (const gz of [-0.06, 1.02]) {
          const wg = extrudeGableTriangle(0.68, 0.30, 0.045);
          wg.translate(-0.81, 1.08, gz);
          push('plaster', wg);
        }
        addVietnameseTiledRoof(1.26, 0.42, 0.42, 0.32, -0.81, 0.92, 0.48, {
          courses: 2,
          ribSpacing: 0.19,
          rotY: Math.PI / 2,
          upturnedCorners: true,
        });
        push('wood', rbox(0.32, 0.24, 0.96, 0.012, -0.72, 0.28, 0.48));
        push('sack', rbox(0.22, 0.15, 0.18, 0.035, -0.72, 0.47, 0.24));
        push('ceramic', createCeramicJarLathe(0.095, 0.20).translate(-0.72, 0.40, 0.72));

        // Xe đẩy hàng gỗ đỗ thoáng ở góc Đông Nam sân chợ + đèn lồng & cờ thương hội
        addHandcart(0.68, 0.16, 0.46, -0.45);
        addVietnameseLantern(0.0, 0.80, -0.32, 0.74, 'hanging');
        addVietnameseLantern(0.24, 0.88, 1.06, 0.82, 'pole', 0.16, 0.12);
        push('woodDark', cyl(0.034, 0.042, 1.62, 6, 1.06, 0.96, 1.02));
        push(bannerMat, box(0.44, 0.28, 0.032, 0.84, 1.60, 1.02));
        push('gold', sphere(0.056, 1.06, 1.80, 1.02));

      } else {
        // CẤP 3: ĐÌNH THƯƠNG QUÁN BỐN MÁI ĐAO CONG & SÂN HỘI CHỢ (BỐ CỤC ĐỘC LẬP, SANG TRỌNG, KHÔNG RỐI)
        push('stoneDark', rbox(2.80, 0.12, 2.80, 0.018, 0, 0.06, 0));
        push('stoneWarm', rbox(2.68, 0.04, 2.68, 0.01, 0, 0.135, 0));
        push('stonePale', rbox(0.96, 0.06, 0.22, 0.01, 0, 0.08, 1.44));

        // Đình Thương Quán phía sau (tâm (0, y, -0.44)): bệ đá, 4 cột son mặt hiên, tường vôi, hoành phi, mái ngói 4 mặt đao cong
        push('stoneDark', rbox(2.20, 0.14, 1.40, 0.016, 0, 0.22, -0.44));
        push('stonePale', rbox(2.26, 0.035, 1.46, 0.01, 0, 0.30, -0.44));
        push('plaster', rbox(1.94, 0.84, 0.86, 0.014, 0, 0.74, -0.66));
        push('stoneDark', rbox(1.98, 0.16, 0.90, 0.01, 0, 0.40, -0.66));
        for (const cx of [-0.96, -0.34, 0.34, 0.96]) {
          push(bannerMat, cyl(0.048, 0.056, 0.88, 7, cx, 0.76, 0.16));
          push('gold', torus(0.052, 0.011, 5, 8).rotateX(Math.PI / 2).translate(cx, 1.12, 0.16));
        }
        for (const cx of [-0.96, 0.96]) {
          push('woodDark', cyl(0.046, 0.052, 0.88, 7, cx, 0.76, -1.08));
        }
        push('woodDark', rbox(2.08, 0.09, 0.10, 0.012, 0, 1.17, 0.16));
        // Cửa Thương Quán + 2 quầy hàng tinh gọn dưới hiên
        push('woodDark', rbox(0.62, 0.68, 0.065, 0.01, 0, 0.66, -0.22));
        for (const dx of [-0.14, 0.14]) {
          push(bannerMat, box(0.24, 0.58, 0.075, dx, 0.66, -0.215));
        }
        push('gold', rbox(0.76, 0.20, 0.06, 0.01, 0, 1.07, 0.18));
        push(bannerMat, box(0.66, 0.13, 0.07, 0, 1.07, 0.184));
        // Hàng hóa sang trọng trưng bày 2 bên hiên thương quán
        push('wood', rbox(0.46, 0.20, 0.28, 0.01, -0.64, 0.42, -0.06));
        push('ceramic', createCeramicJarLathe(0.085, 0.18).translate(-0.72, 0.52, -0.06));
        push('gold', cyl(0.065, 0.08, 0.14, 8, -0.54, 0.59, -0.06));
        push('wood', rbox(0.46, 0.20, 0.28, 0.01, 0.64, 0.42, -0.06));
        push(bannerMat, cyl(0.055, 0.055, 0.22, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.64, 0.58, -0.10));
        push('gold', cyl(0.055, 0.055, 0.22, 8, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.64, 0.58, 0.0));

        // Mái ngói 4 mặt đao cong nạm vàng đỉnh nóc
        addVietnameseHippedRoof(2.44, 1.66, 1.12, 0.64, 0, 1.19, -0.44, {
          ribSpacing: 0.19,
          upturnedCorners: true,
          goldFinials: true,
        });
        // Đôi đèn lồng treo hiên thương quán
        for (const lx of [-0.56, 0.56]) {
          addVietnameseLantern(lx, 1.04, 0.22, 0.78, 'hanging');
        }

        // Bậc đá nhỏ trước thương quán
        push('stonePale', rbox(0.84, 0.08, 0.20, 0.01, 0, 0.22, 0.34));

        // Sân giao thương phía trước sạch thoáng: Xe hàng gỗ (trái) + Dù vải chợ phiên bày hàng (phải)
        addHandcart(-0.84, 0.15, 0.78, 0.35);

        // Dù vải lục giác cổ truyền góc phải trước sân che sạp lụa & gốm
        const ux = 0.74;
        const uz = 0.78;
        push('woodDark', cyl(0.026, 0.032, 0.94, 6, ux, 0.62, uz));
        push(bannerMat, cone(0.46, 0.20, 8, ux, 1.10, uz));
        push('gold', sphere(0.042, ux, 1.22, uz));
        push('wood', rbox(0.46, 0.18, 0.30, 0.01, ux, 0.24, uz + 0.08));
        push('bambooDry', createBambooBasketLathe(0.12, 0.08, 0.10).translate(ux - 0.11, 0.33, uz + 0.08));
        push('grain', cone(0.10, 0.05, 8, ux - 0.11, 0.43, uz + 0.08));
        push('ceramic', createCeramicJarLathe(0.075, 0.15).translate(ux + 0.12, 0.33, uz + 0.08));

        // Cờ hiệu Thương Hội góc trước phải
        push('stoneDark', rbox(0.24, 0.12, 0.24, 0.015, 1.18, 0.21, 1.14));
        push('woodDark', cyl(0.032, 0.04, 1.76, 6, 1.18, 1.12, 1.14));
        push(bannerMat, box(0.46, 0.30, 0.032, 0.95, 1.80, 1.14));
        push('gold', sphere(0.058, 1.18, 2.02, 1.14));
      }
      break;
    }
  }

  const result: Array<{ matKey: MaterialKey; geo: THREE.BufferGeometry }> = [];
  for (const [matKey, geos] of buckets.entries()) {
    result.push({ matKey, geo: safeMerge(geos) });
  }
  cachedPartGeometries.set(key, result);
  return result;
}

interface BuildingLightAnchor {
  x: number;
  y: number;
  z: number;
  size: number;
  color: number;
  intensity: number;
}

function getBuildingLightAnchors(type: BaseBuildingType, level: number): BuildingLightAnchor[] {
  const tier = Math.min(5, Math.max(1, level));
  switch (type) {
    case 'main_hall': {
      if (tier <= 1) {
        return [
          { x: -0.54, y: 1.06, z: 2.24, size: 1.2, color: 0xffb34d, intensity: 2.3 },
          { x: 0.54, y: 1.06, z: 2.24, size: 1.2, color: 0xffb34d, intensity: 2.3 },
        ];
      }
      if (tier === 2) {
        return [
          { x: -0.62, y: 1.30, z: 0.36, size: 1.05, color: 0xffbc58, intensity: 1.9 },
          { x: 0.62, y: 1.30, z: 0.36, size: 1.05, color: 0xffbc58, intensity: 1.9 },
          { x: -1.05, y: 0.92, z: 2.08, size: 1.15, color: 0xffb34d, intensity: 2.2 },
          { x: 1.05, y: 0.92, z: 2.08, size: 1.15, color: 0xffb34d, intensity: 2.2 },
        ];
      }
      if (tier === 3) {
        return [
          { x: -0.88, y: 0.46, z: 1.62, size: 1.25, color: 0xff9230, intensity: 2.4 },
          { x: 0.88, y: 0.46, z: 1.62, size: 1.25, color: 0xff9230, intensity: 2.4 },
          { x: -0.62, y: 1.32, z: -0.46, size: 1.0, color: 0xffbc58, intensity: 1.9 },
          { x: 0.62, y: 1.32, z: -0.46, size: 1.0, color: 0xffbc58, intensity: 1.9 },
          { x: -1.30, y: 1.08, z: 0.69, size: 0.92, color: 0xffb854, intensity: 1.7 },
          { x: 1.30, y: 1.08, z: 0.69, size: 0.92, color: 0xffb854, intensity: 1.7 },
        ];
      }
      return [
        { x: -0.92, y: 0.60, z: 1.44, size: 1.3, color: 0xff9230, intensity: 2.5 },
        { x: 0.92, y: 0.60, z: 1.44, size: 1.3, color: 0xff9230, intensity: 2.5 },
        { x: -0.68, y: 1.32, z: 0.20, size: 1.05, color: 0xffbc58, intensity: 2.0 },
        { x: 0.68, y: 1.32, z: 0.20, size: 1.05, color: 0xffbc58, intensity: 2.0 },
        { x: -1.74, y: 1.10, z: 1.34, size: 0.95, color: 0xffb854, intensity: 1.8 },
        { x: 1.74, y: 1.10, z: 1.34, size: 0.95, color: 0xffb854, intensity: 1.8 },
      ];
    }
    case 'house': {
      if (tier === 1) return [{ x: -0.28, y: 0.54, z: 0.44, size: 0.85, color: 0xffb34d, intensity: 1.5 }];
      if (tier === 2) return [{ x: 0.32, y: 0.70, z: 0.48, size: 0.92, color: 0xffb34d, intensity: 1.7 }];
      return [
        { x: -0.40, y: 0.76, z: 0.52, size: 0.95, color: 0xffb854, intensity: 1.9 },
        { x: 0.40, y: 0.76, z: 0.52, size: 0.95, color: 0xffb854, intensity: 1.9 },
      ];
    }
    case 'barracks': {
      if (tier <= 1) {
        return [
          { x: -0.92, y: 1.04, z: 2.3, size: 1.15, color: 0xffb34d, intensity: 2.2 },
          { x: 0.92, y: 1.04, z: 2.3, size: 1.15, color: 0xffb34d, intensity: 2.2 },
        ];
      }
      if (tier === 2) {
        return [
          { x: -0.62, y: 1.26, z: 2.22, size: 1.1, color: 0xffb652, intensity: 2.1 },
          { x: 0.62, y: 1.26, z: 2.22, size: 1.1, color: 0xffb652, intensity: 2.1 },
        ];
      }
      if (tier === 3) {
        return [
          { x: -0.96, y: 0.46, z: 1.72, size: 1.2, color: 0xff9230, intensity: 2.3 },
          { x: 0.96, y: 0.46, z: 1.72, size: 1.2, color: 0xff9230, intensity: 2.3 },
          { x: -0.62, y: 1.36, z: -0.80, size: 1.0, color: 0xffbc58, intensity: 1.9 },
          { x: 0.62, y: 1.36, z: -0.80, size: 1.0, color: 0xffbc58, intensity: 1.9 },
        ];
      }
      return [
        { x: -0.92, y: 0.50, z: 1.66, size: 1.25, color: 0xff9230, intensity: 2.4 },
        { x: 0.92, y: 0.50, z: 1.66, size: 1.25, color: 0xff9230, intensity: 2.4 },
        { x: -0.74, y: 1.40, z: -0.64, size: 1.05, color: 0xffbc58, intensity: 2.0 },
        { x: 0.74, y: 1.40, z: -0.64, size: 1.05, color: 0xffbc58, intensity: 2.0 },
      ];
    }
    case 'food_storage':
      if (tier <= 1) return [{ x: 0.18, y: 0.88, z: 1.18, size: 0.95, color: 0xffb550, intensity: 1.8 }];
      if (tier === 2) return [{ x: 0.96, y: 0.88, z: 0.98, size: 0.95, color: 0xffb550, intensity: 1.8 }];
      return [
        { x: -0.56, y: 1.18, z: 0.48, size: 0.95, color: 0xffbc58, intensity: 1.9 },
        { x: 0.56, y: 1.18, z: 0.48, size: 0.95, color: 0xffbc58, intensity: 1.9 },
      ];
    case 'armory': {
      if (tier <= 1) return [{ x: 0.44, y: 0.94, z: 1.10, size: 1.05, color: 0xffb34d, intensity: 2.0 }];
      if (tier === 2) {
        return [
          { x: -0.46, y: 0.90, z: 1.12, size: 1.0, color: 0xffb34d, intensity: 1.9 },
          { x: 0.46, y: 0.90, z: 1.12, size: 1.0, color: 0xffb34d, intensity: 1.9 },
        ];
      }
      return [
        { x: -0.58, y: 1.18, z: 0.48, size: 1.0, color: 0xffbc58, intensity: 2.0 },
        { x: 0.58, y: 1.18, z: 0.48, size: 1.0, color: 0xffbc58, intensity: 2.0 },
      ];
    }
    case 'forge': {
      if (tier <= 1) {
        return [
          { x: 1.06, y: 0.99, z: 0.56, size: 1.0, color: 0xffb44c, intensity: 1.9 },
          { x: -0.78, y: 0.58, z: -0.60, size: 1.15, color: 0xff7b26, intensity: 1.8 },
        ];
      }
      if (tier === 2) {
        return [
          { x: 1.06, y: 0.96, z: 0.62, size: 1.0, color: 0xffb44c, intensity: 1.9 },
          { x: -0.82, y: 0.54, z: -0.34, size: 1.15, color: 0xff7b26, intensity: 2.0 },
        ];
      }
      if (tier === 3) {
        return [
          { x: -0.66, y: 1.08, z: 0.44, size: 0.95, color: 0xffbc58, intensity: 1.9 },
          { x: 0.66, y: 1.08, z: 0.44, size: 0.95, color: 0xffbc58, intensity: 1.9 },
          { x: -0.52, y: 0.50, z: -0.44, size: 1.1, color: 0xff7b26, intensity: 1.9 },
          { x: 0.34, y: 0.50, z: -0.44, size: 1.1, color: 0xff7b26, intensity: 1.9 },
        ];
      }
      return [
        { x: -0.36, y: 1.10, z: 0.42, size: 0.95, color: 0xffbc58, intensity: 1.9 },
        { x: 0.78, y: 1.10, z: 0.42, size: 0.95, color: 0xffbc58, intensity: 1.9 },
        { x: -0.98, y: 0.48, z: -0.40, size: 1.25, color: 0xff7b26, intensity: 2.2 },
      ];
    }
    case 'farm':
      if (tier <= 2) {
        return [{ x: -1.52, y: 1.04, z: -1.06, size: 0.9, color: 0xffb550, intensity: 1.6 }];
      }
      if (tier === 3) {
        return [
          { x: -1.48, y: 0.96, z: -0.96, size: 0.9, color: 0xffb550, intensity: 1.7 },
          { x: -0.10, y: 0.72, z: 0.74, size: 0.85, color: 0xffb34d, intensity: 1.6 },
        ];
      }
      return [
        { x: -1.64, y: 1.17, z: -0.68, size: 0.95, color: 0xffbc58, intensity: 1.8 },
        { x: -0.84, y: 1.17, z: -0.68, size: 0.95, color: 0xffbc58, intensity: 1.8 },
        { x: -0.50, y: 0.78, z: 1.94, size: 0.9, color: 0xffb34d, intensity: 1.7 },
      ];
    case 'gate': {
      if (tier === 1) {
        return [
          { x: -1.08, y: 0.92, z: 0.58, size: 1.0, color: 0xffb34d, intensity: 1.9 },
          { x: 1.08, y: 0.92, z: 0.58, size: 1.0, color: 0xffb34d, intensity: 1.9 },
        ];
      }
      if (tier === 2) {
        return [
          { x: -0.88, y: 1.12, z: 0.48, size: 1.0, color: 0xffb550, intensity: 2.0 },
          { x: 0.88, y: 1.12, z: 0.48, size: 1.0, color: 0xffb550, intensity: 2.0 },
        ];
      }
      return [
        { x: -1.14, y: 0.38, z: 0.66, size: 1.15, color: 0xff9730, intensity: 2.3 },
        { x: 1.14, y: 0.38, z: 0.66, size: 1.15, color: 0xff9730, intensity: 2.3 },
        { x: -0.56, y: 2.12, z: 0.44, size: 0.9, color: 0xffbc58, intensity: 1.8 },
        { x: 0.56, y: 2.12, z: 0.44, size: 0.9, color: 0xffbc58, intensity: 1.8 },
      ];
    }
    case 'watchtower': {
      const deckY = getWatchtowerDeckY(tier);
      if (tier === 1) return [{ x: 0, y: deckY + 0.78, z: 0.50, size: 0.88, color: 0xffb44c, intensity: 1.7 }];
      if (tier === 2) return [{ x: 0, y: deckY + 0.84, z: 0.56, size: 0.95, color: 0xffb44c, intensity: 1.9 }];
      const anchors: BuildingLightAnchor[] = [
        { x: -0.56, y: deckY + 0.34, z: 0.54, size: 1.2, color: 0xff9028, intensity: 2.3 },
        { x: -0.42, y: 0.78, z: 0.84, size: 0.85, color: 0xffb34d, intensity: 1.7 },
        { x: 0.42, y: 0.78, z: 0.84, size: 0.85, color: 0xffb34d, intensity: 1.7 },
      ];
      if (tier >= 4) anchors.push({ x: 0.54, y: deckY + 0.32, z: 0.42, size: 1.1, color: 0xff9028, intensity: 2.1 });
      return anchors;
    }
    case 'market': {
      if (tier === 1) {
        return [{ x: 0.62, y: 0.84, z: 0.82, size: 0.95, color: 0xffb652, intensity: 1.8 }];
      }
      if (tier === 2) {
        return [
          { x: 0.0, y: 0.80, z: -0.32, size: 0.9, color: 0xffbc58, intensity: 1.7 },
          { x: 0.24, y: 0.88, z: 1.06, size: 0.95, color: 0xffb652, intensity: 1.8 },
        ];
      }
      return [
        { x: -0.56, y: 1.04, z: 0.22, size: 0.95, color: 0xffbc58, intensity: 1.9 },
        { x: 0.56, y: 1.04, z: 0.22, size: 0.95, color: 0xffbc58, intensity: 1.9 },
      ];
    }
    default:
      return [];
  }
}

export function createBuildingGroup(
  type: BaseBuildingType,
  level: number,
  isEnemy: boolean,
  isConstructing = false,
  wallMask = 0,
  variant = 0
): THREE.Group {
  const parts = getBuildingParts(type, level, isEnemy, wallMask, variant);
  const group = new THREE.Group();
  const opacity = isConstructing ? 0.62 : 1;

  for (const part of parts) {
    const mat = getSharedMaterial(part.matKey, isConstructing, opacity);
    const mesh = new THREE.Mesh(part.geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if (part.matKey === 'riceYoung' || part.matKey === 'riceLush' || part.matKey === 'riceRipe') {
      mesh.name = 'animated_rice';
      mesh.userData.phaseOffset =
        part.matKey === 'riceYoung' ? 0 : part.matKey === 'riceLush' ? 1.15 : 0.55;
    }
    group.add(mesh);
  }

  // Gắn lá cờ lệnh khởi nghĩa uốn lượn nhẹ trong gió thêu chữ "Lê" (hoặc "明") đồng bộ theo cột cờ từng cấp
  if (type === 'main_hall') {
    const flagAnchor = getMainHallFlagAnchor(Math.min(5, Math.max(1, level)));
    const flagGeo = new THREE.PlaneGeometry(1.22, 0.84, 12, 4);
    const pos = flagGeo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const fx = pos.getX(i);
      const t = (fx + 0.61) / 1.22;
      pos.setZ(i, Math.sin(t * Math.PI * 2.2) * 0.065 * t);
    }
    flagGeo.computeVertexNormals();
    flagGeo.userData.flagWidth = 1.22;
    const flagMat = getFlagBannerMaterial(isEnemy);
    const flagMesh = new THREE.Mesh(flagGeo, flagMat);
    flagMesh.name = 'animated_flag';
    flagMesh.position.set(flagAnchor.poleX + 0.61, flagAnchor.crossbarY - 0.42, flagAnchor.poleZ);
    flagMesh.castShadow = true;
    group.add(flagMesh);
  }

  // Mặt nước sóng sánh trong thùng gỗ ở trại luyện binh Cấp 1
  if (type === 'barracks' && level <= 1) {
    const waterGeo = new THREE.CircleGeometry(0.188, 16);
    const waterMat = getSharedMaterial('water', isConstructing, opacity);
    const waterMesh = new THREE.Mesh(waterGeo, waterMat);
    waterMesh.rotation.x = -Math.PI / 2;
    waterMesh.position.set(-1.42, 0.46, 1.88);
    waterMesh.name = 'animated_water';
    group.add(waterMesh);
  }

  // 2 cánh cổng gỗ có bản lề, nẹp sắt & vòng đồng để đóng mở khi quân lính đi qua
  if (type === 'gate') {
    const woodMat = getSharedMaterial(level >= 3 ? 'woodDark' : 'wood', isConstructing, opacity);
    const woodDarkMat = getSharedMaterial('woodDark', isConstructing, opacity);
    const ironMat = getSharedMaterial('iron', isConstructing, opacity);
    const goldMat = getSharedMaterial('gold', isConstructing, opacity);

    const buildGateLeaf = (name: string, hingeX: number, dir: 1 | -1) => {
      const leaf = new THREE.Group();
      leaf.name = name;
      leaf.position.set(hingeX, 0.58, 0);
      const panel = new THREE.Mesh(rbox(0.82, 1.02, 0.14, 0.015, dir * 0.41, 0, 0), woodMat);
      panel.castShadow = true;
      const frame = new THREE.Mesh(box(0.84, 0.09, 0.18, dir * 0.41, 0.45, 0), woodDarkMat);
      const strapTop = new THREE.Mesh(box(0.78, 0.08, 0.18, dir * 0.41, 0.22, 0), ironMat);
      const strapBot = new THREE.Mesh(box(0.78, 0.08, 0.18, dir * 0.41, -0.26, 0), ironMat);
      const ringF = new THREE.Mesh(torus(0.055, 0.015, 6, 12).translate(dir * 0.66, 0.02, 0.095), goldMat);
      const ringB = new THREE.Mesh(torus(0.055, 0.015, 6, 12).translate(dir * 0.66, 0.02, -0.095), goldMat);
      leaf.add(panel, frame, strapTop, strapBot, ringF, ringB);
      return leaf;
    };

    group.add(buildGateLeaf('gate_door_left', -0.82, 1), buildGateLeaf('gate_door_right', 0.82, -1));
  }

  // Đặt lính gác thật (createUnitGroup) đứng trên sàn chòi canh theo cấp độ
  if (type === 'watchtower' && !isConstructing) {
    const clampedTier = Math.max(1, Math.min(4, Math.round(level)));
    const deckY = getWatchtowerDeckY(clampedTier);
    const faction: 'lam_son' | 'ming' = isEnemy ? 'ming' : 'lam_son';
    if (clampedTier <= 1) {
      const guard = createUnitGroup('archer', faction);
      guard.position.set(0, deckY + 0.03, 0.12);
      group.add(guard);
    } else {
      const leftArcher = createUnitGroup('archer', faction);
      leftArcher.position.set(-0.32, deckY + 0.03, 0.18);
      leftArcher.rotation.y = -0.22;
      const rightGuard = createUnitGroup(clampedTier >= 3 ? 'spearman' : 'archer', faction);
      rightGuard.position.set(0.32, deckY + 0.03, 0.18);
      rightGuard.rotation.y = 0.22;
      group.add(leftArcher, rightGuard);
    }
  }

  // Khung giàn giáo tre dày đặc dùng model tre có đốt (createBambooCulmLathe) che phủ công trình bên trong
  if (isConstructing) {
    const spec = BASE_BUILDING_CATALOG[type];
    const bounds = new THREE.Box3().setFromObject(group);
    const scW = Math.max(spec.spanCols * 0.96, bounds.max.x - bounds.min.x + 0.28);
    const scD = Math.max(spec.spanRows * 0.96, bounds.max.z - bounds.min.z + 0.28);
    const scH = Math.max(1.45, bounds.max.y + 0.3);
    const hx = scW / 2;
    const hz = scD / 2;

    const bambooParts: THREE.BufferGeometry[] = [];
    const screenParts: THREE.BufferGeometry[] = [];

    const vNodes = Math.max(3, Math.round(scH * 2));
    const stepX = Math.max(0.24, scW / Math.max(4, Math.round(scW / 0.26)));
    const stepZ = Math.max(0.24, scD / Math.max(4, Math.round(scD / 0.26)));

    // Cọc tre đứng dày đặc bao quanh 4 mặt
    for (let px = -hx; px <= hx + 0.01; px += stepX) {
      const x = Math.min(hx, px);
      const h1 = scH * (0.94 + ((Math.round(x * 10) & 1) ? 0.06 : 0));
      const h2 = scH * (0.94 + ((Math.round(x * 13) & 1) ? 0.06 : 0));
      bambooParts.push(createBambooCulmLathe(0.036, h1, vNodes).translate(x, 0, hz));
      bambooParts.push(createBambooCulmLathe(0.036, h2, vNodes).translate(x, 0, -hz));
    }
    for (let pz = -hz + stepZ; pz < hz - 0.01; pz += stepZ) {
      const z = Math.min(hz, pz);
      const h1 = scH * (0.94 + ((Math.round(z * 11) & 1) ? 0.06 : 0));
      const h2 = scH * (0.94 + ((Math.round(z * 15) & 1) ? 0.06 : 0));
      bambooParts.push(createBambooCulmLathe(0.036, h1, vNodes).translate(hx, 0, z));
      bambooParts.push(createBambooCulmLathe(0.036, h2, vNodes).translate(-hx, 0, z));
    }

    // Các thanh tre ngang nhiều tầng + thanh giằng chéo
    const tiers = scH > 2.2 ? [0.42, 0.95, 1.5, scH - 0.14] : [0.42, 0.95, scH - 0.14];
    const hNodesX = Math.max(3, Math.round(scW * 1.5));
    const hNodesZ = Math.max(3, Math.round(scD * 1.5));
    for (const ty of tiers) {
      bambooParts.push(
        createBambooCulmLathe(0.028, scW + 0.16, hNodesX)
          .rotateZ(Math.PI / 2)
          .translate((scW + 0.16) / 2, ty, hz + 0.02)
      );
      bambooParts.push(
        createBambooCulmLathe(0.028, scW + 0.16, hNodesX)
          .rotateZ(Math.PI / 2)
          .translate((scW + 0.16) / 2, ty, -hz - 0.02)
      );
      bambooParts.push(
        createBambooCulmLathe(0.028, scD + 0.16, hNodesZ)
          .rotateX(Math.PI / 2)
          .translate(hx + 0.02, ty, -(scD + 0.16) / 2)
      );
      bambooParts.push(
        createBambooCulmLathe(0.028, scD + 0.16, hNodesZ)
          .rotateX(Math.PI / 2)
          .translate(-hx - 0.02, ty, -(scD + 0.16) / 2)
      );
    }

    const diagLenX = Math.hypot(scW, scH * 0.72);
    const diagAngX = Math.atan2(scW, scH * 0.72);
    bambooParts.push(
      createBambooCulmLathe(0.025, diagLenX, 4)
        .translate(0, -diagLenX / 2, 0)
        .rotateZ(diagAngX)
        .translate(0, scH * 0.48, hz + 0.03)
    );
    bambooParts.push(
      createBambooCulmLathe(0.025, diagLenX, 4)
        .translate(0, -diagLenX / 2, 0)
        .rotateZ(-diagAngX)
        .translate(0, scH * 0.48, -hz - 0.03)
    );

    // Tấm phên nứa / cót che kín công trình bên trong giàn giáo
    const screenH = scH * 0.84;
    screenParts.push(box(scW * 0.96, screenH, 0.03, 0, screenH / 2 + 0.06, hz - 0.03));
    screenParts.push(box(scW * 0.96, screenH, 0.03, 0, screenH / 2 + 0.06, -hz + 0.03));
    screenParts.push(box(0.03, screenH, scD * 0.96, hx - 0.03, screenH / 2 + 0.06, 0));
    screenParts.push(box(0.03, screenH, scD * 0.96, -hx + 0.03, screenH / 2 + 0.06, 0));
    screenParts.push(box(scW * 0.92, 0.04, scD * 0.92, 0, scH - 0.14, 0));

    const bambooMat = getSharedMaterial('bamboo', false, 1);
    const screenMat = getSharedMaterial('bambooDry', false, 1);
    const scaffoldMesh = new THREE.Mesh(safeMerge(bambooParts), bambooMat);
    scaffoldMesh.castShadow = true;
    scaffoldMesh.receiveShadow = true;
    const screenMesh = new THREE.Mesh(safeMerge(screenParts), screenMat);
    screenMesh.castShadow = true;
    screenMesh.receiveShadow = true;
    group.add(scaffoldMesh, screenMesh);
  }

  // Đính quầng sáng (halo) & 1 PointLight ban đêm cho công trình đã hoàn thiện
  if (!isConstructing) {
    const anchors = getBuildingLightAnchors(type, level);
    if (anchors.length > 0) {
      const haloMat = getNightGlowHaloMaterial();
      for (const a of anchors) {
        const halo = new THREE.Sprite(haloMat);
        halo.name = 'night_glow_halo';
        halo.position.set(a.x, a.y, a.z);
        halo.scale.set(a.size, a.size, 1);
        halo.visible = false;
        group.add(halo);
      }
      const primary = anchors[0];
      const ptLight = new THREE.PointLight(primary.color, 0, 6.2, 1.65);
      ptLight.name = 'night_point_light';
      ptLight.castShadow = false;
      ptLight.position.set(primary.x, primary.y + 0.14, primary.z + 0.12);
      ptLight.visible = false;
      ptLight.userData.baseIntensity = primary.intensity;
      ptLight.userData.phase = Math.abs(primary.x * 5.3 + primary.z * 7.1);
      group.add(ptLight);
    }
  }

  return group;
}

/**
 * Cây cối bản địa Việt Nam cổ: Bụi tre, Cây chuối, Cây dừa, Cây đa cổ thụ
 */
export type VietnameseTreeKind = 'bamboo' | 'banana' | 'coconut' | 'banyan';

const treeLeafMatDeep = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.leafDeep, roughness: 0.85 });
const treeLeafMatMid = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.leafMid, roughness: 0.84 });
const treeLeafMatBright = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.leafBright, roughness: 0.82 });
const bambooStalkMat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.bamboo, roughness: 0.72 });
const woodBarkMat = new THREE.MeshStandardMaterial({ color: DIORAMA_PALETTE.woodDark, roughness: 0.92 });

const bambooLeafDoubleMatMid = new THREE.MeshStandardMaterial({
  color: DIORAMA_PALETTE.leafMid,
  roughness: 0.78,
  side: THREE.DoubleSide,
});
const bambooLeafDoubleMatBright = new THREE.MeshStandardMaterial({
  color: DIORAMA_PALETTE.leafBright,
  roughness: 0.76,
  side: THREE.DoubleSide,
});
const bambooCulmTexMat = new THREE.MeshStandardMaterial({
  map: getBambooCulmTexture(),
  roughness: 0.64,
});

let cachedBambooLeafSprayGeo: THREE.BufferGeometry | null = null;

export function createVietnameseTree(kind: VietnameseTreeKind): THREE.Group {
  const group = new THREE.Group();

  if (kind === 'bamboo') {
    // Bụi tre Việt Nam tự nhiên: 9 thân tre cong tỏa ra từ gốc + cành nhánh + tán lá tre thon nhọn
    if (!cachedBambooLeafSprayGeo) {
      cachedBambooLeafSprayGeo = createBambooLeafSprayGeo();
    }
    const culms = [
      [0.0, 0.0, 2.25, 0.04, 0.02],
      [-0.14, 0.1, 2.05, -0.18, 0.12],
      [0.16, -0.08, 2.1, 0.2, -0.14],
      [-0.08, -0.16, 1.85, -0.12, -0.22],
      [0.12, 0.16, 1.92, 0.16, 0.2],
      [-0.22, -0.02, 1.65, -0.28, -0.05],
      [0.22, 0.05, 1.72, 0.26, 0.08],
      [0.02, -0.22, 1.55, 0.04, -0.26],
      [-0.04, 0.22, 1.6, -0.06, 0.26],
    ];

    for (let idx = 0; idx < culms.length; idx++) {
      const [ox, oz, h, bendX, bendZ] = culms[idx];
      const stalkGeo = createBambooCulmLathe(0.038, h, 5);
      // Uốn cong thân tre mượt mà theo chiều cao
      const pos = stalkGeo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const t = y / h;
        const curve = t * t;
        pos.setX(i, pos.getX(i) + bendX * curve);
        pos.setZ(i, pos.getZ(i) + bendZ * curve);
      }
      stalkGeo.computeVertexNormals();

      const stalkMesh = new THREE.Mesh(stalkGeo, bambooCulmTexMat);
      stalkMesh.position.set(ox, 0, oz);
      stalkMesh.castShadow = true;
      group.add(stalkMesh);

      // Cành nhánh & chùm lá tre thon nhọn ở nửa trên thân cây
      for (let b = 0; b < 3; b++) {
        const bt = 0.58 + b * 0.19;
        const by = h * bt;
        const bx = ox + bendX * bt * bt;
        const bz = oz + bendZ * bt * bt;
        const bAngle = idx * 1.9 + b * 2.2;
        const dx = Math.cos(bAngle) * 0.24;
        const dz = Math.sin(bAngle) * 0.24;

        const twig = new THREE.Mesh(
          new THREE.CylinderGeometry(0.008, 0.013, 0.3, 5),
          bambooCulmTexMat
        );
        twig.position.set(bx + dx * 0.5, by + 0.08, bz + dz * 0.5);
        twig.rotation.z = -Math.cos(bAngle) * 0.65;
        twig.rotation.x = Math.sin(bAngle) * 0.65;
        group.add(twig);

        const spray = new THREE.Mesh(
          cachedBambooLeafSprayGeo,
          (idx + b) % 2 === 0 ? bambooLeafDoubleMatBright : bambooLeafDoubleMatMid
        );
        spray.position.set(bx + dx, by + 0.16, bz + dz);
        spray.rotation.y = bAngle;
        spray.castShadow = true;
        group.add(spray);
      }
    }
  } else if (kind === 'banana') {
    // Cây chuối: thân bẹ xanh + 5 tàu lá chuối bản rộng tỏa ra
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.15, 0.95, 7), bambooStalkMat);
    stem.position.y = 0.48;
    stem.castShadow = true;
    group.add(stem);

    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.82), treeLeafMatBright);
      leaf.position.set(Math.sin(angle) * 0.36, 0.96, Math.cos(angle) * 0.36);
      leaf.rotation.y = angle;
      leaf.rotation.x = 0.38;
      leaf.castShadow = true;
      group.add(leaf);
    }
  } else if (kind === 'coconut') {
    // Cây dừa: thân cao cong nhẹ + chùm tàu lá dừa xòe
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 2.0, 7), woodBarkMat);
    trunk.position.set(0.08, 1.0, 0);
    trunk.rotation.z = -0.1;
    trunk.castShadow = true;
    group.add(trunk);

    for (let i = 0; i < 7; i++) {
      const angle = (i / 7) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.95), treeLeafMatMid);
      frond.position.set(0.18 + Math.sin(angle) * 0.42, 1.98, Math.cos(angle) * 0.42);
      frond.rotation.y = angle;
      frond.rotation.x = 0.42;
      frond.castShadow = true;
      group.add(frond);
    }
  } else {
    // Cây đa / cây gỗ lớn tán rộng
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 1.15, 8), woodBarkMat);
    trunk.position.y = 0.58;
    trunk.castShadow = true;
    group.add(trunk);

    const canopyOffsets: Array<[number, number, number, number]> = [
      [0, 1.45, 0, 0.85],
      [-0.55, 1.25, 0.35, 0.6],
      [0.55, 1.28, -0.3, 0.62],
      [0.15, 1.25, 0.55, 0.58],
    ];
    for (const [cx, cy, cz, r] of canopyOffsets) {
      const dome = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 1), treeLeafMatDeep);
      dome.scale.set(1.25, 0.72, 1.25);
      dome.position.set(cx, cy, cz);
      dome.castShadow = true;
      group.add(dome);
    }
  }

  return group;
}

const BUSH_PUFFS: Array<[number, number, number, number, boolean]> = [
  [0.34, 0, 0.24, 0, false],
  [0.26, -0.22, 0.18, 0.12, true],
  [0.25, 0.22, 0.19, -0.1, true],
  [0.22, 0.08, 0.2, 0.22, false],
  [0.21, -0.1, 0.28, -0.16, true],
];
let cachedBushAssets: {
  leafMatA: THREE.MeshStandardMaterial;
  leafMatB: THREE.MeshStandardMaterial;
  twigMat: THREE.MeshStandardMaterial;
  puffGeos: THREE.BufferGeometry[];
  twigGeo: THREE.BufferGeometry;
} | null = null;

function getBushAssets() {
  if (cachedBushAssets) return cachedBushAssets;
  cachedBushAssets = {
    leafMatA: new THREE.MeshStandardMaterial({ color: 0x3b6e2f, roughness: 0.88, flatShading: true }),
    leafMatB: new THREE.MeshStandardMaterial({ color: 0x4c8238, roughness: 0.85, flatShading: true }),
    twigMat: new THREE.MeshStandardMaterial({ color: 0x5c3e24, roughness: 0.92, flatShading: true }),
    puffGeos: BUSH_PUFFS.map(([r]) => {
      const g = new THREE.IcosahedronGeometry(r, 1);
      g.scale(1.12, 0.82, 1.08);
      return g;
    }),
    twigGeo: new THREE.CylinderGeometry(0.03, 0.05, 0.22, 5),
  };
  return cachedBushAssets;
}

export function createBushGroup(seed = 1): THREE.Group {
  const bush = new THREE.Group();
  const assets = getBushAssets();

  BUSH_PUFFS.forEach(([_r, x, y, z, light], idx) => {
    const m = new THREE.Mesh(assets.puffGeos[idx], light ? assets.leafMatB : assets.leafMatA);
    m.position.set(x, y, z);
    m.rotation.y = (seed + idx) * 1.1;
    m.castShadow = true;
    m.receiveShadow = true;
    bush.add(m);
  });

  const twig = new THREE.Mesh(assets.twigGeo, assets.twigMat);
  twig.position.set(0, 0.1, 0);
  bush.add(twig);
  return bush;
}

export function createDecorProp(kind: 'woodpile' | 'drying_rack' | 'bamboo_fence' | 'rain_jar'): THREE.Group {
  const g = new THREE.Group();
  if (kind === 'woodpile') {
    const logMat = getSharedMaterial('woodDark');
    for (const [lx, ly] of [[-0.14, 0.08], [0, 0.08], [0.14, 0.08], [-0.07, 0.2], [0.07, 0.2]]) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.45, 6), logMat);
      log.rotation.x = Math.PI / 2;
      log.position.set(lx, ly, 0);
      log.castShadow = true;
      g.add(log);
    }
  } else if (kind === 'drying_rack') {
    const bm = getSharedMaterial('bambooDry');
    const clothMat = getSharedMaterial('bannerLS');
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6), bm);
    p1.position.set(-0.35, 0.37, 0);
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.75, 6), bm);
    p2.position.set(0.35, 0.37, 0);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 6), bm);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.68, 0);
    const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.06), clothMat);
    shirt.position.set(-0.08, 0.5, 0);
    shirt.castShadow = true;
    g.add(p1, p2, bar, shirt);
  } else if (kind === 'bamboo_fence') {
    const bm = getSharedMaterial('bamboo');
    for (const fx of [-0.3, 0, 0.3]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.48, 6), bm);
      post.position.set(fx, 0.24, 0);
      post.castShadow = true;
      g.add(post);
    }
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.05, 0.05), bm);
    rail.position.set(0, 0.32, 0);
    g.add(rail);
  } else {
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.34, 10), getSharedMaterial('ceramic'));
    jar.position.y = 0.17;
    jar.castShadow = true;
    const wat = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 10), getSharedMaterial('water'));
    wat.position.y = 0.33;
    g.add(jar, wat);
  }
  return g;
}

/**
 * Nhân vật NPC mini (Nông dân, Thợ rèn, Lính gác đi tuần)
 */
export function createNpcGroup(role: 'farmer' | 'smith' | 'guard' | 'soldier_unarmed'): THREE.Group {
  if (isSoldierBaseReady()) {
    const scale = role === 'guard' || role === 'soldier_unarmed' ? 0.44 : 0.46;
    const rigged = createRiggedLeSoldier(role, 'lam_son', scale);
    if (rigged) return rigged;
  }

  if (role === 'guard' || role === 'soldier_unarmed') {
    const g = createUnitGroup('spearman', 'lam_son');
    g.scale.set(0.85, 0.85, 0.85);
    return g;
  }

  const g = new THREE.Group();
  const bodyColor = role === 'farmer' ? 'earth' : 'woodDark';
  // Hai chân
  for (const lx of [-0.055, 0.055]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.032, 0.2, 6), getSharedMaterial('woodDark'));
    leg.position.set(lx, 0.1, 0);
    g.add(leg);
  }
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.125, 0.3, 8), getSharedMaterial(bodyColor));
  body.position.y = 0.32;
  body.castShadow = true;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), getSharedMaterial('skin'));
  head.position.y = 0.53;
  g.add(body, head);

  if (role === 'farmer') {
    const hat = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.09, 10), getSharedMaterial('thatch'));
    hat.position.y = 0.6;
    g.add(hat);
  } else {
    const hammer = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.08), getSharedMaterial('iron'));
    hammer.position.set(0.16, 0.38, 0.1);
    g.add(hammer);
  }
  return g;
}

function getUnitParts(
  unitType: RegionCombatUnit['unitType']
): Array<{ matKey: 'body' | 'armor' | 'wood' | 'iron' | 'steel' | 'gold' | 'skin'; geo: THREE.BufferGeometry }> {
  const hit = cachedUnitPartGeometries.get(unitType);
  if (hit) return hit;

  const buckets = new Map<'body' | 'armor' | 'wood' | 'iron' | 'steel' | 'gold' | 'skin', THREE.BufferGeometry[]>();
  const push = (m: 'body' | 'armor' | 'wood' | 'iron' | 'steel' | 'gold' | 'skin', g: THREE.BufferGeometry) => {
    const arr = buckets.get(m);
    if (arr) arr.push(g);
    else buckets.set(m, [g]);
  };

  const addSoldierBody = (ox: number, oy: number, oz: number, withPauldrons = true) => {
    // 2 chân + ủng
    for (const lx of [-0.065, 0.065]) {
      push('iron', rbox(0.075, 0.07, 0.11, 0.015, ox + lx, oy + 0.035, oz + 0.015));
      push('wood', cyl(0.042, 0.038, 0.2, 7, ox + lx, oy + 0.15, oz));
    }
    // Thân áo chiến bào & thắt lưng khóa đồng
    push('body', cyl(0.115, 0.145, 0.34, 9, ox, oy + 0.38, oz));
    push('wood', cyl(0.132, 0.132, 0.06, 9, ox, oy + 0.3, oz));
    push('gold', rbox(0.07, 0.065, 0.04, 0.01, ox, oy + 0.3, oz + 0.13));
    // Giáp ngực
    push('armor', rbox(0.22, 0.19, 0.19, 0.03, ox, oy + 0.43, oz));
    if (withPauldrons) {
      push('armor', sphere(0.068, ox - 0.15, oy + 0.5, oz));
      push('armor', sphere(0.068, ox + 0.15, oy + 0.5, oz));
    }
    // Cánh tay
    push('body', cyl(0.036, 0.032, 0.22, 6, ox - 0.15, oy + 0.39, oz + 0.04).rotateX(-0.35));
    push('body', cyl(0.036, 0.032, 0.22, 6, ox + 0.15, oy + 0.39, oz + 0.06).rotateX(-0.55));
    // Đầu & Mũ trụ có chóp
    push('skin', sphere(0.088, ox, oy + 0.62, oz));
    push('armor', cone(0.125, 0.13, 10, ox, oy + 0.71, oz));
    push('gold', sphere(0.028, ox, oy + 0.78, oz));
  };

  if (unitType === 'elephant') {
    // Thân voi bo tròn
    const body = new THREE.SphereGeometry(0.42, 12, 10);
    body.scale(0.88, 0.78, 1.32);
    body.translate(0, 0.56, 0);
    push('skin', body);
    // 4 chân cột voi + móng
    for (const [lx, lz] of [[-0.22, 0.32], [0.22, 0.32], [-0.22, -0.32], [0.22, -0.32]]) {
      push('skin', cyl(0.115, 0.13, 0.42, 9, lx, 0.21, lz));
      push('gold', cyl(0.132, 0.136, 0.05, 9, lx, 0.025, lz));
    }
    // Đầu voi & 2 tai lớn
    push('skin', sphere(0.26, 0, 0.72, 0.52));
    for (const ex of [-0.24, 0.24]) {
      const ear = rbox(0.04, 0.28, 0.24, 0.015, 0, 0, 0);
      ear.rotateY(ex > 0 ? 0.35 : -0.35);
      ear.translate(ex, 0.74, 0.46);
      push('skin', ear);
    }
    // Vòi voi cong TubeGeometry
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.66, 0.72),
      new THREE.Vector3(0, 0.46, 0.88),
      new THREE.Vector3(0, 0.28, 0.82),
      new THREE.Vector3(0, 0.32, 0.96),
    ]);
    push('skin', new THREE.TubeGeometry(trunkCurve, 12, 0.055, 7, false));
    // 2 Ngà voi cong
    for (const tx of [-0.13, 0.13]) {
      const tusk = cone(0.036, 0.38, 7, 0, 0, 0);
      tusk.rotateX(Math.PI / 2 - 0.35);
      tusk.translate(tx, 0.56, 0.82);
      push('gold', tusk);
    }
    // Bành voi gỗ & mái che phe
    push('wood', rbox(0.56, 0.28, 0.58, 0.03, 0, 0.94, -0.02));
    push('body', rbox(0.6, 0.08, 0.62, 0.02, 0, 0.8, -0.02));
    for (const [px, pz] of [[-0.24, -0.25], [0.24, -0.25], [-0.24, 0.25], [0.24, 0.25]]) {
      push('wood', cyl(0.025, 0.025, 0.42, 6, px, 1.2, pz));
    }
    push('body', cone(0.45, 0.26, 4, 0, 1.5, -0.02, Math.PI / 4));
    // Quản tượng ngồi trên cổ voi
    addSoldierBody(0, 0.78, 0.28, false);
  } else if (unitType === 'cavalry') {
    // Ngựa chiến bo cong
    push('wood', rbox(0.32, 0.28, 0.76, 0.08, 0, 0.44, 0));
    // 4 chân ngựa có khớp & móng sắt
    for (const [lx, lz] of [[-0.11, 0.26], [0.11, 0.26], [-0.11, -0.26], [0.11, -0.26]]) {
      push('wood', cyl(0.04, 0.034, 0.34, 6, lx, 0.17, lz));
      push('iron', cyl(0.038, 0.04, 0.04, 6, lx, 0.02, lz));
    }
    // Cổ & đầu ngựa + bờm + đuôi
    const neck = cyl(0.075, 0.11, 0.32, 7, 0, 0, 0);
    neck.rotateX(0.48);
    neck.translate(0, 0.62, 0.36);
    push('wood', neck);
    const horseHead = rbox(0.14, 0.16, 0.28, 0.04, 0, 0, 0);
    horseHead.rotateX(0.35);
    horseHead.translate(0, 0.74, 0.48);
    push('wood', horseHead);
    push('iron', cyl(0.03, 0.04, 0.28, 6, 0, 0.4, -0.44).rotateX(-0.45)); // Đuôi
    // Yên ngựa phe
    push('body', rbox(0.36, 0.08, 0.34, 0.02, 0, 0.58, -0.02));
    // Kỵ sĩ mặc giáp cầm trường thương thép sáng
    addSoldierBody(0, 0.48, -0.02, true);
    push('wood', cyl(0.018, 0.022, 1.15, 6, 0.22, 0.96, 0.28).rotateX(0.42));
    push('steel', extrudeSpearHead().rotateX(0.42).translate(0.22, 1.48, 0.54));
    push('body', cone(0.042, 0.12, 6, 0.22, 1.38, 0.48).rotateX(0.42));
  } else {
    addSoldierBody(0, 0, 0, true);
    if (unitType === 'swordsman') {
      // Đao cong thép sáng + Khiên tròn viền đồng
      const sabre = extrudeDetailedHalberd();
      sabre.scale(0.85, 0.95, 0.85);
      sabre.rotateY(Math.PI / 2);
      sabre.rotateX(-0.35);
      sabre.translate(0.2, 0.56, 0.24);
      push('steel', sabre);
      push('gold', cyl(0.025, 0.025, 0.1, 6, 0.2, 0.4, 0.16));

      const shield = cyl(0.19, 0.19, 0.04, 14, 0, 0, 0);
      shield.rotateZ(Math.PI / 2);
      shield.rotateY(0.4);
      shield.translate(-0.2, 0.39, 0.12);
      push('wood', shield);
      push('gold', sphere(0.048, -0.22, 0.39, 0.13));
    } else if (unitType === 'spearman') {
      // Trường giáo cán gỗ + khâu đồng + tua đỏ + mũi giáo lá liễu thép sáng
      push('wood', cyl(0.018, 0.022, 1.05, 6, 0.17, 0.58, 0.15));
      push('gold', cyl(0.026, 0.026, 0.04, 7, 0.17, 1.08, 0.15));
      push('body', cone(0.04, 0.12, 6, 0.17, 1.01, 0.15));
      push('steel', extrudeSpearHead().translate(0.17, 1.2, 0.15));
    } else if (unitType === 'archer') {
      // Cung cong Torus + ống tên sau lưng
      const bow = torus(0.22, 0.018, 6, 12);
      bow.rotateY(Math.PI / 2);
      bow.translate(0.15, 0.44, 0.22);
      push('wood', bow);
      push('steel', cyl(0.008, 0.008, 0.36, 4, 0.15, 0.44, 0.32).rotateX(Math.PI / 2));
      push('wood', cyl(0.045, 0.038, 0.28, 6, -0.06, 0.45, -0.14).rotateZ(0.3));
    }
  }

  const result: Array<{ matKey: 'body' | 'armor' | 'wood' | 'iron' | 'steel' | 'gold' | 'skin'; geo: THREE.BufferGeometry }> = [];
  for (const [matKey, geos] of buckets.entries()) {
    result.push({ matKey, geo: safeMerge(geos) });
  }
  cachedUnitPartGeometries.set(unitType, result);
  return result;
}

export interface SoldierRig {
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftForearm: THREE.Group;
  rightForearm: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  baseTorsoY: number;
}

export function animateSoldierWalk(group: THREE.Group, phase: number, isMoving: boolean): void {
  if (group.userData.skinnedRig) {
    animateRiggedSoldierWalk(group, phase, isMoving);
    return;
  }
  const rig = group.userData.rig as SoldierRig | undefined;
  if (!rig) return;

  if (!isMoving) {
    rig.leftLeg.rotation.x = 0;
    rig.rightLeg.rotation.x = 0;
    rig.leftArm.rotation.x = 0;
    rig.rightArm.rotation.x = -0.25;
    rig.leftForearm.rotation.x = -0.25;
    rig.rightForearm.rotation.x = -0.45;
    rig.torso.position.y = rig.baseTorsoY;
    rig.torso.rotation.y = 0;
    return;
  }

  const s = Math.sin(phase);
  const c = Math.cos(phase);
  rig.leftLeg.rotation.x = s * 0.58;
  rig.rightLeg.rotation.x = -s * 0.58;
  rig.leftArm.rotation.x = -s * 0.45;
  rig.rightArm.rotation.x = s * 0.25 - 0.2;
  rig.leftForearm.rotation.x = -0.35 - Math.max(0, -s) * 0.25;
  rig.rightForearm.rotation.x = -0.48 - Math.max(0, s) * 0.2;
  rig.torso.position.y = rig.baseTorsoY + Math.abs(c) * 0.024;
  rig.torso.rotation.y = s * 0.07;
  rig.head.rotation.y = -s * 0.04;
}

export function animateSoldierChop(group: THREE.Group, phase: number): void {
  const s = Math.sin(phase);
  if (group.userData.skinnedRig) {
    animateRiggedSoldierWalk(group, phase * 0.35, true);
    group.rotation.x = Math.max(0, s) * 0.22;
    return;
  }
  const rig = group.userData.rig as SoldierRig | undefined;
  if (!rig) return;

  rig.leftLeg.rotation.x = -0.22;
  rig.rightLeg.rotation.x = 0.22;
  rig.rightArm.rotation.x = -1.35 + s * 0.95;
  rig.rightForearm.rotation.x = -0.5 + s * 0.35;
  rig.leftArm.rotation.x = -0.82 + s * 0.45;
  rig.leftForearm.rotation.x = -0.45;
  rig.torso.rotation.x = 0.14 + Math.max(0, s) * 0.2;
  rig.torso.rotation.y = -0.14 + s * 0.2;
  rig.torso.position.y = rig.baseTorsoY - Math.max(0, s) * 0.02;
}

const soldierGeoCache: Record<string, THREE.BufferGeometry> = {};
function cachedGeo(key: string, builder: () => THREE.BufferGeometry): THREE.BufferGeometry {
  if (!soldierGeoCache[key]) soldierGeoCache[key] = builder();
  return soldierGeoCache[key];
}

function createArticulatedInfantryGroup(
  unitType: 'swordsman' | 'spearman' | 'archer',
  faction: 'lam_son' | 'ming'
): THREE.Group {
  const root = new THREE.Group();
  const bodyMat = getSharedMaterial(faction === 'lam_son' ? 'bannerLS' : 'bannerMing');
  const armorMat = getSharedMaterial(faction === 'lam_son' ? 'iron' : 'stoneDark');
  const goldMat = getSharedMaterial('gold');
  const woodMat = getSharedMaterial('woodDark');
  const leatherMat = getSharedMaterial('wood');
  const steelMat = getSharedMaterial('steel');
  const skinMat = getSharedMaterial('skin');
  const hatMat = getSharedMaterial(faction === 'lam_son' ? 'thatch' : 'iron');
  const hatRimMat = getSharedMaterial('bambooDry');

  const mk = (geo: THREE.BufferGeometry, mat: THREE.Material) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    return m;
  };

  // === 1. CHÂN TRÁI & CHÂN PHẢI (ĐÙI + XÀ CẠP + ỦNG) ===
  const buildLeg = (side: -1 | 1) => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.068, 0.26, 0);
    const thigh = mk(cachedGeo('s_thigh', () => cyl(0.046, 0.038, 0.14, 7, 0, -0.07, 0)), woodMat);
    const shin = mk(cachedGeo('s_shin', () => cyl(0.036, 0.032, 0.12, 7, 0, -0.18, 0)), leatherMat);
    const boot = mk(cachedGeo('s_boot', () => rbox(0.076, 0.06, 0.115, 0.015, 0, -0.23, 0.018)), armorMat);
    legPivot.add(thigh, shin, boot);
    return legPivot;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  root.add(leftLeg, rightLeg);

  // === 2. THÂN NGƯỜI (ÁO CHIẾN BÀO + GIÁP TRỤ + THẮT LƯNG + BAO ĐAO BÊN HÔNG) ===
  const torso = new THREE.Group();
  const baseTorsoY = 0.25;
  torso.position.set(0, baseTorsoY, 0);
  root.add(torso);

  // Áo chiến bào & vạt giáp hông
  torso.add(mk(cachedGeo('s_tunic', () => cyl(0.11, 0.14, 0.32, 9, 0, 0.16, 0)), bodyMat));
  // Giáp trụ ngực & lưng xếp lớp + nẹp vai
  torso.add(mk(cachedGeo('s_chest', () => rbox(0.225, 0.21, 0.185, 0.03, 0, 0.2, 0)), armorMat));
  torso.add(mk(cachedGeo('s_chest_trim', () => rbox(0.232, 0.035, 0.192, 0.01, 0, 0.27, 0)), goldMat));
  // Tấm giáp che hông trước & sau
  torso.add(mk(cachedGeo('s_tasset_f', () => rbox(0.16, 0.12, 0.03, 0.01, 0, 0.04, 0.095)), armorMat));
  torso.add(mk(cachedGeo('s_tasset_b', () => rbox(0.16, 0.12, 0.03, 0.01, 0, 0.04, -0.095)), armorMat));
  // Thắt lưng da + khóa đồng
  torso.add(mk(cachedGeo('s_belt', () => cyl(0.132, 0.134, 0.055, 9, 0, 0.09, 0)), leatherMat));
  torso.add(mk(cachedGeo('s_buckle', () => rbox(0.065, 0.055, 0.035, 0.008, 0, 0.09, 0.13)), goldMat));

  // Hông trái đeo đao (vỏ đao nẹp đồng + chuôi đao nghiêng 35 độ)
  const hipSword = new THREE.Group();
  hipSword.position.set(-0.145, 0.08, 0.02);
  hipSword.rotation.x = -0.6;
  hipSword.rotation.z = 0.12;
  hipSword.add(mk(cachedGeo('s_scabbard', () => rbox(0.032, 0.045, 0.34, 0.008, 0, 0, -0.08)), woodMat));
  hipSword.add(mk(cachedGeo('s_scab_ring', () => rbox(0.038, 0.052, 0.035, 0.005, 0, 0, 0.02)), goldMat));
  hipSword.add(mk(cachedGeo('s_hilt', () => cyl(0.016, 0.018, 0.12, 6, 0, 0, 0).rotateX(Math.PI / 2).translate(0, 0, 0.14)), leatherMat));
  hipSword.add(mk(cachedGeo('s_pommel', () => sphere(0.024, 0, 0, 0.2)), goldMat));
  torso.add(hipSword);

  // === 3. ĐẦU + CỔ + NÓN LÁ (LAM SƠN) / MŨ SẮT (MINH) ===
  const head = new THREE.Group();
  head.position.set(0, 0.34, 0);
  torso.add(head);

  head.add(mk(cachedGeo('s_neck', () => cyl(0.042, 0.048, 0.07, 7, 0, 0.03, 0)), skinMat));
  head.add(mk(cachedGeo('s_head', () => sphere(0.084, 0, 0.11, 0)), skinMat));

  if (faction === 'lam_son') {
    // Nón lá Việt Nam chóp nhọn có vành tre & quai nón
    head.add(mk(cachedGeo('s_nonla', () => cone(0.21, 0.125, 14, 0, 0.21, 0)), hatMat));
    head.add(
      mk(
        cachedGeo('s_nonla_rim', () => torus(0.206, 0.01, 5, 16).rotateX(Math.PI / 2).translate(0, 0.15, 0)),
        hatRimMat
      )
    );
    head.add(mk(cachedGeo('s_nonla_tip', () => sphere(0.018, 0, 0.272, 0)), hatRimMat));
  } else {
    head.add(mk(cachedGeo('s_ming_helm', () => cone(0.13, 0.13, 10, 0, 0.2, 0)), hatMat));
    head.add(mk(cachedGeo('s_ming_tip', () => sphere(0.024, 0, 0.27, 0)), goldMat));
  }

  // === 4. CÁNH TAY TRÊN + CẲNG TAY + BÀN TAY (TRÁI & PHẢI) ===
  const buildArm = (side: -1 | 1) => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * 0.155, 0.28, 0);
    // Giáp vai + cánh tay trên
    armPivot.add(mk(cachedGeo('s_pauldron', () => sphere(0.062, 0, 0, 0)), armorMat));
    armPivot.add(mk(cachedGeo('s_upperarm', () => cyl(0.038, 0.032, 0.13, 7, 0, -0.065, 0)), bodyMat));

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.13, 0);
    forearmPivot.add(mk(cachedGeo('s_forearm', () => cyl(0.032, 0.026, 0.12, 7, 0, -0.06, 0)), armorMat));
    forearmPivot.add(mk(cachedGeo('s_hand', () => sphere(0.03, 0, -0.13, 0)), skinMat));
    armPivot.add(forearmPivot);
    return { armPivot, forearmPivot };
  };

  const left = buildArm(-1);
  const right = buildArm(1);
  torso.add(left.armPivot, right.armPivot);

  // Vũ khí gắn trực tiếp vào bàn tay (xoay theo cánh tay khi bước đi!)
  if (unitType === 'swordsman') {
    const sabre = mk(
      cachedGeo('s_sabre', () => {
        const b = extrudeDetailedHalberd();
        b.scale(0.82, 0.92, 0.82);
        b.rotateY(Math.PI / 2);
        b.rotateX(Math.PI / 2 - 0.2);
        b.translate(0, -0.14, 0.16);
        return b;
      }),
      steelMat
    );
    right.forearmPivot.add(sabre);

    const shield = mk(
      cachedGeo('s_shield', () => cyl(0.18, 0.18, 0.04, 14, 0, 0, 0).rotateZ(Math.PI / 2).translate(-0.04, -0.11, 0.04)),
      leatherMat
    );
    const shieldBoss = mk(cachedGeo('s_shield_boss', () => sphere(0.042, -0.06, -0.11, 0.04)), goldMat);
    left.forearmPivot.add(shield, shieldBoss);
  } else if (unitType === 'spearman') {
    const shaft = mk(cachedGeo('s_spear_shaft', () => cyl(0.017, 0.021, 1.05, 6, 0, 0.18, 0.02)), leatherMat);
    const collar = mk(cachedGeo('s_spear_collar', () => cyl(0.025, 0.025, 0.04, 7, 0, 0.68, 0.02)), goldMat);
    const tassel = mk(cachedGeo('s_spear_tassel', () => cone(0.038, 0.11, 6, 0, 0.61, 0.02)), bodyMat);
    const headSp = mk(cachedGeo('s_spear_head', () => extrudeSpearHead().translate(0, 0.8, 0.02)), steelMat);
    right.forearmPivot.add(shaft, collar, tassel, headSp);
  } else if (unitType === 'archer') {
    const bow = mk(
      cachedGeo('s_bow', () => torus(0.21, 0.016, 6, 12).rotateY(Math.PI / 2).translate(0, -0.08, 0.1)),
      leatherMat
    );
    left.forearmPivot.add(bow);
    const quiver = mk(cachedGeo('s_quiver', () => cyl(0.042, 0.036, 0.26, 6, -0.05, 0.2, -0.12).rotateZ(0.3)), leatherMat);
    torso.add(quiver);
  }

  right.armPivot.rotation.x = -0.25;
  right.forearmPivot.rotation.x = -0.45;
  left.forearmPivot.rotation.x = -0.25;

  const rig: SoldierRig = {
    leftLeg,
    rightLeg,
    leftArm: left.armPivot,
    rightArm: right.armPivot,
    leftForearm: left.forearmPivot,
    rightForearm: right.forearmPivot,
    torso,
    head,
    baseTorsoY,
  };
  root.userData.rig = rig;
  return root;
}

export function createUnitGroup(
  unitType: RegionCombatUnit['unitType'],
  faction: 'lam_son' | 'ming'
): THREE.Group {
  if (unitType === 'swordsman' || unitType === 'spearman' || unitType === 'archer') {
    if (isSoldierBaseReady()) {
      const rigged = createRiggedLeSoldier(unitType, faction, 0.52);
      if (rigged) return rigged;
    }
    return createArticulatedInfantryGroup(unitType, faction);
  }

  const parts = getUnitParts(unitType);
  const group = new THREE.Group();

  const bodyMat = getSharedMaterial(faction === 'lam_son' ? 'bannerLS' : 'bannerMing');
  const armorMat = getSharedMaterial(faction === 'lam_son' ? 'gold' : 'iron');
  const woodMat = getSharedMaterial('wood');
  const ironMat = getSharedMaterial('iron');
  const steelMat = getSharedMaterial('steel');
  const goldMat = getSharedMaterial('gold');
  const skinMat = getSharedMaterial(unitType === 'elephant' ? 'stoneDark' : 'plaster');

  for (const p of parts) {
    const mat =
      p.matKey === 'body'
        ? bodyMat
        : p.matKey === 'armor'
        ? armorMat
        : p.matKey === 'wood'
        ? woodMat
        : p.matKey === 'iron'
        ? ironMat
        : p.matKey === 'steel'
        ? steelMat
        : p.matKey === 'gold'
        ? goldMat
        : skinMat;
    const mesh = new THREE.Mesh(p.geo, mat);
    mesh.castShadow = true;
    group.add(mesh);
  }

  return group;
}
