import {
  buildStarLayout,
  MILKY_WAY_CORE_DIR,
  MILKY_WAY_NORMAL,
} from "./stars-layout.js?v=20261231v7";
import { Canvas2DBackend } from "./canvas-fallback.js?v=20261231v7";
import { buildPlanetAtlasData } from "./planet-textures.js?v=20261231v7";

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

// 1. Deep Photorealistic Milky Way with Domain-Warped Filaments, Barnard Dark Dust Rifts & H-II Emission Pockets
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
    float slow = uTime * 0.005;

    // Lightweight domain-warped filaments (keeps WebGL smooth & crash-free on mobile GPUs)
    vec2 warp = vec2(
      noise2(skyUv * 1.6 + vec2(slow, 1.2)),
      noise2(skyUv * 1.6 + vec2(5.2, -slow))
    ) - 0.5;

    float filaments = fbm2(skyUv * 2.3 + warp * 1.5);
    float fineCloud = fbm2(skyUv * 4.6 - warp * 1.1 + vec2(2.4, 1.1));
    float riftA = fbm2(skyUv * vec2(2.5, 5.2) + warp * 0.85);
    float riftB = noise2(skyUv * vec2(5.0, 8.6) + vec2(4.2, -1.7));

    float bandWide = exp(-galLat * galLat * 12.0);
    float bandSpine = exp(-galLat * galLat * 48.0);
    float coreBulge = pow(coreDot, 2.4) * exp(-galLat * galLat * 10.5);

    // Dual Barnard dark dust lanes carving deep contrast straight across the golden core
    float laneCenter = (riftA - 0.5) * 0.14;
    float laneMain = exp(-pow((galLat - laneCenter) * 16.5, 2.0)) * smoothstep(0.32, 0.74, fineCloud);
    float laneFine = exp(-pow((galLat + (riftB - 0.5) * 0.22) * 26.0, 2.0)) * smoothstep(0.45, 0.85, riftA);
    float dustCarve = 1.0 - clamp(laneMain * 0.68 + laneFine * 0.34, 0.0, 0.78) * smoothstep(0.14, 0.9, bandWide + coreBulge);

    vec3 deepVoid = vec3(0.008, 0.012, 0.036);
    vec3 outerBlue = vec3(0.052, 0.092, 0.235);
    vec3 violetArm = vec3(0.145, 0.078, 0.205);
    vec3 tealHint = vec3(0.075, 0.165, 0.215);
    vec3 h2Rose = vec3(0.32, 0.105, 0.185);
    vec3 goldCore = vec3(0.46, 0.29, 0.19);
    vec3 ivoryCore = vec3(0.56, 0.42, 0.30);

    float audioLift = 1.0 + uAudioBass * 0.16 + uAudioShimmer * 0.08;
    vec3 col = deepVoid;
    col += outerBlue * smoothstep(0.20, 0.84, filaments) * bandWide * 0.74 * audioLift;
    col += violetArm * smoothstep(0.32, 0.92, fineCloud) * bandWide * 0.48;
    // Wispy teal reflection pocket along arm edges
    col += tealHint * smoothstep(0.52, 0.94, filaments * (1.0 - fineCloud) * 1.9) * bandWide * 0.34;
    // Dense ionized star-cloud spine
    vec3 spineTint = mix(outerBlue * 1.5, goldCore, smoothstep(0.12, 0.85, coreDot));
    col += spineTint * bandSpine * smoothstep(0.26, 0.88, filaments * 0.6 + fineCloud * 0.5) * 0.58 * audioLift;
    // Luminous Sagittarius golden galactic bulge
    col += mix(goldCore, ivoryCore, smoothstep(0.35, 0.92, filaments)) * coreBulge * (0.48 + 0.45 * fineCloud) * audioLift;
    // H-II dusty-rose star-forming knots
    col += h2Rose * smoothstep(0.56, 0.96, filaments * fineCloud * 1.95) * bandWide * 0.42;

    // Carve Barnard dark dust rifts for authentic astrophotography 3D depth!
    col *= dustCarve;

    // Subtle rose-champagne radiance blooming ONLY as you reach the Heart of the galaxy
    float centerGlow = exp(-dot(vUv * vec2(uAspect, 1.0), vUv * vec2(uAspect, 1.0)) * 0.82);
    col += vec3(0.13, 0.052, 0.094) * centerGlow * (0.12 + uHeartReveal * (0.98 + uAudioBass * 0.25));

    float vig = 1.0 - smoothstep(0.66, 1.8, length(vUv));
    col *= 0.82 + 0.18 * vig;
    float dither = (hash21(gl_FragCoord.xy) - 0.5) * 0.004;
    gl_FragColor = vec4(max(col + dither, 0.0), 1.0);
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

