"""TRANSFER of SECTOR 09: freight containers, a siding, the teleporter gate and a broken bridge. See hall.py."""

import math

import numpy as np

from hall import (
    COLD, EAST, NORTH, RED, SOUTH, WARM, WEST, Hall, bulkhead, cabinet, fan_frame, low_fixture, post, trough,
)

LIGHT = '#f1ead9'
# The siding enters under the west shutter and ends below the container that was left on it.
TRACK, GAUGE, END = -28.9, 0.72, 5.9
TRENCHES = [(-30, END, TRACK + s * GAUGE - 0.075, TRACK + s * GAUGE + 0.075) for s in (-1, 1)]
HOIST = -25.2
ALCOVES = [
    # Wall, its plane, place along it, width, bottom, top, what is inside.
    (WEST, -30, -28.65, 3.4, 0, 4.2, 'shutter'),
    (SOUTH, -20, 12.4, 5.4, 0, 4.2, 'shutter'),
    (NORTH, -37.5, -18.25, 3.4, 0.35, 2.7, 'transformer'),
    (NORTH, -37.5, 0, 3.6, 0.35, 2.7, 'pipes'),
    (NORTH, -37.5, 10.9, 3, 0.35, 2.7, 'transformer'),
    (NORTH, -37.5, -11.2, 3, 6.4, 8.7, 'pipes'),
    (NORTH, -37.5, 10.9, 3, 6.4, 8.7, 'coils'),
    (SOUTH, -20, -10.8, 3.4, 0.35, 2.7, 'pipes'),
    (EAST, 30, -25.4, 3.4, 0.35, 2.7, 'transformer'),
]


def build(k, room):
    """Returns the lights: (kind, position, second point or None, color, strength)."""
    hall = Hall(k, room, 11, ALCOVES, TRENCHES, lambda brush: is_custom(k, brush))
    hall.convert()
    lights = hall.lights
    gate(k, lights)
    track(k)
    columns(k)
    bridge(k)
    hoist(k)
    fan_frame(k, lights, 30, 8.5, -28, EAST, 1.8, (18, 0.4, -29.5), 70)
    ceiling(k, lights)
    walls(k, lights)
    hall.stains((10.6, 8.7, 5.2), 8)
    return lights


CONTAINERS = {
    # West end of each: its paint, and the side of its doors along its length.
    -20: ('paintRed', 1), 6: ('paintBlue', -1), 7: ('paintOchre', -1), 17: ('paintGrey', -1),
}


def is_custom(k, brush):
    if brush['type'] == 'cylinder':
        # The bent beams, and the mains: the map draws them across the upper doors.
        return brush['radius'] == 0.07 or (brush['from'][1] == brush['to'][1] and brush['from'][2] > -21.1)
    if brush['type'] != 'box':
        return False
    (x0, y0, z0), (x1, y1, z1) = brush['min'], brush['max']
    if x0 == 26 and x1 == 26.35:
        post(k, (x0, x1), (z0, z1), 5.6)
        return True
    if brush['material'] == 'paintedSteel' and round(y1 - y0, 3) == 2.6:
        container(k, (x0, x1), (y0, y1), (z0, z1), *CONTAINERS[x0])
        return True
    is_rib = brush['material'] == 'rust'
    is_gate = x0 > -27.7 and x1 < -22.3 and z0 > -35.1 and z1 < -33.3
    is_fan = x1 == 30 and x0 >= 29.4 and y0 > 6 and brush['material'] in ('steel', 'concreteDark')
    return is_rib or is_gate or is_fan


def sheet(k, material, width, height, depth, wave=0.29):
    """Folded steel facing +Z, from the plane of the local origin backward."""
    count = max(1, round(width / wave))
    step = width / count
    chart = k.chart(width, height)
    folds = [(0, 0), (0.34, 0), (0.5, -depth), (0.84, -depth), (1, 0)]
    for i in range(count):
        # Each wave has its own piece of the texture: its chips would show how it repeats.
        scale, du, dv = k._start(material)
        for (a, d0), (b, d1) in zip(folds, folds[1:]):
            p, q = (i + a) * step, (i + b) * step
            flat = [(p, 0), (q, 0), (q, height), (p, height)]
            points = [(p - width / 2, 0, d0), (q - width / 2, 0, d1), (q - width / 2, height, d1), (p - width / 2, height, d0)]
            k.face(material, points, [(u * scale + du, v * scale + dv) for u, v in flat], chart, flat)


