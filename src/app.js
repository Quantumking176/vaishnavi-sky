import { SITE_CONFIG } from "./config.js?v=20261231v13";
import { SkyEngine } from "./sky-engine.js?v=20261231v13";
import { AmbientAudio } from "./audio.js?v=20261231v13";
import { IntroSceneFX } from "./intro-scene.js?v=20261231v13";
import { SkyOverlayFX } from "./mouse-trail.js?v=20261231v13";

// Zero-latency WebP Sprite Atlas loader:
// Downloads all compact thumbnail contact sheets quietly in the background
// so hovering ANY of the 1,405 stars pops up its photo in 0 ms!
class ThumbAtlas {
  constructor(metaUrl, baseUrl) {
    this.metaUrl = metaUrl;
    this.baseUrl = baseUrl;
    this.meta = null;
    this.sheets = [];
    this.ready = [];
    this.missing = new Set();
  }
  async load() {
    try {
      const res = await fetch(this.metaUrl);
      if (!res.ok) return;
      const meta = await res.json();
      if (!meta || !meta.sheets) return;
      this.meta = meta;
      this.missing = new Set(meta.missing || []);
      const v = meta.version || "1";
      this.sheets = new Array(meta.sheets).fill(null);
      this.ready = new Array(meta.sheets).fill(false);

      // Load sheets smoothly (3 at a time so intro stays crisp and responsive)
      const queue = Array.from({ length: meta.sheets }, (_, i) => i);
      const loadOne = (si) => new Promise((resolve) => {
        const img = new Image();
        img.decoding = "async";
        img.onload = () => { this.sheets[si] = img; this.ready[si] = true; resolve(); };
        img.onerror = () => resolve();
        img.src = `${this.baseUrl}sheet_${si}.webp?v=${v}`;
      });
      const workers = [0, 1, 2].map(async () => {
        while (queue.length) {
          const si = queue.shift();
          await loadOne(si);
        }
      });
      await Promise.all(workers);
    } catch { /* graceful fallback to direct Google Photos URLs */ }
  }
  has(index) {
    if (!this.meta || this.missing.has(index)) return false;
    const si = Math.floor(index / this.meta.perSheet);
    return !!this.ready[si];
  }
  draw(index, canvasEl) {
    if (!this.has(index) || !canvasEl) return false;
    const { tileSize, cols, perSheet } = this.meta;
    const si = Math.floor(index / perSheet);
    const slot = index % perSheet;
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    if (canvasEl.width !== tileSize) canvasEl.width = tileSize;
    if (canvasEl.height !== tileSize) canvasEl.height = tileSize;
    const ctx = canvasEl.getContext("2d");
    ctx.drawImage(
      this.sheets[si],
      col * tileSize, row * tileSize, tileSize, tileSize,
      0, 0, tileSize, tileSize
    );
    return true;
  }
  toDataUrl(index) {
    if (!this.has(index)) return null;
    const tmp = document.createElement("canvas");
    if (!this.draw(index, tmp)) return null;
    try { return tmp.toDataURL("image/webp", 0.85); } catch { return null; }
  }
}

// High-speed LRU Image Cache with O(1) warm deduplication & high HTTP/2 concurrency
class MediaCache {
  constructor(previewLimit = 1500, fullLimit = 36) {
    this.previewLimit = previewLimit;
    this.fullLimit = fullLimit;
    this.previews = new Map();
    this.fulls = new Map();
    this.warmQueue = [];
    this.warmQueuedSet = new Set();
    this.warmActive = 0;
    this.maxConcurrentWarm = 8;
    this.warmPaused = false;
  }
  _touch(map, key) {
    if (!map.has(key)) return null;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }
  getPreview(url) { return this._touch(this.previews, url); }
  getFull(url) { return this._touch(this.fulls, url); }
  loadPreview(url, fb, p = "high") {
    const existing = this.getPreview(url);
    if (existing) {
      if (p === "high" && "fetchPriority" in existing.img && !existing.ready) {
        existing.img.fetchPriority = "high";
      }
      return existing;
    }
    return this._load(this.previews, this.previewLimit, url, fb, p);
  }
  loadFull(url, fb, p = "high") { return this.getFull(url) || this._load(this.fulls, this.fullLimit, url, fb, p); }
  _load(map, limit, url, fallbackUrl, priority) {
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    if ("fetchPriority" in img) img.fetchPriority = priority;
    const entry = { img, ready: false, failed: false, src: url };
    entry.promise = new Promise((resolve) => {
      img.onload = () => { entry.ready = true; resolve(entry.src); };
      img.onerror = () => {
        if (fallbackUrl && entry.src !== fallbackUrl) { entry.src = fallbackUrl; img.src = fallbackUrl; return; }
        entry.failed = true;
        resolve(null);
      };
      img.src = url;
    });
    if (map.size >= limit) map.delete(map.keys().next().value);
    map.set(url, entry);
    return entry;
  }
  enqueueWarm(pairs, front = false) {
    for (let i = front ? pairs.length - 1 : 0; front ? i >= 0 : i < pairs.length; front ? i-- : i++) {
      const p = pairs[i];
      if (!p || this.previews.has(p.url) || this.warmQueuedSet.has(p.url)) continue;
      this.warmQueuedSet.add(p.url);
      if (front) this.warmQueue.unshift(p);
      else this.warmQueue.push(p);
    }
    this._pumpWarm();
  }
  setWarmPaused(paused) { this.warmPaused = paused; if (!paused) this._pumpWarm(); }
  _pumpWarm() {
    if (this.warmPaused) return;
    while (this.warmActive < this.maxConcurrentWarm && this.warmQueue.length > 0) {
      const next = this.warmQueue.shift();
      this.warmQueuedSet.delete(next.url);
      if (this.previews.has(next.url)) continue;
      this.warmActive++;
      this.loadPreview(next.url, next.fallback, "low").promise.finally(() => {
        this.warmActive--;
        this._pumpWarm();
      });
    }
  }
}

