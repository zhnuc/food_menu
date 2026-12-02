"""把 dishes_v2.txt（已校对的 v2 标签）加细成 dishes_v3.csv（标签树 v3，见 tags-v3.md）。
粗层直接沿用 v2；细类靠菜名关键词推，推不出来或推错的用手工表补。
运行后会按维度列出每个值下面有哪些菜，方便逐类检查。"""
import io, sys, csv, pathlib, collections
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
root = pathlib.Path(__file__).parent
has = lambda n, *ks: any(k in n for k in ks)

# ---------------- 读入 ----------------
V2 = ['名称', '菜系', '形式', '冷热', '汤水', '辣度', '麻', '浓淡', '主料', '味型', '做法', '口感', '轻重', '时间', '人数']
v2, order = {}, []
for raw in open(root / 'dishes_v2.txt', encoding='utf-8'):
    raw = raw.rstrip('\n')
    if not raw or raw.startswith('#'): continue
    r = dict(zip(V2, raw.split('|')))
    for k in ('主料', '味型', '口感', '人数'): r[k] = [] if r[k] == '-' else r[k].split()
    v2[r['名称']] = r; order.append(r['名称'])
old = {}
for raw in open(root / 'dishes.txt', encoding='utf-8'):
    if raw.strip() and not raw.startswith('#'):
        n, _, tags = raw.strip().split('|'); old[n] = set(tags.split())
meal_sets = {}
for raw in open(root / 'meals.txt', encoding='utf-8'):
    if ':' in raw and not raw.startswith('#'):
        k, v = raw.split(':', 1); meal_sets[k.strip()] = set(v.split())
common = {}
for raw in open(root / 'common.txt', encoding='utf-8'):
    if ':' in raw and not raw.startswith('#'):
        k, v = raw.split(':', 1)
        for n in v.split(): common[n] = k.strip()

# ---------------- A. 情境 ----------------
def meals_of(n):
    if n in meal_sets['只早餐']: m = ['早餐']
    elif n in meal_sets['早午晚']: m = ['早餐', '午餐', '晚餐']
    elif n in meal_sets['只夜宵']: m = ['夜宵']
    elif n in meal_sets['晚餐夜宵']: m = ['晚餐', '夜宵']
    else: m = ['午餐', '晚餐']
    if n in meal_sets['也算夜宵'] and '夜宵' not in m: m.append('夜宵')
    return m

HARD_AT_HOME = {'北京烤鸭', '烧鹅', '樟茶鸭', '叉烧', '烧烤拼盘', '寿司', '三文鱼刺身', '佛跳墙', '九转大肠', '叫花鸡', '盐焗鸡',
                '德州扒鸡', '臭鳜鱼', '卤煮火烧', '过桥米线', '汽锅鸡', '肠粉', '虾饺', '小笼包', '生煎包', '葱烧海参',
                '长沙臭豆腐', '糯米鸡', '豆皮', '卤味拼盘', '油爆双脆', '烤鸡', '冷吃牛肉', '肉夹馍', '羊肉泡馍', '烤鱼', '天妇罗',
                '锅盔', '烤生蚝', '羊肉串', '泡椒凤爪', '钵钵鸡', '炸串', '烤冷面', '章鱼小丸子', '冷面', '贵阳肠旺面', '披萨', '萝卜糕'}

REGION = {'川': '中餐/川', '湘': '中餐/湘', '粤': '中餐/粤', '苏浙': '中餐/苏浙沪', '鲁': '中餐/鲁', '京津': '中餐/京津',
          '东北': '中餐/东北', '西北': '中餐/西北', '云贵': '中餐/云贵', '闽': '中餐/闽', '徽': '中餐/徽', '赣': '中餐/赣',
          '鄂': '中餐/鄂', '桂': '中餐/桂', '台港': '中餐/台港', '家常': '中餐/家常', '北方': '中餐/北方', '夜宵': '中餐/家常',
          '日': '外国/日', '韩': '外国/韩', '泰': '外国/东南亚', '越': '外国/东南亚', '西': '外国/西'}
REGION_FIX = {'关东煮': '外国/日', '炸鸡': '外国/西', '麻辣小龙虾': '中餐/鄂'}

# ---------------- B1. 形式 → 品类 ----------------
WESTERN = {'汉堡': '汉堡热狗', '热狗': '汉堡热狗', '披萨': '披萨', '三明治': '三明治卷饼', '煎蛋火腿三明治': '三明治卷饼',
           '鸡肉卷': '三明治卷饼', '墨西哥卷饼': '三明治卷饼', '牛排': '西式主菜', '烤鸡': '西式主菜', '黑椒牛仔骨': '西式主菜',
           '香煎三文鱼': '西式主菜', '烤蔬菜': '西式主菜', '烤土豆': '西式主菜', '土豆泥': '西式主菜'}
LIGHT = {'蔬菜沙拉': '沙拉', '鸡胸沙拉': '沙拉', '凯撒沙拉': '沙拉', '金枪鱼沙拉': '沙拉', '酸奶水果碗': '沙拉',
         '三文鱼刺身': '生食冷盘', '越南春卷': '生食冷盘'}
SOUP_DISH = {'腌笃鲜', '佛跳墙', '肉骨茶', '汽锅鸡'}
NOODLE_FIX = {'羊肉泡馍': '汤面', '冷面': '日韩面', '日式拉面': '日韩面', '乌冬面': '日韩面', '凉皮': '凉面凉皮',
              '川北凉粉': '凉面凉皮', '凉面': '凉面凉皮', '麻酱凉面': '凉面凉皮', '酸辣粉': '粉丝粉条', '肥肠粉': '粉丝粉条',
              '鸭血粉丝汤': '粉丝粉条', '肠粉': '米粉河粉'}
