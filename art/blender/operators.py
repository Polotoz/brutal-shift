"""The three operators players look like. Built by weapons.py, with the same tools and textures as the weapons.

Same axes as the weapons, but the origin is on the floor, between the feet. Arms are modelled along their own axis, at
45 degrees. Every bone starts without rotation: apps/client/src/rendering/operatorPose.ts only has to turn them.
"""

import math
from contextlib import contextmanager

import bpy
import numpy as np
from mathutils import Vector

import weapon_kit
from weapon_kit import LEFT_HAND, RIGHT_HAND, SURFACES, Art, Gun, limb

# Weapons are held 15% larger than in the view of the player: so are the gloves.
HAND_SCALE = 1.15
ARM, FOREARM = 0.285, 0.265
SHOULDER = (0.232, -0.005, 1.425)
SIDES = (('L', -1), ('R', 1))
WRISTS = {'R': (0.017, -0.190, -0.080), 'L': (-0.052, -0.118, -0.056)}


def joints():
    """Name: place, and bone it hangs from."""
    slope = math.sqrt(0.5)
    result = {'hips': ((0, 0, 0.95), None), 'torso': ((0, 0, 1.04), 'hips'), 'head': ((0, 0.005, 1.50), 'torso')}
    for side, s in SIDES:
        x, f, u = SHOULDER
        along = lambda d: (s * (x + d * slope), f, u - d * slope)
        result |= {
            f'thigh{side}': ((s * 0.108, 0, 0.92), 'hips'),
            f'shin{side}': ((s * 0.122, 0.004, 0.51), f'thigh{side}'),
            f'foot{side}': ((s * 0.128, -0.012, 0.105), f'shin{side}'),
            f'arm{side}': (along(0), 'torso'),
            f'forearm{side}': (along(ARM), f'arm{side}'),
            f'hand{side}': (along(ARM + FOREARM), f'forearm{side}'),
        }
    return result


JOINTS = joints()


class Suit(Gun):
    """`body` keeps its own colors, `slide` takes the color of the player, `glow` shines with it."""

    def __init__(self):
        Art.SCALE, Art.F, Art.U, Art.X = 1100, (-0.5, 0.5), (0, 1.95), (-0.75, 0.75)
        super().__init__()
        self.bone = 'hips'
        self.points = {name: place for name, (place, _) in JOINTS.items()}

    @contextmanager
    def of(self, bone, local=False):
        """Parts that follow a bone. `local`: placed from its joint, `u` going back up along an arm."""
        before, self.bone = self.bone, bone
        if local:
            turn = 0 if 'arm' not in bone else 45 if bone[-1] == 'L' else -45
            with self.at(*JOINTS[bone][0], roll=turn):
                yield
        else:
            yield
        self.bone = before

    def _finish(self, material, data, smooth=35):
        part = super()._finish(material, data, smooth)
        part.vertex_groups.new(name=self.bone).add(range(len(data.vertices)), 1, 'REPLACE')
        return part

    def paint(self):
        return self.on('slide')

    def wrap(self, material, rows, center=0, half=180, thick=0.012, power=2.4, columns=None, bevel=0.003, cuts=()):
        """Curved plate around the vertical axis. Rows: height, half width, half depth, then forward shift and half angle.

        `center` and `half` are angles from the front, positive to the right. `power`: 2 is round, more is square.
        """
        rows = [(*row, *(0, half)[len(row) - 3 :]) for row in rows]
        closed = half >= 180
        columns = columns or max(4, round(half / 7.5))

        def spot(u, rx, rf, cf, half, i):
            t = math.radians(center - half + 2 * half * i / columns)
            bend = lambda v: math.copysign(abs(v) ** (2 / power), v)
            return max(rx, 0.0005) * bend(math.sin(t)), cf + max(rf, 0.0005) * bend(math.cos(t)), u

        def build(mesh):
            around = columns if closed else columns + 1
            skins = [
                [[mesh.verts.new(spot(u, rx - inset, rf - inset, cf, half, i)) for i in range(around)] for u, rx, rf, cf, half in rows]
                for inset in (0, thick)
            ]
            steps = range(columns)
            for skin in skins:
                for low, high in zip(skin, skin[1:]):
                    for i in steps:
                        j = (i + 1) % around
                        mesh.faces.new((low[i], low[j], high[j], high[i]))
            outer, inner = skins
            for r in (0, -1):
                for i in steps:
                    j = (i + 1) % around
                    mesh.faces.new((outer[r][i], outer[r][j], inner[r][j], inner[r][i]))
            if not closed:
                for r in range(len(rows) - 1):
                    for i in (0, -1):
                        mesh.faces.new((outer[r][i], outer[r + 1][i], inner[r + 1][i], inner[r][i]))

        return self.add(material, self._solid(build), bevel, 2, cuts)

    def lamp(self, x, f, u, bevel=0.0):
        """Light in the color of the player."""
        return self.light('#ffffff', self.box('steel', x, f, u, bevel, 1))

    def cloth(self, chains):
        """The suit itself, bent by every bone it is close to."""
        thing = super()._finish('canvas', limb(chains, self.matrix, 0.0085, 0.22, (26, 0.021)), 180)
        ends = {
            'hips': [(0, 0, 0.93), (0, 0, 1.02)], 'torso': [(0, 0, 1.10), (0, 0, 1.42)], 'head': [(0, 0, 1.53), (0, 0, 1.6)],
            **{f'{a}{side}': [JOINTS[f'{a}{side}'][0], JOINTS[f'{b}{side}'][0]]
               for side, _ in SIDES for a, b in (('thigh', 'shin'), ('shin', 'foot'), ('arm', 'forearm'), ('forearm', 'hand'))},
        }
        places = np.array([v.co[:] for v in thing.data.vertices])
        names, far = list(ends), []
        for a, b in ends.values():
            a, way = np.array(a), np.array(b) - np.array(a)
            t = np.clip((places - a) @ way / (way @ way), 0, 1)
            far.append(np.linalg.norm(places - a - t[:, None] * way, axis=1))
        far = np.array(far)
        weights = np.exp(-(far - far.min(0)) / 0.016)
        weights[weights < 0.03] = 0
        weights /= weights.sum(0)
        for name, row in zip(names, weights):
            group = thing.vertex_groups.new(name=name)
            for i in np.nonzero(row)[0]:
                group.add([int(i)], float(row[i]), 'REPLACE')

    def armature(self):
        """Bones for every group of vertices. All point up, which is no rotation at all in the axes of the game."""
        rig = bpy.data.objects.new('operator', bpy.data.armatures.new('operator'))
        bpy.context.collection.objects.link(rig)
        bpy.context.view_layer.objects.active = rig
        bpy.ops.object.mode_set(mode='EDIT')
        for name, (place, parent) in JOINTS.items():
            bone = rig.data.edit_bones.new(name)
            bone.head, bone.tail = place, Vector(place) + Vector((0, 0, 0.05))
            bone.parent = rig.data.edit_bones[parent] if parent else None
        bpy.ops.object.mode_set(mode='OBJECT')
        return rig


