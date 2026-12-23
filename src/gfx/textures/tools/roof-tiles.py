#!/usr/bin/env python3
"""
Draws the roof_tile set: tegulae (flat pans) with rows of imbrices (round cover tiles) over their
joints, each tile fired its own colour, soiled in the channels, with lichen.

    python3 src/gfx/textures/tools/roof-tiles.py [--preview out.png]

Needs numpy, scipy, pillow and `basisu` (Basis Universal 2.x) on PATH or in $BASISU. Writes
public/textures/roof_tile/{color,normal,arm}.{ktx2,jpg}. Deterministic; nothing here is a photograph.

One repeat is 3.36 m: 7 tiles of 48 cm along the eave (U) and 6 courses of 56 cm up the slope (V;
the top of the image is the ridge side). The cover tiles stand at (k + 0.5) x 48 cm, where
arch/fabric/roof.ts and the temple roofs put their modelled ribs.
"""
import os
import subprocess
import sys
import tempfile

import numpy as np
from PIL import Image
from scipy import ndimage as nd

S = 1024
COLS, ROWS = 7, 6
SIZE = 3.36
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..'))
OUT = os.path.join(ROOT, 'public/textures/roof_tile')


def noise(rng, cells, octaves=4, gain=0.5, aniso=1):
    """Tiling fractal noise, 0..1; `cells` across the image (`aniso` times fewer down it)."""
    out, tot, amp = np.zeros((S, S)), 0.0, 1.0
    yy, xx = np.mgrid[0:S, 0:S] / S
    for o in range(octaves):
        cx = max(2, int(cells * 2 ** o))
        cy = max(2, int(cells * 2 ** o / aniso))
        out += amp * nd.map_coordinates(rng.random((cy, cx)), [yy * cy, xx * cx], order=3, mode='grid-wrap')
        tot += amp
        amp *= gain
    return np.clip(out / tot, 0, 1)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(h):
    return np.array([(h >> 16) & 255, (h >> 8) & 255, h & 255], float)


# Fired clay: mostly pinkish brown, some pale (more lime), some over-fired, a few new.
CLAY = [(0xA4694C, 5), (0x9A5E44, 4), (0xAE7857, 4), (0xB38666, 2), (0x8E5742, 2.4), (0x805244, 1.2), (0xAD6646, 1.4)]

STEP = 0.4  # how much of the clays' difference one tile shows against the next