const dateFormatter = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });
const fullDateFormatter = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "long", year: "numeric" });
const timeFormatter = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", hour12: true });

const formatShortDate = (ms) => (ms ? dateFormatter.format(new Date(ms)) : "Undated");
const formatFullDate = (ms) => (ms ? fullDateFormatter.format(new Date(ms)) : "Undated memory");
const formatTime = (ms) => (ms ? timeFormatter.format(new Date(ms)).toUpperCase() : "");
const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);

function computeDaysSince(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const start = Date.UTC(y, m - 1, d);
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.floor((today - start) / 86400000));
}

const isSmallScreen = () => window.innerWidth <= 768;
const previewUrl = (item) => `${item.u}${SITE_CONFIG.sizes.preview}`;
const previewFallbackUrl = (item) => `${item.u}${SITE_CONFIG.sizes.previewFallback}`;
const fullUrl = (item) => `${item.u}${isSmallScreen() ? SITE_CONFIG.sizes.fullMobile : SITE_CONFIG.sizes.fullDesktop}`;
const fullFallbackUrl = (item) => `${item.u}${SITE_CONFIG.sizes.fullFallback}`;
const videoUrl = (item, fallback = false) =>
  `${item.u}${fallback ? SITE_CONFIG.sizes.videoFallback : SITE_CONFIG.sizes.videoPrimary}`;

function fitAspect(w, h) {
  const compact = window.innerWidth <= 480;
  const maxW = compact ? 168 : 196;
  const maxH = compact ? 204 : 238;
  const ratio = w > 0 && h > 0 ? w / h : 0.8;
  let width = maxW, height = width / ratio;
  if (height > maxH) { height = maxH; width = height * ratio; }
  return { width: Math.max(118, Math.round(width)), height: Math.max(100, Math.round(height)) };
}

// DOM refs
const $ = (id) => document.getElementById(id);
const canvas = $("sky-canvas");
const overlayFxCanvas = $("sky-overlay-fx");
const reticle = $("star-reticle");
const tetherSvg = $("card-tether");
const tetherLine = $("card-tether-line");

const hudTop = $("hud-top");
const hudBottom = $("hud-bottom");
const hudHint = $("hud-hint");
const brandTitle = $("brand-title");
const brandMeta = $("brand-meta");

const btnShower = $("btn-shower");
const btnMoon = $("btn-moon");
const btnHeart = $("btn-heart");
const btnReset = $("btn-reset");
const btnAudio = $("btn-audio");

const depthRail = $("depth-rail");
const depthTrack = $("depth-track");
const depthFill = $("depth-fill");
const depthThumb = $("depth-thumb");
const depthTopBtn = $("depth-top-btn");
const depthBottomBtn = $("depth-bottom-btn");

const yearFilterEl = $("year-filter");

const introOverlay = $("intro-overlay");
const introFxCanvas = $("intro-fx");
const introTitle = $("intro-title");
const introSubtitle = $("intro-subtitle");
const btnEnter = $("btn-enter");
const introError = $("intro-error");

const starCard = $("star-card");
const starCardClose = $("star-card-close");
const starCardMedia = $("star-card-media");
const starCardAtlas = $("star-card-atlas");
const starCardImg = $("star-card-img");
const starCardFav = $("star-card-fav");
const starCardVideo = $("star-card-video");
const starCardDate = $("star-card-date");
const starCardTime = $("star-card-time");
const starCardIndex = $("star-card-index");
const starCardCta = $("star-card-cta");

const northCard = $("north-card");
const northCardTitle = $("north-card-title");
const northCardSub = $("north-card-sub");

