/**
 * Whisper-thin PC cursor stardust comet trail + expanding golden
 * ripple waves whenever a "Make a Wish" shooting star is caught!
 * Demand-driven rAF: sleeps at 0% CPU/GPU whenever there is nothing to draw.
 */
export class SkyOverlayFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.35);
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
      this.trail.push({ x, y, age: 0, life: 0.45 });
      if (this.trail.length > 28) this.trail.shift();

      if (this.lastPos) {
        const d = Math.hypot(x - this.lastPos.x, y - this.lastPos.y);
        if (d > 8) {
          const count = Math.min(2, Math.floor(d / 14));
          for (let i = 0; i < count; i++) {
            this.sparks.push({
              x: x + (Math.random() - 0.5) * 6,
              y: y + (Math.random() - 0.5) * 6,
              vx: (Math.random() - 0.5) * 24,
              vy: (Math.random() - 0.5) * 24 - 6,
              age: 0,
              life: 0.4 + Math.random() * 0.36,
              r: 0.8 + Math.random() * 1.3,
              warm: Math.random() < 0.45,
            });
          }
          if (this.sparks.length > 60) this.sparks.splice(0, this.sparks.length - 60);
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
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.35);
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
    this.ripples.push({ x, y, age: 0, life: 1.0 });
    this.ripples.push({ x, y, age: -0.14, life: 1.1 });
    for (let i = 0; i < 20; i++) {
      const ang = (i / 20) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 48 + Math.random() * 110;
      this.sparks.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        age: 0,
        life: 0.68 + Math.random() * 0.5,
        r: 1.3 + Math.random() * 1.9,
        warm: i % 3 !== 0,
      });
    }
    this._kick();
  }

  _loop(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    const ctx = this.ctx;

    ctx.clearRect(0, 0, this.width, this.height);

    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].age += dt;
      if (this.trail[i].age >= this.trail[i].life) this.trail.splice(i, 1);
    }
    if (this.trail.length > 1) {
      ctx.lineCap = "round";
      for (let i = 1; i < this.trail.length; i++) {
        const a = this.trail[i - 1];
        const b = this.trail[i];
        if (Math.hypot(b.x - a.x, b.y - a.y) > 120) continue;
        const lifeT = 1 - b.age / b.life;
        const posT = i / this.trail.length;
        ctx.strokeStyle = `rgba(255, 232, 188, ${(lifeT * posT * 0.36).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.6, posT * 2.2 * lifeT);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= Math.pow(0.94, dt * 60);
      s.vy *= Math.pow(0.94, dt * 60);
      const a = Math.pow(1 - s.age / s.life, 1.4);
      ctx.fillStyle = s.warm
        ? `rgba(255, 224, 152, ${(a * 0.85).toFixed(3)})`
        : `rgba(220, 238, 255, ${(a * 0.8).toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (0.4 + 0.6 * a), 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age < 0) continue;
      if (r.age >= r.life) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = r.age / r.life;
      const rad = 10 + Math.pow(p, 0.72) * 115;
      const a = Math.pow(1 - p, 1.5);
      ctx.strokeStyle = `rgba(255, 224, 156, ${(a * 0.78).toFixed(3)})`;
      ctx.lineWidth = 1.8 * (1 - p * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sleep cleanly when empty so idle mobile CPU/GPU usage is 0%!
    if (this.trail.length || this.sparks.length || this.ripples.length) {
      this.rafId = requestAnimationFrame(this._loop);
    } else {
      this.rafId = 0;
    }
  }
}
