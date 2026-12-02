"""批量生成菜品插画（和 App 同一套手账贴纸风），输出 192px webp 给原型用。重跑只补缺的。

    python generate_art.py
"""
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

HERE = Path(__file__).resolve().parent
ILLU = HERE.parents[2] / 'design' / 'illustrations'
sys.path.insert(0, str(ILLU))
import cutout
from generate import STYLE, SHEET

RAW, OUT = HERE / 'raw', HERE / 'out'
ITEMS = {}
for line in (HERE / 'subjects.txt').read_text(encoding='utf-8').splitlines():
    if line and not line.startswith('#'):
        key, name, desc = line.split('|')
        ITEMS[key] = desc


def run_batch(keys):
    folder = RAW / keys[0]
    folder.mkdir(parents=True, exist_ok=True)
    listing = '\n'.join(f'Image {n}: save as {key}.png — {ITEMS[key]}' for n, key in enumerate(keys, 1))
    prompt = (f"Use your image generation tool to make {len(keys)} separate PNG images, one per line below, and save each "
              f"into the current directory with the exact file name given. Do not draw with code.\n{STYLE}\n{listing}\n"
              "Print the saved file names.")
    try:
        subprocess.run([shutil.which('codex') or 'codex', 'exec', '--skip-git-repo-check', '--sandbox', 'workspace-write',
                        '--image', str(SHEET), '-'], input=prompt, text=True, encoding='utf-8',
                       cwd=folder, capture_output=True, timeout=1500)
    except subprocess.TimeoutExpired:
        print(f'batch {keys[0]}: timed out', flush=True)
    done = 0
    for key in keys:
        found = folder / f'{key}.png'
        if found.exists():
            found.replace(RAW / f'{key}.png')
            finish(key)
            done += 1
    print(f'batch {keys[0]}: {done}/{len(keys)} made', flush=True)


def finish(key):
    big = OUT / f'{key}-256.png'
    cutout.cut(str(RAW / f'{key}.png'), str(big))
    Image.open(big).resize((192, 192), Image.LANCZOS).save(OUT / f'{key}.webp', quality=78, method=6)
    big.unlink()


if __name__ == '__main__':
    RAW.mkdir(exist_ok=True)
    OUT.mkdir(exist_ok=True)
    for key in ITEMS:  # 上次生成了原图但没处理完的
        if (RAW / f'{key}.png').exists() and not (OUT / f'{key}.webp').exists():
            finish(key)
    todo = [k for k in ITEMS if not (OUT / f'{k}.webp').exists()]
    print(f'{len(todo)} to make', flush=True)
    groups = [todo[i:i + 5] for i in range(0, len(todo), 5)]
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(run_batch, groups))
    missing = [k for k in ITEMS if not (OUT / f'{k}.webp').exists()]
    print('missing:', missing or 'none', flush=True)
