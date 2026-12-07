export const MAX_ROLL_PHOTOS = 36;

export type PhotoStatus = 'processing' | 'ready' | 'failed';

export interface PhotoRecord {
  id: string;
  originalDataUrl: string;
  developedDataUrl: string | null;
  status: PhotoStatus;
  createdAt: number;
  revealAt: number;
  promptUsed: string;
  errorMessage?: string;
  attempts?: number;
}

const DB_NAME = 'pellicola-segreta-db';
const DB_VERSION = 1;
const STORE_NAME = 'photos';
export const PHOTOS_CHANGED_EVENT = 'pellicola:photos-changed';

function notifyPhotosChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(PHOTOS_CHANGED_EVENT));
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Errore apertura IndexedDB'));
  });
}

export async function savePhoto(photo: PhotoRecord): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(photo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Errore salvataggio foto'));
  });
  db.close();
  notifyPhotosChanged();
}

export async function getPhoto(id: string): Promise<PhotoRecord | undefined> {
  const db = await openDB();
  const record = await new Promise<PhotoRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result as PhotoRecord | undefined);
    req.onerror = () => reject(req.error ?? new Error('Errore lettura foto'));
  });
  db.close();
  return record;
}

export async function getAllPhotos(): Promise<PhotoRecord[]> {
  const db = await openDB();
  const records = await new Promise<PhotoRecord[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result as PhotoRecord[]) ?? []);
    req.onerror = () => reject(req.error ?? new Error('Errore lettura rullino'));
  });
  db.close();
  return records.sort((a, b) => b.createdAt - a.createdAt);
}

export async function updatePhoto(
  id: string,
  patch: Partial<PhotoRecord>
): Promise<PhotoRecord | undefined> {
  const existing = await getPhoto(id);
  if (!existing) return undefined;
  const updated: PhotoRecord = { ...existing, ...patch };
  await savePhoto(updated);
  return updated;
}

export async function deletePhoto(id: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Errore eliminazione foto'));
  });
  db.close();
  notifyPhotosChanged();
}
