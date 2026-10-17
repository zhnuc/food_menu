import React from 'react';
import { AbsoluteFill, Audio, Series, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Paper } from './Paper.jsx';
import { Demo, BEAT, demoLength } from './Demo.jsx';
import { Duo } from './Duo.jsx';
import { FPS, colors, serif, sans } from './theme.js';

const beats = n => Math.round(n * BEAT * FPS);

// Opening: the question every couple asks, as a chat, before the app answers it.
const lines = [
  { who: 'her', text: '今晚吃啥？', at: 0.15 },
  { who: 'him', text: '随便～', at: 1.0 },
  { who: 'her', text: '……', at: 1.9 },
];
const avatar = { her: { name: '满', color: '#9a5b14', bg: '#fbeacb' }, him: { name: '禾', color: colors.tomato, bg: '#fbe3d9' } };
export const ChatIntro = () => {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  const answer = spring({ frame: frame - beats(3.2), fps, config: { damping: 15, stiffness: 110 } });
  const lift = interpolate(answer, [0, 1], [0, -160]);
  return (
    <AbsoluteFill>
      <Paper />
      <div style={{ position: 'absolute', left: 80, right: 80, top: 520, display: 'flex', flexDirection: 'column', gap: 40, transform: `translateY(${lift}px)`, opacity: 1 - answer * 0.35 }}>
        {lines.map((l, i) => {
          const p = spring({ frame: frame - beats(l.at), fps, config: { damping: 13, stiffness: 160 } });
          const mine = l.who === 'him', a = avatar[l.who];
          return (
            <div key={i} style={{ display: 'flex', flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'flex-end', gap: 22, opacity: p, transform: `translateY(${(1 - p) * 40}px) scale(${0.85 + 0.15 * p})`, transformOrigin: mine ? '100% 100%' : '0 100%' }}>
              <div style={{ width: 96, height: 96, borderRadius: '50%', background: a.bg, boxShadow: `inset 0 0 0 3px ${a.color}`, display: 'grid', placeItems: 'center', fontFamily: serif, fontWeight: 900, fontSize: 44, color: a.color }}>{a.name}</div>
              <div style={{ padding: '30px 44px', borderRadius: mine ? '44px 44px 12px 44px' : '44px 44px 44px 12px', background: mine ? colors.tomato : '#fffdf8', color: mine ? '#fff' : colors.ink, fontFamily: sans, fontSize: 64, boxShadow: '0 16px 30px -18px rgba(91,52,24,.5)' }}>{l.text}</div>
            </div>
          );
        })}
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 1240, textAlign: 'center', opacity: answer, transform: `translateY(${(1 - answer) * 40}px)` }}>
        <div style={{ fontFamily: sans, fontSize: 40, letterSpacing: '.3em', color: colors.muted }}>别吵了，交给</div>
        <div style={{ marginTop: 22, fontFamily: serif, fontWeight: 900, fontSize: 132, color: colors.ink }}>
          <span style={{ backgroundImage: `linear-gradient(transparent 62%, ${colors.yolk} 62% 90%, transparent 90%)`, padding: '0 16px' }}>一起吃饭</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const filmLength = ({ introBeats, partA, duo, partB }) =>
  beats(introBeats) + demoLength(partA, 0) + beats(duo.beats) + demoLength(partB, 5);

export const Film = ({ introBeats, partA, duo, partB, music }) => {
  const total = filmLength({ introBeats, partA, duo, partB });
  return (
    <AbsoluteFill>
      <Series>
        <Series.Sequence durationInFrames={beats(introBeats)}><ChatIntro /></Series.Sequence>
        <Series.Sequence durationInFrames={demoLength(partA, 0)}><Demo parts={partA} outroBeats={0} /></Series.Sequence>
        <Series.Sequence durationInFrames={beats(duo.beats)}><Duo data={duo.data} notes={duo.notes} captions={duo.captions} /></Series.Sequence>
        <Series.Sequence durationInFrames={demoLength(partB, 5)}><Demo parts={partB} outroBeats={5} /></Series.Sequence>
      </Series>
      <Audio src={staticFile(music.file)} startFrom={Math.round(music.start * FPS)}
        volume={f => interpolate(f, [0, 12, total - 70, total], [0, music.volume, music.volume, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />
    </AbsoluteFill>
  );
};
