"""EXHAUST 88: platforms hung in a ventilation shaft, around the duct that crosses them all. See arena.py."""

import math

import numpy as np

from arena import Arena, turned
from hall import AMBER, COLD

LIGHTMAPS = {'exhaust-88': 3072}
# Floors that meet the duct.
FLOORS = (-6.4, -0.6, 5.6, 11.6)


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    arena = Arena(
        k, room,
        kinds=lambda x, z: ('pipes', 'transformer', 'coils', 'furnace'),
        paint=lambda x, z: 'paintRed' if x < 0 else 'paintBlue',
        is_custom=is_duct,
        strength=2.6,
    )
    arena.convert()
    arena.stains((13.8, 10, 4.4, -1, -6), 6)
    duct(k, arena.lights)
    turned(k, lambda side: walls(k, arena.lights))
    turbine_frame(k)
    return arena.lights


def is_duct(brush):
    if brush['type'] != 'cylinder':
        return False
    (x0, _, z0), (x1, _, z1) = brush['from'], brush['to']
    return max(abs(x0), abs(z0), abs(x1), abs(z1)) < 0.01


def duct(k, lights):
    """Riveted sections 2.4 m in radius, with their joints, a ladder and the cables that feed the fans."""
    r = 2.36
    joints = [-22, -18.2, -14, -10, -6.2, -3, 0, 2.9, 5.8, 8.4, 11.8, 14, 16.8, 20, 24]
    for i, (a, b) in enumerate(zip(joints, joints[1:])):
        for j in range(3):
            turn = j * 120 + (i % 2) * 60
            k.lathe('oxidizedSteel' if (i + j) % 4 else 'brushedSteel', [(r - 0.02, a + 0.01), (r, a + 0.03), (r, b - 0.03), (r - 0.02, b - 0.01)], 16, (turn, turn + 120))
        if i:
            k.lathe('darkMetal', [(r, a - 0.12), (r + 0.07, a - 0.11), (r + 0.07, a + 0.11), (r, a + 0.12)], 48)
            with k.detail():
                for j in range(36):
                    with k.at(yaw=j * 10):
                        with k.at(r + 0.065, a, 0, roll=-90):
                            k.lathe('brushedSteel', [(0.03, 0), (0.02, 0.02), (0, 0.022)], 6, density=0.5)
    k.lathe('hazard', [(r, 1), (r + 0.05, 1.01), (r + 0.05, 1.49), (r, 1.5)], 48)
    for y in (-14, 8.4, 16):
        k.lathe('rust', [(r, y), (r + 0.17, y + 0.04), (r + 0.17, y + 0.3), (r + 0.1, y + 0.34), (r + 0.1, y + 0.46), (r + 0.17, y + 0.5), (r + 0.17, y + 0.76), (r, y + 0.8)], 48)
    for side in (0, 180):
        with k.at(yaw=side + 45):
            for z in (-0.12, 0, 0.13):
                k.tube('rubber', [(r + 0.03, -22, z), (r + 0.03, 24, z)], 0.035 if z else 0.05, 6, density=0.4)
            for y in np.arange(-21, 24, 1.5):
                k.box('darkMetal', (r, r + 0.09), (y, y + 0.06), (-0.22, 0.22), 0.008, '-x', density=0.6)
        with k.at(yaw=side + 135):
            # Inspection doors, one on each floor.
            for y in (-5.7, 0.35, 6.3, 12.3):
                k.box('darkMetal', (r - 0.1, r + 0.03), (y, y + 1.7), (-0.52, 0.52), 0.02, '-x')
                k.box('paintRed', (r - 0.05, r + 0.05), (y + 0.09, y + 1.61), (-0.42, 0.42), 0.02, '-x')
                with k.at(r + 0.05, y + 0.85, 0, roll=-90):
                    k.torus('brushedSteel', 0.17, 0.018, 0.02, 20, 6)
                k.box('lampAmber', (r + 0.04, r + 0.055), (y + 1.35, y + 1.4), (-0.2, 0.2), 0, '-x')
    for y in FLOORS:
        # Collar between the duct and the floor that hangs from it.
        k.lathe('darkMetal', [(r, y - 0.35), (r + 0.3, y - 0.05), (r + 0.3, y)], 40)


def walls(k, lights):
    """On the west wall: a riser with its cables, and the louvers of the ducts that end there."""
    for z in (-26.5, 26.5):
        with k.at(-32, 0, z, yaw=90):
            for y in (-16, 11):
                k.box('darkMetal', (-1.9, 1.9), (y, y + 2.8), (0, 0.4), 0.05, '-z', density=0.7)
                k.box('rubber', (-1.65, 1.65), (y + 0.25, y + 2.55), (0.4, 0.404), 0, '-z', density=0.5)
                for i in range(8):
                    with k.at(0, y + 0.42 + i * 0.28, 0.42, pitch=-40):
                        k.box('oxidizedSteel', (-1.65, 1.65), (-0.015, 0.015), (-0.13, 0.13), 0, density=0.6)
    # Struts of the lower half: the platforms hang from the walls by these.
    for z in (-14, 14):
        for y in (-18, -12):
            k.beam('oxidizedSteel', (-31.3, y, z), (-27, y + 3.6, z), 0.28, 0.4, 0.03)
            k.beam('oxidizedSteel', (-31.3, y + 3.6, z), (-27, y + 3.6, z), 0.28, 0.34, 0.03)
            k.box('hazard', (-27.1, -26.9), (y + 3.35, y + 3.85), (z - 0.2, z + 0.2), 0.02)
        k.pipe('rust', [(-28.4, -14.4, z - 0.3), (-28.4, -14.4, -z)] if z < 0 else [(-28.4, -8.4, z), (-28.4, -8.4, -z)], 0.34)
    lights.append(('point', (-26, -13, 0), None, AMBER, 26))


def turbine_frame(k):
    """Around the blades that the game turns, far below."""
    k.ring('oxidizedSteel', 15.4, 17.4, (-22, -18.4), 64, 0.1)
    for i in range(32):
        with k.at(yaw=i * 11.25):
            k.box('darkMetal', (17.3, 18), (-22, -19), (-0.18, 0.18), 0.03, '-y')
    for i in range(6):
        with k.at(yaw=i * 60 + 30):
            k.beam('oxidizedSteel', (2.3, -17.6, 0), (15.6, -17.6, 0), 0.5, 0.7, 0.05)
            k.box('hazard', (12, 14.4), (-17.7, -17.4), (-0.256, 0.256), 0)
