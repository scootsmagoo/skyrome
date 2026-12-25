#!/usr/bin/env python3
"""
Draws the leaf atlas: one spray (a twig with its leaves, or a tuft of needles) per kind of plant, cut out by alpha.
Every crown, creeper and hedge is made of cards that show one of these (src/arch/vegetation/leaves.ts, whose LEAF_CELLS are
the rectangles below).

    python3 src/gfx/textures/tools/leaf-atlas.py [--preview out.png]

Needs numpy, scipy, pillow and `basisu` (Basis Universal 2.x) on PATH or in $BASISU. Writes public/textures/leaves/color.ktx2.
Deterministic; nothing here is a photograph. The stem end of a spray is at the bottom middle of its cell. The colours are albedo:
light and shade come from the game, except the little shade one leaf throws on the next.
"""
import math
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd

S = 1024
SS = 3  # drawn this much larger
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
OUT = os.path.join(ROOT, 'public/textures/leaves')

# name: x, y (from the top), w, h in pixels. Keep in step with leaves.ts LEAF_CELLS.
CELLS = {
    'plane': (0, 0, 256, 512),
    'fig': (256, 0, 256, 512),
    'laurel': (512, 0, 256, 512),
    'olive': (768, 0, 256, 512),
    'oleander': (0, 512, 256, 512),
    'pine': (256, 512, 256, 512),
    'ivy': (512, 512, 256, 512),
    'cypress': (768, 512, 256, 344),
    'flower': (768, 856, 168, 168),
}
# A plain white patch: trunks of the far stand-ins and dark cores take their colour from the vertices.
WHITE = (984, 984, 40, 40)
# And a dark one, for the inside of a hedge (still greenery has no vertex colours).
DARK = (944, 984, 40, 40)


def rgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)


class Sheet:
    """One cell, drawn large. y runs up from the stem end; units are pixels of the finished cell."""

    def __init__(self, name, seed):
        _, _, self.w, self.h = CELLS[name]
        self.im = Image.new('RGBA', (self.w * SS, self.h * SS), (0, 0, 0, 0))
        self.r = np.random.default_rng(seed)

    def px(self, p):
        return [(float(x) * SS + self.w * SS / 2, (self.h - float(y)) * SS) for x, y in p]

    def shade_under(self, pts, k=0.45, off=(1.5, -3.5), blur=3.0):
        """What is about to be drawn throws a little shade on what is there."""
        q = self.px([(x + off[0], y + off[1]) for x, y in pts])
        xs, ys = [a for a, _ in q], [b for _, b in q]
        m = int(blur * SS * 3)
        x0, y0, x1, y1 = max(0, int(min(xs)) - m), max(0, int(min(ys)) - m), min(self.im.width, int(max(xs)) + m), min(self.im.height, int(max(ys)) + m)
        if x1 <= x0 or y1 <= y0:
            return
        mask = Image.new('L', (x1 - x0, y1 - y0), 0)
        ImageDraw.Draw(mask).polygon([(a - x0, b - y0) for a, b in q], fill=int(255 * k))
        mask = np.asarray(mask.filter(ImageFilter.GaussianBlur(blur * SS)), float)[..., None] / 255
        box = np.asarray(self.im.crop((x0, y0, x1, y1)), float).copy()
        box[..., :3] *= 1 - mask
        self.im.paste(Image.fromarray(box.round().astype(np.uint8)), (x0, y0))

    def poly(self, pts, c):
        ImageDraw.Draw(self.im).polygon(self.px(pts), fill=(*[int(max(0, min(255, v))) for v in c], 255))

    def line(self, pts, c, w):
        ImageDraw.Draw(self.im).line(self.px(pts), fill=(*[int(max(0, min(255, v))) for v in c], 255), width=max(1, int(round(w * SS))), joint='curve')


def rot(p, a):
    c, s = math.cos(a), math.sin(a)
    return np.stack([p[:, 0] * c - p[:, 1] * s, p[:, 0] * s + p[:, 1] * c], 1)


def place(p, at, ang, size, squash=(1.0, 0.0), bend=0.0):
    """Leaf space (stem at 0,0, tip at 0,1) to the sheet: bent sideways, turned out of the picture's plane, scaled, turned to `ang` (0 = up)."""
    p = p.copy()
    p[:, 0] += bend * p[:, 1] ** 2
    k, axis = squash
    p = rot(p, -axis)
    p[:, 0] *= k
    p = rot(p, axis)
    return rot(p * size, -ang) + np.array(at)


