/**
 * Procedural Realistic Planet Texture & Sprite Generator
 *
 * Generates 8 distinct seamless equirectangular planetary albedo textures
 * (with true 3D periodic longitude noise — zero seam when spinning!) packed
 * into a single lightweight 1024×256 WebGL atlas, PLUS matching pre-baked
 * shaded 2D sphere sprites (with terminator shadow, Fresnel atmosphere limb,
 * ocean specular glint, and tilted translucent Cassini rings) for the Canvas 2D
 * fallback renderer.
 */

export const PLANET_COUNT = 8;

export const PLANET_ARCHETYPES = [
  { id: 0, name: "Ringed Gold",   ring: 1, ringTilt: 0.42, ringRoll: -0.26, rim: [1.0, 0.88, 0.64],  spin: 0.09,  oceanSpec: 0.0, sizeMul: 1.18 }, // Saturn
  { id: 1, name: "Blue Marble",   ring: 0, ringTilt: 0.0,  ringRoll: 0.0,   rim: [0.42, 0.76, 1.0],  spin: 0.12,  oceanSpec: 0.45, sizeMul: 1.06 }, // Earth
  { id: 2, name: "Banded Giant",  ring: 0, ringTilt: 0.0,  ringRoll: 0.0,   rim: [1.0, 0.82, 0.62],  spin: 0.18,  oceanSpec: 0.0, sizeMul: 1.24 }, // Jupiter
  { id: 3, name: "Red Desert",    ring: 0, ringTilt: 0.0,  ringRoll: 0.0,   rim: [1.0, 0.64, 0.46],  spin: 0.08,  oceanSpec: 0.0, sizeMul: 0.96 }, // Mars
  { id: 4, name: "Azure Giant",   ring: 0, ringTilt: 0.0,  ringRoll: 0.0,   rim: [0.44, 0.72, 1.0],  spin: 0.15,  oceanSpec: 0.05, sizeMul: 1.10 }, // Neptune
  { id: 5, name: "Cracked Ice",   ring: 0, ringTilt: 0.0,  ringRoll: 0.0,   rim: [0.76, 0.9, 1.0],   spin: 0.06,  oceanSpec: 0.18, sizeMul: 0.92 }, // Europa
  { id: 6, name: "Amber Clouds",  ring: 0, ringTilt: 0.0,  ringRoll: 0.0,   rim: [1.0, 0.86, 0.6],   spin: 0.07,  oceanSpec: 0.0, sizeMul: 1.02 }, // Venus
  { id: 7, name: "Ringed Rose",   ring: 1, ringTilt: 0.36, ringRoll: 0.22,  rim: [0.95, 0.68, 0.92], spin: 0.11,  oceanSpec: 0.0, sizeMul: 1.14 }, // Amethyst ringed exoplanet
];

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function smooth(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function hash3(x, y, z) {
  let n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix,     iy,     iz);
  const n100 = hash3(ix + 1, iy,     iz);
  const n010 = hash3(ix,     iy + 1, iz);
  const n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix,     iy,     iz + 1);
  const n101 = hash3(ix + 1, iy,     iz + 1);
  const n011 = hash3(ix,     iy + 1, iz + 1);
  const n111 = hash3(ix + 1, iy + 1, iz + 1);

  return lerp(
    lerp(lerp(n000, n100, ux), lerp(n010, n110, ux), uy),
    lerp(lerp(n001, n101, ux), lerp(n011, n111, ux), uy),
    uz
  );
}

function fbm3(x, y, z, oct = 4) {
  let sum = 0, amp = 0.5, freq = 1.0, norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * noise3(x * freq, y * freq, z * freq);
    norm += amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum / norm;
}

