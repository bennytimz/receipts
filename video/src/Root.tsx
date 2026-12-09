import React from 'react';
import { Composition } from 'remotion';
import { Film, FPS, type Timeline } from './Film';
import { X, YOUTUBE } from './shots';
import timeline from './timeline.json';

const t = timeline as unknown as { youtube: Timeline; x: Timeline };

export const Root: React.FC = () => (
  <>
    <Composition
      id="youtube"
      component={Film}
      width={1920}
      height={1080}
      fps={FPS}
      durationInFrames={Math.round(t.youtube.total * FPS)}
      defaultProps={{ beats: YOUTUBE, timeline: t.youtube, endCard: 6.5 }}
    />
    <Composition
      id="x"
      component={Film}
      width={1080}
      height={1080}
      fps={FPS}
      durationInFrames={Math.round(t.x.total * FPS)}
      defaultProps={{ beats: X, timeline: t.x, endCard: 4.2 }}
    />
  </>
);
