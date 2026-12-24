"""Reference renderer for the wax seal (spec 22, design.md "The wax seal").

The TypeScript renderer is a port of this file. `params` must match exactly
(see params.json); the shading must match by eye (see gallery.png).

    pip install numpy pillow
    python3 reference.py <out-dir>
"""
import hashlib, json, math, sys
import numpy as np
from PIL import Image, ImageDraw

N = 1024                      # working size; every length below is in these units
C = N / 2
yy, xx = np.mgrid[0:N, 0:N].astype(float)
R = np.hypot(xx - C, yy - C)
A = np.arctan2(yy - C, xx - C)

WAX = {'red': '#a3202c', 'blue': '#3f5a9c', 'green': '#3c7d62',
       'ochre': '#bd872e', 'grey': '#7b8089', 'bone': '#cdc4b3'}
MOTIFS = ['petal', 'rosette', 'rings', 'wheel', 'wave', 'swirl']


def params(hash_hex):
    """64 lowercase hex characters -> the shape of the seal. Integers only."""
    b = bytes.fromhex(hash_hex)
    motif = MOTIFS[b[0] % 6]
    # Counts stay clear of shapes that read as symbols (neutrality.md): no 8-spoke
    # wheel, no swirl or petal with fewer than 5 arms, no straight-line star.
    count = {'petal': 5 + b[1] % 6, 'rosette': 5 + b[1] % 4, 'rings': 3 + b[1] % 3,
             'wheel': 9 + b[1] % 9, 'wave': 4 + b[1] % 4, 'swirl': 7 + b[1] % 9}[motif]
    return {
        'motif': motif,
        'count': count,
        'turn': b[2],                       # rotation, turn / 256 of a full circle
        'spread': b[3] % 8,                 # petal width, wave height, swirl bend
        'mirror': b[4] % 2,
        'centre': b[5] % 3,                 # 0 none, 1 dot, 2 small ring
        'beads': [(b[6 + i // 8] >> (i % 8)) & 1 for i in range(32)],
        'outline': [[k, b[10 + 2 * i], b[11 + 2 * i]] for i, k in enumerate(range(2, 8))],
        'grain': int.from_bytes(b[22:26], 'big'),
    }


# --- drawing helpers -------------------------------------------------------
_fx = np.fft.fftfreq(N)[:, None]
_fy = np.fft.rfftfreq(N)[None, :]


def blur(a, s):
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (math.pi * s) ** 2 * (_fx ** 2 + _fy ** 2)), s=(N, N))


def strokes(paths, w):
    im = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(im)
    for p in paths:
        d.line(p, fill=255, width=w, joint='curve')
        for x, y in (p[0], p[-1]):
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=255)
    return np.asarray(im) / 255.0


def ring(r, w):
    return np.clip(w / 2 - abs(R - r) + .5, 0, 1)


def polar(fn, n, turn):
    return [[(C + r * math.cos(t + turn + 2 * math.pi * i / n), C + r * math.sin(t + turn + 2 * math.pi * i / n))
             for t, r in fn] for i in range(n)]


def motif(p):
    n, s = p['count'], p['spread']
    turn = 2 * math.pi * p['turn'] / 256
    sign = -1 if p['mirror'] else 1
    T = np.linspace(0, 1, 60)
    m = p['motif']
    if m == 'petal':
        half = (.62 + .045 * s) * math.pi / n
        fn = [(k * half * math.sin(math.pi * u), 44 + 178 * u) for k in (1, -1) for u in (T if k == 1 else T[::-1])]
        g = strokes(polar(fn, n, turn), 15)
    elif m == 'rosette':
        rad = 92 + 3 * s
        g = strokes([[(C + rad * math.cos(a) + (220 - rad) * math.cos(t), C + rad * math.sin(a) + (220 - rad) * math.sin(t))
                      for t in np.linspace(0, 2 * math.pi, 90)]
                     for a in turn + np.arange(n) * 2 * math.pi / n], 14)
    elif m == 'rings':
        step = 172 / (n - 1)
        g = sum(ring(48 + step * i, 13 + s) for i in range(n))
        # one gap in every ring but the innermost, so rings also turn
        for i in range(1, n):
            a = (turn + sign * i * (.5 + .1 * s))
            d = np.abs((A - a + math.pi) % (2 * math.pi) - math.pi)
            g = np.where((abs(R - (48 + step * i)) < 14) & (d * R < 26), 0, g)
    elif m == 'wheel':
        g = strokes(polar([(0, 66), (0, 222)], n, turn), 15)
    elif m == 'wave':
        c, k = math.cos(turn), math.sin(turn)
        u, v = (xx - C) * c + (yy - C) * k, -(xx - C) * k + (yy - C) * c
        gap = 400 / (n + 1)
        off = [gap * (i - (n - 1) / 2) for i in range(n)]
        g = sum(np.clip(8.5 - abs(v - o - (12 + 2 * s) * np.sin(sign * u / 36)), 0, 1) for o in off) * (R < 222)
    else:
        g = strokes(polar([(sign * (.6 + .12 * s) * u, 52 + 170 * u) for u in T], n, turn), 14)
    if m not in ('rings', 'wave'):
        g = np.maximum(g, [0 * R, np.clip(18 - R, 0, 1), ring(22, 13)][p['centre']])
    return np.clip(g, 0, 1)


