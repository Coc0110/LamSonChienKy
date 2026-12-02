import * as THREE from 'three';

const pbrMaterialCache = new Map<string, THREE.MeshStandardMaterial>();
let cachedLawnMaterial: THREE.MeshStandardMaterial | null = null;

function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function makeCanvas(size = 256): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}

function toColorTexture(canvas: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  return tex;
}

function toDataTexture(canvas: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Chuyển canvas bản đồ độ cao (grayscale) thành tangent-space Normal Map bằng sai phân trung tâm.
 */
function heightToNormalTexture(heightCanvas: HTMLCanvasElement, strength = 2.4, repeat = 1): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const { canvas: nCanvas, ctx: nCtx } = makeCanvas(w);
  const dst = nCtx.createImageData(w, h);
  const out = dst.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * w + x) * 4;
      out[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  nCtx.putImageData(dst, 0, 0);
  return toDataTexture(nCanvas, repeat);
}

function buildThatchPBR(baseHex: string, darkHex: string, lightHex: string): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size);

  col.fillStyle = baseHex;
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#707070';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ebebe8';
  rCtx.fillRect(0, 0, size, size);

  // Sợi rơm tranh xếp lớp dọc, xen kẽ khe tối tạo chiều sâu
  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 1.3) * size;
    const y = hash2(i, 7.9) * size;
    const len = 18 + hash2(i, 3.1) * 34;
    const w = 1.2 + hash2(i, 5.7) * 2.1;
    const tilt = (hash2(i, 11.4) - 0.5) * 4;
    const isCrevice = i % 5 === 0;

    col.strokeStyle = isCrevice ? darkHex : i % 3 === 0 ? lightHex : baseHex;
    col.globalAlpha = isCrevice ? 0.55 : 0.65;
    col.lineWidth = w;
    col.beginPath();
    col.moveTo(x, y);
    col.lineTo(x + tilt, y + len);
    col.stroke();

    hCtx.strokeStyle = isCrevice ? '#242424' : i % 2 === 0 ? '#dadada' : '#a8a8a8';
    hCtx.globalAlpha = 0.72;
    hCtx.lineWidth = w;
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + tilt, y + len);
    hCtx.stroke();

    rCtx.strokeStyle = isCrevice ? '#ffffff' : '#dcdcdc';
    rCtx.globalAlpha = 0.5;
    rCtx.lineWidth = w;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + tilt, y + len);
    rCtx.stroke();
  }
  col.globalAlpha = 1;
  hCtx.globalAlpha = 1;
  rCtx.globalAlpha = 1;

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 2),
    normalMap: heightToNormalTexture(hC, 3.1, 2),
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: toDataTexture(rC, 2),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
}

function buildWoodPBR(baseHex: string, darkHex: string, lightHex: string): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size);

  col.fillStyle = baseHex;
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#888888';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);

  // Thớ gỗ uốn lượn tự nhiên + vết nứt dọc nhỏ
  for (let i = 0; i < 110; i++) {
    const x = (i / 110) * size + (hash2(i, 2.1) - 0.5) * 3;
    const isCrack = i % 19 === 0;
    const wave = Math.sin(i * 0.45) * 5;

    col.strokeStyle = isCrack ? '#231308' : i % 3 === 0 ? lightHex : darkHex;
    col.globalAlpha = isCrack ? 0.65 : 0.28 + hash2(i, 4.4) * 0.25;
    col.lineWidth = isCrack ? 1.8 : 0.9 + hash2(i, 9.2) * 1.6;
    col.beginPath();
    col.moveTo(x, 0);
    col.bezierCurveTo(x + wave, size * 0.33, x - wave, size * 0.66, x, size);
    col.stroke();

    hCtx.strokeStyle = isCrack ? '#1c1c1c' : i % 2 === 0 ? '#bcbcbc' : '#646464';
    hCtx.globalAlpha = isCrack ? 0.85 : 0.45;
    hCtx.lineWidth = isCrack ? 2.0 : 1.3;
    hCtx.beginPath();
    hCtx.moveTo(x, 0);
    hCtx.bezierCurveTo(x + wave, size * 0.33, x - wave, size * 0.66, x, size);
    hCtx.stroke();

    rCtx.strokeStyle = isCrack ? '#f5f5f5' : '#a8a8a8';
    rCtx.globalAlpha = 0.45;
    rCtx.lineWidth = 1.4;
    rCtx.beginPath();
    rCtx.moveTo(x, 0);
    rCtx.bezierCurveTo(x + wave, size * 0.33, x - wave, size * 0.66, x, size);
    rCtx.stroke();
  }
  col.globalAlpha = 1;
  hCtx.globalAlpha = 1;
  rCtx.globalAlpha = 1;

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 1),
    normalMap: heightToNormalTexture(hC, 2.2, 1),
    normalScale: new THREE.Vector2(0.9, 0.9),
    roughnessMap: toDataTexture(rC, 1),
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.7,
  });
}