RICE_FIX = {'寿司': '饭团寿司', '饭团': '饭团寿司', '紫菜包饭': '饭团寿司', '粢饭团': '饭团寿司', '石锅拌饭': '拌饭',
            '亲子丼': '丼饭咖喱饭', '肥牛饭': '丼饭咖喱饭', '猪排饭': '丼饭咖喱饭', '蛋包饭': '丼饭咖喱饭',
            '芝士焗饭': '焗饭烩饭', '海鲜烩饭': '焗饭烩饭', '广式煲仔饭': '焖饭煲仔饭', '排骨焖饭': '焖饭煲仔饭',
            '咸肉菜饭': '焖饭煲仔饭', '糯米鸡': '焖饭煲仔饭'}
SNACK = {
    '饼': '煎饼果子 鸡蛋灌饼 手抓饼 葱花饼 锅盔 肉夹馍 牛肉馅饼 韭菜盒子 蔬菜鸡蛋饼 鸡蛋饼 大阪烧',
    '早点': '豆浆 咸豆浆 豆腐脑 油条 豆浆油条 煮鸡蛋 茶叶蛋 培根煎蛋 烤吐司 牛油果吐司',
    '炸物': '炸鸡 盐酥鸡 香酥鸡柳 炸鸡排 爆米花鸡 韩式炸鸡 炸薯条 长沙臭豆腐 炸鱼薯条 天妇罗 炸串',
    '烧烤串': '烧烤拼盘 羊肉串 烤生蚝 烤鸡翅 烤茄子 烤玉米 锡纸金针菇 烤肠 烤豆腐',
    '卤味': '卤味拼盘 卤鸭脖 卤鸭翅 泡椒凤爪 冷吃牛肉 钵钵鸡',
    '夜宵海鲜': '麻辣小龙虾 炒田螺 炒花甲',
    '其他小吃': '炒年糕 炒饵块 萝卜糕 豆皮 章鱼小丸子 烤冷面 烤红薯 焗红薯 拔丝红薯 豉汁凤爪 蚵仔煎 卤煮火烧',
}
SNACK = {n: k for k, v in SNACK.items() for n in v.split()}
POT = {'火锅': '火锅 菌菇火锅 涮羊肉 羊蝎子', '麻辣烫冒菜串串': '麻辣烫 冒菜 串串香 麻辣拌', '香锅干锅': '麻辣香锅',
       '汤锅': '部队锅 寿喜烧 关东煮'}
POT = {n: k for k, v in POT.items() for n in v.split()}

DRY_POT = {'干锅花菜', '干锅鸡', '干锅土豆片'}   # 干锅端上来是一锅，和香锅归一类
def form_of(n, r):
    f = r['形式']
    if n in DRY_POT: return '锅类/香锅干锅'
    if n in WESTERN: return '西式/' + WESTERN[n]
    if n in LIGHT: return '轻食沙拉/' + LIGHT[n]
    if f == '配饭的菜':
        if n in SOUP_DISH or (has(n, '汤', '羹') and '酸汤' not in n): return '配饭的菜/汤羹'
        return '配饭的菜/凉菜' if r['冷热'] == '凉' else '配饭的菜/热菜'
    if f == '面粉':
        if n in NOODLE_FIX: d = NOODLE_FIX[n]
        elif '意面' in n: d = '意面'
        elif '米线' in n: d = '米线'
        elif has(n, '米粉', '河粉', '牛河', '螺蛳粉', '牛肉粉', '羊肉粉'): d = '米粉河粉'
        elif r['汤水'] == '汤为主': d = '汤面'
        elif '炒' in n: d = '炒面'
        else: d = '拌面'
        return '面粉/' + d
    if f == '饭类':
        d = RICE_FIX.get(n) or ('丼饭咖喱饭' if '咖喱' in n else '炒饭' if '炒饭' in n else '盖饭')
        return '饭类/' + d
    if f == '饺包馄饨':
        if has(n, '汤圆', '圆子'): d = '汤圆'
        elif has(n, '馄饨', '抄手'): d = '馄饨抄手'
        elif has(n, '烧麦', '小笼'): d = '烧麦小笼'
        elif has(n, '饺', '锅贴'): d = '饺子'
        else: d = '包子'
        return '饺包馄饨/' + d
    if f == '粥': return '粥/' + ('甜粥' if '甜' in r['味型'] else '咸粥')
    if f == '饼小吃': return '饼小吃/' + SNACK[n]
    if f == '锅类': return '锅类/' + POT[n]
    raise ValueError(n)

# ---------------- B3. 辣型 ----------------
SPICY_FIX = {'宫保鸡丁': '香辣', '宫保鸡丁盖饭': '香辣', '泡椒凤爪': '酸辣'}
def spicy_type(n, r):
    if r['辣度'] == '不辣': return '无'
    if n in SPICY_FIX: return SPICY_FIX[n]
    if r['麻'] == '麻': return '麻辣'
    if has(n, '剁椒', '小米辣', '泡椒'): return '鲜辣'
    if has(n, '泡菜', '辣白菜'): return '酸辣'
    if r['菜系'] == '韩' or '韩式' in n: return '甜辣'
    if has(n, '孜然', '胡辣', '羊肉串', '烧烤', '炸串'): return '孜然胡椒辣'
    if '酸' in r['味型']: return '酸辣'
    return '香辣'

