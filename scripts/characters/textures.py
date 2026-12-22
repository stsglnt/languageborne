"""Rocketbox TGA textures -> small WebP, with the recolouring each character needs. usage: textures.py <avatar dir> <out dir> <json options>"""
import sys, os, glob, json
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
src, out, opt = sys.argv[1], sys.argv[2], json.loads(sys.argv[3] if len(sys.argv) > 3 else '{}')
os.makedirs(out, exist_ok=True)
pre = opt.get('prefix', '')
def find(kind):
    f = [x for x in sorted(glob.glob(f'{src}/{pre}*_{kind}*.tga')) if 'glasses' not in x]
    return f[0] if f else None
size = {'body_color': opt.get('size', 1024), 'head_color': opt.get('head', 768), 'opacity_color': 512, 'body_normal': opt.get('nsize', 512), 'head_normal': 512}
def rgb(h): return np.array([int(h[i:i+2], 16) for i in (1, 3, 5)], float) / 255
def lum(a): return a @ np.array([.3, .59, .11])
def grey(a, to, all=False):
    """dark hair to `to`, leaving skin alone"""
    l, sat = lum(a), a.max(-1) - a.min(-1)
    k = np.clip((.36 - l) / .12, 0, 1) * np.clip((.22 - sat) / .08, 0, 1)
    k = np.maximum(k, np.clip((.2 - l) / .06, 0, 1))
    if all: k = np.ones_like(l)
    t = rgb(to) * np.clip(.45 + l * 2.6, 0, 1.15)[..., None]
    return a * (1 - k[..., None]) + t * k[..., None]
