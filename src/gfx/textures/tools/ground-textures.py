#!/usr/bin/env python3
"""
The ground's texture sets: two pavings made here, and photographs prepared as they are.

  python3 src/gfx/textures/tools/ground-textures.py [set ...] [--preview DIR]

  paving_basalt       basolato: big polygonal blocks of grey lava, tightly fitted, their tops worn flat and
                      polished by wheels, earth in the joints. 5 m repeat. Stone grain: ambientCG Rock050.
  paving_travertine   the slabs of the Forum: courses of travertine, every slab cut from another place of the
                      quarry (ambientCG Travertine009 and Travertine001), close joints with grime beside them,
                      worn arrises, chipped corners, a few cracks. 7.5 m repeat.
  dirt, gravel, grass Poly Haven photographs (SETS below).

Needs numpy, scipy, pillow and `basisu` on PATH (or BASISU=/path). Sources are downloaded once into
.cache/ground-src. Writes public/textures/<set>/{color,normal,arm}.{jpg,ktx2} in the sizes of
fetch-textures.mjs and the set's row in src/gfx/textures/stats.gen.json. Seeds are fixed: the same
files come out every time. All sources are CC0 (docs/credits/classical.md).
"""
import json
import os
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[4]
SRC = ROOT / '.cache/ground-src'
OUT = ROOT / 'public/textures'
STATS = ROOT / 'src/gfx/textures/stats.gen.json'
BASISU = os.environ.get('BASISU', 'basisu')
AGENT = {'User-Agent': 'texture-fetch/1.0'}
S = 2048

SETS = {
    'paving_basalt': 'gen:basolato (acg:Rock050)',
    'paving_travertine': 'gen:slabs (acg:Travertine009, acg:Travertine001)',
    'dirt': 'ph:dry_ground_rocks',
    'gravel': 'ph:gravel_ground_01',
    'grass': 'ph:forrest_ground_01',
}


def get(url, file):
    if not file.exists():
        file.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(urllib.request.Request(url, headers=AGENT)) as r:
            file.write_bytes(r.read())
    return file


def polyhaven(asset):
    info = json.loads(get(f'https://api.polyhaven.com/files/{asset}', SRC / f'{asset}.json').read_text())
    pick = lambda key: get(info[key]['2k']['jpg']['url'], SRC / f'{asset}_{key}.jpg')
    return pick('Diffuse'), pick('nor_gl'), pick('arm')


def ambientcg(asset):
    z = get(f'https://ambientcg.com/get?file={asset}_2K-JPG.zip', SRC / f'{asset}.zip')
    out = SRC / f'{asset}_Color.jpg'
    if not out.exists():
        with zipfile.ZipFile(z) as f:
            out.write_bytes(f.read(next(n for n in f.namelist() if n.endswith('_Color.jpg'))))
    return out


def lin(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


def load(file, size=S):
    im = Image.open(file).convert('RGB')
    if im.size != (size, size):
        im = im.resize((size, size), Image.LANCZOS)
    return np.asarray(im, np.float32) / 255


def noise(seed, lo, hi, beta=1.6, stretch=1.0):
    """Periodic noise, mean 0, deviation 1: wave numbers lo..hi per repeat, power falling as k^-beta."""
    r = np.random.default_rng(seed)
    f = np.fft.rfft2(r.standard_normal((S, S)))
    ky = np.fft.fftfreq(S)[:, None] * S
    kx = np.fft.rfftfreq(S)[None, :] * S
    k = np.hypot(kx * stretch, ky)
    k[0, 0] = 1
    amp = np.where((k >= lo) & (k <= hi), k ** (-beta), 0)
    n = np.fft.irfft2(f * amp, s=(S, S))
    return ((n - n.mean()) / n.std()).astype(np.float32)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def blur(a, px):
    return ndimage.gaussian_filter(a, px, mode='wrap')


def normal_from(h, metres):
    """OpenGL normals of a height field in metres (rows run down the picture, v runs up)."""
    d = metres / S
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * d)
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * d)
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def grid(metres):
    c = (np.arange(S) + 0.5) / S * metres
    return np.meshgrid(c, c)


# ---------------------------------------------------------------- basolato

