"""What the halls of SECTOR 09 have in common: how brushes become concrete, steel and lamps, and the usual equipment.

Rule: within reach of a player, nothing stands more than a few centimeters in front of what collides. Depth comes
from hollows behind the collision surfaces, and from machinery above head height.
"""

import math

import numpy as np

COLD, WARM, RED, AMBER = '#a9d2e4', '#ffe9c4', '#ff2a16', '#ff7a26'
# Of each wall: the yaw that turns +Z toward the room.
EAST, WEST, SOUTH, NORTH = -90, 90, 180, 0
MAP_MATERIALS = {
    'concrete': 'concreteWall', 'concreteDark': 'concreteFrame', 'concreteFloor': 'concreteFloor',
    'steel': 'darkMetal', 'paintedSteel': 'paintOchre', 'rust': 'rust', 'hazard': 'hazard', 'tile': 'tiles',
    'glowWhite': 'lampWarm', 'glowCold': 'lampCold', 'glowRed': 'lampRed', 'glowOrange': 'lampAmber',
}


class Hall:
    """Turns the brushes of the map into walls, floors and boxes.

    `alcoves`: (wall, its plane, place along it, width, bottom, top, what is inside or the function that draws it).
    `trenches`: (x0, x1, z0, z1) holes in the drawn floor, to be filled by the room.
    `is_custom(brush)`: true for brushes that have their own model, which it may draw.
    """

    def __init__(self, k, room, ceiling, alcoves=(), trenches=(), is_custom=lambda brush: False):
        self.k, self.room, self.ceiling = k, room, ceiling
        self.alcoves, self.trenches, self.is_custom = alcoves, trenches, is_custom
        self.lights, self.walls = [], []
        self.low = np.min([v['min'] for v in room['volumes']], 0)
        self.high = np.max([v['max'] for v in room['volumes']], 0)

    def convert(self):
        k, brushes, sides = self.k, self.room['brushes'], {}
        for surface in self.room['inside']:
            if surface['decal'] >= 0:
                text(k, surface)
            else:
                sides.setdefault(surface['brush'], []).append(surface)
        for index, surfaces in sides.items():
            brush = brushes[index]
            material = MAP_MATERIALS.get(brush['material'], 'grating')
            if self.is_custom(brush):
                continue
            if brush['type'] == 'cylinder':
                if brush['radius'] > 0.1 and material == 'darkMetal':
                    material = 'oxidizedSteel'
                radius = brush['radius']
                k.tube(material, [brush['from'], brush['to']], radius, 16 if radius > 0.15 else 8, caps=True)
            elif brush['material'] == 'grate' and brush['type'] == 'box':
                deck(k, brush)
            elif brush['material'] in ('concrete', 'concreteFloor') or self.is_rock(brush):
                if brush['type'] in ('stairs', 'ramp'):
                    # Its back is a wall like any other.
                    backs = [s for s in surfaces if s['normal'][1] == 0 and len(s['points']) == 4 and tall(s) > 2]
                    slope(k, brush, [s for s in surfaces if s not in backs])
                    for surface in backs:
                        self.shell(surface, material)
                    continue
                for surface in surfaces:
                    self.shell(surface, material)
            elif brush['type'] == 'box':
                # Door frames go through the wall: the other half belongs to the next room.
                low, high = np.maximum(brush['min'], self.low), np.minimum(brush['max'], self.high)
                solid_box(k, low, high, surfaces, material)
            else:
                for surface in surfaces:
                    k.polygon(material, surface['points'], surface['normal'])
        for alcove in self.alcoves:
            kind = alcove[-1]
            (kind if callable(kind) else shutter if kind == 'shutter' else hollow)(k, self.lights, *alcove)

    def is_rock(self, brush):
        """Walls carved in the ground, and the ceiling."""
        if brush['type'] != 'box' or brush.get('decorative') or brush['material'] != 'concreteDark':
            return False
        return brush['max'][1] == -1 or brush['min'][1] == self.ceiling

    def shell(self, surface, material):
        k, points, normal = self.k, np.array(surface['points']), surface['normal']
        low, high = points.min(0), points.max(0)
        size = high - low
        if abs(normal[1]) > 0.9:
            if normal[1] > 0:
                slabs(k, points, low, high, normal, self.trenches)
            elif low[1] == self.ceiling:
                tiles(k, 'concreteFrame', low, high, normal, 4.5)
            else:
                k.polygon('concreteFrame', points, normal)
            return
        # Edges of the floor: steel.
        if material == 'concreteFloor' and high[1] == 0:
            k.polygon('darkMetal', points, normal)
            return
        if low[1] < 0 < high[1]:
            # The outer walls go down behind the floor.
            points[:, 1] = np.maximum(points[:, 1], 0)
            low[1], size[1] = 0, high[1]
        flat = [axis for axis in (0, 2) if size[axis] < 1e-3]
        if not flat or len(points) != 4 or size[1] < 1 or max(size[0], size[2]) < 1.2:
            k.polygon('concreteWall' if material == 'concreteFloor' else material, points, normal)
            return
        axis = flat[0]
        yaw = (WEST if normal[0] > 0 else EAST) if axis == 0 else (NORTH if normal[2] > 0 else SOUTH)
        along = 2 if axis == 0 else 0
        self.walls.append((yaw, axis, low, high))
        self.wall(material, yaw, axis, low[axis], (low[along], high[along]), (low[1], high[1]))

    def wall(self, material, yaw, axis, plane, along, y):
        """Cast panels with open joints. Their faces are exactly where the wall stops people."""
        k = self.k
        holes = [
            (center - width / 2, center + width / 2, bottom, top)
            for turn, place, center, width, bottom, top, _ in self.alcoves
            if turn == yaw and place == plane and bottom < y[1] and top > y[0]
        ]
        heights = [h for h in (-2.9, 2.9, 5.8, 8.8, 11.8, 14.8) if y[0] + 0.6 < h < y[1] - 0.6]
        levels = sorted({*y, *heights, *(h for a, b, *hs in holes if a < along[1] and b > along[0] for h in hs if y[0] < h < y[1])})
        count = max(1, round((along[1] - along[0]) / 3.6))
        cuts = {along[0] + (along[1] - along[0]) * i / count for i in range(count + 1)}
        for a, b, *_ in holes:
            if a < along[1] and b > along[0]:
                cuts = {c for c in cuts if not a - 0.5 < c < b + 0.5 or c in along}
                cuts |= {c for c in (a, b) if along[0] < c < along[1]}
        cuts = sorted(cuts)
        for y0, y1 in zip(levels, levels[1:]):
            for a, b in zip(cuts, cuts[1:]):
                if any(h[0] - 1e-6 <= a and b <= h[1] + 1e-6 and h[2] - 1e-6 <= y0 and y1 <= h[3] + 1e-6 for h in holes):
                    continue
                place = (plane, y0, (a + b) / 2) if axis == 0 else ((a + b) / 2, y0, plane)
                chosen = material
                if material == 'concreteWall' and (b - a) * (y1 - y0) > 4:
                    chance = k.random.random()
                    if chance < 0.07 and y1 < 12:
                        chosen = 'concreteRebar'
                    elif chance < 0.13:
                        chosen = 'concreteCracked'
                    elif chance < 0.3:
                        chosen = 'concreteFrame'
                with k.at(*place, yaw=yaw):
                    panel(k, chosen, b - a, y1 - y0)

    def stains(self, tops, count, pick=None):
        """Water running down the walls, wherever they are not interrupted."""
        pick = pick or self.k.random
        for yaw in (NORTH, SOUTH, WEST, EAST):
            pieces = [w for w in self.walls if w[0] == yaw]
            for plane in sorted({w[2][w[1]] for w in pieces}):
                here = [w for w in pieces if w[2][w[1]] == plane]
                along = 2 if here[0][1] == 0 else 0
                start, end = min(w[2][along] for w in here), max(w[3][along] for w in here)
                if end - start < 6:
                    continue
                for top in tops:
                    for _ in range(count):
                        at, width, height = pick.uniform(start, end), pick.uniform(0.9, 2.8), pick.uniform(1, 2.7)
                        if not self.is_plain(here, along, at, width, top - height, top):
                            continue
                        with self.k.at(*((plane, top, at) if along == 2 else (at, top, plane)), yaw=yaw):
                            stain(self.k, width, height)

    def is_plain(self, pieces, along, at, width, low, high):
        for hole in self.alcoves:
            if hole[1] == pieces[0][2][pieces[0][1]] and abs(hole[2] - at) < (hole[3] + width) / 2 and low < hole[5]:
                return False
        samples = [(at + width * s, low + (high - low) * t) for s in (-0.5, 0, 0.5) for t in (0, 0.5, 1)]
        return all(any(a[along] <= s <= b[along] and a[1] <= y <= b[1] for *_, a, b in pieces) for s, y in samples)


