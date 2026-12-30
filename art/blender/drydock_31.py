"""DRYDOCK 31: a submarine being cut in two, between a furnace and its cooling plant. See arena.py."""

import math

import numpy as np

from arena import Arena, turned
from hall import AMBER

LIGHTMAPS = {'drydock-31-hall': 3072}
HULL_Y, HULL = -2.2, 3.6


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    is_hall = room['id'].endswith('hall')
    arena = Arena(
        k, room,
        kinds=lambda x, z: ('furnace', 'pipes', 'transformer') if x < -31 else ('coils', 'pipes', 'transformer') if x > 31 else ('pipes', 'transformer'),
        paint=lambda x, z: ('paintRed', 'paintOchre', 'paintGrey')[int(abs(x)) % 3] if x < 0 else ('paintBlue', 'paintGrey', 'paintOchre')[int(abs(x)) % 3],
        is_custom=is_submarine if is_hall else is_plant,
    )
    arena.convert()
    arena.stains((14.6, 8.8, 4.4), 5)
    if is_hall:
        turned(k, lambda side: hull(k, arena.lights))
        sail(k)
        silos(k)
        crane(k)
    elif room['id'].endswith('east'):
        tanks(k)
    return arena.lights


def is_submarine(brush):
    low, high = brush.get('min'), brush.get('max')
    if brush['type'] == 'cylinder':
        a, b = brush['from'], brush['to']
        return (a[1] == b[1] == HULL_Y and a[2] == 0) or (a[1] > 4.5 and a[2] == 0 and brush['radius'] == 0.09) or (a[1] == 3.4 and brush['radius'] == 0.8)
    if brush['type'] != 'box':
        return False
    is_cut = brush.get('decorative') and min(abs(low[0]), abs(high[0])) > 2.27 and max(abs(low[0]), abs(high[0])) < 2.35 and high[1] < 1
    is_sail = low[0] in (-12.4, -11.8, 8.2) and low[1] >= 1.6 and high[2] <= 1
    is_crane = low[1] >= 12.4 and brush['material'] in ('paintedSteel', 'rust') or (low[1] == 13.6 and brush['material'] == 'steel')
    is_plate = brush['material'] == 'rust' and low[1] == 9.6
    return is_cut or is_sail or is_crane or is_plate


