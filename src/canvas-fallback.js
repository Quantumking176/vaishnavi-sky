import { MILKY_WAY_CORE_DIR, MILKY_WAY_NORMAL } from "./stars-layout.js?v=20261231v7";
import { buildPlanetSprites } from "./planet-textures.js?v=20261231v7";

/**
 * High-performance Canvas 2D fallback renderer with full visual parity:
 * - Multi-layer diagonal Milky Way with golden Sagittarius bulge & dark dust rift
 * - 7 open/globular star clusters + reflection nebulae
 * - 36 realistically textured 3D planet worlds (Saturn, Earth, Jupiter, Mars,
 *   Neptune, Europa, Venus & Rose Ringed) scattered across the sky & heart
 * - Crisp Polaris North Star gleaming at the exact center of the heart
 * - Realistic meteor showers (ablation flares + lingering vapor trains + Wish Bolides)
 * - Audio-reactive starlight & subtle planetary glow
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
      oBlue: this._makeSprite([168, 208, 255]),
      ice: this._makeSprite([218, 236, 255]),
      white: this._makeSprite([250, 250, 255]),
      lavender: this._makeSprite([212, 194, 255]),
      pearl: this._makeSprite([255, 245, 230]),
      champagne: this._makeSprite([255, 214, 155]),
      favGold: this._makeSprite([255, 222, 146]),
      amber: this._makeSprite([255, 190, 134]),
      rose: this._makeSprite([252, 174, 190]),
      aqua: this._makeSprite([170, 236, 255]),
    };

    // Pre-bake 8 realistic shaded 2D planet sprites (with terminator, Fresnel rim,
    // ocean glint, and tilted Cassini rings with sphere shadow)
    this.planetSprites = buildPlanetSprites();
    this._planetDrawList = (layout.planets || []).map((p) => ({ p, cw: 0, sx: 0, sy: 0 }));

    this.starSprite = new Array(count);
    for (let i = 0; i < count; i++) {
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

    this.bgSprite = new Array(layout.bgCount);
    for (let i = 0; i < layout.bgCount; i++) {
      const r = layout.bgColors[i * 3];
      const g = layout.bgColors[i * 3 + 1];
      const b = layout.bgColors[i * 3 + 2];
      if (b > r + 0.12) this.bgSprite[i] = g < 0.78 ? this.sprites.lavender : this.sprites.oBlue;
      else if (r > b + 0.14) this.bgSprite[i] = this.sprites.champagne;
      else if (r > b + 0.05) this.bgSprite[i] = this.sprites.pearl;
      else this.bgSprite[i] = this.sprites.ice;
    }

    // Milky Way star-cloud anchors + dark dust lane rift anchors
    const n = MILKY_WAY_NORMAL;
    const c = MILKY_WAY_CORE_DIR;
    const tx = n[1] * c[2] - n[2] * c[1];
    const ty = n[2] * c[0] - n[0] * c[2];
    const tz = n[0] * c[1] - n[1] * c[0];
    this.mwCloudAnchors = [];
    this.mwRiftAnchors = [];
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const dx = c[0] * ca + tx * sa;
      const dy = c[1] * ca + ty * sa;
      const dz = c[2] * ca + tz * sa;
      const coreAmt = Math.max(0, ca);
      this.mwCloudAnchors.push({
        dir: [dx, dy, dz],
        r: 0.22 + coreAmt * 0.18,
        alpha: 0.08 + coreAmt * 0.17,
        rgb: coreAmt > 0.42 ? [214, 160, 128] : i % 3 === 0 ? [68, 108, 206] : i % 3 === 1 ? [126, 86, 174] : [168, 106, 148],
      });
      if (coreAmt > 0.12) {
        const wobble = Math.sin(a * 3.1 + 0.8) * 0.032;
        this.mwRiftAnchors.push({
          dir: [dx + n[0] * wobble, dy + n[1] * wobble, dz + n[2] * wobble],
          r: 0.1 + coreAmt * 0.07,
          alpha: 0.24 + coreAmt * 0.26,
        });
      }
    }
    this.clusterHalos = layout.clusterHalos || [];
  }

  _makeSprite(rgb) {
    const s = 64;
    const c = document.createElement("canvas");
    c.width = s;
    c.height = s;
    const ctx = c.getContext("2d");
    const half = s / 2;
    const g = ctx.createRadialGradient(half, half, 0, half, half, half);
    g.addColorStop(0.0, "rgba(255, 253, 248, 1)");
    g.addColorStop(0.14, `rgba(${Math.min(255, rgb[0] + 22)}, ${Math.min(255, rgb[1] + 20)}, ${Math.min(255, rgb[2] + 18)}, 0.92)`);
    g.addColorStop(0.36, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.34)`);
    g.addColorStop(0.68, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.08)`);
    g.addColorStop(1.0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return c;
  }

  resize(width, height, dpr) {
    this.width = width;
    this.height = height;
    this.dpr = Math.min(dpr, 1.35);
    this.canvas.width = Math.max(1, Math.floor(width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(height * this.dpr));
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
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
    const ns = L.northStar;

    // 1. Deep night sky base
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const bg = ctx.createRadialGradient(w * 0.48, h * 0.44, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.82);
    bg.addColorStop(0, "#0b1126");
    bg.addColorStop(0.55, "#050814");
    bg.addColorStop(1, "#020309");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 2. Layered Milky Way star-clouds & warm galactic bulge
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
      const a = Math.min(0.42, m.alpha * mwBreath);
      const mg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
      mg.addColorStop(0, `rgba(${m.rgb[0]}, ${m.rgb[1]}, ${m.rgb[2]}, ${a.toFixed(3)})`);
      mg.addColorStop(0.5, `rgba(${m.rgb[0]}, ${m.rgb[1]}, ${m.rgb[2]}, ${(a * 0.34).toFixed(3)})`);
      mg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // Star-cluster reflection nebulae
    for (let i = 0; i < this.clusterHalos.length; i++) {
      const ch = this.clusterHalos[i];
      const wx = ch.dir[0] * ch.radius, wy = ch.dir[1] * ch.radius, wz = ch.dir[2] * ch.radius;
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 1) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      const rad = span * (ch.spread * 2.25);
      if (sx < -rad || sx > w + rad || sy < -rad || sy > h + rad) continue;
      const cg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
      cg.addColorStop(0, `rgba(${ch.rgb[0]}, ${ch.rgb[1]}, ${ch.rgb[2]}, ${(0.2 + audio.shimmer * 0.08).toFixed(3)})`);
      cg.addColorStop(0.45, `rgba(${ch.rgb[0]}, ${ch.rgb[1]}, ${ch.rgb[2]}, 0.068)`);
      cg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2b. Carve subtle Barnard dark dust rift lane directly across the bright Milky Way spine
    ctx.globalCompositeOperation = "source-over";
    for (let i = 0; i < this.mwRiftAnchors.length; i++) {
      const rf = this.mwRiftAnchors[i];
      const wx = rf.dir[0] * 310, wy = rf.dir[1] * 310, wz = rf.dir[2] * 310;
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 1) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      const rad = span * rf.r;
      const rg = ctx.createRadialGradient(sx, sy, 0, sx, sy, rad);
      rg.addColorStop(0, `rgba(3, 5, 14, ${rf.alpha.toFixed(3)})`);
      rg.addColorStop(1, "rgba(3, 5, 14, 0)");
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(sx, sy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "lighter";

    // Soft rose-gold heart-core glow anchored directly at the heart center (North Star)
    const heartCw = vp[3] * ns.x + vp[7] * ns.y + vp[11] * ns.z + vp[15];
    if (heartCw > 1) {
      const ox = ((vp[0] * ns.x + vp[4] * ns.y + vp[8] * ns.z + vp[12]) / heartCw * 0.5 + 0.5) * w;
      const oy = (1 - ((vp[1] * ns.x + vp[5] * ns.y + vp[9] * ns.z + vp[13]) / heartCw * 0.5 + 0.5)) * h;
      const glowR = Math.min(w, h) * (0.2 + heartReveal * 0.38);
      const hg = ctx.createRadialGradient(ox, oy, 0, ox, oy, glowR);
      hg.addColorStop(0, `rgba(246, 134, 168, ${(0.03 + heartReveal * (0.15 + audio.bass * 0.06)).toFixed(3)})`);
      hg.addColorStop(0.55, `rgba(182, 86, 128, ${(0.015 + heartReveal * 0.065).toFixed(3)})`);
      hg.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(ox, oy, glowR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Distant Milky Way & star-cluster background stars
    const bgPos = L.bgPositions;
    const bgSz = L.bgSizes;
    const bgPh = L.bgPhases;
    for (let i = 0; i < L.bgCount; i++) {
      const i3 = i * 3;
      const wx = bgPos[i3], wy = bgPos[i3 + 1], wz = bgPos[i3 + 2];
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 1) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      if (sx < -6 || sx > w + 6 || sy < -6 || sy > h + 6) continue;
      const tw = 0.62 + 0.38 * Math.sin(t * (0.7 + (bgPh[i] % 1.2)) + bgPh[i] * 6.283);
      const sz = 1.35 + bgSz[i] * 2.15;
      ctx.globalAlpha = Math.min(1, (0.22 + 0.46 * bgSz[i] + audio.shimmer * 0.08) * tw);
      ctx.drawImage(this.bgSprite[i], sx - sz * 0.5, sy - sz * 0.5, sz, sz);
    }

    // 4. Delicate whisper constellation curve inside the hidden Heart
    if (heartReveal > 0.04) {
      const hl = L.heartLineVerts;
      ctx.strokeStyle = `rgba(255, 206, 178, ${(heartReveal * 0.24).toFixed(3)})`;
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

    // 5. Regular interactive photo stars (favorites render as textured 3D planets in step 5b!)
    const pos = L.positions;
    const szArr = L.sizes;
    const phArr = L.phases;
    const grp = L.groups;
    const yrs = L.years;
    const favs = L.favs;
    const hScale = h * 0.44;

    for (let i = 0; i < this.count; i++) {
      if (favs[i] > 0.5) continue;
      const i3 = i * 3;
      const wx = pos[i3], wy = pos[i3 + 1], wz = pos[i3 + 2];
      const cw = vp[3] * wx + vp[7] * wy + vp[11] * wz + vp[15];
      if (cw <= 0.6) continue;
      const sx = ((vp[0] * wx + vp[4] * wy + vp[8] * wz + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * wx + vp[5] * wy + vp[9] * wz + vp[13]) / cw * 0.5 + 0.5)) * h;
      if (sx < -28 || sx > w + 28 || sy < -28 || sy > h + 28) continue;

      const isHeart = grp[i] > 0.5;
      const isHL = i === state.hoverIdx || i === state.selectIdx;
      const yearMatch = activeYear === 0 || yrs[i] === activeYear;
      const tw = 0.74 + 0.26 * Math.sin(t * (1.1 + (phArr[i] % 1.4)) + phArr[i] * 3.1416);

      const heartGain = isHeart ? (0.34 + heartReveal * 0.40) : (1.0 - heartReveal * 0.28);
      const baseAlpha = (0.64 + 0.32 * tw) * heartGain * (yearMatch ? 1.0 : 0.14);

      const dist = Math.max(cw, 9);
      const sizeScale = isHeart ? (0.48 + heartReveal * 0.34) : 1.0;
      const radius = Math.max(
        isHeart ? 2.4 : 3.2,
        Math.min(isHeart ? 10.5 : 14.5, szArr[i] * (hScale / dist) * sizeScale * 1.1)
      ) + (isHL ? 14 : 0);

      ctx.globalAlpha = Math.min(1, isHL ? 1 : baseAlpha);
      ctx.drawImage(this.starSprite[i], sx - radius * 0.5, sy - radius * 0.5, radius, radius);

      // Subtle diamond spike ONLY on the actively hovered/selected star so the North Star remains uniquely grand
      if (isHL) {
        const spLen = 19;
        const spW = 1.4;
        ctx.fillStyle = "rgba(255, 236, 188, 0.85)";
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

    // 5b. 36 Realistically Textured Favorite Planets (painter-sorted back-to-front!)
    const drawList = this._planetDrawList;
    let visiblePlanets = 0;
    for (let i = 0; i < drawList.length; i++) {
      const entry = drawList[i];
      const p = entry.p;
      const cw = vp[3] * p.x + vp[7] * p.y + vp[11] * p.z + vp[15];
      entry.cw = cw;
      if (cw <= 1.2) continue;
      const sx = ((vp[0] * p.x + vp[4] * p.y + vp[8] * p.z + vp[12]) / cw * 0.5 + 0.5) * w;
      const sy = (1 - ((vp[1] * p.x + vp[5] * p.y + vp[9] * p.z + vp[13]) / cw * 0.5 + 0.5)) * h;
      entry.sx = sx;
      entry.sy = sy;
      visiblePlanets++;
    }
    if (visiblePlanets > 0) {
      drawList.sort((a, b) => b.cw - a.cw);
      ctx.globalCompositeOperation = "source-over";
      const focal = h * 1.0722; // h / (2 * tan(25deg))
      const audioBreath = 1 + audio.bass * 0.045;
      for (let i = 0; i < drawList.length; i++) {
        const { p, cw, sx, sy } = drawList[i];
        if (cw <= 1.2) continue;
        const sp = this.planetSprites[p.typeId];
        if (!sp) continue;

        const isHL = p.starIndex === state.hoverIdx || p.starIndex === state.selectIdx;
        const yearMatch = activeYear === 0 || p.year === activeYear;

        const rawPx = (p.worldRadius * 2.0 * focal) / Math.max(cw, 2.0);
        const minPx = p.inHeart ? 6 : 11;
        const maxPx = p.inHeart ? 26 : 44;
        const spherePx = Math.max(minPx, Math.min(maxPx, rawPx * audioBreath)) + (isHL ? 5 : 0);
        const drawSize = spherePx / sp.sphereFrac;
        const halfDraw = drawSize * 0.5;
        if (sx < -halfDraw || sx > w + halfDraw || sy < -halfDraw || sy > h + halfDraw) continue;

        ctx.globalAlpha = yearMatch ? 1.0 : 0.2;
        ctx.save();
        ctx.translate(sx, sy);
        // Subtle organic axial sway so worlds feel alive in 3D space
        const wobble = Math.sin(t * 0.22 + p.phase) * 0.06;
        ctx.rotate(p.ringRoll * -0.45 + wobble);
        ctx.drawImage(sp.canvas, -halfDraw, -halfDraw, drawSize, drawSize);
        ctx.restore();

        if (isHL) {
          ctx.globalAlpha = 0.85;
          ctx.strokeStyle = "rgba(255, 226, 162, 0.9)";
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(sx, sy, spherePx * (p.hasRing ? 1.18 : 0.72), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = "lighter";
    }

    // 6. Crisp audio-reactive Polaris North Star right at the exact center of the heart
    const ncw = vp[3] * ns.x + vp[7] * ns.y + vp[11] * ns.z + vp[15];
    if (ncw > 1) {
      const nx = ((vp[0] * ns.x + vp[4] * ns.y + vp[8] * ns.z + vp[12]) / ncw * 0.5 + 0.5) * w;
      const ny = (1 - ((vp[1] * ns.x + vp[5] * ns.y + vp[9] * ns.z + vp[13]) / ncw * 0.5 + 0.5)) * h;
      const pulse = (state.northHovered || state.northSelected)
        ? 1.0
        : Math.min(1, 0.3 + 0.25 * Math.sin(t * 2.0) + audio.bass * 0.52);
      const scale = Math.max(24, Math.min(54, (h * 0.44 / Math.max(ncw, 12)) * 3.4)) * (0.94 + pulse * 0.16);
      this._drawNorthStar(ctx, nx, ny, scale, pulse, t);
    }

    // 7. Realistic Meteor Showers + lingering vapor trains + big Wish Bolides
    if (state.shooters.length) {
      ctx.lineCap = "round";
      for (const s of state.shooters) {
        const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
        const prog = s.age / s.life;
        const flare = prog < 0.28
          ? Math.pow(prog / 0.28, 1.3)
          : Math.pow(Math.max(0, 1 - (prog - 0.28) / 0.72), 1.45);
        const tailLen = s.tail * (0.5 + 0.65 * Math.sin(Math.min(1, prog * 1.15) * Math.PI));
        const tx = s.x - (s.vx / sp) * tailLen;
        const ty = s.y - (s.vy / sp) * tailLen;
        const tz = s.z - (s.vz / sp) * tailLen;
        const cw1 = vp[3] * tx + vp[7] * ty + vp[11] * tz + vp[15];
        const cw2 = vp[3] * s.x + vp[7] * s.y + vp[11] * s.z + vp[15];
        if (cw1 <= 1 || cw2 <= 1) continue;
        const x1 = ((vp[0] * tx + vp[4] * ty + vp[8] * tz + vp[12]) / cw1 * 0.5 + 0.5) * w;
        const y1 = (1 - ((vp[1] * tx + vp[5] * ty + vp[9] * tz + vp[13]) / cw1 * 0.5 + 0.5)) * h;
        const x2 = ((vp[0] * s.x + vp[4] * s.y + vp[8] * s.z + vp[12]) / cw2 * 0.5 + 0.5) * w;
        const y2 = (1 - ((vp[1] * s.x + vp[5] * s.y + vp[9] * s.z + vp[13]) / cw2 * 0.5 + 0.5)) * h;

        const r = Math.round(s.color[0] * 255);
        const g = Math.round(s.color[1] * 255);
        const b = Math.round(s.color[2] * 255);

        const wakeG = ctx.createLinearGradient(x1, y1, x2, y2);
        wakeG.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
        wakeG.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${(flare * s.bright * 0.24).toFixed(3)})`);
        wakeG.addColorStop(1, `rgba(${r}, ${g}, ${b}, ${(flare * s.bright * 0.55).toFixed(3)})`);
        ctx.strokeStyle = wakeG;
        ctx.lineWidth = s.wish ? 7.5 : s.bolide ? 4.2 : 2.1;
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        const coreG = ctx.createLinearGradient(x1, y1, x2, y2);
        coreG.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0)`);
        coreG.addColorStop(0.7, `rgba(${r}, ${g}, ${b}, ${(flare * s.bright * 0.55).toFixed(3)})`);
        coreG.addColorStop(1, `rgba(255, 254, 250, ${(flare * s.bright).toFixed(3)})`);
        ctx.strokeStyle = coreG;
        ctx.lineWidth = s.wish ? 2.8 : s.bolide ? 1.9 : 1.15;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        const headR = (s.wish ? 30 : s.bolide ? 16 : 7.5) * (0.75 + 0.35 * flare);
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
    const corona = ctx.createRadialGradient(x, y, 0, x, y, r * 1.18);
    corona.addColorStop(0, "rgba(255, 248, 226, 0.94)");
    corona.addColorStop(0.14, "rgba(255, 214, 142, 0.44)");
    corona.addColorStop(0.45, "rgba(255, 196, 118, 0.11)");
    corona.addColorStop(1, "rgba(255, 196, 118, 0)");
    ctx.globalAlpha = 1;
    ctx.fillStyle = corona;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.18, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 226, 170, ${(0.18 + pulse * 0.22).toFixed(3)})`;
    ctx.lineWidth = 0.85;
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
    drawSpike(c1, s1, r * 0.46, Math.max(0.8, r * 0.025), 0.5 + pulse * 0.18);
    drawSpike(-s1, c1, r * 0.46, Math.max(0.8, r * 0.025), 0.5 + pulse * 0.18);

    const core = ctx.createRadialGradient(x, y, 0, x, y, r * 0.18);
    core.addColorStop(0, "rgba(255, 255, 255, 1)");
    core.addColorStop(0.55, "rgba(255, 242, 206, 0.95)");
    core.addColorStop(1, "rgba(255, 218, 148, 0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }
}
