import React, { useMemo } from 'react';
import { AbsoluteFill, Audio, Easing, Freeze, Img, OffthreadVideo, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Paper } from './Paper.jsx';
import { Finger, fingerAt } from './Finger.jsx';
import { Caption } from './Caption.jsx';
import { APP, BEZEL, FPS, colors, serif, sans } from './theme.js';

const sec = s => Math.round(s * FPS);
const FADE = 8;   // frames of cross-fade between two clips

// ---- layout of the whole film ------------------------------------------------------
// Each segment is one recorded clip of the real app with its own captions (seconds,
// relative to the segment's start). The phone stays on screen from one to the next.
export const BEAT = 0.604;   // seconds per beat of the song (about 99.4 BPM)
export function layout(parts) {
  // Each segment lasts a whole number of beats, so every cut lands on the beat. A clip
  // shorter than its slot holds on its last frame; a longer one is cut after its last tap.
  let beats = 0, start = 0;
  const segments = parts.map(p => {
    beats += p.beats;
    const end = Math.round(beats * BEAT * FPS), clipFrames = Math.round(p.touch.duration * FPS);
    const seg = { ...p, start, frames: end - start, clipFrames };
    start = end; return seg;
  });
  return { segments, appFrames: start };
}

// ---- auto camera ---------------------------------------------------------------------
// Pure function of the frame: the finger path is smoothed ahead of time, so frames can be
// rendered in any order. The camera drifts toward the finger and pushes in while it is on
// screen, then eases back out, like a screen-recorder's auto zoom.
function buildCamera(segments, total) {
  const raw = new Array(total).fill(null);
  for (const seg of segments) for (let i = 0; i < seg.frames; i++) raw[seg.start + i] = fingerAt(seg.touch.events, i / FPS);
  const out = []; let fx = 195, fy = 430, vis = 0;
  for (let f = 0; f < total; f++) {
    const p = raw[f];
    const tx = p ? 195 + 0.14 * (p.x - 195) : 195, ty = p ? Math.max(300, Math.min(560, p.y)) : 430;
    fx += (tx - fx) * 0.07; fy += (ty - fy) * 0.05; vis += ((p ? 1 : 0) - vis) * 0.06;
    out.push({ fx, fy, s: 1.5 + 0.28 * vis });
  }
  return out;
}

