import { ApiError, ValidationError, fal } from '@fal-ai/client';
import { getPhoto, updatePhoto } from './db';
import { getRandomPrompt } from './prompts';

export const FAL_API_KEY_STORAGE = 'fal_api_key';
export const FAL_MODEL_STORAGE = 'fal_model';
export const FAL_REF_CACHE_STORAGE = 'fal_reference_urls_v1';
export const FAL_ONLINE_REF_CACHE_STORAGE = 'fal_online_ref_urls_v1';
export const DEFAULT_FAL_MODEL = 'fal-ai/flux-pro/kontext/multi';

const MAX_DEV_ATTEMPTS = 3;
const VISION_CHECK_ENDPOINT = 'openrouter/router/vision';
const VISION_CHECK_MODEL = 'google/gemini-2.5-flash';

export const AVAILABLE_MODELS = [
  {
    id: 'fal-ai/nano-banana-pro/edit',
    label: 'Nano Banana Pro Edit (Migliore per volti e scene)',
  },
  {
    id: 'fal-ai/nano-banana-2/edit',
    label: 'Nano Banana 2 Edit (Veloce & Ottimo per volti)',
  },
  {
    id: 'fal-ai/flux-2-pro/edit',
    label: 'FLUX.2 [pro] Edit (Multi-riferimento)',
  },
  {
    id: 'fal-ai/flux-pro/kontext/multi',
    label: 'FLUX.1 Kontext [pro] Multi (Default classico)',
  },
  {
    id: 'fal-ai/flux-pro/kontext/max/multi',
    label: 'FLUX.1 Kontext [max] Multi',
  },
] as const;

const REFERENCE_PATHS = [
  './references/ref1.jpg',
  './references/ref2.jpg',
  './references/ref3.jpg',
] as const;

const SUPPORTED_ASPECT_RATIOS = [
  { label: '21:9', value: 21 / 9 },
  { label: '16:9', value: 16 / 9 },
  { label: '3:2', value: 3 / 2 },
  { label: '4:3', value: 4 / 3 },
  { label: '1:1', value: 1 },
  { label: '3:4', value: 3 / 4 },
  { label: '2:3', value: 2 / 3 },
  { label: '9:16', value: 9 / 16 },
  { label: '9:21', value: 9 / 21 },
] as const;

function safeGetStorage(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function safeRemoveStorage(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function normalizeApiKey(raw: string): string {
  let cleaned = raw.trim();
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (/^FAL_KEY\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/^FAL_KEY\s*=\s*/i, '').trim();
  }
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (/^(Key|Bearer)\s+/i.test(cleaned)) {
    cleaned = cleaned.replace(/^(Key|Bearer)\s+/i, '').trim();
  }
  return cleaned;
}

/**
 * Checks window.location.hash for #key=... on app load, persists it to localStorage,
 * and strips the hash from the URL immediately via history.replaceState.
 */
export function initApiKeyFromHash(): string | null {
  if (typeof window === 'undefined') return null;

  const hash = window.location.hash;
  if (!hash || !hash.includes('key=')) {
    return getApiKey();
  }

  const rawParams = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(rawParams);
  const keyFromHash = normalizeApiKey(params.get('key') ?? '');

  if (keyFromHash) {
    safeSetStorage(FAL_API_KEY_STORAGE, keyFromHash);
  }

  try {
    window.history.replaceState(
      null,
      '',
      window.location.pathname + window.location.search
    );
  } catch {
    // Ignore history errors
  }

  return getApiKey();
}

export function getApiKey(): string {
  return normalizeApiKey(safeGetStorage(FAL_API_KEY_STORAGE) ?? '');
}

export function setApiKey(key: string): void {
  const cleaned = normalizeApiKey(key);
  if (cleaned) {
    safeSetStorage(FAL_API_KEY_STORAGE, cleaned);
  } else {
    safeRemoveStorage(FAL_API_KEY_STORAGE);
  }
}

export function getSelectedModel(): string {
  return safeGetStorage(FAL_MODEL_STORAGE)?.trim() || DEFAULT_FAL_MODEL;
}

export function setSelectedModel(model: string): void {
  const trimmed = model.trim();
  if (trimmed) {
    safeSetStorage(FAL_MODEL_STORAGE, trimmed);
  } else {
    safeSetStorage(FAL_MODEL_STORAGE, DEFAULT_FAL_MODEL);
  }
}

export function clearReferenceCache(): void {
  safeRemoveStorage(FAL_REF_CACHE_STORAGE);
  safeRemoveStorage(FAL_ONLINE_REF_CACHE_STORAGE);
}

function dataUrlToFile(dataUrl: string, filename: string): File {
  const [header, base64Data] = dataUrl.split(',');
  if (!header || !base64Data) {
    throw new Error('DataURL non valido');
  }
  const mimeMatch = header.match(/data:(.*?);base64/);
  const mimeType = mimeMatch?.[1] || 'image/jpeg';
  const binary = atob(base64Data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new File([bytes], filename, { type: mimeType });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Conversione DataURL fallita'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('Errore FileReader'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Impossibile leggere dimensioni immagine'));
    img.src = src;
  });
}