def solid_box(k, low, high, surfaces, material):
    if material.startswith('lamp') or (material == 'darkMetal' and is_lamp_housing(low, high)):
        return
    shown = {('+' if v > 0 else '-') + axis for s in surfaces for axis, v in zip('xyz', s['normal']) if abs(v) > 0.9}
    skip = ''.join(side for side in ('+x', '-x', '+y', '-y', '+z', '-z') if side not in shown)
    size = min(b - a for a, b in zip(low, high))
    bevel = 0.06 if material == 'concreteFrame' and size > 0.8 else 0.0 if size < 0.03 else 0.012
    k.box(material, *zip(low, high), bevel, skip)


def is_lamp_housing(low, high):
    """Boxes made by MapBuilder.tube and MapBuilder.lamp: 0.22 m and 0.4 m high."""
    size = [round(b - a, 3) for a, b in zip(low, high)]
    return (size[1] == 0.22 and 0.6 in (size[0], size[2])) or (size[1] == 0.4 and 0.1 in (size[0], size[2]))


def tall(surface):
    heights = [p[1] for p in surface['points']]
    return max(heights) - min(heights)


def slope(k, brush, surfaces):
    """Ramps as they are; steps with a steel nosing."""
    for surface in surfaces:
        points, normal = np.array(surface['points']), np.array(surface['normal'])
        low, high = points.min(0), points.max(0)
        if normal[1] > 0.99:
            k.polygon('concreteFloor', points, normal)
            across = 0 if high[0] - low[0] > high[2] - low[2] else 2
            if high[across] - low[across] < 1 or high[2 - across] - low[2 - across] > 1:
                continue
            up = {'+x': 1, '+z': 1, '-x': -1, '-z': -1}[brush['up']]
            edge = low[2 - across] if up > 0 else high[2 - across]
            y, reach = high[1], (edge - 0.004 * up, edge + 0.07 * up)
            sides = (low[across] + 0.02, high[across] - 0.02)
            x, z = (sides, reach) if across == 0 else (reach, sides)
            k.box('oxidizedSteel', x, (y - 0.04, y + 0.004), z, 0.003, '-y')
        elif normal[1] > 0.1:
            k.polygon('concreteFloor', points, normal)
        else:
            k.polygon('concreteFrame', points, normal)