const lightbox = $("lightbox");
const lbBackdrop = $("lightbox-backdrop");
const lbPlay = $("lb-play");
const lbClose = $("lb-close");
const lbPrev = $("lb-prev");
const lbNext = $("lb-next");
const lbFrame = $("lb-frame");
const lbProgress = $("lb-progress");
const lbThumb = $("lb-thumb");
const lbFull = $("lb-full");
const lbVideo = $("lb-video");
const lbError = $("lb-error");
const lbRetry = $("lb-retry");
const lbFav = $("lb-fav");
const lbDate = $("lb-date");
const lbTime = $("lb-time");
const lbIndex = $("lb-index");

const letterModal = $("letter-modal");
const letterBackdrop = $("letter-backdrop");
const letterClose = $("letter-close");
const letterEyebrow = $("letter-eyebrow");
const letterTitle = $("letter-title");
const letterDays = $("letter-days");
const letterBody = $("letter-body");
const letterSignoff = $("letter-signoff");

const toastEl = $("toast");

// App state
let items = [];
let engine = null;
let introFX = null;
let overlayFX = null;
let audio = null;
let atlas = null;
const cache = new MediaCache(1500, 36);

let isCoarse = window.matchMedia("(pointer: coarse)").matches;
let entered = false;
let hintFaded = false;
let activeCard = null;
let lightboxIdx = -1;
let lbToken = 0;
let slideshowTimer = null;
let activeYear = 0;
let wishCount = 0;
let toastTimer = null;
let cardHoverGrace = null;
let hoverIntentTimer = null;
let fullWarmTimer = null;
let pendingHoverKey = null;
let wishIdx = 0;
let daysSinceStart = 0;

function showToast(msg, ms = 3200) {
  toastEl.textContent = msg;
  toastEl.classList.add("is-visible");
  toastEl.setAttribute("aria-hidden", "false");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.remove("is-visible");
    toastEl.setAttribute("aria-hidden", "true");
  }, ms);
}

function hydrateConfig() {
  daysSinceStart = computeDaysSince(SITE_CONFIG.sinceDate);
  document.title = SITE_CONFIG.title;
  brandTitle.textContent = SITE_CONFIG.title;
  introTitle.textContent = SITE_CONFIG.title;
  introSubtitle.textContent = SITE_CONFIG.introSubtitle;
  btnEnter.querySelector("span").textContent = SITE_CONFIG.enterButtonLabel;

  northCardTitle.textContent = SITE_CONFIG.northStar.hoverTitle;
  northCardSub.textContent = SITE_CONFIG.northStar.hoverSubtitle;

  letterEyebrow.textContent = SITE_CONFIG.northStar.eyebrow;
  letterTitle.textContent = SITE_CONFIG.northStar.title;
  letterDays.textContent = `${daysSinceStart.toLocaleString()} days since ${SITE_CONFIG.sinceLabel}`;
  letterBody.innerHTML = "";
  for (const entry of SITE_CONFIG.northStar.paragraphs) {
    if (typeof entry === "string") {
      const p = document.createElement("p");
      p.className = "letter-p";
      p.textContent = entry;
      letterBody.appendChild(p);
    } else if (entry && Array.isArray(entry.lines)) {
      const block = document.createElement("div");
      block.className = `letter-block letter-${entry.style || "verse"}`;
      for (const line of entry.lines) {
        const p = document.createElement("p");
        p.textContent = line;
        block.appendChild(p);
      }
      letterBody.appendChild(block);
    } else if (entry && entry.text) {
      const p = document.createElement("p");
      p.className = `letter-p letter-${entry.style || "body"}`;
      p.textContent = entry.text;
      letterBody.appendChild(p);
    }
  }
  letterSignoff.innerHTML = "";
  if (Array.isArray(SITE_CONFIG.northStar.signoffLines)) {
    for (const line of SITE_CONFIG.northStar.signoffLines) {
      const div = document.createElement("div");
      div.className = "letter-signoff-line";
      div.textContent = line;
      letterSignoff.appendChild(div);
    }
  } else {
    letterSignoff.textContent = SITE_CONFIG.northStar.signoff || "";
  }
  hudHint.textContent = isCoarse ? SITE_CONFIG.hints.mobile : SITE_CONFIG.hints.desktop;
}

function buildYearPills() {
  const counts = new Map();
  let favTotal = 0;
  for (const it of items) {
    if (it.f) favTotal++;
    if (!it.t) continue;
    const y = new Date(it.t).getFullYear();
    counts.set(y, (counts.get(y) || 0) + 1);
  }
  const years = [...counts.keys()].sort((a, b) => a - b);
  yearFilterEl.innerHTML = "";

  const makePill = (val, label, extraClass = "") => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "year-pill" + (extraClass ? ` ${extraClass}` : "") + (val === activeYear ? " is-active" : "");
    btn.textContent = label;
    btn.addEventListener("click", () => {
      activeYear = val;
      engine?.setYearFilter(val);
      for (const el of yearFilterEl.children) el.classList.remove("is-active");
      btn.classList.add("is-active");
      hideCard();
      if (val === -1) {
        showToast(`★ ${favTotal} favorite stars forming a golden constellation`, 2800);
      } else if (val === 0) {
        showToast(`Showing all ${items.length.toLocaleString()} stars`, 2200);
      } else {
        showToast(`${val} · ${counts.get(val).toLocaleString()} memories`, 2200);
      }
      warmVisibleStars();
    });
    return btn;
  };

  yearFilterEl.appendChild(makePill(0, "All"));
  if (favTotal > 0) yearFilterEl.appendChild(makePill(-1, "★ Favs", "year-pill-fav"));
  for (const y of years) yearFilterEl.appendChild(makePill(y, String(y)));
}

