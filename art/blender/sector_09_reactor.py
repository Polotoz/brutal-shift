"""Central reactor chamber of SECTOR 09: what is drawn instead of the brushes of the map. See hall.py."""

import math

import numpy as np

from hall import AMBER, COLD, EAST, NORTH, RED, SOUTH, WARM, WEST, Hall, bulkhead, low_fixture, stain, trough, turbine, unit

PILLAR = 12.4
ALCOVES = [
    # Wall, its plane, place along it, width, bottom, top, what is inside.
    (SOUTH, 18, -2.35, 3.7, 0.35, 2.7, 'transformer'),
    (SOUTH, 18, 2.35, 3.7, 0.35, 2.7, 'transformer'),
    (NORTH, -18, -8.6, 5, 0.35, 2.7, 'pipes'),
    (NORTH, -18, 8.6, 5, 0.35, 2.7, 'pipes'),
    (EAST, 16, -4.1, 3.4, 0.35, 2.15, 'furnace'),
    (EAST, 16, 4.1, 3.4, 0.35, 2.15, 'furnace'),
    (WEST, -16, -4.4, 3.2, 0.35, 2.15, 'pipes'),
    (WEST, -16, 3.4, 4.6, 0.35, 2.15, 'pipes'),
    # Around the pit.
    (WEST, -14, -11.4, 3, -4.65, -2.5, 'pipes'),
    (WEST, -14, 11, 3.2, -4.65, -2.5, 'coils'),
    (EAST, 14, -11.6, 3, -4.65, -2.5, 'transformer'),
    (EAST, 14, -1.8, 3.2, -4.65, -2.5, 'furnace'),
    (EAST, 14, 11.4, 3.2, -4.65, -2.5, 'pipes'),
    (SOUTH, 14, -9.8, 4.4, -4.65, -2.5, 'transformer'),
    (SOUTH, 14, 0, 2.8, -4.65, -2.5, 'pipes'),
    (NORTH, -14, -8, 5, -4.65, -2.5, 'coils'),
    (NORTH, -14, 8, 5, -4.65, -2.5, 'pipes'),
]


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    hall = Hall(k, room, 18, ALCOVES, is_custom=lambda brush: model(k, brush))
    hall.convert()
    lights = hall.lights
    core(k)
    for x in (-PILLAR, PILLAR):
        for z in (-PILLAR, PILLAR):
            pillar(k, x, z)
    ceiling(k, lights)
    ventilation(k, lights)
    cover(k, (-15.8, -13.4), (-2.4, 0), 'paintGrey', 1)
    cover(k, (13.4, 15.8), (-0.6, 1.8), 'paintRed', -1)
    under_the_walkway(k)
    pit(k, lights)
    jump_pad(k)
    lamps(k, lights)
    stains(k)
    return lights


def model(k, brush):
    """The reactor, its platform, the pillars and the two blocks used as cover."""
    if brush['type'] == 'prism' and brush['material'] == 'grate':
        deck_ring(k, brush)
        return True
    if brush['type'] == 'box':
        # See cover().
        z = (brush['min'][2] + brush['max'][2]) / 2
        if brush['max'][1] in (-3.4, -3.2) and brush['min'][1] == -5:
            machine(k, *zip(brush['min'], brush['max']))
            return True
        return brush['material'] == 'concreteDark' and brush['max'][1] == 1.1 and abs(z) < 2
    if brush['type'] != 'cylinder':
        return False
    (x, _, z), radius = brush['from'], brush['radius']
    from_axis = math.hypot(x, z)
    if x == 12 and radius == 0.6:
        motor(k, x, z)
        return True
    if abs(x) == 10.5 and abs(z) == 10.5:
        if radius == 0.75:
            low_pillar(k, x, z)
        return True
    return from_axis < 0.01 or (abs(x) == PILLAR and abs(z) == PILLAR) or (from_axis < 3.1 and radius < 0.21)


def deck_ring(k, brush):
    """One eighth of the platform around the reactor."""
    points = [np.array(p) for p in brush['points']]
    y0, y1 = brush['y0'], brush['y1']
    points.sort(key=np.linalg.norm)
    inner, outer = points[:2], points[2:]
    if np.linalg.norm(inner[0] - outer[0]) > np.linalg.norm(inner[0] - outer[1]):
        outer.reverse()
    lift = lambda p, y: (p[0], y, p[1])
    k.polygon('grating', [lift(p, y1 - 0.006) for p in (inner[0], outer[0], outer[1], inner[1])], (0, 1, 0))
    k.polygon('grating', [lift(p, y1 - 0.05) for p in (inner[0], outer[0], outer[1], inner[1])], (0, -1, 0))
    k.beam('darkMetal', lift(inner[0], y1 - 0.05), lift(outer[0], y1 - 0.05), 0.14, 0.1)
    k.beam('oxidizedSteel', lift(inner[0], y0 - 0.05), lift(outer[0], y0 + 0.02), 0.09, 0.42)
    middle = [(a + b) / 2 for a, b in ((inner[0], outer[0]), (inner[1], outer[1]))]
    k.beam('darkMetal', lift(middle[0], y1 - 0.05), lift(middle[1], y1 - 0.05), 0.1, 0.09)
    k.beam('oxidizedSteel', lift(middle[0], y0 + 0.05), lift(middle[1], y0 + 0.05), 0.07, 0.24)
    # Edge beam.
    k.beam('darkMetal', lift(outer[0] * 0.985, y1 - 0.14), lift(outer[1] * 0.985, y1 - 0.14), 0.12, 0.27)


