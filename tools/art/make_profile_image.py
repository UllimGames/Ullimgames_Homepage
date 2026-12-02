"""Christmas profile pictures for Instagram (and other SNS), made from the Christmas Zone art.

The Ullim mark shows the lit Christmas tree inside, with a gold rim, a gold star above it (the mark
reads like a tree with its star), and snow falling on a Christmas-red or pine-green background.
No text: text is unreadable in a small round profile picture.

Run from the repository root:  python tools/art/make_profile_image.py
Writes images/brand/profile-christmas-red.png, -green.png and -beige.png (1080x1080).
Instagram shows them as a circle, so everything important stays inside the middle 78%.
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "play" / "christmas-zone" / "art"
MARK = ROOT / "images" / "about-mark.webp"
OUTDIR = ROOT / "images" / "brand"
OUT_SIZE = 1080
SIZE = OUT_SIZE * 2        # drawn at 2x, then scaled down: smooth edges on the star and the gold rim
GOLD = (233, 196, 106)
TREE = {"u": 0.63, "v": 0.69, "h": 0.5}   # TREE_SPOT["bg-wide"] in js/wish-scene.js

THEMES = {
    "red":   {"top": (160, 30, 46), "bottom": (88, 14, 26), "snow": (255, 250, 240)},
    "green": {"top": (31, 78, 58), "bottom": (12, 40, 30), "snow": (255, 250, 240)},
    "beige": {"top": (240, 232, 218), "bottom": (226, 214, 196), "snow": (255, 255, 255)},
}


RAW = ART / "raw"


def key_magenta(img):
    """Remove a solid magenta background and un-mix magenta from soft edges."""
    import numpy as np
    a = np.asarray(img.convert("RGB")).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mag = np.minimum(r, b) - g
    alpha = 1.0 - np.clip((mag - 60.0) / (170.0 - 60.0), 0, 1)
    k = np.clip(alpha, 1e-3, 1)[..., None]
    key = np.array([255.0, 0.0, 255.0])
    rgb = np.clip((a - (1 - k) * key) / k, 0, 255)
    # Despill: a pinkish cast is where red AND blue both sit above green; pull them back toward green.
    # Real red ornaments (red high, blue low) and blue sky (blue high, red low) are left alone.
    m = np.minimum(rgb[..., 0], rgb[..., 2])
    spill = np.clip(m - rgb[..., 1], 0, None) * 0.85
    rgb[..., 0] -= spill
    rgb[..., 2] -= spill
    alpha = np.where(mag > 120, 0, alpha)      # leftover pure-magenta specks
    return Image.fromarray(np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8), "RGBA")


def scene_square():
    # Work at the tree's own full resolution (raw tree is 1376 px tall): the street is scaled up to fit
    # the tree instead of the tree being shrunk to the street, so the lights inside the mark stay sharp.
    tree_src = RAW / "tree-giant.png" if (RAW / "tree-giant.png").exists() else ART / "tree-giant.webp"
    bg_src = RAW / "bg-wide-2x.png" if (RAW / "bg-wide-2x.png").exists() else ART / "bg-wide.webp"
    tree = Image.open(tree_src).convert("RGBA")
    if tree_src.suffix == ".png":
        tree = key_magenta(tree)        # the raw AI picture sits on a magenta background
    box = tree.getchannel("A").getbbox()
    if box:
        tree = tree.crop(box)
    bg = Image.open(bg_src).convert("RGBA")
    k = tree.height / (TREE["h"] * bg.height)          # how much the street must grow to match the tree
    bg = bg.resize((int(bg.width * k), int(bg.height * k)), Image.LANCZOS)
    pw, ph = bg.size
    th, tw = tree.height, tree.width
    cx, base = int(TREE["u"] * pw), int(TREE["v"] * ph)
    bg.alpha_composite(tree, (cx - tw // 2, base - th))
    # Tight square on the tree so its lights fill both halves of the mark.
    side = int(th * 0.92)
    left = max(0, min(pw - side, cx - side // 2))
    top = max(0, min(ph - side, base - int(side * 0.97)))
    return bg.crop((left, top, left + side, top + side)).resize((SIZE, SIZE), Image.LANCZOS)


def mark_mask(scale_share=0.66, y_shift=0.06):
    a = Image.open(MARK).convert("RGBA").getchannel("A")
    a = a.crop(a.getbbox())
    target = int(SIZE * scale_share)
    k = target / max(a.width, a.height)
    a = a.resize((int(a.width * k), int(a.height * k)), Image.LANCZOS)
    m = Image.new("L", (SIZE, SIZE), 0)
    x, y = (SIZE - a.width) // 2, (SIZE - a.height) // 2 + int(SIZE * y_shift)
    m.paste(a, (x, y))
    return m, (x, y, a.width, a.height)


def gradient(top, bottom):
    g = Image.new("RGBA", (SIZE, SIZE))
    d = ImageDraw.Draw(g)
    for yy in range(SIZE):
        t = yy / (SIZE - 1)
        d.line([(0, yy), (SIZE, yy)], fill=tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)) + (255,))
    # soft vignette glow in the middle (warm light behind the mark)
    glow = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(glow).ellipse((SIZE * .18, SIZE * .2, SIZE * .82, SIZE * .9), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(240))
    warm = Image.new("RGBA", (SIZE, SIZE), (255, 214, 150, 255))
    warm.putalpha(glow)
    g.alpha_composite(warm)
    return g


def star(cx, cy, r_out, r_in, n=5, rot=-math.pi / 2):
    pts = []
    for i in range(n * 2):
        r = r_out if i % 2 == 0 else r_in
        a = rot + i * math.pi / n
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def snow(img, color, seed, light_bg):
    rnd = random.Random(seed)
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    for _ in range(90):
        x, y = rnd.uniform(0, SIZE), rnd.uniform(0, SIZE)
        r = rnd.choice([2.5, 3, 4, 5, 6, 8]) * 2
        a = rnd.randint(110, 220) if not light_bg else rnd.randint(150, 235)
        d.ellipse((x - r, y - r, x + r, y + r), fill=color + (a,))
    layer = layer.filter(ImageFilter.GaussianBlur(2.4))
    if light_bg:   # white snow needs a faint edge to show on beige
        edge = layer.copy().filter(ImageFilter.GaussianBlur(6))
        shade = Image.new("RGBA", (SIZE, SIZE), (150, 130, 100, 0))
        shade.putalpha(edge.getchannel("A").point(lambda v: v // 3))
        img.alpha_composite(shade)
    img.alpha_composite(layer)


def make(theme_name):
    th = THEMES[theme_name]
    light = theme_name == "beige"
    out = gradient(th["top"], th["bottom"])
    snow(out, th["snow"], 7, light)

    mask, (mx, my, mw, mh) = mark_mask()
    # gold rim: the mark grown by a few pixels, filled gold, with a glow
    rim = mask.filter(ImageFilter.MaxFilter(33))
    glow = rim.filter(ImageFilter.GaussianBlur(44)).point(lambda v: int(v * 0.55))
    glow_layer = Image.new("RGBA", (SIZE, SIZE), (255, 205, 120, 0))
    glow_layer.putalpha(glow)
    out.alpha_composite(glow_layer)
    gold = Image.new("RGBA", (SIZE, SIZE), GOLD + (255,))
    out.paste(gold, (0, 0), rim)

    # the lit tree inside the mark
    out.paste(scene_square(), (0, 0), mask)

    # gold star above the gap of the mark, with a soft glow, so the mark reads like a tree
    cx, cy, r = SIZE / 2, my - SIZE * 0.035, SIZE * 0.07
    star_glow = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(star_glow).polygon(star(cx, cy, r * 1.25, r * 0.55), fill=255)
    star_glow = star_glow.filter(ImageFilter.GaussianBlur(52))
    sg = Image.new("RGBA", (SIZE, SIZE), (255, 225, 150, 0))
    sg.putalpha(star_glow)
    out.alpha_composite(sg)
    d = ImageDraw.Draw(out)
    d.polygon(star(cx, cy, r, r * 0.42), fill=(255, 226, 140, 255), outline=(196, 150, 60, 255), width=8)
    d.polygon(star(cx - r * 0.12, cy - r * 0.12, r * 0.34, r * 0.15), fill=(255, 248, 220, 255))

    OUTDIR.mkdir(parents=True, exist_ok=True)
    path = OUTDIR / ("profile-christmas-%s.png" % theme_name)
    out.convert("RGB").resize((OUT_SIZE, OUT_SIZE), Image.LANCZOS).save(path, optimize=True)
    return path


if __name__ == "__main__":
    for name in THEMES:
        print("wrote", make(name))
