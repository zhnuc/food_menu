// 「今天吃什么」选菜引擎，按 algorithm.md 第十六、十七节实现（P1：带把握的线性偏好模型 + 跨次记忆）。
// 三层：硬条件先筛 → 每个标签一个"估计值 m + 不确定程度 v"给菜排序 → 规则决定下一轮出什么、问不问。
// 分数怎么改：选中的菜比没选的多出来的标签加分，少的减分，按权重差算；模型越没猜中、这个标签越没把握，改得越多。
// 跨次记忆：buildProfile 从使用记录算出长期口味，create 时带一半进来当起点。
(function (root) {
  const ROUNDS = 6;        // 最多比几轮
  const FEW = 3;           // 符合条件的菜只剩这么多就不用再比
  const MAX_ASKS = 3;      // 一次最多问几句
  const V0 = 0.4;          // 一个标签完全没证据时的不确定程度，也是第一步的最大步长
  const LAMBDA = 1;        // 分级维度的把握：c = 挪过的次数 / (次数 + 1)
  const KAPPA = 0.3;       // 分级维度离想要的那一档每差一档扣多少
  const ASK_SD = 0.45;     // 估计值的绝对值要到 √v 的这么多倍才问：没有记忆时，同一类赢一次是 0.33，赢两次是 0.50
  // 跨次记忆（algorithm.md 16.2）
  const START_SHARE = 0.5, START_EXTRA = 0.1;   // 平时的口味带一半进来；起步时不确定程度再加这么多，留出今天变化的余地
  const DECAY_M = 0.995, DECAY_V = 0.002;       // 每过一天，长期估计值乘多少、不确定程度加多少
  const MEAL_K = 3;                             // 这个餐别用过 k 次，就按 k/(k+3) 用分餐别的那一套
  const GRADE_START = 0.5, GRADE_STEP = 0.2;    // 分级维度：平时的档位带进来时算挪过半次；每次往定下的菜挪五分之一
  const RECENT_SAME = 0.3, RECENT_DECAY = 0.6;  // 最近吃过同品类或同主料的菜，排序分扣 0.3 × 0.6^天数
  const DAY = 864e5;
  const PROBE_ROUND = 3;   // 第几轮（从 0 数）做探测
  const OCCASION = 1.5;     // 开头选了简单吃点或吃顿好的，不对路的菜排序分扣这么多，但不筛掉（algorithm.md 第二十节）
  const ASK_MIN = 0.05, ASK_MAX = 0.9;     // 问的那一类占剩下的比例：太少太多都不值得问

  // 分级维度：有顺序，记"想要哪一档"，不当成喜欢或不喜欢
  const LEVELS = {
    heat: ['不辣', '微辣', '辣', '很辣'], rich: ['清淡', '适中', '重口'], soup: ['干的', '带汤汁', '汤为主'],
    weight: ['轻食', '正常', '很顶饱'], oil: ['少油', '正常', '多油'],
  };
  const GRADED = Object.keys(LEVELS);
  const TIME = { 快: 0, 中: 1, 慢: 2 };
  const MEAT = ['猪', '牛', '羊', '鸡鸭', '内脏', '其他肉'], SEA = ['鱼', '虾', '蟹', '贝螺', '其他海鲜'];
  const STAPLE_FORMS = ['面粉', '饭类', '粥', '饺包馄饨'];
  // 参与打分的维度。配饭的菜下面的细类是从主料和做法推出来的，不单独计分
  // avoid 是忌口：内脏、生的、臭味、羊膻、带骨带刺，和别的标签一样从选择里学，学得够明确了再问
  const DIMS = ['form', 'kind', 'main', 'flavor', 'method', 'texture', 'spicy', 'cold', 'staple', 'cuisine', 'avoid'];
  // 两道菜"差在哪"按这些维度数；控制对比时按这个顺序挑要试探的维度
  const FOCUS_ORDER = ['soup', 'cold', 'heat', 'rich', 'main', 'flavor', 'method', 'texture', 'formSub', 'weight', 'oil'];
  const DIM_LABEL = { form: '形式', formSub: '品类', main: '主料', flavor: '味型', method: '做法', texture: '口感', cold: '冷热', spicy: '辣型',
    heat: '辣度', rich: '浓淡', soup: '汤水', weight: '轻重', oil: '油量' };

  // 能拿来问的只有粗层
  const FORM_LABEL = { 配饭的菜: '配饭的菜', 面粉: '粉面', 饭类: '盖饭炒饭', 饺包馄饨: '饺子包子馄饨', 粥: '粥', 饼小吃: '饼和小吃', 锅类: '火锅麻辣烫', 轻食沙拉: '轻食沙拉', 西式: '汉堡披萨' };
  const ASK_TAGS = Object.keys(FORM_LABEL).map(f => ({ tag: '形式:' + f, label: FORM_LABEL[f], text: `想吃${FORM_LABEL[f]}这类吗？`, form: true }))
    .concat([
      { tag: '大类:肉', label: '肉', text: '想吃肉吗？' }, { tag: '大类:海鲜', label: '海鲜', text: '想吃海鲜吗？' },
      { tag: '大类:素', label: '素的', text: '想吃素的吗？' }, { tag: '冷热:凉', label: '凉的', text: '想吃凉的吗？' },
    ]);
  // 分级维度的问法：连着两次往同一头选，target 大约会走到 0.7 以下或 1.3 以上，这时才问；答"对"和"不想吃"各自变成什么上下限
  const ASK_GRADES = [
    { dim: 'heat', when: t => t >= 1.3 || t <= 0.7, text: '想吃辣的吗？', yes: { min: 1 }, no: { max: 0 } },
    { dim: 'soup', when: t => t >= 1.3 || t <= 0.7, text: '想吃带汤的吗？', yes: { min: 2 }, no: { max: 1 } },
    { dim: 'rich', when: t => t <= 0.7, text: '想吃清淡点的吗？', yes: { max: 0 }, no: { min: 1 } },
    { dim: 'rich', when: t => t >= 1.3, text: '想吃重口一点的吗？', yes: { min: 2 }, no: { max: 1 } },
  ];

  // 都不想吃时的原因：说了原因就只按原因调整，不扣其他标签。第一项是滚轮的默认值
  const REASONS = [
    { id: 'other', label: '就是不想吃' }, { id: 'spicy', label: '太辣了' }, { id: 'heavy', label: '太油腻' }, { id: 'bland', label: '太清淡' },
    { id: 'hassle', label: '太麻烦' }, { id: 'nomeat', label: '不想吃肉' }, { id: 'recent', label: '最近吃过' },
  ];
  // 忌口：不再让用户手动开关，从选择里学（algorithm.md 第十九节）。text 是问法，short 是顶上显示的字
  const AVOIDS = [
    { id: '内脏', short: '内脏', text: '你是不是不吃内脏（肥肠、腰花、毛肚这类）？' },
    { id: '生食', short: '生的', text: '你是不是不吃生的（刺身、生鱼寿司）？' },
    { id: '发酵臭', short: '臭味的', text: '你是不是不吃臭味的（臭豆腐、螺蛳粉）？' },
    { id: '羊膻', short: '羊肉', text: '你是不是不吃羊肉？' },
    { id: '带骨带刺', short: '要啃骨头吐刺的', text: '你是不是不爱吃要啃骨头、吐鱼刺的？' },
  ];
  const AVOID_CHOICES = [{ key: 'any', label: '不是' }, { key: 'today', label: '今天不想' }, { key: 'yes', label: '以后别推' }];

  const gumbel = r => -Math.log(-Math.log(r() + 1e-12) + 1e-12);
  const sigmoid = x => 1 / (1 + Math.exp(-x));
  const top = v => v.split('/')[0];
  const uniq = list => [...new Set(list)];
  const path = (dim, v) => v.includes('/') ? [dim + ':' + top(v), dim + ':' + v] : [dim + ':' + v];
  function kindsOf(d) {
    const tops = d.mains.map(top), k = [];
    if (tops.some(t => MEAT.includes(t))) k.push('肉');
    if (tops.some(t => SEA.includes(t))) k.push('海鲜');
    return k.length ? k : ['素'];
  }
  // 一道菜在每个维度上的标签。带层级的写成一条路径，父层和子层都算分
  function tagsOf(d) {
    const formTop = top(d.form);
    const dims = {
      form: [formTop === '配饭的菜' ? ['形式:配饭的菜'] : path('形式', d.form)],
      kind: kindsOf(d).map(k => ['大类:' + k]),
      main: d.mains.map(v => path('主料', v)),
      flavor: d.flavors.map(v => path('味型', v)),
      method: [path('做法', d.method)],
      texture: d.textures.map(v => path('口感', v)),
      spicy: d.spicy ? [['辣型:' + d.spicy]] : [],
      cold: [['冷热:' + (d.cold ? '凉' : '热')]],
      staple: d.staple ? [['主食:' + d.staple]] : [],
      cuisine: [path('菜系', d.cuisine)],
      avoid: d.avoid.map(a => ['忌口:' + a]),
    };
    // 特征向量 x：一个维度里有几个取值就平分，取值路径上的父层子层各得这一份（algorithm.md 17.1）
    const x = {};
    DIMS.forEach(k => { const vals = dims[k]; vals.forEach(p => p.forEach(t => { x[t] = (x[t] || 0) + 1 / vals.length; })); });
    return { dims, tags: new Set(Object.keys(x)), x };
  }
  // 用来数两道菜差在哪几个维度
  function shapeOf(d) {
    const tops = list => uniq(list.map(top)).sort().join('+');
    return { form: top(d.form), formSub: d.form, main: tops(d.mains), flavor: tops(d.flavors), method: top(d.method), texture: tops(d.textures),
      cold: d.cold, spicy: d.spicy, heat: d.heat, rich: d.rich, soup: d.soup, weight: d.weight, oil: d.oil };
  }
  function diffDims(st, a, b) {
    const x = st.D[a], y = st.D[b], out = [];
    if (x.form !== y.form) out.push('form');
    else if (x.form !== '配饭的菜' && x.formSub !== y.formSub) out.push('formSub');
    for (const k of ['main', 'flavor', 'method', 'texture', 'cold', 'heat', 'rich', 'soup', 'weight', 'oil']) if (x[k] !== y[k]) out.push(k);
    if (x.spicy && y.spicy && x.spicy !== y.spicy) out.push('spicy');
    return out;
  }

  const blankGrades = () => { const g = {}; GRADED.forEach(k => { g[k] = { t: null, m: 0, min: 0, max: LEVELS[k].length - 1, asked: false }; }); return g; };
  // m 估计值、q 精度（= 1/v）只记有过证据的标签；n 是今天这次参与过几次比较
  const LEARNED = () => ({ m: {}, q: {}, n: {}, shown: {}, whyYes: {}, whyNo: {}, asked: {} });

  // 起步：有长期口味就从它的一半出发，没有就全是 0、不确定程度 V0（algorithm.md 16.2）
  function startFrom(profile, meal) {
    const out = { m: {}, q: {}, grade: {} };
    if (!profile || !profile.k) return out;
    const per = (meal && profile.meals[meal]) || null, k = per ? per.k : 0, a = k / (k + MEAL_K);
    const tags = new Set(Object.keys(profile.all.q).concat(per ? Object.keys(per.q) : []));
    tags.forEach(t => {
      const mAll = profile.all.m[t] || 0, vAll = profile.all.q[t] ? 1 / profile.all.q[t] : V0;
      const mMeal = per && per.m[t] || 0, vMeal = per && per.q[t] ? 1 / per.q[t] : V0;
      const mean = a * mMeal + (1 - a) * mAll, v = Math.min(V0, a * vMeal + (1 - a) * vAll + START_EXTRA);
      if (Math.abs(mean) < 1e-6 && v >= V0) return;
      out.m[t] = START_SHARE * mean; out.q[t] = 1 / v;
    });
    GRADED.forEach(g => { const x = profile.grade[g]; if (x && x.n) out.grade[g] = x.t; });
    return out;
  }
  function applyStart(st) {
    Object.assign(st, LEARNED(), { m: Object.assign({}, st.start.m), q: Object.assign({}, st.start.q) });
    (st.noAsk || []).forEach(a => { st.asked['忌口:' + a] = true; });
    GRADED.forEach(g => { if (st.start.grade[g] !== undefined) { st.grade[g].t = st.start.grade[g]; st.grade[g].m = GRADE_START; } });
  }
  // 最近吃过同品类（比如都是汤面）或同一种荤菜主料的菜，排序往后放一点
  function recentPenalty(dishes, D, recent) {
    const byName = {}; dishes.forEach((d, i) => { byName[d.name] = i; });
    const meatTops = i => D[i].main.split('+').filter(t => MEAT.includes(t) || SEA.includes(t));
    return dishes.map((_, i) => {
      let v = 0;
      (recent || []).forEach(r => {
        const j = byName[r.name];
        if (j === undefined || j === i) return;
        const same = D[i].formSub === D[j].formSub || meatTops(i).some(t => meatTops(j).includes(t));
        if (same) v += RECENT_SAME * Math.pow(RECENT_DECAY, r.days);
      });
      return v;
    });
  }

  function create(dishes, opts) {
    opts = opts || {};
    const T = dishes.map(tagsOf), D = dishes.map(shapeOf);
    const st = Object.assign({
      dishes, rng: opts.rng || Math.random, mealType: opts.mealType || null, occasion: opts.occasion || null, avoid: (opts.avoid || []).slice(), memory: opts.memory || {},
      T, D, variety: new Array(dishes.length).fill(0), near: recentPenalty(dishes, D, opts.recent),
      grade: blankGrades(), conds: [], dead: new Set(), seen: new Set(),
      champion: null, winners: [], also: [], picked: [], round: 0, extra: 0, more: false, probed: false,
      taps: 0, rejects: 0, asks: 0, sinceAsk: 0, focus: null, kind: null, last: null,
      start: startFrom(opts.profile, opts.mealType), fromMemory: !!(opts.profile && opts.profile.k),
      noAsk: (opts.noAsk || []).slice(), // 以前答过"不是"的忌口，以后不再问
    }, LEARNED());
    applyStart(st);
    return st;
  }
  const PLAIN = ['m', 'q', 'n', 'shown', 'whyYes', 'whyNo', 'asked', 'grade', 'conds', 'variety', 'memory', 'winners', 'also', 'picked', 'last'];
  const SCALAR = ['champion', 'round', 'extra', 'more', 'probed', 'taps', 'rejects', 'asks', 'sinceAsk', 'focus', 'kind'];
  function snapshot(st) {
    const x = { dead: [...st.dead], seen: [...st.seen] };
    PLAIN.forEach(k => { x[k] = JSON.parse(JSON.stringify(st[k])); });
    SCALAR.forEach(k => { x[k] = st[k]; });
    return x;
  }
  function restore(st, x) {
    PLAIN.forEach(k => { st[k] = JSON.parse(JSON.stringify(x[k])); });
    SCALAR.forEach(k => { st[k] = x[k]; });
    st.dead = new Set(x.dead); st.seen = new Set(x.seen);
  }

  // ---- 硬条件：一票否决，不进打分 ----
  function passes(st, i) {
    const d = st.dishes[i];
    if (st.dead.has(i)) return false;
    if (st.mealType && !d.meals.includes(st.mealType)) return false;
    if (st.avoid.some(a => d.avoid.includes(a))) return false;
    for (const k of GRADED) { const b = st.grade[k]; if (d[k] < b.min || d[k] > b.max) return false; }
    for (const c of st.conds) {
      if (c.type === 'only' && !st.T[i].tags.has(c.tag)) return false;
      if (c.type === 'not' && st.T[i].tags.has(c.tag)) return false;
      if (c.type === 'easy' && d.effort.length) return false;
      if (c.type === 'time' && TIME[d.time] > c.max) return false;
    }
    return true;
  }
  const allPassing = st => st.dishes.map((_, i) => i).filter(i => passes(st, i));
  const leftList = st => allPassing(st).filter(i => !st.seen.has(i) || i === st.champion || st.winners.includes(i));
  const remaining = st => leftList(st).length;
  function boundText(k, b) {
    const L = LEVELS[k], hi = L.length - 1;
    if (k === 'heat') return b.max === 0 ? '不要辣' : b.min >= 1 ? '要带辣' : '最多' + L[b.max];
    if (k === 'rich') return b.max === 0 ? '只要清淡' : b.min === 2 ? '要重口' : b.max < hi ? '不要重口' : '不要太清淡';
    if (k === 'soup') return b.min === 2 ? '要带汤' : b.max < hi ? '不要汤多的' : '不要干的';
    if (k === 'oil') return b.max === 0 ? '只要少油' : '不要太油';
    return `${DIM_LABEL[k]}：${L[b.min]}到${L[b.max]}`;
  }
  // 顶上显示的条件，点一下撤销
  function chips(st) {
    const out = st.avoid.map(a => ({ id: 'v:' + a, text: '不推' + AVOIDS.find(x => x.id === a).short, lasting: true })).concat(st.conds.map(c => ({ id: c.id, text: c.text })));
    GRADED.forEach(k => { const b = st.grade[k]; if (b.min > 0 || b.max < LEVELS[k].length - 1) out.push({ id: 'g:' + k, text: boundText(k, b) }); });
    return out;
  }

  // ---- 打分 ----
  const meanOf = (st, t) => st.m[t] || 0;
  const varOf = (st, t) => st.q[t] ? 1 / st.q[t] : V0;
  // 口味分 s(i) = Σ m_t x_{i,t} − 分级维度扣分。x 在维度内平分，标签多的菜不占便宜
  function pref(st, i) {
    const d = st.dishes[i], x = st.T[i].x;
    let s = 0;
    for (const t in x) s += meanOf(st, t) * x[t];
    for (const k of GRADED) { const b = st.grade[k]; if (b.t !== null) s -= KAPPA * (b.m / (b.m + LAMBDA)) * Math.abs(d[k] - b.t); }
    return s;
  }
  // z = x_A − x_B，只留不为 0 的
  function diffVec(st, a, b) {
    const z = {}, xa = st.T[a].x, xb = st.T[b].x;
    for (const t in xa) z[t] = xa[t] - (xb[t] || 0);
    for (const t in xb) if (!(t in xa)) z[t] = -xb[t];
    for (const t in z) if (Math.abs(z[t]) < 1e-12) delete z[t];
    return z;
  }
  // 模型事先猜 A 被选中的把握，把不确定程度算进去：p = σ(μ / √(1 + πσ²/8))（algorithm.md 17.4）
  function guess(st, z, mu) {
    let s2 = 0;
    for (const t in z) s2 += varOf(st, t) * z[t] * z[t];
    return sigmoid(mu / Math.sqrt(1 + Math.PI * s2 / 8));
  }
  const chance = (st, a, b) => guess(st, diffVec(st, a, b), pref(st, a) - pref(st, b));
  // 某个标签现在的估计：给页面和测试看
  const est = (st, t) => ({ m: meanOf(st, t), v: varOf(st, t), n: st.n[t] || 0 });
  // 排序分：口味分再考虑"最近吃过"、"别和已选的菜太像"和"简单还是丰盛"。常见度不参与打分，只在前两轮用来挑认得出的菜
  const offOccasion = (st, i) => st.occasion !== null && (st.occasion === '丰盛') !== st.dishes[i].fancy;
  const rank = (st, i) => pref(st, i) + st.variety[i] - (st.memory[st.dishes[i].name] || 0) - st.near[i]
    - (offOccasion(st, i) ? OCCASION : 0);
  const totalRounds = st => ROUNDS + st.extra;
  const finished = st => st.champion !== null && (st.round >= totalRounds(st) || (!st.more && remaining(st) <= FEW));
  function backups(st) {
    const skip = [st.champion].concat(st.also);
    return allPassing(st).filter(i => !skip.includes(i)).map(i => [rank(st, i), i]).sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
  }
  function fixChampion(st) {
    if (st.champion !== null && passes(st, st.champion)) return;
    const ok = st.winners.filter(i => passes(st, i));
    st.champion = ok.length ? ok.reduce((a, b) => rank(st, b) >= rank(st, a) ? b : a) : null;
  }

  // ---- 每轮出哪两道 ----
  function argmax(pool, value) {
    let best = -1, bv = -Infinity;
    for (const i of pool) { const v = value(i); if (v > bv) { bv = v; best = i; } }
    return best;
  }
  const unexposed = (st, tag) => !st.shown[tag];
  // 标签属于哪个"差在哪"的维度；分级维度没有标签，用它自己的把握
  const TAG_DIM = { 形式: 'formSub', 主料: 'main', 大类: 'main', 味型: 'flavor', 做法: 'method', 口感: 'texture', 冷热: 'cold', 辣型: 'spicy' };
  // 这一对菜在维度 dim 上还有多少不确定：标签维度是 Σ v_t z_t² / V0，分级维度是 1 / (1 + 挪过的次数)
  function dimDoubt(st, champ, i, dim) {
    if (GRADED.includes(dim)) return 1 / (1 + st.grade[dim].m);
    const z = diffVec(st, champ, i);
    let u = 0;
    for (const t in z) if (TAG_DIM[t.split(':')[0]] === dim || (dim === 'formSub' && t.startsWith('形式:'))) u += varOf(st, t) * z[t] * z[t];
    return u / V0;
  }
  // 控制对比时这一轮试探哪个维度：先看哪些维度找得到"只差一两处"的菜，再在里面挑最没把握的
  const TIGHT = 2;
  function focusDim(st, champ, pool, diffs) {
    const tight = {}, doubt = {};
    pool.forEach(i => diffs[i].forEach(dim => {
      const n = diffs[i].length;
      if (tight[dim] === undefined || n < tight[dim]) { tight[dim] = n; doubt[dim] = dimDoubt(st, champ, i, dim); }
      else if (n === tight[dim]) doubt[dim] = Math.max(doubt[dim], dimDoubt(st, champ, i, dim));
    }));
    let best = null, bv = -Infinity;
    FOCUS_ORDER.forEach((dim, order) => {
      if (tight[dim] === undefined) return;
      const v = (tight[dim] <= TIGHT ? 100 : -tight[dim]) + doubt[dim] - 0.01 * order;
      if (v > bv) { bv = v; best = dim; }
    });
    return best;
  }
  // 出菜时优先从对路的菜里挑（简单吃点 / 吃顿好的）；对路的不够 5 道才放开
  const onOccasion = (st, pool) => { const ok = pool.filter(i => !offOccasion(st, i)); return ok.length >= 5 ? ok : pool; };
  function challenger(st, champ, all) {
    const pool = onOccasion(st, all);
    const r = () => gumbel(st.rng);
    const formFixed = st.conds.some(c => c.type === 'only' && c.tag.startsWith('形式:'));
    // 前两轮粗定位：换一个没出现过的形式大类
    if (st.round < 2 && !st.more && !formFixed) {
      const other = pool.filter(i => st.D[i].form !== st.D[champ].form);
      if (other.length) {
        st.kind = 'coarse'; st.focus = 'form';
        const common = other.filter(i => st.dishes[i].c === 3); // 粗定位用常见菜，认得出来才好选
        return argmax(common.length ? common : other, i => rank(st, i) + (unexposed(st, '形式:' + st.D[i].form) ? 2 : 0) + 0.8 * r());
      }
    }
    // 探测：从还没出现过、又最没把握的品类里挑，不看分数
    if (!st.probed && !st.more && st.round >= PROBE_ROUND) { // 探测轮不管对不对路，留一个口子
      st.probed = true; st.kind = 'probe'; st.focus = null;
      return argmax(all, i => {
        const tags = [...st.T[i].tags], doubt = tags.reduce((a, t) => a + varOf(st, t), 0) / tags.length / V0;
        const kindNew = st.T[i].dims.kind.some(p => unexposed(st, p[0]));
        return (unexposed(st, '形式:' + st.D[i].form) ? 2 : 0) + (kindNew ? 1 : 0) + 1.5 * doubt + 0.5 * r();
      });
    }
    // 控制对比：和留下的菜只差一两个维度，其余尽量相同，分数接近
    const diffs = {}; pool.forEach(i => { diffs[i] = diffDims(st, champ, i); });
    const focus = focusDim(st, champ, pool, diffs), base = rank(st, champ);
    st.kind = 'controlled'; st.focus = focus;
    const hits = pool.filter(i => diffs[i].includes(focus));
    return argmax(hits.length ? hits : pool, i => -diffs[i].length - 0.2 * Math.abs(rank(st, i) - base) + 0.3 * r());
  }
  function nextSet(st) {
    const all = allPassing(st), fresh = all.filter(i => !st.seen.has(i));
    const set = [];
    st.kind = 'open'; st.focus = null;
    if (st.champion !== null && passes(st, st.champion)) set.push(st.champion);
    else {
      // 没有留下的菜：第一轮从常见菜里随机，之后按排序分挑
      const pool = onOccasion(st, fresh.length ? fresh : all);
      const common = st.round === 0 ? pool.filter(i => st.dishes[i].c === 3) : [];
      const first = argmax(common.length ? common : pool, i => rank(st, i) + gumbel(st.rng));
      if (first >= 0) set.push(first);
    }
    if (set.length) {
      let pool = fresh.filter(i => i !== set[0]);
      if (!pool.length) pool = all.filter(i => i !== set[0] && !st.also.includes(i)); // 新菜看完了才回头给看过的
      if (pool.length) set.push(challenger(st, set[0], pool));
    }
    set.forEach(i => st.T[i].tags.forEach(t => { st.shown[t] = (st.shown[t] || 0) + 1; }));
    if (set.length === 2 && st.rng() < 0.5) set.reverse();
    return set;
  }

  // ---- 你的操作怎么改分 ----
  const note = (map, tag, name) => { const l = map[tag] || (map[tag] = []); if (!l.includes(name)) l.push(name); };
  // 一个标签收到一份证据：m += v × g，q += h（algorithm.md 17.4）
  function learn(st, t, g, h) {
    st.m[t] = meanOf(st, t) + varOf(st, t) * g;
    st.q[t] = 1 / varOf(st, t) + h;
    st.n[t] = (st.n[t] || 0) + 1;
  }
  // 两两比较的一步：target 是"A 被选中"的目标概率（选了 A 是 1，都想吃是 0.5）
  function compare(st, a, b, target, record) {
    const z = diffVec(st, a, b), p = guess(st, z, pref(st, a) - pref(st, b));
    for (const t in z) {
      learn(st, t, (target - p) * z[t], z[t] * z[t] * p * (1 - p));
      if (record) note(z[t] > 0 ? st.whyYes : st.whyNo, t, st.dishes[z[t] > 0 ? a : b].name);
    }
    return p;
  }
  function pick(st, win, set) {
    const lose = set.find(i => i !== win);
    set.forEach(i => st.seen.add(i));
    st.last = null;
    if (lose !== undefined) {
      const p = compare(st, win, lose, 1, true), surprise = 1 - p; // p 是模型原本有多大把握猜中
      GRADED.forEach(k => {
        const a = st.dishes[win][k], b = st.dishes[lose][k], gr = st.grade[k];
        if (a === b) return;
        if (gr.t === null) gr.t = b;
        gr.t += surprise * (a - gr.t); gr.m++;
      });
      st.last = { p: +p.toFixed(3) };
    }
    st.winners = st.winners.filter(i => i !== win && i !== lose).concat(win);
    st.champion = win;
    st.round++; st.taps++; st.sinceAsk++;
  }
  // 两个都想吃：当成平手，把两道菜的分数往一起拉；另一道记进"也想吃"
  function both(st, set) {
    st.last = null;
    if (set.length === 2) {
      const [a, b] = set, p = compare(st, a, b, 0.5, false);
      st.last = { p: +p.toFixed(3) };
    }
    const keep = set.includes(st.champion) ? st.champion : set[0];
    set.forEach(i => { st.seen.add(i); if (i !== keep && !st.also.includes(i)) st.also.push(i); });
    st.winners = st.winners.filter(i => !set.includes(i)).concat(keep);
    st.champion = keep;
    st.round++; st.taps++; st.sinceAsk++;
  }
  function setCond(st, cond) { st.conds = st.conds.filter(c => c.id !== cond.id).concat(cond); }
  function bound(st, k, b) {
    const gr = st.grade[k];
    if (b.min !== undefined) gr.min = Math.max(gr.min, b.min);
    if (b.max !== undefined) gr.max = Math.min(gr.max, b.max);
    if (gr.min > gr.max) gr.min = gr.max;
  }
  // 都不想吃：这两道不再出现。说了原因只按原因调整；没说原因，共有的标签扣得最多
  function reject(st, set, reasonId) {
    const levels = k => set.map(i => st.dishes[i][k]);
    if (reasonId === 'spicy') bound(st, 'heat', { max: Math.max(0, Math.min(...levels('heat')) - 1) });
    else if (reasonId === 'heavy') bound(st, 'oil', { max: Math.max(0, Math.min(...levels('oil')) - 1) });
    else if (reasonId === 'bland') bound(st, 'rich', { min: Math.min(2, Math.max(...levels('rich')) + 1) });
    else if (reasonId === 'hassle') {
      setCond(st, { id: 'r:easy', type: 'easy', text: '吃着不费劲的' }); // 太麻烦 = 要剥壳、啃骨、吐刺
    }
    else if (reasonId === 'nomeat') setCond(st, { id: 'r:nomeat', type: 'not', tag: '大类:肉', text: '不吃肉' });
    else if (reasonId === 'recent') set.forEach(i => { st.memory[st.dishes[i].name] = 3; });
    else if (set.length === 2) {
      // 两道都输给一个看不见的平均选项：u = (x_A + x_B) / 2，m −= v·u，q += 0.25·u²
      const [a, b] = set, xa = st.T[a].x, xb = st.T[b].x, u = {};
      for (const t in xa) u[t] = xa[t] / 2;
      for (const t in xb) u[t] = (u[t] || 0) + xb[t] / 2;
      for (const t in u) { learn(st, t, -u[t], 0.25 * u[t] * u[t]); note(st.whyNo, t, st.dishes[xa[t] ? a : b].name); }
    }
    set.forEach(i => { st.dead.add(i); st.seen.add(i); });
    st.winners = st.winners.filter(i => !set.includes(i));
    st.also = st.also.filter(i => !set.includes(i));
    fixChampion(st);
    st.last = null; st.taps += 2; st.rejects++; st.sinceAsk++;
  }

  // ---- 问一句：只问粗层，回答是 对 / 不想吃 / 都行 ----
  const fits = (st, i, ask, choice) => ask.tag ? st.T[i].tags.has(ask.tag) === (choice === 'yes')
    : (b => (b.min === undefined || st.dishes[i][ask.dim] >= b.min) && (b.max === undefined || st.dishes[i][ask.dim] <= b.max))(ask[choice]);
  function nextAsk(st) {
    if (finished(st) || st.asks >= MAX_ASKS || st.sinceAsk < 1) return null;
    const pool = leftList(st);
    const cands = [];
    ASK_TAGS.forEach(a => {
      if (st.asked[a.tag] || st.conds.some(c => c.tag === a.tag) || !st.n[a.tag]) return; // 今天至少比过一次，不只凭历史就问
      const e = meanOf(st, a.tag), sure = Math.abs(e) / Math.sqrt(varOf(st, a.tag));
      if (sure < ASK_SD) return;
      cands.push({ id: 't:' + a.tag, tag: a.tag, label: a.label, text: a.text, value: sure + (a.form ? 2 : 0), why: ((e > 0 ? st.whyYes : st.whyNo)[a.tag] || []).slice(-3), dir: e > 0 ? 1 : -1 });
    });
    // 忌口：和普通标签一样的门槛，只在明显不想要时问；菜少，所以不按比例卡，只要还有带它的菜、去掉后还剩至少 2 道
    AVOIDS.forEach(a => {
      const tag = '忌口:' + a.id;
      if (st.asked[tag] || st.avoid.includes(a.id) || st.conds.some(c => c.tag === tag) || !st.n[tag]) return;
      const e = meanOf(st, tag), sure = Math.abs(e) / Math.sqrt(varOf(st, tag));
      if (e >= 0 || sure < ASK_SD) return;
      const has = pool.filter(i => st.T[i].tags.has(tag)).length;
      if (!has || pool.length - has < 2) return;
      cands.push({ id: 'a:' + a.id, tag, avoid: a.id, label: a.short, text: a.text, choices: AVOID_CHOICES, value: sure, kept: pool.length - has, keptNo: pool.length,
        why: (st.whyNo[tag] || []).slice(-3), dir: -1, ready: true });
    });
    ASK_GRADES.forEach(a => {
      const gr = st.grade[a.dim];
      if (gr.asked || gr.t === null || gr.m < 2 || gr.min > 0 || gr.max < LEVELS[a.dim].length - 1 || !a.when(gr.t)) return;
      cands.push({ id: 'q:' + a.dim, dim: a.dim, text: a.text, yes: a.yes, no: a.no, value: 1 + gr.m / (gr.m + LAMBDA), why: [], dir: 0 });
    });
    // 先问形式，再问分级维度（汤水、辣度、浓淡），最后是荤素和冷热
    let best = null;
    cands.forEach(c => {
      if (c.ready) { if (!best || c.value > best.value) best = c; return; }
      const yes = pool.filter(i => fits(st, i, c, 'yes')).length, no = pool.filter(i => fits(st, i, c, 'no')).length;
      if (yes < 2 || no < 2 || yes / pool.length < ASK_MIN || yes / pool.length > ASK_MAX) return;
      c.kept = yes; c.keptNo = no;
      if (!best || c.value > best.value) best = c;
    });
    return best;
  }
  function answer(st, ask, choice) {
    st.asks++; st.sinceAsk = 0; st.taps++;
    if (ask.avoid) {
      st.asked[ask.tag] = true;
      if (choice === 'yes') st.avoid.push(ask.avoid); // 以后都不推：页面会把它记在这台设备上
      else if (choice === 'today') setCond(st, { id: ask.id, type: 'not', tag: ask.tag, text: '今天不要' + ask.label });
      else st.m[ask.tag] = 0; // 不是：分数清零，以后也不再问
    } else if (ask.tag) {
      st.asked[ask.tag] = true;
      if (choice === 'yes') setCond(st, { id: ask.id, type: 'only', tag: ask.tag, text: '只吃' + ask.label });
      else if (choice === 'no') setCond(st, { id: ask.id, type: 'not', tag: ask.tag, text: '不吃' + ask.label });
      else st.m[ask.tag] = 0; // 都行：估计值清零，不确定程度不动（已经知道你无所谓）
    } else {
      const gr = st.grade[ask.dim];
      gr.asked = true;
      if (choice === 'any') { gr.t = null; gr.m = 0; } else bound(st, ask.dim, ask[choice]);
    }
    fixChampion(st);
  }
  // 撤销一个条件：筛掉的菜回来
  function unsure(st, id) {
    if (id.startsWith('v:')) st.avoid = st.avoid.filter(a => a !== id.slice(2));
    else if (id.startsWith('g:')) { const k = id.slice(2); st.grade[k].min = 0; st.grade[k].max = LEVELS[k].length - 1; }
    else st.conds = st.conds.filter(c => c.id !== id);
    fixChampion(st);
  }

  function moreRound(st) { st.extra = st.round + 1 - ROUNDS; st.more = true; }
  function redo(st) {
    if (st.champion !== null) st.dead.add(st.champion);
    st.also.forEach(i => st.dead.add(i));
    Object.keys(st.m).forEach(t => { st.m[t] *= 0.5; });
    Object.assign(st, { champion: null, winners: [], also: [], round: 0, extra: 0, more: false, probed: false, asks: 0, sinceAsk: 0 });
    st.taps++;
  }
  // 选下一道：辣度、浓淡、油量的上下限和"不吃"类条件保留，其他从头学；尽量和已选的菜不一样
  function nextDish(st) {
    const chosen = [st.champion].concat(st.also);
    chosen.forEach(i => { st.picked.push(i); st.dead.add(i); });
    const kept = st.grade;
    st.grade = blankGrades();
    applyStart(st);
    ['heat', 'rich', 'oil'].forEach(k => { st.grade[k].min = kept[k].min; st.grade[k].max = kept[k].max; });
    st.conds = st.conds.filter(c => c.id.startsWith('r:') || (c.type === 'not' && !c.tag.startsWith('形式:')));
    st.variety = st.dishes.map((d, i) => {
      let v = 0;
      st.picked.forEach(m => {
        const x = st.D[i], y = st.D[m];
        const sameMain = x.main && x.main.split('+').some(t => y.main.split('+').includes(t)), sameMethod = x.method === y.method;
        v -= sameMain && sameMethod ? 1.2 : sameMain ? 0.5 : sameMethod ? 0.3 : 0;
        if (STAPLE_FORMS.includes(x.form) && STAPLE_FORMS.includes(y.form)) v -= 1; // 已经有主食了，少推主食
      });
      return v;
    });
    Object.assign(st, { champion: null, winners: [], also: [], round: 0, extra: 0, more: false, probed: false, taps: 0, rejects: 0, asks: 0, sinceAsk: 0, focus: null, kind: null, last: null, seen: new Set() });
    return chosen;
  }

  // ---- 跨次记忆（algorithm.md 16.2、17.5）----
  // runs：使用记录，按时间先后；只看定下了菜的那几次。opts.now 当前时间，opts.forgetBefore 之前的记录不算
  const blankLong = () => ({ m: {}, q: {}, k: 0 });
  function decay(long, days) {
    if (days <= 0) return;
    const f = Math.pow(DECAY_M, days);
    for (const t in long.m) long.m[t] *= f;
    for (const t in long.q) long.q[t] = 1 / Math.min(V0, 1 / long.q[t] + DECAY_V * days);
  }
  function learnLong(long, z, weight) {
    let mu = 0, s2 = 0;
    for (const t in z) { const v = long.q[t] ? 1 / long.q[t] : V0; mu += (long.m[t] || 0) * z[t]; s2 += v * z[t] * z[t]; }
    const p = sigmoid(mu / Math.sqrt(1 + Math.PI * s2 / 8));
    for (const t in z) {
      const v = long.q[t] ? 1 / long.q[t] : V0;
      long.m[t] = (long.m[t] || 0) + weight * v * (1 - p) * z[t];
      long.q[t] = 1 / v + weight * z[t] * z[t] * p * (1 - p);
    }
    long.k++;
  }
  function buildProfile(dishes, runs, opts) {
    opts = opts || {};
    const now = opts.now || Date.now(), since = opts.forgetBefore || 0;
    const byName = {}; dishes.forEach((d, i) => { byName[d.name] = i; });
    const T = dishes.map(tagsOf);
    const prof = { all: blankLong(), meals: {}, grade: {}, k: 0, recent: [], last: null };
    const touched = [prof.all];
    const ordered = (runs || []).filter(r => r && r.startedAt && Date.parse(r.startedAt) >= since && (r.dishes || []).length)
      .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
    ordered.forEach(r => {
      const t0 = Date.parse(r.startedAt);
      const weight = r.wouldEat === '不会' ? 0 : r.wouldEat === '也许' ? 0.5 : 1;
      r.dishes.forEach((d, j) => {
        const win = byName[d.name];
        if (win === undefined) return;
        prof.recent.push({ name: d.name, t: t0 });
        if (d.both || !weight) return;
        // 对手：这道菜选定之前，和它同一轮出现过的菜，加上被"都不想吃"拒掉的菜
        const opp = uniq((r.screens || []).filter(s => (s.dish || 1) === j + 1).flatMap(s => s.shown || []))
          .map(n => byName[n]).filter(i => i !== undefined && i !== win);
        if (!opp.length) return;
        const z = Object.assign({}, T[win].x);
        opp.forEach(i => { for (const t in T[i].x) z[t] = (z[t] || 0) - T[i].x[t] / opp.length; });
        for (const t in z) if (Math.abs(z[t]) < 1e-12) delete z[t];
        if (prof.last !== null) touched.forEach(l => decay(l, (t0 - prof.last) / DAY));
        prof.last = t0;
        const meal = r.meal && r.meal !== '不限' ? r.meal : null;
        if (meal && !prof.meals[meal]) { prof.meals[meal] = blankLong(); touched.push(prof.meals[meal]); }
        learnLong(prof.all, z, weight);
        if (meal) learnLong(prof.meals[meal], z, weight);
        GRADED.forEach(g => {
          const x = prof.grade[g] || (prof.grade[g] = { t: dishes[win][g], n: 0 });
          x.t += GRADE_STEP * (dishes[win][g] - x.t); x.n++;
        });
        prof.k++;
      });
    });
    if (prof.last !== null) touched.forEach(l => decay(l, (now - prof.last) / DAY));
    prof.recent = prof.recent.map(x => ({ name: x.name, days: (now - x.t) / DAY })).filter(x => x.days >= 0 && x.days < 7);
    return prof;
  }
  // 记得你常吃的：粗层标签里长期估计值最高的几个，给页面显示
  const READABLE = ['形式:', '大类:', '主料:', '味型:', '辣型:', '冷热:凉'];
  function favorites(profile, n) {
    if (!profile || !profile.k) return [];
    return Object.entries(profile.all.m).filter(([t, m]) => m > 0.05 && READABLE.some(p => t.startsWith(p)) && !t.includes('/'))
      .sort((a, b) => b[1] - a[1]).slice(0, n || 3).map(([t]) => t);
  }

  const api = { ROUNDS, FEW, MAX_ASKS, OCCASION, V0, LAMBDA, KAPPA, ASK_SD, PROBE_ROUND, START_SHARE, START_EXTRA, LEVELS, GRADED, REASONS, AVOIDS, AVOID_CHOICES, DIM_LABEL, FORM_LABEL, VERSION: 'bayes-p1',
    create, snapshot, restore, passes, chips, remaining, backups, pref, rank, chance, est, diffVec, diffDims, nextSet, pick, both, reject, nextAsk, answer, unsure,
    moreRound, redo, nextDish, finished, totalRounds, buildProfile, favorites };
  if (typeof module !== 'undefined') module.exports = api; else root.DishPicker = api;
})(typeof window !== 'undefined' ? window : globalThis);
