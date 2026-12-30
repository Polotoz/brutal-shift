"""UPPER DECK of SECTOR 09: a landing over a freight hall, two armored gates, and a rotor that never left. See hall.py."""

import numpy as np

from hall import (
    COLD, EAST, NORTH, RED, SOUTH, WARM, WEST, Hall, bulkhead, cabinet, low_fixture, trough, unit,
)
from sector_09_transfer import container

LIGHT = '#f1ead9'
GATES = ((WEST, -30, 28), (EAST, 30, 28.5))
COLUMNS = [(x, z) for x in (-12.6, -4.6, 4.6, 12.6) for z in (27.4, 35)]
# Middle of the rotor, over the gap between the landing and the walkway.
ROTOR = (10.05, 24.6)
RAILS = (21.35, 36.25)


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    gates = [(yaw, plane, at, 7, 0, 5, gate) for yaw, plane, at in GATES]
    hall = Hall(k, room, 13, [*gates, *ALCOVES], (), lambda brush: is_custom(k, brush))
    hall.convert()
    lights = hall.lights
    columns(k)
    under_deck(k, lights)
    crane(k)
    rotor(k)
    ceiling(k, lights)
    walls(k, lights)
    hall.stains((12.4, 8.7, 5.2), 8)
    return lights


ALCOVES = [
    # Wall, its plane, place along it, width, bottom, top, what is inside.
    (NORTH, 20, -15.9, 3.4, 0.35, 2.7, 'pipes'),
    (NORTH, 20, 0.2, 4, 0.35, 2.7, 'transformer'),
    (NORTH, 20, 15.9, 3.4, 0.35, 2.7, 'coils'),
    (NORTH, 20, -15.6, 4.6, 6.4, 8.7, 'transformer'),
    (NORTH, 20, 15.6, 4.6, 6.4, 8.7, 'pipes'),
    (SOUTH, 37.5, -8.6, 3.6, 0.35, 2.7, 'coils'),
    (SOUTH, 37.5, 0, 3.6, 0.35, 2.7, 'furnace'),
    (SOUTH, 37.5, 8.6, 3.6, 0.35, 2.7, 'pipes'),
    (SOUTH, 37.5, -11.6, 3, 6.4, 8.7, 'pipes'),
    (SOUTH, 37.5, 11.6, 3, 6.4, 8.7, 'transformer'),
    (SOUTH, 37.5, 27.6, 3, 0.35, 2.7, 'transformer'),
    (SOUTH, 37.5, -28, 2.8, 0.35, 2.7, 'pipes'),
]


def is_custom(k, brush):
    if brush['type'] == 'cylinder':
        (x0, y0, _), (x1, y1, _) = brush['from'], brush['to']
        is_main = y0 == y1 == 9.4
        is_wheel = min(abs(x0), abs(x1)) > 29.6 and y0 == y1 == 2.5
        return is_main or is_wheel
    if brush['type'] != 'box':
        return False
    (x0, y0, z0), (x1, y1, z1) = brush['min'], brush['max']
    if x0 == 18 and brush['material'] == 'paintedSteel' and round(y1 - y0, 3) == 2.6:
        container(k, (x0, x1), (y0, y1), (z0, z1), 'paintBlue', 1)
        return True
    if (x0, x1, z0, z1) == (-20, -17, 25, 27):
        unit(k, (x0, x1), (y0, y1), (z0, z1), 'paintOchre', (NORTH, SOUTH, EAST, WEST))
        return True
    is_gate = brush.get('decorative') and min(abs(x0), abs(x1)) > 29.6 and y1 < 6 and 23 < z0 and z1 < 33.5
    return brush['material'] == 'rust' or bool(is_gate)