def panel(k, material, width, height, gap=0.012, depth=0.07, foot=0.0, head=0.0):
    """`foot` and `head`: how far the back goes down and up, where the floor or the ceiling stops at the wall: the joint
    would show what is beyond."""
    half = width / 2
    k.polygon('concreteFrame', [(-half, -foot, -depth), (half, -foot, -depth), (half, height + head, -depth), (-half, height + head, -depth)], (0, 0, 1), 0.1)
    k.box(material, (-half + gap, half - gap), (gap, height - gap), (-depth, 0), 0.028, '-z')
    if width > 2 and height > 2:
        # Lifting anchors, as left by the crane that placed it.
        with k.detail():
            for x in (-half + 0.35, half - 0.35):
                for h in (0.4, height - 0.4):
                    with k.at(x, h, 0, pitch=90):
                        k.lathe('darkMetal', [(0.045, 0), (0.045, 0.006), (0.03, 0.008), (0, 0.002)], 8, density=0.6)


def tiles(k, material, low, high, normal, size, gap=0.0):
    counts = [max(1, round((high[i] - low[i]) / size)) for i in (0, 2)]
    edges = [np.linspace(low[i], high[i], n + 1) for i, n in zip((0, 2), counts)]
    for x0, x1 in zip(edges[0], edges[0][1:]):
        for z0, z1 in zip(edges[1], edges[1][1:]):
            y = low[1]
            corners = [(x0 + gap, y, z0 + gap), (x1 - gap, y, z0 + gap), (x1 - gap, y, z1 - gap), (x0 + gap, y, z1 - gap)]
            k.polygon(material, corners, normal)


def slabs(k, points, low, high, normal, holes=()):
    """Floor poured in large slabs, with a black joint."""
    if len(points) != 4 or min(high[0] - low[0], high[2] - low[2]) < 1.5:
        k.polygon('concreteFloor', points, normal)
        return
    holes = [h for h in holes if h[0] < high[0] and h[1] > low[0] and h[2] < high[2] and h[3] > low[2]]
    if holes:
        around(k, low, high, normal, holes)
        return
    k.polygon('rubber', [p - [0, 0.012, 0] for p in points], normal, 0.1)
    tiles(k, 'concreteFloor', low, high, normal, 4, 0.009)


def around(k, low, high, normal, holes):
    """The same floor, cut along the edges of its trenches."""
    x0, x1, z0, z1 = holes[0]
    x0, x1, z0, z1 = max(x0, low[0]), min(x1, high[0]), max(z0, low[2]), min(z1, high[2])
    y = low[1]
    for a, b, c, d in ((low[0], high[0], low[2], z0), (low[0], high[0], z1, high[2]), (low[0], x0, z0, z1), (x1, high[0], z0, z1)):
        if b - a < 1e-3 or d - c < 1e-3:
            continue
        points = np.array([(a, y, c), (b, y, c), (b, y, d), (a, y, d)])
        slabs(k, points, points.min(0), points.max(0), normal, holes[1:])


def text(k, surface):
    """Painted by the game, which knows the letters: the number of the text is stored with its coordinates."""
    normal = np.array(surface['normal'])
    points = [np.array(p) + normal * 0.004 for p in surface['points']]
    size = [np.linalg.norm(points[1] - points[0]), np.linalg.norm(points[3] - points[0])]
    chart = k.chart(*size, 0.6)
    corners = [(0, 0), (1, 0), (1, 1), (0, 1)]
    uvs = [(surface['decal'] * 2 + u, v) for u, v in corners]
    k.face('text', points, uvs, chart, [(u * size[0], v * size[1]) for u, v in corners], 'text')


