import {
  buildStarLayout,
  MILKY_WAY_CORE_DIR,
  MILKY_WAY_NORMAL,
} from "./stars-layout.js?v=20261231v11";
import { Canvas2DBackend } from "./canvas-fallback.js?v=20261231v11";

// ---------- Minimal column-major mat4 math ----------
function mat4Perspective(out, fovRad, aspect, near, far) {
  const f = 1.0 / Math.tan(fovRad * 0.5);
  const nf = 1.0 / (near - far);
  out[0] = f / aspect; out[1] = 0; out[2] = 0; out[3] = 0;
  out[4] = 0; out[5] = f; out[6] = 0; out[7] = 0;
  out[8] = 0; out[9] = 0; out[10] = (far + near) * nf; out[11] = -1;
  out[12] = 0; out[13] = 0; out[14] = 2 * far * near * nf; out[15] = 0;
}

function mat4LookAt(out, ex, ey, ez, tx, ty, tz, outBasis) {
  let zx = ex - tx, zy = ey - ty, zz = ez - tz;
  let len = Math.hypot(zx, zy, zz) || 1;
  zx /= len; zy /= len; zz /= len;

  let xx = zz, xy = 0, xz = -zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-5) { xx = 1; xy = 0; xz = 0; }
  else { xx /= len; xy /= len; xz /= len; }

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * ex + xy * ey + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;

  if (outBasis) {
    outBasis.rx = xx; outBasis.ry = xy; outBasis.rz = xz;
    outBasis.ux = yx; outBasis.uy = yy; outBasis.uz = yz;
    outBasis.fx = -zx; outBasis.fy = -zy; outBasis.fz = -zz;
  }
}

function mat4Multiply(out, a, b) {
  for (let c = 0; c < 4; c++) {
    const c4 = c * 4;
    const b0 = b[c4], b1 = b[c4 + 1], b2 = b[c4 + 2], b3 = b[c4 + 3];
    out[c4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[c4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[c4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
}

const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}
function easeOutQuint(t) {
  return 1 - Math.pow(1 - t, 5);
}
function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function compileShader(gl, type, source) {
  const s = gl.createShader(type);
  gl.shaderSource(s, source);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Shader compile error: ${info}`);
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(p);
    gl.deleteProgram(p);
    throw new Error(`Program link error: ${info}`);
  }
  return p;
}

// ---------- GLSL Shaders ----------

// 1. Lightweight Deep Milky Way with Filaments, Barnard Dark Dust Rifts & Golden Core
const NEBULA_VS = `
  attribute vec2 aPos;
  varying vec2 vUv;
  void main() {
    vUv = aPos;
    gl_Position = vec4(aPos, 0.9999, 1.0);
  }
`;

const NEBULA_FS = `
  precision mediump float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uAspect;
  uniform float uTanHalfFov;
  uniform float uHeartReveal;
  uniform float uAudioBass;
  uniform float uAudioShimmer;
  uniform vec3 uCamRight;
  uniform vec3 uCamUp;
  uniform vec3 uCamFwd;
  uniform vec3 uMwNormal;
  uniform vec3 uMwCore;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm2(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * noise2(p);
      p = p * 2.07 + vec2(3.7, 7.1);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(
      uCamFwd +
      uCamRight * (vUv.x * uAspect * uTanHalfFov) +
      uCamUp * (vUv.y * uTanHalfFov)
    );

    float galLat = dot(dir, uMwNormal);
    float coreDot = max(0.0, dot(dir, uMwCore));

    vec2 skyUv = vec2(atan(dir.z, dir.x) * 1.85, asin(clamp(galLat, -1.0, 1.0)) * 3.1);
    float slow = uTime * 0.004;

    vec2 warp = vec2(
      noise2(skyUv * 1.6 + vec2(slow, 1.2)),
      noise2(skyUv * 1.6 + vec2(5.2, -slow))
    ) - 0.5;

    float filaments = fbm2(skyUv * 2.2 + warp * 1.4);
    float fineCloud = noise2(skyUv * 4.5 - warp * 1.1 + vec2(2.4, 1.1));
    float riftA = noise2(skyUv * vec2(2.6, 5.2) + warp * 0.85);

    float bandWide = exp(-galLat * galLat * 12.0);
    float bandSpine = exp(-galLat * galLat * 46.0);
    float coreBulge = pow(coreDot, 2.4) * exp(-galLat * galLat * 10.5);

    float laneCenter = (riftA - 0.5) * 0.14;
    float laneMain = exp(-pow((galLat - laneCenter) * 16.5, 2.0)) * smoothstep(0.32, 0.74, fineCloud);
    float dustCarve = 1.0 - clamp(laneMain * 0.65, 0.0, 0.72) * smoothstep(0.14, 0.9, bandWide + coreBulge);

    vec3 deepVoid = vec3(0.008, 0.012, 0.036);
    vec3 outerBlue = vec3(0.052, 0.094, 0.24);
    vec3 violetArm = vec3(0.145, 0.078, 0.205);
    vec3 tealHint = vec3(0.072, 0.165, 0.22);
    vec3 h2Rose = vec3(0.32, 0.105, 0.185);
    vec3 goldCore = vec3(0.46, 0.29, 0.19);
    vec3 ivoryCore = vec3(0.56, 0.42, 0.30);

    float audioLift = 1.0 + uAudioBass * 0.16 + uAudioShimmer * 0.08;
    vec3 col = deepVoid;
    col += outerBlue * smoothstep(0.20, 0.84, filaments) * bandWide * 0.74 * audioLift;
    col += violetArm * smoothstep(0.32, 0.92, fineCloud) * bandWide * 0.46;
    col += tealHint * smoothstep(0.52, 0.94, filaments * (1.0 - fineCloud) * 1.9) * bandWide * 0.32;
    vec3 spineTint = mix(outerBlue * 1.5, goldCore, smoothstep(0.12, 0.85, coreDot));
    col += spineTint * bandSpine * smoothstep(0.26, 0.88, filaments * 0.6 + fineCloud * 0.5) * 0.58 * audioLift;
    col += mix(goldCore, ivoryCore, smoothstep(0.35, 0.92, filaments)) * coreBulge * (0.48 + 0.45 * fineCloud) * audioLift;
    col += h2Rose * smoothstep(0.56, 0.96, filaments * fineCloud * 1.95) * bandWide * 0.40;
    col *= dustCarve;

    float centerGlow = exp(-dot(vUv * vec2(uAspect, 1.0), vUv * vec2(uAspect, 1.0)) * 0.82);
    col += vec3(0.13, 0.052, 0.094) * centerGlow * (0.12 + uHeartReveal * (0.98 + uAudioBass * 0.25));

    float vig = 1.0 - smoothstep(0.66, 1.8, length(vUv));
    col *= 0.82 + 0.18 * vig;
    gl_FragColor = vec4(max(col, 0.0), 1.0);
  }
`;

// 2. Distant Milky Way + Open & Globular Star Clusters
const BG_STAR_VS = `
  attribute vec3 aPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  uniform mat4 uVP;
  uniform float uTime;
  uniform float uDpr;
  uniform float uAudioShimmer;
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    gl_Position = uVP * vec4(aPos, 1.0);
    float tw = 0.62 + 0.38 * sin(uTime * (0.65 + mod(aPhase, 1.4)) + aPhase * 6.2831);
    gl_PointSize = clamp(aSize * (2.65 + uAudioShimmer * 0.45) * uDpr, 1.0, 10.5);
    vColor = aColor;
    vAlpha = clamp((0.30 + 0.56 * aSize + uAudioShimmer * 0.12) * tw, 0.0, 1.0);
  }
`;

const BG_STAR_FS = `
  precision mediump float;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float glow = exp(-d * d * 24.0);
    float core = exp(-d * d * 105.0);
    vec3 c = vColor * glow + vec3(1.0) * core * 0.58;
    gl_FragColor = vec4(c, (glow * 0.7 + core * 0.48) * vAlpha);
  }
`;

// 2b. Foreground slow-drifting dust motes
const DUST_VS = `
  attribute vec3 aPos;
  attribute float aPhase;
  uniform mat4 uVP;
  uniform float uTime;
  uniform float uDpr;
  uniform float uAudioShimmer;
  varying float vAlpha;
  void main() {
    vec3 drift = vec3(
      sin(uTime * 0.14 + aPhase * 6.28) * 1.4,
      cos(uTime * 0.11 + aPhase * 4.13) * 1.2,
      sin(uTime * 0.09 + aPhase * 2.71) * 1.4
    );
    vec4 clip = uVP * vec4(aPos + drift, 1.0);
    gl_Position = clip;
    float dist = max(clip.w, 10.0);
    gl_PointSize = clamp((38.0 / dist) * (1.0 + uAudioShimmer * 0.35) * uDpr, 1.5, 6.2 * uDpr);
    vAlpha = (0.08 + 0.1 * sin(uTime * 0.8 + aPhase * 6.28)) * (1.0 + uAudioShimmer * 0.65);
  }
`;

const DUST_FS = `
  precision mediump float;
  varying float vAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vec3(0.95, 0.9, 1.0), exp(-d * d * 16.0) * vAlpha);
  }