def gate(k, lights, yaw, plane, along, width, y0, y1, _):
    """Two leaves as thick as a wall, set back behind it, that bite into each other."""
    half, back = width / 2, -0.62
    with k.at(plane, y0, along, yaw=yaw):
        for s in (-1, 1):
            k.polygon('concreteFrame', [(s * half, 0, back), (s * half, 0, 0), (s * half, y1, 0), (s * half, y1, back)], (-s, 0, 0))
        k.polygon('concreteFrame', [(-half, y1, back), (half, y1, back), (half, y1, 0), (-half, y1, 0)], (0, -1, 0))
        k.polygon('darkMetal', [(-half, 0, back), (half, 0, back), (half, 0, 0), (-half, 0, 0)], (0, 1, 0))
        for z in (-0.38, -0.16):
            k.box('brushedSteel', (-half, half), (0, 0.004), (z - 0.03, z + 0.03), 0, '-y-x+x')
        teeth = 5
        step = y1 / teeth
        for s in (-1, 1):
            k.box('darkMetal', (s * 0.24, s * half), (0.02, y1), (back - 0.05, back + 0.18), 0.02, '-z+y')
            # Armor plates between ribs.
            for i in range(3):
                a, b = 0.34 + i * 1.04, 0.34 + (i + 1) * 1.04 - 0.09
                for h0, h1 in ((0.14, 1.52), (1.66, 3.3), (3.44, 4.88)):
                    k.box('paintGrey' if (i + round(h0)) % 4 else 'oxidizedSteel', sorted((s * a, s * b)), (h0, h1), (back + 0.16, back + 0.24), 0.03, '-z')
                k.box('darkMetal', sorted((s * (b + 0.01), s * (b + 0.08))), (0.02, y1), (back + 0.16, back + 0.34), 0.012, '-z')
            for h in (0.07, 1.59, 3.37, 4.94):
                k.box('oxidizedSteel', (s * 0.3, s * half), (h - 0.06, h + 0.06), (back + 0.16, back + 0.38), 0.015, '-z')
            # Bars that lock the leaves in the wall.
            for h in (0.98, 2.44, 4.1):
                k.tube('brushedSteel', [(s * 1.1, h, back + 0.42), (s * half, h, back + 0.42)], 0.055, 12)
                for at in (1.5, 3.0):
                    k.box('darkMetal', (s * at - 0.11, s * at + 0.11), (h - 0.12, h + 0.12), (back + 0.3, back + 0.52), 0.02)
            # Teeth.
            for i in range(teeth):
                tip = -0.22 if (i + (s > 0)) % 2 else 0.2
                k.box('hazard', sorted((s * 0.3, s * (tip + 0.012))), (i * step + 0.02, (i + 1) * step - 0.01), (back + 0.02, back + 0.26), 0.02, '-z')
            # Frame around the opening, on the wall.
            k.box('darkMetal', (s * half, s * (half + 0.62)), (0, y1), (0, 0.24), 0.03, '-z-y')
            k.box('hazard', (s * (half + 0.002), s * (half + 0.13)), (0, 2.4), (0.2, 0.25), 0.008, '-y-z')
            for h in np.arange(0.5, 5, 0.9):
                with k.at(s * (half + 0.4), h, 0.24, pitch=90):
                    k.bolt(0.045)
            # Ram that pushes the leaf.
            k.tube('oxidizedSteel', [(s * (half + 0.78), 0.3, 0.12), (s * (half + 0.78), 2.9, 0.12)], 0.085, 14, caps=True)
            k.tube('brushedSteel', [(s * (half + 0.78), 2.9, 0.12), (s * (half + 0.78), 4.4, 0.12)], 0.045, 12)
            for h in (0.36, 2.8, 4.4):
                k.box('darkMetal', (s * (half + 0.64), s * (half + 0.92)), (h - 0.08, h + 0.08), (0, 0.22), 0.015, '-z')
            k.box('lampRed', (s * (half + 0.26), s * (half + 0.36)), (2.6, 2.9), (0.24, 0.29), 0.01, '-z')
            lights.append(('point', k.matrix[:3, :3] @ [s * (half + 0.31), 2.75, 0.6] + k.matrix[:3, 3], None, RED, 2.5))
        with k.at(0, 2.5, back + 0.26, pitch=90):
            k.lathe('darkMetal', [(0.74, 0), (0.74, 0.1), (0.66, 0.16), (0.3, 0.16), (0.3, 0.24), (0, 0.24)], 32)
            k.bolts(0.67, 0.14, 12, 0.035)
            k.torus('paintRed', 0.47, 0.035, 0.32, 32, 8)
            for i in range(3):
                with k.at(yaw=i * 60):
                    k.tube('paintRed', [(-0.46, 0.32, 0), (0.46, 0.32, 0)], 0.022, 8)
        # Lintel: its lamp and its text are drawn by the game.
        k.box('concreteFrame', (-half - 0.62, half + 0.62), (y1, y1 + 0.9), (0, 0.36), 0.05, '-z')
        k.box('hazard', (-half, half), (y1 + 0.02, y1 + 0.24), (0.34, 0.372), 0.004, '-z')
        for s in (-1, 1):
            k.box('lampWarm', (s * 0.9, s * 2.5), (y1 - 0.05, y1 - 0.02), (0.06, 0.18), 0, '+y')
        k.box('darkMetal', (-2.7, 2.7), (y1 - 0.02, y1), (0.02, 0.22), 0, '+y')
        ends = [k.matrix[:3, :3] @ [x, y1 - 0.25, 0.3] + k.matrix[:3, 3] for x in (-2.2, 2.2)]
        lights.append(('glow', *ends, WARM, 15))


