"""CRUSHER 63: an ore plant around the machine that ground everything. See arena.py."""

import math

import numpy as np

from arena import Arena, turned
from hall import AMBER

LIGHTMAPS = {'crusher-63': 3072}
ROLLERS = ((-4.4, 3.4), (0, 3.4), (4.4, 3.4))
HEAPS = ((-44, -12), (-3, -19))


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    arena = Arena(
        k, room,
        kinds=lambda x, z: ('furnace', 'pipes', 'transformer') if x < 0 else ('coils', 'pipes', 'transformer'),
        paint=lambda x, z: 'paintRed' if x < -42 else 'paintBlue' if x > 42 else ('paintOchre', 'paintGrey', 'paintBlue', 'paintRed')[int(abs(x)) % 4],
        is_custom=is_machine,
    )
    arena.convert()
    arena.stains((14.6, 8.8, 4.4), 6)
    turned(k, lambda side: machine(k, arena.lights))
    turned(k, lambda side: conveyor(k))
    turned(k, lambda side: [heap(k, x, z) for x, z in HEAPS])
    return arena.lights


def is_machine(brush):
    """Body and rollers of the crusher, belts, heaps of ore."""
    if brush['type'] == 'box':
        x0, y0, z0 = brush['min']
        x1, y1, z1 = brush['max']
        if abs(x0) > 7.11 or abs(x1) > 7.11 or max(abs(z0), abs(z1)) > 6.41 or y1 > 6.41 or y0 < 0:
            return False
        is_body = brush['material'] == 'paintedSteel' and (y0, y1) == (0, 6.4)
        return is_body or (brush['material'] == 'steel' and bool(brush.get('decorative')) and (y0 == 0.9 or round(y1 - y0, 2) == 0.3))
    if brush['type'] == 'ramp':
        return brush['material'] == 'corrugated'
    if brush['type'] != 'cylinder':
        return False
    (x0, y0, z0), (x1, y1, z1) = brush['from'], brush['to']
    is_front = y0 == y1 and x0 == x1 and 5.99 < min(abs(z0), abs(z1)) and max(abs(z0), abs(z1)) < 6.81 and abs(x0) < 6 and 2 < y0 < 5
    is_heap = brush['material'] == 'rust' and y0 in (0, 0.7) and y1 in (0.7, 1.4)
    is_pulley = brush['radius'] == 0.26 and 4 < min(abs(z0), abs(z1)) and max(abs(z0), abs(z1)) < 7.6 and abs(x0) > 8
    return is_front or is_heap or is_pulley