`;

// 3. Interactive memory stars (1,405 photos + 36 bright champagne-gold Favorite stars!)
const STAR_VS = `
  precision highp float;
  attribute vec3 aPos;
  attribute vec3 aColor;
  attribute float aSize;
  attribute float aPhase;
  attribute float aGroup;
  attribute float aYear;
  attribute float aFav;
  attribute float aIndex;

  uniform mat4 uVP;
  uniform float uTime;
  uniform float uDpr;
  uniform float uHeight;
  uniform float uHoverIdx;
  uniform float uSelectIdx;
  uniform float uHeartReveal;
  uniform float uActiveYear;
  uniform float uAudioBass;
  uniform float uAudioShimmer;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vHighlight;
  varying float vSpark;

  void main() {
    vec4 clip = uVP * vec4(aPos, 1.0);
    gl_Position = clip;

    float isHover = 1.0 - step(0.5, abs(aIndex - uHoverIdx));
    float isSelect = 1.0 - step(0.5, abs(aIndex - uSelectIdx));
    float hl = max(isHover, isSelect);

    float filterMatch = uActiveYear < -0.5
      ? aFav
      : (uActiveYear < 1.0 ? 1.0 : (1.0 - step(0.5, abs(aYear - uActiveYear))));

    float dist = max(clip.w, 6.0);
    float twSpeed = mix(1.1 + mod(aPhase * 1.9, 1.5), 1.65, aFav);
    float tw = 0.74 + 0.26 * sin(uTime * twSpeed + aPhase * 3.14159);

    float beat = aGroup * uHeartReveal * (0.08 * pow(0.5 + 0.5 * sin(uTime * 1.2 - length(aPos.xy) * 0.14), 3.0));
    float groupScale = mix(1.0 - uHeartReveal * 0.22, 0.52 + uHeartReveal * 0.42, aGroup);
    float favScale = mix(1.0, 1.54 + uAudioBass * 0.28, aFav);
    float scaleFactor = (uHeight / dist) * 0.44;
    float basePt = aSize * groupScale * favScale * scaleFactor * (0.86 + 0.28 * uDpr * 0.5);
    float boosted = basePt * (1.0 + beat * 1.4) + hl * (16.0 * uDpr);

    float minPt = mix(mix(2.8, 1.8, aGroup), 8.5, aFav) * uDpr * 0.75;
    float maxPt = mix(mix(26.0, 18.0, aGroup), 44.0, aFav) * uDpr + hl * 22.0;
    gl_PointSize = clamp(boosted, minPt, maxPt);

    float groupAlpha = mix(1.0 - uHeartReveal * 0.26, 0.34 + uHeartReveal * 0.38, aGroup);
    float favAlpha = mix(groupAlpha, max(groupAlpha, 0.94 + uAudioShimmer * 0.12), aFav);
    float dim = mix(0.14, 1.0, filterMatch);
    vColor = mix(aColor * mix(1.0, 1.14, aGroup * uHeartReveal + aFav * 0.55), vec3(1.0, 0.92, 0.74), max(hl * 0.76, aFav * 0.30));
    vAlpha = clamp((0.68 + 0.32 * tw) * favAlpha * dim + hl * 0.72, 0.0, 1.0);
    vHighlight = max(hl, aFav * 0.42);
    vSpark = (max(aFav, step(1.88, aSize) * mix(1.0, uHeartReveal, aGroup)) * filterMatch) + hl;
  }
`;

const STAR_FS = `
  precision mediump float;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vHighlight;
  varying float vSpark;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    float core = exp(-d * d * 82.0);
    float mid = exp(-d * d * 20.0);
    float halo = exp(-d * 7.2) * (0.34 + vHighlight * 0.44);

    float spikeX = exp(-abs(uv.y) * 42.0) * exp(-abs(uv.x) * 6.2);
    float spikeY = exp(-abs(uv.x) * 42.0) * exp(-abs(uv.y) * 6.2);
    float spike = (spikeX + spikeY) * clamp(vSpark, 0.0, 1.0) * (0.34 + vHighlight * 0.62);

    vec3 col = vColor * (mid * 0.95 + halo + spike * 0.94) + vec3(1.0, 0.98, 0.95) * core * 1.18;
    float alpha = clamp((core * 1.05 + mid * 0.7 + halo * 0.64 + spike * 0.62) * vAlpha, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

// 4. Crisp audio-reactive Polaris North Star crowning the top of the heart
const NORTH_VS = `
  attribute vec2 aCorner;
  uniform mat4 uVP;
  uniform vec3 uCenter;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform float uSizeWorld;
  varying vec2 vUv;
  void main() {
    vUv = aCorner;
    vec3 world = uCenter + (uRight * aCorner.x + uUp * aCorner.y) * uSizeWorld;
    gl_Position = uVP * vec4(world, 1.0);
  }
`;

const NORTH_FS = `
  precision mediump float;
  varying vec2 vUv;
  uniform float uTime;
  uniform float uPulse;
  void main() {
    vec2 p = vUv;
    float d = length(p);
    if (d > 1.0) discard;

    float core = exp(-d * d * 190.0);
    float inner = exp(-d * d * 28.0);
    float halo = exp(-d * 4.8) * (0.28 + uPulse * 0.22);
    float ring = exp(-pow((d - 0.30) * 28.0, 2.0)) * (0.14 + uPulse * 0.22);

    float sVert = exp(-abs(p.x) * (58.0 - 24.0 * abs(p.y))) * pow(max(0.0, 1.0 - abs(p.y) / 0.96), 1.6);
    float sHorz = exp(-abs(p.y) * (62.0 - 24.0 * abs(p.x))) * pow(max(0.0, 1.0 - abs(p.x) / 0.78), 1.7);

    float ang = sin(uTime * 0.35) * 0.03;
    float ca = cos(ang), sa = sin(ang);
    vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);
    vec2 diag = vec2(rp.x * 0.7071 - rp.y * 0.7071, rp.x * 0.7071 + rp.y * 0.7071);
    float d1 = exp(-abs(diag.y) * 90.0) * pow(max(0.0, 1.0 - abs(diag.x) / 0.42), 2.0);
    float d2 = exp(-abs(diag.x) * 90.0) * pow(max(0.0, 1.0 - abs(diag.y) / 0.42), 2.0);

    float rays = (sVert * 1.05 + sHorz * 0.92) * (0.85 + uPulse * 0.28) + (d1 + d2) * (0.48 + uPulse * 0.22);

    vec3 gold = vec3(1.0, 0.87, 0.58);
    vec3 ivory = vec3(1.0, 0.99, 0.95);
    vec3 col = gold * (inner * 0.85 + halo + ring * 1.05) + ivory * (core * 1.55 + rays * 0.92);
    float alpha = clamp(core * 1.2 + inner * 0.72 + halo * 0.55 + ring + rays * 0.85, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

// 5. Vertex-alpha lines (Heart whisper curve + Favorite constellation + Meteor trails)
const LINE_VS = `
  attribute vec3 aPos;
  attribute float aAlpha;
  uniform mat4 uVP;
  varying float vAlpha;
  void main() {
    gl_Position = uVP * vec4(aPos, 1.0);
    vAlpha = aAlpha;
  }
`;

const LINE_FS = `
  precision mediump float;
  varying float vAlpha;
  uniform vec3 uColor;
  uniform float uOpacity;
  void main() {
    gl_FragColor = vec4(uColor, vAlpha * uOpacity);
  }
`;

// 6. Glowing meteor head sparkle / Wish Bolide corona
const HEAD_VS = `
  attribute vec3 aPos;
  uniform mat4 uVP;
  uniform float uSize;
  void main() {
    gl_Position = uVP * vec4(aPos, 1.0);
    gl_PointSize = uSize;
  }
`;

const HEAD_FS = `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uAlpha;
  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;
    float core = exp(-d * d * 85.0);
    float glow = exp(-d * 6.5) * 0.65;
    float crossX = exp(-abs(uv.y) * 42.0) * exp(-abs(uv.x) * 7.0) * 0.35;
    float crossY = exp(-abs(uv.x) * 42.0) * exp(-abs(uv.y) * 7.0) * 0.35;
    vec3 col = mix(uColor, vec3(1.0, 0.99, 0.96), core);
    gl_FragColor = vec4(col, clamp((core + glow + crossX + crossY) * uAlpha, 0.0, 1.0));
  }