def deck(k, brush):
    """Walkway: grating in frames, on joists."""
    (x0, y0, z0), (x1, y1, z1) = brush['min'], brush['max']
    along_x = x1 - x0 > z1 - z0
    a0, a1, b0, b1 = (x0, x1, z0, z1) if along_x else (z0, z1, x0, x1)
    count = max(1, round((a1 - a0) / 2))
    place = lambda material, a, y, b, bevel=0.008, skip='': (
        k.box(material, a, y, b, bevel, skip) if along_x else k.box(material, b, y, a, bevel, skip)
    )
    for i in range(count):
        a, c = a0 + (a1 - a0) * i / count, a0 + (a1 - a0) * (i + 1) / count
        place('grating', (a + 0.05, c - 0.05), (y1 - 0.05, y1 - 0.006), (b0 + 0.05, b1 - 0.05), 0)
        with k.detail():
            for at in (a + 0.12, c - 0.12):
                for side in (b0 + 0.12, b1 - 0.12):
                    with k.at(*((at, y1 - 0.004, side) if along_x else (side, y1 - 0.004, at))):
                        k.bolt(0.022)
    for i in range(count + 1):
        a = min(max(a0 + (a1 - a0) * i / count, a0 + 0.05), a1 - 0.05)
        place('darkMetal', (a - 0.05, a + 0.05), (y1 - 0.09, y1), (b0, b1))
        place('oxidizedSteel', (a - 0.02, a + 0.02), (y0 - 0.04, y1 - 0.09), (b0, b1), 0)
        place('oxidizedSteel', (a - 0.08, a + 0.08), (y0 - 0.07, y0 - 0.04), (b0, b1), 0.004)
    for b in (b0 + 0.04, b1 - 0.04):
        place('darkMetal', (a0, a1), (y0 - 0.02, y1 - 0.001), (b - 0.04, b + 0.04))
    # Two lines of conduits hang below.
    for b in (b0 + (b1 - b0) * 0.35, b0 + (b1 - b0) * 0.42):
        ends = [(a0, y0 - 0.12, b), (a1, y0 - 0.12, b)] if along_x else [(b, y0 - 0.12, a0), (b, y0 - 0.12, a1)]
        k.tube('rubber', ends, 0.03, 6, density=0.5)


def hollow(k, lights, yaw, plane, along, width, y0, y1, kind):
    """Recess in a wall, behind bars. The bars are where the wall stops people and shots."""
    depth, half, height = 1.05, width / 2, y1 - y0
    x, z = (plane, along) if yaw in (EAST, WEST) else (along, plane)
    with k.at(x, y0, z, yaw=yaw):
        k.polygon('concreteFrame', [(-half, 0, -depth), (half, 0, -depth), (half, height, -depth), (-half, height, -depth)], (0, 0, 1))
        for s in (-1, 1):
            k.polygon('concreteFrame', [(s * half, 0, -depth), (s * half, 0, 0), (s * half, height, 0), (s * half, height, -depth)], (-s, 0, 0))
        for h, n in ((0, 1), (height, -1)):
            k.polygon('concreteFrame', [(-half, h, -depth), (half, h, -depth), (half, h, 0), (-half, h, 0)], (0, n, 0))
        # Frame and bars.
        for s in (-1, 1):
            k.box('darkMetal', (s * half, s * (half - 0.1)), (0, height), (-0.2, 0.012), 0.012)
        for h in (0, height - 0.1):
            k.box('hazard' if h == 0 else 'darkMetal', (-half, half), (h, h + 0.1), (-0.2, 0.012), 0.012)
        count = round(width / 0.3)
        for i in range(1, count):
            at = -half + width * i / count
            k.tube('oxidizedSteel', [(at, 0.1, -0.05), (at, height - 0.1, -0.05)], 0.018, 5, density=0.7)
        k.box('oxidizedSteel', (-half + 0.1, half - 0.1), (height * 0.5 - 0.025, height * 0.5 + 0.025), (-0.075, -0.03), 0.004)
        {'transformer': transformer, 'pipes': pipework, 'furnace': furnace, 'coils': coils}[kind](k, half, height, depth)
        lamp, color, power = {
            'transformer': ('lampRed', RED, 4.5), 'pipes': ('lampCold', COLD, 3.2), 'furnace': ('lampAmber', AMBER, 5),
            'coils': ('lampCold', COLD, 4.5),
        }[kind]
        if kind != 'furnace':
            k.box('darkMetal', (-half * 0.6, half * 0.6), (height - 0.09, height), (-0.62, -0.42), 0.01, '+y')
            k.box(lamp, (-half * 0.55, half * 0.55), (height - 0.12, height - 0.09), (-0.56, -0.48), 0, '+y')
        ends = [k.matrix[:3, :3] @ [s * half * 0.55, height * (0.45 if kind == 'furnace' else 0.86), -0.5 if kind != 'furnace' else -0.62] + k.matrix[:3, 3] for s in (-1, 1)]
        lights.append(('glow', ends[0], ends[1], color, power))


