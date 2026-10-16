import React from 'react';
import { Composition } from 'remotion';
import { AppScene } from './AppScene.jsx';
import { FPS } from './theme.js';
import kitchen from '../public/kitchen.touch.json';

// Times are written in seconds and converted here, so the frame rate can change freely.
const sec = s => Math.round(s * FPS);
const total = touch => Math.round(touch.duration * FPS);

export const Root = () => (
  <>
    <Composition
      id="KitchenSample" component={AppScene} width={1080} height={1920} fps={FPS}
      durationInFrames={total(kitchen)}
      defaultProps={{
        clip: 'kitchen.mp4', touch: kitchen,
        // A quick push in on the fridge, hold while the swipes happen, ease back out.
        keys: [
          { f: 0, s: 1.5, fx: 195, fy: 422, py: 1090 },
          { f: sec(0.5), s: 1.8, fx: 195, fy: 330, py: 1190 },
          { f: sec(3.2), s: 1.8, fx: 195, fy: 330, py: 1190 },
          { f: total(kitchen), s: 1.65, fx: 195, fy: 380, py: 1140 },
        ],
        captions: [{ eyebrow: 'KITCHEN · 我的厨房', title: '食材放哪儿，一眼就找到', sub: '冰箱、橱柜、冷冻，分区记录', from: sec(0.2), to: total(kitchen) - sec(0.25) }],
        music: { file: 'music/cozy-kitchen-morning.mp3', startFrom: 0, fadeFrom: total(kitchen) - sec(0.9), volume: 0.9 },
      }}
    />
  </>
);
