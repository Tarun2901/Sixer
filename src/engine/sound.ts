import type { BallRuns } from '../types';

export const MUTE_STORAGE_KEY = 'sixer_muted_v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    this.muted = this.readMutedPref();
  }

  private readMutedPref(): boolean {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return false;
      return window.localStorage.getItem(MUTE_STORAGE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public syncFromStorage(): boolean {
    this.muted = this.readMutedPref();
    return this.muted;
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(MUTE_STORAGE_KEY, String(mute));
      }
    } catch {
      // Ignore storage errors
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, durationSeconds: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.max(1, Math.floor(sampleRate * durationSeconds));
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  /**
   * Crisp willow bat thwack with deeper resonance and higher energy for 4s and 6s.
   */
  public playBatThwack(runs: Exclude<BallRuns, 0>): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const isBoundary = runs >= 4;
    const isSix = runs === 6;

    // 1. Woody low-mid thump
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isSix ? 165 : isBoundary ? 185 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isSix ? 48 : 65, now + (isSix ? 0.14 : 0.09));

    oscGain.gain.setValueAtTime(isSix ? 0.55 : isBoundary ? 0.44 : 0.3, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (isSix ? 0.16 : 0.11));

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);

    // 2. Crisp willow crack transient
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.08);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isSix ? 2400 : isBoundary ? 2100 : 1850, now);
    filter.Q.setValueAtTime(2.2, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(isSix ? 0.52 : isBoundary ? 0.42 : 0.28, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.08);
  }

  /**
   * Stadium crowd swell scaled dynamically to runs scored.
   */
  public playCrowdSwell(runs: Exclude<BallRuns, 0>): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.12;
    const duration = runs === 6 ? 1.9 : runs === 4 ? 1.35 : runs === 3 ? 0.9 : 0.65;
    const peakGain = runs === 6 ? 0.34 : runs === 4 ? 0.25 : runs === 3 ? 0.16 : 0.1;

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, duration);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'bandpass';
    lowpass.frequency.setValueAtTime(runs >= 4 ? 900 : 700, now);
    lowpass.frequency.linearRampToValueAtTime(runs === 6 ? 1450 : 1050, now + duration * 0.4);
    lowpass.Q.setValueAtTime(0.85, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + duration * 0.22);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    noise.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + duration + 0.05);

    // Subtle victorious stadium chime for 6s
    if (runs === 6) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const chimeGain = ctx.createGain();
        const t = now + idx * 0.075;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        chimeGain.gain.setValueAtTime(0.001, t);
        chimeGain.gain.linearRampToValueAtTime(0.085, t + 0.02);
        chimeGain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
        osc.connect(chimeGain);
        chimeGain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.48);
      });
    }
  }

  /**
   * Stumps rattling & bails flying on 0 / Wicket.
   */
  public playWicketRattle(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const impacts = [
      { offset: 0, freq: 420, gain: 0.34 },
      { offset: 0.045, freq: 590, gain: 0.28 },
      { offset: 0.095, freq: 310, gain: 0.24 },
    ];

    for (const hit of impacts) {
      const t = now + hit.offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(hit.freq, t);
      osc.frequency.exponentialRampToValueAtTime(hit.freq * 0.45, t + 0.07);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1400, t);

      g.gain.setValueAtTime(hit.gain, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);

      osc.connect(filter);
      filter.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.09);
    }

    // Crowd groan
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.7);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now + 0.08);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now + 0.08);
    nGain.gain.linearRampToValueAtTime(0.11, now + 0.22);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now + 0.08);
    noise.stop(now + 0.8);
  }

  /**
   * Subtle shot-clock tick during final 5 seconds.
   */
  public playTimerTick(urgent: boolean = false): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 1080 : 880, now);
    g.gain.setValueAtTime(urgent ? 0.08 : 0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /**
   * Soft muted tap on unrecognized or invalid input.
   */
  public playErrorBuzz(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(115, now + 0.11);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(450, now);

    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /**
   * Soft rising air whoosh during reward card anticipation.
   */
  public playCardWhoosh(): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, 0.9);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(220, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.85);
    filter.Q.setValueAtTime(2.5, now);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(0.18, now + 0.55);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.88);

    noise.connect(filter);
    filter.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.9);
  }

  /**
   * Crisp willow crack + harmonic shimmer on card flip.
   */
  public playCardRevealCrack(tier: 'bronze' | 'silver' | 'gold' | 'icon'): void {
    const ctx = this.getContext();
    if (!ctx) return;

    this.playBatThwack(tier === 'icon' || tier === 'gold' ? 6 : 4);
    const now = ctx.currentTime;
    const freqs =
      tier === 'icon'
        ? [523.25, 659.25, 783.99, 1046.5]
        : tier === 'gold'
          ? [440, 554.37, 659.25]
          : tier === 'silver'
            ? [392, 493.88]
            : [329.63, 392];

    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      const t0 = now + idx * 0.05;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.08, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.45);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.48);
    });
  }
}

export const soundEngine = new SoundEngine();
