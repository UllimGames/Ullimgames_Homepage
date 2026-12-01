"""Turns the Gemini pictures into web-ready art for the wish tree.

Put the originals in play/christmas-zone/art/raw/ (names are in docs/wish-tree-art-prompts.md), then run:
    python tools/art/process_wish_art.py

What it does
  bg-wide / bg-tall          → resized .webp backgrounds
  bg-wide-depth / -tall-depth→ grayscale depth maps, resized to match their background exactly
  tree                       → magenta removed, trimmed, transparent .webp
  props-sheet (2x2)          → sleigh, globe, gift, gift-2   (cut by grid cell)
  art-sheet (4x4)            → 16 candidates in art/candidates/, the 8 picked ones become art-0 … art-7
  seal-sheet (4x4)           → 16 candidates, the 6 picked ones become seal-0 … seal-5
  paper-sheet (3x2, white)   → paper-0 … paper-5
Which candidates are used is set in play/christmas-zone/art/picks.json (made with defaults on first run).
Open play/christmas-zone/art/candidates/index.html to see the numbered candidates.
Every picture is first cleaned of the Gemini sparkle mark (bottom-right corner) when one is found.
Missing files are skipped, so pictures can be added one by one.
"""
import json
import time
from collections import deque
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "play" / "christmas-zone" / "art" / "raw"
OUT = ROOT / "play" / "christmas-zone" / "art"
CAND = OUT / "candidates"
PICKS = OUT / "picks.json"

DEFAULT_PICKS = {"art": [0, 1, 2, 3, 4, 5, 6, 7], "seal": [0, 5, 9, 12, 13, 14]}
PROPS = [("sleigh", 760, 440), ("globe", 380, 380), ("gift", 180, 180), ("gift-2", 180, 180)]


def find(name):
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        path = RAW / (name + ext)
        if path.exists():
            return path
    return None


# ---------- Gemini mark removal ----------

def _star(size):
    """The 4-point sparkle Gemini puts in the corner, as a soft template."""
    t = np.zeros((size, size), np.float32)
    c = size / 2
    pts = []
    for k in range(8):
        ang = np.pi / 4 * k - np.pi / 2
        r = c * 0.95 if k % 2 == 0 else c * 0.22
        pts.append((c + r * np.cos(ang), c + r * np.sin(ang)))
    cv2.fillPoly(t, [np.array(pts, np.int32)], 1.0)
    return t, pts