async function getClosestAspectRatio(
  dataUrl: string
): Promise<{ aspectRatio: string; numericRatio: number }> {
  try {
    const img = await loadImageElement(dataUrl);
    const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
    let best: (typeof SUPPORTED_ASPECT_RATIOS)[number] = SUPPORTED_ASPECT_RATIOS[5]; // 3:4
    let minDiff = Infinity;
    for (const candidate of SUPPORTED_ASPECT_RATIOS) {
      const diff = Math.abs(candidate.value - ratio);
      if (diff < minDiff) {
        minDiff = diff;
        best = candidate;
      }
    }
    return { aspectRatio: best.label, numericRatio: ratio };
  } catch {
    return { aspectRatio: '3:4', numericRatio: 0.75 };
  }
}

function readCacheMap(storageKey: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeCacheMap(storageKey: string, cache: Record<string, string>): void {
  safeSetStorage(storageKey, JSON.stringify(cache));
}

async function fetchLocalReferenceUrls(): Promise<string[]> {
  const cache = readCacheMap(FAL_REF_CACHE_STORAGE);
  const urls: string[] = [];
  let cacheUpdated = false;

  for (let i = 0; i < REFERENCE_PATHS.length; i++) {
    const refPath = REFERENCE_PATHS[i];
    if (cache[refPath]) {
      urls.push(cache[refPath]);
      continue;
    }

    try {
      const response = await fetch(refPath, { cache: 'no-cache' });
      const contentType = response.headers.get('content-type') ?? '';
      if (!response.ok || !contentType.startsWith('image/')) {
        continue;
      }

      const blob = await response.blob();
      if (blob.size === 0) continue;

      const file = new File([blob], `ref${i + 1}.jpg`, {
        type: blob.type || 'image/jpeg',
      });
      const uploadedUrl = await fal.storage.upload(file);
      cache[refPath] = uploadedUrl;
      cacheUpdated = true;
      urls.push(uploadedUrl);
    } catch {
      // Optional local reference absent or unreachable
    }
  }

  if (cacheUpdated) {
    writeCacheMap(FAL_REF_CACHE_STORAGE, cache);
  }

  return urls;
}

/**
 * Searches Wikimedia Commons and Wikipedia CORS APIs for clean reference portraits
 * of Michele Morrone when local references are insufficient or during quality retries.
 */
async function fetchOnlineMicheleMorroneRefs(maxNeeded: number): Promise<string[]> {
  if (maxNeeded <= 0) return [];

  const onlineCache = readCacheMap(FAL_ONLINE_REF_CACHE_STORAGE);
  const candidateImageUrls: string[] = [];

  // 1. Wikimedia Commons Category query (CORS-enabled with origin=*)
  try {
    const commonsApi =
      'https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=Category:Michele_Morrone&gcmtype=file&gcmlimit=10&prop=imageinfo&iiprop=url|mime|size&format=json&origin=*';
    const res = await fetch(commonsApi);
    if (res.ok) {
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{
                url?: string;
                mime?: string;
                width?: number;
                height?: number;
              }>;
            }
          >;
        };
      };
      const pages = Object.values(data.query?.pages ?? {});
      // Prefer portrait/interview photos over song covers or logos
      pages.sort((a, b) => {
        const score = (title = '') =>
          /Feel_It|logo|cover|signature/i.test(title) ? 1 : 0;
        return score(a.title) - score(b.title);
      });

      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (
          info?.url &&
          info.mime &&
          /^image\/(jpeg|png|webp)$/i.test(info.mime) &&
          (info.width ?? 0) >= 300 &&
          (info.height ?? 0) >= 300
        ) {
          candidateImageUrls.push(info.url);
        }
      }
    }
  } catch {
    // Continue to Wikipedia summary fallback
  }

  // 2. Wikipedia REST summary fallback
  try {
    const wikiRes = await fetch(
      'https://en.wikipedia.org/api/rest_v1/page/summary/Michele_Morrone'
    );
    if (wikiRes.ok) {
      const summary = (await wikiRes.json()) as {
        originalimage?: { source?: string };
        thumbnail?: { source?: string };
      };
      const wikiImg = summary.originalimage?.source || summary.thumbnail?.source;
      if (wikiImg && !candidateImageUrls.includes(wikiImg)) {
        candidateImageUrls.push(wikiImg);
      }
    }
  } catch {
    // Ignore fallback failure
  }

  const uploadedUrls: string[] = [];
  let cacheUpdated = false;

  for (const sourceUrl of candidateImageUrls) {
    if (uploadedUrls.length >= maxNeeded) break;

    if (onlineCache[sourceUrl]) {
      uploadedUrls.push(onlineCache[sourceUrl]);
      continue;
    }

    try {
      const imgRes = await fetch(sourceUrl);
      const mime = imgRes.headers.get('content-type') ?? '';
      if (!imgRes.ok || !mime.startsWith('image/')) continue;
      const blob = await imgRes.blob();
      if (blob.size < 5000) continue;

      const file = new File([blob], `online-ref-${uploadedUrls.length + 1}.jpg`, {
        type: blob.type || 'image/jpeg',
      });
      const falUrl = await fal.storage.upload(file);
      onlineCache[sourceUrl] = falUrl;
      cacheUpdated = true;
      uploadedUrls.push(falUrl);
    } catch {
      // If browser fetch blocked, skip to next candidate
    }
  }

  if (cacheUpdated) {
    writeCacheMap(FAL_ONLINE_REF_CACHE_STORAGE, onlineCache);
  }

  return uploadedUrls;
}

