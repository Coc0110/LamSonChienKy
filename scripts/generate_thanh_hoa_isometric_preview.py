"""Render a high-resolution 2.5D Isometric Ink-Wash preview map of Thanh Hoa directly from
public/thanh_hoa_terrain_colormap.png so the user can preview the real geography in 2.5D."""
import math
import os
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

# Must match generate_thanh_hoa_wonderdraft_colormap.py
MIN_PCT_X = 34.0
MAX_PCT_X = 74.5
MIN_PCT_Y = 39.0
MAX_PCT_Y = 59.5

PALETTE_RGB = {
    "water": np.array([30, 64, 120], dtype=np.int32),
    "river": np.array([56, 189, 248], dtype=np.int32),
    "swamp": np.array([124, 154, 109], dtype=np.int32),
    "plains": np.array([217, 199, 158], dtype=np.int32),
    "forest": np.array([76, 124, 68], dtype=np.int32),
    "mountain": np.array([139, 111, 78], dtype=np.int32),
    "cliff": np.array([92, 73, 56], dtype=np.int32),
}

# Target isometric preview canvas size
OUT_W = 2048
OUT_H = 1220


def classify_pixels(arr_rgb: np.ndarray):
    arr = arr_rgb.astype(np.int32)
    keys = ["water", "river", "swamp", "plains", "forest", "mountain", "cliff"]
    h, w, _ = arr.shape
    best_idx = np.full((h, w), 3, dtype=np.uint8)
    best_dist = np.full((h, w), 10**9, dtype=np.int32)
    for idx, k in enumerate(keys):
        c = PALETTE_RGB[k]
        d = (
            (arr[:, :, 0] - c[0]) ** 2
            + (arr[:, :, 1] - c[1]) ** 2
            + (arr[:, :, 2] - c[2]) ** 2
        )
        better = d < best_dist
        best_dist[better] = d[better]
        best_idx[better] = idx
    return best_idx, keys


def draw_ink_tree(draw: ImageDraw.ImageDraw, x: float, y: float, scale: float, variant: int):
    # Soft shadow
    srx, sry = 6.5 * scale, 2.8 * scale
    draw.ellipse((x - srx + 1, y - sry + 1.5, x + srx + 1, y + sry + 1.5), fill=(76, 68, 52, 55))
    # Trunk
    th = 8.5 * scale
    draw.line([(x, y), (x, y - th)], fill=(58, 44, 30, 220), width=max(1, int(round(1.6 * scale))))
    # Ink-wash canopy clusters (muted antique sage/olive greens matching 2.5D prototype)
    fills = [
        (108, 132, 86, 228),
        (94, 119, 75, 228),
        (120, 142, 95, 228),
    ]
    c1 = fills[variant % 3]
    c2 = fills[(variant + 1) % 3]
    outline = (48, 56, 38, 190)
    r1 = 5.6 * scale
    r2 = 4.6 * scale
    draw.ellipse((x - r1 - 2.2 * scale, y - th - r2, x + r1 - 2.2 * scale, y - th + r2 * 0.7), fill=c2, outline=outline)
    draw.ellipse((x - r1 + 2.5 * scale, y - th - r2 * 1.1, x + r1 + 2.5 * scale, y - th + r2 * 0.6), fill=c2, outline=outline)
    draw.ellipse((x - r1, y - th - r1 * 1.55, x + r1, y - th + r1 * 0.35), fill=c1, outline=outline)