def blade(width, belly=0.45, tip=1.4, n=14):
    """Half outline of a simple leaf (laurel, olive, oleander): x >= 0 from the stem to the tip."""
    t = np.linspace(0, 1, n)
    w = np.sin(np.pi * t ** (math.log(0.5) / math.log(belly))) ** (0.8 if tip < 1.2 else 0.95)
    w *= np.where(t > belly, (1 - ((t - belly) / (1 - belly)) ** 3 * 0.35 * (tip - 1)), 1)
    return np.stack([w * width, t], 1)


def simple_leaf(sh, at, ang, size, width, col, light, veins=0, belly=0.45, rib=1.25):
    r = sh.r
    half = blade(width, belly)
    sq = (r.uniform(0.55, 1.0), r.uniform(-0.5, 0.5))
    bend = r.uniform(-0.16, 0.16)
    fold = r.uniform(0.0, 0.16) * r.choice([-1, 1])  # the two halves catch the light differently
    f = lambda q: place(q, at, ang, size, sq, bend)
    left = half * [-1, 1]
    whole = f(np.concatenate([half, left[::-1]]))
    sh.shade_under(whole)
    sh.poly(f(half), col * light * (1 + fold))
    sh.poly(f(left), col * light * (1 - fold))
    for i in range(veins):
        t = 0.16 + 0.7 * i / max(1, veins - 1)
        wt = np.interp(t + 0.1, half[:, 1], half[:, 0])
        for s in (-1, 1):
            sh.line(f(np.array([[0, t], [s * wt * 0.8, t + 0.13]])), col * light * (1 + s * fold) * 1.13, 0.5)
    sh.line(f(np.array([[0, y] for y in np.linspace(0, 0.94, 6)])), np.minimum(255, col * light * rib + [16, 14, 4]), 0.02 * size if size > 40 else 0.7)


def palmate(lobes, teeth=0, depth=0.5, n=150, seed=0):
    """Outline of a lobed leaf: lobes = (angle from the tip, length, half width in radians). The stem joins at (0, 0)."""
    th = np.linspace(-math.pi, math.pi, n, endpoint=False)
    rad = np.full(n, 0.0)
    for a, l, w in lobes:
        d = np.abs(th - a) / w
        rad = np.maximum(rad, l * np.clip(1 - np.clip(d, 0, 1) ** 1.55 * (1 - depth), 0, 1) * (d < 1.25) * np.clip((1.25 - d) * 4, 0, 1))
    rad = np.maximum(rad, 0.16)
    if teeth:
        saw = (th * teeth / (2 * math.pi)) % 1
        rad *= 1 + 0.12 * (np.abs(saw - 0.5) * 2 - 0.5) * (rad > 0.25)
    return np.stack([np.sin(th) * rad, np.cos(th) * rad], 1), th


def lobed_leaf(sh, at, ang, size, shape, lobes, col, light, stem=0.35, rib=1.2):
    r = sh.r
    out, th = shape
    sq = (r.uniform(0.55, 1.0), r.uniform(-1.2, 1.2))
    base = np.array(at)
    tip = base + rot(np.array([[0, stem * size]]), -ang)[0]
    f = lambda q: place(q, tip, ang, size, sq)
    sh.line([base, tip], rgb(0x8A8A4A) * light, 0.022 * size)
    whole = f(out)
    sh.shade_under(whole, 0.5, (2, -5), 4)
    fold = r.uniform(0.03, 0.14) * r.choice([-1, 1])
    pt = np.concatenate([out[th >= 0], [[0, 0]]])
    sh.poly(whole, col * light * (1 - fold))
    sh.poly(f(pt), col * light * (1 + fold))
    # Each lobe is a shallow valley along its rib: a lighter band on one side.
    for i, (a, l, w) in enumerate(lobes):
        d = np.array([math.sin(a), math.cos(a)])
        nrm = np.array([d[1], -d[0]])
        side = f(np.array([[0, 0], d * l * 0.45 + nrm * l * w * 0.34, d * l * 0.93]))
        sh.poly(side, col * light * (1 + (fold if a > 0 else -fold) + 0.06))
        for s in (-1, 1):
            for t in (0.3, 0.5, 0.68):
                sh.line(f(np.array([d * l * t, d * l * (t + 0.17) + nrm * s * l * w * 0.42 * (1.1 - t)])), col * light * 1.12, 0.5)
        sh.line(f(np.array([[0, 0], d * l * 0.92])), np.minimum(255, col * light * rib + [18, 16, 6]), max(0.7, 0.014 * size))