const Screen = ({ seg, index }) => {
  const frame = useCurrentFrame();
  const local = frame - seg.start;
  const opacity = index === 0 ? 1 : interpolate(local, [0, FADE], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const video = <OffthreadVideo src={staticFile(seg.clip)} style={{ width: APP.width, height: APP.height, display: 'block' }} muted />;
  return (
    <Sequence from={seg.start} durationInFrames={seg.frames + FADE} layout="none">
      <div style={{ position: 'absolute', inset: 0, opacity }}>
        {local < seg.clipFrames ? video : <Freeze frame={seg.clipFrames - 1}>{video}</Freeze>}
      </div>
    </Sequence>
  );
};

const Outro = ({ from }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const local = frame - from;
  if (local < 0) return null;
  const p = (delay) => spring({ frame: local - delay, fps, config: { damping: 16, stiffness: 110 } });
  const fade = interpolate(local, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  return (
    <AbsoluteFill style={{ opacity: fade, background: colors.paper, justifyContent: 'center', alignItems: 'center', zIndex: 30 }}>
      <AbsoluteFill style={{ backgroundImage: `linear-gradient(${colors.line} 2px, transparent 2px)`, backgroundSize: '100% 64px', backgroundPosition: '0 30px' }} />
      <Img src={staticFile('logo.png')} style={{ width: 420, height: 420, transform: `translateY(${(1 - p(4)) * 60}px) scale(${0.7 + 0.3 * p(4)})`, opacity: p(4) }} />
      <div style={{ marginTop: 10, fontFamily: serif, fontWeight: 900, fontSize: 120, letterSpacing: '.12em', color: colors.ink, opacity: p(14), transform: `translateY(${(1 - p(14)) * 30}px)` }}>
        <span style={{ backgroundImage: `linear-gradient(transparent 62%, ${colors.yolk} 62% 90%, transparent 90%)`, padding: '0 14px' }}>一起吃饭</span>
      </div>
      <div style={{ marginTop: 44, fontFamily: serif, fontSize: 46, color: colors.tomato, opacity: p(26), transform: `translateY(${(1 - p(26)) * 24}px)` }}>好好吃饭，也好好在一起。</div>
      <div style={{ marginTop: 70, fontFamily: sans, fontSize: 34, letterSpacing: '.3em', color: colors.muted, opacity: p(40) }}>两个人的厨房小手账</div>
    </AbsoluteFill>
  );
};

export const Demo = ({ parts, outroBeats = 5, music }) => {
  const outroSeconds = outroBeats * BEAT;
  const frame = useCurrentFrame();
  const { segments, appFrames } = useMemo(() => layout(parts), [parts]);
  const total = appFrames + Math.round(outroSeconds * FPS);
  const camera = useMemo(() => buildCamera(segments, appFrames), [segments, appFrames]);
  const cam = camera[Math.min(frame, appFrames - 1)];
  const { s, fx, fy } = cam;
  const rise = interpolate(frame, [0, 22], [420, 0], { easing: Easing.out(Easing.cubic), extrapolateRight: 'clamp' });
  const fade = interpolate(frame, [0, 10], [0, 1], { extrapolateRight: 'clamp' });
  // The phone leaves as the outro begins.
  const away = interpolate(frame, [appFrames - 4, appFrames + 18], [0, 900], { easing: Easing.in(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const py = 1190;
  const tx = 540 - (BEZEL.side + fx) * s, ty = py - (BEZEL.top + fy) * s + rise + away;
  const toStage = (x, y) => ({ x: (BEZEL.side + x) * s + tx, y: (BEZEL.top + y) * s + ty });
  // The finger of whichever segment is playing.
  const seg = segments.find(g => frame >= g.start && frame < g.start + g.frames);
  const finger = seg ? fingerAt(seg.touch.events, (frame - seg.start) / FPS) : null;
  const f = finger && toStage(finger.x, finger.y);
  const width = APP.width + BEZEL.side * 2, height = APP.height + BEZEL.top + BEZEL.bottom;
  return (
    <AbsoluteFill>
      <Paper />
      <div style={{ position: 'absolute', left: 0, top: 0, opacity: fade, transformOrigin: '0 0', transform: `translate(${tx}px, ${ty}px) scale(${s})` }}>
        <div style={{ position: 'relative', width, height, padding: `${BEZEL.top}px ${BEZEL.side}px ${BEZEL.bottom}px`, borderRadius: 62, background: '#2a1d15', boxShadow: '0 0 0 3px #4a3626, 0 60px 90px -30px rgba(70,40,15,.55), 0 20px 40px -20px rgba(70,40,15,.45)' }}>
          <div style={{ position: 'absolute', left: '50%', top: 11, width: 108, height: 26, marginLeft: -54, borderRadius: 18, background: '#14100c', zIndex: 3 }} />
          <div style={{ position: 'relative', width: APP.width, height: APP.height, borderRadius: 48, overflow: 'hidden', background: colors.paper }}>
            {segments.map((g, i) => <Screen key={g.clip} seg={g} index={i} />)}
          </div>
        </div>
      </div>
      {segments.flatMap((g, i) => (g.captions || []).map((c, k) => <Caption key={`${i}-${k}`} {...c} from={g.start + sec(c.from)} to={g.start + sec(c.to)} />))}
      {f && frame < appFrames && <Finger x={f.x} y={f.y} down={finger.down} />}
      <Outro from={appFrames} />
      {music && <Audio src={staticFile(music.file)} startFrom={sec(music.start ?? 0)} volume={fr => interpolate(fr, [0, 18, total - 60, total], [0, music.volume ?? 0.9, music.volume ?? 0.9, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
    </AbsoluteFill>
  );
};

export const demoLength = (parts, outroBeats = 5) => layout(parts).appFrames + Math.round(outroBeats * BEAT * FPS);
