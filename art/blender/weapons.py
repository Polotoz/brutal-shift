"""The six weapons and the gloves of the player. Started by `pnpm weapons`, inside the Docker image of this folder.

Usage: python weapons.py <output folder> <weapon|hands> [--size 2048] [--samples 8] [--preview]
"""

import argparse
import json
import math
import random
import subprocess
import sys
import time
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image

sys.path.insert(0, str(Path(__file__).parent))
import weapon_kit
from weapon_kit import Gun

# Where each weapon sits in front of the camera, from apps/client/src/rendering/viewModel.ts: only for previews.
REST = (0.2, 0.62, -0.215)


def riveter(g):
    """A pneumatic construction tool: air tank on top, drum of rivets on the side, square nose on a spring."""
    a = g.art
    body = [(-0.185, -0.022), (-0.185, 0.046), (-0.150, 0.070), (0.215, 0.070), (0.262, 0.052), (0.300, 0.052),
            (0.300, -0.018), (0.262, -0.044), (-0.020, -0.046), (-0.120, -0.046)]
    slot = g.raw_box((-0.06, -0.02), (0.045, 0.135), (-0.004, 0.030))
    g.plate('gunmetal', body, 0.062, bevel=0.005, segments=3, cuts=[slot])
    vents = [g.raw_plate([(f, 0.002), (f + 0.012, 0.002), (f + 0.030, 0.040), (f + 0.018, 0.040)], 0.2)
             for f in (-0.052, -0.028, -0.004)]
    shell = [(-0.120, -0.022), (-0.098, 0.058), (0.196, 0.058), (0.232, 0.034), (0.232, -0.014), (0.200, -0.030), (-0.096, -0.030)]
    window = g.raw_plate([(0.038, -0.012), (0.038, 0.036), (0.142, 0.036), (0.142, -0.012)], 0.2)
    g.plate('yellow', shell, 0.082, bevel=0.004, segments=3, cuts=[*vents, window])
    g.box('black', (-0.034, 0.034), (0.040, 0.140), (-0.010, 0.034), 0)
    for side in ('left', 'right'):
        a.hazard(side, (0.158, 0.232), (-0.034, 0.060), 0.013)
        a.text(side, -0.066, -0.020, 0.013, 'RV-12', '#1a1b1c')
        a.groove(side, [(0.152, -0.03), (0.152, 0.06)])
        for f, u in ((-0.098, -0.018), (-0.084, 0.046), (0.022, 0.046), (0.022, -0.018)):
            a.screw(side, f, u, 0.0045)
        a.text(side, -0.152, 0.040, 0.010, '800 KPA', '#d8d2c0')
    a.groove('rear', [(-0.024, 0.040), (0.024, 0.040)])
    # Rear plate, with the pressure in the tank.
    g.plate('steel', [(-0.181, -0.016), (-0.181, 0.044), (-0.198, 0.038), (-0.198, -0.010)], 0.054, bevel=0.003)
    g.gauge(0.0, -0.205, 0.016, 0.0195, 'BAR', 0.62)
    for x in (-0.021, 0.021):
        for u in (-0.005, 0.035):
            g.bolt(x, -0.198, u, 0.0036, toward=-1)
    # Air tank.
    dome = lambda f, way: [(f + way * 0.030 * math.sin(t), 0.033 * math.cos(t)) for t in (1.35, 1.0, 0.65, 0.3, 0.0)]
    tank = [*[(p, r) for p, r in dome(-0.095, -1)], *reversed(dome(0.185, 1))]
    g.lathe('red', tank, (0, 0.113), segments=40, bevel=0)
    for f in (-0.050, 0.065, 0.150):
        g.pipe('gunmetal', (0, 0.113), (f - 0.008, f + 0.008), 0.0365, 0.030, segments=40)
        g.box('gunmetal', (-0.012, 0.012), (f - 0.008, f + 0.008), (0.066, 0.084), 0.002)
        g.bolt(-0.0385, f, 0.113, 0.0036, 'x', toward=-1)
    a.text('left', 0.008, 0.112, 0.017, 'AIR 02', '#e6dfcc')
    a.text('right', 0.008, 0.112, 0.017, 'AIR 02', '#e6dfcc')
    g.lathe('brass', [(-0.122, 0.012), (-0.140, 0.012), (-0.140, 0.008), (-0.156, 0.008), (-0.156, 0)], (0, 0.113), segments=20)
    g.pipe('red', (0, 0.113), (-0.158, -0.151), 0.021, 0.0155, segments=24)
    for turn in range(3):
        with g.at(0, -0.1545, 0.113, roll=60 * turn):
            g.box('red', (-0.016, 0.016), (-0.0022, 0.0022), (-0.0022, 0.0022), 0.0005, 1)
    # Drum of rivets, seen from behind.
    hub = (-0.088, 0.006)
    g.lathe('gunmetal', [(0.048, 0.030), (0.048, 0.056), (0.132, 0.056), (0.132, 0.030)], hub, segments=40, bevel=0.003)
    g.lathe('steel', [(0.130, 0.050), (0.142, 0.050), (0.142, 0.020), (0.130, 0.020)], hub, segments=40, bevel=0.002)
    g.lathe('steel', [(0.040, 0.011), (0.040, 0.018), (0.050, 0.022), (0.050, 0.0)], hub, segments=20, bevel=0.001)
    for i in range(12):
        t = math.tau * i / 12
        spot = (hub[0] + 0.043 * math.cos(t), hub[1] + 0.043 * math.sin(t))
        g.lathe('brass', [(0.0405, 0.0), (0.0415, 0.004), (0.045, 0.0068), (0.049, 0.0068)], spot, segments=12, bevel=0)
    for f in (0.066, 0.090, 0.114):
        g.pipe('black', hub, (f - 0.004, f + 0.004), 0.0585, 0.050, segments=40, bevel=0.001)
    g.box('gunmetal', (-0.075, -0.030), (0.056, 0.126), (-0.030, 0.018), 0.003)
    # Hose from the tank to the nose.
    g.tube('rubber', [(0.022, 0.196, 0.120), (0.060, 0.215, 0.118), (0.064, 0.262, 0.080), (0.048, 0.292, 0.040), (0.028, 0.316, 0.034)], 0.0078, 10)
    g.rod('brass', (0.028, 0.034), (0.300, 0.318), 0.0105, segments=6)
    # Handguard, sleeve and nose.
    ribs = [g.raw_box((-0.1, 0.1), (f, f + 0.006), (-0.090, -0.078)) for f in np.arange(0.158, 0.29, 0.016)]
    g.plate('polymer', [(0.142, -0.036), (0.142, -0.070), (0.156, -0.084), (0.292, -0.084), (0.304, -0.068), (0.304, -0.036)], 0.052, bevel=0.007, segments=3, cuts=ribs)
    g.lathe('steel', [(0.294, 0.036), (0.312, 0.036), (0.312, 0.030), (0.352, 0.030), (0.352, 0.034), (0.366, 0.034), (0.366, 0.018)], (0, 0.018), segments=32)
    for i in range(6):
        t = math.tau * (i + 0.5) / 6
        g.bolt(0.030 * math.cos(t), 0.313, 0.018 + 0.030 * math.sin(t), 0.0034, toward=1)
    with g.on('slide'):
        g.rod('steel', (0, 0.018), (0.300, 0.480), 0.0125, segments=20)
        g.spring('black', (0, 0.018), (0.366, 0.462), 0.0195, 0.0030, 8)
        bore = g.raw_lathe([(0.480, 0.0125), (0.6, 0.0125)], (0, 0.018), segments=20)
        notches = [g.raw_box((-0.1, 0.1), (0.522, 0.6), (0.010, 0.026)), g.raw_box((-0.008, 0.008), (0.522, 0.6), (-0.1, 0.1))]
        g.box('gunmetal', (-0.031, 0.031), (0.462, 0.534), (-0.013, 0.049), 0.005, 3, cuts=[bore, *notches])
        g.box('yellow', (-0.0325, 0.0325), (0.474, 0.488), (-0.0145, 0.0505), 0.003)
        g.rod('hole', (0, 0.018), (0.485, 0.490), 0.0135, bevel=0)
    for side in (-1, 1):
        g.light('#ff6a16', g.box('steel', (0.0405 * side - 0.0012, 0.0405 * side + 0.0012), (0.168, 0.222), (0.0085, 0.0140), 0), 1)
    g.light('#ff6a16', g.rod('steel', (0.022, 0.058), (-0.176, -0.172), 0.0040, segments=12, bevel=0.001), 1)
    g.points = {'muzzle': (0, 0.545, 0.018), 'support': (0, 0.222, -0.084)}