# ---------------- B4. 主料 ----------------
OFFAL = ('肥肠', '大肠', '腰花', '爆肚', '双脆', '肠旺', '卤煮', '肺片', '鸡杂', '毛血旺', '鸭血', '杀猪菜', '血鸭')
PORK_FIX = {'锅包肉': '猪/瘦肉里脊', '茭白肉丝': '猪/瘦肉里脊', '叉烧': '猪/瘦肉里脊', '腌笃鲜': '猪/腊肉香肠培根',
            '韩式烤肉': '猪/五花', '大阪烧': '猪/五花', '日式拉面': '猪/五花', '扬州炒饭': '猪/腊肉香肠培根',
            '炒年糕': '猪/瘦肉里脊', '豆皮': '猪/瘦肉里脊', '东北乱炖': '猪/排骨'}
PORK_MIX = {'麻辣烫', '火锅', '冒菜', '串串香', '麻辣香锅', '烧烤拼盘', '卤味拼盘', '炸串', '关东煮', '佛跳墙', '乌冬面', '螺蛳粉'}
OFFAL_ONLY = {'九转大肠', '爆炒腰花', '油爆双脆', '肥肠粉', '卤煮火烧', '贵阳肠旺面', '爆肚', '酸辣鸡杂', '鸭血粉丝汤'}
def pork(n):
    if n in PORK_FIX: return PORK_FIX[n]
    if n in PORK_MIX: return '猪'
    if has(n, '五花', '红烧肉', '东坡肉', '回锅肉', '扣肉', '粉蒸肉', '蒜泥白肉', '酸菜白肉', '烧肉', '炖粉条', '杀猪菜', '肉夹馍', '卤肉饭'): return '猪/五花'
    if has(n, '排骨', '骨架', '肉骨茶', '瓦罐汤'): return '猪/排骨'
    if has(n, '肘', '蹄', '猪脚'): return '猪/蹄肘'
    if has(n, '腊', '香肠', '培根', '火腿', '咸肉', '热狗', '烤肠', '煲仔饭', '披萨', '糯米鸡', '粢饭团', '萝卜糕', '豆皮',
           '芝士焗饭', '蛋包饭', '炒饵块', '炒年糕', '紫菜包饭', '三明治', '部队锅'): return '猪/腊肉香肠培根'
    if has(n, '肉末', '丸', '狮子头', '蚂蚁上树', '饺', '包', '馄饨', '抄手', '烧麦', '担担面', '炸酱面', '酿', '臊子面', '锅贴',
           '小笼', '生煎', '麻婆', '肉末', '粉丝煲', '豆腐煲', '云吞', '肠粉', '小面', '肉酱', '打卤面', '辣肉面', '泡菜炒饭'): return '猪/肉末'
    if has(n, '肉丝', '肉片', '里脊', '小炒肉', '肉段', '锅包肉', '咕噜肉', '小酥肉', '猪排', '排条', '木须肉', '炒肉', '茭白',
           '腰花', '双脆', '肉末', '白肉', '酸菜白肉', '炒面', '炒米粉', '扬州炒饭', '肉丝面', '肉骨', '酸辣汤', '冬瓜炖肉',
           '豆角烧肉', '笋干', '烧烤', '炸串', '日式拉面', '乌冬', '关东煮', '过桥米线', '麻辣烫', '冒菜', '串串', '香锅',
           '火锅', '卤味', '佛跳墙', '东北乱炖', '腊味', '泡菜五花', '辣白菜', '日式炒面', '沙茶面', '桂林米粉', '螺蛳粉',
           '云南小锅米线', '贵阳肠旺面', '肥肠粉', '卤煮', '九转大肠', '毛血旺', '艇仔粥', '皮蛋瘦肉粥', '鱼香', '榨菜', '豆腐丸子',
           '干锅', '麻婆茄子', '肉末茄子', '香干炒肉', '酸豆角', '蒜苔炒肉', '芹菜炒肉', '莴笋炒肉', '青椒肉丝', '雪菜肉丝',
           '辣肉', '蛋饺'):
        return '猪/瘦肉里脊'
    return '猪'
def beef(n):
    if '牛腩' in n: return '牛/牛腩'
    if has(n, '肥牛', '寿喜烧'): return '牛/肥牛'
    return '牛/牛肉'
def poultry(n):
    if '鹅' in n: return '鸡鸭/鹅'
    if '鸭' in n and '鸭血粉丝' not in n: return '鸡鸭/鸭'
    if '鸭血粉丝' in n: return '鸡鸭/鸭'
    if has(n, '翅', '凤爪', '爪'): return '鸡鸭/鸡翅鸡爪'
    return '鸡鸭/鸡肉'
SHELL_FIX = {'火锅': ['虾'], '麻辣香锅': ['虾'], '烧烤拼盘': ['其他海鲜'], '肠粉': ['虾'], '云吞面': ['虾'], '扬州炒饭': ['虾'],
             '佛跳墙': ['其他海鲜'], '沙茶面': ['虾'], '海鲜粥': ['虾'], '海鲜烩饭': ['虾', '贝螺'], '天妇罗': ['虾'],
             '越南春卷': ['虾'], '泰式炒河粉': ['虾'], '冬阴功汤': ['虾'], '章鱼小丸子': ['其他海鲜'], '葱烧海参': ['其他海鲜'],
             '蚵仔煎': ['贝螺']}
