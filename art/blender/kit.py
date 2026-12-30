"""Geometry kit for modelled rooms. Coordinates are those of the game: meters, Y up, -Z north.

Every primitive writes world-scaled texture coordinates and its own light charts, so that nothing is stretched
and the lightmap has the same density everywhere.
"""

import json
import math
import random
from collections import Counter
from contextlib import contextmanager
from pathlib import Path

import numpy as np

MATERIALS = json.loads((Path(__file__).parent.parent / 'materials/materials.json').read_text())
TILES = {name: spec['tile'] for name, spec in MATERIALS.items() if 'tile' in spec}
TILES |= {'paintOchre': 1.1, 'paintRed': 1.1, 'paintGrey': 1.1, 'paintBlue': 1.1, 'copper': 0.8}


# Meters.
CELL = 9
# Triangles of one material in a room, above which it is worth cutting in quarters.
WHOLE = 5000


class Mesh:
    """Faces of one object, in any number of materials."""

    def __init__(self):
        self.points, self.faces, self.materials = [], [], []
        self.uvs, self.light, self.charts = [], [], []


class Kit:
    def __init__(self, seed=9):
        self.meshes = {}
        self.charts = []
        self.random = random.Random(seed)
        self.matrix = np.eye(4)
        self.is_detail = False
        self.split = -0.5
        self.has_quarters = False

    # Placement

    @contextmanager
    def at(self, x=0, y=0, z=0, yaw=0, pitch=0, roll=0):
        """Everything inside is moved. Degrees; a yaw of 90 turns +X toward -Z."""
        before = self.matrix
        turn = lambda angle, i, j: _rotation(math.radians(angle), i, j)
        move = np.eye(4)
        move[:3, 3] = x, y, z
        self.matrix = before @ move @ turn(yaw, 2, 0) @ turn(pitch, 1, 2) @ turn(roll, 0, 1)
        yield
        self.matrix = before

    @contextmanager
    def detail(self):
        """Small things, only drawn from nearby."""
        before, self.is_detail = self.is_detail, True
        yield
        self.is_detail = before

    # Foundations

    def chart(self, width, height, density=1.0):
        self.charts.append((max(width, 1e-3), max(height, 1e-3), density))
        return len(self.charts) - 1

    def face(self, material, points, uvs, chart, light, object_name=None):
        points = np.asarray(points, dtype=float)
        world = points @ self.matrix[:3, :3].T + self.matrix[:3, 3]
        center = world.mean(0)
        name = object_name or ('hall' if center[1] > self.split else 'pit')
        if self.has_quarters and not object_name:
            # Large maps: what is behind the camera is not drawn.
            name += '_east' if center[0] > 0 else '_west'
            name += '_south' if center[2] > 0 else '_north'
        if self.is_detail:
            # In cells, which the game only draws from nearby.
            name = 'detail_' + '_'.join(str(int(v // CELL)) for v in center)
        mesh = self.meshes.setdefault(name, Mesh())
        base = len(mesh.points)
        mesh.points.extend(world.tolist())
        mesh.faces.append(tuple(range(base, base + len(points))))
        mesh.materials.append(material)
        mesh.uvs.extend(uvs)
        mesh.light.extend(light)
        mesh.charts.extend([chart] * len(points))

    def gather(self):
        """Undoes the quarters of the materials with few triangles: one more thing to draw costs more than what is saved."""
        quarters = [name for name in self.meshes if name.endswith(('_north', '_south'))]
        triangles = Counter()
        for name in quarters:
            for material, face in zip(self.meshes[name].materials, self.meshes[name].faces):
                triangles[material] += len(face) - 2
        for name in quarters:
            old = self.meshes.pop(name)
            for material, face in zip(old.materials, old.faces):
                first, last = face[0], face[-1] + 1
                mesh = self.meshes.setdefault(name if triangles[material] > WHOLE else 'whole', Mesh())
                base = len(mesh.points)
                mesh.faces.append(tuple(range(base, base + len(face))))
                mesh.materials.append(material)
                for part in ('points', 'uvs', 'light', 'charts'):
                    getattr(mesh, part).extend(getattr(old, part)[first:last])

    def _start(self, material):
        """Texture scale, and a random shift so that no two pieces look alike."""
        return 1 / TILES.get(material, 1), self.random.random(), self.random.random()

    def polygon(self, material, points, normal, density=1.0, inset=0.0, name=None):
        """Flat convex polygon facing `normal`, in one chart."""
        points = [np.asarray(p, dtype=float) for p in points]
        normal = np.asarray(normal, dtype=float)
        if np.dot(_cross(points[1] - points[0], points[2] - points[1]), normal) < 0:
            points = points[::-1]
        u, v = _axes(normal)
        if material == 'hazard':
            # Stripes follow the longest edge.
            edge = max((b - a for a, b in zip(points, points[1:] + points[:1])), key=np.linalg.norm)
            u = edge / np.linalg.norm(edge)
            v = _cross(normal / np.linalg.norm(normal), u)
        s = [float(p @ u) for p in points]
        t = [float(p @ v) for p in points]
        width, height = max(s) - min(s), max(t) - min(t)
        chart = self.chart(width, height, density)
        scale, du, dv = self._start(material)
        light = [(a - min(s), b - min(t)) for a, b in zip(s, t)]
        self.face(material, points, [(a * scale + du, b * scale + dv) for a, b in light], chart, light, name)

    # Solids

    def box(self, material, x, y, z, bevel=0.02, skip='', density=1.0):
        """Chamfered box. `skip` lists hidden sides, as in '-y+x'."""
        low = np.array([min(x), min(y), min(z)], dtype=float)
        high = np.array([max(x), max(y), max(z)], dtype=float)
        bevel = min(bevel, float((high - low).min()) * 0.3)
        hidden = {skip[i : i + 2] for i in range(0, len(skip), 2)}
        sides = [(axis, sign) for axis in (1, 0, 2) for sign in (1, -1)]
        shown = [side for side in sides if ('+' if side[1] > 0 else '-') + 'xyz'[side[0]] not in hidden]
        plane = lambda axis, sign: high[axis] if sign > 0 else low[axis]
        scale, du, dv = self._start(material)

        for index, (axis, sign) in enumerate(shown):
            normal = np.zeros(3)
            normal[axis] = sign
            u, v = _axes(normal)
            corner = np.where(u + v >= 0, low, high)
            corner[axis] = plane(axis, sign)
            size = [abs(float((high - low) @ np.abs(u))), abs(float((high - low) @ np.abs(v)))]
            chart = self.chart(*size, density)

            def add(points):
                points = np.array(points)
                if np.dot(_cross(points[1] - points[0], points[2] - points[0]), normal) < 0:
                    points = points[::-1]
                light = [(float((p - corner) @ u), float((p - corner) @ v)) for p in points]
                self.face(material, points, [(a * scale + du, b * scale + dv) for a, b in light], chart, light)

            b, c = [i for i in range(3) if i != axis]
            inner = lambda i, s: plane(i, s) - s * bevel

            def point(pb, pc, pa=None):
                p = np.zeros(3)
                p[axis], p[b], p[c] = plane(axis, sign) if pa is None else pa, pb, pc
                return p

            add([point(inner(b, i), inner(c, j)) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))])
            if bevel <= 0:
                continue
            # Each chamfer belongs to the first of its two sides, each corner to the first of its three.
            first = lambda *others: all(shown.index(o) > index if o in shown else True for o in others)
            for other, along in ((b, c), (c, b)):
                for s in (-1, 1):
                    if not first((other, s)):
                        continue
                    rim = []
                    for end, depth in ((-1, 0), (1, 0), (1, 1), (-1, 1)):
                        p = np.zeros(3)
                        p[along] = inner(along, end)
                        p[other] = plane(other, s) if depth else inner(other, s)
                        p[axis] = inner(axis, sign) if depth else plane(axis, sign)
                        rim.append(p)
                    add(rim)
            for i in (-1, 1):
                for j in (-1, 1):
                    if first((b, i), (c, j)):
                        add([
                            point(inner(b, i), inner(c, j)),
                            point(plane(b, i), inner(c, j), inner(axis, sign)),
                            point(inner(b, i), plane(c, j), inner(axis, sign)),
                        ])

    def beam(self, material, start, end, width, height, bevel=0.012, up=(0, 1, 0), density=1.0):
        """Box from one point to another."""
        with self.along(start, end, up) as length:
            self.box(material, (-width / 2, width / 2), (-height / 2, height / 2), (0, length), bevel, density=density)

    @contextmanager
    def along(self, start, end, up=(0, 1, 0)):
        """Local +Z goes from one point to the other. Gives the distance."""
        start, end = np.asarray(start, dtype=float), np.asarray(end, dtype=float)
        length = float(np.linalg.norm(end - start))
        z = (end - start) / length
        if abs(z @ np.asarray(up, dtype=float)) > 0.99:
            up = (1, 0, 0)
        x = _cross(up, z)
        x /= np.linalg.norm(x)
        frame = np.eye(4)
        frame[:3, 0], frame[:3, 1], frame[:3, 2], frame[:3, 3] = x, _cross(z, x), z, start
        before = self.matrix
        self.matrix = before @ frame
        yield length
        self.matrix = before

    def lathe(self, material, profile, segments=32, turn=(0, 360), density=1.0, is_cap=False):
        """Turns a profile of (radius, y) points, listed from bottom to top outside, around the Y axis.

        The texture of a cap is laid flat across it, instead of meeting in a star at its center.
        """
        scale, du, dv = self._start(material)
        start, end = math.radians(turn[0]), math.radians(turn[1])
        angles = [start + (end - start) * i / segments for i in range(segments + 1)]
        widest = max(r for r, _ in profile)
        lengths = [0.0]
        for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
            lengths.append(lengths[-1] + math.hypot(r1 - r0, y1 - y0))
        around = widest * (end - start)
        chart = self.chart(around, lengths[-1], density)
        # A whole number of repeats, so that the texture closes.
        repeat = round(around * scale) or around * scale
        for i in range(segments):
            a, b = angles[i], angles[i + 1]
            for j in range(len(profile) - 1):
                (r0, y0), (r1, y1) = profile[j], profile[j + 1]
                corners = [(r0, y0, a, i, j), (r1, y1, a, i, j + 1), (r1, y1, b, i + 1, j + 1), (r0, y0, b, i + 1, j)]
                if r0 < 1e-6:
                    corners.pop(3)
                elif r1 < 1e-6:
                    corners.pop(2)
                points = [(r * math.cos(t), y, r * math.sin(t)) for r, y, t, _, _ in corners]
                uvs = [(k / segments * repeat + du, lengths[m] * scale + dv) for *_, k, m in corners]
                if is_cap:
                    uvs = [(x * scale + du, z * scale + dv) for x, _, z in points]
                self.face(
                    material,
                    points,
                    uvs,
                    chart,
                    [(k / segments * around, lengths[m]) for *_, k, m in corners],
                )

    def cylinder(self, material, radius, y, segments=24, bevel=0.02, density=1.0):
        y0, y1 = y
        bevel = min(bevel, radius * 0.4, (y1 - y0) * 0.3)
        self.lathe(
            material,
            [(0, y0), (radius - bevel, y0), (radius, y0 + bevel), (radius, y1 - bevel), (radius - bevel, y1), (0, y1)],
            segments,
            density=density,
        )

    def ring(self, material, inner, outer, y, segments=32, bevel=0.02, turn=(0, 360), density=1.0):
        """Solid ring with a rectangular section."""
        y0, y1 = y
        b = min(bevel, (outer - inner) * 0.3, (y1 - y0) * 0.3)
        self.lathe(
            material,
            [(inner, y0 + b), (inner + b, y0), (outer - b, y0), (outer, y0 + b), (outer, y1 - b), (outer - b, y1),
             (inner + b, y1), (inner, y1 - b), (inner, y0 + b)],
            segments, turn, density,
        )

    def torus(self, material, radius, thickness, y, segments=40, sides=10, turn=(0, 360), density=1.0):
        circle = [
            (radius + thickness * math.cos(a), y + thickness * math.sin(a))
            for a in (math.tau * i / sides - math.pi for i in range(sides + 1))
        ]
        self.lathe(material, circle, segments, turn, density)

    def prism(self, material, outline, y, bevel=0.03, skip='', density=1.0):
        """Upright convex polygon, given as (x, z) points, with chamfered horizontal edges."""
        y0, y1 = y
        outline = [np.array(p, dtype=float) for p in outline]
        area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(outline, outline[1:] + outline[:1]))
        if area < 0:
            outline.reverse()
        inner = _shrink(outline, bevel) if bevel > 0 else outline
        count = len(outline)
        low = y0 + (bevel if '-y' not in skip else 0)
        high = y1 - (bevel if '+y' not in skip else 0)
        lift = lambda p, h: np.array([p[0], h, p[1]])
        for i in range(count):
            a, b = outline[i], outline[(i + 1) % count]
            out = np.array([b[1] - a[1], 0, a[0] - b[0]])
            self.polygon(material, [lift(a, low), lift(b, low), lift(b, high), lift(a, high)], out / np.linalg.norm(out), density)
            c, d = inner[i], inner[(i + 1) % count]
            for h, edge, sign in ((y1, high, 1), (y0, low, -1)):
                if bevel > 0 and ('+y' if sign > 0 else '-y') not in skip:
                    normal = out / np.linalg.norm(out) + [0, sign, 0]
                    self.polygon(material, [lift(a, edge), lift(b, edge), lift(d, h), lift(c, h)], normal, density)
        if '+y' not in skip:
            self.polygon(material, [lift(p, y1) for p in inner], (0, 1, 0), density)
        if '-y' not in skip:
            self.polygon(material, [lift(p, y0) for p in inner], (0, -1, 0), density)

    def tube(self, material, points, radius, segments=12, bend=None, caps=False, density=1.0):
        """Pipe along a path, with rounded elbows of radius `bend`."""
        path = [np.asarray(p, dtype=float) for p in points]
        path = _round_corners(path, bend if bend is not None else radius * 2.5)
        scale, du, dv = self._start(material)
        lengths = [0.0]
        for a, b in zip(path, path[1:]):
            lengths.append(lengths[-1] + float(np.linalg.norm(b - a)))
        chart = self.chart(lengths[-1], math.tau * radius, density)
        rings, side = [], None
        for i, p in enumerate(path):
            before = path[i] - path[i - 1] if i else path[1] - path[0]
            after = path[i + 1] - path[i] if i + 1 < len(path) else before
            tangent = before / np.linalg.norm(before) + after / np.linalg.norm(after)
            tangent /= np.linalg.norm(tangent)
            if side is None:
                side = _cross(tangent, (0, 1, 0) if abs(tangent[1]) < 0.9 else (1, 0, 0))
            side = side - tangent * (side @ tangent)
            side /= np.linalg.norm(side)
            other = _cross(tangent, side)
            rings.append([
                p + (side * math.cos(a) + other * math.sin(a)) * radius
                for a in (math.tau * k / segments for k in range(segments + 1))
            ])
        around = math.tau * radius
        for i in range(len(path) - 1):
            for k in range(segments):
                corners = [(i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)]
                self.face(
                    material,
                    [rings[m][n] for m, n in corners][::-1],
                    [(lengths[m] * scale + du, n / segments * around * scale + dv) for m, n in corners][::-1],
                    chart,
                    [(lengths[m], n / segments * around) for m, n in corners][::-1],
                )
        if caps:
            for ring, normal in ((rings[0], path[0] - path[1]), (rings[-1], path[-1] - path[-2])):
                self.polygon(material, ring[:-1], normal, density)

    # Everyday industrial parts

    def bolts(self, radius, y, count, size=0.035, material='brushedSteel', first=0):
        """Circle of hexagonal heads on a horizontal face."""
        with self.detail():
            for i in range(count):
                a = math.tau * (i + first) / count
                with self.at(radius * math.cos(a), y, radius * math.sin(a)):
                    self.bolt(size, material)

    def bolt(self, size=0.035, material='brushedSteel'):
        self.lathe(material, [(size, 0), (size * 0.85, size * 0.9), (0, size * 0.9)], 6, density=0.6)

    def flange(self, material, radius, thickness=0.07, bolts=8):
        """Pipe joint around the local Y axis."""
        self.cylinder(material, radius * 1.45, (-thickness, thickness), 20 if radius > 0.25 else 12, 0.012)
        self.bolts(radius * 1.24, thickness, bolts, radius * 0.11)

    def pipe(self, material, points, radius, flanges=True, bend=None):
        """Tube with a joint near each end and around each long straight part."""
        self.tube(material, points, radius, 14 if radius > 0.1 else 8, bend)
        if not flanges:
            return
        for a, b in zip(points, points[1:]):
            a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
            length = float(np.linalg.norm(b - a))
            count = max(1, round(length / 3.2))
            for i in range(count):
                middle = a + (b - a) * (i + 0.5) / count
                with self.along(middle, middle + (b - a) / length):
                    with self.at(pitch=90):
                        self.flange('darkMetal', radius, 0.045, 8 if radius > 0.12 else 6)

    def cable(self, start, end, sag, radius=0.035, material='rubber'):
        start, end = np.asarray(start, dtype=float), np.asarray(end, dtype=float)
        points = [start + (end - start) * t - np.array([0, sag * 4 * t * (1 - t), 0]) for t in np.linspace(0, 1, 13)]
        self.tube(material, points, radius, 6, bend=0, density=0.6)