def hull(k, lights):
    """Half a submarine, its cut toward the middle of the map, its end toward the west."""
    with k.at(0, HULL_Y, 0, roll=90):
        # The local Y axis goes from the cut to the end.
        around = 48
        plates = np.linspace(2.4, 16.6, 9)
        for i, (a, b) in enumerate(zip(plates, plates[1:])):
            for j in range(4):
                turn = 45 + j * 90 + (i % 2) * 24
                k.lathe('darkMetal' if (i * 3 + j) % 7 else 'oxidizedSteel', [(HULL - 0.02, a), (HULL, a + 0.02), (HULL, b - 0.02), (HULL - 0.02, b)], around // 4, (turn, turn + 90))
        for y in (4.6, 8, 11.4, 14.8):
            k.lathe('rust', [(HULL, y), (HULL + 0.045, y + 0.02), (HULL + 0.045, y + 0.28), (HULL, y + 0.3)], around)
            with k.detail():
                for i in range(48):
                    with k.at(yaw=i * 7.5):
                        with k.at(HULL + 0.04, y + 0.15, 0, roll=-90):
                            k.lathe('brushedSteel', [(0.03, 0), (0.02, 0.018), (0, 0.02)], 6, density=0.5)
        # The end follows the steps that stop people.
        k.lathe('darkMetal', [(HULL, 16.6), (HULL - 0.08, 17), (3.14, 17.12), (3.1, 17.4), (3.02, 18.5), (2.4, 18.68), (2.2, 18.8), (2.12, 19.9), (1.3, 20.06), (1.1, 20.2)], around)
        k.lathe('rust', [(1.1, 20.2), (1.06, 20.72), (0.8, 20.8), (0, 20.8)], 32)
        for r, y in ((3.08, 17.7), (2.18, 19.2)):
            k.torus('brushedSteel', r, 0.02, y, around, 6)
        # The cut: burnt edges, double hull, bulkhead with its decks.
        k.lathe('lampAmber', [(HULL - 0.13, 2.375), (HULL - 0.01, 2.375)], around)
        k.lathe('oxidizedSteel', [(HULL, 2.4), (HULL - 0.01, 2.37), (HULL - 0.13, 2.37), (HULL - 0.14, 2.7)], around)
        k.lathe('rust', [(HULL - 0.14, 2.4), (3.12, 2.38), (3.1, 2.7)], around)
        k.lathe('rubber', [(3.12, 2.42), (0, 2.42)], around, is_cap=True)
        for i in range(24):
            # Frames between both hulls.
            with k.at(yaw=i * 15):
                k.box('oxidizedSteel', (3.1, HULL - 0.12), (2.34, 2.42), (-0.05, 0.05), 0.01)
    # Decks and what they carried, cut at the same place.
    x = lambda a, b: (-a, -b)
    inside = lambda y: math.sqrt(max(0, 3.05**2 - (y - HULL_Y) ** 2))
    for y in (-3.9, -2.2, -0.5):
        k.box('oxidizedSteel', x(2.28, 2.42), (y, y + 0.16), (-inside(y), inside(y)), 0.01)
        k.box('rubber', x(2.36, 2.42), (y - 0.2, y), (-inside(y) + 0.1, inside(y) - 0.1), 0)
        for z in np.arange(-2.4, 2.5, 0.6):
            k.box('darkMetal', x(2.3, 2.42), (y - 0.14, y), (z - 0.03, z + 0.03), 0)
    for y0, y1, z, material in (
        (-3.7, -2.4, -1.5, 'paintGrey'), (-3.7, -2.4, 1.2, 'paintRed'), (-2.0, -0.7, -2.1, 'paintBlue'), (-2.0, -0.7, 0.4, 'paintGrey'),
        (-2.0, -0.7, 1.9, 'paintOchre'), (-0.3, 0.55, -0.9, 'paintGrey'), (-0.3, 0.55, 0.8, 'paintBlue'),
    ):
        k.box(material, x(2.33, 2.42), (y0, y1), (z - 0.5, z + 0.5), 0.03)
        k.box('lampAmber', x(2.32, 2.34), (y1 - 0.24, y1 - 0.2), (z - 0.3, z - 0.1), 0)
    for i, z in enumerate((-2.55, -0.75, -0.2, 1.6, 2.5)):
        for y in (-3.05, -1.35):
            with k.at(-2.36, y + i * 0.09, z, roll=90):
                k.lathe('copper' if i % 2 else 'rust', [(0.09 + 0.02 * i, -0.02), (0.09 + 0.02 * i, 0.09), (0.06 + 0.02 * i, 0.09)], 14)
    for z in (-1.7, 0.1, 1.6):
        k.cable((-2.33, 0.6, z), (-2.33, -1.6, z + 0.5), 0.5, 0.02)
    lights.append(('glow', (-1.7, -1, -2), (-1.7, -1, 2), AMBER, 7))
    # Cradle.
    for at in (6, 13):
        for s in (-1, 1):
            k.box('hazard', x(at - 1.004, at + 1.004), (-4.72, -4.42), (s * 2.6, s * 2.604), 0)
    # Draught marks and handrail pads on the walkable deck.
    for z in (-2.2, 2.2):
        k.box('darkMetal', x(2.4, 16), (1.52, 1.603), (z - 0.03, z + 0.03), 0.01)
    # Hatch, flush with the deck.
    with k.at(-5.4, 1.6, 0):
        k.lathe('oxidizedSteel', [(0.62, -0.02), (0.6, 0.02), (0.5, 0.02), (0.48, 0.008)], 28)
        k.lathe('paintRed', [(0.48, 0.008), (0, 0.008)], 24)


def sail(k):
    """In the west: the tower, with rounded ends inside the box that collides."""
    def tower(material, x0, x1, y0, y1, half, skip=''):
        r = half * 0.9
        ends = lambda c, a0, a1: [(c + r * math.cos(t), half * math.sin(t)) for t in np.linspace(a0, a1, 7)]
        outline = [*ends(x1 - r, -math.pi / 2, math.pi / 2), *ends(x0 + r, math.pi / 2, math.pi * 1.5)]
        k.prism(material, outline, (y0, y1), 0.05, skip)

    # Corners first: they collide, so they must be seen.
    k.box('darkMetal', (-12.4, -8.2), (1.6, 1.9), (-1, 1), 0.04, '-y')
    k.box('darkMetal', (-12.4, -8.2), (4.36, 4.6), (-1, 1), 0.04)
    for x in (-12.34, -8.26):
        for z in (-0.94, 0.94):
            k.tube('oxidizedSteel', [(x, 1.9, z), (x, 4.36, z)], 0.055, 10)
    tower('darkMetal', -12.36, -8.24, 1.88, 4.38, 0.985, '-y+y')
    for z in (-1, 1):
        for y in np.arange(2.1, 4.4, 0.34):
            k.tube('brushedSteel', [(-9.1, y, z * 0.985), (-9.1, y, z * 1.03), (-8.7, y, z * 1.03), (-8.7, y, z * 0.985)], 0.016, 6, 0.02)
        for x in (-11.6, -10.9, -10.2):
            with k.at(x, 3.5, z * 0.98, pitch=90 * z):
                k.lathe('brushedSteel', [(0.17, 0), (0.17, 0.02), (0.12, 0.03)], 18)
                k.lathe('lampAmber', [(0.12, 0.012), (0, 0.012)], 14)
    k.box('lampRed', (-12.44, -12.38), (4.1, 4.2), (-0.3, 0.3), 0.01)
    k.box('rust', (-11.8, -9), (4.6, 4.8), (-0.8, 0.8), 0.03, '-y')
    for x in (-11.2, -10.3, -9.6):
        top = 6.4 + x + 11.2
        k.tube('oxidizedSteel', [(x, 4.8, 0), (x, 4.8 + (top - 4.8) * 0.6, 0)], 0.09, 14)
        k.tube('brushedSteel', [(x, 4.8 + (top - 4.8) * 0.6, 0), (x, top, 0)], 0.06, 12, caps=True)
        k.box('darkMetal', (x - 0.12, x + 0.08), (top - 0.2, top), (-0.08, 0.08), 0.02)
    k.box('lampCold', (-11.33, -11.31), (6.24, 6.34), (-0.05, 0.05), 0)


def silos(k):
    """In the east: missile hatches, one of them half open for good."""
    k.box('darkMetal', (8.2, 12.4), (1.6, 3.4), (-1, 1), 0.06, '-y')
    for z, s in ((-1, -1), (1, 1)):
        for x in np.arange(8.5, 12.3, 0.62):
            k.box('oxidizedSteel', (x - 0.05, x + 0.05), (1.66, 3.3), (z, z + s * 0.03), 0.008)
        k.box('hazard', (8.24, 12.36), (3.05, 3.25), (z + s * 0.03, z + s * 0.036), 0)
    for x in (9.2, 11.4):
        with k.at(x, 0, 0):
            k.lathe('oxidizedSteel', [(0.8, 3.4), (0.8, 3.52), (0.74, 3.56), (0.74, 3.66), (0.6, 3.7), (0, 3.7)], 36)
            k.lathe('hazard', [(0.802, 3.42), (0.802, 3.5)], 36)
            k.bolts(0.68, 3.68, 14, 0.026)
            k.torus('paintRed', 0.24, 0.022, 3.74, 24, 6)
            k.tube('darkMetal', [(0, 3.7, 0), (0, 3.76, 0)], 0.05, 10, caps=True)
    k.box('oxidizedSteel', (13, 13.3), (1.6, 2.3), (-0.5, 0.5), 0.04, '-y')


def crane(k):
    """Gantry crane over the dock, and the plate it was lifting."""
    for s in (-1, 1):
        x0, x1 = sorted((s * 2.3, s * 3.2))
        k.box('paintOchre', (x0 + 0.12, x1 - 0.12), (12.46, 13.54), (-26, 26), 0, '-z+z')
        for y in (12.4, 13.5):
            k.box('paintOchre', (x0, x1), (y, y + 0.1), (-26, 26), 0.02, '-z+z')
        for z in np.arange(-25, 26, 2):
            for x in (x0 + 0.02, x1 - 0.02):
                k.box('paintOchre', (x - 0.02 if x > (x0 + x1) / 2 else x, x + 0.02 if x < (x0 + x1) / 2 else x), (12.5, 13.5), (z - 0.04, z + 0.04), 0, '+y-y')
        for z in (-20, 20):
            k.box('hazard', (x0 + 0.11, x1 - 0.11), (12.6, 12.95), (z - 1.2, z + 1.2), 0, '-y+y')
        k.box('brushedSteel', (s * 2.75 - 0.05, s * 2.75 + 0.05), (13.6, 13.66), (-26, 26), 0.01, '-y-z+z')
        for z in (-1.5, 1.5):
            with k.at(s * 2.55, 13.86, z, roll=-90):
                k.cylinder('brushedSteel', 0.24, (0, 0.4), 20, 0.03)
    k.box('darkMetal', (-3.3, 3.3), (13.95, 14.2), (-2, 2), 0.04)
    k.box('paintGrey', (0.6, 2.9), (14.2, 15.1), (-1.5, 0.4), 0.05)
    with k.at(-2.6, 14.75, 0.2, roll=-90):
        k.lathe('oxidizedSteel', [(0.52, 0), (0.52, 0.08), (0.36, 0.08), (0.36, 2.3), (0.52, 2.3), (0.52, 2.38), (0, 2.38)], 28)
        for i in range(17):
            k.torus('rubber', 0.375, 0.045, 0.2 + i * 0.12, 20, 5)
    for x in (-1.2, 1.2):
        k.tube('brushedSteel', [(x * 0.3, 13.95, 0), (x * 0.3, 12.6, 0)], 0.03, 6)
        k.tube('brushedSteel', [(x * 0.3, 12.6, 0), (x, 11.35, 0)], 0.025, 6)
    k.box('paintRed', (-0.5, 0.5), (12.4, 12.75), (-0.16, 0.16), 0.05)
    # Curved plate, cut out with a torch.
    with k.at(0, 10.5, -HULL + 0.06, pitch=0):
        k.lathe('oxidizedSteel', [(HULL, -0.9), (HULL, 0.9)], 10, (67, 113))
        k.lathe('rust', [(HULL - 0.1, 0.9), (HULL - 0.1, -0.9)], 10, (67, 113))
        for y in (-0.9, 0.9):
            k.lathe('lampAmber', [(HULL - 0.1, y), (HULL, y)] if y < 0 else [(HULL, y), (HULL - 0.1, y)], 10, (67, 113))


def is_plant(brush):
    """The coolant tanks of the east."""
    return brush['type'] == 'cylinder' and abs(brush['from'][0]) == 44.3 and brush['radius'] >= 1.5


def tanks(k):
    for z in (-4, 0, 4):
        with k.at(44.3, 0, z):
            k.lathe('darkMetal', [(1.65, 0), (1.65, 0.22), (1.55, 0.3), (1.5, 0.3)], 40)
            k.lathe('paintBlue', [(1.5, 0.3), (1.5, 4.0)], 40)
            k.lathe('paintBlue', [(1.5, 4.0), (1.42, 4.3), (1.1, 4.54), (0.4, 4.6), (0, 4.6)], 40)
            for y in (1.4, 2.4, 3.4):
                k.lathe('brushedSteel', [(1.5, y), (1.545, y + 0.02), (1.545, y + 0.14), (1.5, y + 0.16)], 40)
            k.bolts(1.58, 0.29, 20, 0.03)
            k.tube('oxidizedSteel', [(0, 4.55, 0), (0, 5.2, 0), (1.5, 5.2, 0)], 0.14, 12)
            # Gauge, on the side of the hall.
            with k.at(-1.5, 0, 0, yaw=-90):
                k.box('darkMetal', (-0.13, 0.13), (1.0, 3.2), (0, 0.04), 0.012, '-z')
                k.box('lampCold', (-0.05, 0.05), (1.1, 1.3 + abs(z) * 0.35), (0.04, 0.046), 0, '-z')
                k.box('hazard', (0.35, 0.95), (1.75, 2.15), (-0.18, -0.1), 0)
