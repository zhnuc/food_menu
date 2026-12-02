// 检查引擎是否按 algorithm.md（P1：第十六、十七节）执行，并在 jsdom 里把页面完整走一遍。
// 这些测试只说明"规则写对了"，不说明推荐得好不好。
const fs = require('fs'), path = require('path'), assert = require('assert');
const { JSDOM } = require('jsdom');
const P = require('./picker.js');
const DISHES = require('./dishes.json');

function rng(seed) { let a = seed; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const fresh = (opts = {}, seed = 7) => P.create(DISHES, Object.assign({ mealType: '晚餐', rng: rng(seed) }, opts));
const D = name => { const i = DISHES.findIndex(d => d.name === name); assert(i >= 0, '菜库里没有 ' + name); return i; };
const V0 = P.V0;
const near = (a, b, msg, eps = 1e-9) => assert(Math.abs(a - b) < eps, `${msg || ''} 期望 ${b}，实际 ${a}`);
const formTop = i => DISHES[i].form.split('/')[0];
const isMeat = i => DISHES[i].mains.some(m => ['猪', '牛', '羊', '鸡鸭', '内脏', '其他肉'].includes(m.split('/')[0]));
const sig = x => 1 / (1 + Math.exp(-x));

// ---- 特征向量：维度内平分，父层子层各得一份（algorithm.md 17.1）----
{
  const st = fresh(), x = name => st.T[D(name)].x;
  near(x('葱爆牛肉')['主料:牛'], 1); near(x('葱爆牛肉')['主料:牛/牛肉'], 1);
  near(x('番茄炒蛋')['主料:蛋'], 0.5); near(x('番茄炒蛋')['主料:蔬菜/瓜茄类'], 0.5);
  near(x('火锅')['主料:牛'], 0.25, '火锅主料有四样，每样四分之一');
  near(x('兰州牛肉面')['形式:面粉'], 1); near(x('兰州牛肉面')['形式:面粉/汤面'], 1);
}

// ---- 选了 A 没选 B：严格版更新（algorithm.md 17.4）----
{
  const st = fresh(), a = D('兰州牛肉面'), b = D('宫保鸡丁');
  near(P.pref(st, a), 0, '没有记忆时开始全是 0 分'); near(P.pref(st, D('佛跳墙')), 0, '常见度不参与打分');
  near(P.chance(st, a, b), 0.5);
  P.pick(st, a, [a, b]);
  assert.strictEqual(st.last.p, 0.5, '第一次模型没有把握，猜中概率是一半');
  // 权重为 1 的独有标签：m = V0 × (1 − 0.5) × 1 = 0.2；q = 1/V0 + 1 × 0.25
  near(P.est(st, '形式:面粉').m, V0 * 0.5); near(P.est(st, '形式:面粉').v, 1 / (1 / V0 + 0.25));
  near(P.est(st, '形式:配饭的菜').m, -V0 * 0.5); near(P.est(st, '主料:鸡鸭').m, -V0 * 0.5);
  assert.strictEqual(P.est(st, '冷热:热').n, 0, '两道都有、权重相同的标签不动');
  near(P.est(st, '冷热:热').v, V0);
  // 分级维度：汤水不同，往选中的那一档挪；辣度相同，不动
  near(st.grade.soup.t, 1); assert.strictEqual(st.grade.soup.m, 1); assert.strictEqual(st.grade.heat.t, null);
  assert.strictEqual(st.champion, a); assert.strictEqual(st.round, 1);
  // 第二轮：模型更看好面，但不该太有把握
  const c = D('阳春面'), d = D('青椒肉丝');
  const p = P.chance(st, c, d);
  assert(p > 0.6 && p < 0.85, `学过一次后猜面的把握应在六到八成，实际 ${p.toFixed(3)}`);
  const before = P.est(st, '形式:面粉');
  P.pick(st, c, [c, d]);
  near(st.last.p, +p.toFixed(3), '记下的把握就是事先算的');
  near(P.est(st, '形式:面粉').m - before.m, before.v * (1 - p), '猜中了改得少：v × (1 − p)', 1e-9);
  assert(P.est(st, '形式:面粉').v < before.v, '每比一次不确定程度变小');
}
{
  // 两道都有、权重不同的标签按权重差更新：番茄炒蛋（蛋 0.5）赢了蒸水蛋（蛋 1）
  const st = fresh(), a = D('番茄炒蛋'), b = D('蒸水蛋');
  P.pick(st, a, [a, b]);
  near(P.est(st, '主料:蛋').m, V0 * 0.5 * (0.5 - 1), '"蛋"在赢的那道里权重更小，小幅减分');
  near(P.est(st, '主料:蔬菜').m, V0 * 0.5 * 0.5, '"蔬菜"只在赢的那道里，按权重 0.5 加分');
}
{
  // 猜错了改得多
  const st = fresh(), a = D('兰州牛肉面'), b = D('宫保鸡丁'), c = D('阳春面'), d = D('青椒肉丝');
  P.pick(st, a, [a, b]);
  const before = P.est(st, '形式:配饭的菜').m;
  P.pick(st, d, [d, c]);
  assert(st.last.p < 0.5); assert(P.est(st, '形式:配饭的菜').m - before > V0 * 0.5 * 0.9, '猜错时步子要比第一次大');
}
{
  // 不确定程度大时，预测往 50% 收：同样的分差，把握小的那对更接近一半
  const st = fresh(), a = D('葱爆牛肉'), b = D('清蒸鲈鱼');
  st.m['主料:牛'] = 1; st.q['主料:牛'] = 1 / V0;
  const loose = P.chance(st, a, b);
  st.q['主料:牛'] = 100;
  const tight = P.chance(st, a, b);
  assert(loose > 0.5 && tight > loose, `没把握时 ${loose.toFixed(3)} 应比有把握时 ${tight.toFixed(3)} 更接近一半`);
  assert(tight < sig(P.pref(st, a) - P.pref(st, b)) + 1e-9, '其他没比过的标签也算进不确定程度，所以不会超过不带修正的 sigmoid');
}
{
  // 标签多的菜不占便宜：维度内平分
  const st = fresh(), one = D('葱爆牛肉'), many = D('火锅');
  st.m['主料:牛'] = 1; st.q['主料:牛'] = 10;
  assert(P.pref(st, one) > P.pref(st, many), '只有牛肉的菜应该比什么都有的火锅加得多');
}

// ---- 都不想吃 ----
{
  // 没说原因：u = (x_A + x_B)/2，m −= v·u，q += 0.25·u²
  const st = fresh(), a = D('兰州牛肉面'), b = D('宫保鸡丁');
  P.reject(st, [a, b], 'other');
  near(P.est(st, '冷热:热').m, -V0, '两道都有的扣一整步'); near(P.est(st, '形式:面粉').m, -V0 / 2); near(P.est(st, '形式:配饭的菜').m, -V0 / 2);
  near(P.est(st, '冷热:热').v, 1 / (1 / V0 + 0.25));
  assert(!P.passes(st, a) && !P.passes(st, b), '这两道不再出现');
  assert.strictEqual(P.chips(st).length, 0); assert.strictEqual(st.round, 0);
}
{
  // 太辣了：上限降到这两道里较低的再降一档，微辣的还在
  const st = fresh(), a = D('麻婆豆腐'), b = D('水煮鱼');
  P.reject(st, [a, b], 'spicy');
  assert.strictEqual(st.grade.heat.max, 1);
  assert.deepStrictEqual(P.chips(st), [{ id: 'g:heat', text: '最多微辣' }]);
  assert(P.passes(st, D('宫保鸡丁')), '微辣的菜要留着'); assert(!P.passes(st, D('麻辣香锅')), '辣的要筛掉');
  assert.strictEqual(P.est(st, '主料:鱼').n, 0, '说了原因就不扣其他标签');
  P.unsure(st, 'g:heat');
  assert(P.passes(st, D('麻辣香锅')), '撤销后筛掉的菜回来'); assert(!P.passes(st, a), '被拒的两道不回来');
  const st2 = fresh(); P.reject(st2, [D('宫保鸡丁'), D('回锅肉')], 'spicy');
  assert.deepStrictEqual(P.chips(st2).map(c => c.text), ['不要辣']);
}
{
  const st = fresh(); P.reject(st, [D('锅包肉'), D('地三鲜')], 'heavy');
  assert.strictEqual(st.grade.oil.max, 1); assert(!P.passes(st, D('炸鸡')) && P.passes(st, D('宫保鸡丁')));
  const st2 = fresh(); P.reject(st2, [D('清蒸鲈鱼'), D('白灼菜心')], 'bland');
  assert.strictEqual(st2.grade.rich.min, 1); assert(!P.passes(st2, D('蒸水蛋')) && P.passes(st2, D('宫保鸡丁')));
  const st3 = fresh(); P.reject(st3, [D('回锅肉'), D('宫保鸡丁')], 'nomeat');
  assert.deepStrictEqual(P.chips(st3).map(c => c.text), ['不吃肉']);
  assert(!P.passes(st3, D('红烧肉')) && P.passes(st3, D('清蒸鲈鱼')) && P.passes(st3, D('番茄炒蛋')));
  const out = fresh(); P.reject(out, [D('白灼虾'), D('糖醋排骨')], 'hassle');
  assert(!P.passes(out, D('清蒸鲈鱼')) && !P.passes(out, D('油焖大虾')) && P.passes(out, D('宫保鸡丁')));
  assert(P.passes(out, D('东坡肉')), '太麻烦只管吃着费不费劲，不管做得慢不慢');
}
// ---- 情境和忌口是硬条件 ----
{
  const st = fresh({ avoid: ['内脏', '生食'] });
  assert(!P.passes(st, D('夫妻肺片')) && !P.passes(st, D('三文鱼刺身')));
  assert(!P.passes(st, D('豆浆')), '晚餐不出只在早餐吃的'); assert(P.passes(st, D('宫保鸡丁')));
}

// ---- 简单吃点 / 吃顿好的：不对路的扣分、出菜时优先对路的，但不筛掉（algorithm.md 第二十节）----
{
  assert(DISHES[D('红烧肉')].fancy && DISHES[D('清蒸大闸蟹')].fancy && DISHES[D('火锅')].fancy, '硬菜、贵的、锅类算丰盛');
  assert(!DISHES[D('兰州牛肉面')].fancy && !DISHES[D('番茄炒蛋')].fancy && !DISHES[D('宫保鸡丁')].fancy, '面、家常小炒算简单');
  const simple = fresh({ occasion: '简单' }), rich = fresh({ occasion: '丰盛' });
  assert(P.passes(rich, D('兰州牛肉面')) && P.passes(simple, D('红烧肉')), '不筛掉');
  near(P.rank(simple, D('兰州牛肉面')) - P.rank(simple, D('红烧肉')), P.OCCASION, '简单吃点时丰盛的菜扣分');
  near(P.rank(rich, D('红烧肉')) - P.rank(rich, D('兰州牛肉面')), P.OCCASION, '吃顿好的时简单的菜扣分');
  near(P.rank(fresh(), D('红烧肉')), P.rank(fresh(), D('兰州牛肉面')), '没选时不影响');
  for (const occ of ['简单', '丰盛']) {
    let hit = 0, n = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const st = fresh({ occasion: occ }, seed);
      for (let r = 0; r < P.ROUNDS; r++) {
        const set = P.nextSet(st);
        set.forEach(i => { n++; if (DISHES[i].fancy === (occ === '丰盛')) hit++; });
        P.pick(st, set[seed % 2], set);
      }
    }
    assert(hit / n > 0.8, `${occ}：出现的菜八成以上要对路，实际 ${(hit / n * 100).toFixed(0)}%`);
  }
}

