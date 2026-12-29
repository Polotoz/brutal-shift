"""Workshop for the weapons: hard-surface shapes, layered materials, painted markings and texture bake.

Shapes are placed with `x` (right), `f` (forward) and `u` (up), in meters, the grip being near the origin. These are the
axes of Blender; the export turns them into those of the game.
"""

import math
from contextlib import contextmanager

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector, noise
from PIL import Image, ImageDraw, ImageFilter, ImageFont

FONT = '/fonts/big-shoulders-stencil-latin-900-normal.woff2'
linear = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
rgb = lambda text: tuple(linear(int(text[i : i + 2], 16) / 255) for i in (1, 3, 5))

# color, roughness, metalness; `wear`: how much the edges are rubbed; `under`: what appears there; `grain`: relief of
# the surface, in millimeters; `art`: receives painted markings and engraved lines.
SURFACES = {
    'gunmetal': dict(color='#4b5154', rough=0.46, metal=0.6, wear=0.75, under='#8d9294', grain=0.05, art=True),
    'steel': dict(color='#8f9496', rough=0.36, metal=0.75, wear=0.35, under='#b4b8b8', grain=0.05, art=True),
    'black': dict(color='#2d3134', rough=0.5, metal=0.5, wear=0.8, under='#7d8284', grain=0.05, art=True),
    'yellow': dict(color='#c98f16', rough=0.5, metal=0, wear=1, under='#6e7376', grain=0.04, art=True),
    'red': dict(color='#a5241a', rough=0.46, metal=0, wear=1, under='#6e7376', grain=0.04, art=True),
    'orange': dict(color='#c44c10', rough=0.5, metal=0, wear=1, under='#6e7376', grain=0.04, art=True),
    'white': dict(color='#b9b5a8', rough=0.44, metal=0, wear=0.9, under='#565b5e', grain=0.04, art=True),
    'grey': dict(color='#5d676a', rough=0.5, metal=0, wear=1, under='#8a8f91', grain=0.04, art=True),
    'polymer': dict(color='#2e3235', rough=0.68, metal=0, wear=0.35, under='#4a4d4f', grain=0.35, art=True),
    'rubber': dict(color='#222426', rough=0.8, metal=0, wear=0.2, under='#303234', grain=0.15),
    'brass': dict(color='#a97f35', rough=0.34, metal=0.85, wear=0.5, under='#d8b469', grain=0.03),
    'copper': dict(color='#a4552f', rough=0.38, metal=0.85, wear=0.5, under='#dc9166', grain=0.03),
    'ceramic': dict(color='#c4bca8', rough=0.26, metal=0, wear=0.15, under='#e6e0d0', grain=0.02),
    'heated': dict(color='#5d5058', rough=0.4, metal=0.65, wear=0.7, under='#a98f6a', grain=0.05),
    'dial': dict(color='#d8d2be', rough=0.3, metal=0, wear=0, under='#d8d2be', grain=0, art=True, clean=True),
    'glass': dict(color='#0a1014', rough=0.06, metal=0.2, wear=0, under='#0a1014', grain=0, clean=True),
    'hole': dict(color='#040404', rough=0.95, metal=0, wear=0, under='#040404', grain=0, clean=True),
    # Gloves and sleeves.
    'fabric': dict(color='#363a38', rough=0.86, metal=0, wear=0.25, under='#5a5b55', grain=0.5),
    'leather': dict(color='#4b3a28', rough=0.66, metal=0, wear=0.6, under='#8a7050', grain=0.3),
    # Plates of the operators: the game gives them the color of the player.
    'paint': dict(color='#979691', rough=0.5, metal=0, wear=1.5, under='#3c3f41', grain=0.05, art=True),
    'canvas': dict(color='#3b3f39', rough=0.9, metal=0, wear=0.3, under='#6a6a5c', grain=0.55),
}


# Painted markings


