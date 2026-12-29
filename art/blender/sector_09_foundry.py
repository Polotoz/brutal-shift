"""FOUNDRY of SECTOR 09: a furnace that still burns, its molten metal under the floor, and a casting crane. See hall.py."""

import math

import numpy as np

from hall import (
    AMBER, EAST, NORTH, SOUTH, WARM, WEST, Hall, bulkhead, cabinet, grille, post, stringer, trough, turbine, unit,
)

LIGHT = '#dbe8ec'
# Closer to yellow than the lamps: rust turns any redder light into plain red.
FIRE = '#ffab66'
# Only for the bricks inside the furnace.
EMBERS = '#ff5a12'
MOUTHS = (-3.2, -0.4, 2.4, 5.2)
FACE = 20.5
# The metal leaves the four mouths and runs south under bars.
RUNNER = (21.15, 21.75, -4.2, 16.4)
TRENCHES = [RUNNER, *((FACE, 21.15, z - 0.22, z + 0.22) for z in MOUTHS)]
ALCOVES = [
    # Wall, its plane, place along it, width, bottom, top, what is inside.
    (NORTH, -18, 28.2, 3, 0.35, 2.7, 'pipes'),
    (SOUTH, 18, 28.2, 3, 0.35, 2.7, 'transformer'),
    (WEST, 18, -15.2, 3.4, 0.35, 2.7, 'pipes'),
    # Under the stairs.
    (SOUTH, 2, 24, 2.2, 0.35, 2.7, 'transformer'),
    (EAST, 30, 4.4, 3.6, 6.4, 8.7, 'furnace'),
    (EAST, 30, 13.4, 3.6, 6.4, 8.7, 'pipes'),
]


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    hall = Hall(k, room, 12, ALCOVES, TRENCHES, lambda brush: is_custom(k, brush))
    hall.convert()
    lights = hall.lights
    furnace(k, lights)
    runner(k, lights)
    chimneys(k)
    crane(k, lights)
    heat_shield(k)
    machines(k)
    ceiling(k, lights)
    walls(k, lights)
    hall.stains((11.4, 8.7, 5.4), 7)
    return lights


def is_custom(k, brush):
    if brush['type'] == 'cylinder':
        (x, y, z), radius = brush['from'], brush['radius']
        return (x == 19.2 and radius == 0.55) or (x == 21 and 9 < z < 12)
    if brush['type'] != 'box':
        return False
    (x0, y0, z0), (x1, y1, z1) = brush['min'], brush['max']
    if x0 == 26 and x1 == 26.35:
        post(k, (x0, x1), (z0, z1), 5.6)
        return True
    if x0 == 25.97 or brush['material'] == 'corrugated' or (x0 == 29.9 and y0 == 4.2):
        return True
    # The furnace, its mouths, the crane, the two blocks along the east wall.
    is_furnace = x0 >= 18 and x1 <= 20.85 and y1 <= 5 and z0 >= -4.8 and z1 <= 6.8
    is_crane = y0 >= 10 and y1 <= 11.4 and z0 >= 8.8 and z1 <= 11.8
    is_block = x1 == 29.6 and y0 == 0 and x0 > 27
    return is_furnace or is_crane or is_block


