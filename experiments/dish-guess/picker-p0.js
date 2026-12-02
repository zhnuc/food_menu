// 冻结的 P0 版本（会话内线性模型，2026-11-11），只给回放测试当对照组用，页面不再使用它。
// 三层：硬条件先筛 → 每个标签一个分数给菜排序 → 规则决定下一轮出什么、问不问。
// 分数怎么改：选中的菜独有的标签加分，没选的那道独有的标签减分，两道都有的不动；模型越没猜中改得越多。
(function (root) {
  const ROUNDS = 6;        // 最多比几轮
  const FEW = 3;           // 符合条件的菜只剩这么多就不用再比
  const MAX_ASKS = 3;      // 一次最多问几句
  const ETA = 0.4;         // 每次改分的基本步长。两道菜通常差十来个标签，取 0.4 时，赢过一次的菜遇到新对手，模型的把握约七成
  const LAMBDA = 1;        // 证据打折：只比过一次的标签打对折
  const KAPPA = 0.3;       // 分级维度离想要的那一档每差一档扣多少
  const ASK_AT = 0.2;      // 有效分数的绝对值到这个程度才问：同一类赢两次左右
  const PROBE_ROUND = 3;   // 第几轮（从 0 数）做探测
  const HARD_AT_HOME = 0.5; // 自己做时，家里难做的菜排序往后放，但不筛掉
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
  const DIMS = ['form', 'kind', 'main', 'flavor', 'method', 'texture', 'spicy', 'cold', 'staple', 'cuisine'];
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
  const AVOIDS = [
    { id: '内脏', label: '内脏' }, { id: '生食', label: '生的' }, { id: '发酵臭', label: '臭味的' }, { id: '羊膻', label: '羊肉' }, { id: '带骨带刺', label: '带骨带刺' },
  ];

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
    };
    return { dims, tags: new Set(DIMS.flatMap(k => dims[k].flat())) };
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
  const LEARNED = () => ({ g: {}, n: {}, shown: {}, whyYes: {}, whyNo: {}, asked: {}, dimEv: {} });

  function create(dishes, opts) {
    opts = opts || {};
    return Object.assign({
      dishes, rng: opts.rng || Math.random, mealType: opts.mealType || null, where: opts.where || '外面吃', avoid: (opts.avoid || []).slice(), memory: opts.memory || {},
      T: dishes.map(tagsOf), D: dishes.map(shapeOf), variety: new Array(dishes.length).fill(0),
      grade: blankGrades(), conds: [], dead: new Set(), seen: new Set(),
      champion: null, winners: [], also: [], picked: [], round: 0, extra: 0, more: false, probed: false,
      taps: 0, rejects: 0, asks: 0, sinceAsk: 0, focus: null, kind: null, last: null,
    }, LEARNED());
  }
  const PLAIN = ['g', 'n', 'shown', 'whyYes', 'whyNo', 'asked', 'dimEv', 'grade', 'conds', 'variety', 'memory', 'winners', 'also', 'picked', 'last'];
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
    const out = st.conds.map(c => ({ id: c.id, text: c.text }));
    GRADED.forEach(k => { const b = st.grade[k]; if (b.min > 0 || b.max < LEVELS[k].length - 1) out.push({ id: 'g:' + k, text: boundText(k, b) }); });
    return out;
  }

  // ---- 打分 ----
  const eff = (st, tag) => { const n = st.n[tag] || 0; return n ? st.g[tag] * n / (n + LAMBDA) : 0; };
  // 口味分：模型用它猜你会选哪道
  function pref(st, i) {
    const d = st.dishes[i], dims = st.T[i].dims;
    let s = 0;
    for (const k of DIMS) {
      const vals = dims[k];
      if (!vals.length) continue;
      let sum = 0;
      for (const p of vals) for (const tag of p) sum += eff(st, tag);
      s += sum / vals.length; // 维度内取平均，标签多的菜不占便宜
    }
    for (const k of GRADED) { const b = st.grade[k]; if (b.t !== null) s -= KAPPA * (b.m / (b.m + LAMBDA)) * Math.abs(d[k] - b.t); }
    return s;
  }
  // 排序分：口味分再考虑"最近吃过"、"别和已选的菜太像"和"自己做时难不难做"。常见度不参与打分，只在前两轮用来挑认得出的菜
  const rank = (st, i) => pref(st, i) + st.variety[i] - (st.memory[st.dishes[i].name] || 0) - (st.where === '自己做' && !st.dishes[i].home ? HARD_AT_HOME : 0);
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
  // 控制对比时这一轮试探哪个维度：先看哪些维度找得到"只差一两处"的菜，再在里面挑比过次数最少的
  const TIGHT = 2;
  function focusDim(st, pool, diffs) {
    const tight = {};
    pool.forEach(i => diffs[i].forEach(dim => { if (tight[dim] === undefined || diffs[i].length < tight[dim]) tight[dim] = diffs[i].length; }));
    let best = null, bv = -Infinity;
    FOCUS_ORDER.forEach((dim, order) => {
      if (tight[dim] === undefined) return;
      const v = (tight[dim] <= TIGHT ? 100 : -tight[dim]) - (st.dimEv[dim] || 0) - 0.01 * order;
      if (v > bv) { bv = v; best = dim; }
    });
    return best;
  }
  function challenger(st, champ, pool) {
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
    // 探测：从还没出现过的品类里挑，不看分数
    if (!st.probed && !st.more && st.round >= PROBE_ROUND) {
      st.probed = true; st.kind = 'probe'; st.focus = null;
      return argmax(pool, i => {
        const tags = [...st.T[i].tags], fresh = tags.filter(t => unexposed(st, t)).length / tags.length;
        const kindNew = st.T[i].dims.kind.some(p => unexposed(st, p[0]));
        return (unexposed(st, '形式:' + st.D[i].form) ? 2 : 0) + (kindNew ? 1 : 0) + 1.5 * fresh + 0.5 * r();
      });
    }
    // 控制对比：和留下的菜只差一两个维度，其余尽量相同，分数接近
    const diffs = {}; pool.forEach(i => { diffs[i] = diffDims(st, champ, i); });
    const focus = focusDim(st, pool, diffs), base = rank(st, champ);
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
      const pool = fresh.length ? fresh : all;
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
  function bump(st, tag, delta) { st.g[tag] = (st.g[tag] || 0) + delta; st.n[tag] = (st.n[tag] || 0) + 1; }
  // a 独有的标签加 step，b 独有的减 step，共有的不动
  function shift(st, a, b, step, record) {
    const ta = st.T[a].tags, tb = st.T[b].tags;
    ta.forEach(t => { if (!tb.has(t)) { bump(st, t, step); if (record) note(st.whyYes, t, st.dishes[a].name); } });
    tb.forEach(t => { if (!ta.has(t)) { bump(st, t, -step); if (record) note(st.whyNo, t, st.dishes[b].name); } });
    diffDims(st, a, b).forEach(k => { st.dimEv[k] = (st.dimEv[k] || 0) + 1; });
  }
  function pick(st, win, set) {
    const lose = set.find(i => i !== win);
    set.forEach(i => st.seen.add(i));
    st.last = null;
    if (lose !== undefined) {
      const p = sigmoid(pref(st, win) - pref(st, lose)), surprise = 1 - p; // 模型原本有多大把握猜中
      shift(st, win, lose, ETA * surprise, true);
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
      const [a, b] = set, p = sigmoid(pref(st, a) - pref(st, b));
      shift(st, a, b, ETA * (0.5 - p), false);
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
      if (st.where === '自己做') setCond(st, { id: 'r:time', type: 'time', max: Math.max(0, Math.max(...set.map(i => TIME[st.dishes[i].time])) - 1), text: '做得快的' });
      else setCond(st, { id: 'r:easy', type: 'easy', text: '吃着不费劲的' });
    }
    else if (reasonId === 'nomeat') setCond(st, { id: 'r:nomeat', type: 'not', tag: '大类:肉', text: '不吃肉' });
    else if (reasonId === 'recent') set.forEach(i => { st.memory[st.dishes[i].name] = 3; });
    else if (set.length === 2) {
      const [a, b] = set, ta = st.T[a].tags, tb = st.T[b].tags;
      ta.forEach(t => { bump(st, t, tb.has(t) ? -ETA : -ETA / 2); note(st.whyNo, t, st.dishes[a].name); });
      tb.forEach(t => { if (!ta.has(t)) bump(st, t, -ETA / 2); note(st.whyNo, t, st.dishes[b].name); });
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
      if (st.asked[a.tag] || st.conds.some(c => c.tag === a.tag) || (st.n[a.tag] || 0) < 2) return; // 至少两次比较作证
      const e = eff(st, a.tag);
      if (Math.abs(e) < ASK_AT) return;
      cands.push({ id: 't:' + a.tag, tag: a.tag, label: a.label, text: a.text, value: Math.abs(e) + (a.form ? 2 : 0), why: ((e > 0 ? st.whyYes : st.whyNo)[a.tag] || []).slice(-3), dir: e > 0 ? 1 : -1 });
    });
    ASK_GRADES.forEach(a => {
      const gr = st.grade[a.dim];
      if (gr.asked || gr.t === null || gr.m < 2 || gr.min > 0 || gr.max < LEVELS[a.dim].length - 1 || !a.when(gr.t)) return;
      cands.push({ id: 'q:' + a.dim, dim: a.dim, text: a.text, yes: a.yes, no: a.no, value: 1 + gr.m / (gr.m + LAMBDA), why: [], dir: 0 });
    });
    // 先问形式，再问分级维度（汤水、辣度、浓淡），最后是荤素和冷热
    let best = null;
    cands.forEach(c => {
      const yes = pool.filter(i => fits(st, i, c, 'yes')).length, no = pool.filter(i => fits(st, i, c, 'no')).length;
      if (yes < 2 || no < 2 || yes / pool.length < ASK_MIN || yes / pool.length > ASK_MAX) return;
      c.kept = yes; c.keptNo = no;
      if (!best || c.value > best.value) best = c;
    });
    return best;
  }
  function answer(st, ask, choice) {
    st.asks++; st.sinceAsk = 0; st.taps++;
    if (ask.tag) {
      st.asked[ask.tag] = true;
      if (choice === 'yes') setCond(st, { id: ask.id, type: 'only', tag: ask.tag, text: '只吃' + ask.label });
      else if (choice === 'no') setCond(st, { id: ask.id, type: 'not', tag: ask.tag, text: '不吃' + ask.label });
      else { st.g[ask.tag] = 0; st.n[ask.tag] = 0; } // 都行：这个分数是误判，清掉
    } else {
      const gr = st.grade[ask.dim];
      gr.asked = true;
      if (choice === 'any') { gr.t = null; gr.m = 0; } else bound(st, ask.dim, ask[choice]);
    }
    fixChampion(st);
  }
  // 撤销一个条件：筛掉的菜回来
  function unsure(st, id) {
    if (id.startsWith('g:')) { const k = id.slice(2); st.grade[k].min = 0; st.grade[k].max = LEVELS[k].length - 1; }
    else st.conds = st.conds.filter(c => c.id !== id);
    fixChampion(st);
  }

  function moreRound(st) { st.extra = st.round + 1 - ROUNDS; st.more = true; }
  function redo(st) {
    if (st.champion !== null) st.dead.add(st.champion);
    st.also.forEach(i => st.dead.add(i));
    Object.keys(st.g).forEach(t => { st.g[t] *= 0.5; });
    Object.assign(st, { champion: null, winners: [], also: [], round: 0, extra: 0, more: false, probed: false, asks: 0, sinceAsk: 0 });
    st.taps++;
  }
  // 选下一道：辣度、浓淡、油量的上下限和"不吃"类条件保留，其他从头学；尽量和已选的菜不一样
  function nextDish(st) {
    const chosen = [st.champion].concat(st.also);
    chosen.forEach(i => { st.picked.push(i); st.dead.add(i); });
    const kept = st.grade;
    Object.assign(st, LEARNED(), { grade: blankGrades() });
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

  const api = { ROUNDS, FEW, MAX_ASKS, ETA, LAMBDA, KAPPA, ASK_AT, PROBE_ROUND, LEVELS, GRADED, REASONS, AVOIDS, DIM_LABEL, VERSION: 'linear-p0',
    create, snapshot, restore, passes, chips, remaining, backups, pref, rank, eff, diffDims, nextSet, pick, both, reject, nextAsk, answer, unsure,
    moreRound, redo, nextDish, finished, totalRounds };
  if (typeof module !== 'undefined') module.exports = api; else root.DishPicker = api;
})(typeof window !== 'undefined' ? window : globalThis);
