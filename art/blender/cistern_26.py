"""CISTERN 26: a drained reservoir around the pump that emptied it. See arena.py."""

import math

import numpy as np

from arena import Arena, turned
from hall import COLD

LIGHTMAPS = {'cistern-26': 3072}


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    decals = [np.mean(s['points'], 0) for s in room['inside'] if s['decal'] >= 0]

    def niches(middle, low, high):
        """In the outer wall, on both floors, one side out of two."""
        radius, degrees = math.hypot(*middle), math.degrees(math.atan2(middle[1], middle[0])) % 180
        if radius < 19:
            return
        # The second floor first: the rest of the wall is then cut again.
        for floor in (5, 0):
            is_free = not any(math.dist((d[0], d[2]), middle) < 2.6 and floor < d[1] < floor + 3 for d in decals)
            sector = round(degrees / 15 - 0.5)
            if low <= floor + 1e-3 and high > floor + 2.8 and is_free and sector % 2 == (floor == 5) and (floor or 25 < degrees < 155):
                kinds = ('pipes', 'coils', 'pipes', 'transformer') if degrees < 90 else ('coils', 'pipes', 'furnace', 'pipes')
                yield 3, floor + 0.35, floor + 2.7, kinds[sector % 4]

    arena = Arena(
        k, room, kinds=lambda x, z: ('pipes',), paint=lambda x, z: 'paintBlue', is_custom=is_pump, niches=niches,
        restyle=lambda brush: 'tiles' if brush['material'] == 'concreteDark' and brush.get('y1') == -0.6 else None,
    )
    arena.convert()
    pump(k)
    motor(k, arena.lights)
    turned(k, lambda side: intakes(k, side))
    vault(k)
    return arena.lights


def is_pump(brush):
    if brush['type'] != 'cylinder':
        return False
    (x0, y0, z0), (x1, y1, z1) = brush['from'], brush['to']
    on_axis = max(abs(x0), abs(z0), abs(x1), abs(z1)) < 0.01
    is_intake = y0 == y1 == -2.6
    is_riser = brush['radius'] == 0.22 and abs(math.hypot(x0, z0) - 2.9) < 0.01
    return on_axis or is_intake or is_riser


def pump(k):
    """Casing in three bolted rings, with the pipes it fed."""
    r = 2.39
    k.lathe('oxidizedSteel', [(r, -4), (r + 0.14, -4), (r + 0.14, -3.86), (r + 0.02, -3.8), (r, -3.7)], 48)
    k.bolts(r + 0.09, -3.86, 28, 0.035)
    k.lathe('paintBlue', [(r, -3.7), (r, 4.5)], 48)
    for y in (-3.2, -0.4, 3.4):
        k.lathe('oxidizedSteel', [(r, y), (r + 0.12, y + 0.01), (r + 0.12, y + 0.2), (r + 0.05, y + 0.22), (r + 0.05, y + 0.28), (r + 0.12, y + 0.3), (r + 0.12, y + 0.49), (r, y + 0.5)], 48)
        with k.detail():
            for i in range(30):
                with k.at(yaw=i * 12):
                    with k.at(r + 0.085, y + 0.5, 0):
                        k.bolt(0.032)
    for i in range(12):
        with k.at(yaw=i * 30 + 15):
            for y0, y1 in ((-2.68, -0.42), (0.12, 1.7)):
                k.box('paintBlue', (r - 0.02, r + 0.06), (y0, y1), (-0.035, 0.035), 0.008, '-x')
    # Windows on the water that is gone.
    for turn in (45, 135, 225, 315):
        with k.at(yaw=turn):
            with k.at(r - 0.02, -1.6, 0, roll=-90):
                k.lathe('brushedSteel', [(0.36, 0), (0.36, 0.06), (0.32, 0.075), (0.26, 0.075), (0.25, 0.03)], 28)
                k.lathe('lampCold', [(0.25, 0.034), (0, 0.034)], 24)
                k.bolts(0.31, 0.075, 10, 0.016)
    for degrees in (30, 90, 150, 210, 270, 330):
        with k.at(yaw=-degrees):
            k.pipe('rust', [(2.9, -4, 0), (2.9, 4.5, 0)], 0.22)
            with k.at(2.9, -3.98, 0):
                k.cylinder('darkMetal', 0.34, (0, 0.1), 20, 0.02)
            for y in (-2.2, 2.6):
                k.box('darkMetal', (r - 0.05, 2.9), (y, y + 0.07), (-0.05, 0.05), 0.01)
            if degrees % 60 == 30 and degrees % 180 != 90:
                with k.at(3.13, 0.6, 0, roll=-90):
                    k.cylinder('darkMetal', 0.07, (-0.04, 0.14), 12)
                    k.torus('paintRed', 0.2, 0.024, 0.14, 24, 6)
                    for turn in (0, 60, 120):
                        with k.at(yaw=turn):
                            k.tube('paintRed', [(-0.19, 0.14, 0), (0.19, 0.14, 0)], 0.013, 6)
    # Drain around it.
    k.ring('grating', 3.3, 3.75, (-4, -3.985), 48, 0)


