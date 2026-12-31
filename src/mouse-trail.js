/**
 * Luminous golden-yellow PC cursor stardust comet trail + expanding golden
 * ripple waves whenever a "Make a Wish" shooting star is caught!
 * Demand-driven rAF: sleeps at 0% CPU/GPU whenever there is nothing to draw.
 */
export class SkyOverlayFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.enabled = false;
    this.trail = [];
    this.sparks = [];
    this.ripples = [];
    this.lastPos = null;
    this.rafId = 0;
    this.lastTime = performance.now();

    this._onResize = () => this.resize();
    this._onMove = (e) => {
      if (!this.enabled || e.pointerType === "touch") return;
      const x = e.clientX, y = e.clientY;
      // Longer, longer-lasting yellow stardust comet ribbon
      this.trail.push({ x, y, age: 0, life: 1.05 });
      if (this.trail.length > 72) this.trail.shift();

      if (this.lastPos) {
        const d = Math.hypot(x - this.lastPos.x, y - this.lastPos.y);
        if (d > 5) {
          const count = Math.min(3, Math.floor(d / 10));
          for (let i = 0; i < count; i++) {
            const bright = Math.random() < 0.35;
            this.sparks.push({
              x: x + (Math.random() - 0.5) * 9,
              y: y + (Math.random() - 0.5) * 9,
              vx: (Math.random() - 0.5) * 28,
              vy: (Math.random() - 0.5) * 28 - 4,
              age: 0,
              life: 0.82 + Math.random() * 0.65,
              r: bright ? 1.5 + Math.random() * 1.4 : 0.9 + Math.random() * 1.3,
              bright,
            });
          }
          if (this.sparks.length > 115) this.sparks.splice(0, this.sparks.length - 115);
        }
      }
      this.lastPos = { x, y };
      this._kick();
    };
    this._onLeave = () => { this.lastPos = null; };

    window.addEventListener("resize", this._onResize);
    window.addEventListener("pointermove", this._onMove, { passive: true });
    window.addEventListener("pointerleave", this._onLeave);
    this.resize();
    this._loop = this._loop.bind(this);
  }

  _kick() {
    if (!this.rafId) {
      this.lastTime = performance.now();
      this.rafId = requestAnimationFrame(this._loop);
    }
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

  setEnabled(on) {
    this.enabled = !!on;
    if (!on) {
      this.trail = [];
      this.sparks = [];
      this.ripples = [];
      this.lastPos = null;
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = 0;
      }
      this.ctx.clearRect(0, 0, this.width, this.height);
    }
  }

  burstWish(x, y) {
    this.ripples.push({ x, y, age: 0, life: 1.05 });
    this.ripples.push({ x, y, age: -0.14, life: 1.15 });
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 48 + Math.random() * 115;
      this.sparks.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        age: 0,
        life: 0.78 + Math.random() * 0.55,
        r: 1.4 + Math.random() * 2.0,
        bright: i % 2 === 0,
      });
    }
    this._kick();
  }

  _loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Rich glowing yellow comet trail (soft outer halo + crisp bright yellow core)
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].age += dt;
      if (this.trail[i].age >= this.trail[i].life) this.trail.splice(i, 1);
    }
    if (this.trail.length > 1) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const n = this.trail.length;
      for (let i = 1; i < n; i++) {
        const a = this.trail[i - 1];
        const b = this.trail[i];
        if (Math.hypot(b.x - a.x, b.y - a.y) > 150) continue;
        const lifeT = Math.max(0, 1 - b.age / b.life);
        const fade = lifeT * lifeT;
        const posT = i / n;
        const weight = posT * lifeT;

        // Soft warm yellow outer glow
        ctx.strokeStyle = `rgba(255, 206, 36, ${(fade * posT * 0.28).toFixed(3)})`;
        ctx.lineWidth = Math.max(1.2, weight * 8.5);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();

        // Crisp sunlit yellow core thread
        ctx.strokeStyle = `rgba(255, 238, 102, ${(fade * (0.28 + 0.68 * posT)).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.7, weight * 3.1);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. Lingering golden-yellow stardust sparks
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.955, dt * 60);
      s.vy *= Math.pow(0.955, dt * 60);
      const a = Math.pow(1 - s.age / s.life, 1.35);
      ctx.fillStyle = s.bright
        ? `rgba(255, 244, 138, ${(a * 0.92).toFixed(3)})`
        : `rgba(255, 212, 46, ${(a * 0.82).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (0.35 + 0.65 * a), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 3. Expanding yellow wish ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age < 0) continue;
      if (r.age >= r.life) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = r.age / r.life;
      const rad = 10 + Math.pow(p, 0.72) * 118;
      const a = Math.pow(1 - p, 1.45);
      ctx.strokeStyle = `rgba(255, 224, 72, ${(a * 0.82).toFixed(3)})`;
      ctx.lineWidth = 2.0 * (1 - p * 0.55);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sleep cleanly when empty so idle mobile CPU/GPU usage is 0%
    if (this.trail.length || this.sparks.length || this.ripples.length) {
      this.rafId = requestAnimationFrame(this._loop);
    } else {
      this.rafId = 0;
    }
  }
}
