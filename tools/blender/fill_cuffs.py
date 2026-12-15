# Closes the gap between a short sleeve's cuff and the forearm skin, in place on a built character GLB.
# The build deletes skin hidden under clothes, so each forearm ends in an open, flat cut just below the cuff. When the
# elbow bends, or the camera looks up into the sleeve (the lesson close-up), that cut shows as a jagged "cut-off" arm.
# This extends the forearm skin up inside the sleeve: the open edge near the elbow is extruded toward the shoulder in a
# few rings that taper slightly inward (so it stays inside the sleeve). New skin copies the edge's bone weights, UVs and
# shape-key data, so it bends with the arm. Keeps skeleton, animations and shape keys. Run (Blender 4.x+):
#   blender -b --python tools/blender/fill_cuffs.py -- in.glb out.glb [length_m=0.10] [rings=3] [taper=0.9]
import bpy, bmesh, sys
args = sys.argv[sys.argv.index('--') + 1:]
src, dst = args[:2]
LENGTH = float(args[2]) if len(args) > 2 else 0.10
RINGS = int(args[3]) if len(args) > 3 else 3
TAPER = float(args[4]) if len(args) > 4 else 0.9  # overall radius at the far end, as a share of the cut's radius

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
body = next(o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name.lower().startswith('superhero'))
mw = body.matrix_world
inv = mw.inverted()

bones = arm.data.bones
def bone_x(name):
    return (arm.matrix_world @ bones[name].head_local).x
elbow = {1: bone_x('lowerarm_l'), -1: bone_x('lowerarm_r')}
elbow = {s: x for s, x in elbow.items()}  # signed x of each elbow in the rest (T) pose
shoulder_dir = {s: -1.0 if x > 0 else 1.0 for s, x in elbow.items()}  # toward the body along x

bm = bmesh.new(); bm.from_mesh(body.data)
bm.verts.ensure_lookup_table()
total = 0
for side, ex in elbow.items():
    # Open edges of the skin near this elbow: the forearm's cut just below the cuff.
    edges = [e for e in bm.edges if e.is_boundary and all(abs((mw @ v.co).x - ex) < 0.12 and (mw @ v.co).x * ex > 0 for v in e.verts)]
    if not edges:
        print(f'SIDE {side}: no open edge near the elbow, nothing to do'); continue
    loop = {v for e in edges for v in e.verts}
    pts = [mw @ v.co for v in loop]
    c = sum(pts, pts[0] * 0) / len(pts)
    print(f'SIDE {side}: elbow x {ex:+.3f}, open edge {len(edges)} edges at x {c.x:+.3f}, radius {sum(((p - c).length for p in pts)) / len(pts):.3f}')
    d = shoulder_dir[side]
    cur = edges
    for r in range(RINGS):
        res = bmesh.ops.extrude_edge_only(bm, edges=cur)
        new_verts = [g for g in res['geom'] if isinstance(g, bmesh.types.BMVert)]
        cur = [g for g in res['geom'] if isinstance(g, bmesh.types.BMEdge) and all(v in new_verts for v in g.verts)]
        step = LENGTH / RINGS
        k = 1 - (1 - TAPER) / RINGS  # shrink a little per ring toward the ring's centre line
        ring = [mw @ v.co for v in new_verts]
        rc = sum(ring, ring[0] * 0) / len(ring)
        for v in new_verts:
            p = mw @ v.co
            p.x += d * step
            p.y = rc.y + (p.y - rc.y) * k
            p.z = rc.z + (p.z - rc.z) * k
            v.co = inv @ p
        total += len(new_verts)
bm.normal_update()
bm.to_mesh(body.data); bm.free(); body.data.update()
print(f'ADDED {total} verts of forearm skin inside the sleeves')

bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_morph=True,
                          export_skins=True, export_image_format='WEBP', export_yup=True)
print('WROTE', dst)
