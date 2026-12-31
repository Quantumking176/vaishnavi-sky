/**
 * Ultra-smooth, continuous tapered yellow PC cursor comet trail + expanding
 * golden ripple waves whenever a "Make a Wish" shooting star is caught.
 *
 * Why ZERO dots / beads when fading:
 * - Raw mouse points are spring-smoothed, arc-length trimmed (short & sleek),
 *   and refined with Chaikin spline smoothing (no sharp corners or overshoot).
 * - Rendered as TWO single closed tapered ribbon polygons (soft glow + crisp core)
 *   filled with a single smooth tail->head linear gradient — zero overlapping
 *   line-cap joints, zero dashed/dotted fading artifacts!
 * - Demand-driven rAF: sleeps at 0% CPU/GPU when idle.
 */
function chaikinSmooth(pts, passes = 2) {
  let curr = pts;
  for (let p = 0; p < passes; p++) {
    if (curr.length < 3) break;
    const out = [curr[0]];
    for (let i = 0; i < curr.length - 1; i++) {
      const a = curr[i];
      const b = curr[i + 1];
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      out.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    out.push(curr[curr.length - 1]);
    curr = out;
  }
  return curr;
}

export class SkyOverlayFX {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.enabled = false;

    this.points = [];  // raw smoothed spine points { x, y, age }
    this.ripples = []; // expanding golden wish ripples
    this.burstSparks = []; // only used when catching a Wish Meteor

    this.trailLife = 0.34;     // short, crisp fade duration (seconds)
    this.maxArcPx = 148;       // sleek compact max ribbon length (pixels)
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
        this.points.push({ x, y, age: 0 });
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
      this.burstSparks = [];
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
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = 48 + Math.random() * 112;
      this.burstSparks.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        age: 0,
        life: 0.72 + Math.random() * 0.5,
        r: 1.3 + Math.random() * 1.9,
        bright: i % 2 === 0,
      });
    }
    this._kick();
  }

  _drawTaperedRibbon(ctx, curve, maxHalfW, headAlpha, rgbGlow, rgbCore) {
    const n = curve.length;
    if (n < 2) return;

    const tail = curve[0];
    const head = curve[n - 1];
    if (Math.hypot(head.x - tail.x, head.y - tail.y) < 1.0) return;

    const left = new Array(n);
    const right = new Array(n);

    for (let i = 0; i < n; i++) {
      const p0 = i > 0 ? curve[i - 1] : curve[i];
      const p1 = i < n - 1 ? curve[i + 1] : curve[i];
      let tx = p1.x - p0.x;
      let ty = p1.y - p0.y;
      const len = Math.hypot(tx, ty) || 1;
      tx /= len; ty /= len;
      const nx = -ty, ny = tx;

      // Smooth teardrop taper: razor point at tail (0) -> sleek curve -> rounded head (1)
      const t = i / (n - 1);
      const taper = Math.pow(t, 1.35) * (t < 0.92 ? 1.0 : 1.0 - Math.pow((t - 0.92) / 0.08, 2) * 0.25);
      const hw = maxHalfW * taper;
      left[i] = { x: curve[i].x + nx * hw, y: curve[i].y + ny * hw };
      right[i] = { x: curve[i].x - nx * hw, y: curve[i].y - ny * hw };
    }

    const grad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
    grad.addColorStop(0.0, `rgba(${rgbGlow}, 0)`);
    grad.addColorStop(0.32, `rgba(${rgbGlow}, ${(headAlpha * 0.24).toFixed(3)})`);
    grad.addColorStop(0.72, `rgba(${rgbGlow}, ${(headAlpha * 0.68).toFixed(3)})`);
    grad.addColorStop(1.0, `rgba(${rgbCore}, ${headAlpha.toFixed(3)})`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(left[0].x, left[0].y);
    for (let i = 1; i < n; i++) ctx.lineTo(left[i].x, left[i].y);
    for (let i = n - 1; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
    ctx.closePath();
    ctx.fill();
  }

  _loop(now) {
    const dt = Math.min(0.04, Math.max(0.001, (now - this.lastTime) * 0.001));
    this.lastTime = now;
    const ctx = this.ctx;

    // 1. Frame-rate independent spring follow toward exact cursor position
    if (this.target && this.head) {
      const follow = 1 - Math.exp(-42 * dt);
      const nx = this.head.x + (this.target.x - this.head.x) * follow;
      const ny = this.head.y + (this.target.y - this.head.y) * follow;
      const dx = nx - (this.lastEmit?.x ?? nx);
      const dy = ny - (this.lastEmit?.y ?? ny);
      const dist = Math.hypot(dx, dy);

      if (dist > 1.2) {
        // Break cleanly if cursor jumped far (e.g. re-entered window)
        if (dist > 220) {
          this.points = [{ x: nx, y: ny, age: 0 }];
        } else {
          this.points.push({ x: nx, y: ny, age: 0 });
        }
        this.lastEmit = { x: nx, y: ny };
      }
      this.head.x = nx;
      this.head.y = ny;
    }

    // 2. Smoothly age & retract tail points + enforce compact max arc length
    for (let i = this.points.length - 1; i >= 0; i--) {
      this.points[i].age += dt;
      if (this.points[i].age >= this.trailLife) {
        this.points.splice(i, 1);
      }
    }
    let arc = 0;
    for (let i = this.points.length - 1; i > 0; i--) {
      arc += Math.hypot(this.points[i].x - this.points[i - 1].x, this.points[i].y - this.points[i - 1].y);
      if (arc > this.maxArcPx) {
        this.points.splice(0, i - 1);
        break;
      }
    }

    ctx.clearRect(0, 0, this.width, this.height);

    // 3. Draw ONE continuous silky tapered yellow comet ribbon (zero dots, zero seams!)
    const pts = this.points;
    if (pts.length >= 2) {
      // Smooth overall fade as cursor stops moving
      const headAge = pts[pts.length - 1].age;
      const globalFade = Math.pow(Math.max(0, 1 - headAge / this.trailLife), 1.25);

      if (globalFade > 0.01) {
        const curve = chaikinSmooth(pts, 2);
        ctx.save();
        ctx.globalCompositeOperation = "lighter";

        // Soft outer golden halo ribbon
        this._drawTaperedRibbon(ctx, curve, 5.2 * (0.45 + 0.55 * globalFade), globalFade * 0.30, "255, 200, 28", "255, 224, 68");
        // Crisp slender sunlit yellow core ribbon
        this._drawTaperedRibbon(ctx, curve, 1.9 * (0.4 + 0.6 * globalFade), globalFade * 0.92, "255, 218, 48", "255, 248, 152");

        // Delicate luminous comet tip right under the cursor while moving
        const tip = curve[curve.length - 1];
        const tipR = 5.5 * globalFade;
        const tg = ctx.createRadialGradient(tip.x, tip.y, 0, tip.x, tip.y, tipR);
        tg.addColorStop(0.0, `rgba(255, 250, 178, ${(globalFade * 0.85).toFixed(3)})`);
        tg.addColorStop(0.45, `rgba(255, 218, 52, ${(globalFade * 0.32).toFixed(3)})`);
        tg.addColorStop(1.0, "rgba(255, 200, 24, 0)");
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, tipR, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }
    }

    // 4. Celebratory wish-catch sparks (never spawned on normal cursor trail!)
    if (this.burstSparks.length) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (let i = this.burstSparks.length - 1; i >= 0; i--) {
        const s = this.burstSparks[i];
        s.age += dt;
        if (s.age >= s.life) {
          this.burstSparks.splice(i, 1);
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        const drag = Math.pow(0.92, dt * 60);
        s.vx *= drag;
        s.vy *= drag;
        const a = Math.pow(1 - s.age / s.life, 1.5);
        ctx.fillStyle = s.bright
          ? `rgba(255, 246, 148, ${(a * 0.9).toFixed(3)})`
          : `rgba(255, 214, 52, ${(a * 0.78).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * (0.4 + 0.6 * a), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Expanding golden wish ripples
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

    const headSettled = !this.target || !this.head || Math.hypot(this.target.x - this.head.x, this.target.y - this.head.y) < 0.35;
    if (pts.length || this.burstSparks.length || this.ripples.length || !headSettled) {
      this.rafId = requestAnimationFrame(this._loop);
    } else {
      this.rafId = 0;
    }
  }
}