// ---- 忌口：从选择里学，和普通标签同一个门槛再问（algorithm.md 第十九节）----
{
  const st = fresh(), w = D('宫保鸡丁');
  near(st.T[D('夫妻肺片')].x['忌口:内脏'], 1, '忌口也是打分的一个维度');
  const offal = ['夫妻肺片', '爆炒腰花', '九转大肠', '肥肠粉', '卤煮火烧'].map(D);
  let ask = null, losses = 0;
  for (const l of offal) {
    P.pick(st, w, [w, l]); losses++;
    ask = P.nextAsk(st);
    while (ask && !ask.avoid) { P.answer(st, ask, 'any'); st.sinceAsk = 1; ask = P.nextAsk(st); }
    if (ask) break;
  }
  assert(ask && ask.avoid === '内脏', '内脏菜连着输，应该问是不是不吃内脏');
  const e = P.est(st, '忌口:内脏');
  assert(e.m < 0 && -e.m / Math.sqrt(e.v) >= P.ASK_SD, '和普通标签同一个门槛');
  assert(losses >= 2, `至少输两次才问，实际 ${losses} 次`);
  assert.deepStrictEqual(ask.choices.map(c => c.label), ['不是', '今天不想', '以后别推']);
  const snap = P.snapshot(st), total = P.remaining(st);
  // 对，以后别推：变成长期硬条件，顶上显示，可撤销
  P.answer(st, ask, 'yes');
  assert.deepStrictEqual(st.avoid, ['内脏']);
  assert.deepStrictEqual(P.chips(st).find(c => c.id === 'v:内脏'), { id: 'v:内脏', text: '不推内脏', lasting: true });
  DISHES.forEach((d, i) => { if (P.passes(st, i)) assert(!d.avoid.includes('内脏')); });
  P.unsure(st, 'v:内脏'); assert.strictEqual(P.remaining(st), total, '撤销后回来');
  // 只是今天不想：只在这一次筛掉
  P.restore(st, snap); st.avoid = []; P.answer(st, ask, 'today');
  assert.deepStrictEqual(st.avoid, []); assert(P.chips(st).some(c => c.text === '今天不要内脏'));
  // 不是：分数清零，不再问
  P.restore(st, snap); st.avoid = []; P.answer(st, ask, 'any');
  assert.strictEqual(P.est(st, '忌口:内脏').m, 0); assert.strictEqual(P.chips(st).length, 0);
  // 以前答过"不是"的，新的一次也不问
  const st2 = fresh({ noAsk: ['内脏'] });
  offal.forEach(l => P.pick(st2, w, [w, l]));
  for (let k = 0; k < 4; k++) { const a = P.nextAsk(st2); if (!a) break; assert.notStrictEqual(a.avoid, '内脏'); P.answer(st2, a, 'any'); st2.sinceAsk = 1; }
  // 选中了带它的菜，不会问
  const st3 = fresh(); offal.forEach(l => P.pick(st3, l, [l, w]));
  for (let k = 0; k < 4; k++) { const a = P.nextAsk(st3); if (!a) break; assert(!a.avoid, '喜欢的不会被问成忌口'); P.answer(st3, a, 'any'); st3.sinceAsk = 1; }
}

