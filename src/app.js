import { SITE_CONFIG } from "./config.js";
import { SkyEngine } from "./sky-engine.js";
import { AmbientAudio } from "./audio.js";

// High-speed LRU Image Cache with priority hints and decoded image retention
class MediaCache {
  constructor(previewLimit = 320, fullLimit = 28) {
    this.previewLimit = previewLimit;
    this.fullLimit = fullLimit;
    this.previews = new Map();
    this.fulls = new Map();
    this.warmQueue = [];
    this.warmActive = 0;
    this.maxConcurrentWarm = 4;
    this.warmPaused = false;
  }

  _touch(map, key) {
    if (!map.has(key)) return null;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }

  getPreview(url) {
    return this._touch(this.previews, url);
  }

  getFull(url) {
    return this._touch(this.fulls, url);
  }

  loadPreview(url, fallbackUrl, priority = "high") {
    const existing = this.getPreview(url);
    if (existing) return existing;
    return this._load(this.previews, this.previewLimit, url, fallbackUrl, priority);
  }

  loadFull(url, fallbackUrl, priority = "high") {
    const existing = this.getFull(url);
    if (existing) return existing;
    return this._load(this.fulls, this.fullLimit, url, fallbackUrl, priority);
  }

  _load(map, limit, url, fallbackUrl, priority) {
    const img = new Image();
    img.referrerPolicy = "no-referrer";
    img.decoding = "async";
    if ("fetchPriority" in img) {
      img.fetchPriority = priority;
    }

    const entry = { img, ready: false, failed: false, src: url };
    entry.promise = new Promise((resolve) => {
      img.onload = () => {
        entry.ready = true;
        resolve(entry.src);
      };
      img.onerror = () => {
        if (fallbackUrl && entry.src !== fallbackUrl) {
          entry.src = fallbackUrl;
          img.src = fallbackUrl;
          return;
        }
        entry.failed = true;
        resolve(null);
      };
      img.src = url;
    });

    if (map.size >= limit) {
      const oldest = map.keys().next().value;
      map.delete(oldest);
    }
    map.set(url, entry);
    return entry;
  }

  enqueueWarm(pairs) {
    for (const p of pairs) {
      if (this.previews.has(p.url)) continue;
      if (this.warmQueue.some((q) => q.url === p.url)) continue;
      this.warmQueue.push(p);
    }
    this._pumpWarm();
  }

  setWarmPaused(paused) {
    this.warmPaused = paused;
    if (!paused) this._pumpWarm();
  }

