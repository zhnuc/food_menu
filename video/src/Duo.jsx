import React from 'react';
import { AbsoluteFill, Easing, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Paper } from './Paper.jsx';
import { Finger, fingerAt } from './Finger.jsx';
import { Caption } from './Caption.jsx';
import { APP, BEZEL, FPS, colors, serif, sans } from './theme.js';

// Two phones of one household side by side. When one person acts, a line flies from
// the tap to the other phone and lands with a pulse (after video-shotcraft's flyline-arc
// recipe, light-paper version: a coloured core over a paper-coloured halo).
const S = 1.12;                                            // phone scale
const PW = (APP.width + BEZEL.side * 2) * S, TOP = 720;
const people = {
  her: { x: 44, name: '小满', role: '美食家', color: '#9a5b14', chip: '#fbeacb', tilt: -1.5 },
  him: { x: 1080 - 44 - PW, name: '阿禾', role: '主厨', color: colors.tomato, chip: '#fbe3d9', tilt: 1.5 },
};
const toStage = (who, [ax, ay]) => ({ x: people[who].x + (BEZEL.side + ax) * S, y: TOP + (BEZEL.top + ay) * S });

const PhoneOf = ({ who, clip, enter }) => {
  const p = people[who];
  return (
    <div style={{ position: 'absolute', left: p.x, top: TOP, transformOrigin: '50% 100%', transform: `translateY(${(1 - enter) * 500}px) rotate(${p.tilt * enter}deg)` }}>
      <div style={{ transformOrigin: '0 0', transform: `scale(${S})`, position: 'relative', width: APP.width + BEZEL.side * 2, height: APP.height + BEZEL.top + BEZEL.bottom, padding: `${BEZEL.top}px ${BEZEL.side}px ${BEZEL.bottom}px`, borderRadius: 62, background: '#2a1d15', boxShadow: '0 0 0 3px #4a3626, 0 50px 80px -30px rgba(70,40,15,.55)' }}>
        <div style={{ position: 'absolute', left: '50%', top: 11, width: 108, height: 26, marginLeft: -54, borderRadius: 18, background: '#14100c', zIndex: 3 }} />
        <div style={{ width: APP.width, height: APP.height, borderRadius: 48, overflow: 'hidden', background: colors.paper }}>
          <OffthreadVideo src={staticFile(clip)} style={{ width: APP.width, height: APP.height, display: 'block' }} muted />
        </div>
      </div>
    </div>
  );
};

const NameTag = ({ who, enter }) => {
  const p = people[who];
  return (
    <div style={{ position: 'absolute', left: p.x, width: PW, top: TOP - 92, display: 'flex', justifyContent: 'center', opacity: enter, transform: `translateY(${(1 - enter) * 20}px)` }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '10px 26px 10px 12px', borderRadius: 999, background: p.chip, boxShadow: `inset 0 0 0 2px ${p.color}` }}>
        <span style={{ width: 52, height: 52, borderRadius: '50%', background: p.color, color: '#fff', display: 'grid', placeItems: 'center', fontFamily: serif, fontWeight: 900, fontSize: 28 }}>{p.name.slice(-1)}</span>
        <span style={{ fontFamily: serif, fontWeight: 700, fontSize: 36, color: colors.ink }}>{p.name}</span>
        <span style={{ fontFamily: sans, fontSize: 28, color: p.color }}>· {p.role}</span>
      </div>
    </div>
  );
};

// One sync: the line grows from the tap to the other phone (22 frames), the head leads,
// the tail fades, the landing pulses and a short note says what happened.
const Flyline = ({ sync, note }) => {
  const frame = useCurrentFrame();
  const land = Math.round(sync.t * FPS), start = land - 22;
  const local = frame - start;
  if (local < 0 || local > 70) return null;
  const a = toStage(sync.from, sync.fromPoint), b = toStage(sync.to, sync.toPoint);
  const c = { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 280 };
  const grow = interpolate(local, [0, 22], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateRight: 'clamp' });
  const fade = interpolate(local, [26, 46], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const pt = t => ({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });
  const pts = Array.from({ length: 61 }, (_, i) => pt(grow * i / 60));
  const d = pts.map((q, i) => `${i ? 'L' : 'M'}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');
  const head = pt(grow);
  const color = people[sync.from].color;
  const ring = interpolate(local, [22, 40], [0, 1], { easing: Easing.out(Easing.cubic), extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  const noteIn = spring({ frame: local - 20, fps: FPS, config: { damping: 14, stiffness: 140 } });
  const noteOut = interpolate(local, [56, 70], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <>
      <svg width={1080} height={1920} style={{ position: 'absolute', inset: 0, zIndex: 12, opacity: fade }}>
        <path d={d} fill="none" stroke={colors.paper} strokeWidth={14} strokeLinecap="round" />
        <path d={d} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" />
        {grow < 1 && <circle cx={head.x} cy={head.y} r={11} fill={color} />}
        {grow < 1 && <circle cx={head.x} cy={head.y} r={30} fill={color} opacity={0.18} />}
        <circle cx={a.x} cy={a.y} r={10} fill={color} />
      </svg>
      {ring > 0 && <div style={{ position: 'absolute', zIndex: 13, left: b.x, top: b.y, width: 40 + ring * 150, height: 40 + ring * 150, marginLeft: -(20 + ring * 75), marginTop: -(20 + ring * 75), borderRadius: '50%', border: `5px solid ${color}`, opacity: 1 - ring }} />}
      {note && <div style={{ position: 'absolute', zIndex: 14, left: people[sync.to].x, width: PW, top: TOP + 90, display: 'flex', justifyContent: 'center', opacity: noteIn * noteOut, transform: `translateY(${(1 - noteIn) * 24}px) scale(${0.9 + 0.1 * noteIn})` }}>
        <div style={{ padding: '14px 24px', borderRadius: 22, background: '#3b2a20', color: '#fbf3e6', fontFamily: sans, fontSize: 30, boxShadow: '0 16px 30px -12px rgba(59,42,32,.5)' }}>{note}</div>
      </div>}
    </>
  );
};

export const Duo = ({ data, notes, captions = [] }) => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const enterHer = spring({ frame, fps, config: { damping: 16, stiffness: 90 } });
  const enterHim = spring({ frame: frame - 6, fps, config: { damping: 16, stiffness: 90 } });
  const t = frame / FPS;
  const fingers = ['her', 'him'].map(who => { const f = fingerAt(data[who], t); return f && { who, ...f, ...toStage(who, [f.x, f.y]) }; }).filter(Boolean);
  return (
    <AbsoluteFill>
      <Paper />
      <PhoneOf who="her" clip="duo-her.mp4" enter={enterHer} />
      <PhoneOf who="him" clip="duo-him.mp4" enter={enterHim} />
      <NameTag who="her" enter={enterHer} />
      <NameTag who="him" enter={enterHim} />
      {data.syncs.map((s, i) => <Flyline key={i} sync={s} note={notes[i]} />)}
      {fingers.map(f => (
        // The finger is drawn at 62% here because the phones are smaller than in single-phone shots.
        <div key={f.who} style={{ position: 'absolute', inset: 0, zIndex: 15, transformOrigin: `${f.x}px ${f.y}px`, transform: 'scale(.62)' }}>
          <Finger x={f.x} y={f.y} down={f.down} />
        </div>
      ))}
      {captions.map((c, i) => <Caption key={i} {...c} from={Math.round(c.from * FPS)} to={Math.round(c.to * FPS)} />)}
    </AbsoluteFill>
  );
};
