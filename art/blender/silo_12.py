"""SILO 12: a launch silo between two stores, and the rocket that never left. See arena.py."""

import math

import numpy as np

from arena import Arena, turned
from hall import AMBER, COLD, RED

LIGHTMAPS = {'silo-12': 3072}


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    arena = Arena(
        k, room,
        kinds=lambda x, z: ('coils', 'pipes', 'transformer') if z < 0 else ('furnace', 'pipes', 'transformer'),
        paint=lambda x, z: 'paintBlue' if z < 0 else 'paintOchre',
        is_custom=is_rocket,
        thin=(-11.5, 11.5),
    )
    arena.convert()
    arena.stains((13.8, 8.8, 4.4), 4)
    booster(k)
    upper_stage(k)
    table(k, arena.lights)
    hatch(k, arena.lights)
    return arena.lights


def is_rocket(brush):
    """The columns on the axis, the clamps of the launch table and the umbilical lines."""
    if brush['type'] != 'cylinder':
        return False
    (x0, y0, z0), (x1, y1, z1) = brush['from'], brush['to']
    on_axis = max(abs(x0), abs(z0), abs(x1), abs(z1)) < 0.01
    is_clamp = brush['radius'] == 0.16 and y0 == 0 and y1 == 2.2
    is_line = y0 in (12, 11.6) and y1 in (14.4, 13.8)
    return on_axis or is_clamp or is_line


def booster(k):
    # Nozzle: a bell with its cooling tubes, still glowing inside.
    k.lathe('copper', [(0.98, -0.9), (1.04, -0.88), (0.98, -0.5), (0.84, -0.1), (0.66, 0.26), (0.62, 0.5)], 40)
    k.lathe('lampAmber', [(0.94, -0.88), (0.5, -0.5)], 32)
    k.lathe('rubber', [(0.5, -0.5), (0, -0.5)], 24)
    for y in (-0.84, -0.62, -0.36, -0.08):
        k.torus('oxidizedSteel', 1.02 - (y + 0.9) ** 1.4 * 0.32, 0.026, y, 40, 6)
    for i in range(24):
        with k.at(yaw=i * 15):
            k.tube('copper', [(1.0, -0.86, 0), (0.93, -0.36, 0), (0.7, 0.24, 0)], 0.018, 5, density=0.4)
    # Thrust structure.
    k.lathe('darkMetal', [(0.6, 0.5), (1.46, 0.5), (1.5, 0.54), (1.5, 0.78), (1.42, 0.82), (1.42, 1.1), (1.5, 1.14), (1.5, 1.4), (1.9, 1.4)], 40)
    k.bolts(1.36, 0.5, 20, 0.03)
    for i in range(16):
        with k.at(yaw=i * 22.5):
            k.box('oxidizedSteel', (1.4, 1.5), (0.82, 1.1), (-0.05, 0.05), 0.012, '-x')
    stage(k, 1.9, 1.4, 8.6, (3.2, 5, 6.8), 5)
    for y in (2.6, 7.4):
        k.lathe('hazard', [(1.905, y), (1.93, y + 0.012), (1.93, y + 0.388), (1.905, y + 0.4)], 40)
    # Between the stages: a ring of explosive bolts.
    k.lathe('oxidizedSteel', [(1.9, 8.6), (2, 8.64), (2, 8.72), (1.93, 8.76), (1.93, 9.04), (2, 9.08), (2, 9.16), (1.9, 9.2), (1.6, 9.2)], 40)
    for i in range(20):
        with k.at(yaw=i * 18):
            k.box('hazard' if i % 5 == 0 else 'darkMetal', (1.92, 1.985), (8.78, 9.02), (-0.09, 0.09), 0.01, '-x')


def stage(k, radius, y0, y1, seams, count):
    """Tank covered with heat shield tiles, its seams, its inspection doors and its cable tunnel."""
    k.lathe('tiles', [(radius, y0), (radius, y1)], 48)
    for y in (y0 + 0.05, *seams, y1 - 0.05):
        k.lathe('brushedSteel', [(radius, y - 0.035), (radius + 0.014, y - 0.03), (radius + 0.014, y + 0.03), (radius, y + 0.035)], 48)
        with k.detail():
            for i in range(36):
                with k.at(yaw=i * 10):
                    with k.at(radius + 0.012, y, 0, roll=-90):
                        k.lathe('brushedSteel', [(0.012, 0), (0.008, 0.008), (0, 0.008)], 6, density=0.5)
    for turn in (20, 200):
        with k.at(yaw=turn):
            # The tunnel follows the tank from one end to the other.
            k.box('paintGrey', (radius - 0.05, radius + 0.045), (y0 + 0.1, y1 - 0.1), (-0.13, 0.13), 0.02, '-x')
            for y in np.arange(y0 + 0.5, y1 - 0.2, 0.9):
                k.box('darkMetal', (radius, radius + 0.055), (y, y + 0.06), (-0.17, 0.17), 0.008, '-x')
    for i in range(count):
        with k.at(yaw=65 + i * 360 / count):
            y = y0 + 0.9 + (i * 1.7) % (y1 - y0 - 1.9)
            k.box('oxidizedSteel', (radius - 0.08, radius + 0.012), (y, y + 0.72), (-0.27, 0.27), 0.01, '-x')
            k.box('paintRed', (radius - 0.06, radius + 0.022), (y + 0.06, y + 0.66), (-0.21, 0.21), 0.01, '-x')
            k.box('brushedSteel', (radius, radius + 0.04), (y + 0.3, y + 0.42), (0.1, 0.13), 0.004, '-x')