def machine(k, lights):
    """South half: a casing 14 m long, three rollers behind their guards, and the way between both halves."""
    k.box('darkMetal', (-6.95, 6.95), (0, 6.4), (1.75, 5.9), 0, '-y+y')
    # Casing of plates, bolted on frames. The rollers go through it.
    for x0, x1 in ((-7, -6.25), (-2.55, -1.85), (1.85, 2.55), (6.25, 7)):
        k.box('paintOchre', (x0, x1), (0.9, 6.4), (5.88, 6), 0.03, '-z')
    for x, _ in ROLLERS:
        k.box('paintOchre', (x - 1.8, x + 1.8), (5.1, 6.4), (5.88, 6), 0.03, '-z')
        k.box('paintOchre', (x - 1.8, x + 1.8), (0.9, 1.7), (5.88, 6), 0.03, '-z')
        k.box('hazard', (x - 1.75, x + 1.75), (1.42, 1.66), (6, 6.006), 0, '-z')
    for x in (-6.6, -2.2, 2.2, 6.6):
        k.box('oxidizedSteel', (x - 0.25, x + 0.25), (0.9, 6.4), (6.32, 6.4), 0.02, '-z')
        k.box('oxidizedSteel', (x - 0.04, x + 0.04), (0.9, 6.4), (6, 6.34), 0, '-z')
        with k.detail():
            for y in np.arange(1.2, 6.3, 0.55):
                for s in (-0.17, 0.17):
                    with k.at(x + s, y, 6.4, pitch=90):
                        k.bolt(0.03)
    for x, y in ROLLERS:
        roller(k, x, y)
    lights.append(('glow', (-4.4, 5.6, 6.9), (4.4, 5.6, 6.9), AMBER, 9))
    for x in (-4.4, 0, 4.4):
        k.box('darkMetal', (x - 0.9, x + 0.9), (5.62, 5.86), (6, 6.34), 0.03, '-z')
        k.box('lampAmber', (x - 0.8, x + 0.8), (5.59, 5.62), (6.08, 6.26), 0, '+y')
    # Ends, toward the ramps.
    for s in (-1, 1):
        for i in range(3):
            z0 = 1.76 + i * 1.42
            for y0, y1 in ((0.05, 1.86), (2.24, 4.16), (4.54, 6.35)):
                k.box('paintGrey' if (i, y0) == (1, 2.24) else 'paintOchre', (s * 6.96, s * 7), (y0, y1), (z0, z0 + 1.34), 0.02)
        for y in (1.9, 4.2):
            k.box('oxidizedSteel', (s * 7, s * 7.1), (y, y + 0.3), (1.7, 6), 0.015)
            k.box('hazard', (s * 7.1, s * 7.104), (y + 0.05, y + 0.25), (1.8, 5.9), 0)
    # The passage: worn plates, and slots through which the jaws can be seen.
    for i in range(7):
        x = -7 + i * 2
        k.box('oxidizedSteel' if i % 2 else 'rust', (x + 0.02, x + 1.98), (0.02, 3.0), (1.7, 1.78), 0.02, '+z')
        k.box('darkMetal', (x + 0.02, x + 1.98), (3.06, 6.38), (1.7, 1.78), 0.02, '+z')
        for y in (0.55, 2.4):
            k.box('darkMetal', (x + 0.1, x + 1.9), (y, y + 0.12), (1.67, 1.72), 0.01, '+z')
    for x in (-5.6, -2, 2, 5.6):
        # Air tanks and pistons hang above heads.
        k.tube('brushedSteel', [(x, 3.6, 1.55), (x, 4.7, 1.35)], 0.05, 10)
        k.tube('oxidizedSteel', [(x, 4.5, 1.38), (x, 6.2, 1.1)], 0.1, 12, caps=True)


def roller(k, x, y):
    """Toothed drum seen from its end, turning in a heavy ring."""
    with k.at(x, y, 5.9, pitch=90):
        k.lathe('oxidizedSteel', [(1.8, 0), (1.8, 0.16), (1.72, 0.24), (1.62, 0.24), (1.6, 0.05), (1.6, -0.5)], 40)
        k.bolts(1.7, 0.24, 20, 0.045)
        k.lathe('rubber', [(1.6, -0.4), (0, -0.4)], 28)
        k.lathe('rust', [(1.3, -0.4), (1.3, 0.42), (1.2, 0.5), (0.52, 0.5)], 32)
        k.lathe('oxidizedSteel', [(0.52, 0.5), (0.52, 0.66), (0.44, 0.7), (0.4, 0.86), (0.34, 0.9), (0, 0.9)], 24)
        k.bolts(0.95, 0.5, 6, 0.1, 'darkMetal')
        for i in range(12):
            with k.at(yaw=i * 30 + x * 9):
                k.box('brushedSteel', (1.22, 1.52), (-0.3, 0.4), (-0.13, 0.13), 0.06, '-x')
        for i in range(6):
            with k.at(yaw=i * 60 + 30):
                k.box('oxidizedSteel', (0.5, 1.2), (0.46, 0.56), (-0.05, 0.05), 0.02)


