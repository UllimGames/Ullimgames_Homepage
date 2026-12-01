"""Rudolph for the site's Christmas theme: removes the magenta background of the AI picture,
mirrors it so he flies to the right, trims it and saves images/seasons/rudolph.webp.

Original (kept, not published): _art-originals/seasons/rudolph-gemini.webp
Run from the repository root:  python tools/art/process_rudolph.py
"""
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "_art-originals" / "seasons" / "rudolph-gemini.webp"
OUT = ROOT / "images" / "seasons" / "rudolph.webp"
HEIGHT = 240          # shown at about 80 px tall: 3x for sharp phones


def main():
    im = np.asarray(Image.open(SRC).convert("RGB")).astype(np.float32)
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    # How "magenta" a pixel is: red and blue high, green low.
    mag = np.minimum(r, b) - g
    alpha = 1.0 - np.clip((mag - 70.0) / (190.0 - 70.0), 0, 1)
    # Remove the AI mark in the bottom-right corner (a small light sparkle on the background).
    h, w = alpha.shape
    alpha[int(h * 0.8):, int(w * 0.86):] = 0
    # Un-mix the magenta from soft edges (and the nose glow): colour = (pixel - (1-a)*magenta) / a
    a = np.clip(alpha, 1e-3, 1)[..., None]
    key = np.array([250.0, 7.0, 241.0])
    rgb = np.clip((im - (1 - a) * key) / a, 0, 255)
    rgba = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    out = Image.fromarray(rgba, "RGBA")
    # Trim to the reindeer with a small margin, then mirror (the picture faces left; he flies right).
    ys, xs = np.where(alpha > 0.08)
    pad = 8
    box = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(w, xs.max() + pad), min(h, ys.max() + pad))
    out = out.crop(box).transpose(Image.FLIP_LEFT_RIGHT)
    out = out.resize((round(out.width * HEIGHT / out.height), HEIGHT), Image.LANCZOS)
    out.save(OUT, "WEBP", quality=90, method=6)
    print("wrote", OUT, out.size, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
