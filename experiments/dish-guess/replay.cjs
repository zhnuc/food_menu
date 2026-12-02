// 回放测试（algorithm.md 第十一节、16.4）：拿真人的使用记录，按时间顺序一屏一屏重放。
// 每一屏二选一，先让模型在看到结果前猜你会选哪道，再把真实结果喂给它，接着看下一屏。
// 用法：node replay.cjs 记录文件.json [更多文件...]
// 记录格式就是页面存的 runs（localStorage 的 dishGuess.runs.v6，或云端 runs 集合里每条的 data）。
// 局限：提问的回答不重放（旧版的问题和新版对不上）；四选一的屏跳过。
const fs = require('fs'), path = require('path');
const DISHES = require('./dishes.json');
const P1 = require('./picker.js'), P0 = require('./picker-p0.js');
const sig = x => 1 / (1 + Math.exp(-x));
const idx = {}; DISHES.forEach((d, i) => { idx[d.name] = i; });

const files = process.argv.slice(2);
if (!files.length) { console.log('用法：node replay.cjs 记录文件.json'); process.exit(1); }
const runs = files.flatMap(f => JSON.parse(fs.readFileSync(f, 'utf8')).map(r => r.data || r))
  .filter(r => r.startedAt).sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));

// 每个模型：怎么开始一次、怎么猜、怎么学
const MODELS = {
  '瞎猜（永远 50%）': { start: () => null, guess: () => 0.5, learn: () => {} },
  'P0 线性版': {
    start: r => P0.create(DISHES, { mealType: r.meal === '不限' ? null : r.meal }),
    guess: (st, a, b) => sig(P0.pref(st, a) - P0.pref(st, b)),
    learn: (st, s, set) => apply(P0, st, s, set),
  },
  'P1 带把握': {
    start: r => P1.create(DISHES, { mealType: r.meal === '不限' ? null : r.meal }),
    guess: (st, a, b) => P1.chance(st, a, b),
    learn: (st, s, set) => apply(P1, st, s, set),
  },
  'P1 带把握 + 记忆': {
    start: (r, earlier) => {
      const profile = P1.buildProfile(DISHES, earlier, { now: Date.parse(r.startedAt) });
      return P1.create(DISHES, { mealType: r.meal === '不限' ? null : r.meal, profile, recent: profile.recent });
    },
    guess: (st, a, b) => P1.chance(st, a, b),
    learn: (st, s, set) => apply(P1, st, s, set),
  },
};
function apply(P, st, s, set) {
  if (s.pick === '两个都想吃') P.both(st, set);
  else if (s.pick === '都不想吃') P.reject(st, set, s.reason || 'other');
  else P.pick(st, idx[s.pick], set);
}

const stats = {}, perScreen = [];
Object.keys(MODELS).forEach(k => { stats[k] = { n: 0, hit: 0, loss: 0 }; });
runs.forEach((r, ri) => {
  const earlier = runs.slice(0, ri).filter(x => !r.tester || !x.tester || x.tester === r.tester);
  const states = {}; Object.entries(MODELS).forEach(([k, m]) => { states[k] = m.start(r, earlier); });
  let prev = null; // 上一屏选中的菜：它还在场时，这一屏算"留下的菜对新来的菜"
  (r.screens || []).forEach(s => {
    if (!s.shown || s.shown.length !== 2 || !s.pick) return;
    const set = s.shown.map(n => idx[n]);
    if (set.some(i => i === undefined)) return;
    const chosen = idx[s.pick];
    const row = { run: r.id, shown: s.shown.join(' / '), pick: s.pick, stay: prev !== null && s.shown.includes(prev) ? prev : null };
    if (chosen !== undefined) {
      const other = set.find(i => i !== chosen);
      Object.entries(MODELS).forEach(([k, m]) => {
        const p = m.guess(states[k], chosen, other), st = stats[k];
        st.n++; st.hit += p > 0.5 ? 1 : p === 0.5 ? 0.5 : 0; st.loss += -Math.log(Math.max(p, 1e-9));
        row[k] = p;
      });
      perScreen.push(row);
    }
    Object.entries(MODELS).forEach(([k, m]) => m.learn(states[k], s, set));
    prev = chosen !== undefined ? s.pick : null;
  });
});

const n = stats['瞎猜（永远 50%）'].n;
console.log(`回放 ${runs.length} 次使用、${n} 次二选一（只算选了其中一道的屏）\n`);
console.log('模型'.padEnd(16) + '猜中率        平均对数损失（越小越好，瞎猜是 0.693）');
Object.entries(stats).forEach(([k, s]) => {
  const acc = s.hit / s.n, se = Math.sqrt(acc * (1 - acc) / s.n);
  console.log(k.padEnd(14, '　') + `${(acc * 100).toFixed(1)}% ± ${(se * 100).toFixed(1)}%   ${(s.loss / s.n).toFixed(3)}`);
});
// 两个模型逐屏对比：谁给真实选择的把握更高
const pair = (a, b) => {
  let win = 0, lose = 0;
  perScreen.forEach(r => { if (r[a] > r[b] + 1e-9) win++; else if (r[b] > r[a] + 1e-9) lose++; });
  console.log(`\n${a} 对 ${b}：${win} 屏更准，${lose} 屏更差，其余一样`);
};
pair('P1 带把握', 'P0 线性版');
// 分开看：留下的菜对新来的菜，和两道都是新菜
const groups = { '留下的菜在场': perScreen.filter(r => r.stay), '两道都是新菜': perScreen.filter(r => !r.stay) };
console.log('');
Object.entries(groups).forEach(([g, rows]) => {
  if (!rows.length) return;
  const kept = rows.filter(r => r.stay && r.pick === r.stay).length;
  const acc = k => (rows.reduce((a, r) => a + (r[k] > 0.5 ? 1 : r[k] === 0.5 ? 0.5 : 0), 0) / rows.length * 100).toFixed(0) + '%';
  console.log(`${g} ${rows.length} 屏：` + (g === '留下的菜在场' ? `又选了留下的菜 ${kept} 屏，选了新来的 ${rows.length - kept} 屏；` : '') +
    `P0 猜中 ${acc('P0 线性版')}，P1 猜中 ${acc('P1 带把握')}`);
});
pair('P1 带把握 + 记忆', 'P1 带把握');
if (process.argv.includes('--detail')) perScreen.forEach(r => console.log(r.shown, '→', r.pick, Object.keys(MODELS).slice(1).map(k => k + ' ' + r[k].toFixed(2)).join('  ')));
