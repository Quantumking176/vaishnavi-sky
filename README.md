# Vaishnavi's Sky ✦

An interactive 3D night sky containing **1,405 real memories** (1,325 photos & 80 videos) from Vaishnavi's Google Photos album — built with zero dependencies using pure WebGL + GLSL shaders so it stays smooth on both PC and phone.

## What's Inside
- **Secret 3D Heart Inside a Spiral Galaxy:** Zoom out to see a glowing rose-gold/champagne 3D heart nestled inside a sweeping 3-arm spiral galaxy.
- **Hover vs. Click Polaroid Experience:**
  - **PC:** Hover near any star (generous magnetic radius) for an instant floating aspect-ratio-matched polaroid preview (`=w480-rw` WebP + neighbor pre-warming + LRU cache). Click to open full resolution (`=w1600-rw` or playable MP4 video) and use `←` / `→` arrow keys to fly smoothly from star to star.
  - **Phone:** Swipe to orbit, pinch to zoom, tap a star for a bottom quick-preview sheet, tap **View** (or tap the same star again) for full screen, and swipe left/right between memories.
- **The North Star:** One radiant golden star crowning the top of the heart — click/tap it to open your personal love letter.
- **Ambient Mood:** Procedural camera-anchored deep-space nebula, 2,600 twinkling Milky Way background stars, occasional shooting stars, and a music toggle (plays `./music.mp3` if present, or a soft synthesized cosmic ambient pad until you add one).

## Quick Personalization
Open `src/config.js` to edit:
- `title`, `herName`, `introSubtitle`
- `northStar.paragraphs` and `northStar.signoff` (your love letter)

### Adding Music Later
Drop any MP3 file into this folder named **`music.mp3`** (`star-sky/music.mp3`). The corner music toggle detects it automatically and fades it in/out smoothly.

### Updating Photos When You Add More to the Album
Run:
```bash
python3 scripts/sync_album.py
```
This re-syncs `data/photos.json` from the shared Google Photos album link.

## Running Locally
Because ES modules and `fetch("./data/photos.json")` require HTTP (not `file://`), start a tiny local server from inside this folder:
```bash
python3 -m http.server 8080
```
Then open `http://localhost:8080` in your browser.

## Free Hosting (Send Her a Private Link!)
There is **no build step** needed — upload the whole `star-sky` folder directly to:
- **Cloudflare Pages** (Drag & drop or connect GitHub)
- **Vercel** or **Netlify** (Set output directory to `.` and build command empty)

> **Note:** Google Photos direct links (`lh3.googleusercontent.com/pw/...`) depend on the album's link sharing staying enabled. If you ever want permanent self-hosted URLs later (e.g., Cloudflare R2), just replace the URLs in `data/photos.json` — zero code changes required.
