"""Extract a clean, pixel-accurate Thanh Hoa terrain colormap from Wonderdraft tiles (z=3):
- Single unified vector river network from map_rivers.svg (no duplicate Wonderdraft pixel rivers)
  connecting cleanly all the way to the sea.
- Mountain ranges are split by river gorges into independent mountain sub-regions, and each
  sub-region regenerates its own interior high-mountain ridge core (cliff) away from river banks."""
from collections import deque
import os
import re
import xml.etree.ElementTree as ET
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

MIN_PCT_X = 34.0
MAX_PCT_X = 74.5
MIN_PCT_Y = 39.0
MAX_PCT_Y = 59.5

# Exact bounds of map_rivers.svg / map_borders.svg in WorldMap.tsx
SVG_X_MIN = -0.874
SVG_Y_MIN = 16.565
SVG_X_MAX = 101.126
SVG_Y_MAX = 83.593

OUT_W = 1024
OUT_H = 1037

PALETTE = {
    "water": np.array([30, 64, 120], dtype=np.uint8),      # #1e4078
    "river": np.array([56, 189, 248], dtype=np.uint8),     # #38bdf8
    "swamp": np.array([124, 154, 109], dtype=np.uint8),    # #7c9a6d
    "plains": np.array([217, 199, 158], dtype=np.uint8),   # #d9c79e
    "forest": np.array([76, 124, 68], dtype=np.uint8),     # #4c7c44
    "mountain": np.array([139, 111, 78], dtype=np.uint8),  # #8b6f4e
    "cliff": np.array([92, 73, 56], dtype=np.uint8),       # #5c4938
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
            i += 1

    if len(current_poly) >= 2:
        polylines.append(current_poly)
    return polylines


def stitch_wonderdraft_z3(root_dir: str) -> Image.Image:
    full_w, full_h = 4096, 8192
    x0, x1 = int(full_w * MIN_PCT_X / 100.0), int(full_w * MAX_PCT_X / 100.0)
    y0, y1 = int(full_h * MIN_PCT_Y / 100.0), int(full_h * MAX_PCT_Y / 100.0)
    canvas = Image.new("RGB", (x1 - x0, y1 - y0), (210, 194, 165))
    tiles_dir = os.path.join(root_dir, "public", "tiles", "3")
    for tx in range(x0 // 512, (x1 - 1) // 512 + 1):
        for ty in range(y0 // 512, (y1 - 1) // 512 + 1):
            p = os.path.join(tiles_dir, str(tx), f"{ty}.jpg")
            if os.path.exists(p):
                tile = Image.open(p).convert("RGB")
                canvas.paste(tile, (tx * 512 - x0, ty * 512 - y0))
    return canvas.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)


def extract_wonderdraft_water_mask(root_dir: str, arr: np.ndarray) -> np.ndarray:
    """Start from land_mask.png ocean seed and flood-fill outward to Wonderdraft's exact drawn shoreline."""
    lm_path = os.path.join(root_dir, "public", "land_mask.png")
    lm = Image.open(lm_path).convert("L")
    lw, lh = lm.size
    crop = lm.crop((
        int(lw * MIN_PCT_X / 100.0),
        int(lh * MIN_PCT_Y / 100.0),
        int(lw * MAX_PCT_X / 100.0),
        int(lh * MAX_PCT_Y / 100.0),
    )).resize((OUT_W, OUT_H), Image.Resampling.BILINEAR)
    seed_ocean = np.asarray(crop, dtype=np.uint8) <= 128

    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    # Wonderdraft coastline is a crisp dark ink border (lum < 166) separating the warm bright land
    # (lum > 204, r - g > 17.5) from the cooler ocean + pale yellow-green shore glow (g - b >= 34).
    # Restrict expansion to within 42px of seed_ocean so it can never leak inland if a river mouth opens.
    search_zone = dilate_mask(seed_ocean, 85)
    shore_barrier = (lum < 166.0) | ((lum > 204.0) & ((r - g) > 17.5) & ((g - b) < 36.5))
    # Dilate barrier by 1px (size=3) so flood-fill cannot squeeze through tiny 1px gaps at river mouths
    barrier_closed = dilate_mask(shore_barrier, 3)

    water = seed_ocean.copy()
    q = deque()
    # Seed BFS from the outer boundary of seed_ocean
    ys, xs = np.nonzero(seed_ocean)
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if (
            (sx > 0 and not seed_ocean[sy, sx - 1])
            or (sx < OUT_W - 1 and not seed_ocean[sy, sx + 1])
            or (sy > 0 and not seed_ocean[sy - 1, sx])
            or (sy < OUT_H - 1 and not seed_ocean[sy + 1, sx])
        ):
            q.append((sx, sy))

    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if (
                0 <= nx < OUT_W
                and 0 <= ny < OUT_H
                and not water[ny, nx]
                and search_zone[ny, nx]
                and not barrier_closed[ny, nx]
            ):
                water[ny, nx] = True
                q.append((nx, ny))

    # Expand 2px into the shoreline ink center so the boundary sits right on the drawn coastline
    water = (blur_mask(dilate_mask(water, 5), radius=1.8) >= 0.45) & search_zone
    return water


def blur_mask(mask: np.ndarray, radius: float) -> np.ndarray:
    img = Image.fromarray((mask.astype(np.uint8) * 255), mode="L")
    blurred = img.filter(ImageFilter.GaussianBlur(radius=radius))
    return np.asarray(blurred, dtype=np.float32) / 255.0


def dilate_mask(mask: np.ndarray, size: int) -> np.ndarray:
    return (
        np.asarray(
            Image.fromarray((mask.astype(np.uint8) * 255), mode="L")
            .filter(ImageFilter.MaxFilter(size=size)),
            dtype=np.uint8,
        )
        > 0
    )


def erode_mask(mask: np.ndarray, size: int) -> np.ndarray:
    return (
        np.asarray(
            Image.fromarray((mask.astype(np.uint8) * 255), mode="L")
            .filter(ImageFilter.MinFilter(size=size)),
            dtype=np.uint8,
        )
        > 0
    )


def get_components(mask: np.ndarray, min_pixels: int):
    h, w = mask.shape
    vis = np.zeros((h, w), dtype=bool)
    comps = []
    ys, xs = np.nonzero(mask)
    for sy, sx in zip(ys.tolist(), xs.tolist()):
        if vis[sy, sx]:
            continue
        q = deque([(sx, sy)])
        vis[sy, sx] = True
        comp = []
        while q:
            cx, cy = q.popleft()
            comp.append((cx, cy))
            for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
                if 0 <= nx < w and 0 <= ny < h and mask[ny, nx] and not vis[ny, nx]:
                    vis[ny, nx] = True
                    q.append((nx, ny))
        if len(comp) >= min_pixels:
            comps.append(comp)
    return comps


def keep_large_components(mask: np.ndarray, min_pixels: int) -> np.ndarray:
    out = np.zeros_like(mask, dtype=bool)
    for comp in get_components(mask, min_pixels):
        for cx, cy in comp:
            out[cy, cx] = True
    return out


def compute_interior_distance(mask: np.ndarray) -> np.ndarray:
    """BFS Manhattan distance from outside of mask (exact interior depth for each sub-region)."""
    h, w = mask.shape
    dist = np.full((h, w), -1, dtype=np.int32)
    q = deque()
    # Seed all boundary pixels inside mask that touch a non-mask pixel
    for y in range(h):
        for x in range(w):
            if not mask[y, x]:
                continue
            if (
                x == 0 or x == w - 1 or y == 0 or y == h - 1
                or not mask[y, x - 1] or not mask[y, x + 1]
                or not mask[y - 1, x] or not mask[y + 1, x]
            ):
                dist[y, x] = 1
                q.append((x, y))
    while q:
        cx, cy = q.popleft()
        nd = dist[cy, cx] + 1
        for nx, ny in ((cx - 1, cy), (cx + 1, cy), (cx, cy - 1), (cx, cy + 1)):
            if 0 <= nx < w and 0 <= ny < h and mask[ny, nx] and dist[ny, nx] == -1:
                dist[ny, nx] = nd
                q.append((nx, ny))
    dist[dist < 0] = 0
    return dist


def rasterize_svg_rivers(root_dir: str, water_mask: np.ndarray) -> np.ndarray:
    rivers_path = os.path.join(root_dir, "public", "map_rivers.svg")
    tree = ET.parse(rivers_path)
    svg_root = tree.getroot()
    vb = svg_root.attrib.get("viewBox", "0 0 3117 4099").split()
    svg_w, svg_h = float(vb[2]), float(vb[3])

    layer = Image.new("L", (OUT_W, OUT_H), 0)
    draw = ImageDraw.Draw(layer)

    def svg_to_out(sx: float, sy: float):
        pct_x = SVG_X_MIN + (sx / svg_w) * (SVG_X_MAX - SVG_X_MIN)
        pct_y = SVG_Y_MIN + (sy / svg_h) * (SVG_Y_MAX - SVG_Y_MIN)
        ox = (pct_x - MIN_PCT_X) / (MAX_PCT_X - MIN_PCT_X) * OUT_W
        oy = (pct_y - MIN_PCT_Y) / (MAX_PCT_Y - MIN_PCT_Y) * OUT_H
        return (ox, oy)

    # Track all drawn polylines and their widths so we only bridge true unconnected river-mouth tips
    drawn_polys = []
    for elem in svg_root.iter():
        if elem.tag.endswith("path") and "d" in elem.attrib:
            sw = float(elem.attrib.get("stroke-width", "4"))
            px_width = max(2, min(4, round(sw * 0.65)))
            polys = parse_svg_path_polylines(elem.attrib["d"])
            for poly in polys:
                if len(poly) < 2:
                    continue
                pts = [svg_to_out(p[0], p[1]) for p in poly]
                if all(pt[0] < -20 or pt[0] > OUT_W + 20 or pt[1] < -20 or pt[1] > OUT_H + 20 for pt in pts):
                    continue
                draw.line(pts, fill=255, width=px_width, joint="curve")
                drawn_polys.append((pts, px_width))

    land_mask = ~water_mask
    sea_touch = dilate_mask(water_mask, 5)

    # Check ONLY actual endpoints (pts[0] and pts[-1]) of each polyline:
    # Only bridge if the endpoint is inside land, NOT already touching sea, within 20px of sea,
    # and NOT meeting another river polyline (free mouth tip).
    bridged_count = 0
    for idx_p, (pts, px_width) in enumerate(drawn_polys):
        for end_pt in (pts[0], pts[-1]):
            ex, ey = int(round(end_pt[0])), int(round(end_pt[1]))
            if not (0 <= ex < OUT_W and 0 <= ey < OUT_H):
                continue
            if not land_mask[ey, ex] or sea_touch[ey, ex]:
                continue

            # Skip if this endpoint joins another river segment (junction, not a coastal mouth)
            is_junction = False
            for j_idx, (other_pts, _) in enumerate(drawn_polys):
                if j_idx == idx_p:
                    continue
                for ox, oy in other_pts:
                    if (ox - ex) ** 2 + (oy - ey) ** 2 <= 9 * 9:
                        is_junction = True
                        break
                if is_junction:
                    break
            if is_junction:
                continue

            # Find nearest ocean pixel within 20px
            y0, y1 = max(0, ey - 20), min(OUT_H, ey + 21)
            x0, x1 = max(0, ex - 20), min(OUT_W, ex + 21)
            sub_sea = np.argwhere(water_mask[y0:y1, x0:x1])
            if len(sub_sea) == 0:
                continue
            dy = sub_sea[:, 0] + y0 - ey
            dx = sub_sea[:, 1] + x0 - ex
            d2 = dx * dx + dy * dy
            best_idx = int(np.argmin(d2))
            if d2[best_idx] > 20 * 20:
                continue
            sx, sy = int(sub_sea[best_idx, 1] + x0), int(sub_sea[best_idx, 0] + y0)
            draw.line([(ex, ey), (sx, sy)], fill=255, width=px_width)
            bridged_count += 1

    print(f"Bridged unconnected river-mouth tips to sea: {bridged_count}")
    return (np.asarray(layer, dtype=np.uint8) > 128) & land_mask


def main():
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    src_img = stitch_wonderdraft_z3(root_dir)
    arr = np.asarray(src_img, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b

    water_mask = extract_wonderdraft_water_mask(root_dir, arr)
    land_mask = ~water_mask
    coast_band = dilate_mask(water_mask, 15) & land_mask

    # 1. Single clean river layer (ONLY map_rivers.svg connected to sea — zero duplicate rivers!)
    river_mask = rasterize_svg_rivers(root_dir, water_mask)
    river_gorge = dilate_mask(river_mask, 9)

    # 2. Forest: Wonderdraft olive-green canopy pixels
    green_tree_px = (
        land_mask
        & (g - r >= -11.0)
        & (g - b >= 26.0)
        & (lum < 168.0)
    )
    forest_density = blur_mask(green_tree_px, radius=6.5)
    forest_mask = keep_large_components((forest_density >= 0.17) & land_mask, min_pixels=180)
    forest_mask = (blur_mask(forest_mask, radius=3.0) >= 0.42) & land_mask

    # 3. Mountain: Wonderdraft mountain ink strokes (excluding forest, coastline, and river strokes)
    forest_dilated = blur_mask(green_tree_px, radius=4.5) >= 0.10
    non_forest_ink = (
        land_mask
        & (~coast_band)
        & (~forest_dilated)
        & (~river_gorge)
        & (lum < 140.0)
        & ((r - g) >= 6.0)
    )
    mtn_density = blur_mask(non_forest_ink, radius=13.5)
    mountain_mask = keep_large_components((mtn_density >= 0.145) & land_mask, min_pixels=420)
    mountain_mask = (blur_mask(mountain_mask, radius=4.0) >= 0.44) & land_mask & (~forest_mask)

    # 4. Regenerate high-mountain ridge cores (cliff) INDEPENDENTLY for each mountain sub-region
    #    separated by river gorges! Rivers naturally carve valleys, so ridges only form inside each massif.
    mtn_split = mountain_mask & (~river_gorge)
    interior_dist = compute_interior_distance(mtn_split)
    cliff_mask = np.zeros_like(mountain_mask, dtype=bool)
    sub_regions = get_components(mtn_split, min_pixels=380)
    for comp in sub_regions:
        xs = np.array([pt[0] for pt in comp], dtype=np.int32)
        ys = np.array([pt[1] for pt in comp], dtype=np.int32)
        dists = interior_dist[ys, xs]
        max_d = int(dists.max())
        # Only massifs wide enough to have a true inner ridge (max depth >= 11px) generate a high-peak core
        if max_d < 11:
            continue
        # Adaptive threshold per sub-region: inner ~58%..65% of max depth (minimum 8px away from river/edge)
        thresh = max(8.0, max_d * 0.56)
        core_sel = dists >= thresh
        cliff_mask[ys[core_sel], xs[core_sel]] = True

    # Smooth cliff cores cleanly while strictly staying inside mtn_split (never spilling into river gorges)
    cliff_mask = (blur_mask(cliff_mask, radius=3.0) >= 0.48) & mtn_split

    # 5. Compose final colormap — RIVERS ON TOP of all land layers, SEA on ocean
    out_rgb = np.zeros((OUT_H, OUT_W, 3), dtype=np.uint8)
    out_rgb[:, :] = PALETTE["plains"]
    out_rgb[forest_mask] = PALETTE["forest"]
    out_rgb[mountain_mask] = PALETTE["mountain"]
    out_rgb[cliff_mask] = PALETTE["cliff"]
    out_rgb[river_mask] = PALETTE["river"]
    out_rgb[water_mask] = PALETTE["water"]

    final_img = Image.fromarray(out_rgb, mode="RGB")
    out_path = os.path.join(root_dir, "public", "thanh_hoa_terrain_colormap.png")
    final_img.save(out_path, "PNG", optimize=True)

    # 3-panel comparison
    blend_img = Image.blend(src_img, final_img, alpha=0.48)
    thumb_h = 680
    thumb_w = int(OUT_W * thumb_h / OUT_H)
    p1 = src_img.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
    p2 = blend_img.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)
    p3 = final_img.resize((thumb_w, thumb_h), Image.Resampling.LANCZOS)

    comp = Image.new("RGB", (thumb_w * 3 + 16, thumb_h), (28, 22, 16))
    comp.paste(p1, (0, 0))
    comp.paste(p2, (thumb_w + 8, 0))
    comp.paste(p3, (thumb_w * 2 + 16, 0))

    scratch_dir = r"C:\Users\WIN\.gemini\antigravity\brain\b2bef943-b71c-446d-b650-e48a64f57bd6\scratch"
    os.makedirs(scratch_dir, exist_ok=True)
    compare_path = os.path.join(scratch_dir, "wonderdraft_thanh_hoa_compare.png")
    comp.save(compare_path, "PNG")

    total = OUT_W * OUT_H
    print(f"Saved {out_path} ({OUT_W}x{OUT_H}), mountain_subregions={len(sub_regions)}")
    for key, col in PALETTE.items():
        cnt = int(np.all(out_rgb == col, axis=2).sum())
        if cnt > 0:
            print(f"  {key:9s}: {cnt / total * 100:5.2f}%")
    print(f"Compare preview: {compare_path}")


if __name__ == "__main__":
    main()
