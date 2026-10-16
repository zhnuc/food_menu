import React from 'react';
import { Composition } from 'remotion';
import { AppScene } from './AppScene.jsx';
import { FPS } from './theme.js';
import kitchen from '../public/kitchen.touch.json';

const frames = touch => Math.ceil(touch.duration * FPS) - 2;

export const Root = () => (
  <>
    <Composition
      id="KitchenSample" component={AppScene} width={1080} height={1920} fps={FPS}
      durationInFrames={frames(kitchen)}
      defaultProps={{
        clip: 'kitchen.mp4', touch: kitchen,
        // Wide shot, then in on the fridge, then a gentle drift left while the space changes.
        keys: [
          { f: 0, s: 1.5, fx: 195, fy: 422, py: 1090 },
          { f: 30, s: 1.5, fx: 195, fy: 422, py: 1090 },
          { f: 75, s: 1.8, fx: 195, fy: 330, py: 1190 },
          { f: 250, s: 1.8, fx: 195, fy: 330, py: 1190 },
          { f: 320, s: 1.55, fx: 195, fy: 422, py: 1090 },
        ],
        captions: [{ eyebrow: 'KITCHEN · 我的厨房', title: '食材放哪儿，一眼就找到', sub: '冰箱、橱柜、冷冻，分区记录', from: 26, to: frames(kitchen) - 20 }],
        music: { file: 'music/cozy-kitchen-morning.mp3', startFrom: 0, fadeFrom: frames(kitchen) - 45, volume: 0.9 },
      }}
    />
  </>
);
