#!/usr/bin/env python3
"""
Refresh data/photos.json directly from a shared Google Photos album link.
Usage:
    python3 scripts/sync_album.py
    python3 scripts/sync_album.py "https://photos.app.goo.gl/YOUR_LINK"
"""

import json
import os
import re
import sys
import urllib.parse
import urllib.request

DEFAULT_ALBUM_URL = "https://photos.app.goo.gl/m9ZnS84viknwPL1X9"
UA = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)


def fetch_html(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return resp.geturl(), resp.read().decode("utf-8", errors="replace")


def fetch_page(album_id: str, key: str, f_sid: str, bl: str, cursor: str):
    rpc_id = "snAcKc"
    inner = json.dumps([album_id, cursor, None, key])
    f_req = json.dumps([[[rpc_id, inner, None, "generic"]]])
    params = {
        "rpcids": rpc_id,
        "source-path": f"/share/{album_id}",
        "f.sid": f_sid,
        "bl": bl,
        "hl": "en",
        "soc-app": "165",
        "soc-platform": "1",
        "soc-device": "1",
        "_reqid": "100000",
        "rt": "c",
    }
    url = "https://photos.google.com/_/PhotosUi/data/batchexecute?" + urllib.parse.urlencode(params)
    body = urllib.parse.urlencode({"f.req": f_req}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
            "User-Agent": UA,
            "Referer": f"https://photos.google.com/share/{album_id}?key={key}",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=25) as resp:
        raw = resp.read().decode("utf-8", errors="replace")

    for line in raw.splitlines():
        if '"wrb.fr"' in line and rpc_id in line:
            outer = json.loads(line)
            for entry in outer:
                if isinstance(entry, list) and len(entry) >= 3 and entry[0] == "wrb.fr" and entry[1] == rpc_id:
                    return json.loads(entry[2])
    raise RuntimeError("Unexpected response format from Google Photos.")


def main():
    album_url = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_ALBUM_URL
    print(f"Fetching album: {album_url}")
    final_url, html = fetch_html(album_url)

    m_key = re.search(r"[?&]key=([^&#]+)", final_url)
    if not m_key:
        raise RuntimeError(f"Could not find album key in redirected URL: {final_url}")
    key = m_key.group(1)

    f_sid = re.search(r'"FdrFJe":"([^"]+)"', html).group(1)
    bl = re.search(r'"cfb2h":"([^"]+)"', html).group(1)
    m_ds1 = re.search(r"AF_initDataCallback\(\{key: 'ds:1'[^}]*data:(\[.*?\]), sideChannel:", html, re.S)
    ds1 = json.loads(m_ds1.group(1))

    album_id = ds1[3][0]
    items = list(ds1[1])
    cursor = ds1[2]
    print(f"Page 1: {len(items)} items")

    page = 2
    while cursor and page <= 40:
        res = fetch_page(album_id, key, f_sid, bl, cursor)
        batch = res[1] or []
        next_cursor = res[2] if len(res) > 2 else None
        print(f"Page {page}: {len(batch)} items")
        if not batch:
            break
        items.extend(batch)
        if next_cursor == cursor:
            break
        cursor = next_cursor
        page += 1

    seen = set()
    compact = []
    videos = 0
    for it in items:
        if not isinstance(it, list) or len(it) < 3:
            continue
        pid = it[0]
        if pid in seen:
            continue
        seen.add(pid)
        media = it[1] if isinstance(it[1], list) else []
        url = media[0] if media and isinstance(media[0], str) else None
        if not url:
            continue
        w = int(media[1]) if len(media) > 1 and isinstance(media[1], (int, float)) else 0
        h = int(media[2]) if len(media) > 2 and isinstance(media[2], (int, float)) else 0
        ts = int(it[2]) if isinstance(it[2], (int, float)) else None
        extra = it[9] if len(it) > 9 and isinstance(it[9], dict) else {}
        is_video = "76647426" in extra
        if is_video:
            videos += 1
        entry = {"u": url, "w": w, "h": h, "t": ts}
        if is_video:
            entry["v"] = 1
        compact.append(entry)

    compact.sort(key=lambda x: (x["t"] or 0, x["u"]))

    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_path = os.path.join(root_dir, "data", "photos.json")

    # Preserve existing favorite ("f": 1) flags across album refreshes
    existing_favs = set()
    if os.path.exists(out_path):
        try:
            with open(out_path, "r", encoding="utf-8") as f:
                for old in json.load(f):
                    if old.get("f") and old.get("u"):
                        existing_favs.add(old["u"])
        except Exception:
            pass

    for entry in compact:
        if entry["u"] in existing_favs:
            entry["f"] = 1

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(compact, f, separators=(",", ":"))

    print(f"Saved {len(compact)} items ({len(compact) - videos} photos, {videos} videos, {sum(1 for e in compact if e.get('f'))} favorites) -> {out_path}")


if __name__ == "__main__":
    main()