// 3. Interactive memory stars (1,405 photos + 36 bright golden Favorite stars!)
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
    if (aFav > 0.5) {
      gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      gl_PointSize = 0.0;
      vColor = vec3(0.0);
      vAlpha = 0.0;
      vHighlight = 0.0;
      vSpark = 0.0;
      return;
    }
    vec4 clip = uVP * vec4(aPos, 1.0);
    gl_Position = clip;

    float isHover = 1.0 - step(0.5, abs(aIndex - uHoverIdx));
    float isSelect = 1.0 - step(0.5, abs(aIndex - uSelectIdx));
    float hl = max(isHover, isSelect);

    float yearMatch = uActiveYear < 1.0 ? 1.0 : (1.0 - step(0.5, abs(aYear - uActiveYear)));
    float dist = max(clip.w, 6.0);
    float twSpeed = 1.1 + mod(aPhase * 1.9, 1.5);
    float tw = 0.74 + 0.26 * sin(uTime * twSpeed + aPhase * 3.14159);

    float beat = aGroup * uHeartReveal * (0.08 * pow(0.5 + 0.5 * sin(uTime * 1.2 - length(aPos.xy) * 0.14), 3.0));
    float groupScale = mix(1.0 - uHeartReveal * 0.22, 0.52 + uHeartReveal * 0.42, aGroup);
    float scaleFactor = (uHeight / dist) * 0.44;
    float basePt = aSize * groupScale * scaleFactor * (0.86 + 0.28 * uDpr * 0.5);
    float boosted = basePt * (1.0 + beat * 1.4) + hl * (16.0 * uDpr);

    float minPt = mix(2.6, 1.8, aGroup) * uDpr * 0.75;
    float maxPt = mix(18.0, 13.5, aGroup) * uDpr + hl * 22.0;
    gl_PointSize = clamp(boosted, minPt, maxPt);

    float groupAlpha = mix(1.0 - uHeartReveal * 0.26, 0.34 + uHeartReveal * 0.40, aGroup);
    float yearDim = mix(0.16, 1.0, yearMatch);
    vColor = mix(aColor * mix(1.0, 1.14, aGroup * uHeartReveal), vec3(1.0, 0.92, 0.74), hl * 0.76);
    vAlpha = clamp((0.68 + 0.32 * tw) * groupAlpha * yearDim + hl * 0.72, 0.0, 1.0);
    vHighlight = hl;
    vSpark = hl;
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
    float spike = (spikeX + spikeY) * clamp(vSpark, 0.0, 1.0) * (0.32 + vHighlight * 0.62);

    vec3 col = vColor * (mid * 0.95 + halo + spike * 0.92) + vec3(1.0, 0.98, 0.95) * core * 1.18;
    float alpha = clamp((core * 1.05 + mid * 0.7 + halo * 0.64 + spike * 0.6) * vAlpha, 0.0, 1.0);
    gl_FragColor = vec4(col, alpha);
  }
`;

// 3b. Realistically Textured 3D Planets (single-draw-call atlas lookup + analytic sphere & tilted rings!)
const PLANET_VS = `
  precision highp float;
  attribute vec2 aCorner;
  attribute vec3 aCenter;
  attribute vec4 aParams;   // worldRadius, typeId, phase, spin
  attribute vec4 aRing;     // hasRing, ringTilt, ringRoll, oceanSpec
  attribute vec4 aExtra;    // rimR, rimG, rimB, year
  attribute vec2 aMeta;     // starIndex, inHeart

  uniform mat4 uVP;
  uniform vec3 uRight;
  uniform vec3 uUp;
  uniform float uHeight;
  uniform float uDpr;
  uniform float uHoverIdx;
  uniform float uSelectIdx;
  uniform float uActiveYear;
  uniform float uAudioBass;

  varying vec2 vLocal;
  varying vec4 vParams;
  varying vec4 vRing;
  varying vec3 vRim;
  varying float vDim;
  varying float vHighlight;

  void main() {
    vec4 clipC = uVP * vec4(aCenter, 1.0);
    float dist = max(clipC.w, 2.0);
    float focalPx = uHeight * 1.0722; // height / (2 * tan(25deg))

    float isHover = 1.0 - step(0.5, abs(aMeta.x - uHoverIdx));
    float isSelect = 1.0 - step(0.5, abs(aMeta.x - uSelectIdx));
    float hl = max(isHover, isSelect);

    float basePx = (aParams.x * 2.0 * focalPx) / dist;
    float minPx = mix(11.0 * uDpr, 6.0 * uDpr, aMeta.y);
    float maxPx = mix(46.0 * uDpr, 28.0 * uDpr, aMeta.y);
    float effPx = clamp(basePx * (1.0 + uAudioBass * 0.045), minPx, maxPx) + hl * 5.5 * uDpr;
    float effWorldR = (effPx * 0.5) * dist / max(focalPx, 1.0);

    float extent = mix(1.38, 2.26, aRing.x);
    vLocal = aCorner * extent;
    vParams = aParams;
    vRing = aRing;
    vRim = aExtra.rgb;
    float yearMatch = uActiveYear < 1.0 ? 1.0 : (1.0 - step(0.5, abs(aExtra.w - uActiveYear)));
    vDim = mix(0.20, 1.0, yearMatch);
    vHighlight = hl;

    vec3 world = aCenter + (uRight * vLocal.x + uUp * vLocal.y) * effWorldR;
    gl_Position = uVP * vec4(world, 1.0);
  }
