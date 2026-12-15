# Builds one web-ready character GLB from Quaternius CC0 parts (Universal Base Characters + Modular Character Outfits
# + Universal Animation Library). Custom work done here (SPEC section 4 allows custom modeling):
#   - body, outfit, hair and eyebrows merged onto one skeleton
#   - body surface hidden under the clothes is deleted (no skin poking through), gloves removed so real hands show
#   - outfit and hair recolored per character, textures downsized for the web
#   - a "jawOpen" shape key added for lip-sync, and chosen animations attached
#
# Run (Blender 4.x):
#   SOURCES=/path/to/unzipped/packs blender -b --python tools/blender/build_character.py -- tools/blender/configs/ms-kim.json
#   then the two post-steps on the output GLB (order matters):
#     blender -b --python tools/blender/clean_scraps.py -- out.glb out.glb   (loose skin slivers)
#     blender -b --python tools/blender/fill_cuffs.py -- out.glb out.glb     (skin up inside the sleeves)
import bpy, bmesh, json, math, sys, colorsys
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

import os
_raw = open(sys.argv[sys.argv.index('--') + 1]).read().replace('${SOURCES}', os.environ.get('SOURCES', '.'))
cfg = json.loads(_raw)  # configs in tools/blender/configs use ${SOURCES} = folder with the unzipped Quaternius packs
bpy.ops.wm.read_factory_settings(use_empty=True)

def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]

# ---------- 1. Import and merge onto the body's skeleton ----------
body_objs = import_gltf(cfg['body'])
arm = next(o for o in body_objs if o.type == 'ARMATURE')
body = next(o for o in body_objs if o.type == 'MESH' and o.name.lower().startswith(cfg.get('bodyMeshPrefix', 'superhero').lower()))
parts = []
for path in cfg.get('parts', []):
    objs = import_gltf(path)
    for o in objs:
        if o.type == 'MESH' and o.name.lower().startswith('icosphere'):
            continue  # helper spheres in the source files; removed below
        if o.type == 'MESH':
            mw = o.matrix_world.copy()
            o.parent = arm
            o.matrix_world = mw
            for m in o.modifiers:
                if m.type == 'ARMATURE':
                    m.object = arm
            parts.append(o)
    for o in objs:
        if o.type == 'ARMATURE' or (o.type == 'EMPTY' and not o.children):
            bpy.data.objects.remove(o, do_unlink=True)
# remove stray helper meshes (e.g. preview spheres)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.name.lower().startswith('icosphere'):
        bpy.data.objects.remove(o, do_unlink=True)

outfit = [o for o in parts if any(k in o.name for k in cfg.get('outfitKeys', ['Peasant', 'Ranger']))]
print('BODY', body.name, 'PARTS', [o.name for o in parts], 'OUTFIT', [o.name for o in outfit])

def world_verts(o):
    return [o.matrix_world @ v.co for v in o.data.vertices]

# hand position (rest pose) to cut gloves at the wrist
hand_x = abs((arm.matrix_world @ arm.data.bones['hand_l'].head_local).x)
head_z = (arm.matrix_world @ arm.data.bones['Head'].head_local).z
neck_z = (arm.matrix_world @ arm.data.bones['neck_01'].head_local).z

# ---------- 2. Remove gloves (outfit verts past the wrist) ----------
if cfg.get('removeGloves', True):
    for o in outfit:
        bm = bmesh.new(); bm.from_mesh(o.data)
        mw = o.matrix_world
        doomed = [v for v in bm.verts if abs((mw @ v.co).x) > hand_x - cfg.get('wristMargin', 0.01)]
        bmesh.ops.delete(bm, geom=doomed, context='VERTS')
        bm.to_mesh(o.data); bm.free()
    # drop outfit accessories we don't want (by name)
    for o in list(outfit):
        if any(k in o.name for k in cfg.get('dropParts', [])):
            outfit.remove(o); bpy.data.objects.remove(o, do_unlink=True)

# ---------- 3. Delete body surface covered by clothes ----------
trees = []
for o in outfit:
    bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world)
    trees.append(BVHTree.FromBMesh(bm)); bm.free()
