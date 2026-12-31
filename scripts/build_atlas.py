#!/usr/bin/env python3
"""
Builds compact WebP thumbnail sprite atlas sheets for all photos in data/photos.json
so hovering any star renders its thumbnail in 0 ms directly from memory with zero
Google Photos network wait!

Layout:
  TILE_SIZE  = 180 px (square smart portrait-cropped WebP from Google Photos)
  GRID       = 16 x 16 = 256 tiles per sheet (2880 x 2880 px)
  OUTPUT     = data/thumbs/sheet_0.webp .. sheet_N.webp
  MAPPING    = deterministic by array index i in data/photos.json:
                 sheet = i // 256
                 slot  = i % 256
                 col   = slot % 16
                 row   = slot // 16
"""
import concurrent.futures
import io
import json
import math
import os
import sys
import time
import urllib.request
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PHOTOS_JSON = os.path.join(ROOT, "data", "photos.json")
OUT_DIR = os.path.join(ROOT, "data", "thumbs")

TILE_SIZE = 180
GRID_COLS = 16
GRID_ROWS = 16
PER_SHEET = GRID_COLS * GRID_ROWS
WORKERS = 24
WEBP_QUALITY = 72
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36"


def fetch_tile(args):
    idx, base_url = args
    # Try smart portrait/face crop (-p) first, then center crop (-c), then bare resize
    suffixes = [
        f"=w{TILE_SIZE}-h{TILE_SIZE}-p-rw",
        f"=w{TILE_SIZE}-h{TILE_SIZE}-c-rw",
        f"=w{TILE_SIZE}-h{TILE_SIZE}-c",
        f"=w{TILE_SIZE}",
    ]
    for suf in suffixes:
        url = base_url + suf
        for attempt in range(2):
            try:
                req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": ""})
                with urllib.request.urlopen(req, timeout=14) as resp:
                    raw = resp.read()
                im = Image.open(io.BytesIO(raw)).convert("RGB")
                w, h = im.size
                if w != TILE_SIZE or h != TILE_SIZE:
                    # Center-crop to exact square before resizing cleanly
                    side = min(w, h)
                    left = (w - side) // 2
                    top = (h - side) // 2
                    im = im.crop((left, top, left + side, top + side)).resize(
                        (TILE_SIZE, TILE_SIZE), Image.Resampling.LANCZOS
                    )
                return idx, im, None
            except Exception as exc:
                if attempt == 0:
                    time.sleep(0.25)
                else:
                    last_err = str(exc)
    return idx, None, last_err


def main():
    t0 = time.time()
    os.makedirs(OUT_DIR, exist_ok=True)
    with open(PHOTOS_JSON, "r", encoding="utf-8") as f:
        items = json.load(f)

    total = len(items)
    sheet_count = math.ceil(total / PER_SHEET)
    print(f"Building {sheet_count} WebP atlas sheets ({TILE_SIZE}px tiles, {GRID_COLS}x{GRID_ROWS}/sheet) for {total} items...", flush=True)

    tiles = {}
    failed = []
    done = 0

    with concurrent.futures.ThreadPoolExecutor(max_workers=WORKERS) as ex:
        tasks = [(i, items[i]["u"]) for i in range(total)]
        for idx, im, err in ex.map(fetch_tile, tasks, chunksize=4):
            done += 1
            if im is not None:
                tiles[idx] = im
            else:
                failed.append((idx, err))
            if done % 100 == 0 or done == total:
                elapsed = time.time() - t0
                print(f"  fetched {done}/{total} (ok={len(tiles)}, fail={len(failed)}) [{elapsed:.1f}s]", flush=True)

    if failed:
        print(f"WARNING: {len(failed)} failed tiles (first 5): {failed[:5]}", flush=True)

    # Remove stale sheets if count shrank
    for fname in os.listdir(OUT_DIR):
        if fname.startswith("sheet_") and fname.endswith(".webp"):
            os.remove(os.path.join(OUT_DIR, fname))

    total_bytes = 0
    for s in range(sheet_count):
        sheet = Image.new("RGB", (GRID_COLS * TILE_SIZE, GRID_ROWS * TILE_SIZE), (10, 12, 26))
        start = s * PER_SHEET
        end = min(total, start + PER_SHEET)
        for i in range(start, end):
            im = tiles.get(i)
            if im is None:
                continue
            slot = i - start
            col = slot % GRID_COLS
            row = slot // GRID_COLS
            sheet.paste(im, (col * TILE_SIZE, row * TILE_SIZE))
        out_path = os.path.join(OUT_DIR, f"sheet_{s}.webp")
        sheet.save(out_path, "WEBP", quality=WEBP_QUALITY, method=4)
        sz = os.path.getsize(out_path)
        total_bytes += sz
        print(f"  saved sheet_{s}.webp ({sz / 1024:.0f} KB)", flush=True)

    meta = {
        "tileSize": TILE_SIZE,
        "cols": GRID_COLS,
        "rows": GRID_ROWS,
        "perSheet": PER_SHEET,
        "sheets": sheet_count,
        "count": total,
        "missing": [idx for idx, _ in failed],
        "version": int(time.time()),
    }
    meta_path = os.path.join(OUT_DIR, "meta.json")
    with open(meta_path, "w", encoding="utf-8") as f:
        json.dump(meta, f, separators=(",", ":"))

    elapsed = time.time() - t0
    print(f"DONE: {len(tiles)}/{total} tiles packed into {sheet_count} sheets = {total_bytes / (1024 * 1024):.2f} MB total [{elapsed:.1f}s]", flush=True)
    return 0 if len(tiles) >= total - 5 else 1


if __name__ == "__main__":
    sys.exit(main())
