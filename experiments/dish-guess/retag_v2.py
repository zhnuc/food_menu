"""把 dishes.txt（旧标签）换算成 dishes_v2.txt（标签体系 v2）。
能从旧标签推出来的自动推；推不出来或旧标签不准的，用下面的手工表补。"""
import io, sys, pathlib, collections
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
root = pathlib.Path(r'C:/Users/zhnuc/Desktop/项目开发/food_menu/experiments/dish-guess')

rows = []
for raw in (root / 'dishes.txt').read_text(encoding='utf-8').splitlines():
    if not raw.strip() or raw.startswith('#'): continue
    name, region, tags = raw.split('|')
    rows.append((name, region, set(tags.split())))

# ---------------- 吃的形式 ----------------
POT = {'火锅', '麻辣烫', '冒菜', '串串香', '麻辣香锅', '部队锅', '菌菇火锅', '涮羊肉', '寿喜烧', '麻辣拌', '关东煮', '羊蝎子'}
SNACK = {'长沙臭豆腐', '烤豆腐', '钵钵鸡', '烧烤拼盘', '烤生蚝', '麻辣小龙虾', '炸鸡', '卤味拼盘', '炸串', '烤鸡翅', '烤茄子',
         '烤玉米', '卤鸭翅', '卤鸭脖', '炒田螺', '炒花甲', '炸薯条', '爆米花鸡', '锡纸金针菇', '烤肠', '盐酥鸡', '香酥鸡柳',
         '炸鸡排', '炸鱼薯条', '天妇罗', '羊肉串', '泡椒凤爪', '冷吃牛肉', '烤红薯', '焗红薯', '拔丝红薯', '煮鸡蛋', '茶叶蛋',
         '豆浆', '咸豆浆', '酸奶水果碗', '豆腐脑', '韩式炸鸡', '牛排', '烤鸡', '蔬菜沙拉', '鸡胸沙拉', '凯撒沙拉', '金枪鱼沙拉',
         '三文鱼刺身', '烤冷面', '越南春卷', '豉汁凤爪', '蚵仔煎', '培根煎蛋'}
FORM_FIX = {'寿司': '饭类', '亲子丼': '饭类', '糯米鸡': '饭类', '凉皮': '面粉', '羊肉泡馍': '面粉', '汤圆': '饺包馄饨', '酒酿圆子': '饺包馄饨',
            '干炒牛河': '面粉', '川北凉粉': '面粉'}

def form_of(n, t):
    if n in FORM_FIX: return FORM_FIX[n]
    if n in POT: return '锅类'
    if n in SNACK: return '饼小吃'
    if '主食' not in t: return '配饭的菜'
    if '粥' in n: return '粥'
    if '饭' in n: return '饭类'
    if any(k in n for k in ('面', '粉', '米线')): return '面粉'
    if any(k in n for k in ('饺', '包', '馄饨', '抄手', '烧麦', '小笼', '生煎', '锅贴', '花卷')): return '饺包馄饨'
    return '饼小吃'

# ---------------- 冷热 / 汤水 ----------------
COLD_FIX = {'三明治', '蒜泥茄子'}
SOUP_FIX = {
    **dict.fromkeys(['水煮牛肉', '水煮鱼', '水煮肉片', '毛血旺', '猪肉炖粉条', '东北乱炖', '泰式咖喱鸡', '粉丝煲', '寿喜烧',
                     '汤圆', '酒酿圆子', '豆腐脑', '萝卜牛腩', '红油抄手'], '带汤汁'),
    **dict.fromkeys(['白灼虾', '白灼菜心', '白灼秋葵', '白切鸡', '德州扒鸡', '卤鸭脖', '卤鸭翅', '卤味拼盘', '爆肚', '葱油鸡',
                     '煮鸡蛋', '茶叶蛋', '猪肉白菜水饺', '韭菜鸡蛋水饺', '肉夹馍', '手抓羊肉', '豉油鸡', '姜葱鸡', '酱肘子',
                     '酱骨架'], '干的'),
}
def soup_of(n, t):
    if n in SOUP_FIX: return SOUP_FIX[n]
    if '汤' in t: return '汤为主'
    if '炖' in t: return '带汤汁'
    return '干的'