function warmVisibleStars(limit = 160) {
  if (!engine) return;
  const idxs = engine.getVisiblePriorityIndices(limit);
  cache.enqueueWarm(idxs.map((i) => ({ url: previewUrl(items[i]), fallback: previewFallbackUrl(items[i]) })), true);
}

// Start warming the 36 favorite star thumbnails in the background right away
// so hovering her special stars feels instant!
function warmFavoriteStars() {
  const favPairs = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i].f) favPairs.push({ url: previewUrl(items[i]), fallback: previewFallbackUrl(items[i]) });
  }
  if (favPairs.length) cache.enqueueWarm(favPairs, true);
}

// ---------- Floating On-Screen Star Card ----------
function positionCardAtStar(el, sx, sy, drawTether = true) {
  const pad = 12, topSafe = window.innerWidth <= 480 ? 58 : 70, botSafe = 76, gap = 22;
  const rect = el.getBoundingClientRect();
  const cw = rect.width || 192, ch = rect.height || 262;
  let x = sx + gap, y = sy - ch * 0.48;

  if (x + cw + pad > window.innerWidth) {
    if (sx - cw - gap >= pad) x = sx - cw - gap;
    else {
      x = clamp(sx - cw * 0.5, pad, Math.max(pad, window.innerWidth - cw - pad));
      y = sy - ch - gap >= topSafe ? sy - ch - gap : Math.min(window.innerHeight - ch - botSafe, sy + gap);
    }
  }
  x = clamp(x, pad, Math.max(pad, window.innerWidth - cw - pad));
  y = clamp(y, topSafe, Math.max(topSafe, window.innerHeight - ch - botSafe));
  el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) scale(1)`;

  if (drawTether) {
    tetherLine.setAttribute("x1", sx.toFixed(1));
    tetherLine.setAttribute("y1", sy.toFixed(1));
    tetherLine.setAttribute("x2", clamp(sx, x, x + cw).toFixed(1));
    tetherLine.setAttribute("y2", clamp(sy, y, y + ch).toFixed(1));
    tetherSvg.classList.add("is-visible");
  }
}

function updateCardAndReticle() {
  if (!engine || (!activeCard && !pendingHoverKey)) {
    reticle.classList.remove("is-visible", "is-north");
    tetherSvg.classList.remove("is-visible");
    return;
  }
  const target = activeCard || pendingHoverKey;
  const isNorth = target.type === "north";
  const proj = isNorth ? engine.projectNorthStar() : engine.projectStar(target.index);
  if (!proj) {
    reticle.classList.remove("is-visible");
    tetherSvg.classList.remove("is-visible");
    return;
  }
  reticle.classList.toggle("is-north", isNorth);
  reticle.classList.add("is-visible");
  reticle.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) scale(${isNorth ? 1.25 : 1})`;
  if (activeCard) {
    positionCardAtStar(isNorth ? northCard : starCard, proj.x, proj.y, true);
  } else {
    tetherSvg.classList.remove("is-visible");
  }
}