def remove_mark(img, min_score=0.45):
    """Finds the sparkle near the bottom-right corner and paints it out (inpainting).
    Returns the image unchanged when no mark is found."""
    rgb = np.asarray(img.convert("RGB"))
    h, w = rgb.shape[:2]
    # Gemini puts the mark about 120 px in from the bottom-right corner of a ~1K picture.
    # Upscaled pictures (e.g. Photoshop 2x) carry a bigger mark further in, so everything scales.
    k = max(1.0, max(w, h) / 1376.0)
    x0, y0 = max(0, w - int(200 * k)), max(0, h - int(200 * k))
    win = rgb[y0:h - int(40 * k), x0:w - int(40 * k)].mean(axis=2).astype(np.uint8)
    blur = int(41 * k) | 1
    diff = win.astype(np.float32) - cv2.medianBlur(win, blur).astype(np.float32)
    best = (0.0, None, None)
    for size in [int(s * k) for s in (32, 38, 44, 50, 56, 64)]:
        tmpl, _ = _star(size)
        tmpl = cv2.GaussianBlur(tmpl, (5, 5), 0) * 40
        if tmpl.shape[0] >= diff.shape[0] or tmpl.shape[1] >= diff.shape[1]:
            continue
        score = cv2.matchTemplate(diff, tmpl, cv2.TM_CCORR_NORMED)
        _, top, _, loc = cv2.minMaxLoc(score)
        if top > best[0]:
            best = (top, (x0 + loc[0], y0 + loc[1]), size)
    if best[0] < min_score:
        return img
    (left, top), size = best[1], best[2]
    grow = int(size * 0.3)
    _, pts = _star(size + grow * 2)
    mask = np.zeros((h, w), np.uint8)
    cv2.fillPoly(mask, [np.array([(left - grow + x, top - grow + y) for x, y in pts], np.int32)], 255)
    mask = cv2.dilate(mask, np.ones((int(5 * k) | 1,) * 2, np.uint8))
    fixed = cv2.inpaint(np.ascontiguousarray(rgb), mask, int(7 * k), cv2.INPAINT_TELEA)
    print("  mark removed at", (left + size // 2, top + size // 2), "score %.2f" % best[0])
    return Image.fromarray(fixed)


def open_clean(path):
    return remove_mark(Image.open(path))


def save(img, name, quality=84, folder=None):
    folder = folder or OUT
    folder.mkdir(parents=True, exist_ok=True)
    img.save(folder / (name + ".webp"), "WEBP", quality=quality, method=6)
    print("  ->", folder.name + "/" + name + ".webp", img.size)


def fit(img, max_w, max_h):
    img = img.copy()
    img.thumbnail((max_w, max_h), Image.LANCZOS)
    return img


def key_out(img):
    """Magenta → transparent, with soft edges and the pink fringe removed."""
    rgb = np.asarray(img.convert("RGB")).astype(np.float32)
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    magenta = np.minimum(r, b) - g          # how "magenta" a pixel is
    alpha = np.clip(1.0 - (magenta - 60.0) / (170.0 - 60.0), 0.0, 1.0)
    # Edge pixels are a mix of the object and the magenta behind it. Take the magenta back out
    # ("un-mixing"), using the real backdrop colour measured from the picture.
    back = rgb[alpha < 0.02]
    key = np.median(back, axis=0) if len(back) > 100 else np.array([255.0, 0.0, 255.0])
    a = np.clip(alpha, 0.05, 1.0)[..., None]
    edge = (alpha > 0.0) & (alpha < 1.0)
    rgb[edge] = np.clip((rgb[edge] - (1 - a[edge]) * key) / a[edge], 0, 255)
    # Then remove any pink cast left on solid parts and through glass. Reds (low blue) are untouched.
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    spill = np.clip(np.minimum(r, b) - g - 12, 0, None)
    rgb[..., 0] = np.clip(r - spill, 0, 255)
    rgb[..., 2] = np.clip(b - spill, 0, 255)
    return Image.fromarray(np.dstack([rgb, alpha * 255.0]).astype(np.uint8), "RGBA")


def trim(img, pad=6):
    alpha = np.asarray(img)[..., 3]
    ys, xs = np.where(alpha > 12)
    if not len(xs):
        return img
    x0, x1 = max(0, xs.min() - pad), min(img.width, xs.max() + pad + 1)
    y0, y1 = max(0, ys.min() - pad), min(img.height, ys.max() + pad + 1)
    return img.crop((x0, y0, x1, y1))


def blobs(mask, count, scale=6, min_share=0.002):
    """Finds the `count` biggest separate shapes in a mask. Boxes come back in reading order.
    Tiny specks (a corner watermark, stray sparkles) are ignored."""
    small = mask[::scale, ::scale]
    h, w = small.shape
    seen = np.zeros_like(small, dtype=bool)
    found = []
    for y in range(h):
        for x in range(w):
            if not small[y, x] or seen[y, x]:
                continue
            queue = deque([(y, x)])
            seen[y, x] = True
            y0 = y1 = y
            x0 = x1 = x
            size = 0
            while queue:
                cy, cx = queue.popleft()
                size += 1
                y0, y1, x0, x1 = min(y0, cy), max(y1, cy), min(x0, cx), max(x1, cx)
                for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                    if 0 <= ny < h and 0 <= nx < w and small[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        queue.append((ny, nx))
            if size >= h * w * min_share:
                found.append((size, (x0 * scale, y0 * scale, (x1 + 1) * scale, (y1 + 1) * scale)))
    found.sort(reverse=True)
    boxes = [box for _, box in found[:count]]
    if len(boxes) < count:
        print("  ! found only %d of %d pieces" % (len(boxes), count))
    if boxes:
        row_h = max(b[3] - b[1] for b in boxes) * 0.5
        boxes.sort(key=lambda b: (round(b[1] / row_h), b[0]))
    return boxes


def keep_main(piece, min_share=0.004):
    """Inside one grid cell: drop specks (marks, stray sparkles) but keep every real part,
    even thin ones like reins or a candle flame that are not touching the main body."""
    rgba = np.asarray(piece).copy()
    solid = (rgba[..., 3] > 40).astype(np.uint8)
    num, labels, stats, _ = cv2.connectedComponentsWithStats(solid)
    if num <= 1:
        return piece
    biggest = stats[1:, cv2.CC_STAT_AREA].max()
    limit = max(solid.size * min_share, biggest * 0.01)
    drop = [i for i in range(1, num) if stats[i, cv2.CC_STAT_AREA] < limit]
    if drop:
        rgba[np.isin(labels, drop), 3] = 0
    return trim(Image.fromarray(rgba, "RGBA"))


def pieces(name, cols, rows):
    """Keyed cut-outs from a magenta sheet, one per grid cell, in reading order."""
    path = find(name)
    if not path:
        return None
    print(name)
    keyed = key_out(open_clean(path))
    w, h = keyed.size
    out = []
    for r in range(rows):
        for c in range(cols):
            cell = keyed.crop((c * w // cols, r * h // rows, (c + 1) * w // cols, (r + 1) * h // rows))
            out.append(keep_main(cell))
    return out


def sweeper_strip(name="sweeper-sheet", height=360):
    """The 4 sweeper poses side by side in ONE strip of equal cells, aligned so the body stays put
    when the page flips between frames: feet on the same line, torso centred in each cell."""
    found = pieces(name, 2, 2)
    if not found:
        return
    tallest = max(p.size[1] for p in found)
    k = height / tallest
    frames, anchors = [], []
    for p in found:
        p = p.resize((max(1, round(p.size[0] * k)), max(1, round(p.size[1] * k))), Image.LANCZOS)
        a = np.asarray(p)[..., 3] > 40
        top = a[: int(a.shape[0] * 0.5)]                    # head and torso: the part that should not jump
        cols = np.where(top.any(axis=0))[0]
        cx = int(np.average(np.arange(top.shape[1]), weights=top.sum(axis=0))) if cols.size else p.size[0] // 2
        frames.append(p)
        anchors.append(cx)
    half = max(max(cx, f.size[0] - cx) for f, cx in zip(frames, anchors)) + 4
    cell_w, cell_h = half * 2, height + 4
    strip = Image.new("RGBA", (cell_w * len(frames), cell_h), (0, 0, 0, 0))
    for i, (f, cx) in enumerate(zip(frames, anchors)):
        strip.paste(f, (i * cell_w + half - cx, cell_h - 2 - f.size[1]), f)
    save(strip, "sweeper", quality=88)
    print("  frames:", len(frames), "cell", cell_w, "x", cell_h)


def load_picks():
    picks = dict(DEFAULT_PICKS)
    if PICKS.exists():
        try:
            picks.update(json.loads(PICKS.read_text(encoding="utf-8")))
        except ValueError:
            print("  ! picks.json is broken, using defaults")
    else:
        PICKS.write_text(json.dumps(DEFAULT_PICKS, indent=1), encoding="utf-8")
    return picks


def candidates(name, prefix, grid, keep, size, picks):
    found = pieces(name, *grid)
    if found is None:
        return
    for i, piece in enumerate(found):
        save(fit(piece, size, size), "%s-%02d" % (prefix, i), quality=88, folder=CAND)
    chosen = picks.get(prefix, list(range(keep)))[:keep]
    for slot, index in enumerate(chosen):
        if index < len(found):
            save(fit(found[index], size, size), "%s-%d" % (prefix, slot), quality=88)


def props(picks):
    found = pieces("props-sheet", 2, 2)
    if found is None:
        return
    for piece, (name, w, h) in zip(found, PROPS):
        save(fit(piece, w, h), name, quality=88)


def cut_papers(name, count, size):
    path = find(name)
    if not path:
        return
    print(name)
    img = open_clean(path).convert("RGB")
    mask = np.asarray(img).astype(np.int16).min(axis=2) < 236  # anything that is not white gutter
    for i, (x0, y0, x1, y1) in enumerate(blobs(mask, count, min_share=0.02)):
        ix, iy = int((x1 - x0) * 0.025), int((y1 - y0) * 0.025)
        piece = img.crop((x0 + ix, y0 + iy, x1 - ix, y1 - iy))
        ratio = 0.75  # cards are portrait 3:4
        w, h = piece.size
        if w / h > ratio:
            nw = int(h * ratio)
            piece = piece.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
        else:
            nh = int(w / ratio)
            piece = piece.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))
        save(piece.resize((size, int(size / ratio)), Image.LANCZOS), "paper-%d" % i, quality=80)


def single(name, max_w, max_h):
    path = find(name)
    if not path:
        return
    print(name)
    keyed = keep_main(key_out(open_clean(path)))   # drops the corner mark and specks
    save(fit(keyed, max_w, max_h), name, quality=88)


def background(name, max_w, max_h):
    # An upscaled copy (<name>-2x.png, made in Photoshop) wins over the original.
    # It is made from an already-cleaned picture, so mark removal is skipped
    # (on a clean picture the search would "find" and smear something else).
    up = find(name + "-2x")
    path = up or find(name)
    if not path:
        return None
    print(name, "(2x)" if up else "")
    src = Image.open(path) if up else open_clean(path)
    img = fit(src.convert("RGB"), max_w, max_h)
    save(img, name, quality=80)
    return img.size


def depth(name, size):
    """Depth map, stretched to exactly the same pixel size as its background."""
    path = find(name)
    if not path or not size:
        return
    print(name)
    img = open_clean(path).convert("L").resize(size, Image.LANCZOS)
    # The lower part of the picture is always near the camera. Gemini sometimes paints
    # foreground objects there black (= far away); turn those into near.
    # Only dark areas that touch the bottom edge are fixed; far-away gaps in the middle stay dark.
    d = np.asarray(img).copy()
    dark = (d < 70).astype(np.uint8)
    num, labels, stats, _ = cv2.connectedComponentsWithStats(dark)
    bottom = set(np.unique(labels[-1])) - {0}
    for i in bottom:
        d[labels == i] = 245
    img = Image.fromarray(cv2.GaussianBlur(d, (5, 5), 0))
    save(img.convert("RGB"), name, quality=85)


def contact_sheet():
    """art/candidates/index.html: numbered candidates, to choose which ones go into picks.json."""
    files = sorted(CAND.glob("*.webp")) if CAND.exists() else []
    if not files:
        return
    cells = "".join(
        '<figure><img src="%s"><figcaption>%s</figcaption></figure>' % (f.name, f.stem) for f in files)
    CAND.joinpath("index.html").write_text(
        "<!DOCTYPE html><meta charset='utf-8'><title>candidates</title>"
        "<style>body{background:#1b2a4a;color:#fff;font:14px sans-serif;display:flex;flex-wrap:wrap;gap:12px;padding:16px}"
        "figure{margin:0;background:#26375e;padding:8px;border-radius:8px;text-align:center}"
        "img{width:140px;height:140px;object-fit:contain}</style>" + cells, encoding="utf-8")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    RAW.mkdir(parents=True, exist_ok=True)
    picks = load_picks()
    wide = background("bg-wide", 2752, 1536)
    tall = background("bg-tall", 1536, 2752)
    depth("bg-wide-depth", wide)
    depth("bg-tall-depth", tall)
    single("tree", 900, 1200)
    single("tree-giant", 900, 1600)   # the big town-square tree that stands in the street
    single("broom", 300, 640)
    sweeper_strip()
    props(picks)
    candidates("art-sheet", "art", (4, 4), 8, 360, picks)
    candidates("seal-sheet", "seal", (4, 4), 6, 160, picks)
    cut_papers("paper-sheet", 6, 480)
    contact_sheet()
    # The page reads this list, so it only asks for pictures that exist.
    names = sorted(f.stem for f in OUT.glob("*.webp"))
    (OUT / "manifest.json").write_text(json.dumps({"version": int(time.time()), "files": names}, indent=1), encoding="utf-8")
    print("done. %d files in %s" % (len(names), OUT))


if __name__ == "__main__":
    main()