def shutter(k, lights, yaw, plane, along, width, y0, y1, _):
    """Rolling freight door, just behind the wall, with its drum above."""
    half, height, back = width / 2, y1 - y0, -0.16
    x, z = (plane, along) if yaw in (EAST, WEST) else (along, plane)
    with k.at(x, y0, z, yaw=yaw):
        k.polygon('concreteFloor', [(-half, 0, -0.3), (half, 0, -0.3), (half, 0, 0), (-half, 0, 0)], (0, 1, 0))
        for i in range(round(height / 0.13)):
            y = i * 0.13
            k.box('hazard' if 2 <= i < 5 else 'paintGrey', (-half + 0.1, half - 0.1), (y, y + 0.124), (back - 0.05, back), 0.025, '-z-x+x')
        k.box('darkMetal', (-half + 0.1, half - 0.1), (0, 0.1), (back - 0.03, back + 0.04), 0.012, '-y')
        k.polygon('rubber', [(-half, 0, back - 0.03), (half, 0, back - 0.03), (half, height, back - 0.03), (-half, height, back - 0.03)], (0, 0, 1), 0.1)
        for s in (-1, 1):
            k.box('oxidizedSteel', (s * half, s * (half - 0.14)), (0, height), (-0.3, 0.012), 0.01, '-y')
            k.box('hazard', (s * half, s * (half - 0.138)), (0.3, 1.5), (0.012, 0.015), 0, '-z')
            with k.detail():
                for y in np.arange(0.2, height, 0.45):
                    with k.at(s * (half - 0.07), y, 0.013, pitch=90):
                        k.bolt(0.02)
        k.box('darkMetal', (-half - 0.15, half + 0.15), (height, height + 0.62), (0, 0.4), 0.04, '-z')
        for i in range(1, round(width / 0.9)):
            at = -half + width * i / round(width / 0.9)
            k.box('oxidizedSteel', (at - 0.03, at + 0.03), (height - 0.004, height + 0.624), (0, 0.41), 0.008, '-z')
        k.box('paintOchre', (half + 0.15, half + 0.62), (height + 0.08, height + 0.54), (0, 0.34), 0.03, '-z')
        k.tube('rubber', [(half + 0.38, height + 0.1, 0.05), (half + 0.38, 1.6, 0.05)], 0.02, 6)
        k.box('paintGrey', (half + 0.28, half + 0.48), (1.25, 1.62), (0, 0.05), 0.012, '-z')
        for y, lamp in ((1.52, 'lampRed'), (1.36, 'lampAmber')):
            k.box(lamp, (half + 0.35, half + 0.41), (y - 0.02, y + 0.02), (0.05, 0.06), 0, '-z')


def transformer(k, half, height, depth):
    k.box('paintGrey', (-half * 0.62, half * 0.62), (0.12, height * 0.62), (-0.88, -0.36), 0.03)
    for i in range(15):
        x = -half * 0.56 + i * half * 0.08
        k.box('paintGrey', (x - 0.012, x + 0.012), (0.24, height * 0.55), (-0.38, -0.22), 0)
    for x in (-half * 0.35, 0, half * 0.35):
        with k.at(x, height * 0.62, -0.62):
            k.lathe('rust', [p for j in range(5) for p in ((0.05, j * 0.09), (0.11, j * 0.09 + 0.03))] + [(0.05, 0.45), (0, 0.5)], 9)
        k.tube('rubber', [(x, height * 0.62 + 0.46, -0.62), (x, height - 0.3, -0.62), (x + 0.3, height - 0.2, -0.95)], 0.025, 6)
    k.box('hazard', (-0.3, 0.3), (0.5, 0.72), (-0.215, -0.205), 0, '-z')


def pipework(k, half, height, depth):
    sizes = (0.13, 0.07, 0.2, 0.09, 0.07, 0.16, 0.1)
    x = -half + 0.32
    for i, r in enumerate(sizes * 2):
        if x > half - 0.3:
            break
        material = ('rust', 'brushedSteel', 'oxidizedSteel', 'paintRed', 'copper')[i % 5]
        z = -0.72 + (i % 3) * 0.12
        with k.at(x, 0, z):
            k.tube(material, [(0, 0, 0), (0, height, 0)], r, 12)
            with k.at(y=height * (0.3 + 0.2 * (i % 3))):
                k.flange('darkMetal', r, 0.05, 8)
            if i % 4 == 2:
                with k.at(0, height * 0.62, r, pitch=90):
                    k.cylinder('darkMetal', 0.05, (0, 0.14), 10)
                    k.torus('paintRed', 0.15, 0.02, 0.14, 20, 6)
        x += r * 2 + 0.2
    k.tube('oxidizedSteel', [(-half, height * 0.2, -0.86), (half, height * 0.2, -0.86)], 0.1, 12)


def furnace(k, half, height, depth):
    k.box('rust', (-half + 0.1, half - 0.1), (0.02, height - 0.02), (-1, -0.72), 0.03)
    for i in range(3):
        x = (i - 1) * half * 0.6
        k.box('lampAmber', (x - half * 0.22, x + half * 0.22), (height * 0.25, height * 0.72), (-0.73, -0.71), 0, '-z')
        for j in range(5):
            y = height * (0.27 + j * 0.105)
            with k.at(x, y, -0.68, pitch=-30):
                k.box('darkMetal', (-half * 0.25, half * 0.25), (-0.012, 0.012), (-0.06, 0.06), 0)
        k.box('darkMetal', (x - half * 0.27, x - half * 0.23), (height * 0.2, height * 0.78), (-0.74, -0.62), 0.01)
        k.box('darkMetal', (x + half * 0.23, x + half * 0.27), (height * 0.2, height * 0.78), (-0.74, -0.62), 0.01)