  _pumpWarm() {
    if (this.warmPaused) return;
    while (this.warmActive < this.maxConcurrentWarm && this.warmQueue.length > 0) {
      const next = this.warmQueue.shift();
      if (this.previews.has(next.url)) continue;
      this.warmActive++;
      const entry = this.loadPreview(next.url, next.fallback, "low");
      entry.promise.finally(() => {
        this.warmActive--;
        this._pumpWarm();
      });
    }
  }
}

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const fullDateFormatter = new Intl.DateTimeFormat("en-IN", {
  weekday: "short",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

function formatShortDate(ms) {
  return ms ? dateFormatter.format(new Date(ms)) : "Undated";
}

function formatFullDate(ms) {
  return ms ? fullDateFormatter.format(new Date(ms)) : "Undated memory";
}

function formatTime(ms) {
  return ms ? timeFormatter.format(new Date(ms)).toUpperCase() : "";
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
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
  let width = maxW;
  let height = width / ratio;
  if (height > maxH) {
    height = maxH;
    width = height * ratio;
  }
  return {
    width: Math.max(118, Math.round(width)),
    height: Math.max(100, Math.round(height)),
  };
}

// DOM refs
const $ = (id) => document.getElementById(id);
const canvas = $("sky-canvas");
const reticle = $("star-reticle");
const tetherSvg = $("card-tether");
const tetherLine = $("card-tether-line");

const hudTop = $("hud-top");
const hudBottom = $("hud-bottom");
const hudHint = $("hud-hint");
const brandTitle = $("brand-title");
const brandMeta = $("brand-meta");

const btnOtd = $("btn-otd");
const otdBadge = $("otd-dot");
const btnHeart = $("btn-heart");
const btnSurprise = $("btn-surprise");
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
const introTitle = $("intro-title");
const introSubtitle = $("intro-subtitle");
const btnEnter = $("btn-enter");
const introError = $("intro-error");

const starCard = $("star-card");
const starCardClose = $("star-card-close");
const starCardMedia = $("star-card-media");
const starCardImg = $("star-card-img");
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
const lbDate = $("lb-date");
const lbTime = $("lb-time");
const lbIndex = $("lb-index");

const letterModal = $("letter-modal");
const letterBackdrop = $("letter-backdrop");
const letterClose = $("letter-close");
const letterEyebrow = $("letter-eyebrow");
const letterTitle = $("letter-title");
const letterBody = $("letter-body");
const letterSignoff = $("letter-signoff");

const toastEl = $("toast");

// App state
let items = [];
let engine = null;
let audio = null;
const cache = new MediaCache(320, 28);

let isCoarse = window.matchMedia("(pointer: coarse)").matches;
let entered = false;
let hintFaded = false;

let activeCard = null; // { type: 'star'|'north', index, pinned: boolean }
let lightboxIdx = -1;
let lbToken = 0;
let slideshowTimer = null;
let activeYear = 0;
let otdIndices = [];
let otdCursor = 0;
let toastTimer = null;
let cardHoverGrace = null;
let lastCardAnchor = { x: 0, y: 0 };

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
  document.title = SITE_CONFIG.title;
  brandTitle.textContent = SITE_CONFIG.title;
  introTitle.textContent = SITE_CONFIG.title;
  introSubtitle.textContent = SITE_CONFIG.introSubtitle;
  btnEnter.querySelector("span").textContent = SITE_CONFIG.enterButtonLabel;

  northCardTitle.textContent = SITE_CONFIG.northStar.hoverTitle;
  northCardSub.textContent = SITE_CONFIG.northStar.hoverSubtitle;

  letterEyebrow.textContent = SITE_CONFIG.northStar.eyebrow;
  letterTitle.textContent = SITE_CONFIG.northStar.title;
  letterBody.innerHTML = "";
  for (const para of SITE_CONFIG.northStar.paragraphs) {
    const p = document.createElement("p");
    p.textContent = para;
    letterBody.appendChild(p);
  }
  letterSignoff.textContent = SITE_CONFIG.northStar.signoff;
  hudHint.textContent = isCoarse ? SITE_CONFIG.hints.mobile : SITE_CONFIG.hints.desktop;
}

function buildYearPills() {
  const counts = new Map();
  for (const it of items) {
    if (!it.t) continue;
    const y = new Date(it.t).getFullYear();
    counts.set(y, (counts.get(y) || 0) + 1);
  }
  const years = [...counts.keys()].sort((a, b) => a - b);
  yearFilterEl.innerHTML = "";

  const makePill = (year, label) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "year-pill" + (year === activeYear ? " is-active" : "");
    btn.textContent = label;
    btn.addEventListener("click", () => {
      activeYear = year;
      engine?.setYearFilter(year);
      for (const el of yearFilterEl.children) el.classList.remove("is-active");
      btn.classList.add("is-active");
      hideCard();
      showToast(year === 0 ? `Showing all ${items.length.toLocaleString()} stars` : `${year} · ${counts.get(year).toLocaleString()} memories`, 2200);
      warmVisibleStars();
    });
    return btn;
  };

  yearFilterEl.appendChild(makePill(0, "All"));
  for (const y of years) {
    yearFilterEl.appendChild(makePill(y, String(y)));
  }
}

function findOnThisDay() {
  const now = new Date();
  const m = now.getMonth();
  const d = now.getDate();
  otdIndices = [];
  for (let i = 0; i < items.length; i++) {
    if (!items[i].t) continue;
    const dt = new Date(items[i].t);
    if (dt.getMonth() === m && dt.getDate() === d) {
      otdIndices.push(i);
    }
  }
  if (otdIndices.length > 0) {
    btnOtd.hidden = false;
    btnOtd.title = `On this day (${otdIndices.length} ${otdIndices.length === 1 ? "memory" : "memories"})`;
    otdBadge.title = `${otdIndices.length} memories on this day`;
  }
}

function warmVisibleStars() {
  if (!engine) return;
  const idxs = engine.getVisiblePriorityIndices(42);
  const pairs = idxs.map((i) => ({
    url: previewUrl(items[i]),
    fallback: previewFallbackUrl(items[i]),
  }));
  cache.enqueueWarm(pairs);
}

