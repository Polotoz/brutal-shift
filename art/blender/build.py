"""Builds a modelled room: geometry, light, and the files the game loads. Runs inside the Docker image of this folder.

Started by `pnpm room`. Usage: python build.py <room.json> <output folder> [--size 2048] [--samples 32]
To look at the shapes and the light without the game: --preview "x,y,z,x,y,z;..." (cameras and their targets).
"""

import argparse
import importlib
import json
import math
import subprocess
import sys
import time
from pathlib import Path

import bpy
import bmesh
import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import kit

# Same as LIGHTMAP_RANGE in packages/shared/src/maps/lightmap.ts.
LIGHTMAP_RANGE = 8
# Never fully black: players must stay visible everywhere.
AMBIENT = np.array([0.05, 0.056, 0.066])
# Average color of each material, for the light it sends back.
BOUNCE = {'paintOchre': '#8a6a25', 'paintRed': '#7d2a1c', 'paintGrey': '#6d7470', 'paintBlue': '#35566a', 'copper': '#96603c'}
GLOWS = {'lampCold': '#a8dcf2', 'lampWarm': '#ffe9c4', 'lampRed': '#ff2a16', 'lampAmber': '#ff6a1c'}
THREADS = 6

parser = argparse.ArgumentParser()
parser.add_argument('room', type=Path)
parser.add_argument('output', type=Path)
parser.add_argument('--size', type=int, default=0, help='of the light map: 2048 unless the room asks for more')
parser.add_argument('--samples', type=int, default=32)
parser.add_argument('--preview', default='', help='"x,y,z,x,y,z;...": camera and target, drawn without textures')
options = parser.parse_args()

started = time.time()
log = lambda text: print(f'[{time.time() - started:6.1f} s] {text}', flush=True)
# From the axes of the game to those of Blender, where Z is up.
swap = lambda p: (p[0], -p[2], p[1])
linear = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
rgb = lambda text: tuple(linear(int(text[i : i + 2], 16) / 255) for i in (1, 3, 5))


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = THREADS
    scene.cycles.samples = options.samples
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 6
    scene.cycles.sample_clamp_indirect = 8
    scene.cycles.use_adaptive_sampling = False
    return scene


def material(name, image=None):
    found = bpy.data.materials.get(name)
    if found:
        return found
    created = bpy.data.materials.new(name)
    created.use_nodes = True
    nodes, links = created.node_tree.nodes, created.node_tree.links
    nodes.clear()
    output = nodes.new('ShaderNodeOutputMaterial')
    spec = kit.MATERIALS.get(name, {})
    grey = linear(spec['mean'] / 255) if 'mean' in spec else 0.12
    color = rgb(BOUNCE[name]) if name in BOUNCE else (grey, grey, grey)
    surface = nodes.new('ShaderNodeBsdfDiffuse')
    surface.inputs['Color'].default_value = (*color, 1)
    created.diffuse_color = (*color, 1)
    if name in GLOWS:
        nodes.remove(surface)
        surface = nodes.new('ShaderNodeEmission')
        surface.inputs['Color'].default_value = (*rgb(GLOWS[name]), 1)
        # Only what the camera of a preview sees: the light itself comes from lamps, which are less noisy.
        surface.inputs['Strength'].default_value = 3
    links.new(surface.outputs[0], output.inputs['Surface'])
    if image:
        target = nodes.new('ShaderNodeTexImage')
        target.image = image
        nodes.active = target
    return created


def create(name, mesh, packed, image):
    data = bpy.data.meshes.new(name)
    data.from_pydata([swap(p) for p in mesh.points], [], mesh.faces)
    names = sorted(set(mesh.materials))
    for each in names:
        data.materials.append(material(each, image))
    data.polygons.foreach_set('material_index', [names.index(m) for m in mesh.materials])
    layers = {
        'tile': np.array(mesh.uvs),
        'light': kit.light_uvs(mesh, model.charts, packed, options.size, 0.5),
        'bake': kit.light_uvs(mesh, model.charts, packed, options.size, 0),
    }
    for layer, values in layers.items():
        data.uv_layers.new(name=layer).data.foreach_set('uv', np.asarray(values, dtype=np.float32).ravel())
    work = bmesh.new()
    work.from_mesh(data)
    bmesh.ops.remove_doubles(work, verts=work.verts, dist=2e-5)
    work.to_mesh(data)
    work.free()
    data.polygons.foreach_set('use_smooth', [True] * len(data.polygons))
    data.set_sharp_from_angle(angle=math.radians(33))
    data.uv_layers.active = data.uv_layers['bake']
    data.uv_layers['tile'].active_render = True
    thing = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(thing)
    return thing


def surroundings(room):
    """The rest of the map, which blocks and returns light."""
    points, faces = [], []
    for surface in room['outside']:
        faces.append(tuple(range(len(points), len(points) + len(surface['points']))))
        points.extend(swap(p) for p in surface['points'])
    data = bpy.data.meshes.new('surroundings')
    data.from_pydata(points, [], faces)
    data.materials.append(material('surroundings'))
    thing = bpy.data.objects.new('surroundings', data)
    bpy.context.collection.objects.link(thing)
    return thing