// ---- 跨次记忆（algorithm.md 16.2、17.5）----
const DAYMS = 864e5, T0 = Date.parse('2026-11-01T12:00:00Z');
const fakeRun = (day, meal, winner, opponents, extra = {}) => Object.assign({
  id: 'r' + day + winner, startedAt: new Date(T0 + day * DAYMS).toISOString(), meal, status: 'done',
  dishes: [{ name: winner, taps: 6, ms: 1000 }], screens: opponents.map(o => ({ dish: 1, shown: [winner, o], pick: winner })),
}, extra);
{
  // 没有记录：和没有记忆一样
  const empty = P.buildProfile(DISHES, [], { now: T0 });
  assert.strictEqual(empty.k, 0);
  const st = fresh({ profile: empty });
  assert.strictEqual(st.fromMemory, false); near(P.pref(st, D('兰州牛肉面')), 0);
}
{
  // 连着几次晚餐都定了面：长期口味里"面粉"为正，新一次从它的一半起步，但不确定程度不低于起步下限
  const runs = [0, 2, 4].map(d => fakeRun(d, '晚餐', ['兰州牛肉面', '阳春面', '红烧牛肉面'][d / 2], ['宫保鸡丁', '回锅肉', '麻辣香锅']));
  const prof = P.buildProfile(DISHES, runs, { now: T0 + 5 * DAYMS });
  assert.strictEqual(prof.k, 3); assert.strictEqual(prof.meals['晚餐'].k, 3);
  assert(prof.all.m['形式:面粉'] > 0 && prof.all.m['形式:配饭的菜'] < 0);
  assert.deepStrictEqual(P.favorites(prof).slice(0, 1), ['形式:面粉'], '记得你常吃：粉面');
  const st = fresh({ profile: prof });
  assert(st.fromMemory);
  const longMean = (3 / 6) * prof.meals['晚餐'].m['形式:面粉'] + (3 / 6) * prof.all.m['形式:面粉'];
  near(P.est(st, '形式:面粉').m, P.START_SHARE * longMean, '起步只带一半');
  assert(P.est(st, '形式:面粉').v >= P.START_EXTRA && P.est(st, '形式:面粉').v <= V0, '起步的不确定程度留出今天变化的余地');
  assert(P.rank(st, D('排骨面')) > P.rank(st, D('糖醋排骨')), '有记忆时一开始就更偏面');
  assert(st.grade.soup.t !== null, '平时的汤水档位也带进来');
  assert.strictEqual(P.nextAsk(st), null, '今天还没比过，不只凭历史就问');
  // 不同餐别：早餐没有记录，按 k/(k+3) 全用总的那一套
  const morning = fresh({ profile: prof, mealType: '早餐' });
  near(P.est(morning, '形式:面粉').m, P.START_SHARE * prof.all.m['形式:面粉']);
}
{
  // 遗忘：同样的记录，隔得越久估计值越小、越没把握
  const runs = [fakeRun(0, '晚餐', '兰州牛肉面', ['宫保鸡丁'])];
  const soon = P.buildProfile(DISHES, runs, { now: T0 + 1 * DAYMS }), late = P.buildProfile(DISHES, runs, { now: T0 + 200 * DAYMS });
  assert(late.all.m['形式:面粉'] < soon.all.m['形式:面粉'] && late.all.m['形式:面粉'] > 0);
  near(1 / late.all.q['形式:面粉'], V0, '200 天后不确定程度回到上限');
  // "不会吃"的不学，"也许"学一半，忘掉之前的不算
  assert.strictEqual(P.buildProfile(DISHES, [fakeRun(0, '晚餐', '兰州牛肉面', ['宫保鸡丁'], { wouldEat: '不会' })], { now: T0 }).k, 0);
  const half = P.buildProfile(DISHES, [fakeRun(0, '晚餐', '兰州牛肉面', ['宫保鸡丁'], { wouldEat: '也许' })], { now: T0 });
  near(half.all.m['形式:面粉'], soon.all.m['形式:面粉'] / Math.pow(0.995, 1) * 0.5, '也许只学一半', 1e-6);
  assert.strictEqual(P.buildProfile(DISHES, runs, { now: T0 + DAYMS, forgetBefore: T0 + 1 }).k, 0, '忘掉之前的记录不再算');
}
{
  // 最近吃过：同品类的菜排序往后放，几天后消退
  const runs = [fakeRun(0, '晚餐', '兰州牛肉面', ['宫保鸡丁'])];
  const st1 = fresh({ profile: P.buildProfile(DISHES, runs, { now: T0 + 0.5 * DAYMS }), recent: P.buildProfile(DISHES, runs, { now: T0 + 0.5 * DAYMS }).recent });
  const st6 = fresh({ recent: P.buildProfile(DISHES, runs, { now: T0 + 6 * DAYMS }).recent });
  assert(st1.near[D('红烧牛肉面')] > 0.2, '昨天刚吃牛肉面，同品类的汤面往后放');
  assert(st6.near[D('红烧牛肉面')] < st1.near[D('红烧牛肉面')]);
  near(st1.near[D('清炒时蔬')], 0, '不相干的菜不受影响');
}