function buildStonePBR(baseHex: string, darkHex: string, lightHex: string, mossiness: number): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size);

  col.fillStyle = baseHex;
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = hash2(i, 1.7) * size;
    const y = hash2(i, 8.3) * size;
    const r = 2 + hash2(i, 4.9) * 10;
    const isMoss = hash2(i, 13.7) < mossiness;

    col.fillStyle = isMoss ? '#4d6b35' : i % 2 === 0 ? darkHex : lightHex;
    col.globalAlpha = isMoss ? 0.38 : 0.25 + hash2(i, 6.2) * 0.2;
    col.beginPath();
    col.arc(x, y, r, 0, Math.PI * 2);
    col.fill();

    hCtx.fillStyle = i % 2 === 0 ? '#505050' : '#b8b8b8';
    hCtx.globalAlpha = 0.38;
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();

    rCtx.fillStyle = isMoss ? '#b0b0b0' : '#ececec';
    rCtx.globalAlpha = 0.4;
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }
  col.globalAlpha = 1;
  hCtx.globalAlpha = 1;
  rCtx.globalAlpha = 1;

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 1),
    normalMap: heightToNormalTexture(hC, 2.8, 1),
    normalScale: new THREE.Vector2(1.05, 1.05),
    roughnessMap: toDataTexture(rC, 1),
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.65,
  });
}

function buildSackPBR(): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);

  col.fillStyle = '#c4a676';
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#606060';
  hCtx.fillRect(0, 0, size, size);

  // Sợi đay dệt chéo ô vuông
  const step = 6;
  for (let y = 0; y < size; y += step) {
    col.fillStyle = y % (step * 2) === 0 ? 'rgba(92, 68, 38, 0.26)' : 'rgba(224, 200, 152, 0.22)';
    col.fillRect(0, y, size, 2.5);
    hCtx.fillStyle = '#c8c8c8';
    hCtx.fillRect(0, y, size, 2.5);
  }
  for (let x = 0; x < size; x += step) {
    col.fillStyle = x % (step * 2) === 0 ? 'rgba(84, 62, 34, 0.24)' : 'rgba(218, 194, 146, 0.2)';
    col.fillRect(x, 0, 2.5, size);
    hCtx.fillStyle = '#dcdcdc';
    hCtx.fillRect(x, 0, 2.5, size);
  }

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 2),
    normalMap: heightToNormalTexture(hC, 2.6, 2),
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.95,
    metalness: 0.0,
    envMapIntensity: 0.5,
  });
}

function buildGrainPBR(baseHex: string, lightHex: string, darkHex: string): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);

  col.fillStyle = baseHex;
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#666666';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = hash2(i, 2.9) * size;
    const y = hash2(i, 9.1) * size;
    const ang = hash2(i, 5.3) * Math.PI;
    col.save();
    col.translate(x, y);
    col.rotate(ang);
    col.fillStyle = i % 3 === 0 ? lightHex : i % 3 === 1 ? darkHex : baseHex;
    col.fillRect(-3.5, -1.5, 7, 3);
    col.restore();

    hCtx.save();
    hCtx.translate(x, y);
    hCtx.rotate(ang);
    hCtx.fillStyle = i % 2 === 0 ? '#e4e4e4' : '#a0a0a0';
    hCtx.fillRect(-3.5, -1.5, 7, 3);
    hCtx.restore();
  }

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 2),
    normalMap: heightToNormalTexture(hC, 2.5, 2),
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.65,
  });
}

function buildEarthPBR(baseHex: string, darkHex: string, lightHex: string): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size);

  col.fillStyle = baseHex;
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = hash2(i, 3.4) * size;
    const y = hash2(i, 6.8) * size;
    const rad = 1.5 + hash2(i, 1.9) * 8;
    const damp = i % 4 === 0;
    col.fillStyle = damp ? darkHex : lightHex;
    col.globalAlpha = 0.24;
    col.beginPath();
    col.arc(x, y, rad, 0, Math.PI * 2);
    col.fill();

    hCtx.fillStyle = damp ? '#545454' : '#bababa';
    hCtx.globalAlpha = 0.34;
    hCtx.beginPath();
    hCtx.arc(x, y, rad, 0, Math.PI * 2);
    hCtx.fill();

    if (damp) {
      rCtx.fillStyle = '#9a9a9a';
      rCtx.globalAlpha = 0.35;
      rCtx.beginPath();
      rCtx.arc(x, y, rad, 0, Math.PI * 2);
      rCtx.fill();
    }
  }
  col.globalAlpha = 1;
  hCtx.globalAlpha = 1;
  rCtx.globalAlpha = 1;

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 2),
    normalMap: heightToNormalTexture(hC, 2.4, 2),
    normalScale: new THREE.Vector2(1.0, 1.0),
    roughnessMap: toDataTexture(rC, 2),
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
}

