import { useEffect, useState } from 'react';
import {
  Download,
  Film,
  Lock,
  RefreshCw,
  Trash2,
  AlertTriangle,
  Frame,
  Share2,
} from 'lucide-react';
import type { PhotoRecord } from '../lib/db';
import { applyKodakGoldFilter } from '../lib/filmFilter';

interface DarkroomTabProps {
  photos: PhotoRecord[];
  maxShots: number;
  onRetry: (photoId: string) => void;
  onDelete: (photoId: string) => void;
}

const POLAROID_PREF_KEY = 'pellicola_polaroid_frame_v1';

function readPolaroidPref(): boolean {
  try {
    const val = localStorage.getItem(POLAROID_PREF_KEY);
    return val === null ? true : val === 'true';
  } catch {
    return true;
  }
}

function savePolaroidPref(enabled: boolean): void {
  try {
    localStorage.setItem(POLAROID_PREF_KEY, String(enabled));
  } catch {
    // Ignore storage errors
  }
}

function formatCountdown(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.ceil(msRemaining / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/data:(.*?);base64/);
  const mime = mimeMatch?.[1] || 'image/jpeg';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function DarkroomTab({
  photos,
  maxShots,
  onRetry,
  onDelete,
}: DarkroomTabProps) {
  const [now, setNow] = useState(() => Date.now());
  const [polaroidFrame, setPolaroidFrame] = useState<boolean>(() => readPolaroidPref());
  const [filteredImages, setFilteredImages] = useState<Record<string, string>>({});
  const [filteringKeys, setFilteringKeys] = useState<Record<string, boolean>>({});

  const canNativeShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';

  // Live 1s countdown clock
  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const togglePolaroidFrame = () => {
    setPolaroidFrame((prev) => {
      const next = !prev;
      savePolaroidPref(next);
      return next;
    });
  };

  // Automatically bake vintage film filter + optional Polaroid border once unlocked & ready
  useEffect(() => {
    photos.forEach((photo, index) => {
      const unlocked = now >= photo.revealAt;
      const cacheKey = `${photo.id}:${polaroidFrame ? 'polaroid' : 'plain'}`;

      if (
        unlocked &&
        photo.status === 'ready' &&
        photo.developedDataUrl &&
        !filteredImages[cacheKey] &&
        !filteringKeys[cacheKey]
      ) {
        const expNumber = String(photos.length - index).padStart(2, '0');
        const dateStr = new Date(photo.createdAt).toLocaleDateString('it-IT', {
          day: '2-digit',
          month: '2-digit',
          year: '2-digit',
        });

        setFilteringKeys((prev) => ({ ...prev, [cacheKey]: true }));
        applyKodakGoldFilter(photo.developedDataUrl, {
          polaroidFrame,
          caption: `PELLICOLA SEGRETA • EXP ${expNumber} • ${dateStr}`,
        })
          .then((filtered) => {
            setFilteredImages((prev) => ({ ...prev, [cacheKey]: filtered }));
          })
          .catch(() => {
            if (photo.developedDataUrl) {
              setFilteredImages((prev) => ({
                ...prev,
                [cacheKey]: photo.developedDataUrl!,
              }));
            }
          })
          .finally(() => {
            setFilteringKeys((prev) => ({ ...prev, [cacheKey]: false }));
          });
      }
    });
  }, [photos, now, polaroidFrame, filteredImages, filteringKeys]);

  const getDisplayImage = (photo: PhotoRecord): string | undefined => {
    const cacheKey = `${photo.id}:${polaroidFrame ? 'polaroid' : 'plain'}`;
    return filteredImages[cacheKey];
  };

  const handleDownload = (photo: PhotoRecord, expNumber: string) => {
    const src = getDisplayImage(photo) || photo.developedDataUrl;
    if (!src) return;
    const link = document.createElement('a');
    link.href = src;
    link.download = `pellicola-segreta-EXP${expNumber}${
      polaroidFrame ? '-polaroid' : ''
    }.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleShare = async (photo: PhotoRecord, expNumber: string) => {
    const src = getDisplayImage(photo) || photo.developedDataUrl;
    if (!src) return;
    try {
      const blob = dataUrlToBlob(src);
      const file = new File(
        [blob],
        `pellicola-segreta-EXP${expNumber}${polaroidFrame ? '-polaroid' : ''}.jpg`,
        { type: 'image/jpeg' }
      );
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Pellicola Segreta EXP ${expNumber}`,
        });
      } else {
        handleDownload(photo, expNumber);
      }
    } catch {
      // User cancelled share or share failed
    }
  };

  if (photos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center px-6 py-20 max-w-md mx-auto gap-4">
        <div className="w-16 h-16 rounded-2xl bg-[#151515] border border-neutral-800 flex items-center justify-center text-[#ff7800]">
          <Film className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-mono text-sm uppercase tracking-widest text-neutral-200">
            Rullino Vuoto (0/{maxShots})
          </h2>
          <p className="text-xs text-neutral-500 leading-relaxed">
            Torna nella scheda Fotocamera per scattare la prima foto. Ogni scatto maturerà in
            Camera Oscura e si rivelerà gradualmente come una Polaroid.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto px-4 py-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#ff7800] animate-pulse" />
          <span className="font-mono text-xs uppercase tracking-widest text-neutral-400">
            Archivio Negativi ({photos.length}/{maxShots})
          </span>
        </div>

        {/* Polaroid Frame Toggle */}
        <button
          type="button"
          role="switch"
          aria-checked={polaroidFrame}
          onClick={togglePolaroidFrame}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-[11px] font-mono transition-all ${
            polaroidFrame
              ? 'bg-[#ff7800]/15 border-[#ff7800] text-[#ff7800]'
              : 'bg-[#161616] border-neutral-800 text-neutral-400 hover:text-neutral-200'
          }`}
        >
          <Frame className="w-3.5 h-3.5" />
          <span>Cornice Polaroid</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {photos.map((photo, index) => {
          const expNumber = String(photos.length - index).padStart(2, '0');
          const remainingMs = photo.revealAt - now;
          const isLocked = remainingMs > 0;
          const isFailed = photo.status === 'failed';
          const isReady = photo.status === 'ready' && Boolean(photo.developedDataUrl);
          const displayImage = getDisplayImage(photo);
          const isPolaroidReady = !isLocked && isReady && Boolean(displayImage);
          const attemptLabel = `tentativo ${photo.attempts ?? 1}/3`;

          return (
            <article
              key={photo.id}
              className="rounded-2xl bg-[#141414] border border-neutral-800/90 overflow-hidden shadow-xl flex flex-col"
            >
              {/* Top Film Sprocket Strip */}
              <div className="h-6 bg-[#0a0a0a] border-b border-neutral-800/80 px-3 flex items-center justify-between relative">
                <div className="absolute inset-x-0 top-1 bottom-1 film-sprockets opacity-40 pointer-events-none" />
                <span className="relative z-10 font-mono text-[10px] tracking-widest text-[#ff7800] bg-[#0a0a0a] px-1.5">
                  EXP {expNumber}
                </span>
                <div className="relative z-10 flex items-center gap-2 bg-[#0a0a0a] px-1.5">
                  <span className="font-mono text-[10px] text-neutral-500">
                    {new Date(photo.createdAt).toLocaleTimeString('it-IT', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDelete(photo.id)}
                    aria-label={`Elimina scatto ${expNumber}`}
                    className="text-neutral-600 hover:text-red-400 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Frame Viewport */}
              <div
                className={`relative w-full bg-[#090909] overflow-hidden ${
                  isPolaroidReady && polaroidFrame ? 'p-3 bg-[#1a1816]' : 'aspect-[3/4]'
                }`}
              >
                {isPolaroidReady ? (
                  /* Polaroid base layer + gradual chemical opacity fade-in */
                  <div className="relative w-full h-full bg-[#11100e] rounded-sm overflow-hidden shadow-inner">
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="font-mono text-[10px] uppercase tracking-widest text-neutral-700">
                        Emulsione Polaroid...
                      </span>
                    </div>
                    <img
                      src={displayImage}
                      alt={`Pellicola EXP ${expNumber}`}
                      className={`relative z-10 w-full animate-polaroid-develop ${
                        polaroidFrame ? 'h-auto object-contain' : 'h-full object-cover'
                      }`}
                    />
                  </div>
                ) : (
                  /* Heavily blurred darkroom negative preview — NEVER exposes developedDataUrl before revealAt */
                  <div className="relative w-full h-full">
                    <img
                      src={photo.originalDataUrl}
                      alt={`Negativo bloccato EXP ${expNumber}`}
                      className="w-full h-full object-cover blur-2xl invert hue-rotate-180 brightness-50 contrast-150 saturate-50 scale-110 select-none pointer-events-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-[#2a0a00]/45 to-black/80" />

                    {/* Center Darkroom Status Overlay */}
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-5 text-center gap-3">
                      {isFailed ? (
                        <>
                          <div className="w-12 h-12 rounded-full bg-red-950/70 border border-red-700/50 flex items-center justify-center text-red-400">
                            <AlertTriangle className="w-6 h-6" />
                          </div>
                          <div className="space-y-1">
                            <p className="font-mono text-xs uppercase tracking-widest text-red-300">
                              Sviluppo Interrotto
                            </p>
                            <p className="text-[11px] text-neutral-300 max-w-xs break-words">
                              {photo.errorMessage ||
                                'Controlla la chiave API o la connessione e riprova.'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRetry(photo.id)}
                            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#ff7800] hover:bg-[#ff8c24] text-black font-mono font-bold text-xs uppercase tracking-wider transition-colors"
                          >
                            <RefreshCw className="w-4 h-4" />
                            Riprova sviluppo
                          </button>
                        </>
                      ) : isLocked ? (
                        <>
                          <div className="w-11 h-11 rounded-full bg-black/60 border border-[#ff7800]/40 flex items-center justify-center text-[#ff7800]">
                            <Lock className="w-5 h-5" />
                          </div>
                          <div className="px-4 py-2 rounded-xl bg-black/75 border border-neutral-800 backdrop-blur-sm">
                            <p className="font-mono text-2xl font-bold tracking-widest tabular-nums text-[#ff7800]">
                              {formatCountdown(remainingMs)}
                            </p>
                          </div>
                          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/60 border border-white/10">
                            <span
                              className={`w-2 h-2 rounded-full ${
                                photo.status === 'ready'
                                  ? 'bg-emerald-400'
                                  : 'bg-[#ff7800] animate-pulse'
                              }`}
                            />
                            <span className="font-mono text-[11px] text-neutral-300">
                              {photo.status === 'ready'
                                ? 'Pronto per la rivelazione'
                                : `Sviluppo chimico (${attemptLabel})...`}
                            </span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div className="w-11 h-11 rounded-full bg-black/60 border border-[#ff7800]/40 flex items-center justify-center text-[#ff7800]">
                            <RefreshCw className="w-5 h-5 animate-spin" />
                          </div>
                          <p className="font-mono text-xs uppercase tracking-wider text-neutral-200">
                            {isReady
                              ? 'Stampa Polaroid in corso...'
                              : `Sviluppo chimico (${attemptLabel})...`}
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Film Sprocket & Action Bar */}
              <div className="px-3 py-2.5 bg-[#0a0a0a] border-t border-neutral-800/80 flex items-center justify-between gap-2">
                {isPolaroidReady ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDownload(photo, expNumber)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-[#ff7800]/40 text-[#ff7800] font-mono font-semibold text-xs uppercase tracking-wider transition-colors"
                    >
                      <Download className="w-4 h-4" />
                      Salva nel Rullino
                    </button>
                    {canNativeShare && (
                      <button
                        type="button"
                        onClick={() => handleShare(photo, expNumber)}
                        aria-label={`Condividi scatto ${expNumber}`}
                        className="px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 transition-colors"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                    )}
                  </>
                ) : (
                  <div className="w-full h-4 film-sprockets opacity-35" />
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