def basolato():
    M = 5.0
    rng = np.random.default_rng(113)
    # Blocks of 45 to 90 cm: scattered points, relaxed only a little so that no two are alike.
    n = 66
    p = rng.uniform(0, M, (n, 2))
    probe = rng.uniform(0, M, (60000, 2))
    for _ in range(3):
        _, own = cKDTree(p, boxsize=M).query(probe)
        for i in range(n):
            q = probe[own == i]
            if len(q):
                d = (q - p[i] + M / 2) % M - M / 2
                p[i] = (p[i] + 0.8 * d.mean(0)) % M
    x, y = grid(M)
    # The masons dressed the edges by eye: they wander a centimetre or two.
    wx = noise(1, 3, 14, 1.2) * 0.018 + noise(2, 14, 90, 1.3) * 0.004
    wy = noise(3, 3, 14, 1.2) * 0.018 + noise(4, 14, 90, 1.3) * 0.004
    q = np.stack([(x + wx) % M, (y + wy) % M], -1).reshape(-1, 2)
    K = 9
    dist, idx = cKDTree(p, boxsize=M).query(q, k=K)
    own = idx[:, 0]
    d0 = (q - p[own] + M / 2) % M - M / 2
    acc = np.zeros(len(q))
    soft = 0.006
    for k in range(1, K):
        sep = (p[idx[:, k]] - p[own] + M / 2) % M - M / 2
        L = np.linalg.norm(sep, axis=1)
        e = L / 2 - (d0 * sep).sum(1) / L
        acc += np.exp(-e / soft)
    edge = (-soft * np.log(acc)).reshape(S, S)  # metres to the block's edge, corners rounded
    own = own.reshape(S, S)
    lx, ly = d0[:, 0].reshape(S, S), d0[:, 1].reshape(S, S)
    r = lambda lo, hi: rng.uniform(lo, hi, n)[own]

    # Joints: closed in places, a finger wide in others.
    gap = 0.0012 + 0.0072 * np.clip(noise(5, 4, 26, 1.0) * 0.75 + 0.55, 0, 2.4)
    # The blocks' tops: worn flat, only the arris rounded, tilted a little.
    top = 0.011 * (1 - np.exp(-np.maximum(edge - gap, 0) / 0.008))
    top += r(-0.003, 0.003) + r(-0.009, 0.009) * lx + r(-0.009, 0.009) * ly
    rough_top = noise(6, 8, 60, 1.4)
    top += rough_top * 0.0009 * r(0.4, 1.6)
    pits = smooth(1.5, 2.6, noise(7, 60, 400, 0.6)) * smooth(0.0, 0.05, edge)
    top -= pits * 0.0008
    chip = smooth(0.6, 1.1, noise(8, 14, 70, 0.9)) * smooth(0.05, 0.012, edge)
    top -= chip * 0.006
    joint = smooth(gap + 0.006, gap - 0.001, edge)
    fill = -0.001 + noise(9, 30, 300, 0.8) * 0.0006
    h = top * (1 - joint) + fill * joint

    photo = load(ambientcg('Rock050'))
    grain = lin(photo).mean(-1)
    grain = grain / blur(grain, 40)  # its fine grain without its large blotches
    tone = r(0.78, 1.24)
    # Leucitite: grey, some blocks a shade blue, more of them a shade brown.
    cool = r(-0.55, 0.8)
    base = np.stack([0.128 - 0.006 * cool, 0.1255 + 0 * cool, 0.1185 + 0.009 * cool], -1)
    alb = base * (tone * (0.55 + 0.45 * grain))[..., None]
    # Wheels and feet polish the crowns paler; the rims stay dark with grease and dust.
    crown = smooth(0.004, 0.03, edge) * (0.45 + 0.55 * smooth(-0.9, 1.1, noise(10, 2, 14, 1.0)))
    alb *= (0.86 + 0.26 * crown)[..., None]
    alb *= (1 - 0.35 * pits)[..., None]
    alb = alb * (1 - 0.25 * chip[..., None]) + np.array([0.19, 0.185, 0.175]) * 0.25 * chip[..., None]
    dust = smooth(0.2, 1.8, noise(11, 3, 30, 1.2)) * (1 - 0.6 * crown) * 0.45
    earth = np.array([0.142, 0.118, 0.088])
    alb = alb * (1 - dust[..., None]) + earth * dust[..., None]
    grit = 0.62 + 0.16 * noise(12, 60, 700, 0.4)
    alb = alb * (1 - joint[..., None]) + (earth * 0.55) * np.clip(grit, 0.2, 1.4)[..., None] * joint[..., None]
    rough = 0.80 - 0.17 * crown + 0.1 * dust + 0.1 * pits + 0.03 * rough_top
    rough = rough * (1 - joint) + 0.96 * joint
    ao = 1 - 0.55 * joint - 0.25 * smooth(0.03, 0.0, edge - gap) * (1 - joint)
    return alb, normal_from(h, M), np.clip(rough, 0.3, 1), ao