for kind, s in size.items():
    f = find(kind)
    if not f: continue
    im = Image.open(f); im = im.convert('RGBA' if kind == 'opacity_color' else 'RGB').resize((s, s), Image.LANCZOS)
    a = np.asarray(im).astype(float) / 255
    alpha = a[..., 3:] if a.shape[-1] == 4 else None
    c = a[..., :3]
    if kind == 'body_color' and opt.get('regions'):
        reg = json.load(open(opt['regions']))
        for name, col in opt['paint'].items():
            m = Image.new('L', (s, s)); d = ImageDraw.Draw(m)
            for t in reg[name]:
                p = [(v[0] * s, (1 - v[1]) * s) for v in t]
                d.polygon(p, fill=255, outline=255)
            m = np.asarray(m.filter(ImageFilter.MaxFilter(5))).astype(float)[..., None] / 255
            l = lum(c); shade = np.clip((l / .82), 0, 1.15) ** 1.7
            c = c * (1 - m) + rgb(col) * shade[..., None] * m
        # the shirt front becomes a waistcoat with a V of shirt and a tie, drawn by height on the body
        d3 = Image.new('RGB', (s, s)); mk = Image.new('L', (s, s)); D, M = ImageDraw.Draw(d3), ImageDraw.Draw(mk)
        pts = np.array([v for t in reg['shirt'] for v in t]); # u v x y z
        A = np.c_[pts[:, 0], pts[:, 1], np.ones(len(pts))]
        fx, *_ = np.linalg.lstsq(A, pts[:, 2], rcond=None); fy, *_ = np.linalg.lstsq(A, pts[:, 3], rcond=None)
        yy, xx = np.mgrid[0:s, 0:s]; U, V = (xx + .5) / s, 1 - (yy + .5) / s
        X, Y = fx[0]*U + fx[1]*V + fx[2], fy[0]*U + fy[1]*V + fy[2]
        for t in reg['shirt']: M.polygon([(v[0]*s, (1-v[1])*s) for v in t], fill=255, outline=255)
        inside = np.asarray(mk.filter(ImageFilter.MaxFilter(5))) > 0
        sh = np.clip(lum(np.asarray(im).astype(float)[..., :3] / 255) / .8, .35, 1.1)
        def put(mask, col):
            k = np.asarray(Image.fromarray(((mask & inside) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.3))).astype(float)[..., None] / 255
            if (mask & inside).sum() == inside.sum(): k = inside[..., None].astype(float)
            c[:] = c * (1 - k) + rgb(col) * sh[..., None] * k
        put(Y > -9, '#23595a'); vee = Y > 1.27 + np.abs(X) * 2.2
        put(vee, '#aca491'); put(vee & (np.abs(Y - 1.27 - np.abs(X) * 2.2) < .008), '#123436')
        put(vee & (np.abs(X) < .012 + (1.5 - Y) * .06) & (Y < 1.47), '#4a1f1a'); put((np.abs(X) < .018) & (Y > 1.455) & (Y < 1.49), '#3a1614')
        put((np.abs(X) < .003) & (Y < 1.27), '#123436')
        for b in np.arange(1.24, 1.0, -.06): put((np.hypot(X - .008, Y - b) < .0065), '#c8a868')
    if opt.get('beard') and kind == 'head_color':
        # a full short beard: hair cloned from the side of the head through a soft mask round the mouth and along the jaw
        k = s / 900; yy, xx = np.mgrid[0:s, 0:s] / k; dx = np.abs(xx - 451)
        top = np.interp(dx, [0, 14, 48, 62, 100, 140, 162, 185], [331, 329, 338, 362, 372, 352, 300, 300])
        bot = np.interp(dx, [0, 90, 150, 185], [470, 455, 425, 380])
        m = np.clip((yy - top) / 9, 0, 1) * np.clip((bot - yy) / 26, 0, 1) * np.clip((176 - dx) / 14, 0, 1)
        lips = np.clip((np.hypot((xx - 451) / 44, (yy - 363) / 14) - 1) / .25, 0, 1)
        soul = np.clip((np.abs(yy - 392) + dx * .5 - 8) / 8, .55, 1)
        m *= lips * soul
        hair = np.asarray(Image.fromarray((c * 255).astype('uint8')).crop([int(v * k) for v in (60, 90, 200, 300)]).resize((int(200 * k), int(300 * k)), Image.LANCZOS)).astype(float) / 255
        h = np.tile(np.concatenate([hair, hair[::-1]], 0), (4, 6, 1))[:s, :s]
        rng = np.random.default_rng(4); n = np.asarray(Image.fromarray((rng.random((s, s)) * 255).astype('uint8')).filter(ImageFilter.GaussianBlur(1))).astype(float) / 255
        m = np.clip(m * 1.0 + (n - .5) * 1.1 * m * (1 - m) * 4, 0, 1) * .88
        c = c * (1 - m[..., None]) + h * .95 * m[..., None]
    if opt.get('cap') and kind == 'head_color':
        # a white cloth cap that is part of the head model takes a colour (the eyes and teeth lie lower in the texture)
        l = lum(c); k = np.clip((l - .42) / .1, 0, 1) * np.clip((.13 - (c.max(-1) - c.min(-1))) / .04, 0, 1); k[int(s * .68):] = 0
        c = c * (1 - k[..., None]) + rgb(opt['cap']) * (l / .85)[..., None] * k[..., None]
    if opt.get('hair') and kind in ('head_color', 'opacity_color'): c = grey(c, opt['hair'], kind == 'opacity_color')
    if kind == 'body_color' and opt.get('swap'):
        # [hue lo, hue hi, min saturation, new colour]: recolours cloth of one hue
        mx, mn = c.max(-1), c.min(-1); df = np.maximum(mx - mn, 1e-5); r, g, b = c[..., 0], c[..., 1], c[..., 2]
        h = np.where(mx == r, ((g - b) / df) % 6, np.where(mx == g, (b - r) / df + 2, (r - g) / df + 4)) * 60; sat = df / np.maximum(mx, 1e-5)
        for lo, hi, ms, col in opt['swap']:
            k = ((h >= lo) & (h <= hi) & (sat > ms)).astype(float)[..., None]
            c = c * (1 - k) + rgb(col) * (lum(c) / max(.05, np.median(lum(c)[k[..., 0] > 0]) if k.any() else 1))[..., None] * k
    if kind == 'body_color' and not opt.get('regions'):
        # everyone shares the city's muted palette
        l = lum(c)[..., None]; sat = opt.get('sat', .78); c = (l + (c - l) * sat) * opt.get('dim', .92)
    o = np.concatenate([c, alpha], -1) if alpha is not None else c
    Image.fromarray((np.clip(o, 0, 1) * 255).astype('uint8')).save(f'{out}/{kind}.webp', quality=84 if 'color' in kind else 80, method=5)