def columns(k):
    for x, z in COLUMNS:
        with k.at(x, 0, z):
            k.lathe('darkMetal', [(0.7, 0), (0.75, 0), (0.75, 0.2), (0.72, 0.25), (0.7, 0.25)], 28)
            k.lathe('oxidizedSteel', [(0.7, 4.3), (0.74, 4.32), (0.74, 4.5), (1.05, 4.85), (1.05, 4.98), (0.7, 4.98)], 28)
            k.bolts(0.9, 4.985, 12, 0.03)
    for x in (-26, -16, 16, 26):
        with k.at(x, 0, 22.6):
            k.lathe('darkMetal', [(0.45, 0), (0.49, 0), (0.49, 0.16), (0.47, 0.2), (0.45, 0.2)], 24)
            k.lathe('hazard', [(0.454, 0.9), (0.454, 1.4)], 24)
            k.lathe('oxidizedSteel', [(0.45, 4.7), (0.48, 4.72), (0.48, 5.0), (0.72, 5.25), (0.72, 5.4), (0.45, 5.4)], 24)


def under_deck(k, lights):
    """Beams between the columns, then what hangs from them. All of it is far above heads."""
    for x in (-12.6, -4.6, 4.6, 12.6):
        k.box('concreteFrame', (x - 0.42, x + 0.42), (4.98, 5.5), (26.05, 37.5), 0.05, '+y+z')
    for z in (27.4, 35):
        for a, b in ((-14, -13.02), (-12.18, -5.02), (-4.18, 4.18), (5.02, 12.18), (13.02, 14)):
            k.box('concreteFrame', (a, b), (5.02, 5.5), (z - 0.36, z + 0.36), 0.05, '+y')
    for x in (-8.6, 0, 8.6):
        lamp, color = ('lampRed', RED) if x > 0 else ('lampWarm', WARM)
        for z in (29.6, 32.8):
            low_fixture(k, x, 5.24, z, 1.9, 90, lamp)
            lights.append(('glow', (x - 0.9, 5.0, z), (x + 0.9, 5.0, z), color, 3 if x > 0 else 10))
        with k.detail():
            for z in np.arange(28.4, 34.4, 1.2):
                k.box('darkMetal', (x - 2.2, x + 2.2), (5.3, 5.36), (z - 0.04, z + 0.04), 0, '+y')
    # Mains along the hall, under the slab.
    for z, r, material in ((30.7, 0.17, 'paintRed'), (31.2, 0.11, 'brushedSteel'), (31.62, 0.14, 'oxidizedSteel')):
        k.pipe(material, [(-14, 4.72 + r, z), (14, 4.72 + r, z)], r)
    for x in np.arange(-12, 13, 3):
        k.box('darkMetal', (x - 0.03, x + 0.03), (4.66, 4.72), (30.45, 31.85), 0.006)
        for z in (30.47, 31.83):
            k.tube('darkMetal', [(x, 4.7, z), (x, 5.5, z)], 0.018, 5)
    # Edge of the landing: a steel fascia with its brackets.
    for x0, x1 in ((-14, -3), (3, 14)):
        k.box('darkMetal', (x0, x1), (5.04, 5.44), (25.93, 26.03), 0.01, '+z')
        for x in np.arange(x0 + 0.7, x1, 1.6):
            k.box('oxidizedSteel', (x - 0.05, x + 0.05), (5.02, 5.44), (25.88, 25.95), 0.008, '+z')


