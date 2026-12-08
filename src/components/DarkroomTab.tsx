import { useEffect, useRef, useState } from 'react';
import {
  Download,
  Film,
  Lock,
  RefreshCw,
  Trash2,
  AlertTriangle,
  Frame,
  Share2,
  Unlock,
  Smartphone,
} from 'lucide-react';
import type { PhotoRecord } from '../lib/db';
import { applyKodakGoldFilter } from '../lib/filmFilter';
import { playUnlockSound } from '../lib/shutterAudio';

interface DarkroomTabProps {
  photos: PhotoRecord[];
  maxShots: number;
  onRetry: (photoId: string) => void;
  onDelete: (photoId: string) => void;
  onNotify: (msg: string) => void;
}

const POLAROID_PREF_KEY = 'pellicola_polaroid_frame_v1';
const UNLOCKED_IDS_KEY = 'pellicola_unlocked_ids_v1';
const POLAROID_DEVELOP_DURATION_MS = 30 * 1000;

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

function readUnlockedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(UNLOCKED_IDS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function saveUnlockedIds(ids: Set<string>): void {
  try {
    localStorage.setItem(UNLOCKED_IDS_KEY, JSON.stringify([...ids]));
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

async function requestMotionPermissionIfNeeded(): Promise<void> {
  try {
    const DME = window.DeviceMotionEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DME?.requestPermission === 'function') {
      await DME.requestPermission();
    }
    const DOE = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof DOE?.requestPermission === 'function') {
      await DOE.requestPermission();
    }
  } catch {
    // Permission declined or unsupported; normal 30s reveal still works smoothly
  }
}

export function DarkroomTab({
  photos,
  maxShots,
  onRetry,
  onDelete,
  onNotify,
}: DarkroomTabProps) {
  const [now, setNow] = useState(() => Date.now());
  const [polaroidFrame, setPolaroidFrame] = useState<boolean>(() => readPolaroidPref());

  // Fully completed (100%) Polaroids persisted in localStorage
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => readUnlockedIds());
  // Actively developing Polaroids (0 -> 1 over 30s, accelerated by gyro/motion shake)
  const [developingProgress, setDevelopingProgress] = useState<Record<string, number>>({});
  const [shakeBoostFlash, setShakeBoostFlash] = useState(false);

  // Algorithmic vintage-filtered preview images (frame-less, so white Polaroid border stays crisp around black reveal)
  const [vintageImages, setVintageImages] = useState<Record<string, string>>({});
  const [filteringIds, setFilteringIds] = useState<Record<string, boolean>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const lastShakeAtRef = useRef(0);
  const lastOrientationRef = useRef<{ alpha: number; beta: number; gamma: number } | null>(
    null
  );
  const lastAccelRef = useRef<{ x: number; y: number; z: number } | null>(null);

  const isMobileDevice =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const canNativeShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';

  // Live 1s countdown clock for locked frames
  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Automatically apply algorithmic vintage grain + bloom + vintage lights AFTER AI generation finishes
  useEffect(() => {
    photos.forEach((photo) => {
      if (
        photo.status === 'ready' &&
        photo.developedDataUrl &&
        !vintageImages[photo.id] &&
        !filteringIds[photo.id]
      ) {
        setFilteringIds((prev) => ({ ...prev, [photo.id]: true }));
        applyKodakGoldFilter(photo.developedDataUrl, { polaroidFrame: false })
          .then((filtered) => {
            setVintageImages((prev) => ({ ...prev, [photo.id]: filtered }));
          })
          .catch(() => {
            if (photo.developedDataUrl) {
              setVintageImages((prev) => ({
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
  }, [photos, vintageImages, filteringIds]);

  const activeDevelopingIds = Object.keys(developingProgress).filter(
    (id) => developingProgress[id] < 1 && !completedIds.has(id)
  );
  const hasActiveDeveloping = activeDevelopingIds.length > 0;

  // Base 30-second Polaroid chemical reveal progression (from black 0 -> 1)
  useEffect(() => {
    if (!hasActiveDeveloping) return;

    const tickMs = 100;
    const step = tickMs / POLAROID_DEVELOP_DURATION_MS;

    const timer = setInterval(() => {
      setDevelopingProgress((prev) => {
        let changed = false;
        const next: Record<string, number> = { ...prev };
        const newlyCompleted: string[] = [];

        for (const id of Object.keys(next)) {
          if (next[id] < 1) {
            changed = true;
            const updated = Math.min(1, next[id] + step);
            next[id] = updated;
            if (updated >= 1) {
              newlyCompleted.push(id);
            }
          }
        }

        if (newlyCompleted.length > 0) {
          setCompletedIds((prevCompleted) => {
            const merged = new Set(prevCompleted);
            newlyCompleted.forEach((id) => merged.add(id));
            saveUnlockedIds(merged);
            return merged;
          });
        }

        return changed ? next : prev;
      });
    }, tickMs);

    return () => clearInterval(timer);
  }, [hasActiveDeveloping]);

  const applyShakeBoost = () => {
    const timestamp = Date.now();
    if (timestamp - lastShakeAtRef.current < 150) return;
    lastShakeAtRef.current = timestamp;

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(15);
    }

    setShakeBoostFlash(true);
    setTimeout(() => setShakeBoostFlash(false), 260);

    setDevelopingProgress((prev) => {
      const next: Record<string, number> = { ...prev };
      const newlyCompleted: string[] = [];

      for (const id of Object.keys(next)) {
        if (next[id] < 1) {
          const updated = Math.min(1, next[id] + 0.045);
          next[id] = updated;
          if (updated >= 1) {
            newlyCompleted.push(id);
          }
        }
      }

      if (newlyCompleted.length > 0) {
        setCompletedIds((prevCompleted) => {
          const merged = new Set(prevCompleted);
          newlyCompleted.forEach((id) => merged.add(id));
          saveUnlockedIds(merged);
          return merged;
        });
      }

      return next;
    });
  };

  // Gyroscope (rotationRate / deviceorientation) & Accelerometer shake listener during 30s reveal
  useEffect(() => {
    if (!hasActiveDeveloping) {
      lastOrientationRef.current = null;
      lastAccelRef.current = null;
      return;
    }

    const handleDeviceMotion = (event: DeviceMotionEvent) => {
      // 1. Gyroscope angular velocity (deg/s)
      const rot = event.rotationRate;
      if (rot) {
        const rotMagnitude =
          Math.abs(rot.alpha ?? 0) +
          Math.abs(rot.beta ?? 0) +
          Math.abs(rot.gamma ?? 0);
        if (rotMagnitude > 110) {
          applyShakeBoost();
          return;
        }
      }

      // 2. Accelerometer delta
      const acc = event.acceleration ?? event.accelerationIncludingGravity;
      if (acc && acc.x !== null && acc.y !== null && acc.z !== null) {
        const prev = lastAccelRef.current;
        if (prev) {
          const delta =
            Math.abs(acc.x - prev.x) +
            Math.abs(acc.y - prev.y) +
            Math.abs(acc.z - prev.z);
          if (delta > 6.5) {
            applyShakeBoost();
          }
        }
        lastAccelRef.current = { x: acc.x, y: acc.y, z: acc.z };
      }
    };

    const handleDeviceOrientation = (event: DeviceOrientationEvent) => {
      if (event.alpha === null || event.beta === null || event.gamma === null) return;
      const prev = lastOrientationRef.current;
      if (prev) {
        const dAlpha = Math.abs(event.alpha - prev.alpha);
        const dBeta = Math.abs(event.beta - prev.beta);
        const dGamma = Math.abs(event.gamma - prev.gamma);
        // Handle 360->0 wrap on alpha gently
        const wrappedAlpha = dAlpha > 180 ? 360 - dAlpha : dAlpha;
        if (wrappedAlpha + dBeta + dGamma > 14) {
          applyShakeBoost();
        }
      }
      lastOrientationRef.current = {
        alpha: event.alpha,
        beta: event.beta,
        gamma: event.gamma,
      };
    };

    window.addEventListener('devicemotion', handleDeviceMotion);
    window.addEventListener('deviceorientation', handleDeviceOrientation);

    return () => {
      window.removeEventListener('devicemotion', handleDeviceMotion);
      window.removeEventListener('deviceorientation', handleDeviceOrientation);
    };
  }, [hasActiveDeveloping]);

  const togglePolaroidFrame = () => {
    setPolaroidFrame((prev) => {
      const next = !prev;
      savePolaroidPref(next);
      return next;
    });
  };

  const handleUnlockPolaroid = async (photo: PhotoRecord) => {
    await requestMotionPermissionIfNeeded();
    playUnlockSound();
    setDevelopingProgress((prev) => ({
      ...prev,
      [photo.id]: 0.01,
    }));
  };

  const buildExportDataUrl = async (
    photo: PhotoRecord,
    expNumber: string
  ): Promise<string | null> => {
    if (!photo.developedDataUrl) return null;
    if (!polaroidFrame && vintageImages[photo.id]) {
      return vintageImages[photo.id];
    }
    const dateStr = new Date(photo.createdAt).toLocaleDateString('it-IT', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
    });
    return applyKodakGoldFilter(photo.developedDataUrl, {
      polaroidFrame,
      caption: `PELLICOLA SEGRETA • EXP ${expNumber} • ${dateStr}`,
    });
  };

  const triggerFileDownload = (dataUrl: string, filename: string) => {
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSaveToGallery = async (photo: PhotoRecord, expNumber: string) => {
    setSavingId(photo.id);
    try {
      const exportUrl = await buildExportDataUrl(photo, expNumber);
      if (!exportUrl) return;

      const filename = `pellicola-segreta-EXP${expNumber}${
        polaroidFrame ? '-polaroid' : ''
      }.jpg`;

      // On mobile (iOS/Android), Web Share API lets the user tap "Salva immagine" directly into Camera Roll / Gallery
      if (isMobileDevice && canNativeShare) {
        const blob = dataUrlToBlob(exportUrl);
        const file = new File([blob], filename, { type: 'image/jpeg' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `Pellicola Segreta EXP ${expNumber}`,
          });
          return;
        }
      }

      triggerFileDownload(exportUrl, filename);
      onNotify('Foto salvata nei download!');
    } catch {
      // User cancelled share or fallback to direct download
    } finally {
      setSavingId(null);
    }
  };

  const handleDirectDownload = async (photo: PhotoRecord, expNumber: string) => {
    setSavingId(photo.id);
    try {
      const exportUrl = await buildExportDataUrl(photo, expNumber);
      if (!exportUrl) return;
      const filename = `pellicola-segreta-EXP${expNumber}${
        polaroidFrame ? '-polaroid' : ''
      }.jpg`;
      triggerFileDownload(exportUrl, filename);
      onNotify('File JPG scaricato!');
    } finally {
      setSavingId(null);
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
            Torna nella scheda Fotocamera per scattare la prima foto. Dopo 1 minuto potrai
            sbloccarla e scuotere il telefono per svilupparla come una vera Polaroid.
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
          const vintagePreview = vintageImages[photo.id];
          const attemptLabel = `tentativo ${photo.attempts ?? 1}/3`;

          const isCompleted = completedIds.has(photo.id);
          const devProgress = isCompleted ? 1 : (developingProgress[photo.id] ?? 0);
          const isActivelyDeveloping = !isCompleted && devProgress > 0 && devProgress < 1;
          const isUnlockedAndVisible = !isLocked && isReady && (isCompleted || devProgress > 0);
          const canUnlockNow = !isLocked && isReady && !isUnlockedAndVisible;

          const dateLabel = new Date(photo.createdAt).toLocaleDateString('it-IT', {
            day: '2-digit',
            month: '2-digit',
            year: '2-digit',
          });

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
                className={`relative w-full overflow-hidden ${
                  isUnlockedAndVisible && polaroidFrame
                    ? 'p-3.5 bg-[#1b1917]'
                    : 'aspect-[3/4] bg-[#090909]'
                }`}
              >
                {isUnlockedAndVisible && vintagePreview ? (
                  <div
                    className={
                      polaroidFrame
                        ? 'polaroid-paper p-3 pb-5 rounded-sm shadow-[0_12px_30px_rgba(0,0,0,0.65)] border border-black/10'
                        : 'relative w-full h-full'
                    }
                  >
                    {/* Pure chemical black Polaroid window -> image emerges slowly from black */}
                    <div className="relative aspect-[3/4] w-full bg-[#060605] overflow-hidden border border-black/20">
                      <img
                        src={vintagePreview}
                        alt={`Pellicola EXP ${expNumber}`}
                        style={{
                          opacity: devProgress,
                          filter:
                            devProgress >= 1
                              ? 'none'
                              : `brightness(${0.18 + 0.82 * devProgress}) contrast(${
                                  0.75 + 0.25 * devProgress
                                }) saturate(${0.15 + 0.85 * devProgress}) blur(${
                                  (1 - devProgress) * 5
                                }px)`,
                          transition: 'opacity 120ms linear, filter 120ms linear',
                        }}
                        className="w-full h-full object-cover"
                      />

                      {isActivelyDeveloping && (
                        <div className="absolute inset-x-0 bottom-2.5 px-2.5 flex flex-col items-center gap-1.5 pointer-events-auto">
                          <div className="w-full max-w-[220px] px-3 py-1.5 rounded-xl bg-black/75 backdrop-blur-sm border border-[#ff7800]/40 text-center space-y-1">
                            <div className="flex items-center justify-between text-[10px] font-mono">
                              <span className="text-neutral-200 flex items-center gap-1">
                                <Smartphone
                                  className={`w-3 h-3 ${
                                    shakeBoostFlash
                                      ? 'text-[#ff7800] scale-125'
                                      : 'text-[#ff7800]'
                                  } transition-transform`}
                                />
                                {shakeBoostFlash ? 'Scuotimento +!' : 'Scuoti per velocizzare'}
                              </span>
                              <span className="text-[#ff7800] font-bold tabular-nums">
                                {Math.round(devProgress * 100)}%
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-neutral-800 overflow-hidden">
                              <div
                                className="h-full bg-[#ff7800] transition-all duration-100"
                                style={{ width: `${Math.round(devProgress * 100)}%` }}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={applyShakeBoost}
                            className="px-2.5 py-0.5 rounded-full bg-black/70 border border-white/15 font-mono text-[10px] text-neutral-300 hover:text-white"
                          >
                            Agita Polaroid
                          </button>
                        </div>
                      )}
                    </div>

                    {polaroidFrame && (
                      <div className="pt-3.5 pb-1 text-center">
                        <p className="font-mono text-[11px] font-semibold tracking-wider text-[#2a2520]/80">
                          PELLICOLA SEGRETA • EXP {expNumber} • {dateLabel}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  /* Heavily blurred darkroom negative preview — NEVER exposes developedDataUrl before unlock */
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
                                ? 'Pronta • attendi lo sblocco'
                                : `Generazione (${attemptLabel})...`}
                            </span>
                          </div>
                        </>
                      ) : canUnlockNow ? (
                        <>
                          <div className="w-12 h-12 rounded-full bg-[#ff7800]/20 border border-[#ff7800]/60 flex items-center justify-center text-[#ff7800]">
                            <Unlock className="w-6 h-6" />
                          </div>
                          <p className="font-mono text-xs uppercase tracking-widest text-neutral-200">
                            Pellicola Pronta
                          </p>
                          <button
                            type="button"
                            onClick={() => handleUnlockPolaroid(photo)}
                            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#ff7800] hover:bg-[#ff8c24] text-black font-mono font-bold text-xs uppercase tracking-widest shadow-[0_0_25px_rgba(255,120,0,0.4)] active:scale-95 transition-all"
                          >
                            <Unlock className="w-4 h-4" />
                            Sblocca Polaroid
                          </button>
                        </>
                      ) : (
                        <>
                          <div className="w-11 h-11 rounded-full bg-black/60 border border-[#ff7800]/40 flex items-center justify-center text-[#ff7800]">
                            <RefreshCw className="w-5 h-5 animate-spin" />
                          </div>
                          <p className="font-mono text-xs uppercase tracking-wider text-neutral-200">
                            {isReady
                              ? 'Applicazione filtro vintage...'
                              : `Generazione (${attemptLabel})...`}
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Bottom Film Sprocket & Save to Gallery Bar */}
              <div className="px-3 py-2.5 bg-[#0a0a0a] border-t border-neutral-800/80 flex items-center justify-between gap-2">
                {isUnlockedAndVisible && devProgress >= 1 ? (
                  <>
                    <button
                      type="button"
                      disabled={savingId === photo.id}
                      onClick={() => handleSaveToGallery(photo, expNumber)}
                      className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-[#ff7800]/50 text-[#ff7800] font-mono font-semibold text-xs uppercase tracking-wider transition-colors disabled:opacity-50"
                    >
                      {isMobileDevice && canNativeShare ? (
                        <Share2 className="w-4 h-4" />
                      ) : (
                        <Download className="w-4 h-4" />
                      )}
                      {savingId === photo.id
                        ? 'Preparazione...'
                        : 'Salva in Galleria'}
                    </button>

                    {isMobileDevice && canNativeShare && (
                      <button
                        type="button"
                        disabled={savingId === photo.id}
                        onClick={() => handleDirectDownload(photo, expNumber)}
                        title="Scarica file JPG"
                        aria-label={`Scarica file EXP ${expNumber}`}
                        className="px-3 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-300 transition-colors disabled:opacity-50"
                      >
                        <Download className="w-4 h-4" />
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