# ---------------- 辣度（4 档） ----------------
VERY_HOT = {'辣子鸡', '水煮鱼', '水煮牛肉', '水煮肉片', '毛血旺', '冷吃牛肉', '永州血鸭', '口味虾', '赣南小炒鱼', '麻辣小龙虾'}
DOWN_TO_MILD = {'酸辣汤', '胡辣汤', '韩式炸鸡', '墨西哥卷饼', '羊肉串', '孜然羊肉', '孜然牛肉', '孜然土豆', '烧烤拼盘',
                '炸串', '兰州牛肉面', '凉皮', '酸汤鱼'}
def heat_of(n, t):
    if n in VERY_HOT: return '很辣'
    if '辣' in t: return '微辣' if n in DOWN_TO_MILD else '辣'
    if '微辣' in t: return '微辣'
    return '不辣'

# ---------------- 主料 ----------------
BEEF_AND_LAMB = {'火锅', '串串香', '烧烤拼盘'}
FISH_K = ('鱼', '鲈', '鲫', '鲤', '鳜', '三文', '金枪')
SHELL_K = ('虾', '蟹', '贝', '蛤', '蚝', '蚵', '螺', '花甲', '海参')
SEA_FIX = {'火锅': ['虾蟹贝'], '毛血旺': ['鱼'], '麻辣香锅': ['虾蟹贝'], '烧烤拼盘': ['虾蟹贝'], '肠粉': ['虾蟹贝'],
           '云吞面': ['虾蟹贝'], '艇仔粥': ['鱼'], '扬州炒饭': ['虾蟹贝'], '佛跳墙': ['虾蟹贝'], '沙茶面': ['虾蟹贝'],
           '海鲜粥': ['虾蟹贝'], '海鲜烩饭': ['虾蟹贝'], '天妇罗': ['虾蟹贝'], '越南春卷': ['虾蟹贝'], '泰式炒河粉': ['虾蟹贝'],
           '冬阴功汤': ['虾蟹贝'], '寿司': ['鱼'], '章鱼小丸子': ['虾蟹贝']}
TOFU_K = ('豆腐', '豆干', '腐竹', '香干', '豆浆', '豆皮')
EGG_TOFU_FIX = {'毛血旺': [], '煎饼果子': ['蛋'], '韭菜盒子': ['蛋'], '打卤面': ['蛋'], '石锅拌饭': ['蛋'], '三明治': ['蛋'],
                '紫菜包饭': ['蛋'], '芝士焗饭': [], '烤吐司': [], '牛油果吐司': ['蛋'], '奶黄包': ['蛋'], '螺蛳粉': ['豆腐'],
                '鸭血粉丝汤': ['豆腐'], '烤冷面': ['蛋'], '蚵仔煎': ['蛋'], '大阪烧': ['蛋'], '亲子丼': ['蛋'],
                '凯撒沙拉': ['蛋'], '西湖牛肉羹': ['蛋'], '味噌汤': ['豆腐'], '木须肉': ['蛋'], '扬州炒饭': ['蛋'],
                '虾仁炒饭': ['蛋'], '泡菜炒饭': ['蛋'], '酸辣汤': ['蛋', '豆腐'], '豆皮': ['蛋'], '毛氏红烧肉': [], '手抓饼': ['蛋']}
problems = []
def main_of(n, t, form):
    s = []
    if '猪' in t: s.append('猪')
    if '牛羊' in t:
        s += ['牛', '羊'] if n in BEEF_AND_LAMB else (['羊'] if '羊' in n else ['牛'])
    if '禽' in t: s.append('鸡鸭')
    if '海鲜' in t:
        if n in SEA_FIX: s += SEA_FIX[n]
        else:
            sea = []
            if any(k in n for k in FISH_K) and '章鱼' not in n: sea.append('鱼')
            if any(k in n for k in SHELL_K): sea.append('虾蟹贝')
            if not sea: problems.append(f'{n}: 海鲜分不出鱼还是虾蟹贝')
            s += sea
    if '蛋豆' in t:
        if n in EGG_TOFU_FIX: et = EGG_TOFU_FIX[n]
        else:
            et = (['蛋'] if '蛋' in n else []) + (['豆腐'] if any(k in n for k in TOFU_K) else [])
            if not et: problems.append(f'{n}: 蛋豆分不出蛋还是豆腐')
        s += et
    if not s and form in ('配饭的菜', '锅类', '饼小吃'): s.append('蔬菜')
    return s