def demolisher(g):
    """A short mortar tube: huge bore, breech with bolted lugs, three visible charges, counterweight behind."""
    a, axis = g.art, (0, 0.030)
    g.lathe('gunmetal', [(-0.196, 0.050), (-0.196, 0.070), (0.150, 0.070), (0.150, 0.050)], axis, segments=48, bevel=0.003)
    for f in (-0.150, 0.118, 0.140):
        g.pipe('black', axis, (f - 0.006, f + 0.006), 0.0745, 0.065, segments=48)
    # Breech.
    g.lathe('steel', [(-0.186, 0.078), (-0.214, 0.078), (-0.222, 0.070), (-0.222, 0.0)], axis, segments=48, bevel=0.002)
    g.lathe('yellow', [(-0.219, 0.0655), (-0.227, 0.0655), (-0.227, 0.047), (-0.219, 0.047)], axis, segments=48, bevel=0.001)
    g.lathe('red', [(-0.219, 0.044), (-0.236, 0.040), (-0.236, 0.0)], axis, segments=40, bevel=0.0025)
    for i in range(8):
        t = math.tau * (i + 0.5) / 8
        g.bolt(0.0565 * math.cos(t), -0.227, 0.030 + 0.0565 * math.sin(t), 0.0046, toward=-1)
    for i in range(4):
        t = math.tau * i / 4 + math.pi / 4
        with g.at(0.073 * math.cos(t), -0.204, 0.030 + 0.073 * math.sin(t), roll=-math.degrees(t)):
            g.box('gunmetal', (-0.006, 0.014), (-0.016, 0.016), (-0.013, 0.013), 0.003)
    for i in range(16):
        t0 = math.tau * i / 16
        ring = [(r * math.cos(t), 0.030 + r * math.sin(t)) for r, t in ((0.047, t0), (0.066, t0 + 0.16), (0.066, t0 + 0.36), (0.047, t0 + 0.2))]
        a.fill('rear', ring, '#17191a')
    a.text('rear', 0, 0.053, 0.0095, 'STAND CLEAR', '#e8e0cc')
    a.text('rear', 0, 0.004, 0.0075, 'BACK BLAST', '#e8e0cc')
    g.lathe('steel', [(-0.232, 0.014), (-0.246, 0.012), (-0.246, 0.0)], axis, segments=20)
    with g.at(0, -0.252, 0.030, roll=24):
        g.box('gunmetal', (-0.034, 0.034), (-0.005, 0.005), (-0.0055, 0.0055), 0.0025)
        for x in (-0.034, 0.034):
            g.rod('rubber', (x, 0), (-0.018, 0.006), 0.0075, segments=14)
    # Shroud.
    shroud = [(-0.172, 0.060), (-0.128, 0.112), (0.088, 0.112), (0.136, 0.066), (0.136, -0.024), (0.096, -0.048), (-0.108, -0.048), (-0.172, -0.012)]
    slots = [g.raw_plate([(f, 0.070), (f + 0.010, 0.070), (f + 0.022, 0.098), (f + 0.012, 0.098)], 0.3) for f in np.arange(-0.124, -0.03, 0.022)]
    g.plate('red', shroud, 0.118, bevel=0.007, segments=3, cuts=slots)
    g.box('hole', (-0.050, 0.050), (-0.126, -0.018), (0.066, 0.102), 0)
    for side in ('left', 'right'):
        a.groove(side, [(-0.142, 0.060), (0.110, 0.060)])
        a.groove(side, [(-0.004, 0.060), (-0.004, 0.120)])
        for f, u in ((-0.150, 0.048), (0.118, 0.050), (0.104, 0.074), (-0.150, -0.004), (0.120, -0.012), (0.084, -0.036)):
            a.screw(side, f, u, 0.005)
    a.text('right', 0.042, 0.084, 0.021, 'DM-90', '#e8e0cc')
    for x in (-0.036, 0.036):
        a.text('top', x, -0.010, 0.022, 'DM-90', '#e8e0cc', 90)
    a.groove('top', [(-0.054, -0.100), (0.054, -0.100)])
    a.groove('top', [(-0.054, 0.076), (0.054, 0.076)])
    a.hazard('right', (-0.10, 0.09), (-0.012, 0.014), 0.018)
    a.text('right', -0.02, 0.036, 0.013, 'HIGH EXPLOSIVE', '#e8e0cc')
    # Handle and sights.
    for f in (-0.096, 0.072):
        g.plate('gunmetal', [(f - 0.014, 0.106), (f + 0.014, 0.106), (f + 0.009, 0.158), (f - 0.009, 0.158)], 0.020, bevel=0.003)
        g.bolt(-0.010, f, 0.148, 0.0045, 'x', toward=-1)
    g.rod('gunmetal', (0, 0.156), (-0.120, 0.098), 0.0085, segments=20)
    g.rod('rubber', (0, 0.156), (-0.078, 0.054), 0.0135, segments=24, bevel=0.004)
    for f in np.arange(-0.066, 0.05, 0.012):
        g.pipe('rubber', (0, 0.156), (f - 0.0028, f + 0.0028), 0.0148, 0.0120, segments=24, bevel=0.0012)
    # Rack of charges on the left.
    tray = [(-0.128, -0.008), (-0.128, 0.022), (-0.112, 0.036), (0.088, 0.036), (0.104, 0.022), (0.104, -0.008)]
    pits = [g.raw_lathe([(0.004, 0.0285), (0.1, 0.0285)], (-0.092, f), 'u', 28) for f in (-0.078, -0.012, 0.054)]
    g.plate('gunmetal', tray, 0.068, -0.092, bevel=0.004, cuts=pits)
    a.text('left', -0.012, 0.012, 0.014, 'CHARGE 3 / 2 / 1', '#d8d2c0')
    for f in (-0.114, 0.090):
        a.screw('left', f, 0.010, 0.0045)
    for f in (-0.078, -0.012, 0.054):
        spot = (-0.092, f)
        g.lathe('orange', [(0.006, 0.0), (0.006, 0.0265), (0.076, 0.0265), (0.084, 0.020), (0.084, 0.0)], spot, 'u', 28, 0.0015)
        g.lathe('steel', [(0.082, 0.021), (0.092, 0.019), (0.092, 0.010), (0.098, 0.010), (0.098, 0.0)], spot, 'u', 28)
        g.pipe('black', spot, (0.050, 0.055), 0.0275, 0.022, 'u', 28, 0.0006)
        g.light('#ff5a10', g.pipe('steel', spot, (0.0580, 0.0640), 0.0272, 0.022, 'u', 28, 0), 1)
    g.tube('canvas', [(-0.128, -0.124, 0.030), (-0.130, -0.070, 0.047), (-0.130, -0.012, 0.047), (-0.130, 0.050, 0.047), (-0.128, 0.100, 0.030)], 0.0045, 6)
    # Handguard under the barrel.
    ribs = [g.raw_box((-0.1, 0.1), (f, f + 0.007), (-0.092, -0.074)) for f in np.arange(0.168, 0.28, 0.018)]
    g.plate('polymer', [(0.152, -0.020), (0.152, -0.064), (0.168, -0.082), (0.286, -0.082), (0.300, -0.064), (0.300, -0.020)], 0.066, bevel=0.009, segments=3, cuts=ribs)
    with g.on('slide'):
        g.pipe('steel', axis, (0.100, 0.420), 0.0605, 0.052, segments=48)
        for f in (0.330, 0.352):
            g.pipe('yellow', axis, (f - 0.007, f + 0.007), 0.0625, 0.056, segments=48)
        ports = []
        for i in range(6):
            t = math.tau * (i + 0.5) / 6
            with g.at(0.075 * math.cos(t), 0, 0.030 + 0.075 * math.sin(t), roll=-math.degrees(t)):
                ports.append(g.raw_box((-0.03, 0.03), (0.418, 0.452), (-0.011, 0.011)))
        g.pipe('gunmetal', axis, (0.396, 0.476), 0.0780, 0.0535, segments=48, bevel=0.004, cuts=ports)
        g.rod('hole', axis, (0.250, 0.300), 0.0530, bevel=0)
    g.points = {'muzzle': (0, 0.5, 0.030), 'support': (0, 0.226, -0.082)}


