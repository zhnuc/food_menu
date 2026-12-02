"""把推荐菜库搬进应用（docs/today-pick-integration.md 第六节）。

先在 experiments/dish-guess 里跑 build.py（生成 dishes.json），再跑这个：
  .venv/Scripts/python.exe scripts/build_dish_library.py

生成：
  web/library/dish-library.json   每道菜的标签、配图地址和补好的做法
  web/library/tag-schema.json     每个标签能取哪些值（从菜库统计），给菜谱打标签时校验用
  web/assets/dishes/guess/     推荐菜的插画（专属图和类别图）
  web/dish-picker.js           推荐引擎，从 experiments/dish-guess/picker.js 原样复制
"""
import hashlib, io, json, shutil, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LAB = ROOT / 'experiments' / 'dish-guess'
WEB = ROOT / 'web'
ART = WEB / 'assets' / 'dishes' / 'guess'
APP_ART = {'青椒肉丝': 'pepper-pork', '番茄炒蛋': 'tomato-egg', '蒜蓉西兰花': 'garlic-broccoli'}
# 引擎用到的字段，其余（比如 img、own）由这里重新填
# 菜谱卡上存的标签（region 由 cuisine 推出，不单独存）
TAGS = ['cuisine', 'c', 'meals', 'fancy', 'time', 'home', 'form', 'cold', 'spicy', 'mains', 'staple', 'flavors',
        'method', 'textures', 'effort', 'avoid', 'xiafan', 'heat', 'rich', 'soup', 'weight', 'oil']
KEEP = ['name', 'cuisine', 'region', 'c', 'meals', 'fancy', 'time', 'home', 'form', 'cold', 'spicy', 'mains', 'staple', 'flavors',
        'method', 'textures', 'effort', 'avoid', 'xiafan', 'heat', 'rich', 'soup', 'weight', 'oil']


def dish_id(name):
    return 'lib-' + hashlib.sha1(name.encode('utf-8')).hexdigest()[:10]


def main():
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    if (LAB / 'dishes.json').stat().st_mtime < (LAB / 'dishes_v3.csv').stat().st_mtime:
        raise SystemExit('dishes.json 比 dishes_v3.csv 旧，请先在 experiments/dish-guess 里跑 build.py')
    dishes = json.loads((LAB / 'dishes.json').read_text(encoding='utf-8'))
    recipes = json.loads((LAB / 'library_recipes.json').read_text(encoding='utf-8'))
    missing = [d['name'] for d in dishes if d['name'] not in recipes or recipes[d['name']].get('problems')]
    if missing:
        raise SystemExit('这些菜还没有做法：' + '、'.join(missing))

    keys = {}
    for raw in (LAB / 'art' / 'subjects.txt').read_text(encoding='utf-8').splitlines():
        if raw and not raw.startswith('#'):
            key, name, _ = raw.split('|')
            if not key.startswith('cat-'):
                keys[name] = key

    ART.mkdir(parents=True, exist_ok=True)
    used, out, ids = set(), [], set()
    for d in dishes:
        if d['name'] in APP_ART:
            img = f'/assets/dishes/v1/256/{APP_ART[d["name"]]}.png'
        elif d['img'].startswith('own:'):
            key = keys[d['name']]
            used.add(key); img = f'/assets/dishes/guess/{key}.webp'
        elif d['img'] == 'default':
            img = '/assets/dishes/v1/256/default-dish.png'
        else:
            used.add(d['img']); img = f'/assets/dishes/guess/{d["img"]}.webp'
        r = recipes[d['name']]
        row = {'id': dish_id(d['name']), **{k: d[k] for k in KEEP}, 'img': img, 'own': bool(d.get('own')),
               'recipe': {'servings': r['servings'], 'ingredients': [[i['name'], i['quantity'], i['unit']] for i in r['ingredients']], 'steps': r['steps']}}
        if row['id'] in ids:
            raise SystemExit('菜的编号重复：' + d['name'])
        ids.add(row['id'])
        out.append(row)

    for old in ART.glob('*.webp'):
        if old.stem not in used:
            old.unlink()
    for key in used:
        shutil.copyfile(LAB / 'art' / 'out' / f'{key}.webp', ART / f'{key}.webp')
    (WEB / 'library').mkdir(exist_ok=True)
    fields = {}
    for key in TAGS:
        sample = out[0][key]
        kind = 'list' if isinstance(sample, list) else 'bool' if isinstance(sample, bool) else 'int' if isinstance(sample, int) else 'str'
        values = sorted({v for row in out for v in (row[key] if kind == 'list' else [row[key]])}, key=str)
        fields[key] = {'type': kind, 'values': values}
        if kind == 'list':
            fields[key]['required'] = all(row[key] for row in out)
    schema = {'version': 'v3', 'fields': fields}
    (WEB / 'library' / 'tag-schema.json').write_text(json.dumps(schema, ensure_ascii=False, indent=1), encoding='utf-8')
    text = json.dumps({'version': 'v3', 'dishes': out}, ensure_ascii=False, separators=(',', ':'))
    (WEB / 'library' / 'dish-library.json').write_text(text, encoding='utf-8')
    shutil.copyfile(LAB / 'picker.js', WEB / 'dish-picker.js')
    print(f'{len(out)} 道菜，{len(used)} 张插画，dish-library.json {len(text.encode()) // 1024} KB')


if __name__ == '__main__':
    main()
