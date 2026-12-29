"""COOLING of SECTOR 09: tiled walls, coolant tanks, evaporators, a cold channel under the floor. See hall.py."""

import math

import numpy as np

from hall import COLD, EAST, NORTH, WEST, Hall, bulkhead, channel, fan_frame, post, stringer, trough

CHANNEL = (-25.6, -25.02, -15.6, 17.2)
TANKS = (-4.3, 0)
ALCOVES = [
    # Wall, its plane, place along it, width, bottom, top, what is inside.
    (WEST, -30, 0.8, 3.6, 6.4, 8.7, 'coils'),
    (WEST, -30, 16.2, 2.8, 6.4, 8.7, 'coils'),
    (EAST, -18, -8.6, 4.6, 5.3, 8.3, 'coils'),
    (EAST, -18, 12.6, 4.6, 5.3, 8.3, 'coils'),
]


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    hall = Hall(k, room, 12, ALCOVES, [CHANNEL], lambda brush: is_custom(k, brush))
    hall.convert()
    lights = hall.lights
    for z in TANKS:
        tank(k, lights, z)
    long_tank(k, lights)
    channel(k, lights, CHANNEL[:2], CHANNEL[2:])
    ramp(k)
    fan_frame(k, lights, -24, 8.7, -18, NORTH, 1.6, (-23, 0.4, -6), 75)
    ceiling(k, lights)
    walls(k, lights)
    hall.stains((11.4, 8.7, 5.2), 7)
    return lights


def is_custom(k, brush):
    if brush['type'] == 'cylinder':
        (x, _, z), radius = brush['from'], brush['radius']
        return (x == -20.3 and radius >= 1.2) or (x == -28.2 and radius == 1.25)
    if brush['type'] != 'box':
        return False
    (x0, y0, z0), (x1, y1, z1) = brush['min'], brush['max']
    if x0 == -26.35:
        post(k, (x0, x1), (z0, z1), 5.6, 1)
        return True
    is_fan = z0 == -18 and z1 <= -17.5 and y0 > 6 and brush['material'] in ('steel', 'concreteDark')
    return x0 == -26.38 or is_fan


def tank(k, lights, z):
    """Upright pressure vessel, in the exact cylinders people bump into."""
    with k.at(-20.3, 0, z):
        k.lathe('darkMetal', [(1.7, 0), (1.7, 0.24), (1.64, 0.3), (1.46, 0.3)], 40)
        k.bolts(1.6, 0.3, 20, 0.035)
        k.lathe('paintBlue', [(1.46, 0.3), (1.5, 0.36), (1.5, 1.4)], 40)
        k.lathe('paintGrey', [(1.5, 1.4), (1.5, 4.5), (1.44, 4.6), (1.2, 4.6)], 40)
        k.lathe('oxidizedSteel', [(1.2, 4.6), (1.2, 4.94), (1.14, 5), (0, 5)], 32)
        k.bolts(1.0, 5, 16, 0.04)
        for y in (1.4, 2.9, 4.2):
            k.lathe('brushedSteel', [(1.5, y), (1.54, y), (1.54, y + 0.14), (1.5, y + 0.14)], 40)
        for i in range(12):
            with k.at(yaw=i * 30 + 15):
                for y0, y1 in ((0.36, 1.4), (1.54, 2.9), (3.04, 4.2)):
                    k.box('paintBlue' if y0 < 1 else 'paintGrey', (1.49, 1.515), (y0, y1), (-0.02, 0.02), 0, '-x')
        # Level gauge toward the hall, manhole and valves around.
        with k.at(yaw=180):
            k.box('darkMetal', (1.44, 1.56), (1.62, 4.1), (-0.16, 0.16), 0.02, '-x')
            k.box('lampCold', (1.55, 1.572), (1.74, 3.98), (-0.06, 0.06), 0, '-x')
            for y in np.arange(1.9, 3.95, 0.28):
                k.box('darkMetal', (1.565, 1.58), (y, y + 0.02), (-0.07, 0.07), 0, '-x')
        for yaw in (140, 222):
            with k.at(yaw=yaw):
                with k.at(1.5, 2.2, 0, roll=-90):
                    k.cylinder('brushedSteel', 0.34, (-0.05, 0.05), 24, 0.012)
                    k.cylinder('darkMetal', 0.24, (0.05, 0.07), 20, 0.01)
                    k.bolts(0.29, 0.05, 10, 0.025)
        with k.at(yaw=200):
            k.tube('copper', [(1.42, 0.9, 0), (1.56, 0.9, 0), (1.56, 0.3, 0)], 0.045, 8, 0.05)
            with k.at(1.56, 0.8, 0, roll=-90):
                k.torus('paintRed', 0.12, 0.016, 0.04, 18, 6)
    x = -20.3 - 1.85
    lights.append(('glow', (x, 1.9, z), (x, 3.8, z), COLD, 3.2))