// ---- 每轮出哪两道 ----
const diffCounts = [], kinds = {};
for (let seed = 1; seed <= 300; seed++) {
  const st = fresh({ avoid: ['内脏'] }, seed), pickRng = rng(seed + 999), seen = new Set(), roundKinds = [];
  for (let r = 0; r < P.ROUNDS; r++) {
    const exposedBefore = Object.assign({}, st.shown), champ = st.champion;
    const set = P.nextSet(st);
    assert.strictEqual(set.length, 2);
    set.forEach(i => { assert(P.passes(st, i)); assert(!DISHES[i].avoid.includes('内脏'), '忌口的菜不能出现'); });
    const other = set.find(i => i !== champ);
    if (r === 0) {
      assert.strictEqual(champ, null);
      set.forEach(i => assert.strictEqual(DISHES[i].c, 3, '第一轮要是常见菜'));
      assert.notStrictEqual(formTop(set[0]), formTop(set[1]), '第一轮两道的形式大类要不同');
    } else {
      assert(set.includes(champ), `第 ${r + 1} 轮上一轮选中的要留下`);
      assert(!seen.has(other), '挑战者不能是出现过的菜');
    }
    if (r === 1) { assert.strictEqual(st.kind, 'coarse'); assert.notStrictEqual(formTop(other), formTop(champ), '第二轮再换一个形式大类'); }
    if (r >= 2) assert(['probe', 'controlled'].includes(st.kind));
    if (st.kind === 'controlled') {
      const diffs = P.diffDims(st, champ, other);
      assert(diffs.includes(st.focus), `控制对比要在试探的维度（${st.focus}）上有差别`);
      diffCounts.push(diffs.length);
    }
    if (st.kind === 'probe') {
      assert.strictEqual(r, P.PROBE_ROUND);
      assert([...P.create(DISHES, {}).T[other].tags].some(t => !exposedBefore[t]), '探测轮的菜要带没出现过的标签');
    }
    roundKinds.push(st.kind); kinds[st.kind] = (kinds[st.kind] || 0) + 1;
    set.forEach(i => seen.add(i));
    P.pick(st, set[pickRng() < 0.5 ? 0 : 1], set);
  }
  assert.strictEqual(roundKinds.filter(k => k === 'probe').length, 1, '6 轮里正好 1 轮探测');
  assert(P.finished(st));
  const bk = P.backups(st);
  assert.strictEqual(bk.length, 3); assert(!bk.includes(st.champion)); bk.forEach(i => assert(P.passes(st, i)));
}
diffCounts.sort((a, b) => a - b);
const median = diffCounts[diffCounts.length >> 1], within2 = diffCounts.filter(n => n <= 2).length / diffCounts.length;
console.log(`控制对比：两道菜相差的维度数 中位数 ${median}，不超过 2 个的占 ${(within2 * 100).toFixed(0)}%；各类轮次`, kinds);
assert(median <= 2, '控制对比的两道菜应该只差一两个维度');