def draw_ink_mountain_peak(draw: ImageDraw.ImageDraw, x: float, y: float, w: float, h: float, is_cliff: bool):
    # Soft base shadow
    draw.ellipse((x - w * 0.62, y - h * 0.12, x + w * 0.62, y + h * 0.24), fill=(68, 56, 40, 46))

    # Left sunlit slope + right shaded slope (classic antique Asian landscape mountain)
    top = (x, y - h)
    left = (x - w * 0.56, y + h * 0.06)
    right = (x + w * 0.56, y + h * 0.08)
    mid_base = (x + w * 0.05, y + h * 0.14)

    sunlit = (178, 158, 126, 238) if not is_cliff else (152, 131, 102, 244)
    shaded = (122, 103, 78, 240) if not is_cliff else (94, 77, 58, 246)
    ink = (48, 38, 28, 215)

    draw.polygon([left, top, mid_base], fill=sunlit)
    draw.polygon([mid_base, top, right], fill=shaded)

    # Crisp ink ridge contours
    draw.line([left, top, right], fill=ink, width=max(1, int(round(w * 0.032))))
    draw.line([top, (x + w * 0.03, y - h * 0.35), mid_base], fill=(56, 44, 32, 170), width=1)
    # Subtle ink hatching on shaded side
    for k in (0.32, 0.56, 0.78):
        hx0 = x + w * 0.06 * k
        hy0 = y - h * (1.0 - k * 0.75)
        hx1 = x + w * (0.28 * k + 0.12)
        hy1 = hy0 + h * 0.16
        draw.line([(hx0, hy0), (hx1, hy1)], fill=(64, 50, 36, 120), width=1)


def draw_ink_label(draw: ImageDraw.ImageDraw, cx: float, cy: float, text: str, font):
    bbox = draw.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    th = bbox[3] - bbox[1]
    pad_x, pad_y = 14, 5
    x0, y0 = cx - tw / 2 - pad_x, cy - th / 2 - pad_y
    x1, y1 = cx + tw / 2 + pad_x, cy + th / 2 + pad_y
    draw.rounded_rectangle((x0, y0, x1, y1), radius=6, fill=(28, 21, 15, 210), outline=(214, 178, 104, 185), width=1)
    draw.text((cx - tw / 2 + 1, cy - th / 2 - 1), text, font=font, fill=(0, 0, 0, 180))
    draw.text((cx - tw / 2, cy - th / 2 - 2), text, font=font, fill=(248, 232, 190, 255))