def furnace(k, lights):
    with k.at(FACE, 0, 1, yaw=WEST):
        # Local X goes toward -Z: the mouths are symmetric around the middle.
        centers = (-4.2, -1.4, 1.4, 4.2)
        for x in centers:
            mouth(k, x)
        edges = [-5.4, *(e for x in centers for e in (x - 0.72, x + 0.72)), 5.4]
        for a, b in zip(edges[::2], edges[1::2]):
            plate(k, a, b, 0.03, 2.15)
        for a, b in zip((-5.4, -2.8, 0, 2.8), (-2.8, 0, 2.8, 5.4)):
            plate(k, a, b, 2.15, 3.35)
            plate(k, a, b, 3.35, 4.6)
        for x in centers:
            plate(k, x - 0.72, x + 0.72, 0.03, 0.62)
        # Buckstays hold the plates against the bricks.
        for x in (-5.2, -2.8, 0, 2.8, 5.2):
            for s in (-0.09, 0.07):
                k.box('oxidizedSteel', (x + s, x + s + 0.02), (0, 4.6), (0, 0.05), 0, '-z+y-y')
            k.box('oxidizedSteel', (x - 0.12, x + 0.12), (0, 4.6), (0.045, 0.06), 0.003, '+y-y')
            with k.detail():
                for y in np.arange(0.3, 4.5, 0.6):
                    with k.at(x, y, 0.06, pitch=90):
                        k.bolt(0.03)
        for y in (2.62, 4.2):
            k.box('rust', (-5.4, 5.4), (y, y + 0.16), (0, 0.045), 0.01, '-z')
        # Peepholes above the mouths.
        for x in centers:
            for s in (-0.35, 0.35):
                with k.at(x + s, 3.75, 0, pitch=90):
                    k.lathe('darkMetal', [(0.15, 0), (0.15, 0.04), (0.09, 0.05), (0.08, 0.01)], 14)
                    k.lathe('lampAmber', [(0.08, 0.012), (0, 0.012)], 14)
    # Ends of the furnace.
    for z, yaw in ((-4.4, SOUTH), (6.4, NORTH)):
        with k.at(19.25, 0, z, yaw=yaw):
            for y0, y1 in ((0.03, 1.55), (1.55, 3.1), (3.1, 4.6)):
                plate(k, -1.25, 1.25, y0, y1)
            k.box('hazard', (-0.5, 0.5), (1.2, 1.32), (0, 0.004), 0, '-z')
    # Lid, with ribs that keep it flat.
    k.box('darkMetal', (18, 20.8), (4.6, 4.72), (-4.7, 6.7), 0.02)
    k.box('oxidizedSteel', (18, 20.76), (4.72, 5), (-4.66, 6.66), 0.03, '-y')
    for z in np.arange(-4.2, 6.5, 0.7):
        k.box('darkMetal', (20.74, 20.8), (4.72, 4.97), (z - 0.03, z + 0.03), 0.004)
    for z in MOUTHS:
        lights.append(('glow', (20.95, 1.3, z - 0.4), (20.95, 1.3, z + 0.4), FIRE, 6.5))
        lights.append(('point', (19.4, 1.1, z), None, EMBERS, 5))


def plate(k, x0, x1, y0, y1):
    """Riveted sheet against the bricks."""
    k.box(k.random.choice(('oxidizedSteel', 'darkMetal', 'darkMetal', 'darkMetal')), (x0 + 0.004, x1 - 0.004), (y0 + 0.004, y1 - 0.004), (-0.03, 0), 0.008, '-z')
    with k.detail():
        for y in (y0 + 0.07, y1 - 0.07):
            for x in np.arange(x0 + 0.1, x1 - 0.05, 0.22):
                with k.at(x, y, 0, pitch=90):
                    k.lathe('oxidizedSteel', [(0.018, 0), (0.013, 0.01), (0, 0.012)], 6, density=0.5)


