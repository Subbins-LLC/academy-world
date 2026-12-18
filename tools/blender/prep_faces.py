# Cleans up the Quaternius CC0 base-character faces for Academy World (run once; output PNGs are committed in
# tools/blender/textures/ and wired into tools/blender/configs/*.json).
#
# Why: the stock face textures have heavy dark rings around the eyes and red/pink eyelids, and the eye texture's
# sclera sits in a pink surround. In the lesson close-up that read as gaunt and red-eyed. This script:
#   - paints the eye sockets and eyelids in natural skin tone (keeping soft shading),
#   - turns the eye texture's pink surround into skin tone and cleans the sclera to soft white,
#   - softens the bright coral lips to a natural lip colour,
#   - paints soft, feathered eyebrows on the female faces (the heavy brow cards are removed in the build).
#
# Run: SOURCES=/folder/with/dl-ubc python3 tools/blender/prep_faces.py
import os
import numpy as np
from PIL import Image, ImageFilter

SRC = os.environ.get('SOURCES', '.')
TEX = os.path.join(SRC, 'dl-ubc/x/Universal Base Characters[Standard]/Base Characters/Textures')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'textures')
os.makedirs(OUT, exist_ok=True)


def blur(arr, r):
    """Gaussian blur of a float HxW array (0..1)."""
    im = Image.fromarray(np.clip(arr * 255, 0, 255).astype(np.uint8))
    return np.asarray(im.filter(ImageFilter.GaussianBlur(r))).astype(np.float32) / 255


def dilate(mask, r):
    """Approximate dilation by r pixels: downsample, small MaxFilter, upsample."""
    k = 4
    h, w = mask.shape
    small = Image.fromarray((mask * 255).astype(np.uint8)).resize((max(1, w // k), max(1, h // k)), Image.BILINEAR)
    rad = max(1, int(round(r / k)))
    small = small.filter(ImageFilter.MaxFilter(2 * rad + 1)).resize((w, h), Image.BILINEAR)
    return np.asarray(small).astype(np.float32) / 255


def clean_skin(src_name, dst_name, brows=False):
    im = Image.open(os.path.join(TEX, src_name)).convert('RGB')
    full = np.asarray(im).astype(np.float32)
    # Work on the face island (upper-left of the atlas) so everything stays fast.
    X0, Y0, X1, Y1 = 0, 0, 760, 720
    a = full[Y0:Y1, X0:X1].copy()
    h, w, _ = a.shape
    yy, xx = np.mgrid[Y0:Y1, X0:X1]

    # --- 1. Eye sockets: pink eyelids/eyeballs + dark ring around them -> natural skin ---
    eye_band = (yy > 280) & (yy < 450) & (xx > 180) & (xx < 580)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    pink = ((r - g) > 42) & (r > 110) & eye_band
    ring = dilate(pink.astype(np.float32), 56)
    region = ring * eye_band
    around = (dilate(ring, 18) > 0.5) & (ring < 0.5) & (yy > 250) & (yy < 470)
    skin = np.median(a[around], axis=0)
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    skin_lum = float(0.299 * skin[0] + 0.587 * skin[1] + 0.114 * skin[2])
    # Smooth skin field: fill the bad (pink or dark ring) pixels with the median skin colour and blur heavily, so the
    # replacement follows the face's own shading gradient and has no visible patch edge.
    bad = pink | ((ring > 0.5) & (lum < skin_lum * 0.96))
    filled = a.copy()
    filled[bad] = skin
    field = np.stack([blur(filled[..., c] / 255.0, 36) for c in range(3)], axis=-1) * 255.0
    soft = blur(region, 14)
    core = blur(pink.astype(np.float32), 5)
    m = np.clip(np.maximum(soft * 0.96, core), 0, 1)[..., None]
    a = a * (1 - m) + field * m

    # --- 2. Lips: soften bright coral to a natural rose ---
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lip_box = (yy > 470) & (yy < 610) & (xx > 260) & (xx < 500)
    lip = ((r - g) > 34) & lip_box
    lip_m = blur(dilate(lip.astype(np.float32), 3), 4)[..., None]
    lip_target = a * 0.42 + skin[None, None, :] * 0.58
    a = a * (1 - lip_m) + lip_target * lip_m

    # --- 3. Optional: soft painted eyebrows (female faces; the card brows are removed in the build) ---
    if brows:
        layer = np.zeros((h, w), dtype=np.float32)
        for (x0, xp, x1, y0, yp, y1) in [(392, 458, 524, 328, 306, 320), (370, 302, 236, 328, 306, 320)]:
            t = np.linspace(0, 1, 60)
            bx = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * xp + t ** 2 * x1
            by = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * yp + t ** 2 * y1
            th = (2.2 + 5.6 * np.sin(np.clip(t * 1.15, 0, 1) * np.pi) ** 0.8) * (1 - 0.6 * t)
            x_lo, x_hi = max(0, int(bx.min() - 24) - X0), min(w, int(bx.max() + 24) - X0)
            y_lo, y_hi = max(0, int(by.min() - 24) - Y0), min(h, int(by.max() + 24) - Y0)
            gy, gx = np.mgrid[y_lo + Y0:y_hi + Y0, x_lo + X0:x_hi + X0]
            d = np.full(gx.shape, 1e9, dtype=np.float32)
            for i in range(len(t)):
                dd = (gx - bx[i]) ** 2 + (gy - by[i]) ** 2
                d = np.minimum(d, dd / (th[i] ** 2))
            stroke = np.clip(1.0 - np.sqrt(d), 0, 1) ** 0.8
            layer[y_lo:y_hi, x_lo:x_hi] = np.maximum(layer[y_lo:y_hi, x_lo:x_hi], stroke)
        layer = blur(layer, 2.2)
        brow_col = np.array([52, 32, 23], dtype=np.float32)
        alpha = np.clip(layer * 0.82, 0, 0.82)[..., None]
        a = a * (1 - alpha) + (a * 0.35 + brow_col[None, None, :] * 0.65) * alpha

    full[Y0:Y1, X0:X1] = a
    Image.fromarray(np.clip(full, 0, 255).astype(np.uint8)).save(os.path.join(OUT, dst_name), optimize=True)
    print('wrote', dst_name, 'skin', skin.round(0))


def clean_eye(dst_name, skin_rgb=(180, 135, 95)):
    im = Image.open(os.path.join(TEX, 'T_Eye_Brown.png')).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    pink = ((r - g) > 42).astype(np.float32)
    m = blur(pink, 3)
    shade = np.clip(lum / 110.0, 0.7, 1.15)
    target = np.array(skin_rgb, dtype=np.float32)[None, None, :] * shade[..., None]
    a = a * (1 - m[..., None]) + target * m[..., None]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.299 * r + 0.587 * g + 0.114 * b
    sat = a.max(axis=-1) - a.min(axis=-1)
    sclera = ((lum > 105) & (sat < 55)).astype(np.float32)
    s = blur(sclera, 1.5)[..., None]
    white = np.array([238, 234, 228], dtype=np.float32)[None, None, :] * np.clip(lum / 150.0, 0.72, 1.08)[..., None]
    a = a * (1 - s) + white * s
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(os.path.join(OUT, dst_name), optimize=True)
    print('wrote', dst_name)


clean_skin('T_Superhero_Female_Light_BaseColor.png', 'female_light_skin.png', brows=True)
clean_skin('T_Superhero_Female_Dark_BaseColor.png', 'female_dark_skin.png', brows=True)
clean_skin('T_Superhero_Male_Ligh.png', 'male_light_skin.png', brows=False)
clean_eye('eye_brown_clean.png')