def conveyor(k):
    """West belt, on its frame: rubber with ribs, rollers below, a guard rail as low as the collision asks."""
    start, end, z0, z1 = (-27.0, 0.0), (-8.0, 7.0), 4.2, 7.4
    point = lambda t, z, down=0.0: (start[0] + (end[0] - start[0]) * t, start[1] + (end[1] - start[1]) * t - down, z)
    length = math.dist(start, end)
    normal = np.array([-7, 19, 0]) / math.hypot(7, 19)
    count = 10
    for i in range(count):
        a, b = i / count, (i + 1) / count
        k.polygon('rubber', [point(a, z0 + 0.16), point(b, z0 + 0.16), point(b, z1 - 0.16), point(a, z1 - 0.16)], normal)
    ribs = round(length / 0.7)
    for i in range(1, ribs):
        t, step = i / ribs, 0.018
        for z, zz in ((z0 + 0.25, 5.8), (z1 - 0.25, 5.8)):
            k.beam('rubber', point(t, z), point(t + step, zz), 0.07, 0.03, 0.006)
    for z in (z0, z1):
        s = 1 if z == z0 else -1
        k.beam('paintOchre', point(0.004, z + s * 0.08, 0.17), point(1, z + s * 0.08, 0.17), 0.16, 0.36, 0.015)
        for i in range(9):
            # Sheets between the trestles, each one with its own past, and a cleaning hatch in some.
            (x0, y0, _), (x1, y1, _) = point(i / 9, z, 0.3), point((i + 1) / 9, z, 0.3)
            face = z + s * 0.1
            outline = [(x0, 0, face), (x1, 0, face), (x1, y1, face), (x0, max(y0, 0), face)]
            k.polygon(('oxidizedSteel', 'rust', 'paintGrey')[i % 3], outline[:3] if y0 <= 0 else outline, (0, 0, -s))
            for y in np.arange(1.1, y0 - 0.2, 1.1):
                k.box('darkMetal', (x0, x1), (y, y + 0.05), (face - s * 0.03, face), 0, density=0.6)
            if y0 > 2 and i % 2:
                middle = (x0 + x1) / 2
                k.box('darkMetal', (middle - 0.6, middle + 0.6), (0.3, 1.5), (face - s * 0.04, face), 0.015)
                k.box('paintRed', (middle - 0.52, middle + 0.52), (0.38, 1.42), (face - s * 0.06, face), 0.015)
                k.box('brushedSteel', (middle + 0.3, middle + 0.42), (0.75, 1.05), (face - s * 0.085, face), 0.01)
        for i in range(1, 9):
            # Trestles: the space under the belt is closed, as it always was.
            t = i / 9
            x, y, _ = point(t, z)
            if y < 1:
                continue
            k.box('oxidizedSteel', (x - 0.09, x + 0.09), (0, y - 0.3), (z, z + s * 0.09), 0.012, '-y+y')
            k.box('darkMetal', (x - 0.2, x + 0.2), (0, 0.04), (z - s * 0.01, z + s * 0.09), 0.01, '-y')
            if i < 8:
                x1, y1, _ = point(t + 1 / 9, z)
                k.beam('oxidizedSteel', (x, 0.2, z + s * 0.05), (x1, y1 - 0.4, z + s * 0.05), 0.05, 0.07, 0.006)
        for i in range(12):
            t = (i + 0.7) / 12.4
            x, y, _ = point(t, z, 0.34)
            if y > 0.2:
                with k.at(x, y, z - s * 0.03, pitch=90 * s):
                    k.lathe('brushedSteel', [(0.13, 0.1), (0.13, 0.01), (0.05, 0.0), (0, -0.02)], 12)
    with k.at(-8.05, 6.72, z0 + 0.1, pitch=90):
        k.lathe('oxidizedSteel', [(0.26, 0), (0.26, 3.0)], 20)


def heap(k, x, z):
    """Ore under its hopper, inside the two low cylinders that people climb."""
    pick = k.random
    with k.at(x, 0, z):
        k.lathe('rust', [(1.62, 0), (1.3, 0.3), (0.95, 0.62), (0.7, 0.95), (0.35, 1.15), (0, 1.2)], 15)
        # Each ring of blocks stays under the step that carries people there.
        for ring, count, height, largest in ((1.42, 13, 0.16, 0.3), (1.2, 11, 0.4, 0.34), (0.86, 8, 0.72, 0.34), (0.5, 6, 1.0, 0.32), (0.1, 2, 1.12, 0.3)):
            for i in range(count):
                size = pick.uniform(0.55, 1) * largest
                with k.at(yaw=(i + pick.random() * 0.6) * 360 / count):
                    with k.at(ring - size * 0.2, height, 0, pick.uniform(0, 90), pick.uniform(-35, 35), pick.uniform(-35, 35)):
                        k.box(pick.choice(('rust', 'rust', 'oxidizedSteel', 'concreteFrame')), (-size, size), (-size * 0.7, size * 0.7), (-size * 0.85, size * 0.85), size * 0.28, density=0.7)
        # Dust that never settled, and the mouth above.
        k.lathe('oxidizedSteel', [(0.72, 10), (0.76, 10.02), (0.76, 10.12), (0.7, 10.14)], 24)
        for i in range(4):
            with k.at(yaw=i * 90 + 45):
                k.box('oxidizedSteel', (1.44, 1.62), (11.1, 13.05), (-0.06, 0.06), 0.01)
