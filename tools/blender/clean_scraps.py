# Removes leftover scraps of body skin from a built character GLB, in place (keeps skeleton, animations, shape keys).
# The build step deletes skin hidden under the clothes; it can leave thin slivers that poke through the sleeves and
# toes that poke out of the boot tips. In the rest (T) pose those are small separate pieces of the body mesh, away
# from the head and hands. Run (Blender 4.x+):
#   blender -b --python tools/blender/clean_scraps.py -- in.glb out.glb
import bpy, bmesh, sys
src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)

def islands(bm):
    bm.verts.ensure_lookup_table(); seen = set(); out = []
    for v in bm.verts:
        if v.index in seen: continue
        stack = [v]; seen.add(v.index); comp = []
        while stack:
            x = stack.pop(); comp.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y.index not in seen: seen.add(y.index); stack.append(y)
        out.append(comp)
    return out

# Only ever the skin: the Quaternius base character mesh ("Superhero_Female" / "SuperHero_Male"), never the outfit.
meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
body = next(o for o in meshes if o.name.lower().startswith('superhero'))
mw = body.matrix_world
bm = bmesh.new(); bm.from_mesh(body.data)
comps = islands(bm)
top = max((mw @ v.co).z for v in bm.verts)
reach = max(abs((mw @ v.co).x) for v in bm.verts)  # fingertips in the T-pose
doomed = []
for comp in comps:
    if len(comp) >= 50: continue  # real body parts (head, hands, forearms) are big pieces
    ps = [mw @ v.co for v in comp]
    zmax = max(p.z for p in ps); xmin = min(abs(p.x) for p in ps)
    near_head = zmax > top - 0.25 and xmin < 0.12
    near_hand = xmin > reach - 0.25
    if near_head or near_hand: continue  # nails, eye/ear bits
    doomed += comp
print(f'BODY {body.name}: {len(comps)} pieces, removing {len(doomed)} scrap verts')

# Shape keys: bmesh keeps them as layers, so deleting verts keeps jawOpen consistent.
bmesh.ops.delete(bm, geom=doomed, context='VERTS')
bm.to_mesh(body.data); bm.free(); body.data.update()

bpy.ops.export_scene.gltf(filepath=dst, export_format='GLB', export_animations=True, export_morph=True,
                          export_skins=True, export_image_format='WEBP', export_yup=True)
print('WROTE', dst)
