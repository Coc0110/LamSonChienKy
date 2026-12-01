"""Generate a smooth, non-grid terrain colormap PNG from satellite_reference.jpg and map_rivers.svg."""
from collections import deque
import os
import re
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

TARGET_W = 1120
TARGET_H = 1472

# Canonical palette (must match src/utils/terrainColorMap.ts)
PALETTE = {
    "water": np.array([30, 64, 120], dtype=np.uint8),      # #1e4078 (Sea / deep lake)
    "river": np.array([56, 189, 248], dtype=np.uint8),     # #38bdf8 (Vector rivers)
    "swamp": np.array([124, 154, 109], dtype=np.uint8),    # #7c9a6d (Coastal marsh / low basin)
    "plains": np.array([217, 199, 158], dtype=np.uint8),   # #d9c79e (Valley / plains)
    "forest": np.array([76, 124, 68], dtype=np.uint8),     # #4c7c44 (Woodland / foothills)
    "mountain": np.array([139, 111, 78], dtype=np.uint8),  # #8b6f4e (Mountains)
    "cliff": np.array([92, 73, 56], dtype=np.uint8),       # #5c4938 (Steep ridges / cliffs)
}


def tokenize_svg_path(d: str):
    return re.findall(r"[A-Za-z]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?", d)


def parse_svg_path_polylines(d: str):
    tokens = tokenize_svg_path(d)
    polylines = []
    current_poly = []
    i = 0
    cmd = ""
    cx, cy = 0.0, 0.0
    sx, sy = 0.0, 0.0

    def is_cmd(tok: str) -> bool:
        return len(tok) == 1 and tok.isalpha()

    while i < len(tokens):
        if is_cmd(tokens[i]):
            cmd = tokens[i]
            i += 1
            if cmd in ("Z", "z"):
                if current_poly:
                    current_poly.append((sx, sy))
                    polylines.append(current_poly)
                    current_poly = []
                cx, cy = sx, sy
                continue
        if not cmd:
            break

        if cmd in ("M", "m"):
            if current_poly:
                polylines.append(current_poly)
                current_poly = []
            x = float(tokens[i])
            y = float(tokens[i + 1])
            i += 2
            if cmd == "m":
                cx += x
                cy += y
            else:
                cx, cy = x, y
            sx, sy = cx, cy
            current_poly.append((cx, cy))
            cmd = "l" if cmd == "m" else "L"
        elif cmd in ("L", "l"):
            x = float(tokens[i])
            y = float(tokens[i + 1])
            i += 2
            if cmd == "l":
                cx += x
                cy += y
            else:
                cx, cy = x, y
            current_poly.append((cx, cy))
        elif cmd in ("H", "h"):
            x = float(tokens[i])
            i += 1
            cx = cx + x if cmd == "h" else x
            current_poly.append((cx, cy))
        elif cmd in ("V", "v"):
            y = float(tokens[i])
            i += 1
            cy = cy + y if cmd == "v" else y
            current_poly.append((cx, cy))
        elif cmd in ("C", "c"):
            x1, y1, x2, y2, x3, y3 = map(float, tokens[i : i + 6])
            i += 6
            if cmd == "c":
                x1, y1 = cx + x1, cy + y1
                x2, y2 = cx + x2, cy + y2
                x3, y3 = cx + x3, cy + y3
            steps = 6
            x0, y0 = cx, cy
            for s in range(1, steps + 1):
                t = s / steps
                mt = 1.0 - t
                px = mt**3 * x0 + 3 * mt**2 * t * x1 + 3 * mt * t**2 * x2 + t**3 * x3
                py = mt**3 * y0 + 3 * mt**2 * t * y1 + 3 * mt * t**2 * y2 + t**3 * y3
                current_poly.append((px, py))
            cx, cy = x3, y3
        else:
            # Skip unsupported parameter cleanly
            i += 1

    if len(current_poly) >= 2:
        polylines.append(current_poly)
    return polylines