// ---------- Floating On-Screen Star Card (Anchored right next to the star!) ----------
function positionCardAtStar(el, sx, sy, drawTether = true) {
  const pad = 12;
  const topSafe = window.innerWidth <= 480 ? 58 : 70;
  const botSafe = 76;
  const gap = 22;

  const rect = el.getBoundingClientRect();
  const cw = rect.width || 192;
  const ch = rect.height || 262;

  // Prefer right side of the star; flip left if tight; center horizontally if portrait narrow
  let x = sx + gap;
  let y = sy - ch * 0.48;

  if (x + cw + pad > window.innerWidth) {
    if (sx - cw - gap >= pad) {
      x = sx - cw - gap;
    } else {
      // Narrow phone screen where star is near center: place right above or below the star (still right on screen!)
      x = clamp(sx - cw * 0.5, pad, Math.max(pad, window.innerWidth - cw - pad));
      if (sy - ch - gap >= topSafe) {
        y = sy - ch - gap;
      } else {
        y = Math.min(window.innerHeight - ch - botSafe, sy + gap);
      }
    }
  }

  x = clamp(x, pad, Math.max(pad, window.innerWidth - cw - pad));
  y = clamp(y, topSafe, Math.max(topSafe, window.innerHeight - ch - botSafe));

  el.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) scale(1)`;
  lastCardAnchor = { x: sx, y: sy };

  if (drawTether) {
    // Draw subtle dotted hairline from star center to nearest point on the card edge
    const cx = clamp(sx, x, x + cw);
    const cy = clamp(sy, y, y + ch);
    tetherLine.setAttribute("x1", sx.toFixed(1));
    tetherLine.setAttribute("y1", sy.toFixed(1));
    tetherLine.setAttribute("x2", cx.toFixed(1));
    tetherLine.setAttribute("y2", cy.toFixed(1));
    tetherSvg.classList.add("is-visible");
  }
}

function updateCardAndReticle() {
  if (!engine || !activeCard) {
    reticle.classList.remove("is-visible", "is-north");
    tetherSvg.classList.remove("is-visible");
    return;
  }

  const isNorth = activeCard.type === "north";
  const proj = isNorth ? engine.projectNorthStar() : engine.projectStar(activeCard.index);
  if (!proj) {
    reticle.classList.remove("is-visible");
    tetherSvg.classList.remove("is-visible");
    return;
  }

  reticle.classList.toggle("is-north", isNorth);
  reticle.classList.add("is-visible");
  reticle.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) scale(${isNorth ? 1.25 : 1})`;

  // Keep card smoothly glued near its star while camera flies/orbits!
  const el = isNorth ? northCard : starCard;
  positionCardAtStar(el, proj.x, proj.y, true);
}

function showStarCard(index, pinned = false) {
  const item = items[index];
  if (!item || !lightbox.hidden || !letterModal.hidden) return;

  clearTimeout(cardHoverGrace);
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
    starCardDate.textContent = formatShortDate(item.t);
    starCardTime.textContent = formatTime(item.t) || (item.v ? "Video" : "");
    starCardIndex.textContent = `#${index + 1}`;

    const pUrl = previewUrl(item);
    const pFb = previewFallbackUrl(item);
    const cached = cache.getPreview(pUrl);

    if (cached && cached.ready) {
      starCardImg.src = cached.src;
      starCardImg.classList.add("is-loaded");
    } else {
      starCardImg.classList.remove("is-loaded");
      let triedFb = false;
      starCardImg.onload = () => {
        if (activeCard?.type === "star" && activeCard.index === index) {
          starCardImg.classList.add("is-loaded");
          cache.loadPreview(pUrl, pFb, "high"); // register in LRU cache from browser disk/mem cache
        }
      };
      starCardImg.onerror = () => {
        if (!triedFb && pFb) {
          triedFb = true;
          starCardImg.src = pFb;
        }
      };
      if ("fetchPriority" in starCardImg) starCardImg.fetchPriority = "high";
      starCardImg.src = pUrl;
    }

    // Predictive full-res preload for instant 0 ms enlarge!
    if (!item.v) {
      cache.loadFull(fullUrl(item), fullFallbackUrl(item), "high");
    }

    // Quietly warm 3 nearest neighbor stars for buttery sweeping
    const neighbors = engine.findNearestNeighbors(index, 3);
    cache.enqueueWarm(
      neighbors.map((ni) => ({
        url: previewUrl(items[ni]),
        fallback: previewFallbackUrl(items[ni]),
      }))
    );
  }

  starCard.classList.add("is-visible");
  starCard.setAttribute("aria-hidden", "false");
  updateCardAndReticle();
}