def mouth(k, x):
    """Vaulted tunnel of firebrick, 1.4 m deep, with the fire at its end."""
    half, y0, spring, depth = 0.6, 0.72, 1.35, 1.5
    arch = [(half * math.cos(a), spring + half * 0.9 * math.sin(a)) for a in np.linspace(0, math.pi, 9)]
    outline = [(half, y0), *arch, (-half, y0)]
    with k.at(x):
        for (a, b), (c, d) in zip(outline, outline[1:]):
            inward = np.array([-(d - b), c - a, 0])
            inward = inward if inward @ [-(a + c) / 2, 1.2 - (b + d) / 2, 0] > 0 else -inward
            k.polygon('concreteCracked', [(a, b, 0.045), (c, d, 0.045), (c, d, -depth), (a, b, -depth)], inward)
        k.polygon('concreteCracked', [(-half, y0, -0.045), (half, y0, -0.045), (half, y0, -depth), (-half, y0, -depth)], (0, 1, 0))
        k.polygon('concreteCracked', [(p, q, -depth) for p, q in outline], (0, 0, 1))
        # Burning bed, broken by slag.
        k.polygon('lampAmber', [(-half, y0 + 0.05, -0.35), (half, y0 + 0.05, -0.35), (half, y0 + 0.22, -depth), (-half, y0 + 0.22, -depth)], (0, 1, 0.1))
        for _ in range(16):
            a, z, size = k.random.uniform(-0.5, 0.5), k.random.uniform(-1.4, -0.35), k.random.uniform(0.07, 0.16)
            with k.at(a, y0 + 0.02 + (-z - 0.35) * 0.15, z, yaw=k.random.uniform(0, 90), roll=k.random.uniform(-15, 15)):
                k.box('concreteCracked', (-size, size), (0, size * 0.9), (-size * 0.8, size * 0.8), 0.03, '-y')
        # Cast frame around the opening.
        k.box('darkMetal', (-0.72, 0.72), (y0 - 0.1, y0), (-0.06, 0.06), 0.015)
        for s in (-1, 1):
            k.box('darkMetal', (s * (half + 0.004), s * 0.72), (y0, 2.15), (-0.06, 0.05), 0.012)
            k.box('brushedSteel', (s * 0.66 - 0.02, s * 0.66 + 0.02), (y0, 3.3), (0.05, 0.075), 0.004, '-z')
        # One plate above the arch, cut in convex pieces.
        chart = k.chart(2 * half, 2.15 - spring)
        scale, du, dv = k._start('darkMetal')
        for (a, b), (c, d) in zip(arch, arch[1:]):
            corners = [(a, 2.15), (c, 2.15), (c, d), (a, b)]
            flat = [(p + half, q - spring) for p, q in corners]
            k.face('darkMetal', [(p, q, 0.045) for p, q in corners], [(u * scale + du, v * scale + dv) for u, v in flat], chart, flat)
        # Guillotine door, lifted, on its chains.
        k.box('paintRed', (-0.62, 0.62), (2.2, 3.05), (0.004, 0.065), 0.015)
        for y in (2.36, 2.62, 2.88):
            k.box('oxidizedSteel', (-0.6, 0.6), (y - 0.03, y + 0.03), (0.06, 0.085), 0.006, '-z')
        for s in (-0.4, 0.4):
            k.tube('oxidizedSteel', [(s, 3.05, 0.05), (s, 4.55, 0.05)], 0.018, 6, density=0.6)
        for i in range(1, 4):
            k.tube('oxidizedSteel', [(-half + i * 0.3, y0, 0.0), (-half + i * 0.3, spring + 0.42, 0.0)], 0.022, 6)


def runner(k, lights):
    """Molten metal under a crust that cracks."""
    x0, x1, z0, z1 = RUNNER
    depth = 0.42
    for a, b, c, d in TRENCHES:
        level = -0.12
        k.polygon('lampAmber', [(a, level, c), (b, level, c), (b, level, d), (a, level, d)], (0, 1, 0))
    for x, normal in ((x0, 1), (x1, -1)):
        k.polygon('concreteCracked', [(x, 0, z0), (x, 0, z1), (x, -depth, z1), (x, -depth, z0)], (normal, 0, 0))
        k.box('darkMetal', (x - 0.06 * (normal > 0), x + 0.06 * (normal < 0)), (0, 0.006), (z0 - 0.06, z1 + 0.06), 0, '-y')
    for z, normal in ((z0, 1), (z1, -1)):
        k.polygon('concreteCracked', [(x0, 0, z), (x1, 0, z), (x1, -depth, z), (x0, -depth, z)], (0, 0, normal))
        k.box('darkMetal', (x0, x1), (0, 0.006), (z - 0.06 * (normal > 0), z + 0.06 * (normal < 0)), 0, '-y')
    z = z0
    while z < z1:
        long = k.random.uniform(0.3, 0.8)
        a, b = x0 + k.random.uniform(0.02, 0.2), x1 - k.random.uniform(0.02, 0.2)
        cut = k.random.uniform(-0.12, 0.12)
        corners = [(a, -0.115, z + 0.02), (b, -0.115, z + 0.02 + cut), (b, -0.115, min(z + long, z1) - 0.1), (a, -0.115, min(z + long, z1) - 0.1 + cut)]
        k.polygon('concreteCracked', corners, (0, 1, 0))
        z += long
    grille(k, (x0, x1), (z0, z1))
    for z in MOUTHS:
        for s in (-1, 1):
            k.polygon('concreteCracked', [(FACE, 0, z + s * 0.22), (x0, 0, z + s * 0.22), (x0, -depth, z + s * 0.22), (FACE, -depth, z + s * 0.22)], (0, 0, -s))
        grille(k, (FACE, x0), (z - 0.22, z + 0.22))
    for z in np.arange(z0 + 0.8, z1, 1.45):
        lights.append(('point', ((x0 + x1) / 2, 0.45, z), None, FIRE, 0.75))