# Reactor


def core(k):
    """Steel column hanging between floor and ceiling around two windows onto the reaction."""
    shaft(k)
    window(k, 0.8, 4.8, 2.95, 8, 7)
    collar(k)
    body(k)
    window(k, 11.6, 14, 2.95, 8, 4)
    crown(k)


def shaft(k):
    k.lathe('darkMetal', [(2.72, -18), (2.72, 0.2)], 48)
    for i in range(16):
        with k.at(yaw=i * 22.5):
            k.box('oxidizedSteel' if i % 2 else 'darkMetal', (2.6, 3), (-17.6, 0.18), (-0.13, 0.13), 0.02, '-x')
            if i % 4 == 0:
                for z in (0.42, 0.62):
                    k.tube('rust' if z > 0.5 else 'brushedSteel', [(2.86, -17.6, z), (2.86, 0.1, z)], 0.075, 8)
    for y in (-15, -12, -8, -4, -1.6):
        k.lathe('rust', [(2.7, y), (3.2, y), (3.25, y + 0.05), (3.25, y + 0.3), (3.2, y + 0.35), (2.7, y + 0.35)], 48)
        k.bolts(3.1, y + 0.35, 40, 0.04)
        with k.detail():
            for i in range(20):
                with k.at(yaw=i * 18):
                    k.box('darkMetal', (3.24, 3.29), (y + 0.08, y + 0.27), (-0.12, 0.12), 0.01, '-x')
    # Base plate.
    k.lathe('hazard', [(3.02, 0.24), (3.38, 0.24), (3.4, 0.26), (3.4, 0.64)], 48)
    k.lathe('brushedSteel', [(3.4, 0.64), (3.4, 0.72), (3.32, 0.8), (2.1, 0.8)], 48)
    k.lathe('darkMetal', [(2.72, 0.2), (3.4, 0.2), (3.4, 0.24)], 48)
    k.bolts(3.2, 0.8, 32, 0.05)


def window(k, y0, y1, radius, posts, coils):
    """Cage around the reaction, whose light comes from the game (`core` effect)."""
    height = y1 - y0
    for i in range(posts):
        with k.at(yaw=(i + 0.5) * 360 / posts):
            k.box('darkMetal', (radius - 0.16, radius + 0.16), (y0, y1), (-0.17, 0.17), 0.03)
            k.box('brushedSteel', (radius + 0.13, radius + 0.19), (y0 + 0.12, y1 - 0.12), (-0.07, 0.07), 0.015, '-x')
            for y in (y0, y1 - 0.34):
                k.box('oxidizedSteel', (radius - 0.24, radius + 0.24), (y, y + 0.34), (-0.27, 0.27), 0.04)
            with k.detail():
                for y in (y0 + 0.17, y1 - 0.17):
                    for z in (-0.17, 0.17):
                        with k.at(radius + 0.24, y, z, roll=-90):
                            k.bolt(0.045)
    for i in range(coils):
        y = y0 + height * (i + 0.5) / coils
        k.torus('copper', 2.52, 0.075, y, 36, 6)
    # Field plates above and below the reaction.
    k.lathe('brushedSteel', [(2.62, y0 + 0.02), (2.3, y0 + 0.16), (1.2, y0 + 0.22)], 48)
    k.lathe('brushedSteel', [(1.2, y1 - 0.22), (2.3, y1 - 0.16), (2.62, y1 - 0.02)], 48)
    step = 360 / posts
    for i in range(posts):
        with k.at(yaw=i * step):
            angles = np.radians(np.linspace(-step / 2 + 3.6, step / 2 - 3.6, 6))
            for a, b in zip(angles, angles[1:]):
                points = [(2.78 * math.cos(t), y, 2.78 * math.sin(t)) for t, y in ((a, y0), (b, y0), (b, y1), (a, y1))][::-1]
                u = lambda t: 2.78 * t / 1.4 + i * 0.37
                k.face('glass', points, [(u(a), y1 / 2.4), (u(b), y1 / 2.4), (u(b), y0 / 2.4), (u(a), y0 / 2.4)], 0, [(0, 0)] * 4, 'glass')


