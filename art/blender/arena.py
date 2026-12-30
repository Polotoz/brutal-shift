"""Turns a whole map into a modelled room, with as little handwork as possible.

Everything MapBuilder can make has a model here: tubes, lamps, containers, posts, cabinets, fans... Walls that have
nothing in front of them and enough rock behind them receive hollows full of machinery. What makes a map unique is
modelled by its own script, see for example silo_12.py. Same rule as in hall.py: shapes never leave what collides.
"""

import math

import numpy as np

from hall import (
    EAST, MAP_MATERIALS, NORTH, SOUTH, WEST, Hall, bulkhead, cabinet, deck, fan_frame, hollow, is_lamp_housing,
    low_fixture, panel, post, slope, solid_box, tall, text, trough, unit,
)
from kit import _shrink
from sector_09_transfer import container, sheet

LAMPS = {'glowWhite': 'lampWarm', 'glowCold': 'lampCold', 'glowRed': 'lampRed', 'glowOrange': 'lampAmber'}
UP = {'+x': (0, 1), '-x': (0, -1), '+z': (2, 1), '-z': (2, -1)}
# Above this height nobody comes close: the light needs less detail.
FAR = 10


class Arena(Hall):
    """`kinds(x, z)`: what the hollows contain, by order of preference. `paint(x, z)`: color of the containers.
    `thin`: planes of the walls that may be hollowed although the other side is a room too.
    `niches(middle, low, high)`: hollows of a wall in any direction, as (width, bottom, top, kind).
    `restyle(brush)`: another material for some brushes."""

    def __init__(self, k, room, kinds, paint, is_custom=lambda brush: False, thin=(), strength=2.4,
                 niches=lambda middle, low, high: (), restyle=lambda brush: None):
        super().__init__(k, room, None, is_custom=is_custom)
        self.kinds, self.paint, self.thin, self.strength = kinds, paint, thin, strength
        self.niches, self.restyle = niches, restyle
        k.has_quarters = True
        self.brushes = room['brushes']
        self.solids = [b for b in self.brushes if not b.get('decorative')]
        self.bounds = np.array([bounds(b) for b in self.brushes])
        self.is_solid_brush = np.array([not b.get('decorative') for b in self.brushes])
        self.covers = []

    # Where there is matter

    def solid(self, point, is_decor=False):
        """True inside something that collides, or inside anything at all."""
        p = np.asarray(point)
        near = np.all((self.bounds[:, 0] < p) & (p < self.bounds[:, 1]), axis=1)
        if not is_decor:
            near &= self.is_solid_brush
        return any(contains(self.brushes[i], p) for i in np.flatnonzero(near))

    def hidden(self, points, normal, count=3):
        """True when something stands right against the whole face."""
        points, normal = np.asarray(points, dtype=float), np.asarray(normal, dtype=float)
        if len(points) == 4:
            a, b, c, d = points
            steps = np.linspace(0.08, 0.92, count)
            samples = [(a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v for u in steps for v in steps]
        else:
            center = points.mean(0)
            samples = [center, *(center + (p - center) * 0.8 for p in points)]
        # Only what reaches the thin layer in front of the face.
        layer = points + normal * 0.02
        near = np.flatnonzero(self.is_solid_brush & np.all((self.bounds[:, 0] < layer.max(0)) & (self.bounds[:, 1] > layer.min(0)), axis=1))
        boxes = [(self.brushes[i], self.bounds[i]) for i in near]
        return bool(boxes) and all(
            any(np.all((low < p) & (p < high)) and contains(brush, p) for brush, (low, high) in boxes)
            for p in (s + normal * 0.02 for s in samples)
        )

    def head(self, corners, normal):
        """How far the back of a panel may go up without coming out: see `panel`."""
        normal, top = np.asarray(normal, dtype=float), max(c[1] for c in corners)
        a, b = (np.array([c[0], top + 0.19, c[2]]) for c in corners[2:])
        ends = [a + (b - a) * t for t in (0.05, 0.5, 0.95)]
        return 0.2 if all(self.solid(p + normal * side) for p in ends for side in (0.05, -0.08)) else 0

    # Conversion

    def convert(self):
        k, sides = self.k, {}
        for surface in self.room['inside']:
            if surface['decal'] >= 0:
                text(k, surface)
            else:
                sides.setdefault(surface['brush'], []).append(surface)
        self.sides = sides
        self.alcoves = self.find_hollows()
        self.lamps()
        for index, surfaces in sides.items():
            brush = self.brushes[index]
            if self.is_custom(brush) or self.is_drawn_elsewhere(brush):
                continue
            getattr(self, brush['type'])(brush, surfaces)
        for alcove in self.alcoves:
            self.open_hollow(*alcove)
        self.linings()
        self.fans()
        self.pilasters()

    def is_drawn_elsewhere(self, brush):
        """Lamps, ribs of the containers, linings of the walls, fan housings."""
        material, is_decor = brush['material'], brush.get('decorative')
        if material.startswith('glow') and is_decor:
            return self.is_lamp(brush)
        if brush['type'] != 'box' or not is_decor:
            return False
        low, high = np.array(brush['min']), np.array(brush['max'])
        size = high - low
        if material == 'steel' and is_lamp_housing(low, high):
            return True
        if material == 'rust' and min(size[0], size[2]) < 0.15 and size[1] > 1.5 and max(size[0], size[2]) > 1.5:
            return True
        if material in ('corrugated', 'tile') and min(size[0], size[2]) < 0.06:
            axis = 0 if size[0] < size[2] else 2
            self.covers.append((axis, low, high, material))
            return True
        for effect in self.room.get('effects', []):
            if effect['type'] == 'fan' and effect['axis'] != 'y':
                reach = effect['radius'] + 0.6
                if all(abs((l + h) / 2 - c) <= reach for l, h, c in zip(low, high, effect['position'])) and size.max() <= reach * 2:
                    return True
        return False

    def is_lamp(self, brush):
        if brush['type'] == 'cylinder':
            return False
        size = [round(h - l, 3) for l, h in zip(brush['min'], brush['max'])] if brush['type'] == 'box' else [0] * 3
        return size[1] in (0.07, 0.24)

    def cylinder(self, brush, surfaces):
        k, radius = self.k, brush['radius']
        a, b = np.array(brush['from'], dtype=float), np.array(brush['to'], dtype=float)
        material = MAP_MATERIALS.get(brush['material'], 'oxidizedSteel')
        if material == 'darkMetal' and radius > 0.1:
            material = 'oxidizedSteel'
        is_upright = abs(a[0] - b[0]) + abs(a[2] - b[2]) < 1e-3
        if material in ('concreteWall', 'concreteFrame') and is_upright and not brush.get('decorative'):
            self.column(a, b, radius, material, brush.get('segments', 8))
            return
        segments = max(16, min(40, round(radius * 16))) if radius > 0.15 else 8
        length = np.linalg.norm(b - a)
        if is_upright and radius > 0.5 and length > 0.3:
            with k.at(a[0], 0, a[2]):
                y0, y1 = sorted((a[1], b[1]))
                k.cylinder(material, radius, (y0, y1), segments, 0.03)
            return
        k.tube(material, [a, b], radius, segments, caps=True)

    def column(self, a, b, radius, material, segments):
        k, (y0, y1) = self.k, sorted((a[1], b[1]))
        # Around the collision polygon, whose flat sides are a little closer to the middle.
        r = radius * (1 + math.cos(math.pi / segments)) / 2
        with k.at(a[0], 0, a[2]):
            k.lathe(material, [(r, y0), (r, y1)], max(20, min(48, round(r * 24))))
            if y1 - y0 < 2.5:
                k.lathe(material, [(r, y1), (0, y1)], 24, is_cap=True)
                return
            k.lathe('darkMetal', [(r, y0), (r + 0.045, y0), (r + 0.045, y0 + 0.18), (r + 0.02, y0 + 0.22), (r, y0 + 0.22)], 28)
            if y1 - y0 < 9:
                k.lathe('oxidizedSteel', [(r, y1 - 0.62), (r + 0.03, y1 - 0.6), (r + 0.03, y1 - 0.4), (r + 0.26, y1 - 0.12), (r + 0.26, y1), (r, y1)], 28)

    def prism(self, brush, surfaces):
        k, material = self.k, self.restyle(brush) or MAP_MATERIALS.get(brush['material'], 'grating')
        for surface in surfaces:
            points, normal = np.array(surface['points'], dtype=float), np.array(surface['normal'], dtype=float)
            if self.hidden(points, normal):
                continue
            if abs(normal[1]) > 0.9:
                self.flat_prism(brush, material, points, normal)
            elif material.startswith(('concrete', 'tiles')) and len(points) == 4 and tall(surface) > 1:
                self.facet(material, points, normal)
            else:
                k.polygon('oxidizedSteel' if material == 'grating' else material, points, normal)

    def flat_prism(self, brush, material, points, normal):
        k = self.k
        if material == 'concreteFloor' and normal[1] > 0:
            k.polygon('rubber', points - [0, 0.012, 0], normal, 0.1)
            for piece in split(points, 4.5):
                inner = _shrink([p[[0, 2]] for p in piece], 0.008)
                k.polygon(material, [(x, points[0][1], z) for x, z in inner], normal)
        elif material == 'grating':
            k.polygon('grating', points - [0, 0.006 * normal[1], 0], normal)
            if normal[1] > 0:
                # Frame of the segment.
                for a, b in zip(points, np.roll(points, -1, 0)):
                    k.beam('darkMetal', a - [0, 0.03, 0], b - [0, 0.03, 0], 0.09, 0.058, 0)
        else:
            for piece in split(points, 5):
                k.polygon(material if normal[1] > 0 else 'concreteFrame' if 'concrete' in material else material, piece, normal)

    def facet(self, material, points, normal):
        """Wall in any direction, one panel wide or more."""
        k = self.k
        low, high = points[:, 1].min(), points[:, 1].max()
        ends = sorted({(round(p[0], 4), round(p[2], 4)) for p in points})
        if len(ends) != 2 or high - low < 0.3:
            k.polygon(material, points, normal)
            return
        a, b = np.array(ends[0]), np.array(ends[1])
        width = float(np.linalg.norm(b - a))
        if width < 0.9:
            k.polygon(material, points, normal)
            return
        yaw = math.degrees(math.atan2(normal[0], normal[2]))
        middle = (a + b) / 2
        for w, bottom, top, kind in self.niches(middle, low, high):
            # Its surroundings, then what is inside.
            side = (width - w) / 2
            head = self.head([(a[0], top, a[1]), (b[0], top, b[1])] * 2, normal)
            for s in (-1, 1):
                with k.at(middle[0], bottom, middle[1], yaw=yaw):
                    with k.at(s * (w + side) / 2):
                        panel(k, material, side, top - bottom, foot=0.2 if bottom == low else 0, head=head)
            hollow(k, self.lights, yaw, middle[1], middle[0], w, bottom, top, kind)
            for y0, y1 in ((low, bottom), (top, high)):
                if y1 - y0 > 0.05:
                    self.facet(material, np.array([(a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1, b[1]), (a[0], y1, a[1])]), normal)
            return
        count = max(1, round(width / 4.2))
        for y0, y1 in levels(low, high):
            for i in range(count):
                middle = a + (b - a) * (i + 0.5) / count
                corners = [(*(a + (b - a) * (i + t) / count), y) for t, y in ((0, y0), (1, y0), (1, y1), (0, y1))]
                corners = [(x, y, z) for x, z, y in corners]
                if self.hidden(corners, normal):
                    continue
                with k.at(middle[0], y0, middle[1], yaw=yaw):
                    panel(k, self.pick(material, width / count * (y1 - y0), y1), width / count, y1 - y0, foot=0.2 if y0 == low else 0, head=self.head(corners, normal))

    def pick(self, material, area, top):
        if material != 'concreteWall' or area < 4:
            return material
        chance = self.k.random.random()
        if chance < 0.07 and top < 12:
            return 'concreteRebar'
        return 'concreteCracked' if chance < 0.13 else 'concreteFrame' if chance < 0.3 else material

    def ramp(self, brush, surfaces):
        k = self.k
        if not brush['material'].startswith('concrete'):
            self.steel_ramp(brush, surfaces)
            return
        backs = [s for s in surfaces if s['normal'][1] == 0 and len(s['points']) == 4 and tall(s) > 2]
        shown = [s for s in surfaces if not any(s is b for b in backs) and not self.hidden(s['points'], s['normal'])]
        slope(k, brush, shown)
        for surface in backs:
            self.rectangle(surface, 'concreteWall')
        self.stringers(brush)

    stairs = ramp

    def stringers(self, brush):
        """Steel along the open sides of a slope."""
        axis, sign = UP[brush['up']]
        low, high = brush['min'], brush['max']
        start, end = (low[axis], high[axis]) if sign > 0 else (high[axis], low[axis])
        for side, out in ((low[2 - axis], -1), (high[2 - axis], 1)):
            point = lambda along, y, away: (along, y, side + out * away) if axis == 0 else (side + out * away, y, along)
            middle = point((start + end) / 2, (low[1] + high[1]) / 2 - 0.25, 0.06)
            if self.solid(middle) or self.solid(point(end * 0.9 + start * 0.1, high[1] - 0.8, 0.06)):
                continue
            self.k.beam('oxidizedSteel', point(start, low[1] + 0.03, 0.012), point(end, high[1] - 0.17, 0.012), 0.03, 0.3, 0.006)

    def steel_ramp(self, brush, surfaces):
        k, material = self.k, MAP_MATERIALS.get(brush['material'], 'oxidizedSteel')
        for surface in surfaces:
            if self.hidden(surface['points'], surface['normal']):
                continue
            is_top = 0.1 < surface['normal'][1]
            k.polygon('grating' if is_top else material, surface['points'], surface['normal'])
        axis, sign = UP[brush['up']]
        low, high = brush['min'], brush['max']
        start, end = (low[axis], high[axis]) if sign > 0 else (high[axis], low[axis])
        length = abs(end - start)
        rise = high[1] - low[1]
        for i in range(1, round(length / 0.5)):
            # Cleats: a centimeter, which nobody trips on.
            t = i / round(length / 0.5)
            y = low[1] + rise * t
            at = start + (end - start) * t
            sides = (low[2 - axis] + 0.1, high[2 - axis] - 0.1)
            a, b = ((at, y, sides[0]), (at, y, sides[1])) if axis == 0 else ((sides[0], y, at), (sides[1], y, at))
            k.beam('darkMetal', a, b, 0.05, 0.022, 0.004)

    def box(self, brush, surfaces):
        k, name = self.k, brush['material']
        material = MAP_MATERIALS.get(name, 'oxidizedSteel')
        low, high = np.maximum(brush['min'], self.low), np.minimum(brush['max'], self.high)
        size = high - low
        if name == 'grate':
            deck(k, brush)
            return
        is_solid = not brush.get('decorative')
        if is_solid and name.startswith('concrete'):
            if size.max() < 5.5 and 0.8 < size[1] <= 1.5:
                self.block(low, high, surfaces)
            elif size.min() > 1.4 or name == 'concreteFloor' or np.sort(size)[1] > 3:
                for surface in surfaces:
                    self.rectangle(surface, material)
            else:
                solid_box(k, low, high, [s for s in surfaces if not self.hidden(s['points'], s['normal'])], material)
            return
        if is_solid and name == 'paintedSteel' and size[1] >= 2.2 and 1.9 < min(size[0], size[2]) < 3 < max(size[0], size[2]):
            middle = (low + high) / 2
            door = 1 if self.is_free(middle, low, high) else -1
            container(k, (low[0], high[0]), (low[1], high[1]), (low[2], high[2]), self.paint(middle[0], middle[2]), door)
            return
        if is_solid and name == 'steel' and size[1] > 2.5 and max(size[0], size[2]) < 0.6:
            with k.at(y=low[1]):
                post(k, (low[0], high[0]), (low[2], high[2]), size[1])
            return
        if is_solid and name in ('rust', 'steel', 'paintedSteel') and 0.6 < size[1] < 2.7 and min(size[0], size[2]) > 0.7:
            fronts = [
                yaw for yaw, normal in ((EAST, (-1, 0, 0)), (WEST, (1, 0, 0)), (SOUTH, (0, 0, -1)), (NORTH, (0, 0, 1)))
                if not self.solid((low + high) / 2 + np.array(normal) * (size / 2 + 0.3))
            ]
            color = {'rust': 'paintRed', 'steel': 'paintGrey', 'paintedSteel': 'paintOchre'}[name]
            unit(k, (low[0], high[0]), (low[1], high[1]), (low[2], high[2]), color, fronts)
            return
        if not is_solid and name == 'steel' and round(size[1], 2) == 1.8 and round(max(size[0], size[2]), 2) == 1.4:
            axis = 0 if size[0] < size[2] else 2
            plane = low[axis] if self.solid(_put((low + high) / 2, axis, low[axis] - 0.05)) else high[axis]
            yaw = (WEST if plane == low[0] else EAST) if axis == 0 else (NORTH if plane == low[2] else SOUTH)
            with k.at(y=low[1] - 0.3):
                cabinet(k, yaw, plane, (low[2 - axis] + high[2 - axis]) / 2)
        solid_box(k, low, high, [s for s in surfaces if not self.hidden(s['points'], s['normal'])], material)

    def is_free(self, middle, low, high):
        """Whether the far end of a box is in the open."""
        axis = 0 if high[0] - low[0] > high[2] - low[2] else 2
        end = low[axis] - 0.5 if axis == 2 else high[axis] + 0.5
        return not self.solid(_put(middle, axis, end))

    def block(self, low, high, surfaces):
        """Concrete barrier with steel corners."""
        k = self.k
        skip = '-y'
        k.box('concreteFrame', (low[0], high[0]), (low[1], high[1]), (low[2], high[2]), 0.06, skip)
        for x, e in ((low[0], -1), (high[0], 1)):
            for z, f in ((low[2], -1), (high[2], 1)):
                k.box('darkMetal', sorted((x + e * 0.006, x - e * 0.14)), (low[1], high[1] + 0.006), sorted((z + f * 0.006, z - f * 0.14)), 0.05, '-y')
        for z, f in ((low[2], -1), (high[2], 1)):
            k.box('hazard', (low[0] + 0.16, high[0] - 0.16), (high[1] - 0.34, high[1] - 0.12), (z, z + f * 0.006), 0)
        for x, e in ((low[0], -1), (high[0], 1)):
            k.box('hazard', (x, x + e * 0.006), (high[1] - 0.34, high[1] - 0.12), (low[2] + 0.16, high[2] - 0.16), 0)

    def rectangle(self, surface, material):
        """Side of a large box: panels, slabs or a ceiling, only where they can be seen."""
        k, points, normal = self.k, np.array(surface['points'], dtype=float), surface['normal']
        low, high = points.min(0), points.max(0)
        size = high - low
        if len(points) != 4:
            if not self.hidden(points, normal):
                k.polygon(material, points, normal)
            return
        if abs(normal[1]) > 0.9:
            floor = normal[1] > 0
            step = 4 if floor else 4.5
            counts = [max(1, round(size[i] / step)) for i in (0, 2)]
            edges = [np.linspace(low[i], high[i], n + 1) for i, n in zip((0, 2), counts)]
            gap = 0.009 if floor and min(size[0], size[2]) > 1.5 else 0
            kind = 'concreteFloor' if floor else 'concreteFrame'
            for x0, x1 in zip(edges[0], edges[0][1:]):
                for z0, z1 in zip(edges[1], edges[1][1:]):
                    corners = lambda g, y: [(x0 + g, y, z0 + g), (x1 - g, y, z0 + g), (x1 - g, y, z1 - g), (x0 + g, y, z1 - g)]
                    if self.hidden(corners(0, low[1]), normal, 5):
                        continue
                    if gap:
                        k.polygon('rubber', corners(0, low[1] - 0.012), normal, 0.1)
                    k.polygon(kind, corners(gap, low[1]), normal, 1 if -FAR < low[1] < FAR else 0.6)
            return
        flat = [axis for axis in (0, 2) if size[axis] < 1e-3]
        if material == 'concreteFloor' and size[1] < 1:
            if not self.hidden(points, normal, 7):
                k.polygon('darkMetal', points, normal)
            return
        if not flat or size[1] < 0.9 or max(size[0], size[2]) < 1:
            if not self.hidden(points, normal):
                k.polygon(material, points, normal)
            return
        axis = flat[0]
        yaw = (WEST if normal[0] > 0 else EAST) if axis == 0 else (NORTH if normal[2] > 0 else SOUTH)
        self.walls.append((yaw, axis, low, high))
        self.wall('concreteWall' if material == 'concreteFloor' else material, yaw, axis, low[axis], (low[2 - axis], high[2 - axis]), (low[1], high[1]))

    def wall(self, material, yaw, axis, plane, along, y):
        k = self.k
        holes = [
            (at - width / 2, at + width / 2, bottom, top)
            for turn, place, at, width, bottom, top, _ in self.alcoves
            if turn == yaw and abs(place - plane) < 1e-3 and bottom < y[1] and top > y[0] and at - width / 2 < along[1] and at + width / 2 > along[0]
        ]
        rows = {y[0], y[1], *(h for a, b in levels(*y) for h in (a, b))}
        rows |= {h for hole in holes for h in hole[2:] if y[0] < h < y[1]}
        # No sliver next to a hollow.
        edges = {h for hole in holes for h in hole[2:]} | set(y)
        rows = sorted(r for r in rows if r in edges or min(abs(r - e) for e in edges) > 0.5)
        count = max(1, round((along[1] - along[0]) / 3.6))
        cuts = {along[0] + (along[1] - along[0]) * i / count for i in range(count + 1)}
        for a, b, *_ in holes:
            cuts = {c for c in cuts if not a - 0.5 < c < b + 0.5 or c in along}
            cuts |= {c for c in (a, b) if along[0] < c < along[1]}
        cuts = sorted(cuts)
        normal = {WEST: (1, 0, 0), EAST: (-1, 0, 0), NORTH: (0, 0, 1), SOUTH: (0, 0, -1)}[yaw]
        for y0, y1 in zip(rows, rows[1:]):
            for a, b in zip(cuts, cuts[1:]):
                if any(h[0] - 1e-6 <= a and b <= h[1] + 1e-6 and h[2] - 1e-6 <= y0 and y1 <= h[3] + 1e-6 for h in holes):
                    continue
                corners = [(plane, h, c) if axis == 0 else (c, h, plane) for c, h in ((a, y0), (b, y0), (b, y1), (a, y1))]
                if self.hidden(corners, normal, 5):
                    continue
                with k.at(*((plane, y0, (a + b) / 2) if axis == 0 else ((a + b) / 2, y0, plane)), yaw=yaw):
                    if y0 >= FAR or y1 <= -FAR:
                        gap = 0.012
                        w, h = (b - a) / 2, y1 - y0
                        k.polygon('rubber', [(-w, 0, -0.012), (w, 0, -0.012), (w, h, -0.012), (-w, h, -0.012)], (0, 0, 1), 0.1)
                        k.polygon(self.pick(material, 9, 20), [(-w + gap, gap, 0), (w - gap, gap, 0), (w - gap, h - gap, 0), (-w + gap, h - gap, 0)], (0, 0, 1), 0.6)
                    else:
                        panel(k, self.pick(material, (b - a) * (y1 - y0), y1), b - a, y1 - y0, foot=0.2 if y0 == y[0] else 0, head=self.head(corners, normal))

    # Lamps

    def lamps(self):
        """The lights of the map, each with the fixture that MapBuilder gave it."""
        k, inside = self.k, lambda p: any(all(a < v < b for a, v, b in zip(v0['min'], p, v0['max'])) for v0 in self.room['volumes'])
        glows = [b for b in self.brushes if b.get('decorative') and b['material'].startswith('glow') and b['type'] == 'box']
        for light in self.room['lights']:
            position, other = light['position'], light.get('to')
            middle = [(m + n) / 2 for m, n in zip(position, other or position)]
            if not inside(middle):
                continue
            color, power = light['color'], light['intensity']
            near = [g for g in glows if np.all(np.array(g['min']) - 0.55 < middle) and np.all(np.array(g['max']) + 0.55 > middle)]
            lamp = LAMPS[near[0]['material']] if near else 'lampWarm'
            if other and (abs(position[0] - other[0]) < 1e-3 or abs(position[2] - other[2]) < 1e-3):
                along_x = abs(position[0] - other[0]) > 1e-3
                length = math.dist(position, other)
                y = position[1] + 0.2
                is_high = power > 45
                if is_high:
                    for part in (-0.25, 0.25):
                        at = [m + (n - m) * (0.5 + part) for m, n in zip(position, other)]
                        trough(k, at[0], y + 0.06, at[2], length / 2 - 0.12, 90 if along_x else 0, lamp)
                else:
                    low_fixture(k, middle[0], y, middle[2], length, 90 if along_x else 0, lamp)
                self.lights.append(('strip', position, other, soften(color) if is_high else color, power * (self.strength if is_high else 1.25)))
            elif other:
                self.lights.append(('glow', position, other, color, power * 0.9))
            else:
                housing = next((g for g in near if round(g['max'][1] - g['min'][1], 2) == 0.24), None)
                if housing is None:
                    self.lights.append(('point', position, None, color, power * 0.7))
                    continue
                a, b = np.array(housing['min']), np.array(housing['max'])
                axis = 0 if b[0] - a[0] < b[2] - a[2] else 2
                sign = 1 if position[axis] > (a[axis] + b[axis]) / 2 else -1
                yaw = (WEST if sign > 0 else EAST) if axis == 0 else (NORTH if sign > 0 else SOUTH)
                wall = list((a + b) / 2)
                wall[axis] = a[axis] - 0.1 if sign > 0 else b[axis] + 0.1
                # Red tires the eyes, and hides players.
                bulkhead(k, self.lights, *wall, yaw, lamp, color, power * (0.55 if lamp == 'lampRed' else 0.9))

    def fans(self):
        for effect in self.room.get('effects', []):
            if effect['type'] != 'fan' or effect['axis'] == 'y':
                continue
            x, y, z = effect['position']
            if not all(l < v < h for l, v, h in zip(self.low, (x, y, z), self.high)):
                continue
            axis = 0 if effect['axis'] == 'x' else 2
            sign = 1 if self.solid(_put((x, y, z), axis, (x, y, z)[axis] - 0.6)) else -1
            yaw = (WEST if sign > 0 else EAST) if axis == 0 else (NORTH if sign > 0 else SOUTH)
            wall = _put((x, y, z), axis, round((x, y, z)[axis] - sign * 0.25, 2))
            target = _put((x, 0.4, z), axis, (x, y, z)[axis] + sign * 9)
            fan_frame(self.k, self.lights, *wall, yaw, effect['radius'], tuple(target), 60)

    # Hollows

    def find_hollows(self):
        """Every place of a wall where a hollow fits: nothing in front, matter behind, a floor below."""
        found = []
        decals = [np.array(s['points']) for s in self.room['inside'] if s['decal'] >= 0]
        planes = {}
        for index, surfaces in self.sides.items():
            brush = self.brushes[index]
            if brush['type'] != 'box' or brush.get('decorative') or not brush['material'].startswith('concrete') or self.is_custom(brush):
                continue
            for s in surfaces:
                points = np.array(s['points'], dtype=float)
                if s['normal'][1] == 0 and len(points) == 4 and np.ptp(points[:, 1]) > 2.4:
                    axis = 0 if s['normal'][0] else 2
                    low, high = points.min(0), points.max(0)
                    if high[2 - axis] - low[2 - axis] > 3:
                        planes.setdefault((axis, s['normal'][axis], round(low[axis], 3)), []).append((low, high))
        index = 0
        for (axis, sign, plane), pieces in sorted(planes.items()):
            yaw = (WEST if sign > 0 else EAST) if axis == 0 else (NORTH if sign > 0 else SOUTH)
            start, end = min(p[0][2 - axis] for p in pieces), max(p[1][2 - axis] for p in pieces)
            for floor in self.floors(axis, sign, plane, pieces):
                at = start + 1.9
                while at < end - 1.6:
                    for width in (3.6, 2.6):
                        if self.fits(axis, sign, plane, pieces, at, width, floor, decals):
                            x, z = (plane, at) if axis == 0 else (at, plane)
                            options = self.kinds(x, z)
                            found.append((yaw, plane, at, width, floor + 0.35, floor + 2.7, options[index % len(options)]))
                            index += 1
                            at += width / 2 + 5
                            break
                    at += 0.4
        return found

    def floors(self, axis, sign, plane, pieces):
        """Heights at which someone may stand along a wall."""
        heights = set()
        for brush in self.solids:
            if brush['type'] in ('box', 'prism'):
                low, high = bounds(brush)
                if high[axis] > plane - 2 and low[axis] < plane + 2 and max(high[0] - low[0], high[2] - low[2]) > 3:
                    heights.add(round(high[1], 3))
        return sorted(h for h in heights if any(p[0][1] - 1e-3 <= h and h + 2.7 < p[1][1] for p in pieces))

    def fits(self, axis, sign, plane, pieces, at, width, floor, decals):
        point = lambda along, y, away: (plane + sign * away, y, along) if axis == 0 else (along, y, plane + sign * away)
        alongs, heights = np.linspace(at - width / 2 - 0.3, at + width / 2 + 0.3, 6), (floor + 0.3, floor + 1.5, floor + 2.85)
        ends = [(a, h) for a in alongs for h in heights]
        if not all(any(p[0][2 - axis] < a < p[1][2 - axis] and p[0][1] < h < p[1][1] for p in pieces) for a, h in ends):
            return False
        depth = 1.12 if any(abs(plane - t) < 0.01 for t in self.thin) else 1.9
        for a, h in ends:
            if not self.solid(point(a, h, -0.5)) or not self.solid(point(a, h, -depth)):
                return False
            # Linings may be cut, but nothing else.
            if any(self.solid(point(a, h, away), True) for away in (0.08, 0.35, 0.9)):
                return False
        if not all(self.solid(point(a, floor - 0.03, 0.4)) for a in alongs):
            return False
        for quad in decals:
            low, high = quad.min(0), quad.max(0)
            if abs(low[axis] - plane) < 0.2 and low[2 - axis] < at + width / 2 and high[2 - axis] > at - width / 2 and low[1] < floor + 2.8 and high[1] > floor + 0.3:
                return False
        return True

    def open_hollow(self, yaw, plane, along, width, y0, y1, kind):
        (kind if callable(kind) else hollow)(self.k, self.lights, yaw, plane, along, width, y0, y1, kind)

    def linings(self):
        """Folded steel or tiles along the bottom of a wall, between its hollows."""
        for axis, low, high, material in self.covers:
            middle = (low + high) / 2
            sign = 1 if self.solid(_put(middle, axis, low[axis] - 0.1)) else -1
            plane = low[axis] if sign > 0 else high[axis]
            yaw = (WEST if sign > 0 else EAST) if axis == 0 else (NORTH if sign > 0 else SOUTH)
            across = 2 - axis
            busy = [
                (at - width / 2 - 0.12, at + width / 2 + 0.12) for turn, place, at, width, y0, *_ in self.alcoves
                if turn == yaw and abs(place - plane) < 0.02 and low[1] < y0 < high[1]
            ]
            point = lambda along, y, away: (plane + sign * away, y, along) if axis == 0 else (along, y, plane + sign * away)
            # Where it can be seen, in steps of 30 cm.
            count = max(1, round((high[across] - low[across]) / 0.3))
            steps = np.linspace(low[across], high[across], count + 1)
            runs = []
            for a, b in zip(steps, steps[1:]):
                c = (a + b) / 2
                is_shown = not any(p < c < q for p, q in busy) and self.solid(point(c, low[1] + 0.6, -0.2)) and not all(
                    self.solid(point(c, low[1] + h, 0.12)) for h in (0.3, 1.5, 2.8)
                )
                if not is_shown:
                    continue
                if runs and runs[-1][1] == a:
                    runs[-1][1] = b
                else:
                    runs.append([a, b])
            height = min(high[1] - low[1], 2.94)
            for a, b in runs:
                if b - a < 0.5:
                    continue
                with self.k.at(*point((a + b) / 2, low[1], 0.05), yaw=yaw):
                    self.lining(b - a, height, material)

    def lining(self, width, height, material):
        k, half = self.k, width / 2
        if material == 'tile':
            k.box('tiles', (-half, half), (0, height), (-0.05, -0.015), 0.006, '-z-y')
        else:
            with k.at(0, 0.1):
                sheet(k, 'oxidizedSteel', width - 0.04, height - 0.16, 0.035, 0.24)
            for x in (-half, half):
                k.box('darkMetal', (x - 0.03 if x > 0 else x, x if x > 0 else x + 0.03), (0, height), (-0.05, 0.004), 0, '-z-y')
        k.box('darkMetal', (-half, half), (0, 0.12), (-0.05, 0.006), 0.006, '-z-y')
        k.box('darkMetal', (-half, half), (height - 0.08, height), (-0.05, 0.006), 0.006, '-z')

    def pilasters(self):
        """Ribs on tall walls, above the reach of anyone, with a tray of cables across them."""
        k = self.k
        decals = [np.array(s['points']) for s in self.room['inside'] if s['decal'] >= 0]
        for yaw, axis, low, high in self.walls:
            across, plane = 2 - axis, low[axis]
            sign = 1 if yaw in (WEST, NORTH) else -1
            if high[across] - low[across] < 9 or high[1] - max(low[1], 0) < 7:
                continue
            point = lambda along, y, away: (plane + sign * away, y, along) if axis == 0 else (along, y, plane + sign * away)
            for i in range(1, round((high[across] - low[across]) / 3.6)):
                at = low[across] + (high[across] - low[across]) * i / round((high[across] - low[across]) / 3.6)
                if i % 2 == 0:
                    continue
                run = [y for y in np.arange(max(low[1], 0) + 4.2, high[1] - 0.2, 0.4) if self.is_bare(axis, plane, at, y, point, decals)]
                # The longest part without anything on it.
                best, current = [], []
                for y in run:
                    current = [*current, y] if current and y - current[-1] < 0.5 else [y]
                    best = max(best, current, key=len)
                if len(best) < 7:
                    continue
                y0, y1 = best[0], best[-1] + 0.2
                with k.at(*point(at, 0, 0), yaw=yaw):
                    k.box('concreteFrame', (-0.3, 0.3), (y0, y1), (0, 0.24), 0.04, '-z', density=0.7)
                    k.box('darkMetal', (-0.36, 0.36), (y0 - 0.02, y0 + 0.3), (0, 0.3), 0.02, '-z')
                    k.tube('rubber', [(0.42, y0, 0.05), (0.42, y1, 0.05)], 0.03, 6, density=0.5)
                    k.tube('oxidizedSteel', [(-0.44, y0, 0.07), (-0.44, y1, 0.07)], 0.05, 8, density=0.5)

    def is_bare(self, axis, plane, at, y, point, decals):
        for a in (at - 0.5, at, at + 0.5):
            if not self.solid(point(a, y, -0.1)) or any(self.solid(point(a, y, away), True) for away in (0.06, 0.34)):
                return False
        for quad in decals:
            low, high = quad.min(0), quad.max(0)
            if abs(low[axis] - plane) < 0.3 and low[2 - axis] - 0.6 < at < high[2 - axis] + 0.6 and low[1] - 0.3 < y < high[1] + 0.3:
                return False
        return True


# Shapes


def bounds(brush):
    if brush['type'] == 'prism':
        points = np.array(brush['points'])
        return [(points[:, 0].min(), brush['y0'], points[:, 1].min()), (points[:, 0].max(), brush['y1'], points[:, 1].max())]
    if brush['type'] == 'cylinder':
        a, b, r = np.array(brush['from']), np.array(brush['to']), brush['radius']
        return [tuple(np.minimum(a, b) - r), tuple(np.maximum(a, b) + r)]
    return [tuple(brush['min']), tuple(brush['max'])]


def contains(brush, p):
    kind = brush['type']
    if kind == 'box':
        return True
    if kind == 'prism':
        points = [np.array(q) for q in brush['points']]
        signs = [(b - a)[0] * (p[2] - a[1]) - (b - a)[1] * (p[0] - a[0]) for a, b in zip(points, points[1:] + points[:1])]
        return all(s > 0 for s in signs) or all(s < 0 for s in signs)
    if kind == 'cylinder':
        a, b = np.array(brush['from'], dtype=float), np.array(brush['to'], dtype=float)
        axis = b - a
        t = (p - a) @ axis / (axis @ axis)
        return 0 < t < 1 and np.linalg.norm(p - a - axis * t) < brush['radius'] * 0.97
    axis, sign = UP[brush['up']]
    low, high = brush['min'], brush['max']
    t = (p[axis] - low[axis]) / (high[axis] - low[axis])
    return p[1] < low[1] + (high[1] - low[1]) * (t if sign > 0 else 1 - t)


def levels(low, high):
    """Rows of panels: joints at the same heights in the whole map."""
    cuts = [low, *(h for h in (round(-24.1 + i * 3, 2) for i in range(17)) if low + 0.6 < h < high - 0.6), high]
    return list(zip(cuts, cuts[1:]))


def split(points, size):
    """Cuts a flat quad across its longest side, in pieces that a texture and a light chart like."""
    if len(points) != 4:
        return [points]
    a, b, c, d = points
    if np.linalg.norm(b - a) + np.linalg.norm(c - d) < np.linalg.norm(c - b) + np.linalg.norm(d - a):
        a, b, c, d = b, c, d, a
    count = max(1, round((np.linalg.norm(b - a) + np.linalg.norm(c - d)) / 2 / size))
    cut = lambda p, q, t: p + (q - p) * t
    return [
        np.array([cut(a, b, i / count), cut(a, b, (i + 1) / count), cut(d, c, (i + 1) / count), cut(d, c, i / count)])
        for i in range(count)
    ]


def soften(color, share=0.6):
    """A hall in a single color is tiring: its large lamps are closer to white."""
    parts = [(int(color[i : i + 2], 16), int('#ffeedd'[i : i + 2], 16)) for i in (1, 3, 5)]
    return '#' + ''.join(f'{round(a * (1 - share) + b * share):02x}' for a, b in parts)


def _put(point, axis, value):
    result = [float(v) for v in point]
    result[axis] = value
    return result


def turned(k, build):
    """Draws something on both sides: every map is the same after half a turn."""
    for side in (1, -1):
        with k.at(yaw=0 if side > 0 else 180):
            build(side)