def lancer(g):
    """Two long rails around a charged rod, white armor plates over a dark skeleton, optical sight."""
    a = g.art
    core = [(-0.215, -0.040), (-0.215, 0.040), (-0.150, 0.062), (0.180, 0.062), (0.225, 0.034), (0.225, -0.026), (-0.100, -0.040)]
    g.plate('gunmetal', core, 0.050, bevel=0.004)
    rear = [(-0.204, -0.050), (-0.204, 0.046), (-0.128, 0.070), (-0.040, 0.070), (-0.066, 0.004), (-0.110, -0.050)]
    front = [(-0.028, 0.070), (0.150, 0.070), (0.206, 0.040), (0.206, -0.012), (0.176, -0.030), (-0.010, -0.030), (-0.054, 0.004)]
    hole = g.raw_plate([(-0.176, -0.026), (-0.176, 0.020), (-0.146, 0.034), (-0.108, 0.034), (-0.122, -0.026)], 0.2)
    slits = [g.raw_plate([(f, -0.012), (f + 0.008, -0.012), (f + 0.022, 0.022), (f + 0.014, 0.022)], 0.2) for f in (0.128, 0.146, 0.164)]
    g.plate('white', rear, 0.070, bevel=0.007, segments=3, cuts=[hole])
    g.plate('white', front, 0.074, bevel=0.007, segments=3, cuts=slits)
    for side in ('left', 'right'):
        a.text(side, 0.030, 0.012, 0.026, 'LN-04', '#24282a')
        a.fill(side, [(0.126, 0.080), (0.140, 0.080), (0.108, -0.040), (0.094, -0.040)], '#b3261a')
        a.fill(side, [(-0.072, 0.080), (-0.060, 0.080), (-0.092, -0.0), (-0.104, 0.0)], '#b3261a')
        a.groove(side, [(-0.02, 0.046), (0.19, 0.046)])
        a.groove(side, [(-0.19, 0.048), (-0.06, 0.048)])
        a.text(side, 0.030, -0.018, 0.008, 'RAIL / 40 KA', '#24282a')
        for f, u in ((-0.012, 0.056), (0.140, 0.056), (0.190, -0.006), (0.004, -0.018), (-0.192, -0.036), (-0.192, 0.036), (-0.070, 0.058)):
            a.screw(side, f, u, 0.0042)
    # Cooling fins and the cell, facing the player.
    for u in np.arange(-0.038, 0.040, 0.0125):
        g.box('gunmetal', (-0.029, 0.029), (-0.226, -0.206), (u - 0.0024, u + 0.0024), 0.0008, 1)
    g.box('steel', (-0.012, 0.012), (-0.232, -0.206), (-0.040, 0.036), 0.003)
    g.light('#7fd4f0', g.box('steel', (-0.0055, 0.0055), (-0.2335, -0.231), (-0.032, 0.028), 0.0005, 1), 1)
    # Sight.
    lens = (0, 0.124)
    g.lathe('black', [(-0.118, 0.0185), (-0.118, 0.0235), (-0.084, 0.0235), (-0.074, 0.0175), (0.070, 0.0175), (0.092, 0.0285), (0.146, 0.0285), (0.146, 0.0235), (-0.118, 0.0185)], lens, segments=36, bevel=0.001)
    g.rod('glass', lens, (-0.112, -0.108), 0.0190, segments=32, bevel=0)
    g.rod('glass', lens, (0.134, 0.138), 0.0240, segments=32, bevel=0)
    g.light('#7fd4f0', g.pipe('steel', lens, (-0.1135, -0.1125), 0.0080, 0.0070, segments=28, bevel=0), 0.8)
    for x, u in ((0, 0.0125), (0, -0.0125), (0.0125, 0), (-0.0125, 0)):
        g.light('#7fd4f0', g.box('steel', (x - (0.004 if x else 0.0005), x + (0.004 if x else 0.0005)), (-0.1135, -0.1125), (0.124 + u - (0.004 if u else 0.0005), 0.124 + u + (0.004 if u else 0.0005)), 0), 0.8)
    g.lathe('black', [(0.140, 0.0), (0.140, 0.0105), (0.160, 0.0105), (0.160, 0.0)], (0, 0.012), 'u', 20, 0.0015)
    g.lathe('black', [(-0.034, 0.0), (-0.034, 0.0105), (-0.016, 0.0105), (-0.016, 0.0)], (0.012, 0.124), 'x', 20, 0.0015)
    for f in (-0.050, 0.052):
        g.pipe('steel', lens, (f - 0.007, f + 0.007), 0.0215, 0.0170, segments=32)
        g.plate('steel', [(f - 0.011, 0.066), (f + 0.011, 0.066), (f + 0.007, 0.106), (f - 0.007, 0.106)], 0.016, bevel=0.002)
        g.bolt(-0.0225, f, 0.124, 0.0032, 'x', toward=-1)
    g.box('gunmetal', (-0.010, 0.010), (-0.100, 0.100), (0.064, 0.076), 0.002)
    # Rails.
    windows = lambda u: [g.raw_plate([(f, u), (f + 0.034, u), (f + 0.026, u + 0.009), (f + 0.008, u + 0.009)], 0.1) for f in np.arange(0.270, 0.62, 0.052)]
    g.plate('steel', [(0.160, 0.034), (0.170, 0.066), (0.700, 0.058), (0.760, 0.040), (0.760, 0.034)], 0.026, bevel=0.0025, cuts=windows(0.045))
    g.plate('steel', [(0.160, 0.002), (0.760, 0.002), (0.752, -0.006), (0.680, -0.024), (0.170, -0.032)], 0.026, bevel=0.0025, cuts=windows(-0.018))
    for f in (0.262, 0.372, 0.482, 0.592):
        g.pipe('ceramic', (0, 0.018), (f - 0.009, f + 0.009), 0.0200, 0.0080, segments=28, bevel=0.002)
        g.pipe('black', (0, 0.018), (f - 0.0065, f + 0.0065), 0.0490, 0.0400, segments=36, bevel=0.0015)
        for i in (-1, 0, 1):
            g.pipe('copper', (0, 0.018), (f + i * 0.0042 - 0.0018, f + i * 0.0042 + 0.0018), 0.0408, 0.0345, segments=36, bevel=0.0008)
        g.box('black', (-0.006, 0.006), (f - 0.010, f + 0.010), (0.060, 0.074), 0.002)
    g.plate('red', [(0.700, 0.030), (0.704, 0.062), (0.744, 0.052), (0.764, 0.040), (0.764, 0.030)], 0.032, bevel=0.002)
    g.plate('red', [(0.690, 0.006), (0.764, 0.006), (0.756, -0.010), (0.690, -0.026)], 0.032, bevel=0.002)
    # Capacitors and their wires.
    for f in (0.082, 0.112, 0.142):
        g.lathe('red', [(-0.062, 0.0), (-0.062, 0.0118), (-0.030, 0.0118), (-0.030, 0.0)], (0, f), 'u', 20)
        g.pipe('steel', (0, f), (-0.044, -0.038), 0.0126, 0.010, 'u', 20, 0.0005)
    g.tube('rubber', [(-0.026, 0.080, -0.030), (-0.040, 0.110, -0.052), (-0.036, 0.200, -0.048), (-0.026, 0.262, -0.018)], 0.0042, 8)
    g.tube('rubber', [(0.026, 0.080, -0.030), (0.040, 0.110, -0.052), (0.036, 0.200, -0.048), (0.026, 0.262, -0.018)], 0.0042, 8)
    ribs = [g.raw_box((-0.1, 0.1), (f, f + 0.006), (-0.078, -0.064)) for f in np.arange(0.186, 0.31, 0.016)]
    g.plate('polymer', [(0.168, -0.022), (0.168, -0.058), (0.184, -0.070), (0.312, -0.070), (0.326, -0.056), (0.326, -0.022)], 0.050, bevel=0.007, segments=3, cuts=ribs)
    with g.on('slide'):
        g.pipe('yellow', (0, 0.018), (0.226, 0.242), 0.0460, 0.0350, segments=36, bevel=0.002)
    g.light('#7fd4f0', g.rod('steel', (0, 0.018), (0.200, 0.690), 0.0052, segments=12), 1)
    for side in (-1, 1):
        g.light('#7fd4f0', g.box('steel', (0.0368 * side - 0.0010, 0.0368 * side + 0.0010), (-0.004, 0.064), (0.0360, 0.0405), 0), 1)
    g.points = {'muzzle': (0, 0.8, 0.018), 'support': (0, 0.246, -0.070)}