`;

export class SkyEngine {
  constructor(canvas, items, callbacks = {}) {
    this.canvas = canvas;
    this.items = items;
    this.count = items.length;
    this.callbacks = callbacks;

    this.layout = buildStarLayout(items);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.introMode = true;
    this.defaultRadius = this._computeDefaultRadius();
    this.heartRadius = this._computeHeartRadius();
    this.minRadius = 7.5;
    this.maxRadius = 260.0;

    this.cam = {
      theta: 0.14,
      phi: 1.56,
      radius: this.defaultRadius * 1.4,
      tx: 0, ty: 1.2, tz: 0,
    };
    this.goal = {
      theta: 0.0,
      phi: 1.49,
      radius: this.defaultRadius,
      tx: 0, ty: 1.2, tz: 0,
    };
    this.camAnim = null;
    this.velTheta = 0;
    this.velPhi = 0;
    this.autoRotate = true;

    this.mouseParallaxX = 0;
    this.mouseParallaxY = 0;
    this._wheelWarmTimer = 0;

    this.hoverIdx = -1;
    this.selectIdx = -1;
    this.northHovered = false;
    this.northSelected = false;
    this.activeYear = 0; // 0 = all, -1 = favorites only, >0 = specific year

    this.projMat = new Float32Array(16);
    this.viewMat = new Float32Array(16);
    this.vpMat = new Float32Array(16);
    this.basis = { rx: 1, ry: 0, rz: 0, ux: 0, uy: 1, uz: 0, fx: 0, fy: 0, fz: -1 };

    this.pointers = new Map();
    this.isDragging = false;
    this.dragMoved = 0;
    this.lastTapTime = 0;
    this.lastTapX = 0;
    this.lastTapY = 0;
    this.lastPinchDist = 0;
    this.lastHoverPos = null;
    this.touchDevice = false;

    this.shooters = [];
    this.pendingBursts = [];
    this.showerActiveUntil = 0;
    this.nextSoloMeteor = 2.0;
    this.nextShowerAt = 9.0;
    this.nextWishAt = 16.0;
    this.shootVerts = new Float32Array(4 * 3);
    this.shootAlphas = new Float32Array([0.0, 0.16, 0.52, 1.0]);
    this.headVert = new Float32Array(3);
    this.wishRipples = [];

    this.rafId = 0;
    this.fallbackTimer = 0;
    this.lastFrameTime = performance.now();
    this.lastRafAt = this.lastFrameTime;
    this.elapsed = 0;
    this.lastDepthReported = -1;

    this.mode = "none";
    this.gl = null;
    this.c2d = null;
    this._initRenderer();
    this._bindEvents();
    this.resize();
    this._loop = this._loop.bind(this);
    this._stepFrame(performance.now());
    this.rafId = requestAnimationFrame(this._loop);
    // Gentle safety timer only if rAF completely stops (never starves touch input!)
    this.fallbackTimer = setInterval(() => {
      if (performance.now() - this.lastRafAt > 420 && !document.hidden) {
        this._stepFrame(performance.now());
      }
    }, 120);
  }

  _computeDefaultRadius() {
    const aspect = Math.max(0.45, window.innerWidth / Math.max(1, window.innerHeight));
    return aspect < 0.72 ? 156 : aspect < 1.05 ? 142 : 132;
  }

  _computeHeartRadius() {
    const aspect = Math.max(0.45, window.innerWidth / Math.max(1, window.innerHeight));
    return aspect < 0.72 ? 26.5 : aspect < 1.05 ? 23.0 : 20.5;
  }

  _initRenderer() {
    try {
      const opts = { antialias: true, alpha: false, powerPreference: "default" };
      const gl =
        this.canvas.getContext("webgl", opts) ||
        this.canvas.getContext("experimental-webgl", opts);
      if (gl && !gl.isContextLost()) {
        this.gl = gl;
        this._initGL();
        this.mode = "webgl";
        return;
      }
    } catch { /* fall through */ }
    this._switchToCanvas2D();
  }

  _switchToCanvas2D() {
    this.gl = null;
    if (this.mode === "webgl") {
      const fresh = this.canvas.cloneNode(false);
      this.canvas.parentNode.replaceChild(fresh, this.canvas);
      this.canvas = fresh;
      this._rebindCanvasEvents();
    }
    let useSoftware = false;
    try {
      const probe = document.createElement("canvas");
      probe.width = 64; probe.height = 64;
      const pctx = probe.getContext("2d");
      pctx.fillStyle = "#123456"; pctx.fillRect(0, 0, 64, 64);
      if (pctx.getImageData(32, 32, 1, 1).data[3] === 0) useSoftware = true;
    } catch { useSoftware = false; }
    this.c2d = new Canvas2DBackend(this.canvas, this.layout, this.count, useSoftware);
    this.mode = "canvas2d";
    this.resize();
  }

  _initGL() {
    const gl = this.gl;
    this.progNebula = createProgram(gl, NEBULA_VS, NEBULA_FS);
    this.progBg = createProgram(gl, BG_STAR_VS, BG_STAR_FS);
    this.progDust = createProgram(gl, DUST_VS, DUST_FS);
    this.progStars = createProgram(gl, STAR_VS, STAR_FS);
    this.progNorth = createProgram(gl, NORTH_VS, NORTH_FS);
    this.progLine = createProgram(gl, LINE_VS, LINE_FS);
    this.progHead = createProgram(gl, HEAD_VS, HEAD_FS);

    this.uNeb = {
      aPos: gl.getAttribLocation(this.progNebula, "aPos"),
      uTime: gl.getUniformLocation(this.progNebula, "uTime"),
      uAspect: gl.getUniformLocation(this.progNebula, "uAspect"),
      uTanHalfFov: gl.getUniformLocation(this.progNebula, "uTanHalfFov"),
      uHeartReveal: gl.getUniformLocation(this.progNebula, "uHeartReveal"),
      uAudioBass: gl.getUniformLocation(this.progNebula, "uAudioBass"),
      uAudioShimmer: gl.getUniformLocation(this.progNebula, "uAudioShimmer"),
      uCamRight: gl.getUniformLocation(this.progNebula, "uCamRight"),
      uCamUp: gl.getUniformLocation(this.progNebula, "uCamUp"),
      uCamFwd: gl.getUniformLocation(this.progNebula, "uCamFwd"),
      uMwNormal: gl.getUniformLocation(this.progNebula, "uMwNormal"),
      uMwCore: gl.getUniformLocation(this.progNebula, "uMwCore"),
    };
    this.uBg = {
      aPos: gl.getAttribLocation(this.progBg, "aPos"),
      aColor: gl.getAttribLocation(this.progBg, "aColor"),
      aSize: gl.getAttribLocation(this.progBg, "aSize"),
      aPhase: gl.getAttribLocation(this.progBg, "aPhase"),
      uVP: gl.getUniformLocation(this.progBg, "uVP"),
      uTime: gl.getUniformLocation(this.progBg, "uTime"),
      uDpr: gl.getUniformLocation(this.progBg, "uDpr"),
      uAudioShimmer: gl.getUniformLocation(this.progBg, "uAudioShimmer"),
    };
    this.uDust = {
      aPos: gl.getAttribLocation(this.progDust, "aPos"),
      aPhase: gl.getAttribLocation(this.progDust, "aPhase"),
      uVP: gl.getUniformLocation(this.progDust, "uVP"),
      uTime: gl.getUniformLocation(this.progDust, "uTime"),
      uDpr: gl.getUniformLocation(this.progDust, "uDpr"),
      uAudioShimmer: gl.getUniformLocation(this.progDust, "uAudioShimmer"),
    };
    this.uStar = {
      aPos: gl.getAttribLocation(this.progStars, "aPos"),
      aColor: gl.getAttribLocation(this.progStars, "aColor"),
      aSize: gl.getAttribLocation(this.progStars, "aSize"),
      aPhase: gl.getAttribLocation(this.progStars, "aPhase"),
      aGroup: gl.getAttribLocation(this.progStars, "aGroup"),
      aYear: gl.getAttribLocation(this.progStars, "aYear"),
      aFav: gl.getAttribLocation(this.progStars, "aFav"),
      aIndex: gl.getAttribLocation(this.progStars, "aIndex"),
      uVP: gl.getUniformLocation(this.progStars, "uVP"),
      uTime: gl.getUniformLocation(this.progStars, "uTime"),
      uDpr: gl.getUniformLocation(this.progStars, "uDpr"),
      uHeight: gl.getUniformLocation(this.progStars, "uHeight"),
      uHoverIdx: gl.getUniformLocation(this.progStars, "uHoverIdx"),
      uSelectIdx: gl.getUniformLocation(this.progStars, "uSelectIdx"),
      uHeartReveal: gl.getUniformLocation(this.progStars, "uHeartReveal"),
      uActiveYear: gl.getUniformLocation(this.progStars, "uActiveYear"),
      uAudioBass: gl.getUniformLocation(this.progStars, "uAudioBass"),
      uAudioShimmer: gl.getUniformLocation(this.progStars, "uAudioShimmer"),
    };
    this.uNorth = {
      aCorner: gl.getAttribLocation(this.progNorth, "aCorner"),
      uVP: gl.getUniformLocation(this.progNorth, "uVP"),
      uCenter: gl.getUniformLocation(this.progNorth, "uCenter"),
      uRight: gl.getUniformLocation(this.progNorth, "uRight"),
      uUp: gl.getUniformLocation(this.progNorth, "uUp"),
      uSizeWorld: gl.getUniformLocation(this.progNorth, "uSizeWorld"),
      uTime: gl.getUniformLocation(this.progNorth, "uTime"),
      uPulse: gl.getUniformLocation(this.progNorth, "uPulse"),
    };
    this.uLine = {
      aPos: gl.getAttribLocation(this.progLine, "aPos"),
      aAlpha: gl.getAttribLocation(this.progLine, "aAlpha"),
      uVP: gl.getUniformLocation(this.progLine, "uVP"),
      uColor: gl.getUniformLocation(this.progLine, "uColor"),
      uOpacity: gl.getUniformLocation(this.progLine, "uOpacity"),
    };
    this.uHead = {
      aPos: gl.getAttribLocation(this.progHead, "aPos"),
      uVP: gl.getUniformLocation(this.progHead, "uVP"),
      uSize: gl.getUniformLocation(this.progHead, "uSize"),
      uColor: gl.getUniformLocation(this.progHead, "uColor"),
      uAlpha: gl.getUniformLocation(this.progHead, "uAlpha"),
    };

    const L = this.layout;
    this.bufQuad = this._makeBuffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
    this.bufNorthQuad = this._makeBuffer(new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]));

    this.bufBgPos = this._makeBuffer(L.bgPositions);
    this.bufBgCol = this._makeBuffer(L.bgColors);
    this.bufBgSize = this._makeBuffer(L.bgSizes);
    this.bufBgPhase = this._makeBuffer(L.bgPhases);

    this.bufDustPos = this._makeBuffer(L.dustPositions);
    this.bufDustPhase = this._makeBuffer(L.dustPhases);

    const indices = new Float32Array(this.count);
    for (let i = 0; i < this.count; i++) indices[i] = i;
    this.bufPos = this._makeBuffer(L.positions);
    this.bufCol = this._makeBuffer(L.colors);
    this.bufSize = this._makeBuffer(L.sizes);
    this.bufPhase = this._makeBuffer(L.phases);
    this.bufGroup = this._makeBuffer(L.groups);
    this.bufYear = this._makeBuffer(L.years);
    this.bufFav = this._makeBuffer(L.favs);
    this.bufIndex = this._makeBuffer(indices);

    this.bufHeartLines = this._makeBuffer(L.heartLineVerts);
    const hlAlpha = new Float32Array(L.heartLineCount);
    hlAlpha.fill(1.0);
    this.bufHeartLineAlpha = this._makeBuffer(hlAlpha);

    this.bufFavLines = this._makeBuffer(L.favLineVerts);
    const flAlpha = new Float32Array(Math.max(1, L.favLineCount));
    flAlpha.fill(1.0);
    this.bufFavLineAlpha = this._makeBuffer(flAlpha);

    this.bufShootPos = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufShootPos);
    gl.bufferData(gl.ARRAY_BUFFER, this.shootVerts, gl.DYNAMIC_DRAW);
    this.bufShootAlpha = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufShootAlpha);
    gl.bufferData(gl.ARRAY_BUFFER, this.shootAlphas, gl.DYNAMIC_DRAW);

    this.bufHead = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bufHead);
    gl.bufferData(gl.ARRAY_BUFFER, this.headVert, gl.DYNAMIC_DRAW);

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
  }

  _makeBuffer(data) {
    const gl = this.gl;
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    return b;
  }

  _bindAttrib(buf, loc, size) {
    if (loc < 0) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const rawDpr = Math.min(window.devicePixelRatio || 1, 1.75);
    const maxPixels = 1600 * 900;
    const rawPixels = this.width * this.height * rawDpr * rawDpr;
    this.dpr = rawPixels > maxPixels
      ? Math.max(0.75, Math.sqrt(maxPixels / Math.max(1, this.width * this.height)))
      : rawDpr;

    this.defaultRadius = this._computeDefaultRadius();
    this.heartRadius = this._computeHeartRadius();
    if (this.introMode) this.goal.radius = this.defaultRadius;

    if (this.mode === "webgl" && this.gl) {
      this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
      this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
      this.canvas.style.width = `${this.width}px`;
      this.canvas.style.height = `${this.height}px`;
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    } else if (this.mode === "canvas2d" && this.c2d) {
      this.c2d.resize(this.width, this.height, this.dpr);
    }
  }

  enterSky() {
    this.introMode = false;
    this.autoRotate = false;
    this.mouseParallaxX = 0;
    this.mouseParallaxY = 0;
    this.velTheta = 0;
    this.velPhi = 0;
    this.pointers.clear();
    this.isDragging = false;
    this.cam.theta = 0.08;
    this.cam.phi = 1.62;
    this.cam.radius = this.defaultRadius * 1.68;
    this.cam.tx = 0; this.cam.ty = 1.2; this.cam.tz = 0;
    this.goal.theta = 0.0;
    this.goal.phi = 1.49;
    this.goal.radius = this.defaultRadius;
    this.goal.tx = 0; this.goal.ty = 1.2; this.goal.tz = 0;
    this.camAnim = {
      start: performance.now(),
      dur: 1650,
      ease: easeOutQuint,
      from: { ...this.cam },
      to: { ...this.goal },
    };
    this.nextSoloMeteor = this.elapsed + 1.0;
    this.nextWishAt = this.elapsed + 3.4;
    this.nextShowerAt = this.elapsed + 7.5;
  }

  returnToHilltop() {
    this.introMode = true;
    this.autoRotate = false;
    this.velTheta = 0; this.velPhi = 0;
    this.pointers.clear();
    this.isDragging = false;
    const to = {
      theta: this.cam.theta,
      phi: 1.60,
      radius: this.defaultRadius * 1.45,
      tx: 0, ty: 1.2, tz: 0,
    };
    this.goal = { ...to };
    this.camAnim = {
      start: performance.now(),
      dur: 950,
      ease: easeInOutCubic,
      from: { ...this.cam },
      to,
      onDone: () => { this.autoRotate = true; },
    };
  }

  resetView() {
    this.autoRotate = false;
    this.velTheta = 0; this.velPhi = 0;
    const to = { theta: 0.0, phi: 1.49, radius: this.defaultRadius, tx: 0, ty: 1.2, tz: 0 };
    this.goal = { ...to };
    this.camAnim = {
      start: performance.now(),
      dur: 1100,
      ease: easeInOutCubic,
      from: { ...this.cam },
      to,
    };
  }

  diveToHeart() {
    this.autoRotate = false;
    this.velTheta = 0; this.velPhi = 0;
    const to = { theta: 0.0, phi: 1.52, radius: this.heartRadius, tx: 0, ty: 2.1, tz: 0 };
    this.goal = { ...to };
    this.camAnim = {
      start: performance.now(),
      dur: 1350,
      ease: easeInOutCubic,
      from: { ...this.cam },
      to,
    };
  }

  isNearHeart() {
    return this.goal.radius <= this.heartRadius + 14;
  }

  getDepthProgress() {
    return clamp(1.0 - (this.cam.radius - this.heartRadius) / Math.max(1, this.defaultRadius - this.heartRadius), 0, 1);
  }

  setDepthProgress(p) {
    this.camAnim = null;
    const t = clamp(p, 0, 1);
    this.autoRotate = false;
    this.goal.radius = this.defaultRadius + (this.heartRadius - this.defaultRadius) * t;
    if (t > 0.65) { this.goal.tx = 0; this.goal.ty = 2.1; this.goal.tz = 0; }
  }

  setYearFilter(year) { this.activeYear = year; }

  flyToStar(index, targetRadius = 24) {
    if (index < 0 || index >= this.count) return;
    this.camAnim = null;
    const i3 = index * 3;
    const p = this.layout.positions;
    this.autoRotate = false;
    this.goal.tx = p[i3]; this.goal.ty = p[i3 + 1]; this.goal.tz = p[i3 + 2];
    this.goal.radius = Math.min(this.cam.radius, Math.max(targetRadius, this.minRadius + 6));
    this.velTheta = 0; this.velPhi = 0;
  }

  flyToNorthStar() {
    this.camAnim = null;
    const ns = this.layout.northStar;
    this.autoRotate = false;
    this.goal.tx = ns.x; this.goal.ty = ns.y; this.goal.tz = ns.z;
    this.goal.radius = Math.min(this.cam.radius, 34);
    this.velTheta = 0; this.velPhi = 0;
  }

  setHoverState(idx, isNorth = false) {
    this.hoverIdx = idx;
    this.northHovered = isNorth;
    this.canvas.classList.toggle("is-hovering", idx >= 0 || isNorth);
  }

  setSelectState(idx, isNorth = false) {
    this.selectIdx = idx;
    this.northSelected = isNorth;
  }

  projectPoint(wx, wy, wz) {
    const m = this.vpMat;
    const cx = m[0] * wx + m[4] * wy + m[8] * wz + m[12];
    const cy = m[1] * wx + m[5] * wy + m[9] * wz + m[13];
    const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
    if (cw <= 0.1) return null;
    return {
      x: (cx / cw * 0.5 + 0.5) * this.width,
      y: (1.0 - (cy / cw * 0.5 + 0.5)) * this.height,
      w: cw,
    };
  }

  projectStar(index) {
    if (index < 0 || index >= this.count) return null;
    const i3 = index * 3;
    const p = this.layout.positions;
    return this.projectPoint(p[i3], p[i3 + 1], p[i3 + 2]);
  }

  projectNorthStar() {
    const ns = this.layout.northStar;
    return this.projectPoint(ns.x, ns.y, ns.z);
  }

  getVisiblePriorityIndices(limit = 48) {
    const pos = this.layout.positions;
    const yrs = this.layout.years;
    const favs = this.layout.favs;
    const m = this.vpMat;
    const w = this.width, h = this.height;
    const cx0 = w * 0.5, cy0 = h * 0.5;
    const out = [];
    for (let i = 0; i < this.count; i++) {
      if (this.activeYear === -1 ? favs[i] < 0.5 : (this.activeYear > 0 && yrs[i] !== this.activeYear)) continue;
      const i3 = i * 3;
      const wx = pos[i3], wy = pos[i3 + 1], wz = pos[i3 + 2];
      const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
      if (cw <= 1.0) continue;
      const px = ((m[0] * wx + m[4] * wy + m[8] * wz + m[12]) / cw * 0.5 + 0.5) * w;
      const py = (1.0 - ((m[1] * wx + m[5] * wy + m[9] * wz + m[13]) / cw * 0.5 + 0.5)) * h;
      if (px < 0 || px > w || py < 0 || py > h) continue;
      const d = Math.hypot(px - cx0, py - cy0) + cw * 0.25 - (favs[i] > 0.5 ? 60 : 0);
      out.push({ i, d });
    }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, limit).map((x) => x.i);
  }

  pickAt(sx, sy, maxDistPx = 36, isHover = false) {
    // 1. Check active big "Make a Wish" shooting star first
    for (let i = this.shooters.length - 1; i >= 0; i--) {
      const s = this.shooters[i];
      if (!s.wish || s.caught) continue;
      const hp = this.projectPoint(s.x, s.y, s.z);
      if (!hp) continue;
      if (Math.hypot(hp.x - sx, hp.y - sy) <= Math.max(isHover ? 34 : 50, maxDistPx + 14)) {
        return { type: "wish", shooter: s, x: hp.x, y: hp.y };
      }
    }

    // 2. Check Polaris North Star crowning the top of the heart
    const nsProj = this.projectNorthStar();
    let bestScore = Infinity;
    let bestHit = null;
    if (nsProj) {
      const nd = Math.hypot(nsProj.x - sx, nsProj.y - sy);
      const nsRad = isHover ? Math.max(24, maxDistPx + 10) : maxDistPx + 14;
      if (nd <= nsRad) {
        bestScore = nd * 0.68;
        bestHit = { type: "north", index: -1, x: nsProj.x, y: nsProj.y, dist: nd };
      }
    }

    // 3. Tight precise picking for PC hover so gliding across open sky stays clean & photo-free;
    //    generous magnetic picking for clicks & mobile taps!
    const pos = this.layout.positions;
    const yrs = this.layout.years;
    const favs = this.layout.favs;
    const m = this.vpMat;
    const w = this.width, h = this.height;
    const maxFavDist = isHover ? maxDistPx + 7 : maxDistPx;
    const maxFavD2 = maxFavDist * maxFavDist;
    const maxD2 = maxDistPx * maxDistPx;

    for (let i = 0; i < this.count; i++) {
      const isFav = favs[i] > 0.5;
      if (this.activeYear === -1 ? !isFav : (this.activeYear > 0 && yrs[i] !== this.activeYear)) continue;
      const i3 = i * 3;
      const wx = pos[i3], wy = pos[i3 + 1], wz = pos[i3 + 2];
      const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
      if (cw <= 0.6) continue;
      const px = ((m[0] * wx + m[4] * wy + m[8] * wz + m[12]) / cw * 0.5 + 0.5) * w;
      const py = (1.0 - ((m[1] * wx + m[5] * wy + m[9] * wz + m[13]) / cw * 0.5 + 0.5)) * h;
      const dx = px - sx, dy = py - sy;
      const d2 = dx * dx + dy * dy;
      if (d2 > (isFav ? maxFavD2 : maxD2)) continue;
      const d = Math.sqrt(d2);
      const score = d + cw * 0.025 - (isFav ? 5.0 : 0);
      if (score < bestScore) {
        bestScore = score;
        bestHit = { type: "star", index: i, x: px, y: py, dist: d };
      }
    }

    return bestHit;
  }

  findNearestNeighbors(index, k = 3) {
    const pos = this.layout.positions;
    const ox = pos[index * 3], oy = pos[index * 3 + 1], oz = pos[index * 3 + 2];
    const best = [];
    for (let i = 0; i < this.count; i++) {
      if (i === index) continue;
      const i3 = i * 3;
      const d2 = (pos[i3] - ox) ** 2 + (pos[i3 + 1] - oy) ** 2 + (pos[i3 + 2] - oz) ** 2;
      if (best.length < k || d2 < best[best.length - 1].d2) {
        best.push({ i, d2 });
        best.sort((a, b) => a.d2 - b.d2);
        if (best.length > k) best.pop();
      }
    }
    return best.map((x) => x.i);
  }

  // ---------- Realistic Meteor Shower + Catchable Wish Bolides ----------
  _spawnMeteor(options = {}) {
    const {
      radiantAngle = null,
      dirSign = null,
      bolide = false,
      wish = false,
      grandShower = false,
    } = options;
    const sign = dirSign !== null ? dirSign : (Math.random() < 0.58 ? 1 : -1);
    const angle = wish
      ? -0.24 - Math.random() * 0.14
      : radiantAngle !== null
        ? radiantAngle + (Math.random() - 0.5) * (grandShower ? 0.045 : 0.16)
        : -0.28 - Math.random() * 0.42;

    const dist = wish ? 112 : grandShower ? 116 + Math.random() * 68 : 128 + Math.random() * 98;
    // Start slightly upwind across the whole viewport so big shower meteors sweep cleanly across screen!
    const lateral = wish
      ? -sign * (58 + Math.random() * 18)
      : grandShower
        ? -sign * (35 + Math.random() * 88) + (Math.random() - 0.5) * 44
        : (Math.random() - 0.5) * 185;
    const vertical = wish
      ? 28 + Math.random() * 18
      : grandShower
        ? -14 + Math.random() * 96
        : 10 + Math.random() * 72;
    const x = this.cam.tx + this.basis.fx * dist + this.basis.rx * lateral + this.basis.ux * vertical;
    const y = this.cam.ty + this.basis.fy * dist + this.basis.ry * lateral + this.basis.uy * vertical;
    const z = this.cam.tz + this.basis.fz * dist + this.basis.rz * lateral + this.basis.uz * vertical;

    const speed = wish
      ? 36 + Math.random() * 8
      : grandShower
        ? 112 + Math.random() * 48
        : bolide
          ? 98 + Math.random() * 34
          : 84 + Math.random() * 58;
    const ux = this.basis.rx * Math.cos(angle) * sign + this.basis.ux * Math.sin(angle);
    const uy = this.basis.ry * Math.cos(angle) * sign + this.basis.uy * Math.sin(angle);
    const uz = this.basis.rz * Math.cos(angle) * sign + this.basis.uz * Math.sin(angle);

    const hueRoll = Math.random();
    const color = wish
      ? [1.0, 0.89, 0.58]
      : grandShower
        ? (hueRoll < 0.42 ? [1.0, 0.96, 0.84] : hueRoll < 0.74 ? [0.78, 0.95, 1.0] : [1.0, 0.88, 0.58])
        : bolide
          ? (hueRoll < 0.5 ? [0.76, 0.96, 1.0] : [1.0, 0.89, 0.66])
          : (hueRoll < 0.62 ? [1.0, 0.97, 0.92] : hueRoll < 0.84 ? [0.8, 0.92, 1.0] : [1.0, 0.86, 0.68]);

    this.shooters.push({
      x, y, z,
      vx: ux * speed,
      vy: uy * speed,
      vz: uz * speed,
      age: 0,
      life: wish ? 3.5 : grandShower ? 0.92 + Math.random() * 0.48 : bolide ? 0.95 + Math.random() * 0.42 : 0.48 + Math.random() * 0.44,
      tail: wish ? 42 : grandShower ? 34 + Math.random() * 20 : bolide ? 30 + Math.random() * 14 : 14 + Math.random() * 12,
      bright: wish ? 1.0 : grandShower ? 0.92 + Math.random() * 0.14 : bolide ? 0.95 : 0.55 + Math.random() * 0.34,
      color,
      bolide: bolide || wish || grandShower,
      wish,
      caught: false,
    });
  }

  _queueMeteorShower() {
    const count = 4 + Math.floor(Math.random() * 4);
    const radiantAngle = -0.3 - Math.random() * 0.3;
    const dirSign = Math.random() < 0.56 ? 1 : -1;
    let offset = 0;
    for (let i = 0; i < count; i++) {
      this.pendingBursts.push({
        spawnAt: this.elapsed + offset,
        radiantAngle,
        dirSign,
        bolide: i === Math.floor(count / 2) && Math.random() < 0.72,
      });
      offset += 0.18 + Math.random() * 0.52;
    }
  }

  /**
   * Triggers a dramatic 5-second grand meteor shower: dozens of big, bright
   * bolides streaking parallel across the entire sky in ONE single direction!
   */
  triggerMeteorShower(durationSec = 5.0) {
    if (this.introMode) return false;
    const radiantAngle = -0.36;
    const dirSign = Math.random() < 0.65 ? 1 : -1;
    // Immediate opening salvo so clicking the button feels instantaneous
    for (let i = 0; i < 3; i++) {
      this._spawnMeteor({ radiantAngle, dirSign, bolide: true, grandShower: true });
    }
    let t = 0.08;
    while (t < durationSec) {
      this.pendingBursts.push({
        spawnAt: this.elapsed + t,
        radiantAngle,
        dirSign,
        bolide: true,
        grandShower: true,
      });
      // Occasionally pair a second bright meteor right beside it
      if (Math.random() < 0.38) {
        this.pendingBursts.push({
          spawnAt: this.elapsed + t + 0.04,
          radiantAngle,
          dirSign,
          bolide: true,
          grandShower: true,
        });
      }
      t += 0.14 + Math.random() * 0.14;
    }
    this.showerActiveUntil = Math.max(this.showerActiveUntil, this.elapsed + durationSec + 0.9);
    return true;
  }

  // ---------- Bulletproof Touch & Mouse Input (window-tracked, zero stuck pointers!) ----------
  _handleTapOrClick(x, y, isTouch) {
    if (this.introMode) return;
    const radius = isTouch ? 48 : 34;
    const hit = this.pickAt(x, y, radius);
    if (hit) {
      if (hit.type === "wish") {
        hit.shooter.caught = true;
        hit.shooter.age = Math.max(hit.shooter.age, hit.shooter.life - 0.12);
        this.wishRipples.push({ x: hit.x, y: hit.y, age: 0, life: 0.95 });
        this.callbacks.onWish?.(hit.x, hit.y);
      } else {
        this.callbacks.onClick?.(hit, isTouch);
      }
    } else {
      const now = performance.now();
      if (now - this.lastTapTime < 320 && Math.hypot(x - this.lastTapX, y - this.lastTapY) < 44) {
        this.resetView();
        this.lastTapTime = 0;
      } else {
        this.lastTapTime = now;
        this.lastTapX = x; this.lastTapY = y;
        this.callbacks.onEmptyClick?.();
      }
    }
  }

  _clearPointers() {
    this.pointers.clear();
    this.isDragging = false;
    this.lastPinchDist = 0;
    this.canvas.classList.remove("is-dragging");
  }

  _bindEvents() {
    this._onResize = () => this.resize();
    this._onWindowBlur = () => this._clearPointers();
    this._onVisibility = () => { if (document.hidden) this._clearPointers(); };
    window.addEventListener("resize", this._onResize);
    window.addEventListener("blur", this._onWindowBlur);
    document.addEventListener("visibilitychange", this._onVisibility);

    this._onContextLost = (e) => {
      e.preventDefault();
      this._switchToCanvas2D();
    };

    // Track pointer start on canvas, move/end on WINDOW so Android WebView never swallows lifts!
    this._onPointerDown = (e) => {
      if (this.introMode) return;
      this.camAnim = null;
      this.touchDevice = e.pointerType === "touch";
      // Prune stale primary pointer if a previous touch ended without firing pointerup
      if (e.isPrimary && this.pointers.size > 0 && e.pointerType === "mouse") {
        this.pointers.clear();
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        this.isDragging = true;
        this.dragMoved = 0;
        this.canvas.classList.add("is-dragging");
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      }
      this.autoRotate = false;
      this.callbacks.onInteract?.();
    };

    this._onWindowPointerMove = (e) => {
      if (this.introMode) return;

      if (this.pointers.has(e.pointerId)) {
        const prev = this.pointers.get(e.pointerId);
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size === 1) {
          this.dragMoved += Math.hypot(dx, dy);
          const sens = e.pointerType === "touch" ? 0.0062 : 0.0044;
          this.goal.theta -= dx * sens;
          this.goal.phi = clamp(this.goal.phi - dy * sens, 0.22, Math.PI - 0.22);
          this.velTheta = -dx * sens * 0.52;
          this.velPhi = -dy * sens * 0.52;
          if (this.dragMoved > 8) this.callbacks.onHover?.(null, e.clientX, e.clientY);
        } else if (this.pointers.size === 2) {
          const pts = [...this.pointers.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (this.lastPinchDist > 0) {
            const ratio = this.lastPinchDist / Math.max(1, dist);
            this.goal.radius = clamp(this.goal.radius * Math.pow(ratio, 1.25), this.minRadius, this.maxRadius);
          }
          this.lastPinchDist = dist;
          this.dragMoved += 24;
        }
        return;
      }

      // Tight hover detection when gliding directly over a star on PC
      if (e.pointerType !== "touch" && e.target === this.canvas) {
        this.lastHoverPos = { x: e.clientX, y: e.clientY };
        const hit = this.pickAt(e.clientX, e.clientY, 15, true);
        this.callbacks.onHover?.(hit && hit.type !== "wish" ? hit : null, e.clientX, e.clientY);
        if (hit?.type === "wish") this.canvas.classList.add("is-hovering");
      }
    };

    this._onWindowPointerUp = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size === 0) {
        const moved = this.dragMoved;
        this.isDragging = false;
        this.canvas.classList.remove("is-dragging");
        this.lastPinchDist = 0;

        if (!this.introMode && moved < (e.pointerType === "touch" ? 14 : 9)) {
          this._handleTapOrClick(e.clientX, e.clientY, e.pointerType === "touch");
        } else if (!this.introMode && moved >= 9) {
          this.callbacks.onCameraSettle?.();
        }
      }
    };

    this._onPointerLeave = () => {
      if (!this.isDragging) {
        this.lastHoverPos = null;
        this.callbacks.onHover?.(null, 0, 0);
      }
    };

    this._onTouchMoveGuard = (e) => {
      if (!this.introMode) e.preventDefault();
    };

    this._onWheel = (e) => {
      if (this.introMode) return;
      e.preventDefault();
      this.camAnim = null;
      this.autoRotate = false;
      const factor = Math.exp(e.deltaY * 0.00125);
      this.goal.radius = clamp(this.goal.radius * factor, this.minRadius, 190);
      if (e.deltaY < 0 && this.goal.radius < 78) {
        this.goal.tx += (0 - this.goal.tx) * 0.08;
        this.goal.ty += (1.2 - this.goal.ty) * 0.08;
        this.goal.tz += (0 - this.goal.tz) * 0.08;
      }
      this.callbacks.onInteract?.();
      clearTimeout(this._wheelWarmTimer);
      this._wheelWarmTimer = setTimeout(() => this.callbacks.onCameraSettle?.(), 240);
    };

    window.addEventListener("pointermove", this._onWindowPointerMove, { passive: true });
    window.addEventListener("pointerup", this._onWindowPointerUp);
    window.addEventListener("pointercancel", this._onWindowPointerUp);
    this._rebindCanvasEvents();
  }

  _rebindCanvasEvents() {
    const c = this.canvas;
    c.addEventListener("webglcontextlost", this._onContextLost);
    c.addEventListener("pointerdown", this._onPointerDown);
    c.addEventListener("pointerleave", this._onPointerLeave);
    c.addEventListener("touchmove", this._onTouchMoveGuard, { passive: false });
    c.addEventListener("wheel", this._onWheel, { passive: false });
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    clearInterval(this.fallbackTimer);
    clearTimeout(this._wheelWarmTimer);
    window.removeEventListener("resize", this._onResize);
    window.removeEventListener("blur", this._onWindowBlur);
    document.removeEventListener("visibilitychange", this._onVisibility);
    window.removeEventListener("pointermove", this._onWindowPointerMove);
    window.removeEventListener("pointerup", this._onWindowPointerUp);
    window.removeEventListener("pointercancel", this._onWindowPointerUp);
    const c = this.canvas;
    c.removeEventListener("webglcontextlost", this._onContextLost);
    c.removeEventListener("pointerdown", this._onPointerDown);
    c.removeEventListener("pointerleave", this._onPointerLeave);
    c.removeEventListener("touchmove", this._onTouchMoveGuard);
    c.removeEventListener("wheel", this._onWheel);
  }

  _loop(now) {
    this.lastRafAt = now;
    this._stepFrame(now);
    this.rafId = requestAnimationFrame(this._loop);
  }

  _stepFrame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) * 0.001));
    this.lastFrameTime = now;
    this.elapsed += dt;

    if (this.camAnim) {
      const anim = this.camAnim;
      const p = clamp((now - anim.start) / anim.dur, 0, 1);
      const e = anim.ease(p);
      this.cam.theta  = anim.from.theta  + (anim.to.theta  - anim.from.theta)  * e;
      this.cam.phi    = anim.from.phi    + (anim.to.phi    - anim.from.phi)    * e;
      this.cam.radius = anim.from.radius + (anim.to.radius - anim.from.radius) * e;
      this.cam.tx     = anim.from.tx     + (anim.to.tx     - anim.from.tx)     * e;
      this.cam.ty     = anim.from.ty     + (anim.to.ty     - anim.from.ty)     * e;
      this.cam.tz     = anim.from.tz     + (anim.to.tz     - anim.from.tz)     * e;
      if (p >= 1) {
        this.camAnim = null;
        if (anim.onDone) anim.onDone();
      }
    } else {
      if (this.autoRotate) {
        this.goal.theta = Math.sin(this.elapsed * 0.14) * 0.24;
        this.goal.phi = 1.46 + Math.cos(this.elapsed * 0.1) * 0.04;
      } else if (!this.isDragging) {
        this.goal.theta += this.velTheta;
        this.goal.phi = clamp(this.goal.phi + this.velPhi, 0.22, Math.PI - 0.22);
        const decay = Math.pow(0.9, dt * 60);
        this.velTheta *= decay;
        this.velPhi *= decay;
        if (Math.abs(this.velTheta) < 1e-5) this.velTheta = 0;
        if (Math.abs(this.velPhi) < 1e-5) this.velPhi = 0;
      }

      const damp = 1.0 - Math.pow(0.0016, dt);
      this.cam.theta += (this.goal.theta - this.cam.theta) * damp;
      this.cam.phi += (this.goal.phi - this.cam.phi) * damp;
      this.cam.radius += (this.goal.radius - this.cam.radius) * damp;
      this.cam.tx += (this.goal.tx - this.cam.tx) * damp;
      this.cam.ty += (this.goal.ty - this.cam.ty) * damp;
      this.cam.tz += (this.goal.tz - this.cam.tz) * damp;
    }

    // Rock-solid camera in sky view: hovering the mouse NEVER shifts stars.
    // Stars only move when the user actually drags/rotates or zooms!
    const effTheta = this.cam.theta;
    const effPhi = clamp(this.cam.phi, 0.18, Math.PI - 0.18);

    const sinPhi = Math.sin(effPhi);
    const ex = this.cam.tx + this.cam.radius * sinPhi * Math.sin(effTheta);
    const ey = this.cam.ty + this.cam.radius * Math.cos(effPhi);
    const ez = this.cam.tz + this.cam.radius * sinPhi * Math.cos(effTheta);

    const fov = 50 * (Math.PI / 180);
    const aspect = this.width / Math.max(1, this.height);
    mat4Perspective(this.projMat, fov, aspect, 0.5, 980);
    mat4LookAt(this.viewMat, ex, ey, ez, this.cam.tx, this.cam.ty, this.cam.tz, this.basis);
    mat4Multiply(this.vpMat, this.projMat, this.viewMat);

    const distFromOrigin = Math.hypot(ex, ey, ez);
    const heartReveal = 1.0 - smoothstep(this.heartRadius * 1.12, 62.0, distFromOrigin);

    const audio = this.callbacks.getAudioEnergy?.(this.elapsed) || { bass: 0, shimmer: 0, overall: 0 };

    if (!this.introMode) {
      if (this.elapsed >= this.nextSoloMeteor) {
        this._spawnMeteor({ bolide: Math.random() < 0.25 });
        this.nextSoloMeteor = this.elapsed + 2.0 + Math.random() * 2.8;
      }
      if (this.elapsed >= this.nextShowerAt) {
        this._queueMeteorShower();
        this.nextShowerAt = this.elapsed + 11.0 + Math.random() * 9.0;
      }
      if (this.elapsed >= this.nextWishAt) {
        this._spawnMeteor({ wish: true });
        this.nextWishAt = this.elapsed + 16.0 + Math.random() * 10.0;
      }
      for (let i = this.pendingBursts.length - 1; i >= 0; i--) {
        if (this.elapsed >= this.pendingBursts[i].spawnAt) {
          this._spawnMeteor(this.pendingBursts.splice(i, 1)[0]);
        }
      }
      if (this.showerActiveUntil > 0 && this.elapsed >= this.showerActiveUntil) {
        this.showerActiveUntil = 0;
        this.callbacks.onShowerEnd?.();
      }
    }

    for (let i = this.shooters.length - 1; i >= 0; i--) {
      const s = this.shooters[i];
      s.age += dt;
      if (s.age >= s.life) this.shooters.splice(i, 1);
      else { s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt; }
    }
    for (let i = this.wishRipples.length - 1; i >= 0; i--) {
      this.wishRipples[i].age += dt;
      if (this.wishRipples[i].age >= this.wishRipples[i].life) this.wishRipples.splice(i, 1);
    }

    if (this.mode === "webgl" && this.gl) {
      this._renderWebGL(fov, aspect, heartReveal, audio);
    } else if (this.c2d) {
      this.c2d.render({
        time: this.elapsed,
        vpMat: this.vpMat,
        heartReveal,
        activeYear: this.activeYear,
        hoverIdx: this.hoverIdx,
        selectIdx: this.selectIdx,
        northHovered: this.northHovered,
        northSelected: this.northSelected,
        shooters: this.shooters,
        ripples: this.wishRipples,
        audio,
      });
    }

    const depth = this.getDepthProgress();
    if (Math.abs(depth - this.lastDepthReported) > 0.008) {
      this.lastDepthReported = depth;
      this.callbacks.onDepthChange?.(depth, heartReveal);
    }

    this.callbacks.onFrame?.();

    if (!this.introMode && !this.isDragging && !this.touchDevice && this.lastHoverPos && (Math.abs(this.velTheta) + Math.abs(this.velPhi)) > 0.0004) {
      this.callbacks.onHover?.(null, 0, 0);
    }
  }

  _renderWebGL(fov, aspect, heartReveal, audio) {
    const gl = this.gl;
    if (gl.isContextLost()) { this._switchToCanvas2D(); return; }
    const t = this.elapsed;

    // 1. Lightweight Milky Way band + Barnard dark dust rift
    gl.disable(gl.BLEND);
    gl.useProgram(this.progNebula);
    this._bindAttrib(this.bufQuad, this.uNeb.aPos, 2);
    gl.uniform1f(this.uNeb.uTime, t);
    gl.uniform1f(this.uNeb.uAspect, aspect);
    gl.uniform1f(this.uNeb.uTanHalfFov, Math.tan(fov * 0.5));
    gl.uniform1f(this.uNeb.uHeartReveal, heartReveal);
    gl.uniform1f(this.uNeb.uAudioBass, audio.bass);
    gl.uniform1f(this.uNeb.uAudioShimmer, audio.shimmer);
    gl.uniform3f(this.uNeb.uCamRight, this.basis.rx, this.basis.ry, this.basis.rz);
    gl.uniform3f(this.uNeb.uCamUp, this.basis.ux, this.basis.uy, this.basis.uz);
    gl.uniform3f(this.uNeb.uCamFwd, this.basis.fx, this.basis.fy, this.basis.fz);
    gl.uniform3f(this.uNeb.uMwNormal, MILKY_WAY_NORMAL[0], MILKY_WAY_NORMAL[1], MILKY_WAY_NORMAL[2]);
    gl.uniform3f(this.uNeb.uMwCore, MILKY_WAY_CORE_DIR[0], MILKY_WAY_CORE_DIR[1], MILKY_WAY_CORE_DIR[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

    // 2. Distant Milky Way + 7 Open/Globular Star Clusters
    gl.useProgram(this.progBg);
    this._bindAttrib(this.bufBgPos, this.uBg.aPos, 3);
    this._bindAttrib(this.bufBgCol, this.uBg.aColor, 3);
    this._bindAttrib(this.bufBgSize, this.uBg.aSize, 1);
    this._bindAttrib(this.bufBgPhase, this.uBg.aPhase, 1);
    gl.uniformMatrix4fv(this.uBg.uVP, false, this.vpMat);
    gl.uniform1f(this.uBg.uTime, t);
    gl.uniform1f(this.uBg.uDpr, this.dpr);
    gl.uniform1f(this.uBg.uAudioShimmer, audio.shimmer);
    gl.drawArrays(gl.POINTS, 0, this.layout.bgCount);

    // 2b. Foreground cosmic dust motes
    gl.useProgram(this.progDust);
    this._bindAttrib(this.bufDustPos, this.uDust.aPos, 3);
    this._bindAttrib(this.bufDustPhase, this.uDust.aPhase, 1);
    gl.uniformMatrix4fv(this.uDust.uVP, false, this.vpMat);
    gl.uniform1f(this.uDust.uTime, t);
    gl.uniform1f(this.uDust.uDpr, this.dpr);
    gl.uniform1f(this.uDust.uAudioShimmer, audio.shimmer);
    gl.drawArrays(gl.POINTS, 0, this.layout.dustCount);

    // 3. Whisper heart constellation curve
    if (heartReveal > 0.03) {
      gl.useProgram(this.progLine);
      this._bindAttrib(this.bufHeartLines, this.uLine.aPos, 3);
      this._bindAttrib(this.bufHeartLineAlpha, this.uLine.aAlpha, 1);
      gl.uniformMatrix4fv(this.uLine.uVP, false, this.vpMat);
      gl.uniform3f(this.uLine.uColor, 1.0, 0.81, 0.72);
      gl.uniform1f(this.uLine.uOpacity, heartReveal * (0.20 + 0.05 * Math.sin(t * 1.4)));
      gl.drawArrays(gl.LINES, 0, this.layout.heartLineCount);
    }

    // 3b. Secret golden constellation lines connecting Favorites when in "★ Favs" filter mode
    if (this.activeYear === -1 && this.layout.favLineCount > 0) {
      gl.useProgram(this.progLine);
      this._bindAttrib(this.bufFavLines, this.uLine.aPos, 3);
      this._bindAttrib(this.bufFavLineAlpha, this.uLine.aAlpha, 1);
      gl.uniformMatrix4fv(this.uLine.uVP, false, this.vpMat);
      gl.uniform3f(this.uLine.uColor, 1.0, 0.88, 0.60);
      gl.uniform1f(this.uLine.uOpacity, 0.28 + audio.shimmer * 0.12);
      gl.drawArrays(gl.LINES, 0, this.layout.favLineCount);
    }

    // 4. All 1,405 interactive photo stars (+ 36 luminous champagne-gold Favorites!)
    gl.useProgram(this.progStars);
    this._bindAttrib(this.bufPos, this.uStar.aPos, 3);
    this._bindAttrib(this.bufCol, this.uStar.aColor, 3);
    this._bindAttrib(this.bufSize, this.uStar.aSize, 1);
    this._bindAttrib(this.bufPhase, this.uStar.aPhase, 1);
    this._bindAttrib(this.bufGroup, this.uStar.aGroup, 1);
    this._bindAttrib(this.bufYear, this.uStar.aYear, 1);
    this._bindAttrib(this.bufFav, this.uStar.aFav, 1);
    this._bindAttrib(this.bufIndex, this.uStar.aIndex, 1);
    gl.uniformMatrix4fv(this.uStar.uVP, false, this.vpMat);
    gl.uniform1f(this.uStar.uTime, t);
    gl.uniform1f(this.uStar.uDpr, this.dpr);
    gl.uniform1f(this.uStar.uHeight, this.height * this.dpr);
    gl.uniform1f(this.uStar.uHoverIdx, this.hoverIdx);
    gl.uniform1f(this.uStar.uSelectIdx, this.selectIdx);
    gl.uniform1f(this.uStar.uHeartReveal, heartReveal);
    gl.uniform1f(this.uStar.uActiveYear, this.activeYear);
    gl.uniform1f(this.uStar.uAudioBass, audio.bass);
    gl.uniform1f(this.uStar.uAudioShimmer, audio.shimmer);
    gl.drawArrays(gl.POINTS, 0, this.count);

    // 5. Crisp audio-reactive Polaris North Star crowning the top of the heart
    const ns = this.layout.northStar;
    const northProj = this.projectNorthStar();
    const nDist = northProj ? northProj.w : this.cam.radius;
    const northPulse = (this.northHovered || this.northSelected)
      ? 1.0
      : Math.min(1.0, 0.3 + 0.25 * Math.sin(t * 2.0) + audio.bass * 0.58);
    const worldSize = clamp(nDist * 0.072, 1.45, 9.8) * (0.94 + northPulse * 0.16);

    gl.useProgram(this.progNorth);
    this._bindAttrib(this.bufNorthQuad, this.uNorth.aCorner, 2);
    gl.uniformMatrix4fv(this.uNorth.uVP, false, this.vpMat);
    gl.uniform3f(this.uNorth.uCenter, ns.x, ns.y, ns.z);
    gl.uniform3f(this.uNorth.uRight, this.basis.rx, this.basis.ry, this.basis.rz);
    gl.uniform3f(this.uNorth.uUp, this.basis.ux, this.basis.uy, this.basis.uz);
    gl.uniform1f(this.uNorth.uSizeWorld, worldSize);
    gl.uniform1f(this.uNorth.uTime, t);
    gl.uniform1f(this.uNorth.uPulse, northPulse);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    // 6. Realistic Meteor Showers + ablation flare + big Wish Bolides
    for (let i = 0; i < this.shooters.length; i++) {
      const s = this.shooters[i];
      const sp = Math.hypot(s.vx, s.vy, s.vz) || 1;
      const prog = s.age / s.life;
      const flare = prog < 0.28
        ? Math.pow(prog / 0.28, 1.3)
        : Math.pow(Math.max(0, 1 - (prog - 0.28) / 0.72), 1.45);
      const tailLen = s.tail * (0.5 + 0.65 * Math.sin(Math.min(1, prog * 1.15) * Math.PI));
      const nx = s.vx / sp, ny = s.vy / sp, nz = s.vz / sp;

      this.shootVerts[0] = s.x - nx * tailLen;
      this.shootVerts[1] = s.y - ny * tailLen;
      this.shootVerts[2] = s.z - nz * tailLen;
      this.shootVerts[3] = s.x - nx * (tailLen * 0.56);
      this.shootVerts[4] = s.y - ny * (tailLen * 0.56);
      this.shootVerts[5] = s.z - nz * (tailLen * 0.56);
      this.shootVerts[6] = s.x - nx * (tailLen * 0.2);
      this.shootVerts[7] = s.y - ny * (tailLen * 0.2);
      this.shootVerts[8] = s.z - nz * (tailLen * 0.2);
      this.shootVerts[9] = s.x;
      this.shootVerts[10] = s.y;
      this.shootVerts[11] = s.z;

      this.shootAlphas[0] = 0.0;
      this.shootAlphas[1] = flare * s.bright * 0.16;
      this.shootAlphas[2] = flare * s.bright * 0.52;
      this.shootAlphas[3] = flare * s.bright;

      gl.useProgram(this.progLine);
      gl.uniformMatrix4fv(this.uLine.uVP, false, this.vpMat);
      gl.uniform3f(this.uLine.uColor, s.color[0], s.color[1], s.color[2]);
      gl.uniform1f(this.uLine.uOpacity, 1.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufShootPos);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.shootVerts);
      gl.enableVertexAttribArray(this.uLine.aPos);
      gl.vertexAttribPointer(this.uLine.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufShootAlpha);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.shootAlphas);
      gl.enableVertexAttribArray(this.uLine.aAlpha);
      gl.vertexAttribPointer(this.uLine.aAlpha, 1, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.LINE_STRIP, 0, 4);

      this.headVert[0] = s.x; this.headVert[1] = s.y; this.headVert[2] = s.z;
      gl.useProgram(this.progHead);
      gl.uniformMatrix4fv(this.uHead.uVP, false, this.vpMat);
      gl.uniform1f(this.uHead.uSize, (s.wish ? 34.0 : s.bolide ? 17.0 : 9.0) * this.dpr);
      gl.uniform3f(this.uHead.uColor, s.color[0], s.color[1], s.color[2]);
      gl.uniform1f(this.uHead.uAlpha, flare * s.bright);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bufHead);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.headVert);
      gl.enableVertexAttribArray(this.uHead.aPos);
      gl.vertexAttribPointer(this.uHead.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.POINTS, 0, 1);
    }
  }
}