def motor(k, lights):
    """On the platform: the motor, then the shaft that hangs it from the vault."""
    k.lathe('darkMetal', [(1.2, 5), (1.24, 5), (1.24, 5.16), (1.18, 5.2), (1.18, 5.9), (1.24, 5.94), (1.24, 6)], 40)
    k.bolts(1.21, 5.16, 16, 0.025)
    k.lathe('paintOchre', [(1.24, 6), (1.3, 6.03), (1.3, 6.57), (1.24, 6.6)], 40)
    k.lathe('oxidizedSteel', [(1.12, 6.6), (1.12, 7.4)], 40)
    k.lathe('lampCold', [(1.2, 7.4), (1.235, 7.42), (1.235, 7.58), (1.2, 7.6)], 40)
    k.lathe('oxidizedSteel', [(1.12, 7.6), (1.12, 8.9), (1.2, 8.94), (1.2, 9.2), (1, 9.4), (0.42, 9.46)], 40)
    for i in range(40):
        # Cooling fins, as wide as the column that stops people.
        with k.at(yaw=i * 9):
            for y0, y1 in ((6.62, 7.38), (7.62, 8.88)):
                k.box('oxidizedSteel', (1.1, 1.19), (y0, y1), (-0.012, 0.012), 0, '-x', density=0.6)
    k.tube('brushedSteel', [(0, 9.4, 0), (0, 14, 0)], 0.2, 20)
    for y in (10.2, 12.4):
        with k.at(0, y, 0):
            k.flange('darkMetal', 0.3, 0.12, 8)
    for i in range(6):
        with k.at(yaw=i * 60 + 15):
            k.tube('rubber', [(1.1, 9.2, 0), (1.35, 9.9, 0), (0.9, 11.4, 0), (0.6, 14, 0)], 0.04, 6, 0.4)
    k.box('paintGrey', (1.16, 1.24), (5.45, 5.85), (-0.24, 0.24), 0.012, '-x')
    k.box('lampAmber', (1.24, 1.25), (5.72, 5.76), (-0.16, -0.04), 0, '-x')


def intakes(k, side):
    """Mouths of the pipes that filled the basin, closed by bars."""
    for degrees in (75, 105):
        with k.at(yaw=-degrees):
            with k.at(9.95, -2.6, 0, roll=90):
                # The local Y axis now goes toward the middle.
                k.lathe('rust', [(0.8, 0), (0.8, 0.74), (0.9, 0.76), (0.9, 0.88), (0.8, 0.9), (0.68, 0.88), (0.66, 0.4)], 32)
                k.lathe('rubber', [(0.66, 0.4), (0, 0.4)], 28)
                k.bolts(0.85, 0.88, 14, 0.028)
                for i in range(-2, 3):
                    reach = math.sqrt(0.68**2 - (i * 0.24) ** 2)
                    k.tube('oxidizedSteel', [(-reach, 0.82, i * 0.24), (reach, 0.82, i * 0.24)], 0.02, 6)


def vault(k):
    """Ribs of the vault above the hall, between two rings."""
    k.ring('concreteFrame', 12.7, 13.5, (13.2, 14), 48, 0.05)
    k.ring('concreteFrame', 1.2, 2, (13.1, 14), 32, 0.05)
    for i in range(12):
        with k.at(yaw=i * 30 + 15):
            k.box('concreteFrame', (1.9, 12.8), (13.35, 14), (-0.22, 0.22), 0.04, '+y-x+x')
            k.box('oxidizedSteel', (2.2, 12.6), (13.3, 13.36), (-0.12, 0.12), 0.01, '+y')
    k.torus('rust', 11.2, 0.16, 12.7, 72, 10)
    k.torus('copper', 10.8, 0.08, 12.75, 72, 8)
    for i in range(12):
        with k.at(yaw=i * 30 + 15):
            k.box('darkMetal', (10.6, 11.5), (12.48, 12.54), (-0.05, 0.05), 0.01)
            for x in (10.66, 11.44):
                k.tube('darkMetal', [(x, 12.5, 0), (x, 13.36, 0)], 0.02, 5)
