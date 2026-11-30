import * as THREE from 'three';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const texLoader = new THREE.TextureLoader();
const gltfLoader = new GLTFLoader();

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

// 外部CC0モデル（.glb）を非同期で読み込み、指定の高さ(m)と接地位置(Y=0)へ自動補正
export function loadOptionalGLB(url, targetHeight, onLoaded) {
  gltfLoader.load(
    url,
    (gltf) => {
      const root = gltf.scene;
      root.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });

      const box = new THREE.Box3().setFromObject(root);
      const size = new THREE.Vector3();
      box.getSize(size);
      if (size.y > 0.001) {
        const scale = targetHeight / size.y;
        root.scale.setScalar(scale);
      }

      root.updateMatrixWorld(true);
      const scaledBox = new THREE.Box3().setFromObject(root);
      const center = new THREE.Vector3();
      scaledBox.getCenter(center);
      root.position.set(-center.x, -scaledBox.min.y, -center.z);

      const wrapper = new THREE.Group();
      wrapper.add(root);
      onLoaded(wrapper);
    },
    undefined,
    () => {
      // .glb未配置時はエラーを出さず改良済み標準モデルを維持
    }
  );
}

// assets/ 内の実写PBR画像（Poly Haven / ambientCG）を非同期で自動適用
function applyOptionalPBR(material, diffUrl, norUrl, repeatX, repeatY, normalStrength = 0.85) {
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
    () => {}
  );

  if (norUrl) {
    texLoader.load(
      norUrl,
      (tex) => {
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(repeatX, repeatY);
        material.normalMap = tex;
        material.normalScale = new THREE.Vector2(normalStrength, normalStrength);
        material.bumpMap = null;
        material.needsUpdate = true;
      },
      undefined,
      () => {}
    );
  }
}

// 快晴の昼間スカイドーム（assets/sky.hdr があれば自動で実写HDRIに切替）
export function setupClearDaySky(scene, renderer) {
  const { canvas, ctx } = createCanvas(1024, 512);
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#1f5ea8');
  grad.addColorStop(0.34, '#4c94d4');
  grad.addColorStop(0.51, '#a9d0ee');
  grad.addColorStop(0.57, '#cfe3f2');
  grad.addColorStop(1.0, '#7c92a6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 512);

  for (let i = 0; i < 38; i++) {
    const cx = Math.random() * 1024;
    const cy = 95 + Math.random() * 130;
    const rx = 38 + Math.random() * 72;
    const ry = 12 + Math.random() * 20;
    const cGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    cGrad.addColorStop(0, 'rgba(255, 255, 255, 0.68)');
    cGrad.addColorStop(0.55, 'rgba(245, 250, 255, 0.30)');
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

// 樹皮テクスチャ（御堂筋イチョウ並木の幹・枝用）
export function createBarkTexture() {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = '#4e4137';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const h = 18 + Math.random() * 54;
    const w = 1.5 + Math.random() * 3.5;
    ctx.fillStyle = Math.random() > 0.45 ? 'rgba(34, 26, 20, 0.45)' : 'rgba(112, 98, 84, 0.32)';
    ctx.fillRect(x, y, w, h);
  }
  return toTexture(canvas, 1, 2, true);
}

// 透過切り抜きイチョウ葉クラスター（扇型の葉と小枝を重ねて空が透ける樹冠を表現）
export function createGinkgoLeafTexture() {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);
  ctx.clearRect(0, 0, size, size);

  // 中心から広がる細い小枝
  ctx.strokeStyle = '#534334';
  ctx.lineCap = 'round';
  const branches = [
    [256, 420, 256, 130, 7],
    [256, 340, 145, 205, 5],
    [256, 330, 365, 195, 5],
    [256, 250, 165, 125, 4],
    [256, 240, 348, 120, 4]
  ];
  branches.forEach(([x1, y1, x2, y2, lw]) => {
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  });

  // 扇型のイチョウ葉を重なりと明暗差をつけて描画
  const palette = [
    '#b88912', '#cc9c18', '#deb01e', '#ecc42c', '#f5d442', '#a8941e', '#cfa825'
  ];
  for (let i = 0; i < 210; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = Math.pow(Math.random(), 0.65) * 198;
    const cx = 256 + Math.cos(angle) * dist;
    const cy = 256 + Math.sin(angle) * dist * 0.94;
    const r = 16 + Math.random() * 19;
    const rot = Math.random() * Math.PI * 2;
    const col = palette[Math.floor(Math.random() * palette.length)];

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    // 葉柄（細い茎）
    ctx.strokeStyle = '#736020';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, r * 0.45);
    ctx.stroke();

    // イチョウ特有の扇形（2裂の切り込み）
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, r, -Math.PI * 0.85, -Math.PI * 0.53);
    ctx.lineTo(0, -r * 0.62);
    ctx.arc(0, 0, r, -Math.PI * 0.47, -Math.PI * 0.15);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(92, 66, 12, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// アスファルトマテリアル（Poly Haven assets/asphalt_diff.jpg + asphalt_nor.jpg）
export function createAsphaltMaterial(repeatX = 36, repeatY = 36) {
  const size = 512;
  const { canvas: cMap, ctx: ctxMap } = createCanvas(size);
  const { canvas: cBump, ctx: ctxBump } = createCanvas(size);

  ctxMap.fillStyle = '#32373e';
  ctxMap.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, size, size);

  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(38 + Math.random() * 40);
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
    roughness: 0.86,
    metalness: 0.04
  });

  applyOptionalPBR(mat, 'assets/asphalt_diff.jpg', 'assets/asphalt_nor.jpg', repeatX, repeatY, 0.9);
  return mat;
}