def container(k, x, y, z, material, door):
    """Freight container, exactly in the box that people climb."""
    along_x = x[1] - x[0] > z[1] - z[0]
    length, width = (x[1] - x[0], z[1] - z[0]) if along_x else (z[1] - z[0], x[1] - x[0])
    height = y[1] - y[0]
    a, b, rail = length / 2, width / 2, 0.14
    with k.at((x[0] + x[1]) / 2, y[0], (z[0] + z[1]) / 2, yaw=0 if along_x else 90):
        for s in (-1, 1):
            for e in (-1, 1):
                k.box(material, (e * a, e * (a - 0.16)), (0.1, height - 0.1), (s * b, s * (b - 0.12)), 0.012, '+y-y')
                for h in (0, height - 0.12):
                    k.box('darkMetal', (e * (a + 0.004), e * (a - 0.2)), (h, h + 0.12), (s * (b + 0.004), s * (b - 0.17)), 0.012)
            k.box(material, (-a + 0.2, a - 0.2), (0, rail), (s * b, s * (b - 0.1)), 0.01, '-y')
            k.box(material, (-a + 0.2, a - 0.2), (height - 0.1, height), (s * b, s * (b - 0.1)), 0.01)
            with k.at(0, rail, s * (b - 0.012), yaw=0 if s > 0 else 180):
                sheet(k, material, length - 0.32, height - rail - 0.1, 0.045)
            # Pockets for the forks of a lift truck.
            for p in (-0.95, 0.95):
                k.box('rubber', (p - 0.18, p + 0.18), (0.02, 0.115), (s * (b - 0.02), s * (b + 0.002)), 0)
        with k.at(0, height - 0.004, b - 0.1, pitch=-90):
            sheet(k, material, length - 0.32, width - 0.2, 0.025, 0.42)
        for e in (-1, 1):
            for h, thick in ((0, rail), (height - 0.1, 0.1)):
                k.box(material, (e * a, e * (a - 0.1)), (h, h + thick), (-b + 0.17, b - 0.17), 0.01, '-y' if h == 0 else '')
        with k.at(-door * (a - 0.012), rail, 0, yaw=-door * 90):
            sheet(k, material, width - 0.24, height - rail - 0.1, 0.045)
        with k.at(door * a, rail, 0, yaw=door * 90):
            doors(k, material, width / 2 - 0.12, height - rail - 0.1)
        if y[0] > 0:
            k.polygon('darkMetal', [(-a, 0, -b), (a, 0, -b), (a, 0, b), (-a, 0, b)], (0, -1, 0))


def doors(k, material, half, height):
    """Two leaves behind the frame, held by four locking bars."""
    for s in (-1, 1):
        k.box(material, (s * 0.012, s * (half - 0.01)), (0.01, height - 0.01), (-0.12, -0.07), 0.01, '-z')
        for h in (0.42, 1.02, 1.62):
            k.box(material, (s * 0.06, s * (half - 0.06)), (h, h + 0.32), (-0.07, -0.05), 0.015, '-z')
        for at in (0.24, 0.72):
            bar = s * half * at
            k.tube('brushedSteel', [(bar, 0.02, -0.024), (bar, height - 0.02, -0.024)], 0.018, 8)
            for h in (0.06, 0.8, 1.4, height - 0.14):
                k.box('darkMetal', (bar - 0.05, bar + 0.05), (h, h + 0.07), (-0.05, -0.003), 0.006, '-z')
            k.box('brushedSteel', sorted((bar, bar + s * 0.3)), (0.98, 1.02), (-0.022, -0.004), 0.004)
        for h in (0.2, 0.85, 1.5, height - 0.3):
            k.box('darkMetal', (s * (half - 0.14), s * (half + 0.02)), (h, h + 0.1), (-0.06, -0.01), 0.008)
    k.box('rubber', (-0.02, 0.02), (0.01, height - 0.01), (-0.1, -0.052), 0, '-z')
    k.box('hazard', (-half + 0.08, -half + 0.5), (height - 0.5, height - 0.36), (-0.071, -0.067), 0, '-z')