// ---- 问一句：对 / 不想吃 / 都行 ----
const askSetup = () => {
  const st = fresh(), a = D('兰州牛肉面'), b = D('宫保鸡丁'), c = D('火锅');
  P.pick(st, a, [a, b]);
  assert.strictEqual(P.nextAsk(st), null, '只比过一次不问');
  P.pick(st, a, [a, c]);
  return st;
};
{
  const st = askSetup(), ask = P.nextAsk(st);
  assert(ask, '同一类赢了两次、分数够了应该问');
  assert.strictEqual(ask.tag, '形式:面粉'); assert.strictEqual(ask.text, '想吃粉面这类吗？');
  const e = P.est(st, '形式:面粉'); assert(e.m / Math.sqrt(e.v) >= P.ASK_SD && e.n >= 1);
  assert.deepStrictEqual(ask.why, ['兰州牛肉面']);
  const snap = P.snapshot(st), total = P.remaining(st);
  assert.strictEqual(ask.kept + ask.keptNo, total, '对和不想吃剩下的加起来等于现在的');
  // 对：只留这一类
  P.answer(st, ask, 'yes');
  assert.deepStrictEqual(P.chips(st).map(c => c.text), ['只吃粉面']);
  assert.strictEqual(P.remaining(st), ask.kept);
  DISHES.forEach((d, i) => { if (P.passes(st, i)) assert.strictEqual(formTop(i), '面粉'); });
  assert.strictEqual(P.nextAsk(st), null, '刚问完不连着问');
  P.unsure(st, ask.id); assert.strictEqual(P.remaining(st), total, '撤销后菜回来');
  // 不想吃：筛掉这一类，留下的那道也跟着没了
  P.restore(st, snap); P.answer(st, ask, 'no');
  assert.deepStrictEqual(P.chips(st).map(c => c.text), ['不吃粉面']);
  DISHES.forEach((d, i) => { if (P.passes(st, i)) assert.notStrictEqual(formTop(i), '面粉'); });
  assert.strictEqual(st.champion, null, '留下的菜被筛掉后要清空');
  // 都行：分数清零，不筛菜，也不再问这一项
  P.restore(st, snap); P.answer(st, ask, 'any');
  assert.strictEqual(P.chips(st).length, 0); assert.strictEqual(P.remaining(st), total);
  assert.strictEqual(P.est(st, '形式:面粉').m, 0); assert(P.est(st, '形式:面粉').v < P.V0, '都行时不确定程度不动');
  P.pick(st, D('兰州牛肉面'), [D('兰州牛肉面'), D('麻辣香锅')]);
  const again = P.nextAsk(st); assert(!again || again.tag !== '形式:面粉', '答过都行就不再问这一项');
  // 上一步能完全退回
  P.restore(st, snap);
  assert.strictEqual(st.asks, 0); assert.strictEqual(P.chips(st).length, 0); assert(P.est(st, '形式:面粉').m > 0);
}
{
  // 分级维度也能问：连着两次选不辣的，问"想吃辣的吗"，答不想吃就变成上限
  const st = fresh(), a = D('清蒸鲈鱼');
  P.pick(st, a, [a, D('豆瓣鱼')]); P.pick(st, a, [a, D('剁椒鱼头')]);
  assert(st.grade.heat.t <= 0.7 && st.grade.heat.m === 2, '辣度想要的那一档应该往不辣走，实际 ' + st.grade.heat.t);
  let ask, found = null;
  for (let k = 0; k < 6 && (ask = P.nextAsk(st)); k++) { if (ask.dim === 'heat') { found = ask; break; } P.answer(st, ask, 'any'); st.sinceAsk = 1; }
  assert(found, '辣度有把握时应该问'); assert.strictEqual(found.text, '想吃辣的吗？');
  const snap = P.snapshot(st);
  P.answer(st, found, 'no'); assert.strictEqual(st.grade.heat.max, 0); assert.deepStrictEqual(P.chips(st).map(c => c.text).filter(t => /辣/.test(t)), ['不要辣']);
  P.restore(st, snap); P.answer(st, found, 'yes'); assert.strictEqual(st.grade.heat.min, 1);
  P.restore(st, snap); P.answer(st, found, 'any'); assert.strictEqual(st.grade.heat.t, null); assert.strictEqual(st.grade.heat.max, 3);
}

// ---- 两个都想吃、再比一轮、重选、下一道 ----
{
  const st = fresh(), a = D('兰州牛肉面'), b = D('宫保鸡丁'), c = D('阳春面');
  P.pick(st, a, [a, b]);
  const gap = P.pref(st, a) - P.pref(st, c);
  P.both(st, [a, c]);
  assert.strictEqual(st.champion, a); assert.deepStrictEqual(st.also, [c]);
  assert(Math.abs(P.pref(st, a) - P.pref(st, c)) < Math.abs(gap) + 1e-9, '都想吃会把两道的分数往一起拉');
  P.reject(st, [D('麻婆豆腐'), D('水煮鱼')], 'spicy');
  P.answer(st, { id: 't:形式:面粉', tag: '形式:面粉', label: '粉面' }, 'yes');
  const chosen = P.nextDish(st);
  assert.deepStrictEqual(chosen, [a, c]); assert(!P.passes(st, a) && !P.passes(st, c), '已选的不再出现');
  assert.strictEqual(st.grade.heat.max, 1, '辣度上限带到下一道'); assert.deepStrictEqual(P.chips(st).map(x => x.text), ['最多微辣'], '形式条件不带到下一道');
  assert.deepStrictEqual(st.m, {}); assert.deepStrictEqual(st.q, {}); assert.strictEqual(st.round, 0);
  assert(st.variety[D('排骨面')] < 0, '已经有面了，别的主食少推');
}
{
  const st = fresh(); let set = P.nextSet(st); P.pick(st, set[0], set);
  const champ = st.champion;
  for (let r = 1; r < P.ROUNDS; r++) { set = P.nextSet(st); P.pick(st, st.champion, set); }
  assert(P.finished(st)); P.moreRound(st); assert(!P.finished(st));
  set = P.nextSet(st); assert(set.includes(champ)); assert.strictEqual(st.kind, 'controlled');
  P.pick(st, champ, set); assert(P.finished(st), '只多比一轮');
  P.redo(st); assert.strictEqual(st.champion, null); assert(!P.passes(st, champ), '重选时原来那道不再出现');
}