def long_tank(k, lights):
    """Lying under the gallery, on its concrete cradles."""
    with k.at(-28.2, 1.7, 8.25):
        with k.at(pitch=90):
            k.lathe('paintGrey', [(0, -4.25), (0.55, -4.22), (0.95, -4.08), (1.18, -3.84)], 40, is_cap=True)
            k.lathe('paintGrey', [(1.18, -3.84), (1.25, -3.5), (1.25, 3.5), (1.18, 3.84)], 40)
            k.lathe('paintGrey', [(1.18, 3.84), (0.95, 4.08), (0.55, 4.22), (0, 4.25)], 40, is_cap=True)
            for y in (-3.45, -1.62, 1.55, 3.3):
                k.lathe('brushedSteel', [(1.25, y), (1.285, y), (1.285, y + 0.14), (1.25, y + 0.14)], 40)
            k.lathe('paintBlue', [(1.254, -0.5), (1.254, 0.5)], 40)
        for z in (-2.5, 0, 2.5):
            with k.at(1.25, 0.25, z, roll=-90):
                k.lathe('darkMetal', [(0.34, -0.1), (0.34, 0.03), (0.3, 0.05), (0.24, 0.05), (0.22, 0)], 24)
                k.lathe('lampCold', [(0.22, 0.004), (0, 0.004)], 24)
                k.bolts(0.27, 0.05, 10, 0.022)
            lights.append(('point', (-28.2 + 1.65, 1.95, 8.25 + z), None, COLD, 1.6))


def ramp(k):
    """Steel cleats for the boots, and a steel edge."""
    rise = math.atan2(6, 14)
    up = (0, math.cos(rise), -math.sin(rise))
    for at in np.arange(0.35, 14, 0.5):
        y, z = at * 6 / 14, -16 + at
        k.beam('oxidizedSteel', (-29.85, y, z), (-26.15, y, z), 0.05, 0.014, 0, up, density=0.6)
    stringer(k, -25.985, (0, -16), (6, -2))


def ceiling(k, lights):
    for z in np.arange(-15.75, 16, 4.5):
        k.box('concreteFrame', (-30, -18), (11.55, 12), (z - 0.3, z + 0.3), 0.05, '+y-x+x')
    for x, z0 in ((-24, -9), (-23, 9)):
        for z in (z0 - 2, z0 + 2):
            trough(k, x, 11.45, z, 3.6, 0)
        lights.append(('strip', (x, 11.3, z0 - 4), (x, 11.3, z0 + 4), COLD, 115))
    for z in (-10.5, 2, 12.5):
        evaporator(k, -27.4, 10.55, z)
    # Mains, with valves, from one end of the hall to the other.
    for x, r, material in ((-20.6, 0.2, 'paintBlue'), (-20.1, 0.12, 'brushedSteel')):
        k.pipe(material, [(x, 11, -17.9), (x, 11, 17.9)], r)
        for z in np.arange(-15, 16, 5):
            k.tube('darkMetal', [(x, 11, z), (x, 12, z)], 0.02, 5)