# Light charts


def pack(charts, size):
    """Places every chart in a square image. Gives their corners in texels, and the density in texels per meter."""
    low, high, best = 1.0, 64.0, None
    while high - low > 0.05:
        density = (low + high) / 2
        dims = [
            (max(1, math.ceil(w * density * d)), max(1, math.ceil(h * density * d))) for w, h, d in charts
        ]
        placed = _shelves(dims, size)
        if placed:
            low, best = density, (placed, dims, density)
        else:
            high = density
    return best


def _shelves(dims, size, padding=1):
    order = sorted(range(len(dims)), key=lambda i: (-min(dims[i]), -max(dims[i])))
    places = [None] * len(dims)
    x = y = shelf = 0
    for i in order:
        w, h = dims[i]
        turned = h > w
        if turned:
            w, h = h, w
        if w + padding > size:
            return None
        if x + w + padding > size:
            x, y, shelf = 0, y + shelf, 0
        if y + h + padding > size:
            return None
        places[i] = (x, y, turned)
        x += w + padding
        shelf = max(shelf, h + padding)
    return places


def light_uvs(mesh, charts, packed, size, border):
    """With a border of 0, charts cover whole texels: what to bake. With 0.5 they stop at the middle of the outer
    texels, so that filtering never reads the neighbors: what to draw."""
    places, dims, _ = packed
    result = np.empty((len(mesh.light), 2))
    for i, ((s, t), chart) in enumerate(zip(mesh.light, mesh.charts)):
        (x, y, turned), (w, h), (width, height, _) = places[chart], dims[chart], charts[chart]
        a = border + min(max(s / width, 0), 1) * (w - border * 2)
        b = border + min(max(t / height, 0), 1) * (h - border * 2)
        result[i] = (x + b, y + a) if turned else (x + a, y + b)
    return result / size


