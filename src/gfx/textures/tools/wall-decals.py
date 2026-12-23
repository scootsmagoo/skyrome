#!/usr/bin/env python3
"""
Draws the wall decal atlas: plaster lost to damp and knocks (with the brick or tufa behind it and the
broken edge of the coat) and the runs of dirt under sills and cornices. Placed by
src/arch/fabric/stains.ts, whose CELLS are the rectangles below.

    python3 src/gfx/textures/tools/wall-decals.py [--preview out.png]

Needs numpy, scipy, pillow and `basisu` (Basis Universal 2.x) on PATH or in $BASISU. Writes
public/textures/wall_decal/{color,normal,arm}.ktx2. Deterministic; nothing here is a photograph.
One pixel is 3.75 mm (a 6 cm brick course is 16 px).
"""
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image
from scipy import ndimage as nd

S = 1024
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
OUT = os.path.join(ROOT, 'public/textures/wall_decal')

# name: x, y (from the top), w, h in pixels. Keep in step with stains.ts CELLS.
CELLS = {
    'footA': (0, 0, 640, 288),
    'footB': (640, 0, 384, 288),
    'corner': (0, 288, 256, 448),
    'sillA': (256, 288, 256, 448),
    'sillB': (512, 288, 192, 448),
    'patch': (704, 288, 320, 224),
    'top': (704, 512, 320, 224),
    'course': (0, 736, 1024, 288),
}


def noise(rng, h, w, cell, octaves=4, gain=0.5, wrap=False):
    """Smooth fractal noise, 0..1, `cell` pixels to the first octave's cell."""
    out = np.zeros((h, w))
    amp = tot = 0
    amp = 1.0
    for o in range(octaves):
        c = max(1.0, cell / 2 ** o)
        gh, gw = int(np.ceil(h / c)) + 3, int(np.ceil(w / c)) + 3
        g = rng.random((gh, gw))
        if wrap:
            gw = max(1, int(round(w / c)))
            g = rng.random((gh, gw))
            c2 = w / gw
        else:
            c2 = c
        yy, xx = np.mgrid[0:h, 0:w]
        out += amp * nd.map_coordinates(g, [yy / c, xx / c2], order=3, mode='grid-wrap' if wrap else 'nearest')
        tot += amp
        amp *= gain
    return np.clip(out / tot, 0, 1)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def bricks(rng, h, w):
    """Opus testaceum as procedural.ts draws it: colour, height (0..1)."""
    C = 16
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    yy += (noise(rng, h, w, 90, 2) - 0.5) * 5
    row = np.floor(yy / C).astype(int)
    fy = yy - row * C
    chip = noise(rng, h, w, 14, 3)
    face = noise(rng, h, w, 30, 4)
    grit = rng.random((h, w))
    grit = nd.gaussian_filter(grit, 0.7)
    grit = (grit - grit.mean()) / grit.std() * 0.16 + 0.5
    col = np.zeros((h, w, 3))
    dist = np.zeros((h, w))
    pal = [rgb(0xA3634B), rgb(0xB07656), rgb(0xB48E6C), rgb(0xA86B50), rgb(0x8E5A48)]
    for r in range(row.min(), row.max() + 1):
        x = -rng.random() * 90
        sel = row == r
        while x < w:
            l = rng.uniform(54, 112)
            s = sel & (xx >= x) & (xx < x + l)
            c = pal[rng.integers(len(pal))] * rng.uniform(0.9, 1.06)
            col[s] = c
            dist[s] = np.minimum(np.minimum(fy[s] - 2.6, C - 2.6 - fy[s]), np.minimum(xx[s] - x, x + l - xx[s]) - 1.4)
            x += l
    e = dist - (chip - 0.5) * 4
    b = smooth(-0.6, 1.4, e)
    col = col * (0.86 + 0.26 * face + 0.14 * (grit - 0.5))[..., None]
    m = mix(np.broadcast_to(rgb(0xB0A08A), col.shape), rgb(0x857463), noise(rng, h, w, 40, 3)) * (0.9 + 0.2 * grit)[..., None]
    return mix(m, col, b), 0.5 * (1 - b) * 0.4 + b * (0.8 + 0.2 * face)


