// A small synth: no samples, no files. Wind is filtered noise, the ambient pad is two detuned triangles,
// and every event is a short envelope of oscillators or noise. Nothing starts until BEGIN (a user gesture).

export class IsleAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.wind = null;
    this.enabled = true;
  }

  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) {
      this.enabled = false;
      return;
    }
    const ctx = new Ctor();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0.42;
    master.connect(ctx.destination);
    this.master = master;

    // A slow, breathing pad underneath everything.
    const padGain = ctx.createGain();
    padGain.gain.value = 0.045;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;
    padGain.connect(filter);
    filter.connect(master);
    for (const [freq, detune] of [[110, -7], [164.8, 6], [220, -3]]) {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = detune;
      osc.connect(padGain);
      osc.start();
    }
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.045;
    lfoGain.gain.value = 0.02;
    lfo.connect(lfoGain);
    lfoGain.connect(padGain.gain);
    lfo.start();

    // Wind: looping noise through a slowly moving band-pass.
    const noise = this.noiseBuffer(4);
    const wind = ctx.createBufferSource();
    wind.buffer = noise;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 480;
    windFilter.Q.value = 0.7;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.055;
    wind.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    wind.start();
    const windLfo = ctx.createOscillator();
    const windLfoGain = ctx.createGain();
    windLfo.frequency.value = 0.07;
    windLfoGain.gain.value = 260;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    windLfo.start();
    this.wind = windGain;
  }

  noiseBuffer(seconds) {
    const ctx = this.ctx;
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  tone(freq, type, dur, gain, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  burst(dur, gain, freq, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer(Math.max(0.1, dur));
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(120, freq * 0.35), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  mine() {
    this.burst(0.13, 0.16, 1600);
    this.tone(150, 'sine', 0.12, 0.1, 62);
  }

  place() {
    this.tone(220, 'square', 0.055, 0.055, 190);
    this.burst(0.05, 0.06, 2400);
  }

  fuse() {
    this.burst(0.32, 0.09, 3400);
    this.tone(880, 'sawtooth', 0.2, 0.025, 300);
  }

  drop() {
    this.tone(300, 'sine', 0.4, 0.09, 70);
    this.burst(0.2, 0.06, 700);
  }

  bloom() {
    this.tone(660, 'triangle', 0.18, 0.08, 990);
    this.tone(1320, 'sine', 0.3, 0.04, 1660);
  }

  deposit() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, 'triangle', 1.1, 0.055, null, i * 0.055));
    this.burst(0.5, 0.05, 2000);
  }

  erode() {
    this.burst(1.0, 0.14, 320);
    this.tone(58, 'sine', 0.9, 0.1, 36);
  }

  heart() {
    this.tone(92, 'sine', 0.3, 0.05, 70);
  }

  fail() {
    this.tone(220, 'sawtooth', 1.3, 0.07, 48);
    this.tone(146.8, 'triangle', 1.6, 0.06, 32);
    this.burst(1.1, 0.08, 500);
  }

  win() {
    const notes = [392, 523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => this.tone(f, 'triangle', 1.6, 0.06, null, i * 0.11));
  }
}
