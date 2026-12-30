import { clamp } from "./math.js";

// =========================================================================
// 2. WEB AUDIO SOUNDSCAPE
// =========================================================================
export class SoundEngine {
  constructor() {
    this.ctx = null; this.enabled = true; this.started = false;
    this.hornOsc1 = null; this.hornOsc2 = null; this.hornGain = null;
  }
  init() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.enabled ? 0.28 : 0;
    this.master.connect(this.ctx.destination);

    this.engFilter = this.ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass'; this.engFilter.frequency.value = 175;
    this.engGain = this.ctx.createGain(); this.engGain.gain.value = 0.22;

    this.engOsc1 = this.ctx.createOscillator(); this.engOsc1.type = 'sawtooth'; this.engOsc1.frequency.value = 42;
    this.engOsc2 = this.ctx.createOscillator(); this.engOsc2.type = 'triangle'; this.engOsc2.frequency.value = 84;
    this.whineOsc = this.ctx.createOscillator(); this.whineOsc.type = 'sine'; this.whineOsc.frequency.value = 250;
    this.whineGain = this.ctx.createGain(); this.whineGain.gain.value = 0.014;

    this.engOsc1.connect(this.engFilter); this.engOsc2.connect(this.engFilter);
    this.engFilter.connect(this.engGain); this.engGain.connect(this.master);
    this.whineOsc.connect(this.whineGain); this.whineGain.connect(this.master);
    this.engOsc1.start(); this.engOsc2.start(); this.whineOsc.start();

    const len = this.ctx.sampleRate;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.started = true;
  }
  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.28 : 0, this.ctx.currentTime, 0.05);
  }
  updateEngine(speedAbs, throttle, rpmNorm) {
    if (!this.started || !this.enabled) return;
    const t = this.ctx.currentTime;
    const baseHz = 38 + rpmNorm * 68;
    this.engOsc1.frequency.setTargetAtTime(baseHz, t, 0.06);
    this.engOsc2.frequency.setTargetAtTime(baseHz * 2.01, t, 0.06);
    this.engFilter.frequency.setTargetAtTime(140 + rpmNorm * 240 + throttle * 140, t, 0.06);
    this.engGain.gain.setTargetAtTime(0.15 + throttle * 0.14 + rpmNorm * 0.06, t, 0.08);
    this.whineOsc.frequency.setTargetAtTime(220 + speedAbs * 36, t, 0.08);
    this.whineGain.gain.setTargetAtTime(clamp(speedAbs * 0.004, 0, 0.04), t, 0.08);
  }
  playAirHiss(dur = 0.55, vol = 0.22) {
    if (!this.started || !this.enabled) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass';
    flt.frequency.setValueAtTime(2300, t); flt.frequency.exponentialRampToValueAtTime(850, t + dur); flt.Q.value = 1.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt); flt.connect(g); g.connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }
  playChime(f1 = 880, f2 = 1175, dur = 0.16) {
    if (!this.started || !this.enabled) return;
    const t = this.ctx.currentTime;
    [f1, f2].forEach((f, idx) => {
      const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = f;
      const st = t + idx * 0.075;
      g.gain.setValueAtTime(0.001, st); g.gain.linearRampToValueAtTime(0.14, st + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, st + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(st); osc.stop(st + dur + 0.02);
    });
  }
  // Iconic NYC MTA single-tone resonant "DING!" Stop Requested bell!
  playStopBell() {
    if (!this.started || !this.enabled) return;
    const t = this.ctx.currentTime;
    [[1568, 0.22, 0.72], [3136, 0.09, 0.42], [4704, 0.035, 0.22]].forEach(([freq, vol, dur]) => {
      const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(vol, t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + dur + 0.03);
    });
  }
  playTick() {
    if (!this.started || !this.enabled) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'triangle'; osc.frequency.value = 740;
    g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.025);
    osc.connect(g); g.connect(this.master); osc.start(t); osc.stop(t + 0.03);
  }
  playCabHonk() {
    if (!this.started || !this.enabled) return;
    const t = this.ctx.currentTime;
    [410, 515].forEach(f => {
      const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
      osc.type = 'sawtooth'; osc.frequency.value = f;
      const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 1100;
      g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.08, t + 0.02);
      g.gain.setValueAtTime(0.08, t + 0.18); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(flt); flt.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.26);
    });
  }
  playCrash() {
    if (!this.started || !this.enabled) return;
    const t = this.ctx.currentTime;
    // Low metallic thud + crunching white-noise impact burst
    const osc = this.ctx.createOscillator(); const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.34);
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
    osc.connect(g); g.connect(this.master);
    osc.start(t); osc.stop(t + 0.40);
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * 0.32), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.28));
    const noise = this.ctx.createBufferSource(); noise.buffer = buf;
    const flt = this.ctx.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = 620;
    const ng = this.ctx.createGain(); ng.gain.setValueAtTime(0.28, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
    noise.connect(flt); flt.connect(ng); ng.connect(this.master);
    noise.start(t);
  }
  setHorn(active) {
    if (!this.started || !this.enabled) active = false;
    if (active && !this.hornOsc1) {
      const t = this.ctx.currentTime;
      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.setValueAtTime(0.001, t);
      this.hornGain.gain.linearRampToValueAtTime(0.18, t + 0.03);
      const flt = this.ctx.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = 950;
      this.hornOsc1 = this.ctx.createOscillator(); this.hornOsc2 = this.ctx.createOscillator();
      this.hornOsc1.type = 'sawtooth'; this.hornOsc1.frequency.value = 232;
      this.hornOsc2.type = 'sawtooth'; this.hornOsc2.frequency.value = 294;
      this.hornOsc1.connect(flt); this.hornOsc2.connect(flt);
      flt.connect(this.hornGain); this.hornGain.connect(this.master);
      this.hornOsc1.start(t); this.hornOsc2.start(t);
    } else if (!active && this.hornOsc1) {
      const t = this.ctx.currentTime;
      this.hornGain.gain.setTargetAtTime(0.0001, t, 0.03);
      const o1 = this.hornOsc1, o2 = this.hornOsc2;
      setTimeout(() => { try { o1.stop(); o2.stop(); } catch(e){} }, 120);
      this.hornOsc1 = null; this.hornOsc2 = null; this.hornGain = null;
    }
  }
}
export const sound = new SoundEngine();
