import { useEffect, useState } from 'react';
import {
  Download,
  Eye,
  Film,
  Lock,
  RefreshCw,
  Sparkles,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import type { PhotoRecord } from '../lib/db';
import { applyKodakGoldFilter } from '../lib/filmFilter';

interface DarkroomTabProps {
  photos: PhotoRecord[];
  onRetry: (photoId: string) => void;
  onDelete: (photoId: string) => void;
}

const REVEALED_STORAGE_KEY = 'pellicola_revealed_ids_v1';

function loadRevealedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(REVEALED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function saveRevealedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(REVEALED_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function formatCountdown(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.ceil(msRemaining / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return [hours, minutes, seconds].map((n) => String(n).padStart(2, '0')).join(':');
}

export function DarkroomTab({ photos, onRetry, onDelete }: DarkroomTabProps) {
  const [now, setNow] = useState(() => Date.now());
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => loadRevealedIds());
  const [filteredImages, setFilteredImages] = useState<Record<string, string>>({});
  const [filteringIds, setFilteringIds] = useState<Record<string, boolean>>({});

  // Live 1s countdown clock
  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Automatically bake Kodak Gold filter for photos already marked as revealed
  useEffect(() => {
    photos.forEach((photo) => {
      const unlocked = now >= photo.revealAt;
      if (
        unlocked &&
        photo.status === 'ready' &&
        photo.developedDataUrl &&
        revealedIds.has(photo.id) &&
        !filteredImages[photo.id] &&
        !filteringIds[photo.id]
      ) {
        setFilteringIds((prev) => ({ ...prev, [photo.id]: true }));
        applyKodakGoldFilter(photo.developedDataUrl)
          .then((filtered) => {
            setFilteredImages((prev) => ({ ...prev, [photo.id]: filtered }));
          })
          .catch(() => {
            if (photo.developedDataUrl) {
              setFilteredImages((prev) => ({
                ...prev,
                [photo.id]: photo.developedDataUrl!,
              }));
            }
          })
          .finally(() => {
            setFilteringIds((prev) => ({ ...prev, [photo.id]: false }));
          });
      }
    });
  }, [photos, now, revealedIds, filteredImages, filteringIds]);

  const handleRevealClick = async (photo: PhotoRecord) => {
    if (!photo.developedDataUrl) return;

    setFilteringIds((prev) => ({ ...prev, [photo.id]: true }));
    try {
      const filtered = await applyKodakGoldFilter(photo.developedDataUrl);
      setFilteredImages((prev) => ({ ...prev, [photo.id]: filtered }));
    } catch {
      setFilteredImages((prev) => ({ ...prev, [photo.id]: photo.developedDataUrl! }));
    } finally {
      setFilteringIds((prev) => ({ ...prev, [photo.id]: false }));
      setRevealedIds((prev) => {
        const next = new Set(prev);
        next.add(photo.id);
        saveRevealedIds(next);
        return next;
      });
    }
  };

  const handleDownload = (photo: PhotoRecord, expNumber: string) => {
    const src = filteredImages[photo.id] || photo.developedDataUrl;
    if (!src) return;
    const link = document.createElement('a');
    link.href = src;
    link.download = `pellicola-segreta-EXP${expNumber}.jpg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (photos.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center text-center px-6 py-20 max-w-md mx-auto gap-4">
        <div className="w-16 h-16 rounded-2xl bg-[#151515] border border-neutral-800 flex items-center justify-center text-[#ff7800]">
          <Film className="w-8 h-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="font-mono text-sm uppercase tracking-widest text-neutral-200">
            Rullino Vuoto
          </h2>
          <p className="text-xs text-neutral-500 leading-relaxed">
            Torna nella scheda Fotocamera per scattare la prima foto. Ogni scatto maturerà in
            Camera Oscura prima di poter essere rivelato.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-3xl mx-auto px-4 py-4 pb-24">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#ff7800] animate-pulse" />
          <span className="font-mono text-xs uppercase tracking-widest text-neutral-400">
            Archivio Negativi ({photos.length})
          </span>
        </div>
        <span className="font-mono text-[11px] text-neutral-500">KODAK GOLD 200</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {photos.map((photo, index) => {
          const expNumber = String(photos.length - index).padStart(2, '0');
          const remainingMs = photo.revealAt - now;
          const isLocked = remainingMs > 0;
          const isFailed = photo.status === 'failed';
          const isReady = photo.status === 'ready' && Boolean(photo.developedDataUrl);
          const isRevealed = !isLocked && isReady && revealedIds.has(photo.id);
          const isFiltering = Boolean(filteringIds[photo.id]);
          const displayImage = filteredImages[photo.id];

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
              <div className="relative aspect-[3/4] w-full bg-[#090909] overflow-hidden">
                {isRevealed && displayImage ? (
                  <img
                    src={displayImage}
                    alt={`Pellicola EXP ${expNumber}`}
                    className="w-full h-full object-cover animate-film-reveal"
                  />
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
                                : 'Sviluppo chimico in corso...'}
                            </span>
                          </div>
                        </>
                      ) : !isReady ? (
                        <>
                          <div className="w-11 h-11 rounded-full bg-black/60 border border-[#ff7800]/40 flex items-center justify-center text-[#ff7800]">
                            <RefreshCw className="w-5 h-5 animate-spin" />
                          </div>
                          <p className="font-mono text-xs uppercase tracking-wider text-neutral-200">
                            Sviluppo chimico in corso...
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="w-12 h-12 rounded-full bg-[#ff7800]/20 border border-[#ff7800]/60 flex items-center justify-center text-[#ff7800]">
                            <Sparkles className="w-6 h-6" />
                          </div>
                          <p className="font-mono text-xs uppercase tracking-widest text-neutral-200">
                            Negativo Sviluppato
                          </p>
                          <button
                            type="button"
                            disabled={isFiltering}
                            onClick={() => handleRevealClick(photo)}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#ff7800] hover:bg-[#ff8c24] text-black font-mono font-bold text-xs uppercase tracking-widest shadow-[0_0_25px_rgba(255,120,0,0.4)] active:scale-95 transition-all disabled:opacity-60"
                          >
                            <Eye className="w-4 h-4" />
                            {isFiltering ? 'Stampa in corso...' : 'RIVELA FOTO'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Film Sprocket & Action Bar */}
              <div className="px-3 py-2.5 bg-[#0a0a0a] border-t border-neutral-800/80 flex items-center justify-between gap-2">
                {isRevealed ? (
                  <button
                    type="button"
                    onClick={() => handleDownload(photo, expNumber)}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-[#ff7800]/40 text-[#ff7800] font-mono font-semibold text-xs uppercase tracking-wider transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    Salva nel Rullino
                  </button>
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
