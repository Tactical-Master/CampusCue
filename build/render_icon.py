from pathlib import Path
from PIL import Image, ImageDraw
import math

ROOT = Path(__file__).resolve().parent
SIZE = 1024
SCALE = SIZE / 512
image = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
draw = ImageDraw.Draw(image)


def point(x, y):
    return (round(x * SCALE), round(y * SCALE))


def box(x1, y1, x2, y2):
    return (*point(x1, y1), *point(x2, y2))


def width(value):
    return max(1, round(value * SCALE))


def gradient_round_rect():
    bg = Image.new("RGBA", (SIZE, SIZE))
    pixels = bg.load()
    start = (99, 102, 241)
    end = (55, 48, 163)
    for y in range(SIZE):
        for x in range(SIZE):
            t = (x + y) / (2 * (SIZE - 1))
            pixels[x, y] = tuple(round(a + (b - a) * t) for a, b in zip(start, end)) + (255,)
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box(0, 0, 512, 512), radius=112 * SCALE, fill=255)
    bg.putalpha(mask)
    image.alpha_composite(bg)


gradient_round_rect()
draw = ImageDraw.Draw(image)
draw.ellipse(box(340, 20, 492, 172), fill=(165, 180, 252, 36))
draw.ellipse(box(4, 324, 188, 508), fill=(34, 211, 238, 31))

# Open book.
draw.polygon([point(122, 280), point(226, 268), point(256, 278), point(286, 268), point(390, 280), point(390, 362), point(286, 356), point(256, 366), point(226, 356), point(122, 362)], fill=(255, 255, 255, 255))
draw.line([point(256, 278), point(256, 366)], fill=(199, 210, 254, 255), width=width(8))
for y in (297, 323):
    draw.arc(box(142, y - 16, 218, y + 12), 200, 335, fill=(165, 180, 252, 255), width=width(8))
    draw.arc(box(294, y - 16, 370, y + 12), 205, 340, fill=(165, 180, 252, 255), width=width(8))

# Graduation cap.
draw.polygon([point(104, 218), point(256, 148), point(408, 218), point(256, 288)], fill=(255, 255, 255, 255))
draw.polygon([point(104, 218), point(256, 148), point(256, 180), point(104, 250)], fill=(199, 210, 254, 255))
draw.polygon([point(162, 248), point(162, 310), point(256, 355), point(350, 310), point(350, 248), point(256, 292)], fill=(238, 242, 255, 255))
draw.line([point(400, 226), point(400, 296)], fill=(251, 191, 36, 255), width=width(10))
draw.ellipse(box(382, 296, 418, 332), fill=(251, 191, 36, 255))

# Verified completion badge.
draw.ellipse(box(296, 40, 504, 248), fill=(20, 184, 166, 255), outline=(55, 48, 163, 255), width=width(18))
draw.line([point(354, 145), point(384, 175), point(416, 109), point(446, 139)], fill=(255, 255, 255, 255), width=width(24), joint="curve")

out = ROOT / "icon.png"
image.save(out)
sizes = [16, 24, 32, 48, 64, 128, 256]
image.save(ROOT / "icon.ico", format="ICO", sizes=[(s, s) for s in sizes], append_image=[image.resize((s, s), Image.Resampling.LANCZOS) for s in sizes[:-1]])
print(out)
print(ROOT / "icon.ico")