def crane(k):
    """Overhead crane between the portal frames."""
    y = 11.2
    for z, side in zip(RAILS, (-1, 1)):
        k.box('oxidizedSteel', (-14.55, 14.55), (y - 0.5, y - 0.06), (z - 0.03, z + 0.03), 0, '-x+x')
        for h in (y - 0.53, y - 0.09):
            k.box('oxidizedSteel', (-14.55, 14.55), (h, h + 0.05), (z - 0.17, z + 0.17), 0.006)
        k.box('brushedSteel', (-14.55, 14.55), (y - 0.04, y + 0.03), (z - 0.04, z + 0.04), 0.01, '-y')
        wall = 20 if side < 0 else 37.5
        for x in (-13.8, -9.5, -6, 6, 9.5, 13.8):
            k.box('darkMetal', (x - 0.09, x + 0.09), (y - 0.75, y - 0.53), sorted((wall, z + 0.1 * -side)), 0.012)
            k.beam('darkMetal', (x, y - 1.55, wall), (x, y - 0.72, z), 0.12, 0.12)
        for x in (-3.3, 3.3):
            # Truck on its rail.
            k.box('paintOchre', (x - 0.95, x + 0.95), (y + 0.1, y + 0.46), (z - 0.16, z + 0.16), 0.03)
            for w in (-0.7, 0.7):
                with k.at(x + w, y + 0.16, z - 0.17, pitch=90):
                    k.cylinder('brushedSteel', 0.17, (0, 0.34), 18, 0.02)
            for e in (-1, 1):
                k.box('hazard', (x + e * 0.95, x + e * 1.05), (y + 0.12, y + 0.44), (z - 0.17, z + 0.17), 0.012)
    for x in (-3.3, 3.3):
        k.box('paintOchre', (x - 0.24, x + 0.24), (y + 0.44, y + 1.2), (RAILS[0] - 0.3, RAILS[1] + 0.3), 0.02)
        for h in (y + 0.4, y + 1.18):
            k.box('paintOchre', (x - 0.32, x + 0.32), (h, h + 0.05), (RAILS[0] - 0.3, RAILS[1] + 0.3), 0.008)
        for z in np.arange(RAILS[0] + 1, RAILS[1], 1.85):
            for s in (-1, 1):
                k.box('paintOchre', (x + s * 0.24, x + s * 0.3), (y + 0.44, y + 1.18), (z - 0.03, z + 0.03), 0, '+y-y')
        k.box('hazard', (x - 0.245, x + 0.245), (y + 0.5, y + 0.72), (28.6, 32.6), 0, '-y')
    # Trolley with its winch.
    z = ROTOR[1]
    for w in (-0.75, 0.75):
        k.box('darkMetal', (-3.6, 3.6), (y + 1.24, y + 1.42), (z + w - 0.12, z + w + 0.12), 0.015)
    with k.at(-1.9, y + 1.3, z, roll=-90):
        k.lathe('oxidizedSteel', [(0.36, 0), (0.36, 0.08), (0.24, 0.08), (0.24, 1.72), (0.36, 1.72), (0.36, 1.8), (0, 1.8)], 24)
        for i in range(18):
            k.torus('rubber', 0.255, 0.03, 0.2 + i * 0.08, 20, 5)
    k.box('paintRed', (0.2, 1.3), (y + 1.0, y + 1.55), (z - 0.3, z + 0.3), 0.04)
    k.box('darkMetal', (1.36, 1.9), (y + 1.05, y + 1.5), (z - 0.24, z + 0.24), 0.03)


