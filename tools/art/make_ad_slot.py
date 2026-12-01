"""Pictures for the "advertise here" ad cards (ads/ads.json, ids ad-slot-1..3).
Run from the repository root:  python tools/art/make_ad_slot.py
Writes ads/images/ad-slot.webp (800x500) and ads/images/ad-slot-icon.webp (192x192).
"""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
SHARE = ROOT / "images" / "play" / "christmas-zone-share.jpg"
OUT = ROOT / "ads" / "images"
BOLD = "C:/Windows/Fonts/malgunbd.ttf"
GOLD = (233, 196, 106)


def centered(d, y, text, font, fill, w):
    box = d.textbbox((0, 0), text, font=font)
    d.text(((w - (box[2] - box[0])) / 2, y), text, font=font, fill=fill)


def main():
    W, H = 800, 500
    bg = Image.open(SHARE).convert("RGB")
    # right part of the share picture (tree + stalls), blurred and darkened
    bg = bg.crop((bg.width - int(bg.height * W / H), 0, bg.width, bg.height)).resize((W, H), Image.LANCZOS)
    bg = bg.filter(ImageFilter.GaussianBlur(6))
    img = Image.blend(bg, Image.new("RGB", (W, H), (18, 12, 24)), 0.55).convert("RGBA")
    d = ImageDraw.Draw(img)
    # dashed gold frame
    m = 26
    for x in range(m, W - m, 22):
        d.line([(x, m), (min(x + 12, W - m), m)], fill=GOLD, width=3)
        d.line([(x, H - m), (min(x + 12, W - m), H - m)], fill=GOLD, width=3)
    for y in range(m, H - m, 22):
        d.line([(m, y), (m, min(y + 12, H - m))], fill=GOLD, width=3)
        d.line([(W - m, y), (W - m, min(y + 12, H - m))], fill=GOLD, width=3)
    centered(d, 120, "AD SPACE", ImageFont.truetype(BOLD, 34), (255, 226, 160, 255), W)
    centered(d, 175, "이 자리에", ImageFont.truetype(BOLD, 64), (255, 246, 226, 255), W)
    centered(d, 255, "광고를 붙이세요!", ImageFont.truetype(BOLD, 64), (255, 246, 226, 255), W)
    centered(d, 360, "전 세계 크리스마스 방문자에게 보여 드려요", ImageFont.truetype(BOLD, 26), GOLD + (255,), W)
    OUT.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(OUT / "ad-slot.webp", "WEBP", quality=88)

    # icon: gold envelope on Christmas red
    s = 192
    ic = Image.new("RGBA", (s, s), (142, 29, 43, 255))
    g = ImageDraw.Draw(ic)
    g.rounded_rectangle((34, 56, 158, 140), radius=10, fill=(255, 244, 214, 255), outline=GOLD, width=5)
    g.line([(38, 62), (96, 106), (154, 62)], fill=(201, 152, 60, 255), width=6, joint="curve")
    g.ellipse((84, 96, 108, 120), fill=(199, 51, 62, 255))
    ic.save(OUT / "ad-slot-icon.webp", "WEBP", quality=90)
    print("ok")


if __name__ == "__main__":
    main()
