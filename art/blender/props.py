"""Training target and supplies. Built by weapons.py, with the same tools and textures as the weapons.

Same axes as the weapons. The target stands on its origin, supplies float around theirs. `slide` is what sways on the
spring of the target, and what takes the color of the supply. White lights take the color of what is inside.
"""

import math
import random

import bpy
from mathutils import Vector

from operators import Suit
from weapon_kit import Art


def ring(count, radius, start=0.0):
    return [(radius * math.cos(t), radius * math.sin(t)) for t in (math.tau * (i + start) / count for i in range(count))]


def target(g):
    """A steel torso on the spring of a truck. Everybody has already shot at it."""
    a = g.art
    g.lathe('black', [(0.0, 0.350), (0.012, 0.372), (0.050, 0.372), (0.062, 0.350), (0.062, 0.235), (0.100, 0.200), (0.125, 0.120), (0.125, 0.0)], (0, 0), 'u', 48, 0.004)
    g.pipe('yellow', (0, 0), (0.018, 0.044), 0.377, 0.340, 'u', 48, 0.003)
    for x, f in ring(8, 0.298, 0.5):
        g.bolt(x, f, 0.062, 0.015, 'u')
    for i in range(4):
        with g.at(yaw=90 * i):
            g.plate('gunmetal', [(0.085, 0.055), (0.245, 0.055), (0.085, 0.205)], 0.018, bevel=0.003)
    g.lathe('steel', [(0.120, 0.098), (0.215, 0.098), (0.215, 0.050), (0.120, 0.050)], (0, 0), 'u', 32, 0.004)
    with g.on('slide'):
        with g.at(0, 0, 0.205, pitch=90):
            g.spring('red', (0, 0), (0, 0.330), 0.076, 0.0150, 6, 18)
        g.rod('black', (0, 0), (0.2, 0.56), 0.030, 'u', 20)
        g.lathe('gunmetal', [(0.525, 0.040), (0.525, 0.100), (0.560, 0.132), (0.622, 0.132), (0.622, 0.0)], (0, 0), 'u', 36, 0.004)
        rows = [(0.612, 0.118, 0.100), (0.640, 0.136, 0.116), (0.780, 0.158, 0.130), (0.980, 0.192, 0.146), (1.180, 0.226, 0.152), (1.320, 0.236, 0.146), (1.385, 0.214, 0.128), (1.420, 0.150, 0.092), (1.424, 0.001, 0.001)]
        g.wrap('white', rows, power=2.7, columns=56, bevel=0.004)
        # Straps hold both halves together.
        for low, high, rx, rf in ((0.735, 0.790, 0.166, 0.139), (1.285, 1.335, 0.244, 0.155)):
            g.wrap('black', [(low, rx - 0.004, rf - 0.002), (high, rx, rf)], thick=0.018, power=2.7, columns=56, bevel=0.003)
            for s in (-1, 1):
                for way in (-1, 1):
                    g.bolt(s * rx * 0.62, way * rf * 0.955, (low + high) / 2, 0.010, 'f', toward=way)
        # Weld between the halves.
        for s in (-1, 1):
            g.tube('steel', [(s * rx * 1.003, 0, u) for u, rx, _ in rows[:7]], 0.0065, 8)
        # Arms: a scaffolding tube, with tires for shoulders.
        g.rod('steel', (0, 1.232), (-0.372, 0.372), 0.030, 'x', 24, 0.004)
        for s in (-1, 1):
            tire = [(0.246, 0.050), (0.250, 0.086), (0.266, 0.098), (0.312, 0.098), (0.328, 0.086), (0.332, 0.050)]
            g.lathe('rubber', [(s * x, r) for x, r in tire], (0, 1.232), 'x', 36, 0.004)
            for x in (0.274, 0.289, 0.304):
                g.pipe('rubber', (0, 1.232), sorted((s * (x - 0.0045), s * (x + 0.0045))), 0.1025, 0.09, 'x', 36, 0.001)
            g.pipe('yellow', (0, 1.232), sorted((s * 0.330, s * 0.340)), 0.056, 0.030, 'x', 28, 0.002)
            for f, u in ring(5, 0.043):
                g.bolt(s * 0.340, f, 1.232 + u, 0.006, 'x', toward=s)
        # Head: a gas bottle with a warning lamp all around.
        g.lathe('black', [(1.410, 0.090), (1.428, 0.090), (1.436, 0.058), (1.492, 0.058), (1.492, 0.0)], (0, 0), 'u', 28, 0.003)
        for u in (1.448, 1.464, 1.480):
            g.pipe('rubber', (0, 0), (u - 0.005, u + 0.005), 0.066, 0.05, 'u', 28, 0.002)
        g.lathe('white', [(1.488, 0.070), (1.496, 0.108), (1.522, 0.128), (1.596, 0.131), (1.596, 0.0)], (0, 0), 'u', 44, 0.003)
        g.lathe('white', [(1.642, 0.0), (1.642, 0.131), (1.690, 0.126), (1.735, 0.104), (1.768, 0.066), (1.782, 0.024), (1.783, 0.0)], (0, 0), 'u', 44, 0.003)
        g.rod('hole', (0, 0), (1.590, 1.648), 0.112, 'u', 36, 0)
        for x, f in ring(6, 0.121, 0.5):
            g.rod('steel', (x, f), (1.590, 1.648), 0.0065, 'u', 10, 0)
        g.tube('steel', [(-0.036, 0, 1.765), (-0.034, 0, 1.800), (0.034, 0, 1.800), (0.036, 0, 1.765)], 0.0075, 10)
    g.light('#ff3a24', g.rod('steel', (0, 0), (1.604, 1.634), 0.117, 'u', 40, 0), 1.2)
    draw = random.Random(9)
    for side in ('front', 'rear'):
        for radius, color in ((0.142, '#a3261b'), (0.106, '#c9c4b4'), (0.070, '#a3261b'), (0.034, '#c9c4b4')):
            a.disc(side, 0, 1.040, radius, color)
        a.disc(side, 0, 1.040, 0.012, '#17191a')
        a.text(side, 0.0, 1.232, 0.044, 'T-07', '#1a1b1c')
        a.text(side, 0.0, 0.680, 0.026, 'SHOOT HERE', '#1a1b1c')
        a.text(side, 0, 1.558, 0.030, '07', '#a3261b')
        a.hazard(side, (-0.110, 0.110), (0.815, 0.845), 0.020)
        for _ in range(17):
            x, u, size = draw.gauss(0, 0.075), draw.gauss(1.03, 0.105), draw.uniform(0.005, 0.0085)
            a.disc(side, x, u, size * 1.9, '#6e7376')
            a.disc(side, x, u, size, '#08090a')