def collar(k):
    k.lathe('paintOchre', [(2.6, 4.8), (3.32, 4.8), (3.4, 4.88), (3.4, 5.32), (3.32, 5.4), (2.6, 5.4)], 48)
    for i in range(16):
        with k.at(yaw=i * 22.5 + 11.25):
            k.box('darkMetal', (3.36, 3.56), (4.86, 5.34), (-0.16, 0.16), 0.03, '-x')
            with k.detail():
                k.tube('brushedSteel', [(3.62, 4.95, 0), (3.62, 5.25, 0)], 0.035, 8, caps=True)
    for i in range(8):
        with k.at(yaw=-(i + 0.5) * 45):
            # Struts carrying the platform, with a hydraulic jack beside each.
            k.beam('oxidizedSteel', (3.1, 3.95, 0), (5.7, 5.5, 0), 0.24, 0.07)
            k.beam('oxidizedSteel', (3.1, 3.95, 0), (5.7, 5.5, 0), 0.06, 0.26)
            k.tube('brushedSteel', [(3.2, 4.45, 0.24), (4.5, 5.4, 0.24)], 0.045, 8)
            k.tube('paintRed', [(3.2, 4.45, 0.24), (3.95, 5, 0.24)], 0.08, 10, caps=True)


def body(k):
    k.lathe('darkMetal', [(2.78, 5.4), (2.78, 11)], 48)
    for i in range(8):
        with k.at(yaw=i * 45):
            k.box('oxidizedSteel', (2.7, 3.12), (5.5, 11), (-0.2, 0.2), 0.035, '-x-y+y')
        with k.at(yaw=i * 45 + 22.5):
            panel_kind = i % 4
            k.box('paintGrey' if panel_kind else 'paintRed', (2.7, 2.98), (6.15, 7.5), (-0.72, 0.72), 0.03, '-x')
            k.box('oxidizedSteel', (2.7, 2.96), (9.6, 10.8), (-0.75, 0.75), 0.03, '-x')
            if panel_kind == 1:
                for j in range(9):
                    with k.at(2.98, 6.3 + j * 0.13, 0, roll=-35):
                        k.box('darkMetal', (-0.02, 0.05), (0, 0.02), (-0.6, 0.6), 0)
            elif panel_kind == 2:
                gauges(k)
            elif panel_kind == 3:
                valve(k)
            else:
                with k.detail():
                    for y in (6.35, 7.3):
                        for z in (-0.6, -0.2, 0.2, 0.6):
                            with k.at(2.98, y, z, roll=-90):
                                k.bolt(0.035)
            # Heat exchanger fins between the two straps.
            for j in range(11):
                k.box('brushedSteel', (2.7, 2.95), (8.02, 9.08), (-0.66 + j * 0.125, -0.63 + j * 0.125), 0, '-x')
    for y in (7.6, 9.2):
        k.lathe('rust', [(2.75, y), (3.2, y), (3.25, y + 0.04), (3.25, y + 0.26), (3.2, y + 0.3), (2.75, y + 0.3)], 48)
        k.bolts(3.14, y + 0.3, 40, 0.035)
    k.lathe('hazard', [(3.02, 6.012), (3.36, 6.012)][::-1], 48)
    k.lathe('paintOchre', [(2.75, 11), (3.42, 11), (3.5, 11.08), (3.5, 11.52), (3.42, 11.6), (2.75, 11.6)], 48)
    k.lathe('paintOchre', [(2.75, 14), (3.42, 14), (3.5, 14.08), (3.5, 14.52), (3.42, 14.6), (2.75, 14.6)], 48)


def gauges(k):
    for z in (-0.45, 0, 0.45):
        with k.at(2.98, 7.02, z, roll=-90):
            k.lathe('brushedSteel', [(0.16, 0), (0.16, 0.05), (0.13, 0.06), (0.12, 0.03), (0, 0.03)], 18)
        k.box('lampAmber' if z else 'lampRed', (2.98, 3.0), (6.98, 7.0), (z - 0.05, z + 0.06), 0)
    k.box('darkMetal', (2.98, 3.03), (6.3, 6.7), (-0.6, 0.6), 0.01, '-x')
    for j in range(8):
        k.box('lampAmber' if j % 3 else 'lampRed', (3.03, 3.045), (6.46, 6.52), (-0.5 + j * 0.13, -0.44 + j * 0.13), 0, '-x')


def valve(k):
    k.tube('rust', [(2.96, 6.25, -0.4), (2.96, 7.4, -0.4)], 0.09, 10)
    k.tube('rust', [(2.96, 6.25, 0.4), (2.96, 7.4, 0.4)], 0.09, 10)
    with k.at(3.04, 6.85, 0, roll=-90):
        k.torus('paintRed', 0.22, 0.025, 0.06, 24, 8)
        k.cylinder('darkMetal', 0.05, (0, 0.08), 10)
        for a in (0, 60, 120):
            with k.at(yaw=a):
                k.box('paintRed', (-0.21, 0.21), (0.045, 0.07), (-0.015, 0.015), 0)