function showStarCard(index, pinned = false) {
  const item = items[index];
  if (!item || !lightbox.hidden || !letterModal.hidden) return;
  clearTimeout(cardHoverGrace);
  clearTimeout(hoverIntentTimer);
  hoverIntentTimer = null;
  pendingHoverKey = null;
  const changed = !activeCard || activeCard.type !== "star" || activeCard.index !== index;
  activeCard = { type: "star", index, pinned };

  northCard.classList.remove("is-visible");
  northCard.setAttribute("aria-hidden", "true");
  engine?.setHoverState(index, false);
  if (pinned) engine?.setSelectState(index, false);

  starCardClose.hidden = !pinned;
  starCardCta.textContent = pinned ? "Tap to enlarge" : "Click to enlarge";

  if (changed) {
    const box = fitAspect(item.w, item.h);
    starCardMedia.style.width = `${box.width}px`;
    starCardMedia.style.height = `${box.height}px`;
    starCardVideo.hidden = !item.v;
    starCardFav.hidden = !item.f;
    starCard.classList.toggle("is-favorite", !!item.f);
    starCardDate.textContent = formatShortDate(item.t);
    starCardTime.textContent = formatTime(item.t) || (item.v ? "Video" : "");
    starCardIndex.textContent = `#${index + 1}`;

    // 1. Instant 0ms WebP Atlas thumbnail!
    const drewAtlas = atlas?.draw(index, starCardAtlas);
    starCardAtlas.classList.toggle("is-loaded", !!drewAtlas);

    // 2. Crisp uncropped Google Photos upgrade (immediate if cached, otherwise silent fade-in)
    const pUrl = previewUrl(item), pFb = previewFallbackUrl(item);
    const entry = cache.loadPreview(pUrl, pFb, "high");
    if (entry.ready) {
      starCardImg.onload = null;
      starCardImg.onerror = null;
      starCardImg.src = entry.src;
      starCardImg.classList.add("is-loaded");
    } else {
      starCardImg.classList.remove("is-loaded");
      starCardImg.removeAttribute("src");
      entry.promise.then((resolvedSrc) => {
        if (resolvedSrc && activeCard?.type === "star" && activeCard.index === index) {
          starCardImg.src = resolvedSrc;
          starCardImg.classList.add("is-loaded");
        }
      });
    }

    // Defer HD lightbox preloading so it never steals bandwidth from the preview card!
    clearTimeout(fullWarmTimer);
    if (!item.v) {
      fullWarmTimer = setTimeout(() => {
        if (activeCard?.type === "star" && activeCard.index === index) {
          cache.loadFull(fullUrl(item), fullFallbackUrl(item), "low");
        }
      }, 360);
    }
    const neighbors = engine.findNearestNeighbors(index, 4);
    cache.enqueueWarm(neighbors.map((ni) => ({ url: previewUrl(items[ni]), fallback: previewFallbackUrl(items[ni]) })), true);
  }

  starCard.classList.add("is-visible");
  starCard.setAttribute("aria-hidden", "false");
  updateCardAndReticle();
}

function showNorthCard(pinned = false) {
  if (!lightbox.hidden || !letterModal.hidden) return;
  clearTimeout(cardHoverGrace);
  clearTimeout(hoverIntentTimer);
  hoverIntentTimer = null;
  pendingHoverKey = null;
  activeCard = { type: "north", index: -1, pinned };
  starCard.classList.remove("is-visible");
  starCard.setAttribute("aria-hidden", "true");
  engine?.setHoverState(-1, true);
  if (pinned) engine?.setSelectState(-1, true);
  northCardSub.textContent = pinned ? "Tap to read your letter" : SITE_CONFIG.northStar.hoverSubtitle;
  northCard.classList.add("is-visible");
  northCard.setAttribute("aria-hidden", "false");
  updateCardAndReticle();
}

function hideCard() {
  clearTimeout(cardHoverGrace);
  clearTimeout(hoverIntentTimer);
  clearTimeout(fullWarmTimer);
  hoverIntentTimer = null;
  fullWarmTimer = null;
  pendingHoverKey = null;
  activeCard = null;
  starCard.classList.remove("is-visible", "is-favorite");
  starCard.setAttribute("aria-hidden", "true");
  starCardAtlas?.classList.remove("is-loaded");
  northCard.classList.remove("is-visible");
  northCard.setAttribute("aria-hidden", "true");
  tetherSvg.classList.remove("is-visible");
  engine?.setHoverState(-1, false);
  if (lightboxIdx < 0 && letterModal.hidden) engine?.setSelectState(-1, false);
  updateCardAndReticle();
}

function handleHover(hit) {
  if (activeCard?.pinned) return;
  if (!hit) {
    clearTimeout(hoverIntentTimer);
    hoverIntentTimer = null;
    pendingHoverKey = null;
    clearTimeout(cardHoverGrace);
    if (activeCard) {
      cardHoverGrace = setTimeout(() => { if (!activeCard?.pinned) hideCard(); }, 75);
    } else {
      clearTimeout(fullWarmTimer);
      engine?.setHoverState(-1, false);
      updateCardAndReticle();
    }
    return;
  }

  clearTimeout(cardHoverGrace);
  const key = hit.type === "north" ? "north" : `star:${hit.index}`;
  const isAlreadyShowing =
    activeCard &&
    ((hit.type === "north" && activeCard.type === "north") ||
      (hit.type === "star" && activeCard.type === "star" && activeCard.index === hit.index));
  if (isAlreadyShowing) return;

  // Immediate subtle reticle snap onto the star, while waiting 210ms of intentional rest
  // before blooming the photo card (keeps the night sky clean while sweeping the cursor!).
  const samePending =
    pendingHoverKey &&
    ((hit.type === "north" && pendingHoverKey.type === "north") ||
      (hit.type === "star" && pendingHoverKey.type === "star" && pendingHoverKey.index === hit.index));
  if (samePending) return;

  // Close the previous hover card cleanly as the mouse moves to another star
  if (activeCard) {
    activeCard = null;
    starCard.classList.remove("is-visible", "is-favorite");
    starCard.setAttribute("aria-hidden", "true");
    northCard.classList.remove("is-visible");
    northCard.setAttribute("aria-hidden", "true");
    tetherSvg.classList.remove("is-visible");
  }

  clearTimeout(hoverIntentTimer);
  pendingHoverKey = { type: hit.type, index: hit.index, key };
  engine?.setHoverState(hit.type === "star" ? hit.index : -1, hit.type === "north");
  updateCardAndReticle();

  // Start fetching the tiny preview IMMEDIATELY (0ms!) while the 170ms dwell runs,
  // so the photo is often already decoded & ready the moment the card blooms!
  if (hit.type === "star" && items[hit.index]) {
    const it = items[hit.index];
    cache.loadPreview(previewUrl(it), previewFallbackUrl(it), "high");
  }

  hoverIntentTimer = setTimeout(() => {
    hoverIntentTimer = null;
    if (activeCard?.pinned || !pendingHoverKey || pendingHoverKey.key !== key) return;
    pendingHoverKey = null;
    if (hit.type === "north") showNorthCard(false);
    else showStarCard(hit.index, false);
  }, 170);
}

