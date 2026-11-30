import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

const texLoader = new THREE.TextureLoader();

function createCanvas(w = 512, h = w) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

function toTexture(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Poly HavenのCC0実写画像をassets/から非同期で上書き適用（無ければ自作のままエラーなく動作）
function applyOptionalPBR(material, diffUrl, norUrl, repeatX, repeatY) {
  texLoader.load(
    diffUrl,
    (tex) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeatX, repeatY);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      material.map = tex;
      material.needsUpdate = true;
    },
    undefined,
    () => { /* assets未配置時はフォールバック維持 */ }
  );

  if (norUrl) {
    texLoader.load(
      norUrl,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        material.normalMap = tex;
        material.normalScale = new THREE.Vector2(0.85, 0.85);
        material.bumpMap = null;
        material.needsUpdate = true;
      },
      undefined,
      () => {}
    );
  }
}

// 快晴の昼間スカイドーム（Poly Havenの assets/sky.hdr があれば自動で実写HDRIに切替）
export function setupClearDaySky(scene, renderer) {
  // フォールバック用・高精細快晴グラデーション＋雲スカイドーム
  const { canvas, ctx } = createCanvas(1024, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#2a6cb8');
  grad.addColorStop(0.32, '#5ba3e0');
  grad.addColorStop(0.50, '#b9dcf5');
  grad.addColorStop(0.56, '#dcebf5');
  grad.addColorStop(1.0, '#8ba0b3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  // 柔らかい昼間の積雲
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 1024;
    const cy = 95 + Math.random() * 135;
    const rx = 38 + Math.random() * 75;
    const ry = 12 + Math.random() * 22;
    const cGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.72)');
    cGrad.addColorStop(0.55, 'rgba(245, 250, 255, 0.35)');
    cGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = cGrad;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const skyTex = new THREE.CanvasTexture(canvas);
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(skyTex).texture;

  // Poly HavenのCC0 HDRI（assets/sky.hdr）が存在すれば自動で実写環境光へ差し替え
  const rgbe = new RGBELoader();
  rgbe.load(
    'assets/sky.hdr',
    (hdrTex) => {
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      scene.background = hdrTex;
      scene.environment = pmrem.fromEquirectangular(hdrTex).texture;
      pmrem.dispose();
    },
    undefined,
    () => {
      pmrem.dispose();
    }
  );
}

// アスファルトマテリアル（Poly Haven assets/asphalt_diff.jpg + asphalt_nor.jpg 対応）
export function createAsphaltMaterial(repeatX = 36, repeatY = 36) {
  const size = 512;
  const { canvas: cMap, ctx: ctxMap } = createCanvas(size);
  const { canvas: cBump, ctx: ctxBump } = createCanvas(size);

  ctxMap.fillStyle = '#383d44';
  ctxMap.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, size, size);

  for (let i = 0; i < 26000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(42 + Math.random() * 44);
    const s = Math.random() < 0.8 ? 1.5 : 2.5;
    ctxMap.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctxMap.fillRect(x, y, s, s);

    const bv = Math.floor(96 + Math.random() * 68);
    ctxBump.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxBump.fillRect(x, y, s, s);
  }

  const mat = new THREE.MeshStandardMaterial({
    map: toTexture(cMap, repeatX, repeatY, true),
    bumpMap: toTexture(cBump, repeatX, repeatY, false),
    bumpScale: 0.04,
    roughness: 0.84,
    metalness: 0.04
  });

  applyOptionalPBR(mat, 'assets/asphalt_diff.jpg', 'assets/asphalt_nor.jpg', repeatX, repeatY);
  return mat;
}

// コンクリートマテリアル（Poly Haven assets/concrete_diff.jpg + concrete_nor.jpg 対応）
export function createConcreteMaterial(repeatX = 2, repeatY = 2) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#a3a8ae';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(142 + Math.random() * 38);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(55, 60, 66, 0.45)';
  ctx.lineWidth = 3;
  for (let i = 0; i <= 4; i++) {
    const pos = i * (size / 4);
    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();
  }

  const mat = new THREE.MeshStandardMaterial({
    map: toTexture(canvas, repeatX, repeatY, true),
    bumpMap: toTexture(canvas, repeatX, repeatY, false),
    bumpScale: 0.035,
    roughness: 0.85,
    metalness: 0.05
  });

  applyOptionalPBR(mat, 'assets/concrete_diff.jpg', 'assets/concrete_nor.jpg', repeatX, repeatY);
  return mat;
}

