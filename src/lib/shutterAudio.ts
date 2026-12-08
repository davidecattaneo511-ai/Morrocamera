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
 * Synthesizes a tactile mechanical vintage camera shutter click followed by
 * a short retro film-advance / Polaroid roller whir using the Web Audio API.
 */
export function playShutterSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;

  // 1. Crisp mechanical shutter leaf snap
  const duration = 0.07;
  const sampleCount = Math.floor(ctx.sampleRate * duration);
  const noiseBuffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const channel = noiseBuffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    const env = Math.exp((-i / sampleCount) * 7.5);
    channel[i] = (Math.random() * 2 - 1) * env;
  }

  const noiseSource = ctx.createBufferSource();
  noiseSource.buffer = noiseBuffer;

  const bandpass = ctx.createBiquadFilter();
  bandpass.type = 'bandpass';
  bandpass.frequency.setValueAtTime(2400, now);
  bandpass.Q.setValueAtTime(1.3, now);

  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.75, now);
  noiseGain.gain.exponentialRampToValueAtTime(0.01, now + duration);

  noiseSource.connect(bandpass);
  bandpass.connect(noiseGain);
  noiseGain.connect(ctx.destination);
  noiseSource.start(now);

  // 2. Heavy camera body thud
  const osc = ctx.createOscillator();
  const oscGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(260, now);
  osc.frequency.exponentialRampToValueAtTime(68, now + 0.05);

  oscGain.gain.setValueAtTime(0.45, now);
  oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

  osc.connect(oscGain);
  oscGain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.06);

  // 3. Secondary metallic leaf return click ~36ms later
  const clickOsc = ctx.createOscillator();
  const clickGain = ctx.createGain();
  clickOsc.type = 'sine';
  clickOsc.frequency.setValueAtTime(1550, now + 0.036);
  clickOsc.frequency.exponentialRampToValueAtTime(440, now + 0.056);

  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.setValueAtTime(0.25, now + 0.036);
  clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.062);

  clickOsc.connect(clickGain);
  clickGain.connect(ctx.destination);
  clickOsc.start(now + 0.034);
  clickOsc.stop(now + 0.065);

  // 4. Brief retro mechanical Polaroid roller / film wind whir (80ms - 250ms)
  const motorOsc = ctx.createOscillator();
  const motorGain = ctx.createGain();
  motorOsc.type = 'sawtooth';
  motorOsc.frequency.setValueAtTime(115, now + 0.08);
  motorOsc.frequency.linearRampToValueAtTime(148, now + 0.23);

  const motorFilter = ctx.createBiquadFilter();
  motorFilter.type = 'lowpass';
  motorFilter.frequency.setValueAtTime(520, now + 0.08);

  motorGain.gain.setValueAtTime(0.0001, now);
  motorGain.gain.linearRampToValueAtTime(0.08, now + 0.1);
  motorGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

  motorOsc.connect(motorFilter);
  motorFilter.connect(motorGain);
  motorGain.connect(ctx.destination);
  motorOsc.start(now + 0.08);
  motorOsc.stop(now + 0.26);
}

/**
 * Plays a mechanical Polaroid ejection / latch unlock sound when unlocking a frame.
 */
export function playUnlockSound(): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(135, now);
  osc.frequency.linearRampToValueAtTime(175, now + 0.22);

  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(640, now);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

  osc.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.25);
}