def main():
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    sat_path = os.path.join(root_dir, "public", "satellite_reference.jpg")
    rivers_path = os.path.join(root_dir, "public", "map_rivers.svg")
    out_path = os.path.join(root_dir, "public", "terrain_colormap.png")

    sat = Image.open(sat_path).convert("RGB").resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    arr = np.asarray(sat, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    # Flood-fill ocean from East/South-East sea pixels so mountain shadows inland are never tagged as sea
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sea_candidate = (b > r + 4.0) & (b >= g - 6.0) & (lum < 135.0)
    water_mask = np.zeros((TARGET_H, TARGET_W), dtype=bool)
    q = deque()
    for y in range(TARGET_H):
        if sea_candidate[y, TARGET_W - 1]:
            water_mask[y, TARGET_W - 1] = True
            q.append((TARGET_W - 1, y))
    for x in range(TARGET_W):
        if sea_candidate[TARGET_H - 1, x] and not water_mask[TARGET_H - 1, x]:
            water_mask[TARGET_H - 1, x] = True
            q.append((x, TARGET_H - 1))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < TARGET_W and 0 <= ny < TARGET_H and not water_mask[ny, nx] and sea_candidate[ny, nx]:
                water_mask[ny, nx] = True
                q.append((nx, ny))

    # Neutralize water pixels before luminance blur so coastline edge never creates false mountain/cliff spikes
    land_lum = np.where(water_mask, 68.0, lum)
    lum_img = Image.fromarray(np.clip(land_lum, 0, 255).astype(np.uint8), mode="L")
    blur_fine = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=4)), dtype=np.float32)
    blur_wide = np.asarray(lum_img.filter(ImageFilter.GaussianBlur(radius=14)), dtype=np.float32)
    local_contrast = np.where(water_mask, 0.0, np.abs(land_lum - blur_fine))
    local_contrast_smooth = np.asarray(
        Image.fromarray(np.clip(local_contrast * 4.0, 0, 255).astype(np.uint8), mode="L")
        .filter(ImageFilter.GaussianBlur(radius=7)),
        dtype=np.float32,
    ) / 4.0

    # Dilate water mask by 3px to find immediate coastal zone for swamp/marsh detection
    coastal_band = (
        np.asarray(
            Image.fromarray((water_mask.astype(np.uint8) * 255), mode="L")
            .filter(ImageFilter.MaxFilter(size=13)),
            dtype=np.uint8,
        )
        > 0
    ) & (~water_mask)

    # Land classification tuned to satellite_reference.jpg percentiles:
    # - Plains: flat & brighter/warm agricultural lowlands/valleys (Red River Delta, Thanh Hoa plains, coastal corridors)
    # - Forest: lush midland & highland forest cover
    # - Mountain: rugged relief ridges & deep mountain ranges
    # - Cliff: highest ridge relief peaks
    # - Swamp: flat low-luminance wetlands right along the coastline
    warmth = (r + g * 0.8) * 0.5 - b

    is_plains = (
        (~water_mask)
        & (
            ((local_contrast_smooth < 10.2) & (blur_wide >= 55.0))
            | ((blur_wide >= 64.0) & (warmth >= 18.0))
        )
    )

    is_swamp = (
        (~water_mask)
        & coastal_band
        & (local_contrast_smooth < 7.8)
        & (lum < 72.0)
    )

    is_cliff = (~water_mask) & (~is_plains) & (local_contrast_smooth >= 12.8)
    is_mountain = (
        (~water_mask)
        & (~is_plains)
        & (~is_cliff)
        & ((local_contrast_smooth >= 10.6) | ((lum < 33.5) & (local_contrast_smooth >= 8.0)))
    )
    is_forest = (~water_mask) & (~is_plains) & (~is_swamp) & (~is_mountain) & (~is_cliff)

    cls_map = np.full((TARGET_H, TARGET_W), 4, dtype=np.uint8)  # 4 = forest default
    cls_map[is_forest] = 4
    cls_map[is_mountain] = 5
    cls_map[is_cliff] = 6
    cls_map[is_plains] = 3
    cls_map[is_swamp] = 2
    cls_map[water_mask] = 0

    # Smooth borders organically (zero boxy artifacts)
    cls_img = Image.fromarray(cls_map, mode="L").filter(ImageFilter.ModeFilter(size=7))
    cls_smooth = np.asarray(cls_img, dtype=np.uint8)

    out_rgb = np.zeros((TARGET_H, TARGET_W, 3), dtype=np.uint8)
    idx_to_key = {0: "water", 2: "swamp", 3: "plains", 4: "forest", 5: "mountain", 6: "cliff"}
    for idx, key in idx_to_key.items():
        out_rgb[cls_smooth == idx] = PALETTE[key]

    out_img = Image.fromarray(out_rgb, mode="RGB")

    # Stamp crisp vector rivers from map_rivers.svg
    tree = ET.parse(rivers_path)
    svg_root = tree.getroot()
    vb = svg_root.attrib.get("viewBox", "0 0 3117 4099").split()
    svg_w, svg_h = float(vb[2]), float(vb[3])
    sx_scale = TARGET_W / svg_w
    sy_scale = TARGET_H / svg_h

    draw = ImageDraw.Draw(out_img)
    river_color = tuple(int(c) for c in PALETTE["river"])
    river_count = 0
    for elem in svg_root.iter():
        if elem.tag.endswith("path") and "d" in elem.attrib:
            sw = float(elem.attrib.get("stroke-width", "4"))
            px_width = max(1, min(4, round(sw * 0.45)))
            polys = parse_svg_path_polylines(elem.attrib["d"])
            for poly in polys:
                if len(poly) >= 2:
                    scaled = [(p[0] * sx_scale, p[1] * sy_scale) for p in poly]
                    draw.line(scaled, fill=river_color, width=px_width, joint="curve")
                    river_count += 1

    # Re-apply deep ocean mask over rivers extending far into sea if needed, keeping river mouths clean
    out_arr = np.asarray(out_img, dtype=np.uint8).copy()
    deep_sea = np.asarray(
        Image.fromarray((water_mask.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MinFilter(size=5)),
        dtype=np.uint8,
    ) > 0
    out_arr[deep_sea] = PALETTE["water"]
    final_img = Image.fromarray(out_arr, mode="RGB")
    final_img.save(out_path, "PNG", optimize=True)

    # Save Thanh Hoa comparison preview (cropped around x:30%..76%, y:36%..62%)
    x0, x1 = int(TARGET_W * 0.30), int(TARGET_W * 0.76)
    y0, y1 = int(TARGET_H * 0.36), int(TARGET_H * 0.62)
    sat_crop = sat.crop((x0, y0, x1, y1))
    map_crop = final_img.crop((x0, y0, x1, y1))
    comp = Image.new("RGB", (sat_crop.width * 2 + 12, sat_crop.height), (32, 26, 20))
    comp.paste(sat_crop, (0, 0))
    comp.paste(map_crop, (sat_crop.width + 12, 0))

    scratch_dir = r"C:\Users\WIN\.gemini\antigravity\brain\b2bef943-b71c-446d-b650-e48a64f57bd6\scratch"
    os.makedirs(scratch_dir, exist_ok=True)
    preview_path = os.path.join(scratch_dir, "thanh_hoa_colormap_preview.png")
    comp.save(preview_path, "PNG")

    total = TARGET_W * TARGET_H
    print(f"Generated {out_path} ({TARGET_W}x{TARGET_H}), rivers={river_count}")
    for key, color in PALETTE.items():
        cnt = int(np.all(out_arr == color, axis=2).sum())
        print(f"  {key:9s}: {cnt / total * 100:5.2f}%")
    print(f"Preview saved: {preview_path}")


if __name__ == "__main__":
    main()