def twig(r, top, sway=16, n=24):
    y = np.linspace(0, top, n)
    ph = r.uniform(0, 6)
    return np.stack([sway * np.sin(y / top * 3.0 + ph) * (y / top) - sway * math.sin(ph) * 0 * y, y], 1)


def at_twig(tw, t):
    i = np.clip(t, 0, 1) * (len(tw) - 1)
    k = int(min(len(tw) - 2, i))
    p = tw[k] + (tw[k + 1] - tw[k]) * (i - k)
    d = tw[k + 1] - tw[k]
    return p, math.atan2(d[0], d[1])


def keep(sh, p, m):
    return abs(p[0]) < sh.w / 2 - m and m * 0.6 < p[1] < sh.h - m


def tone(r, i, n, lo=0.66, hi=1.12):
    """Later leaves lie on top: they see more light."""
    return (lo + (hi - lo) * (i / max(1, n - 1))) * r.uniform(0.9, 1.1)


def vary(r, col, warm=0.09):
    k = r.normal(0, 1)
    return col * np.array([1 + warm * 0.7 * k, 1 + warm * 0.25 * k, 1 - warm * 0.4 * k])


def broad(name, seed, col, n, size, kind):
    sh = Sheet(name, seed)
    r = sh.r
    main = twig(r, sh.h * 0.82, 14)
    side = []
    for k, t in enumerate(np.linspace(0.06, 0.74, 8)):
        p, a = at_twig(main, t)
        s = 1 if k % 2 else -1
        ang = a + s * r.uniform(0.7, 1.05)
        ln = sh.w * r.uniform(0.3, 0.42)
        side.append(np.stack([p + np.array([math.sin(ang + s * -0.25 * u), math.cos(ang + s * -0.25 * u)]) * ln * u for u in np.linspace(0, 1, 6)]))
    for tw, w in [(main, 4.2)] + [(s, 2.6) for s in side]:
        for a, b, u in zip(tw[:-1], tw[1:], np.linspace(1, 0.35, len(tw) - 1)):
            sh.line([a, b], rgb(0x6E5B3C) * r.uniform(0.85, 1.05), w * u)
    spots = []
    for tw, m in [(main, n // 2)] + [(s, max(2, n // 9)) for s in side]:
        for j in range(m):
            t = (j + r.uniform(0.2, 0.9)) / m
            p, a = at_twig(tw, 0.05 + 0.95 * t if tw is main else 0.25 + 0.75 * t)
            s = 1 if (j % 2) else -1
            spread = r.uniform(0.5, 1.25) * (1 - 0.75 * max(0, t - 0.75) * 4 * 0.8)
            spots.append((p, a + s * spread))
        p, a = at_twig(tw, 1)
        spots.append((p, a + r.uniform(-0.2, 0.2)))
    r.shuffle(spots)
    m = len(spots)
    for i, (p, a) in enumerate(spots):
        z = size * r.uniform(0.72, 1.12)
        end = np.array(p) + np.array([math.sin(a), math.cos(a)]) * z * (1.25 if kind in PALM else 0.9)
        if not keep(sh, end, z * (0.3 if kind in PALM else 0.1) + 12):
            z *= 0.7
            a *= 0.55
            end = np.array(p) + np.array([math.sin(a), math.cos(a)]) * z * (1.25 if kind in PALM else 1)
            if not keep(sh, end, z * (0.3 if kind in PALM else 0.08) + 10):
                continue
        c, l = vary(r, col), tone(r, i, m)
        if kind in PALM:
            lobes, teeth, depth = PALM[kind]
            lob = [(x + r.normal(0, 0.05), y * r.uniform(0.92, 1.06), w) for x, y, w in lobes]
            lobed_leaf(sh, p, a, z * 0.8, palmate(lob, teeth, depth), lob, c, l, 0.28)
        else:
            width, veins, belly = BLADE[kind]
            simple_leaf(sh, p, a, z, width * r.uniform(0.9, 1.1), c, l, veins, belly)
    return sh


# angle from the tip, length, half width
PALM = {
    'plane': ([(-1.75, 0.62, 0.62), (1.75, 0.62, 0.62), (-0.85, 0.95, 0.56), (0.85, 0.95, 0.56), (0, 1.1, 0.52)], 26, 0.22),
    'fig': ([(-1.9, 0.5, 0.75), (1.9, 0.5, 0.75), (-0.95, 0.85, 0.5), (0.95, 0.85, 0.5), (0, 1.1, 0.46)], 0, 0.28),
    'ivy': ([(-1.8, 0.62, 0.7), (1.8, 0.62, 0.7), (-0.95, 0.78, 0.62), (0.95, 0.78, 0.62), (0, 1.05, 0.62)], 0, 0.42),
}
BLADE = {'laurel': (0.17, 6, 0.46)}


def ivy(seed):
    """A mat of it: leaves one over the other, hanging a little, the way they lie on a wall."""
    sh = Sheet('ivy', seed)
    r = sh.r
    lobes, teeth, depth = PALM['ivy']
    main = twig(r, sh.h * 0.84, 22)
    for a, b in zip(main[:-1], main[1:]):
        sh.line([a, b], rgb(0x5C4B34), 3)
    n = 105
    ys = np.sort(r.random(n))
    order = r.permutation(n)
    for i, k in enumerate(order):
        y = 26 + ys[k] * (sh.h - 90)
        half = (sh.w / 2 - 44) * (0.5 + 0.5 * math.sin(math.pi * min(1, 0.2 + 0.85 * y / sh.h)))
        x = r.uniform(-half, half)
        z = r.uniform(27, 44)
        lob = [(p + r.normal(0, 0.06), q * r.uniform(0.92, 1.06), w) for p, q, w in lobes]
        lobed_leaf(sh, (x, y), r.normal(0, 0.75) + math.pi * (r.random() < 0.0), z, palmate(lob, teeth, depth), lob, vary(r, rgb(0x46602E), 0.14), tone(r, i, n, 0.55, 1.14), 0.3, 1.3)
    return sh


def strips(name, seed, top, under, n_twigs, pairs, size, width, silver, whorl=False):
    """Olive and oleander: straight twigs with narrow leaves in pairs, some showing their pale underside."""
    sh = Sheet(name, seed)
    r = sh.r
    tw = []
    main = twig(r, sh.h * 0.84, 10)
    tw.append(main)
    for k in range(n_twigs):
        p, a = at_twig(main, 0.06 + 0.66 * (k + r.uniform(0.2, 0.8)) / n_twigs)
        s = 1 if k % 2 else -1
        ang = a + s * r.uniform(0.5, 0.9)
        ln = min(sh.w * r.uniform(0.42, 0.62), (sh.h - p[1]) * 0.85)
        tw.append(np.stack([p + np.array([math.sin(ang * (1 - 0.4 * u)), math.cos(ang * (1 - 0.4 * u))]) * ln * u for u in np.linspace(0, 1, 7)]))
    for i, t in enumerate(tw):
        for a, b, u in zip(t[:-1], t[1:], np.linspace(1, 0.4, len(t) - 1)):
            sh.line([a, b], rgb(0x7A7058), (3.6 if i == 0 else 2.2) * u)
    spots = []
    for i, t in enumerate(tw):
        m = pairs if i == 0 else int(pairs * 0.55)
        for j in range(m):
            u = 0.08 + 0.92 * j / (m - 1)
            p, a = at_twig(t, u)
            for s in (-1, 0, 1) if whorl else (-1, 1):
                spots.append((p, a + s * r.uniform(0.45, 0.95) * (1 - 0.55 * u) + r.normal(0, 0.12)))
        p, a = at_twig(t, 1)
        spots.append((p, a))
    r.shuffle(spots)
    for i, (p, a) in enumerate(spots):
        z = size * r.uniform(0.75, 1.15)
        end = np.array(p) + np.array([math.sin(a), math.cos(a)]) * z
        if not keep(sh, end, 14):
            z *= 0.6
            end = np.array(p) + np.array([math.sin(a), math.cos(a)]) * z
            if not keep(sh, end, 12):
                continue
        c = under if r.random() < silver else top
        simple_leaf(sh, p, a, z, width * r.uniform(0.85, 1.15), vary(r, c, 0.08), tone(r, i, len(spots), 0.68, 1.1), 0, 0.48, 1.18)
    return sh


def pine(seed):
    """Stone pine: a few brushes of long needles, each at the end of its shoot, with sky between them."""
    sh = Sheet('pine', seed)
    r = sh.r
    main = twig(r, sh.h * 0.66, 8)
    brushes = [(main[-1], 0.05, 1.12)]
    for k, t in enumerate((0.06, 0.2, 0.36, 0.52, 0.68, 0.84)):
        p, a = at_twig(main, t)
        s = 1 if k % 2 else -1
        ang = a + s * r.uniform(0.75, 1.05)
        ln = sh.w * r.uniform(0.17, 0.24)
        tip = p + np.array([math.sin(ang * 0.85), math.cos(ang * 0.85)]) * ln
        sh.line([p, tip], rgb(0x6B523A), 3.6)
        brushes.append((tip, ang * 0.75, 0.95))
    for a, b in zip(main[:-1], main[1:]):
        sh.line([a, b], rgb(0x6B523A), 5)
    order = [(b, i) for b in brushes for i in range(46)]
    r.shuffle(order)
    m = len(order)
    for i, ((p, ang, k), _) in enumerate(order):
        u = r.random()  # up the shoot
        d0 = np.array([math.sin(ang), math.cos(ang)])
        q = np.array(p) - d0 * 26 * u
        a = ang + r.choice([-1, 1]) * abs(r.normal(0, 0.62)) * (0.75 + 0.7 * u)
        z = r.uniform(72, 112) * k
        end = q + np.array([math.sin(a), math.cos(a)]) * z
        if not keep(sh, end, 9):
            z *= 0.75
            end = q + np.array([math.sin(a), math.cos(a)]) * z
            if not keep(sh, end, 7):
                continue
        # A bundle of needles, drawn as one: thinner ones would run into a grey blot a few metres off.
        c = vary(r, rgb(0x587548), 0.06) * tone(r, i, m, 0.55, 1.15)
        d = end - q
        n = np.array([-d[1], d[0]]) / np.linalg.norm(d) * r.uniform(1.9, 2.7)
        mid = q + d * 0.45 + r.normal(0, 1.5, 2)
        sh.poly([q + n * 0.6, mid + n, end, mid - n, q - n * 0.6], c)
    return sh


def cypress(seed):
    """Plumes that all reach up and end in points, one before the other: each a stem of flat ferny sprays."""
    sh = Sheet('cypress', seed)
    r = sh.r

    def spray(p, a, ln, w, depth, light):
        d = np.array([math.sin(a), math.cos(a)])
        q = np.array(p) + d * ln
        if not keep(sh, q, 7):
            return
        sh.line([p, q], vary(r, rgb(0x4A6235), 0.08) * light, w)
        if depth:
            for j in range(4):
                u = 0.2 + 0.75 * j / 4
                for s in (-1, 1):
                    spray(np.array(p) + d * ln * u, a + s * r.uniform(0.34, 0.55), ln * (0.56 - 0.3 * u) * r.uniform(0.8, 1.2), w * 0.82, depth - 1, light * r.uniform(0.92, 1.1))

    n = 9
    xs = r.permutation(n) / (n - 1) * 2 - 1
    for i, x in enumerate(xs):
        light = 0.55 + 0.6 * i / (n - 1)
        top = sh.h * (0.97 - 0.34 * abs(x) ** 1.3 - r.uniform(0, 0.2))
        foot = np.array([x * sh.w * 0.2, 6])
        lean = x * 0.24 + r.normal(0, 0.05)
        m = 15
        for j in range(m):
            t = j / (m - 1)
            p = foot + np.array([math.sin(lean) * t, math.cos(lean) * t]) * (top - 34)
            half = sh.h * 0.2 * (1 - t) ** 0.75 + 15
            for s in (-1, 1):
                spray(p, lean + s * r.uniform(0.18, 0.5) * (1 - 0.6 * t), half * r.uniform(0.75, 1.2), 3.6, 1, light * r.uniform(0.86, 1.1) * (0.8 + 0.3 * t))
    return sh


def flower(seed):
    """A truss of oleander flowers in white: the bush gives them its colour."""
    sh = Sheet('flower', seed)
    r = sh.r
    pts = [(0, 84)] + [(math.cos(a) * d, 84 + math.sin(a) * d) for a, d in [(0.3, 44), (1.4, 42), (2.5, 46), (3.6, 42), (4.6, 44), (5.6, 46), (0.9, 24), (3.0, 24)]]
    r.shuffle(pts)
    for i, p in enumerate(pts):
        z, a0 = r.uniform(24, 31), r.uniform(0, 6)
        l = 0.8 + 0.2 * i / len(pts)
        for k in range(5):
            half = blade(0.42, 0.66, 1.0) * [1, 1]
            out = np.concatenate([half, (half * [-1, 1])[::-1]])
            q = place(out, p, a0 + k * 2 * math.pi / 5, z, (r.uniform(0.8, 1), 0.3), 0.18)
            sh.shade_under(q, 0.16, (1, -2), 2)
            sh.poly(q, rgb(0xF6F0EE) * l * r.uniform(0.92, 1.0))
        c = [(p[0] + math.cos(t) * 4, p[1] + math.sin(t) * 4) for t in np.linspace(0, 6.28, 9)]
        sh.poly(c, rgb(0xE8C9A0) * l)
    return sh


def main():
    cells = {
        'plane': broad('plane', 3, rgb(0x6C8A40), 34, 86, 'plane'),
        'fig': broad('fig', 8, rgb(0x5E7B3A), 28, 106, 'fig'),
        'laurel': broad('laurel', 5, rgb(0x4C6833), 84, 72, 'laurel'),
        'olive': strips('olive', 4, rgb(0x71805A), rgb(0x9CA688), 8, 13, 74, 0.13, 0.2),
        'oleander': strips('oleander', 7, rgb(0x567239), rgb(0x7C9060), 9, 12, 96, 0.1, 0.1, True),
        'pine': pine(2),
        'ivy': ivy(6),
        'cypress': cypress(9),
        'flower': flower(1),
    }
    img = np.zeros((S, S, 4))
    for name, sh in cells.items():
        x, y, w, h = CELLS[name]
        a = np.asarray(sh.im, float)
        big = np.dstack([a[..., :3] * (a[..., 3:] / 255), a[..., 3]])
        small = big.reshape(h, SS, w, SS, 4).mean((1, 3))
        al = small[..., 3:] / 255
        col = np.where(al > 0.02, small[..., :3] / np.maximum(al, 0.02), 0)
        # A little life in the blade, so a leaf up close is not a flat patch.
        r = np.random.default_rng(len(name) * 7 + 1)
        g = nd.gaussian_filter(r.normal(0, 1, (h, w)), 1.1)
        col *= (1 + (0.02 if name == 'flower' else 0.045) * g / g.std())[..., None]
        # Under zero alpha: the nearest leaf's colour, running out into the cell's mean (what the mips average).
        near = nd.distance_transform_edt(al[..., 0] < 0.5, return_indices=True)
        mean = (col * al).sum((0, 1)) / al.sum()
        far = np.clip(near[0] / 14, 0, 1)[..., None]
        fill = col[near[1][0], near[1][1]] * (1 - far) + mean * far
        col = np.where(al > 0.5, col, fill)
        img[y:y + h, x:x + w] = np.dstack([col, al * 255])
        cov = (al > 0.5).mean()
        lin = ((mean / 255 + 0.055) / 1.055) ** 2.4
        print(f'{name}: covers {cov:.2f}, mean #{"".join(f"{int(v):02x}" for v in mean)}, linear {lin.round(3).tolist()}')
    x, y, w, h = WHITE
    img[y:y + h, x:x + w] = 255
    x, y, w, h = DARK
    img[y:y + h, x:x + w] = [52, 68, 36, 255]
    img = np.clip(img, 0, 255).round().astype(np.uint8)
    if '--preview' in sys.argv:
        a = img[..., 3:4] / 255
        Image.fromarray((img[..., :3] * a + np.array([150, 185, 215]) * (1 - a)).astype(np.uint8)).save(sys.argv[sys.argv.index('--preview') + 1])
        return
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        png = os.path.join(tmp, 'color.png')
        Image.fromarray(img).save(png)
        out = os.path.join(OUT, 'color.ktx2')
        subprocess.run([os.environ.get('BASISU', 'basisu'), '-ktx2', '-etc1s', '-effort', '4', '-mipmap', '-y_flip', '-quality', '75', png, '-output_file', out], check=True, stdout=subprocess.DEVNULL)
        print(os.path.getsize(out) // 1024, 'KB')


main()