function showNorthCard(pinned = false) {
  if (!lightbox.hidden || !letterModal.hidden) return;
  clearTimeout(cardHoverGrace);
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
  activeCard = null;
  starCard.classList.remove("is-visible");
  starCard.setAttribute("aria-hidden", "true");
  northCard.classList.remove("is-visible");
  northCard.setAttribute("aria-hidden", "true");
  tetherSvg.classList.remove("is-visible");
  engine?.setHoverState(-1, false);
  if (lightboxIdx < 0 && letterModal.hidden) {
    engine?.setSelectState(-1, false);
  }
  updateCardAndReticle();
}

function handleHover(hit) {
  if (activeCard?.pinned) return; // keep tapped/pinned card open until user dismisses or clicks
  if (!hit) {
    clearTimeout(cardHoverGrace);
    cardHoverGrace = setTimeout(() => {
      if (!activeCard?.pinned) hideCard();
    }, 110);
    return;
  }
  if (hit.type === "north") showNorthCard(false);
  else showStarCard(hit.index, false);
}

// ---------- Enlarged Lightbox ----------
function openLightbox(idx) {
  if (idx < 0 || idx >= items.length) return;
  lightboxIdx = idx;
  hideCard();
  cache.setWarmPaused(true); // give 100% bandwidth to the active enlarged photo!
  engine?.setSelectState(idx, false);
  engine?.flyToStar(idx, 24);

  lightbox.hidden = false;
  loadLightboxItem(idx);
}

function loadLightboxItem(idx) {
  const item = items[idx];
  if (!item) return;
  const token = ++lbToken;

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
    lbThumb.hidden = true;
    lbFull.hidden = true;
    lbVideo.hidden = false;
    lbVideo.poster = previewUrl(item);

    let triedFb = false;
    lbVideo.oncanplay = () => {
      if (token === lbToken) lbProgress.hidden = true;
    };
    lbVideo.onerror = () => {
      if (token !== lbToken) return;
      if (!triedFb) {
        triedFb = true;
        lbVideo.src = videoUrl(item, true);
        lbVideo.load();
      } else {
        lbProgress.hidden = true;
        lbError.hidden = false;
      }
    };
    lbVideo.src = videoUrl(item, false);
    lbVideo.play().catch(() => {});
    return;
  }

  lbVideo.hidden = true;
  lbThumb.hidden = false;
  lbFull.hidden = false;

  // Frame 1: display cached preview synchronously with zero wait
  const pUrl = previewUrl(item);
  const cachedPrev = cache.getPreview(pUrl);
  lbThumb.src = cachedPrev && cachedPrev.ready ? cachedPrev.src : pUrl;

  // Check if full-res was ALREADY preloaded when card appeared -> 0 ms instant crisp render!
  const fUrl = fullUrl(item);
  const cachedFull = cache.getFull(fUrl);
  if (cachedFull && cachedFull.ready) {
    lbFull.src = cachedFull.src;
    lbFull.classList.add("is-loaded");
    lbProgress.hidden = true;
  } else {
    const fullEntry = cache.loadFull(fUrl, fullFallbackUrl(item), "high");
    fullEntry.promise.then((src) => {
      if (token !== lbToken) return;
      lbProgress.hidden = true;
      if (src) {
        lbFull.src = src;
        lbFull.classList.add("is-loaded");
      } else if (!lbThumb.complete || lbThumb.naturalWidth === 0) {
        lbError.hidden = false;
      }
    });
  }

  // Silently preload next & prev full-res images for instant arrow/swipe travel
  const nextIdx = (idx + 1) % items.length;
  const prevIdx = (idx - 1 + items.length) % items.length;
  for (const ni of [nextIdx, prevIdx]) {
    const nItem = items[ni];
    if (nItem && !nItem.v) {
      cache.loadFull(fullUrl(nItem), fullFallbackUrl(nItem), "low");
    }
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
  if (slideshowTimer) {
    stopSlideshow();
  } else {
    lbPlay.setAttribute("aria-pressed", "true");
    slideshowTimer = setInterval(() => {
      if (!lightbox.hidden) stepLightbox(1);
    }, 3800);
  }
}

