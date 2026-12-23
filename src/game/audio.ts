const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private bufferUnlocked = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(enabled ? 0.85 : 0, this.ctx.currentTime);
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = this.enabled ? 0.85 : 0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;

    master.connect(compressor);
    compressor.connect(ctx.destination);

    // Pre-generate short white noise buffer for smash shatter effect
    const sampleRate = ctx.sampleRate || 44100;
    const length = Math.floor(sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.ctx = ctx;
    this.masterGain = master;
    this.noiseBuffer = buffer;
    return ctx;
  }

  public unlock(): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state !== 'running') {
      ctx.resume().catch(() => {
        // Retry on next user gesture
      });
    }

    // Play a 1-sample silent buffer once to reliably wake iOS Safari / WKWebView / Chromium WebView
    if (!this.bufferUnlocked) {
      try {
        const silent = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
        const src = ctx.createBufferSource();
        src.buffer = silent;
        src.connect(ctx.destination);
        src.start(0);
        this.bufferUnlocked = true;
      } catch {
        // Ignore if not supported yet
      }
    }
  }

  private ensureRunning(fn: () => void): void {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    if (ctx.state === 'running') {
      fn();
    } else {
      ctx
        .resume()
        .then(() => {
          if (this.enabled && this.ctx?.state === 'running') {
            fn();
          }
        })
        .catch(() => {
          // Audio blocked until next gesture
        });
    }
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
  ): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || ctx.state !== 'running') return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  private playNoiseBurst(duration: number, filterFreq: number, volume: number): void {
    const ctx = this.ctx;
    const master = this.masterGain;
    if (!ctx || !master || !this.noiseBuffer || ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.frequency.exponentialRampToValueAtTime(420, now + duration);
    filter.Q.value = 1.1;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playBounce(): void {
    this.ensureRunning(() => {
      this.playTone(580, 760, 0.065, 'sine', 0.2);
      this.playTone(1160, 960, 0.035, 'sine', 0.07);
    });
  }

  public playPass(combo: number): void {
    this.ensureRunning(() => {
      const idx = Math.min(Math.max(combo - 1, 0), PENTATONIC_HZ.length - 1);
      const freq = PENTATONIC_HZ[idx];
      this.playTone(freq, freq * 1.04, 0.17, 'triangle', 0.42);
      this.playTone(freq * 2, freq * 2.02, 0.1, 'sine', 0.14);
    });
  }

  public playSmash(): void {
    this.ensureRunning(() => {
      this.playTone(260, 58, 0.24, 'sawtooth', 0.45);
      this.playNoiseBurst(0.22, 1400, 0.42);
    });
  }

  public playGem(): void {
    this.ensureRunning(() => {
      this.playTone(987.77, 1479.98, 0.12, 'triangle', 0.38);
      this.playTone(1479.98, 1975.53, 0.14, 'sine', 0.32, 0.055);
    });
  }

  public playHazard(): void {
    this.ensureRunning(() => {
      this.playTone(240, 70, 0.36, 'sawtooth', 0.42);
      this.playTone(165, 55, 0.36, 'square', 0.25, 0.02);
    });
  }

  public playLevelClear(): void {
    this.ensureRunning(() => {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((n, i) => {
        this.playTone(n, n * 1.01, 0.28, 'triangle', 0.42, i * 0.085);
      });
    });
  }

  public playClick(): void {
    this.ensureRunning(() => {
      this.playTone(680, 460, 0.055, 'triangle', 0.26);
    });
  }
}
