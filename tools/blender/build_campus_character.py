# Builds a campus character (Ms. Kim and everyone else) from the Quaternius CC0 Universal Base Characters body, with clothes made FROM the
# body itself instead of a foreign outfit pack. Why: the old build stitched a fantasy outfit onto a superhero body,
# cut gloves off and pushed skin into the sleeves; every seam glitched (jagged cuffs, loose flaps, skin poking through).
#
# How the clothes work ("shells"): the body's own faces for a region (top, trousers, shoes) are copied, pushed out a
# few millimetres along their normals, and given a fabric material. A shell has the body's exact topology and skin
# weights, so it bends exactly like the body: nothing can poke through, and the body faces it fully covers are deleted.
# Each shell's open edges are turned in (a hem), so a sleeve or collar opening shows fabric thickness, never a gap.
#
# Also: friendlier brows (inner ends raised, thinner), hair with clean shading, a "jawOpen" shape for lip-sync,
# Universal Animation Library clips, web-sized textures.
#
# Run (Blender 4.x/5.x):
#   SOURCES=/folder/with/dl-ubc+dl-ual blender -b --python tools/blender/build_campus_character.py -- tools/blender/configs/ms-kim.json
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Vector, Matrix

_raw = open(sys.argv[sys.argv.index('--') + 1]).read().replace('${SOURCES}', os.environ.get('SOURCES', '.'))
cfg = json.loads(_raw)
bpy.ops.wm.read_factory_settings(use_empty=True)


