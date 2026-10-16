import React from 'react';
import { OffthreadVideo, staticFile } from 'remotion';
import { APP, BEZEL } from './theme.js';

// A phone whose screen plays a clip of the real app. Size is in app pixels (390 x 844)
// plus the bezel; the camera scales the whole thing.
export const Phone = ({ clip, startFrom = 0 }) => {
  const width = APP.width + BEZEL.side * 2, height = APP.height + BEZEL.top + BEZEL.bottom;
  return (
    <div style={{ position: 'relative', width, height, padding: `${BEZEL.top}px ${BEZEL.side}px ${BEZEL.bottom}px`, borderRadius: 62, background: '#2a1d15', boxShadow: '0 0 0 3px #4a3626, 0 60px 90px -30px rgba(70,40,15,.55), 0 20px 40px -20px rgba(70,40,15,.45)' }}>
      <div style={{ position: 'absolute', left: '50%', top: 11, width: 108, height: 26, marginLeft: -54, borderRadius: 18, background: '#14100c', zIndex: 3 }} />
      <div style={{ width: APP.width, height: APP.height, borderRadius: 48, overflow: 'hidden', background: '#fbf6ec' }}>
        <OffthreadVideo src={staticFile(clip)} startFrom={startFrom} style={{ width: APP.width, height: APP.height, display: 'block' }} muted />
      </div>
    </div>
  );
};