def gate(k, lights):
    """Two coils under a common yoke. The game draws the veil between them."""
    with k.at(-25, 0, 0):
        for s in (-1, 1):
            outer, inner = s * 2.6, s * 1.6
            middle = (outer + inner) / 2
            # Heavy back, and two cheeks that hold the coil.
            k.box('concreteFrame', (outer, inner), (0, 3.6), (-35, -34.02), 0.03, '+y-y')
            for at in (outer, inner + s * 0.14):
                k.box('darkMetal', (at, at - s * 0.14), (0, 3.6), (-34.02, -33.4), 0.015, '+y-y')
            k.box('hazard', (outer - s * 0.002, inner + s * 0.002), (0, 0.34), (-34, -33.402), 0.01, '-y')
            k.box('darkMetal', (outer - s * 0.14, inner + s * 0.14), (0.34, 0.5), (-34, -33.44), 0.015)
            with k.at(middle, 0, -33.74):
                k.lathe('lampCold', [(0.15, 0.6), (0.15, 3.4)], 14)
                for y in np.arange(0.74, 3.3, 0.17):
                    k.torus('copper', 0.24, 0.05, y, 20, 8)
                for y in (0.5, 3.36):
                    k.lathe('rubber', [(0.31, y), (0.33, y + 0.02), (0.33, y + 0.1), (0.31, y + 0.12)], 20)
            # Toward the veil.
            k.box('darkMetal', (inner, inner - s * 0.03), (0.12, 3.58), (-34.5, -33.9), 0.01)
            k.box('lampCold', (inner - s * 0.02, inner - s * 0.05), (0.2, 3.5), (-34.36, -34.04), 0.008)
            for y in np.arange(0.62, 3.4, 0.55):
                k.box('darkMetal', (inner - s * 0.02, inner - s * 0.06), (y, y + 0.05), (-34.42, -33.98), 0.006)
            # Outer flank: a breaker box and its conduits.
            k.box('paintGrey', (outer, outer + s * 0.04), (1.1, 2.3), (-34.75, -33.75), 0.012)
            for z in (-34.6, -34.4, -34.2):
                k.tube('rubber', [(outer + s * 0.03, 2.3, z), (outer + s * 0.03, 4.2, z), (outer - s * 0.3, 5.3, z), (outer - s * 0.3, 9.4, z - 0.4)], 0.028, 6)
            lights.append(('glow', (-25 + middle, 1, -33.15), (-25 + middle, 3.2, -33.15), COLD, 5))
        # Yoke.
        k.box('darkMetal', (-2.6, 2.6), (3.6, 5), (-35, -33.55), 0.04)
        for y0, y1 in ((3.6, 3.78), (4.82, 5)):
            k.box('oxidizedSteel', (-2.6, 2.6), (y0, y1), (-33.55, -33.4), 0.015, '-z')
        for x in (-2.52, -1.6, -0.75, 0.75, 1.6, 2.52):
            k.box('oxidizedSteel', (x - 0.05, x + 0.05), (3.78, 4.82), (-33.55, -33.42), 0.01, '-z')
        for s in (-1, 1):
            k.box('hazard', (s * 1.66, s * 2.46), (4.6, 4.78), (-33.55, -33.53), 0, '-z')
            for i in range(6):
                with k.at(s * 1.18, 3.95 + i * 0.13, -33.53, pitch=-35):
                    k.box('brushedSteel', (-0.32, 0.32), (-0.006, 0.006), (-0.04, 0.03), 0)
        with k.at(0, 4.3, -33.55, pitch=90):
            k.lathe('oxidizedSteel', [(0.62, 0), (0.62, 0.14), (0.56, 0.18), (0.46, 0.18), (0.42, 0.1)], 36)
            k.lathe('lampCold', [(0.42, 0.06), (0.3, 0.06)], 36)
            k.lathe('copper', [(0.3, 0.04), (0.3, 0.14), (0.2, 0.2), (0, 0.2)], 28)
            k.bolts(0.51, 0.18, 12, 0.024)
        k.box('lampCold', (-1.5, 1.5), (3.585, 3.6), (-34.3, -34.1), 0, '+y')
        # Insulators, and the lines that feed the coils.
        for x in (-1.7, -0.55, 0.55, 1.7):
            with k.at(x, 5, -34.3):
                k.lathe('rust', [p for j in range(5) for p in ((0.07, j * 0.12), (0.15, j * 0.12 + 0.04), (0.07, j * 0.12 + 0.08))] + [(0.05, 0.62), (0, 0.65)], 16)
            k.cable((x, 5.62, -34.3), (x * 0.6, 9.45, -31.8), 0.7, 0.032)
        # Threshold.
        k.box('grating', (-1.6, 1.6), (0, 0.008), (-35, -33.4), 0, '-y')
        k.box('hazard', (-1.6, 1.6), (0, 0.012), (-33.52, -33.36), 0, '-y')
    lights.append(('glow', (-26, 2, -33), (-24, 2, -33), COLD, 11))
    lights.append(('glow', (-26, 2, -35.4), (-24, 2, -35.4), COLD, 6))