// ---- 乱点也不出错：硬条件从不违反 ----
{
  let asks = 0, runs = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const r = rng(seed * 31), avoid = seed % 3 ? [] : ['带骨带刺', '羊膻'];
    const st = fresh({ avoid, occasion: [null, '简单', '丰盛'][seed % 3], mealType: ['早餐', '午餐', '晚餐', '夜宵'][seed % 4] }, seed);
    for (let step = 0; step < 60 && !P.finished(st); step++) {
      const ask = P.nextAsk(st);
      if (ask) { asks++; P.answer(st, ask, ['yes', 'no', 'any'][Math.floor(r() * 3)]); assert(st.asks <= P.MAX_ASKS); continue; }
      const set = P.nextSet(st);
      if (set.length < 2) break;
      set.forEach(i => { assert(P.passes(st, i)); assert(!DISHES[i].avoid.some(a => avoid.includes(a))); });
      const x = r();
      if (x < 0.1) P.reject(st, set, P.REASONS[Math.floor(r() * P.REASONS.length)].id);
      else if (x < 0.15) P.both(st, set);
      else P.pick(st, set[r() < 0.5 ? 0 : 1], set);
    }
    runs++;
  }
  console.log(`乱点 ${runs} 次没有出错，平均每次问 ${(asks / runs).toFixed(1)} 句`);
}

// ---- 页面流程 ----
const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://example.test/',
  // 页面按当前时间选餐别，固定成晚上，测试结果不随跑的时间变
  beforeParse(w) { w.Date.prototype.getHours = () => 19; } });
const { window } = dom, doc = window.document;
const errors = []; window.addEventListener('error', e => errors.push(e.message));
const click = el => { assert(el, '要点的按钮不存在'); el.dispatchEvent(new window.MouseEvent('click', { bubbles: true })); };
const $ = s => doc.querySelector(s), $$ = s => [...doc.querySelectorAll(s)];
const modalOpen = () => !$('#modal').hidden;
const runs = () => JSON.parse(window.localStorage.getItem('dishGuess.runs.v6') || '[]');
const dishOf = name => DISHES.find(d => d.name === name);
const skipAsks = () => { while ($('#askAny')) click($('#askAny')); };
const pickFirst = () => { skipAsks(); if (!modalOpen()) click($$('.dish')[0]); skipAsks(); };

// 一打开先问简单吃点还是吃顿好的，默认选中上次的（第一次是简单）；没有忌口开关，也没有外面吃 / 自己做
assert.strictEqual($('#card .prompt').textContent, '简单吃点，还是吃顿好的？');
assert.deepStrictEqual($$('[data-start-occasion]').map(b => b.textContent), ['简单吃点', '吃顿好的']);
assert($('[data-start-occasion="简单"]').classList.contains('pri'));
assert.strictEqual($$('[data-avoid]').length, 0, '不再有手动的忌口开关');
assert.strictEqual($$('[data-where]').length, 0, '不再有外面吃 / 自己做');
click($('[data-start-occasion="简单"]'));
// 然后第一轮是两道菜，还没有"就吃它"，顶上显示还剩多少
assert.strictEqual($$('#card .dish').length, 2, '选完就出两道菜');
assert.strictEqual(JSON.parse(window.localStorage.getItem('dishGuess.prefs.v1')).occasion, '简单');
assert($('#both'));
assert(!$('#settle'), '第一轮还没有可以定的菜');
assert(/还剩/.test($('#state').textContent));
const left0 = +$('#state .left b').textContent;
const second = $$('.dish strong')[1].textContent;
click($$('.dish')[1]);
assert.strictEqual($$('.dish').length, 2);
assert.strictEqual($('.dish.champ strong').textContent, second, '选中的菜要留下来接着比');
assert($('#settle'), '选过一道就能点"就吃它"');
assert(+$('#state .left b').textContent < left0, '输掉的菜要从还剩里扣掉');
{
  const s = runs()[0].screens[0];
  assert.strictEqual(s.shown.length, 2); assert.strictEqual(s.kind, 'coarse'); assert.strictEqual(s.p, 0.5); assert.strictEqual(s.pick, second);
  assert.strictEqual(runs()[0].occasion, '简单'); assert.deepStrictEqual(runs()[0].avoid, []); assert.strictEqual(runs()[0].tagsVersion, 'v3');
}

