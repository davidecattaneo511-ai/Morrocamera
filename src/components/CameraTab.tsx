import { useEffect, useRef, useState } from 'react';
import { Camera, SwitchCamera, Upload, AlertCircle, Film, Zap } from 'lucide-react';
import { playShutterSound } from '../lib/shutterAudio';

interface CameraTabProps {
  shotCount: number;
  maxShots: number;
  onCapture: (dataUrl: string) => void;
  onOpenDarkroom: () => void;
}

const MAX_CAPTURE_DIM = 1600;

function resizeToJpegDataUrl(
  source: HTMLVideoElement | HTMLImageElement,
  srcWidth: number,
  srcHeight: number,
  mirrorHorizontal = false
): string {
  const scale = Math.min(1, MAX_CAPTURE_DIM / Math.max(srcWidth, srcHeight));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D non disponibile');
  }

  if (mirrorHorizontal) {
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
  }

  ctx.drawImage(source, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.9);
}

export function CameraTab({
  shotCount,
  maxShots,
  onCapture,
  onOpenDarkroom,
}: CameraTabProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);

  const isRollFull = shotCount >= maxShots;

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      setCameraReady(false);
      setCameraError(null);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }

      if (isRollFull) {
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('Fotocamera live non supportata da questo browser.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1920 },
            height: { ideal: 1440 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Accesso alla fotocamera non disponibile. Usa il pulsante qui sotto per scattare o caricare una foto.'
          );
        }
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [facingMode, isRollFull]);

  const triggerShutterEffects = () => {
    playShutterSound();
    setFlashKey((k) => k + 1);
  };

  const handleShutterClick = () => {
    if (isRollFull) return;
    const video = videoRef.current;
    if (!video || !cameraReady || isCapturing || video.videoWidth === 0) return;

    setIsCapturing(true);
    triggerShutterEffects();

    try {
      const dataUrl = resizeToJpegDataUrl(
        video,
        video.videoWidth,
        video.videoHeight,
        facingMode === 'user'
      );
      onCapture(dataUrl);
    } finally {
      setTimeout(() => setIsCapturing(false), 320);
    }
  };

  const handleFileFallback = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (isRollFull) {
      e.target.value = '';
      return;
    }
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        triggerShutterEffects();
        const dataUrl = resizeToJpegDataUrl(img, img.naturalWidth, img.naturalHeight, false);
        onCapture(dataUrl);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const toggleFacing = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const frameNumber = String(Math.min(shotCount + 1, maxShots)).padStart(2, '0');

  return (
    <div className="flex flex-col items-center w-full max-w-md mx-auto px-3.5 pt-3 pb-6">
      {/* Vintage Analog Camera Body Shell */}
      <div className="w-full rounded-3xl camera-leather border-2 border-neutral-700/80 shadow-[0_24px_60px_rgba(0,0,0,0.9)] overflow-hidden">
        {/* Metallic Camera Top Deck */}
        <div className="brushed-metal px-4 py-2.5 border-b border-neutral-700/70 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {/* Flash Ready LED */}
            <span
              className={`w-2.5 h-2.5 rounded-full border border-black/60 ${
                cameraReady && !isRollFull
                  ? 'bg-[#ff4d00] shadow-[0_0_8px_#ff4d00]'
                  : 'bg-neutral-700'
              }`}
            />
            <span className="font-mono text-[10px] tracking-[0.2em] uppercase text-neutral-300 flex items-center gap-1">
              <Zap className="w-3 h-3 text-[#ff7800]" />
              FLASH READY
            </span>
          </div>

          {/* Mechanical Exposure Counter Window */}
          <div className="px-2.5 py-0.5 rounded bg-[#070707] border border-neutral-700 shadow-inner flex items-center gap-1.5">
            <span className="font-mono text-[9px] text-neutral-500">EXP</span>
            <span className="font-mono text-xs font-bold tabular-nums text-[#ff7800]">
              {frameNumber}/{maxShots}
            </span>
          </div>
        </div>

        {/* Beveled Optical Viewfinder */}
        <div className="p-3">
          <div className="relative w-full aspect-[3/4] rounded-2xl overflow-hidden bg-[#0b0b0b] border-[3px] border-neutral-800 shadow-[inset_0_0_24px_rgba(0,0,0,0.9)]">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover transition-opacity duration-300 ${
                cameraReady && !isRollFull ? 'opacity-100' : 'opacity-0'
              } ${facingMode === 'user' ? '-scale-x-100' : ''}`}
            />

            {/* Roll Full Overlay (36/36) */}
            {isRollFull ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-4 bg-[#111111]">
                <div className="w-14 h-14 rounded-full bg-neutral-900 border border-[#ff7800]/50 flex items-center justify-center text-[#ff7800]">
                  <Film className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <p className="font-mono text-sm uppercase tracking-widest text-[#ff7800]">
                    Rullino Terminato ({shotCount}/{maxShots})
                  </p>
                  <p className="text-xs text-neutral-300 leading-relaxed max-w-xs">
                    Hai raggiunto il limite di {maxShots} foto nel rullino. Elimina uno scatto in
                    Camera Oscura per liberare spazio.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onOpenDarkroom}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#ff7800] hover:bg-[#ff8c24] text-black font-mono font-bold text-xs uppercase tracking-wider transition-colors"
                >
                  Vai in Camera Oscura
                </button>
              </div>
            ) : cameraError ? (
              /* Fallback overlay when live camera unavailable */
              <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center gap-4 bg-[#111111]">
                <div className="w-14 h-14 rounded-full bg-neutral-900 border border-neutral-800 flex items-center justify-center text-[#ff7800]">
                  <AlertCircle className="w-7 h-7" />
                </div>
                <p className="text-sm text-neutral-300 leading-relaxed max-w-xs">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#ff7800] hover:bg-[#ff8c24] text-black font-mono font-bold text-xs uppercase tracking-wider transition-colors"
                >
                  <Upload className="w-4 h-4" />
                  Scatta o Scegli Foto
                </button>
              </div>
            ) : !cameraReady ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-neutral-500 font-mono text-xs">
                <Camera className="w-6 h-6 animate-pulse text-[#ff7800]" />
                <span>ATTIVAZIONE MIRINO...</span>
              </div>
            ) : null}

            {/* Vintage Viewfinder Optical Markings */}
            <div className="pointer-events-none absolute inset-0 p-3.5 flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm border border-white/10 font-mono text-[10px] tracking-widest text-[#ff7800]">
                  35MM • F/2.8
                </span>
                <span className="px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm border border-white/10 font-mono text-[10px] tracking-widest text-neutral-300">
                  ISO 800
                </span>
              </div>

              {!isRollFull && (
                <div className="mx-auto w-16 h-16 relative opacity-60">
                  <span className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-[#ff7800]" />
                  <span className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-[#ff7800]" />
                  <span className="absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-[#ff7800]" />
                  <span className="absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-[#ff7800]" />
                  <span className="absolute inset-0 flex items-center justify-center text-[#ff7800]/60 text-xs font-mono">
                    +
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between text-[10px] font-mono text-neutral-300">
                <span className="px-2 py-0.5 rounded bg-black/60 border border-white/10">
                  POLAROID SEGRETA
                </span>
                <span className="px-2 py-0.5 rounded bg-black/60 border border-white/10 tabular-nums">
                  {facingMode === 'user' ? 'FRONT' : 'REAR'}
                </span>
              </div>
            </div>

            {/* White screen flash */}
            {flashKey > 0 && (
              <div
                key={flashKey}
                className="pointer-events-none absolute inset-0 bg-white animate-shutter-flash z-20"
              />
            )}
          </div>
        </div>

        {/* Lower Tactile Camera Controls */}
        <div className="brushed-metal border-t border-neutral-700/70 px-6 py-4 flex items-center justify-between">
          {/* Native fallback / Upload button */}
          <button
            type="button"
            disabled={isRollFull}
            onClick={() => fileInputRef.current?.click()}
            title="Carica foto o usa fotocamera nativa"
            className="flex flex-col items-center gap-1 text-neutral-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <span className="w-11 h-11 rounded-full bg-[#121212] border border-neutral-600 shadow-inner flex items-center justify-center active:scale-95 transition-transform">
              <Upload className="w-4 h-4" />
            </span>
            <span className="font-mono text-[9px] uppercase tracking-widest text-neutral-400">
              Carica
            </span>
          </button>

          {/* Ribbed Mechanical Shutter Button */}
          <button
            type="button"
            onClick={handleShutterClick}
            disabled={isRollFull || !cameraReady || isCapturing}
            aria-label="Scatta foto"
            className="group relative w-20 h-20 rounded-full p-1.5 bg-gradient-to-b from-neutral-400 via-neutral-600 to-neutral-800 border-2 border-neutral-500 shadow-[0_8px_24px_rgba(0,0,0,0.75)] disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all"
          >
            <span className="w-full h-full rounded-full bg-gradient-to-b from-[#ff8d1a] to-[#e65c00] group-hover:from-[#ff9a33] group-hover:to-[#ff6b00] flex items-center justify-center shadow-inner border-2 border-black/35">
              <span className="w-7 h-7 rounded-full border-2 border-black/25 bg-white/15" />
            </span>
          </button>

          {/* Switch Front/Rear Camera */}
          <button
            type="button"
            disabled={isRollFull}
            onClick={toggleFacing}
            title="Cambia fotocamera"
            className="flex flex-col items-center gap-1 text-neutral-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            <span className="w-11 h-11 rounded-full bg-[#121212] border border-neutral-600 shadow-inner flex items-center justify-center active:scale-95 transition-transform">
              <SwitchCamera className="w-4 h-4" />
            </span>
            <span className="font-mono text-[9px] uppercase tracking-widest text-neutral-400">
              Gira
            </span>
          </button>
        </div>
      </div>

      {/* Hidden native file/camera fallback input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileFallback}
        className="hidden"
      />
    </div>
  );
}
