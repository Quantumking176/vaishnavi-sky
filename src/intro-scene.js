/**
 * Living atmosphere & silky single-timeline GPU-composited zoom transition
 * for the moonlit opening hilltop scene (and smooth return-to-hilltop!).
 *
 * Key smoothness guarantees:
 * - Zero CSS animation <-> transition snap: breathing sway AND zoom warp share
 *   one unified requestAnimationFrame transform pipeline.
 * - Zero filter: blur() repaints and zero per-frame gradient allocations on warp streaks.
 * - Smooth easeInOutCubic scale (1.0 -> 2.35) + upward glide + gentle crossfade
 *   directly into the live 3D Milky Way camera flight.
 */
function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}
function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}
function easeInCubic(t) {
  return t * t * t;
}
function smoothstep(e0, e1, x) {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export class IntroSceneFX {
  constructor(canvas, overlayEl) {
    this.canvas = canvas;
    this.overlay = overlayEl;
    this.stage = overlayEl.querySelector("#intro-stage");
    this.content = overlayEl.querySelector(".intro-content");
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);

    this.mode = "idle"; // "idle" | "warping" | "restoring" | "hidden"
    this.modeStart = 0;
    this.rafId = 0;
    this.lastTime = performance.now();
    this.elapsed = 0;

    // Remember exact transform at click time so warp starts seamlessly with zero jump!
    this.warpBaseScale = 1.0;
    this.warpBaseX = 0;
    this.warpBaseY = 0;
    this.onRevealHUD = null;
    this.hudRevealed = false;

    this.twinkles = Array.from({ length: 46 }, () => ({
      x: Math.random(),
      y: Math.random() * 0.56,
      r: 0.7 + Math.random() * 1.4,
      phase: Math.random() * Math.PI * 2,
      speed: 0.9 + Math.random() * 1.8,
      warm: Math.random() < 0.25,
    }));

    this.fireflies = Array.from({ length: 18 }, () => ({
      x: 0.24 + Math.random() * 0.52,
      y: 0.74 + Math.random() * 0.22,
      vx: (Math.random() - 0.5) * 0.013,
      vy: -(0.009 + Math.random() * 0.014),
      r: 1.2 + Math.random() * 1.8,
      phase: Math.random() * Math.PI * 2,
      life: Math.random(),
    }));

    this.meteors = [];
    this.nextMeteorAt = 2.4;

    // Lightweight batched radial warp streaks (precomputed angles & color buckets — zero gradient allocs!)
    this.warpStreaks = Array.from({ length: 78 }, () => ({
      ang: Math.random() * Math.PI * 2,
      cos: 0,
      sin: 0,
      dist: 0.02 + Math.random() * 0.45,
      speed: 0.85 + Math.random() * 1.9,
      len: 0.06 + Math.random() * 0.14,
      warm: Math.random() < 0.28,
      width: 0.9 + Math.random() * 1.15,
    }));
    for (const ws of this.warpStreaks) {
      ws.cos = Math.cos(ws.ang);
      ws.sin = Math.sin(ws.ang);
    }

    // Soft starlight portal sprite pre-baked once (zero per-frame radial gradient cost)
    this.portalSprite = this._makeGlowSprite("224, 238, 255");
    this.fireflySprite = this._makeGlowSprite("255, 214, 128");

    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);
    this.resize();
    this._loop = this._loop.bind(this);
    this.rafId = requestAnimationFrame(this._loop);
  }

  _makeGlowSprite(rgbStr) {
    const s = 64;
    const c = document.createElement("canvas");
    c.width = s;
    c.height = s;
    const ctx = c.getContext("2d");
    const half = s / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, `rgba(${rgbStr}, 0.95)`);
    g.addColorStop(0.32, `rgba(${rgbStr}, 0.36)`);
    g.addColorStop(1.0, `rgba(${rgbStr}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return c;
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

  _ensureRunning() {
    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }
  }

  triggerWarp(onRevealHUD) {
    if (this.mode === "warping") return;
    this.mode = "warping";
    this.modeStart = performance.now();
    this.onRevealHUD = onRevealHUD || null;
    this.hudRevealed = false;

    // Capture exact live breathing transform so transition starts with ZERO jump!
    this.warpBaseScale = this._curScale ?? 1.0;
    this.warpBaseX = this._curX ?? 0;
    this.warpBaseY = this._curY ?? 0;

    this.overlay.classList.remove("is-dismissed");
    this.overlay.classList.add("is-warping");
    this.overlay.style.pointerEvents = "none";

    for (const ws of this.warpStreaks) {
      ws.dist = 0.03 + Math.random() * 0.42;
    }

    this.meteors.push({
      x: this.width * 0.22,
      y: this.height * 0.14,
      vx: 380,
      vy: 140,
      age: 0,
      life: 0.78,
      tail: 105,
    });

    this._ensureRunning();
  }

  /**
   * Smoothly fades & glides the moonlit hilltop back down into view.
   */
  restore() {
    this.mode = "restoring";
    this.modeStart = performance.now();
    this.overlay.classList.remove("is-dismissed", "is-warping");
    this.overlay.style.visibility = "visible";
    this.overlay.style.pointerEvents = "auto";
    this.meteors = [];
    this.nextMeteorAt = this.elapsed + 2.6;
    this._ensureRunning();
  }

  stop() {
    this.mode = "hidden";
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    window.removeEventListener("resize", this._onResize);
  }

  _applyStageTransform(scale, txPct, tyPct) {
    this._curScale = scale;
    this._curX = txPct;
    this._curY = tyPct;
    if (this.stage) {
      this.stage.style.transform = `translate3d(${txPct.toFixed(3)}%, ${tyPct.toFixed(3)}%, 0) scale(${scale.toFixed(4)})`;
    }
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

    let overlayAlpha = 1.0;
    let warpP = 0;
    let warpIntensity = 0;

    if (this.mode === "idle") {
      // Gentle living breathing sway (driven directly via rAF — never snaps!)
      const sway = 0.5 - 0.5 * Math.cos(t * 0.28);
      this._applyStageTransform(1.0 + sway * 0.038, -sway * 0.45, sway * 0.35);
      this.overlay.style.opacity = "1";
      if (this.content) {
        this.content.style.opacity = "1";
        this.content.style.transform = "translate(-50%, -50%) scale(1)";
      }
    } else if (this.mode === "warping") {
      const dur = 1850;
      warpP = Math.min(1, (now - this.modeStart) / dur);
      const zEase = easeInOutCubic(warpP);
      // Smooth continuous zoom straight UP through the open starry sky above the mountains
      const scale = this.warpBaseScale + (2.35 - this.warpBaseScale) * zEase;
      const tx = this.warpBaseX * (1 - zEase);
      const ty = this.warpBaseY + 26.0 * easeInCubic(Math.min(1, warpP * 1.15));
      this._applyStageTransform(scale, tx, ty);

      // Gently dissolve text & button right at lift-off so the sky opens cleanly
      if (this.content) {
        const cFade = 1 - smoothstep(0.0, 0.26, warpP);
        const cLift = easeOutCubic(Math.min(1, warpP / 0.35));
        this.content.style.opacity = cFade.toFixed(3);
        this.content.style.transform = `translate(-50%, calc(-50% - ${(cLift * 24).toFixed(1)}px)) scale(${(1 + cLift * 0.08).toFixed(3)})`;
      }

      // Smooth crossfade directly into the live 3D Milky Way camera arrival
      overlayAlpha = 1 - smoothstep(0.32, 0.94, warpP);
      this.overlay.style.opacity = overlayAlpha.toFixed(3);

      warpIntensity = Math.sin(Math.pow(warpP, 0.8) * Math.PI);

      // Trigger HUD fade-in once the warp is clearly gliding into open space
      if (!this.hudRevealed && warpP >= 0.62) {
        this.hudRevealed = true;
        if (this.onRevealHUD) this.onRevealHUD();
      }

      if (warpP >= 1) {
        this.overlay.classList.add("is-dismissed");
        this.overlay.style.visibility = "hidden";
        this.overlay.style.opacity = "0";
        this.mode = "hidden";
        this.rafId = 0;
        return;
      }
    } else if (this.mode === "restoring") {
      const rp = Math.min(1, (now - this.modeStart) / 950);
      const e = easeOutCubic(rp);
      this._applyStageTransform(1.28 - 0.28 * e, 0, (1 - e) * 6.0);
      this.overlay.style.opacity = e.toFixed(3);
      if (this.content) {
        const cf = smoothstep(0.35, 1.0, rp);
        this.content.style.opacity = cf.toFixed(3);
        this.content.style.transform = `translate(-50%, calc(-50% + ${((1 - cf) * 14).toFixed(1)}px)) scale(1)`;
      }
      if (rp >= 1) {
        this.mode = "idle";
      }
    }

    ctx.clearRect(0, 0, w, h);

    // 1. Twinkling delicate stars over the upper sky
    const envFade = this.mode === "warping" ? 1 - smoothstep(0.05, 0.55, warpP) : 1;
    if (envFade > 0.01) {
      for (let i = 0; i < this.twinkles.length; i++) {
        const s = this.twinkles[i];
        const tw = Math.pow(0.5 + 0.5 * Math.sin(t * s.speed + s.phase), 2.4);
        const a = (0.14 + tw * 0.72) * envFade;
        ctx.fillStyle = s.warm
          ? `rgba(255, 224, 168, ${a.toFixed(3)})`
          : `rgba(232, 244, 255, ${a.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x * w, s.y * h, s.r * (0.75 + tw * 0.55), 0, Math.PI * 2);
        ctx.fill();
      }

      // 2. Warm golden fireflies rising from the meadow & lantern (pre-baked sprite!)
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
        const glow = Math.sin(f.life * Math.PI) * (0.55 + 0.45 * Math.sin(t * 3.1 + f.phase)) * envFade;
        if (glow <= 0.02) continue;
        const sz = f.r * 10.5;
        ctx.globalAlpha = glow * 0.85;
        ctx.drawImage(this.fireflySprite, f.x * w - sz * 0.5, f.y * h - sz * 0.5, sz, sz);
      }
      ctx.globalAlpha = 1;
    }

    // 3. Occasional subtle shooting star in the moonlit intro sky
    if (this.mode === "idle" && t >= this.nextMeteorAt) {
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
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(m.x, m.y);
      ctx.stroke();
    }

    // 4. Batched, butter-smooth starlight zoom warp (2 stroke batches total — zero GC!)
    if (this.mode === "warping" && warpIntensity > 0.01) {
      const cx = w * 0.5;
      const cy = h * 0.28;
      const diag = Math.hypot(w, h) * 0.78;

      // Soft portal glow bloom right as sky dissolves into space
      const flash = Math.exp(-Math.pow((warpP - 0.46) / 0.17, 2)) * 0.38;
      if (flash > 0.01) {
        const pSize = diag * (0.9 + warpP * 0.6);
        ctx.globalAlpha = flash;
        ctx.drawImage(this.portalSprite, cx - pSize * 0.5, cy - pSize * 0.5, pSize, pSize);
        ctx.globalAlpha = 1;
      }

      const advance = 0.55 + warpIntensity * 2.25;
      for (const ws of this.warpStreaks) {
        ws.dist += ws.speed * dt * advance;
      }

      // Cool white-blue streak batch
      ctx.strokeStyle = `rgba(218, 236, 255, ${(warpIntensity * 0.62).toFixed(3)})`;
      ctx.lineWidth = 1.15 + warpIntensity * 0.75;
      ctx.beginPath();
      for (const ws of this.warpStreaks) {
        if (ws.warm) continue;
        const r0 = ws.dist * diag * 0.58;
        const r1 = (ws.dist + ws.len * (0.55 + warpIntensity * 2.0)) * diag * 0.58;
        ctx.moveTo(cx + ws.cos * r0, cy + ws.sin * r0);
        ctx.lineTo(cx + ws.cos * r1, cy + ws.sin * r1);
      }
      ctx.stroke();

      // Warm champagne streak batch
      ctx.strokeStyle = `rgba(255, 226, 174, ${(warpIntensity * 0.68).toFixed(3)})`;
      ctx.lineWidth = 1.3 + warpIntensity * 0.8;
      ctx.beginPath();
      for (const ws of this.warpStreaks) {
        if (!ws.warm) continue;
        const r0 = ws.dist * diag * 0.58;
        const r1 = (ws.dist + ws.len * (0.55 + warpIntensity * 2.0)) * diag * 0.58;
        ctx.moveTo(cx + ws.cos * r0, cy + ws.sin * r0);
        ctx.lineTo(cx + ws.cos * r1, cy + ws.sin * r1);
      }
      ctx.stroke();
    }

    this.rafId = requestAnimationFrame(this._loop);
  }
}