// 都不想吃 -> 滚轮
click($('#none'));
assert($('#wheel'), '都不想吃后要出现滚轮');
assert.strictEqual($$('#wheel button').length, P.REASONS.length);
assert.strictEqual($('#wheel button.on').textContent, P.REASONS[0].label, '滚轮默认停在第一项');
assert.strictEqual($$('#wheel button.on').length, 1, '滚轮只选中一行');
click($('#back')); assert.strictEqual($$('.dish').length, 2, '返回后回到这一轮');
click($('#none'));
const wheel = $('#wheel');
wheel.scrollTop = 52 * 2; wheel.dispatchEvent(new window.Event('scroll'));
assert.strictEqual($('#wheel button.on').textContent, P.REASONS[2].label, '滚动后选中项要跟着变');
const spicyRow = P.REASONS.findIndex(r => r.id === 'spicy');
click($$('#wheel button')[spicyRow]);
assert.strictEqual($('#wheel button.on').textContent, '太辣了');
assert.strictEqual($('#card .dish'), null, '点一行只是选中，不会马上换菜');
wheel.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
assert.strictEqual($('#wheel button.on').textContent, P.REASONS[2].label);
wheel.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
assert.strictEqual($('#wheel button.on').textContent, '太辣了');
click($('#wheelGo'));
assert.strictEqual($$('.dish').length, 2, '说完原因后要换两道');
assert.strictEqual(runs()[0].screens.at(-1).reason, 'spicy');
assert.strictEqual(runs()[0].mode, 'linear'); assert.strictEqual(runs()[0].version, 9);
// "太辣了"变成辣度上限：顶上出现条件，点一下撤销，上一步也能退回
assert(/^(不要辣|最多.+) ×$/.test($('#state .pill').textContent.trim()), $('#state .pill').textContent);
const capped = +$('#state .left b').textContent;
click($('#state .pill'));
assert.strictEqual($('#state .pill'), null, '点条件就撤销');
assert(+$('#state .left b').textContent > capped, '撤销后筛掉的菜要回来');
assert.strictEqual(runs()[0].screens.at(-1).untag, 'g:heat');
assert.strictEqual($$('.dish').length, 2, '撤销不换当前这一对');
click($('#undo')); assert($('#state .pill'), '上一步要回到撤销之前');
click($('#undo')); assert($$('.dish').length === 2, '上一步要回到菜'); assert.strictEqual($('#state .pill'), null);
pickFirst();
for (let g = 0; g < 10 && !modalOpen(); g++) pickFirst();
assert(modalOpen(), '比完要弹确认');
assert($('#sheet img'), '确认弹窗要有图');
assert($$('#sheet .tag').length > 5, '确认时要列出标签给人挑错');
assert(/备选/.test($('#sheet').textContent), '要给备选');
// 再比一轮 + 两个都想吃
click($('#more')); assert(!modalOpen()); assert.strictEqual($$('.dish').length, 2);
click($('#both')); assert(modalOpen(), '再比一轮后回到确认');
assert(/选定这 2 道菜/.test($('#confirm').textContent));
click($('#confirm')); assert(!modalOpen());
assert.strictEqual(runs().at(-1).dishes.length, 2);
assert.strictEqual(runs().at(-1).dishes[0].backups.length, 3);
assert.strictEqual($('#state').textContent, '', '选完这道时不显示还剩');
// 下一道：已选的不再出现
click($('#another'));
const chosen = runs().at(-1).dishes.map(d => d.name);
for (let g = 0; g < 12 && !modalOpen(); g++) {
  skipAsks(); if (modalOpen()) break;
  $$('.dish strong').forEach(x => assert(!chosen.includes(x.textContent), '已选的菜不应该再出现'));
  click($$('.dish')[0]);
}
skipAsks();
click($('#confirm')); click($('#finish'));
assert($('[data-rate="wouldEat"]') && $('[data-rate="effort"]'), '结束要问会不会吃、累不累');
click($('[data-rate="wouldEat"][data-v="会"]')); click($('[data-rate="effort"][data-v="不累"]'));
const rec = runs().at(-1);
assert.strictEqual(rec.status, 'done'); assert.strictEqual(rec.wouldEat, '会'); assert.strictEqual(rec.effort, '不累');
assert(rec.dishes.length >= 3);
assert(rec.dishes.filter(d => !d.both).every(d => d.taps > 0 && d.ms >= 0));
// 再来一次：又先问在哪吃
click($('#again'));
assert($('[data-start-occasion]'), '再来一次也先问');
click($('[data-start-occasion="丰盛"]'));
$$('.dish strong').forEach(x => assert(dishOf(x.textContent).fancy, x.textContent + ' 应该是丰盛的'));
assert.strictEqual($$('.dish').length, 2);
// 有过定下来的记录，再开始时从平时的口味起步；忘掉以后从零开始，记录本身还在
assert(!$('#memo').hidden && /按你平时的口味起步/.test($('#memo').textContent), '有记录后要说明从平时的口味起步');
assert(runs().length >= 1);
click($('#forgetTaste'));
assert($('#memo').hidden, '忘掉以后不再按平时的口味起步');
assert(JSON.parse(window.localStorage.getItem('dishGuess.prefs.v1')).forgetBefore > 0);
assert(runs().length >= 1 && runs()[0].status === 'done', '忘掉口味不删记录');
click($('#both')); assert($('.note'), '要显示也想吃');
// 改餐别算放弃这次，菜都属于这一顿
click($('[data-meal="早餐"]'));
assert.strictEqual(runs().at(-1).status, 'quit');
$$('.dish strong').forEach(x => assert(dishOf(x.textContent).meals.includes('早餐'), x.textContent));
assert.strictEqual($$('#statTable tr').length, 2, '统计表只有一行');
// 改餐别不再问
click($('[data-meal="晚餐"]'));
assert.strictEqual($$('.dish').length, 2, '改餐别不再问');


