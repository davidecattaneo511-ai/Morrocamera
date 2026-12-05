let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Synthesizes a tactile mechanical disposable-camera shutter click
 * using the Web Audio API (no external audio assets required).
 */
export function playShutterSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // 1. Short crisp noise burst for the shutter leaf snap
  const duration = 0.065;
  const sampleCount = Math.floor(ctx.sampleRate * duration);
  const noiseBuffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const channel = noiseBuffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    const env = Math.exp((-i / sampleCount) * 8);
    channel[i] = (Math.random() * 2 - 1) * env;
  }

  const noiseSource = ctx.createBufferSource();
  noiseSource.buffer = noiseBuffer;

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.setValueAtTime(2200, now);
  bandpass.Q.setValueAtTime(1.4, now);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.65, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.01, now + duration);

  noiseSource.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noiseSource.start(now);

  // 2. Low mechanical body thud + spring return click
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(240, now);
  osc.frequency.exponentialRampToValueAtTime(75, now + 0.045);

  oscGain.gain.setValueAtTime(0.4, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.055);

  // 3. Secondary faint leaf return click ~32ms later
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = 'sine';
  clickOsc.frequency.setValueAtTime(1450, now + 0.032);
  clickOsc.frequency.exponentialRampToValueAtTime(420, now + 0.052);

  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.setValueAtTime(0.22, now + 0.032);
  clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);

  clickOsc.connect(clickGain);
  clickGain.connect(ctx.destination);
  clickOsc.start(now + 0.03);
  clickOsc.stop(now + 0.06);
}