def crown(k):
    """Exhaust manifold: eight ducts leave for the concrete frame."""
    k.lathe('darkMetal', [(2.75, 14.6), (2.95, 14.7), (2.95, 18)], 48)
    for i in range(16):
        with k.at(yaw=i * 22.5 + 11.25):
            k.box('oxidizedSteel', (2.9, 3.1), (14.65, 18), (-0.1, 0.1), 0.02, '-x+y')
    for i in range(8):
        with k.at(yaw=i * 45):
            reach = 11.4 if i % 2 == 0 else 15.2
            path = [(2.7, 15.7, 0), (5.2, 15.7, 0), (6.1, 16.5, 0), (reach, 16.5, 0)]
            if i % 2 == 0:
                path[-1] = (reach, 15.4, 0)
                path.insert(-1, (9.8, 16.5, 0))
            k.tube('oxidizedSteel' if i % 2 else 'rust', path, 0.52, 20, 0.8)
            for x in (3.1, 4.7):
                with k.at(x, 15.7, 0, roll=-90):
                    k.flange('darkMetal', 0.52, 0.06, 14)
            for x in (6.9, 9.0) + ((12.5,) if i % 2 else ()):
                with k.at(x, 16.5, 0, roll=-90):
                    k.cylinder('darkMetal', 0.6, (-0.06, 0.06), 20, 0.015)
                k.tube('darkMetal', [(x, 17.1, 0), (x, 18, 0)], 0.03, 6)
    for i in range(8):
        a, b = math.radians(i * 45 + 10), math.radians(i * 45 + 14)
        k.cable((3.4 * math.cos(a), 14.3, 3.4 * math.sin(a)), (11.4 * math.cos(b), 14.8, 11.4 * math.sin(b)), 1.3, 0.04)
        k.cable((3.4 * math.cos(b), 14.3, 3.4 * math.sin(b)), (11.4 * math.cos(b), 14.9, 11.4 * math.sin(b)), 0.9, 0.03)
    # Rods holding the platform.
    for i in range(8):
        with k.at(yaw=-(i + 0.5) * 45):
            k.tube('brushedSteel', [(5.95, 6, 0), (5.95, 16, 0)], 0.035, 8)
            k.box('darkMetal', (5.83, 6.07), (6, 6.22), (-0.09, 0.09), 0.015, '-y')


# Structure


def octagon(radius, turn=22.5):
    return [(radius * math.cos(math.radians(turn + i * 45)), radius * math.sin(math.radians(turn + i * 45))) for i in range(8)]


def pillar(k, x, z):
    # The collision cylinder has a corner at angle 0.
    with k.at(x, 0, z):
        k.prism('concreteFrame', octagon(1.75, 0), (0, 0.55), 0.08, '-y')
        for y0, y1 in ((0.55, 4.2), (4.2, 7.8), (7.8, 11), (11, 14.4)):
            k.prism('concreteWall', octagon(1.35, 0), (y0, y1), 0.03)
        k.prism('concreteFrame', octagon(1.7, 0), (13.7, 14.4), 0.1)
        k.prism('hazard', octagon(1.362, 0), (1.5, 2.1), 0.004)
        for y in (0.62, 10.6, 11.25):
            k.prism('darkMetal', octagon(1.42, 0), (y, y + 0.2), 0.02)
        for i in range(8):
            with k.at(yaw=i * 45):
                # Angle irons protect the edges where forklifts passed.
                for side in (-22.5, 22.5):
                    with k.at(1.352, 0, 0, yaw=side):
                        k.box('oxidizedSteel', (-0.02, 0.012), (0.82, 1.46), (0, 0.1) if side < 0 else (-0.1, 0), 0.003, '-x')
        toward = math.degrees(math.atan2(z, -x))
        with k.at(yaw=toward + 22.5):
            flat = 1.35 * math.cos(math.radians(22.5))
            for j, dz in enumerate((-0.2, -0.1, 0, 0.1)):
                k.tube('rubber' if j % 2 else 'darkMetal', [(flat + 0.045, 3.4, dz), (flat + 0.045, 13.7, dz)], 0.035, 6, density=0.6)
            for y in (5, 6.9, 8.6, 10.2, 12.4):
                k.box('darkMetal', (flat, flat + 0.1), (y, y + 0.06), (-0.27, 0.17), 0.006, '-x')
            k.box('paintGrey', (flat, flat + 0.16), (2.75, 3.4), (-0.28, 0.18), 0.02, '-x')
            k.box('lampAmber', (flat + 0.16, flat + 0.175), (3.2, 3.25), (-0.2, -0.13), 0, '-x')


def machine(k, x, y, z):
    """The pumps, and the switchboard next to them."""
    is_pump = x[0] > 0
    unit(k, x, y, z, 'paintRed' if is_pump else 'paintOchre', (WEST, NORTH, SOUTH) if is_pump else (NORTH, EAST, WEST))
    if not is_pump:
        for i in range(5):
            k.tube('rubber', [(x[0] + 0.5 + i * 0.5, y[1], 13.2), (x[0] + 0.5 + i * 0.5, -1, 13.2)], 0.05, 8)


