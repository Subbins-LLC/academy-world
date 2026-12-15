# Renders a character GLB for review: full body (in its idle pose) and face close-ups with the jaw closed/open.
#   blender -b --python tools/blender/render_preview.py -- model.glb out_prefix
import bpy, sys, math
glb, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=glb)
arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
idle = bpy.data.actions.get('Idle_Loop')
if idle:
    arm.animation_data_create(); arm.animation_data.action = idle
    for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
bpy.context.scene.frame_set(10)
s = bpy.context.scene
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); s.collection.objects.link(cam); s.camera = cam
for name, rot, e in [('key', (50, 0, 30), 3.2), ('fill', (60, 0, -50), 1.2), ('back', (60, 0, 180), 1.5)]:
    l = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN')); l.data.energy = e
    l.rotation_euler = tuple(math.radians(a) for a in rot); s.collection.objects.link(l)
w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.8, 0.85, 0.9, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 0.6
eng = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
s.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in eng else 'BLENDER_EEVEE'
def shot(path, loc, rot, res):
    cam.location = loc; cam.rotation_euler = tuple(math.radians(a) for a in rot)
    s.render.resolution_x, s.render.resolution_y = res; s.render.filepath = path; bpy.ops.render.render(write_still=True)
shot(out + '-body.png', (0.0, -3.4, 1.0), (88, 0, 0), (600, 900))
body = next((o for o in s.objects if o.type == 'MESH' and o.data.shape_keys and 'jawOpen' in o.data.shape_keys.key_blocks), None)
for name, jaw, smile in (('rest', 0.0, 0.0), ('talk', 0.8, 0.0), ('smile', 0.0, 1.0)):
    if body:
        body.data.shape_keys.key_blocks['jawOpen'].value = jaw
        if 'smile' in body.data.shape_keys.key_blocks: body.data.shape_keys.key_blocks['smile'].value = smile
    shot(f'{out}-face-{name}.png', (0.0, -0.75, 1.6), (90, 0, 0), (500, 500))