# ---------------------------------------------------------------- slabs

def slabs():
    M = 7.5
    rng = np.random.default_rng(29)
    x, y = grid(M)
    warm = lin(load(ambientcg('Travertine009')))
    grey = lin(load(ambientcg('Travertine001')))
    rows = np.array([1.05, 1.35, 1.0, 1.45, 1.2, 1.4])
    tops = np.concatenate([[0], np.cumsum(rows / rows.sum() * M)])
    alb = np.zeros((S, S, 3))
    h = np.zeros((S, S))
    edge = np.zeros((S, S))
    gap = np.zeros((S, S))
    grime_k = np.zeros((S, S))
    polish = np.zeros((S, S))
    wander = noise(21, 6, 40, 1.2) * 0.0028 + noise(22, 60, 400, 1.0) * 0.0014
    px = S / M
    target = np.array([0.603, 0.530, 0.414])
    n1, n2, n3 = noise(23, 2, 10, 1.3), noise(24, 10, 80, 1.2), noise(25, 80, 700, 0.8)
    crack = np.zeros((S, S))
    for ri in range(len(rows)):
        y0, y1 = tops[ri], tops[ri + 1]
        k = [4, 4, 5, 3, 4, 4][ri]
        w = rng.uniform(0.7, 1.45, k)
        heads = (rng.uniform(0, M) + np.concatenate([[0], np.cumsum(w / w.sum() * M)])) % M
        for si in range(k):
            x0 = heads[si]
            width = (heads[si + 1] - x0) % M
            u = (x - x0) % M
            m = (y >= y0) & (y < y1) & (u < width)
            lu, lv = u[m], y[m] - y0
            H = y1 - y0
            # Rounded, slightly out of true: the four sides turn a little.
            t = rng.uniform(-0.004, 0.004, 4)
            sides = np.stack([lu + t[0] * (lv / H - 0.5) * 2, width - lu + t[1] * (lv / H - 0.5) * 2, lv + t[2] * (lu / width - 0.5) * 2, H - lv + t[3] * (lu / width - 0.5) * 2])
            soft = 0.009
            e = -soft * np.log(np.exp(-sides / soft).sum(0)) + wander[m]
            # A corner or two knocked off.
            for c in range(4):
                if rng.random() < 0.14:
                    cx, cy = (0 if c % 2 == 0 else width), (0 if c < 2 else H)
                    size = rng.uniform(0.03, 0.1)
                    e = np.minimum(e, (np.abs(lu - cx) + np.abs(lv - cy) * rng.uniform(0.7, 1.4) - size) * 0.7 + wander[m] * 3)
            edge[m] = e
            gap[m] = rng.uniform(0.0015, 0.004)
            # Its own piece of the quarry: another place, sometimes turned, now and then a greyer bed.
            src = grey if rng.random() < 0.22 else warm
            ox, oy = rng.integers(0, S, 2)
            sc = rng.uniform(0.62, 0.95)  # 2048 px of photograph over 2.2 to 3.3 m
            a, b = (lu, lv) if rng.random() < 0.8 else (lv, lu)
            if rng.random() < 0.5:
                b = -b
            iu = (ox + a * S / 3.0 * sc).astype(int) % S
            iv = (oy + b * S / 3.0 * sc).astype(int) % S
            c = src[iv, iu]
            c = c / c.mean(0)
            c = 0.3 * c + 0.7 * c.mean(-1, keepdims=True)  # the beds differ in tone, hardly in hue
            # The scans are polished panels; a floor of the open air shows its beds only faintly.
            c = 1 + (c - 1) * (rng.uniform(0.22, 0.48) if src is warm else rng.uniform(0.14, 0.26))
            c = c * target * (1 if src is warm else np.array([0.925, 0.925, 0.925]))
            tone = np.clip(rng.normal(1.0, 0.065), 0.88, 1.12)
            tint = 1 + rng.normal(0, 0.006) * np.array([1.0, 0.25, -1.2])
            alb[m] = c * tone * tint
            h[m] = rng.uniform(-0.003, 0.002) + rng.normal(0, 0.0035) * (lu / width - 0.5) * width + rng.normal(0, 0.0035) * (lv / H - 0.5) * H
            # Feet dish the middle of a slab.
            h[m] -= 0.0022 * np.exp(-(((lu / width - rng.uniform(0.35, 0.65)) / 0.35) ** 2 + ((lv / H - rng.uniform(0.35, 0.65)) / 0.35) ** 2))
            # A few have cracked through under a load: a line that wanders from one side to the other.
            if rng.random() < 0.2:
                kt = np.linspace(0, 1, 9)
                kv = np.cumsum(rng.normal(0, 0.055, 9)) + rng.uniform(0.3, 0.7)
                t2 = lv / H
                f2 = np.interp(t2, kt, kv) * width + wander[m] * 6
                crack[m] = smooth(0.0045, 0.001, np.abs(lu - f2)) * smooth(-0.2, 0.5, n2[m] + 0.9)
            grime_k[m] = rng.uniform(0.35, 1.0)
            polish[m] = rng.uniform(0.2, 1.0)
    lum = alb.mean(-1)
    bed = lum / blur(lum, 25) - 1
    # Pores of the stone, open where the bedding is dark.
    pore = smooth(1.55, 2.3, noise(26, 90, 520, 0.35, stretch=0.45) - 4 * bed) * smooth(0, 0.02, edge)
    joint = smooth(gap + 0.0045, gap, edge)
    arris = 0.004 * np.exp(-np.maximum(edge - gap, 0) / 0.009) * (1 + 0.8 * np.clip(n2, 0, 2))
    h = h - arris - joint * 0.009 - crack * 0.004 - pore * 0.0011 + n3 * 0.00012 + n2 * 0.00025
    # Grime: beside the joints, in the pores, and a grey film in the places nobody walks.
    side = np.exp(-np.maximum(edge, 0) / (0.022 + 0.018 * np.clip(n1, -0.8, 2))) * grime_k * np.clip(0.75 + 0.4 * n2, 0.1, 1.5)
    film = smooth(0.1, 1.9, n1 + 0.35 * n2) * (1 - 0.6 * polish)
    soil = np.array([0.215, 0.178, 0.128])
    mix = lambda a, col, k: a * (1 - k[..., None]) + col * k[..., None]
    alb = mix(alb, alb * np.array([0.69, 0.68, 0.665]), np.clip(film, 0, 1) * 0.85)
    alb = mix(alb, soil, np.clip(side * 0.55, 0, 0.7))
    alb = mix(alb, soil * 0.75, pore * 0.55)
    alb = mix(alb, soil * 0.6, np.clip(crack * 0.8, 0, 1))
    # The joint itself: earth, dark where it is open, nearly the stone's colour where it is packed.
    packed = smooth(-0.3, 1.0, noise(29, 3, 24, 1.0))[..., None]
    alb = alb * (1 - joint[..., None]) + (soil * (0.5 + 0.7 * packed)) * joint[..., None]
    alb *= (1 + 0.035 * n3 + 0.02 * n2)[..., None]
    worn = polish * smooth(0.0, 0.25, edge) * smooth(-1.2, 0.8, -n1)
    rough = 0.80 - 0.26 * worn + 0.10 * np.clip(film, 0, 1) + 0.1 * pore
    rough = np.clip(rough * (1 - joint) + 0.95 * joint, 0.35, 1)
    ao = 1 - 0.45 * joint - 0.2 * pore - 0.3 * crack - 0.12 * np.clip(side, 0, 1)
    return alb, normal_from(h, M), rough, ao


