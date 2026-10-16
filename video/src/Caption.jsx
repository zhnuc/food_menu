import React from 'react';
import { interpolate, spring, useCurrentFrame, useVideoConfig, Easing } from 'remotion';
import { colors, serif, sans } from './theme.js';

// Eyebrow, a big serif headline with a highlighter stroke, and a line of small text.
export const Caption = ({ eyebrow, title, sub, from, to }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const inn = (delay) => spring({ frame: frame - from - delay, fps, config: { damping: 18, stiffness: 120 } });
  const out = interpolate(frame, [to - 12, to], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  if (frame < from || frame > to) return null;
  const rise = (p) => ({ opacity: p * out, transform: `translateY(${(1 - p) * 26}px)` });
  const stroke = interpolate(frame - from, [8, 26], [0, 100], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 560, padding: '150px 70px 0', textAlign: 'center', zIndex: 8, background: `linear-gradient(${colors.paper} 62%, rgba(251,246,236,0))` }}>
      <div style={{ ...rise(inn(0)), fontFamily: serif, fontSize: 34, letterSpacing: '.32em', color: colors.muted }}>{eyebrow}</div>
      <h1 style={{ ...rise(inn(4)), margin: '18px 0 0', fontFamily: serif, fontWeight: 900, fontSize: 80, lineHeight: 1.2, color: colors.ink }}>
        <span style={{ backgroundImage: `linear-gradient(transparent 60%, ${colors.yolk} 60% 90%, transparent 90%)`, backgroundRepeat: 'no-repeat', backgroundSize: `${stroke}% 100%`, padding: '0 8px' }}>{title}</span>
      </h1>
      <p style={{ ...rise(inn(10)), margin: '26px 0 0', fontFamily: sans, fontSize: 42, color: colors.muted }}>{sub}</p>
    </div>
  );
};
