import * as THREE from 'three';

function createCanvas(size = 512) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return { canvas, ctx: canvas.getContext('2d') };
}

function toTexture(canvas, repeatX = 1, repeatY = 1, isColor = true) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  return tex;
}

// アスファルト（粒子・ムラ・バンプ用）
export function createAsphaltTextures(repeat = 40) {
  const size = 512;
  const { canvas: cMap, ctx: ctxMap } = createCanvas(size);
  const { canvas: cBump, ctx: ctxBump } = createCanvas(size);

  ctxMap.fillStyle = '#2d3136';
  ctxMap.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, size, size);

  for (let i = 0; i < 28000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(32 + Math.random() * 44);
    const s = Math.random() < 0.8 ? 1.5 : 2.5;
    ctxMap.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctxMap.fillRect(x, y, s, s);

    const bv = Math.floor(90 + Math.random() * 80);
    ctxBump.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxBump.fillRect(x, y, s, s);
  }

  // タイヤ痕・汚れムラ
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 16 + Math.random() * 48;
    const grad = ctxMap.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(18, 20, 22, 0.18)');
    grad.addColorStop(1, 'rgba(18, 20, 22, 0)');
    ctxMap.fillStyle = grad;
    ctxMap.beginPath();
    ctxMap.arc(x, y, r, 0, Math.PI * 2);
    ctxMap.fill();
  }

  return {
    map: toTexture(cMap, repeat, repeat, true),
    bumpMap: toTexture(cBump, repeat, repeat, false)
  };
}

// コンクリート（目地・雨垂れ）
export function createConcreteTextures(repeatX = 2, repeatY = 2) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#8d9297';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(125 + Math.random() * 35);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

  // パネル目地
  ctx.strokeStyle = 'rgba(40, 44, 48, 0.55)';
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

  // 型枠ボルト穴
  ctx.fillStyle = 'rgba(35, 38, 42, 0.5)';
  for (let y = 32; y < size; y += 128) {
    for (let x = 32; x < size; x += 128) {
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return {
    map: toTexture(canvas, repeatX, repeatY, true),
    bumpMap: toTexture(canvas, repeatX, repeatY, false)
  };
}

// 警戒トラ柄ストライプ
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

// コンテナ波板テクスチャ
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

  // 上下フレーム
  ctxMap.fillStyle = 'rgba(0,0,0,0.28)';
  ctxMap.fillRect(0, 0, size, 28);
  ctxMap.fillRect(0, size - 28, size, 28);

  return {
    map: toTexture(cMap, 1, 1, true),
    bumpMap: toTexture(cBump, 1, 1, false)
  };
}

// 塗装金属（クレーンボディ・鉄骨用）
export function createMetalTexture(color = '#d99b1e') {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);

  // ヘアラインと微細な傷
  for (let i = 0; i < 600; i++) {
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    ctx.fillRect(0, y, size, 1);
  }
  return toTexture(canvas, 1, 1, true);
}