def coils(k, half, height, depth):
    """Evaporator: a copper pipe folded between fins."""
    k.box('lampCold', (-half + 0.15, half - 0.15), (0.1, 0.16), (-0.98, -0.92), 0, '-y')
    for i in range(round(half * 2 / 0.09) - 3):
        x = -half + 0.18 + i * 0.09
        k.box('brushedSteel', (x - 0.004, x + 0.004), (0.22, height - 0.25), (-0.85, -0.45), 0, '-x' if x > 0 else '+x', density=0.5)
    rows = round((height - 0.5) / 0.22)
    for i in range(rows):
        y = 0.32 + i * 0.22
        k.tube('copper', [(-half + 0.1, y, -0.4), (half - 0.1, y, -0.4)], 0.035, 8)
        if i + 1 < rows:
            side = (half - 0.1) * (1 if i % 2 else -1)
            k.tube('copper', [(side, y, -0.4), (side, y + 0.22, -0.4)], 0.035, 8)


def trough(k, x, y, z, length, yaw, lamp='lampCold'):
    """Industrial fluorescent fixture, two tubes under a folded reflector."""
    half = length / 2
    with k.at(x, y, z, yaw=yaw):
        k.box('darkMetal', (-0.16, 0.16), (0.05, 0.2), (-half, half), 0.015)
        for side in (-1, 1):
            k.beam('paintGrey', (side * 0.25, -0.02, -half), (side * 0.25, -0.02, half), 0.26, 0.02, 0, (side * 0.6, 1, 0))
            k.tube(lamp, [(side * 0.11, -0.03, -half + 0.06), (side * 0.11, -0.03, half - 0.06)], 0.028, 8, caps=True)
        for end in (-half, half):
            k.box('darkMetal', (-0.36, 0.36), (-0.1, 0.1), (end - 0.03, end + 0.03), 0.01)
            k.tube('darkMetal', [(0, 0.2, end * 0.8), (0, 0.8, end * 0.8)], 0.015, 5)


def bulkhead(k, lights, x, y, z, yaw, lamp, color, power):
    with k.at(x, y, z, yaw=yaw):
        k.box('darkMetal', (-0.32, 0.32), (-0.2, 0.2), (0, 0.09), 0.02, '-z')
        k.box(lamp, (-0.24, 0.24), (-0.12, 0.12), (0.09, 0.17), 0.03, '-z')
        for h in (-0.07, 0.07):
            k.tube('oxidizedSteel', [(-0.29, h, 0.08), (-0.27, h, 0.2), (0.27, h, 0.2), (0.29, h, 0.08)], 0.012, 4, 0)
        for a in (-0.15, 0, 0.15):
            k.tube('oxidizedSteel', [(a, -0.17, 0.08), (a, -0.15, 0.2), (a, 0.15, 0.2), (a, 0.17, 0.08)], 0.012, 4, 0)
        k.tube('darkMetal', [(0, 0.2, 0.05), (0, 0.75, 0.05)], 0.025, 6)
        lights.append(('point', k.matrix[:3, :3] @ [0, 0, 0.42] + k.matrix[:3, 3], None, color, power))


def low_fixture(k, x, y, z, length, yaw, lamp):
    half = length / 2
    with k.at(x, y, z, yaw=yaw):
        k.box('darkMetal', (-0.26, 0.26), (0.02, 0.22), (-half - 0.12, half + 0.12), 0.03)
        k.box(lamp, (-0.13, 0.13), (-0.05, 0.02), (-half, half), 0.015, '+y')
        for i in range(round(length / 0.4) + 1):
            at = -half + i * length / round(length / 0.4)
            k.box('oxidizedSteel', (-0.2, 0.2), (-0.08, -0.05), (at - 0.012, at + 0.012), 0)


def stain(k, width, height):
    """Hangs from the local origin, facing +Z."""
    half = k.random.randrange(2) / 2
    flip = k.random.random() < 0.5
    points = [(-width / 2, -height, 0.005), (width / 2, -height, 0.005), (width / 2, 0, 0.005), (-width / 2, 0, 0.005)]
    uvs = [(0, half + 0.01), (1, half + 0.01), (1, half + 0.49), (0, half + 0.49)]
    if flip:
        uvs = [(1 - u, v) for u, v in uvs]
    chart = k.chart(width, height, 0.5)
    k.face('stains', points, uvs, chart, [(p[0] + width / 2, p[1] + height) for p in points], 'stains')


