#!/usr/bin/env python3
"""Render compact, gitignored starter reference sheets for a Tall Tale project."""
from __future__ import annotations
import argparse
import shutil
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("project", type=Path)
    parser.add_argument("--previews", type=Path, help="read existing library preview JPEGs")
    args = parser.parse_args()
    project = args.project.resolve()
    output = project / "review"
    output.mkdir(parents=True, exist_ok=True)
    source = args.previews.resolve() if args.previews else None
    temp = None
    if source is None or not list(source.glob("*.jpg")):
        temp = tempfile.TemporaryDirectory(prefix="tall-tale-castsheet-")
        source = Path(temp.name)
        subprocess.run(["node", str(project / "tools" / "capture.mjs"), "castsheet", str(source)], cwd=project, check=True)
    files = list(source.glob("*.jpg"))
    if not files:
        raise SystemExit("No castsheet JPEGs found; capture.mjs castsheet produced no references.")
    groups = {
        "starter-poses-moods.jpg": ("pose-", "mood-"),
        "starter-props.jpg": ("held-", "prop-"),
        "starter-hats-looks.jpg": ("look-", "hat-"),
    }
    font = ImageFont.load_default()
    for name, prefixes in groups.items():
        chosen = sorted(p for p in files if p.name.startswith(prefixes))
        if not chosen: continue
        tile_w, tile_h, label_h, cols = 220, 300, 28, 4
        rows = (len(chosen) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * tile_w, rows * (tile_h + label_h)), "#e9edf2")
        draw = ImageDraw.Draw(sheet)
        for i, path in enumerate(chosen):
            im = Image.open(path).convert("RGB")
            im.thumbnail((tile_w - 12, tile_h - 12))
            x, y = (i % cols) * tile_w, (i // cols) * (tile_h + label_h)
            sheet.paste(im, (x + (tile_w - im.width) // 2, y + (tile_h - im.height) // 2))
            draw.text((x + 6, y + tile_h + 5), path.stem[:32], fill="#15202b", font=font)
        sheet.save(output / name, quality=88, optimize=True)
        print(f"STARTER SHEET: {output / name} ({len(chosen)} tiles)")
    if temp: temp.cleanup()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
