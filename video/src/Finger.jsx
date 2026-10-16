import React from 'react';
import { colors } from './theme.js';

// Look up the finger in the recorded touch data at time t (seconds): the last event
// at or before t, blended toward the next one so motion stays smooth at any fps.
export function fingerAt(events, t) {
  let lo = 0, hi = events.length - 1;
  if (!events.length || t < events[0].t) return null;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (events[mid].t <= t) lo = mid; else hi = mid - 1; }
  const a = events[lo], b = events[lo + 1];
  if (!a.show) return null;
  if (!b || !b.show || b.t === a.t) return a;
  const k = Math.min(1, (t - a.t) / (b.t - a.t));
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, down: a.down, show: true };
}

export const Finger = ({ x, y, down }) => (
  <div style={{ position: 'absolute', left: x, top: y, width: 96, height: 96, margin: '-48px 0 0 -48px', borderRadius: '50%', background: down ? 'rgba(201,77,51,.30)' : 'rgba(255,255,255,.55)', boxShadow: `0 0 0 4px rgba(201,77,51,.75), 0 12px 30px rgba(70,40,15,.35)`, transform: `scale(${down ? 0.78 : 1})`, zIndex: 20 }} />
);
