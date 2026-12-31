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

/**
 * Full-sky cosmos with a hidden sculptural 3D Heart nestled deep inside the core.
 *
 * - From the default wide landing view (camera radius ~132–148), photo stars fill
 *   the entire 3D sky naturally edge-to-edge — NO floating cluster ball around the heart.
 * - As you zoom deep into the center (radius 68 -> 24), surrounding stars glide past
 *   in cinematic parallax while the hidden rose-gold 3D Heart blooms into view, complete
 *   with delicate whisper constellation lines along its contour.
 */
export function buildStarLayout(items) {
  const count = Array.isArray(items) ? items.length : items;
  const rand = mulberry32(20240417);

  // Reserve ~36% (~506 stars) for the hidden inner 3D heart, ~64% (~899 stars) spread across the entire sky
  const heartCount = Math.min(540, Math.round(count * 0.36));

  // Shuffle assignment so photos from all years mingle organically everywhere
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

  // Natural astronomical + romantic palette
  const colPearl = [1.0, 0.96, 0.91];
  const colChampagne = [1.0, 0.84, 0.62];
  const colRoseGold = [0.99, 0.69, 0.74];
  const colBlush = [0.97, 0.56, 0.68];

  const colIce = [0.87, 0.93, 1.0];
  const colBlue = [0.68, 0.81, 1.0];
  const colLavender = [0.82, 0.76, 1.0];
  const colWarmWhite = [1.0, 0.93, 0.82];
  const colAmber = [1.0, 0.84, 0.64];

  // Track ordered contour shell stars for delicate whisper constellation lines inside the heart
  const heartContour = [];

  for (let slot = 0; slot < count; slot++) {
    const idx = order[slot];
    const i3 = idx * 3;
    let x, y, z, col, size, isHeart;

    if (slot < heartCount) {
      // Sculptural intimate 3D Heart nestled DEEP at the galaxy core (radius ~0..6.0)
      // At landing distance it looks like a faint distant golden nebula star;
      // zooming deep inside blooms it into a crisp, breathtaking 3D heart of individual stars!
      isHeart = 1.0;
      const onRim = slot < Math.round(heartCount * 0.56);
      const scale = 0.34;

      if (onRim) {
        // Uniform arc-length-ish contour distribution: avoid bunching where dx/dt ≈ 0 (cleft/tip)
        let t = ((slot + 0.5) / Math.round(heartCount * 0.56)) * Math.PI * 2;
        const s = Math.sin(t);
        const hx = 16 * s * s * s;
        const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
        const jitter = 0.96 + rand() * 0.08;
        // Slightly spread cleft/tip vertically/outward to prevent bright knots
        const knot = Math.pow(Math.abs(Math.sin(t)), 0.45);
        x = hx * scale * jitter + gaussian(rand) * (0.14 + (1 - knot) * 0.24);
        y = (hy + 2.2) * scale * jitter + gaussian(rand) * 0.14;
        const rNorm = Math.min(1, Math.hypot(x, y) / 6.0);
        const thick = Math.sqrt(Math.max(0.1, 1.0 - rNorm * rNorm * 0.5));
        const zSign = rand() < 0.5 ? -1 : 1;
        z = Math.max(-2.1, Math.min(2.1, zSign * (0.22 + rand() * 0.45) * (0.65 + thick * 1.15)));
      } else {
        // Rejection-sampled UNIFORM fill inside the exact heart curve — ZERO center vertical seam!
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
      else if (ct < 0.70) col = lerpColor(colChampagne, colRoseGold, rand());
      else col = lerpColor(colRoseGold, colBlush, rand() * 0.8);

      size = (onRim ? 0.96 : 0.76) + Math.pow(rand(), 2.8) * 0.72;
    } else {
      // FULL EXPANSIVE 3D SKY — stars spread completely edge-to-edge in every direction
      isHeart = 0.0;
      const skyPick = rand();

      if (skyPick < 0.44) {
        // Broad sweeping celestial dome filling the entire viewport at every orbit angle
        const r = 42 + Math.pow(rand(), 0.72) * 145;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.92;
        z = r * Math.sin(phi) * Math.sin(theta);
      } else if (skyPick < 0.74) {
        // Airy diagonal Milky Way band streaming across the full width of the sky
        const along = (rand() - 0.5) * 320;
        const across = gaussian(rand) * 44;
        const depth = gaussian(rand) * 58;
        [x, y, z] = rotateXYZ(along, across, depth, 0.22, -0.18, 0.44);
        // Keep mid-core softly clear so diving into the heart feels breathtaking
        const dCore = Math.hypot(x, y, z);
        if (dCore < 26) {
          const push = 28 / Math.max(1, dCore);
          x *= push;
          y *= push;
          z *= push;
        }
      } else {
        // Rich foreground / mid-ground depth stars that rush past as you zoom deep into the heart
        const r = 24 + Math.pow(rand(), 0.85) * 76;
        const theta = rand() * Math.PI * 2;
        const phi = Math.acos(2 * rand() - 1);
        x = r * Math.sin(phi) * Math.cos(theta);
        y = r * Math.cos(phi) * 0.88;
        z = r * Math.sin(phi) * Math.sin(theta);
      }

      const ct = rand();
      if (ct < 0.36) col = lerpColor(colIce, colBlue, rand() * 0.85);
      else if (ct < 0.62) col = lerpColor(colIce, colWarmWhite, rand());
      else if (ct < 0.82) col = lerpColor(colIce, colLavender, rand() * 0.85);
      else col = lerpColor(colWarmWhite, colAmber, rand() * 0.85);

      size = 0.78 + Math.pow(rand(), 2.2) * 1.45;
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

  // Silky smooth whisper heart constellation line along the exact sculptural curve
  const segCount = 96;
  const heartLines = new Float32Array(segCount * 6);
  let segPtr = 0;
  const curveScale = 0.34;
  const curvePt = (t) => {
    const s = Math.sin(t);
    const hx = 16 * s * s * s * curveScale;
    const hy = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t) + 2.2) * curveScale;
    const hz = Math.sin(t * 2) * 0.35;
    return [hx, hy, hz];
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
  void heartContour;

  // Radiant golden North Star perched delicately just above the heart's crown:
  // - In Full Sky view it shines clearly in the upper-middle sky as the brightest guiding star
  // - In Heart view (zoomed deep in) it crowns the cleft of the heart like a diamond solitaire
  const northStar = {
    x: 0.0,
    y: 8.3,
    z: 0.4,
    color: [1.0, 0.9, 0.64],
    size: 4.8,
  };

  // Distant non-interactive background stars (rich full celestial sphere)
  const bgCount = 3000;
  const bgPositions = new Float32Array(bgCount * 3);
  const bgColors = new Float32Array(bgCount * 3);
  const bgSizes = new Float32Array(bgCount);
  const bgPhases = new Float32Array(bgCount);

  for (let i = 0; i < bgCount; i++) {
    const i3 = i * 3;
    const inBand = i < bgCount * 0.42;
    const r = 195 + rand() * 210;
    let bx, by, bz;

    if (inBand) {
      const a = rand() * Math.PI * 2;
      const elev = gaussian(rand) * 0.25;
      bx = Math.cos(a) * Math.cos(elev) * r;
      by = Math.sin(elev) * r;
      bz = Math.sin(a) * Math.cos(elev) * r;
      [bx, by, bz] = rotateXYZ(bx, by, bz, 0.22, -0.18, 0.44);
    } else {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      bx = r * Math.sin(phi) * Math.cos(theta);
      by = r * Math.sin(phi) * Math.sin(theta);
      bz = r * Math.cos(phi);
    }

    bgPositions[i3] = bx;
    bgPositions[i3 + 1] = by;
    bgPositions[i3 + 2] = bz;

    const tint = rand();
    const c =
      tint < 0.55
        ? lerpColor([0.82, 0.89, 1.0], [1.0, 0.98, 0.95], rand())
        : tint < 0.82
          ? lerpColor([0.76, 0.74, 1.0], [0.92, 0.86, 1.0], rand())
          : lerpColor([1.0, 0.88, 0.76], [1.0, 0.78, 0.84], rand());
    bgColors[i3] = c[0];
    bgColors[i3 + 1] = c[1];
    bgColors[i3 + 2] = c[2];

    bgSizes[i] = 0.35 + Math.pow(rand(), 3.0) * 1.25;
    bgPhases[i] = rand() * Math.PI * 2;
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
  };
}