cover = cfg.get('coverDistance', 0.08)
bm = bmesh.new(); bm.from_mesh(body.data); bm.normal_update()  # normals are needed for the outward ray test
mw = body.matrix_world
nmat = mw.to_3x3().inverted().transposed()
doomed = []
for v in bm.verts:
    p = mw @ v.co
    if p.z > neck_z + cfg.get('keepAboveNeck', 0.02):
        continue  # never cut the head
    n = (nmat @ v.normal).normalized()
    covered = False
    for t in trees:
        # skin is hidden if clothing sits right on it, or a ray straight out from the skin hits clothing nearby
        near = t.find_nearest(p)
        if near[0] is not None and near[3] < 0.012:
            covered = True; break
        # cast both ways (some meshes have inward normals); the short distance keeps it to nearby clothing
        if t.ray_cast(p + n * 0.001, n, cover)[0] is not None or t.ray_cast(p - n * 0.001, -n, cover)[0] is not None:
            covered = True; break
    if covered:
        doomed.append(v)
bmesh.ops.delete(bm, geom=doomed, context='VERTS')
bm.to_mesh(body.data); bm.free()
print('DELETED body verts under clothes:', len(doomed))

# ---------- 4. Lip-sync shape key: jaw opens slightly ----------
if cfg.get('jaw', True):
    eyes = next((o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('eyes')), None)
    eye_z = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices) if eyes else head_z + 0.08
    mouth_z = eye_z + cfg.get('mouthOffset', -0.068)
    chin_z = mouth_z - 0.07
    if not body.data.shape_keys: body.shape_key_add(name='Basis')
    key = body.shape_key_add(name='jawOpen')
    inv = mw.inverted()
    pivot = Vector((0, cfg.get('jawPivotY', 0.02), mouth_z + 0.035))  # behind the mouth, under the ears
    angle = math.radians(cfg.get('jawDegrees', 9))
    rot = Matrix.Rotation(angle, 4, 'X')
    front_y = min((mw @ v.co).y for v in body.data.vertices if (mw @ v.co).z > mouth_z - 0.02 and (mw @ v.co).z < mouth_z + 0.02)
    moved = 0
    for i, v in enumerate(body.data.vertices):
        p = mw @ v.co
        if p.z > mouth_z - 0.002 or p.z < chin_z - 0.03 or abs(p.x) > 0.06 or p.y > front_y + 0.07:
            continue
        # full weight on the chin, fading out toward the mouth line and the jaw edges
        w = min(1.0, (mouth_z - p.z) / 0.012) * max(0.0, 1 - max(0.0, abs(p.x) - 0.035) / 0.025)
        q = pivot + (rot @ (p - pivot) - (p - pivot)) * w + (p - pivot)
        key.data[i].co = inv @ q
        moved += 1
    print('JAW verts', moved, 'mouth_z', round(mouth_z, 3))

    if cfg.get('smile', False):
        # "smile": mouth corners up and slightly back, cheeks lift a little
        nrm3 = mw.to_3x3().inverted().transposed()
        smile = body.shape_key_add(name='smile')
        lifted = 0
        for i, v in enumerate(body.data.vertices):
            p = mw @ v.co
            ax = abs(p.x)
            dz = p.z - mouth_z
            if p.y > front_y + 0.03 or ax > 0.042 or ax < 0.012 or abs(dz) > 0.016:
                continue
            if (nrm3 @ v.normal).y > -0.25:
                continue  # only skin that faces forward; never the inside of the mouth
            # only around the mouth corners (|x| ~ 0.024): up and a little out
            wx = max(0.0, 1 - abs(ax - 0.025) / 0.013)
            wz = max(0.0, 1 - abs(dz) / 0.016)
            w = (wx * wz) ** 1.5
            if w <= 0: continue
            q = p + Vector((math.copysign(0.0012, p.x) * w, 0.0008 * w, 0.0028 * w))
            smile.data[i].co = inv @ q
            lifted += 1
        print('SMILE verts', lifted)

# ---------- 5. Swap and recolor textures ----------
for old, new in cfg.get('swapImages', {}).items():
    for img in bpy.data.images:
        if old.lower() in img.name.lower():
            img.filepath = new; img.reload(); print('SWAPPED', img.name, '->', new.split('/')[-1])

