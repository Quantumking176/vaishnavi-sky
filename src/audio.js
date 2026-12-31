/**
 * Ambient audio controller with gentle audio-reactive energy analysis
 * and a shimmering harmonic chime for "Make a Wish" shooting stars.
 */
export class AmbientAudio {
  constructor(musicUrl, onNotice) {
    this.musicUrl = musicUrl;
    this.onNotice = onNotice || (() => {});
    this.playing = false;
    this.mode = null; // "file" | "synth"
    this.fileChecked = false;
    this.hasFile = false;

    this.audioEl = null;
    this.fadeTimer = null;

    // Web Audio graph (shared for analysis + synth + wish chime)
    this.ctx = null;
    this.analyser = null;
    this.freqData = null;
    this.mediaSource = null;
    this.analysisFailed = false;

    // Smoothed audio-reactive values [0..1]
    this.energy = { bass: 0, shimmer: 0, overall: 0 };

    // Synth fallback state
    this.masterGain = null;
    this.padBus = null;
    this.chordTimer = null;
    this.chordIndex = 0;
  }

  _ensureCtx() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    this.ctx = new AudioCtx();
    return this.ctx;
  }

  async toggle() {
    if (this.playing) {
      this.pause();
      return false;
    }
    await this.play();
    return this.playing;
  }

  async _checkFile() {
    if (this.fileChecked) return this.hasFile;
    this.fileChecked = true;
    if (!this.musicUrl) return false;
    try {
      const res = await fetch(this.musicUrl, { method: "HEAD" });
      const ct = res.headers.get("content-type") || "";
      this.hasFile = res.ok && !ct.includes("text/html");
    } catch {
      this.hasFile = false;
    }
    return this.hasFile;
  }

  async play() {
    const fileOk = await this._checkFile();
    if (fileOk) this._playFile();
    else this._playSynth();
  }

  pause() {
    this.playing = false;
    if (this.mode === "file" && this.audioEl) {
      this._fadeElement(this.audioEl, 0, 520, () => this.audioEl.pause());
    } else if (this.mode === "synth" && this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.35);
      clearInterval(this.chordTimer);
      this.chordTimer = null;
    }
  }

  _playFile() {
    if (!this.audioEl) {
      this.audioEl = new Audio(this.musicUrl);
      this.audioEl.loop = true;
      this.audioEl.preload = "auto";
      this.audioEl.crossOrigin = "anonymous";
      this.audioEl.volume = 0;
    }

    // Wire AnalyserNode safely once for gentle audio-reactive starlight
    const ctx = this._ensureCtx();
    if (ctx && !this.mediaSource && !this.analysisFailed) {
      try {
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 128;
        this.analyser.smoothingTimeConstant = 0.86;
        this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
        this.mediaSource = ctx.createMediaElementSource(this.audioEl);
        this.mediaSource.connect(this.analyser);
        this.analyser.connect(ctx.destination);
      } catch {
        this.analysisFailed = true;
      }
    }

    this.mode = "file";
    this.playing = true;
    this.audioEl
      .play()
      .then(() => {
        this._fadeElement(this.audioEl, 0.72, 1100);
      })
      .catch(() => {
        this.hasFile = false;
        this._playSynth();
      });
  }

  _fadeElement(el, target, durationMs, done) {
    clearInterval(this.fadeTimer);
    const start = el.volume;
    const steps = 20;
    const stepMs = durationMs / steps;
    let i = 0;
    this.fadeTimer = setInterval(() => {
      i++;
      const t = i / steps;
      el.volume = Math.max(0, Math.min(1, start + (target - start) * t));
      if (i >= steps) {
        clearInterval(this.fadeTimer);
        if (done) done();
      }
    }, stepMs);
  }

  _playSynth() {
    const ctx = this._ensureCtx();
    if (!ctx) {
      this.onNotice("Audio isn't supported in this browser.");
      return;
    }
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 840;
      filter.Q.value = 0.7;

      const delay = ctx.createDelay(2.0);
      delay.delayTime.value = 0.68;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.34;
      const wet = ctx.createGain();
      wet.gain.value = 0.36;

      this.padBus = filter;
      filter.connect(this.masterGain);
      filter.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(this.masterGain);

      if (!this.analyser) {
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 128;
        this.analyser.smoothingTimeConstant = 0.86;
        this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      }
      this.masterGain.connect(this.analyser);
      this.analyser.connect(ctx.destination);
    }

    this.mode = "synth";
    this.playing = true;
    const now = ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.18, now, 0.9);
    this._triggerChord();
    clearInterval(this.chordTimer);
    this.chordTimer = setInterval(() => {
      if (this.playing) this._triggerChord();
    }, 6400);
  }

  _triggerChord() {
    if (!this.ctx || !this.padBus) return;
    const chords = [
      [174.61, 220.0, 261.63, 329.63],
      [146.83, 220.0, 261.63, 329.63],
      [116.54, 174.61, 220.0, 293.66],
      [130.81, 196.0, 220.0, 293.66],
    ];
    const notes = chords[this.chordIndex % chords.length];
    this.chordIndex++;
    const now = this.ctx.currentTime;
    notes.forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? "sine" : "triangle";
      osc.frequency.value = freq;
      osc.detune.value = (idx % 2 === 0 ? -1 : 1) * (3 + idx * 1.4);

      const env = this.ctx.createGain();
      const peak = idx === 0 ? 0.24 : 0.11;
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peak, now + 2.4 + idx * 0.2);
      env.gain.exponentialRampToValueAtTime(0.0008, now + 7.6);
      osc.connect(env);
      env.connect(this.padBus);
      osc.start(now);
      osc.stop(now + 7.8);
    });
  }

  /**
   * Returns smooth, calm [0..1] audio reactivity metrics for starlight breathing.
   */
  getEnergy(timeSec = 0) {
    if (this.playing && this.analyser && this.freqData) {
      this.analyser.getByteFrequencyData(this.freqData);
      let bSum = 0, bCnt = 0;
      let sSum = 0, sCnt = 0;
      let aSum = 0;
      const n = this.freqData.length;
      for (let i = 0; i < n; i++) {
        const v = this.freqData[i] / 255;
        aSum += v;
        if (i < 8) { bSum += v; bCnt++; }
        else if (i >= 14 && i < 42) { sSum += v; sCnt++; }
      }
      const rawBass = bCnt ? Math.min(1, (bSum / bCnt) * 1.35) : 0;
      const rawShim = sCnt ? Math.min(1, (sSum / sCnt) * 1.8) : 0;
      const rawAll = Math.min(1, (aSum / n) * 1.7);
      this.energy.bass += (rawBass - this.energy.bass) * 0.12;
      this.energy.shimmer += (rawShim - this.energy.shimmer) * 0.16;
      this.energy.overall += (rawAll - this.energy.overall) * 0.12;
    } else if (this.playing) {
      // Gentle simulated breath when analysis isn't available
      const wave = 0.28 + 0.18 * Math.sin(timeSec * 1.4);
      this.energy.bass += (wave - this.energy.bass) * 0.08;
      this.energy.shimmer += (wave * 0.7 - this.energy.shimmer) * 0.08;
      this.energy.overall += (wave * 0.8 - this.energy.overall) * 0.08;
    } else {
      this.energy.bass *= 0.92;
      this.energy.shimmer *= 0.92;
      this.energy.overall *= 0.92;
    }
    return this.energy;
  }

  /**
   * Plays a delicate crystalline wind-chime arpeggio when a Wish Meteor is caught.
   */
  playWishChime() {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const notes = [1046.5, 1318.5, 1567.98, 1975.53, 2349.32]; // C6 E6 G6 B6 D7
    const now = ctx.currentTime;
    const bus = ctx.createGain();
    bus.gain.value = 0.16;
    bus.connect(ctx.destination);

    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.065;
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t0);
      env.gain.linearRampToValueAtTime(0.32 - idx * 0.035, t0 + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0008, t0 + 1.85);
      osc.connect(env);
      env.connect(bus);
      osc.start(t0);
      osc.stop(t0 + 1.9);
    });
  }
}