def main():
    rng = np.random.default_rng(113)
    hexes = np.array([rgb(h) for h, _ in CLAY])
    w = np.array([x for _, x in CLAY])
    w = w / w.sum()
    mean = w @ hexes

    yy, xx = np.mgrid[0:S, 0:S]
    wob = (noise(rng, 24, 2) - 0.5) * 0.006
    s = (xx + 0.5) / S * SIZE + wob
    t = (1 - (yy + 0.5) / S) * SIZE + (noise(rng, 24, 2) - 0.5) * 0.01  # metres up the slope
    cw, ch = SIZE / COLS, SIZE / ROWS

    def tiles(shift):
        """Tile index and place within it for the pans (shift .5) or the covers (shift 0)."""
        a = s / cw + shift
        col = np.floor(a).astype(int) % COLS
        jit = rng.uniform(-0.014, 0.014, COLS)  # each column's courses sit a little off the next
        r = t / ch + jit[col] / ch
        row = np.floor(r).astype(int) % ROWS
        ids = row * COLS + col
        # A roof was laid from one kiln's tiles: each is a small step from the next, each course a
        # smaller one. At the clays' full difference the flat pans read as a checkerboard from afar.
        base = hexes[rng.choice(len(CLAY), COLS * ROWS, p=w)]
        base = mean + STEP * (base - mean)
        base = base * rng.uniform(0.965, 1.035, (COLS * ROWS, 1)) * np.repeat(rng.uniform(0.97, 1.03, ROWS), COLS)[:, None]
        lift = rng.uniform(0, 1, COLS * ROWS)
        slip = rng.uniform(-0.006, 0.006, COLS * ROWS)
        return (a - np.floor(a) - 0.5) * cw + slip[ids], r - np.floor(r), base[ids], lift[ids]

    # Pans: flat, the lower end riding on the course below, a flange along each side.
    px, pt, pc, pl = tiles(0.5)
    pan = 0.024 * (1 - pt) + 0.004 * pl * (1 - pt) + 0.018 * smooth(cw / 2 - 0.045, cw / 2 - 0.03, np.abs(px))
    # Covers: half round, a little wider at the lower end, which laps over the next one down.
    cx, ct, cc, cl = tiles(0.0)
    rad = 0.088 - 0.014 * ct
    inside = np.abs(cx) < rad
    cover = np.where(inside, np.sqrt(np.clip(rad ** 2 - cx ** 2, 0, None)) * 0.9 + 0.022 * (1 - ct) + 0.006, 0)
    height = np.where(inside, np.maximum(cover, pan), pan)

    col = np.where(inside[..., None], cc, pc)
    along = np.where(inside, ct, pt)
    # Clay: blotches of the firing, sand grain, the pale skin worn to the redder body at the edges.
    col = col * (0.9 + 0.2 * noise(rng, 14, 4))[..., None] * (0.95 + 0.1 * noise(rng, 180, 2))[..., None]
    # Soot and silt: in the channel beside the covers, under each lip, in long runs down the pans.
    side = smooth(rad + 0.055, rad - 0.002, np.abs(cx)) * ~inside
    lip = np.where(inside, smooth(0.80, 1.0, ct), smooth(0.86, 1.0, pt))  # just below the lip of the course above
    runs = noise(rng, 40, 3, 0.6, aniso=9)
    grime = np.clip(0.5 * side + 0.42 * lip + 0.75 * smooth(0.52, 0.8, runs) * ~inside + 0.35 * smooth(0.5, 0.85, noise(rng, 17, 3)), 0, 1)
    col = col * (1 - 0.62 * grime)[..., None] + rgb(0x3A322A) * (0.5 * grime)[..., None]
    # Lichen: pale grey-ochre rosettes, thicker toward one part of the sheet.
    patch = smooth(0.4, 0.8, noise(rng, 11, 3))
    lich = smooth(0.66, 0.74, noise(rng, 46, 3, 0.55)) * (0.25 + 0.75 * patch)
    lc = np.where((noise(rng, 7, 2) > 0.52)[..., None], rgb(0xA79C80), rgb(0xA98F55))
    col = col * (1 - 0.55 * lich)[..., None] + lc * (0.55 * lich)[..., None]
    # The bright worn arris of each lower end.
    edge = smooth(0.045, 0.0, along)
    col = col * (1 + 0.12 * edge)[..., None]

    # Nothing broader than a tile or two, or it comes back every 3.36 m down the roof.
    low = nd.gaussian_filter(col, (S / ROWS * 0.8, S / COLS * 0.8, 0), mode='wrap')
    col = col * col.reshape(-1, 3).mean(0) / low

    hs = nd.gaussian_filter(height + 0.0012 * noise(rng, 120, 3), 1.0, mode='wrap') * S / SIZE
    gx = (np.roll(hs, -1, 1) - np.roll(hs, 1, 1)) / 2
    gy = (np.roll(hs, -1, 0) - np.roll(hs, 1, 0)) / 2
    k = 0.8
    n = np.stack([-gx * k, gy * k, np.ones_like(hs)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    ao = np.clip(1 - 1.0 * side - 0.55 * lip, 0.25, 1)
    rough = np.clip(0.86 + 0.08 * grime - 0.05 * edge, 0, 1)
    img = np.clip(col, 0, 255).round().astype(np.uint8)
    nrm = ((n * 0.5 + 0.5) * 255).round().astype(np.uint8)
    arm = (np.stack([ao, rough, np.zeros_like(ao)], -1) * 255).round().astype(np.uint8)
    lin = np.where(img / 255 <= 0.04045, img / 255 / 12.92, ((img / 255 + 0.055) / 1.055) ** 2.4).reshape(-1, 3).mean(0)
    print('stats.gen.json: albedo', lin.round(4).tolist(), 'roughness', round(float(rough.mean()), 4))
    print('mean #%02x%02x%02x' % tuple(int(v) for v in img.reshape(-1, 3).mean(0)))

    if '--preview' in sys.argv:
        out = sys.argv[sys.argv.index('--preview') + 1]
        l = np.clip(n @ np.array([-0.5, 0.35, 0.79]), 0, 1)[..., None]
        lit = np.clip(img * (0.3 + 0.85 * l) * (0.6 + 0.4 * ao[..., None]), 0, 255).astype(np.uint8)
        Image.fromarray(np.tile(lit, (2, 2, 1))).resize((1400, 1400), Image.LANCZOS).save(out)
        return
    os.makedirs(OUT, exist_ok=True)
    basisu = os.environ.get('BASISU', 'basisu')
    with tempfile.TemporaryDirectory() as tmp:
        for name, data in (('color', img), ('normal', nrm), ('arm', arm)):
            png = os.path.join(tmp, f'{name}.png')
            Image.fromarray(data).save(png)
            Image.fromarray(data).resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, f'{name}.jpg'), quality=82)
            cmd = [basisu, '-ktx2', '-etc1s', '-effort', '4', '-mipmap', '-y_flip', '-quality', '80']
            cmd += [] if name == 'color' else ['-linear'] + (['-normal_map'] if name == 'normal' else [])
            subprocess.run([*cmd, png, '-output_file', os.path.join(OUT, f'{name}.ktx2')], check=True, stdout=subprocess.DEVNULL)
            print(name, os.path.getsize(os.path.join(OUT, f'{name}.ktx2')) // 1024, 'KB')


main()