def shellfish(n):
    if n in SHELL_FIX: return SHELL_FIX[n]
    s = []
    if '虾' in n: s.append('虾')
    if '蟹' in n: s.append('蟹')
    if has(n, '贝', '蛤', '蚝', '蚵', '螺', '花甲'): s.append('贝螺')
    return s or ['其他海鲜']
def fish(n):
    if has(n, '鱼丸', '鱼片', '艇仔粥'): return '鱼/鱼丸鱼片'
    if has(n, '黄鱼', '带鱼', '三文鱼', '金枪鱼', '寿司', '炸鱼薯条'): return '鱼/海鱼'
    return '鱼/河鱼'
VEG = {
    '叶菜': ('菜心', '生菜', '菠菜', '空心菜', '油菜', '白菜', '娃娃菜', '包菜', '莲白', '油麦菜', '豌豆苗', '时蔬', '荠菜', '韭菜',
           '芹菜', '西兰花', '花菜', '蒜苔', '蒜苗'),  # "辣白菜"是腌菜，下面单独排除
    '瓜茄类': ('番茄', '西红柿', '茄子', '黄瓜', '南瓜', '冬瓜', '西葫芦', '苦瓜', '丝瓜', '青椒', '尖椒', '彩椒', '秋葵'),
    '根茎薯类': ('土豆', '红薯', '山药', '藕', '萝卜', '笋', '芋头', '玉米', '莴笋', '洋葱', '茭白', '芦笋', '薯条', '栗子'),
    '菌菇': ('香菇', '蘑菇', '菌', '金针菇', '杏鲍菇'),
    '豆角豆芽': ('豆角', '四季豆', '荷兰豆', '豆芽'),
    '海带紫菜木耳': ('海带', '紫菜', '木耳'),
    '腌菜': ('酸菜', '雪菜', '梅干菜', '榨菜', '泡菜', '辣白菜', '外婆菜', '菜脯', '酸豆角', '咸菜'),
}
VEG_FIX = {'地三鲜': ['瓜茄类', '根茎薯类'], '清炒时蔬': ['叶菜'], '炒三丝': ['根茎薯类'], '麻辣拌': ['叶菜'], '烤蔬菜': ['瓜茄类'],
           '蔬菜沙拉': ['叶菜'], '蔬菜粥': ['叶菜'], '菜包子': ['叶菜'], '木须肉': ['海带紫菜木耳'], '蔬菜鸡蛋饼': ['叶菜'],
           '螺蛳粉': ['腌菜'], '茄汁大虾': [], '萝卜糕': ['根茎薯类'], '冒菜': ['叶菜'], '东北乱炖': ['根茎薯类', '瓜茄类'],
           '油焖笋': ['根茎薯类'], '咸蛋黄焗南瓜': ['瓜茄类'], '青椒酿肉': ['瓜茄类'], '虎皮青椒': ['瓜茄类'], '凉拌粉丝': [],
           '酸奶水果碗': [], '凉拌折耳根': ['根茎薯类']}
def veg(n):
    if n in VEG_FIX: return ['蔬菜/' + x for x in VEG_FIX[n]]
    out = []
    for k, ws in VEG.items():
        hit = [w for w in ws if w in n]
        if k == '瓜茄类' and hit == ['茄子'] and '番茄' in n: hit = []
        if k == '叶菜' and hit == ['白菜'] and '辣白菜' in n: hit = []
        if hit: out.append('蔬菜/' + k)
    return out
def mains(n, r, t):
    s = []
    for m in r['主料']:
        if n in OFFAL_ONLY and m in ('猪', '牛', '鸡鸭'): continue
        if m == '猪': s.append(pork(n))
        elif m == '牛': s.append(beef(n))
        elif m == '羊': s.append('羊')
        elif m == '鸡鸭': s.append(poultry(n))
        elif m == '鱼': s.append(fish(n))
        elif m == '虾蟹贝': s += shellfish(n)
        elif m == '蛋': s.append('蛋/皮蛋咸蛋' if has(n, '皮蛋', '咸蛋') else '蛋/鸡蛋')
        elif m == '豆腐':
            if has(n, '豆浆', '豆腐脑'): s.append('豆制品/豆浆豆花')
            elif has(n, '香干', '干豆腐', '豆腐皮', '腐竹') or n == '螺蛳粉': s.append('豆制品/豆干腐竹豆皮')
            else: s.append('豆制品/豆腐')
    if has(n, *OFFAL): s.append('内脏')
    s += [x for x in veg(n) if x not in s]
    return s or ['无']

STAPLE_FIX = {'冷面': '杂粮', '川北凉粉': '淀粉粉条', '凉皮': '小麦面', '糯米鸡': '糯米', '粢饭团': '糯米', '豆皮': '糯米',
              '炒年糕': '米', '炒饵块': '米', '萝卜糕': '米', '油条': '小麦面', '豆浆油条': '小麦面', '烤吐司': '小麦面',
              '牛油果吐司': '小麦面', '章鱼小丸子': '小麦面', '大阪烧': '小麦面', '烤冷面': '小麦面', '卤煮火烧': '小麦面',
              '天妇罗': '无', '烤红薯': '无', '焗红薯': '无', '拔丝红薯': '无'}
