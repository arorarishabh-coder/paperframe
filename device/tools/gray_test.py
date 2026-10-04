"""One-off panel test: font × display mode, as a 2×2 grid on the real glass.

    rows:    Source Serif 4 (today)  |  Literata (e-reader serif, opsz 12)
    columns: 1-bit (today)           |  4-grey (panel's grey mode)

Run on the Pi with the agent stopped:
    sudo systemctl stop paperframe
    sudo PYTHONPATH=/opt/paperframe python3 ~/device/tools/gray_test.py
    sudo systemctl start paperframe
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

W, H = 800, 480
CW, CH = W // 2, H // 2
LEVELS = (0x00, 0x80, 0xC0, 0xFF)  # the four shades epd7in5_V2.getbuffer_4Gray expects
HERE = Path(__file__).resolve().parent
FONTS = {
    "Source Serif": {w: Path("/opt/paperframe/paperframe/assets") / f"SourceSerif4-{w}-normal.ttf" for w in (400, 500)},
    "Literata": {w: HERE / "fonts" / f"Literata-{w}.ttf" for w in (400, 500)},
}
LINES = [
    (13, 500, "TODAY   SUN   MON"),
    (19, 500, "24° 21°   26° 18°"),
    (16, 500, "75% rain · Humidity 94%"),
    (18, 500, "October 3, 2026 · Saturday"),
    (22, 400, "Rain likely, heaviest early"),
    (44, 400, "22°  11:15"),
]


def cell(family: str) -> Image.Image:
    """Anti-aliased greyscale sample, like the server renders before it flattens."""
    im = Image.new("L", (CW, CH), 255)
    d = ImageDraw.Draw(im)
    y = 10
    for size, weight, text in LINES:
        d.text((14, y), text, font=ImageFont.truetype(str(FONTS[family][weight]), size), fill=0)
        y += int(size * 1.45) + 3
    return im


def one_bit(im: Image.Image) -> Image.Image:
    return im.point(lambda v: 255 if v >= 190 else 0)  # today's pipeline


def four_grey(im: Image.Image) -> Image.Image:
    return im.point(lambda v: min(LEVELS, key=lambda lv: abs(lv - v)))


def compose() -> Image.Image:
    page = Image.new("L", (W, H), 255)
    for r, family in enumerate(FONTS):
        base = cell(family)
        page.paste(one_bit(base), (0, r * CH))
        page.paste(four_grey(base), (CW, r * CH))
    d = ImageDraw.Draw(page)
    d.line([(CW, 0), (CW, H)], fill=0)
    d.line([(0, CH), (W, CH)], fill=0)
    d.fontmode = "1"  # labels in pure black: the page must hold only the four panel shades
    tag = ImageFont.truetype(str(FONTS["Source Serif"][500]), 12)
    for (x, y), label in {
        (0, 0): "A · Source Serif · 1-bit (now)",
        (CW, 0): "B · Source Serif · 4-grey",
        (0, CH): "C · Literata · 1-bit",
        (CW, CH): "D · Literata · 4-grey",
    }.items():
        d.text((x + CW - 8, y + CH - 8), label, font=tag, fill=0, anchor="rd")
    return page


def main() -> None:
    from waveshare_epd import epd7in5_V2  # only on the Pi

    page = compose()
    epd = epd7in5_V2.EPD()
    epd.init_4Gray()
    epd.display_4Gray(epd.getbuffer_4Gray(page))
    epd.sleep()
    print("Shown: A/B top = Source Serif, C/D bottom = Literata; left = 1-bit, right = 4-grey.")


if __name__ == "__main__":
    main()