def track(k):
    """Rails level with the floor, each in its groove."""
    for x0, x1, z0, z1 in TRENCHES:
        middle = (z0 + z1) / 2
        k.polygon('rubber', [(x0, -0.06, z0), (x1, -0.06, z0), (x1, -0.06, z1), (x0, -0.06, z1)], (0, 1, 0), 0.5)
        for z, n in ((z0, 1), (z1, -1)):
            k.polygon('darkMetal', [(x0, 0, z), (x1, 0, z), (x1, -0.06, z), (x0, -0.06, z)], (0, 0, n), 0.5)
        k.box('brushedSteel', (x0, x1), (-0.06, 0), (middle - 0.035, middle + 0.035), 0.008, '-y-x+x')
    # Steel plates where trucks used to cross.
    for x in (-14.6, -7.2):
        k.box('darkMetal', (x - 1.3, x + 1.3), (0, 0.005), (TRACK - 0.6, TRACK + 0.6), 0, '-y')


def columns(k):
    places = [(x, -33.8) for x in (-13.7, -4, 4, 13.6)] + [(-13.4, -27), (-13.4, -22)]
    for x, z in places:
        with k.at(x, 0, z):
            k.lathe('darkMetal', [(0.5, 0), (0.54, 0), (0.54, 0.16), (0.52, 0.2), (0.5, 0.2)], 24)
            k.lathe('hazard', [(0.504, 0.9), (0.504, 1.4)], 24)
            k.lathe('oxidizedSteel', [(0.5, 4.7), (0.53, 4.72), (0.53, 5.0), (0.8, 5.3), (0.8, 5.46), (0.5, 5.46)], 24)
            k.bolts(0.68, 5.46, 10, 0.03)


