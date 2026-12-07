import { useCallback, useEffect, useState } from 'react';
import { Camera, Film, Settings } from 'lucide-react';
import {
  MAX_ROLL_PHOTOS,
  PHOTOS_CHANGED_EVENT,
  deletePhoto,
  getAllPhotos,
  savePhoto,
  type PhotoRecord,
} from './lib/db';
import {
  developPhoto,
  getApiKey,
  initApiKeyFromHash,
} from './lib/falService';
import { getRandomPrompt } from './lib/prompts';
import { CameraTab } from './components/CameraTab';
import { DarkroomTab } from './components/DarkroomTab';
import { SettingsModal } from './components/SettingsModal';

type ActiveTab = 'camera' | 'darkroom';

const THIRTY_SECONDS_MS = 30 * 1000;
const FIVE_SECONDS_MS = 5 * 1000;

export function App() {
  const [hasApiKey, setHasApiKey] = useState<boolean>(() => {
    const key = initApiKeyFromHash();
    return Boolean(key);
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('camera');
  const [testMode5s, setTestMode5s] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [photos, setPhotos] = useState<PhotoRecord[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadPhotos = useCallback(async () => {
    try {
      const all = await getAllPhotos();
      setPhotos(all);
    } catch (err) {
      console.error('[Pellicola Segreta] Errore caricamento rullino:', err);
    }
  }, []);

  useEffect(() => {
    loadPhotos();
    const handleUpdate = () => {
      loadPhotos();
    };
    window.addEventListener(PHOTOS_CHANGED_EVENT, handleUpdate);
    return () => window.removeEventListener(PHOTOS_CHANGED_EVENT, handleUpdate);
  }, [loadPhotos]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((current) => (current === msg ? null : current));
    }, 3200);
  }, []);

  const handleCapture = useCallback(
    async (originalDataUrl: string) => {
      const currentPhotos = await getAllPhotos();
      if (currentPhotos.length >= MAX_ROLL_PHOTOS) {
        showToast(`Rullino completo (${MAX_ROLL_PHOTOS}/${MAX_ROLL_PHOTOS}): libera uno scatto!`);
        return;
      }

      const now = Date.now();
      const id =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : `shot-${now}-${Math.random().toString(36).slice(2, 8)}`;

      const record: PhotoRecord = {
        id,
        originalDataUrl,
        developedDataUrl: null,
        status: 'processing',
        createdAt: now,
        revealAt: now + (testMode5s ? FIVE_SECONDS_MS : THIRTY_SECONDS_MS),
        promptUsed: getRandomPrompt(),
        attempts: 1,
      };

      await savePhoto(record);
      showToast('Scatto inviato in Camera Oscura!');

      // Run AI development + output check + up to 3x auto-retry asynchronously
      void developPhoto(id);
    },
    [testMode5s, showToast]
  );

  const handleRetry = useCallback(
    (photoId: string) => {
      if (!getApiKey()) {
        setSettingsOpen(true);
        return;
      }
      showToast('Nuovo sviluppo avviato...');
      void developPhoto(photoId);
    },
    [showToast]
  );

  const handleDelete = useCallback(async (photoId: string) => {
    await deletePhoto(photoId);
  }, []);

  const handleConfigSaved = useCallback(() => {
    const valid = Boolean(getApiKey());
    setHasApiKey(valid);
    showToast(valid ? 'Chiave API salvata!' : 'Chiave API rimossa');
  }, [showToast]);

  const readyToRevealCount = photos.filter(
    (p) => p.status === 'ready' && Date.now() >= p.revealAt
  ).length;

  return (
    <div className="min-h-dvh bg-[#0d0d0d] text-neutral-100 flex flex-col">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 bg-[#0d0d0d]/95 backdrop-blur-md border-b border-neutral-800/80">
        <div className="max-w-3xl mx-auto px-4 h-14 flex items-center justify-between gap-3">
          {/* App Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#ff7800] text-black flex items-center justify-center shrink-0 shadow-[0_0_12px_rgba(255,120,0,0.4)]">
              <Film className="w-4 h-4" />
            </div>
            <div className="truncate">
              <h1 className="font-mono font-bold text-sm tracking-wider uppercase text-neutral-100 truncate">
                Pellicola Segreta
              </h1>
            </div>
          </div>

          {/* Right Controls: Test 5s Toggle + Settings Gear */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={testMode5s}
              title={testMode5s ? 'Timer sviluppo rapido: 5s' : 'Timer sviluppo standard: 30s'}
              onClick={() => setTestMode5s((prev) => !prev)}
              className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-full border text-[11px] font-mono transition-all ${
                testMode5s
                  ? 'bg-[#ff7800]/15 border-[#ff7800] text-[#ff7800]'
                  : 'bg-[#161616] border-neutral-800 text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full transition-colors ${
                  testMode5s ? 'bg-[#ff7800]' : 'bg-neutral-600'
                }`}
              />
              <span>{testMode5s ? 'Test 5s' : '30s'}</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Impostazioni API"
              className={`relative p-2 rounded-xl border transition-all ${
                !hasApiKey
                  ? 'bg-[#ff7800]/20 border-[#ff7800] text-[#ff7800] shadow-[0_0_16px_rgba(255,120,0,0.35)] animate-pulse'
                  : 'bg-[#161616] border-neutral-800 text-neutral-300 hover:text-white hover:border-neutral-700'
              }`}
            >
              <Settings className="w-4 h-4" />
              {!hasApiKey && (
                <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#ff7800] ring-2 ring-[#0d0d0d]" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 pb-20">
        {activeTab === 'camera' ? (
          <CameraTab
            shotCount={photos.length}
            maxShots={MAX_ROLL_PHOTOS}
            onCapture={handleCapture}
            onOpenDarkroom={() => setActiveTab('darkroom')}
          />
        ) : (
          <DarkroomTab
            photos={photos}
            maxShots={MAX_ROLL_PHOTOS}
            onRetry={handleRetry}
            onDelete={handleDelete}
          />
        )}
      </main>

      {/* Subtle Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 rounded-full bg-[#1a1a1a]/95 border border-[#ff7800]/50 shadow-2xl backdrop-blur-md flex items-center gap-2 pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-[#ff7800]" />
          <span className="font-mono text-xs text-neutral-100 whitespace-nowrap">
            {toastMessage}
          </span>
        </div>
      )}

      {/* Mobile-First Bottom Tab Navigation */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-[#0d0d0d]/95 backdrop-blur-md border-t border-neutral-800/80 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-md mx-auto grid grid-cols-2 h-16">
          <button
            type="button"
            onClick={() => setActiveTab('camera')}
            className={`flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'camera'
                ? 'text-[#ff7800]'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            <Camera className="w-5 h-5" />
            <span className="font-mono text-[11px] uppercase tracking-wider">
              Fotocamera
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('darkroom')}
            className={`relative flex flex-col items-center justify-center gap-1 transition-colors ${
              activeTab === 'darkroom'
                ? 'text-[#ff7800]'
                : 'text-neutral-500 hover:text-neutral-300'
            }`}
          >
            <div className="relative">
              <Film className="w-5 h-5" />
              {photos.length > 0 && (
                <span
                  className={`absolute -top-1.5 -right-4 min-w-[20px] h-[18px] px-1 rounded-full font-mono text-[10px] font-bold flex items-center justify-center ${
                    readyToRevealCount > 0
                      ? 'bg-[#ff7800] text-black'
                      : 'bg-neutral-800 text-neutral-300'
                  }`}
                >
                  {photos.length}
                </span>
              )}
            </div>
            <span className="font-mono text-[11px] uppercase tracking-wider">
              Camera Oscura
            </span>
          </button>
        </div>
      </nav>

      {/* Settings Modal */}
      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onConfigSaved={handleConfigSaved}
      />
    </div>
  );
}

export default App;