# Shared by the three of them


def body(g):
    slope = math.sqrt(0.5)
    chains = [[((s * 0.055, 0, 0.93), 0.118), ((s * 0.045, 0.004, 1.06), 0.118), ((s * 0.065, 0.004, 1.24), 0.128), ((s * 0.085, -0.008, 1.37), 0.108), ((0, 0, 1.52), 0.066)] for s in (-1, 1)]
    for _, s in SIDES:
        x, f, u = SHOULDER
        arm = lambda d: (s * (x + d * slope), f, u - d * slope)
        chains.append([((s * 0.100, 0, 0.93), 0.104), ((s * 0.114, 0.010, 0.74), 0.103), ((s * 0.122, 0.006, 0.52), 0.074), ((s * 0.126, -0.016, 0.38), 0.080), ((s * 0.128, -0.012, 0.16), 0.056)])
        chains.append([((s * 0.13, -0.005, 1.40), 0.085), (arm(0), 0.082), (arm(0.13), 0.068), (arm(ARM), 0.056), (arm(ARM + 0.09), 0.060), (arm(ARM + FOREARM - 0.02), 0.040)])
    g.cloth(chains)
    for side, s in SIDES:
        leg(g, side, s)
        arm_plates(g, side, s)
    trunk(g)


def leg(g, side, s):
    with g.of(f'thigh{side}', True):
        with g.paint():
            g.wrap('paint', [(-0.075, 0.112, 0.116, 0, 34), (-0.115, 0.115, 0.120, 0, 58), (-0.235, 0.105, 0.112, 0, 56), (-0.300, 0.095, 0.100, 0, 34)], s * 48, 58, power=2.8, thick=0.014, bevel=0.004)
        for u, r in ((-0.135, 0.110), (-0.245, 0.101)):
            g.wrap('leather', [(u - 0.014, r, r + 0.004), (u + 0.014, r + 0.001, r + 0.005)], thick=0.010, columns=28)
            with g.at(yaw=-s * 118):
                g.box('steel', (-0.017, 0.017), (r - 0.004, r + 0.011), (u - 0.019, u + 0.019), 0.003)
    with g.of(f'shin{side}', True):
        # Knee pad, then the guard and its ridge.
        g.wrap('polymer', [(0.078, 0.052, 0.080, 0.012, 38), (0.050, 0.078, 0.096, 0.012, 62), (0.000, 0.086, 0.108, 0.012, 74), (-0.045, 0.080, 0.100, 0.012, 60), (-0.066, 0.066, 0.088, 0.012, 40)], 0, 74, thick=0.016, bevel=0.005)
        g.wrap('gunmetal', [(0.048, 0.050, 0.106, 0.012, 26), (0.000, 0.058, 0.121, 0.012, 42), (-0.040, 0.050, 0.110, 0.012, 26)], 0, 42, thick=0.018, bevel=0.004)
        g.wrap('leather', [(-0.016, 0.086, 0.088), (0.014, 0.086, 0.088)], thick=0.012, columns=28)
        with g.paint():
            g.wrap('paint', [(-0.075, 0.090, 0.096, 0.004, 62), (-0.120, 0.096, 0.104, -0.002, 82), (-0.235, 0.090, 0.098, -0.004, 82), (-0.300, 0.082, 0.092, 0.000, 52)], 0, 82, power=2.7, thick=0.013, bevel=0.004)
        g.plate('gunmetal', [(0.086, -0.095), (0.112, -0.110), (0.106, -0.262), (0.082, -0.285)], 0.026, bevel=0.005)
        for u in (-0.128, -0.246):
            g.bolt(0, 0.108, u, 0.006)
        # Shaft of the boot.
        g.wrap('leather', [(-0.268, 0.084, 0.088, -0.010), (-0.300, 0.086, 0.090, -0.010), (-0.345, 0.072, 0.084, -0.008), (-0.405, 0.066, 0.086, 0.000)], thick=0.012, columns=28, bevel=0.004)
        g.wrap('polymer', [(-0.326, 0.080, 0.090, -0.009), (-0.300, 0.091, 0.095, -0.010)], thick=0.010, columns=28)
        g.box('steel', (s * 0.090 - 0.006, s * 0.090 + 0.006), (-0.030, 0.012), (-0.331, -0.295), 0.003)
    with g.of(f'foot{side}', True):
        lugs = [g.raw_box((-0.2, 0.2), (f, f + 0.014), (-0.12, -0.094)) for f in (-0.060, -0.030, 0.040, 0.070, 0.100, 0.130, 0.160)]
        g.plate('rubber', [(-0.094, -0.105), (-0.098, -0.066), (0.196, -0.066), (0.204, -0.080), (0.186, -0.105), (0.020, -0.105), (0.012, -0.092), (-0.034, -0.092), (-0.040, -0.105)], 0.116, bevel=0.007, segments=3, cuts=lugs)
        g.wrap('leather', [(-0.068, 0.056, 0.142, 0.044), (-0.040, 0.057, 0.140, 0.040), (-0.012, 0.054, 0.112, 0.016), (0.020, 0.058, 0.084, -0.002), (0.052, 0.062, 0.080, 0.000)], thick=0.03, power=2.7, columns=32, bevel=0.004)
        # Steel cap and heel, tongue and straps.
        g.wrap('steel', [(-0.074, 0.063, 0.152, 0.048, 52), (-0.044, 0.063, 0.150, 0.044, 52), (-0.020, 0.058, 0.128, 0.032, 44), (-0.004, 0.044, 0.104, 0.024, 34)], 0, 52, power=2.7, thick=0.014, bevel=0.004)
        g.wrap('gunmetal', [(-0.074, 0.062, 0.150, 0.048, 34), (-0.020, 0.062, 0.128, 0.026, 34)], 180, 34, power=2.7, thick=0.012)
        for f, u, tilt in ((0.070, 0.006, -48), (0.046, 0.040, -38)):
            with g.at(0, f, u, pitch=tilt):
                g.box('polymer', (-0.060, 0.060), (-0.016, 0.016), (-0.018, 0.006), 0.005)
                g.box('steel', (s * 0.036 - 0.013, s * 0.036 + 0.013), (-0.019, 0.019), (-0.006, 0.010), 0.003)