def evaporator(k, x, y, z):
    """Hanging cooler with two fans that stopped long ago."""
    with k.at(x, y, z, yaw=90):
        k.box('paintGrey', (-1.5, 1.5), (-0.55, 0.55), (-0.6, 0.45), 0.04)
        k.box('darkMetal', (-1.42, 1.42), (-0.62, -0.55), (-0.5, 0.35), 0.02, '+y')
        for side in (-0.74, 0.74):
            with k.at(side, 0, 0.45, pitch=90):
                k.lathe('darkMetal', [(0.5, 0), (0.5, 0.08), (0.45, 0.1), (0.43, 0.02)], 28)
                k.lathe('rubber', [(0.43, 0.005), (0, 0.005)], 28)
                k.cylinder('oxidizedSteel', 0.09, (0, 0.09), 14)
                for r in (0.18, 0.31):
                    k.torus('brushedSteel', r, 0.008, 0.1, 24, 4)
            for i in range(5):
                with k.at(side, 0, 0.49, roll=i * 72):
                    k.beam('oxidizedSteel', (0.06, 0, 0), (0.4, 0, 0), 0.012, 0.16, 0, (0, 0.8, 0.6))
        for a in (-1.3, 1.3):
            for b in (-0.4, 0.3):
                k.tube('darkMetal', [(a, 0.55, b), (a, 1.45, b)], 0.018, 5)
        k.tube('copper', [(-1.5, 0.2, -0.3), (-1.75, 0.2, -0.3), (-1.75, 0.2, -1.7)], 0.05, 8)
        k.tube('paintBlue', [(1.5, -0.2, -0.3), (1.8, -0.2, -0.3), (1.8, -0.2, -1.8)], 0.09, 10)


def walls(k, lights):
    for z in (3, 14):
        bulkhead(k, lights, -30, 4.4, z, WEST, 'lampCold', COLD, 8)
    for z in (-14.6, 6.7):
        bulkhead(k, lights, -18, 4.4, z, EAST, 'lampCold', COLD, 5)
    # From the first tank to the wall main.
    k.pipe('paintBlue', [(-20.3, 5, -4.3), (-20.3, 8.9, -4.3), (-18.62, 8.9, -4.3)], 0.2)
    with k.at(-20.3, 7.3, -4.3):
        with k.at(0, 0, 0, yaw=180):
            with k.at(0.2, 0, 0, roll=-90):
                k.cylinder('darkMetal', 0.05, (0, 0.2), 10)
                k.torus('paintRed', 0.2, 0.024, 0.2, 24, 8)
    # Valve board against the tiles.
    with k.at(-18.04, 1.35, 15.2, yaw=EAST):
        k.box('darkMetal', (-1.2, 1.2), (-0.55, 0.65), (0, 0.02), 0.006, '-z')
        for i in range(5):
            x = -0.9 + i * 0.45
            k.tube(('copper', 'paintBlue', 'brushedSteel')[i % 3], [(x, -0.55, 0.06), (x, 1.75, 0.06)], 0.035, 8)
            with k.at(x, 0.05 + 0.2 * (i % 2), 0.08, pitch=90):
                k.cylinder('darkMetal', 0.03, (0, 0.05), 8)
                k.torus('paintRed' if i % 2 else 'paintOchre', 0.09, 0.013, 0.05, 18, 6)
    # Below the gallery: cable tray and braces.
    k.box('darkMetal', (-29.4, -28.9), (5.12, 5.15), (-1.9, 17.9), 0)
    for i, r in enumerate((0.05, 0.03, 0.045, 0.03)):
        k.tube('rubber', [(-29.32 + i * 0.1, 5.15 + r, -1.9), (-29.32 + i * 0.1, 5.15 + r, 17.9)], r, 6, density=0.5)
    for z in (5, 11, 16.5):
        k.beam('oxidizedSteel', (-26.3, 4.5, z), (-27.3, 5.5, z), 0.09, 0.09)
        k.box('oxidizedSteel', (-30, -26.2), (5.34, 5.52), (z - 0.06, z + 0.06), 0.008, '-x')