def main():
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    cmap_path = os.path.join(root_dir, "public", "thanh_hoa_terrain_colormap.png")
    cmap_img = Image.open(cmap_path).convert("RGB")

    # Work at 512x518 grid resolution for fast, ultra-smooth 2.5D projection & heightfield
    GW, GH = 512, 518
    cmap_small = cmap_img.resize((GW, GH), Image.Resampling.NEAREST)
    cls_idx, _ = classify_pixels(np.asarray(cmap_small))
    # 0=water, 1=river, 2=swamp, 3=plains, 4=forest, 5=mountain, 6=cliff

    # Build smooth continuous heightfield
    raw_elev = np.zeros((GH, GW), dtype=np.float32)
    raw_elev[cls_idx == 0] = 0.0
    raw_elev[cls_idx == 1] = 0.02
    raw_elev[cls_idx == 2] = 0.08
    raw_elev[cls_idx == 3] = 0.14
    raw_elev[cls_idx == 4] = 0.24
    raw_elev[cls_idx == 5] = 0.62
    raw_elev[cls_idx == 6] = 1.00

    # Smooth elevation for organic hills while keeping rivers carved low & sea flat
    elev_img = Image.fromarray(np.clip(raw_elev * 255.0, 0, 255).astype(np.uint8), mode="L")
    elev_smooth = np.asarray(elev_img.filter(ImageFilter.GaussianBlur(radius=4.5)), dtype=np.float32) / 255.0
    elev_smooth[cls_idx == 0] = 0.0
    elev_smooth[cls_idx == 1] = np.minimum(elev_smooth[cls_idx == 1], 0.06)

    # Hillshade from NW light source
    gy, gx = np.gradient(elev_smooth)
    shade = np.clip(0.96 - gx * 2.4 - gy * 1.8, 0.72, 1.16)

    # Paint antique ink-wash base ground colors (matching Region25DCanvas.tsx warm ivory aesthetic)
    base_rgb = np.zeros((GH, GW, 3), dtype=np.float32)
    # Water (muted ink-wash celadon sea)
    base_rgb[cls_idx == 0] = [154, 174, 178]
    # River (jade-blue watercolor)
    base_rgb[cls_idx == 1] = [118, 168, 186]
    # Swamp
    base_rgb[cls_idx == 2] = [184, 192, 158]
    # Plains (warm antique parchment ivory)
    base_rgb[cls_idx == 3] = [234, 223, 196]
    # Forest ground (soft mossy sage wash)
    base_rgb[cls_idx == 4] = [188, 200, 160]
    # Mountain slope (warm antique ochre-sepia)
    base_rgb[cls_idx == 5] = [184, 164, 132]
    # Cliff ridge (deeper warm umber)
    base_rgb[cls_idx == 6] = [152, 130, 102]

    # Apply subtle hillshade to land
    land = cls_idx >= 2
    for ch in range(3):
        base_rgb[:, :, ch] = np.where(land, np.clip(base_rgb[:, :, ch] * shade, 0, 255), base_rgb[:, :, ch])

    # Subtle shoreline ink stroke where land touches water
    water_bool = cls_idx == 0
    shore_dil = np.asarray(
        Image.fromarray((water_bool.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(size=3)),
        dtype=np.uint8,
    ) > 0
    shore_edge = shore_dil & (~water_bool)
    base_rgb[shore_edge] = [102, 92, 74]

    # Subtle river ink banks
    river_bool = cls_idx == 1
    riv_dil = np.asarray(
        Image.fromarray((river_bool.astype(np.uint8) * 255), mode="L").filter(ImageFilter.MaxFilter(size=3)),
        dtype=np.uint8,
    ) > 0
    riv_edge = riv_dil & (~river_bool) & (~water_bool)
    base_rgb[riv_edge] = base_rgb[riv_edge] * 0.78

    # Background canvas with warm antique parchment radial gradient
    bg = np.zeros((OUT_H, OUT_W, 3), dtype=np.uint8)
    yy, xx = np.mgrid[0:OUT_H, 0:OUT_W]
    dist_c = np.sqrt(((xx - OUT_W * 0.5) / (OUT_W * 0.55)) ** 2 + ((yy - OUT_H * 0.5) / (OUT_H * 0.55)) ** 2)
    t = np.clip(dist_c, 0.0, 1.0)
    bg[:, :, 0] = np.clip(242 - t * 26, 0, 255).astype(np.uint8)
    bg[:, :, 1] = np.clip(233 - t * 29, 0, 255).astype(np.uint8)
    bg[:, :, 2] = np.clip(212 - t * 34, 0, 255).astype(np.uint8)

    # Isometric projection parameters:
    # Map grid (u in [0..GW-1], v in [0..GH-1]) -> screen (sx, sy)
    # Diamond width = (GW + GH) * S ~ 1880 px -> S = 1.82
    S = 1.84
    HEIGHT_PX = 62.0
    ORIGIN_X = OUT_W * 0.50
    ORIGIN_Y = 128.0

    def iso_proj(u: float, v: float, elev: float = 0.0):
        sx = ORIGIN_X + (u - v) * S
        sy = ORIGIN_Y + (u + v) * (S * 0.5) - elev * HEIGHT_PX
        return sx, sy

    # Render elevated 2.5D terrain surface back-to-front (painter's algorithm by row v, col u)
    # Using fast vectorized painter passes by diagonal depth d = u + v (guaranteed exact occlusion!)
    out_arr = bg.copy()
    z_buf = np.full((OUT_H, OUT_W), -1e9, dtype=np.float32)

    u_grid, v_grid = np.meshgrid(np.arange(GW, dtype=np.float32), np.arange(GH, dtype=np.float32))
    sx_f = ORIGIN_X + (u_grid - v_grid) * S
    sy_f = ORIGIN_Y + (u_grid + v_grid) * (S * 0.5) - elev_smooth * HEIGHT_PX
    depth_f = u_grid + v_grid

    # Paint each projected texel as a 3x3 micro-quad (fills height-extrusion cliffs cleanly with zero gaps)
    sx_i = np.rint(sx_f).astype(np.int32)
    sy_i = np.rint(sy_f).astype(np.int32)
    rgb_u8 = np.clip(base_rgb, 0, 255).astype(np.uint8)

    # Sort back-to-front by depth (u + v)
    flat_order = np.argsort(depth_f.ravel(), kind="mergesort")
    sx_flat = sx_i.ravel()[flat_order]
    sy_flat = sy_i.ravel()[flat_order]
    r_flat = rgb_u8[:, :, 0].ravel()[flat_order]
    g_flat = rgb_u8[:, :, 1].ravel()[flat_order]
    b_flat = rgb_u8[:, :, 2].ravel()[flat_order]
    elev_flat = elev_smooth.ravel()[flat_order]

    # Stamp columns downward slightly on elevated slopes so steep mountains have solid 2.5D rock skirts
    for dy_skirt in (3, 2, 1, 0):
        # Skirt pixels only for elevated cells (or 0..1 for all cells to close iso diamond seams)
        if dy_skirt >= 2:
            sel = elev_flat > 0.28
        else:
            sel = np.ones_like(elev_flat, dtype=bool)
        xs = sx_flat[sel]
        ys = sy_flat[sel] + dy_skirt
        rf = r_flat[sel]
        gf = g_flat[sel]
        bf = b_flat[sel]
        if dy_skirt >= 2:
            rf = (rf.astype(np.uint16) * 86 // 100).astype(np.uint8)
            gf = (gf.astype(np.uint16) * 85 // 100).astype(np.uint8)
            bf = (bf.astype(np.uint16) * 84 // 100).astype(np.uint8)
        for dx in (-1, 0, 1):
            px = xs + dx
            valid = (px >= 0) & (px < OUT_W) & (ys >= 0) & (ys < OUT_H)
            out_arr[ys[valid], px[valid], 0] = rf[valid]
            out_arr[ys[valid], px[valid], 1] = gf[valid]
            out_arr[ys[valid], px[valid], 2] = bf[valid]

    canvas = Image.fromarray(out_arr, mode="RGB").convert("RGBA")
    overlay = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    # Subtle hand-drawn wave lines on the ocean
    rng = random.Random(1416)
    for _ in range(140):
        u = rng.uniform(GW * 0.55, GW - 6)
        v = rng.uniform(GH * 0.35, GH - 6)
        if cls_idx[int(v), int(u)] == 0:
            wx, wy = iso_proj(u, v, 0.0)
            wl = rng.uniform(10, 22)
            draw.arc((wx - wl, wy - 3, wx, wy + 3), 200, 340, fill=(96, 118, 124, 110), width=1)
            draw.arc((wx, wy - 3, wx + wl, wy + 3), 200, 340, fill=(96, 118, 124, 110), width=1)

    # Collect depth-sorted 2.5D ink-wash props (mountains & trees) strictly matching colormap classes
    props = []

    # Sample mountain peaks on mountain (5) and cliff (6) pixels (avoiding rivers!)
    for v in range(6, GH - 6, 9):
        for u in range(6, GW - 6, 9):
            c = cls_idx[v, u]
            if c in (5, 6):
                # Keep small buffer away from rivers so peaks never cover a river gorge
                if np.any(cls_idx[max(0, v - 3) : min(GH, v + 4), max(0, u - 3) : min(GW, u + 4)] == 1):
                    continue
                ju = u + rng.uniform(-3.0, 3.0)
                jv = v + rng.uniform(-3.0, 3.0)
                is_cliff = c == 6
                pw = rng.uniform(34, 52) if is_cliff else rng.uniform(24, 38)
                ph = pw * rng.uniform(0.68, 0.92)
                props.append((ju + jv, "mtn", ju, jv, pw, ph, is_cliff))

    # Sample ink-wash trees strictly inside forest (4) zones
    for v in range(4, GH - 4, 5):
        for u in range(4, GW - 4, 5):
            if cls_idx[v, u] == 4:
                if rng.random() > 0.52:
                    continue
                if np.any(cls_idx[max(0, v - 2) : min(GH, v + 3), max(0, u - 2) : min(GW, u + 3)] == 1):
                    continue
                ju = u + rng.uniform(-2.0, 2.0)
                jv = v + rng.uniform(-2.0, 2.0)
                sc = rng.uniform(0.85, 1.32)
                props.append((ju + jv, "tree", ju, jv, sc, rng.randint(0, 5), False))

    props.sort(key=lambda item: item[0])
    for item in props:
        kind = item[1]
        u, v = item[2], item[3]
        el = float(elev_smooth[min(GH - 1, max(0, int(v))), min(GW - 1, max(0, int(u)))])
        sx, sy = iso_proj(u, v, el)
        if kind == "mtn":
            draw_ink_mountain_peak(draw, sx, sy, item[4], item[5], item[6])
        else:
            draw_ink_tree(draw, sx, sy, item[4], item[5])

    canvas = Image.alpha_composite(canvas, overlay)

    # Paste our 2.5D Lam Son Main Hall sprite right at Lam Son's real map coordinates (50.8%, 47.6%)!
    hall_path = os.path.join(root_dir, "public", "sprites", "25d", "main_hall_ruined.png")
    if os.path.exists(hall_path):
        lam_u = (50.8 - MIN_PCT_X) / (MAX_PCT_X - MIN_PCT_X) * GW
        lam_v = (47.6 - MIN_PCT_Y) / (MAX_PCT_Y - MIN_PCT_Y) * GH
        lam_el = float(elev_smooth[int(lam_v), int(lam_u)])
        lx, ly = iso_proj(lam_u, lam_v, lam_el)
        hall = Image.open(hall_path).convert("RGBA")
        hw = 78
        hh = int(hw * hall.height / hall.width)
        hall_small = hall.resize((hw, hh), Image.Resampling.LANCZOS)
        canvas.alpha_composite(hall_small, (int(lx - hw / 2), int(ly - hh * 0.82)))

    # Add crisp antique ink-wash landmark labels
    label_layer = Image.new("RGBA", (OUT_W, OUT_H), (0, 0, 0, 0))
    ldraw = ImageDraw.Draw(label_layer)
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\timesbd.ttf", 17)
        title_font = ImageFont.truetype(r"C:\Windows\Fonts\timesbd.ttf", 26)
    except Exception:
        font = ImageFont.load_default()
        title_font = font

    landmarks = [
        ("Căn Cứ Lam Sơn", 50.8, 47.6, -54),
        ("Núi Chí Linh", 43.2, 46.8, -36),
        ("Thành Tây Đô", 56.8, 45.8, -22),
        ("Biển Đông", 69.5, 55.2, 0),
    ]
    for name, px_pct, py_pct, y_off in landmarks:
        lu = (px_pct - MIN_PCT_X) / (MAX_PCT_X - MIN_PCT_X) * GW
        lv = (py_pct - MIN_PCT_Y) / (MAX_PCT_Y - MIN_PCT_Y) * GH
        el = float(elev_smooth[min(GH - 1, max(0, int(lv))), min(GW - 1, max(0, int(lu)))])
        sx, sy = iso_proj(lu, lv, el)
        draw_ink_label(ldraw, sx, sy + y_off, name, font)

    # Top-left title banner
    draw_ink_label(ldraw, 315, 48, "BẢN MẪU 2.5D ISOMETRIC · THANH HÓA", title_font)

    canvas = Image.alpha_composite(canvas, label_layer).convert("RGB")
    out_path = os.path.join(root_dir, "public", "thanh_hoa_isometric_preview.png")
    canvas.save(out_path, "PNG", optimize=True)
    print(f"Saved 2.5D Isometric preview: {out_path} ({OUT_W}x{OUT_H}), props={len(props)}")


if __name__ == "__main__":
    main()