def arm_plates(g, side, s):
    out = s * 90
    with g.of(f'arm{side}', True):
        with g.paint():
            g.wrap('paint', [(0.104, 0.030, 0.036), (0.098, 0.068, 0.076), (0.072, 0.102, 0.110), (0.020, 0.122, 0.128), (-0.045, 0.126, 0.130), (-0.066, 0.122, 0.126)], out, 112, power=2.5, thick=0.014, bevel=0.005, columns=22)
            g.wrap('paint', [(-0.050, 0.108, 0.114), (-0.112, 0.106, 0.112), (-0.128, 0.100, 0.106)], out, 88, power=2.5, thick=0.012, bevel=0.004)
        g.wrap('gunmetal', [(-0.066, 0.129, 0.133), (-0.044, 0.133, 0.137)], out, 114, power=2.5, thick=0.014, columns=22)
        for t in (-62, 0, 62):
            with g.at(yaw=-(out + t)):
                g.bolt(0, 0.129, -0.055, 0.006)
        g.wrap('leather', [(-0.168, 0.079, 0.081), (-0.140, 0.081, 0.083)], thick=0.012, columns=24)
        for t in (-34, 34):
            with g.at(yaw=-(out + t)):
                g.box('black', (-0.030, 0.030), (0.112, 0.124), (-0.026, 0.004), 0.003)
                g.lamp((-0.024, 0.024), (0.120, 0.1265), (-0.019, -0.003))
    with g.of(f'forearm{side}', True):
        g.wrap('polymer', [(0.046, 0.050, 0.052), (0.018, 0.068, 0.070), (-0.030, 0.070, 0.072), (-0.056, 0.060, 0.062)], out, 78, thick=0.014, bevel=0.004)
        g.wrap('gunmetal', [(-0.082, 0.066, 0.068), (-0.094, 0.072, 0.074), (-0.210, 0.062, 0.064), (-0.252, 0.060, 0.062), (-0.262, 0.054, 0.056)], thick=0.014, power=2.8, columns=26, bevel=0.004)
        with g.paint():
            g.wrap('paint', [(-0.098, 0.080, 0.082, 0, 40), (-0.120, 0.082, 0.084, 0, 62), (-0.200, 0.074, 0.076, 0, 62), (-0.228, 0.069, 0.071, 0, 36)], out, 62, power=2.8, thick=0.012, bevel=0.003)
        for u in (-0.112, -0.236):
            g.wrap('rubber', [(u - 0.007, 0.073, 0.075), (u + 0.007, 0.074, 0.076)], thick=0.016, columns=26)
    # Gloves are around the weapon from the start: they turn with it, not with the arm.
    chains = RIGHT_HAND if side == 'R' else LEFT_HAND
    wrist = Vector(WRISTS[side])
    moved = [[(tuple((Vector(p) - wrist) * HAND_SCALE), r * HAND_SCALE) for p, r in chain] for chain in chains]
    away = Vector((1, -0.35, 0.25) if side == 'R' else (-0.55, -0.1, -0.85)).normalized()
    with g.of(f'hand{side}', True):
        glove = g._finish('fabric', limb(moved, g.matrix, 0.0036, 0.14, (110, 0.0012)), 180)
        glove.data.materials.clear()
        glove.data.materials.append(weapon_kit.surface('leather'))
        for chain in moved[4:8]:
            (a, ra), (b, _) = chain[0], chain[1]
            a, b = Vector(a), Vector(b)
            way = (b - a).normalized()
            up = (away - way * away.dot(way)).normalized()
            frame = weapon_kit.Matrix((up.cross(way) * -1, way, up)).transposed().to_4x4()
            frame.translation = a.lerp(b, 0.16)
            before, g.matrix = g.matrix, g.matrix @ frame
            g.plate('polymer', [(-0.015, ra * 0.5), (-0.012, ra + 0.004), (0.008, ra + 0.0065), (0.024, ra + 0.004), (0.028, ra * 0.5)], ra * 1.55, bevel=0.003)
            g.matrix = before
        g.lathe('leather', [(-0.045, 0.038), (-0.030, 0.045), (0.010, 0.043), (0.026, 0.037)], segments=24, bevel=0.003)