def upper_stage(k):
    stage(k, 1.6, 9.2, 14, (10.9, 12.3), 4)
    k.lathe('lampRed', [(1.604, 12.6), (1.63, 12.61), (1.63, 12.67), (1.604, 12.68)], 48)
    k.lathe('darkMetal', [(1.6, 14), (1.65, 14.02), (1.65, 14.28), (1.58, 14.3)], 48)
    # Warhead: a pointed arch, seamed, with its vanes.
    arch = [(1.58 * math.cos(t * 1.4) ** 0.85, 14.3 + 2.55 * math.sin(t * 1.4) / math.sin(1.4)) for t in np.linspace(0, 1, 12)]
    k.lathe('tiles', arch, 40)
    k.lathe('hazard', [(arch[-2][0] + 0.012, arch[-2][1]), (arch[-1][0] + 0.012, arch[-1][1]), (0.12, 17.0), (0, 17.02)], 24)
    for i in (3, 7):
        k.torus('brushedSteel', arch[i][0], 0.016, arch[i][1], 40, 6)
    for i in range(4):
        with k.at(yaw=45 + i * 90):
            k.beam('paintRed', (1.5, 14.5, 0), (1.22, 15.35, 0), 0.05, 0.34, 0.01, up=(1, 0, 0))


def table(k, lights):
    """Launch table: four hydraulic arms that hold the booster."""
    for i in range(4):
        with k.at(yaw=45 + i * 90):
            k.box('darkMetal', (2.42, 3.02), (0, 0.05), (-0.34, 0.34), 0.012, '-y')
            for s in (-1, 1):
                k.box('paintOchre', (2.62, 2.92), (0.05, 0.5), (s * 0.1, s * 0.16), 0.012, '-y')
                k.beam('paintOchre', (2.78, 0.3, s * 0.07), (1.72, 2.1, s * 0.07), 0.05, 0.24, 0.012)
            for t in (0.25, 0.5, 0.75):
                k.beam('darkMetal', (2.78 - t * 1.06, 0.3 + t * 1.8, -0.09), (2.78 - t * 1.06, 0.3 + t * 1.8, 0.09), 0.05, 0.05, 0.006)
            k.tube('brushedSteel', [(2.62, 0.2, 0), (2.02, 1.22, 0)], 0.035, 10)
            k.tube('oxidizedSteel', [(2.62, 0.2, 0), (2.34, 0.68, 0)], 0.055, 12, caps=True)
            k.box('rubber', (1.88, 1.96), (1.9, 2.36), (-0.2, 0.2), 0.02)
            k.box('darkMetal', (1.94, 2.06), (1.96, 2.3), (-0.16, 0.16), 0.02)
            with k.detail():
                for x in (2.48, 2.96):
                    for z in (-0.28, 0.28):
                        with k.at(x, 0.05, z):
                            k.bolt(0.03)
    # Fuel and power, from the wall.
    for a, b, r, sag, material in (
        ((1.58, 12, 0.4), (9.4, 14.4, 1.4), 0.09, 0.9, 'rubber'), ((1.58, 11.6, -0.4), (9.4, 13.8, -1.2), 0.07, 1.1, 'rubber'),
        ((1.58, 11.8, 0.1), (9.4, 14.1, 0.2), 0.045, 1.3, 'paintRed'),
    ):
        k.cable(a, b, sag, r, material)
    k.box('darkMetal', (1.56, 1.72), (11.35, 12.2), (-0.62, 0.62), 0.03)
    k.box('darkMetal', (9.2, 9.42), (13.5, 14.7), (-1.5, 1.7), 0.03)


def hatch(k, lights):
    """Doors of the silo, closed for good: two leaves on a ring of steel."""
    k.ring('oxidizedSteel', 6.6, 7.6, (17.5, 18), 48, 0.05)
    k.ring('hazard', 6.5, 6.62, (17.62, 17.86), 48, 0.01)
    k.lathe('darkMetal', [(6.62, 17.8), (0, 17.8)], 48, is_cap=True)
    for i in range(24):
        with k.at(yaw=i * 15):
            k.box('darkMetal', (6.7, 7.5), (17.42, 17.52), (-0.1, 0.1), 0.02, '+y')

    def leaf(side):
        for x in (1.1, 2.7, 4.3):
            reach = math.sqrt(6.5**2 - x**2) - 0.1
            k.box('oxidizedSteel', (x - 0.14, x + 0.14), (17.4, 17.8), (-reach, reach), 0.02, '+y')
        for z in (-3.6, -1.2, 1.2, 3.6):
            k.box('oxidizedSteel', (0.2, math.sqrt(6.5**2 - z**2) - 0.1), (17.52, 17.8), (z - 0.1, z + 0.1), 0.015, '+y')
        k.box('hazard', (0.02, 0.2), (17.5, 17.8), (-6.4, 6.4), 0.01, '+y')
        # Rams.
        for z in (-2.4, 2.4):
            k.tube('brushedSteel', [(3.4, 17.35, z), (5.4, 17.1, z)], 0.07, 12)
            k.tube('oxidizedSteel', [(5.2, 17.12, z), (8.6, 16.7, z)], 0.13, 14, caps=True)

    turned(k, leaf)
