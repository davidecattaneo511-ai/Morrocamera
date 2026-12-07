import { ApiError, ValidationError, fal } from '@fal-ai/client';
import { getPhoto, updatePhoto } from './db';
import { getRandomPrompt } from './prompts';

export const FAL_API_KEY_STORAGE = 'fal_api_key';
export const FAL_MODEL_STORAGE = 'fal_model';
export const FAL_REF_CACHE_STORAGE = 'fal_reference_urls_v1';
export const DEFAULT_FAL_MODEL = 'fal-ai/flux-pro/kontext/multi';

export const AVAILABLE_MODELS = [
  {
    id: 'fal-ai/flux-pro/kontext/multi',
    label: 'FLUX.1 Kontext [pro] Multi (Consigliato)',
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
  // Strip accidental surrounding quotes
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Strip accidental FAL_KEY= prefix
  if (/^FAL_KEY\s*=/i.test(cleaned)) {
    cleaned = cleaned.replace(/^FAL_KEY\s*=\s*/i, '').trim();
  }
  // Strip quotes again if they followed FAL_KEY="..."
  if (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'"))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  // Strip accidental "Key " or "Bearer " auth header prefix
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

  // Clean URL hash immediately without reloading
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

function readRefCache(): Record<string, string> {
  try {
    const raw = localStorage.getItem(FAL_REF_CACHE_STORAGE);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeRefCache(cache: Record<string, string>): void {
  safeSetStorage(FAL_REF_CACHE_STORAGE, JSON.stringify(cache));
}

async function ensureReferenceUrls(): Promise<string[]> {
  const cache = readRefCache();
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
      // Optional reference image absent or unreachable
    }
  }

  if (cacheUpdated) {
    writeRefCache(cache);
  }

  return urls;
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

  const prompt = photo.promptUsed || getRandomPrompt();
  await updatePhoto(photoId, {
    status: 'processing',
    promptUsed: prompt,
    errorMessage: undefined,
  });

  try {
    fal.config({
      credentials: apiKey,
      suppressLocalCredentialsWarning: true,
    });

    const originalFile = dataUrlToFile(photo.originalDataUrl, `${photo.id}.jpg`);
    const [userPhotoUrl, refUrls] = await Promise.all([
      fal.storage.upload(originalFile),
      ensureReferenceUrls(),
    ]);

    const model = getSelectedModel();
    const result = await fal.subscribe(model, {
      input: {
        prompt,
        image_urls: [userPhotoUrl, ...refUrls],
        safety_tolerance: '6',
      } as Record<string, unknown>,
    });

    const data = result.data as {
      images?: Array<{ url?: string }>;
      image?: { url?: string };
    };
    const resultUrl = data?.images?.[0]?.url ?? data?.image?.url;

    if (!resultUrl) {
      throw new Error('Nessuna immagine restituita dal modello Fal.ai');
    }

    const imgResponse = await fetch(resultUrl);
    if (!imgResponse.ok) {
      throw new Error(`Errore download risultato (${imgResponse.status})`);
    }
    const imgBlob = await imgResponse.blob();
    const developedDataUrl = await blobToDataUrl(imgBlob);

    await updatePhoto(photoId, {
      developedDataUrl,
      status: 'ready',
      promptUsed: prompt,
      errorMessage: undefined,
    });
  } catch (err) {
    console.error('[Pellicola Segreta] Errore sviluppo:', err);
    await updatePhoto(photoId, {
      status: 'failed',
      errorMessage: formatFalError(err),
    });
  }
}