def chimneys(k):
    for z in (-3.5, 3.4, 5.4):
        with k.at(19.2, 0, z):
            k.lathe('oxidizedSteel', [(0.55, 5), (0.55, 12)], 24)
            for y in (5, 6.9, 8.8, 10.7):
                k.lathe('darkMetal', [(0.55, y), (0.6, y), (0.6, y + 0.14), (0.55, y + 0.14)], 24)
                k.bolts(0.58, y + 0.14, 14, 0.018)
            # Clean-out hatch, still glowing at its edge.
            with k.at(yaw=0):
                k.box('lampAmber', (0.5, 0.558), (5.42, 5.98), (-0.2, 0.2), 0, '-x')
                k.box('darkMetal', (0.52, 0.585), (5.45, 5.95), (-0.17, 0.17), 0.012, '-x')
                k.box('brushedSteel', (0.58, 0.61), (5.66, 5.72), (-0.1, 0.02), 0.005, '-x')
        k.beam('oxidizedSteel', (18, 7.9, z), (18.7, 7.9, z), 0.12, 0.12)
    # Hot air main behind them.
    k.pipe('oxidizedSteel', [(18, 7.2, -6), (18.36, 7.2, -6), (18.36, 7.2, 6.6), (18.36, 11.95, 6.6)], 0.24)
    k.pipe('copper', [(18, 6.7, -5.8), (18.14, 6.7, -5.8), (18.14, 6.7, 6.3), (18, 6.7, 6.3)], 0.06)


def crane(k, lights):
    # Runways along both walls.
    for x in (18.22, 29.78):
        k.box('oxidizedSteel', (x - 0.2, x + 0.2), (10.3, 10.36), (-17.9, 17.9), 0.006, '-z+z')
        k.box('oxidizedSteel', (x - 0.03, x + 0.03), (9.98, 10.3), (-17.9, 17.9), 0, '-z+z')
        k.box('oxidizedSteel', (x - 0.16, x + 0.16), (9.92, 9.98), (-17.9, 17.9), 0.006, '-z+z')
        for z in np.arange(-16.2, 17, 3.6):
            k.box('darkMetal', (x - 0.2, x + 0.2), (9.7, 9.92), (z - 0.18, z + 0.18), 0.02)
    for z in (9.3, 11.3):
        k.box('paintOchre', (18.1, 29.9), (10.46, 11.14), (z - 0.22, z + 0.22), 0.02, '-x+x')
        for y0, y1 in ((10.4, 10.46), (11.14, 11.2)):
            k.box('paintOchre', (18.1, 29.9), (y0, y1), (z - 0.3, z + 0.3), 0.01, '-x+x')
        for x in np.arange(18.9, 29.8, 1.1):
            for s in (-1, 1):
                k.box('paintOchre', (x - 0.02, x + 0.02), (10.46, 11.14), sorted((z + s * 0.22, z + s * 0.29)), 0)
        k.box('brushedSteel', (18.1, 29.9), (11.2, 11.25), (z - 0.04, z + 0.04), 0.008, '-x+x')
        for x in (18.45, 29.55):
            k.box('hazard', (x - 0.3, x + 0.3), (10.5, 11.1), (z - 0.232, z + 0.232), 0)
    with k.at(21, 0, 10.3):
        # Trolley.
        for s in (-1, 1):
            k.box('darkMetal', (-1, 1), (11.2, 11.38), (s * 1.0 - 0.12, s * 1.0 + 0.12), 0.02)
            for x in (-0.7, 0.7):
                with k.at(x, 11.27, s * 1.0, pitch=90):
                    k.cylinder('brushedSteel', 0.1, (-0.17, 0.17), 14)
        k.box('darkMetal', (-0.95, 0.95), (10.12, 10.2), (-0.62, 0.62), 0.015)
        with k.at(0, 10.62, 0, pitch=90):
            k.cylinder('oxidizedSteel', 0.34, (-0.6, 0.6), 24)
            for y in np.arange(-0.5, 0.55, 0.1):
                k.torus('brushedSteel', 0.345, 0.03, y, 24, 6)
        k.box('paintRed', (0.5, 0.95), (10.2, 10.72), (-0.3, 0.3), 0.04)
        for j in range(5):
            k.box('darkMetal', (0.52, 0.93), (10.72, 10.75), (-0.24 + j * 0.11, -0.2 + j * 0.11), 0)
        # Cables, then the beam and the arms that hold the ladle.
        for z in (-0.35, 0.35):
            for x in (-0.05, 0.05):
                k.tube('brushedSteel', [(x, 9.5, z), (x, 10.3, z)], 0.018, 6)
        k.box('paintOchre', (-0.14, 0.14), (9.2, 9.55), (-1.28, 1.28), 0.03)
        for s in (-1, 1):
            k.box('hazard', (-0.143, 0.143), (9.23, 9.52), sorted((s * 0.95, s * 1.2)), 0)
            k.box('oxidizedSteel', (-0.1, 0.1), (7.35, 9.3), sorted((s * 1.16, s * 1.24)), 0.012)
            with k.at(0, 7.55, s * 1.1, pitch=90):
                k.cylinder('brushedSteel', 0.12, (-0.18, 0.18), 16)
        # Ladle: steel shell, brick lining, metal.
        k.lathe('oxidizedSteel', [(0, 6.4), (0.7, 6.4), (0.84, 6.48)], 32, is_cap=True)
        k.lathe('oxidizedSteel', [(0.84, 6.48), (1.02, 8.16), (1.1, 8.18), (1.1, 8.3), (0.92, 8.3)], 32)
        k.lathe('concreteCracked', [(0.92, 8.3), (0.88, 8.08)], 32)
        k.lathe('lampAmber', [(0.89, 8.12), (0, 8.12)], 32)
        for y, r in ((6.72, 0.88), (7.35, 0.945), (7.75, 0.99)):
            k.lathe('darkMetal', [(r - 0.03, y), (r + 0.05, y), (r + 0.06, y + 0.12), (r - 0.02, y + 0.12)], 32)
            k.bolts(r + 0.02, y + 0.12, 20, 0.02)
        for i in range(8):
            with k.at(yaw=i * 45 + 22.5):
                k.beam('darkMetal', (0.86, 6.5, 0), (1.035, 8.16, 0), 0.05, 0.05, 0.006)
        # Metal frozen on the lip.
        for i in range(5):
            with k.at(yaw=-20 + i * 9):
                k.tube('lampAmber' if i in (1, 3) else 'concreteCracked', [(1.1, 8.28, 0), (1.09, 8.28 - 0.25 - 0.17 * (i % 3), 0)], 0.035, 6)
    lights.append(('point', (21, 8.9, 10.3), None, FIRE, 13))