// 御堂筋 幹線道路テクスチャ（白線・車線破線・側道線）
export function createRoadTexture(repeatY = 24) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#33383f';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(40 + Math.random() * 32);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  // 外側白線
  ctx.fillStyle = '#e5e9ef';
  ctx.fillRect(14, 0, 10, size);
  ctx.fillRect(size - 24, 0, 10, size);

  // 4車線分の破線
  ctx.fillStyle = '#dce2ea';
  for (let y = 24; y < size; y += 128) {
    ctx.fillRect(size * 0.25 - 4, y, 8, 66);
    ctx.fillRect(size * 0.5 - 4, y, 8, 66);
    ctx.fillRect(size * 0.75 - 4, y, 8, 66);
  }

  return toTexture(canvas, 1, repeatY, true);
}

// 横断歩道テクスチャ
export function createCrosswalkTexture() {
  const { canvas, ctx } = createCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(240, 244, 248, 0.92)';
  for (let x = 12; x < 500; x += 44) {
    ctx.fillRect(x, 12, 22, 104);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 歩道インターロッキングブロック
export function createSidewalkTexture(repeatX = 3, repeatY = 40) {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#b4b9bf';
  ctx.fillRect(0, 0, size, size);

  const step = 32;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const shade = 168 + Math.floor((Math.random() - 0.5) * 18);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }
  // 視覚障害者誘導用点字ブロック帯（歩道端）
  ctx.fillStyle = '#d4a62a';
  ctx.fillRect(28, 0, 14, size);

  return toTexture(canvas, repeatX, repeatY, true);
}

// 明るい昼間仕様の大阪ビル外壁（複数スタイル：石材・タイル・ガラスカーテン）
export function createBuildingFacadeTexture(
  wallHex = '#cfd6de',
  glassHex = '#6c99bd',
  cols = 6,
  rows = 12,
  style = 'office'
) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, size, size);

  // 外壁の目地ライン
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
  ctx.lineWidth = 2;
  for (let r = 0; r <= rows; r++) {
    const y = (r / rows) * size;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  const cellW = size / cols;
  const cellH = size / rows;
  const padX = style === 'glass' ? cellW * 0.05 : cellW * 0.15;
  const padY = style === 'glass' ? cellH * 0.10 : cellH * 0.22;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX;
      const y = r * cellH + padY;
      const w = cellW - padX * 2;
      const h = cellH - padY * 2;

      const grad = ctx.createLinearGradient(x, y, x, y + h);
      const skyReflect = Math.random() > 0.45;
      grad.addColorStop(0, skyReflect ? '#a9d0ec' : glassHex);
      grad.addColorStop(0.55, skyReflect ? '#6f9ec2' : '#4a6e8c');
      grad.addColorStop(1, '#31495e');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // アルミサッシ枠
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
    }
  }

  return toTexture(canvas, 1, 1, true);
}

// 1階商業テナント・ガラス店舗フロント
export function createShopfrontTexture(accentHex = '#2b4c7e') {
  const { canvas, ctx } = createCanvas(512, 256);
  ctx.fillStyle = '#dde2e8';
  ctx.fillRect(0, 0, 512, 256);

  // 上部軒先看板帯
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(20, 44, 472, 4);

  // 明るいガラスショーウィンドウ（3スパン）
  for (let i = 0; i < 3; i++) {
    const x = 18 + i * 164;
    const grad = ctx.createLinearGradient(x, 68, x, 240);
    grad.addColorStop(0, '#c8e4f5');
    grad.addColorStop(0.45, '#89b4d1');
    grad.addColorStop(1, '#58758a');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 68, 146, 174);

    // ガラス反射斜線
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.moveTo(x + 12, 68);
    ctx.lineTo(x + 48, 68);
    ctx.lineTo(x + 10, 242);
    ctx.lineTo(x, 242);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#333b44';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 68, 146, 174);
  }

  return toTexture(canvas, 1, 1, true);
}