def trunk(g):
    a = g.art
    with g.of('hips'):
        g.wrap('leather', [(0.982, 0.186, 0.142), (1.026, 0.184, 0.142)], thick=0.016, columns=44, bevel=0.004)
        g.box('steel', (-0.036, 0.036), (0.136, 0.156), (0.976, 1.032), 0.006)
        g.box('black', (-0.020, 0.020), (0.150, 0.161), (0.990, 1.018), 0.004)
        # Hanging plates in front and behind, pouches on the sides.
        for f, turn in ((0.132, 0), (-0.132, 180)):
            with g.at(0, f, 0.975, yaw=turn, pitch=5):
                g.plate('polymer', [(-0.008, 0.010), (0.014, 0.004), (0.020, -0.120), (0.008, -0.158), (-0.006, -0.150)], 0.128, bevel=0.007)
                g.plate('gunmetal', [(0.010, -0.018), (0.024, -0.024), (0.028, -0.100), (0.014, -0.112)], 0.088, bevel=0.005)
        for x, wide, tall in ((-0.102, 0.062, 0.078), (0.104, 0.062, 0.078), (-0.188, 0.066, 0.092), (0.190, 0.066, 0.092)):
            turn = math.degrees(math.asin(max(-1, min(1, x / 0.196))))
            f = 0.140 * math.sqrt(max(0, 1 - (x / 0.198) ** 2))
            with g.at(x, f, 0.998, yaw=-turn):
                g.box('leather', (-wide / 2, wide / 2), (0.0, 0.046), (-tall * 0.6, tall * 0.4), 0.008, 3)
                g.box('leather', (-wide / 2 - 0.003, wide / 2 + 0.003), (0.004, 0.052), (tall * 0.08, tall * 0.44), 0.006)
                g.box('steel', (-0.007, 0.007), (0.046, 0.056), (tall * 0.0, tall * 0.16), 0.002)
    with g.of('torso'):
        for i, (low, rx, rf) in enumerate(((1.036, 0.172, 0.134), (1.080, 0.176, 0.142), (1.124, 0.184, 0.152))):
            g.wrap('polymer', [(low, rx, rf, 0.004), (low + 0.010, rx + 0.006, rf + 0.006, 0.004), (low + 0.036, rx + 0.006, rf + 0.006, 0.004), (low + 0.046, rx, rf, 0.004)], 0, 74, thick=0.016, power=2.6)
        lines = [(1.150, 0.176, 0.160, 0.006, 36), (1.182, 0.202, 0.176, 0.006, 58), (1.290, 0.224, 0.196, 0.004, 66), (1.370, 0.218, 0.182, 0.002, 58), (1.424, 0.196, 0.146, 0.000, 48)]
        with g.paint():
            g.wrap('paint', lines, 0, 66, thick=0.018, power=3.0, columns=22, bevel=0.006)
        g.wrap('gunmetal', [(1.120, 0.184, 0.146), (1.170, 0.200, 0.164), (1.300, 0.216, 0.176), (1.400, 0.198, 0.142)], 180, 64, thick=0.016, power=3.0, columns=20, bevel=0.005)
        # Sides, with their straps.
        for _, s in SIDES:
            for u in (1.185, 1.255):
                g.wrap('leather', [(u - 0.014, 0.206, 0.168), (u + 0.014, 0.209, 0.170)], s * 92, 34, thick=0.014, power=2.8)
            with g.at(s * 0.128, 0, 1.452, roll=s * 17):
                g.wrap('polymer', [(-0.030, 0.034, 0.150), (0.014, 0.034, 0.100), (0.030, 0.032, 0.050)], thick=0.03, power=4, columns=28, bevel=0.005)
                g.box('steel', (-0.027, 0.027), (0.096, 0.122), (0.000, 0.022), 0.004)
        # Collar.
        g.wrap('gunmetal', [(1.432, 0.138, 0.128), (1.448, 0.142, 0.132), (1.500, 0.122, 0.118), (1.512, 0.114, 0.110)], thick=0.018, power=2.2, columns=36, bevel=0.004)
        # The light of the chest.
        with g.at(0, 0.190, 1.322, pitch=6):
            g.box('black', (-0.082, 0.082), (-0.02, 0.018), (-0.024, 0.024), 0.006)
            g.lamp((-0.070, 0.070), (0.010, 0.0205), (-0.012, 0.012))
    a.groove('front', [(-0.2, 1.262), (-0.075, 1.262), (-0.055, 1.242), (0.055, 1.242), (0.075, 1.262), (0.2, 1.262)], 0.004)
    for x in (-0.130, 0.130):
        a.screw('front', x, 1.385, 0.008)
        a.screw('front', x, 1.205, 0.008)