def heat_shield(k):
    """Corrugated sheets, 5 cm deep, where the wall stops people."""
    top, wave = 4.2, 0.24
    profile = [(0, 0), (0.09, 0), (0.12, 0.04), (0.21, 0.04), (0.24, 0)]
    sheets = np.linspace(-17.9, 17.9, 13)
    for index, (start, end) in enumerate(zip(sheets, sheets[1:])):
        material = ('paintGrey', 'paintGrey', 'oxidizedSteel')[index % 3]
        count = round((end - start) / wave)
        step = (end - start) / count
        width = end - start
        chart = k.chart(width, top)
        scale, du, dv = k._start(material)
        for i in range(count):
            for (a, d0), (b, d1) in zip(profile, profile[1:]):
                p, q = start + (i + a / wave) * step, start + (i + b / wave) * step
                corners = [(p, 0.02, d0), (p, top, d0), (q, top, d1), (q, 0.02, d1)]
                points = [(30 - 0.004 - d, y, z) for z, y, d in corners]
                flat = [(z - start, y) for z, y, _ in corners]
                k.face(material, points[::-1], [(u * scale + du, v * scale + dv) for u, v in flat][::-1], chart, flat[::-1])
        for y in (0.5, 2.2, 3.8):
            k.box('darkMetal', (29.94, 29.958), (y, y + 0.05), (start, end), 0, '+x-z+z')
    k.box('darkMetal', (29.9, 30), (top, top + 0.1), (-17.9, 17.9), 0.01, '+x-z+z')
    k.box('darkMetal', (29.93, 30), (0, 0.14), (-17.9, 17.9), 0.01, '+x-z+z-y')


def machines(k):
    # Hydraulics of the crane.
    unit(k, (27.4, 29.6), (0, 2.4), (7, 12), 'paintOchre', (EAST, SOUTH, NORTH))
    for z, r, material in ((7.8, 0.12, 'oxidizedSteel'), (8.3, 0.07, 'copper'), (10.9, 0.16, 'rust')):
        k.pipe(material, [(29.2, 2.4, z), (29.2, 5.55, z)], r)
        with k.at(29.2, 2.4, z):
            k.cylinder('darkMetal', r * 1.7, (0, 0.06), 16)
    # Ingots cooling on a pallet.
    k.box('darkMetal', (28, 29.6), (0, 0.12), (-3, -0.6), 0.015, '-y')
    for layer in range(3):
        y0, y1 = 0.12 + layer * 0.36, 0.12 + (layer + 1) * 0.36
        k.box('lampRed', (28.06, 29.54), (y0 + 0.02, y1 - 0.03), (-2.94, -0.66), 0, '-y+y')
        for i in range(5 if layer % 2 else 3):
            if layer % 2:
                a = -3 + i * 0.48
                k.box('oxidizedSteel', (28, 29.6), (y0 + 0.015, y1), (a + 0.012, a + 0.468), 0.04)
            else:
                a = 28 + i * 1.6 / 3
                k.box('rust', (a + 0.012, a + 0.521), (y0 + 0.015, y1), (-3, -0.6), 0.04)
    cabinet(k, WEST, 18, 14.6)