def canister(g):
    """Pressurized gel behind four slots, between two armored ends."""
    a = g.art
    with g.paint():
        slots = [g.raw_box((-0.024, 0.024), (-0.3, 0.3), (-0.118, 0.118)), g.raw_box((-0.3, 0.3), (-0.024, 0.024), (-0.118, 0.118))]
        g.lathe('paint', [(-0.182, 0.106), (-0.182, 0.128), (0.182, 0.128), (0.182, 0.106), (-0.182, 0.106)], (0, 0), 'u', 64, 0.003, cuts=slots)
    g.light('#ffffff', g.rod('steel', (0, 0), (-0.150, 0.150), 0.104, 'u', 40, 0), 0.9)
    for s in (-1, 1):
        end = [(0.166, 0.112), (0.170, 0.138), (0.206, 0.138), (0.222, 0.126), (0.236, 0.092), (0.236, 0.0)]
        g.lathe('gunmetal', [(s * u, r) for u, r in end], (0, 0), 'u', 48, 0.003)
        g.pipe('rubber', (0, 0), sorted((s * 0.176, s * 0.196)), 0.1425, 0.13, 'u', 48, 0.003)
        for i in range(4):
            with g.at(yaw=45 + 90 * i):
                g.box('black', (-0.016, 0.016), (0.120, 0.139), sorted((s * 0.140, s * 0.200)), 0.004)
                g.bolt(0, 0.139, s * 0.156, 0.0068)
    g.lathe('steel', [(-0.232, 0.060), (-0.262, 0.060), (-0.262, 0.0)], (0, 0), 'u', 28, 0.003)
    g.lathe('brass', [(0.232, 0.034), (0.262, 0.034), (0.262, 0.020), (0.292, 0.020), (0.292, 0.0)], (0, 0), 'u', 24, 0.002)
    g.pipe('red', (0, 0), (0.286, 0.296), 0.046, 0.034, 'u', 32, 0.002)
    for turn in (0, 90):
        with g.at(yaw=turn):
            g.box('red', (-0.038, 0.038), (-0.005, 0.005), (0.288, 0.294), 0.001)
    for s in (-1, 1):
        g.tube('steel', [(s * 0.092, -0.050, 0.222), (s * 0.098, -0.050, 0.300), (s * 0.098, 0.050, 0.300), (s * 0.092, 0.050, 0.222)], 0.0078, 10)
    for side in ('front', 'rear'):
        a.text(side, -0.064, 0.0, 0.034, 'MEDIC', '#1a1b1c', 90)
        a.text(side, 0.064, 0.0, 0.020, 'SINGLE DOSE', '#1a1b1c', 90)
    for side in ('left', 'right'):
        for x in (-0.066, 0.066):
            for u in (-0.034, -0.010, 0.014):
                a.fill(side, [(x - 0.026, u), (x, u + 0.020), (x + 0.026, u), (x + 0.026, u + 0.011), (x, u + 0.031), (x - 0.026, u + 0.011)], '#a3261b')