def staple(n, form):
    if n in STAPLE_FIX: return STAPLE_FIX[n]
    top, d = form.split('/')
    if top == '面粉':
        return {'米线': '米粉米线', '米粉河粉': '米粉米线', '粉丝粉条': '淀粉粉条'}.get(d, '小麦面')
    if top == '饭类': return '米'
    if top == '粥': return '杂粮' if has(n, '小米', '八宝', '红豆', '燕麦') else '米'
    if top == '饺包馄饨': return '糯米' if d == '汤圆' else '小麦面'
    if form in ('饼小吃/饼', '西式/汉堡热狗', '西式/披萨', '西式/三明治卷饼'): return '小麦面'
    if has(n, '粉丝', '粉条'): return '淀粉粉条'
    return '无'

# ---------------- B5. 味型 ----------------
DOUBAN = {'豆瓣鱼', '回锅肉', '麻婆豆腐', '水煮牛肉', '水煮鱼', '水煮肉片', '麻婆茄子'}
TIANMIAN = {'京酱肉丝', '炸酱面', '北京烤鸭'}
def flavors(n, r):
    v, out = r['味型'], []
    sour, sweet = '酸' in v, '甜' in v
    if sour and not sweet and has(n, '番茄', '西红柿', '罗宋'): sweet = True
    if sour and sweet: out.append('酸甜/茄汁' if has(n, '番茄', '西红柿', '茄汁') else '酸甜/糖醋')
    elif sour:
        if '柠檬' in n: out.append('酸/柠檬')
        elif has(n, '酸菜', '酸豆角', '泡菜', '辣白菜', '螺蛳粉'): out.append('酸/酸菜')
        elif has(n, '酸汤', '冬阴功'): out.append('酸/酸汤')
        else: out.append('酸/醋酸')
    elif sweet: out.append('甜')
    if (has(n, '卤', '酱肘', '酱骨', '扒鸡', '茶叶蛋', '豉油鸡') and '打卤' not in n): out.append('酱香/卤')
    elif n in DOUBAN: out.append('酱香/豆瓣酱')
    elif n in TIANMIAN: out.append('酱香/甜面酱')
    elif '酱香' in v: out.append('酱香/红烧')
    if '蒜' in n: out.append('香料/蒜香')
    if '葱' in n.replace('洋葱', ''): out.append('香料/葱香')
    if '椒盐' in n: out.append('香料/椒盐')
    if has(n, '孜然', '羊肉串', '烧烤拼盘'): out.append('香料/孜然')
    if '咖喱' in n: out.append('香料/咖喱')
    if '黑椒' in n: out.append('香料/黑椒')
    if '沙茶' in n: out.append('香料/沙茶')
    if has(n, '奶油', '奶黄', '牛奶', '浓汤'): out.append('奶香/奶油')
    if has(n, '芝士', '披萨', '凯撒'): out.append('奶香/芝士')
    if has(n, '腊', '香肠', '培根', '樟茶', '咸肉', '煲仔饭', '火腿', '腌笃鲜', '萝卜糕'): out.append('特殊风味/腊味烟熏')
    if has(n, '臭', '螺蛳粉'): out.append('特殊风味/发酵臭')
    if has(n, '泡菜', '辣白菜', '部队锅'): out.append('特殊风味/泡菜')
    if '鲜' in v: out.append('咸鲜/清鲜')
    if not out: out.append('咸鲜/咸鲜')
    return out

# ---------------- B6. 做法 ----------------
RAW = {'寿司', '三文鱼刺身', '蔬菜沙拉', '鸡胸沙拉', '凯撒沙拉', '金枪鱼沙拉', '酸奶水果碗', '越南春卷', '三明治'}
PAN = ('煎', '锅贴', '蚵仔', '饼', '大阪烧', '铁板', '家常豆腐', '萝卜糕', '牛排', '牛仔骨', '照烧', '虎皮青椒', '豆皮', '韭菜盒子',
       '烤冷面', '培根')
METHOD_FIX = {'毛血旺': '蒸煮/水煮', '酸菜鱼': '蒸煮/水煮', '西湖醋鱼': '蒸煮/煮', '手抓羊肉': '蒸煮/煮', '豉油鸡': '炖焖卤/卤',
              '茶叶蛋': '炖焖卤/卤', '海鲜烩饭': '炖焖卤/焖', '汉堡': '炸烤煎/煎', '热狗': '炸烤煎/烧烤',
              '锡纸金针菇': '炸烤煎/烧烤', '肥牛金针菇卷': '炸烤煎/煎', '蛋饺': '炸烤煎/煎', '广式煲仔饭': '炖焖卤/煲'}
def method_of(n, r, t, form):
    m = r['做法']
    if n in RAW: return '生食'
    if n in METHOD_FIX: return METHOD_FIX[n]
    if '咖喱' in n: return '炖焖卤/炖'
    if m == '-': return '蒸煮/煮'
    if m == '炒': return '炒/干煸' if '干煸' in n else '炒/爆炒小炒'
    if m == '炖焖卤':
        if has(n, '卤', '酱肘', '酱骨', '扒鸡'): return '炖焖卤/卤'
        if '煲' in n: return '炖焖卤/煲'
        if '焖' in n: return '炖焖卤/焖'
        if r['汤水'] == '汤为主' or has(n, '炖', '汤', '笃'): return '炖焖卤/炖'
        return '炖焖卤/红烧'
    if m == '蒸煮':
        if '蒸' in t: return '蒸煮/清蒸'
        if has(n, '白灼', '白切', '葱油鸡', '姜葱鸡'): return '蒸煮/白灼'
        if '水煮' in n: return '蒸煮/水煮'
        if form in ('锅类/火锅', '锅类/麻辣烫冒菜串串') or has(n, '涮', '爆肚'): return '蒸煮/涮'
        return '蒸煮/煮'
    if m == '炸烤煎':
        if '炸' in n: return '炸烤煎/油炸'
        if has(n, '焗', '芝士', '披萨'): return '炸烤煎/焗烤'
        if has(n, *PAN): return '炸烤煎/煎'
        if has(n, '烤', '烧烤', '串', '叉烧', '烧鹅', '樟茶鸭', '叫花鸡', '锅盔', '吐司', '肉夹馍'): return '炸烤煎/烧烤'
        return '炸烤煎/油炸'
    if m == '凉拌': return '凉拌'
    raise ValueError(n)

