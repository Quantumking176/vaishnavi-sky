/**
 * Ambient audio controller:
 * 1) Plays the user's ./music.mp3 (looped with smooth fade in/out) if present.
 * 2) Otherwise synthesizes a soft, dreamy Web Audio cosmic pad so the toggle
 *    works beautifully right away until music.mp3 is dropped in.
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

    // Synth state
    this.ctx = null;
    this.masterGain = null;
    this.chordTimer = null;
    this.chordIndex = 0;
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
    if (fileOk) {
      this._playFile();
    } else {
      this._playSynth();
    }
  }

  pause() {
    this.playing = false;
    if (this.mode === "file" && this.audioEl) {
      this._fadeElement(this.audioEl, 0, 500, () => this.audioEl.pause());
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
      this.audioEl.volume = 0;
    }
    this.mode = "file";
    this.playing = true;
    this.audioEl
      .play()
      .then(() => {
        this._fadeElement(this.audioEl, 0.65, 1100);
      })
      .catch(() => {
        // Fallback gracefully to synth if playback fails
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
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      this.onNotice("Audio isn't supported in this browser.");
      return;
    }
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.0001;

      const filter = this.ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 820;
      filter.Q.value = 0.7;

      // Subtle ping-pong-like shimmer echo
      const delay = this.ctx.createDelay(2.0);
      delay.delayTime.value = 0.68;
      const feedback = this.ctx.createGain();
      feedback.gain.value = 0.34;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.36;

      this.padBus = filter;
      filter.connect(this.masterGain);
      filter.connect(delay);
      delay.connect(feedback);
      feedback.connect(delay);
      delay.connect(wet);
      wet.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }

    this.mode = "synth";
    this.playing = true;

    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.16, now, 0.9);

    this._triggerChord();
    clearInterval(this.chordTimer);
    this.chordTimer = setInterval(() => {
      if (this.playing) this._triggerChord();
    }, 6400);
  }

  _triggerChord() {
    if (!this.ctx || !this.padBus) return;
    // Warm nostalgic progression: Fmaj7 -> Dm9 -> Bbmaj7 -> C6/9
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
      osc.frequency.value = freq * (idx === 3 ? 1.0 : 1.0);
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
}
