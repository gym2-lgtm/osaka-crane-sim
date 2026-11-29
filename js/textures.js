import * as THREE from 'three';

function createCanvas(size = 512, height = size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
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

export function createAsphaltTextures(repeat = 40) {
  const size = 512;
  const { canvas: cMap, ctx: ctxMap } = createCanvas(size);
  const { canvas: cBump, ctx: ctxBump } = createCanvas(size);

  ctxMap.fillStyle = '#2d3136';
  ctxMap.fillRect(0, 0, size, size);
  ctxBump.fillStyle = '#808080';
  ctxBump.fillRect(0, 0, size, size);

  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(32 + Math.random() * 42);
    const s = Math.random() < 0.8 ? 1.5 : 2.5;
    ctxMap.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
    ctxMap.fillRect(x, y, s, s);

    const bv = Math.floor(92 + Math.random() * 76);
    ctxBump.fillStyle = `rgb(${bv},${bv},${bv})`;
    ctxBump.fillRect(x, y, s, s);
  }

  for (let i = 0; i < 36; i++) {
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

export function createRoadTextures(repeatY = 18) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#262a2f';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(28 + Math.random() * 34);
    ctx.fillStyle = `rgb(${v},${v + 1},${v + 3})`;
    ctx.fillRect(x, y, 2, 2);
  }

  ctx.fillStyle = '#d8dee4';
  ctx.fillRect(18, 0, 10, size);
  ctx.fillRect(size - 28, 0, 10, size);

  ctx.fillStyle = '#cbd5e1';
  for (let y = 24; y < size; y += 128) {
    ctx.fillRect(size * 0.25 - 4, y, 8, 64);
    ctx.fillRect(size * 0.75 - 4, y, 8, 64);
  }

  ctx.fillStyle = '#d98a16';
  ctx.fillRect(size * 0.5 - 10, 0, 7, size);
  ctx.fillRect(size * 0.5 + 3, 0, 7, size);

  return toTexture(canvas, 1, repeatY, true);
}

export function createConcreteTextures(repeatX = 2, repeatY = 2) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#8d9297';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 10000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = Math.floor(125 + Math.random() * 35);
    ctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    ctx.fillRect(x, y, 2, 2);
  }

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

export function createBuildingFacadeTextures(
  wallHex = '#374250',
  glassHex = '#6c91b0',
  cols = 6,
  rows = 12
) {
  const size = 512;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = wallHex;
  ctx.fillRect(0, 0, size, size);

  const cellW = size / cols;
  const cellH = size / rows;
  const padX = cellW * 0.14;
  const padY = cellH * 0.2;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX;
      const y = r * cellH + padY;
      const w = cellW - padX * 2;
      const h = cellH - padY * 2;

      const grad = ctx.createLinearGradient(x, y, x, y + h);
      const bright = Math.random() > 0.72;
      grad.addColorStop(0, bright ? '#a8c7e0' : glassHex);
      grad.addColorStop(1, bright ? '#6285a3' : '#253545');
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x, y, w, h);
    }
  }

  return toTexture(canvas, 1, 1, true);
}

export function createWaterTexture(repeatX = 6, repeatY = 18) {
  const size = 256;
  const { canvas, ctx } = createCanvas(size);

  ctx.fillStyle = '#1b475c';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 420; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const w = 18 + Math.random() * 44;
    ctx.fillStyle = Math.random() > 0.5
      ? 'rgba(130, 195, 220, 0.14)'
      : 'rgba(10, 28, 38, 0.22)';
    ctx.fillRect(x, y, w, 2);
  }

  return toTexture(canvas, repeatX, repeatY, true);
}

export function createSignboardTexture(bgHex = '#b91c1c', accentHex = '#f59e0b', text = '道頓堀') {
  const { canvas, ctx } = createCanvas(512, 256);

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 14;
  ctx.strokeRect(12, 12, 488, 232);

  ctx.fillStyle = accentHex;
  ctx.fillRect(12, 196, 488, 48);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 84px Meiryo, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, 108);

  return toTexture(canvas, 1, 1, true);
}

export function createParkingMarkingTexture() {
  const { canvas, ctx } = createCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);

  // 白い枠線
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 22;
  ctx.strokeRect(20, 20, 472, 472);

  // 内側の薄い斜線ハッチング
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 10;
  for (let i = -512; i < 1024; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 32);
    ctx.lineTo(i - 448, 480);
    ctx.stroke();
  }

  // 中央に「停車枠」文字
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

  ctxMap.fillStyle = 'rgba(0,0,0,0.28)';
  ctxMap.fillRect(0, 0, size, 28);
  ctxMap.fillRect(0, size - 28, size, 28);

  return {
    map: toTexture(cMap, 1, 1, true),
    bumpMap: toTexture(cBump, 1, 1, false)
  };
}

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
