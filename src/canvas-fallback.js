import { MILKY_WAY_CORE_DIR, MILKY_WAY_NORMAL } from "./stars-layout.js?v=20261231v12";

/**
 * Ultra-fast Canvas 2D fallback renderer (60 FPS even on mobile WebView!):
 * - Pre-baked radial glow sprites for Milky Way clouds, dark dust rifts & clusters
 *   (zero per-frame createRadialGradient allocations!)
 * - Crisp fast dots for faint distant background stars, glowing sprites for hero stars
 * - 36 bright champagne-gold Favorite stars with diamond diffraction spikes
 * - Secret golden favorite constellation lines on hover/filter
 * - Radiant Polaris North Star crowning the top of the heart
 * - Realistic meteor showers + big golden Wish Bolides
 */
export class Canvas2DBackend {
  constructor(canvas, layout, count, forceSoftware = false) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", forceSoftware ? { willReadFrequently: true } : undefined);
    this.layout = layout;
    this.count = count;
    this.width = 1;
    this.height = 1;
    this.dpr = 1;

    this.sprites = {
      oBlue: this._makeSprite([168, 208, 255], 36),
      ice: this._makeSprite([218, 236, 255], 36),
      white: this._makeSprite([250, 250, 255], 36),
      lavender: this._makeSprite([212, 194, 255], 36),
      pearl: this._makeSprite([255, 245, 230], 36),
      champagne: this._makeSprite([255, 214, 155], 36),
      favGold: this._makeSprite([255, 224, 142], 56),
      amber: this._makeSprite([255, 190, 134], 36),
      rose: this._makeSprite([252, 174, 190], 36),
    };

    // Pre-baked soft cloud sprites so Milky Way costs ~10x less per frame than createRadialGradient!
    this.cloudSprites = {
      gold: this._makeCloud([214, 160, 128]),
      blue: this._makeCloud([68, 108, 206]),
      violet: this._makeCloud([126, 86, 174]),
      rose: this._makeCloud([168, 106, 148]),
      heart: this._makeCloud([246, 134, 168]),
      rift: this._makeCloud([3, 5, 14], 0.92),
    };

    this.starSprite = new Array(count);
    for (let i = 0; i < count; i++) {
      if (layout.favs[i] > 0.5) {
        this.starSprite[i] = this.sprites.favGold;
        continue;
      }
      const r = layout.colors[i * 3];
      const g = layout.colors[i * 3 + 1];
      const b = layout.colors[i * 3 + 2];
      if (layout.groups[i] > 0.5) {
        this.starSprite[i] = r - b > 0.25 ? this.sprites.rose : g > 0.9 ? this.sprites.pearl : this.sprites.champagne;
      } else if (b > r + 0.14) {
        this.starSprite[i] = g < 0.8 ? this.sprites.lavender : this.sprites.oBlue;
      } else if (b > r + 0.04) {
        this.starSprite[i] = this.sprites.ice;
      } else if (r > b + 0.22) {
        this.starSprite[i] = this.sprites.amber;
      } else if (r > b + 0.08) {
        this.starSprite[i] = this.sprites.champagne;
      } else {
        this.starSprite[i] = this.sprites.white;
      }
    }

    // Fast CSS fill colors for distant background stars (zero drawImage overhead for thousands of pinpoints!)
    this.bgFill = new Array(layout.bgCount);
    for (let i = 0; i < layout.bgCount; i++) {
      const r = Math.round(layout.bgColors[i * 3] * 255);
      const g = Math.round(layout.bgColors[i * 3 + 1] * 255);
      const b = Math.round(layout.bgColors[i * 3 + 2] * 255);
      this.bgFill[i] = `rgb(${r},${g},${b})`;
    }