`;

const PLANET_FS = `
  precision mediump float;
  uniform sampler2D uAtlas;
  uniform float uTime;

  varying vec2 vLocal;
  varying vec4 vParams;
  varying vec4 vRing;
  varying vec3 vRim;
  varying float vDim;
  varying float vHighlight;

  vec4 evalRing(float typeId, float rr) {
    if (rr < 1.24 || rr > 2.08) return vec4(0.0);
    if (rr > 1.66 && rr < 1.74) return vec4(0.0, 0.0, 0.0, 0.04);
    float bandA = 0.5 + 0.5 * sin(rr * 38.0);
    float bandB = 0.5 + 0.5 * cos(rr * 19.0 + 0.8);
    float edgeFade = smoothstep(1.24, 1.32, rr) * (1.0 - smoothstep(1.94, 2.08, rr));
    float alpha = (0.38 + 0.36 * bandA + 0.16 * bandB) * edgeFade;
    vec3 satCol = mix(vec3(0.70, 0.60, 0.46), vec3(0.96, 0.90, 0.76), bandA * 0.6 + bandB * 0.4);
    vec3 roseCol = mix(vec3(0.66, 0.50, 0.72), vec3(0.96, 0.84, 0.80), bandA * 0.65 + bandB * 0.35);
    float isRose = step(6.5, typeId);
    return vec4(mix(satCol, roseCol, isRose), alpha * mix(0.88, 0.82, isRose));
  }

  void main() {
    vec2 p = vLocal;
    float d2 = dot(p, p);
    float d = sqrt(d2);
    float typeId = vParams.y;
    float phase = vParams.z;
    float spin = vParams.w;
    float hasRing = vRing.x;

    vec3 outRgb = vec3(0.0);
    float outA = 0.0;

    // Evaluate tilted planetary ring plane (back half behind sphere, front half across equator)
    vec4 rPx = vec4(0.0);
    float rIsFront = 0.0;
    if (hasRing > 0.5) {
      float roll = vRing.z + sin(uTime * 0.18 + phase) * 0.04;
      float cr = cos(roll), sr = sin(roll);
      vec2 rp = vec2(p.x * cr + p.y * sr, -p.x * sr + p.y * cr);
      float rz = rp.y / max(0.18, sin(vRing.y));
      float rr = length(vec2(rp.x, rz));
      rPx = evalRing(typeId, rr);
      rIsFront = step(0.0, rz);
      if (rIsFront < 0.5 && rPx.a > 0.004) {
        float sh = 1.0;
        if (rp.x > 0.15 && abs(rp.x * 0.65 + rz * 0.45) < 1.35) {
          sh = max(0.24, 1.0 - smoothstep(0.0, 0.35, rp.x - 0.25) * (1.0 - smoothstep(0.4, 1.6, abs(rz))) * 0.72);
        }
        outRgb = rPx.rgb * sh;
        outA = rPx.a;
      }
    }

    // Soft outer atmospheric limb halo
    if (d >= 0.96 && d < 1.35) {
      float halo = exp(-((d - 0.98) * 7.2)) * 0.34;
      outRgb = mix(outRgb, vRim, halo);
      outA = min(1.0, outA + halo * 0.88);
    }

    // Solid rotating textured 3D planet sphere
    if (d <= 1.0) {
      float nz = sqrt(max(0.0, 1.0 - d2));
      float lon = atan(nz + 0.00001, p.x) + uTime * spin + phase;
      float uTex = clamp(fract(lon * 0.15915494), 0.002, 0.998);
      float vTex = clamp(0.5 - asin(clamp(p.y, -1.0, 1.0)) * 0.31830989, 0.004, 0.996);

      float col = mod(typeId, 4.0);
      float row = floor(typeId * 0.25);
      vec2 atlasUv = vec2((col + uTex) * 0.25, (row + vTex) * 0.5);
      vec4 tex = texture2D(uAtlas, atlasUv);

      vec3 L = normalize(vec3(-0.62, 0.46, 0.63));
      vec3 N = vec3(p.x, p.y, nz);
      float ndl = dot(N, L);
      float diff = smoothstep(-0.22, 0.92, ndl);
      float lit = 0.08 + diff * 1.05;

      float fresnel = pow(max(0.0001, 1.0 - nz), 3.0) * (0.28 + 0.62 * smoothstep(-0.35, 0.85, ndl));
      vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
      float spec = pow(max(0.0001, dot(N, H)), 24.0) * tex.a * 0.58 * diff;

      vec3 sRgb = clamp(tex.rgb * lit + vRim * fresnel * 0.72 + vec3(1.0, 0.96, 0.92) * spec, 0.0, 1.0);
      float edgeAA = 1.0 - smoothstep(0.955, 1.0, d);
      outRgb = mix(outRgb, sRgb, edgeAA);
      outA = mix(outA, 1.0, edgeAA);
    }

    // Front half of tilted ring passing cleanly over the equator
    if (rIsFront > 0.5 && rPx.a > 0.004) {
      outRgb = mix(outRgb, rPx.rgb, rPx.a);
      outA = min(1.0, outA + rPx.a * (1.0 - outA));
    }

    // Subtle golden selection arc on hover/tap
    if (vHighlight > 0.5) {
      float ringR = mix(1.18, 2.15, hasRing);
      float hlArc = exp(-pow((d - ringR) * 26.0, 2.0)) * 0.88;
      outRgb = mix(outRgb, vec3(1.0, 0.90, 0.66), hlArc);
      outA = max(outA, hlArc);
    }

    if (outA < 0.006) discard;
    gl_FragColor = vec4(outRgb, outA * vDim);
  }
