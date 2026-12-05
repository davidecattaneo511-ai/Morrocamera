import { useEffect, useRef, useState } from 'react';
import { Camera, SwitchCamera, Upload, AlertCircle } from 'lucide-react';
import { playShutterSound } from '../lib/shutterAudio';

interface CameraTabProps {
  shotCount: number;
  onCapture: (dataUrl: string) => void;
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

export function CameraTab({ shotCount, onCapture }: CameraTabProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [isCapturing, setIsCapturing] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function startCamera() {
      setCameraReady(false);
      setCameraError(null);

      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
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
  }, [facingMode]);

  const triggerShutterEffects = () => {
    playShutterSound();
    setFlashKey((k) => k + 1);
  };

  const handleShutterClick = () => {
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
      setTimeout(() => setIsCapturing(false), 300);
    }
  };

  const handleFileFallback = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const frameNumber = String(shotCount + 1).padStart(2, '0');

  return (
    <div className="flex flex-col items-center w-full max-w-md mx-auto px-4 pt-3 pb-6 gap-4">
      {/* Viewfinder Housing */}
      <div className="relative w-full aspect-[3/4] rounded-2xl overflow-hidden bg-[#121212] border-2 border-neutral-800 shadow-[0_20px_50px_rgba(0,0,0,0.85)]">
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            cameraReady ? 'opacity-100' : 'opacity-0'
          } ${facingMode === 'user' ? '-scale-x-100' : ''}`}
        />

        {/* Fallback overlay when live camera unavailable */}
        {cameraError && (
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
        )}

        {/* Loading camera state */}
        {!cameraReady && !cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-neutral-500 font-mono text-xs">
            <Camera className="w-6 h-6 animate-pulse text-[#ff7800]" />
            <span>ATTIVAZIONE MIRINO...</span>
          </div>
        )}

        {/* Retro optical viewfinder framing overlays */}
        <div className="pointer-events-none absolute inset-0 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm border border-white/10 font-mono text-[11px] tracking-widest text-[#ff7800]">
              EXP {frameNumber}
            </span>
            <span className="px-2 py-0.5 rounded bg-black/60 backdrop-blur-sm border border-white/10 font-mono text-[10px] tracking-widest text-neutral-300">
              GOLD 400 • 35MM
            </span>
          </div>

          {/* Center reticle */}
          <div className="mx-auto w-14 h-14 relative opacity-55">
            <span className="absolute top-0 left-0 w-3 h-3 border-t-2 border-l-2 border-[#ff7800]" />
            <span className="absolute top-0 right-0 w-3 h-3 border-t-2 border-r-2 border-[#ff7800]" />
            <span className="absolute bottom-0 left-0 w-3 h-3 border-b-2 border-l-2 border-[#ff7800]" />
            <span className="absolute bottom-0 right-0 w-3 h-3 border-b-2 border-r-2 border-[#ff7800]" />
          </div>

          <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
            <span className="px-2 py-0.5 rounded bg-black/55">SVILUPPO SEGRETO</span>
            <span className="px-2 py-0.5 rounded bg-black/55 tabular-nums">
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

      {/* Hidden native file/camera fallback input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileFallback}
        className="hidden"
      />

      {/* Tactile Disposable Camera Controls */}
      <div className="w-full flex items-center justify-between px-4 pt-1">
        {/* Native fallback / Upload button */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title="Carica foto o usa fotocamera nativa"
          className="flex flex-col items-center gap-1 text-neutral-400 hover:text-white transition-colors"
        >
          <span className="w-12 h-12 rounded-full bg-[#181818] border border-neutral-800 flex items-center justify-center active:scale-95 transition-transform">
            <Upload className="w-5 h-5" />
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider">Rullino</span>
        </button>

        {/* Shutter button */}
        <button
          type="button"
          onClick={handleShutterClick}
          disabled={!cameraReady || isCapturing}
          aria-label="Scatta foto"
          className="group relative w-20 h-20 rounded-full p-1.5 bg-gradient-to-b from-neutral-700 to-neutral-900 border border-neutral-600 shadow-[0_8px_25px_rgba(255,120,0,0.25)] disabled:opacity-40 disabled:cursor-not-allowed active:scale-95 transition-all"
        >
          <span className="w-full h-full rounded-full bg-[#ff7800] group-hover:bg-[#ff8a20] flex items-center justify-center shadow-inner border-2 border-black/30">
            <span className="w-7 h-7 rounded-full border-2 border-black/25 bg-white/15" />
          </span>
        </button>

        {/* Switch Front/Rear Camera */}
        <button
          type="button"
          onClick={toggleFacing}
          title="Cambia fotocamera"
          className="flex flex-col items-center gap-1 text-neutral-400 hover:text-white transition-colors"
        >
          <span className="w-12 h-12 rounded-full bg-[#181818] border border-neutral-800 flex items-center justify-center active:scale-95 transition-transform">
            <SwitchCamera className="w-5 h-5" />
          </span>
          <span className="font-mono text-[10px] uppercase tracking-wider">Gira</span>
        </button>
      </div>
    </div>
  );
}
