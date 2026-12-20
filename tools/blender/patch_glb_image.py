# Replace one embedded image in a GLB with a new picture, leaving everything else byte-for-byte unchanged
# (mesh, skeleton, animations, morph targets, materials, other textures). Used by refresh_face.py.
#   python3 tools/blender/patch_glb_image.py model.glb <image name> new.png [webp quality]
import io, json, struct, sys
from PIL import Image

glb_path, image_name, png_path = sys.argv[1:4]
quality = int(sys.argv[4]) if len(sys.argv) > 4 else 85

data = open(glb_path, 'rb').read()
magic, version, _ = struct.unpack_from('<III', data, 0)
assert magic == 0x46546C67, 'not a GLB'
off = 12
chunks = []
while off < len(data):
    length, kind = struct.unpack_from('<II', data, off)
    chunks.append([kind, data[off + 8: off + 8 + length]])
    off += 8 + length
gltf = json.loads(chunks[0][1].decode('utf-8'))
bin_chunk = chunks[1][1]

img = next((i for i in gltf['images'] if i.get('name') == image_name), None)
assert img is not None, f"no image named {image_name}: {[i.get('name') for i in gltf['images']]}"
mime = img.get('mimeType', 'image/webp')
pic = Image.open(png_path).convert('RGB')
buf = io.BytesIO()
if mime == 'image/webp': pic.save(buf, 'WEBP', quality=quality, method=6)
elif mime == 'image/png': pic.save(buf, 'PNG', optimize=True)
else: pic.save(buf, 'JPEG', quality=quality)
new_bytes = buf.getvalue()

# Rebuild the binary buffer: every buffer view keeps its data; the image's view gets the new bytes. Views stay 4-byte
# aligned, as glTF requires for vertex data.
target = img['bufferView']
views = gltf['bufferViews']
out = bytearray()
for i, v in enumerate(views):
    chunk = new_bytes if i == target else bin_chunk[v.get('byteOffset', 0): v.get('byteOffset', 0) + v['byteLength']]
    while len(out) % 4: out.append(0)
    v['byteOffset'] = len(out)
    v['byteLength'] = len(chunk)
    out += chunk
while len(out) % 4: out.append(0)
gltf['buffers'][0]['byteLength'] = len(out)

js = json.dumps(gltf, separators=(',', ':')).encode('utf-8')
js += b' ' * ((4 - len(js) % 4) % 4)
total = 12 + 8 + len(js) + 8 + len(out)
res = struct.pack('<III', magic, version, total) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
open(glb_path, 'wb').write(res)
print('PATCHED', glb_path, image_name, f'{len(new_bytes)} bytes ({mime})')