# Mathematics


def _rotation(angle, i, j):
    matrix = np.eye(4)
    matrix[i, i] = matrix[j, j] = math.cos(angle)
    matrix[i, j], matrix[j, i] = -math.sin(angle), math.sin(angle)
    return matrix


def _cross(a, b):
    """Ten times faster than the one of numpy, for single vectors."""
    return np.array([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dtype=float)


def _axes(normal):
    """Horizontal and vertical directions of a face seen from the front."""
    if abs(normal[1]) > 0.7 * np.linalg.norm(normal):
        return np.array([1.0, 0, 0]), np.array([0, 0, -1.0 if normal[1] > 0 else 1.0])
    u = _cross((0, 1, 0), normal)
    u = u / np.linalg.norm(u)
    v = _cross(normal / np.linalg.norm(normal), u)
    return u, v


def _shrink(outline, distance):
    """Moves every edge of a convex polygon inward."""
    center = sum(outline) / len(outline)
    result = []
    for i, p in enumerate(outline):
        lines = []
        for a, b in ((outline[i - 1], p), (p, outline[(i + 1) % len(outline)])):
            normal = np.array([-(b - a)[1], (b - a)[0]]) / np.linalg.norm(b - a)
            if normal @ (center - a) < 0:
                normal = -normal
            lines.append((normal, normal @ a + distance))
        result.append(np.linalg.solve([lines[0][0], lines[1][0]], [lines[0][1], lines[1][1]]))
    return result


def _round_corners(path, radius, steps=5):
    if radius <= 0 or len(path) < 3:
        return path
    result = [path[0]]
    for before, corner, after in zip(path, path[1:], path[2:]):
        a, b = before - corner, after - corner
        reach = min(radius, np.linalg.norm(a) * 0.45, np.linalg.norm(b) * 0.45)
        start, end = corner + a / np.linalg.norm(a) * reach, corner + b / np.linalg.norm(b) * reach
        for i in range(steps + 1):
            t = i / steps
            result.append(start * (1 - t) ** 2 + corner * 2 * t * (1 - t) + end * t**2)
    return [*result, path[-1]]