    // Milky Way star-cloud anchors + dark dust lane rift anchors
    const n = MILKY_WAY_NORMAL;
    const c = MILKY_WAY_CORE_DIR;
    const tx = n[1] * c[2] - n[2] * c[1];
    const ty = n[2] * c[0] - n[0] * c[2];
    const tz = n[0] * c[1] - n[1] * c[0];
    this.mwCloudAnchors = [];
    this.mwRiftAnchors = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const dx = c[0] * ca + tx * sa;
      const dy = c[1] * ca + ty * sa;
      const dz = c[2] * ca + tz * sa;
      const coreAmt = Math.max(0, ca);
      this.mwCloudAnchors.push({
        dir: [dx, dy, dz],
        r: 0.24 + coreAmt * 0.18,
        alpha: 0.10 + coreAmt * 0.18,
        sprite: coreAmt > 0.42
          ? this.cloudSprites.gold
          : i % 3 === 0 ? this.cloudSprites.blue : i % 3 === 1 ? this.cloudSprites.violet : this.cloudSprites.rose,
      });
      if (coreAmt > 0.18) {
        const wobble = Math.sin(a * 3.1 + 0.8) * 0.032;
        this.mwRiftAnchors.push({
          dir: [dx + n[0] * wobble, dy + n[1] * wobble, dz + n[2] * wobble],
          r: 0.11 + coreAmt * 0.07,
          alpha: 0.26 + coreAmt * 0.24,
        });
      }
    }

    this.clusterHalos = (layout.clusterHalos || []).map((ch) => ({
      ...ch,
      sprite: this._makeCloud(ch.rgb, 0.72),
    }));
  }

  _makeSprite(rgb, s = 36) {
    const c = document.createElement("canvas");
    c.width = s;
    c.height = s;
    const ctx = c.getContext("2d");
    const half = s / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, "rgba(255, 253, 248, 1)");
    g.addColorStop(0.16, `rgba(${Math.min(255, rgb[0] + 22)}, ${Math.min(255, rgb[1] + 20)}, ${Math.min(255, rgb[2] + 18)}, 0.92)`);
    g.addColorStop(0.4, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.34)`);
    g.addColorStop(0.72, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.08)`);
    g.addColorStop(1.0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return c;
  }

  _makeCloud(rgb, peak = 0.8) {
    const s = 96;
    const c = document.createElement("canvas");
    c.width = s;
    c.height = s;
    const ctx = c.getContext("2d");
    const half = s / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${peak})`);
    g.addColorStop(0.45, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(peak * 0.36).toFixed(2)})`);
    g.addColorStop(1.0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return c;
  }

  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(dpr, 1.25);
    this.canvas.width = Math.max(1, Math.floor(width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(height * this.dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    // Cache backdrop gradient once per resize
    const bg = this.ctx.createRadialGradient(width * 0.48, height * 0.44, 0, width * 0.5, height * 0.5, Math.max(width, height) * 0.82);
    bg.addColorStop(0, "#0b1126");
    bg.addColorStop(0.55, "#050814");
    bg.addColorStop(1, "#020309");
    this.bgGrad = bg;
  }

  render(state) {
    const ctx = this.ctx;
    const w = this.width;
    const h = this.height;
    const t = state.time;
    const vp = state.vpMat;
    const heartReveal = state.heartReveal;
    const activeYear = state.activeYear;
    const audio = state.audio || { bass: 0, shimmer: 0, overall: 0 };
    const L = this.layout;

    // 1. Deep night sky base
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.bgGrad || "#050814";
    ctx.fillRect(0, 0, w, h);

    // 2. Layered Milky Way star-clouds & warm galactic bulge (pre-baked sprites!)
    ctx.globalCompositeOperation = "lighter";
    const span = Math.max(w, h);
    const mwBreath = 1 + audio.bass * 0.14;
    for (let i = 0; i < this.mwCloudAnchors.length; i++) {
      const m = this.mwCloudAnchors[i];
      const wx = m.dir[0] * 320, wy = m.dir[1] * 320, wz = m.dir[2] * 320;
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 1) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      const rad = span * m.r;
      if (sx < -rad || sx > w + rad || sy < -rad || sy > h + rad) continue;
      ctx.globalAlpha = Math.min(0.45, m.alpha * mwBreath);
      ctx.drawImage(m.sprite, sx - rad, sy - rad, rad * 2, rad * 2);
    }

    // Star-cluster reflection nebulae
    for (let i = 0; i < this.clusterHalos.length; i++) {
      const ch = this.clusterHalos[i];
      const wx = ch.dir[0] * ch.radius, wy = ch.dir[1] * ch.radius, wz = ch.dir[2] * ch.radius;
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 1) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      const rad = span * (ch.spread * 2.2);
      if (sx < -rad || sx > w + rad || sy < -rad || sy > h + rad) continue;
      ctx.globalAlpha = Math.min(0.4, 0.22 + audio.shimmer * 0.08);
      ctx.drawImage(ch.sprite, sx - rad, sy - rad, rad * 2, rad * 2);
    }

    // 2b. Carve subtle Barnard dark dust rift lane across the bright Milky Way spine
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < this.mwRiftAnchors.length; i++) {
      const rf = this.mwRiftAnchors[i];
      const wx = rf.dir[0] * 310, wy = rf.dir[1] * 310, wz = rf.dir[2] * 310;
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 1) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      const rad = span * rf.r;
      if (sx < -rad || sx > w + rad || sy < -rad || sy > h + rad) continue;
      ctx.globalAlpha = rf.alpha;
      ctx.drawImage(this.cloudSprites.rift, sx - rad, sy - rad, rad * 2, rad * 2);
    }

    ctx.globalCompositeOperation = "lighter";

    // Soft rose-gold heart-core glow blooming when zoomed deep inside
    const originCw = vp[15];
    if (originCw > 1) {
      const ox = (vp[12] / originCw * 0.5 + 0.5) * w;
      const oy = (1 - (vp[13] / originCw * 0.5 + 0.5)) * h;
      const glowR = Math.min(w, h) * (0.2 + heartReveal * 0.36);
      ctx.globalAlpha = 0.04 + heartReveal * (0.18 + audio.bass * 0.07);
      ctx.drawImage(this.cloudSprites.heart, ox - glowR, oy - glowR, glowR * 2, glowR * 2);
    }

    // 3. Distant Milky Way & star-cluster background stars (fast fillRect pinpoints!)
    const bgPos = L.bgPositions;
    const bgSz = L.bgSizes;
    const bgPh = L.bgPhases;
    const stride = w < 640 ? 2 : 1;
    for (let i = 0; i < L.bgCount; i += stride) {
      const i3 = i * 3;
      const wx = bgPos[i3], wy = bgPos[i3 + 1], wz = bgPos[i3 + 2];
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 1) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      if (sx < -4 || sx > w + 4 || sy < -4 || sy > h + 4) continue;
      const tw = 0.62 + 0.38 * Math.sin(t * 0.9 + bgPh[i] * 6.283);
      const sz = bgSz[i] > 0.9 ? 2.1 : bgSz[i] > 0.5 ? 1.5 : 1.1;
      ctx.globalAlpha = Math.min(1, (0.26 + 0.48 * bgSz[i] + audio.shimmer * 0.08) * tw);
      ctx.fillStyle = this.bgFill[i];
      ctx.fillRect(sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }

    // 4. Delicate whisper constellation curve inside the hidden Heart
    if (heartReveal > 0.04) {
      const hl = L.heartLineVerts;
      const pulse = 0.20 + 0.06 * Math.sin(t * 1.4);
      ctx.strokeStyle = `rgba(255, 206, 178, ${(heartReveal * pulse).toFixed(3)})`;
      ctx.lineWidth = 0.9;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      for (let i = 0; i < hl.length; i += 6) {
        const cw1 = vp[3] * hl[i] + vp[7] * hl[i + 1] + vp[11] * hl[i + 2] + vp[15];
        const cw2 = vp[3] * hl[i + 3] + vp[7] * hl[i + 4] + vp[11] * hl[i + 5] + vp[15];
        if (cw1 <= 0.5 || cw2 <= 0.5) continue;
        const x1 = ((vp[0] * hl[i] + vp[4] * hl[i + 1] + vp[8] * hl[i + 2] + vp[12]) / cw1 * 0.5 + 0.5) * w;
        const y1 = (1 - ((vp[1] * hl[i] + vp[5] * hl[i + 1] + vp[9] * hl[i + 2] + vp[13]) / cw1 * 0.5 + 0.5)) * h;
        const x2 = ((vp[0] * hl[i + 3] + vp[4] * hl[i + 4] + vp[8] * hl[i + 5] + vp[12]) / cw2 * 0.5 + 0.5) * w;
        const y2 = (1 - ((vp[1] * hl[i + 3] + vp[5] * hl[i + 4] + vp[9] * hl[i + 5] + vp[13]) / cw2 * 0.5 + 0.5)) * h;
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
    }

    // 4b. Secret golden constellation lines connecting Favorites when in "★ Favs" view!
    if (activeYear === -1 && L.favLineVerts?.length) {
      const fl = L.favLineVerts;
      ctx.strokeStyle = "rgba(255, 224, 152, 0.28)";
      ctx.lineWidth = 0.85;
      ctx.globalAlpha = 1;
      ctx.beginPath();
      for (let i = 0; i < fl.length; i += 6) {
        const cw1 = vp[3] * fl[i] + vp[7] * fl[i + 1] + vp[11] * fl[i + 2] + vp[15];
        const cw2 = vp[3] * fl[i + 3] + vp[7] * fl[i + 4] + vp[11] * fl[i + 5] + vp[15];
        if (cw1 <= 1 || cw2 <= 1) continue;
        const x1 = ((vp[0] * fl[i] + vp[4] * fl[i + 1] + vp[8] * fl[i + 2] + vp[12]) / cw1 * 0.5 + 0.5) * w;
        const y1 = (1 - ((vp[1] * fl[i] + vp[5] * fl[i + 1] + vp[9] * fl[i + 2] + vp[13]) / cw1 * 0.5 + 0.5)) * h;
        const x2 = ((vp[0] * fl[i + 3] + vp[4] * fl[i + 4] + vp[8] * fl[i + 5] + vp[12]) / cw2 * 0.5 + 0.5) * w;
        const y2 = (1 - ((vp[1] * fl[i + 3] + vp[5] * fl[i + 4] + vp[9] * fl[i + 5] + vp[13]) / cw2 * 0.5 + 0.5)) * h;
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();
    }

    // 5. All 1,405 interactive photo stars (including 36 bright champagne-gold Favorites!)
    const pos = L.positions;
    const szArr = L.sizes;
    const phArr = L.phases;
    const grp = L.groups;
    const yrs = L.years;
    const favs = L.favs;
    const hScale = h * 0.44;

    for (let i = 0; i < this.count; i++) {
      const i3 = i * 3;
      const wx = pos[i3], wy = pos[i3 + 1], wz = pos[i3 + 2];
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 0.6) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      if (sx < -28 || sx > w + 28 || sy < -28 || sy > h + 28) continue;

      const isHeart = grp[i] > 0.5;
      const isFav = favs[i] > 0.5;
      const isHL = i === state.hoverIdx || i === state.selectIdx;
      const filterMatch = activeYear === 0 ? true : activeYear === -1 ? isFav : yrs[i] === activeYear;
      const tw = 0.74 + 0.26 * Math.sin(t * (1.1 + (phArr[i] % 1.4)) + phArr[i] * 3.1416);

      const heartGain = isHeart ? (0.34 + heartReveal * 0.36) : (1.0 - heartReveal * 0.28);
      const favBoost = isFav ? (1.32 + audio.shimmer * 0.28) : 1.0;
      const baseAlpha = (0.64 + 0.32 * tw) * heartGain * (filterMatch ? 1.0 : 0.13) * favBoost;

      const dist = Math.max(cw, 9);
      const sizeScale = isHeart ? (0.48 + heartReveal * 0.34) : 1.0;
      const radius = Math.max(
        isFav ? 9.5 : isHeart ? 2.4 : 3.4,
        Math.min(isFav ? 28 : isHeart ? 11.5 : 18, szArr[i] * (hScale / dist) * sizeScale * (isFav ? 1.48 : 1.15))
      ) + (isHL ? 14 : 0) + (isFav ? audio.bass * 3.5 : 0);

      ctx.globalAlpha = Math.min(1, isHL ? 1 : baseAlpha);
      ctx.drawImage(this.starSprite[i], sx - radius * 0.5, sy - radius * 0.5, radius, radius);

      // Delicate tapered 4-point diamond rays on Favorite golden stars & bright stars
      if (((isFav || szArr[i] > 1.88) && filterMatch && (!isHeart || heartReveal > 0.55 || isFav)) || isHL) {
        const spLen = isHL ? 21 : isFav ? Math.max(9, Math.min(18, radius * 0.72)) : radius * 0.8;
        const spW = isHL ? 1.5 : isFav ? 1.0 : 0.65;
        ctx.fillStyle = isHL || isFav ? "rgba(255, 238, 190, 0.82)" : "rgba(255, 248, 236, 0.34)";
        ctx.beginPath();
        ctx.moveTo(sx, sy - spLen);
        ctx.lineTo(sx + spW, sy);
        ctx.lineTo(sx, sy + spLen);
        ctx.lineTo(sx - spW, sy);
        ctx.closePath();
        ctx.moveTo(sx - spLen * 0.9, sy);
        ctx.lineTo(sx, sy + spW);
        ctx.lineTo(sx + spLen * 0.9, sy);
        ctx.lineTo(sx, sy - spW);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 6. Crisp audio-reactive Polaris North Star crowning the top of the heart
    const ns = L.northStar;
    const ncw = vp[3] * ns.x + vp[7] * ns.y + vp[11] * ns.z + vp[15];
    if (ncw > 1) {
      const nx = ((vp[0] * ns.x + vp[4] * ns.y + vp[8] * ns.z + vp[12]) / ncw * 0.5 + 0.5) * w;
      const ny = (1 - ((vp[1] * ns.x + vp[5] * ns.y + vp[9] * ns.z + vp[13]) / ncw * 0.5 + 0.5)) * h;
      const pulse = (state.northHovered || state.northSelected)
        ? 1.0
        : Math.min(1, 0.3 + 0.25 * Math.sin(t * 2.0) + audio.bass * 0.52);
      const scale = Math.max(28, Math.min(64, (h * 0.52 / Math.max(ncw, 12)) * 3.8)) * (0.94 + pulse * 0.16);
      this._drawNorthStar(ctx, nx, ny, scale, pulse, t);
    }

    // 7. True 3D perspective-scaled tapered meteor ribbons (independent of camera rotation!)
    if (state.shooters.length) {
      const focal = h * 1.0722;
      for (const s of state.shooters) {
        const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
        const prog = s.age / s.life;
        const flare = prog < 0.10
          ? prog / 0.10
          : prog > 0.86
            ? Math.max(0, (1 - prog) / 0.14)
            : 1.0;
        if (flare <= 0.01) continue;

        const tailLen = s.tail * (0.72 + 0.35 * Math.sin(Math.min(1, prog) * Math.PI));
        let tx = s.x - (s.vx / sp) * tailLen;
        let ty = s.y - (s.vy / sp) * tailLen;
        let tz = s.z - (s.vz / sp) * tailLen;

        // Clip tail safely against near plane so meteors passing RIGHT by the camera never invert!
        const cw2 = vp[3] * s.x + vp[7] * s.y + vp[11] * s.z + vp[15];
        if (cw2 <= 2.5) continue;
        let cw1 = vp[3] * tx + vp[7] * ty + vp[11] * tz + vp[15];
        if (cw1 <= 2.5) {
          const frac = (cw2 - 2.5) / Math.max(0.001, cw2 - cw1);
          tx = s.x + (tx - s.x) * Math.max(0, Math.min(1, frac));
          ty = s.y + (ty - s.y) * Math.max(0, Math.min(1, frac));
          tz = s.z + (tz - s.z) * Math.max(0, Math.min(1, frac));
          cw1 = 2.5;
        }

        const x1 = ((vp[0] * tx + vp[4] * ty + vp[8] * tz + vp[12]) / cw1 * 0.5 + 0.5) * w;
        const y1 = (1 - ((vp[1] * tx + vp[5] * ty + vp[9] * tz + vp[13]) / cw1 * 0.5 + 0.5)) * h;
        const x2 = ((vp[0] * s.x + vp[4] * s.y + vp[8] * s.z + vp[12]) / cw2 * 0.5 + 0.5) * w;
        const y2 = (1 - ((vp[1] * s.x + vp[5] * s.y + vp[9] * s.z + vp[13]) / cw2 * 0.5 + 0.5)) * h;

        const dx = x2 - x1, dy = y2 - y1;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 1.5) continue;
        const px = -dy / segLen, py = dx / segLen;

        // Perspective-scaled half-width in screen pixels (bigger when close in 3D!)
        const hwOuter = Math.max(1.2, Math.min(20, ((s.halfWidth || 0.7) * 1.65 * focal) / cw2));
        const hwCore = Math.max(0.55, hwOuter * 0.34);

        const r = Math.round(s.color[0] * 255);
        const g = Math.round(s.color[1] * 255);
        const b = Math.round(s.color[2] * 255);

        // Single continuous tapered plasma wedge (zero joints, zero dots!)
        const wg = ctx.createLinearGradient(x1, y1, x2, y2);
        wg.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, 0)`);
        wg.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(flare * s.bright * 0.28).toFixed(3)})`);
        wg.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, ${(flare * s.bright * 0.68).toFixed(3)})`);
        ctx.globalAlpha = 1;
        ctx.fillStyle = wg;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2 + px * hwOuter, y2 + py * hwOuter);
        ctx.lineTo(x2 - px * hwOuter, y2 - py * hwOuter);
        ctx.closePath();
        ctx.fill();

        const cg = ctx.createLinearGradient(x1, y1, x2, y2);
        cg.addColorStop(0.25, `rgba(${r}, ${g}, ${b}, 0)`);
        cg.addColorStop(1.0, `rgba(255, 254, 248, ${(flare * s.bright).toFixed(3)})`);
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.moveTo(x1 + dx * 0.25, y1 + dy * 0.25);
        ctx.lineTo(x2 + px * hwCore, y2 + py * hwCore);
        ctx.lineTo(x2 - px * hwCore, y2 - py * hwCore);
        ctx.closePath();
        ctx.fill();

        const headR = Math.max(8, Math.min(58, ((s.headWorld || 2.8) * 2.2 * focal) / cw2)) * (0.85 + 0.2 * flare);
        ctx.globalAlpha = Math.min(1, flare * s.bright);
        ctx.drawImage(s.wish ? this.sprites.favGold : this.sprites.pearl, x2 - headR * 0.5, y2 - headR * 0.5, headR, headR);
      }
    }

    // 8. Wish catch expanding golden starlight ripples
    if (state.ripples && state.ripples.length) {
      for (const rp of state.ripples) {
        const p = rp.age / rp.life;
        const rad = 10 + p * 92;
        const a = Math.pow(1 - p, 1.5);
        ctx.strokeStyle = `rgba(255, 224, 152, ${(a * 0.85).toFixed(3)})`;
        ctx.lineWidth = 2.0 * (1 - p * 0.5);
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, rad, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  _drawNorthStar(ctx, x, y, r, pulse, t) {
    ctx.globalAlpha = 0.85;
    ctx.drawImage(this.sprites.favGold, x - r * 1.15, y - r * 1.15, r * 2.3, r * 2.3);

    ctx.globalAlpha = 1;
    ctx.strokeStyle = `rgba(255, 226, 170, ${(0.20 + pulse * 0.24).toFixed(3)})`;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.34, 0, Math.PI * 2);
    ctx.stroke();

    const drawSpike = (dx, dy, len, width, alpha) => {
      ctx.fillStyle = `rgba(255, 244, 218, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      const px = -dy * width, py = dx * width;
      ctx.moveTo(x + dx * len, y + dy * len);
      ctx.lineTo(x + px, y + py);
      ctx.lineTo(x - dx * len, y - dy * len);
      ctx.lineTo(x - px, y - py);
      ctx.closePath();
      ctx.fill();
    };

    drawSpike(0, 1, r * 1.08, Math.max(1.2, r * 0.044), 0.95);
    drawSpike(1, 0, r * 0.86, Math.max(1.1, r * 0.04), 0.9);
    const rot = Math.sin(t * 0.35) * 0.03;
    const c1 = Math.cos(Math.PI / 4 + rot), s1 = Math.sin(Math.PI / 4 + rot);
    drawSpike(c1, s1, r * 0.46, Math.max(0.8, r * 0.025), 0.52 + pulse * 0.18);
    drawSpike(-s1, c1, r * 0.46, Math.max(0.8, r * 0.025), 0.52 + pulse * 0.18);

    ctx.drawImage(this.sprites.white, x - r * 0.24, y - r * 0.24, r * 0.48, r * 0.48);
  }
}