# What makes each of them


def foreman(g):
    """Welded helmet with a slit, breathing gear on the jaw, two bottles on the back."""
    SURFACES['canvas'] |= dict(color='#565a50')
    body(g)
    a = g.art
    with g.of('head'):
        slit = g.raw_box((-0.092, 0.092), (0.03, 0.3), (1.634, 1.664))
        with g.paint():
            g.wrap('paint', [(1.520, 0.096, 0.108, 0.006), (1.560, 0.112, 0.130, 0.008), (1.650, 0.120, 0.142, 0.008), (1.720, 0.116, 0.136, 0.004), (1.768, 0.092, 0.108, 0.000), (1.792, 0.050, 0.062, -0.002), (1.796, 0.001, 0.001, -0.002)], thick=0.016, power=2.8, columns=40, bevel=0.004, cuts=[slit])
        g.wrap('hole', [(1.615, 0.106, 0.127, 0.008), (1.685, 0.106, 0.127, 0.006)], 0, 80, thick=0.006, power=2.8, columns=22, bevel=0)
        g.light('#ffffff', g.wrap('steel', [(1.641, 0.110, 0.131, 0.008), (1.657, 0.110, 0.131, 0.008)], 0, 47, thick=0.004, power=2.8, columns=18, bevel=0))
        g.wrap('gunmetal', [(1.664, 0.126, 0.152, 0.010, 62), (1.674, 0.128, 0.158, 0.010, 66), (1.704, 0.124, 0.148, 0.008, 60)], 0, 66, thick=0.018, power=2.8, columns=22, bevel=0.004)
        g.plate('gunmetal', [(0.146, 1.690), (0.128, 1.752), (0.070, 1.796), (-0.030, 1.806), (-0.100, 1.772), (-0.130, 1.700), (-0.110, 1.700), (-0.060, 1.770), (0.060, 1.770), (0.120, 1.700)], 0.030, bevel=0.005)
        # Jaw.
        g.wrap('polymer', [(1.512, 0.070, 0.128, 0.012, 48), (1.540, 0.092, 0.156, 0.012, 56), (1.592, 0.098, 0.160, 0.010, 56), (1.624, 0.092, 0.146, 0.010, 48)], 0, 56, thick=0.026, power=2.6, columns=20, bevel=0.006)
        for u in (1.548, 1.566, 1.584):
            g.box('hole', (-0.026, 0.026), (0.14, 0.1725), (u - 0.0045, u + 0.0045), 0)
        for _, s in SIDES:
            with g.at(s * 0.082, 0.122, 1.556, yaw=-s * 42, pitch=-8):
                g.rod('gunmetal', (0, 0), (-0.01, 0.052), 0.036, segments=28, bevel=0.004)
                g.pipe('steel', (0, 0), (0.044, 0.066), 0.039, 0.028, segments=28, bevel=0.003)
                g.rod('black', (0, 0), (0.05, 0.058), 0.029, segments=28)
            g.lathe('steel', [(s * 0.108, 0.038), (s * 0.130, 0.038), (s * 0.136, 0.030), (s * 0.136, 0.0)], (-0.012, 1.652), 'x', 28, 0.003)
            g.bolt(s * 0.136, -0.012, 1.652, 0.011, 'x', toward=s)
    with g.of('torso'):
        g.box('polymer', (-0.120, 0.120), (-0.215, -0.160), (1.130, 1.390), 0.012, 3)
        for _, s in SIDES:
            g.lathe('yellow', [(1.100, 0.0), (1.104, 0.030), (1.122, 0.052), (1.375, 0.052), (1.400, 0.036), (1.408, 0.018), (1.425, 0.018), (1.425, 0.0)], (s * 0.060, -0.238), 'u', 32, 0.002)
            for u in (1.165, 1.325):
                g.pipe('black', (s * 0.060, -0.238), (u - 0.013, u + 0.013), 0.057, 0.048, 'u', 32)
            g.rod('steel', (s * 0.060, -0.238), (1.425, 1.446), 0.013, 'u', 8)
            g.tube('rubber', [(s * 0.060, -0.238, 1.440), (s * 0.075, -0.225, 1.500), (s * 0.130, -0.130, 1.505), (s * 0.128, -0.050, 1.485)], 0.0125, 10)
        g.box('black', (-0.026, 0.026), (-0.312, -0.250), (1.170, 1.330), 0.005)
        g.lamp((-0.014, 0.014), (-0.317, -0.305), (1.185, 1.315))
    a.text('front', -0.112, 1.225, 0.030, '07', '#1a1b1c')
    a.hazard('front', (0.075, 0.150), (1.205, 1.238), 0.018, ('#cfcac0', '#141516'))
    a.text('rear', -0.062, 1.250, 0.026, 'O2', '#17181a')
    a.text('rear', 0.062, 1.250, 0.026, 'O2', '#17181a')