// 工事現場の白い仮囲い鋼板フェンス
export function createFenceTexture(repeatX = 10) {
  const { canvas, ctx } = createCanvas(256, 256);
  ctx.fillStyle = '#eef2f6';
  ctx.fillRect(0, 0, 256, 256);

  // 縦パネルの継ぎ目
  ctx.strokeStyle = '#b6c0ca';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  // 安全帯ライン（緑＋白）
  ctx.fillStyle = '#1d7a46';
  ctx.fillRect(0, 178, 256, 18);
  ctx.fillStyle = '#c5cdd6';
  ctx.fillRect(0, 236, 256, 20);

  return toTexture(canvas, repeatX, 1, true);
}

// 日本の青看板（方面案内標識）
export function createRoadSignTexture(topText = '梅田  本町', bottomText = '↑  難波・道頓堀') {
  const { canvas, ctx } = createCanvas(512, 256);
  ctx.fillStyle = '#0d5ea6';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 54px Meiryo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(topText, 256, 86);

  ctx.font = 'bold 46px Meiryo, sans-serif';
  ctx.fillText(bottomText, 256, 174);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 道頓堀川の水面
export function createWaterTexture(repeatX = 12, repeatY = 3) {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#256078';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 450; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 16 + Math.random() * 40;
    ctx.fillStyle = Math.random() > 0.5
      ? 'rgba(170, 220, 240, 0.22)'
      : 'rgba(16, 48, 62, 0.22)';
    ctx.fillRect(x, y, w, 2);
  }
  return toTexture(canvas, repeatX, repeatY, true);
}

// 道頓堀商業看板（横型・縦型両対応・完全オリジナル意匠）
export function createSignboardTexture(bgHex = '#c81e1e', accentHex = '#f59e0b', text = '道頓堀', vertical = false) {
  const w = vertical ? 256 : 512;
  const h = vertical ? 512 : 256;
  const { canvas, ctx } = createCanvas(w, h);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (vertical) {
    ctx.font = 'bold 76px Meiryo, sans-serif';
    const chars = Array.from(text);
    const step = (h - 80) / Math.max(1, chars.length);
    chars.forEach((ch, idx) => {
      ctx.fillText(ch, w * 0.5, 58 + idx * step + step * 0.42);
    });
  } else {
    ctx.fillStyle = accentHex;
    ctx.fillRect(10, h - 54, w - 20, 44);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 82px Meiryo, sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.42);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 停車枠マーキング
export function createParkingMarkingTexture() {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 22;
  ctx.strokeRect(20, 20, 472, 472);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 10;
  for (let i = -512; i < 1024; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 32);
    ctx.lineTo(i - 448, 480);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(15, 23, 32, 0.72)';
  ctx.fillRect(88, 196, 336, 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 76px Meiryo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('停車枠', 256, 258);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 警戒トラ柄
export function createHazardTexture(repeatX = 4, repeatY = 1) {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#e0a419';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#181a1d';
  const stripeW = 32;
  for (let i = -size; i < size * 2; i += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + stripeW, 0);
    ctx.lineTo(i + stripeW - size, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }
  return toTexture(canvas, repeatX, repeatY, true);
}

// 塗装金属
export function createMetalTexture(color = '#d99b1e') {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i++) {
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, size, 1);
  }
  return toTexture(canvas, 1, 1, true);
}

// コンテナ波板
export function createContainerTextures(baseColor = '#8c2d23') {
  const size = 512;
  const { canvas: cMap, ctx: ctxMap } = createCanvas(size);
  const { canvas: cBump, ctx: ctxBump } = createCanvas(size);

  ctxMap.fillStyle = baseColor;
  ctxMap.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, size, size);

  const ribs = 16;
  const ribW = size / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * ribW;
    const grad = ctxMap.createLinearGradient(x, 0, x + ribW, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0.35)');
    grad.addColorStop(0.25, 'rgba(255,255,255,0.12)');
    grad.addColorStop(0.75, 'rgba(0,0,0,0.05)');
    grad.addColorStop(1, 'rgba(0,0,0,0.35)');
    ctxMap.fillStyle = grad;
    ctxMap.fillRect(x, 0, ribW, size);

    const bGrad = ctxBump.createLinearGradient(x, 0, x + ribW, 0);
    bGrad.addColorStop(0, '#303030');
    bGrad.addColorStop(0.5, '#e0e0e0');
    bGrad.addColorStop(1, '#303030');
    ctxBump.fillStyle = bGrad;
    ctxBump.fillRect(x, 0, ribW, size);
  }

  return {
    map: toTexture(cMap, 1, 1, true),
    bumpMap: toTexture(cBump, 1, 1, false)
  };
}