// ---------- Enlarged Lightbox ----------
function openLightbox(idx) {
  if (idx < 0 || idx >= items.length) return;
  lightboxIdx = idx;
  hideCard();
  cache.setWarmPaused(true);
  engine?.setSelectState(idx, false);
  engine?.flyToStar(idx, 24);
  lightbox.hidden = false;
  loadLightboxItem(idx);
}

function loadLightboxItem(idx) {
  const item = items[idx];
  if (!item) return;
  const token = ++lbToken;

  lbFav.hidden = !item.f;
  lbDate.textContent = formatFullDate(item.t);
  lbTime.textContent = formatTime(item.t) || (item.v ? "Video" : "");
  lbIndex.textContent = `#${idx + 1} of ${items.length.toLocaleString()}${item.v ? " · Video" : ""}`;
  lbError.hidden = true;
  lbProgress.hidden = false;

  lbVideo.pause();
  lbVideo.removeAttribute("src");
  lbVideo.load();
  lbFull.classList.remove("is-loaded");

  if (item.v) {
    lbThumb.hidden = true; lbFull.hidden = true; lbVideo.hidden = false;
    lbVideo.poster = previewUrl(item);
    let triedFb = false;
    lbVideo.oncanplay = () => { if (token === lbToken) lbProgress.hidden = true; };
    lbVideo.onerror = () => {
      if (token !== lbToken) return;
      if (!triedFb) { triedFb = true; lbVideo.src = videoUrl(item, true); lbVideo.load(); }
      else { lbProgress.hidden = true; lbError.hidden = false; }
    };
    lbVideo.src = videoUrl(item, false);
    lbVideo.play().catch(() => {});
    return;
  }

  lbVideo.hidden = true; lbThumb.hidden = false; lbFull.hidden = false;
  const pUrl = previewUrl(item);
  const cachedPrev = cache.getPreview(pUrl);
  const atlasThumb = (!cachedPrev || !cachedPrev.ready) ? atlas?.toDataUrl(idx) : null;
  lbThumb.src = cachedPrev && cachedPrev.ready ? cachedPrev.src : (atlasThumb || pUrl);

  const fUrl = fullUrl(item);
  const cachedFull = cache.getFull(fUrl);
  if (cachedFull && cachedFull.ready) {
    lbFull.src = cachedFull.src;
    lbFull.classList.add("is-loaded");
    lbProgress.hidden = true;
  } else {
    cache.loadFull(fUrl, fullFallbackUrl(item), "high").promise.then((src) => {
      if (token !== lbToken) return;
      lbProgress.hidden = true;
      if (src) { lbFull.src = src; lbFull.classList.add("is-loaded"); }
      else if (!lbThumb.complete || lbThumb.naturalWidth === 0) lbError.hidden = false;
    });
  }

  for (const ni of [(idx + 1) % items.length, (idx - 1 + items.length) % items.length]) {
    const nItem = items[ni];
    if (nItem && !nItem.v) cache.loadFull(fullUrl(nItem), fullFallbackUrl(nItem), "low");
  }
}

function closeLightbox() {
  if (lightbox.hidden) return;
  stopSlideshow();
  lbToken++;
  lbVideo.pause();
  lbVideo.removeAttribute("src");
  lbVideo.load();
  lightbox.hidden = true;
  lightboxIdx = -1;
  engine?.setSelectState(-1, false);
  cache.setWarmPaused(false);
  updateCardAndReticle();
}

function stepLightbox(delta) {
  if (lightboxIdx < 0 || !items.length) return;
  const next = (lightboxIdx + delta + items.length) % items.length;
  lightboxIdx = next;
  engine?.setSelectState(next, false);
  engine?.flyToStar(next, 24);
  loadLightboxItem(next);
}

function toggleSlideshow() {
  if (slideshowTimer) stopSlideshow();
  else {
    lbPlay.setAttribute("aria-pressed", "true");
    slideshowTimer = setInterval(() => { if (!lightbox.hidden) stepLightbox(1); }, 3800);
  }
}
function stopSlideshow() {
  clearInterval(slideshowTimer);
  slideshowTimer = null;
  lbPlay.setAttribute("aria-pressed", "false");
}