def rubble(rng, h, w):
    """Opus incertum: fist-sized lumps of brown tufa in mortar."""
    n = int(h * w / 34 ** 2)
    pts = np.stack([rng.uniform(-20, h + 20, n), rng.uniform(-20, w + 20, n)], 1)
    from scipy.spatial import cKDTree
    yy, xx = np.mgrid[0:h, 0:w]
    wob = (noise(rng, h, w, 18, 3) - 0.5) * 9
    d, i = cKDTree(pts).query(np.stack([yy + wob, xx - wob], -1).reshape(-1, 2), k=2)
    d, i = d.reshape(h, w, 2), i.reshape(h, w, 2)
    b = smooth(3.0, 6.5, d[..., 1] - d[..., 0])
    pal = np.array([rgb(0x9C8462), rgb(0x8B7558), rgb(0xA58E6A), rgb(0x7F6D59)])
    face = noise(rng, h, w, 16, 4)
    col = pal[rng.integers(len(pal), size=n)][i[..., 0]] * (0.8 + 0.4 * face)[..., None]
    m = rgb(0xB0A08A) * (0.8 + 0.3 * noise(rng, h, w, 8, 2))[..., None]
    return mix(m, col, b), b * (0.7 + 0.3 * face)


def damage(rng, h, w, shape, core):
    """
    A place where the coat has come off. `shape` (0..1 field, high = lost) is broken up by noise and cut;
    then the layers follow from the distance to the edge: the coat's own thickness, the grey undercoat
    still sticking to the wall, the wall. Returns colour, height, alpha.
    """
    f = shape + (noise(rng, h, w, 80, 5, 0.58) - 0.5) * 1.05 + (noise(rng, h, w, 9, 2) - 0.5) * 0.07
    lost = f > 0.5
    # No confetti: only the pieces that belong to a patch of some size, and no pinholes.
    lab, n = nd.label(lost)
    if n:
        size = nd.sum(lost, lab, np.arange(1, n + 1))
        lost = np.isin(lab, np.nonzero(size > 260)[0] + 1)
    lab, n = nd.label(~lost)
    size = nd.sum(~lost, lab, np.arange(1, n + 1))
    lost |= np.isin(lab, np.nonzero(size < 240)[0] + 1)
    inside = nd.distance_transform_edt(np.pad(lost, 40, mode='edge'))[40:-40, 40:-40]
    outside = nd.distance_transform_edt(~lost)
    base, bh = core(rng, h, w)
    # The undercoat holds on along the edge, in a band that is a finger wide here and a hand there.
    band = 3 + 34 * smooth(0.42, 0.8, noise(rng, h, w, 60, 4, 0.55))
    under = 1 - smooth(-1.0, 1.0, inside - band - (noise(rng, h, w, 7, 2) - 0.5) * 5)
    ucol = mix(np.broadcast_to(rgb(0xB5A48C), base.shape), rgb(0x94836E), noise(rng, h, w, 22, 4)) * (0.88 + 0.24 * noise(rng, h, w, 3.2, 2))[..., None]
    # Lime dust and scabs of undercoat left on the bricks.
    scab = smooth(0.6, 0.72, noise(rng, h, w, 26, 4, 0.6)) * 0.75
    col = mix(base, rgb(0xB9AA94) * np.ones_like(base), scab * 0.6 + 0.08)
    height = bh * 0.3 * (1 - 0.6 * scab)
    col = mix(col, ucol, under)
    height = height * (1 - under) + under * (0.62 + 0.06 * noise(rng, h, w, 5, 2))
    # Dirt settles against the broken edges; the coat above throws a line of shade.
    up = nd.shift(outside, (5, 0), order=0, mode='nearest') < 0.5
    edge = 1 - smooth(0, 7, inside)
    shade = 1 - 0.34 * edge
    lit = nd.gaussian_filter((~nd.shift(lost, (6, 0), order=0, mode='nearest') & lost).astype(float), 1.0)
    shade *= 1 - 0.38 * lit
    step = nd.gaussian_filter((nd.shift(under, (4, 0), order=0, mode='nearest') * (1 - under)), 1.0)
    shade *= 1 - 0.25 * step
    col = col * shade[..., None]
    # The coat's own broken section: a thin pale lip.
    lip = (1 - smooth(1.2, 2.8, inside + (noise(rng, h, w, 12, 2) - 0.5) * 2.5)) * lost
    col = mix(col, rgb(0xCFC4B0) * np.ones_like(col), lip * 0.8)
    height = height * (1 - lip) + lip * 1.0
    height = np.where(lost, height, 1.25)
    a = lost.astype(float)
    # Hairline cracks run on from the edge into the sound coat.
    crack = np.zeros((h, w))
    ey, ex = np.nonzero((inside > 0) & (inside < 1.5))
    for _ in range(max(3, len(ey) // 260)):
        k = rng.integers(len(ey))
        y, x = float(ey[k]), float(ex[k])
        gy, gx = np.gradient(outside)
        iy, ix = int(min(h - 1, max(0, y))), int(min(w - 1, max(0, x)))
        ang = np.arctan2(gy[iy, ix], gx[iy, ix]) + rng.uniform(-0.7, 0.7)
        n = rng.integers(25, 95)
        for t in range(n * 2):
            y += np.sin(ang) * 0.5
            x += np.cos(ang) * 0.5
            ang += rng.normal(0, 0.09)
            if rng.random() < 0.02:
                ang += rng.choice([-1, 1]) * rng.uniform(0.4, 0.9)
            iy, ix = int(round(y)), int(round(x))
            if not (3 <= iy < h - 3 and 3 <= ix < w - 3):
                break
            crack[iy, ix] = max(crack[iy, ix], 0.62 * (1 - t / (n * 2)) + 0.12)
    crack = nd.gaussian_filter(crack, 0.45) * 1.35 * (~lost)
    col = np.where((a < 0.5)[..., None], rgb(0x3D342B), col)
    # The coat next to the hole is grimy and lifting.
    halo = 0.2 * (1 - smooth(0, 13, outside)) * noise(rng, h, w, 14, 2) * (~lost)
    soft = nd.gaussian_filter(a, 0.6)
    col_out = np.where((soft > 0.35)[..., None] & (a < 0.5)[..., None], rgb(0x8E8372), col)
    return col_out, height, np.clip(np.maximum(np.maximum(soft, crack), halo), 0, 1)


def fade(h, w, edges, d=26):
    """1 inside the cell, 0 at the named edges ('l', 'r', 't', 'b'): the shapes stay clear of them."""
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    m = np.ones((h, w))
    for e, dist in (('l', xx), ('r', w - 1 - xx), ('t', yy), ('b', h - 1 - yy)):
        if e in edges:
            m = np.minimum(m, smooth(6, d, dist))
    return m


def runs(rng, h, w, items, wrap=False):
    """Dirty water that ran down from the top edge: items = (x, width, length, strength)."""
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    a = np.zeros((h, w))
    for x, wd, ln, st in items:
        drift = np.cumsum(rng.normal(0, 0.10, h)) * 0.35
        drift = nd.gaussian_filter1d(drift, 9)
        dx = xx - (x + drift[:, None])
        if wrap:
            dx = (dx + w / 2) % w - w / 2
        t = yy / ln
        prof = np.exp(-0.5 * (dx / (wd * (0.75 + 0.55 * np.clip(t, 0, 1)))) ** 2)
        # Strong where the water leaves the stone, thinning; some runs swell again where they dry.
        a += st * prof * np.clip(1 - t, 0, 1) ** 0.9 * (0.85 + 0.35 * np.exp(-0.5 * ((t - 0.75) / 0.12) ** 2))
    fibre = noise(rng, 6, w, 7, 3, 0.7, wrap)[2]
    fib2 = noise(rng, h, w, 16, 3, 0.6, wrap)
    a = 1 - np.exp(-a)
    return a * (0.55 + 0.75 * fibre[None, :]) * (0.7 + 0.5 * fib2)


def main():
    rng = np.random.default_rng(113)
    color = np.zeros((S, S, 3))
    color[:] = rgb(0x3D342B)
    alpha = np.zeros((S, S))
    height = np.full((S, S), 1.25)

    def put(name, c, hgt, a):
        x, y, w, h = CELLS[name]
        color[y:y + h, x:x + w] = c
        if hgt is not None:
            height[y:y + h, x:x + w] = hgt
        alpha[y:y + h, x:x + w] = a

    def cell(name):
        _, _, w, h = CELLS[name]
        yy, xx = np.mgrid[0:h, 0:w].astype(float)
        return h, w, yy / h, xx / w

    # Lost at the foot: damp eats the coat from the ground up, in humps.
    for name, core, humps in (('footA', bricks, [(0.2, 0.07, 0.62), (0.34, 0.1, 0.3), (0.58, 0.11, 0.88), (0.76, 0.09, 0.4), (0.5, 0.26, 0.22)]), ('footB', rubble, [(0.38, 0.13, 0.8), (0.64, 0.11, 0.42), (0.5, 0.2, 0.18)])):
        h, w, v, u = cell(name)
        top = sum(hh * np.exp(-0.5 * ((u - c) / s) ** 2) for c, s, hh in humps)
        f = 0.5 + (np.minimum(top, 0.88) - 0.05 - (1 - v) * 1.1) * 1.15
        put(name, *damage(rng, h, w, np.clip(f, -0.5, 1.5) * fade(h, w, 'lrt') - 0.6 * (1 - fade(h, w, 'lrt')), core))
    # At a corner, from the left edge: knocked by carts, highest at the foot.
    h, w, v, u = cell('corner')
    reach = 0.42 + 0.3 * smooth(0.35, 1, v) - 0.75 * smooth(0.3, 0.0, v)
    put('corner', *damage(rng, h, w, np.clip(0.5 + (reach - u) * 1.7, -0.5, 1.5) * fade(h, w, 'rt') - 0.6 * (1 - fade(h, w, 'rt')), bricks))
    # A patch in the open wall, and one hanging from a sill or a string course.
    h, w, v, u = cell('patch')
    r = np.hypot((u - 0.5) * 1.15, (v - 0.5) * 1.1)
    put('patch', *damage(rng, h, w, (1.12 - r * 1.75) * fade(h, w, 'lrtb') - 0.5 * (1 - fade(h, w, 'lrtb')), bricks))
    h, w, v, u = cell('top')
    r = np.hypot((u - 0.48) * 1.25, v * 0.72)
    put('top', *damage(rng, h, w, (1.2 - r * 1.7) * fade(h, w, 'lrb') - 0.5 * (1 - fade(h, w, 'lrb')), bricks))

    # Runs under a sill: the water leaves it at both ends, and here and there between.
    for name, mid in (('sillA', 6), ('sillB', 3)):
        h, w, v, u = cell(name)
        items = [(w * 0.12, 5.5, h * rng.uniform(0.8, 0.95), 1.0), (w * 0.88, 5, h * rng.uniform(0.6, 0.95), 0.85), (w * 0.15, 13, h * 0.5, 0.4), (w * 0.85, 12, h * 0.45, 0.36)]
        for _ in range(mid):
            items.append((w * rng.uniform(0.2, 0.8), rng.uniform(2, 7), h * rng.uniform(0.2, 0.7), rng.uniform(0.2, 0.55)))
        a = runs(rng, h, w, items) + 0.32 * np.exp(-v * h / 14) * smooth(0.04, 0.16, u) * smooth(0.96, 0.84, u)
        a *= fade(h, w, 'lrb', 16)
        put(name, rgb(0x342D26) * np.ones((h, w, 3)), None, np.clip(a * 0.72, 0, 1))
    # Under a string course or a cornice: a soiled line with runs of every length (repeats along u).
    h, w, v, u = cell('course')
    items = [(rng.uniform(0, w), rng.uniform(2, 9), h * min(0.95, rng.exponential(0.28) + 0.1), rng.uniform(0.12, 0.6)) for _ in range(46)]
    items += [(rng.uniform(0, w), rng.uniform(18, 46), h * rng.uniform(0.3, 0.8), rng.uniform(0.1, 0.28)) for _ in range(12)]
    a = runs(rng, h, w, items, True) + 0.3 * np.exp(-v * h / 12) * (0.4 + noise(rng, h, w, 60, 3, wrap=True))
    a *= fade(h, w, 'b', 60)
    put('course', rgb(0x342D26) * np.ones((h, w, 3)), None, np.clip(a * 0.62, 0, 1))

    # Normals (OpenGL, +Y up; image rows run down). Flat where nothing is lost.
    hs = nd.gaussian_filter(height, 0.5) * 2.6
    gy, gx = np.gradient(hs)
    n = np.stack([-gx, gy, np.ones_like(hs)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    # Colour under zero alpha never shows, but the mips average it: spread the shown colours outward.
    img = np.dstack([np.clip(color, 0, 255), np.clip(alpha, 0, 1) * 255]).round().astype(np.uint8)
    nrm = ((n * 0.5 + 0.5) * 255).round().astype(np.uint8)
    arm = np.zeros((16, 16, 3), np.uint8)
    arm[:] = (255, 242, 0)

    if '--preview' in sys.argv:
        out = sys.argv[sys.argv.index('--preview') + 1]
        wall = np.ones((S, S, 3)) * rgb(0xD9C9A6)
        al = img[..., 3:4] / 255
        l = np.clip(n @ np.array([-0.45, 0.6, 0.66]), 0, 1)[..., None] / 0.66
        base = np.where(alpha[..., None] > 0.5, img[..., :3] * l, img[..., :3])
        Image.fromarray(np.clip(wall * (1 - al) + base * al, 0, 255).astype(np.uint8)).save(out)
        return
    os.makedirs(OUT, exist_ok=True)
    basisu = os.environ.get('BASISU', 'basisu')
    with tempfile.TemporaryDirectory() as tmp:
        for name, data in (('color', img), ('normal', nrm), ('arm', arm)):
            png = os.path.join(tmp, f'{name}.png')
            Image.fromarray(data).save(png)
            cmd = [basisu, '-ktx2', '-etc1s', '-effort', '4', '-mipmap', '-y_flip', '-quality', '80']
            cmd += [] if name == 'color' else ['-linear'] + (['-normal_map'] if name == 'normal' else [])
            subprocess.run([*cmd, png, '-output_file', os.path.join(OUT, f'{name}.ktx2')], check=True, stdout=subprocess.DEVNULL)
            print(name, os.path.getsize(os.path.join(OUT, f'{name}.ktx2')) // 1024, 'KB')


main()
