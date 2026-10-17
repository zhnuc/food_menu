import React from 'react';
import { Composition } from 'remotion';
import { Demo, demoLength } from './Demo.jsx';
import { Duo } from './Duo.jsx';
import duo from '../public/duo.json';
import { FPS } from './theme.js';
import hook from '../public/hook.touch.json';
import kitchen from '../public/kitchen.touch.json';
import pick from '../public/pick.touch.json';
import shop from '../public/shop.touch.json';
import prepare from '../public/prepare.touch.json';
import finish from '../public/finish.touch.json';

// One recorded clip per feature. Caption times are seconds from the start of that clip.
const parts = [
  { clip: 'hook.mp4', touch: hook, beats: 4, captions: [{ eyebrow: 'TOGETHER · 一起吃饭', title: '两个人的厨房', sub: '一个 App，从买菜到开饭', from: 0.1, to: 2.35 }] },
  { clip: 'kitchen.mp4', touch: kitchen, beats: 6, captions: [{ eyebrow: 'KITCHEN · 我的厨房', title: '食材放哪儿，一眼就找到', sub: '冰箱、橱柜、冷冻，分区记录', from: 0.1, to: 3.55 }] },
  { clip: 'pick.mp4', touch: pick, beats: 10, captions: [{ eyebrow: 'ORDER · 点菜', title: '想吃什么，点一下', sub: '两个人的口味，收进同一本菜谱', from: 0.1, to: 5.95 }] },
  { clip: 'shop.mp4', touch: shop, beats: 6, captions: [{ eyebrow: 'SHOPPING · 要买的', title: '要买的，自动列好', sub: '边买边勾，不会漏', from: 0.1, to: 3.55 }] },
  { clip: 'prepare.mp4', touch: prepare, beats: 9, captions: [{ eyebrow: 'PREP · 备菜', title: '家里有的，左滑就备好', sub: '刚买的，右滑补录进厨房', from: 0.1, to: 5.35 }] },
  { clip: 'finish.mp4', touch: finish, beats: 13, captions: [
    { eyebrow: 'DINNER · 开饭', title: '做好了，记下这一餐', sub: '做饭日历里，又多了一天', from: 0.1, to: 4.3 },
    { eyebrow: 'SHARE · 分享', title: '留一句话，发给 TA', sub: '只有菜和心意，不含库存', from: 4.6, to: 7.8 },
  ] },
];
// The song's first beat is at 0.59 s: start it there so beat 0 is the first frame of the film.
const music = { file: 'music/cozy-kitchen-morning.mp3', start: 0.59, volume: 0.9 };

export const Root = () => (
  <>
  <Composition id="DuoSample" component={Duo} width={1080} height={1920} fps={FPS}
    durationInFrames={Math.round(duo.duration * FPS)}
    defaultProps={{ data: duo, notes: ['小满点了 青椒炒肉', '小满点了 番茄炒蛋', '阿禾定好了菜单'],
      captions: [{ eyebrow: 'TOGETHER · 两个人', title: '她点菜，他就收到了', sub: '美食家点菜，主厨下厨，一个家一起用', from: 0.15, to: duo.duration - 0.2 }] }} />
  <Composition id="Demo" component={Demo} width={1080} height={1920} fps={FPS}
    durationInFrames={demoLength(parts)} defaultProps={{ parts, music }} />
  </>
);