async function ensureReferenceUrls(allowOnlineFallback = true): Promise<string[]> {
  const localUrls = await fetchLocalReferenceUrls();

  // If the user provided local ref1..ref3, use them directly without diluting with random online crops
  if (localUrls.length >= 3 || !allowOnlineFallback) {
    return localUrls.slice(0, 3);
  }

  const needed = 3 - localUrls.length;
  const onlineUrls = await fetchOnlineMicheleMorroneRefs(needed);

  const combined = [...localUrls];
  for (const url of onlineUrls) {
    if (!combined.includes(url)) {
      combined.push(url);
    }
  }
  return combined.slice(0, 3);
}

interface QualityCheckResult {
  passed: boolean;
  hardFailure: boolean;
  reason?: string;
}

/**
 * Stage A: Fast local canvas analysis checking for black/empty safety frames,
 * extreme aspect distortion, or rectangular split-screen / collage dividers.
 */
async function inspectCanvasQuality(
  developedDataUrl: string,
  expectedRatio: number
): Promise<QualityCheckResult> {
  try {
    const img = await loadImageElement(developedDataUrl);
    const w = 240;
    const h = Math.max(80, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));

    const ratio = img.naturalWidth / Math.max(1, img.naturalHeight);
    if (Math.abs(ratio - expectedRatio) > 0.45) {
      return {
        passed: false,
        hardFailure: true,
        reason: 'Proporzioni immagine alterate (possibile collage)',
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { passed: true, hardFailure: false };

    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;

    // 1. Check mean brightness (catch black safety-checker output)
    let lumSum = 0;
    const pixelCount = w * h;
    for (let i = 0; i < data.length; i += 4) {
      lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    }
    if (lumSum / pixelCount < 5) {
      return {
        passed: false,
        hardFailure: true,
        reason: 'Immagine risultante nera o vuota',
      };
    }

    // 2. Detect vertical split-screen seams / solid borders at 1/2, 1/3, 2/3
    const checkVerticalSeam = (colX: number): boolean => {
      if (colX <= 2 || colX >= w - 3) return false;
      let jumpCount = 0;
      let uniformStripCount = 0;
      let prevR = data[colX * 4];
      let prevG = data[colX * 4 + 1];
      let prevB = data[colX * 4 + 2];

      for (let y = 0; y < h; y++) {
        const idxL = (y * w + (colX - 2)) * 4;
        const idxC = (y * w + colX) * 4;
        const idxR = (y * w + (colX + 2)) * 4;

        const diffAcross =
          (Math.abs(data[idxL] - data[idxR]) +
            Math.abs(data[idxL + 1] - data[idxR + 1]) +
            Math.abs(data[idxL + 2] - data[idxR + 2])) /
          3;
        if (diffAcross > 45) jumpCount++;

        const selfDiff =
          (Math.abs(data[idxC] - prevR) +
            Math.abs(data[idxC + 1] - prevG) +
            Math.abs(data[idxC + 2] - prevB)) /
          3;
        if (selfDiff < 3) uniformStripCount++;
        prevR = data[idxC];
        prevG = data[idxC + 1];
        prevB = data[idxC + 2];
      }

      return jumpCount / h > 0.88 || uniformStripCount / h > 0.94;
    };

    const checkHorizontalSeam = (rowY: number): boolean => {
      if (rowY <= 2 || rowY >= h - 3) return false;
      let jumpCount = 0;
      let uniformStripCount = 0;
      let prevR = data[(rowY * w) * 4];
      let prevG = data[(rowY * w) * 4 + 1];
      let prevB = data[(rowY * w) * 4 + 2];

      for (let x = 0; x < w; x++) {
        const idxT = ((rowY - 2) * w + x) * 4;
        const idxC = (rowY * w + x) * 4;
        const idxB = ((rowY + 2) * w + x) * 4;

        const diffAcross =
          (Math.abs(data[idxT] - data[idxB]) +
            Math.abs(data[idxT + 1] - data[idxB + 1]) +
            Math.abs(data[idxT + 2] - data[idxB + 2])) /
          3;
        if (diffAcross > 45) jumpCount++;

        const selfDiff =
          (Math.abs(data[idxC] - prevR) +
            Math.abs(data[idxC + 1] - prevG) +
            Math.abs(data[idxC + 2] - prevB)) /
          3;
        if (selfDiff < 3) uniformStripCount++;
        prevR = data[idxC];
        prevG = data[idxC + 1];
        prevB = data[idxC + 2];
      }

      return jumpCount / w > 0.88 || uniformStripCount / w > 0.94;
    };

    for (const frac of [0.5, 0.333, 0.667]) {
      const cx = Math.round(w * frac);
      for (let dx = -2; dx <= 2; dx++) {
        if (checkVerticalSeam(cx + dx)) {
          return {
            passed: false,
            hardFailure: true,
            reason: 'Rilevato split-screen o collage verticale',
          };
        }
      }
      const cy = Math.round(h * frac);
      for (let dy = -2; dy <= 2; dy++) {
        if (checkHorizontalSeam(cy + dy)) {
          return {
            passed: false,
            hardFailure: true,
            reason: 'Rilevato split-screen o collage orizzontale',
          };
        }
      }
    }

    return { passed: true, hardFailure: false };
  } catch {
    return { passed: true, hardFailure: false };
  }
}

/**
 * Stage B: AI Vision QA check via Fal's OpenRouter Vision endpoint to ensure
 * single continuous frame (no collage), natural proportions/interaction, and preserved original faces.
 */
async function runVisionQualityCheck(
  userPhotoUrl: string,
  resultUrl: string,
  refUrl?: string
): Promise<QualityCheckResult> {
  try {
    const images = refUrl
      ? [userPhotoUrl, resultUrl, refUrl]
      : [userPhotoUrl, resultUrl];

    const qaPrompt = [
      'You are a strict photo quality inspector.',
      'Image 1 is the original scene.',
      'Image 2 is the edited result.',
      refUrl ? 'Image 3 is the reference portrait of the man who had to be added.' : '',
      'Check ALL of the following criteria for Image 2:',
      '1) Image 2 MUST be ONE single continuous photograph — NOT a collage, NOT a split-screen, NOT a multi-panel grid.',
      '2) If Image 1 contained any original people, those original people MUST STILL be present with their ORIGINAL faces unchanged — FAIL immediately if an original person face was replaced or face-swapped with Image 3!',
      '3) The added man from Image 3 MUST appear as a SEPARATE person ONLY ONCE (not duplicated), with realistic human body proportions and matching lighting.',
      '4) If Image 1 was an empty space, he must be placed realistically inside the environment.',
      'Reply ONLY with compact JSON: {"pass": true, "reason": "ok"} or {"pass": false, "reason": "short issue"}',
    ]
      .filter(Boolean)
      .join(' ');

    const qaResult = await fal.subscribe(VISION_CHECK_ENDPOINT, {
      input: {
        model: VISION_CHECK_MODEL,
        image_urls: images,
        prompt: qaPrompt,
        max_tokens: 160,
      },
    });

    const rawText = (qaResult.data as { output?: string })?.output ?? '';
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      return { passed: true, hardFailure: false };
    }

    const parsed = JSON.parse(jsonMatch[0]) as {
      pass?: boolean;
      reason?: string;
    };
    if (parsed.pass === false) {
      return {
        passed: false,
        hardFailure: false,
        reason: parsed.reason || 'Controllo qualità visivo non superato',
      };
    }

    return { passed: true, hardFailure: false };
  } catch (err) {
    console.warn('[Pellicola Segreta] Controllo VLM saltato:', err);
    return { passed: true, hardFailure: false };
  }
}