def breacher(g):
    """A demolition gun: four short barrels clamped together, drum of shells underneath, two hammers."""
    a = g.art
    body = [(-0.190, -0.030), (-0.190, 0.040), (-0.140, 0.086), (0.090, 0.098), (0.170, 0.098), (0.170, -0.044), (-0.050, -0.052), (-0.110, -0.046)]
    g.plate('gunmetal', body, 0.112, bevel=0.007, segments=3)
    panel = [(-0.108, 0.006), (-0.084, 0.066), (0.110, 0.078), (0.146, 0.050), (0.146, -0.026), (-0.086, -0.030)]
    slots = [g.raw_plate([(f, 0.046), (f + 0.026, 0.046), (f + 0.026, 0.056), (f, 0.056)], 0.3) for f in (-0.068, -0.034, 0.0)]
    g.plate('red', panel, 0.126, bevel=0.005, segments=3, cuts=slots)
    for side in ('left', 'right'):
        a.text(side, 0.098, 0.030, 0.030, 'BR-4', '#e8e0cc')
        a.groove(side, [(0.048, -0.03), (0.048, 0.08)])
        a.groove(side, [(-0.14, 0.086), (-0.12, -0.046)])
        for f, u in ((-0.090, 0.004), (-0.074, 0.056), (0.132, -0.014), (0.132, 0.046), (0.036, -0.018), (0.036, 0.062)):
            a.screw(side, f, u, 0.0052)
        a.text(side, -0.160, 0.010, 0.012, '12 GA', '#d8d2c0', 90)
    a.hazard('right', (-0.084, 0.040), (-0.022, 0.004), 0.016)
    a.groove('top', [(-0.040, -0.120), (-0.040, 0.150), (0.040, 0.150), (0.040, -0.120), (-0.040, -0.120)])
    a.groove('top', [(-0.040, 0.030), (0.040, 0.030)])
    a.text('top', 0, -0.045, 0.024, 'BR-4', '#d8d2c0', 0)
    a.text('top', 0, -0.074, 0.0095, 'CAL 12 / X4', '#d8d2c0')
    a.hazard('top', (-0.034, 0.034), (0.110, 0.144), 0.010)
    for x, f in ((-0.047, -0.090), (0.047, -0.090), (-0.047, 0.050), (0.047, 0.050), (-0.032, 0.016), (0.032, 0.016)):
        a.screw('top', x, f, 0.0046)
    # Rear plate with the lock and the hammers.
    g.plate('steel', [(-0.184, -0.022), (-0.184, 0.034), (-0.202, 0.028), (-0.202, -0.016)], 0.096, bevel=0.004)
    for x in (-0.038, 0.038):
        for u in (-0.008, 0.020):
            g.bolt(x, -0.202, u, 0.0046, toward=-1)
    a.text('rear', 0, 0.013, 0.013, 'BREACHER', '#1a1b1c')
    a.text('rear', 0, -0.006, 0.0075, 'NO WARNING SHOT', '#8f2018')
    for x in (-0.022, 0.022):
        hammer = [(-0.150, 0.066), (-0.160, 0.092), (-0.186, 0.104), (-0.192, 0.114), (-0.160, 0.116), (-0.138, 0.104), (-0.126, 0.078)]
        g.plate('steel', hammer, 0.013, x, bevel=0.0025)
        for i in range(3):
            g.box('black', (x - 0.0068, x + 0.0068), (-0.188 + i * 0.009, -0.184 + i * 0.009), (0.1145, 0.1168), 0.0006, 1)
    g.rod('steel', (-0.142, 0.072), (-0.040, 0.040), 0.006, 'x', 16)
    # Barrels.
    places = [(x, u) for x in (-0.0335, 0.0335) for u in (0.056, -0.011)]
    for spot in places:
        g.pipe('gunmetal', spot, (0.150, 0.500), 0.0305, 0.0235, segments=32, bevel=0.002)
        g.pipe('steel', spot, (0.476, 0.508), 0.0330, 0.0235, segments=32, bevel=0.003)
        g.rod('hole', spot, (0.300, 0.340), 0.0240, bevel=0)
    clamp = g.raw_box((-0.075, 0.075), (0.418, 0.458), (-0.052, 0.097))
    g.add('yellow', clamp, 0.008, 3)
    a.hazard('flanks', (0.410, 0.466), (-0.060, 0.105), 0.014)
    a.hazard('top', (-0.080, 0.080), (0.410, 0.466), 0.014)
    for x in (-0.060, 0.060):
        g.bolt(x, 0.438, 0.097, 0.0055, 'u')
    g.add('gunmetal', g.raw_box((-0.070, 0.070), (0.168, 0.196), (-0.048, 0.093)), 0.006, 3)
    # Heat shield.
    holes = [g.raw_box((x - 0.013, x + 0.013), (f, f + 0.018), (0.05, 0.2)) for x in (-0.030, 0.030) for f in np.arange(0.206, 0.40, 0.030)]
    g.box('gunmetal', (-0.056, 0.056), (0.176, 0.422), (0.092, 0.099), 0.0025, 2, cuts=holes)
    g.box('steel', (-0.005, 0.005), (0.10, 0.45), (0.097, 0.106), 0.0015)
    g.rod('brass', (0, 0.4415), (0.103, 0.113), 0.0035, 'u', 12)
    # Shells in loops on the left, their bases toward the player.
    g.box('leather', (-0.071, -0.060), (-0.052, 0.034), (-0.022, 0.040), 0.003)
    for i, u in enumerate((-0.012, 0.012, 0.036)):
        spot = (-0.081, u - 0.003)
        g.lathe('red', [(-0.046, 0.0), (-0.046, 0.0102), (0.034, 0.0102), (0.038, 0.0088), (0.038, 0.0)], spot, segments=20, bevel=0.0005)
        g.lathe('brass', [(-0.062, 0.0), (-0.0595, 0.0035), (-0.0595, 0.0112), (-0.0565, 0.0112), (-0.0565, 0.0104), (-0.036, 0.0104), (-0.036, 0.0)], spot, segments=20, bevel=0.0004)
        g.pipe('leather', spot, (-0.020, 0.012), 0.0125, 0.0100, segments=20, bevel=0.001)
    # Drum of shells, lying across.
    drum = (0.062, -0.100)
    g.lathe('gunmetal', [(-0.050, 0.030), (-0.050, 0.068), (-0.044, 0.074), (0.044, 0.074), (0.050, 0.068), (0.050, 0.030)], drum, 'x', 40, 0.002)
    for side in (-1, 1):
        g.lathe('red', [(side * 0.046, 0.0), (side * 0.046, 0.042), (side * 0.055, 0.038), (side * 0.055, 0.0)], drum, 'x', 32)
        g.lathe('steel', [(side * 0.052, 0.0), (side * 0.052, 0.014), (side * 0.062, 0.011), (side * 0.062, 0.0)], drum, 'x', 20)
        for i in range(6):
            t = math.tau * i / 6
            g.bolt(side * 0.050, drum[0] + 0.056 * math.cos(t), drum[1] + 0.056 * math.sin(t), 0.0048, 'x', toward=side)
    for i in range(10):
        t = math.tau * i / 10
        with g.at(0, drum[0] + 0.0735 * math.cos(t), drum[1] + 0.0735 * math.sin(t), pitch=math.degrees(t)):
            g.box('gunmetal', (-0.034, 0.034), (-0.003, 0.0035), (-0.010, 0.010), 0.002, 1)
    with g.on('slide'):
        ribs = [g.raw_box((-0.2, 0.2), (f, f + 0.009), (-0.120, -0.095)) for f in np.arange(0.228, 0.38, 0.020)]
        ribs += [g.raw_box((s * 0.066 - 0.008, s * 0.066 + 0.008), (f, f + 0.009), (-0.2, -0.050)) for f in np.arange(0.228, 0.38, 0.020) for s in (-1, 1)]
        g.plate('polymer', [(0.206, -0.044), (0.206, -0.092), (0.222, -0.106), (0.384, -0.106), (0.400, -0.090), (0.400, -0.044)], 0.124, bevel=0.009, segments=3, cuts=ribs)
        for x in (-0.058, 0.058):
            g.rod('steel', (x, -0.046), (0.150, 0.420), 0.005, segments=12)
    for side in (-1, 1):
        g.light('#ff3020', g.box('steel', (0.0628 * side - 0.0010, 0.0628 * side + 0.0010), (0.060, 0.138), (0.0555, 0.0610), 0), 1)
    g.points = {'muzzle': (0, 0.53, 0.022), 'support': (0, 0.300, -0.106)}


