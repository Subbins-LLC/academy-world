# Face refresh for the built campus characters (Dec 19): a friendlier, more polished face on the existing models,
# with no new assets. Works on a finished GLB (made by build_campus_character.py) and writes it back in place.
#
# Each skin texel is mapped to its 3D position on the head (by rasterising the body's UV triangles), so every change
# is placed in 3D around the character's own eyes, brows, cheeks and mouth instead of hand-picked pixels:
#   - the dark grey ring around the eye sockets (the "tired" look, female faces) is lifted to the surrounding skin tone,
#   - male faces keep their own eyes and brows (already well defined): only an even lip tone and the scalp colour,
#   - a soft lash line along each upper lid (a small lift at the outer corner on the female faces),
#   - defined, tapered brows in the character's hair colour,
#   - a light warm blush and softer, rosier lips (female faces), lips only evened out (male faces),
#   - a hairline: scalp texels above the forehead take the hair colour, so a centre parting no longer shows a
#     wedge of bare skin down the forehead.
#
# Run (Blender 4.x/5.x):
#   blender -b --python tools/blender/refresh_face.py -- public/models/academy/ms-kim.glb female "#3a2820" 0.0 1.6 /tmp/kim-skin.png
#   python3 tools/blender/patch_glb_image.py public/models/academy/ms-kim.glb female_light_skin /tmp/kim-skin.png
#   (arguments: model, female|male, hair colour, parting start above the brows (m), parting spread, output PNG)
import bpy, sys, math
import numpy as np

args = sys.argv[sys.argv.index('--') + 1:]
glb, kind = args[0], args[1]
OUT_PNG = args[5] if len(args) > 5 else glb.replace('.glb', '-skin.png')
hair_hex = args[2] if len(args) > 2 else 'auto'
female = kind == 'female'  # (refined below for 'auto' once the model is loaded)
# How far above the brows the parting's triangle starts, and how fast it widens (metres of width per metre of height).
PART_DROP = float(args[3]) if len(args) > 3 else 0.012
PART_SPREAD = float(args[4]) if len(args) > 4 else 1.1

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm = next(o for o in bpy.data.objects if o.type == 'ARMATURE')
body = next((o for o in bpy.data.objects if o.type == 'MESH' and o.data.shape_keys and 'jawOpen' in o.data.shape_keys.key_blocks), None) \
    or next(o for o in bpy.data.objects if o.type == 'MESH' and 'superhero' in o.name.lower())
# Characters that already have brow meshes keep them (no painted brows on top).
has_brow_mesh = any(o.type == 'MESH' and 'eyebrow' in o.name.lower() for o in bpy.data.objects)
eyes = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('eye'))
mat = body.data.materials[0]
if kind == 'auto':
    female = 'female' in body.name.lower()
# The character's hair colour: given, or measured from its own hair texture ('auto'), so the scalp and brows match.
if hair_hex == 'auto':
    hair_obj = next(o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('hair'))
    himg = next(n.image for n in hair_obj.data.materials[0].node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'normal' not in n.image.name.lower())
    hp = np.array(himg.pixels[:], np.float32).reshape(-1, 4)
    hp = hp[(hp[:, 3] > 0.5) & (hp[:, :3].sum(1) > 0.05)]
    HAIR = np.median(hp[:, :3], axis=0).astype(np.float32)
else:
    HAIR = np.array([int(hair_hex[i:i + 2], 16) / 255 for i in (1, 3, 5)], np.float32)
BROW = HAIR * 0.72
skin_node = next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'skin' in n.image.name.lower()) \
    if any(n.type == 'TEX_IMAGE' and n.image and 'skin' in n.image.name.lower() for n in mat.node_tree.nodes) \
    else next(n for n in mat.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image and 'basecolor' in n.image.name.lower())
img = skin_node.image
W, H = img.size
px = np.array(img.pixels[:], np.float32).reshape(H, W, 4)  # bottom row first
rgb = px[..., :3].copy()