export function formatFalError(err: unknown): string {
  if (err instanceof ValidationError) {
    const first = err.fieldErrors?.[0]?.msg;
    return first ? `Errore parametri (422): ${first}` : `Errore parametri (422): ${err.message}`;
  }
  if (err instanceof ApiError) {
    const detail =
      typeof err.body?.detail === 'string'
        ? err.body.detail
        : typeof err.body?.message === 'string'
          ? err.body.message
          : err.message;
    if (err.status === 401) {
      return `Chiave API rifiutata da Fal.ai (401): ${detail}`;
    }
    if (err.status === 403) {
      return `Accesso negato o crediti esauriti su Fal.ai (403): ${detail}`;
    }
    return `Errore Fal.ai (${err.status}): ${detail}`;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return 'Errore sconosciuto durante lo sviluppo';
}

export async function verifyApiKey(
  rawKey: string
): Promise<{ ok: boolean; message: string }> {
  const key = normalizeApiKey(rawKey);
  if (!key) {
    return { ok: false, message: 'Inserisci prima una chiave API.' };
  }
  if (!key.includes(':')) {
    return {
      ok: false,
      message: 'Formato non valido: una chiave Fal.ai deve contenere ":" (es. id:secret).',
    };
  }

  try {
    const response = await fetch(
      'https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3',
      {
        method: 'POST',
        headers: {
          Authorization: `Key ${key}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          content_type: 'image/jpeg',
          file_name: 'verify.jpg',
        }),
      }
    );

    if (response.ok) {
      return { ok: true, message: 'Chiave verificata e accettata da Fal.ai!' };
    }

    let detail = response.statusText;
    try {
      const json = (await response.json()) as { detail?: string; message?: string };
      detail = json.detail || json.message || detail;
    } catch {
      // Ignore JSON parse errors
    }

    if (response.status === 401) {
      return { ok: false, message: `Chiave non valida (401): ${detail}` };
    }
    if (response.status === 403) {
      return {
        ok: false,
        message: `Chiave riconosciuta ma bloccata / crediti esauriti (403): ${detail}`,
      };
    }
    return { ok: false, message: `Risposta Fal.ai (${response.status}): ${detail}` };
  } catch (err) {
    return {
      ok: false,
      message: `Errore di rete nella verifica: ${err instanceof Error ? err.message : 'connessione fallita'}`,
    };
  }
}

function buildModelInput(
  model: string,
  prompt: string,
  imageUrls: string[]
): Record<string, unknown> {
  if (model.includes('flux-2')) {
    return {
      prompt,
      image_urls: imageUrls,
      image_size: 'auto',
      output_format: 'jpeg',
      safety_tolerance: '5',
    };
  }
  if (model.includes('nano-banana')) {
    return {
      prompt,
      image_urls: imageUrls,
      aspect_ratio: 'auto',
      output_format: 'jpeg',
      safety_tolerance: '6',
    };
  }
  return {
    prompt,
    image_urls: imageUrls,
    safety_tolerance: '6',
  };
}

export async function developPhoto(photoId: string): Promise<void> {
  const photo = await getPhoto(photoId);
  if (!photo) return;

  const apiKey = getApiKey();
  if (!apiKey) {
    await updatePhoto(photoId, {
      status: 'failed',
      errorMessage: 'Chiave API Fal.ai mancante nelle Impostazioni.',
    });
    return;
  }

  let currentPrompt = photo.promptUsed || getRandomPrompt();
  await updatePhoto(photoId, {
    status: 'processing',
    promptUsed: currentPrompt,
    attempts: 1,
    errorMessage: undefined,
  });

  try {
    fal.config({
      credentials: apiKey,
      suppressLocalCredentialsWarning: true,
    });

    const originalFile = dataUrlToFile(photo.originalDataUrl, `${photo.id}.jpg`);
    const [{ numericRatio }, userPhotoUrl, activeRefs] = await Promise.all([
      getClosestAspectRatio(photo.originalDataUrl),
      fal.storage.upload(originalFile),
      ensureReferenceUrls(true),
    ]);

    const model = getSelectedModel();
    let lastValidDataUrl: string | null = null;
    let lastCheckReason = '';

    for (let attempt = 1; attempt <= MAX_DEV_ATTEMPTS; attempt++) {
      if (attempt > 1) {
        currentPrompt = getRandomPrompt(currentPrompt);
      }

      await updatePhoto(photoId, {
        status: 'processing',
        attempts: attempt,
        promptUsed: currentPrompt,
      });

      const isKontext = model.includes('kontext');
      const modelImages = isKontext
        ? [userPhotoUrl, activeRefs[(attempt - 1) % activeRefs.length]].filter(
            Boolean
          )
        : [userPhotoUrl, ...activeRefs];

      const result = await fal.subscribe(model, {
        input: buildModelInput(model, currentPrompt, modelImages),
      });

      const data = result.data as {
        images?: Array<{ url?: string }>;
        image?: { url?: string };
      };
      const resultUrl = data?.images?.[0]?.url ?? data?.image?.url;

      if (!resultUrl) {
        lastCheckReason = 'Nessuna immagine restituita dal modello Fal.ai';
        continue;
      }

      const imgResponse = await fetch(resultUrl);
      if (!imgResponse.ok) {
        lastCheckReason = `Errore download risultato (${imgResponse.status})`;
        continue;
      }

      const imgBlob = await imgResponse.blob();
      const developedDataUrl = await blobToDataUrl(imgBlob);

      // Output check Stage A (canvas sanity + collage detector)
      const canvasCheck = await inspectCanvasQuality(developedDataUrl, numericRatio);
      if (!canvasCheck.passed) {
        lastCheckReason = canvasCheck.reason ?? 'Controllo immagine fallito';
        console.warn(
          `[Pellicola Segreta] Tentativo ${attempt}/${MAX_DEV_ATTEMPTS} scartato (canvas): ${lastCheckReason}`
        );
        continue;
      }

      // Valid non-black, non-split-collage frame
      lastValidDataUrl = developedDataUrl;

      // Output check Stage B (AI Vision quality check)
      const visionCheck = await runVisionQualityCheck(
        userPhotoUrl,
        resultUrl,
        activeRefs[0]
      );
      if (visionCheck.passed) {
        await updatePhoto(photoId, {
          developedDataUrl,
          status: 'ready',
          promptUsed: currentPrompt,
          attempts: attempt,
          errorMessage: undefined,
        });
        return;
      }

      lastCheckReason = visionCheck.reason ?? 'Controllo qualità visivo non superato';
      console.warn(
        `[Pellicola Segreta] Tentativo ${attempt}/${MAX_DEV_ATTEMPTS} scartato (vision): ${lastCheckReason}`
      );
    }

    // After MAX_DEV_ATTEMPTS: keep last structurally valid photo if available, otherwise mark failed
    if (lastValidDataUrl) {
      await updatePhoto(photoId, {
        developedDataUrl: lastValidDataUrl,
        status: 'ready',
        promptUsed: currentPrompt,
        attempts: MAX_DEV_ATTEMPTS,
        errorMessage: undefined,
      });
    } else {
      await updatePhoto(photoId, {
        status: 'failed',
        attempts: MAX_DEV_ATTEMPTS,
        errorMessage:
          lastCheckReason ||
          'Impossibile ottenere una foto valida dopo 3 tentativi.',
      });
    }
  } catch (err) {
    console.error('[Pellicola Segreta] Errore sviluppo:', err);
    await updatePhoto(photoId, {
      status: 'failed',
      errorMessage: formatFalError(err),
    });
  }
}
