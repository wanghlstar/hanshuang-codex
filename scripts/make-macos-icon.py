#!/usr/bin/env python3
"""为现有图案添加 macOS 圆角与透明留白，生成 PNG 和多尺寸 ICNS。

用法：python3 scripts/make-macos-icon.py build/icon.png build/icon-mac
需要 Pillow；ICNS 使用 macOS 自带的 iconutil 生成。
"""
from pathlib import Path
import subprocess
import sys
import tempfile

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps


def main():
    if len(sys.argv) != 3:
        raise SystemExit("用法：python3 scripts/make-macos-icon.py <源图.png> <输出前缀>")
    source, output = map(Path, sys.argv[1:])
    scale = 2
    size, inset, radius = 1024 * scale, 100 * scale, 184 * scale
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (inset, inset, size - inset - 1, size - inset - 1), radius=radius, fill=255,
    )
    artwork = Image.new("RGBA", (size, size))
    with Image.open(source) as image:
        tile = ImageOps.fit(image.convert("RGBA"), (size - 2 * inset,) * 2, Image.Resampling.LANCZOS)
    artwork.paste(tile, (inset, inset))
    artwork.putalpha(ImageChops.multiply(artwork.getchannel("A"), mask))

    shadow_mask = Image.new("L", (size, size), 0)
    shadow_mask.paste(mask, (0, 12 * scale))
    shadow_mask = shadow_mask.filter(ImageFilter.GaussianBlur(14 * scale)).point(lambda value: value * 0.16)
    shadow = Image.new("RGBA", (size, size), (30, 44, 70, 0))
    shadow.putalpha(shadow_mask)
    icon = Image.alpha_composite(shadow, artwork).resize((1024, 1024), Image.Resampling.LANCZOS)
    icon.save(output.with_suffix(".png"), optimize=True)

    with tempfile.TemporaryDirectory(prefix="hanshuang-icon-") as temporary:
        iconset = Path(temporary) / "icon.iconset"
        iconset.mkdir()
        for points in (16, 32, 128, 256, 512):
            for density in (1, 2):
                pixels = points * density
                name = f"icon_{points}x{points}{'@2x' if density == 2 else ''}.png"
                icon.resize((pixels, pixels), Image.Resampling.LANCZOS).save(iconset / name)
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(output.with_suffix(".icns"))], check=True)
    print(f"生成 {output.with_suffix('.png')} 和 {output.with_suffix('.icns')}")


if __name__ == "__main__":
    main()
