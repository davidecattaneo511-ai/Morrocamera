const MAX_EXPORT_DIMENSION = 1800;

export interface FilmFilterOptions {
  polaroidFrame?: boolean;
  caption?: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new Error('Impossibile caricare immagine per il filtro pellicola'));
    img.src = src;
  });
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

/**
 * Generates an optical halation / highlight glow layer by isolating bright areas,
 * tinting them warm golden-amber, and smoothly blurring via multi-step downscaling.
 */
function createHighlightBloomLayer(
  sourceCanvas: HTMLCanvasElement,
  width: number,
  height: number
): HTMLCanvasElement {
  const extractCanvas = document.createElement('canvas');
  extractCanvas.width = width;
  extractCanvas.height = height;
  const extractCtx = extractCanvas.getContext('2d');

  if (!extractCtx) return extractCanvas;
  extractCtx.drawImage(sourceCanvas, 0, 0, width, height);

  const imgData = extractCtx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    if (lum < 155) {
      d[i] = 0;
      d[i + 1] = 0;
      d[i + 2] = 0;
    } else {
      const factor = (lum - 155) / 100;
      // Warm amber/halation tint on bright specular highlights and lamps
      d[i] = clampByte(d[i] * factor * 1.15);
      d[i + 1] = clampByte(d[i + 1] * factor * 0.92);
      d[i + 2] = clampByte(d[i + 2] * factor * 0.62);
    }
  }
  extractCtx.putImageData(imgData, 0, 0);

  // Multi-step blur using progressive downscale/upscale (cross-browser reliable)
  const smallW = Math.max(24, Math.round(width / 14));
  const smallH = Math.max(24, Math.round(height / 14));
  const tinyCanvas = document.createElement('canvas');
  tinyCanvas.width = smallW;
  tinyCanvas.height = smallH;
  const tinyCtx = tinyCanvas.getContext('2d');
  if (tinyCtx) {
    tinyCtx.imageSmoothingEnabled = true;
    tinyCtx.imageSmoothingQuality = 'high';
    tinyCtx.drawImage(extractCanvas, 0, 0, smallW, smallH);
  }

  const midW = Math.max(48, Math.round(width / 5));
  const midH = Math.max(48, Math.round(height / 5));
  const midCanvas = document.createElement('canvas');
  midCanvas.width = midW;
  midCanvas.height = midH;
  const midCtx = midCanvas.getContext('2d');
  if (midCtx) {
    midCtx.imageSmoothingEnabled = true;
    midCtx.imageSmoothingQuality = 'high';
    midCtx.drawImage(tinyCanvas, 0, 0, midW, midH);
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (outCtx) {
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(midCanvas, 0, 0, width, height);
  }

  return outCanvas;
}

/**
 * Wraps a processed vintage image inside an authentic textured Polaroid paper border
 * with a thick bottom chin and optional retro frame stamp.
 */
function wrapInPolaroidFrame(
  photoCanvas: HTMLCanvasElement,
  caption?: string
): HTMLCanvasElement {
  const pw = photoCanvas.width;
  const ph = photoCanvas.height;

  const sidePad = Math.max(24, Math.round(pw * 0.068));
  const topPad = sidePad;
  const bottomChin = Math.max(76, Math.round(pw * 0.23));

  const outW = pw + sidePad * 2;
  const outH = ph + topPad + bottomChin;

  const frameCanvas = document.createElement('canvas');
  frameCanvas.width = outW;
  frameCanvas.height = outH;
  const ctx = frameCanvas.getContext('2d');
  if (!ctx) return photoCanvas;

  // Classic Polaroid warm off-white paper base
  ctx.fillStyle = '#f3efe6';
  ctx.fillRect(0, 0, outW, outH);

  // Subtle paper fiber grain on the Polaroid border
  const borderData = ctx.getImageData(0, 0, outW, outH);
  const bd = borderData.data;
  let paperSeed = (outW * 9187) ^ (outH * 3571);
  for (let i = 0; i < bd.length; i += 4) {
    paperSeed ^= paperSeed << 13;
    paperSeed ^= paperSeed >>> 17;
    paperSeed ^= paperSeed << 5;
    const n = (((paperSeed >>> 0) / 4294967295) - 0.5) * 8;
    bd[i] = clampByte(bd[i] + n);
    bd[i + 1] = clampByte(bd[i + 1] + n);
    bd[i + 2] = clampByte(bd[i + 2] + n * 0.9);
  }
  ctx.putImageData(borderData, 0, 0);

  // Subtle recessed inner window shadow around the image
  ctx.fillStyle = '#cfc8b8';
  ctx.fillRect(sidePad - 2, topPad - 2, pw + 4, ph + 4);

  // Draw the vintage photo inside the Polaroid window
  ctx.drawImage(photoCanvas, sidePad, topPad, pw, ph);

  // Crisp inner edge vignette / shadow on top of photo edge
  ctx.strokeStyle = 'rgba(20, 16, 12, 0.22)';
  ctx.lineWidth = Math.max(2, Math.round(pw * 0.004));
  ctx.strokeRect(sidePad, topPad, pw, ph);

  // Stamped retro caption on the bottom Polaroid chin
  const labelText = caption || 'PELLICOLA SEGRETA';
  const fontSize = Math.max(15, Math.round(pw * 0.036));
  ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
  ctx.fillStyle = 'rgba(42, 37, 32, 0.72)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(labelText, outW / 2, topPad + ph + bottomChin * 0.52);

  return frameCanvas;
}