# ---------- texel -> 3D position (head only) ----------
mw = body.matrix_world
me = body.data
uvl = me.uv_layers.active.data
me.calc_loop_triangles()
co = np.array([mw @ v.co for v in me.vertices], np.float32)
P = np.full((H, W, 3), np.nan, np.float32)
head_z = co[:, 2].max() - 0.26
for t in me.loop_triangles:
    vi = [me.loops[l].vertex_index for l in t.loops]
    if co[vi, 2].min() < head_z: continue
    uv = np.array([uvl[l].uv for l in t.loops], np.float32)
    xs, ys = uv[:, 0] * W - 0.5, uv[:, 1] * H - 0.5  # pixel rows count from the bottom, like img.pixels
    x0, x1 = max(0, int(math.floor(xs.min()))), min(W - 1, int(math.ceil(xs.max())))
    y0, y1 = max(0, int(math.floor(ys.min()))), min(H - 1, int(math.ceil(ys.max())))
    if x1 < x0 or y1 < y0: continue
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1, dtype=np.float32), np.arange(y0, y1 + 1, dtype=np.float32))
    (ax, bx, cx), (ay, by, cy) = xs, ys
    den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(den) < 1e-9: continue
    w0 = ((by - cy) * (gx - cx) + (cx - bx) * (gy - cy)) / den
    w1 = ((cy - ay) * (gx - cx) + (ax - cx) * (gy - cy)) / den
    w2 = 1 - w0 - w1
    ins = (w0 >= -0.02) & (w1 >= -0.02) & (w2 >= -0.02)
    pos = w0[..., None] * co[vi[0]] + w1[..., None] * co[vi[1]] + w2[..., None] * co[vi[2]]
    P[gy[ins].astype(int), gx[ins].astype(int)] = pos[ins]
has = ~np.isnan(P[..., 0])
X, Y, Z = (np.where(has, P[..., i], 0) for i in range(3))

ev = np.array([eyes.matrix_world @ v.co for v in eyes.data.vertices], np.float32)
EYES = []
for side in (-1, 1):
    e = ev[(ev[:, 0] * side) > 0]
    c = e.mean(axis=0)
    EYES.append((c, float(np.linalg.norm(e - c, axis=1).mean())))
eye_z = float(np.mean([c[2] for c, _ in EYES]))
front_y = float(np.mean([c[1] for c, _ in EYES]))
front = has & (Y < front_y + 0.045)  # the face side of the head (forward is -Y)


def smooth(a, b, x):
    # Smoothstep from a to b; a zero-width edge (a == b, e.g. the parting's tip) is a hard step, never 0/0.
    d = np.asarray(b - a, np.float32)
    d = np.where(np.abs(d) < 1e-7, np.where(d < 0, -1e-7, 1e-7), d)
    t = np.clip((x - a) / d, 0, 1)
    return t * t * (3 - 2 * t)


def blend(mask, color, alpha):
    global rgb
    a = np.clip(np.nan_to_num(mask * alpha), 0, 1)[..., None]
    rgb = rgb * (1 - a) + np.asarray(color, np.float32) * a


lum = lambda c: c[..., 0] * 0.299 + c[..., 1] * 0.587 + c[..., 2] * 0.114

# Reference skin: the cheeks just below and outside the eyes.
cheek = front & (np.abs(np.abs(X) - abs(EYES[0][0][0]) * 1.1) < 0.012) & (np.abs(Z - (eye_z - 0.03)) < 0.01)
SKIN = np.median(rgb[cheek], axis=0) if cheek.any() else np.median(rgb[front], axis=0)

for c, r in EYES:
    dx, dz = X - c[0], Z - c[2]
    d3 = np.sqrt((X - c[0]) ** 2 + (Y - c[1]) ** 2 + (Z - c[2]) ** 2)
    ell = np.sqrt((dx / (r * 1.75)) ** 2 + (dz / (r * 1.2)) ** 2)
    near = front & (ell < 1.55)
    # 1. Lift the dark socket ring towards skin, keeping a little depth.
    shade = 0.93 + 0.05 * smooth(0.6, 1.5, ell)
    if female:  # (the male face textures have no dark socket ring to lift)
        blend(near * smooth(1.55, 1.0, ell), SKIN * shade[..., None], 0.85)
    # 2. Soft warm shading in the upper-lid crease (depth, not make-up).
    crease = front & (dz > r * 0.35) & (ell > 0.95) & (ell < 1.35)
    if female:  # (on the male faces the brow meshes already shade this area)
        blend(crease * smooth(1.35, 1.12, ell) * smooth(0.95, 1.08, ell), SKIN * np.array([0.82, 0.74, 0.72]), 0.45)
    # 3. Lash line: the skin right at the upper lid margin (where it meets the eyeball).
    margin = front & (dz > -r * 0.15) & (d3 < r * 1.22) & (np.abs(dx) < r * 1.25) & female  # (male lids wrap the eye: left as they are)
    outer = np.clip((dx * np.sign(c[0])) / (r * 1.2), 0, 1)  # 0 at the inner corner, 1 at the outer
    lash_alpha = (0.75 + 0.2 * outer) if female else 0.4
    blend(margin * smooth(r * 1.22, r * 1.08, d3), np.array([0.10, 0.07, 0.06]), lash_alpha)
    if female:  # a small lift at the outer corner
        wing = front & (dx * np.sign(c[0]) > r * 0.9) & (dx * np.sign(c[0]) < r * 1.45) & \
            (np.abs(dz - (r * 0.15 + (dx * np.sign(c[0]) - r * 0.9) * 0.45)) < r * 0.09)
        blend(wing * smooth(r * 1.45, r * 1.0, dx * np.sign(c[0])), np.array([0.10, 0.07, 0.06]), 0.7)
    # 4. Brows: a tapered arch above the eye, in the hair colour.
    side = np.sign(c[0])
    t = (X * side - (abs(c[0]) - r * 1.15)) / (r * 2.6)  # 0 at the inner end, 1 at the outer end
    arch = c[2] + r * 1.95 + r * 0.38 * np.sin(np.clip(t, 0, 1) * math.pi * 0.85)
    half = r * (0.24 - 0.13 * np.clip(t, 0, 1)) * (1.0 if female else 1.3)
    brow = front & (t > -0.04) & (t < 1.04) & (not has_brow_mesh)
    soft = smooth(half * 1.6, half * 0.7, np.abs(Z - arch)) * smooth(-0.04, 0.12, t) * smooth(1.04, 0.85, t)
    blend(brow * soft, BROW, 0.72 if female else 0.85)
    # 5. Blush (female faces): soft, warm, on the cheekbones.
    if female:
        bc = np.array([c[0] * 1.32, c[2] - r * 2.3])
        g = np.exp(-(((X - bc[0]) ** 2 + (Z - bc[1]) ** 2) / (2 * (r * 1.05) ** 2)))
        blend(front * g, np.array([0.86, 0.47, 0.45]), 0.2)

