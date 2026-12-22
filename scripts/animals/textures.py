"""Source textures -> small WebP. usage: textures.py <colour image> <normal image or -> <out dir> <size> [<eye image>]"""
import sys, os
from PIL import Image
color, normal, out, size = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4])
os.makedirs(out, exist_ok=True)
def save(f, name, s, q): Image.open(f).convert('RGB').resize((s, s), Image.LANCZOS).save(f'{out}/{name}.webp', quality=q, method=6)
save(color, 'coat_color', size, 82)
if normal != '-': save(normal, 'coat_normal', 512, 80)
if len(sys.argv) > 5: save(sys.argv[5], 'eye_color', 64, 85)
