// Deterministic PRNG (Mulberry32) so every star keeps its exact constellation position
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

// Shared Milky Way galactic plane orientation so shader haze, dark rift,
// star clouds, and open clusters all line up seamlessly!
export const GALAXY_TILT = { rx: 0.34, ry: -0.22, rz: 0.56 };

// Local galactic north normal (0,1,0) rotated by GALAXY_TILT
const _mwNormal = rotateXYZ(0, 1, 0, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);
export const MILKY_WAY_NORMAL = normalize3(_mwNormal[0], _mwNormal[1], _mwNormal[2]);

// Direction pointing toward the luminous Milky Way core bulge
const _mwCore = rotateXYZ(-0.55, 0.04, -0.83, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);
export const MILKY_WAY_CORE_DIR = normalize3(_mwCore[0], _mwCore[1], _mwCore[2]);

/**
 * Full-sky cosmos with a realistic diagonal Milky Way band, open/globular
 * star clusters, drifting cosmic dust motes, and a hidden sculptural 3D Heart
 * nestled deep at the center.
 */
export function buildStarLayout(items) {
  const count = Array.isArray(items) ? items.length : items;
  const rand = mulberry32(20240417);

  // Reserve ~36% (~506 stars) for the hidden inner 3D heart, ~64% (~899 stars) spread across the entire sky
  const heartCount = Math.min(540, Math.round(count * 0.36));

  // Shuffle index assignment so memories from every year mingle organically everywhere
  const order = Array.from({ length: count }, (_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const groups = new Float32Array(count); // 0 = full sky star, 1 = heart star
  const years = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const t = Array.isArray(items) ? items[i]?.t : null;
    years[i] = t ? new Date(t).getFullYear() : 0;
  }

  // Realistic astronomical blackbody palette + romantic heart hues
  const colPearl = [1.0, 0.96, 0.91];
  const colChampagne = [1.0, 0.84, 0.62];
  const colRoseGold = [0.99, 0.69, 0.74];
  const colBlush = [0.97, 0.56, 0.68];

  const colOBlue = [0.68, 0.82, 1.0];
  const colIce = [0.87, 0.93, 1.0];
  const colWhite = [0.98, 0.98, 1.0];
  const colCream = [1.0, 0.94, 0.84];
  const colGold = [1.0, 0.84, 0.62];
  const colAmber = [1.0, 0.74, 0.52];
  const colLavender = [0.82, 0.77, 1.0];

  for (let slot = 0; slot < count; slot++) {
    const idx = order[slot];
    const i3 = idx * 3;
    let x, y, z, col, size, isHeart;

    if (slot < heartCount) {
      // Sculptural intimate 3D Heart nestled DEEP at the galaxy core (radius ~0..6.0)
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
        // Rejection-sampled uniform interior fill — zero center vertical seam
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

      const ct = rand();
      if (ct < 0.28) col = lerpColor(colPearl, colChampagne, rand());
      else if (ct < 0.7) col = lerpColor(colChampagne, colRoseGold, rand());
      else col = lerpColor(colRoseGold, colBlush, rand() * 0.8);

      size = (onRim ? 0.96 : 0.76) + Math.pow(rand(), 2.8) * 0.72;
    } else {
      // FULL EXPANSIVE 3D SKY — edge-to-edge starfield + gentle galactic enrichment
      isHeart = 0.0;
      const skyPick = rand();

      if (skyPick < 0.42) {
        // Broad celestial sphere filling the entire viewport at every angle
        const r = 44 + Math.pow(rand(), 0.72) * 150;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.92;
        z = r * Math.sin(phi) * Math.sin(theta);
      } else if (skyPick < 0.76) {
        // Enriched Milky Way ribbon of interactive photo stars streaming across the sky
        const along = (rand() - 0.5) * 330;
        const across = gaussian(rand) * 42;
        const depth = gaussian(rand) * 60;
        [x, y, z] = rotateXYZ(along, depth, across, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);
        const dCore = Math.hypot(x, y, z);
        if (dCore < 28) {
          const push = 30 / Math.max(1, dCore);
          x *= push;
          y *= push;
          z *= push;
        }
      } else {
        // Mid/foreground depth stars that glide past as you zoom toward the heart
        const r = 24 + Math.pow(rand(), 0.84) * 78;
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

      size = 0.78 + Math.pow(rand(), 2.2) * 1.48;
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
    heartLines[segPtr++] = a[0];
    heartLines[segPtr++] = a[1];
    heartLines[segPtr++] = a[2];
    heartLines[segPtr++] = b[0];
    heartLines[segPtr++] = b[1];
    heartLines[segPtr++] = b[2];
  }
  const heartLineVerts = heartLines.subarray(0, segPtr);

  // Radiant golden Polaris North Star crowning the cleft of the heart
  const northStar = {
    x: 0.0,
    y: 8.3,
    z: 0.4,
    color: [1.0, 0.9, 0.64],
    size: 4.8,
  };

  // =========================================================================
  // REALISTIC MILKY WAY + STAR CLUSTERS (4,500 distant stars!)
  // =========================================================================
  const clusterDefs = [
    // 1. Pleiades-inspired sapphire-white open cluster (upper-left sky)
    { az: -2.05, lat: 0.14, r: 245, spread: 0.055, count: 165, palette: "pleiades", haze: [112, 162, 255] },
    // 2. Luminous golden globular cluster near the Milky Way core bulge
    { az: -2.28, lat: -0.06, r: 265, spread: 0.042, count: 230, palette: "globular", haze: [255, 212, 152] },
    // 3. Rosette / Lagoon dusty rose star-forming nursery in the galactic plane
    { az: -1.62, lat: 0.02, r: 270, spread: 0.068, count: 165, palette: "nebula", haze: [228, 128, 172] },
    // 4. Distant icy star cloud along the upper-right Milky Way arm
    { az: -0.68, lat: 0.08, r: 255, spread: 0.072, count: 145, palette: "ice", haze: [138, 176, 255] },
    // 5. Opposite-hemisphere lavender-pearl cluster so 360° orbiting stays rich
    { az: 1.05, lat: -0.09, r: 260, spread: 0.062, count: 155, palette: "lavender", haze: [176, 148, 255] },
  ];

  // Convert cluster galactic coordinates into 3D world unit directions for haze rendering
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

  const ambientCount = 1750;
  const bandCount = 1890;
  const clusterTotal = clusterDefs.reduce((s, c) => s + c.count, 0);
  const bgCount = ambientCount + bandCount + clusterTotal;

  const bgPositions = new Float32Array(bgCount * 3);
  const bgColors = new Float32Array(bgCount * 3);
  const bgSizes = new Float32Array(bgCount);
  const bgPhases = new Float32Array(bgCount);

  let ptr = 0;
  const writeBg = (bx, by, bz, c, sz, ph) => {
    const i3 = ptr * 3;
    bgPositions[i3] = bx;
    bgPositions[i3 + 1] = by;
    bgPositions[i3 + 2] = bz;
    bgColors[i3] = c[0];
    bgColors[i3 + 1] = c[1];
    bgColors[i3 + 2] = c[2];
    bgSizes[ptr] = sz;
    bgPhases[ptr] = ph;
    ptr++;
  };

  // A) Full-sphere distant ambient stars
  for (let i = 0; i < ambientCount; i++) {
    const r = 215 + rand() * 210;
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
    const sz = 0.28 + Math.pow(rand(), 3.4) * 1.15;
    writeBg(bx, by, bz, c, sz, rand() * Math.PI * 2);
  }

  // B) Dense realistic Milky Way galactic band (with core bulge concentration + subtle dark rift!)
  for (let i = 0; i < bandCount; i++) {
    const r = 225 + rand() * 195;
    // Slight angular clustering around the galactic center (az ≈ -2.18 rad)
    const towardCore = rand() < 0.42;
    const az = towardCore
      ? -2.18 + gaussian(rand) * 0.62
      : rand() * Math.PI * 2;

    let lat = gaussian(rand) * (towardCore ? 0.145 : 0.12);
    // Subtle dark dust rift lane carving off-center inside the core region
    const riftWave = Math.sin(az * 3.0 + 0.8) * 0.025;
    if (Math.abs(lat - riftWave) < 0.022 && Math.cos(az + 2.18) > 0.15 && rand() < 0.62) {
      lat += (lat >= riftWave ? 1 : -1) * (0.035 + rand() * 0.08);
    }

    const gx = Math.cos(az) * Math.cos(lat) * r;
    const gy = Math.sin(lat) * r;
    const gz = Math.sin(az) * Math.cos(lat) * r;
    const [bx, by, bz] = rotateXYZ(gx, gy, gz, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);

    const coreProximity = Math.max(0, Math.cos(az + 2.18));
    const tint = rand();
    let c;
    if (coreProximity > 0.45 && tint < 0.56) {
      c = lerpColor(colCream, colGold, rand() * 0.82);
    } else if (tint < 0.52) {
      c = lerpColor(colOBlue, colIce, rand());
    } else if (tint < 0.8) {
      c = lerpColor(colIce, colLavender, rand() * 0.72);
    } else {
      c = lerpColor(colWhite, colChampagne, rand() * 0.85);
    }
    const sz = 0.24 + Math.pow(rand(), 3.6) * (0.98 + coreProximity * 0.42);
    writeBg(bx, by, bz, c, sz, rand() * Math.PI * 2);
  }

  // C) Open & globular star clusters embedded along the Milky Way
  for (const cd of clusterDefs) {
    for (let i = 0; i < cd.count; i++) {
      // Globulars concentrate sharply at center; open clusters are airier
      const radialTight = cd.palette === "globular" ? Math.pow(rand(), 1.8) : Math.pow(rand(), 0.9);
      const az = cd.az + gaussian(rand) * cd.spread * (0.35 + radialTight);
      const lat = cd.lat + gaussian(rand) * cd.spread * 0.82 * (0.35 + radialTight);
      const r = cd.r + gaussian(rand) * 14;
      const gx = Math.cos(az) * Math.cos(lat) * r;
      const gy = Math.sin(lat) * r;
      const gz = Math.sin(az) * Math.cos(lat) * r;
      const [bx, by, bz] = rotateXYZ(gx, gy, gz, GALAXY_TILT.rx, GALAXY_TILT.ry, GALAXY_TILT.rz);

      let c;
      if (cd.palette === "pleiades") c = lerpColor([0.62, 0.82, 1.0], [0.95, 0.98, 1.0], rand());
      else if (cd.palette === "globular") c = lerpColor([1.0, 0.78, 0.52], [1.0, 0.96, 0.86], rand());
      else if (cd.palette === "nebula") c = lerpColor([1.0, 0.68, 0.8], [0.98, 0.94, 0.98], rand());
      else if (cd.palette === "lavender") c = lerpColor([0.74, 0.68, 1.0], [0.96, 0.94, 1.0], rand());
      else c = lerpColor([0.72, 0.86, 1.0], [1.0, 0.98, 0.94], rand());

      const isBrightMember = i < 8;
      const sz = isBrightMember ? 0.95 + rand() * 0.65 : 0.25 + Math.pow(rand(), 2.8) * 0.78;
      writeBg(bx, by, bz, c, sz, rand() * Math.PI * 2);
    }
  }

  // Foreground drifting dust motes for dreamy parallax when orbiting/zooming
  const dustCount = 96;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustPhases = new Float32Array(dustCount);
  for (let i = 0; i < dustCount; i++) {
    const r = 18 + rand() * 88;
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    dustPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    dustPositions[i * 3 + 1] = r * Math.cos(phi) * 0.78;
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