// コンクリートマテリアル（Poly Haven assets/concrete_diff.jpg + concrete_nor.jpg）
export function createConcreteMaterial(repeatX = 2, repeatY = 2) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#8e949b';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(124 + Math.random() * 36);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.strokeStyle = 'rgba(42, 46, 52, 0.45)';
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
    roughness: 0.86,
    metalness: 0.05
  });

  applyOptionalPBR(mat, 'assets/concrete_diff.jpg', 'assets/concrete_nor.jpg', repeatX, repeatY, 0.85);
  return mat;
}

// 実写ビル外壁マテリアル（ambientCG assets/facade1..3_diff.jpg + facade1..3_nor.jpg 対応）
export function createFacadeMaterial(
  slot = 1,
  repeatX = 2,
  repeatY = 3,
  wallHex = '#8d96a0',
  glassHex = '#3a5a78',
  cols = 5,
  rows = 6,
  style = 'office'
) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(20, 24, 30, 0.25)';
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
  const padX = style === 'glass' ? cellW * 0.04 : cellW * 0.14;
  const padY = style === 'glass' ? cellH * 0.08 : cellH * 0.20;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX;
      const y = r * cellH + padY;
      const w = cellW - padX * 2;
      const h = cellH - padY * 2;

      const grad = ctx.createLinearGradient(x, y, x, y + h);
      const bright = Math.random() > 0.58;
      grad.addColorStop(0, bright ? '#78a3c7' : glassHex);
      grad.addColorStop(0.5, bright ? '#4a7396' : '#283e54');
      grad.addColorStop(1, '#1b2b3b');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
    }
  }

  const mat = new THREE.MeshStandardMaterial({
    map: toTexture(canvas, repeatX, repeatY, true),
    roughness: style === 'glass' ? 0.28 : 0.58,
    metalness: style === 'glass' ? 0.45 : 0.18
  });

  applyOptionalPBR(
    mat,
    `assets/facade${slot}_diff.jpg`,
    `assets/facade${slot}_nor.jpg`,
    repeatX,
    repeatY,
    0.95
  );
  return mat;
}

// 御堂筋 幹線道路テクスチャ
export function createRoadTexture(repeatY = 24) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#2d3239';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(34 + Math.random() * 30);
    ctx.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#dfe4ea';
  ctx.fillRect(14, 0, 10, size);
  ctx.fillRect(size - 24, 0, 10, size);

  ctx.fillStyle = '#d5dce4';
  for (let y = 24; y < size; y += 128) {
    ctx.fillRect(size * 0.25 - 4, y, 8, 66);
    ctx.fillRect(size * 0.5 - 4, y, 8, 66);
    ctx.fillRect(size * 0.75 - 4, y, 8, 66);
  }

  return toTexture(canvas, 1, repeatY, true);
}

