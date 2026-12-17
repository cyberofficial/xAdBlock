#!/usr/bin/env python3
"""Generate xAdBlock icons (dark tile, white X, red block symbol)."""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "icons"
SIZES = [16, 32, 48, 128]
SUPERSAMPLE = 8


def draw_icon(size: int) -> Image.Image:
    s = size * SUPERSAMPLE
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # Rounded dark tile
    radius = int(s * 0.22)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=radius, fill=(15, 20, 25, 255))
    # Subtle blue accent bar along the top edge
    d.rounded_rectangle(
        [int(s * 0.18), int(s * 0.055), int(s * 0.82), int(s * 0.085)],
        radius=int(s * 0.02),
        fill=(29, 155, 240, 255),
    )

    # White X
    stroke = max(1, int(s * 0.105))
    d.line([(s * 0.28, s * 0.27), (s * 0.72, s * 0.73)], fill=(247, 249, 249, 255), width=stroke)
    d.line([(s * 0.72, s * 0.27), (s * 0.28, s * 0.73)], fill=(247, 249, 249, 255), width=stroke)

    # Red "no" ring and slash
    cx = cy = s / 2
    r = s * 0.365
    ring = max(1, int(s * 0.072))
    red = (244, 33, 46, 255)
    d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=red, width=ring)
    off = r * 0.69
    d.line([(cx - off, cy + off), (cx + off, cy - off)], fill=red, width=ring)

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        icon = draw_icon(size)
        path = OUT / f"icon{size}.png"
        icon.save(path, "PNG")
        print(f"wrote {path} ({path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
