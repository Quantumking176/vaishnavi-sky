import { PLANET_ARCHETYPES, PLANET_COUNT } from "./planet-textures.js?v=20261231v7";

// Deterministic PRNG (Mulberry32) so every star & planet keeps its exact position
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand) {
  const u1 = Math.max(1e-6, rand());
  const u2 = rand();
  return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
}

function rotateXYZ(x, y, z, rx, ry, rz) {
  let cx = Math.cos(rx), sx = Math.sin(rx);
  let y1 = y * cx - z * sx;
  let z1 = y * sx + z * cx;
  let cy = Math.cos(ry), sy = Math.sin(ry);
  let x2 = x * cy + z1 * sy;
  let z2 = -x * sy + z1 * cy;
  let cz = Math.cos(rz), sz = Math.sin(rz);
  let x3 = x2 * cz - y1 * sz;
  let y3 = x2 * sz + y1 * cz;
  return [x3, y3, z2];
}

function lerpColor(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function normalize3(x, y, z) {
  const len = Math.hypot(x, y, z) || 1;
  return [x / len, y / len, z / len];
}

// Shared Milky Way orientation so shader dust rifts, clouds, star river,
// and open/globular clusters all align seamlessly in 3D space!
export const GALAXY_TILT = { rx: 0.34, ry: -0.22, rz: 0.56 };

const _mwNormal = rotateXYZ(0, 1, 0, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);
export const MILKY_WAY_NORMAL = normalize3(_mwNormal[0], _mwNormal[1], _mwNormal[2]);

const _mwCore = rotateXYZ(-0.55, 0.04, -0.83, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);
export const MILKY_WAY_CORE_DIR = normalize3(_mwCore[0], _mwCore[1], _mwCore[2]);

/**
 * Full-sky cosmos with deep multi-layered Milky Way band, Barnard dark dust
 * rifts, 7 open/globular star clusters, 36 realistic textured Favorite PLANETS
 * scattered gracefully across the sky & heart, foreground parallax dust motes,
 * and a hidden sculptural 3D Heart core with the radiant Polaris North Star
 * right in its exact center.
 */
export function buildStarLayout(items) {
  const count = Array.isArray(items) ? items.length : items;
  const rand = mulberry32(20240417);

  const heartCount = Math.min(540, Math.round(count * 0.36));

  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const groups = new Float32Array(count); // 0 = sky, 1 = heart
  const years = new Float32Array(count);
  const favs = new Float32Array(count);   // 1 = favorite planet world

  for (let i = 0; i < count; i++) {
    const it = Array.isArray(items) ? items[i] : null;
    years[i] = it?.t ? new Date(it.t).getFullYear() : 0;
    favs[i] = it?.f ? 1.0 : 0.0;
  }

  // First count how many favorite planets land in the open sky vs inside the heart
  const skyFavIndices = [];
  const heartFavIndices = [];
  for (let slot = 0; slot < count; slot++) {
    const idx = order[slot];
    if (favs[idx] > 0.5) {
      if (slot < heartCount) heartFavIndices.push(idx);
      else skyFavIndices.push(idx);
    }
  }

  // Pre-assign evenly spaced Fibonacci-sphere + gentle jitter positions for all sky planets
  // so no two planets ever crowd or block each other from the landing view or while orbiting!
  const skyPlanetPos = new Map();
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const totalSkyP = skyFavIndices.length;
  for (let p = 0; p < totalSkyP; p++) {
    const idx = skyFavIndices[p];
    const yNorm = 1 - ((p + 0.5) / Math.max(1, totalSkyP)) * 2; // +1 .. -1
    const radAtY = Math.sqrt(Math.max(0.08, 1 - yNorm * yNorm));
    const theta = goldenAngle * p + 0.65 + (rand() - 0.5) * 0.24;
    // Keep planets nicely distributed in mid-sky (r = 56..98) so they feel realistic & crisp
    const r = 56 + (p % 3) * 14 + rand() * 14;
    let x = Math.cos(theta) * radAtY * r;
    let y = yNorm * r * 0.62 + (rand() - 0.5) * 5;
    let z = Math.sin(theta) * radAtY * r * 0.88;
    // Gently nudge away from dead-center axis so no planet blocks the Heart & central North Star
    if (Math.hypot(x, y) < 26) {
      const ang = Math.atan2(y || 1, x || 1);
      x = Math.cos(ang) * 30;
      y = Math.sin(ang) * 30;
    }
    skyPlanetPos.set(idx, [x, y, z]);
  }

  // Place the 10 heart favorite mini-planets on evenly spaced, non-overlapping anchors
  // gracefully orbiting inside the heart silhouette around the central North Star (0, 0.72)!
  const heartPlanetAnchors = [
    [-2.85,  2.85,  0.45],
    [ 2.75,  2.95, -0.35],
    [-4.15,  1.05, -0.55],
    [ 4.10,  1.15,  0.52],
    [-3.15, -1.35,  0.38],
    [ 3.10, -1.30, -0.42],
    [-1.45, -2.75, -0.28],
    [ 1.55, -2.70,  0.34],
    [ 0.00,  3.15, -0.62],
    [ 0.05, -4.05,  0.22],
    [-1.95,  1.65,  0.85],
    [ 2.00,  1.60, -0.82],
  ];
  const heartPlanetPos = new Map();
  for (let p = 0; p < heartFavIndices.length; p++) {
    const idx = heartFavIndices[p];
    const base = heartPlanetAnchors[p % heartPlanetAnchors.length];
    heartPlanetPos.set(idx, [
      base[0] + (rand() - 0.5) * 0.28,
      base[1] + (rand() - 0.5) * 0.24,
      base[2] + (rand() - 0.5) * 0.25,
    ]);
  }

  // Astronomical blackbody star palette + rose heart
  const colPearl = [1.0, 0.96, 0.91];
  const colChampagne = [1.0, 0.84, 0.62];
  const colRoseGold = [0.99, 0.69, 0.74];
  const colBlush = [0.97, 0.56, 0.68];

  const colOBlue = [0.66, 0.82, 1.0];
  const colIce = [0.87, 0.93, 1.0];
  const colWhite = [0.98, 0.98, 1.0];
  const colCream = [1.0, 0.94, 0.84];
  const colGold = [1.0, 0.84, 0.62];
  const colAmber = [1.0, 0.72, 0.48];
  const colLavender = [0.82, 0.77, 1.0];

  const planets = [];
  let planetCounter = 0;

  for (let slot = 0; slot < count; slot++) {
    const idx = order[slot];
    const i3 = idx * 3;
    const isFav = favs[idx] > 0.5;
    let x, y, z, col, size, isHeart;

    if (slot < heartCount) {
      // Sculptural intimate 3D Heart nestled deep at the galaxy core
      isHeart = 1.0;
      const rimTotal = Math.round(heartCount * 0.56);
      const onRim = slot < rimTotal;
      const scale = 0.34;

      if (onRim) {
        const t = ((slot + 0.5) / rimTotal) * Math.PI * 2;
        const s = Math.sin(t);
        const hx = 16 * s * s * s;
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const jitter = 0.96 + rand() * 0.08;
        const knot = Math.pow(Math.abs(Math.sin(t)), 0.45);
        x = hx * scale * jitter + gaussian(rand) * (0.14 + (1 - knot) * 0.24);
        y = (hy + 2.2) * scale * jitter + gaussian(rand) * 0.14;
        const rNorm = Math.min(1, Math.hypot(x, y) / 6.0);
        const thick = Math.sqrt(Math.max(0.1, 1.0 - rNorm * rNorm * 0.5));
        const zSign = rand() < 0.5 ? -1 : 1;
        z = Math.max(-2.1, Math.min(2.1, zSign * (0.22 + rand() * 0.45) * (0.65 + thick * 1.15)));
      } else {
        let px = 0, py = 0;
        for (let tries = 0; tries < 40; tries++) {
          const rx = (rand() * 2 - 1) * 1.24;
          const ry = (rand() * 2 - 1) * 1.22 + 0.08;
          const a = rx * rx + ry * ry - 1.0;
          if (a * a * a - rx * rx * ry * ry * ry <= 0.0) {
            px = rx;
            py = ry;
            break;
          }
        }
        x = px * 5.2 + gaussian(rand) * 0.08;
        y = (py - 0.06) * 4.85 + gaussian(rand) * 0.08;
        const rNorm = Math.min(1, Math.hypot(x, y) / 5.5);
        const thick = Math.sqrt(Math.max(0.1, 1.0 - rNorm * rNorm * 0.7));
        z = Math.max(-2.0, Math.min(2.0, gaussian(rand) * 0.65 * thick));
      }

      // Use evenly spaced non-overlapping anchors inside the heart for favorite mini-planets
      if (isFav && heartPlanetPos.has(idx)) {
        [x, y, z] = heartPlanetPos.get(idx);
      }

      const ct = rand();
      if (ct < 0.28) col = lerpColor(colPearl, colChampagne, rand());
      else if (ct < 0.7) col = lerpColor(colChampagne, colRoseGold, rand());
      else col = lerpColor(colRoseGold, colBlush, rand() * 0.8);
      size = (onRim ? 0.94 : 0.74) + Math.pow(rand(), 2.8) * 0.68;
    } else {
      isHeart = 0.0;
      const skyPick = rand();

      if (isFav && skyPlanetPos.has(idx)) {
        [x, y, z] = skyPlanetPos.get(idx);
      } else if (skyPick < 0.4) {
        const r = 44 + Math.pow(rand(), 0.72) * 155;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.92;
        z = r * Math.sin(phi) * Math.sin(theta);
      } else if (skyPick < 0.78) {
        const along = (rand() - 0.5) * 340;
        const across = gaussian(rand) * 40;
        const depth = gaussian(rand) * 58;
        [x, y, z] = rotateXYZ(along, depth, across, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);
        const dCore = Math.hypot(x, y, z);
        if (dCore < 28) {
          const push = 30 / Math.max(1, dCore);
          x *= push; y *= push; z *= push;
        }
      } else {
        const r = 24 + Math.pow(rand(), 0.84) * 80;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.88;
        z = r * Math.sin(phi) * Math.sin(theta);
      }

      const ct = rand();
      if (ct < 0.28) col = lerpColor(colOBlue, colIce, rand());
      else if (ct < 0.52) col = lerpColor(colIce, colWhite, rand());
      else if (ct < 0.72) col = lerpColor(colWhite, colCream, rand());
      else if (ct < 0.86) col = lerpColor(colIce, colLavender, rand() * 0.8);
      else col = lerpColor(colGold, colAmber, rand() * 0.72);
      size = 0.74 + Math.pow(rand(), 2.3) * 1.25;
    }

    positions[i3] = x;
    positions[i3 + 1] = y;
    positions[i3 + 2] = z;
    colors[i3] = col[0];
    colors[i3 + 1] = col[1];
    colors[i3 + 2] = col[2];
    sizes[idx] = size;
    phases[idx] = rand() * Math.PI * 2;
    groups[idx] = isHeart;

    if (isFav) {
      // Cycle cleanly through all 8 realistic planet archetypes (Saturn, Earth, Jupiter, Mars, Neptune, Europa, Venus, Rose Ringed!)
      const typeId = planetCounter % PLANET_COUNT;
      const arch = PLANET_ARCHETYPES[typeId];
      planetCounter++;
      // World-space sphere radius: delicate miniature jewel worlds inside the heart,
      // graceful small planets scattered naturally across the open sky
      const baseR = isHeart > 0.5
        ? 0.24 + rand() * 0.08
        : 0.94 + rand() * 0.42;
      planets.push({
        starIndex: idx,
        x, y, z,
        typeId,
        worldRadius: baseR * arch.sizeMul,
        inHeart: isHeart > 0.5,
        phase: rand() * Math.PI * 2,
        spin: arch.spin * (0.85 + rand() * 0.35),
        hasRing: !!arch.ring,
        ringTilt: arch.ringTilt,
        ringRoll: arch.ringRoll + (rand() - 0.5) * 0.24,
        rim: arch.rim,
        oceanSpec: arch.oceanSpec,
        year: years[idx],
      });
    }
  }

  // Smooth whisper constellation line along the exact sculptural heart curve
  const segCount = 96;
  const heartLines = new Float32Array(segCount * 6);
  let segPtr = 0;
  const curveScale = 0.34;
  const curvePt = (t) => {
    const s = Math.sin(t);
    return [
      16 * s * s * s * curveScale,
      (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.2) * curveScale,
      Math.sin(t * 2) * 0.35,
    ];
  };
  for (let i = 0; i < segCount; i++) {
    const a = curvePt((i / segCount) * Math.PI * 2);
    const b = curvePt(((i + 1) / segCount) * Math.PI * 2);
    heartLines[segPtr++] = a[0]; heartLines[segPtr++] = a[1]; heartLines[segPtr++] = a[2];
    heartLines[segPtr++] = b[0]; heartLines[segPtr++] = b[1]; heartLines[segPtr++] = b[2];
  }
  const heartLineVerts = heartLines.subarray(0, segPtr);

  // Radiant golden Polaris North Star positioned directly in the CENTER of the heart!
  const northStar = {
    x: 0.0,
    y: 0.72,
    z: 0.0,
    color: [1.0, 0.9, 0.64],
    size: 4.8,
  };

  // =========================================================================
  // DEEP REALISTIC MILKY WAY + 7 OPEN/GLOBULAR CLUSTERS (6,000 distant stars!)
  // =========================================================================
  const clusterDefs = [
    { az: -2.02, lat: 0.14, r: 235, spread: 0.052, count: 210, palette: "pleiades", haze: [104, 168, 255] },
    { az: -2.26, lat: -0.05, r: 255, spread: 0.04, count: 290, palette: "globular", haze: [255, 206, 138] },
    { az: -1.66, lat: 0.02, r: 268, spread: 0.068, count: 215, palette: "nebula", haze: [232, 118, 166] },
    { az: -2.56, lat: 0.06, r: 262, spread: 0.06, count: 165, palette: "teal", haze: [96, 198, 224] },
    { az: -0.72, lat: 0.09, r: 252, spread: 0.074, count: 185, palette: "ice", haze: [136, 178, 255] },
    { az: 1.05, lat: -0.08, r: 260, spread: 0.065, count: 185, palette: "lavender", haze: [176, 146, 255] },
    { az: 2.38, lat: 0.05, r: 270, spread: 0.052, count: 170, palette: "globular", haze: [248, 198, 146] },
  ];

  const clusterHalos = clusterDefs.map((cd) => {
    const cx = Math.cos(cd.az) * Math.cos(cd.lat);
    const cy = Math.sin(cd.lat);
    const cz = Math.sin(cd.az) * Math.cos(cd.lat);
    const rot = rotateXYZ(cx, cy, cz, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);
    return {
      dir: normalize3(rot[0], rot[1], rot[2]),
      radius: cd.r,
      spread: cd.spread,
      rgb: cd.haze,
    };
  });

  const ambientCount = 1980;
  const bandCount = 2600;
  const clusterTotal = clusterDefs.reduce((s, c) => s + c.count, 0);
  const bgCount = ambientCount + bandCount + clusterTotal;

  const bgPositions = new Float32Array(bgCount * 3);
  const bgColors = new Float32Array(bgCount * 3);
  const bgSizes = new Float32Array(bgCount);
  const bgPhases = new Float32Array(bgCount);

  let ptr = 0;
  const writeBg = (bx, by, bz, c, sz, ph) => {
    const i3 = ptr * 3;
    bgPositions[i3] = bx; bgPositions[i3 + 1] = by; bgPositions[i3 + 2] = bz;
    bgColors[i3] = c[0]; bgColors[i3 + 1] = c[1]; bgColors[i3 + 2] = c[2];
    bgSizes[ptr] = sz;
    bgPhases[ptr] = ph;
    ptr++;
  };

  for (let i = 0; i < ambientCount; i++) {
    const r = 205 + rand() * 240;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const bx = r * Math.sin(phi) * Math.cos(theta);
    const by = r * Math.cos(phi);
    const bz = r * Math.sin(phi) * Math.sin(theta);
    const tint = rand();
    const c = tint < 0.42
      ? lerpColor(colOBlue, colWhite, rand())
      : tint < 0.78
        ? lerpColor(colWhite, colCream, rand())
        : lerpColor(colCream, colAmber, rand() * 0.7);
    writeBg(bx, by, bz, c, 0.25 + Math.pow(rand(), 3.6) * 1.15, rand() * Math.PI * 2);
  }

  for (let i = 0; i < bandCount; i++) {
    const layer = rand();
    const r = layer < 0.22 ? 175 + rand() * 40 : layer < 0.72 ? 225 + rand() * 65 : 300 + rand() * 110;
    const towardCore = rand() < 0.46;
    const az = towardCore ? -2.18 + gaussian(rand) * 0.56 : rand() * Math.PI * 2;
    let lat = gaussian(rand) * (towardCore ? 0.14 : 0.115);

    const riftWave = Math.sin(az * 3.1 + 0.8) * 0.028 + Math.sin(az * 6.5) * 0.012;
    if (Math.abs(lat - riftWave) < 0.026 && Math.cos(az + 2.18) > 0.1 && rand() < 0.72) {
      lat += (lat >= riftWave ? 1 : -1) * (0.042 + rand() * 0.09);
    }

    const gx = Math.cos(az) * Math.cos(lat) * r;
    const gy = Math.sin(lat) * r;
    const gz = Math.sin(az) * Math.cos(lat) * r;
    const [bx, by, bz] = rotateXYZ(gx, gy, gz, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);

    const coreProx = Math.max(0, Math.cos(az + 2.18));
    const tint = rand();
    let c;
    if (coreProx > 0.42 && tint < 0.6) c = lerpColor(colCream, colAmber, rand() * 0.75);
    else if (tint < 0.5) c = lerpColor(colOBlue, colIce, rand());
    else if (tint < 0.78) c = lerpColor(colIce, colLavender, rand() * 0.72);
    else c = lerpColor(colWhite, colChampagne, rand() * 0.85);
    writeBg(bx, by, bz, c, 0.22 + Math.pow(rand(), 3.8) * (0.98 + coreProx * 0.46), rand() * Math.PI * 2);
  }

  for (const cd of clusterDefs) {
    for (let i = 0; i < cd.count; i++) {
      const tight = cd.palette === "globular" ? Math.pow(rand(), 2.0) : Math.pow(rand(), 0.92);
      const az = cd.az + gaussian(rand) * cd.spread * (0.3 + tight);
      const lat = cd.lat + gaussian(rand) * cd.spread * 0.84 * (0.3 + tight);
      const r = cd.r + gaussian(rand) * 16;
      const gx = Math.cos(az) * Math.cos(lat) * r;
      const gy = Math.sin(lat) * r;
      const gz = Math.sin(az) * Math.cos(lat) * r;
      const [bx, by, bz] = rotateXYZ(gx, gy, gz, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);

      let c;
      if (cd.palette === "pleiades") c = lerpColor([0.6, 0.82, 1.0], [0.95, 0.98, 1.0], rand());
      else if (cd.palette === "globular") c = lerpColor([1.0, 0.78, 0.48], [1.0, 0.96, 0.86], rand());
      else if (cd.palette === "nebula") c = lerpColor([1.0, 0.64, 0.78], [0.98, 0.94, 0.98], rand());
      else if (cd.palette === "teal") c = lerpColor([0.58, 0.9, 1.0], [0.92, 0.98, 1.0], rand());
      else if (cd.palette === "lavender") c = lerpColor([0.74, 0.68, 1.0], [0.96, 0.94, 1.0], rand());
      else c = lerpColor([0.72, 0.86, 1.0], [1.0, 0.98, 0.94], rand());

      const sz = i < 10 ? 0.95 + rand() * 0.72 : 0.22 + Math.pow(rand(), 3.0) * 0.78;
      writeBg(bx, by, bz, c, sz, rand() * Math.PI * 2);
    }
  }

  const dustCount = 132;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustPhases = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const r = 16 + rand() * 98;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    dustPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    dustPositions[i * 3 + 1] = r * Math.cos(phi) * 0.8;
    dustPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    dustPhases[i] = rand() * Math.PI * 2;
  }

  return {
    positions,
    colors,
    sizes,
    phases,
    groups,
    years,
    favs,
    planets,
    heartLineVerts,
    heartLineCount: Math.floor(segPtr / 3),
    northStar,
    bgPositions,
    bgColors,
    bgSizes,
    bgPhases,
    bgCount,
    clusterHalos,
    dustPositions,
    dustPhases,
    dustCount,
  };
}