# 6. Lips: the mouth area's reddish texels, evened out (and rosier on the female faces).
mouth_z = eye_z - abs(EYES[0][0][0]) * 2.1
lipzone = front & (np.abs(X) < abs(EYES[0][0][0]) * 1.05) & (np.abs(Z - mouth_z) < 0.03)
redness = rgb[..., 0] - rgb[..., 1]
skin_red = SKIN[0] - SKIN[1]
lipmask = lipzone * smooth(skin_red + 0.05, skin_red + 0.16, redness)
L = lum(rgb)[..., None]
target = (np.array([0.78, 0.36, 0.40]) if female else SKIN * np.array([1.0, 0.86, 0.84])) * (0.55 + 0.9 * L)
blend(lipmask, np.clip(target, 0, 1), 0.6 if female else 0.4)

# 7. Hairline and parting: the scalp above the forehead takes the hair colour (soft edge), and the triangle a centre
#    parting opens down the forehead is filled with hair too, leaving a thin, lighter parting line, so it reads as a
#    natural middle part instead of a wedge of bare skin.
brow_top = eye_z + EYES[0][1] * 2.6
hairline = brow_top + 0.036 + 0.010 * (np.abs(X) / 0.05) ** 2  # a gentle curve, higher at the temples
scalp = has & (Z > hairline - 0.006)
blend(scalp * smooth(hairline - 0.006, hairline + 0.004, Z), HAIR, 0.96)
part_base = brow_top + PART_DROP
rise = np.clip(Z - part_base, 0, None)
wedge = front & (Z > part_base) & (np.abs(X) < rise * PART_SPREAD) & female  # the long, centre-parted styles
edge = smooth(rise * PART_SPREAD, rise * PART_SPREAD * 0.75, np.abs(X)) * smooth(part_base, part_base + 0.006, Z)
blend(wedge * edge, np.clip(HAIR * 1.25, 0, 1), 0.85)
line = front & (Z > part_base + 0.004) & (np.abs(X) < 0.0011 + rise * 0.02) & female
blend(line * smooth(part_base + 0.004, part_base + 0.012, Z), HAIR * 0.6 + SKIN * 0.4, 0.5)

changed_outside = int((np.abs(rgb - px[..., :3]).sum(-1) > 0.02)[~has].sum())
assert changed_outside == 0, f'{changed_outside} texels outside the head changed'
px[..., :3] = np.clip(rgb, 0, 1)
# Save the painted skin texture as a PNG (top row first); patch_glb_image.py swaps it into the GLB without
# re-exporting the model, so mesh, skeleton, animations, lip-sync shape and clothes stay byte-for-byte the same.
out = bpy.data.images.new('refreshed', W, H, alpha=True)
out.pixels[:] = px.ravel()
out.filepath_raw = OUT_PNG
out.file_format = 'PNG'
out.save()
print('REFRESHED', glb, '->', OUT_PNG, 'female' if female else 'male', 'IMAGE=' + img.name, 'skin ref', SKIN.round(3).tolist(), 'hair', HAIR.round(3).tolist())