def arc9(g):
    """A welding generator turned into a weapon: copper windings between ceramic discs, two electrodes."""
    a = g.art
    house = [(-0.190, -0.046), (-0.190, 0.070), (-0.164, 0.092), (0.020, 0.098), (0.098, 0.074), (0.098, -0.046)]
    bay = g.raw_box((-0.08, -0.030), (-0.130, -0.030), (-0.022, 0.062))
    g.plate('grey', house, 0.108, bevel=0.008, segments=3, cuts=[bay])
    # Fins inside an opening of the housing.
    g.box('hole', (-0.034, -0.028), (-0.132, -0.028), (-0.024, 0.064), 0)
    for f in np.arange(-0.124, -0.030, 0.0125):
        g.box('steel', (-0.0525, -0.026), (f - 0.0022, f + 0.0022), (-0.021, 0.061), 0.0008, 1)
    for side in ('left', 'right'):
        a.hazard(side, (0.066, 0.100), (-0.060, 0.090), 0.013)
        a.groove(side, [(0.062, -0.05), (0.062, 0.1)])
        for f, u in ((-0.150, 0.066), (-0.012, 0.076), (0.050, 0.070), (-0.150, -0.034), (0.050, -0.034)):
            a.screw(side, f, u, 0.0052)
        a.text(side, 0.020, 0.040, 0.024, 'ARC', '#e4dfd0')
        a.text(side, 0.020, 0.010, 0.030, '9', '#e4dfd0')
        a.text(side, 0.020, -0.018, 0.0075, '15 000 V', '#d9a21c')
    a.text('right', -0.082, 0.022, 0.018, 'DANGER', '#d9a21c')
    a.groove('top', [(-0.040, -0.150), (-0.040, 0.050), (0.040, 0.050), (0.040, -0.150), (-0.040, -0.150)])
    a.text('top', 0.029, -0.052, 0.014, 'WELDING UNIT', '#e4dfd0', 90)
    a.text('top', -0.029, -0.052, 0.014, 'HIGH VOLTAGE', '#d9a21c', 90)
    for x in (-0.034, 0.034):
        for f in (-0.142, 0.042):
            a.screw('top', x, f, 0.0046)
    # Instruments.
    g.plate('black', [(-0.184, -0.036), (-0.184, 0.064), (-0.197, 0.058), (-0.197, -0.030)], 0.094, bevel=0.003)
    g.gauge(-0.018, -0.204, 0.030, 0.0225, 'KV', 0.7)
    g.gauge(0.028, -0.204, 0.040, 0.0125, 'A', 0.35)
    for x in (0.018, 0.036):
        g.lathe('steel', [(-0.196, 0.0065), (-0.202, 0.0065), (-0.202, 0.0)], (x, 0.010), segments=6, bevel=0.0006)
        g.tube('steel', [(x, -0.200, 0.010), (x, -0.217, 0.016 if x < 0.03 else 0.004)], 0.0024, 8, False)
    for x in (-0.036, -0.018, 0.0, 0.018, 0.036):
        a.groove('rear', [(x - 0.0055, -0.017), (x + 0.0055, -0.017)], 0.0022)
        a.groove('rear', [(x - 0.0055, -0.023), (x + 0.0055, -0.023)], 0.0022)
    for x, u in ((-0.041, 0.054), (0.041, 0.054), (0.041, -0.026), (-0.041, -0.026)):
        a.screw('rear', x, u, 0.0035)
    # Handle, moved by the shots.
    for f in (-0.112, 0.004):
        g.box('gunmetal', (-0.014, 0.014), (f - 0.010, f + 0.010), (0.088, 0.108), 0.003)
    with g.on('slide'):
        g.box('yellow', (-0.011, 0.011), (-0.120, 0.016), (0.106, 0.122), 0.004, 3)
    # Windings.
    axis = (0, 0.025)
    g.rod('black', axis, (0.090, 0.330), 0.022, segments=24)
    radii = (0.060, 0.055, 0.050, 0.045, 0.040)
    for f, r in zip((0.108, 0.158, 0.208, 0.258, 0.308), radii):
        g.lathe('ceramic', [(f - 0.009, 0.020), (f - 0.009, r * 0.86), (f - 0.004, r), (f + 0.004, r), (f + 0.009, r * 0.86), (f + 0.009, 0.020)], axis, segments=40, bevel=0.0012)
    for f, r in zip((0.133, 0.183, 0.233, 0.283), radii):
        for i in range(5):
            g.lathe('copper', [(f + (i - 2) * 0.0056 + 0.0026 * math.sin(t), r * 0.74 + 0.0026 * math.cos(t)) for t in np.linspace(0, math.tau, 7)], axis, segments=36, bevel=0)
    for i in range(3):
        t = math.tau * i / 3 + math.pi / 2
        g.tube('black', [(0.063 * math.cos(t), 0.092, 0.025 + 0.063 * math.sin(t)), (0.042 * math.cos(t), 0.326, 0.025 + 0.042 * math.sin(t))], 0.0036, 8, False)
    g.lathe('gunmetal', [(0.318, 0.044), (0.334, 0.046), (0.352, 0.036), (0.352, 0.0)], axis, segments=36, bevel=0.002)
    for side in (-1, 1):
        g.rod('ceramic', (side * 0.027, 0.025), (0.348, 0.372), 0.0125, segments=20, bevel=0.003)
        g.tube('copper', [(side * 0.027, 0.366, 0.025), (side * 0.040, 0.420, 0.025), (side * 0.064, 0.468, 0.025), (side * 0.050, 0.520, 0.025), (side * 0.018, 0.556, 0.025)], 0.0072, 12)
        with g.at(side * 0.030, 0.544, 0.025, yaw=side * 48):
            g.lathe('steel', [(-0.008, 0.0088), (0.008, 0.0088), (0.026, 0.0018)], (0, 0), segments=14, bevel=0.0006)
        g.pipe('steel', (side * 0.027, 0.025), (0.374, 0.384), 0.0105, 0.006, segments=16, bevel=0.0008)
    # Supply cable.
    g.tube('rubber', [(-0.050, 0.060, -0.020), (-0.090, 0.080, -0.030), (-0.104, 0.170, -0.042), (-0.088, 0.270, -0.030), (-0.050, 0.322, 0.002), (-0.036, 0.336, 0.012)], 0.0095, 12)
    g.lathe('brass', [(-0.066, 0.0), (-0.066, 0.0125), (-0.050, 0.0125), (-0.050, 0.0)], (0.060, -0.020), 'x', 6, 0.001)
    ribs = [g.raw_box((-0.1, 0.1), (f, f + 0.006), (-0.082, -0.066)) for f in np.arange(0.124, 0.25, 0.016)]
    g.plate('polymer', [(0.090, -0.020), (0.090, -0.062), (0.112, -0.074), (0.262, -0.074), (0.276, -0.058), (0.276, -0.036), (0.200, -0.036), (0.130, -0.020)], 0.052, bevel=0.007, segments=3, cuts=ribs)
    for f, r in zip((0.133, 0.183, 0.233, 0.283), radii):
        g.light('#8f9cff', g.pipe('steel', axis, (f - 0.0155, f - 0.0135), r * 0.80, 0.02, segments=36, bevel=0), 1)
        g.light('#8f9cff', g.pipe('steel', axis, (f + 0.0135, f + 0.0155), r * 0.80, 0.02, segments=36, bevel=0), 1)
    g.light('#8f9cff', g.box('steel', (-0.0560, -0.0535), (-0.024, 0.052), (0.0600, 0.0655), 0), 1)
    g.light('#8f9cff', g.rod('steel', (0.028, 0.0195), (-0.199, -0.1965), 0.0028, segments=10, bevel=0), 1)
    g.points = {'muzzle': (0, 0.57, 0.025), 'support': (0, 0.186, -0.074)}