# ---------------- 味型 ----------------
SAUCE_ADD = {'京酱肉丝', '炸酱面', '回锅肉', '豆瓣鱼'}
SAUCE_NOT = {'羊肉泡馍', '杀猪菜', '佛跳墙', '胡辣汤', '海鲜烩饭', '日式拉面', '酸辣汤', '猪脚姜'}
def flavor_of(n, t, heat, form):
    f = [x for x in ('酸', '甜') if x in t]
    if n in SAUCE_ADD or (n not in SAUCE_NOT and '咖喱' not in n and '炖' in t and '重口' in t and heat in ('不辣', '微辣')):
        f.append('酱香')
    if '蒜' in n: f.append('蒜香')
    if '清淡' in t and ('海鲜' in t or ('汤' in t and '甜' not in t and form != '粥' and '豆浆' not in n)): f.append('鲜')
    return f

# ---------------- 做法（单选） ----------------
METHOD_FIX = {'蒜泥茄子': '凉拌', '虎皮鸡蛋': '炖焖卤', '青椒酿肉': '炖焖卤', '麻辣烫': '蒸煮', '火锅': '蒸煮', '串串香': '蒸煮',
              '部队锅': '蒸煮', '菌菇火锅': '蒸煮', '白切鸡': '蒸煮', '葱油鸡': '蒸煮', '姜葱鸡': '蒸煮', '猪肉白菜水饺': '蒸煮',
              '韭菜鸡蛋水饺': '蒸煮', '油焖大虾': '炖焖卤', '红烧豆腐': '炖焖卤', '水煮牛肉': '蒸煮', '水煮鱼': '蒸煮',
              '水煮肉片': '蒸煮', '寿喜烧': '蒸煮', '三明治': '-', '牛油果吐司': '炸烤煎', '寿司': '-', '三文鱼刺身': '-',
              '饭团': '-', '紫菜包饭': '-', '蔬菜沙拉': '凉拌', '冬阴功汤': '蒸煮'}
def method_of(n, t):
    if n in METHOD_FIX: return METHOD_FIX[n]
    if '炒' in t: return '炒'
    if '炸' in t: return '炸烤煎'
    if '蒸' in t: return '蒸煮'
    if '拌' in t: return '凉拌' if '凉' in t else '蒸煮'
    if '炖' in t: return '蒸煮' if '快' in t else '炖焖卤'
    if '汤' in t: return '蒸煮'
    return '-'

# ---------------- 口感（可多选，可空） ----------------
CHEWY = {'卤鸭脖', '卤鸭翅', '泡椒凤爪', '豉汁凤爪', '爆肚', '爆炒腰花', '油爆双脆', '夫妻肺片', '冷吃牛肉', '羊肉串', '烤冷面',
         '炒年糕', '炒饵块', '刀削面', '油泼面', '油泼辣子面', '冷面', '凉皮', '热干面', '兰州牛肉面', '乌冬面', '螺蛳粉',
         '肥肠粉', '酸辣粉', '九转大肠', '卤煮火烧', '贵阳肠旺面', '小炒黄牛肉', '孜然牛肉', '孜然羊肉', '黑椒牛柳',
         '酸辣鸡杂', '炒田螺', '牛排', '黑椒牛仔骨', '羊蝎子', '酱骨架', '烤玉米', '麻辣小龙虾', '口味虾', '干煸四季豆',
         '重庆小面', '担担面', '炸酱面', '葱油拌面', '沙县拌面', '日式拉面', '麻酱凉面', '凉面', '臊子面'}
NOT_CRISPY = {'叉烧', '烤红薯', '焗红薯', '烤茄子', '烤玉米', '烤蔬菜', '烤土豆', '烤生蚝', '锡纸金针菇', '肥牛金针菇卷',
              '芝士焗饭', '烤豆腐', '香煎鸡胸', '香煎三文鱼', '牛排', '黑椒牛仔骨', '照烧鸡腿', '盐焗鸡', '叫花鸡', '羊肉串',
              '烧烤拼盘', '烤肠', '热狗', '汉堡', '披萨', '鸡肉卷', '墨西哥卷饼', '培根煎蛋', '家常豆腐', '虎皮鸡蛋',
              '青椒酿肉', '茄汁大虾', '地三鲜', '烧茄子', '蚵仔煎', '大阪烧', '菜脯煎蛋', '蛋饺', '烤鸡翅', '韩式烤肉',
              '冷吃牛肉', '烤鱼', '虎皮青椒', '铁板豆腐', '咸蛋黄焗南瓜', '豆浆油条', '鸡腿饭', '煎蛋火腿三明治'}