# ---------------- B7. 口感 ----------------
CRISP = {'拍黄瓜', '黄瓜炒蛋', '清炒藕片', '炒藕丁', '酸辣藕丁', '爆炒腰花', '油爆双脆', '爆肚', '酸辣土豆丝', '青椒土豆丝',
         '凉拌土豆丝', '凉拌木耳', '木耳炒蛋', '凉拌海带丝', '炒豆芽', '芹菜炒肉', '芹菜炒香干', '莴笋炒肉', '手撕包菜',
         '炝炒莲白', '清炒荷兰豆', '炒三丝', '凉拌折耳根', '清炒芦笋', '茭白肉丝', '蒜苔炒肉', '炒山药', '蒜蓉炒菜心',
         '白灼菜心', '醋溜白菜'}
CRISP_ONLY = {'爆肚', '爆炒腰花'}   # 原来算"有嚼劲"，其实是爽脆
Q_BOUNCY = {'冷面', '凉皮', '酸辣粉', '肥肠粉', '螺蛳粉', '炒年糕', '炒饵块', '烤冷面', '乌冬面', '麻辣小龙虾', '口味虾'}
Q_ADD = {'白灼虾', '清炒虾仁', '龙井虾仁', '腰果虾仁', '西兰花炒虾仁', '鱼丸汤', '烤肠', '凉拌豆腐皮'}
SOFT_GLUTINOUS = ('粥', '汤圆', '圆子', '糯', '红薯', '南瓜', '芋头', '土豆泥', '山药', '包子', '豆沙包', '奶黄包', '花卷')
SOFT_STEWED = ('红烧肉', '东坡', '肘', '蹄', '狮子头', '扣肉', '粉蒸', '牛腩', '茄子')
def textures(n, r, method):
    v, out = r['口感'], []
    if '软嫩' in v:
        if has(n, *SOFT_GLUTINOUS): out.append('软嫩/软糯')
        elif '豆腐皮' in n: pass
        elif has(n, *SOFT_STEWED) or (method.startswith('炖焖卤') and r['时间'] == '慢'): out.append('软嫩/软烂')
        else: out.append('软嫩/嫩滑')
    if '酥脆' in v: out.append('脆/酥脆')
    if n in CRISP: out.append('脆/爽脆')
    if n in Q_ADD: out.append('有嚼劲/Q弹')
    if '有嚼劲' in v and n not in CRISP_ONLY:
        if n in Q_BOUNCY: out.append('有嚼劲/Q弹')
        elif r['形式'] == '面粉': out.append('有嚼劲/筋道')
        else: out.append('有嚼劲/耐嚼')
    return out or ['普通']

# ---------------- B8. 吃起来 ----------------
OILY = ('油泼', '红油', '水煮', '干锅', '香锅', '干煸', '油焖', '油爆', '毛血旺', '冒菜', '串串', '地三鲜', '烧茄子', '火锅',
        '红烧肉', '东坡', '扣肉', '肘', '蹄髈')
OIL_FIX = {'粉蒸肉': '正常', '腊味合蒸': '正常', '广式煲仔饭': '正常', '豉汁凤爪': '正常', '粢饭团': '正常', '糯米鸡': '正常',
           '麻酱凉面': '正常', '豉汁蒸排骨': '正常', '菌菇火锅': '少油'}
def oil_of(n, r, method, form):
    if n in OIL_FIX: return OIL_FIX[n]
    if method == '炸烤煎/油炸' or has(n, *OILY): return '多油'
    if r['浓淡'] == '清淡' or method in ('蒸煮/清蒸', '蒸煮/白灼', '生食') or form.startswith('粥'): return '少油'
    if method == '凉拌' and r['辣度'] == '不辣': return '少油'
    return '正常'

PEEL = {'白灼虾', '油爆虾', '口味虾', '麻辣小龙虾', '椒盐虾', '香辣虾', '油焖大虾', '蒜蓉开背虾', '蒜蓉蒸虾', '蒜蓉粉丝蒸虾',
        '茄汁大虾', '蒜香虾', '清蒸大闸蟹', '葱姜炒蟹', '炒田螺', '炒花甲', '辣炒蛤蜊', '蛤蜊豆腐汤'}