def rotor(k):
    """Spare rotor of the reactor turbines, forgotten in its slings."""
    y, z = ROTOR
    with k.at(-4.2, y, z, roll=-90):
        k.lathe('brushedSteel', [(0, 0), (0.15, 0), (0.17, 0.03), (0.17, 0.9), (0.24, 0.94), (0.24, 1.7), (0.33, 1.8), (0.33, 6.3), (0.24, 6.4), (0.24, 7.4), (0.17, 7.44), (0.17, 8.2), (0.1, 8.4), (0, 8.4)], 24)
        for i in range(10):
            at = 1.95 + i * 0.45
            tip = 0.9 - 0.028 * abs(i - 6) ** 1.4
            k.lathe('darkMetal', [(0.33, at), (tip - 0.3, at + 0.03), (tip - 0.28, at + 0.09), (tip - 0.28, at + 0.17), (tip - 0.3, at + 0.23), (0.33, at + 0.26)], 28)
            for j in range(22):
                with k.at(0, at + 0.13, 0, yaw=j * 360 / 22 + i * 7):
                    with k.at(tip - 0.14, 0, 0, roll=0, pitch=32):
                        k.box('copper' if i % 3 == 1 else 'brushedSteel', (-0.15, 0.14), (-0.1, 0.1), (-0.009, 0.009), 0, density=0.5)
            k.torus('oxidizedSteel', tip, 0.013, at + 0.13, 36, 5)
        for at in (1.3, 6.9):
            k.lathe('rubber', [(0.24, at - 0.16), (0.27, at - 0.16), (0.27, at + 0.16), (0.24, at + 0.16)], 24)
        for at in (0.42, 7.8):
            k.lathe('hazard', [(0.17, at - 0.2), (0.176, at - 0.2), (0.176, at + 0.2), (0.17, at + 0.2)], 24)
    # Spreader and slings.
    k.box('paintOchre', (-3.3, 3.3), (y + 1.32, y + 1.52), (z - 0.1, z + 0.1), 0.02)
    k.box('hazard', (-0.5, 0.5), (y + 1.34, y + 1.5), (z - 0.104, z + 0.104), 0)
    for x in (-2.9, 2.7):
        for s in (-1, 1):
            k.tube('rubber', [(x, y - 0.24, z + s * 0.12), (x, y + 0.1, z + s * 0.29), (x, y + 1.33, z + s * 0.05)], 0.03, 6, 0.12)
        k.tube('rubber', [(x, y - 0.255, z - 0.13), (x, y - 0.255, z + 0.13)], 0.03, 6)
    for x in (-1.6, -1.0):
        for s in (-1, 1):
            k.tube('brushedSteel', [(x + s * 0.05, y + 1.5, z), (x + s * 0.05, 12.3, z + 0.2)], 0.015, 5)


