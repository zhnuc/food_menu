"""给家里的菜谱打推荐标签（docs/today-pick-integration.md 第三节）。

菜名能对上推荐菜库的，手机上直接用那道菜的标签，不经过这里；对不上的才让 AI 打。
标签能取哪些值以 web/library/tag-schema.json 为准（由 scripts/build_dish_library.py 从菜库统计）。
"""
import json
from pathlib import Path

import ai

ROOT = Path(__file__).parent
SCHEMA = json.loads((ROOT / 'web' / 'library' / 'tag-schema.json').read_text(encoding='utf-8'))
FIELDS = SCHEMA['fields']
VERSION = SCHEMA['version']
MAX_BATCH = 10
LIBRARY = {dish['id']: dish for dish in json.loads((ROOT / 'web' / 'library' / 'dish-library.json').read_text(encoding='utf-8'))['dishes']}
# AI 没给或给错时的取值；菜系、形式、餐别、做法必须给对，否则这道菜不打
DEFAULTS = {'c': 2, 'fancy': False, 'time': '中', 'home': True, 'cold': False, 'spicy': '', 'staple': '',
            'flavors': ['咸鲜/咸鲜'], 'mains': [], 'textures': [], 'effort': [], 'avoid': [],
            'xiafan': False, 'heat': 0, 'rich': 1, 'soup': 0, 'weight': 1, 'oil': 1}
REQUIRED = ('cuisine', 'form', 'meals', 'method')
MEANING = {
    'cuisine': '菜系', 'c': '常见度（3 很常见，1 少见）', 'meals': '适合的餐别（多选）', 'fancy': '是不是丰盛的硬菜',
    'time': '做饭时间', 'home': '在家能不能做', 'form': '形式（单选）', 'cold': '是不是凉菜', 'spicy': '辣型（不辣填空字符串）',
    'mains': '主料（多选）', 'staple': '主食原料（不是面粉饭类填空字符串）', 'flavors': '味型（多选，至少一个）',
    'method': '做法（单选）', 'textures': '口感（多选，可以为空）', 'effort': '吃着费劲的原因（多选，可以为空）',
    'avoid': '常见忌口（多选，可以为空）', 'xiafan': '下不下饭（只对配饭的菜和锅类）',
    'heat': '辣度 0 不辣 1 微辣 2 辣 3 很辣', 'rich': '浓淡 0 清淡 1 适中 2 重口', 'soup': '汤水 0 干的 1 带汤汁 2 汤为主',
    'weight': '轻重 0 轻食 1 正常 2 很顶饱', 'oil': '油量 0 少油 1 正常 2 多油'}


class TagError(ValueError):
    pass


def check(tags):
    """存进菜谱卡之前的严格校验：每个字段都要有，值都在标签树里。"""
    if not isinstance(tags, dict) or set(tags) != set(FIELDS) | {'v'} or tags['v'] != VERSION:
        raise TagError('菜谱标签格式不正确')
    for key, field in FIELDS.items():
        value, kind = tags[key], field['type']
        ok = (isinstance(value, list) and all(v in field['values'] for v in value) and len(value) == len(set(value))
              and (value or not field.get('required'))) if kind == 'list' else \
             isinstance(value, bool) if kind == 'bool' else \
             type(value) is int and value in field['values'] if kind == 'int' else \
             isinstance(value, str) and value in field['values']
        if not ok:
            raise TagError('菜谱标签格式不正确')
    return dict(tags)


def clean(raw):
    """AI 给的标签：不认识的值丢掉、缺的补默认值；关键字段不对就放弃这道菜（返回 None）。"""
    if not isinstance(raw, dict):
        return None
    out = {'v': VERSION}
    for key, field in FIELDS.items():
        value, kind = raw.get(key), field['type']
        if kind == 'list':
            value = list(dict.fromkeys(v for v in value if v in field['values'])) if isinstance(value, list) else []
            if not value and field.get('required'):
                value = None
        elif kind == 'bool':
            value = value if isinstance(value, bool) else None
        elif kind == 'int':
            value = value if type(value) is int and value in field['values'] else None
        else:
            value = value if isinstance(value, str) and value in field['values'] else None
        if value is None:
            if key in REQUIRED:
                return None
            value = DEFAULTS[key]
        out[key] = value
    return check(out)


def from_library(card):
    """这张菜谱卡是不是推荐菜库里的原样内容（美食家只能收这种）。"""
    dish = LIBRARY.get(card['id'])
    return bool(dish) and card['name'] == dish['name'] and card['steps'] == dish['recipe']['steps'] and not card.get('coverImage')         and card.get('art') == dish['img']         and [[row['name'], row.get('quantity')] for row in card['ingredients']] ==             [[name, quantity if unit else None] for name, quantity, unit in dish['recipe']['ingredients']]


def instruction():
    lines = []
    for key, field in FIELDS.items():
        values = '、'.join(json.dumps(v, ensure_ascii=False) for v in field['values'])
        lines.append(f'- {key}：{MEANING[key]}。可选值：{values}')
    return ('你是中餐菜谱标注员。给每道菜按下面的标签树打标签，只能用列出的取值，原样照抄，不要自己造词。'
            '多选字段给数组。不确定时选最常见的家常理解。\n' + '\n'.join(lines) +
            '\n\n按 JSON 返回：{"dishes":[{"id":"原样返回的编号", 以及上面每个字段}]}')


def describe(card):
    ingredients = '、'.join(str(row.get('name', ''))[:20] for row in card.get('ingredients', [])[:30])
    steps = ' / '.join(str(step)[:80] for step in card.get('steps', [])[:4])
    return f'编号 {card["id"]}｜菜名：{card["name"]}｜食材：{ingredients}｜做法：{steps}'


def ai_tags(cards):
    """一次最多 10 道。返回 {菜谱编号: 标签}，打不出来的不在里面。"""
    cards = cards[:MAX_BATCH]
    if not cards:
        return {}
    key, url, model = ai.settings('recipe')
    result = ai.request_json(url.rstrip('/') + '/chat/completions', {
        'model': model, 'messages': [{'role': 'system', 'content': instruction()},
                                     {'role': 'user', 'content': '\n'.join(describe(card) for card in cards)}],
        'response_format': {'type': 'json_object'}, 'max_tokens': 6000}, key, timeout=120)
    raw = ai.response_json(result)
    wanted, out = {card['id'] for card in cards}, {}
    for row in raw.get('dishes', []) if isinstance(raw, dict) else []:
        if isinstance(row, dict) and row.get('id') in wanted:
            tags = clean(row)
            if tags:
                out[row['id']] = tags
    return out
