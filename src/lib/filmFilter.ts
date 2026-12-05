const MAX_EXPORT_DIMENSION = 1920;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Impossibile caricare immagine per il filtro pellicola'));
    img.src = src;
  });
}

function clampByte(value: number): number {
  return value < 0 ? 0 : value > 255 ? 255 : value;
}

/**
 * Applies a Kodak Gold 200 inspired warm color grade, subtle analog film grain,
 * and a soft optical vignette onto an HTML5 canvas, returning a JPEG DataURL.
 */
export async function applyKodakGoldFilter(imageSrc: string): Promise<string> {
  const img = await loadImage(imageSrc);

  const scale = Math.min(1, MAX_EXPORT_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight));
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

  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;

  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const maxDistSq = halfW * halfW + halfH * halfH;

  // Deterministic-feeling fast PRNG (xorshift32) for crisp, fast film grain
  let seed = (width * 73856093) ^ (height * 19349663) ^ 0x9e3779b9;

  for (let y = 0; y < height; y++) {
    const dy = y - halfH;
    const dySq = dy * dy;

    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 4;

      let r = data[idx];
      let g = data[idx + 1];
      let b = data[idx + 2];

      // 1. Filmic contrast S-curve + lifted warm matte shadows
      r = r / 255;
      g = g / 255;
      b = b / 255;

      // Soft S-curve around 0.5
      r = r + 0.045 * Math.sin(Math.PI * (2 * r - 1)) * -1;
      g = g + 0.04 * Math.sin(Math.PI * (2 * g - 1)) * -1;
      b = b + 0.035 * Math.sin(Math.PI * (2 * b - 1)) * -1;

      // Kodak Gold warm balance: golden highlights, lifted warm shadows, slight blue roll-off
      r = r * 1.06 + 0.025;
      g = g * 1.02 + 0.014;
      b = b * 0.91 + 0.018;

      // Subtle warm saturation boost
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = 1.08;
      r = lum + (r - lum) * sat;
      g = lum + (g - lum) * sat;
      b = lum + (b - lum) * sat;

      // 2. Radial optical vignette
      const dx = x - halfW;
      const distRatio = (dx * dx + dySq) / maxDistSq;
      const vignette = 1 - 0.26 * Math.pow(distRatio, 1.35);

      // 3. Fine analog film grain (stronger in midtones, lighter in clipped highlights)
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      const rand = ((seed >>> 0) / 4294967295) - 0.5;
      const grainStrength = 14 * (1 - Math.abs(lum - 0.5) * 0.65);
      const grain = rand * grainStrength;

      data[idx] = clampByte(r * 255 * vignette + grain);
      data[idx + 1] = clampByte(g * 255 * vignette + grain * 0.95);
      data[idx + 2] = clampByte(b * 255 * vignette + grain * 0.85);
    }
  }

  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/jpeg', 0.92);
}