def foundry(g):
    """A portable furnace: grated crucible full of metal, finned nozzle, gas bottles on both sides."""
    a, axis = g.art, (0, 0.005)
    body = [(-0.190, -0.036), (-0.190, 0.034), (-0.130, 0.062), (0.196, 0.062), (0.226, 0.040), (0.226, -0.044), (0.180, -0.058), (-0.060, -0.058), (-0.110, -0.046)]
    g.plate('gunmetal', body, 0.090, bevel=0.006, segments=3)
    crucible = [(-0.046, 0.046), (-0.070, 0.122), (0.176, 0.122), (0.150, 0.046)]
    hollow = g.raw_box((-0.046, 0.046), (-0.052, 0.158), (0.096, 0.2))
    slits = [g.raw_plate([(f, 0.070), (f + 0.026, 0.070), (f + 0.026, 0.079), (f, 0.079)], 0.3) for f in (-0.036, 0.006, 0.048)]
    g.plate('orange', crucible, 0.122, bevel=0.006, segments=3, cuts=[hollow, *slits])
    g.light('#ff7a18', g.box('steel', (-0.058, 0.058), (-0.040, 0.078), (0.0705, 0.0785), 0), 0.8)
    rim_hole = g.raw_box((-0.047, 0.047), (-0.054, 0.160), (0.1, 0.2))
    g.box('steel', (-0.068, 0.068), (-0.078, 0.184), (0.119, 0.131), 0.003, 2, cuts=[rim_hole])
    for f in np.arange(-0.030, 0.15, 0.0335):
        g.rod('heated', (f, 0.127), (-0.054, 0.054), 0.0042, 'x', 12)
    g.rod('heated', (0, 0.131), (-0.060, 0.166), 0.0038, segments=12)
    for x in (-0.057, 0.057):
        for f in (-0.066, 0.053, 0.172):
            g.bolt(x, f, 0.131, 0.0045, 'u')
    for side in ('left', 'right'):
        a.text(side, 0.114, 0.076, 0.021, 'FD-7', '#1b1c1d')
        a.text(side, 0.020, 0.100, 0.0095, 'MOLTEN METAL', '#1b1c1d')
        a.groove(side, [(0.088, 0.05), (0.088, 0.12)])
        for f, u in ((-0.050, 0.108), (0.160, 0.108), (0.140, 0.056), (-0.034, 0.056)):
            a.screw(side, f, u, 0.0045)
        a.text(side, -0.138, 0.010, 0.012, '1500 C', '#d8d2c0')
        a.screw(side, -0.176, -0.024, 0.0045)
        a.screw(side, -0.176, 0.022, 0.0045)
        a.groove(side, [(-0.104, -0.05), (-0.120, 0.06)])
        a.groove(side, [(0.176, -0.06), (0.176, 0.06)])
    # Metal: hotter in the cracks of its crust.
    draw = random.Random(4)
    for i in range(7):
        for j in range(4):
            f, x, tone = -0.052 + i * 0.030, -0.046 + j * 0.023, draw.choice(('#ffb52a', '#ff9a1e', '#ff7d12', '#ffcf58'))
            g.light(tone, g.box('steel', (x, x + 0.023), (f, f + 0.030), (0.090, 0.108 + draw.random() * 0.004), 0.002, 1), 1.0)
    # Rear: temperature and bolts.
    g.plate('steel', [(-0.186, -0.028), (-0.186, 0.030), (-0.200, 0.025), (-0.200, -0.023)], 0.078, bevel=0.003)
    g.gauge(-0.012, -0.207, 0.001, 0.0205, 'TEMP', 0.82)
    for x, u in ((-0.033, 0.018), (0.033, 0.018), (0.033, -0.016), (-0.033, -0.016)):
        g.bolt(x, -0.200, u, 0.0034, toward=-1)
    g.light('#ffc22e', g.rod('steel', (0.020, 0.012), (-0.203, -0.199), 0.0040, segments=12, bevel=0.0008), 1)
    # Bottles, valves and pipes.
    for side in (-1, 1):
        spot = (side * 0.066, -0.014)
        g.lathe('yellow', [(-0.108, 0.010), (-0.100, 0.019), (-0.090, 0.0225), (0.086, 0.0225), (0.096, 0.019), (0.104, 0.010)], spot, segments=28, bevel=0.0008)
        for f in (-0.060, 0.050):
            g.pipe('black', spot, (f - 0.006, f + 0.006), 0.0245, 0.020, segments=28)
        g.lathe('brass', [(-0.104, 0.009), (-0.122, 0.009), (-0.122, 0.0055), (-0.130, 0.0055), (-0.130, 0)], spot, segments=16)
        g.lathe('red', [(-0.129, 0.0), (-0.129, 0.0125), (-0.136, 0.0125), (-0.136, 0.0)], spot, segments=12, bevel=0.001)
        g.rod('brass', spot, (0.100, 0.116), 0.0090, segments=6)
        g.tube('copper', [(spot[0], 0.112, spot[1]), (spot[0], 0.160, spot[1]), (side * 0.074, 0.200, -0.008), (side * 0.070, 0.250, 0.004), (side * 0.040, 0.270, 0.005)], 0.0055, 10)
        a.text('left' if side < 0 else 'right', -0.004, -0.014, 0.014, 'OXY-GAS', '#1b1c1d')
    # Nozzle.
    g.lathe('gunmetal', [(0.210, 0.030), (0.210, 0.054), (0.234, 0.054), (0.234, 0.030)], axis, segments=36, bevel=0.003)
    g.pipe('heated', axis, (0.224, 0.470), 0.0345, 0.0265, segments=36)
    for i, f in enumerate((0.262, 0.288, 0.314, 0.340, 0.366, 0.392)):
        g.pipe('heated' if i > 3 else 'gunmetal', axis, (f - 0.004, f + 0.004), 0.0660 - i * 0.0028, 0.030, segments=36, bevel=0.0012)
    for i in range(3):
        t = math.tau * i / 3 + math.pi / 6
        r = 0.052
        g.tube('steel', [(r * math.cos(t), 0.232, 0.005 + r * math.sin(t)), (r * 0.9 * math.cos(t), 0.404, 0.005 + r * 0.9 * math.sin(t))], 0.0034, 8, False)
    g.lathe('heated', [(0.430, 0.040), (0.440, 0.047), (0.476, 0.047), (0.504, 0.041), (0.504, 0.029), (0.430, 0.027), (0.430, 0.040)], axis, segments=36, bevel=0.0015)
    g.light('#ff8a1c', g.rod('steel', axis, (0.440, 0.444), 0.0270, segments=28, bevel=0), 1.1)
    for f in (0.275, 0.301, 0.327):
        g.light('#ff8a1c', g.pipe('steel', axis, (f - 0.005, f + 0.005), 0.0360, 0.030, segments=36, bevel=0), 0.8)
    # Handguard, away from the heat.
    ribs = [g.raw_box((-0.1, 0.1), (f, f + 0.006), (-0.106, -0.090)) for f in np.arange(0.110, 0.24, 0.016)]
    g.plate('polymer', [(0.092, -0.052), (0.092, -0.086), (0.108, -0.098), (0.246, -0.098), (0.260, -0.084), (0.260, -0.060), (0.226, -0.052)], 0.054, bevel=0.007, segments=3, cuts=ribs)
    with g.on('slide'):
        g.box('steel', (-0.020, 0.020), (-0.172, -0.076), (0.058, 0.074), 0.003, 2, cuts=[g.raw_box((-0.1, 0.1), (f, f + 0.005), (0.068, 0.1)) for f in np.arange(-0.162, -0.12, 0.011)])
    g.points = {'muzzle': (0, 0.52, 0.005), 'support': (0, 0.176, -0.098)}


