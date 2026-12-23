#!/usr/bin/env python3
"""Draw the LingoLoom app icons with Pillow (no external assets)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
S = 1024
CREAM = "#F8F2E4"
GOLD = "#F3C969"
CORAL = "#E96537"
FOREST = "#143B2B"
FOREST_DEEP = "#0E3022"


def rounded_line(draw, points, fill, width):
    draw.line(points, fill=fill, width=width, joint="curve")
    r = width // 2
    for x, y in (points[0], points[-1]):
        draw.ellipse((x - r, y - r, x + r, y + r), fill=fill)


def build() -> Image.Image:
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # rounded tile
    d.rounded_rectangle((0, 0, S, S), radius=250, fill=FOREST)
    # soft corner glows
    overlay = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    od = ImageDraw.Draw(overlay)
    od.ellipse((650, -260, 1240, 330), fill=(233, 182, 78, 32))
    od.ellipse((-300, 650, 360, 1260), fill=(233, 101, 55, 34))
    img = Image.alpha_composite(img, overlay)
    d = ImageDraw.Draw(img)

    # speech bubble (rounded rect + tail)
    bubble = (244, 228, 780, 624)
    outline_w = 42
    d.rounded_rectangle(bubble, radius=135, outline=CREAM, width=outline_w)
    # tail: erase bubble bottom around the join then draw the V
    tail_points = [(344, 606), (284, 742), (466, 630)]
    rounded_line(d, tail_points, CREAM, 42)
    # clean interior overlap of tail with bubble outline
    d.polygon([(382, 610), (470, 610), (480, 660), (420, 678)], fill=FOREST)
    # redraw small bubble bottom segment to reconnect cleanly
    d.arc((244, 500, 780, 650), start=28, end=82, fill=CREAM, width=outline_w)

    # woven speech: two interlacing waves
    def wave(offset):
        pts = []
        for i in range(0, 101, 2):
            x = 300 + (i / 100) * 430
            phase = (i / 100) * 3.14159 * 2
            y = 398 + offset + 62 * __import__("math").sin(phase)
            pts.append((x, y))
        return pts

    rounded_line(d, wave(-26), GOLD, 34)
    rounded_line(d, wave(26), GOLD, 34)

    # coral dot at top right of bubble
    d.ellipse((724, 190, 804, 270), fill=CORAL, outline=FOREST, width=22)
    return img


def main():
    base = build()
    for size, name in [(512, "pwa-512.png"), (192, "pwa-192.png"), (180, "apple-touch-icon.png")]:
        out = base.resize((size, size), Image.LANCZOS)
        out.save(PUBLIC / name, optimize=True)
        print(f"wrote {name} ({size}x{size})")


if __name__ == "__main__":
    main()