def ceiling(k, lights):
    for x in (-27, -22, -18.6, -10, -5, 0, 5, 10, 18.6, 22, 27):
        k.box('concreteFrame', (x - 0.22, x + 0.22), (12.62, 13), (20, 37.5), 0.04, '+y-z+z')
    for x in (-23.5, 0, 23.5):
        for a in (x - 2.4, x + 2.4):
            trough(k, a, 12.3, 30.4, 3.4, 90)
        lights.append(('strip', (x - 4.4, 12.1, 30.4), (x + 4.4, 12.1, 30.4), LIGHT, 250))
    # Air duct over the walkway.
    y0, y1, z0, z1 = 11.75, 12.55, 20.75, 21.95
    for a, b in ((-29.9, -16.5), (16.5, 29.9)):
        k.box('brushedSteel', (a, b), (y0, y1), (z0, z1), 0.02, '-x+x')
        for x in np.arange(a + 1.1, b, 2.2):
            k.box('oxidizedSteel', (x - 0.04, x + 0.04), (y0 - 0.04, y1 + 0.04), (z0 - 0.04, z1 + 0.04), 0.006)
            k.box('rubber', (x + 0.45, x + 1.35), (y0 - 0.006, y0), (z0 + 0.2, z1 - 0.2), 0, '+y')
            for z in np.arange(z0 + 0.28, z1 - 0.2, 0.14):
                with k.at(x + 0.9, y0 - 0.012, z, pitch=35):
                    k.box('darkMetal', (-0.45, 0.45), (-0.004, 0.004), (-0.045, 0.045), 0, density=0.5)
            for z in (z0 + 0.1, z1 - 0.1):
                k.tube('darkMetal', [(x, y1, z), (x, 13, z)], 0.018, 5)
    # Tray of cables from one gate to the other.
    y, z = 10.2, 33.6
    for s in (-0.24, 0.24):
        k.box('darkMetal', (-29.9, 29.9), (y, y + 0.1), (z + s - 0.012, z + s + 0.012), 0, '-x+x')
    for x in np.arange(-29.4, 29.9, 0.7):
        k.box('darkMetal', (x - 0.03, x + 0.03), (y, y + 0.02), (z - 0.24, z + 0.24), 0, density=0.6)
    for i, r in enumerate((0.05, 0.03, 0.045, 0.035, 0.03)):
        k.tube('rubber', [(-29.9, y + 0.02 + r, z - 0.17 + i * 0.085), (29.9, y + 0.02 + r, z - 0.17 + i * 0.085)], r, 6, density=0.5)
    for x in (-27, -18, -12, -6, 0, 6, 12, 18, 27):
        for s in (-0.25, 0.25):
            k.tube('darkMetal', [(x, y, z + s), (x, 13, z + s)], 0.018, 5)


def walls(k, lights):
    for x in (-14, 0, 14):
        bulkhead(k, lights, x, 4.4, 20, NORTH, 'lampWarm', WARM, 7)
    for x in (-4.6, 4.6):
        bulkhead(k, lights, x, 4.4, 37.5, SOUTH, 'lampRed', RED, 4)
    for x in (-19, 19):
        bulkhead(k, lights, x, 8.4, 37.5, SOUTH, 'lampWarm', WARM, 10)
    for x in (-24, 24):
        bulkhead(k, lights, x, 8.2, 20, NORTH, 'lampWarm', WARM, 9)
    cabinet(k, NORTH, 20, 4.2)
    # Mains in the corners, on the brackets of the wall.
    for s, material in ((-1, 'oxidizedSteel'), (1, 'paintRed')):
        for y, z, r in ((9.4, 37, 0.32), (10.1, 37.16, 0.16)):
            k.pipe(material if r > 0.2 else 'copper', [(s * 29.9, y, z), (s * 17, y, z), (s * 16.45, y, z)], r)
            for x in (28, 24, 20.4):
                k.box('darkMetal', (s * x - 0.05, s * x + 0.05), (y - r - 0.06, y - r), (z - r, 37.5), 0.01, '+z')
                with k.at(s * x, y, z, roll=90):
                    k.torus('darkMetal', r + 0.005, 0.018, 0, 24, 6)
    # Sides of the ramp and of the stairs.
    k.beam('oxidizedSteel', (-26, 0.02, 31.985), (-14, 5.82, 31.985), 0.03, 0.3, 0.006)
    k.beam('oxidizedSteel', (25, 0.02, 32.985), (14, 5.82, 32.985), 0.03, 0.3, 0.006)
    # Observation slits of the control room behind the south wall.
    for x in (-3.2, 3.2):
        with k.at(x, 6.9, 37.5, yaw=SOUTH):
            k.box('darkMetal', (-1.7, 1.7), (0, 0.72), (0, 0.05), 0.015, '-z')
            k.box('rubber', (-1.5, 1.5), (0.14, 0.58), (0.05, 0.054), 0, '-z')
            k.box('lampCold', (-1.44, 1.44), (0.17, 0.2), (0.054, 0.058), 0, '-z')
            for a in (-0.75, 0, 0.75):
                k.box('darkMetal', (a - 0.03, a + 0.03), (0.1, 0.62), (0.05, 0.07), 0.004, '-z')
        lights.append(('glow', (x - 1.2, 7.1, 37.15), (x + 1.2, 7.1, 37.15), COLD, 2.5))
