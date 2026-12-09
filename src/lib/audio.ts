/**
 * Zero-dependency Web Audio API procedural SFX engine (0 KB audio downloads).
 * Tailored for outdoor campus mobile 4G/5G and iOS/Android gesture-unlock rules.
 */

const MUTE_KEY = 'polar_village_audio_muted';

class PolarAudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private muted = false;

  constructor() {
    try {
      this.muted = localStorage.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
  }

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.36;
        this.master.connect(this.ctx.destination);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  unlock(): void {
    this.ensureCtx();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(next: boolean): boolean {
    this.muted = next;
    try {
      localStorage.setItem(MUTE_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
    return this.muted;
  }

  playTick(): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.038);
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.044);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** Wooden crate slide + thud for 逃 R1.1 塵封倉庫 */
  playWoodSlide(): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const now = c.currentTime;
    // Short filtered noise burst
    const bufSize = Math.floor(c.sampleRate * 0.07);
    const buf = c.createBuffer(1, bufSize, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / bufSize);
    const noise = c.createBufferSource();
    noise.buffer = buf;
    const bp = c.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 420;
    bp.Q.value = 1.4;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.35, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(this.master);
    noise.start(now);

    // Low wooden thud
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(55, now + 0.055);
    g.gain.setValueAtTime(0.36, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  /** Pressurized fuel hiss + brass clunk for 逃 R1.2 結霜油泵 */
  playValveHiss(): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const now = c.currentTime;
    const bufSize = Math.floor(c.sampleRate * 0.16);
    const buf = c.createBuffer(1, bufSize, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufSize) * Math.PI);
    const noise = c.createBufferSource();
    noise.buffer = buf;
    const hp = c.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1650;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.24, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.155);
    noise.connect(hp);
    hp.connect(ng);
    ng.connect(this.master);
    noise.start(now);

    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(840, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.025);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.035);
  }

  /** Punch card pass/fail for 願 R3.1 星願圖靈機 */
  playPunch(passed: boolean): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    if (passed) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, now);
      osc.frequency.setValueAtTime(880, now + 0.06);
      g.gain.setValueAtTime(0.35, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.22);
    } else {
      osc.type = 'square';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.linearRampToValueAtTime(155, now + 0.14);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g);
      g.connect(this.master);
      osc.start(now);
      osc.stop(now + 0.18);
    }
  }

  /** Crisp stone/wood chess capture clack for 西洋棋 / 中國象棋 */
  playChessCapture(): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playError(highPitch = false): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const filt = c.createBiquadFilter();
    const g = c.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(highPitch ? 300 : 210, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.25);
    filt.type = 'lowpass';
    filt.frequency.value = highPitch ? 1050 : 750;
    g.gain.setValueAtTime(0.44, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    osc.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.29);
  }

  playWarningTick(): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  playTwistReveal(): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const base = c.currentTime;
    [220, 277.18, 329.63, 440].forEach((freq, i) => {
      const t = base + i * 0.11;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sawtooth';
      const filt = c.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = 950;
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      osc.connect(filt);
      filt.connect(g);
      g.connect(this.master!);
      osc.start(t);
      osc.stop(t + 0.58);
    });
  }

  playVictory(): void {
    const c = this.ensureCtx();
    if (!c || !this.master) return;
    const base = c.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = base + i * 0.095;
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = i === 3 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.36, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
      osc.connect(g);
      g.connect(this.master!);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }
}

export const audioFX = new PolarAudioEngine();
