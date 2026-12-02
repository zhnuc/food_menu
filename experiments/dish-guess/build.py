"""读 dishes_v3.csv（标签体系 v3），补上配图，生成可直接发布的单文件页面 index.html。
标签本身由 retag_v3.py 生成并校验，这里只做格式转换。"""
import base64, csv, io, json, pathlib, sys
from PIL import Image

here = pathlib.Path(__file__).parent
LEVELS = {
    "heat": ["不辣", "微辣", "辣", "很辣"], "rich": ["清淡", "适中", "重口"], "soup": ["干的", "带汤汁", "汤为主"],
    "weight": ["轻食", "正常", "很顶饱"], "oil": ["少油", "正常", "多油"],
}
COL = {"heat": "辣度", "rich": "浓淡", "soup": "汤水", "weight": "轻重", "oil": "油量"}
COMMON = {"高": 3, "中": 2, "低": 1}
many = lambda v: [x for x in v.split() if x not in ("无", "否", "普通")]

dishes, errors = [], []
for n, r in enumerate(csv.DictReader(open(here/"dishes_v3.csv", encoding="utf-8-sig")), 2):
    d = {
        "name": r["名称"], "cuisine": r["菜系"], "region": r["菜系"].split("/")[-1], "c": COMMON[r["常见度"]],
        "meals": r["餐别"].split(), "fancy": r["简单丰盛"] == "丰盛", "time": r["做饭时间"], "home": r["在家能做"] == "能",
        "form": r["形式"], "cold": r["冷热"] == "凉", "spicy": "" if r["辣型"] == "无" else r["辣型"],
        "mains": many(r["主料"]), "staple": "" if r["主食原料"] == "无" else r["主食原料"], "flavors": many(r["味型"]),
        "method": r["做法"], "textures": many(r["口感"]), "effort": many(r["吃着费劲"]), "avoid": many(r["忌口"]),
        "xiafan": r["下饭"] == "是",
    }
    for key, levels in LEVELS.items():
        if r[COL[key]] not in levels: errors.append(f"第 {n} 行 {d['name']}: {COL[key]} 的值 {r[COL[key]]} 不认识")
        else: d[key] = levels.index(r[COL[key]])
    dishes.append(d)
if errors:
    print("\n".join(errors)); sys.exit(1)

# ---- 配图：有专属图的用专属图，其余按类别用示意图 ----
OUT = here/"art"/"out"
APP_ART = here.parent.parent/"web"/"assets"/"dishes"/"v1"/"256"
own = {"青椒肉丝": APP_ART/"pepper-pork.png", "番茄炒蛋": APP_ART/"tomato-egg.png", "蒜蓉西兰花": APP_ART/"garlic-broccoli.png"}
for raw in (here/"art"/"subjects.txt").read_text(encoding="utf-8").splitlines():
    if raw and not raw.startswith("#"):
        key, name, _ = raw.split("|")
        if not key.startswith("cat-") and (OUT/f"{key}.webp").exists(): own[name] = OUT/f"{key}.webp"

SEAFOOD = ("鱼", "虾", "蟹", "贝螺", "其他海鲜")
MEAT = ("猪", "牛", "羊", "鸡鸭", "内脏", "其他肉")
def category(d):
    n, form, method = d["name"], d["form"].split("/")[0], d["method"]
    tops = [m.split("/")[0] for m in d["mains"]]
    if d["meals"] == ["早餐"]: return "cat-breakfast"
    if any(k in n for k in ("串", "烧烤", "烤肠")): return "cat-skewer"
    if form == "面粉": return "cat-noodle"
    if form == "饭类": return "cat-rice"
    if any(t in SEAFOOD for t in tops): return "cat-seafood"
    if d["cold"]: return "cat-cold"
    if d["soup"] == 2: return "cat-soup"
    if method.startswith("炸烤煎"): return "cat-fried"
    if method == "蒸煮/清蒸": return "cat-steam"
    if method.startswith("炖焖卤"): return "cat-braise"
    if not any(t in MEAT for t in tops): return "cat-veg"
    return "cat-stirfry"

def encode(path):
    if path.suffix == ".webp": data = path.read_bytes()
    else:
        buf = io.BytesIO(); Image.open(path).convert("RGBA").resize((192, 192), Image.LANCZOS).save(buf, "WEBP", quality=78, method=6); data = buf.getvalue()
    return "data:image/webp;base64," + base64.b64encode(data).decode()

images, have_own = {}, 0
for d in dishes:
    if d["name"] in own:
        key = "own:" + d["name"]; images[key] = encode(own[d["name"]]); d["img"] = key; d["own"] = True; have_own += 1
    else:
        cat = category(d)
        if not (OUT/f"{cat}.webp").exists(): cat = "default"
        d["img"] = cat
        if cat not in images: images[cat] = encode(OUT/f"{cat}.webp") if cat != "default" else encode(APP_ART/"default-dish.png")

(here/"dishes.json").write_text(json.dumps(dishes, ensure_ascii=False), encoding="utf-8")
counts = {c: sum(d["c"] == c for d in dishes) for c in (3, 2, 1)}
print(f"{len(dishes)} 道菜；常见度 高{counts[3]} 中{counts[2]} 低{counts[1]}；专属图 {have_own} 道，类别图 {len(images) - have_own} 张")
print("  ".join(f"{m}:{sum(m in d['meals'] for d in dishes)}" for m in ("早餐", "午餐", "晚餐", "夜宵")))

tpl = (here/"template.html").read_text(encoding="utf-8")
html = (tpl.replace("/*PICKER*/", (here/"picker.js").read_text(encoding="utf-8"))
           .replace("/*DATA*/", json.dumps(dishes, ensure_ascii=False))
           .replace("/*IMG*/", json.dumps(images))
           .replace("/*COUNT*/", str(round(len(dishes), -1))))
head, body = html.split("<main>", 1)
RESET = ":root{color-scheme:light;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}body{margin:0}img{max-width:100%}[hidden]{display:none!important}"
html = ('<!DOCTYPE html>' + chr(10) + '<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><style>'
        + RESET + '</style>' + head + '</head><body><main>' + body + '</body></html>')
(here/"index.html").write_text(html, encoding="utf-8")
print("index.html", len(html)//1024, "KB")