function openLetter() {
  hideCard();
  engine?.setSelectState(-1, true);
  engine?.flyToNorthStar();
  letterModal.hidden = false;
  hudHint.classList.add("is-hidden");
}
function closeLetter() {
  if (letterModal.hidden) return;
  letterModal.hidden = true;
  engine?.setSelectState(-1, false);
  updateCardAndReticle();
}

function toggleHeartDive() {
  if (!engine) return;
  hideCard();
  if (engine.isNearHeart()) engine.resetView();
  else { engine.diveToHeart(); showToast("You reached the heart of the sky ♥", 2800); }
}

function returnToHilltop() {
  hideCard();
  closeLightbox();
  closeLetter();
  entered = false;
  btnEnter.disabled = false;
  hudTop.classList.add("is-hidden");
  hudBottom.classList.add("is-hidden");
  depthRail.classList.add("is-hidden");
  overlayFX?.setEnabled(false);
  engine?.returnToHilltop();
  introFX?.restore();
}

function handleWishCatch(x, y) {
  wishCount++;
  overlayFX?.burstWish(x, y);
  audio?.playWishChime();
  const msg = SITE_CONFIG.wishMessages[wishIdx % SITE_CONFIG.wishMessages.length];
  wishIdx++;
  showToast(`Wish #${wishCount} · ${msg}`, 3800);
}

function updateDepthUI(progress, heartReveal) {
  const pct = Math.round(clamp(progress, 0, 1) * 100);
  depthFill.style.height = `${pct}%`;
  depthThumb.style.top = `${pct}%`;
  depthTrack.setAttribute("aria-valuenow", String(pct));
  const inHeart = heartReveal > 0.55;
  depthThumb.classList.toggle("is-heart", inHeart);
  depthBottomBtn.classList.toggle("is-active", inHeart);
  btnHeart.setAttribute("aria-pressed", String(inHeart));
}

let draggingDepth = false;
function scrubDepth(clientY) {
  const r = depthTrack.getBoundingClientRect();
  engine?.setDepthProgress(clamp((clientY - r.top) / Math.max(1, r.height), 0, 1));
}
depthTrack.addEventListener("pointerdown", (e) => { draggingDepth = true; depthTrack.setPointerCapture(e.pointerId); scrubDepth(e.clientY); });
depthTrack.addEventListener("pointermove", (e) => { if (draggingDepth) scrubDepth(e.clientY); });
depthTrack.addEventListener("pointerup", () => { draggingDepth = false; });
depthTopBtn.addEventListener("click", () => { hideCard(); engine?.resetView(); });
depthBottomBtn.addEventListener("click", () => { hideCard(); engine?.diveToHeart(); });

// Wire card & UI events
starCard.addEventListener("pointerenter", () => clearTimeout(cardHoverGrace));
starCard.addEventListener("pointerleave", () => {
  if (!activeCard?.pinned && !isCoarse) cardHoverGrace = setTimeout(() => { if (!activeCard?.pinned) hideCard(); }, 120);
});
starCard.addEventListener("click", (e) => {
  if (e.target.closest("#star-card-close")) return;
  if (activeCard?.type === "star") openLightbox(activeCard.index);
});
starCardClose.addEventListener("click", (e) => { e.stopPropagation(); hideCard(); });

northCard.addEventListener("pointerenter", () => clearTimeout(cardHoverGrace));
northCard.addEventListener("pointerleave", () => {
  if (!activeCard?.pinned && !isCoarse) cardHoverGrace = setTimeout(() => { if (!activeCard?.pinned) hideCard(); }, 120);
});
northCard.addEventListener("click", () => openLetter());

btnEnter.addEventListener("click", () => {
  if (entered) return;
  entered = true;
  btnEnter.disabled = true;
  engine?.enterSky();

  const revealHUD = () => {
    hudTop.classList.remove("is-hidden");
    hudBottom.classList.remove("is-hidden");
    depthRail.classList.remove("is-hidden");
    overlayFX?.setEnabled(true);
    setTimeout(() => warmVisibleStars(180), 250);
  };

  if (introFX) {
    introFX.triggerWarp(revealHUD);
  } else {
    introOverlay.classList.add("is-dismissed");
    revealHUD();
  }
});

btnShower?.addEventListener("click", () => {
  if (!engine || !entered) return;
  const started = engine.triggerMeteorShower(5.0);
  if (started) {
    btnShower.setAttribute("aria-pressed", "true");
    showToast("Meteorite shower passing overhead ✦", 3000);
  }
});

btnMoon.addEventListener("click", returnToHilltop);
btnHeart.addEventListener("click", toggleHeartDive);
btnReset.addEventListener("click", () => { hideCard(); engine?.resetView(); });

