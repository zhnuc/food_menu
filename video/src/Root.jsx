import React from 'react';
import { Composition } from 'remotion';
import { Film, filmLength } from './Film.jsx';
import { Duo } from './Duo.jsx';
import { FPS } from './theme.js';
import kitchen from '../public/kitchen.touch.json';
import link from '../public/link.touch.json';
import random from '../public/random.touch.json';
import shop from '../public/shop.touch.json';
import prepare from '../public/prepare.touch.json';
import dinner from '../public/dinner.touch.json';
import duo from '../public/duo.json';

// The story: a couple can't decide what to eat -> it's convenient (find food, a link
// becomes a recipe, random pick) -> it's for two (she orders, he gets it; shop and prep)
// -> dinner is a memory (photo, a line, a share card).
// Every part lasts a whole number of beats (0.604 s) so the cuts land on the music.
const partA = [
  { clip: 'kitchen.mp4', touch: kitchen, beats: 6, captions: [{ eyebrow: 'KITCHEN · 先看看家里', title: '食材放哪儿，一眼就找到', sub: '冰箱、橱柜，左右一滑', from: 0.1, to: 3.55 }] },
  { clip: 'link.mp4', touch: link, beats: 20, captions: [
    { eyebrow: 'RECIPE · 她发来一个链接', title: '刷到想吃的，直接丢进来', sub: '分享链接、截图、文字都行', from: 0.1, to: 6.3 },
    { eyebrow: 'RECIPE · 自动整理', title: '一贴，就成了菜谱卡', sub: '要什么食材、怎么做，都写好了', from: 6.5, to: 12.0 },
  ] },
  { clip: 'random.mp4', touch: random, beats: 8, captions: [{ eyebrow: 'RANDOM · 选择困难', title: '不知道吃啥？随机一下', sub: '不满意，就再抽一次', from: 0.1, to: 4.7 }] },
];
const duoPart = {
  beats: 9, data: duo,
  notes: ['小满点了 青椒炒肉', '小满点了 番茄炒蛋', '阿禾定好了菜单'],
  captions: [{ eyebrow: 'TOGETHER · 两个人', title: '她点菜，他就收到了', sub: '美食家点菜，主厨下厨，一家人一起用', from: 0.15, to: 5.3 }],
};
const partB = [
  { clip: 'shop.mp4', touch: shop, beats: 6, captions: [{ eyebrow: 'SHOPPING · 买菜', title: '要买的，自动列好', sub: '边买边勾，两个人看同一张清单', from: 0.1, to: 3.55 }] },
  { clip: 'prepare.mp4', touch: prepare, beats: 9, captions: [{ eyebrow: 'PREP · 备菜', title: '家里有的，左滑就备好', sub: '刚买回来的，右滑补录', from: 0.1, to: 5.35 }] },
  { clip: 'dinner.mp4', touch: dinner, beats: 18, captions: [
    { eyebrow: 'DINNER · 开饭', title: '做好了，拍张照留念', sub: '这一餐，记进你们的做饭日历', from: 0.1, to: 5.0 },
    { eyebrow: 'SHARE · 分享', title: '留一句话，发给 TA', sub: '照片、菜名和心意，生成一张分享卡', from: 5.3, to: 10.75 },
  ] },
];
// The song's first beat is at 0.59 s: start it there so beat 0 is the first frame.
const music = { file: 'music/cozy-kitchen-morning.mp3', start: 0.59, volume: 0.9 };
const props = { introBeats: 6, partA, duo: duoPart, partB, music };

export const Root = () => (
  <>
    <Composition id="Film" component={Film} width={1080} height={1920} fps={FPS} durationInFrames={filmLength(props)} defaultProps={props} />
    <Composition id="DuoSample" component={Duo} width={1080} height={1920} fps={FPS} durationInFrames={Math.round(duo.duration * FPS)}
      defaultProps={{ data: duo, notes: duoPart.notes, captions: duoPart.captions }} />
  </>
);
