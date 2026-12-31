"""Add print grain to the rendered SVG placeholder art and export final sprites.

The SVG files in assets/source/svg are the editable originals. Render them to
assets/source/rendered as transparent PNGs (for example with resvg) and then run
this script. Midjourney replacements can go straight into the final folders;
this script is only needed when regenerating the built-in placeholder set.
"""

from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
RENDERED = ROOT / "assets" / "source" / "rendered"

# source PNG -> (target relative paths, grain strength, options)
JOBS = [
    ("background_reef.png", ["background/reef_bg.webp"], 4.4, {"background": True}),
    ("coral_branch.png", ["coral/coral_branch.webp", "coral/coral_branch.png"], 3.6, {}),
    ("coral_fan.png", ["coral/coral_fan.webp"], 3.4, {}),
    ("plant_kelp.png", ["plants/kelp_tall.webp"], 3.2, {}),
    ("plant_ribbon_green.png", ["plants/ribbon_green.webp"], 3.4, {}),
    ("plant_ribbon_red.png", ["plants/ribbon_red.webp"], 3.4, {}),
    ("fish_ember.png", ["fish/ember_fish.webp"], 3.0, {}),
    ("fish_moon.png", ["fish/moon_fish.webp"], 3.0, {}),
    ("fish_gold.png", ["fish/gold_fish.webp"], 3.0, {}),
    ("rock_left.png", ["decor/rock_left.webp"], 3.6, {}),
    ("rock_right.png", ["decor/rock_right.webp"], 3.6, {}),
    ("shell_spiral.png", ["decor/shell_spiral.png"], 2.8, {}),
    ("starfish.png", ["decor/starfish.webp"], 2.8, {}),
]


def paper_grain(image: Image.Image, sigma: float, seed: int, background: bool) -> Image.Image:
    rgba = np.asarray(image.convert("RGBA"), dtype=np.float32)
    rgb = rgba[..., :3]
    alpha = rgba[..., 3:4] / 255.0
    height, width = rgb.shape[:2]
    rng = np.random.default_rng(seed)

    # Fine monochrome print grain plus a whisper of per-channel noise.
    fine = rng.normal(0.0, sigma, (height, width, 1))
    chroma = rng.normal(0.0, sigma * 0.28, (height, width, 3))
    rgb = rgb + (fine + chroma) * np.clip(alpha, 0.0, 1.0)

    # Broad, slow paper mottling: tiny values, visible as handmade unevenness.
    small_w, small_h = max(2, width // 24), max(2, height // 24)
    low = rng.normal(0.0, 1.0, (small_h, small_w)).astype(np.float32)
    low_img = Image.fromarray(low, mode="F").resize((width, height), Image.Resampling.BICUBIC)
    low_arr = np.asarray(low_img, dtype=np.float32)
    low_arr = (low_arr - low_arr.mean()) / (low_arr.std() + 1e-6)
    rgb = rgb + low_arr[..., None] * (2.0 if background else 1.1)

    # Sparse print speckles, kept off fully transparent pixels.
    speck_count = max(1, int(width * height * (0.00028 if background else 0.00018)))
    sx = rng.integers(0, width, speck_count)
    sy = rng.integers(0, height, speck_count)
    sv = rng.normal(0.0, 8.0, speck_count)
    for x, y, value in zip(sx, sy, sv):
        if alpha[y, x, 0] > 0.04:
            rgb[y, x, :] += value

    if background:
        # Very soft corner falloff, like light falling off printed paper.
        yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
        nx = (xx / max(1, width - 1) - 0.5) * 2.0
        ny = (yy / max(1, height - 1) - 0.5) * 2.0
        vignette = 1.0 - 0.095 * np.clip((nx * nx + ny * ny) * 0.62, 0.0, 1.4)
        rgb = rgb * vignette[..., None]

    rgba[..., :3] = np.clip(rgb, 0, 255)
    rgba[..., 3] = np.asarray(image.convert("RGBA"), dtype=np.float32)[..., 3]
    rgba[..., :3][rgba[..., 3] < 2] = 0
    out = Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8), "RGBA")
    return out


def save(image: Image.Image, target: Path, background: bool) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.suffix.lower() == ".webp":
        image.save(target, "WEBP", quality=91, method=6, **({"exact": False} if not background else {}))
    else:
        image.save(target, "PNG", optimize=True)


def main() -> None:
    for index, (source, targets, sigma, options) in enumerate(JOBS):
        source_path = RENDERED / source
        if not source_path.exists():
            raise FileNotFoundError(f"Render {source_path} from its SVG first")
        original = Image.open(source_path)
        processed = paper_grain(original, sigma, 20261231 + index, bool(options.get("background")))
        for target in targets:
            output_path = ROOT / "assets" / target
            save(processed, output_path, bool(options.get("background")))
            print(f"{source} -> {target}")


if __name__ == "__main__":
    main()