def diver(g):
    """Copper dome behind bars, bolted collar, a heavy regulator on the back."""
    SURFACES['canvas'] |= dict(color='#46525a', rough=0.78)
    body(g)
    a = g.art
    with g.of('torso'):
        g.lathe('brass', [(1.440, 0.150), (1.440, 0.172), (1.462, 0.172), (1.470, 0.150), (1.492, 0.146), (1.492, 0.120), (1.440, 0.120), (1.440, 0.150)], (0, 0.002), 'u', 44, 0.003)
        for i in range(10):
            t = math.tau * (i + 0.5) / 10
            g.bolt(0.160 * math.cos(t), 0.002 + 0.160 * math.sin(t), 1.464, 0.0085, 'u')
        # Regulator, bottle across, and the pipes of the lungs.
        g.box('gunmetal', (-0.130, 0.130), (-0.225, -0.160), (1.110, 1.330), 0.014, 3)
        g.lathe('steel', [(-0.168, 0.0), (-0.165, 0.036), (-0.140, 0.058), (0.140, 0.058), (0.165, 0.036), (0.168, 0.0)], (-0.235, 1.370), 'x', 36, 0.002)
        for x in (-0.085, 0.085):
            g.pipe('brass', (-0.235, 1.370), (x - 0.013, x + 0.013), 0.064, 0.054, 'x', 36)
        g.lathe('brass', [(-0.215, 0.072), (-0.246, 0.072), (-0.254, 0.062), (-0.254, 0.0)], (0, 1.215), 'f', 36, 0.003)
        for i in range(6):
            t = math.tau * i / 6
            g.bolt(0.060 * math.cos(t), -0.250, 1.215 + 0.060 * math.sin(t), 0.007, toward=-1)
        g.light('#ffffff', g.pipe('steel', (0, 1.215), (-0.259, -0.250), 0.042, 0.028, segments=28, bevel=0))
        for _, s in SIDES:
            g.tube('rubber', [(s * 0.100, -0.215, 1.180), (s * 0.215, -0.235, 1.200), (s * 0.200, -0.215, 1.420), (s * 0.120, -0.150, 1.500), (s * 0.092, -0.108, 1.545)], 0.021, 12)
    with g.of('head'):
        port = g.raw_lathe([(0.05, 0.066), (0.3, 0.066)], (0, 1.640), segments=36)
        g.lathe('copper', [(1.488, 0.128), (1.530, 0.134), (1.580, 0.144), (1.640, 0.147), (1.700, 0.136), (1.745, 0.112), (1.775, 0.076), (1.790, 0.036), (1.793, 0.0)], (0, 0.004), 'u', 48, 0, cuts=[port])
        g.rod('hole', (0, 1.640), (0.04, 0.105), 0.070, segments=36, bevel=0)
        g.light('#ffffff', g.pipe('steel', (0, 1.640), (0.105, 0.128), 0.066, 0.054, segments=36, bevel=0))
        g.light('#ffffff', g.box('steel', (-0.050, 0.050), (0.104, 0.110), (1.632, 1.648), 0), 0.8)
        g.pipe('brass', (0, 1.640), (0.110, 0.158), 0.084, 0.064, segments=36, bevel=0.004)
        for i in range(8):
            t = math.tau * (i + 0.5) / 8
            g.bolt(0.074 * math.cos(t), 0.158, 1.640 + 0.074 * math.sin(t), 0.0062)
        for x in (-0.028, 0.0, 0.028):
            g.tube('gunmetal', [(x, 0.150, 1.572), (x, 0.172, 1.590), (x, 0.178, 1.640), (x, 0.172, 1.690), (x, 0.150, 1.708)], 0.0062, 8)
        for _, s in SIDES:
            g.lathe('brass', [(s * 0.120, 0.050), (s * 0.156, 0.050), (s * 0.160, 0.044), (s * 0.160, 0.034), (s * 0.150, 0.032), (s * 0.150, 0.0)], (0.004, 1.645), 'x', 28, 0.002)
            g.rod('glass', (0.004, 1.645), sorted((s * 0.148, s * 0.153)), 0.034, 'x', 28, 0)
            for u in (1.632, 1.658):
                g.rod('gunmetal', (0, 0), (0, 0.001), 0.001, segments=6, bevel=0)
                g.tube('gunmetal', [(s * 0.156, -0.040, u), (s * 0.164, 0.004, u), (s * 0.156, 0.048, u)], 0.0045, 8)
        with g.paint():
            # Painted band over the dome.
            g.plate('paint', [(0.004 + 0.153 * math.cos(t), 1.640 + 0.158 * math.sin(t)) for t in np.linspace(0.62, 2.95, 18)] + [(0.004 + 0.12 * math.cos(t), 1.640 + 0.12 * math.sin(t)) for t in np.linspace(2.95, 0.62, 18)], 0.062, bevel=0.003)
        g.rod('brass', (0, -0.030), (1.780, 1.806), 0.020, 'u', 6)
    a.text('front', 0, 1.215, 0.034, '-40 M', '#1a1b1c')
    a.text('rear', 0, 1.128, 0.018, 'KEEP CLEAR', '#d8d2c0')


