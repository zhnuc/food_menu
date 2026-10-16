"""Copy the finished illustrations from out/ into web/assets, under the file names the app uses.

    python install.py            # install everything that has been made
    python install.py --check    # only list what is missing
"""
import shutil
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parents[1] / 'web' / 'assets'
OUT = HERE / 'out'

PLAN = []  # (out key, folder under web/assets, file stem, sizes)
for key in ('kitchen', 'recipes', 'meal', 'order', 'mine'):
    PLAN.append((f'nav-{key}', 'navigation/v1', key, (128, 256)))
PLAN.append(('logo', 'navigation/v1', 'logo', (128, 256)))
for key, stem in (('pepper-pork', 'pepper-pork'), ('tomato-egg', 'tomato-egg'),
                  ('garlic-broccoli', 'garlic-broccoli'), ('default', 'default-dish')):
    PLAN.append((f'dish-{key}', 'dishes/v1', stem, (128, 256)))
for key in ('meal', 'kitchen', 'recipes', 'calendar'):
    PLAN.append((f'empty-{key}', 'empty/v1', key, (128, 256)))
ING = ['tomato', 'green-pepper', 'broccoli', 'potato', 'carrot', 'cucumber', 'cabbage', 'mushroom', 'pork', 'beef',
       'beef-roll', 'chicken', 'shrimp', 'shrimp-paste', 'egg', 'tofu', 'rice', 'noodles', 'flour', 'garlic', 'scallion',
       'soy-sauce', 'salt', 'cooking-oil', 'category-vegetable', 'category-meat', 'category-aquatic', 'category-staple',
       'category-seasoning', 'category-other']
for key in ING:
    PLAN.append((f'ing-{key}', 'ingredients/v1', key, (128, 256)))

if __name__ == '__main__':
    missing, copied = [], 0
    for key, folder, stem, sizes in PLAN:
        if not all((OUT / f'{key}-{size}.png').exists() for size in sizes):
            missing.append(key)
            continue
        if '--check' in sys.argv:
            continue
        for size in sizes:
            target = ASSETS / folder / str(size) / f'{stem}.png'
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(OUT / f'{key}-{size}.png', target)
            copied += 1
    print(f'copied {copied} files; missing: {missing or "none"}')