# Gloves


def limb(chains, matrix):
    """Rounded union of fingers and palm: each chain holds points with their thickness."""
    from mathutils import noise

    union = weapon_kit.bmesh.new()
    for chain in chains:
        for (p, r), (q, s) in zip(chain, chain[1:]):
            p, q = Vector(p), Vector(q)
            steps = max(2, math.ceil((q - p).length / 0.004))
            for i in range(steps + 1):
                t = i / steps
                place = weapon_kit.Matrix.Translation(p.lerp(q, t))
                weapon_kit.bmesh.ops.create_icosphere(union, subdivisions=2, radius=r + (s - r) * t, matrix=place)
    data = bpy.data.meshes.new('hand')
    union.to_mesh(data)
    union.free()
    thing = bpy.data.objects.new('hand', data)
    bpy.context.collection.objects.link(thing)
    for kind, settings in (
        ('REMESH', dict(mode='VOXEL', voxel_size=0.0019)),
        ('SMOOTH', dict(factor=0.6, iterations=7)),
        ('DECIMATE', dict(ratio=0.12)),
    ):
        tool = thing.modifiers.new(kind.lower(), kind)
        for key, value in settings.items():
            setattr(tool, key, value)
    data = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    bpy.data.objects.remove(thing, do_unlink=True)
    for vertex in data.vertices:
        # Creases of thick cloth.
        vertex.co += vertex.normal * noise.noise(vertex.co * 130) * 0.0011
    data.transform(matrix)
    return data


def sleeve(g, start, toward, length=0.5):
    """Cuff with its strap, then a forearm in folded canvas."""
    start, way = Vector(start), (Vector(toward) - Vector(start)).normalized()
    turn = Vector((0, 1, 0)).rotation_difference(way)
    before, g.matrix = g.matrix, g.matrix @ (turn.to_matrix().to_4x4().copy())
    g.matrix.translation = before @ start
    draw = random.Random(3)
    folds = [(f, 0.0335 + 0.016 * min(1, f / 0.24) + draw.uniform(-0.0022, 0.0022) + 0.0016 * math.sin(f * 190)) for f in np.arange(0.030, length, 0.0085)]
    g.lathe('canvas', [(folds[0][0], 0.02), *folds, (length, 0.0)], segments=32, bevel=0)
    g.lathe('leather', [(-0.020, 0.0285), (-0.018, 0.0330), (0.030, 0.0385), (0.046, 0.0400), (0.049, 0.0385), (0.049, 0.030)], segments=32, bevel=0.0012)
    g.pipe('polymer', (0, 0), (0.004, 0.022), 0.0378, 0.032, segments=32, bevel=0.002)
    g.box('steel', (-0.014, 0.014), (0.0015, 0.0245), (0.034, 0.0405), 0.0015)
    # Armored plate along the forearm.
    g.plate('yellow', [(0.070, 0.040), (0.078, 0.053), (0.220, 0.064), (0.250, 0.058), (0.250, 0.044)], 0.044, bevel=0.005, segments=2)
    for f in (0.092, 0.226):
        g.pipe('rubber', (0, 0), (f - 0.007, f + 0.007), 0.0450 + 0.012 * min(1, f / 0.24), 0.034, segments=32, bevel=0.002)
    g.matrix = before


def hands(g):
    """Both hands: the right one around the grip, the left one under a handguard whose middle is the origin."""
    right = [
        [((0.018, -0.180, -0.078), 0.026), ((0.034, -0.120, -0.060), 0.021), ((0.040, -0.064, -0.050), 0.0125)],
        [((0.018, -0.180, -0.078), 0.026), ((0.036, -0.120, -0.078), 0.022), ((0.043, -0.070, -0.076), 0.0130)],
        [((0.018, -0.180, -0.080), 0.026), ((0.034, -0.124, -0.094), 0.021), ((0.042, -0.080, -0.101), 0.0125)],
        [((0.016, -0.180, -0.082), 0.025), ((0.028, -0.132, -0.106), 0.020), ((0.039, -0.092, -0.124), 0.0115)],
        [((0.040, -0.064, -0.050), 0.0125), ((0.034, -0.016, -0.050), 0.0112), ((0.021, 0.011, -0.058), 0.0104), ((0.003, 0.021, -0.062), 0.0096)],
        [((0.043, -0.070, -0.076), 0.0130), ((0.037, -0.026, -0.082), 0.0116), ((0.012, -0.009, -0.087), 0.0110), ((-0.016, -0.014, -0.089), 0.0104), ((-0.029, -0.034, -0.090), 0.0100)],
        [((0.042, -0.080, -0.101), 0.0125), ((0.037, -0.037, -0.106), 0.0114), ((0.012, -0.021, -0.111), 0.0108), ((-0.016, -0.026, -0.112), 0.0102), ((-0.029, -0.046, -0.112), 0.0098)],
        [((0.039, -0.092, -0.124), 0.0115), ((0.034, -0.050, -0.130), 0.0104), ((0.011, -0.036, -0.134), 0.0098), ((-0.014, -0.041, -0.134), 0.0094), ((-0.026, -0.058, -0.133), 0.0090)],
        [((0.014, -0.176, -0.072), 0.024), ((-0.008, -0.134, -0.052), 0.0175), ((-0.029, -0.096, -0.040), 0.0140), ((-0.034, -0.060, -0.036), 0.0122), ((-0.032, -0.030, -0.038), 0.0106)],
    ]
    left = [
        [((-0.050, -0.110, -0.052), 0.026), ((-0.028, -0.040, -0.034), 0.021), ((0.002, 0.046, -0.022), 0.0130)],
        [((-0.050, -0.110, -0.052), 0.026), ((-0.022, -0.044, -0.036), 0.022), ((0.008, 0.021, -0.024), 0.0132)],
        [((-0.048, -0.112, -0.054), 0.026), ((-0.016, -0.054, -0.036), 0.021), ((0.008, -0.004, -0.024), 0.0126)],
        [((-0.046, -0.114, -0.054), 0.025), ((-0.012, -0.064, -0.034), 0.020), ((0.004, -0.028, -0.022), 0.0116)],
        [((0.002, 0.046, -0.022), 0.0130), ((0.036, 0.058, -0.014), 0.0114), ((0.043, 0.060, 0.014), 0.0106), ((0.034, 0.058, 0.032), 0.0098)],
        [((0.008, 0.021, -0.024), 0.0132), ((0.040, 0.031, -0.015), 0.0116), ((0.046, 0.034, 0.016), 0.0108), ((0.036, 0.033, 0.036), 0.0100)],
        [((0.008, -0.004, -0.024), 0.0126), ((0.040, 0.005, -0.015), 0.0114), ((0.046, 0.008, 0.015), 0.0106), ((0.036, 0.008, 0.034), 0.0098)],
        [((0.004, -0.028, -0.022), 0.0116), ((0.036, -0.021, -0.013), 0.0104), ((0.042, -0.018, 0.012), 0.0098), ((0.033, -0.018, 0.028), 0.0090)],
        [((-0.050, -0.104, -0.046), 0.024), ((-0.044, -0.056, -0.022), 0.0178), ((-0.045, -0.014, 0.000), 0.0142), ((-0.044, 0.022, 0.014), 0.0124), ((-0.040, 0.050, 0.022), 0.0106)],
    ]
    # `body` holds the right hand and `slide` the left one.
    for group, chains, wrist, elbow, away in (
        ('body', right, (0.017, -0.190, -0.080), (0.110, -0.560, -0.270), (1, -0.35, 0.25)),
        ('slide', left, (-0.052, -0.118, -0.056), (-0.300, -0.560, -0.330), (-0.55, -0.1, -0.85)),
    ):
        with g.on(group):
            glove = g._finish('fabric', limb(chains, g.matrix), 180)
            tips = [Vector(chain[-1][0]) for chain in chains[4:]]
            glove.data.materials.append(weapon_kit.surface('leather'))
            for face in glove.data.polygons:
                if min((face.center - tip).length for tip in tips) < 0.021:
                    face.material_index = 1
            # Hard shells over the knuckles and the first bones.
            for chain in chains[4:8]:
                (a, ra), (b, rb) = chain[0], chain[1]
                a, b, up = Vector(a), Vector(b), Vector(away).normalized()
                way = (b - a).normalized()
                up = (up - way * up.dot(way)).normalized()
                frame = weapon_kit.Matrix((up.cross(way) * -1, way, up)).transposed().to_4x4()
                frame.translation = a.lerp(b, 0.16)
                before, g.matrix = g.matrix, g.matrix @ frame
                g.plate('polymer', [(-0.012, ra * 0.55), (-0.010, ra + 0.0035), (0.006, ra + 0.0055), (0.020, ra + 0.0030), (0.023, ra * 0.55)], ra * 1.55, bevel=0.003, segments=2)
                g.matrix = before
            sleeve(g, wrist, elbow)
    g.points = {}