def motor(k, x, z):
    with k.at(x, -3.4, z):
        k.lathe('oxidizedSteel', [(0.62, 0), (0.62, 0.08), (0.5, 0.1), (0.5, 0.56), (0.56, 0.58), (0.56, 0.64), (0.4, 0.7), (0, 0.7)], 28)
        k.bolts(0.56, 0.08, 10, 0.03)
        for i in range(20):
            with k.at(yaw=i * 18):
                k.box('oxidizedSteel', (0.49, 0.58), (0.12, 0.54), (-0.012, 0.012), 0, '-x')
        k.lathe('hazard', [(0.563, 0.585), (0.563, 0.635)], 28)
        k.torus('paintRed', 0.24, 0.025, 0.82, 24, 6)
        k.cylinder('brushedSteel', 0.05, (0.68, 0.84), 12)
        for turn in (0, 60, 120):
            with k.at(yaw=turn):
                k.tube('paintRed', [(-0.23, 0.82, 0), (0.23, 0.82, 0)], 0.014, 6)


def low_pillar(k, x, z):
    with k.at(x, 0, z):
        k.prism('concreteWall', octagon(0.75, 0), (-5, -1), 0.03, '-y+y')
        k.prism('hazard', octagon(0.762, 0), (-4.2, -3.6), 0.004)
        for y in (-5, -1.2):
            k.prism('darkMetal', octagon(0.8, 0), (y, y + 0.2), 0.02)


def ceiling(k, lights):
    for z in np.arange(-15.75, 16, 4.5):
        k.box('concreteFrame', (-16, 16), (17.5, 18), (z - 0.3, z + 0.3), 0.05, '+y-x+x')
    # Steel trusses along the lights.
    for x in (-9.4, 9.4):
        for y in (16.6, 17.4):
            k.box('oxidizedSteel', (x - 0.09, x + 0.09), (y, y + 0.09), (-17.3, 17.3), 0.01, '-z+z')
        for i in range(17):
            z = -17 + i * 2.05
            k.beam('oxidizedSteel', (x, 16.68, z), (x, 17.42, z + 1.02), 0.05, 0.05, 0, density=0.6)
            k.beam('oxidizedSteel', (x, 17.42, z + 1.02), (x, 16.68, z + 2.05), 0.05, 0.05, 0, density=0.6)
    for x in (-7.2, 7.2):
        for z in (-5.25, -1.75, 1.75, 5.25):
            trough(k, x, 17.2, z, 3.2, 0)
        lights.append(('strip', (x, 17, -7), (x, 17, 7), COLD, 330))
    for z in (-15.2, 15.2):
        for x in (-4, 0, 4):
            trough(k, x, 17.2, z, 3.2, 90)
        lights.append(('strip', (-5.6, 17, z), (5.6, 17, z), COLD, 150))


def ventilation(k, lights):
    # Two turbines in the side walls: cold air comes from COOLING, hot air leaves for the FOUNDRY.
    for side, lamp, color in ((-1, 'lampCold', COLD), (1, 'lampAmber', AMBER)):
        with k.at(side * 16, 12.1, 0, yaw=-90 * side):
            turbine(k, lamp)
        lights.append(('spot', (side * 15.2, 12.1, 0), (side * -4, 3, 0), color, 110 if side < 0 else 120))
    # Rectangular ducts at the top of the long walls.
    for side in (-1, 1):
        z = side * 16.5
        k.box('paintGrey', (-15.9, 15.9), (14.95, 16.25), (z - 0.65, z + 0.65), 0.03, '-x+x')
        for i in range(12):
            x = -14.85 + i * 2.7
            k.box('oxidizedSteel', (x - 0.05, x + 0.05), (14.87, 16.33), (z - 0.73, z + 0.73), 0.01)
            k.tube('darkMetal', [(x, 16.3, z), (x, 18, z)], 0.025, 5)
        for x in (-10.8, -2.7, 2.7, 10.8):
            k.box('darkMetal', (x - 0.8, x + 0.8), (14.88, 14.95), (z - 0.4, z + 0.4), 0.01, '+y')
            for j in range(7):
                with k.at(x, 14.87, z - 0.33 + j * 0.11, pitch=40):
                    k.box('brushedSteel', (-0.74, 0.74), (-0.03, 0.03), (-0.006, 0.006), 0)
        # Cable trays above the walkway.
        k.box('darkMetal', (-15.2, 15.2), (9.3, 9.34), (side * 17.55, side * 17.98), 0)
        for x in np.arange(-14.4, 15, 1.8):
            k.box('darkMetal', (x - 0.03, x + 0.03), (9.1, 9.3), (side * 17.5, side * 18), 0.004)
        for j, r in enumerate((0.045, 0.03, 0.05, 0.03)):
            k.tube('rubber', [(-15.2, 9.34 + r, side * (17.62 + j * 0.09)), (15.2, 9.34 + r, side * (17.62 + j * 0.09))], r, 6, density=0.5)