def plasma():
    """The reaction itself, which the game draws, lights the whole room."""
    glow = bpy.data.materials.new('plasma')
    glow.use_nodes = True
    glow.node_tree.nodes.clear()
    emission = glow.node_tree.nodes.new('ShaderNodeEmission')
    emission.inputs['Color'].default_value = (*rgb('#ff7a2c'), 1)
    emission.inputs['Strength'].default_value = 11
    output = glow.node_tree.nodes.new('ShaderNodeOutputMaterial')
    glow.node_tree.links.new(emission.outputs[0], output.inputs['Surface'])
    for y0, y1, radius in ((1, 4.6, 2.1), (11.8, 13.8, 1.8)):
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=radius, depth=y1 - y0, location=(0, 0, (y0 + y1) / 2))
        bpy.context.object.name = 'plasma'
        bpy.context.object.data.materials.append(glow)


def lamp(kind, name, position, color, strength, size=0.1):
    """`strength` as in the maps: light received by a white surface one meter away."""
    data = bpy.data.lights.new(name, kind)
    data.color = rgb(color)
    data.energy = strength * math.pi**2 * (4 if kind == 'POINT' else 1)
    if kind == 'POINT':
        data.shadow_soft_size = size
    thing = bpy.data.objects.new(name, data)
    thing.location = swap(position)
    bpy.context.collection.objects.link(thing)
    return thing


def illuminate(lights, room):
    import mathutils

    for kind, position, other, color, strength in lights:
        if kind == 'point':
            lamp('POINT', kind, position, color, strength, 0.12)
        elif kind == 'glow':
            for t in (0.1, 0.5, 0.9):
                place = [a + (b - a) * t for a, b in zip(position, other)]
                lamp('POINT', kind, place, color, strength / 3, 0.08)
        elif kind == 'strip':
            middle = [(a + b) / 2 for a, b in zip(position, other)]
            thing = lamp('AREA', kind, middle, color, strength)
            thing.data.shape = 'RECTANGLE'
            thing.data.size = math.dist(position, other)
            thing.data.size_y = 0.5
            thing.rotation_euler = (0, 0, math.atan2(-(other[2] - position[2]), other[0] - position[0]))
        else:
            thing = lamp('AREA', kind, position, color, strength)
            thing.data.shape = 'DISK'
            thing.data.size = 3.4 if kind == 'spot' else 9
            target = other or (position[0], position[1] + 1, position[2])
            direction = mathutils.Vector(swap(target)) - mathutils.Vector(swap(position))
            thing.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    inside = lambda p: any(all(a < v < b for a, v, b in zip(v0['min'], p, v0['max'])) for v0 in room['volumes'])
    away = lambda p, volume: math.dist(p, [min(max(v, a), b) for a, v, b in zip(volume['min'], p, volume['max'])])
    for light in room['lights']:
        a, b = light['position'], light.get('to', light['position'])
        middle = [(m + n) / 2 for m, n in zip(a, b)]
        if inside(middle) or min(away(middle, volume) for volume in room['volumes']) > 12:
            continue
        ends = (0.15, 0.5, 0.85) if a != b else (0,)
        for t in ends:
            place = [m + (n - m) * t for m, n in zip(a, b)]
            lamp('POINT', 'neighbor', place, light['color'], light['intensity'] / len(ends), 0.2)


def merge(things):
    """One object instead of many: Cycles goes through the whole picture again for each of them."""
    copies = []
    for thing in things:
        copy = thing.copy()
        copy.data = thing.data.copy()
        bpy.context.collection.objects.link(copy)
        copies.append(copy)
        thing.hide_render = True
    for thing in bpy.context.scene.objects:
        thing.select_set(thing in copies)
    bpy.context.view_layer.objects.active = copies[0]
    bpy.ops.object.join()
    return bpy.context.view_layer.objects.active