def plate(g):
    """Breastplate of an operator, with its padding and its straps."""
    a = g.art
    rows = [(-0.250, 0.150, 0.110, -0.070, 40), (-0.225, 0.176, 0.124, -0.070, 54), (-0.080, 0.216, 0.150, -0.070, 66), (0.080, 0.250, 0.168, -0.070, 66), (0.165, 0.250, 0.162, -0.070, 60), (0.225, 0.234, 0.146, -0.070, 50), (0.250, 0.200, 0.126, -0.070, 40)]
    grow = lambda by, half: [(u * (1 + half / 60), rx + by, rf + by, cf, angle + half) for u, rx, rf, cf, angle in rows]
    g.wrap('fabric', grow(-0.026, 3), thick=0.022, power=2.5, columns=30, bevel=0.006)
    with g.paint():
        g.wrap('paint', rows, thick=0.020, power=2.5, columns=40, bevel=0.005)
    # Second skin over the heart, and a collar.
    lower = [(-0.170, 0.196, 0.144, -0.070, 40), (-0.150, 0.204, 0.150, -0.070, 46), (0.010, 0.246, 0.170, -0.070, 46), (0.030, 0.246, 0.170, -0.070, 40)]
    g.wrap('black', lower, thick=0.02, power=2.5, columns=26, bevel=0.004)
    g.wrap('gunmetal', [(0.200, 0.246, 0.160, -0.070, 44), (0.236, 0.226, 0.146, -0.070, 40)], thick=0.03, power=2.5, columns=26, bevel=0.004)
    for s in (-1, 1):
        for u, x, f in ((-0.128, 0.094, 0.074), (0.0, 0.112, 0.094)):
            g.bolt(s * x, f - 0.004, u, 0.0085)
        g.tube('leather', [(s * 0.150, 0.030, 0.235), (s * 0.152, -0.050, 0.300), (s * 0.150, -0.150, 0.250), (s * 0.140, -0.170, 0.100), (s * 0.176, -0.100, -0.060), (s * 0.190, -0.010, -0.110)], 0.0125, 10)
        g.box('steel', (s * 0.150 - 0.020, s * 0.150 + 0.020), (-0.140, -0.116), (0.242, 0.288), 0.004)
    g.light('#ffffff', g.tube('steel', [(0, 0.082, -0.130), (0, 0.093, -0.060), (0, 0.103, 0.005)], 0.0105, 12, False), 1.1)
    for s in (-1, 1):
        g.light('#ffffff', g.box('steel', (s * 0.060 - 0.026, s * 0.060 + 0.026), (0.070, 0.1000), (0.105, 0.114), 0), 1.0)
    # Quilted back, held by a buckle.
    for x in (-0.066, 0.066):
        for u in (-0.145, -0.035, 0.075, 0.175):
            wide = 0.058 if u > -0.1 else 0.044
            g.box('canvas', (x - wide, x + wide), (-0.050, 0.0), (u - 0.048, u + 0.048), 0.016, 4)
    g.box('leather', (-0.175, 0.175), (-0.064, -0.040), (0.004, 0.036), 0.004)
    g.box('steel', (-0.030, 0.030), (-0.071, -0.050), (-0.004, 0.044), 0.005)
    a.text('front', 0, 0.150, 0.030, 'PLATE', '#1a1b1c')
    a.hazard('front', (-0.110, 0.110), (-0.215, -0.190), 0.018, ('#cfcac0', '#141516'))