def bridge(k):
    """What is left of the walkway: bent beams and torn mesh."""
    for x, way, drop in ((18.38, 1, 0.75), (23.02, -1, 1)):
        for z, reach in ((-32.72, 1.25), (-31.8, 0.7), (-30.88, 1.05)):
            points = [(x - way * 0.3, 5.55, z), (x + way * reach * 0.45, 5.45, z), (x + way * reach, 5.45 - drop * reach * 0.8, z + 0.1)]
            for a, b in zip(points, points[1:]):
                k.beam('oxidizedSteel', a, b, 0.018, 0.16, 0)
                for h in (-0.08, 0.08):
                    k.beam('oxidizedSteel', np.add(a, (0, h, 0)), np.add(b, (0, h, 0)), 0.09, 0.016, 0)
        # Mesh folded down by whatever fell on it.
        for i, z in enumerate(np.arange(-32.9, -30.65, 0.11)):
            long = 0.5 + 0.38 * math.sin(i * 1.7) * math.sin(i * 0.6) + 0.25
            k.tube('oxidizedSteel', [(x, 5.95, z), (x + way * 0.22, 5.9, z), (x + way * (0.2 + long * 0.5), 5.9 - long, z)], 0.012, 4, 0.1, density=0.5)
        for z0, z1, h in ((-32.9, -31.9, 0.3), (-31.6, -30.7, 0.42)):
            k.tube('oxidizedSteel', [(x + way * 0.36, 5.9 - h, z0), (x + way * 0.36, 5.9 - h, z1)], 0.012, 4, density=0.5)
        for z, low in ((-32.3, 3.6), (-31.2, 4.1)):
            k.tube('rubber', [(x - way * 0.3, 5.42, z), (x + way * 0.1, 5.4, z), (x + way * 0.16, low, z + 0.06)], 0.024, 6, 0.12)


def hoist(k):
    """Monorail over the containers, with its spreader."""
    z = HOIST
    k.box('oxidizedSteel', (-29.9, 13.5), (9.42, 9.76), (z - 0.012, z + 0.012), 0, '-x+x+y')
    for y0, y1 in ((9.4, 9.43), (9.76, 9.8)):
        k.box('oxidizedSteel', (-29.9, 13.5), (y0, y1), (z - 0.13, z + 0.13), 0.005, '-x')
    for x in (-29.7, 13.3):
        k.box('hazard', (x - 0.1, x + 0.1), (9.44, 9.75), (z - 0.125, z + 0.125), 0.01)
    for x in np.arange(-25.5, 13, 5):
        if min(abs(x - b) for b in (-22, -7, 7)) > 1:
            for s in (-0.1, 0.1):
                k.tube('darkMetal', [(x, 9.8, z + s), (x, 11, z + s)], 0.022, 5)
    with k.at(-17.3, 0, z):
        for s in (-1, 1):
            k.box('darkMetal', (-0.55, 0.55), (9.08, 9.6), (s * 0.15, s * 0.19), 0.01)
            for x in (-0.35, 0.35):
                with k.at(x, 9.5, s * 0.1, pitch=90):
                    k.cylinder('brushedSteel', 0.07, (-0.04, 0.04), 14)
        k.box('paintOchre', (-0.5, 0.5), (8.62, 9.1), (-0.3, 0.3), 0.04)
        with k.at(0.5, 8.86, 0, roll=-90):
            k.cylinder('oxidizedSteel', 0.2, (0, 0.42), 20)
        k.box('hazard', (-0.505, 0.505), (8.66, 8.76), (-0.305, 0.305), 0)
        for x in (-0.12, 0.12):
            k.tube('brushedSteel', [(x, 7.1, 0), (x, 8.65, 0)], 0.016, 6)
        k.box('paintOchre', (-0.2, 0.2), (6.78, 7.12), (-0.1, 0.1), 0.03)
        with k.at(0, 6.62, 0, pitch=90):
            k.torus('brushedSteel', 0.13, 0.032, 0, 20, 8)
        for s in (-1, 1):
            k.tube('oxidizedSteel', [(0, 6.52, 0), (s * 1.9, 5.98, 0)], 0.022, 6)
            for d in (-0.08, 0.08):
                k.tube('oxidizedSteel', [(s * 2.2, 5.8, 0), (s * 2.2, 5.05, d * 3)], 0.014, 5)
            with k.at(s * 2.2, 4.98, 0, pitch=90):
                k.torus('brushedSteel', 0.07, 0.02, 0, 14, 6)
        k.box('paintOchre', (-2.4, 2.4), (5.8, 5.98), (-0.08, 0.08), 0.015)
        for x in (-2.25, 2.25):
            k.box('hazard', (x - 0.14, x + 0.14), (5.81, 5.97), (-0.084, 0.084), 0)