/**
 * Automatically applies an authentic disposable-camera / vintage film look:
 * - Warm Kodak Gold / Polaroid color grade with dusty lifted shadows
 * - Optical highlight bloom / halation ("bagliore automatico")
 * - Subtle vintage warm corner light-leak ("luci vintage")
 * - Coarse 2x2 clustered analog film grain ("grossa grana")
 * - Strong plastic-lens vignette & optional Polaroid paper border
 */
export async function applyKodakGoldFilter(
  imageSrc: string,
  options: FilmFilterOptions = {}
): Promise<string> {
  const img = await loadImage(imageSrc);

  const scale = Math.min(
    1,
    MAX_EXPORT_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight)
  );
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contesto Canvas 2D non disponibile');
  }

  ctx.drawImage(img, 0, 0, width, height);

  // 1. Optical auto-glow / halation ("bagliore automatico")
  const bloomLayer = createHighlightBloomLayer(canvas, width, height);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = 0.36;
  ctx.drawImage(bloomLayer, 0, 0, width, height);
  ctx.restore();

  // 2. Vintage ambient flash / warm light leak ("luci vintage")
  ctx.save();
  const centerGlow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    width * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.75
  );
  centerGlow.addColorStop(0, 'rgba(255, 224, 178, 0.10)');
  centerGlow.addColorStop(0.6, 'rgba(255, 175, 100, 0.03)');
  centerGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalCompositeOperation = 'screen';
  ctx.fillStyle = centerGlow;
  ctx.fillRect(0, 0, width, height);

  // Gentle warm orange edge leak on top-right / left edge
  const leakGrad = ctx.createRadialGradient(
    width * 0.96,
    height * 0.12,
    0,
    width * 0.96,
    height * 0.12,
    width * 0.52
  );
  leakGrad.addColorStop(0, 'rgba(255, 118, 28, 0.18)');
  leakGrad.addColorStop(0.5, 'rgba(255, 145, 55, 0.06)');
  leakGrad.addColorStop(1, 'rgba(255, 120, 0, 0)');
  ctx.fillStyle = leakGrad;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // 3. Disposable-camera color grading, vignette & coarse ("grossa") grain
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const maxDistSq = halfW * halfW + halfH * halfH;

  // Precompute coarse 2x2 macro grain grid so grain reads clearly like 400/800 ISO film
  const coarseW = Math.ceil(width / 2);
  const coarseH = Math.ceil(height / 2);
  const coarseNoise = new Float32Array(coarseW * coarseH);
  let seed = (width * 73856093) ^ (height * 19349663) ^ 0x9e3779b9;
  for (let i = 0; i < coarseNoise.length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    coarseNoise[i] = ((seed >>> 0) / 4294967295) - 0.5;
  }

  for (let y = 0; y < height; y++) {
    const dy = y - halfH;
    const dySq = dy * dy;
    const cy = y >> 1;

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;

      let r = data[idx] / 255;
      let g = data[idx + 1] / 255;
      let b = data[idx + 2] / 255;

      // Vintage S-curve with gentle highlight compression
      r = r + 0.055 * Math.sin(Math.PI * (2 * r - 1)) * -1;
      g = g + 0.048 * Math.sin(Math.PI * (2 * g - 1)) * -1;
      b = b + 0.038 * Math.sin(Math.PI * (2 * b - 1)) * -1;

      // Lifted dusty analog shadows + warm golden highlights + muted blues
      r = r * 1.07 + 0.048;
      g = g * 1.02 + 0.042;
      b = b * 0.87 + 0.032;

      // Slight muted vintage saturation
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = 0.95;
      r = lum + (r - lum) * sat;
      g = lum + (g - lum) * sat;
      b = lum + (b - lum) * sat;

      // Stronger disposable plastic-lens radial vignette
      const dx = x - halfW;
      const distRatio = (dx * dx + dySq) / maxDistSq;
      const vignette = 1 - 0.38 * Math.pow(distRatio, 1.25);

      // Coarse + fine combined analog film grain
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const fineRand = ((seed >>> 0) / 4294967295) - 0.5;
      const coarseRand = coarseNoise[cy * coarseW + (x >> 1)];
      const combinedNoise = coarseRand * 0.68 + fineRand * 0.32;

      const grainAmplitude = 36 * (1.15 - lum * 0.45);
      const grain = combinedNoise * grainAmplitude;

      data[idx] = clampByte(r * 255 * vignette + grain);
      data[idx + 1] = clampByte(g * 255 * vignette + grain * 0.96);
      data[idx + 2] = clampByte(b * 255 * vignette + grain * 0.86);
    }
  }

  ctx.putImageData(imageData, 0, 0);

  const finalCanvas = options.polaroidFrame
    ? wrapInPolaroidFrame(canvas, options.caption)
    : canvas;

  return finalCanvas.toDataURL('image/jpeg', 0.93);
}
