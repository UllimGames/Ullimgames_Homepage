"""Share picture for the Christmas Zone: link previews (KakaoTalk, SNS) and the Play Zone card use the same image.

Built from the real scene: the painted street (bg-wide) + the giant tree, plus the title.
Run from the repository root:  python tools/art/make_share_image.py
Writes images/play/christmas-zone-share.jpg (1200x630).
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "play" / "christmas-zone" / "art"
OUT = ROOT / "images" / "play" / "christmas-zone-share.jpg"
W, H = 1200, 630

TREE = {"u": 0.63, "v": 0.69, "h": 0.5}    # same spot as TREE_SPOT["bg-wide"] in js/wish-scene.js
FONT_TITLE = Path("C:/Windows/Fonts/NotoSerifKR-VF.ttf")
FONT_SUB = Path("C:/Windows/Fonts/malgunbd.ttf")


def main():
    bg = Image.open(ART / "bg-wide.webp").convert("RGBA")
    pw, ph = bg.size
    tree = Image.open(ART / "tree-giant.webp").convert("RGBA")
    th = int(TREE["h"] * ph)
    tw = int(tree.width * th / tree.height)
    tree = tree.resize((tw, th), Image.LANCZOS)
    # soft dark contact shadow under the tree
    shadow = Image.new("RGBA", bg.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shadow)
    cx, base = int(TREE["u"] * pw), int(TREE["v"] * ph)
    sd.ellipse((cx - tw * 0.48, base - th * 0.03, cx + tw * 0.48, base + th * 0.035), fill=(5, 8, 20, 150))
    bg.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(18)))
    bg.alpha_composite(tree, (cx - tw // 2, base - th))

    # crop to 1200:630, keeping the tree and the street, a little left of centre for the title
    ch = int(pw * H / W)
    if ch > ph:
        ch, cw = ph, int(ph * W / H)
    else:
        cw = pw
    top = max(0, min(ph - ch, int(base - th * 1.02)))
    left = (pw - cw) // 2
    img = bg.crop((left, top, left + cw, top + ch)).resize((W, H), Image.LANCZOS)

    # darken the left side so the title reads
    shade = Image.new("L", (W, H))
    for x in range(W):
        a = max(0, int(190 * (1 - x / (W * 0.62))))
        ImageDraw.Draw(shade).line([(x, 0), (x, H)], fill=a)
    dark = Image.new("RGBA", (W, H), (8, 12, 28, 255))
    dark.putalpha(shade)
    img.alpha_composite(dark)

    d = ImageDraw.Draw(img)
    title = ImageFont.truetype(str(FONT_TITLE), 84)
    try:
        title.set_variation_by_name("Bold")
    except Exception:
        pass
    sub = ImageFont.truetype(str(FONT_SUB), 30)
    small = ImageFont.truetype(str(FONT_SUB), 24)
    x, y = 64, 150
    for line in ("크리스마스", "소원 트리"):
        d.text((x + 2, y + 3), line, font=title, fill=(0, 0, 0, 140))
        d.text((x, y), line, font=title, fill=(255, 246, 226, 255))
        y += 104
    d.text((x, y + 18), "소원을 적으면 전 세계에 눈처럼 내려요", font=sub, fill=(240, 220, 170, 255))
    d.text((x, H - 70), "ullimgames.com · 울림게임즈", font=small, fill=(220, 214, 200, 220))

    OUT.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(OUT, quality=88, optimize=True, progressive=True)
    print("wrote", OUT, OUT.stat().st_size // 1024, "KB")


if __name__ == "__main__":
    main()