def cover(k, x, z, material, side):
    """Pump unit in the exact shape of the block people hide behind."""
    (x0, x1), (z0, z1) = x, z
    k.box('darkMetal', x, (0, 0.14), z, 0.02, '-y')
    k.box(material, (x0 + 0.01, x1 - 0.01), (0.14, 0.98), (z0 + 0.01, z1 - 0.01), 0.05, '-y+y')
    k.box('darkMetal', x, (0.98, 1.1), z, 0.03)
    front = x1 if side > 0 else x0
    with k.at(front, 0, (z0 + z1) / 2, yaw=90 * side):
        half = (z1 - z0) / 2
        for i in range(8):
            with k.at(-half * 0.45, 0.32 + i * 0.075, 0.0, pitch=-35):
                k.box('darkMetal', (-half * 0.42, half * 0.42), (-0.008, 0.008), (-0.035, 0.03), 0)
        k.box('darkMetal', (half * 0.1, half * 0.85), (0.3, 0.85), (-0.01, 0.012), 0.008, '-z')
        k.box('lampAmber', (half * 0.2, half * 0.3), (0.72, 0.76), (0.012, 0.02), 0, '-z')
        k.box('lampRed', (half * 0.36, half * 0.46), (0.72, 0.76), (0.012, 0.02), 0, '-z')
        k.box('hazard', (half * 0.14, half * 0.81), (0.34, 0.44), (0.012, 0.016), 0, '-z')
    with k.detail():
        for a in (x0 + 0.12, x1 - 0.12):
            for b in np.linspace(z0 + 0.12, z1 - 0.12, 5):
                with k.at(a, 1.1, b):
                    k.bolt(0.03)


def under_the_walkway(k):
    """Pipes above the doors, brackets, and diagonal braces of the walkway."""
    for side in (-1, 1):
        x = side * 15.6
        for j, (y, r, material) in enumerate(((4.05, 0.16, 'oxidizedSteel'), (3.72, 0.07, 'copper'), (4.4, 0.07, 'paintRed'))):
            k.pipe(material, [(x + side * (0.16 - r), y, -6.3), (x + side * (0.16 - r), y, 6.3)], r)
        for z in (-5.4, -1.8, 1.8, 5.4):
            k.box('darkMetal', (side * 15.2, side * 16), (2.2, 2.28), (z - 0.05, z + 0.05), 0.01)
            k.box('darkMetal', (side * 15.92, side * 16), (2.2, 4.6), (z - 0.07, z + 0.07), 0.01)
        for z in (-14, -5, 0, 5, 14):
            k.beam('oxidizedSteel', (side * 15.95, 3.2 if abs(z) == 14 else 4.7, z), (side * 13.9, 4.95, z), 0.1, 0.1)
    for side in (-1, 1):
        for x in (-12, -4.8, 4.8, 12):
            k.beam('oxidizedSteel', (x, 3.3, side * 17.95), (x, 4.95, side * 15.9), 0.1, 0.1)
    for y, r, material in ((3.55, 0.17, 'rust'), (3.15, 0.09, 'brushedSteel')):
        k.pipe(material, [(-4.6, y, 17.75), (4.6, y, 17.75)], r)
    # Below the bridges.
    for side in (-1, 1):
        for z in (-1.1, 1.1):
            a, b = side * 6.6, side * 13
            k.tube('oxidizedSteel', [(a, 5.1, z), (b, 5.1, z)], 0.05, 8)
            for i in range(5):
                x = a + (b - a) * i / 5
                k.beam('oxidizedSteel', (x, 5.1, z), (x + (b - a) / 10, 5.66, z), 0.04, 0.04, 0, density=0.6)
                k.beam('oxidizedSteel', (x + (b - a) / 10, 5.66, z), (x + (b - a) / 5, 5.1, z), 0.04, 0.04, 0, density=0.6)
    # Drain covers from the pit to the gates.
    for z0, z1 in ((8.6, 11.4), (14.8, 17.9), (-17.9, -8.6)):
        for x in (-3.6, 3.6):
            k.box('grating', (x - 0.22, x + 0.22), (0, 0.006), (z0, z1), 0, '-y')
            for s in (-1, 1):
                k.box('darkMetal', (x + s * 0.22, x + s * 0.27), (0, 0.009), (z0, z1), 0, '-y')