def turbine(k, lamp):
    """Fan housing, 2.6 m in radius, on a wall behind the local origin."""
    with k.at(pitch=90):
        k.lathe('darkMetal', [(2, -0.1), (2.35, -0.1), (2.42, 0), (2.42, 0.42), (2.3, 0.55), (2.05, 0.55), (1.98, 0.45), (1.98, -0.1)], 40)
        k.lathe(lamp, [(1.98, 0.02), (1.2, 0.02)][::1], 40)
        k.lathe('darkMetal', [(1.2, 0.02), (0, 0.02)], 40)
        k.bolts(2.18, 0.55, 24, 0.05)
        k.cylinder('oxidizedSteel', 0.34, (0.02, 0.62), 20, 0.05)
        for r in (0.75, 1.15, 1.55):
            k.torus('darkMetal', r, 0.018, 0.6, 32, 6)
    for i in range(4):
        with k.at(roll=i * 45):
            k.box('darkMetal', (-2.1, 2.1), (-0.035, 0.035), (0.56, 0.62), 0.008)
    for i in range(12):
        with k.at(roll=i * 30 + 15):
            k.box('oxidizedSteel', (2.38, 2.6), (-0.12, 0.12), (0, 0.36), 0.02, '-z')


def cabinet(k, yaw, plane, along):
    """What MapBuilder.cabinet lacks: vents, handles, labels."""
    x, z = (plane, along) if yaw in (EAST, WEST) else (along, plane)
    with k.at(x, 0, z, yaw=yaw):
        for s in (-1, 1):
            for i in range(6):
                with k.at(s * 0.33, 1.6 + i * 0.05, 0.252, pitch=-35):
                    k.box('darkMetal', (-0.2, 0.2), (-0.006, 0.006), (-0.012, 0.016), 0)
            k.box('brushedSteel', (s * 0.1 - 0.015, s * 0.1 + 0.015), (1.05, 1.3), (0.25, 0.285), 0.006, '-z')
        k.box('lampAmber', (-0.5, -0.43), (1.78, 1.82), (0.25, 0.262), 0, '-z')
        with k.detail():
            for a in (-0.66, 0.66):
                for y in (0.36, 1.2, 2.04):
                    with k.at(a, y, 0.22, pitch=90):
                        k.bolt(0.014)


def post(k, x, z, top, toward=-1):
    """H-shaped column in the 0.35 m square that collides. `toward`: side of its hazard paint."""
    (x0, x1), (z0, z1) = x, z
    middle = (z0 + z1) / 2
    for a, b in ((x0, x0 + 0.035), (x1 - 0.035, x1)):
        k.box('oxidizedSteel', (a, b), (0, top), z, 0.006, '+y-y')
    k.box('oxidizedSteel', (x0 + 0.03, x1 - 0.03), (0, top), (middle - 0.02, middle + 0.02), 0, '+y-y')
    face = x0 if toward < 0 else x1
    k.box('hazard', (face - 0.004, face + 0.004), (0.8, 1.4), (z0 + 0.004, z1 - 0.004), 0)
    k.box('darkMetal', (x0 - 0.04, x1 + 0.04), (0, 0.03), (z0 - 0.04, z1 + 0.04), 0.008, '-y')
    for y in (1.9, 3.7, top - 0.06):
        for a, b in ((z0 + 0.005, middle - 0.02), (middle + 0.02, z1 - 0.005)):
            k.box('oxidizedSteel', (x0 + 0.03, x1 - 0.03), (y, y + 0.02), (a, b), 0)
    with k.detail():
        for a in (x0 - 0.015, x1 + 0.015):
            for b in (z0 + 0.06, z1 - 0.06):
                with k.at(a, 0.03, b):
                    k.bolt(0.02)


def stringer(k, x, start, end):
    """Steel along the side of a slope. `start` and `end`: (y, z) of its bottom and of its top."""
    k.beam('oxidizedSteel', (x, start[0] + 0.02, start[1]), (x, end[0] - 0.18, end[1]), 0.03, 0.3, 0.006)


def unit(k, x, y, z, material, fronts, base=0.14):
    """Machine housing that fills a block of the map: plinth, chamfered body, lid. `fronts`: yaws of its doors."""
    (x0, x1), (y0, y1), (z0, z1) = x, y, z
    k.box('darkMetal', (x0 + 0.03, x1 - 0.03), (y0, y0 + base), (z0 + 0.03, z1 - 0.03), 0.01, '-y')
    k.box(material, x, (y0 + base, y1 - 0.1), z, 0.05)
    k.box('darkMetal', (x0 + 0.02, x1 - 0.02), (y1 - 0.12, y1), (z0 + 0.02, z1 - 0.02), 0.03, '-y')
    height = y1 - y0 - base - 0.1
    for yaw in fronts:
        on_x = yaw in (EAST, WEST)
        plane = {WEST: x1, EAST: x0, NORTH: z1, SOUTH: z0}[yaw]
        middle, width = ((z0 + z1) / 2, z1 - z0) if on_x else ((x0 + x1) / 2, x1 - x0)
        count = max(1, round(width / 1.15))
        with k.at(*((plane, y0 + base, middle) if on_x else (middle, y0 + base, plane)), yaw=yaw):
            for i in range(count):
                with k.at(-width / 2 + width * (i + 0.5) / count):
                    door(k, width / count * 0.43, height, i)


