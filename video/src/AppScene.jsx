import React from 'react';
import { AbsoluteFill, Audio, Easing, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Paper } from './Paper.jsx';
import { Phone } from './Phone.jsx';
import { Finger, fingerAt } from './Finger.jsx';
import { Caption } from './Caption.jsx';
import { APP, BEZEL } from './theme.js';

// Camera keyframes put app point (fx, fy) at stage point (540, py) at zoom s.
// Between keyframes everything eases, so the camera drifts like a slow dolly.
const ease = Easing.inOut(Easing.cubic);
function camera(frame, keys) {
  const fs = keys.map(k => k.f);
  const pick = name => interpolate(frame, fs, keys.map(k => k[name]), { easing: ease, extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return { s: pick('s'), fx: pick('fx'), fy: pick('fy'), py: pick('py') };
}

export const AppScene = ({ clip, touch, keys, captions = [], music, startFrom = 0 }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const { s, fx, fy, py } = camera(frame, keys);
  const rise = interpolate(frame, [0, 24], [380, 0], { easing: Easing.out(Easing.cubic), extrapolateRight: 'clamp' });
  const fade = interpolate(frame, [0, 14], [0, 1], { extrapolateRight: 'clamp' });
  // World transform: app point (fx, fy) lands on stage (540, py).
  const tx = 540 - (BEZEL.side + fx) * s, ty = py - (BEZEL.top + fy) * s + rise;
  const toStage = (x, y) => ({ x: (BEZEL.side + x) * s + tx, y: (BEZEL.top + y) * s + ty });
  const finger = fingerAt(touch.events, (frame + startFrom) / fps);
  const f = finger && toStage(finger.x, finger.y);
  return (
    <AbsoluteFill>
      <Paper />
      <div style={{ position: 'absolute', left: 0, top: 0, opacity: fade, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
        <Phone clip={clip} startFrom={startFrom} />
      </div>
      {captions.map((c, i) => <Caption key={i} {...c} />)}
      {f && <Finger x={f.x} y={f.y} down={finger.down} />}
      {music && <Audio src={staticFile(music.file)} startFrom={music.startFrom ?? 0} volume={(fr) => interpolate(fr, [0, 20, music.fadeFrom, music.fadeFrom + 40], [0, music.volume ?? 0.9, music.volume ?? 0.9, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
    </AbsoluteFill>
  );
};