def import_gltf(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


# ---------- 1. Body, hair, brows on one skeleton ----------
body_objs = import_gltf(cfg['body'])
arm = next(o for o in body_objs if o.type == 'ARMATURE')
body = next(o for o in body_objs if o.type == 'MESH' and o.name.lower().startswith('superhero'))
for path in cfg.get('parts', []):
    objs = import_gltf(path)
    for o in objs:
        if o.type == 'MESH' and not o.name.lower().startswith('icosphere'):
            mw = o.matrix_world.copy(); o.parent = arm; o.matrix_world = mw
            for m in o.modifiers:
                if m.type == 'ARMATURE': m.object = arm
    for o in objs:
        if o.type == 'ARMATURE' or (o.type == 'EMPTY' and not o.children):
            bpy.data.objects.remove(o, do_unlink=True)
for o in list(bpy.data.objects):
    if o.type == 'MESH' and o.name.lower().startswith('icosphere'):
        bpy.data.objects.remove(o, do_unlink=True)

bw = lambda n: arm.matrix_world @ arm.data.bones[n].head_local
neck_z = bw('neck_01').z
head_z = bw('Head').z
pelvis_z = bw('pelvis').z
ankle_z = bw('foot_l').z
mw = body.matrix_world
nmat = mw.to_3x3().inverted().transposed()

# ---------- 2. Which body region each vertex belongs to ----------
groups = {g.index: g.name for g in body.vertex_groups}
TOP_BONES = {'spine_01', 'spine_02', 'spine_03', 'clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r'}
LEG_BONES = {'pelvis', 'thigh_l', 'thigh_r', 'calf_l', 'calf_r'}
FOOT_BONES = {'foot_l', 'foot_r', 'ball_l', 'ball_r', 'ball_leaf_l', 'ball_leaf_r'}
sleeve_end = cfg.get('sleeveEnd', 0.82)  # 0 = elbow, 1 = wrist
collar = cfg.get('collarHeight', 0.035)  # metres of neck the collar covers above the neck joint
top_down = cfg.get('topBelowPelvis', 0.11)  # the top hangs this far below the pelvis joint (untucked)


def forearm_t(p, side):
    e, w = bw(f'lowerarm_{side}'), bw(f'hand_{side}')
    d = w - e
    return (p - e).dot(d) / d.length_squared


def region(v):
    p = mw @ v.co
    if not v.groups: return None
    weights = {groups[g.group]: g.weight for g in v.groups}
    dom = max(weights, key=weights.get)
    if dom in FOOT_BONES or (dom.startswith('calf') and p.z < ankle_z + cfg.get('shoeAboveAnkle', 0.05)):
        return 'shoes'
    if dom.startswith('lowerarm'):
        return 'top' if forearm_t(p, dom[-1]) < sleeve_end else None
    if dom.startswith('hand') or dom.startswith(('index', 'middle', 'ring', 'pinky', 'thumb')):
        return None
    if dom in TOP_BONES:
        return 'top'
    if dom == 'neck_01':
        return 'top' if p.z < neck_z + collar else None
    if dom in LEG_BONES:
        # the top also covers the hips (untucked), the trousers sit underneath it
        return 'top+legs' if p.z > pelvis_z - top_down and dom == 'pelvis' else 'legs'
    return None


reg = [region(v) for v in body.data.vertices]
in_set = lambda i, s: reg[i] is not None and (reg[i] == s or (s in ('top', 'legs') and reg[i] == 'top+legs'))


# ---------- 3. Shells ----------
def make_material(name, rgb, rough=0.85):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = rough
    return m


def srgb(hexs):
    c = [int(hexs[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


shell_objs = []


def make_shell(name, s, offset, color, trim=None, smooth=0, loosen=0.0):
    """Copy the body faces whose vertices are all in region s, push them out, hem the openings.
    smooth: relaxation passes that soften body contours (a knit top drapes, it doesn't cling); the opening and two rings
    next to it never move, so hems stay where the skin is. loosen: extra offset after smoothing."""
    me = body.data.copy(); me.name = name
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.parent = arm; ob.matrix_world = body.matrix_world.copy()
    for g in body.vertex_groups: ob.vertex_groups.new(name=g.name)
    if me.shape_keys:
        ob.shape_key_clear()
    mod = ob.modifiers.new('Armature', 'ARMATURE'); mod.object = arm
    bm = bmesh.new(); bm.from_mesh(me); bm.normal_update()
    bm.verts.ensure_lookup_table()
    keep = {f for f in bm.faces if all(in_set(v.index, s) for v in f.verts)}
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f not in keep], context='FACES')
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    bm.normal_update()
    normals = {v: v.normal.copy() for v in bm.verts}
    for v in bm.verts: v.co += normals[v] * offset
    if smooth:
        pinned = {v for e in bm.edges if e.is_boundary for v in e.verts}
        for _ in range(2):
            pinned |= {e.other_vert(v) for v in list(pinned) for e in v.link_edges}
        free = [v for v in bm.verts if v not in pinned]
        for _ in range(smooth):
            bmesh.ops.smooth_vert(bm, verts=free, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.normal_update()
        for v in free: v.co += v.normal * loosen
        bm.normal_update()
        normals = {v: v.normal.copy() for v in bm.verts}
    # hem: extrude every open edge and tuck it back under the shell, toward the body
    boundary = [e for e in bm.edges if e.is_boundary]
    if boundary:
        ret = bmesh.ops.extrude_edge_only(bm, edges=boundary)
        new_verts = [g for g in ret['geom'] if isinstance(g, bmesh.types.BMVert)]
        for v in new_verts:
            src = next((e.other_vert(v) for e in v.link_edges if e.other_vert(v) in normals), None)
            n = normals.get(src, Vector((0, 0, 0)))
            v.co -= n * (offset + 0.004)
    bm.to_mesh(me); bm.free()
    me.materials.clear()
    me.materials.append(make_material(name + '_fabric', srgb(color)))
    if trim:
        # a second colour on faces picked by trim(p) -> True (e.g. the blouse collar and cuffs)
        me.materials.append(make_material(name + '_trim', srgb(trim[0])))
        for poly in me.polygons:
            c = mw @ poly.center
            if trim[1](c): poly.material_index = 1
    for poly in me.polygons: poly.use_smooth = True
    shell_objs.append(ob)
    print('SHELL', name, len(me.vertices), 'verts', len(me.polygons), 'faces')
    return ob


def is_trim(c):
    # blouse collar: the band of the top closest to the neck; cuffs: last few cm of each sleeve
    if c.z > neck_z - cfg.get('collarBand', 0.045) and abs(c.x) < 0.11: return True
    for side, sx in (('l', 1), ('r', -1)):
        if c.x * sx > 0 and abs(c.x) > abs(bw(f'lowerarm_{side}').x) * 0.9:
            t = forearm_t(c, side)
            if sleeve_end - cfg.get('cuffWidth', 0.12) < t < sleeve_end + 0.05: return True
    return False


C = cfg.get('colors', {})
make_shell('Top', 'top', cfg.get('topOffset', 0.009), C.get('top', '#2c3e6e'), (C['trim'], is_trim) if C.get('trim') else None,
           smooth=cfg.get('topSmooth', 0), loosen=cfg.get('topLoosen', 0.0))
make_shell('Trousers', 'legs', cfg.get('legsOffset', 0.006), C.get('legs', '#3b3f4a'))
make_shell('Shoes', 'shoes', cfg.get('shoesOffset', 0.006), C.get('shoes', '#4a3324'))

# body faces fully hidden under a shell (none of their vertices on a shell's edge) are removed: no skin can poke out
bm = bmesh.new(); bm.from_mesh(body.data); bm.verts.ensure_lookup_table()
covered_v = [reg[i] is not None for i in range(len(reg))]
edge_v = set()
for e in bm.edges:
    a, b = e.verts
    if covered_v[a.index] != covered_v[b.index]:
        edge_v.add(a.index); edge_v.add(b.index)
# one more ring inward stays, so the hem always has skin under it
ring2 = set()
for v in bm.verts:
    if v.index in edge_v:
        for e in v.link_edges: ring2.add(e.other_vert(v).index)
edge_v |= ring2
doomed = [f for f in bm.faces if all(covered_v[v.index] and v.index not in edge_v for v in f.verts)]
bmesh.ops.delete(bm, geom=doomed, context='FACES')
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
bm.to_mesh(body.data); bm.free()
print('BODY faces removed under clothes:', len(doomed))

# ---------- 3b. Hair: consistent outward normals (some hair cards face inward and shade black beside the face) ----------
for o in bpy.data.objects:
    if o.type == 'MESH' and o.name.lower().startswith('hair') and cfg.get('fixHairNormals', True):
        hb = bmesh.new(); hb.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(hb, faces=hb.faces)
        hb.to_mesh(o.data); hb.free()
        o.data.update()
        print('HAIR normals recalculated', o.name)

# ---------- 4. Friendlier brows: thinner, inner ends lifted (no frown) ----------
brows = next((o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('eyebrows')), None)
if brows and cfg.get('removeBrows'):
    # Female faces carry soft painted brows in their cleaned texture (tools/blender/prep_faces.py); the stock brow
    # cards read as heavy and stern in the close-up.
    bpy.data.objects.remove(brows, do_unlink=True)
    brows = None
if brows:
    bmw = brows.matrix_world; inv = bmw.inverted()
    cz = sum((bmw @ v.co).z for v in brows.data.vertices) / len(brows.data.vertices)
    for v in brows.data.vertices:
        p = bmw @ v.co
        p.z = cz + (p.z - cz) * cfg.get('browThin', 0.75)
        inner = max(0.0, 1 - abs(p.x) / cfg.get('browHalfWidth', 0.045))
        p.z += inner * cfg.get('browLift', 0.0035)
        v.co = inv @ p

# ---------- 5. Lip-sync jaw shape (same method as build_character.py); off for staff who never get a close-up ----------
def add_jaw():
    eyes = next((o for o in bpy.data.objects if o.type == 'MESH' and o.name.lower().startswith('eyes')), None)
    eye_z = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices) if eyes else head_z + 0.08
    mouth_z = eye_z + cfg.get('mouthOffset', -0.068)
    chin_z = mouth_z - 0.07
    if not body.data.shape_keys: body.shape_key_add(name='Basis')
    key = body.shape_key_add(name='jawOpen')
    inv = mw.inverted()
    pivot = Vector((0, cfg.get('jawPivotY', 0.02), mouth_z + 0.035))
    rot = Matrix.Rotation(math.radians(cfg.get('jawDegrees', 9)), 4, 'X')
    front_y = min((mw @ v.co).y for v in body.data.vertices if mouth_z - 0.02 < (mw @ v.co).z < mouth_z + 0.02)
    for i, v in enumerate(body.data.vertices):
        p = mw @ v.co
        if p.z > mouth_z - 0.002 or p.z < chin_z - 0.03 or abs(p.x) > 0.06 or p.y > front_y + 0.07:
            continue
        w = min(1.0, (mouth_z - p.z) / 0.012) * max(0.0, 1 - max(0.0, abs(p.x) - 0.035) / 0.025)
        key.data[i].co = inv @ (pivot + (rot @ (p - pivot) - (p - pivot)) * w + (p - pivot))


if cfg.get('jaw', True):
    add_jaw()

# ---------- 6. Textures: lighter skin, hair colour ----------
for old, new in cfg.get('swapImages', {}).items():
    for img in bpy.data.images:
        if old.lower() in img.name.lower():
            img.filepath = new; img.reload()


def recolor(part, fn):
    for img in bpy.data.images:
        n = img.name.lower()
        if part.lower() in n and img.size[0] > 0 and not any(k in n for k in ('normal', 'orm', 'rough')):
            w, h = img.size
            px = np.empty(w * h * 4, dtype=np.float32); img.pixels.foreach_get(px)
            px = px.reshape(-1, 4); px[:, :3] = fn(px[:, :3])
            img.pixels.foreach_set(px.ravel()); img.update(); img.pack()


for rule in cfg.get('recolor', []):
    if rule['type'] == 'tint':
        col = np.array(rule['rgb'], dtype=np.float32)
        # floor: the darkest texels (hair roots) never go below this share of the tint, so partings don't read as black holes
        recolor(rule['image'], lambda c, col=col, s=rule.get('strength', 1.0), f=rule.get('floor', 0.0):
                ((f + (1 - f) * c.mean(axis=1, keepdims=True) ** 0.9) * col * 2.2) * s + c * (1 - s))

# ---------- 7. Animations ----------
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

# ---------- 8. Web export ----------
for m in bpy.data.materials:
    if not m.use_nodes: continue
    for n in list(m.node_tree.nodes):
        if n.type == 'TEX_IMAGE' and (not n.image or n.image.size[0] == 0):
            m.node_tree.nodes.remove(n)
size = cfg.get('textureSize', 1024)
for img in bpy.data.images:
    if img.size[0] > size:
        img.scale(size, size); img.pack()
if cfg.get('blend'):
    bpy.ops.wm.save_as_mainfile(filepath=cfg['blend'])
bpy.ops.export_scene.gltf(filepath=cfg['out'], export_format='GLB', export_animation_mode='NLA_TRACKS', export_morph=True,
                          export_image_format=cfg.get('imageFormat', 'WEBP'), export_image_quality=82, export_apply=False)
print('EXPORTED', cfg['out'])