function buildMetalPBR(baseHex: string, metalness: number, roughness: number): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);

  col.fillStyle = baseHex;
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = hash2(i, 4.1) * size;
    const y = hash2(i, 8.7) * size;
    const r = 2 + hash2(i, 2.3) * 5;
    col.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.12)';
    col.beginPath();
    col.arc(x, y, r, 0, Math.PI * 2);
    col.fill();

    hCtx.fillStyle = i % 2 === 0 ? '#9c9c9c' : '#646464';
    hCtx.globalAlpha = 0.45;
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();
  }
  hCtx.globalAlpha = 1;

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 1),
    normalMap: heightToNormalTexture(hC, 1.8, 1),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness,
    metalness,
    envMapIntensity: 1.25,
  });
}

function buildCeramicPBR(): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);

  col.fillStyle = '#7b4328';
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 8) {
    col.fillStyle = y % 16 === 0 ? 'rgba(40, 18, 8, 0.22)' : 'rgba(166, 98, 60, 0.18)';
    col.fillRect(0, y, size, 3);
    hCtx.fillStyle = y % 16 === 0 ? '#5c5c5c' : '#a8a8a8';
    hCtx.fillRect(0, y, size, 3);
  }

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 1),
    normalMap: heightToNormalTexture(hC, 1.6, 1),
    normalScale: new THREE.Vector2(0.7, 0.7),
    roughness: 0.36,
    metalness: 0.05,
    envMapIntensity: 1.05,
  });
}

function buildBambooPBR(isDry: boolean): THREE.MeshStandardMaterial {
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);

  col.fillStyle = isDry ? '#b8a363' : '#73913b';
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 80; i++) {
    const x = (i / 80) * size;
    col.fillStyle = i % 2 === 0 ? 'rgba(40, 56, 16, 0.2)' : 'rgba(205, 224, 132, 0.14)';
    col.fillRect(x, 0, 2, size);
    hCtx.fillStyle = i % 2 === 0 ? '#686868' : '#9c9c9c';
    hCtx.fillRect(x, 0, 2, size);
  }
  col.fillStyle = 'rgba(40, 52, 16, 0.5)';
  col.fillRect(0, 0, size, 10);
  col.fillRect(0, size - 10, size, 10);
  hCtx.fillStyle = '#dcdcdc';
  hCtx.fillRect(0, 0, size, 8);
  hCtx.fillRect(0, size - 8, size, 8);

  return new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 1),
    normalMap: heightToNormalTexture(hC, 2.0, 1),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: isDry ? 0.84 : 0.62,
    metalness: 0.0,
    envMapIntensity: 0.75,
  });
}