BONE = {'糖醋排骨', '豉汁蒸排骨', '红烧排骨', '土豆烧排骨', '蒜香排骨', '莲藕排骨汤', '冬瓜排骨汤', '玉米排骨汤', '海带排骨汤',
        '山药排骨汤', '排骨藕汤', '排骨面', '排骨焖饭', '肉骨茶', '可乐鸡翅', '蒜香鸡翅', '香辣鸡翅', '烤鸡翅', '干煸鸡翅',
        '空气炸锅鸡翅', '泡椒凤爪', '豉汁凤爪', '卤鸭脖', '卤鸭翅', '红烧猪蹄', '猪脚姜', '冰糖蹄髈', '羊蝎子', '酱骨架',
        '辣子鸡', '大盘鸡', '白切鸡', '葱油鸡', '豉油鸡', '姜葱鸡', '盐焗鸡', '德州扒鸡', '叫花鸡', '烧鹅', '樟茶鸭', '啤酒鸭',
        '柠檬鸭', '永州血鸭', '干锅鸡', '小鸡炖蘑菇', '土豆炖鸡', '栗子烧鸡', '芋头烧鸡', '三杯鸡', '卤味拼盘', '手抓羊肉',
        '炸鸡', '韩式炸鸡', '烤鸡', '乌鸡汤', '冬瓜薏米老鸭汤', '汽锅鸡', '干煸鸡', '黑椒牛仔骨'}
SPINE = {'清蒸鲈鱼', '清蒸鱼', '红烧鱼', '红烧鲫鱼', '红烧带鱼', '糖醋带鱼', '红烧小黄鱼', '糖醋鲤鱼', '西湖醋鱼', '剁椒鱼头',
         '鱼头豆腐汤', '鲫鱼豆腐汤', '萝卜丝鲫鱼汤', '臭鳜鱼', '豆瓣鱼', '烤鱼', '雪菜黄鱼', '酸汤鱼'}
def effort_of(n):
    e = [k for k, s in (('剥壳', PEEL), ('啃骨', BONE), ('吐刺', SPINE)) if n in s]
    return e or ['否']
def avoid_of(n, main, flav, effort):
    a = []
    if '内脏' in main: a.append('内脏')
    if n in ('寿司', '三文鱼刺身'): a.append('生食')
    if '特殊风味/发酵臭' in flav: a.append('发酵臭')
    if '羊' in main and '羊' in n: a.append('羊膻')
    if set(effort) & {'啃骨', '吐刺'}: a.append('带骨带刺')
    return a or ['无']

# ---------------- 配饭的菜再分：照中餐馆菜单，先分荤、素、海鲜，荤菜再按做法 ----------------
# 全部由主料和做法推出来，不单独手标
MEAT_TOP = ('猪', '牛', '羊', '鸡鸭', '内脏', '其他肉')
SEA_TOP = ('鱼', '虾', '蟹', '贝螺', '其他海鲜')
MEAT_BY_METHOD = {'炒': '荤·炒', '炖焖卤': '荤·炖烧', '炸烤煎': '荤·炸烤', '蒸煮': '荤·蒸煮'}
def refine_dish(form, main, method):
    if form != '配饭的菜/热菜': return form
    tops = {m.split('/')[0] for m in main}
    if tops & set(MEAT_TOP): return '配饭的菜/' + MEAT_BY_METHOD[method.split('/')[0]]
    if tops & set(SEA_TOP): return '配饭的菜/鱼虾海鲜'
    return '配饭的菜/素菜'

# ---------------- 生成 ----------------
COLS = ['名称', '菜系', '餐别', '做饭时间', '在家能做', '形式', '冷热', '汤水', '浓淡', '辣度', '辣型', '主料', '主食原料',
        '味型', '做法', '口感', '轻重', '油量', '吃着费劲', '忌口', '常见度', '下饭']
rows = []
for n in order:
    r, t = v2[n], old[n]
    form = form_of(n, r)
    method = method_of(n, r, t, form)
    main = mains(n, r, t)
    flav = flavors(n, r)
    effort = effort_of(n)
    rows.append({
        '名称': n, '菜系': REGION_FIX.get(n) or REGION[r['菜系']], '餐别': ' '.join(meals_of(n)),
        '做饭时间': r['时间'], '在家能做': '难' if n in HARD_AT_HOME else '能', '形式': refine_dish(form, main, method), '冷热': r['冷热'],
        '汤水': r['汤水'], '浓淡': r['浓淡'], '辣度': r['辣度'], '辣型': spicy_type(n, r), '主料': ' '.join(main),
        '主食原料': staple(n, form), '味型': ' '.join(flav), '做法': method, '口感': ' '.join(textures(n, r, method)),
        '轻重': r['轻重'], '油量': oil_of(n, r, method, form), '吃着费劲': ' '.join(effort),
        '忌口': ' '.join(avoid_of(n, main, flav, effort)), '常见度': common.get(n, '中'),
        # "下饭"只对配饭的菜和锅类有意义，其他（比如卤肉饭本身就是饭）一律记"否"
        '下饭': '是' if '下饭' in t and form.split('/')[0] in ('配饭的菜', '锅类') else '否',
    })

# 名单里写错的菜名会悄悄失效，先查一遍
named = set(HARD_AT_HOME) | set(WESTERN) | set(LIGHT) | SOUP_DISH | set(NOODLE_FIX) | set(RICE_FIX) | set(SNACK) | set(POT) \
    | set(SPICY_FIX) | set(SHELL_FIX) | set(VEG_FIX) | set(STAPLE_FIX) | DOUBAN | TIANMIAN | RAW | CRISP | Q_BOUNCY | PEEL \
    | BONE | SPINE | set(REGION_FIX) | set(PORK_FIX) | PORK_MIX | OFFAL_ONLY | set(METHOD_FIX) | Q_ADD | set(OIL_FIX) | DRY_POT
typos = sorted(named - set(order))
assert not typos, f'名单里有菜库没有的菜：{typos}'
for row in rows:
    for c in COLS: assert row[c], (row['名称'], c)