function mix3(a, b, t) {
  const k = clamp01(t);
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

/**
 * Evaluates realistic surface albedo (RGB 0..1) + optional ocean mask at a 3D unit sphere normal (nx, ny, nz).
 */
function samplePlanetAlbedo(typeId, nx, ny, nz) {
  const lat = ny; // -1 south pole .. +1 north pole
  const absLat = Math.abs(lat);
  const lon = Math.atan2(nz, nx);

  if (typeId === 0) {
    // Saturn: serene pale-gold, butterscotch, cream & muted khaki zonal bands
    const turb = fbm3(nx * 2.8, ny * 6.5, nz * 2.8, 3) - 0.5;
    const bandCoord = lat * 9.5 + turb * 1.1;
    const b1 = 0.5 + 0.5 * Math.sin(bandCoord * 2.1);
    const b2 = 0.5 + 0.5 * Math.sin(bandCoord * 4.7 + 1.2);
    let col = mix3([0.66, 0.55, 0.39], [0.92, 0.84, 0.65], b1);
    col = mix3(col, [0.80, 0.68, 0.49], b2 * 0.42);
    // Subtle darker muted polar hexagon cap
    col = mix3(col, [0.46, 0.44, 0.38], smooth(0.72, 0.96, absLat) * 0.65);
    // Fine horizontal dust tint
    const fine = (noise3(nx * 4, ny * 22, nz * 4) - 0.5) * 0.06;
    return [clamp01(col[0] + fine), clamp01(col[1] + fine * 0.85), clamp01(col[2] + fine * 0.7), 0];
  }

  if (typeId === 1) {
    // Earth-like Blue Marble: deep oceans, sculpted continents, desert belts, snow poles, wispy clouds
    const cont = fbm3(nx * 2.35 + 1.7, ny * 2.35 + 0.4, nz * 2.35 - 1.1, 4);
    const detail = fbm3(nx * 6.0 - 2.1, ny * 6.0, nz * 6.0 + 3.2, 3);
    const height = cont * 0.78 + detail * 0.22;
    let col, isOcean = 0;
    if (height < 0.515) {
      isOcean = 1;
      const depth = smooth(0.28, 0.515, height);
      col = mix3([0.04, 0.12, 0.34], [0.10, 0.34, 0.62], depth);
      // Shallow turquoise coastal shelf
      col = mix3(col, [0.18, 0.56, 0.68], smooth(0.47, 0.515, height) * 0.65);
    } else {
      const elev = smooth(0.515, 0.78, height);
      const arid = smooth(0.12, 0.36, absLat) * (1 - smooth(0.42, 0.6, absLat)) * smooth(0.38, 0.7, detail);
      col = mix3([0.14, 0.34, 0.16], [0.34, 0.46, 0.22], elev * 0.65);
      col = mix3(col, [0.68, 0.58, 0.38], arid * 0.78);
      col = mix3(col, [0.48, 0.43, 0.38], smooth(0.68, 0.88, elev));
    }
    // Polar ice caps (trimmed slightly so more lush ocean & continents show)
    const iceMask = smooth(0.81, 0.93, absLat + (detail - 0.5) * 0.12);
    col = mix3(col, [0.92, 0.95, 0.98], iceMask);
    if (iceMask > 0.5) isOcean = 0;

    // Swirling atmospheric cloud wisps
    const cx = nx * 2.9 + Math.sin(lat * 4.5) * 0.35;
    const cz = nz * 2.9 + Math.cos(lat * 3.8) * 0.35;
    const clouds = fbm3(cx + 5.3, ny * 3.9, cz - 2.4, 3);
    const cloudAlpha = smooth(0.54, 0.76, clouds) * 0.78;
    col = mix3(col, [0.97, 0.98, 1.0], cloudAlpha);
    isOcean *= (1 - cloudAlpha);
    return [col[0], col[1], col[2], isOcean];
  }

  if (typeId === 2) {
    // Jupiter: rich turbulent cream, caramel, rust & umber zonal belts + Great Red Spot!
    const warp = fbm3(nx * 3.4 + 2.0, ny * 7.8, nz * 3.4 - 1.5, 4) - 0.5;
    const bCoord = lat * 8.2 + warp * 1.45;
    const z1 = Math.sin(bCoord * 2.4);
    const z2 = Math.cos(bCoord * 5.1 + warp * 3.0);
    let col = mix3([0.52, 0.34, 0.24], [0.90, 0.83, 0.71], 0.5 + 0.5 * z1);
    col = mix3(col, [0.76, 0.48, 0.30], smooth(0.15, 0.85, 0.5 + 0.5 * z2) * 0.55);
    col = mix3(col, [0.40, 0.31, 0.28], smooth(0.70, 0.95, absLat) * 0.55);

    // Great Red Spot oval at southern tropical latitude
    let dLon = lon - 0.45;
    if (dLon > Math.PI) dLon -= Math.PI * 2;
    if (dLon < -Math.PI) dLon += Math.PI * 2;
    const spotDist = Math.hypot(dLon * 2.4, (lat + 0.28) * 6.8);
    if (spotDist < 1.0) {
      const swirl = smooth(1.0, 0.0, spotDist);
      const inner = 0.5 + 0.5 * Math.sin(spotDist * 11.0 + warp * 4.0);
      const spotCol = mix3([0.82, 0.34, 0.22], [0.94, 0.62, 0.42], inner * 0.5);
      col = mix3(col, spotCol, swirl * 0.88);
    }
    return [col[0], col[1], col[2], 0];
  }

  if (typeId === 3) {
    // Mars: dusty rust terracotta plains, darker basalt maria, subtle craters, white ice cap
    const base = fbm3(nx * 2.8 - 0.7, ny * 2.8 + 1.2, nz * 2.8, 4);
    const maria = fbm3(nx * 5.2 + 3.1, ny * 5.2, nz * 5.2 - 2.3, 3);
    let col = mix3([0.46, 0.20, 0.14], [0.82, 0.44, 0.27], smooth(0.28, 0.74, base));
    col = mix3(col, [0.30, 0.16, 0.13], smooth(0.56, 0.8, maria) * 0.55);
    // Subtle crater dimples
    const crat = noise3(nx * 14.0, ny * 14.0, nz * 14.0);
    if (crat > 0.78) col = mix3(col, [0.24, 0.12, 0.10], (crat - 0.78) * 1.6);
    else if (crat < 0.22) col = mix3(col, [0.90, 0.58, 0.40], (0.22 - crat) * 0.9);
    // Tiny frosty polar caps
    const cap = smooth(0.87, 0.95, absLat + (maria - 0.5) * 0.10);
    col = mix3(col, [0.93, 0.91, 0.90], cap * 0.9);
    return [col[0], col[1], col[2], 0];
  }

  if (typeId === 4) {
    // Neptune: rich deep cobalt & cerulean methane bands + crisp white cirrus streaks
    const warp = fbm3(nx * 2.5, ny * 6.0, nz * 2.5, 3) - 0.5;
    const band = 0.5 + 0.5 * Math.sin((lat * 7.0 + warp * 0.9) * 2.2);
    let col = mix3([0.08, 0.18, 0.54], [0.22, 0.48, 0.88], band);
    col = mix3(col, [0.10, 0.26, 0.68], smooth(0.6, 0.95, absLat) * 0.45);
    // Subtle high-altitude icy methane cirrus streaks
    const cirrus = fbm3(nx * 2.0 + warp * 1.4, ny * 16.0, nz * 2.0, 3);
    col = mix3(col, [0.76, 0.90, 1.0], smooth(0.66, 0.84, cirrus) * 0.55);
    // Faint dark vortex spot
    let dLon = lon + 1.1;
    if (dLon > Math.PI) dLon -= Math.PI * 2;
    if (dLon < -Math.PI) dLon += Math.PI * 2;
    const sd = Math.hypot(dLon * 2.8, (lat - 0.22) * 7.5);
    if (sd < 1.0) col = mix3(col, [0.05, 0.10, 0.34], smooth(1.0, 0.0, sd) * 0.55);
    return [col[0], col[1], col[2], 0];
  }

  if (typeId === 5) {
    // Europa: pale silver-ivory icy crust etched with delicate brownish-slate tectonic fractures
    const base = fbm3(nx * 3.0, ny * 3.0, nz * 3.0, 4);
    let col = mix3([0.72, 0.75, 0.82], [0.95, 0.94, 0.92], smooth(0.25, 0.8, base));
    // Ridged crack networks (lineae)
    const r1 = 1.0 - Math.abs(fbm3(nx * 5.4 + 2.0, ny * 5.4, nz * 5.4, 3) * 2 - 1);
    const r2 = 1.0 - Math.abs(fbm3(nx * 7.2 - 3.1, ny * 7.2 + 1.0, nz * 7.2, 3) * 2 - 1);
    const cracks = Math.max(smooth(0.84, 0.985, r1), smooth(0.86, 0.99, r2) * 0.75);
    col = mix3(col, [0.46, 0.34, 0.30], cracks * 0.68);
    // Slight warm rusty patch
    col = mix3(col, [0.68, 0.52, 0.44], smooth(0.55, 0.82, fbm3(nx * 2.2, ny * 2.2, nz * 2.2, 2)) * 0.25);
    return [col[0], col[1], col[2], 0.18];
  }

  if (typeId === 6) {
    // Venus: silky swirling champagne, apricot & warm golden sulfuric clouds
    const warp = fbm3(nx * 2.4 + 1.3, ny * 4.2, nz * 2.4 - 0.8, 3) - 0.5;
    const chevron = Math.sin((lat * 5.2 + Math.cos(lon) * 0.45 * (1 - absLat) + warp * 1.4) * 2.6);
    const haze = fbm3(nx * 4.2 + warp * 1.2, ny * 5.8, nz * 4.2, 3);
    let col = mix3([0.74, 0.56, 0.33], [0.97, 0.88, 0.66], 0.5 + 0.5 * chevron);
    col = mix3(col, [0.92, 0.74, 0.46], haze * 0.45);
    return [col[0], col[1], col[2], 0];
  }

  // typeId === 7: Amethyst / Rose-Gold Twilight Ringed Exoplanet
  const warp = fbm3(nx * 2.8 - 1.4, ny * 6.4, nz * 2.8 + 0.9, 3) - 0.5;
  const band = 0.5 + 0.5 * Math.sin((lat * 7.8 + warp * 1.2) * 2.1);
  const fine = 0.5 + 0.5 * Math.cos((lat * 14.0 + warp * 2.0));
  let col = mix3([0.36, 0.24, 0.48], [0.84, 0.62, 0.76], band);
  col = mix3(col, [0.96, 0.80, 0.72], fine * 0.35 * (1 - absLat * 0.5));
  col = mix3(col, [0.24, 0.16, 0.36], smooth(0.72, 0.96, absLat) * 0.55);
  return [col[0], col[1], col[2], 0];
}

/**
 * Generates raw 1024×256 RGBA pixel data (Uint8Array) containing all 8 seamless
 * 256×128 equirectangular planet albedo maps (+ ocean specular mask in alpha).
 * Uploading raw bytes directly to WebGL avoids Canvas 2D alpha premultiplication
 * darkening planets whose specular mask (alpha) is 0!
 */
export function buildPlanetAtlasData() {
  const tileW = 256;
  const tileH = 128;
  const cols = 4;
  const rows = 2;
  const width = tileW * cols;
  const height = tileH * rows;
  const data = new Uint8Array(width * height * 4);

  for (let id = 0; id < PLANET_COUNT; id++) {
    const colIdx = id % cols;
    const rowIdx = Math.floor(id / cols);
    const ox = colIdx * tileW;
    const oy = rowIdx * tileH;

    for (let y = 0; y < tileH; y++) {
      const v = (y + 0.5) / tileH;
      const phi = (v - 0.5) * Math.PI; // -pi/2 .. +pi/2
      const cosPhi = Math.cos(phi);
      const ny = -Math.sin(phi); // top = north pole (+1)

      for (let x = 0; x < tileW; x++) {
        const u = (x + 0.5) / tileW;
        const lon = u * Math.PI * 2;
        const nx = Math.cos(lon) * cosPhi;
        const nz = Math.sin(lon) * cosPhi;

        const [r, g, b, specMask] = samplePlanetAlbedo(id, nx, ny, nz);
        const p = ((oy + y) * width + (ox + x)) * 4;
        data[p]     = Math.round(clamp01(r) * 255);
        data[p + 1] = Math.round(clamp01(g) * 255);
        data[p + 2] = Math.round(clamp01(b) * 255);
        data[p + 3] = Math.round(clamp01(specMask) * 255);
      }
    }
  }

  return { width, height, data };
}

/**
 * Convenience canvas wrapper for preview/debugging.
 */
export function buildPlanetAtlasCanvas() {
  const { width, height, data } = buildPlanetAtlasData();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const imgData = ctx.createImageData(width, height);
  imgData.data.set(data);
  ctx.putImageData(imgData, 0, 0);
  return canvas;
}

/**
 * Evaluates realistic translucent layered ring color & alpha at normalized ring radius rr (1.0 .. 2.0).
 */
function sampleRing(typeId, rr) {
  if (rr < 1.24 || rr > 2.08) return null;
  // Classic Cassini division gap
  if (rr > 1.66 && rr < 1.74) return [0.0, 0.0, 0.0, 0.04];

  const bandA = 0.5 + 0.5 * Math.sin(rr * 38.0);
  const bandB = 0.5 + 0.5 * Math.cos(rr * 19.0 + 0.8);
  const edgeFade = smooth(1.24, 1.32, rr) * smooth(2.08, 1.94, rr);
  let alpha = (0.38 + 0.36 * bandA + 0.16 * bandB) * edgeFade;

  if (typeId === 7) {
    // Dusty rose-lavender rings
    const c = mix3([0.66, 0.50, 0.72], [0.96, 0.84, 0.80], bandA * 0.65 + bandB * 0.35);
    return [c[0], c[1], c[2], alpha * 0.82];
  }
  // Saturn pale golden-ivory ice rings
  const c = mix3([0.70, 0.60, 0.46], [0.96, 0.90, 0.76], bandA * 0.6 + bandB * 0.4);
  return [c[0], c[1], c[2], alpha * 0.88];
}

/**
 * Pre-bakes 8 crisp shaded 2D planet sphere sprites (with realistic 3D terminator,
 * atmospheric Fresnel limb glow, ocean glint, and tilted Cassini rings with sphere shadow!)
 * for ultra-fast Canvas 2D fallback rendering.
 */
export function buildPlanetSprites() {
  const sprites = [];
  // Warm directional sunlight coming from upper-left-front
  const lx = -0.62, ly = 0.46, lz = 0.63;
  const lLen = Math.hypot(lx, ly, lz);
  const LX = lx / lLen, LY = ly / lLen, LZ = lz / lLen;

  for (let id = 0; id < PLANET_COUNT; id++) {
    const arch = PLANET_ARCHETYPES[id];
    const size = arch.ring ? 184 : 112;
    const sphereFrac = arch.ring ? 0.43 : 0.78; // sphere diameter fraction inside sprite
    const half = size * 0.5;
    const R = half * sphereFrac;

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    const cosTilt = Math.cos(arch.ringTilt), sinTilt = Math.sin(arch.ringTilt);
    const cosRoll = Math.cos(arch.ringRoll), sinRoll = Math.sin(arch.ringRoll);
    // Tilt squash for ring plane projection
    const invSinT = 1.0 / Math.max(0.18, sinTilt);

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const px = (x + 0.5 - half) / R;
        const py = -(y + 0.5 - half) / R; // +Y up
        const d2 = px * px + py * py;

        let outR = 0, outG = 0, outB = 0, outA = 0;

        // Helper: blend a front-to-back / back-to-front ring pixel with sphere shadow
        const evalRing = () => {
          if (!arch.ring) return null;
          // Roll screen coordinates by -ringRoll
          const rx = px * cosRoll + py * sinRoll;
          const ry = -px * sinRoll + py * cosRoll;
          const rzPlane = ry * invSinT;
          const rr = Math.hypot(rx, rzPlane);
          const rc = sampleRing(id, rr);
          if (!rc || rc[3] < 0.01) return null;
          // Back half of ring (rzPlane < 0) sits behind sphere; front half (rzPlane > 0) sits in front
          const isFront = rzPlane >= 0;
          // Soft planet shadow falling onto the night-side back ring
          let sh = 1.0;
          if (!isFront && rx > 0.15 && Math.abs(rx * 0.65 + rzPlane * 0.45) < 1.35) {
            const pDot = Math.max(0, (rx - 0.15) * 0.8 + (-rzPlane) * 0.3);
            sh = Math.max(0.24, 1.0 - smooth(0.0, 0.35, rx - 0.25) * smooth(1.6, 0.4, Math.abs(rzPlane)) * 0.72);
            void pDot;
          }
          return { r: rc[0] * sh, g: rc[1] * sh, b: rc[2] * sh, a: rc[3], isFront };
        };

        const ringPx = evalRing();

        // Back ring behind sphere
        if (ringPx && !ringPx.isFront) {
          outR = ringPx.r; outG = ringPx.g; outB = ringPx.b; outA = ringPx.a;
        }

        // Soft outer atmospheric halo outside sphere rim
        const d = Math.sqrt(d2);
        if (d >= 0.96 && d < 1.34) {
          const halo = Math.exp(-((d - 0.98) * 7.2)) * 0.34;
          outR = outR * (1 - halo) + arch.rim[0] * halo;
          outG = outG * (1 - halo) + arch.rim[1] * halo;
          outB = outB * (1 - halo) + arch.rim[2] * halo;
          outA = Math.min(1, outA + halo * 0.9);
        }

        // Shaded 3D Sphere Surface
        if (d <= 1.0) {
          const nz = Math.sqrt(Math.max(0, 1.0 - d2));
          const [ar, ag, ab, specMask] = samplePlanetAlbedo(id, px, py, nz);
          const ndl = px * LX + py * LY + nz * LZ;
          const diff = smooth(-0.22, 0.92, ndl);
          // Soft ambient nightside blue-indigo bounce so planets feel alive in space
          const ambient = 0.08;
          const lit = ambient + diff * 1.04;

          // Fresnel atmospheric limb scattering (stronger on lit edge)
          const fresnel = Math.pow(1.0 - nz, 3.0) * (0.28 + 0.62 * smooth(-0.35, 0.85, ndl));
          // Subtle crisp specular glint on Terran oceans
          const hx = LX, hy = LY, hz = LZ + 1.0;
          const hLen = Math.hypot(hx, hy, hz) || 1;
          const spec = specMask > 0.01
            ? Math.pow(Math.max(0, (px * hx + py * hy + nz * hz) / hLen), 24.0) * specMask * 0.58 * diff
            : 0;

          const sr = clamp01(ar * lit + arch.rim[0] * fresnel * 0.72 + spec);
          const sg = clamp01(ag * lit + arch.rim[1] * fresnel * 0.72 + spec * 0.96);
          const sb = clamp01(ab * lit + arch.rim[2] * fresnel * 0.72 + spec * 0.92);
          const edgeAA = smooth(1.0, 0.955, d);

          outR = outR * (1 - edgeAA) + sr * edgeAA;
          outG = outG * (1 - edgeAA) + sg * edgeAA;
          outB = outB * (1 - edgeAA) + sb * edgeAA;
          outA = outA * (1 - edgeAA) + edgeAA;
        }

        // Front ring passing cleanly across the sphere's equator
        if (ringPx && ringPx.isFront) {
          const a = ringPx.a;
          outR = outR * (1 - a) + ringPx.r * a;
          outG = outG * (1 - a) + ringPx.g * a;
          outB = outB * (1 - a) + ringPx.b * a;
          outA = Math.min(1, outA + a * (1 - outA));
        }

        if (outA > 0.004) {
          const p = (y * size + x) * 4;
          data[p]     = Math.round(clamp01(outR) * 255);
          data[p + 1] = Math.round(clamp01(outG) * 255);
          data[p + 2] = Math.round(clamp01(outB) * 255);
          data[p + 3] = Math.round(clamp01(outA) * 255);
        }
      }
    }

    ctx.putImageData(imgData, 0, 0);
    sprites.push({ canvas, size, sphereFrac, hasRing: !!arch.ring });
    void cosTilt;
  }

  return sprites;
}
