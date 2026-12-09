// Which footage plays under each beat. Times are seconds into a clip (see
// marks.json); `region` is the part of the 1920×1080 footage to frame, in
// pixels (its height follows the output's aspect ratio).
import marks from './marks.json';

type Clip = keyof typeof marks;
export type Shot = {
  clip: Clip;
  from: number;
  to: number;
  region?: { x: number; y: number; w: number };
  /** End this shot at a line of the beat: [line index in the beat, seconds after it starts]. */
  until?: [number, number];
};
export type Beat = { shots: Shot[]; label?: string };

const m = marks as Record<Clip, Record<string, number>>;
const span = (clip: Clip, a: string, b: string, region?: Shot['region']): Shot => ({
  clip,
  from: m[clip][a] ?? 0,
  to: m[clip][b] ?? 0,
  region,
});

// 16:9 framings
const RECEIPT = { x: 330, y: 200, w: 1180 };
const SNEAK = { x: 830, y: 410, w: 900 };
const REPORT = { x: 880, y: 190, w: 800 };
const COLUMN = { x: 360, y: 40, w: 1200 };

export const YOUTUBE: Beat[] = [
  // Stops before the landing's "An AI drafts your review" section: AI drafting is off.
  { shots: [{ clip: 'landing', from: m.landing.start, to: 8.0 }] },
  { shots: [span('sampleYear', 'start', 'end')] },
  { shots: [span('live', 'sync', 'year', COLUMN)], label: 'Read-only GitHub import' },
  { shots: [span('live', 'year', 'write')], label: 'Stored in Netlify Database' },
  { shots: [span('sampleReceipt', 'start', 'sneak', RECEIPT)], label: 'Every line has a receipt' },
  {
    shots: [
      { clip: 'sampleReceipt', from: 11.6, to: m.sampleReceipt.cut + 0.4, region: SNEAK, until: [2, 1.2] },
      {
        clip: 'sampleReceipt',
        from: m.sampleReceipt.cut + 0.4,
        to: m.sampleReceipt.kept + 0.3,
        region: SNEAK,
        until: [3, 1.6],
      },
      {
        clip: 'sampleReceipt',
        from: m.sampleReceipt.kept + 0.3,
        to: m.sampleReceipt.export - 0.8,
        region: SNEAK,
      },
    ],
    label: 'Try to sneak one past',
  },
  {
    shots: [
      span('live', 'write', 'privacy', { x: 330, y: 80, w: 1260 }),
      span('sampleReceipt', 'start', 'proof', REPORT),
    ],
    label: 'Plain writer · AI drafting switched off',
  },
  { shots: [span('sampleReceipt', 'export', 'end'), span('live', 'privacy', 'end', COLUMN)] },
  { shots: [span('engineering', 'start', 'end')] },
];

// 1:1 framings
const SQ_LANDING = { x: 420, y: 0, w: 1080 };
const SQ_RECEIPT = { x: 360, y: 180, w: 760 };
const SQ_SNEAK = { x: 1000, y: 330, w: 560 };
const SQ_YEAR = { x: 420, y: 0, w: 1080 };

export const X: Beat[] = [
  { shots: [{ clip: 'landing', from: m.landing.start, to: 6.4, region: SQ_LANDING }] },
  { shots: [{ clip: 'sampleReceipt', from: 1.6, to: 7.6, region: SQ_RECEIPT }] },
  {
    shots: [
      { clip: 'sampleReceipt', from: 12.0, to: m.sampleReceipt.cut + 0.4, region: SQ_SNEAK, until: [0, 2.6] },
      {
        clip: 'sampleReceipt',
        from: m.sampleReceipt.cut + 0.4,
        to: m.sampleReceipt.kept + 0.3,
        region: SQ_SNEAK,
        until: [1, 1.4],
      },
      {
        clip: 'sampleReceipt',
        from: m.sampleReceipt.kept + 0.3,
        to: m.sampleReceipt.export - 0.8,
        region: SQ_SNEAK,
      },
    ],
    label: 'Try to sneak one past',
  },
  { shots: [span('sampleYear', 'start', 'end', SQ_YEAR)] },
];