`;

// 4. Crisp audio-reactive Polaris North Star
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

// 5. Vertex-alpha lines (Heart whisper curve + Meteor shower plasma trails)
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
      tx: 0, ty: 0.72, tz: 0,
    };
    this.goal = {
      theta: 0.0,
      phi: 1.49,
      radius: this.defaultRadius,
      tx: 0, ty: 0.72, tz: 0,
    };
    this.camAnim = null;
    this.velTheta = 0;
    this.velPhi = 0;
    this.autoRotate = true;

    this.mouseParallaxX = 0;
    this.mouseParallaxY = 0;

    this.hoverIdx = -1;
    this.selectIdx = -1;
    this.northHovered = false;
    this.northSelected = false;
    this.activeYear = 0;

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

    // Realistic Meteor Shower + Catchable Wish Bolides
    this.shooters = [];
    this.pendingBursts = [];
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
    this._stepFrame(performance.now(), false);
    this.rafId = requestAnimationFrame(this._loop);
    this.fallbackTimer = setInterval(() => {
      if (performance.now() - this.lastRafAt > 180) {
        this._stepFrame(performance.now(), false);
      }
    }, 33);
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
      probe.width = 128; probe.height = 128;
      const pctx = probe.getContext("2d");
      pctx.fillStyle = "#123456"; pctx.fillRect(0, 0, 128, 128);
      if (pctx.getImageData(64, 64, 1, 1).data[3] === 0) useSoftware = true;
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
    this.progPlanets = createProgram(gl, PLANET_VS, PLANET_FS);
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
    this.uPlanet = {
      aCorner: gl.getAttribLocation(this.progPlanets, "aCorner"),
      aCenter: gl.getAttribLocation(this.progPlanets, "aCenter"),
      aParams: gl.getAttribLocation(this.progPlanets, "aParams"),
      aRing: gl.getAttribLocation(this.progPlanets, "aRing"),
      aExtra: gl.getAttribLocation(this.progPlanets, "aExtra"),
      aMeta: gl.getAttribLocation(this.progPlanets, "aMeta"),
      uVP: gl.getUniformLocation(this.progPlanets, "uVP"),
      uRight: gl.getUniformLocation(this.progPlanets, "uRight"),
      uUp: gl.getUniformLocation(this.progPlanets, "uUp"),
      uHeight: gl.getUniformLocation(this.progPlanets, "uHeight"),
      uDpr: gl.getUniformLocation(this.progPlanets, "uDpr"),
      uHoverIdx: gl.getUniformLocation(this.progPlanets, "uHoverIdx"),
      uSelectIdx: gl.getUniformLocation(this.progPlanets, "uSelectIdx"),
      uActiveYear: gl.getUniformLocation(this.progPlanets, "uActiveYear"),
      uAudioBass: gl.getUniformLocation(this.progPlanets, "uAudioBass"),
      uAtlas: gl.getUniformLocation(this.progPlanets, "uAtlas"),
      uTime: gl.getUniformLocation(this.progPlanets, "uTime"),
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

    // Build single 1024×256 procedural planet atlas texture + static planet geometry
    const planets = L.planets || [];
    this.planetCount = planets.length;
    this._planetSortOrder = planets.map((p, idx) => ({ idx, p, cw: 0 }));
    this._planetIndices = new Uint16Array(Math.max(1, this.planetCount) * 6);
    const pCorner = new Float32Array(this.planetCount * 4 * 2);
    const pCenter = new Float32Array(this.planetCount * 4 * 3);
    const pParams = new Float32Array(this.planetCount * 4 * 4);
    const pRing   = new Float32Array(this.planetCount * 4 * 4);
    const pExtra  = new Float32Array(this.planetCount * 4 * 4);
    const pMeta   = new Float32Array(this.planetCount * 4 * 2);
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < this.planetCount; i++) {
      const p = planets[i];
      for (let c = 0; c < 4; c++) {
        const v = i * 4 + c;
        pCorner[v * 2] = corners[c][0]; pCorner[v * 2 + 1] = corners[c][1];
        pCenter[v * 3] = p.x; pCenter[v * 3 + 1] = p.y; pCenter[v * 3 + 2] = p.z;
        pParams[v * 4] = p.worldRadius; pParams[v * 4 + 1] = p.typeId; pParams[v * 4 + 2] = p.phase; pParams[v * 4 + 3] = p.spin;
        pRing[v * 4] = p.hasRing ? 1 : 0; pRing[v * 4 + 1] = p.ringTilt; pRing[v * 4 + 2] = p.ringRoll; pRing[v * 4 + 3] = p.oceanSpec;
        pExtra[v * 4] = p.rim[0]; pExtra[v * 4 + 1] = p.rim[1]; pExtra[v * 4 + 2] = p.rim[2]; pExtra[v * 4 + 3] = p.year;
        pMeta[v * 2] = p.starIndex; pMeta[v * 2 + 1] = p.inHeart ? 1 : 0;
      }
      const b = i * 4;
      this._planetIndices[i * 6]     = b;     this._planetIndices[i * 6 + 1] = b + 1; this._planetIndices[i * 6 + 2] = b + 2;
      this._planetIndices[i * 6 + 3] = b;     this._planetIndices[i * 6 + 4] = b + 2; this._planetIndices[i * 6 + 5] = b + 3;
    }
    this.bufPCorner = this._makeBuffer(pCorner);
    this.bufPCenter = this._makeBuffer(pCenter);
    this.bufPParams = this._makeBuffer(pParams);
    this.bufPRing   = this._makeBuffer(pRing);
    this.bufPExtra  = this._makeBuffer(pExtra);
    this.bufPMeta   = this._makeBuffer(pMeta);
    this.bufPIdx    = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufPIdx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this._planetIndices, gl.DYNAMIC_DRAW);

    const atlas = buildPlanetAtlasData();
    this.texPlanetAtlas = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texPlanetAtlas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, atlas.width, atlas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, atlas.data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    this.bufHeartLines = this._makeBuffer(L.heartLineVerts);
    const hlAlpha = new Float32Array(L.heartLineCount);
    hlAlpha.fill(1.0);
    this.bufHeartLineAlpha = this._makeBuffer(hlAlpha);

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
    const rawDpr = Math.min(window.devicePixelRatio || 1, 2);
    const maxPixels = 1920 * 1080 * 0.95;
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

  /**
   * Glides smoothly forward straight through the rushing 3D starfield into the Milky Way
   * using one unified time-based camera easing curve (zero snaps or kinks!).
   */
  enterSky() {
    this.introMode = false;
    this.autoRotate = false;
    this.velTheta = 0;
    this.velPhi = 0;
    this.cam.theta = 0.08;
    this.cam.phi = 1.62;
    this.cam.radius = this.defaultRadius * 1.78;
    this.cam.tx = 0; this.cam.ty = 0.72; this.cam.tz = 0;
    this.goal.theta = 0.0;
    this.goal.phi = 1.49;
    this.goal.radius = this.defaultRadius;
    this.goal.tx = 0; this.goal.ty = 0.72; this.goal.tz = 0;
    this.camAnim = {
      start: performance.now(),
      dur: 2300,
      ease: easeOutQuint,
      from: { ...this.cam },
      to: { ...this.goal },
    };
    this.nextSoloMeteor = this.elapsed + 1.0;
    this.nextWishAt = this.elapsed + 3.4; // graceful Wish Meteor soon after arriving!
    this.nextShowerAt = this.elapsed + 7.5;
  }

  /**
   * Pulls smoothly back while the moonlit hilltop view glides down over the sky.
   */
  returnToHilltop() {
    this.introMode = true;
    this.autoRotate = false;
    this.velTheta = 0; this.velPhi = 0;
    const to = {
      theta: this.cam.theta,
      phi: 1.60,
      radius: this.defaultRadius * 1.45,
      tx: 0, ty: 0.72, tz: 0,
    };
    this.goal = { ...to };
    this.camAnim = {
      start: performance.now(),
      dur: 1050,
      ease: easeInOutCubic,
      from: { ...this.cam },
      to,
      onDone: () => { this.autoRotate = true; },
    };
  }

  resetView() {
    this.camAnim = null;
    this.goal.theta = 0.0;
    this.goal.phi = 1.49;
    this.goal.radius = this.defaultRadius;
    this.goal.tx = 0; this.goal.ty = 0.72; this.goal.tz = 0;
    this.velTheta = 0; this.velPhi = 0;
  }

  diveToHeart() {
    this.camAnim = null;
    this.autoRotate = false;
    this.goal.theta = 0.0;
    this.goal.phi = 1.52;
    this.goal.radius = this.heartRadius;
    this.goal.tx = 0; this.goal.ty = 0.72; this.goal.tz = 0;
    this.velTheta = 0; this.velPhi = 0;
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
    if (t > 0.65) { this.goal.tx = 0; this.goal.ty = 0.72; this.goal.tz = 0; }
  }

  setYearFilter(year) { this.activeYear = year || 0; }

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
    const m = this.vpMat;
    const w = this.width, h = this.height;
    const cx0 = w * 0.5, cy0 = h * 0.5;
    const out = [];
    for (let i = 0; i < this.count; i++) {
      if (this.activeYear && yrs[i] !== this.activeYear) continue;
      const i3 = i * 3;
      const wx = pos[i3], wy = pos[i3 + 1], wz = pos[i3 + 2];
      const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
      if (cw <= 1.0) continue;
      const px = ((m[0] * wx + m[4] * wy + m[8] * wz + m[12]) / cw * 0.5 + 0.5) * w;
      const py = (1.0 - ((m[1] * wx + m[5] * wy + m[9] * wz + m[13]) / cw * 0.5 + 0.5)) * h;
      if (px < 0 || px > w || py < 0 || py > h) continue;
      const d = Math.hypot(px - cx0, py - cy0) + cw * 0.25;
      out.push({ i, d });
    }
    out.sort((a, b) => a.d - b.d);
    return out.slice(0, limit).map((x) => x.i);
  }

  pickAt(sx, sy, maxDistPx = 36) {
    // 1. Check active big "Make a Wish" shooting star first (super rewarding & catchable!)
    for (let i = this.shooters.length - 1; i >= 0; i--) {
      const s = this.shooters[i];
      if (!s.wish || s.caught) continue;
      const hp = this.projectPoint(s.x, s.y, s.z);
      if (!hp) continue;
      if (Math.hypot(hp.x - sx, hp.y - sy) <= Math.max(46, maxDistPx + 14)) {
        return { type: "wish", shooter: s, x: hp.x, y: hp.y };
      }
    }

    // 2. Check Polaris North Star at the heart center (balanced radius so nearby heart stars remain easy to pick!)
    const nsProj = this.projectNorthStar();
    let bestScore = Infinity;
    let bestHit = null;
    if (nsProj) {
      const nd = Math.hypot(nsProj.x - sx, nsProj.y - sy);
      const northPad = this.cam.radius < 40 ? 6 : 10;
      if (nd <= maxDistPx + northPad) {
        bestScore = nd * 0.72;
        bestHit = { type: "north", index: -1, x: nsProj.x, y: nsProj.y, dist: nd };
      }
    }

    // 3. Check 36 textured Favorite Planets with generous sphere-sized hit areas
    const m = this.vpMat;
    const w = this.width, h = this.height;
    const focal = h * 1.0722;
    const planets = this.layout.planets || [];
    for (let i = 0; i < planets.length; i++) {
      const pl = planets[i];
      if (this.activeYear && pl.year !== this.activeYear) continue;
      const cw = m[3] * pl.x + m[7] * pl.y + m[11] * pl.z + m[15];
      if (cw <= 1.2) continue;
      const px = ((m[0] * pl.x + m[4] * pl.y + m[8] * pl.z + m[12]) / cw * 0.5 + 0.5) * w;
      const py = (1.0 - ((m[1] * pl.x + m[5] * pl.y + m[9] * pl.z + m[13]) / cw * 0.5 + 0.5)) * h;
      const spherePx = clamp((pl.worldRadius * 2.0 * focal) / cw, pl.inHeart ? 6 : 11, pl.inHeart ? 26 : 44);
      const hitR = Math.max(maxDistPx, spherePx * 0.68 + 8);
      const d = Math.hypot(px - sx, py - sy);
      if (d > hitR) continue;
      const score = d * 0.85 + cw * 0.02 - 6.0;
      if (score < bestScore) {
        bestScore = score;
        bestHit = { type: "star", index: pl.starIndex, x: px, y: py, dist: d };
      }
    }

    // 4. Magnetic picking across all regular photo stars
    const pos = this.layout.positions;
    const yrs = this.layout.years;
    const favs = this.layout.favs;
    const maxD2 = maxDistPx * maxDistPx;

    for (let i = 0; i < this.count; i++) {
      if (favs[i] > 0.5) continue;
      if (this.activeYear && yrs[i] !== this.activeYear) continue;
      const i3 = i * 3;
      const wx = pos[i3], wy = pos[i3 + 1], wz = pos[i3 + 2];
      const cw = m[3] * wx + m[7] * wy + m[11] * wz + m[15];
      if (cw <= 0.6) continue;
      const px = ((m[0] * wx + m[4] * wy + m[8] * wz + m[12]) / cw * 0.5 + 0.5) * w;
      const py = (1.0 - ((m[1] * wx + m[5] * wy + m[9] * wz + m[13]) / cw * 0.5 + 0.5)) * h;
      const dx = px - sx, dy = py - sy;
      const d2 = dx * dx + dy * dy;
      if (d2 > maxD2) continue;
      const d = Math.sqrt(d2);
      const score = d + cw * 0.028;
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

  // ---------- Realistic Perseids Meteor Shower + Catchable Wish Bolides ----------
  _spawnMeteor(options = {}) {
    const { radiantAngle = null, dirSign = null, bolide = false, wish = false } = options;
    const sign = dirSign !== null ? dirSign : (Math.random() < 0.58 ? 1 : -1);
    const angle = wish
      ? -0.24 - Math.random() * 0.14
      : radiantAngle !== null
        ? radiantAngle + (Math.random() - 0.5) * 0.16
        : -0.28 - Math.random() * 0.42;

    const dist = wish ? 112 : 128 + Math.random() * 98;
    const lateral = wish ? -sign * (58 + Math.random() * 18) : (Math.random() - 0.5) * 185;
    const vertical = wish ? 28 + Math.random() * 18 : 10 + Math.random() * 72;
    const x = this.cam.tx + this.basis.fx * dist + this.basis.rx * lateral + this.basis.ux * vertical;
    const y = this.cam.ty + this.basis.fy * dist + this.basis.ry * lateral + this.basis.uy * vertical;
    const z = this.cam.tz + this.basis.fz * dist + this.basis.rz * lateral + this.basis.uz * vertical;

    // Wish meteors glide slowly and grandly so she can easily spot & tap them!
    const speed = wish
      ? 36 + Math.random() * 8
      : bolide
        ? 98 + Math.random() * 34
        : 84 + Math.random() * 58;
    const ux = this.basis.rx * Math.cos(angle) * sign + this.basis.ux * Math.sin(angle);
    const uy = this.basis.ry * Math.cos(angle) * sign + this.basis.uy * Math.sin(angle);
    const uz = this.basis.rz * Math.cos(angle) * sign + this.basis.uz * Math.sin(angle);

    const hueRoll = Math.random();
    const color = wish
      ? [1.0, 0.89, 0.58] // unmistakable warm golden Wish Bolide
      : bolide
        ? (hueRoll < 0.5 ? [0.76, 0.96, 1.0] : [1.0, 0.89, 0.66])
        : (hueRoll < 0.62 ? [1.0, 0.97, 0.92] : hueRoll < 0.84 ? [0.8, 0.92, 1.0] : [1.0, 0.86, 0.68]);

    this.shooters.push({
      x, y, z,
      vx: ux * speed,
      vy: uy * speed,
      vz: uz * speed,
      age: 0,
      life: wish ? 3.5 : bolide ? 0.95 + Math.random() * 0.42 : 0.48 + Math.random() * 0.44,
      tail: wish ? 42 : bolide ? 30 + Math.random() * 14 : 14 + Math.random() * 12,
      bright: wish ? 1.0 : bolide ? 0.95 : 0.55 + Math.random() * 0.34,
      color,
      bolide: bolide || wish,
      wish,
      caught: false,
    });
  }

  _queueMeteorShower() {
    const count = 4 + Math.floor(Math.random() * 4); // 4 to 7 meteors radiating out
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

  // ---------- Input Events ----------
  _bindEvents() {
    this._onResize = () => this.resize();
    window.addEventListener("resize", this._onResize);

    this._onContextLost = (e) => {
      e.preventDefault();
      this._switchToCanvas2D();
    };

    this._onPointerDown = (e) => {
      if (this.introMode) return;
      this.camAnim = null;
      this.touchDevice = e.pointerType === "touch";
      try { this.canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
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

    this._onPointerMove = (e) => {
      if (this.introMode) return;
      this.mouseParallaxX = (e.clientX / Math.max(1, this.width)) * 2 - 1;
      this.mouseParallaxY = (e.clientY / Math.max(1, this.height)) * 2 - 1;

      if (this.pointers.has(e.pointerId)) {
        const prev = this.pointers.get(e.pointerId);
        const dx = e.clientX - prev.x, dy = e.clientY - prev.y;
        this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

        if (this.pointers.size === 1) {
          this.dragMoved += Math.hypot(dx, dy);
          const sens = e.pointerType === "touch" ? 0.0058 : 0.0044;
          this.goal.theta -= dx * sens;
          this.goal.phi = clamp(this.goal.phi - dy * sens, 0.22, Math.PI - 0.22);
          this.velTheta = -dx * sens * 0.52;
          this.velPhi = -dy * sens * 0.52;
          if (this.dragMoved > 6) this.callbacks.onHover?.(null, e.clientX, e.clientY);
        } else if (this.pointers.size === 2) {
          const pts = [...this.pointers.values()];
          const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
          if (this.lastPinchDist > 0) {
            const ratio = this.lastPinchDist / Math.max(1, dist);
            this.goal.radius = clamp(this.goal.radius * Math.pow(ratio, 1.25), this.minRadius, this.maxRadius);
          }
          this.lastPinchDist = dist;
          this.dragMoved += 20;
        }
        return;
      }

      if (e.pointerType !== "touch") {
        this.lastHoverPos = { x: e.clientX, y: e.clientY };
        const hit = this.pickAt(e.clientX, e.clientY, 34);
        this.callbacks.onHover?.(hit && hit.type !== "wish" ? hit : null, e.clientX, e.clientY);
        if (hit?.type === "wish") this.canvas.classList.add("is-hovering");
      }
    };

    this._onPointerUp = (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.delete(e.pointerId);
      try { this.canvas.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
      if (this.pointers.size === 0) {
        this.isDragging = false;
        this.canvas.classList.remove("is-dragging");
        this.lastPinchDist = 0;

        if (!this.introMode && this.dragMoved < 9) {
          const radius = e.pointerType === "touch" ? 44 : 34;
          const hit = this.pickAt(e.clientX, e.clientY, radius);
          if (hit) {
            if (hit.type === "wish") {
              hit.shooter.caught = true;
              hit.shooter.age = Math.max(hit.shooter.age, hit.shooter.life - 0.12);
              this.wishRipples.push({ x: hit.x, y: hit.y, age: 0, life: 0.95 });
              this.callbacks.onWish?.(hit.x, hit.y);
            } else {
              this.callbacks.onClick?.(hit, e.pointerType === "touch");
            }
          } else {
            const now = performance.now();
            if (now - this.lastTapTime < 310 && Math.hypot(e.clientX - this.lastTapX, e.clientY - this.lastTapY) < 42) {
              this.resetView();
              this.lastTapTime = 0;
            } else {
              this.lastTapTime = now;
              this.lastTapX = e.clientX; this.lastTapY = e.clientY;
              this.callbacks.onEmptyClick?.();
            }
          }
        }
      }
    };

    this._onPointerLeave = () => {
      if (!this.isDragging) {
        this.lastHoverPos = null;
        this.callbacks.onHover?.(null, 0, 0);
      }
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
        this.goal.ty += (0.72 - this.goal.ty) * 0.08;
        this.goal.tz += (0 - this.goal.tz) * 0.08;
      }
      this.callbacks.onInteract?.();
    };

    this._rebindCanvasEvents();
  }

  _rebindCanvasEvents() {
    const c = this.canvas;
    c.addEventListener("webglcontextlost", this._onContextLost);
    c.addEventListener("pointerdown", this._onPointerDown);
    c.addEventListener("pointermove", this._onPointerMove);
    c.addEventListener("pointerup", this._onPointerUp);
    c.addEventListener("pointercancel", this._onPointerUp);
    c.addEventListener("pointerleave", this._onPointerLeave);
    c.addEventListener("wheel", this._onWheel, { passive: false });
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    clearInterval(this.fallbackTimer);
    window.removeEventListener("resize", this._onResize);
    const c = this.canvas;
    c.removeEventListener("webglcontextlost", this._onContextLost);
    c.removeEventListener("pointerdown", this._onPointerDown);
    c.removeEventListener("pointermove", this._onPointerMove);
    c.removeEventListener("pointerup", this._onPointerUp);
    c.removeEventListener("pointercancel", this._onPointerUp);
    c.removeEventListener("pointerleave", this._onPointerLeave);
    c.removeEventListener("wheel", this._onWheel);
  }

  _loop(now) {
    this.lastRafAt = now;
    this._stepFrame(now, true);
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

    const pAmp = this.introMode ? 0.03 : 0.018;
    const effTheta = this.cam.theta + this.mouseParallaxX * pAmp;
    const effPhi = clamp(this.cam.phi + this.mouseParallaxY * pAmp * 0.65, 0.18, Math.PI - 0.18);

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

    // Continuous meteor shower + periodic big catchable Wish Bolides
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
      const hit = this.pickAt(this.lastHoverPos.x, this.lastHoverPos.y, 34);
      this.callbacks.onHover?.(hit && hit.type !== "wish" ? hit : null, this.lastHoverPos.x, this.lastHoverPos.y);
    }
  }

  _renderWebGL(fov, aspect, heartReveal, audio) {
    const gl = this.gl;
    if (gl.isContextLost()) { this._switchToCanvas2D(); return; }
    const t = this.elapsed;

    // 1. Domain-warped Milky Way band + Barnard dark dust rifts + H-II emission clouds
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

    // 2. Distant Milky Way + 7 Open/Globular Star Clusters (6,000 stars!)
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
      gl.uniform1f(this.uLine.uOpacity, heartReveal * 0.22);
      gl.drawArrays(gl.LINES, 0, this.layout.heartLineCount);
    }

    // 4. All 1,405 interactive photo stars (+ 36 bright champagne-gold Favorites!)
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

    // 4b. 36 Realistically Textured Spinning Planets (single draw call, back-to-front sorted!)
    if (this.planetCount > 0) {
      const m = this.vpMat;
      const order = this._planetSortOrder;
      for (let i = 0; i < order.length; i++) {
        const p = order[i].p;
        order[i].cw = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
      }
      order.sort((a, b) => b.cw - a.cw);
      const idxArr = this._planetIndices;
      let ptr = 0;
      for (let i = 0; i < order.length; i++) {
        if (order[i].cw <= 1.2) continue;
        const b = order[i].idx * 4;
        idxArr[ptr++] = b; idxArr[ptr++] = b + 1; idxArr[ptr++] = b + 2;
        idxArr[ptr++] = b; idxArr[ptr++] = b + 2; idxArr[ptr++] = b + 3;
      }
      if (ptr > 0) {
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(this.progPlanets);
        this._bindAttrib(this.bufPCorner, this.uPlanet.aCorner, 2);
        this._bindAttrib(this.bufPCenter, this.uPlanet.aCenter, 3);
        this._bindAttrib(this.bufPParams, this.uPlanet.aParams, 4);
        this._bindAttrib(this.bufPRing,   this.uPlanet.aRing,   4);
        this._bindAttrib(this.bufPExtra,  this.uPlanet.aExtra,  4);
        this._bindAttrib(this.bufPMeta,   this.uPlanet.aMeta,   2);
        gl.uniformMatrix4fv(this.uPlanet.uVP, false, this.vpMat);
        gl.uniform3f(this.uPlanet.uRight, this.basis.rx, this.basis.ry, this.basis.rz);
        gl.uniform3f(this.uPlanet.uUp, this.basis.ux, this.basis.uy, this.basis.uz);
        gl.uniform1f(this.uPlanet.uHeight, this.height * this.dpr);
        gl.uniform1f(this.uPlanet.uDpr, this.dpr);
        gl.uniform1f(this.uPlanet.uHoverIdx, this.hoverIdx);
        gl.uniform1f(this.uPlanet.uSelectIdx, this.selectIdx);
        gl.uniform1f(this.uPlanet.uActiveYear, this.activeYear);
        gl.uniform1f(this.uPlanet.uAudioBass, audio.bass);
        gl.uniform1f(this.uPlanet.uTime, t);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, this.texPlanetAtlas);
        gl.uniform1i(this.uPlanet.uAtlas, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bufPIdx);
        gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, idxArr.subarray(0, ptr));
        gl.drawElements(gl.TRIANGLES, ptr, gl.UNSIGNED_SHORT, 0);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      }
    }

    // 5. Crisp audio-reactive Polaris North Star right in the center of the heart
    const ns = this.layout.northStar;
    const northProj = this.projectNorthStar();
    const nDist = northProj ? northProj.w : this.cam.radius;
    const northPulse = (this.northHovered || this.northSelected)
      ? 1.0
      : Math.min(1.0, 0.3 + 0.25 * Math.sin(t * 2.0) + audio.bass * 0.58);
    const worldSize = clamp(nDist * 0.058, 1.35, 8.8) * (0.94 + northPulse * 0.16);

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