export function getRealisticPBRMaterial(
  matKey: string,
  transparent = false,
  opacity = 1
): THREE.MeshStandardMaterial | null {
  const cacheKey = `${matKey}_${transparent ? 't' : 'o'}_${opacity}`;
  const hit = pbrMaterialCache.get(cacheKey);
  if (hit) return hit;

  let mat: THREE.MeshStandardMaterial | null = null;
  switch (matKey) {
    case 'thatch':
      mat = buildThatchPBR('#d6b365', '#967231', '#ebd08a');
      break;
    case 'thatchWarm':
      mat = buildThatchPBR('#cba85d', '#8c6928', '#e3c37b');
      break;
    case 'thatchSoft':
      mat = buildThatchPBR('#ddbd73', '#9d7c39', '#f0d897');
      break;
    case 'thatchDark':
      mat = buildThatchPBR('#a8843f', '#6b4f1f', '#c7a45c');
      break;
    case 'wood':
      mat = buildWoodPBR('#8c5d38', '#543318', '#a8744a');
      break;
    case 'woodDark':
      mat = buildWoodPBR('#583720', '#2e1a0d', '#734a2c');
      break;
    case 'woodLight':
      mat = buildWoodPBR('#a9784c', '#6e4726', '#c49466');
      break;
    case 'woodWarm':
      mat = buildWoodPBR('#724426', '#3d210f', '#8f5936');
      break;
    case 'stone':
      mat = buildStonePBR('#8d9198', '#60646b', '#acb0b8', 0.14);
      break;
    case 'stoneDark':
      mat = buildStonePBR('#646870', '#3d4046', '#7e838c', 0.18);
      break;
    case 'stoneWarm':
      mat = buildStonePBR('#7f7c76', '#56534d', '#9c9890', 0.16);
      break;
    case 'stonePale':
      mat = buildStonePBR('#a2a6ac', '#777b82', '#bfc4cc', 0.08);
      break;
    case 'stoneMoss':
      mat = buildStonePBR('#7d857d', '#545d54', '#9aa39a', 0.34);
      break;
    case 'sack':
      mat = buildSackPBR();
      break;
    case 'riceRipe':
      mat = buildGrainPBR('#e3b83b', '#f5d469', '#b88c1e');
      break;
    case 'riceYoung':
      mat = buildGrainPBR('#84cc43', '#a3e366', '#5ea125');
      break;
    case 'riceLush':
      mat = buildGrainPBR('#4d942e', '#69b546', '#34691d');
      break;
    case 'bamboo':
      mat = buildBambooPBR(false);
      break;
    case 'bambooDry':
      mat = buildBambooPBR(true);
      break;
    case 'earth':
      mat = buildEarthPBR('#947750', '#694e2e', '#b3956b');
      break;
    case 'earthDark':
      mat = buildEarthPBR('#73593a', '#4a361f', '#8e714c');
      break;
    case 'iron':
      mat = buildMetalPBR('#3d424a', 0.72, 0.42);
      break;
    case 'steel':
      mat = buildMetalPBR('#cfd6de', 0.85, 0.24);
      break;
    case 'gold':
      mat = buildMetalPBR('#e6b83a', 0.88, 0.25);
      break;
    case 'ceramic':
      mat = buildCeramicPBR();
      break;
    default:
      return null;
  }

  if (transparent) {
    mat = mat.clone();
    mat.transparent = true;
    mat.opacity = opacity;
  }
  pbrMaterialCache.set(cacheKey, mat);
  return mat;
}

export function getRealisticLawnMaterial(): THREE.MeshStandardMaterial {
  if (cachedLawnMaterial) return cachedLawnMaterial;
  const size = 256;
  const { canvas: colC, ctx: col } = makeCanvas(size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size);

  col.fillStyle = '#5e873e';
  col.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#707070';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1400; i++) {
    const x = hash2(i, 1.5) * size;
    const y = hash2(i, 5.9) * size;
    const h = 4 + hash2(i, 8.2) * 8;
    const lean = (hash2(i, 3.3) - 0.5) * 4;
    col.strokeStyle = i % 3 === 0 ? '#74a34c' : i % 3 === 1 ? '#486b2d' : '#658f41';
    col.lineWidth = 1.3;
    col.beginPath();
    col.moveTo(x, y);
    col.lineTo(x + lean, y - h);
    col.stroke();

    hCtx.strokeStyle = i % 2 === 0 ? '#bcbcbc' : '#585858';
    hCtx.lineWidth = 1.4;
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + lean, y - h);
    hCtx.stroke();
  }

  cachedLawnMaterial = new THREE.MeshStandardMaterial({
    map: toColorTexture(colC, 12),
    normalMap: heightToNormalTexture(hC, 2.0, 12),
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
  return cachedLawnMaterial;
}

/**
 * Tạo bản đồ ánh sáng môi trường ngoài trời (IBL) bằng PMREMGenerator để bề mặt gỗ/đá/kim loại phản xạ tự nhiên.
 */
export function createOutdoorIBL(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();

  const skyGeo = new THREE.SphereGeometry(20, 16, 12);
  const pos = skyGeo.getAttribute('position');
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / 20;
    const c = new THREE.Color();
    if (y >= 0) {
      c.lerpColors(new THREE.Color(0xfff0d4), new THREE.Color(0x8ec5fc), Math.pow(y, 0.65));
    } else {
      c.lerpColors(new THREE.Color(0x7c8c54), new THREE.Color(0x3a3226), Math.min(1, -y * 1.4));
    }
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const skyMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  envScene.add(new THREE.Mesh(skyGeo, skyMat));

  const sunDiscGeo = new THREE.SphereGeometry(1.8, 12, 8);
  const sunDiscMat = new THREE.MeshBasicMaterial({ color: 0xfff5d6 });
  const sunDisc = new THREE.Mesh(sunDiscGeo, sunDiscMat);
  sunDisc.position.set(10, 12, 10);
  envScene.add(sunDisc);

  const rt = pmrem.fromScene(envScene, 0.04);
  skyGeo.dispose();
  skyMat.dispose();
  sunDiscGeo.dispose();
  sunDiscMat.dispose();
  pmrem.dispose();
  return rt;
}
