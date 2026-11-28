// The isle's voice: every sound is synthesised at run time with WebAudio, so the game ships no audio file
// and loads nothing. Short, warm, and a little out of tune, like a place that is falling apart.

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.muted = false;
  }

  /** Builds the context on the first gesture the browser will let us (autoplay rules). */
  awake() {
    if (this.ctx !== null) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (Ctor === undefined) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // One second of white noise, reused by every percussive sound.
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate), ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
    this.ctx = ctx;
    this.master = master;
    this.noise = buffer;
    return ctx;
  }

  /** A pitched blip with an exponential decay. */
  tone(freq, duration, gain = 0.3, type = 'sine', slide = 0) {
    const ctx = this.ctx;
    if (ctx === null || this.muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slide !== 0) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), now + duration);
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** A filtered noise burst, for digging and for things falling apart. */
  burst(duration, frequency, gain = 0.3, q = 1) {
    const ctx = this.ctx;
    if (ctx === null || this.muted || this.noise === null) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(frequency, now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(60, frequency * 0.45), now + duration);
    filter.Q.value = q;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.008);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    source.start(now);
    source.stop(now + duration + 0.02);
  }

  mine(kind) {
    const freq = kind === 'stone' ? 620 : kind === 'bloom' ? 1100 : 380;
    this.burst(0.16, freq, 0.28, 1.2);
    this.tone(freq * 0.5, 0.09, 0.08, 'triangle', -60);
  }

  place() {
    this.tone(300, 0.09, 0.16, 'square', -90);
    this.burst(0.07, 900, 0.12, 2);
  }

  collect() {
    const ctx = this.ctx;
    if (ctx === null || this.muted) return;
    this.tone(880, 0.18, 0.2, 'sine');
    setTimeout(() => this.tone(1320, 0.22, 0.16, 'sine'), 70);
    setTimeout(() => this.tone(1760, 0.3, 0.12, 'sine'), 140);
  }

  deposit() {
    const ctx = this.ctx;
    if (ctx === null || this.muted) return;
    this.tone(196, 0.9, 0.22, 'sine');
    setTimeout(() => this.tone(294, 0.8, 0.16, 'sine'), 60);
    setTimeout(() => this.tone(392, 1.1, 0.13, 'triangle'), 130);
    this.burst(0.5, 260, 0.14, 0.8);
  }

  crumble() {
    this.burst(0.55, 220, 0.3, 0.6);
    this.tone(70, 0.5, 0.16, 'sine', -30);
  }

  fall() {
    this.tone(420, 0.9, 0.1, 'sine', -370);
  }

  win() {
    const notes = [392, 494, 587, 784];
    notes.forEach((f, i) => setTimeout(() => this.tone(f, 0.9, 0.16, 'triangle'), i * 130));
  }

  lose() {
    const notes = [330, 262, 208, 156];
    notes.forEach((f, i) => setTimeout(() => this.tone(f, 1.1, 0.16, 'sine'), i * 170));
  }

  /** A warning tick when the rim takes another ring. */
  rumble() {
    this.burst(0.9, 140, 0.22, 0.4);
    this.tone(56, 0.7, 0.14, 'sine', -12);
  }
}
