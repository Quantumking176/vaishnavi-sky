/**
 * Ultra-smooth, sleek yellow PC cursor comet trail + expanding golden
 * ripple waves whenever a "Make a Wish" shooting star is caught.
 *
 * Smoothness design:
 * - Exponentially smoothed pointer follower + dense midpoint interpolation
 *   eliminates jagged raw mouse steps at 60 / 120 / 144 Hz.
 * - Drawn as a true quadratic Bezier spline curve (zero sharp corners!).
 * - Compact, short-lived luminous ribbon so it feels delicate and classy.
 * - Demand-driven rAF: sleeps at 0% CPU/GPU when idle.
 */
export class SkyOverlayFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.enabled = false;

    this.points = [];  // smoothed spline trail points { x, y, age, life }
    this.sparks = [];  // delicate yellow stardust motes
    this.ripples = []; // expanding golden wish ripples

    this.target = null;
    this.head = null;
    this.lastEmit = null;
    this.rafId = 0;
    this.lastTime = performance.now();

    this._onResize = () => this.resize();
    this._onMove = (e) => {
      if (!this.enabled || e.pointerType === "touch") return;
      const x = e.clientX;
      const y = e.clientY;
      this.target = { x, y };
      if (!this.head) {
        this.head = { x, y };
        this.lastEmit = { x, y };
        this.points.push({ x, y, age: 0, life: 0.34 });
      }
      this._kick();
    };
    this._onLeave = () => {
      this.target = null;
      this.head = null;
      this.lastEmit = null;
    };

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
      this.points = [];
      this.sparks = [];
      this.ripples = [];
      this.target = null;
      this.head = null;
      this.lastEmit = null;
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
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 48 + Math.random() * 110;
      this.sparks.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        age: 0,
        life: 0.72 + Math.random() * 0.5,
        r: 1.2 + Math.random() * 1.8,
        bright: i % 2 === 0,
      });
    }
    this._kick();
  }

  _loop(now) {
    const dt = Math.min(0.04, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    const ctx = this.ctx;

    // 1. Frame-rate independent spring smoothing toward exact cursor position
    if (this.target && this.head) {
      const follow = 1 - Math.exp(-38 * dt);
      const nx = this.head.x + (this.target.x - this.head.x) * follow;
      const ny = this.head.y + (this.target.y - this.head.y) * follow;
      const dx = nx - (this.lastEmit?.x ?? nx);
      const dy = ny - (this.lastEmit?.y ?? ny);
      const dist = Math.hypot(dx, dy);

      if (dist > 1.8) {
        // Subdivide fast sweeps into tiny evenly spaced samples so curve stays silk-smooth
        const steps = Math.min(6, Math.max(1, Math.ceil(dist / 6)));
        for (let s = 1; s <= steps; s++) {
          const f = s / steps;
          this.points.push({
            x: (this.lastEmit?.x ?? nx) + dx * f,
            y: (this.lastEmit?.y ?? ny) + dy * f,
            age: 0,
            life: 0.34,
          });
        }
        if (this.points.length > 26) {
          this.points.splice(0, this.points.length - 26);
        }

        // Occasional delicate yellow stardust mote
        if (dist > 7 && this.sparks.length < 44) {
          this.sparks.push({
            x: nx + (Math.random() - 0.5) * 5,
            y: ny + (Math.random() - 0.5) * 5,
            vx: -dx * 0.8 + (Math.random() - 0.5) * 16,
            vy: -dy * 0.8 + (Math.random() - 0.5) * 16 - 4,
            age: 0,
            life: 0.42 + Math.random() * 0.28,
            r: 0.8 + Math.random() * 1.15,
            bright: Math.random() < 0.4,
          });
        }

        this.lastEmit = { x: nx, y: ny };
      }
      this.head.x = nx;
      this.head.y = ny;

      // Once settled right on the cursor, release target so idle loop sleeps
      if (Math.hypot(this.target.x - this.head.x, this.target.y - this.head.y) < 0.35 && this.points.length === 0) {
        this.target = null;
      }
    }

    // Age & prune points
    for (let i = this.points.length - 1; i >= 0; i--) {
      this.points[i].age += dt;
      if (this.points[i].age >= this.points[i].life) this.points.splice(i, 1);
    }

    ctx.clearRect(0, 0, this.width, this.height);

    // 2. Smooth tapered yellow quadratic-Bezier spline ribbon
    const pts = this.points;
    if (pts.length >= 2) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const n = pts.length;

      for (let i = 1; i < n; i++) {
        const prev = pts[i - 1];
        const curr = pts[i];
        const next = i + 1 < n ? pts[i + 1] : curr;

        // Break cleanly on huge teleport jumps
        if (Math.hypot(curr.x - prev.x, curr.y - prev.y) > 90) continue;

        const lifeT = Math.max(0, 1 - curr.age / curr.life);
        const posT = i / (n - 1);
        const w = Math.pow(posT, 0.85) * lifeT;
        if (w < 0.02) continue;

        // Midpoint Bezier coordinates -> C1-continuous ultra-smooth curve!
        const mx0 = i === 1 ? prev.x : (prev.x + curr.x) * 0.5;
        const my0 = i === 1 ? prev.y : (prev.y + curr.y) * 0.5;
        const mx1 = i === n - 1 ? curr.x : (curr.x + next.x) * 0.5;
        const my1 = i === n - 1 ? curr.y : (curr.y + next.y) * 0.5;

        // Subtle warm yellow outer glow
        ctx.strokeStyle = `rgba(255, 208, 42, ${(w * w * 0.24).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, w * 4.2);
        ctx.beginPath();
        ctx.moveTo(mx0, my0);
        ctx.quadraticCurveTo(curr.x, curr.y, mx1, my1);
        ctx.stroke();

        // Crisp sunlit yellow core thread
        ctx.strokeStyle = `rgba(255, 240, 108, ${(w * (0.28 + 0.62 * posT)).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.6, w * 1.75);
        ctx.beginPath();
        ctx.moveTo(mx0, my0);
        ctx.quadraticCurveTo(curr.x, curr.y, mx1, my1);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 3. Delicate drifting yellow stardust motes
    if (this.sparks.length) {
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
        const drag = Math.pow(0.92, dt * 60);
        s.vx *= drag;
        s.vy *= drag;
        const a = Math.pow(1 - s.age / s.life, 1.5);
        ctx.fillStyle = s.bright
          ? `rgba(255, 246, 148, ${(a * 0.88).toFixed(3)})`
          : `rgba(255, 214, 52, ${(a * 0.72).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (0.4 + 0.6 * a), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 4. Expanding golden wish ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age < 0) continue;
      if (r.age >= r.life) {
        this.ripples.splice(i, 1);
        continue;
      }
      const p = r.age / r.life;
      const rad = 10 + Math.pow(p, 0.72) * 114;
      const a = Math.pow(1 - p, 1.45);
      ctx.strokeStyle = `rgba(255, 224, 72, ${(a * 0.8).toFixed(3)})`;
      ctx.lineWidth = 1.9 * (1 - p * 0.55);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Sleep at 0% CPU when trail, sparks, and ripples have finished fading
    const headSettled = !this.target || !this.head || Math.hypot(this.target.x - this.head.x, this.target.y - this.head.y) < 0.35;
    if (pts.length || this.sparks.length || this.ripples.length || !headSettled) {
      this.rafId = requestAnimationFrame(this._loop);
    } else {
      this.rafId = 0;
    }
  }
}
