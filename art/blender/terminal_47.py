"""TERMINAL 47: a train hall between two vaults, in three rooms. See arena.py."""

import numpy as np

from arena import Arena, turned
from hall import AMBER, COLD

LIGHTMAPS = {'terminal-47-hall': 3072}
# Of each pair of wagons, seen from the west: (from, to, whether a container stands on it).
WAGONS = [(-26, -16.5, True), (-14.5, -5.5, True), (8, 18, False)]


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    is_hall = room['id'].endswith('hall')
    arena = Arena(
        k, room,
        kinds=lambda x, z: ('transformer', 'furnace', 'pipes') if x < 0 else ('coils', 'pipes', 'transformer'),
        paint=paint,
        is_custom=is_train if is_hall else is_vault_door,
    )
    arena.convert()
    arena.stains((12.8, 8.8, 4.4), 5)
    if is_hall:
        turned(k, lambda side: train(k))
        turned(k, lambda side: signals(k, arena.lights))
    else:
        with k.at(yaw=0 if room['id'].endswith('west') else 180):
            vault_door(k, arena.lights, room['id'].endswith('west'))
    return arena.lights


def paint(x, z):
    if abs(x) > 32:
        return 'paintRed' if x < 0 else 'paintBlue'
    return ('paintOchre', 'paintBlue', 'paintRed', 'paintGrey')[int(abs(x) * 0.7 + (x > 0)) % 4]


def is_train(brush):
    """Chassis and wheels of the wagons, and the lenses of the signals."""
    if brush['type'] == 'cylinder':
        return brush['radius'] == 0.48 or (brush['radius'] == 0.3 and brush['material'].startswith('glow'))
    if brush['type'] != 'box':
        return False
    size = np.subtract(brush['max'], brush['min'])
    is_chassis = brush['material'] == 'steel' and size[1] == 1 and size[0] > 8 and abs(size[2] - 2.4) < 0.01
    is_signal = brush['material'] == 'concreteDark' and brush['min'][1] == 8.2
    return is_chassis or is_signal


def train(k):
    """The south track, from the west."""
    for start, end, _ in WAGONS:
        with k.at((start + end) / 2, 0, 8.1):
            chassis(k, (end - start) / 2)


def chassis(k, half):
    """Flat wagon that fills its collision box: 1 m high, 2.4 m wide."""
    # Darkness between the wheels.
    k.box('rubber', (-half + 0.15, half - 0.15), (0.02, 0.6), (-1.02, 1.02), 0, '-y+y')
    k.box('darkMetal', (-half, half), (0.92, 1), (-1.2, 1.2), 0.015, '-y')
    for x in np.arange(-half + 0.3, half, 0.42):
        k.box('oxidizedSteel', (x - 0.17, x + 0.17), (0.985, 1.004), (-1.12, 1.12), 0, '-y-x+x', density=0.6)
    for s in (-1, 1):
        # Fish-bellied sill, with its posts.
        k.box('oxidizedSteel', (-half, half), (0.84, 0.94), (s * 1.06, s * 1.2), 0.012)
        k.box('oxidizedSteel', (-half + 0.1, half - 0.1), (0.6, 0.85), (s * 1.08, s * 1.12), 0, '+y')
        for x in np.arange(-half + 0.6, half - 0.3, 1.1):
            k.box('darkMetal', (x - 0.05, x + 0.05), (0.58, 0.88), (s * 1.1, s * 1.19), 0.01)
        k.box('hazard', (-0.9, 0.9), (0.66, 0.8), (s * 1.12, s * 1.125), 0)
        for end in (-1, 1):
            middle = end * (half - 1.9)
            # Bogie: two wheels in a frame, on springs.
            k.box('darkMetal', (middle - 1.15, middle + 1.15), (0.42, 0.58), (s * 1.02, s * 1.16), 0.03)
            k.box('darkMetal', (middle - 0.35, middle + 0.35), (0.22, 0.44), (s * 1.02, s * 1.14), 0.03)
            for x in (-0.14, 0.14):
                with k.at(middle + x, 0.24, s * 1.13), k.detail():
                    for i in range(4):
                        k.torus('oxidizedSteel', 0.055, 0.018, 0.03 + i * 0.05, 10, 4)
            for x in (-0.7, 0.7):
                with k.at(middle + x, 0.5, s * 1.0, pitch=90 * s):
                    k.lathe('rust', [(0.36, -0.06), (0.46, -0.05), (0.46, 0.06), (0.34, 0.03), (0.16, 0.05), (0.14, 0.13), (0, 0.13)], 18)
                    k.lathe('brushedSteel', [(0.462, -0.05), (0.462, 0.06)], 18)
                k.box('darkMetal', (middle + x - 0.13, middle + x + 0.13), (0.38, 0.62), (s * 1.12, s * 1.19), 0.03)
            # Buffer and steps.
            with k.at(end * half, 0.72, s * 0.82, roll=-90 * end):
                k.lathe('oxidizedSteel', [(0.09, -0.3), (0.09, -0.02)], 10)
                k.cylinder('brushedSteel', 0.19, (-0.04, 0.02), 14, 0.02)
    for end in (-1, 1):
        k.box('oxidizedSteel', (end * half, end * (half - 0.1)), (0.55, 0.94), (-1.2, 1.2), 0.012)