class Art:
    """Drawings projected on the flat sides of a weapon: color, and depth of engraved lines."""

    SCALE = 3000
    F, U, X = (-0.35, 0.8), (-0.25, 0.25), (-0.2, 0.2)

    def __init__(self):
        self.color, self.depth = {}, {}
        for side in ('left', 'right', 'top', 'rear', 'front'):
            across = self.F if side in ('left', 'right') else self.X
            down = self.F if side == 'top' else self.U
            size = [round((b - a) * self.SCALE) for a, b in (across, down)]
            self.color[side] = Image.new('RGBA', size, (0, 0, 0, 0))
            self.depth[side] = Image.new('L', size, 128)

    def place(self, side, a, b):
        """Both flanks take (forward, up), the top (right, forward), the rear and the front (right, up)."""
        if side == 'left':
            return (self.F[1] - a) * self.SCALE, (self.U[1] - b) * self.SCALE
        if side == 'right':
            return (a - self.F[0]) * self.SCALE, (self.U[1] - b) * self.SCALE
        if side == 'front':
            return (self.X[1] - a) * self.SCALE, (self.U[1] - b) * self.SCALE
        return (a - self.X[0]) * self.SCALE, ((self.F if side == 'top' else self.U)[1] - b) * self.SCALE

    def sides(self, side):
        return ('left', 'right') if side == 'flanks' else (side,)

    def fill(self, side, points, color):
        for each in self.sides(side):
            ImageDraw.Draw(self.color[each]).polygon([self.place(each, *p) for p in points], fill=color)

    def disc(self, side, a, b, radius, color, inner=0):
        for each in self.sides(side):
            x, y = self.place(each, a, b)
            draw, r = ImageDraw.Draw(self.color[each]), radius * self.SCALE
            width = max(1, round((radius - inner) * self.SCALE)) if inner else 0
            box = (x - r, y - r, x + r, y + r)
            draw.ellipse(box, outline=color, width=width) if inner else draw.ellipse(box, fill=color)

    def groove(self, side, points, width=0.0016, closed=False, depth=128):
        for each in self.sides(side):
            path = [self.place(each, *p) for p in points]
            path += path[:1] if closed else []
            pen = max(1, round(width * self.SCALE))
            ImageDraw.Draw(self.depth[each]).line(path, fill=128 - depth, width=pen, joint='curve')

    def screw(self, side, a, b, radius=0.0045):
        """Head sunk in the surface, with its hexagonal hole."""
        for each in self.sides(side):
            x, y = self.place(each, a, b)
            draw, r = ImageDraw.Draw(self.depth[each]), radius * self.SCALE
            draw.ellipse((x - r * 1.25, y - r * 1.25, x + r * 1.25, y + r * 1.25), fill=20)
            draw.ellipse((x - r, y - r, x + r, y + r), fill=150)
            draw.regular_polygon((x, y, r * 0.55), 6, fill=0)
            ImageDraw.Draw(self.color[each]).ellipse((x - r, y - r, x + r, y + r), fill='#4c5153')

    def text(self, side, a, b, height, text, color='#e4dfd0', turn=0, engraved=False):
        """Centered on the point."""
        for each in self.sides(side):
            font = ImageFont.truetype(FONT, round(height * self.SCALE * 1.35))
            box = font.getbbox(text)
            label = Image.new('L', (box[2] - box[0] + 8, box[3] - box[1] + 8))
            ImageDraw.Draw(label).text((4 - box[0], 4 - box[1]), text, fill=255, font=font)
            label = label.rotate(turn, expand=True, resample=Image.Resampling.BICUBIC)
            x, y = self.place(each, a, b)
            corner = (round(x - label.width / 2), round(y - label.height / 2))
            if engraved:
                self.depth[each].paste(40, (*corner, corner[0] + label.width, corner[1] + label.height), label)
            else:
                self.color[each].paste(color, (*corner, corner[0] + label.width, corner[1] + label.height), label)

    def hazard(self, side, a, b, step=0.022, colors=('#d29a18', '#141516')):
        """Slanted stripes in a rectangle given by two intervals."""
        for each in self.sides(side):
            (x0, y0), (x1, y1) = self.place(each, a[0], b[0]), self.place(each, a[1], b[1])
            x0, x1, y0, y1 = *sorted((round(x0), round(x1))), *sorted((round(y0), round(y1)))
            tile = Image.new('RGBA', (x1 - x0, y1 - y0), colors[0])
            draw, w, h = ImageDraw.Draw(tile), step * self.SCALE, y1 - y0
            for i in range(-2 - int(h / w), int((x1 - x0) / w) + 2, 2):
                draw.polygon([(i * w, h), ((i + 1) * w, h), ((i + 1) * w + h, 0), (i * w + h, 0)], fill=colors[1])
            self.color[each].paste(tile, (x0, y0))

    def dial(self, side, a, b, radius, label, red=0.75):
        """Face of a gauge. Its needle is a real one."""
        for each in self.sides(side):
            x, y = self.place(each, a, b)
            draw, r = ImageDraw.Draw(self.color[each]), radius * self.SCALE
            box = [x - r * 0.86, y - r * 0.86, x + r * 0.86, y + r * 0.86]
            draw.arc(box, 135 + 270 * red, 405, fill='#b3261a', width=round(r * 0.16))
            for i in range(19):
                t = math.radians(135 + 15 * i)
                inner = 0.58 if i % 3 == 0 else 0.72
                ends = [(x + math.cos(t) * r * k, y + math.sin(t) * r * k) for k in (inner, 0.88)]
                draw.line(ends, fill='#17191a', width=max(2, round(r * (0.08 if i % 3 == 0 else 0.04))))
        self.text(side, a, b - radius * 0.5, radius * 0.24, label, '#17191a')

    def images(self):
        """As pictures of Blender."""
        result = {}
        for side in self.color:
            for kind, picture in (('color', self.color[side]), ('depth', self.depth[side])):
                if kind == 'depth':
                    picture = picture.filter(ImageFilter.GaussianBlur(0.9))
                pixels = np.asarray(picture.convert('RGBA'), dtype=np.float32)[::-1] / 255
                image = bpy.data.images.new(f'{side}-{kind}', picture.width, picture.height, alpha=True)
                image.colorspace_settings.name = 'sRGB' if kind == 'color' else 'Non-Color'
                image.alpha_mode = 'CHANNEL_PACKED'
                image.pixels.foreach_set(pixels.ravel())
                image.pack()
                result[side, kind] = image
        return result