WEAPONS = dict(riveter=riveter, demolisher=demolisher, lancer=lancer, breacher=breacher, arc9=arc9, foundry=foundry)

parser = argparse.ArgumentParser()
parser.add_argument('output', type=Path)
parser.add_argument('name', choices=[*WEAPONS, 'hands'])
parser.add_argument('--size', type=int, default=2048)
parser.add_argument('--samples', type=int, default=8)
parser.add_argument('--threads', type=int, default=3)
parser.add_argument('--preview', action='store_true', help='only draws the weapon as the player sees it')
options = parser.parse_args()
started = time.time()
log = lambda text: print(f'[{time.time() - started:6.1f} s] {options.name}: {text}', flush=True)


def prepare():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.render.threads_mode, scene.render.threads = 'FIXED', options.threads
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.max_bounces = 4


def preview(gun):
    """The view of the player, then the left side."""
    scene = bpy.context.scene
    world = scene.world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.16, 0.15, 0.14, 1)
    for place, energy, color in (((-1.2, -0.6, 1.4), 30, (1, 0.93, 0.84)), ((1.0, 1.4, 0.8), 22, (1, 0.55, 0.28)), ((-1.0, 1.6, 0.2), 12, (0.6, 0.8, 1))):
        light = bpy.data.objects.new('lamp', bpy.data.lights.new('lamp', 'AREA'))
        light.data.energy, light.data.color, light.data.size = energy, color, 0.8
        light.location = place
        light.rotation_euler = (Vector((0, 0.15, 0)) - light.location).to_track_quat('-Z', 'Y').to_euler()
        scene.collection.objects.link(light)
    camera = bpy.data.objects.new('camera', bpy.data.cameras.new('camera'))
    scene.collection.objects.link(camera)
    scene.camera = camera
    camera.data.sensor_fit, camera.data.clip_start = 'VERTICAL', 0.02
    scene.cycles.samples, scene.cycles.use_denoising = 10, True
    scene.view_settings.view_transform, scene.view_settings.exposure = 'AgX', 0.6
    scene.render.image_settings.file_format = 'JPEG'
    views = {
        'player': ((-REST[0], -REST[1], -REST[2]), (-REST[0], 1, -REST[2]), 60),
        'side': ((-1.0, -0.25, 0.42), (0, 0.16, -0.02), 40),
    }
    for name, (place, target, fov) in views.items():
        camera.location = place
        camera.rotation_euler = (Vector(target) - camera.location).to_track_quat('-Z', 'Y').to_euler()
        camera.data.angle = math.radians(fov)
        scene.render.resolution_x, scene.render.resolution_y = 880, 496
        scene.render.filepath = str((options.output / f'{options.name}-{name}.jpg').resolve())
        bpy.ops.render.render(write_still=True)
    log('drawn')


def save(pixels, kind):
    values = np.clip(pixels, 0, 1).astype(np.float64)
    if kind == 'color':
        values = np.where(values <= 0.0031308, values * 12.92, 1.055 * values ** (1 / 2.4) - 0.055)
    picture = Image.fromarray(np.round(values * 255).astype(np.uint8))
    if kind != 'color':
        # Nobody sees half a millimeter of relief, and it is most of the download.
        picture = picture.resize((options.size // 2, options.size // 2), Image.Resampling.BOX)
    file = options.output / f'{options.name}-{kind}'
    picture.save(f'{file}.png')
    space = ['--format', 'R8G8B8_SRGB', '--assign-tf', 'srgb'] if kind == 'color' else ['--format', 'R8G8B8_UNORM', '--assign-tf', 'linear']
    if kind == 'normal':
        packing = ['--encode', 'uastc', '--uastc-quality', '2', '--uastc-rdo', '--uastc-rdo-l', '1.5', '--zstd', '20', '--normalize']
    else:
        packing = ['--encode', 'basis-lz', '--clevel', '3', '--qlevel', '230']
    threads = ['--threads', str(options.threads)]
    subprocess.run(['ktx', 'create', *space, '--generate-mipmap', *packing, *threads, f'{file}.png', f'{file}.ktx2'], check=True)


prepare()
options.output.mkdir(parents=True, exist_ok=True)
gun = Gun()
if options.name == 'hands':
    hands(gun)
else:
    WEAPONS[options.name](gun)
    gun.grip()
weapon_kit.wire_materials(gun.art)
log('shaped')
if options.preview:
    if options.name != 'hands':
        # The hands, as the game will place them.
        gloves = Gun()
        hands(gloves)
        weapon_kit.wire_materials(gun.art)
        for part in gloves.parts['slide']:
            part.location = gun.points['support']
    preview(gun)
    sys.exit()

groups = {key: weapon_kit.join(parts, key) for key, parts in gun.parts.items() if parts}
for thing in groups.values():
    tool = thing.modifiers.new('triangles', 'TRIANGULATE')
    tool.keep_custom_normals = True
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    bpy.ops.object.modifier_apply(modifier=tool.name)
textured = [thing for key, thing in groups.items() if key != 'glow']
weapon_kit.unwrap(textured, options.size)
log(f"unwrapped, triangles: { {key: len(thing.data.polygons) for key, thing in groups.items()} }")
for kind, pixels in weapon_kit.bake(textured, options.size, options.samples, log).items():
    save(pixels, kind)
for key, thing in groups.items():
    thing.select_set(True)
    if key != 'glow':
        thing.data.materials.clear()
        thing.data.materials.append(bpy.data.materials.new('baked'))
        thing.data.polygons.foreach_set('material_index', [0] * len(thing.data.polygons))
bpy.ops.export_scene.gltf(
    filepath=str((options.output / f'{options.name}.glb').resolve()),
    export_format='GLB',
    use_selection=True,
    export_animations=False,
    export_image_format='NONE',
    export_vertex_color='ACTIVE',
    export_materials='NONE',
)
# From the axes of Blender to those of the game.
points = {key: [round(x, 4), round(u, 4), round(-f, 4)] for key, (x, f, u) in gun.points.items()}
(options.output / f'{options.name}.json').write_text(json.dumps(points) + '\n')
log('exported')
