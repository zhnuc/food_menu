import React from 'react';
import { AbsoluteFill } from 'remotion';
import { colors } from './theme.js';

// Ruled notebook paper with a soft vignette.
export const Paper = () => (
  <AbsoluteFill style={{ background: colors.paper }}>
    <AbsoluteFill style={{ backgroundImage: `linear-gradient(${colors.line} 2px, transparent 2px)`, backgroundSize: '100% 64px', backgroundPosition: '0 30px' }} />
    <AbsoluteFill style={{ background: 'radial-gradient(ellipse at 50% 55%, transparent 55%, rgba(120,80,40,.10) 100%)' }} />
  </AbsoluteFill>
);
