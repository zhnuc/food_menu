"""Remove a flat light background by flood fill from the border; soften the edge.

Used as a module (cutout.cut) by generate.py, or from the command line:
    python cutout.py in.png out-256.png
"""
import sys
from collections import deque
from PIL import Image, ImageFilter


def _is_background(pixel):
    r, g, b = pixel[:3]
    return r > 232 and g > 228 and b > 220 and max(r, g, b) - min(r, g, b) < 28


def cut(src, dst, size=256):
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    queue = deque()
    for x in range(w):
        queue += [(x, 0), (x, h - 1)]
    for y in range(h):
        queue += [(0, y), (w - 1, y)]
    mask = Image.new('L', (w, h), 255)
    m = mask.load()
    while queue:
        x, y = queue.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        if not _is_background(px[x, y]):
            continue
        m[x, y] = 0
        if x > 0:
            queue.append((x - 1, y))
        if x < w - 1:
            queue.append((x + 1, y))
        if y > 0:
            queue.append((x, y - 1))
        if y < h - 1:
            queue.append((x, y + 1))
    mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1.2))
    im.putalpha(mask)
    box = im.getbbox()
    im = im.crop(box)
    side = int(max(im.size) * 1.08)
    canvas = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    canvas.paste(im, ((side - im.width) // 2, (side - im.height) // 2), im)
    canvas.resize((size, size), Image.LANCZOS).save(dst, optimize=True)
    return box


if __name__ == '__main__':
    print(cut(sys.argv[1], sys.argv[2]))