def door(k, half, height, index):
    k.box('darkMetal', (-half, half), (0.08, height - 0.08), (-0.01, 0.006), 0, '-z')
    k.box('paintGrey', (-half + 0.02, half - 0.02), (0.1, height - 0.1), (0, 0.022), 0.008, '-z')
    if index % 3 != 1:
        for i in range(max(3, int(height * 4))):
            y = height * 0.5 + i * 0.07
            if y > height - 0.2:
                break
            with k.at(0, y, 0.022, pitch=-35):
                k.box('darkMetal', (-half * 0.75, half * 0.75), (-0.006, 0.006), (-0.02, 0.016), 0)
    else:
        for x in (-half * 0.45, half * 0.45):
            with k.at(x, height * 0.72, 0.022, pitch=90):
                k.lathe('brushedSteel', [(0.11, 0), (0.11, 0.02), (0.09, 0.025), (0.08, 0.012), (0, 0.012)], 16)
        k.box('lampAmber', (-0.05, 0.05), (height * 0.5, height * 0.5 + 0.03), (0.022, 0.03), 0, '-z')
        k.box('lampRed', (0.08, 0.14), (height * 0.5, height * 0.5 + 0.03), (0.022, 0.03), 0, '-z')
    k.box('brushedSteel', (half * 0.78, half * 0.78 + 0.025), (height * 0.35, height * 0.35 + 0.18), (0.022, 0.045), 0.004, '-z')
    k.box('hazard', (-half + 0.04, half - 0.04), (0.14, 0.22), (0.022, 0.025), 0, '-z')
    with k.detail():
        for x in (-half + 0.05, half - 0.05):
            for y in (0.16, height - 0.16):
                with k.at(x, y, 0.022, pitch=90):
                    k.bolt(0.016)


def fan_frame(k, lights, x, y, z, yaw, radius, target, power):
    """Around a fan drawn by the game, in a wall."""
    with k.at(x, y, z, yaw=yaw):
        with k.at(pitch=90):
            r = radius
            k.lathe('concreteFrame', [(r, 0.03), (0, 0.03)], 32)
            k.lathe('darkMetal', [(r + 0.5, 0), (r + 0.5, 0.36), (r + 0.4, 0.5), (r + 0.1, 0.5), (r, 0.4), (r, 0.02)], 40)
            k.bolts(r + 0.25, 0.5, 20, 0.045)
            for s in (0.35, 0.65, 0.92):
                k.torus('darkMetal', r * s, 0.014, 0.5, 32, 5)
        for i in range(4):
            with k.at(roll=i * 45):
                k.box('darkMetal', (-r - 0.1, r + 0.1), (-0.02, 0.02), (0.47, 0.51), 0)
        for i in range(8):
            with k.at(roll=i * 45 + 22.5):
                k.box('oxidizedSteel', (r + 0.46, r + 0.62), (-0.14, 0.14), (0, 0.3), 0.02, '-z')
        lights.append(('spot', k.matrix[:3, :3] @ [0, 0, 0.7] + k.matrix[:3, 3], target, COLD, power))


def grille(k, x, z, step=0.17):
    """Flat bars over a trench, level with the floor. They cross its short side."""
    (x0, x1), (z0, z1) = x, z
    along_x = x1 - x0 > z1 - z0
    a, b = x if along_x else z
    for at in np.arange(a + 0.08, b, step):
        bar = (at - 0.022, at + 0.022)
        if along_x:
            k.box('oxidizedSteel', bar, (-0.025, 0), z, 0, '-y-z+z', density=0.7)
        else:
            k.box('oxidizedSteel', x, (-0.025, 0), bar, 0, '-y-x+x', density=0.7)


def channel(k, lights, x, z, depth=0.4):
    """Service trench along Z with a cold light on each side of its water."""
    (x0, x1), (z0, z1) = x, z
    k.polygon('brushedSteel', [(x0, -depth, z0), (x1, -depth, z0), (x1, -depth, z1), (x0, -depth, z1)], (0, 1, 0))
    for at, normal in ((x0, 1), (x1, -1)):
        k.polygon('concreteFrame', [(at, 0, z0), (at, 0, z1), (at, -depth, z1), (at, -depth, z0)], (normal, 0, 0))
        k.box('darkMetal', sorted((at, at - 0.06 * normal)), (0, 0.006), (z0 - 0.06, z1 + 0.06), 0, '-y')
        k.box('lampCold', sorted((at, at + 0.02 * normal)), (-0.2, -0.16), (z0 + 0.1, z1 - 0.1), 0)
    for at, normal in ((z0, 1), (z1, -1)):
        k.polygon('concreteFrame', [(x0, 0, at), (x1, 0, at), (x1, -depth, at), (x0, -depth, at)], (0, 0, normal))
        k.box('darkMetal', x, (0, 0.006), sorted((at, at - 0.06 * normal)), 0, '-y')
    grille(k, x, z)
    for at in np.arange(z0 + 0.8, z1, 1.6):
        lights.append(('point', ((x0 + x1) / 2, 0.45, at), None, COLD, 0.3))