# ---------------------------------------------------------------- photographs

def level(c, px):
    """Takes the photograph's large light and dark areas out: they show up as a grid when it repeats."""
    lum = c.mean(-1)
    low = blur(lum, px)
    return c * (0.35 + 0.65 * lum.mean() / low)[..., None]


def calm(c, k, px=3):
    """Pale stones pulled towards the ground they lie on: a street is swept and trodden, a quarry floor is not."""
    lum = blur(c.mean(-1), px)
    mid = np.median(lum)
    over = np.maximum(lum / mid - 1.12, 0)
    f = (1.12 + over * (1 - k)) / (1.12 + over)
    grey = c.mean((0, 1)) / c.mean() * c.mean(-1, keepdims=True)
    t = np.clip(over * 2, 0, 1)[..., None] * k
    return (c * (1 - t) + grey * t) * f[..., None]


def photograph(asset):
    color, normal, arm = polyhaven(asset)
    a = load(arm)
    c = level(lin(load(color)), 150)
    if asset == 'dry_ground_rocks':
        c = calm(c, 0.72)
    if asset == 'gravel_ground_01':
        # Ochre patches and grey stone at once: half way to its own mean hue.
        c = 0.55 * c + 0.45 * c.mean((0, 1)) / c.mean() * c.mean(-1, keepdims=True)
    return c, load(normal), a[..., 1], a[..., 0]


