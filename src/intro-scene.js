/**
 * Living atmosphere & seamless zoom-straight-into-the-sky transition
 * for the moonlit opening hilltop scene (plus smooth return-to-hilltop!).
 */
export class IntroSceneFX {
  constructor(canvas, overlayEl) {
    this.canvas = canvas;
    this.overlay = overlayEl;
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.running = true;
    this.warping = false;
    this.warpStart = 0;
    this.rafId = 0;
    this.lastTime = performance.now();
    this.warpTimers = [];

    this.twinkles = Array.from({ length: 48 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.56,
      r: 0.7 + Math.random() * 1.45,
      phase: Math.random() * Math.PI * 2,
      speed: 0.9 + Math.random() * 2.0,
      warm: Math.random() < 0.25,
    }));

    this.fireflies = Array.from({ length: 22 }, () => ({
      x: 0.24 + Math.random() * 0.52,
      y: 0.74 + Math.random() * 0.22,
      vx: (Math.random() - 0.5) * 0.013,
      vy: -(0.009 + Math.random() * 0.015),
      r: 1.2 + Math.random() * 2.0,
      phase: Math.random() * Math.PI * 2,
      life: Math.random(),
    }));

    this.meteors = [];
    this.nextMeteorAt = performance.now() + 2400;

    // Layered starlight streaks rushing past during zoom into the sky
    this.warpStreaks = Array.from({ length: 120 }, () => ({
      ang: Math.random() * Math.PI * 2,
      dist: 0.02 + Math.random() * 0.42,
      speed: 0.75 + Math.random() * 2.1,
      len: 0.05 + Math.random() * 0.14,
      alpha: 0.28 + Math.random() * 0.65,
      warm: Math.random() < 0.26,
      width: 0.8 + Math.random() * 1.35,
    }));

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();
    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
  }

  _clearTimers() {
    for (const id of this.warpTimers) clearTimeout(id);
    this.warpTimers = [];
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  triggerWarp(onMidpoint, onDone) {
    if (this.warping) return;
    this._clearTimers();
    this.warping = true;
    this.warpStart = performance.now();
    this.overlay.classList.remove("is-dismissed");
    this.overlay.classList.add("is-warping");

    // Reset warp streak radial positions so every zoom feels fresh
    for (const ws of this.warpStreaks) {
      ws.dist = 0.02 + Math.random() * 0.4;
    }

    // Celebratory upward shooting star right as we ascend
    this.meteors.push({
      x: this.width * 0.22,
      y: this.height * 0.14,
      vx: 380,
      vy: 145,
      age: 0,
      life: 0.85,
      tail: 120,
    });

    // Reveal HUD & 3D Milky Way cleanly mid-tunnel
    this.warpTimers.push(setTimeout(() => {
      if (onMidpoint) onMidpoint();
    }, 950));

    this.warpTimers.push(setTimeout(() => {
      this.overlay.classList.add("is-dismissed");
    }, 1250));

    this.warpTimers.push(setTimeout(() => {
      this.warping = false;
      this.running = false;
      cancelAnimationFrame(this.rafId);
      if (onDone) onDone();
    }, 2150));
  }

  /**
   * Smoothly brings the moonlit hilltop back into view when the Moon button is clicked.
   */
  restore() {
    this._clearTimers();
    this.warping = false;
    this.overlay.classList.remove("is-warping", "is-dismissed");
    this.meteors = [];
    this.nextMeteorAt = performance.now() + 2600;
    if (!this.running) {
      this.running = true;
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }
  }

  stop() {
    this._clearTimers();
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener("resize", this._onResize);
  }

  _loop(now) {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    const t = now * 0.001;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.clearRect(0, 0, w, h);

    const fadeOut = this.warping
      ? Math.max(0, 1 - (now - this.warpStart) / 920)
      : 1;

    // 1. Twinkling delicate stars over the upper sky
    for (let i = 0; i < this.twinkles.length; i++) {
      const s = this.twinkles[i];
      const tw = Math.pow(0.5 + 0.5 * Math.sin(t * s.speed + s.phase), 2.4);
      const sx = s.x * w;
      const sy = s.y * h;
      const a = (0.14 + tw * 0.72) * fadeOut;
      ctx.fillStyle = s.warm
        ? `rgba(255, 224, 168, ${a.toFixed(3)})`
        : `rgba(232, 244, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r * (0.75 + tw * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Warm golden fireflies rising gently from the meadow & lantern
    for (let i = 0; i < this.fireflies.length; i++) {
      const f = this.fireflies[i];
      f.life += dt * 0.16;
      f.x += (f.vx + Math.sin(t * 0.9 + f.phase) * 0.008) * dt;
      f.y += f.vy * dt;
      if (f.life > 1 || f.y < 0.58) {
        f.x = 0.28 + Math.random() * 0.44;
        f.y = 0.78 + Math.random() * 0.18;
        f.life = 0;
      }
      const glow = Math.sin(f.life * Math.PI) * (0.55 + 0.45 * Math.sin(t * 3.1 + f.phase)) * fadeOut;
      const fx = f.x * w;
      const fy = f.y * h;
      const rg = ctx.createRadialGradient(fx, fy, 0, fx, fy, f.r * 5.2);
      rg.addColorStop(0, `rgba(255, 232, 168, ${(glow * 0.9).toFixed(3)})`);
      rg.addColorStop(0.4, `rgba(255, 196, 98, ${(glow * 0.35).toFixed(3)})`);
      rg.addColorStop(1, "rgba(255, 196, 98, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(fx, fy, f.r * 5.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Occasional subtle shooting star in the moonlit intro sky
    if (!this.warping && now >= this.nextMeteorAt) {
      const goRight = Math.random() < 0.6;
      this.meteors.push({
        x: w * (goRight ? 0.12 + Math.random() * 0.45 : 0.45 + Math.random() * 0.45),
        y: h * (0.06 + Math.random() * 0.24),
        vx: (goRight ? 1 : -1) * (260 + Math.random() * 120),
        vy: 90 + Math.random() * 65,
        age: 0,
        life: 0.72 + Math.random() * 0.35,
        tail: 72 + Math.random() * 44,
      });
      this.nextMeteorAt = now + 3800 + Math.random() * 4000;
    }

    ctx.lineCap = "round";
    for (let i = this.meteors.length - 1; i >= 0; i--) {
      const m = this.meteors[i];
      m.age += dt;
      if (m.age >= m.life) {
        this.meteors.splice(i, 1);
        continue;
      }
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      const sp = Math.hypot(m.vx, m.vy) || 1;
      const fade = Math.sin((m.age / m.life) * Math.PI);
      const tx = m.x - (m.vx / sp) * m.tail;
      const ty = m.y - (m.vy / sp) * m.tail;
      const lg = ctx.createLinearGradient(tx, ty, m.x, m.y);
      lg.addColorStop(0, "rgba(255, 248, 232, 0)");
      lg.addColorStop(1, `rgba(255, 250, 240, ${(fade * 0.88).toFixed(3)})`);
      ctx.strokeStyle = lg;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }

    // 4. Cinematic radial zoom-into-the-sky warp tunnel!
    if (this.warping) {
      const p = Math.min(1, (now - this.warpStart) / 1850);
      // Smooth accelerate then settle
      const intensity = Math.sin(Math.pow(p, 0.78) * Math.PI);
      const cx = w * 0.5;
      const cy = h * 0.3;
      const diag = Math.hypot(w, h) * 0.76;

      // Soft luminous star-flash bloom right at the sky portal peak
      const flash = Math.exp(-Math.pow((p - 0.52) / 0.16, 2)) * 0.34;
      if (flash > 0.01) {
        const fg = ctx.createRadialGradient(cx, cy, 0, cx, cy, diag * 0.55);
        fg.addColorStop(0, `rgba(232, 240, 255, ${flash.toFixed(3)})`);
        fg.addColorStop(0.45, `rgba(176, 198, 255, ${(flash * 0.4).toFixed(3)})`);
        fg.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = fg;
        ctx.fillRect(0, 0, w, h);
      }

      for (let i = 0; i < this.warpStreaks.length; i++) {
        const ws = this.warpStreaks[i];
        ws.dist += ws.speed * dt * (0.4 + Math.sin(p * Math.PI) * 2.5);
        const r0 = ws.dist * diag * 0.62;
        const r1 = (ws.dist + ws.len * (0.65 + intensity * 2.6)) * diag * 0.62;
        const cosA = Math.cos(ws.ang);
        const sinA = Math.sin(ws.ang);
        const x0 = cx + cosA * r0;
        const y0 = cy + sinA * r0;
        const x1 = cx + cosA * r1;
        const y1 = cy + sinA * r1;

        const sg = ctx.createLinearGradient(x0, y0, x1, y1);
        const rgb = ws.warm ? "255, 224, 174" : "212, 232, 255";
        sg.addColorStop(0, `rgba(${rgb}, 0)`);
        sg.addColorStop(1, `rgba(${rgb}, ${(ws.alpha * intensity * 0.85).toFixed(3)})`);
        ctx.strokeStyle = sg;
        ctx.lineWidth = ws.width * (0.85 + intensity * 0.85);
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    this.rafId = requestAnimationFrame(this._loop);
  }
}