def signals(k, lights):
    """The signal bridge, seen from one side."""
    k.box('darkMetal', (-1.6, 1.6), (8.2, 9.4), (4, 4.15), 0.03, '-z')
    k.box('darkMetal', (-1.66, 1.66), (9.4, 9.46), (3.9, 4.4), 0.012)
    k.box('oxidizedSteel', (-1.7, 1.7), (8.12, 8.2), (3.95, 4.22), 0.012)
    for i, lamp in enumerate(('lampRed', 'lampAmber', 'lampCold')):
        with k.at((i - 1) * 0.95, 8.8, 4.15, pitch=90):
            k.lathe('rubber', [(0.42, 0), (0.42, 0.02), (0.36, 0.04)], 28)
            k.lathe(lamp, [(0.3, 0.03), (0, 0.06)], 24)
            # Visor.
            k.lathe('darkMetal', [(0.33, 0), (0.33, 0.34)], 20, (195, 345))
            k.lathe('darkMetal', [(0.35, 0.34), (0.35, 0)], 20, (195, 345))
    k.box('paintGrey', (1.0, 1.5), (9.46, 9.7), (3.86, 4.14), 0.02)


def is_vault_door(brush):
    if brush['type'] != 'cylinder':
        return False
    x0, x1 = abs(brush['from'][0]), abs(brush['to'][0])
    y = (brush['from'][1] + brush['to'][1]) / 2
    return min(x0, x1) > 51.4 and x0 + x1 > 102.8 and 5 < y < 12 and brush['radius'] != 0.2


def vault_door(k, lights, is_hot):
    """Round door that was never opened, on the west wall, above the way behind the flag."""
    with k.at(-52, 8.4, 0, yaw=90):
        with k.at(pitch=90):
            k.lathe('oxidizedSteel', [(3.1, -0.02), (3.1, 0.24), (3.02, 0.3), (2.72, 0.3), (2.66, 0.24)], 64)
            k.lathe('paintOchre' if is_hot else 'paintBlue', [(2.6, 0.1), (2.6, 0.42), (2.52, 0.5), (1.95, 0.5), (1.9, 0.46)], 64)
            k.lathe('brushedSteel', [(1.9, 0.46), (1.86, 0.5), (1.2, 0.5), (1.16, 0.44)], 56)
            k.lathe('darkMetal', [(1.16, 0.44), (0.62, 0.44), (0.6, 0.54), (0.5, 0.56)], 48)
            k.lathe('lampAmber' if is_hot else 'lampCold', [(0.5, 0.55), (0, 0.56)], 32)
            k.bolts(2.88, 0.3, 32, 0.06)
            k.bolts(2.24, 0.5, 24, 0.045)
        for i in range(12):
            # Bolts of the lock, driven into the frame.
            with k.at(roll=i * 30 + 15):
                k.box('darkMetal', (1.3, 2.62), (-0.14, 0.14), (0.48, 0.6), 0.03, '-z')
                k.tube('brushedSteel', [(1.0, 0, 0.56), (2.86, 0, 0.56)], 0.075, 14, caps=True)
                k.box('oxidizedSteel', (2.6, 2.98), (-0.17, 0.17), (0.28, 0.66), 0.03, '-z')
        for i in range(8):
            with k.at(roll=i * 45):
                k.tube('brushedSteel', [(0.55, 0, 0.6), (1.06, 0, 0.66)], 0.035, 8)
        with k.at(pitch=90):
            k.torus('brushedSteel', 1.08, 0.055, 0.66, 48, 10)
        # Hinges.
        for y in (-1.5, 1.5):
            k.box('darkMetal', (2.5, 3.7), (y - 0.3, y + 0.3), (0, 0.52), 0.05, '-z')
            k.tube('brushedSteel', [(3.5, y - 0.45, 0.4), (3.5, y + 0.45, 0.4)], 0.1, 14, caps=True)
    lights.append(('glow', (-50.9, 8.4, -1.2) if is_hot else (50.9, 8.4, -1.2), (-50.9, 8.4, 1.2) if is_hot else (50.9, 8.4, 1.2), AMBER if is_hot else COLD, 6))