def pit(k, lights):
    corners = [(8, -4.7), (8, 4.7), (4.7, 8), (-4.7, 8), (-8, 4.7), (-8, -4.7), (-4.7, -8), (4.7, -8)]
    for i, a in enumerate(corners):
        a, b = np.array(a), np.array(corners[(i + 1) % 8])
        length = np.linalg.norm(b - a)
        inward = np.array([-(b - a)[1], (b - a)[0]]) / length
        if inward @ a > 0:
            inward = -inward
        count = round(length / 1.6)
        for j in range(count):
            p, q = a + (b - a) * (j + 0.12) / count, a + (b - a) * (j + 0.88) / count
            m, n = p + inward * 0.02, q + inward * 0.02
            k.beam('oxidizedSteel', (m[0], -0.72, m[1]), (n[0], -0.72, n[1]), 0.05, 0.3, 0.012)
            m, n = a + (b - a) * (j + 0.3) / count + inward * 0.02, a + (b - a) * (j + 0.7) / count + inward * 0.02
            k.beam('lampRed', (m[0], -0.32, m[1]), (n[0], -0.32, n[1]), 0.03, 0.06, 0)
            k.beam('darkMetal', (m[0], -0.4, m[1]), (n[0], -0.4, n[1]), 0.07, 0.05, 0.01)
        middle = (a + b) / 2 * 0.95
        lights.append(('glow', (middle[0] - (b - a)[0] * 0.3, -0.4, middle[1] - (b - a)[1] * 0.3), (middle[0] + (b - a)[0] * 0.3, -0.4, middle[1] + (b - a)[1] * 0.3), RED, 2.2))
        with k.detail():
            for j in range(round(length / 0.5)):
                p = a + (b - a) * (j + 0.5) / round(length / 0.5) - inward * 0.52
                with k.at(p[0], 0.0, p[1]):
                    k.bolt(0.028)
    # Shaft: steel hoops, risers, service lights.
    lower = [(5.5, -3.2), (5.5, 3.2), (3.2, 5.5), (-3.2, 5.5), (-5.5, 3.2), (-5.5, -3.2), (-3.2, -5.5), (3.2, -5.5)]
    for y in (-6, -8.6, -11.2, -13.8, -16.4):
        for a, b in zip(lower, lower[1:] + lower[:1]):
            scale = 0.985
            k.beam('oxidizedSteel', (a[0] * scale, y, a[1] * scale), (b[0] * scale, y, b[1] * scale), 0.16, 0.34, 0.02)
    for i, (a, b) in enumerate(zip(lower, lower[1:] + lower[:1])):
        a, b = np.array(a), np.array(b)
        for t, r, material in ((0.24, 0.13, 'rust'), (0.33, 0.07, 'copper'), (0.76, 0.1, 'oxidizedSteel')):
            p = (a + (b - a) * t) * 0.955
            k.tube(material, [(p[0], -17.5, p[1]), (p[0], -5.3, p[1])], r, 10)
        p, q = (a + (b - a) * 0.45) * 0.975, (a + (b - a) * 0.6) * 0.975
        for y in (-7.3, -12.5):
            k.beam('darkMetal', (p[0], y, p[1]), (q[0], y, q[1]), 0.12, 0.2, 0.02)
            k.beam('lampRed' if i % 2 else 'lampAmber', (p[0] * 0.985, y, p[1] * 0.985), (q[0] * 0.985, y, q[1] * 0.985), 0.04, 0.09, 0)
            if i % 2 == 0:
                middle = (p + q) / 2 * 0.93
                lights.append(('point', (middle[0], y, middle[1]), None, AMBER, 2.4))
    # The bottom burns.
    for i in range(12):
        with k.at(0, -17.45, 0, yaw=i * 30):
            k.box('lampAmber', (3.2, 5.4), (0, 0.04), (-0.35, 0.35), 0, '-y')
            k.box('darkMetal', (3.1, 5.5), (0.1, 0.22), (0.5, 0.9), 0.02)
    lights.append(('ring', (0, -16.6, 0), None, AMBER, 60))
    # Ladder.
    for z in (-0.25, 0.25):
        k.tube('paintOchre', [(-5.3, -17.4, z), (-5.3, -5.05, z)], 0.03, 8)
    for i in range(38):
        k.tube('paintOchre', [(-5.3, -17.2 + i * 0.32, -0.25), (-5.3, -17.2 + i * 0.32, 0.25)], 0.018, 6, density=0.5)
    # Joists under the floor of the chamber.
    for z in (-12, -9.4, 9.4, 12):
        k.box('oxidizedSteel', (-13.9, 13.9), (-1.3, -1.24), (z - 0.12, z + 0.12), 0.006)
        k.box('oxidizedSteel', (-13.9, 13.9), (-1.24, -1), (z - 0.02, z + 0.02), 0, '+y')
    for x in (-9.4, 9.4):
        k.box('oxidizedSteel', (x - 0.12, x + 0.12), (-1.3, -1.24), (-9.3, 9.3), 0.006)
        k.box('oxidizedSteel', (x - 0.02, x + 0.02), (-1.24, -1), (-9.3, 9.3), 0, '+y')


