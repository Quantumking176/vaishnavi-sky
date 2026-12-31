/**
 * Animated atmosphere & smooth zoom-into-the-sky warp transition
 * for the moonlit opening landscape scene.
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

    // Subtle twinkling stars over the upper sky of the painting
    this.twinkles = Array.from({ length: 42 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.56,
      r: 0.7 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      speed: 1.0 + Math.random() * 1.9,
      warm: Math.random() < 0.25,
    }));

    // Warm golden fireflies / lantern embers rising gently from the meadow
    this.fireflies = Array.from({ length: 18 }, () => ({
      x: 0.25 + Math.random() * 0.5,
      y: 0.74 + Math.random() * 0.22,
      vx: (Math.random() - 0.5) * 0.012,
      vy: -(0.008 + Math.random() * 0.014),
      r: 1.2 + Math.random() * 1.9,
      phase: Math.random() * Math.PI * 2,
      life: Math.random(),
    }));

    // Occasional delicate shooting star gliding across the painted sky
    this.meteors = [];
    this.nextMeteorAt = performance.now() + 2600;

    // Warp streaks ignited when "Enter the sky" is clicked
    this.warpStreaks = Array.from({ length: 82 }, () => {
      const ang = Math.random() * Math.PI * 2;
      return {
        ang,
        dist: 0.04 + Math.random() * 0.55,
        speed: 0.65 + Math.random() * 1.45,
        len: 0.04 + Math.random() * 0.09,
        alpha: 0.35 + Math.random() * 0.6,
        warm: Math.random() < 0.28,
      };
    });

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();
    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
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

  triggerWarp(onComplete) {
    if (this.warping) return;
    this.warping = true;
    this.warpStart = performance.now();
    this.overlay.classList.add("is-warping");

    // Soft celebratory meteor right as you lift off into the sky
    this.meteors.push({
      x: this.width * 0.22,
      y: this.height * 0.14,
      vx: 340,
      vy: 145,
      age: 0,
      life: 0.85,
      tail: 105,
    });

    setTimeout(() => {
      this.overlay.classList.add("is-dismissed");
      if (onComplete) onComplete();
    }, 1050);

    setTimeout(() => {
      this.stop();
    }, 1850);
  }

  stop() {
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

    // 1. Twinkling delicate stars over the upper sky
    const fadeOut = this.warping
      ? Math.max(0, 1 - (now - this.warpStart) / 950)
      : 1;

    for (let i = 0; i < this.twinkles.length; i++) {
      const s = this.twinkles[i];
      const tw = Math.pow(0.5 + 0.5 * Math.sin(t * s.speed + s.phase), 2.4);
      const sx = s.x * w;
      const sy = s.y * h;
      const a = (0.12 + tw * 0.72) * fadeOut;
      ctx.fillStyle = s.warm
        ? `rgba(255, 224, 168, ${a.toFixed(3)})`
        : `rgba(232, 244, 255, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, s.r * (0.75 + tw * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Warm golden fireflies drifting up from the hillside meadow & lantern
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
        vx: (goRight ? 1 : -1) * (240 + Math.random() * 110),
        vy: 90 + Math.random() * 65,
        age: 0,
        life: 0.72 + Math.random() * 0.35,
        tail: 64 + Math.random() * 38,
      });
      this.nextMeteorAt = now + 4200 + Math.random() * 4400;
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
      lg.addColorStop(1, `rgba(255, 250, 240, ${(fade * 0.85).toFixed(3)})`);
      ctx.strokeStyle = lg;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }

    // 4. Radial celestial warp streaks when zooming into the sky!
    if (this.warping) {
      const p = Math.min(1, (now - this.warpStart) / 1400);
      const intensity = Math.sin(p * Math.PI);
      const cx = w * 0.5;
      const cy = h * 0.34;
      const diag = Math.hypot(w, h) * 0.72;

      for (let i = 0; i < this.warpStreaks.length; i++) {
        const ws = this.warpStreaks[i];
        ws.dist += ws.speed * dt * (0.45 + p * 1.9);
        const r0 = ws.dist * diag * 0.65;
        const r1 = (ws.dist + ws.len * (0.7 + p * 2.2)) * diag * 0.65;
        const cosA = Math.cos(ws.ang);
        const sinA = Math.sin(ws.ang);
        const x0 = cx + cosA * r0;
        const y0 = cy + sinA * r0;
        const x1 = cx + cosA * r1;
        const y1 = cy + sinA * r1;

        const sg = ctx.createLinearGradient(x0, y0, x1, y1);
        const rgb = ws.warm ? "255, 224, 174" : "214, 232, 255";
        sg.addColorStop(0, `rgba(${rgb}, 0)`);
        sg.addColorStop(1, `rgba(${rgb}, ${(ws.alpha * intensity * 0.72).toFixed(3)})`);
        ctx.strokeStyle = sg;
        ctx.lineWidth = 1.0 + p * 1.1;
        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.stroke();
      }
    }

    this.rafId = requestAnimationFrame(this._loop);
  }
}