// 手势工具
const swipeOn = (box, dx, dy = 0) => {
  const fire = (type, x, y) => box.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0 }));
  fire('pointerdown', 100, 200);
  for (let k = 1; k <= 8; k++) fire('pointermove', 100 + dx * k / 8, 200 + dy * k / 8);
  fire('pointerup', 100 + dx, 200 + dy);
};
const swipe = (dx, dy = 0) => swipeOn($('#pair'), dx, dy);
const lastScreen = () => runs().at(-1).screens.at(-1);
(async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const ready = async () => { await wait(80); skipAsks(); if (modalOpen()) click($('#more')); };
  let [left, right] = $$('.dish strong').map(x => x.textContent);
  swipe(120);
  assert.strictEqual(lastScreen().pick, right, '向右滑选右边'); assert.strictEqual(lastScreen().via, 'swipe');
  assert.deepStrictEqual(lastScreen().shown, [left, right], '记录里的顺序就是左右位置');
  await ready();
  [left, right] = $$('.dish strong').map(x => x.textContent);
  swipe(-120);
  assert.strictEqual(lastScreen().pick, left, '向左滑选左边');
  await ready();
  let n = runs().at(-1).screens.length;
  swipe(20); await wait(80);
  assert.strictEqual(runs().at(-1).screens.length, n, '横着滑得不够远不选');
  swipe(0, -20); await wait(80);
  assert.strictEqual(runs().at(-1).screens.length, n, '竖着滑得不够远不选');
  // 上滑：两个都想吃
  const alsoBefore = $$('.note b').length;
  swipe(0, -120);
  assert.strictEqual(lastScreen().pick, '两个都想吃'); assert.strictEqual(lastScreen().via, 'swipe');
  await ready();
  assert($$('.note b').length > alsoBefore, '上滑后要显示也想吃');
  // 下滑：都不想吃，出现滚轮，记下是滑的
  swipe(0, 120); await wait(80);
  assert($('#wheel'), '下滑后要出现滚轮');
  click($('#wheelGo'));
  assert.strictEqual(lastScreen().pick, '都不想吃'); assert.strictEqual(lastScreen().via, 'swipe'); assert.strictEqual(lastScreen().reason, P.REASONS[0].id);
  await ready();
  // 斜着滑：只算一开始的方向
  [left, right] = $$('.dish strong').map(x => x.textContent);
  swipe(120, 60);
  assert.strictEqual(lastScreen().pick, right, '偏横的斜滑算向右');
  await ready();
  // 点"↑""↓"也能用
  click($('#both')); assert.strictEqual(lastScreen().via, 'tap');
  await ready();
  click($('#none')); assert($('#wheel')); click($('#back'));
  // 上下方向键
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); assert($('#wheel'), '向下键等于都不想吃'); click($('#back'));
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); assert.strictEqual(lastScreen().via, 'key');
  await ready();
  click($$('.dish')[0]);
  assert.strictEqual(lastScreen().via, 'tap');
  await ready();
  [left, right] = $$('.dish strong').map(x => x.textContent);
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.strictEqual(lastScreen().pick, right); assert.strictEqual(lastScreen().via, 'key');
  await wait(80);

  // ---- 提问页面：对、不想吃、都行、滑动、方向键、上一步都走一遍 ----
  // 一直选留下的那道，同一类赢两次就会问；问不问取决于抽到的菜，没问到就重新开始
  const untilAsk = () => {
    for (let tries = 0; tries < 40 && !$('#askYes'); tries++) {
      click($('[data-meal="晚餐"]'));
      for (let g = 0; g < 8 && !$('#askYes') && !modalOpen(); g++) click($('.dish.champ') || $$('.dish')[0]);
    }
    assert($('#askYes'), '多试几次应该能问到');
  };
  untilAsk();
  assert(/^想吃.+吗？$/.test($('#card .prompt').textContent), '问题统一问成"想吃 X 吗"');
  assert.deepStrictEqual($$('.answers button').map(b => b.textContent), ['不想吃', '都行', '对'], '三个回答');
  const nums = $('#card').textContent.match(/选“对”还剩 (\d+) 道，选“不想吃”还剩 (\d+) 道/);
  assert(nums, '要说清楚两种回答各剩多少');
  assert.strictEqual($$('.dish').length, 0, '提问时不出菜');
  const text = $('#card .prompt').textContent, pills = () => $$('#state .pill').length;
  click($('#askYes'));
  assert.strictEqual(lastScreen().answer, '对'); assert.strictEqual(lastScreen().question, text);
  assert.strictEqual(pills(), 1, '答对之后顶上出现条件');
  assert.strictEqual(+$('#state .left b').textContent, +nums[1], '还剩的数量要和提示一致');
  assert(modalOpen() || $$('.dish').length === 2);
  click($('#undo')); assert.strictEqual($('#card .prompt').textContent, text, '上一步回到这个问题'); assert.strictEqual(pills(), 0);
  click($('#askNo'));
  assert.strictEqual(lastScreen().answer, '不想吃'); assert.strictEqual(pills(), 1, '不想吃也是条件，可以撤销');
  assert.strictEqual(+$('#state .left b').textContent, +nums[2]);
  click($('#undo')); assert.strictEqual($('#card .prompt').textContent, text);
  click($('#askAny'));
  assert.strictEqual(lastScreen().answer, '都行'); assert.strictEqual(pills(), 0, '都行不筛菜');
  // 右滑是对，左滑是不想吃，滑得不够不算
  untilAsk();
  swipeOn($('#askBox'), 30); await wait(80); assert($('#askYes'), '滑得不够不算回答');
  swipeOn($('#askBox'), 120); await wait(80); assert.strictEqual(lastScreen().answer, '对'); assert.strictEqual(lastScreen().via, 'swipe');
  untilAsk();
  swipeOn($('#askBox'), -120); await wait(80); assert.strictEqual(lastScreen().answer, '不想吃');
  // 方向键：右是对，左是不想吃，下是都行
  untilAsk();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); assert.strictEqual(lastScreen().answer, '对'); assert.strictEqual(lastScreen().via, 'key');
  untilAsk();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })); assert.strictEqual(lastScreen().answer, '不想吃');
  untilAsk();
  doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true })); assert.strictEqual(lastScreen().answer, '都行');

  // ---- 就吃它：随时能定，定完还能接着比 ----
  click($('[data-meal="晚餐"]'));
  const champ = $$('.dish strong')[0].textContent;
  click($$('.dish')[0]);
  assert.strictEqual($('#settle').textContent, '就吃' + champ);
  click($('#settle'));
  assert(modalOpen(), '点就吃它要弹确认');
  assert.strictEqual($('#mName').textContent, champ);
  assert.strictEqual(lastScreen().settle, champ);
  click($('#more')); assert(!modalOpen()); assert.strictEqual($$('.dish').length, 2, '再比一轮能回去');
  assert.strictEqual($('.dish.champ strong').textContent, champ, '接着比时留下的菜要在场');
  click($('#both')); assert(modalOpen(), '只多比一轮');
  click($('#confirm')); assert.strictEqual(runs().at(-1).dishes[0].name, champ);

  // ---- 说了"不想吃肉"之后不再出肉 ----
  click($('#finish')); click($('#again')); click($('[data-start-occasion="简单"]'));
  click($('#none')); click($$('#wheel button')[P.REASONS.findIndex(r => r.id === 'nomeat')]); click($('#wheelGo')); skipAsks();
  assert.strictEqual($('#state .pill').textContent.trim(), '不吃肉 ×');
  for (let g = 0; g < 6 && !modalOpen(); g++) {
    $$('.dish strong').forEach(x => assert(!isMeat(DISHES.indexOf(dishOf(x.textContent))), x.textContent + ' 不该出现'));
    pickFirst();
  }

  assert.strictEqual(errors.length, 0, errors.join('; '));
  console.log('页面流程全部走通，没有脚本错误');
})().catch(e => { console.error(e); process.exitCode = 1; });