function stopSlideshow() {
  clearInterval(slideshowTimer);
  slideshowTimer = null;
  lbPlay.setAttribute("aria-pressed", "false");
}

// ---------- North Star Letter Modal ----------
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

// ---------- Jump Actions ----------
function jumpToStarAndShowCard(idx, notice) {
  if (!engine || idx < 0 || idx >= items.length) return;
  engine.flyToStar(idx, 30);
  showStarCard(idx, true);
  if (notice) showToast(notice, 2600);
}

function jumpRandomMemory() {
  const pool = [];
  for (let i = 0; i < items.length; i++) {
    if (!activeYear || (items[i].t && new Date(items[i].t).getFullYear() === activeYear)) {
      pool.push(i);
    }
  }
  if (!pool.length) return;
  const idx = pool[Math.floor(Math.random() * pool.length)];
  jumpToStarAndShowCard(idx);
}

function jumpOnThisDay() {
  if (!otdIndices.length) return;
  const idx = otdIndices[otdCursor % otdIndices.length];
  otdCursor++;
  const yr = new Date(items[idx].t).getFullYear();
  jumpToStarAndShowCard(idx, `On this day · ${yr} (${((otdCursor - 1) % otdIndices.length) + 1}/${otdIndices.length})`);
}

function toggleHeartDive() {
  if (!engine) return;
  hideCard();
  if (engine.isNearHeart()) {
    engine.resetView();
  } else {
    engine.diveToHeart();
    showToast("You reached the heart of the sky ♥", 2800);
  }
}

// ---------- Depth Rail Interaction ----------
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
  const t = clamp((clientY - r.top) / Math.max(1, r.height), 0, 1);
  engine?.setDepthProgress(t);
}
depthTrack.addEventListener("pointerdown", (e) => {
  draggingDepth = true;
  depthTrack.setPointerCapture(e.pointerId);
  scrubDepth(e.clientY);
});
depthTrack.addEventListener("pointermove", (e) => {
  if (draggingDepth) scrubDepth(e.clientY);
});
depthTrack.addEventListener("pointerup", () => { draggingDepth = false; });
depthTopBtn.addEventListener("click", () => { hideCard(); engine?.resetView(); });
depthBottomBtn.addEventListener("click", () => { hideCard(); engine?.diveToHeart(); });

// ---------- Wire Card & UI Events ----------
starCard.addEventListener("pointerenter", () => clearTimeout(cardHoverGrace));
starCard.addEventListener("pointerleave", () => {
  if (!activeCard?.pinned && !isCoarse) {
    cardHoverGrace = setTimeout(() => {
      if (!activeCard?.pinned) hideCard();
    }, 120);
  }
});
starCard.addEventListener("click", (e) => {
  if (e.target.closest("#star-card-close")) return;
  if (activeCard?.type === "star") {
    openLightbox(activeCard.index);
  }
});
starCardClose.addEventListener("click", (e) => {
  e.stopPropagation();
  hideCard();
});

northCard.addEventListener("pointerenter", () => clearTimeout(cardHoverGrace));
northCard.addEventListener("pointerleave", () => {
  if (!activeCard?.pinned && !isCoarse) {
    cardHoverGrace = setTimeout(() => {
      if (!activeCard?.pinned) hideCard();
    }, 120);
  }
});
northCard.addEventListener("click", () => openLetter());

btnEnter.addEventListener("click", () => {
  entered = true;
  introOverlay.classList.add("is-dismissed");
  hudTop.classList.remove("is-hidden");
  hudBottom.classList.remove("is-hidden");
  depthRail.classList.remove("is-hidden");
  engine?.enterSky();
  setTimeout(warmVisibleStars, 600);
});

btnOtd.addEventListener("click", jumpOnThisDay);
btnHeart.addEventListener("click", toggleHeartDive);
btnSurprise.addEventListener("click", jumpRandomMemory);
btnReset.addEventListener("click", () => {
  hideCard();
  engine?.resetView();
});

