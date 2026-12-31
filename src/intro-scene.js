/**
 * Lightweight, zero-jank GPU-composited moonlit opening atmosphere & warp transition.
 *
 * Smoothness guarantees:
 * - Stage zoom & overlay crossfade use pure CSS GPU transforms (no per-frame layout/blur!).
 * - Guaranteed timeout fallback dismisses overlay & reveals HUD even if a mobile browser
 *   briefly throttles requestAnimationFrame.
 * - Stops the intro rAF loop completely once dismissed so 100% of frame budget goes
 *   to the live 3D Milky Way sky!
 */
export class IntroSceneFX {
  constructor(canvas, overlayEl) {
    this.canvas = canvas;
    this.overlay = overlayEl;
    this.stage = overlayEl.querySelector("#intro-stage");
    this.content = overlayEl.querySelector(".intro-content");
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.25);

    this.mode = "idle"; // "idle" | "warping" | "hidden"
    this.warpStart = 0;
    this.rafId = 0;
    this.finishTimer = 0;
    this.hudTimer = 0;
    this.lastTime = performance.now();
    this.elapsed = 0;
    this.onRevealHUD = null;
    this.hudRevealed = false;

    this.twinkles = Array.from({ length: 34 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.56,
      r: 0.75 + Math.random() * 1.2,
      phase: Math.random() * Math.PI * 2,
      speed: 0.9 + Math.random() * 1.6,
      warm: Math.random() < 0.25,
    }));

    this.fireflies = Array.from({ length: 12 }, () => ({
      x: 0.26 + Math.random() * 0.48,
      y: 0.75 + Math.random() * 0.2,
      vx: (Math.random() - 0.5) * 0.012,
      vy: -(0.01 + Math.random() * 0.012),
      r: 1.2 + Math.random() * 1.5,
      phase: Math.random() * Math.PI * 2,
      life: Math.random(),
    }));

    this.meteors = [];
    this.nextMeteorAt = 2.6;

    // Lightweight radial starlight streaks during zoom warp (2 stroke batches, zero gradients)
    this.warpStreaks = Array.from({ length: 48 }, () => {
      const ang = Math.random() * Math.PI * 2;
      return {
        cos: Math.cos(ang),
        sin: Math.sin(ang),
        dist: 0.04 + Math.random() * 0.4,
        speed: 0.95 + Math.random() * 1.85,
        len: 0.07 + Math.random() * 0.13,
        warm: Math.random() < 0.3,
      };
    });

    this.fireflySprite = this._makeGlowSprite("255, 214, 128");

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();
    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
  }

  _makeGlowSprite(rgbStr) {
    const s = 48;
    const c = document.createElement("canvas");
    c.width = s;
    c.height = s;
    const ctx = c.getContext("2d");
    const half = s / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, `rgba(${rgbStr}, 0.95)`);
    g.addColorStop(0.35, `rgba(${rgbStr}, 0.34)`);
    g.addColorStop(1.0, `rgba(${rgbStr}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return c;
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.25);
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  _clearTimers() {
    clearTimeout(this.finishTimer);
    clearTimeout(this.hudTimer);
    this.finishTimer = 0;
    this.hudTimer = 0;
  }

  _revealOnce() {
    if (this.hudRevealed) return;
    this.hudRevealed = true;
    this.onRevealHUD?.();
  }

  _finishWarp() {
    this._clearTimers();
    this._revealOnce();
    this.mode = "hidden";
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.ctx.clearRect(0, 0, this.width, this.height);
    this.overlay.classList.add("is-dismissed");
    this.overlay.style.pointerEvents = "none";
  }

  triggerWarp(onRevealHUD) {
    if (this.mode === "warping") return;
    this._clearTimers();
    this.mode = "warping";
    this.warpStart = performance.now();
    this.onRevealHUD = onRevealHUD || null;
    this.hudRevealed = false;

    for (const ws of this.warpStreaks) {
      ws.dist = 0.04 + Math.random() * 0.36;
    }

    // Pure GPU CSS zoom + crossfade (smooth 60fps even on budget phones!)
    this.overlay.classList.remove("is-dismissed");
    this.overlay.style.pointerEvents = "none";
    // Force reflow cleanly once so transition always fires from exact current frame
    void this.overlay.offsetWidth;
    this.overlay.classList.add("is-warping");

    // Guaranteed timers — NEVER stuck at opacity 1 even if rAF pauses!
    this.hudTimer = setTimeout(() => this._revealOnce(), 520);
    this.finishTimer = setTimeout(() => this._finishWarp(), 1200);

    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }
  }

  restore() {
    this._clearTimers();
    this.mode = "idle";
    this.hudRevealed = false;
    this.overlay.style.pointerEvents = "auto";
    this.overlay.classList.remove("is-dismissed");
    void this.overlay.offsetWidth;
    this.overlay.classList.remove("is-warping");
    this.meteors = [];
    this.nextMeteorAt = this.elapsed + 2.6;
    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }
  }

  stop() {
    this._clearTimers();
    this.mode = "hidden";
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    window.removeEventListener("resize", this._onResize);
  }

  _loop(now) {
    if (this.mode === "hidden") {
      this.rafId = 0;
      return;
    }
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    this.elapsed += dt;
    const t = this.elapsed;
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;

    ctx.clearRect(0, 0, w, h);

    if (this.mode === "idle") {
      // Twinkling delicate stars over the upper painted sky
      for (let i = 0; i < this.twinkles.length; i++) {
        const s = this.twinkles[i];
        const tw = Math.pow(0.5 + 0.5 * Math.sin(t * s.speed + s.phase), 2.2);
        const a = 0.14 + tw * 0.68;
        ctx.fillStyle = s.warm
          ? `rgba(255, 224, 168, ${a.toFixed(3)})`
          : `rgba(232, 244, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r * (0.75 + tw * 0.45), 0, Math.PI * 2);
        ctx.fill();
      }

      // Warm golden fireflies drifting up from the meadow & lantern
      for (let i = 0; i < this.fireflies.length; i++) {
        const f = this.fireflies[i];
        f.life += dt * 0.16;
        f.x += (f.vx + Math.sin(t * 0.9 + f.phase) * 0.007) * dt;
        f.y += f.vy * dt;
        if (f.life > 1 || f.y < 0.58) {
          f.x = 0.28 + Math.random() * 0.44;
          f.y = 0.78 + Math.random() * 0.18;
          f.life = 0;
        }
        const glow = Math.sin(f.life * Math.PI) * (0.55 + 0.45 * Math.sin(t * 3.1 + f.phase));
        if (glow <= 0.03) continue;
        const sz = f.r * 10;
        ctx.globalAlpha = glow * 0.85;
        ctx.drawImage(this.fireflySprite, f.x * w - sz * 0.5, f.y * h - sz * 0.5, sz, sz);
      }
      ctx.globalAlpha = 1;

      // Occasional subtle shooting star in the moonlit intro sky
      if (t >= this.nextMeteorAt) {
        const goRight = Math.random() < 0.6;
        this.meteors.push({
          x: w * (goRight ? 0.12 + Math.random() * 0.45 : 0.45 + Math.random() * 0.45),
          y: h * (0.06 + Math.random() * 0.24),
          vx: (goRight ? 1 : -1) * (250 + Math.random() * 110),
          vy: 85 + Math.random() * 60,
          age: 0,
          life: 0.72 + Math.random() * 0.32,
          tail: 68 + Math.random() * 42,
        });
        this.nextMeteorAt = t + 3.8 + Math.random() * 4.0;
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
        ctx.strokeStyle = `rgba(255, 248, 232, ${(fade * 0.75).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(m.x, m.y);
        ctx.stroke();
      }
    } else if (this.mode === "warping") {
      const p = Math.min(1, (now - this.warpStart) / 1100);
      const warpIntensity = Math.sin(p * Math.PI);
      const cx = w * 0.5;
      const cy = h * 0.22;
      const diag = Math.hypot(w, h) * 0.72;

      const advance = 0.7 + warpIntensity * 2.4;
      for (const ws of this.warpStreaks) {
        ws.dist += ws.speed * dt * advance;
      }

      ctx.lineCap = "round";
      ctx.strokeStyle = `rgba(218, 236, 255, ${(warpIntensity * 0.56).toFixed(3)})`;
      ctx.lineWidth = 1.2 + warpIntensity * 0.7;
      ctx.beginPath();
      for (const ws of this.warpStreaks) {
        if (ws.warm) continue;
        const r0 = ws.dist * diag * 0.58;
        const r1 = (ws.dist + ws.len * (0.55 + warpIntensity * 1.8)) * diag * 0.58;
        ctx.moveTo(cx + ws.cos * r0, cy + ws.sin * r0);
        ctx.lineTo(cx + ws.cos * r1, cy + ws.sin * r1);
      }
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 226, 174, ${(warpIntensity * 0.62).toFixed(3)})`;
      ctx.lineWidth = 1.3 + warpIntensity * 0.75;
      ctx.beginPath();
      for (const ws of this.warpStreaks) {
        if (!ws.warm) continue;
        const r0 = ws.dist * diag * 0.58;
        const r1 = (ws.dist + ws.len * (0.55 + warpIntensity * 1.8)) * diag * 0.58;
        ctx.moveTo(cx + ws.cos * r0, cy + ws.sin * r0);
        ctx.lineTo(cx + ws.cos * r1, cy + ws.sin * r1);
      }
      ctx.stroke();

      if (p >= 1) {
        this._finishWarp();
        return;
      }
    }

    this.rafId = requestAnimationFrame(this._loop);
  }
}
