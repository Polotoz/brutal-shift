"""MAINTENANCE of SECTOR 09: the tunnels that leave the ring around the pit. The ring belongs to the reactor. See hall.py."""

import numpy as np

from hall import AMBER, COLD, EAST, NORTH, SOUTH, WARM, WEST, Hall, bulkhead, low_fixture

LOW, TOP = -4.65, -2.5
ALCOVES = [
    # Wall, its plane, place along it, width, bottom, top, what is inside.
    # Toward COOLING.
    (NORTH, -3, -16.15, 2.6, LOW, TOP, 'coils'),
    (NORTH, -3, -21, 4, LOW, TOP, 'pipes'),
    (SOUTH, 3, -16.15, 2.6, LOW, TOP, 'pipes'),
    (WEST, -24, 0, 3.8, LOW, TOP, 'coils'),
    # Toward TRANSFER.
    (WEST, -2.5, -16.15, 2.6, LOW, TOP, 'transformer'),
    (EAST, 2.5, -16.15, 2.6, LOW, TOP, 'pipes'),
    (WEST, -2.5, -19.9, 2.6, LOW, TOP, 'pipes'),
    (WEST, -2.5, -24.5, 3, LOW, TOP, 'pipes'),
    (EAST, 2.5, -24.5, 3, LOW, TOP, 'transformer'),
    # Toward FOUNDRY.
    (NORTH, -9, 16.15, 2.8, LOW, TOP, 'furnace'),
    (SOUTH, -5, 16.15, 2.8, LOW, TOP, 'pipes'),
    (NORTH, -9, 19.4, 2, LOW, TOP, 'pipes'),
    (SOUTH, -5, 19.4, 2, LOW, TOP, 'furnace'),
    (EAST, 25, -7, 3, LOW, TOP, 'furnace'),
]


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    for surface in room['inside']:
        if surface['decal'] >= 0 and surface['normal'][0] == -1:
            # LEVEL -5: a rib would cut it in two.
            surface['points'] = [[2.48, y - 0.6, z - 1.9] for _, y, z in surface['points']]
    hall = Hall(k, room, -1, ALCOVES, is_custom=lambda brush: is_custom(k, brush))
    hall.convert()
    lights = hall.lights
    for x, z, length, yaw, lamp, color, power in (
        (-19, 0, 3, 90, 'lampCold', COLD, 17), (17, -7, 2.4, 90, 'lampAmber', AMBER, 13), (0, -18, 3, 0, 'lampWarm', WARM, 15),
    ):
        low_fixture(k, x, -1.32, z, length, yaw, lamp)
        a, b = (length / 2, 0) if yaw else (0, length / 2)
        lights.append(('strip', (x - a, -1.52, z - b), (x + a, -1.52, z + b), color, power))
    bulkhead(k, lights, -24, -2.4, 8, WEST, 'lampCold', COLD, 9)
    bulkhead(k, lights, -20, -2.9, 5, EAST, 'lampWarm', WARM, 5)
    trays(k)
    floors(k)
    hall.stains((-1.05,), 5)
    return lights


def is_custom(k, brush):
    if brush['type'] == 'cylinder' and brush['radius'] >= 0.2 and brush['from'][1] == brush['to'][1]:
        k.pipe('rust' if brush['material'] == 'rust' else 'oxidizedSteel', [brush['from'], brush['to']], brush['radius'])
        return True
    if brush['type'] != 'box' or not brush.get('decorative') or brush['material'] != 'steel':
        return False
    rib(k, brush['min'], brush['max'])
    return True


def rib(k, low, high):
    """Steel arch of a tunnel, in three pieces: bolted flanges around a web."""
    size = np.subtract(high, low)
    flat = 0 if size[0] < size[2] else 2
    if size[1] < 1:
        # Beam.
        sides = [(low[i], high[i]) for i in range(3)]
        across = 0 if size[0] < 0.5 else 2
        k.box('oxidizedSteel', *sides, 0.012, '+y')
        a, b = low[across], high[across]
        for at in (a, b):
            edge = list(sides)
            edge[across] = (at - 0.02, at + 0.02)
            edge[1] = (low[1] - 0.05, high[1])
            k.box('darkMetal', *edge, 0.006, '+y')
        return
    sides = [(low[i], high[i]) for i in range(3)]
    k.box('oxidizedSteel', *sides, 0.012, '-y')
    along = 2 - flat
    foot = list(sides)
    foot[1] = (low[1], low[1] + 0.24)
    foot[along] = (low[along] - 0.03, high[along] + 0.03)
    k.box('darkMetal', *foot, 0.012, '-y')
    band = list(sides)
    band[1] = (low[1] + 0.9, low[1] + 1.5)
    band[along] = (low[along] - 0.003, high[along] + 0.003)
    band[flat] = (low[flat] - 0.003, high[flat] + 0.003)
    k.box('hazard', *band, 0)


def trays(k):
    """Cables under the ceiling, always along the same side."""
    def tray(point, a, b, away):
        for s in (-0.16, 0.16):
            k.beam('darkMetal', point(a, s), point(b, s), 0.012, 0.08, 0, up=(0, 1, 0))
        for at in np.arange(a + 0.3, b, 0.6):
            k.beam('darkMetal', point(at, -0.16, -0.03), point(at, 0.16, -0.03), 0.05, 0.012, 0, density=0.6)
        for i, r in enumerate((0.04, 0.025, 0.035, 0.025)):
            k.tube('rubber', [point(a, -0.11 + i * 0.073, r - 0.02), point(b, -0.11 + i * 0.073, r - 0.02)], r, 6, density=0.5)

    tray(lambda at, s, h=0.0: (at, -1.42 + h, 2.45 + s), -23.9, -14, 0)
    tray(lambda at, s, h=0.0: (-1.95 + s, -1.42 + h, at), -26.9, -14, 0)
    tray(lambda at, s, h=0.0: (at, -1.42 + h, -8.45 + s), 14, 20.9, 0)
    k.pipe('copper', [(2.1, -1.5, -26.9), (2.1, -1.5, -14)], 0.09)
    k.pipe('paintRed', [(1.86, -1.44, -26.9), (1.86, -1.44, -14)], 0.06)


def floors(k):
    """Gratings over the drains, level with the floor."""
    for x, z in (((-23.4, -14.2), (-0.35, 0.35)), ((14.2, 21.6), (-7.35, -6.65)), ((-0.35, 0.35), (-23.6, -14.2))):
        k.box('rubber', x, (-5, -4.998), z, 0, '-y')
        k.box('grating', x, (-5, -4.99), z, 0, '-y')
        for a, b in ((x[0], x[0] + 0.05), (x[1] - 0.05, x[1])):
            k.box('darkMetal', (a, b), (-5, -4.986), z, 0, '-y')
        for a, b in ((z[0], z[0] + 0.05), (z[1] - 0.05, z[1])):
            k.box('darkMetal', x, (-5, -4.986), (a, b), 0, '-y')