def lampman(g):
    """Hard hat and gas mask under a hood, a lamp on the forehead, a crate of tools and cable on the back."""
    SURFACES['canvas'] |= dict(color='#6a6146')
    body(g)
    a = g.art
    with g.of('head'):
        g.wrap('canvas', [(1.440, 0.196, 0.168, -0.010, 118), (1.462, 0.192, 0.170, -0.012, 122), (1.486, 0.158, 0.146, -0.012, 128), (1.512, 0.134, 0.128, -0.012, 132), (1.545, 0.124, 0.126, -0.014, 134), (1.562, 0.130, 0.134, -0.016, 134), (1.610, 0.126, 0.138, -0.016, 132), (1.690, 0.122, 0.132, -0.014, 130), (1.740, 0.100, 0.115, -0.014, 128)], 180, 134, thick=0.020, power=2.2, columns=34, bevel=0.006)
        g.wrap('rubber', [(1.500, 0.060, 0.080, 0.020), (1.540, 0.088, 0.112, 0.016), (1.620, 0.100, 0.122, 0.010), (1.710, 0.104, 0.124, 0.006)], thick=0.02, power=2.3, columns=32, bevel=0.003)
        for _, s in SIDES:
            with g.at(s * 0.045, 0.108, 1.644, yaw=-s * 16):
                g.pipe('gunmetal', (0, 0), (-0.02, 0.030), 0.040, 0.030, segments=30, bevel=0.003)
                g.light('#ffffff', g.rod('steel', (0, 0), (0.010, 0.018), 0.030, segments=30, bevel=0))
                g.pipe('steel', (0, 0), (0.024, 0.034), 0.037, 0.031, segments=30, bevel=0.0015)
            with g.at(s * 0.070, 0.094, 1.560, yaw=-s * 50, pitch=-14):
                g.rod('gunmetal', (0, 0), (0, 0.030), 0.030, segments=28, bevel=0.003)
                g.lathe('yellow', [(0.028, 0.040), (0.068, 0.040), (0.074, 0.034), (0.074, 0.0)], segments=30, bevel=0.002)
                g.pipe('black', (0, 0), (0.072, 0.078), 0.030, 0.010, segments=28, bevel=0.001)
        with g.at(0, 0.116, 1.562, pitch=-22):
            g.lathe('gunmetal', [(-0.02, 0.038), (0.030, 0.036), (0.040, 0.028), (0.040, 0.0)], segments=28, bevel=0.003)
            for u in (-0.012, 0.0, 0.012):
                g.box('hole', (-0.018, 0.018), (0.036, 0.0412), (u - 0.003, u + 0.003), 0)
        with g.paint():
            g.wrap('paint', [(1.694, 0.134, 0.156, 0.002), (1.704, 0.136, 0.158, 0.002), (1.716, 0.130, 0.148, -0.002), (1.755, 0.118, 0.134, -0.004), (1.790, 0.088, 0.100, -0.006), (1.808, 0.046, 0.054, -0.006), (1.812, 0.001, 0.001, -0.006)], thick=0.012, power=2.1, columns=44, bevel=0.003)
            g.wrap('paint', [(1.690, 0.120, 0.186, 0.004, 48), (1.704, 0.122, 0.180, 0.002, 48)], 0, 48, thick=0.05, power=2.1, columns=18, bevel=0.003)
        for x in (-0.034, 0.034):
            g.plate('black', [(0.118, 1.728), (0.100, 1.778), (0.040, 1.812), (-0.050, 1.812), (-0.110, 1.772), (-0.128, 1.728), (-0.10, 1.728), (0.0, 1.78), (0.09, 1.728)], 0.012, x, bevel=0.003)
        g.pipe('brass', (0, 1.752), (0.105, 0.158), 0.033, 0.026, segments=30, bevel=0.003)
        g.light('#ffffff', g.rod('steel', (0, 1.752), (0.110, 0.146), 0.026, segments=30, bevel=0), 1.4)
    with g.of('torso'):
        g.box('grey', (-0.150, 0.150), (-0.300, -0.165), (1.110, 1.400), 0.010, 3)
        for u in (1.180, 1.330):
            g.box('black', (-0.154, 0.154), (-0.306, -0.170), (u - 0.012, u + 0.012), 0.004)
        for _, s in SIDES:
            g.box('steel', (s * 0.090 - 0.014, s * 0.090 + 0.014), (-0.314, -0.300), (1.308, 1.352), 0.003)
        g.box('black', (-0.062, 0.062), (-0.311, -0.296), (1.215, 1.295), 0.005)
        g.lamp((-0.050, 0.050), (-0.316, -0.306), (1.228, 1.240))
        g.lamp((-0.050, 0.050), (-0.316, -0.306), (1.270, 1.282))
        # Coil of cable on one side, aerial on the other.
        with g.at(-0.176, -0.235, 1.250):
            for x in (-0.018, 0.0, 0.018):
                g.lathe('orange', [(x + 0.010 * math.cos(t), 0.078 + 0.010 * math.sin(t)) for t in np.linspace(0, math.tau, 9)[:-1]] + [(x + 0.010, 0.078)], axis='x', segments=32, bevel=0)
            g.rod('gunmetal', (0, 0), (-0.028, 0.030), 0.070, 'x', 28)
        g.rod('black', (0.125, -0.275), (1.395, 1.430), 0.013, 'u', 12)
        g.tube('black', [(0.125, -0.275, 1.42), (0.128, -0.290, 1.58), (0.135, -0.320, 1.74)], 0.0035, 6)
        for _, s in SIDES:
            g.tube('leather', [(s * 0.130, -0.170, 1.385), (s * 0.132, -0.110, 1.480), (s * 0.130, 0.060, 1.482), (s * 0.128, 0.140, 1.400)], 0.015, 8)
    a.text('front', -0.105, 1.222, 0.028, 'EL-3', '#1a1b1c')
    a.text('rear', 0, 1.362, 0.024, 'HIGH VOLTAGE', '#e2dccb')
    a.hazard('rear', (-0.140, 0.140), (1.120, 1.155), 0.022)


