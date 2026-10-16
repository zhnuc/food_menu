"""Public page for a shared menu: dish names, main ingredients, a date and a line.
Nothing about stock, members or shopping is stored for a share, so none can show."""
from html import escape

STYLE = '''
:root{--paper:#fbf6ec;--line:#ebdfcb;--ink:#3b2a20;--muted:#8a7563;--red:#d0533a;--yolk:#f7d77a;color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);background-image:linear-gradient(var(--line) 1px,transparent 1px);background-size:100% 30px;
color:var(--ink);font:16px/1.7 'PingFang SC','Microsoft YaHei','Noto Sans SC',sans-serif}
main{max-width:520px;margin:0 auto;padding:40px 20px 56px}
.card{background:#fffdf8;border:1px solid var(--line);border-radius:18px;padding:32px 24px;box-shadow:0 10px 30px -18px rgba(91,52,24,.45);text-align:center}
.eyebrow{font-size:12px;letter-spacing:.3em;color:var(--muted)}
h1{font-family:'Songti SC','Noto Serif SC','SimSun',serif;font-size:32px;line-height:1.3;margin:8px 0 4px;font-weight:900}
h1 span{background:linear-gradient(transparent 62%,var(--yolk) 62% 92%,transparent 92%);padding:0 4px}
.date{color:var(--muted);font-size:14px;margin:0}
ol{list-style:none;margin:28px 0 0;padding:0;display:grid;gap:18px}
li b{display:block;font-family:'Songti SC','Noto Serif SC','SimSun',serif;font-size:21px;font-weight:700}
li small{color:var(--muted);font-size:13px}
.line{margin:30px 0 0;font-family:'Songti SC','Noto Serif SC','SimSun',serif;color:var(--red);font-size:17px}
footer{text-align:center;color:var(--muted);font-size:12px;margin-top:20px}
'''


def render(content):
    if not content:
        body = ('<div class="card"><p class="eyebrow">一起吃饭</p><h1>这份菜单找不到了</h1>'
                '<p class="date">分享链接可能已过期（保留 30 天），请向对方要一份新的。</p></div>')
        title = '菜单已过期'
    else:
        dishes = ''.join(
            f'<li><b>{escape(dish["name"])}</b>' + (f'<small>{escape(" · ".join(dish["ingredients"]))}</small>' if dish['ingredients'] else '') + '</li>'
            for dish in content['dishes'])
        eyebrow = 'MENU · 家庭菜单' if content['kind'] == 'book' else 'TODAY · 这一餐'
        note = f'{len(content["dishes"])} 道家常味道 · 想吃哪道告诉我' if content['kind'] == 'book' else escape(content['date'])
        line = f'<p class="line">{escape(content["line"])}</p>' if content['line'] else ''
        body = (f'<div class="card"><p class="eyebrow">{eyebrow}</p><h1><span>{escape(content["title"])}</span></h1>'
                f'<p class="date">{note}</p><ol>{dishes}</ol>{line}</div>')
        title = content['title']
    return (f'<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
            f'<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">'
            f'<title>{escape(title)} · 一起吃饭</title><style>{STYLE}</style></head>'
            f'<body><main>{body}<footer>来自「一起吃饭」</footer></main></body></html>')