# Shapes


class Gun:
    def __init__(self):
        self.parts = {'body': [], 'slide': [], 'glow': []}
        self.group = 'body'
        self.art = Art()
        self.points = {}
        self.matrix = Matrix()

    @contextmanager
    def on(self, group):
        before, self.group = self.group, group
        yield
        self.group = before

    @contextmanager
    def at(self, x=0, f=0, u=0, yaw=0, pitch=0, roll=0):
        """Everything inside is moved, then turned around the vertical, lateral and forward axes, in degrees."""
        before = self.matrix
        turn = lambda angle, axis: Matrix.Rotation(math.radians(angle), 4, axis)
        self.matrix = before @ Matrix.Translation((x, f, u)) @ turn(yaw, 'Z') @ turn(pitch, 'X') @ turn(roll, 'Y')
        yield
        self.matrix = before

    # Raw solids, also used to cut others

    def _solid(self, build, matrix=Matrix()):
        mesh = bmesh.new()
        build(mesh)
        bmesh.ops.recalc_face_normals(mesh, faces=mesh.faces)
        mesh.transform(self.matrix @ matrix)
        data = bpy.data.meshes.new('part')
        mesh.to_mesh(data)
        mesh.free()
        thing = bpy.data.objects.new('part', data)
        bpy.context.collection.objects.link(thing)
        return thing

    def raw_plate(self, outline, width, x=0):
        """Side profile of (forward, up) points, given a width."""

        def build(mesh):
            sides = [[mesh.verts.new((x + s * width / 2, f, u)) for f, u in outline] for s in (-1, 1)]
            mesh.faces.new(sides[0])
            mesh.faces.new(sides[1][::-1])
            for i in range(len(outline)):
                j = (i + 1) % len(outline)
                mesh.faces.new((sides[0][i], sides[1][i], sides[1][j], sides[0][j]))

        return self._solid(build)

    def raw_box(self, x, f, u):
        return self.raw_plate([(f[0], u[0]), (f[1], u[0]), (f[1], u[1]), (f[0], u[1])], x[1] - x[0], sum(x) / 2)

    def raw_lathe(self, profile, center=(0, 0), axis='f', segments=32, start=0):
        """(position, radius) points turned around an axis. `center` holds the two other coordinates, in x, f, u order."""
        a, b = center
        frame = {
            'f': Matrix(((1, 0, 0, a), (0, 0, 1, 0), (0, -1, 0, b), (0, 0, 0, 1))),
            'x': Matrix(((0, 0, 1, 0), (1, 0, 0, a), (0, 1, 0, b), (0, 0, 0, 1))),
            'u': Matrix(((1, 0, 0, a), (0, 1, 0, b), (0, 0, 1, 0), (0, 0, 0, 1))),
        }[axis]
        closed = profile[0] == profile[-1]
        rows = profile[:-1] if closed else profile

        def build(mesh):
            rings = []
            for h, r in rows:
                if r < 1e-6:
                    rings.append([mesh.verts.new((0, 0, h))] * segments)
                else:
                    turns = [math.tau * (i + start) / segments for i in range(segments)]
                    rings.append([mesh.verts.new((r * math.cos(t), r * math.sin(t), h)) for t in turns])
            pairs = list(zip(rings, rings[1:] + rings[:1] if closed else rings[1:]))
            for low, high in pairs:
                for i in range(segments):
                    j = (i + 1) % segments
                    corners = list(dict.fromkeys((low[i], low[j], high[j], high[i])))
                    if len(corners) > 2:
                        mesh.faces.new(corners)
            if not closed:
                for ring in (rings[0], rings[-1]):
                    if len(set(ring)) > 2:
                        mesh.faces.new(ring)

        return self._solid(build, frame)

    # Finished parts

    def add(self, material, thing, bevel=0.002, segments=2, cuts=(), smooth=35):
        """Cuts holes, then rounds the edges and gives the part its material."""
        for cutter in cuts:
            tool = thing.modifiers.new('cut', 'BOOLEAN')
            tool.operation, tool.object, tool.solver = 'DIFFERENCE', cutter, 'EXACT'
        if bevel > 0:
            tool = thing.modifiers.new('bevel', 'BEVEL')
            tool.width, tool.segments, tool.limit_method = bevel, segments, 'ANGLE'
            tool.angle_limit = math.radians(smooth)
            tool.use_clamp_overlap = True
            tool.miter_outer = 'MITER_ARC'
        graph = bpy.context.evaluated_depsgraph_get()
        data = bpy.data.meshes.new_from_object(thing.evaluated_get(graph))
        for old in (thing, *cuts):
            bpy.data.objects.remove(old, do_unlink=True)
        return self._finish(material, data, smooth)

    def _finish(self, material, data, smooth=35):
        data.materials.clear()
        data.materials.append(surface(material))
        data.polygons.foreach_set('material_index', [0] * len(data.polygons))
        data.polygons.foreach_set('use_smooth', [True] * len(data.polygons))
        data.set_sharp_from_angle(angle=math.radians(smooth + 12))
        part = bpy.data.objects.new(material, data)
        bpy.context.collection.objects.link(part)
        self.parts[self.group].append(part)
        return part

    def plate(self, material, outline, width, x=0, bevel=0.003, segments=2, cuts=()):
        return self.add(material, self.raw_plate(outline, width, x), bevel, segments, cuts)

    def box(self, material, x, f, u, bevel=0.002, segments=2, cuts=()):
        return self.add(material, self.raw_box(x, f, u), bevel, segments, cuts)

    def lathe(self, material, profile, center=(0, 0), axis='f', segments=32, bevel=0.0012, cuts=(), start=0):
        return self.add(material, self.raw_lathe(profile, center, axis, segments, start), bevel, 1, cuts)

    def rod(self, material, center, span, radius, axis='f', segments=24, bevel=0.0015, start=0):
        profile = [(span[0], radius), (span[1], radius)]
        return self.add(material, self.raw_lathe(profile, center, axis, segments, start), bevel, 2)

    def pipe(self, material, center, span, outer, inner, axis='f', segments=32, bevel=0.0015, cuts=()):
        a, b = span
        profile = [(a, outer), (b, outer), (b, inner), (a, inner), (a, outer)]
        return self.lathe(material, profile, center, axis, segments, bevel, cuts)

    def tube(self, material, points, radius, sides=10, smooth=True, steps=8):
        """Hose or wire through points."""
        curve = bpy.data.curves.new('tube', 'CURVE')
        curve.dimensions, curve.bevel_depth, curve.bevel_resolution = '3D', radius, max(0, sides // 2 - 2)
        curve.use_fill_caps = True
        line = curve.splines.new('NURBS' if smooth else 'POLY')
        line.points.add(len(points) - 1)
        for point, place in zip(line.points, points):
            point.co = (*(self.matrix @ Vector(place)), 1)
        if smooth:
            line.order_u, line.use_endpoint_u, line.resolution_u = min(4, len(points)), True, steps
        thing = bpy.data.objects.new('tube', curve)
        bpy.context.collection.objects.link(thing)
        data = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        bpy.data.objects.remove(thing, do_unlink=True)
        return self._finish(material, data, 50)

    def spring(self, material, center, span, radius, wire, turns, per_turn=14):
        x, u = center
        count = turns * per_turn
        points = [
            (
                x + radius * math.cos(math.tau * i / per_turn),
                span[0] + (span[1] - span[0]) * i / count,
                u + radius * math.sin(math.tau * i / per_turn),
            )
            for i in range(count + 1)
        ]
        return self.tube(material, points, wire, 6, smooth=False)

    def bolt(self, x, f, u, size=0.006, axis='f', material='steel', toward=1):
        """Hexagonal head on a washer."""
        center = {'f': (x, u), 'x': (f, u), 'u': (x, f)}[axis]
        base = {'f': f, 'x': x, 'u': u}[axis]
        ends = lambda a, b: sorted((base + toward * a * size, base + toward * b * size))
        self.rod(material, center, ends(-0.3, 0.25), size * 1.35, axis, 14, 0.0004)
        self.rod(material, center, ends(0.2, 0.95), size, axis, 6, size * 0.12)

    def gauge(self, x, f, u, radius, label, value=0.4):
        """Dial that faces the player."""
        self.pipe('brass', (x, u), (f - 0.008, f + 0.012), radius * 1.16, radius * 0.93, segments=28, bevel=0.001)
        self.rod('dial', (x, u), (f - 0.001, f + 0.012), radius, segments=28, bevel=0)
        self.art.dial('rear', x, u, radius * 0.93, label)
        angle = math.radians(225 - 270 * value)
        tip = [math.cos(angle) * radius * 0.74, math.sin(angle) * radius * 0.74]
        self.tube('red', [(x - tip[0] * 0.2, f - 0.003, u - tip[1] * 0.2), (x + tip[0], f - 0.003, u + tip[1])], 0.0009, 4, False)
        self.rod('black', (x, u), (f - 0.005, f), radius * 0.13, segments=10, bevel=0)

    def light(self, color, thing, strength=1.0):
        """Glowing part, without textures."""
        for slot in (thing.data.materials,):
            slot.clear()
            slot.append(glow_material())
        layer = thing.data.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT')
        value = (*(c * strength for c in rgb(color)), 1)
        layer.data.foreach_set('color', np.tile(np.array(value, np.float32), len(thing.data.vertices)))
        thing.data.color_attributes.active_color = layer
        for group in self.parts.values():
            if thing in group:
                group.remove(thing)
        self.parts['glow'].append(thing)
        return thing

    # Shared by every weapon, so that the same hand fits them all

    def grip(self, material='polymer'):
        outline = [
            (0.004, -0.030), (-0.020, -0.062), (-0.026, -0.078), (-0.036, -0.092), (-0.038, -0.106), (-0.050, -0.124),
            (-0.052, -0.138), (-0.066, -0.168), (-0.122, -0.168), (-0.112, -0.128), (-0.092, -0.082), (-0.088, -0.052),
            (-0.098, -0.030),
        ]
        self.plate(material, outline, 0.040, bevel=0.010, segments=4)
        self.plate('gunmetal', [(-0.064, -0.166), (-0.124, -0.166), (-0.126, -0.178), (-0.066, -0.178)], 0.036, bevel=0.003)
        # Guard and trigger.
        inside = self.raw_plate([(0.050, -0.044), (0.044, -0.080), (-0.006, -0.080), (-0.012, -0.044)], 0.1)
        guard = [(0.060, -0.036), (0.052, -0.088), (-0.020, -0.088), (-0.016, -0.036)]
        self.plate('gunmetal', guard, 0.013, bevel=0.002, cuts=[inside])
        trigger = [(0.020, -0.040), (0.012, -0.056), (0.016, -0.074), (0.010, -0.074), (0.002, -0.058), (0.004, -0.040)]
        self.plate('steel', trigger, 0.008, bevel=0.0015)


# Around the grip, then under a handguard whose middle is the origin.
RIGHT_HAND = [
    [((0.018, -0.180, -0.078), 0.026), ((0.034, -0.120, -0.060), 0.021), ((0.040, -0.064, -0.050), 0.0125)],
    [((0.018, -0.180, -0.078), 0.026), ((0.036, -0.120, -0.078), 0.022), ((0.043, -0.070, -0.076), 0.0130)],
    [((0.018, -0.180, -0.080), 0.026), ((0.034, -0.124, -0.094), 0.021), ((0.042, -0.080, -0.101), 0.0125)],
    [((0.016, -0.180, -0.082), 0.025), ((0.028, -0.132, -0.106), 0.020), ((0.039, -0.092, -0.124), 0.0115)],
    [((0.040, -0.064, -0.050), 0.0125), ((0.034, -0.016, -0.050), 0.0112), ((0.021, 0.011, -0.058), 0.0104), ((0.003, 0.021, -0.062), 0.0096)],
    [((0.043, -0.070, -0.076), 0.0130), ((0.037, -0.026, -0.082), 0.0116), ((0.012, -0.009, -0.087), 0.0110), ((-0.016, -0.014, -0.089), 0.0104), ((-0.029, -0.034, -0.090), 0.0100)],
    [((0.042, -0.080, -0.101), 0.0125), ((0.037, -0.037, -0.106), 0.0114), ((0.012, -0.021, -0.111), 0.0108), ((-0.016, -0.026, -0.112), 0.0102), ((-0.029, -0.046, -0.112), 0.0098)],
    [((0.039, -0.092, -0.124), 0.0115), ((0.034, -0.050, -0.130), 0.0104), ((0.011, -0.036, -0.134), 0.0098), ((-0.014, -0.041, -0.134), 0.0094), ((-0.026, -0.058, -0.133), 0.0090)],
    [((0.014, -0.176, -0.072), 0.024), ((-0.008, -0.134, -0.052), 0.0175), ((-0.029, -0.096, -0.040), 0.0140), ((-0.034, -0.060, -0.036), 0.0122), ((-0.032, -0.030, -0.038), 0.0106)],
]
LEFT_HAND = [
    [((-0.050, -0.110, -0.052), 0.026), ((-0.028, -0.040, -0.034), 0.021), ((0.002, 0.046, -0.022), 0.0130)],
    [((-0.050, -0.110, -0.052), 0.026), ((-0.022, -0.044, -0.036), 0.022), ((0.008, 0.021, -0.024), 0.0132)],
    [((-0.048, -0.112, -0.054), 0.026), ((-0.016, -0.054, -0.036), 0.021), ((0.008, -0.004, -0.024), 0.0126)],
    [((-0.046, -0.114, -0.054), 0.025), ((-0.012, -0.064, -0.034), 0.020), ((0.004, -0.028, -0.022), 0.0116)],
    [((0.002, 0.046, -0.022), 0.0130), ((0.036, 0.058, -0.014), 0.0114), ((0.043, 0.060, 0.014), 0.0106), ((0.034, 0.058, 0.032), 0.0098)],
    [((0.008, 0.021, -0.024), 0.0132), ((0.040, 0.031, -0.015), 0.0116), ((0.046, 0.034, 0.016), 0.0108), ((0.036, 0.033, 0.036), 0.0100)],
    [((0.008, -0.004, -0.024), 0.0126), ((0.040, 0.005, -0.015), 0.0114), ((0.046, 0.008, 0.015), 0.0106), ((0.036, 0.008, 0.034), 0.0098)],
    [((0.004, -0.028, -0.022), 0.0116), ((0.036, -0.021, -0.013), 0.0104), ((0.042, -0.018, 0.012), 0.0098), ((0.033, -0.018, 0.028), 0.0090)],
    [((-0.050, -0.104, -0.046), 0.024), ((-0.044, -0.056, -0.022), 0.0178), ((-0.045, -0.014, 0.000), 0.0142), ((-0.044, 0.022, 0.014), 0.0124), ((-0.040, 0.050, 0.022), 0.0106)],
]


def limb(chains, matrix, voxel=0.0019, keep=0.12, folds=(130, 0.0011)):
    """Rounded union of fingers and palm: each chain holds points with their thickness."""
    union = bmesh.new()
    for chain in chains:
        for (p, r), (q, s) in zip(chain, chain[1:]):
            p, q = Vector(p), Vector(q)
            steps = max(2, math.ceil((q - p).length / (voxel / 0.475)))
            for i in range(steps + 1):
                t = i / steps
                place = Matrix.Translation(p.lerp(q, t))
                bmesh.ops.create_icosphere(union, subdivisions=2, radius=r + (s - r) * t, matrix=place)
    data = bpy.data.meshes.new('hand')
    union.to_mesh(data)
    union.free()
    thing = bpy.data.objects.new('hand', data)
    bpy.context.collection.objects.link(thing)
    for kind, settings in (
        ('REMESH', dict(mode='VOXEL', voxel_size=voxel)),
        ('SMOOTH', dict(factor=0.6, iterations=7)),
        ('DECIMATE', dict(ratio=keep)),
    ):
        tool = thing.modifiers.new(kind.lower(), kind)
        for key, value in settings.items():
            setattr(tool, key, value)
    data = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(thing, do_unlink=True)
    for vertex in data.vertices:
        # Creases of thick cloth.
        vertex.co += vertex.normal * noise.noise(vertex.co * folds[0]) * folds[1]
    data.transform(matrix)
    return data


# Materials


class Nodes:
    """Short notation for node trees."""

    def __init__(self, tree):
        self.tree = tree

    def add(self, kind, settings=None, **inputs):
        node = self.tree.nodes.new(f'ShaderNode{kind}')
        for key, value in (settings or {}).items():
            setattr(node, key, value)
        for key, value in inputs.items():
            self.plug(node.inputs[int(key[1:]) if key[0] == '_' and key[1:].isdigit() else key.replace('_', ' ')], value)
        return node

    def plug(self, socket, value):
        if isinstance(value, bpy.types.NodeSocket):
            self.tree.links.new(value, socket)
        else:
            socket.default_value = value

    def math(self, operation, a, b=0.0, clamp=False):
        return self.add('Math', {'operation': operation, 'use_clamp': clamp}, _0=a, _1=b).outputs[0]

    def ramp(self, value, low, high, to_low=0.0, to_high=1.0):
        node = self.add('MapRange', {'interpolation_type': 'SMOOTHSTEP'}, Value=value)
        for name, number in (('From Min', low), ('From Max', high), ('To Min', to_low), ('To Max', to_high)):
            node.inputs[name].default_value = number
        return node.outputs[0]

    def mix(self, factor, a, b, blend='MIX'):
        node = self.add('Mix', {'data_type': 'RGBA', 'blend_type': blend, 'clamp_factor': True})
        self.plug(node.inputs[0], factor)
        self.plug(node.inputs[6], a)
        self.plug(node.inputs[7], b)
        return node.outputs[2]

    def blend(self, factor, a, b):
        node = self.add('Mix', {'data_type': 'FLOAT', 'clamp_factor': True}, _0=factor, _2=a, _3=b)
        return node.outputs[0]

    def noise(self, place, scale, detail=4.0, stretch=None):
        if stretch:
            place = self.add('Mapping', None, Vector=place, Scale=stretch).outputs[0]
        return self.add('TexNoise', None, Vector=place, Scale=scale, Detail=detail, Roughness=0.6).outputs[0]


pictures = {}


def glow_material():
    found = bpy.data.materials.get('glow')
    if found:
        return found
    made = bpy.data.materials.new('glow')
    made.use_nodes = True
    made.node_tree.nodes.clear()
    n = Nodes(made.node_tree)
    color = n.add('VertexColor', {'layer_name': 'Color'}).outputs[0]
    light = n.add('Emission', None, Color=color, Strength=2.0)
    n.add('OutputMaterial', None, Surface=light.outputs[0])
    return made


def surface(name):
    """Made once, and wired by `wire_materials` when the drawings of the weapon are ready."""
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def wire_materials(art, size=1.0):
    """`size`: how much larger than on a weapon the wear is."""
    images = art.images() if art else {}
    for name, spec in SURFACES.items():
        made = bpy.data.materials.get(name)
        if made:
            _wire(made, spec, images, size)


def _wire(made, spec, images, size):
    made.use_nodes = True
    made.node_tree.nodes.clear()
    n = Nodes(made.node_tree)
    place = n.add('TexCoord').outputs['Object']
    spots_at = n.add('Mapping', None, Vector=place, Scale=(1 / size,) * 3).outputs[0]
    geometry = n.add('NewGeometry')
    flat = geometry.outputs['True Normal']
    clean = spec.get('clean', False)

    large = n.noise(spots_at, 17)
    fine = n.noise(spots_at, 160, 6)
    scratches = n.noise(spots_at, 1, 3, (420, 26, 420))

    # Edges: where a rounded normal leaves the real one, but not in inner corners.
    rounded = n.add('Bevel', {'samples': 8}, Radius=0.0055 * size).outputs[0]
    dot = n.add('VectorMath', {'operation': 'DOT_PRODUCT'}, _0=rounded, _1=flat).outputs['Value']
    near = n.add('AmbientOcclusion', {'samples': 4}, Distance=0.007 * size).outputs['AO']
    edge = n.math('MULTIPLY', n.ramp(dot, 0.990, 0.925), n.ramp(near, 0.72, 0.95))
    rubbed = n.ramp(n.math('ADD', n.math('MULTIPLY', large, 0.7), n.math('MULTIPLY', fine, 0.5)), 0.72, 0.5)
    chips = n.math('MULTIPLY', n.ramp(n.noise(spots_at, 46, 8), 0.63, 0.66), n.ramp(large, 0.42, 0.58))
    streaks = n.math('MULTIPLY', n.ramp(scratches, 0.70, 0.76), n.ramp(large, 0.5, 0.62))
    wear = n.math('MULTIPLY', edge, n.blend(spec['wear'], 0.0, n.math('ADD', rubbed, 0.35)), True)
    wear = n.math('MAXIMUM', wear, n.math('MULTIPLY', n.math('MAXIMUM', chips, streaks), 0.75 * spec['wear']))

    wide = n.add('AmbientOcclusion', {'samples': 4}, Distance=0.035 * size).outputs['AO']
    dirt = n.math('MULTIPLY', n.ramp(wide, 0.92, 0.35), n.ramp(fine, 0.25, 0.6, 0.55, 1.0))

    color = (*rgb(spec['color']), 1)
    shade = n.ramp(large, 0.25, 0.75, 0.82, 1.14)
    gray = n.add('CombineColor', None, Red=shade, Green=shade, Blue=shade).outputs[0]
    base = n.mix(1.0, color, gray, 'MULTIPLY')
    height = n.math('MULTIPLY', n.math('SUBTRACT', fine, 0.5), spec['grain'] / 1000)
    groove = 0.0
    if images and spec.get('art'):
        axes = n.add('SeparateXYZ', None, Vector=place).outputs
        normal = n.add('SeparateXYZ', None, Vector=flat).outputs
        scaled = lambda value, a, b: n.math('DIVIDE', n.math('SUBTRACT', value, a), b - a)
        forward, up, right = scaled(axes[1], *art_range('F')), scaled(axes[2], *art_range('U')), scaled(axes[0], *art_range('X'))
        spots = {
            'left': (n.math('SUBTRACT', 1.0, forward), up, n.ramp(normal[0], -0.6, -0.75)),
            'right': (forward, up, n.ramp(normal[0], 0.6, 0.75)),
            'top': (right, forward, n.ramp(normal[2], 0.6, 0.75)),
            'rear': (right, up, n.ramp(normal[1], -0.6, -0.75)),
            'front': (n.math('SUBTRACT', 1.0, right), up, n.ramp(normal[1], 0.6, 0.75)),
        }
        depth = 0.0
        for side, (s, t, faces) in spots.items():
            uv = n.add('CombineXYZ', None, X=s, Y=t).outputs[0]
            painted = n.add('TexImage', {'image': images[side, 'color'], 'extension': 'CLIP'}, Vector=uv)
            base = n.mix(n.math('MULTIPLY', painted.outputs['Alpha'], faces), base, n.mix(1.0, painted.outputs['Color'], gray, 'MULTIPLY'))
            cut = n.add('TexImage', {'image': images[side, 'depth'], 'extension': 'EXTEND'}, Vector=uv)
            depth = n.math('ADD', depth, n.math('MULTIPLY', n.math('SUBTRACT', cut.outputs['Color'], 0.502), faces))
        height = n.math('ADD', height, n.math('MULTIPLY', depth, 0.0024))
        groove = n.math('MULTIPLY', depth, -1.7, True)

    if clean:
        wear, dirt = 0.0, 0.0
    # From paint to primer, then to bare metal in the middle of the worn areas.
    worn = n.mix(n.ramp(wear, 0.15, 0.45), base, (*(c * 0.45 for c in rgb(spec['color'])), 1)) if not clean else base
    worn = n.mix(n.ramp(wear, 0.35, 0.65), worn, (*rgb(spec['under']), 1)) if not clean else worn
    dirt = n.math('MAXIMUM', dirt, groove)
    final = n.mix(n.math('MULTIPLY', dirt, 0.72), worn, (*rgb('#0d0b09'), 1))
    bare = n.ramp(wear, 0.4, 0.65) if not clean else 0.0
    rough = n.math('ADD', spec['rough'], n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', large, 0.5), 0.5), n.math('MULTIPLY', n.math('SUBTRACT', fine, 0.5), 0.25)) if not clean else 0.0)
    rough = n.blend(bare, rough, 0.34)
    rough = n.math('ADD', rough, n.math('MULTIPLY', dirt, 0.3), True)
    is_metallic = spec['under'] not in ('#4a4d4f', '#303234') and spec['wear'] > 0 and spec['grain'] < 0.2
    metal = n.blend(bare, float(spec['metal']), 0.8 if is_metallic else float(spec['metal']))
    metal = n.math('MULTIPLY', metal, n.math('SUBTRACT', 1.0, n.math('MULTIPLY', dirt, 0.7)))
    open_sky = n.add('AmbientOcclusion', {'samples': 6}, Distance=0.11 * size).outputs['AO']

    height = n.math('SUBTRACT', height, n.math('MULTIPLY', n.ramp(wear, 0.3, 0.6) if not clean else 0.0, 0.00012))
    bump = n.add('Bump', None, Height=height, Strength=1.0, Distance=1.0).outputs[0]
    body = n.add('BsdfPrincipled', None, Base_Color=final, Roughness=rough, Metallic=metal, Normal=bump)
    packed = n.add('CombineColor', None, Red=open_sky, Green=rough, Blue=metal).outputs[0]
    n.add('Emission', {'name': 'color'}, Color=final)
    n.add('Emission', {'name': 'orm'}, Color=packed)
    body.name = 'normal'
    out = n.add('OutputMaterial', {'name': 'out'}, Surface=body.outputs[0])
    out.is_active_output = True


art_range = lambda key: getattr(Art, key)


# Textures


def join(parts, name):
    context = {'object': parts[0], 'active_object': parts[0], 'selected_objects': parts, 'selected_editable_objects': parts}
    with bpy.context.temp_override(**context):
        bpy.ops.object.join()
    parts[0].name = name
    return parts[0]


def unwrap(things, size):
    """One set of texture coordinates for all of them."""
    for thing in bpy.context.scene.objects:
        thing.select_set(thing in things)
    for thing in things:
        for layer in list(thing.data.uv_layers):
            thing.data.uv_layers.remove(layer)
        thing.data.uv_layers.new(name='atlas')
    bpy.context.view_layer.objects.active = things[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0, area_weight=0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=3 / size, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')


def bake(things, size, samples, log):
    """Gives the three pictures as arrays, in linear values."""
    scene = bpy.context.scene
    result = {}
    materials = {slot.material for thing in things for slot in thing.material_slots}
    for thing in scene.objects:
        thing.select_set(thing in things)
    bpy.context.view_layer.objects.active = things[0]
    for kind in ('color', 'orm', 'normal'):
        image = bpy.data.images.new(f'bake-{kind}', size, size, float_buffer=True, is_data=True)
        for each in materials:
            tree = each.node_tree
            target = tree.nodes.get('target') or tree.nodes.new('ShaderNodeTexImage')
            target.name, target.image = 'target', image
            tree.nodes.active = target
            tree.links.new(tree.nodes[kind].outputs[0], tree.nodes['out'].inputs[0])
        settings = scene.render.bake
        settings.margin, settings.margin_type = 6, 'EXTEND'
        scene.cycles.samples = samples if kind != 'normal' else max(4, samples // 4)
        bpy.ops.object.bake(type='NORMAL' if kind == 'normal' else 'EMIT', use_clear=True)
        pixels = np.empty(size * size * 4, dtype=np.float32)
        image.pixels.foreach_get(pixels)
        result[kind] = pixels.reshape(size, size, 4)[::-1, :, :3]
        log(f'{kind} baked')
    return result