btnAudio.addEventListener("click", async () => {
  if (!audio) return;
  const playing = await audio.toggle();
  btnAudio.setAttribute("aria-pressed", String(playing));
  if (playing && audio.mode === "synth") {
    showToast("Playing ambient starlight · drop music.mp3 to use your own song", 3600);
  }
});

lbPlay.addEventListener("click", toggleSlideshow);
lbClose.addEventListener("click", closeLightbox);
lbBackdrop.addEventListener("click", closeLightbox);
lbPrev.addEventListener("click", () => stepLightbox(-1));
lbNext.addEventListener("click", () => stepLightbox(1));
lbRetry.addEventListener("click", () => {
  if (lightboxIdx >= 0) loadLightboxItem(lightboxIdx);
});

letterClose.addEventListener("click", closeLetter);
letterBackdrop.addEventListener("click", closeLetter);

// Swipe inside enlarged lightbox
let swipeX = 0, swipeY = 0;
lbFrame.addEventListener("touchstart", (e) => {
  if (e.touches.length !== 1) return;
  swipeX = e.touches[0].clientX;
  swipeY = e.touches[0].clientY;
}, { passive: true });
lbFrame.addEventListener("touchend", (e) => {
  if (e.changedTouches.length !== 1 || lightbox.hidden) return;
  const dx = e.changedTouches[0].clientX - swipeX;
  const dy = e.changedTouches[0].clientY - swipeY;
  if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    stepLightbox(dx < 0 ? 1 : -1);
  }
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
    else if (e.key === " ") {
      e.preventDefault();
      toggleSlideshow();
    }
    return;
  }
  const k = e.key.toLowerCase();
  if (k === "r") { hideCard(); engine?.resetView(); }
  else if (k === "h") toggleHeartDive();
  else if (k === "s") jumpRandomMemory();
  else if (k === "m") btnAudio.click();
});

// ---------- Boot ----------
async function init() {
  hydrateConfig();
  audio = new AmbientAudio(SITE_CONFIG.musicUrl, showToast);

  try {
    const res = await fetch(SITE_CONFIG.photosJsonUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    items = await res.json();
    if (!Array.isArray(items) || items.length === 0) {
      throw new Error("No memories found in photos.json");
    }
  } catch (err) {
    introError.hidden = false;
    introError.textContent = `Could not load memories (${err.message}).`;
    brandMeta.textContent = "Failed to load album";
    btnEnter.disabled = true;
    return;
  }

  const times = items.map((x) => x.t).filter(Boolean);
  let metaText = `${items.length.toLocaleString()} stars`;
  if (times.length) {
    const minY = new Date(Math.min(...times)).getFullYear();
    const maxY = new Date(Math.max(...times)).getFullYear();
    metaText += minY === maxY ? ` · ${minY}` : ` · ${minY}–${maxY}`;
  }
  brandMeta.textContent = metaText;
  introSubtitle.textContent = `${items.length.toLocaleString()} stars across one sky — and a secret at the heart.`;

  buildYearPills();
  findOnThisDay();

  try {
    engine = new SkyEngine(canvas, items, {
      onHover: (hit) => handleHover(hit),
      onClick: (hit, isTouch) => {
        if (hit.type === "north") {
          if (isTouch && activeCard?.type !== "north") {
            showNorthCard(true);
          } else {
            openLetter();
          }
          return;
        }
        // Tapping a star on phone pops up the floating card RIGHT next to the star!
        // Tapping the same star again OR tapping the card enlarges it!
        if (isTouch) {
          if (activeCard?.type === "star" && activeCard.index === hit.index) {
            openLightbox(hit.index);
          } else {
            showStarCard(hit.index, true);
          }
        } else {
          openLightbox(hit.index);
        }
      },
      onEmptyClick: () => {
        hideCard();
      },
      onInteract: () => {
        if (!hintFaded) {
          hintFaded = true;
          setTimeout(() => hudHint.classList.add("is-hidden"), 2800);
        }
      },
      onDepthChange: (progress, heartReveal) => {
        updateDepthUI(progress, heartReveal);
      },
      onFrame: () => {
        updateCardAndReticle();
      },
    });
  } catch (err) {
    introError.hidden = false;
    introError.textContent = err.message;
    btnEnter.disabled = true;
  }
}

init();