def crate(g):
    """Steel case of ammunition: its lamps have the color of the weapon."""
    a = g.art
    outline = [(-0.125, -0.110), (-0.108, -0.128), (0.108, -0.128), (0.125, -0.110), (0.125, 0.062), (-0.125, 0.062)]
    g.plate('grey', outline, 0.386, bevel=0.005)
    g.plate('grey', [(-0.128, 0.068), (0.128, 0.068), (0.128, 0.104), (0.108, 0.128), (-0.108, 0.128), (-0.128, 0.104)], 0.392, bevel=0.006)
    g.box('black', (-0.188, 0.188), (-0.120, 0.120), (0.058, 0.072), 0)
    for s in (-1, 1):
        # Reinforced ends.
        frame = [(-0.140, -0.116), (-0.116, -0.140), (0.116, -0.140), (0.140, -0.116), (0.140, 0.112), (0.116, 0.138), (-0.116, 0.138), (-0.140, 0.112)]
        inner = g.raw_box((-1, 1), (-0.085, 0.085), (-0.085, 0.085))
        g.plate('gunmetal', frame, 0.040, s * 0.188, bevel=0.006, cuts=[inner])
        for f in (-0.112, 0.112):
            for u in (-0.112, 0.110):
                g.bolt(s * 0.208, f, u, 0.0075, 'x', toward=s)
        g.tube('steel', [(s * 0.196, -0.055, 0.0), (s * 0.224, -0.052, -0.012), (s * 0.224, 0.052, -0.012), (s * 0.196, 0.055, 0.0)], 0.0085, 10)
        for x in (-0.090, 0.090):
            # Latches.
            g.box('steel', (x - 0.018, x + 0.018), sorted((s * 0.120, s * 0.139)), (0.030, 0.098), 0.004)
            g.rod('black', (s * 0.137, 0.066), (x - 0.022, x + 0.022), 0.0065, 'x', 14)
        g.box('black', (-0.150, 0.150), sorted((s * 0.110, s * 0.1295)), (-0.036, 0.002), 0.003)
        g.light('#ffffff', g.box('steel', (-0.138, 0.138), sorted((s * 0.120, s * 0.1315)), (-0.026, -0.008), 0), 1.1)
    for x in (-0.055, 0.055):
        g.box('black', (x - 0.012, x + 0.012), (-0.020, 0.020), (0.120, 0.146), 0.003)
    g.rod('rubber', (0, 0.150), (-0.070, 0.070), 0.0125, 'x', 18, 0.003)
    for side in ('front', 'rear'):
        a.text(side, 0, -0.078, 0.036, 'LIVE ROUNDS', '#d9d3c1')
        a.hazard(side, (-0.160, 0.160), (0.082, 0.098), 0.014)
    for x in (-0.115, 0.115):
        a.text('top', x, 0.0, 0.050, 'BS-09', '#d9d3c1', 90)


PROPS = dict(target=target, canister=canister, plate=plate, crate=crate)


def start(name):
    g = Suit()
    if name != 'target':
        Art.SCALE, Art.F, Art.U, Art.X = 2200, (-0.35, 0.35), (-0.35, 0.35), (-0.35, 0.35)
        g.art = Art()
    g.points = {}
    PROPS[name](g)
    return g


def preview(options, log):
    scene = bpy.context.scene
    world = scene.world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.22, 0.22, 0.22, 1)
    size, middle = (1.9, 0.92) if options.name == 'target' else (0.72, 0.01)
    for place, energy, color in (((-1.1, 1.4, 1.3), 34, (1, 0.94, 0.86)), ((1.3, 0.7, 0.3), 16, (1, 0.72, 0.5)), ((-0.7, -1.4, 1.2), 34, (0.75, 0.86, 1))):
        light = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA'))
        light.location = Vector(place) * size + Vector((0, 0, middle))
        light.data.energy, light.data.color, light.data.size = energy * size**2, color, 0.7 * size
        light.rotation_euler = (Vector((0, 0, middle)) - light.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(light)
    camera = scene.camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    camera.data.sensor_fit, camera.data.angle, camera.data.clip_start = 'VERTICAL', math.radians(30), 0.02
    scene.cycles.samples, scene.cycles.use_denoising = 12, True
    scene.view_settings.view_transform = 'AgX'
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.resolution_x = scene.render.resolution_y = 640
    for name, way in (('front', (-0.75, 1.75, 0.55)), ('rear', (1.0, -1.6, 0.7))):
        camera.location = Vector(way) * size + Vector((0, 0, middle))
        camera.rotation_euler = (Vector((0, 0, middle)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str((options.output / f'{options.name}-{name}.jpg').resolve())
        bpy.ops.render.render(write_still=True)
    log('drawn')