def ceiling(k, lights):
    for x in (-26, -18.2, -14.5, -10.8, -3.6, 0, 3.6, 10.8, 14.5, 18.2, 26):
        k.box('concreteFrame', (x - 0.22, x + 0.22), (10.62, 11), (-37.5, -20), 0.04, '+y-z+z')
    for x in (-14.5, 0, 14.5):
        for a in (x - 1.9, x + 1.9):
            trough(k, a, 10.4, -28.5, 3.4, 90)
        lights.append(('strip', (x - 4, 10.25, -28.5), (x + 4, 10.25, -28.5), LIGHT, 190))
    # Cable tray across the hall.
    z = -31.8
    for s in (-0.24, 0.24):
        k.box('darkMetal', (-29.9, 29.9), (9.42, 9.52), (z + s - 0.012, z + s + 0.012), 0, '-x+x')
    for x in np.arange(-29.4, 29.9, 0.7):
        k.box('darkMetal', (x - 0.03, x + 0.03), (9.42, 9.44), (z - 0.24, z + 0.24), 0, density=0.6)
    for i, r in enumerate((0.05, 0.03, 0.045, 0.035, 0.03)):
        k.tube('rubber', [(-29.9, 9.44 + r, z - 0.17 + i * 0.085), (29.9, 9.44 + r, z - 0.17 + i * 0.085)], r, 6, density=0.5)
    for x in (-27, -18, -11, -3, 3, 11, 18, 27):
        for s in (-0.25, 0.25):
            k.tube('darkMetal', [(x, 9.42, z + s), (x, 11, z + s)], 0.018, 5)


def walls(k, lights):
    for x in (-8, 8):
        bulkhead(k, lights, x, 4.6, -37.5, NORTH, 'lampWarm', WARM, 8)
    bulkhead(k, lights, 30, 3.4, -33, EAST, 'lampRed', RED, 9)
    bulkhead(k, lights, -30, 3.4, -22.6, WEST, 'lampRed', RED, 9)
    for x in (7.4, 18.2):
        bulkhead(k, lights, x, 4.4, -20, SOUTH, 'lampWarm', WARM, 7)
    cabinet(k, EAST, 30, -30.5)
    cabinet(k, SOUTH, -20, -7.5)
    # Under the walkways.
    for x, z, yaw in ((0, -35.2, 90), (-12, -30.4, 0), (-12, -24.6, 0), (28, -27, 0)):
        low_fixture(k, x, 5.28, z, 1.7, yaw, 'lampWarm')
        a, b = ((0.8, 0), (-0.8, 0)) if yaw else ((0, 0.8), (0, -0.8))
        lights.append(('glow', (x + a[0], 5.1, z + a[1]), (x + b[0], 5.1, z + b[1]), WARM, 6))
    # Edge of the stairs.
    k.beam('oxidizedSteel', (24.5, 0.02, -34.185), (14, 5.82, -34.185), 0.03, 0.3, 0.006)
    # Two mains above the doors of the south wall, and their brackets.
    mains = ((9.46, -21.1, 0.33, 'oxidizedSteel'), (9.62, -20.42, 0.2, 'paintRed'))
    for y, z, r, material in mains:
        k.pipe(material, [(-30, y, z), (30, y, z)], r)
    for x in (-28, -17.5, -8.6, 8.6, 18.6, 24.5):
        for y, z, r, _ in mains:
            k.box('darkMetal', (x - 0.05, x + 0.05), (y - r - 0.06, y - r), (z - r, -20), 0.01, '+z')
            with k.at(x, y, z, roll=90):
                k.torus('darkMetal', r + 0.005, 0.018, 0, 24, 6)
    with k.at(-19, 9.46, -21.43, pitch=-90):
        k.cylinder('darkMetal', 0.09, (0, 0.24), 12)
        k.torus('paintRed', 0.32, 0.032, 0.24, 28, 8)
        for i in range(3):
            with k.at(yaw=i * 60):
                k.tube('paintRed', [(-0.3, 0.24, 0), (0.3, 0.24, 0)], 0.016, 6)
