/**
 * Procedural sound engine (Web Audio). No audio files => tiny bundle.
 * Sounds: dice shake/roll, dice landing clacks, checker pick/place, bear off,
 * UI click, win/lose jingles. Supports mute and global pause (ads / tab hidden).
 */
class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  enabled = true;
  private pausedByVisibility = false;

  private ensure(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 1;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended' && !this.pausedByVisibility) this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  /** Call from a user gesture to unlock audio on iOS. */
  unlock() {
    this.ensure();
  }

  setEnabled(v: boolean) {
    this.enabled = v;
    if (!v && this.ctx) this.ctx.suspend().catch(() => {});
    else if (v && this.ctx && !this.pausedByVisibility) this.ctx.resume().catch(() => {});
  }

  pause() {
    this.pausedByVisibility = true;
    this.ctx?.suspend().catch(() => {});
  }
  resume() {
    this.pausedByVisibility = false;
    if (this.enabled) this.ctx?.resume().catch(() => {});
  }

  // ------------------------------------------------------------ primitives
  /** output node with optional stereo position (dice bounce around the table) */
  private out(ctx: AudioContext, pan?: number): AudioNode {
    if (pan === undefined || !ctx.createStereoPanner) return this.master!;
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.85, Math.min(0.85, pan));
    p.connect(this.master!);
    return p;
  }

  private noise(t: number, dur: number, gain: number, filterHz: number, q = 1, type: BiquadFilterType = 'bandpass', pan?: number) {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf || !this.master) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterHz;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.out(ctx, pan));
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  private tone(t: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', slideTo?: number, pan?: number) {
    const ctx = this.ensure();
    if (!ctx || !this.master) return;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out(ctx, pan));
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  /** short wooden knock */
  private knock(t: number, gain = 0.5, pitch = 1) {
    this.tone(t, 180 * pitch, 0.08, gain * 0.8, 'sine', 70 * pitch);
    this.noise(t, 0.05, gain * 0.6, 1800 * pitch, 0.8);
    this.noise(t, 0.03, gain * 0.3, 5000, 1.5, 'highpass');
  }

  /**
   * One die striking the wooden table – layered like a real recording:
   * bright plastic attack, woody knock, table body and a short resonance tail.
   */
  private diceHit(t: number, gain: number, pitch: number, pan: number) {
    this.noise(t, 0.018, gain * 0.95, 3200 * pitch, 2.6, 'bandpass', pan); // plastic attack
    this.noise(t, 0.06, gain * 0.75, 1450 * pitch, 1.9, 'bandpass', pan); // wooden knock
    this.tone(t, 168 * pitch, 0.11, gain * 0.85, 'sine', 55 * pitch, pan); // table body
    this.tone(t, 345 * pitch, 0.07, gain * 0.32, 'triangle', 185 * pitch, pan); // wood resonance
    this.noise(t, 0.012, gain * 0.5, 5300 * pitch, 3, 'highpass', pan); // edge snap
  }

  /** dice colliding with each other: short, bright, high-pitched */
  private diceClick(t: number, gain: number, pan: number) {
    this.noise(t, 0.014, gain, 4300 + Math.random() * 900, 3, 'bandpass', pan);
    this.tone(t, 2350 + Math.random() * 500, 0.03, gain * 0.5, 'triangle', 1350, pan);
  }

  /** a burst of tiny rolling knocks with a low rumble bed (dice tumbling) */
  private rollBumps(t: number, n: number, gain: number, pan: number) {
    let tt = t;
    for (let i = 0; i < n; i++) {
      const g = gain * (0.4 + Math.random() * 0.6);
      const p = pan + (Math.random() - 0.5) * 0.35;
      this.noise(tt, 0.02, g, 700 + Math.random() * 600, 1.5, 'bandpass', p);
      this.tone(tt, 120 + Math.random() * 80, 0.03, g * 0.5, 'sine', 60, p);
      tt += 0.015 + Math.random() * 0.04;
    }
    this.noise(t, tt - t + 0.03, gain * 0.5, 420, 0.6, 'lowpass', pan);
  }

  /**
   * Realistic dice throw on a wooden table:
   * hand release → first impacts → irregular bounces with rolling and
   * dice-vs-dice clicks → rolling phase → settle clacks.
   */
  diceRoll() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime;
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    const pan = () => rnd(-0.55, 0.55);

    // hand release + toss whoosh
    this.noise(t0, 0.16, 0.045, 900, 0.5, 'bandpass', pan());
    this.noise(t0 + 0.03, 0.1, 0.02, 2600, 0.7, 'bandpass', pan());

    // first impacts (two dice land a hair apart)
    let t = t0 + rnd(0.14, 0.2);
    this.diceHit(t, 1.0, rnd(0.9, 1.1), pan());
    this.diceHit(t + rnd(0.008, 0.03), 0.8, rnd(1.05, 1.3), pan());

    // bounces: irregular timing, decreasing energy, rolling between hits
    const bounces = 4 + Math.floor(rnd(0, 3));
    for (let i = 0; i < bounces; i++) {
      const gap = rnd(0.06, 0.15);
      this.rollBumps(t + 0.01, 2 + Math.floor(rnd(0, 3)), 0.15 * (1 - i / (bounces + 1)), pan());
      t += gap;
      const energy = 0.62 * (1 - i / bounces) + 0.12;
      this.diceHit(t, energy, rnd(0.85, 1.3), pan());
      if (Math.random() < 0.55) this.diceClick(t + rnd(0.01, 0.045), rnd(0.18, 0.38), pan());
    }

    // rolling phase: dice tumble across the table
    t += rnd(0.03, 0.07);
    const rolls = 3 + Math.floor(rnd(0, 3));
    for (let i = 0; i < rolls; i++) {
      this.rollBumps(t, 3 + Math.floor(rnd(0, 3)), 0.17, pan());
      t += rnd(0.09, 0.16);
    }

    // settle: final soft clacks
    this.diceHit(t, 0.42, rnd(1.0, 1.2), pan());
    this.diceHit(t + rnd(0.06, 0.1), 0.26, rnd(0.95, 1.15), pan());
    this.diceHit(t + rnd(0.13, 0.2), 0.16, rnd(1.1, 1.3), pan());
  }

  /** legacy entry points (kept for compatibility) */
  diceShake() {
    this.diceRoll();
  }
  diceLand() {
    /* landing is part of diceRoll() */
  }

  checkerPick() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noise(t, 0.035, 0.18, 4000, 1.2);
    this.tone(t, 1200, 0.03, 0.06, 'triangle', 800);
  }

  checkerPlace() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.knock(t, 0.55, 1 + Math.random() * 0.15);
    this.tone(t, 2300 + Math.random() * 400, 0.04, 0.12, 'triangle', 1500);
  }

  checkerOff() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.knock(t, 0.4, 0.8);
    this.knock(t + 0.07, 0.25, 1.1);
    this.tone(t + 0.02, 880, 0.12, 0.08, 'sine', 1320);
  }

  invalid() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(t, 220, 0.08, 0.12, 'square', 180);
  }

  click() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.noise(t, 0.03, 0.15, 3000, 1);
    this.tone(t, 1500, 0.04, 0.08, 'sine', 900);
  }

  coin() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    this.tone(t, 1760, 0.12, 0.12, 'sine');
    this.tone(t + 0.07, 2349, 0.2, 0.12, 'sine');
  }

  win() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [523, 659, 784, 1047].forEach((f, i) => {
      this.tone(t + i * 0.13, f, 0.3, 0.14, 'triangle');
      this.tone(t + i * 0.13, f / 2, 0.3, 0.07, 'sine');
    });
    this.tone(t + 0.55, 1319, 0.6, 0.12, 'triangle');
  }

  lose() {
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    [392, 349, 311, 262].forEach((f, i) => this.tone(t + i * 0.18, f, 0.35, 0.12, 'triangle'));
  }
}

export const sfx = new AudioEngine();