# ---------------- 补充菜：外面常吃的品类，手工逐道标在 dishes_v3_extra.csv ----------------
# 每个值都必须是标签树里有的（以原菜库已用到的值为准，加上这次新开的两个）
EXTRA_ALLOWED = {'主料': {'其他肉'}}
SINGLE = {'菜系', '简单丰盛', '做饭时间', '在家能做', '形式', '冷热', '汤水', '浓淡', '辣度', '辣型', '主食原料', '做法', '轻重', '油量', '常见度', '下饭'}
allowed = {c: {v for row in rows for v in row[c].split()} | EXTRA_ALLOWED.get(c, set()) for c in COLS[1:]}
seen = {row['名称'] for row in rows}
extra_count = 0
for line, ex in enumerate(csv.DictReader(open(root / 'dishes_v3_extra.csv', encoding='utf-8-sig')), 2):
    assert list(ex) == COLS and None not in ex.values(), f'dishes_v3_extra.csv 第 {line} 行列数不对'
    assert ex['名称'] not in seen, f"{ex['名称']} 重复"
    seen.add(ex['名称'])
    for c in COLS[1:]:
        vals = ex[c].split()
        assert vals, f"{ex['名称']}: {c} 是空的"
        assert c not in SINGLE or len(vals) == 1, f"{ex['名称']}: {c} 只能有一个值"
        bad = [v for v in vals if v not in allowed[c]]
        assert not bad, f"{ex['名称']}: {c} 有标签树里没有的值 {bad}"
        if len(vals) > 1: assert '无' not in vals and '否' not in vals and '普通' not in vals, f"{ex['名称']}: {c} 无/否/普通 不能和别的值并列"
    rows.append(dict(ex)); extra_count += 1

# ---------------- 简单 / 丰盛（2026-11-11 加，替掉"人数"）----------------
# 丰盛看的是做法费不费工夫、食材贵不贵，和几个人吃无关。简单 = 好做的家常菜，或者餐馆里常见的菜、面、粉
FANCY_ADD = {'水煮鱼', '酸菜鱼', '烤鱼', '剁椒鱼头', '毛血旺', '麻辣小龙虾', '蒜蓉小龙虾', '十三香小龙虾', '口味虾', '油焖大虾',
             '椒盐虾', '香辣虾', '白灼虾', '蒜蓉开背虾', '蒜蓉粉丝蒸扇贝', '烧烤拼盘', '卤味拼盘', '潮汕卤鹅', '白切鸡', '盐焗鸡',
             '辣子鸡', '大盘鸡', '九转大肠', '汽锅鸡', '腌笃鲜', '佛跳墙', '西湖醋鱼', '糖醋鲤鱼', '臭鳜鱼', '清蒸鲈鱼', '红烧鱼',
             '清蒸鱼', '豆瓣鱼', '酸汤鱼', '海鲜丼', '三文鱼刺身', '烤生蚝', '油爆双脆', '樟茶鸭', '叉烧', '烧鹅', '北京烤鸭',
             '烤鸡', '韩式烤肉', '锅包肉', '糖醋排骨', '啤酒鸭', '柠檬鸭', '三杯鸡', '水煮牛肉', '水煮肉片'}
SIMPLE_FIX = {'加州卷', '烤鱿鱼', '章鱼小丸子', '海鲜披萨', '土豆泥', '烤蔬菜', '烤土豆', '麻辣烫', '冒菜', '串串香', '麻辣拌',
              '骨汤麻辣烫', '冷锅串串', '鳗鱼饭', '蟹粉豆腐', '关东煮', '干锅花菜', '干锅土豆片'}
def fancy_of(row):
    n, form, mains = row['名称'], row['形式'], row['主料'].split()
    if n in SIMPLE_FIX: return '简单'
    if n in FANCY_ADD: return '丰盛'
    top = form.split('/')[0]
    if top == '锅类': return '丰盛'
    if form == '西式/西式主菜': return '丰盛'
    if any(m.split('/')[0] in ('蟹', '其他海鲜') for m in mains): return '丰盛'
    if top == '配饭的菜' and form not in ('配饭的菜/汤羹', '配饭的菜/凉菜', '配饭的菜/素菜') and row['做饭时间'] == '慢': return '丰盛'
    return '简单'
fancy_named = (FANCY_ADD | SIMPLE_FIX) - {r['名称'] for r in rows}
assert not fancy_named, f'简单丰盛名单里有菜库没有的菜：{sorted(fancy_named)}'
COLS.insert(COLS.index('形式'), '简单丰盛')
for row in rows: row['简单丰盛'] = fancy_of(row)

with open(root / 'dishes_v3.csv', 'w', encoding='utf-8-sig', newline='') as f:
    w = csv.DictWriter(f, COLS); w.writeheader(); w.writerows(rows)

if '--list' in sys.argv:
    for c in COLS[1:]:
        if c in ('常见度',): continue
        groups = collections.defaultdict(list)
        for row in rows:
            for v in row[c].split(): groups[v].append(row['名称'])
        print(f'\n===== {c} =====')
        for v, ns in sorted(groups.items(), key=lambda x: -len(x[1])):
            print(f'{v}（{len(ns)}）：' + ' '.join(ns) if len(ns) <= 60 or '--full' in sys.argv else f'{v}（{len(ns)}）')
print('共', len(rows), f'道（其中补充 {extra_count} 道），已写入 dishes_v3.csv')