CRISPY_ADD = {'烤鱼', '锅包肉', '干煸四季豆', '煎饼果子', '豆浆油条'}
SOFT_ADD = {'白切鸡', '口水鸡', '水煮鱼', '水煮肉片', '水煮牛肉', '滑蛋虾仁', '酸菜鱼', '豆腐脑', '汤圆', '酒酿圆子', '土豆泥',
            '烤红薯', '焗红薯', '皮蛋豆腐', '蚵仔煎', '西湖牛肉羹', '香菇滑鸡', '蟹粉豆腐', '烤鱼', '鱼香茄子', '烧茄子',
            '地三鲜', '油焖茄子', '蒜泥茄子', '亲子丼', '寿喜烧', '三文鱼刺身', '小鸡炖蘑菇', '肉骨茶', '番茄炒蛋'}
SOFT_NOT = {'粢饭团', '腊味合蒸', '卤鸭脖', '卤鸭翅', '羊蝎子', '酱骨架', '豉汁凤爪', '德州扒鸡', '广式煲仔饭', '卤味拼盘'}
def texture_of(n, t):
    x = []
    if n in SOFT_ADD or (n not in SOFT_NOT and n not in CHEWY and (
            '蒸' in t or '粥' in n or ('炖' in t and '慢' in t)
            or ('蛋豆' in t and '清淡' in t and '炸' not in t and ('蛋' in n or '豆腐' in n))
            or ('豆腐' in n and '干豆腐' not in n and '炸' not in t))):
        x.append('软嫩')
    if n in CRISPY_ADD or ('炸' in t and n not in NOT_CRISPY): x.append('酥脆')
    if n in CHEWY: x.append('有嚼劲')
    return x

# ---------------- 轻重 ----------------
LIGHT_ADD = {'蔬菜沙拉', '鸡胸沙拉', '凯撒沙拉', '金枪鱼沙拉', '三文鱼刺身', '越南春卷'}
HEAVY_ADD = {'火锅', '麻辣香锅', '北京烤鸭', '烧烤拼盘', '炸鸡', '韩式炸鸡', '牛排', '烤鸡', '炸鸡排'}
MEAT = {'猪', '牛羊', '禽'}
def weight_of(n, t, form):
    if n in LIGHT_ADD or ('清淡' in t and not t & {'炸', '甜'} and t & {'素', '海鲜', '禽', '蛋豆'}): return '轻食'
    if n in HEAVY_ADD or ('重口' in t and ('主食' in t or (form != '饼小吃' and t & MEAT and ('炸' in t or ('炖' in t and '慢' in t))))):
        return '很顶饱'
    return '正常'

def people_of(t):
    if '一人' in t: return ['一人']
    if '多人' in t: return ['多人', '请客'] if '慢' in t else ['多人']
    return ['一人', '多人']

def j(xs): return ' '.join(xs) if xs else '-'

out = ['# 标签体系 v2 菜库（AI 初稿，待人工抽查）。字段说明见 tags-v2.md',
       '# 格式：名称|菜系|形式|冷热|汤水|辣度|麻|浓淡|主料|味型|做法|口感|轻重|时间|人数',
       '# 多选用空格分开，没有写 -']
stats = collections.defaultdict(collections.Counter)
for n, region, t in rows:
    heat, form = heat_of(n, t), form_of(n, t)
    rec = {
        '形式': form, '冷热': '凉' if ('凉' in t or n in COLD_FIX) else '热', '汤水': soup_of(n, t),
        '辣度': heat, '麻': '麻' if '麻' in t else '-',
        '浓淡': '清淡' if '清淡' in t else ('重口' if '重口' in t else '适中'),
        '主料': j(main_of(n, t, form)), '味型': j(flavor_of(n, t, heat, form)), '做法': method_of(n, t),
        '口感': j(texture_of(n, t)), '轻重': weight_of(n, t, form),
        '时间': next(x for x in ('快', '中', '慢') if x in t), '人数': j(people_of(t)),
    }
    for k, v in rec.items():
        for part in v.split(): stats[k][part] += 1
    out.append('|'.join([n, region] + list(rec.values())))

open(root / 'dishes_v2.txt', 'w', encoding='utf-8', newline='\n').write('\n'.join(out) + '\n')
print('共', len(rows), '道')
for k, c in stats.items(): print(k, dict(c.most_common()))
print('需要处理：', problems or '无')