btnAudio.addEventListener("click", async () => {
  if (!audio) return;
  const playing = await audio.toggle();
  btnAudio.setAttribute("aria-pressed", String(playing));
});

lbPlay.addEventListener("click", toggleSlideshow);
lbClose.addEventListener("click", closeLightbox);
lbBackdrop.addEventListener("click", closeLightbox);
lbPrev.addEventListener("click", () => stepLightbox(-1));
lbNext.addEventListener("click", () => stepLightbox(1));
lbRetry.addEventListener("click", () => { if (lightboxIdx >= 0) loadLightboxItem(lightboxIdx); });

letterClose.addEventListener("click", closeLetter);
letterBackdrop.addEventListener("click", closeLetter);

let swipeX = 0, swipeY = 0;
lbFrame.addEventListener("touchstart", (e) => {
  if (e.touches.length !== 1) return;
  swipeX = e.touches[0].clientX; swipeY = e.touches[0].clientY;
}, { passive: true });
lbFrame.addEventListener("touchend", (e) => {
  if (e.changedTouches.length !== 1 || lightbox.hidden) return;
  const dx = e.changedTouches[0].clientX - swipeX, dy = e.changedTouches[0].clientY - swipeY;
  if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) stepLightbox(dx < 0 ? 1 : -1);
}, { passive: true });

window.addEventListener("keydown", (e) => {
  if (!entered && (e.key === "Enter" || e.key === " ")) {
    e.preventDefault();
    btnEnter.click();
    return;
  }
  if (e.key === "Escape") {
    if (!letterModal.hidden) closeLetter();
    else if (!lightbox.hidden) closeLightbox();
    else hideCard();
    return;
  }
  if (!lightbox.hidden) {
    if (e.key === "ArrowRight") stepLightbox(1);
    else if (e.key === "ArrowLeft") stepLightbox(-1);
    else if (e.key === " ") { e.preventDefault(); toggleSlideshow(); }
    return;
  }
  const k = e.key.toLowerCase();
  if (k === "r") { hideCard(); engine?.resetView(); }
  else if (k === "h") toggleHeartDive();
  else if (k === "m") btnAudio.click();
  else if (k === "s") btnShower?.click();
});

// ---------- Boot ----------
async function init() {
  hydrateConfig();
  audio = new AmbientAudio(SITE_CONFIG.musicUrl, showToast);
  overlayFX = new SkyOverlayFX(overlayFxCanvas);

  try {
    introFX = new IntroSceneFX(introFxCanvas, introOverlay);
  } catch { introFX = null; }

  try {
    const res = await fetch(SITE_CONFIG.photosJsonUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    items = await res.json();
    if (!Array.isArray(items) || items.length === 0) throw new Error("No memories found in photos.json");
  } catch (err) {
    introError.hidden = false;
    introError.textContent = `Could not load memories (${err.message}).`;
    brandMeta.textContent = "Failed to load album";
    btnEnter.disabled = true;
    return;
  }

  brandMeta.textContent = `${items.length.toLocaleString()} stars · ${daysSinceStart.toLocaleString()} days`;
  introSubtitle.textContent = `${items.length.toLocaleString()} stars across the Milky Way — and a secret at the heart.`;
  buildYearPills();

  // Quietly download the compact WebP sprite atlas in the background for 0 ms star hovers!
  if (SITE_CONFIG.thumbAtlasMetaUrl) {
    atlas = new ThumbAtlas(SITE_CONFIG.thumbAtlasMetaUrl, SITE_CONFIG.thumbAtlasBaseUrl);
    atlas.load();
  }
  warmFavoriteStars();

  try {
    engine = new SkyEngine(canvas, items, {
      onHover: (hit) => handleHover(hit),
      onWish: (x, y) => handleWishCatch(x, y),
      onShowerEnd: () => btnShower?.setAttribute("aria-pressed", "false"),
      onCameraSettle: () => warmVisibleStars(140),
      getAudioEnergy: (t) => audio?.getEnergy(t) || { bass: 0, shimmer: 0, overall: 0 },
      onClick: (hit, isTouch) => {
        if (hit.type === "north") {
          if (isTouch && activeCard?.type !== "north") showNorthCard(true);
          else openLetter();
          return;
        }
        if (isTouch) {
          if (activeCard?.type === "star" && activeCard.index === hit.index) openLightbox(hit.index);
          else showStarCard(hit.index, true);
        } else {
          openLightbox(hit.index);
        }
      },
      onEmptyClick: () => hideCard(),
      onInteract: () => {
        if (!hintFaded) {
          hintFaded = true;
          setTimeout(() => hudHint.classList.add("is-hidden"), 3000);
        }
      },
      onDepthChange: (progress, heartReveal) => updateDepthUI(progress, heartReveal),
      onFrame: () => updateCardAndReticle(),
    });
  } catch (err) {
    introError.hidden = false;
    introError.textContent = err.message;
    btnEnter.disabled = true;
  }
}

init();
