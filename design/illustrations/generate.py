"""Batch-generate the notebook-style illustrations with the Codex CLI.

Each batch is one `codex exec` call that makes several separate PNGs next to
the style sheet; then every image gets its white background removed and is
saved at 256 and 128 pixels. Re-running skips what already exists.

    python generate.py            # everything missing
    python generate.py egg nav-mine   # just these keys
"""
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image
import cutout

HERE = Path(__file__).resolve().parent
RAW, OUT = HERE / 'raw', HERE / 'out'
SHEET = HERE / 'style-sample-v1.png'

STYLE = ("Match the drawing style of the attached reference sheet exactly: flat 2D cute cartoon sticker style, "
         "one clear even-weight warm brown outline (#5a3a26), simple rounded shapes, flat color fills with at most "
         "one soft highlight, tiny subtle paper grain only. NOT realistic, NOT painterly: no gradients, no pencil "
         "hatching, no detailed shading. Warm palette: tomato red #c94d33, egg yolk yellow #f7d77a, scallion green "
         "#4f7d4a, cream, soy brown. Each image shows ONE subject centered, filling about 70 percent of the frame, "
         "on a perfectly flat solid pure white background, no shadow, no text, no letters, no numbers.")

# key -> subject. Keys are file names; the group decides where the file goes in the app.
ITEMS = {
    # navigation (the tab bar and the logo)
    'nav-kitchen': 'a small cream retro two-door refrigerator with tomato red handles, front view',
    'nav-recipes': 'an open recipe notebook with a pencil resting on it, tomato red cover',
    'nav-meal': 'a bowl of steaming white rice with wooden chopsticks resting across it, cream bowl with a tomato red stripe',
    'nav-order': 'a small standing menu card with a tiny red heart on it and two little dish drawings, no writing',
    'nav-mine': 'a small white chef hat with a tomato red heart on the band',
    'logo': 'two small rice bowls side by side touching, one with a tomato red stripe and one with a scallion green stripe, white rice heaps, a tiny red heart above between them',
    # dishes
    'dish-pepper-pork': 'a white plate of stir-fried pork slices with green pepper strips (青椒炒肉)',
    'dish-tomato-egg': 'a white plate of tomato scrambled eggs, yellow egg curds with red tomato wedges and a few scallion bits',
    'dish-garlic-broccoli': 'a white plate of garlic stir-fried broccoli florets with a few garlic bits',
    'dish-default': 'a round white plate with a simple small steaming pile of mixed stir-fry, generic home-cooked dish',
    # empty states
    'empty-meal': 'an empty white plate with chopsticks and a spoon laid beside it',
    'empty-kitchen': 'a cream retro refrigerator with its door open and empty shelves except one small egg',
    'empty-recipes': 'a blank open notebook with empty lined pages, a pencil, and a small scallion sprig beside it',
    'empty-calendar': 'a small tear-off desk calendar page with one day circled by a tomato red heart and a tiny rice bowl sticker, no numbers',
    # ingredients
    'ing-tomato': 'a ripe red tomato with a green stem',
    'ing-green-pepper': 'a green bell pepper with a stem',
    'ing-broccoli': 'a head of broccoli',
    'ing-potato': 'a light brown potato with a couple of eyes',
    'ing-carrot': 'an orange carrot with green leafy top',
    'ing-cucumber': 'a green cucumber',
    'ing-cabbage': 'a Chinese cabbage (napa cabbage) with pale green and white leaves',
    'ing-mushroom': 'two small shiitake mushrooms with brown caps',
    'ing-pork': 'a raw pork belly slice, pink with white fat stripes',
    'ing-beef': 'a raw beef steak, deep red with a little white fat',
    'ing-beef-roll': 'a rolled thin slice of fatty beef, pink and white swirl',
    'ing-chicken': 'a raw chicken drumstick',
    'ing-shrimp': 'a pink curled shrimp',
    'ing-shrimp-paste': 'a small white bowl of pale pink shrimp paste with a spoon',
    'ing-egg': 'a chicken egg with a deep caramel brown shell and one soft highlight',
    'ing-tofu': 'a block of white tofu cut with one corner showing',
    'ing-rice': 'a small cloth sack of white rice with a few grains in front',
    'ing-noodles': 'a bundle of dry wheat noodles tied with a string',
    'ing-flour': 'a small paper bag of flour with a scoop of white flour',
    'ing-garlic': 'a bulb of garlic with two cloves beside it',
    'ing-scallion': 'a bunch of scallions with white bottoms and green tops',
    'ing-soy-sauce': 'a small soy sauce bottle with dark brown sauce and a red cap',
    'ing-salt': 'a small glass salt shaker with white salt',
    'ing-cooking-oil': 'a bottle of golden cooking oil',
    'ing-category-vegetable': 'a small bunch of mixed leafy greens',
    'ing-category-meat': 'a meat steak and a small drumstick together',
    'ing-category-aquatic': 'a simple fish',
    'ing-category-staple': 'a loaf of bread and a bunch of wheat ears',
    'ing-category-seasoning': 'three small spice jars in a row',
    'ing-category-other': 'a small woven basket with a handle, empty',
}
# Already made with the final prompt in codex-test2 (tomato). Keep it.
EXISTING = {'ing-tomato': HERE / 'codex-test2' / 'tomato.png'}


def batches(keys, size=5):
    for i in range(0, len(keys), size):
        yield keys[i:i + size]


def run_batch(keys):
    folder = RAW / keys[0]
    folder.mkdir(parents=True, exist_ok=True)
    listing = '\n'.join(f'Image {n}: save as {key}.png — {ITEMS[key]}' for n, key in enumerate(keys, 1))
    prompt = (f"Use your image generation tool to make {len(keys)} separate PNG images, one per line below, and save each "
              f"into the current directory with the exact file name given. Do not draw with code.\n{STYLE}\n{listing}\n"
              "Print the saved file names.")
    result = subprocess.run([shutil.which('codex') or 'codex', 'exec', '--skip-git-repo-check', '--sandbox', 'workspace-write',
                             '--image', str(SHEET), '-'], input=prompt, text=True, encoding='utf-8',
                            cwd=folder, capture_output=True, timeout=1500)
    done = []
    for key in keys:
        found = folder / f'{key}.png'
        if found.exists():
            found.replace(RAW / f'{key}.png')
            done.append(key)
    print(f'batch {keys[0]}…: {len(done)}/{len(keys)} made', flush=True)
    return done


def finish(key):
    source = RAW / f'{key}.png'
    if key in EXISTING and not source.exists():
        source = EXISTING[key]
    OUT.mkdir(exist_ok=True)
    big = OUT / f'{key}-256.png'
    cutout.cut(str(source), str(big))
    Image.open(big).resize((128, 128), Image.LANCZOS).save(OUT / f'{key}-128.png', optimize=True)


if __name__ == '__main__':
    wanted = sys.argv[1:] or list(ITEMS)
    todo = [k for k in wanted if not (OUT / f'{k}-256.png').exists() and not (RAW / f'{k}.png').exists() and k not in EXISTING]
    RAW.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=3) as pool:
        list(pool.map(run_batch, list(batches(todo))))
    for key in wanted:
        if (RAW / f'{key}.png').exists() or key in EXISTING:
            finish(key)
    missing = [k for k in wanted if not (OUT / f'{k}-256.png').exists()]
    print('missing:', missing or 'none')