def ceiling(k, lights):
    for z in np.arange(-15.75, 16, 4.5):
        k.box('concreteFrame', (18, 30), (11.55, 12), (z - 0.3, z + 0.3), 0.05, '+y-x+x')
    for z0 in (-10, 5):
        for z in (z0 - 1.75, z0 + 1.75):
            trough(k, 24, 11.45, z, 3.2, 0)
        lights.append(('strip', (24, 11.3, z0 - 3.5), (24, 11.3, z0 + 3.5), LIGHT, 105))
    # Extraction duct over the gallery.
    x, reach = 28.3, (-17.9, 7.6)
    k.box('paintGrey', (x - 0.55, x + 0.55), (10.75, 11.5), reach, 0.03, '-z')
    for z in np.arange(-16.8, 7.5, 2.4):
        k.box('oxidizedSteel', (x - 0.62, x + 0.62), (10.68, 11.57), (z - 0.05, z + 0.05), 0.01)
        for s in (-0.5, 0.5):
            k.tube('darkMetal', [(x + s, 11.5, z), (x + s, 12, z)], 0.02, 5)
    for z in (-13, -5.5, 2):
        k.box('darkMetal', (x - 0.4, x + 0.4), (10.68, 10.75), (z - 0.8, z + 0.8), 0.01, '+y')
        for j in range(7):
            with k.at(x - 0.33 + j * 0.11, 10.67, z, roll=40):
                k.box('brushedSteel', (-0.006, 0.006), (-0.03, 0.03), (-0.74, 0.74), 0)


def walls(k, lights):
    for z, yaw, lamp in ((-18, NORTH, 'lampAmber'), (18, SOUTH, 'lampAmber')):
        with k.at(22.6, 8.2, z, yaw=yaw):
            turbine(k, lamp)
        inward = -math.copysign(1, z)
        lights.append(('spot', (22.6, 8.2, z + inward * 0.8), (23, 2, z + inward * 13), AMBER, 45))
    for z in (-12, 4):
        bulkhead(k, lights, 29.95, 3.6, z, EAST, 'lampAmber', AMBER, 9)
    for z in (-15.6, 9.5):
        bulkhead(k, lights, 18, 4.4 if z < 0 else 4.95, z, WEST, 'lampWarm', WARM, 6)
    # Below the gallery: cable tray, conduits, braces.
    k.box('darkMetal', (28.9, 29.4), (5.02, 5.05), (-17.9, 17.9), 0)
    for i, r in enumerate((0.05, 0.03, 0.045, 0.03)):
        k.tube('rubber', [(28.98 + i * 0.1, 5.05 + r, -17.9), (28.98 + i * 0.1, 5.05 + r, 17.9)], r, 6, density=0.5)
    for z in (-15, -9, -3, 14.5):
        k.beam('oxidizedSteel', (26.3, 4.5, z), (27.3, 5.5, z), 0.09, 0.09)
        k.box('oxidizedSteel', (26.2, 30), (5.34, 5.52), (z - 0.06, z + 0.06), 0.008, '+x')
    for x in (22.485, 25.515):
        stringer(k, x, (0, 12), (6, 2))
    # Ladder to the crane.
    for z in (-5.35, -4.95):
        k.box('paintOchre', (18.1, 18.15), (5.05, 9.9), (z - 0.025, z + 0.025), 0.005)
    for y in np.arange(5.2, 9.9, 0.32):
        k.tube('paintOchre', [(18.125, y, -5.35), (18.125, y, -4.95)], 0.014, 6, density=0.5)
    for y in (5.4, 7.6, 9.6):
        for z in (-5.35, -4.95):
            k.box('paintOchre', (18, 18.1), (y, y + 0.05), (z - 0.02, z + 0.02), 0)