def recolor(img_name_part, fn):
    for img in bpy.data.images:
        n = img.name.lower()
        if img_name_part.lower() in n and img.size[0] > 0 and not any(k in n for k in ('normal', 'orm', 'rough')):
            w, h = img.size
            px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px)
            px = px.reshape(-1, 4)
            px[:, :3] = fn(px[:, :3])
            img.pixels.foreach_set(px.ravel()); img.update(); img.pack()
            print('RECOLORED', img.name)

def hue_shift(rgb, deg, sat_mul=1.0, val_mul=1.0):
    import colorsys as cs
    out = rgb.copy()
    # vectorized HSV via numpy
    r, g, b = rgb[:, 0], rgb[:, 1], rgb[:, 2]
    mx = np.max(rgb, axis=1); mn = np.min(rgb, axis=1); d = mx - mn + 1e-8
    hh = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) / 6.0
    ss = np.where(mx > 0, (mx - mn) / (mx + 1e-8), 0); vv = mx
    hh = (hh + deg / 360.0) % 1.0; ss = np.clip(ss * sat_mul, 0, 1); vv = np.clip(vv * val_mul, 0, 1)
    i = np.floor(hh * 6).astype(int) % 6; f = hh * 6 - np.floor(hh * 6)
    p = vv * (1 - ss); q = vv * (1 - f * ss); t = vv * (1 - (1 - f) * ss)
    choices = [np.stack(c, 1) for c in [(vv, t, p), (q, vv, p), (p, vv, t), (p, q, vv), (t, p, vv), (vv, p, q)]]
    for k in range(6): out[i == k] = choices[k][i == k]
    return out

for rule in cfg.get('recolor', []):
    if rule['type'] == 'hue':
        recolor(rule['image'], lambda c, r=rule: hue_shift(c, r['deg'], r.get('sat', 1.0), r.get('val', 1.0)))
    elif rule['type'] == 'iris':
        # recolor the colored part of an eye texture (iris), keep the white and highlights
        col = np.array(rule['rgb'], dtype=np.float32)
        def iris(c, col=col):
            mx = c.max(axis=1); mn = c.min(axis=1)
            mask = ((mx - mn) > 0.06) | (mx < 0.6)
            out = c.copy(); out[mask] = (c[mask].mean(axis=1, keepdims=True) ** 0.8) * col * 2.0
            return out
        recolor(rule['image'], iris)
    elif rule['type'] == 'tint':
        col = np.array(rule['rgb'], dtype=np.float32)
        recolor(rule['image'], lambda c, col=col, s=rule.get('strength', 1.0): (c.mean(axis=1, keepdims=True) ** 0.9) * col * 2.2 * s + c * (1 - s))

# ---------- 6. Animations from the Universal Animation Library ----------
keep = cfg.get('animations', ['Idle_Loop', 'Walk_Loop'])
ual = import_gltf(cfg['animationsFile'])
arm.animation_data_create()
for name in keep:
    act = bpy.data.actions.get(name)
    if not act:
        print('MISSING ACTION', name); continue
    track = arm.animation_data.nla_tracks.new(); track.name = name
    strip = track.strips.new(name, int(act.frame_range[0]), act); strip.name = name
for o in ual:
    if o.name in bpy.data.objects: bpy.data.objects.remove(o, do_unlink=True)
for act in list(bpy.data.actions):
    if act.name not in keep: bpy.data.actions.remove(act)

# ---------- 7. Drop missing textures, smaller textures for the web ----------
for m in bpy.data.materials:
    if not m.use_nodes: continue
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE' and (not n.image or n.image.size[0] == 0):
            print('DROPPED missing texture in', m.name); m.node_tree.nodes.remove(n)
size = cfg.get('textureSize', 1024)
for img in bpy.data.images:
    if img.size[0] > size:
        img.scale(size, size); img.pack()

bpy.ops.export_scene.gltf(
    filepath=cfg['out'], export_format='GLB', export_animation_mode='NLA_TRACKS', export_morph=True,
    export_image_format=cfg.get('imageFormat', 'WEBP'), export_image_quality=82, export_apply=False,
)
print('EXPORTED', cfg['out'])
