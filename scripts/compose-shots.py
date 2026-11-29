"""Composes raw simulator captures (green on transparent, 576x288) onto the HUD background, 2x, with a soft glow."""
import sys, glob, os
from PIL import Image, ImageFilter
src = sys.argv[1] if len(sys.argv) > 1 else 'docs/sim/raw'
dst = sys.argv[2] if len(sys.argv) > 2 else 'docs/sim'
os.makedirs(dst, exist_ok=True)
BG = (7, 17, 12, 255)
for p in sorted(glob.glob(f'{src}/*.png')):
    im = Image.open(p).convert('RGBA')
    big = im.resize((im.width * 2, im.height * 2), Image.NEAREST)
    glow = big.filter(ImageFilter.GaussianBlur(5))
    base = Image.new('RGBA', big.size, BG)
    base.alpha_composite(glow)
    base.alpha_composite(big)
    out = os.path.join(dst, os.path.basename(p))
    base.convert('RGB').save(out, optimize=True)
    print('wrote', out)