# ---------------------------------------------------------------- output

def write(name, alb, nrm, rough, ao, preview=None):
    d = OUT / name
    d.mkdir(parents=True, exist_ok=True)
    img = lambda a, size=S: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    color = img(srgb(alb))
    arm = np.stack([ao, rough, np.zeros_like(rough)], -1)
    if preview:
        color.save(Path(preview) / f'{name}-color.png')
        img(nrm).save(Path(preview) / f'{name}-normal.png')
        return
    tmp = SRC / name
    tmp.mkdir(parents=True, exist_ok=True)
    color.save(tmp / 'color.png')
    img(nrm, 1024).save(tmp / 'normal.png')
    img(arm, 512).save(tmp / 'arm.png')
    color.resize((1024, 1024), Image.LANCZOS).save(d / 'color.jpg', quality=80, subsampling=2)
    img(nrm, 512).save(d / 'normal.jpg', quality=80, subsampling=2)
    img(arm, 512).save(d / 'arm.jpg', quality=85, subsampling=0)
    common = ['-ktx2', '-etc1s', '-effort', '4', '-mipmap', '-y_flip']
    run = lambda *a: subprocess.run([BASISU, *common, *a], check=True, stdout=subprocess.DEVNULL)
    run('-quality', '65', str(tmp / 'color.png'), '-output_file', str(d / 'color.ktx2'))
    run('-quality', '90', '-linear', '-normal_map', str(tmp / 'normal.png'), '-output_file', str(d / 'normal.ktx2'))
    run('-quality', '90', '-linear', str(tmp / 'arm.png'), '-output_file', str(d / 'arm.ktx2'))
    back = lin(np.asarray(Image.open(d / 'color.jpg'), np.float32) / 255)
    stats = json.loads(STATS.read_text())
    stats[name] = {'source': SETS[name], 'albedo': [round(float(v), 4) for v in back.mean((0, 1))], 'roughness': round(float(rough.mean()), 4), 'ktx2': True}
    STATS.write_text(json.dumps(dict(sorted(stats.items())), indent=2) + '\n')
    print(name.ljust(18), stats[name]['albedo'], stats[name]['roughness'], ' '.join(f'{f.name} {f.stat().st_size // 1024} KB' for f in sorted(d.iterdir())))


def main():
    args = sys.argv[1:]
    preview = None
    if '--preview' in args:
        i = args.index('--preview')
        preview = args[i + 1]
        del args[i:i + 2]
    for name in args or SETS:
        made = basolato() if name == 'paving_basalt' else slabs() if name == 'paving_travertine' else photograph(SETS[name].split(':')[1])
        write(name, *made, preview)


main()
