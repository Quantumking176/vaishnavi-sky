# Vaishnavi's Sky ✦

**Live Site:** https://quantumking176.github.io/vaishnavi-sky/

An interactive 3D night sky containing **1,405 real memories** (1,325 photos & 80 videos) from Vaishnavi's Google Photos album — built with zero dependencies (WebGL + GLSL shaders with automatic Canvas 2D fallback) so it runs smoothly on both PC and phone.

## Features
- **Moonlit Opening Scene & Warp Transition:** Opens on a custom painted moonlit mountain scene (dedicated **16:9 desktop** and **9:16 mobile** WebP artwork) with animated twinkling stars, drifting fireflies, a breathing moon halo, flickering lantern light, and occasional shooting stars. Clicking **Enter the sky** smoothly zooms upward past the landscape with radial warp streaks directly into the live 3D Milky Way.
- **Realistic Milky Way & Star Clusters:** Sweeping diagonal galactic band with warm golden core bulge, dark dust rift lanes, open & globular star clusters (Pleiades-style sapphire cluster, warm golden globular cluster, rose star-forming cloud), and 4,500+ stars with blackbody star temperatures.
- **Continuous Meteor Showers:** Realistic sporadic meteors, bright ionized fireballs, and periodic multi-meteor shower bursts radiating naturally across the sky.
- **Full Sky + Hidden Heart Inside:** Zoom deep into the center of the sky (or use the **♥** button / right-edge **Sky → ♥** depth rail) to reveal a delicate 3D heart woven from 506 rose-gold/champagne memory stars and a smooth whisper constellation outline.
- **On-Screen Floating Star Card:** Hover (PC) or tap (phone) any star to pop up a floating photo card right beside the star with a dotted hairline tether, **date**, and **time**. Click/tap the card (or tap the same star again) to enlarge it to full resolution with instant predictive preloading, arrow/swipe navigation, and slideshow playback (`Space`).
- **The North Star:** One radiant Polaris-style golden beacon crowning the heart — click/tap it to open your personal love letter.
- **Year Filter (`All · 2024 · 2025 · 2026`):** Dim non-matching stars to revisit any chapter.
- **Ambient Music Toggle:** Plays `./music.mp3` if you drop one in this folder, or a gentle synthesized cosmic pad otherwise.

## Personalizing
Edit [src/config.js](./src/config.js) to update the title, intro subtitle, or the North Star love letter.
Drop any MP3 file at `music.mp3` in the root folder to replace the ambient synth pad.

## Refreshing Photos From Google Photos
```bash
python3 scripts/sync_album.py
```
This re-syncs `data/photos.json` from the shared album link.