// 路面の白矢印ペイント（直進・右折）
export function createRoadArrowTexture(type = 'straight') {
  const { canvas, ctx } = createCanvas(256, 512);
  ctx.clearRect(0, 0, 256, 512);
  ctx.fillStyle = 'rgba(232, 238, 245, 0.82)';

  // 幹
  ctx.fillRect(110, 140, 36, 310);
  // 先端三角
  ctx.beginPath();
  ctx.moveTo(128, 48);
  ctx.lineTo(66, 160);
  ctx.lineTo(190, 160);
  ctx.closePath();
  ctx.fill();

  if (type === 'right') {
    ctx.fillRect(128, 230, 68, 32);
    ctx.beginPath();
    ctx.moveTo(234, 246);
    ctx.lineTo(182, 198);
    ctx.lineTo(182, 294);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// 横断歩道テクスチャ
export function createCrosswalkTexture() {
  const { canvas, ctx } = createCanvas(512, 128);
  ctx.clearRect(0, 0, 512, 128);
  ctx.fillStyle = 'rgba(235, 240, 246, 0.90)';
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
  ctx.fillStyle = '#9ea4ac';
  ctx.fillRect(0, 0, size, size);

  const step = 32;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const shade = 148 + Math.floor((Math.random() - 0.5) * 18);
      ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
    }
  }
  ctx.fillStyle = '#c89b24';
  ctx.fillRect(28, 0, 14, size);

  return toTexture(canvas, repeatX, repeatY, true);
}

// 1階商業テナント・ガラス店舗フロント
export function createShopfrontTexture(accentHex = '#2b4c7e') {
  const { canvas, ctx } = createCanvas(512, 256);
  ctx.fillStyle = '#bcc4ce';
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, 512, 54);
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillRect(20, 44, 472, 4);

  for (let i = 0; i < 3; i++) {
    const x = 18 + i * 164;
    const grad = ctx.createLinearGradient(x, 68, x, 240);
    grad.addColorStop(0, '#9fc6e0');
    grad.addColorStop(0.45, '#6492b3');
    grad.addColorStop(1, '#395266');
    ctx.fillStyle = grad;
    ctx.fillRect(x, 68, 146, 174);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.20)';
    ctx.beginPath();
    ctx.moveTo(x + 12, 68);
    ctx.lineTo(x + 48, 68);
    ctx.lineTo(x + 10, 242);
    ctx.lineTo(x, 242);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#262d35';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 68, 146, 174);
  }

  return toTexture(canvas, 1, 1, true);
}

// 工事現場の白い仮囲い鋼板フェンス
export function createFenceTexture(repeatX = 10) {
  const { canvas, ctx } = createCanvas(256, 256);
  ctx.fillStyle = '#dce2e8';
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = '#9aa5b1';
  ctx.lineWidth = 3;
  for (let x = 0; x <= 256; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  ctx.fillStyle = '#1d7a46';
  ctx.fillRect(0, 178, 256, 18);
  ctx.fillStyle = '#adb7c2';
  ctx.fillRect(0, 236, 256, 20);

  return toTexture(canvas, repeatX, 1, true);
}

// 現場ゲート用・日本の工事案内看板
export function createWorkNoticeTexture() {
  const { canvas, ctx } = createCanvas(256, 384);
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, 256, 384);

  ctx.strokeStyle = '#ea580c';
  ctx.lineWidth = 14;
  ctx.strokeRect(8, 8, 240, 368);

  ctx.fillStyle = '#ea580c';
  ctx.fillRect(14, 14, 228, 76);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 42px Meiryo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('工事中', 128, 54);

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 28px Meiryo, sans-serif';
  ctx.fillText('クレーン作業', 128, 152);
  ctx.fillText('車両出入口', 128, 206);

  ctx.fillStyle = '#0f766e';
  ctx.fillRect(28, 256, 200, 46);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Meiryo, sans-serif';
  ctx.fillText('安全第一', 128, 280);

  ctx.fillStyle = '#475569';
  ctx.font = 'bold 18px Meiryo, sans-serif';
  ctx.fillText('ご協力お願いします', 128, 338);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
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
  ctx.fillStyle = '#20566e';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 450; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 16 + Math.random() * 40;
    ctx.fillStyle = Math.random() > 0.5
      ? 'rgba(150, 205, 225, 0.22)'
      : 'rgba(14, 42, 56, 0.24)';
    ctx.fillRect(x, y, w, 2);
  }
  return toTexture(canvas, repeatX, repeatY, true);
}

// 道頓堀商業看板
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
