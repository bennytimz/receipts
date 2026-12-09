import React from 'react';
import { AbsoluteFill, interpolate, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { Video } from '@remotion/media';
import type { Beat, Shot } from './shots';

export const FPS = 30;
const C = {
  paper: '#fbf8f1',
  raised: '#fffdf8',
  ink: '#1b1a17',
  muted: '#6b675e',
  helped: '#2f7d5b',
  stamp: '#c8432b',
};

const fonts = `
@font-face { font-family: 'Newsreader'; src: url('${staticFile('fonts/newsreader.woff2')}') format('woff2'); font-weight: 200 800; }
@font-face { font-family: 'Newsreader'; font-style: italic; src: url('${staticFile('fonts/newsreader-italic.woff2')}') format('woff2'); font-weight: 200 800; }
@font-face { font-family: 'Plex Sans'; src: url('${staticFile('fonts/plex-sans.woff2')}') format('woff2'); font-weight: 100 700; }
@font-face { font-family: 'Plex Mono'; src: url('${staticFile('fonts/plex-mono-500.woff2')}') format('woff2'); font-weight: 500; }
`;

export type Line = { beat: number; file: string; text: string; len: number; start: number };
export type Timeline = { total: number; beatGap: number; lines: Line[] };

/** Frame spans per beat: from halfway through the gap before it to halfway through the gap after. */
export function beatSpans(t: Timeline, beats: number) {
  const first: number[] = [];
  for (const l of t.lines) if (first[l.beat] === undefined) first[l.beat] = l.start;
  return Array.from({ length: beats }, (_, b) => {
    const s = b === 0 ? 0 : (first[b] ?? 0) - t.beatGap / 2;
    const e = b === beats - 1 ? t.total : (first[b + 1] ?? t.total) - t.beatGap / 2;
    return { from: Math.round(s * FPS), frames: Math.round((e - s) * FPS) };
  });
}

/**
 * One shot: the footage plays at a rate that fits its share of the beat
 * (never slower than half speed), and a slow push-in keeps every frame moving.
 */
function ShotView({
  shot,
  frames,
  rate,
  out,
}: {
  shot: Shot;
  frames: number;
  rate: number;
  out: { w: number; h: number };
}) {
  const f = useCurrentFrame();
  const region = shot.region ?? { x: 0, y: 0, w: 1920 };
  const regionH = (region.w * out.h) / out.w;
  const base = out.w / region.w;
  const push = interpolate(f, [0, frames], [1, 1.045]);
  const s = base * push;
  // Keep the region's centre fixed while pushing in, clamped to the footage.
  const cx = region.x + region.w / 2;
  const cy = region.y + regionH / 2;
  const tx = Math.min(0, Math.max(out.w - 1920 * s, out.w / 2 - cx * s));
  const ty = Math.min(0, Math.max(out.h - 1080 * s, out.h / 2 - cy * s));
  const playable = (shot.to - shot.from) * FPS;
  const needed = frames * rate;
  return (
    <AbsoluteFill style={{ background: C.paper, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: tx,
          top: ty,
          width: 1920,
          height: 1080,
          transform: `scale(${s})`,
          transformOrigin: '0 0',
        }}
      >
        <Video
          src={staticFile(`footage/${shot.clip}.mp4`)}
          trimBefore={Math.round(shot.from * FPS)}
          trimAfter={Math.round(shot.from * FPS + Math.max(playable, needed) + 2)}
          playbackRate={rate}
          muted
          style={{ width: 1920, height: 1080 }}
        />
      </div>
    </AbsoluteFill>
  );
}

const clampRate = (r: number) => Math.min(1.3, Math.max(0.35, r));

function BeatView({
  beat,
  frames,
  out,
  starts,
}: {
  beat: Beat;
  frames: number;
  out: { w: number; h: number };
  starts: number[];
}) {
  const f = useCurrentFrame();
  const anchored = beat.shots.some((s) => s.until);
  const footage = beat.shots.reduce((n, s) => n + (s.to - s.from) * FPS, 0);
  const shared = clampRate(footage / frames);
  let at = 0;
  const parts = beat.shots.map((shot, i) => {
    const own = (shot.to - shot.from) * FPS;
    const last = i === beat.shots.length - 1;
    let len: number;
    if (last) len = frames - at;
    else if (shot.until) len = Math.round(((starts[shot.until[0]] ?? 0) + shot.until[1]) * FPS) - at;
    else len = Math.round(own / shared);
    const rate = anchored ? clampRate(own / Math.max(1, len)) : shared;
    const p = { shot, from: at, len, rate };
    at += len;
    return p;
  });
  const fade = interpolate(f, [0, 9, frames - 9, frames], [0, 1, 1, 0], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const small = out.w < 1500;
  return (
    <AbsoluteFill style={{ opacity: fade }}>
      {parts.map((p, i) => (
        <Sequence key={i} from={p.from} durationInFrames={p.len}>
          <ShotView shot={p.shot} frames={p.len} rate={p.rate} out={out} />
        </Sequence>
      ))}
      {beat.label && (
        <div
          style={{
            position: 'absolute',
            left: small ? 40 : 64,
            top: small ? 40 : 56,
            padding: small ? '10px 18px' : '12px 22px',
            background: C.ink,
            color: C.paper,
            fontFamily: 'Plex Mono',
            fontWeight: 500,
            fontSize: small ? 26 : 26,
            letterSpacing: '0.08em',
            textTransform: 'uppercase',
            borderRadius: 4,
            opacity: interpolate(f, [6, 18], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
          }}
        >
          {beat.label}
        </div>
      )}
    </AbsoluteFill>
  );
}

function Captions({ lines, out }: { lines: Line[]; out: { w: number; h: number } }) {
  const f = useCurrentFrame();
  const t = f / FPS;
  const line = lines.find((l) => t >= l.start - 0.05 && t <= l.start + l.len + 0.25);
  if (!line) return null;
  const small = out.w < 1500;
  return (
    <AbsoluteFill
      style={{ justifyContent: 'flex-end', alignItems: 'center', paddingBottom: small ? 70 : 64 }}
    >
      <div
        style={{
          maxWidth: small ? 940 : 1500,
          padding: small ? '18px 28px' : '16px 32px',
          background: 'rgba(27,26,23,0.9)',
          color: '#fffdf8',
          fontFamily: 'Plex Sans',
          fontWeight: 500,
          fontSize: small ? 44 : 44,
          lineHeight: 1.3,
          textAlign: 'center',
          borderRadius: 6,
        }}
      >
        {line.text}
      </div>
    </AbsoluteFill>
  );
}

function EndCard({ frames, out }: { frames: number; out: { w: number; h: number } }) {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 15], [0, 1], { extrapolateRight: 'clamp' });
  const lift = interpolate(f, [0, frames], [12, -12]);
  const small = out.w < 1500;
  return (
    <AbsoluteFill style={{ background: C.paper, opacity: o, justifyContent: 'center', alignItems: 'center' }}>
      <div style={{ textAlign: 'center', transform: `translateY(${lift}px)` }}>
        <div style={{ fontFamily: 'Newsreader', fontSize: small ? 120 : 150, color: C.ink, lineHeight: 1 }}>
          Receipts
        </div>
        <div
          style={{
            fontFamily: 'Newsreader',
            fontStyle: 'italic',
            fontSize: small ? 60 : 72,
            color: C.helped,
            marginTop: 18,
          }}
        >
          Your year, with proof.
        </div>
        <div
          style={{
            fontFamily: 'Plex Mono',
            fontWeight: 500,
            fontSize: small ? 36 : 40,
            color: C.ink,
            marginTop: 44,
            letterSpacing: '0.02em',
          }}
        >
          receipts-year.netlify.app
        </div>
        <div style={{ fontFamily: 'Plex Sans', fontSize: small ? 26 : 28, color: C.muted, marginTop: 22 }}>
          Free · read-only GitHub access · built on Netlify Database
        </div>
        <div
          style={{
            display: 'inline-block',
            marginTop: 40,
            padding: '6px 20px',
            border: `3px solid ${C.stamp}`,
            color: C.stamp,
            fontFamily: 'Plex Mono',
            fontWeight: 500,
            fontSize: small ? 26 : 30,
            letterSpacing: '0.12em',
            transform: `rotate(-4deg) scale(${interpolate(f, [8, 20], [1.4, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })})`,
            opacity: interpolate(f, [8, 14], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
          }}
        >
          VERIFIED · 2026
        </div>
      </div>
    </AbsoluteFill>
  );
}

export function Film({ beats, timeline, endCard }: { beats: Beat[]; timeline: Timeline; endCard: number }) {
  const { width, height, durationInFrames } = useVideoConfig();
  const out = { w: width, h: height };
  const spans = beatSpans(timeline, beats.length);
  const endFrames = Math.round(endCard * FPS);
  return (
    <AbsoluteFill style={{ background: C.paper }}>
      <style>{fonts}</style>
      {beats.map((beat, b) => (
        <Sequence key={b} from={spans[b]?.from ?? 0} durationInFrames={spans[b]?.frames ?? 1}>
          <BeatView
            beat={beat}
            frames={spans[b]?.frames ?? 1}
            out={out}
            starts={timeline.lines
              .filter((l) => l.beat === b)
              .map((l) => l.start - (spans[b]?.from ?? 0) / FPS)}
          />
        </Sequence>
      ))}
      <Sequence from={durationInFrames - endFrames} durationInFrames={endFrames}>
        <EndCard frames={endFrames} out={out} />
      </Sequence>
      <Captions lines={timeline.lines} out={out} />
    </AbsoluteFill>
  );
}