def jump_pad(k):
    with k.at(0, 0, 13):
        k.ring('darkMetal', 1.3, 1.62, (0, 0.022), 8, 0.008, (22.5, 382.5))
        for i in range(8):
            with k.at(yaw=i * 45 + 22.5):
                k.box('hazard', (1.62, 1.92), (0, 0.012), (-0.5, 0.5), 0, '-y')
        k.bolts(1.4, 0.022, 16, 0.03)


def lamps(k, lights):
    """Bulkhead lamps, at the places the map gives them."""
    for z in (-15.6, 15.6):
        for x, yaw in ((-16, 90), (16, -90)):
            bulkhead(k, lights, x, 4.4, z, yaw, 'lampRed', RED, 16)
    for z in (-5.5, 5.5):
        for x, yaw in ((-16, 90), (16, -90)):
            bulkhead(k, lights, x, 4.85, z, yaw, 'lampWarm', WARM, 8)
    for x in (-7.4, 7.4):
        bulkhead(k, lights, x, 4.4, -18, 0, 'lampWarm', WARM, 8)
    bulkhead(k, lights, 0, 4.2, 18, 180, 'lampWarm', WARM, 9)
    for x, y, z, yaw, lamp, color in ((-14, -2.2, -9, 90, 'lampRed', RED), (14, -2.2, 9, -90, 'lampRed', RED)):
        bulkhead(k, lights, x, y, z, yaw, lamp, color, 6)
    for x, z, length, yaw, lamp, color in (
        (0, -11, 3.9, 90, 'lampWarm', WARM), (0, 11, 3.9, 90, 'lampCold', COLD),
        (-11, 0, 3, 0, 'lampCold', COLD), (11.5, -7, 3, 0, 'lampWarm', WARM),
        (-8.6, -11, 2, 90, 'lampWarm', WARM), (8.6, 11, 2, 90, 'lampWarm', WARM), (-11, 9, 2, 0, 'lampCold', COLD),
        (11.5, 3, 2.4, 0, 'lampAmber', AMBER),
    ):
        low_fixture(k, x, -1.3, z, length, yaw, lamp)
        reach = (length / 2 * math.sin(math.radians(yaw)), length / 2 * math.cos(math.radians(yaw)))
        lights.append(('strip', (x - reach[0], -1.5, z - reach[1]), (x + reach[0], -1.5, z + reach[1]), color, 16))


# Wear


def stains(k):
    """Water has been running down these walls for years."""
    pick = k.random
    walls = [(NORTH, 'z', -18), (SOUTH, 'z', 18), (WEST, 'x', -16), (EAST, 'x', 16)]
    for yaw, axis, plane in walls:
        reach = 15 if axis == 'z' else 17
        for top in (17.4, 14.7, 11.7, 8.7, 5.4):
            for _ in range(7 if top > 6 else 6):
                along = pick.uniform(-reach, reach)
                width, height = pick.uniform(0.9, 2.8), pick.uniform(1, 2.7)
                if blocked(axis, plane, along, width, top - height, top):
                    continue
                place = (along, top, plane) if axis == 'z' else (plane, top, along)
                with k.at(*place, yaw=yaw):
                    stain(k, width, height)
    for angle in range(8):
        # And down the shaft of the reactor.
        with k.at(yaw=angle * 45 + 11):
            with k.at(3.01, -4.1, 0, yaw=90):
                stain(k, 0.9, 2.4)
    for x in (-PILLAR, PILLAR):
        for z in (-PILLAR, PILLAR):
            flat = 1.35 * math.cos(math.radians(22.5)) + 0.006
            for i in range(8):
                if pick.random() < 0.6:
                    with k.at(x, 10.5 if pick.random() < 0.5 else 7.7, z, yaw=i * 45 + 22.5):
                        with k.at(flat, 0, 0, yaw=90):
                            stain(k, 0.95, pick.uniform(1.4, 2.9))


def blocked(axis, plane, along, width, low, high):
    """Doors and alcoves."""
    openings = {
        ('x', -16): [(-12.4, -6.6, 0, 4.5), (6.6, 12.4, 0, 4.5), (-2.9, 2.9, 5, 14.8)],
        ('x', 16): [(-12.4, -6.6, 0, 4.5), (6.6, 12.4, 0, 4.5), (-2.9, 2.9, 5, 14.8)],
        ('z', -18): [(-14.4, -9.6, 5, 9.7), (-4.4, 4.4, 0, 5.1), (6, 11.2, 0, 3), (-11.2, -6, 0, 3)],
        ('z', 18): [(-10.9, -5.1, 0, 4.5), (5.1, 10.9, 0, 4.5), (-3.4, 3.4, 5, 10.1), (-4.4, 4.4, 0, 3)],
    }[axis, plane]
    if axis == 'x':
        openings = [*openings, (-6.2, 6.2, 0, 3)]
    a, b = along - width / 2, along + width / 2
    return any(a < o[1] and b > o[0] and low < o[3] and high > o[2] for o in openings)