OPERATORS = dict(foreman=foreman, diver=diver, lampman=lampman)


def preview(options, log):
    """In front, then behind, and the portrait shown by the menu of the game."""
    scene = bpy.context.scene
    world = scene.world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.22, 0.22, 0.22, 1)
    for place, energy, color in (((-2, 2.4, 2.8), 130, (1, 0.94, 0.86)), ((2.2, 1.4, 1.2), 60, (1, 0.72, 0.5)), ((-1.4, -2.4, 2.4), 130, (0.75, 0.86, 1))):
        light = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA'))
        light.data.energy, light.data.color, light.data.size, light.location = energy, color, 1.4, place
        light.rotation_euler = (Vector((0, 0, 1)) - light.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(light)
    camera = scene.camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    camera.data.sensor_fit, camera.data.angle = 'VERTICAL', math.radians(30)
    scene.cycles.samples, scene.cycles.use_denoising = 10, True
    scene.view_settings.view_transform = 'AgX'
    scene.render.image_settings.file_format = 'JPEG'
    scene.render.resolution_x, scene.render.resolution_y = 640, 760
    for name, place, target in (('front', (-1.7, 3.3, 1.5), (0, 0, 0.93)), ('rear', (1.9, -3.2, 1.7), (0, 0, 0.93)), ('head', (-0.55, 1.35, 1.72), (0, 0, 1.52))):
        camera.location = place
        camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str((options.output / f'{options.name}-{name}.jpg').resolve())
        bpy.ops.render.render(write_still=True)
    scene.render.film_transparent, scene.cycles.samples = True, 48
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.quality = 'WEBP', 'RGBA', 85
    scene.render.resolution_x = scene.render.resolution_y = 256
    camera.data.angle = math.radians(27)
    scene.render.filepath = str((options.output / f'{options.name}-portrait.webp').resolve())
    bpy.ops.render.render(write_still=True)
    log('drawn')