def beads(p):
    im = Image.new('L', (N, N), 0)
    d = ImageDraw.Draw(im)
    for i, on in enumerate(p['beads']):
        a = 2 * math.pi * i / 32 - math.pi / 2
        r = 9 if on else 3.5
        x, y = C + 260 * math.cos(a), C + 260 * math.sin(a)
        d.ellipse([x - r, y - r, x + r, y + r], fill=255)
    return np.asarray(im) / 255.0


def render(hash_hex, wax, stage='sealed', size=560):
    """stage: 'blank' (before the press), 'pressed' (a plain recess), 'sealed'."""
    p = params(hash_hex)
    edge = 432.0
    for k, amp, phase in p['outline']:
        edge = edge + 26 * (.4 + .6 * amp / 255) / k ** 1.1 * np.sin(k * A + 2 * math.pi * phase / 256)
    mask = np.clip(edge - R + .5, 0, 1)
    h = 46 * (1 - np.exp(-np.clip(edge - R, 0, None) / 26))          # rounded puddle edge
    if stage == 'blank':
        h = h + 9 * np.exp(-(R / 250) ** 2)
    else:
        flat = 1 / (1 + np.exp((R - 306) / 7))
        h = h - 30 * flat + 16 * np.exp(-((R - 330) / 20) ** 2)      # recess and squeezed lip
        if stage == 'sealed':
            h = h + (15 * blur(motif(p), 5) + 13 * blur(beads(p), 3.5)) * flat
    rng = np.random.default_rng(p['grain'])
    for s, amp in ((34, 2.2), (9, .25)):
        n = blur(rng.standard_normal((N, N)), s)
        h = h + amp * n / n.std()
    h = blur(h, 2.5)
    gy, gx = np.gradient(h)
    nz = 1 / np.sqrt(1 + (1.5 * gx) ** 2 + (1.5 * gy) ** 2)
    nx, ny = -1.5 * gx * nz, -1.5 * gy * nz
    L = np.array([-.5, -.62, .6]); L /= np.linalg.norm(L)
    H = L + [0, 0, 1]; H /= np.linalg.norm(H)
    diff = np.clip(nx * L[0] + ny * L[1] + nz * L[2], 0, 1)
    spec = np.clip(nx * H[0] + ny * H[1] + nz * H[2], 0, 1)
    ao = np.clip(1 + (h - blur(h, 22)) / 46, .55, 1.12)
    col = np.array([int(WAX[wax][i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
    rgb = col * ((.2 + 1.25 * diff) * ao)[..., None] \
        + (.16 * spec ** 38 + .08 * spec ** 9)[..., None] * np.array([1, .96, .92])
    rgb = np.clip(rgb, 0, 1) ** (1 / 2.2)
    im = Image.fromarray((np.dstack([rgb, mask]) * 255).astype('uint8'), 'RGBA')
    return im.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    out = sys.argv[1]
    colours = list(WAX)
    vec, sheet = {}, Image.new('RGB', (6 * 300, 4 * 300), (23, 24, 26))
    seen, i = [], 0
    while len(seen) < 24:                    # four of each motif, from plain test hashes
        hx = hashlib.sha256(f'efterhand-seal-{i}'.encode()).hexdigest(); i += 1
        p = params(hx)
        if sum(q == p['motif'] for q in seen) >= 4:
            continue
        seen.append(p['motif'])
        k = len(seen) - 1
        vec[hx] = p
        im = render(hx, colours[(k + k // 6) % 6], size=290)
        sheet.paste(im, (k % 6 * 300, k // 6 * 300), im)
    sheet.save(f'{out}/gallery.png')
    json.dump(vec, open(f'{out}/params.json', 'w'), separators=(',', ':'))
    hx = next(iter(vec))
    st = Image.new('RGB', (900, 300), (23, 24, 26))
    for j, s in enumerate(('blank', 'pressed', 'sealed')):
        im = render(hx, 'red', s, 290); st.paste(im, (j * 300, 0), im)
    st.save(f'{out}/stages.png')