def bake(things, image):
    for thing in bpy.context.scene.objects:
        thing.select_set(thing in things)
    bpy.context.view_layer.objects.active = things[0]
    settings = bpy.context.scene.render.bake
    settings.margin = 2
    settings.margin_type = 'EXTEND'
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, use_clear=True)
    pixels = np.empty(options.size**2 * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    return pixels.reshape(options.size, options.size, 4)[..., :3].astype(np.float64)


def denoise(pixels, packed):
    """Cycles does not denoise what it bakes. Its denoiser is also in the compositor; a color for each chart tells
    it where one ends and the next begins."""
    scene, size = bpy.context.scene, options.size
    guide = np.zeros((size, size, 3))
    pick = np.random.default_rng(1)
    for (x, y, turned), (w, h) in zip(*packed[:2]):
        guide[y : y + (w if turned else h), x : x + (h if turned else w)] = pick.random(3)
    tree = scene.compositing_node_group = bpy.data.node_groups.new('denoise', 'CompositorNodeTree')
    tree.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
    filtered, output = tree.nodes.new('CompositorNodeDenoise'), tree.nodes.new('NodeGroupOutput')
    for socket, values in (('Image', pixels), ('Albedo', guide)):
        source = bpy.data.images.new(socket, size, size, float_buffer=True, is_data=True)
        source.pixels.foreach_set(np.dstack([values, np.ones((size, size))]).astype(np.float32).ravel())
        source.pack()
        node = tree.nodes.new('CompositorNodeImage')
        node.image = source
        tree.links.new(node.outputs['Image'], filtered.inputs[socket])
    tree.links.new(filtered.outputs['Image'], output.inputs['Image'])
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_depth = '32'
    scene.camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(scene.camera)
    scene.cycles.samples = 1
    for thing in scene.objects:
        thing.hide_render = True
    file = options.output / 'denoised.exr'
    scene.render.filepath = str(file.resolve())
    bpy.ops.render.render(write_still=True)
    result = np.empty(size * size * 4, dtype=np.float32)
    loaded = bpy.data.images.load(str(file.resolve()))
    loaded.colorspace_settings.name = 'Non-Color'
    loaded.pixels.foreach_get(result)
    file.unlink()
    return result.reshape(size, size, 4)[..., :3].astype(np.float64)


def preview(index, view):
    import mathutils

    scene = bpy.context.scene
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    camera.location = swap(view[:3])
    direction = mathutils.Vector(swap(view[3:])) - camera.location
    camera.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    camera.data.sensor_fit = 'VERTICAL'
    camera.data.angle = math.radians(80)
    scene.camera = camera
    scene.render.resolution_x, scene.render.resolution_y = (960, 540) if options.samples > 8 else (720, 405)
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.exposure = 0.9
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.filepath = str((options.output / f'preview-{index}.jpg').resolve())
    for key in {'glass', 'stains', 'text'} & objects.keys():
        bpy.data.objects[key].hide_render = True
    bpy.ops.render.render(write_still=True)
    log(f'preview {index}')


def save_light(pixels, file):
    value = np.clip((pixels + AMBIENT) / LIGHTMAP_RANGE, 0, 1)
    encoded = np.where(value <= 0.0031308, value * 12.92, 1.055 * value ** (1 / 2.4) - 0.055)
    picture = file.with_suffix('.png')
    Image.fromarray(np.round(encoded * 255).astype(np.uint8)[::-1]).save(picture)
    packing = ['--encode', 'uastc', '--uastc-quality', '2', '--uastc-rdo', '--uastc-rdo-l', '0.5', '--zstd', '20']
    space = ['--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb']
    subprocess.run(['ktx', 'create', *space, *packing, picture, file], check=True)


room = json.loads(options.room.read_text())
name = room['id']
options.output.mkdir(parents=True, exist_ok=True)
model = kit.Kit()
# Rooms that only differ by their place share the script of their map: terminal-47-west uses terminal_47.py.
own = name.replace('-', '_')
script = importlib.import_module(own if (Path(__file__).parent / f'{own}.py').exists() else own.rsplit('_', 1)[0])
options.size = options.size or getattr(script, 'LIGHTMAPS', {}).get(name, 2048)
lights = script.build(model, room)
model.gather()
packed = kit.pack(model.charts, options.size)
log(f'{len(model.charts)} charts, {packed[2]:.1f} texels per meter')

scene = reset()
image = bpy.data.images.new('light', options.size, options.size, float_buffer=True, is_data=True)
objects = {
    key: create(key, mesh, packed, image)
    for key, mesh in model.meshes.items()
}
count = lambda things: sum(len(p.vertices) - 2 for o in things for p in o.data.polygons)
log(f'{count(objects.values())} triangles, {count(o for key, o in objects.items() if not key.startswith("detail"))} of them seen from afar')
surroundings(room)
if name == 'sector-09-reactor':
    plasma()
illuminate(lights, room)
for key in {'text', 'stains', 'glass'} & objects.keys():
    # They receive light and block none.
    for ray in ('visible_diffuse', 'visible_glossy', 'visible_shadow', 'visible_transmission'):
        setattr(objects[key], ray, False)
# Before the light: the picture would make the file ten times larger.
bpy.ops.wm.save_as_mainfile(filepath=str((options.output / f'{name}.blend').resolve()), compress=True)

for index, view in enumerate(filter(None, options.preview.split(';'))):
    preview(index, [float(v) for v in view.split(',')])
if options.preview:
    sys.exit()
if options.samples > 0:
    overlays = [thing for key, thing in objects.items() if key in ('text', 'stains')]
    baked = bake([merge([thing for key, thing in objects.items() if key not in ('text', 'stains', 'glass')]), *overlays], image)
    log('light baked')
    save_light(denoise(baked, packed), options.output / f'{name}.ktx2')
    log('light denoised')

for thing in scene.objects:
    thing.select_set(thing.name in objects)
for thing in objects.values():
    thing.data.uv_layers.remove(thing.data.uv_layers['bake'])
bpy.ops.export_scene.gltf(
    filepath=str((options.output / f'{name}.glb').resolve()),
    export_format='GLB',
    use_selection=True,
    export_animations=False,
    export_image_format='NONE',
    export_extras=False,
)
(options.output / f'{name}.json').write_text(json.dumps({'fingerprint': room['fingerprint']}) + '\n')
log('exported')
