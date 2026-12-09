// Builds the sample year at build time: Sam's events, sorted, packed, written
// up by the plain writer and verified. Viewing /sample costs nothing at runtime.
// If fixtures/sample-ai-receipt.json exists (the one real AI draft, generated
// after the first production deploy), it is verified again and used instead.
import fs from 'node:fs';
import { classifyAll } from '../shared/classify.ts';
import { DraftSchema } from '../shared/schema.ts';
import { buildPack } from '../shared/evidence.ts';
import { SAMPLE_USER, sampleEvents } from '../shared/sample-year.ts';
import { verifyDraft } from '../shared/verify.ts';
import { buildYearView, toTimeline, totalsOf, yesterdayOf, type ReceiptView } from '../shared/views.ts';
import { plainDraft } from '../shared/writer.ts';

const events = classifyAll(sampleEvents(), SAMPLE_USER.knownLanguages);
const person = { login: SAMPLE_USER.login, name: SAMPLE_USER.name, avatarUrl: null, role: SAMPLE_USER.role };
const view = buildYearView(events, {
  person,
  year: SAMPLE_USER.year,
  timeZone: SAMPLE_USER.timeZone,
  lastSyncedAt: `${SAMPLE_USER.today}T07:00:00Z`,
});
const pack = buildPack(events, {
  year: SAMPLE_USER.year,
  login: SAMPLE_USER.login,
  timeZone: SAMPLE_USER.timeZone,
  perBucket: 6,
});

let receipt: ReceiptView;
const aiFile = 'fixtures/sample-ai-receipt.json';
if (fs.existsSync(aiFile)) {
  const recorded = JSON.parse(fs.readFileSync(aiFile, 'utf8')) as {
    raw: unknown;
    model: string;
    generatedAt: string;
    removed?: unknown;
  };
  const { draft, report } = verifyDraft(DraftSchema.parse(recorded.raw), pack);
  receipt = {
    year: 2026,
    draft,
    report,
    writer: 'ai',
    model: recorded.model,
    generatedAt: recorded.generatedAt,
    version: 1,
    facts: pack.facts,
    items: pack.items,
    totals: totalsOf(pack),
  };
} else {
  const { draft, report } = verifyDraft(plainDraft(pack), pack);
  receipt = {
    year: 2026,
    draft,
    report,
    writer: 'plain',
    model: null,
    generatedAt: `${SAMPLE_USER.today}T07:00:00Z`,
    version: 1,
    facts: pack.facts,
    items: pack.items,
    totals: totalsOf(pack),
  };
}

const yesterday = yesterdayOf(SAMPLE_USER.today);
const today = {
  date: yesterday,
  events: toTimeline(
    events.filter((e) => e.occurredAt.startsWith(yesterday) && e.kind !== 'note'),
    SAMPLE_USER.timeZone,
  ),
  checkin: null,
};

fs.mkdirSync('src/sample', { recursive: true });
fs.writeFileSync('src/sample/sample.json', JSON.stringify({ view, receipt, today }));
// The landing page prints a few real lines from Sam's receipt; it stays tiny.
const lines = [
  ...receipt.draft.helped.slice(0, 2),
  ...receipt.draft.built.slice(1, 2),
  ...receipt.draft.learned.slice(0, 1),
].map((s) => ({ text: s.text, ids: s.evidenceIds }));
fs.writeFileSync(
  'src/sample/landing.json',
  JSON.stringify({
    name: SAMPLE_USER.name,
    role: SAMPLE_USER.role,
    lines,
    totals: receipt.totals,
    byBucket: Object.fromEntries(
      ['built', 'fixed', 'helped', 'learned'].map((b) => [
        b,
        pack.facts.find((f) => f.id === `f-${b}`)?.value ?? 0,
      ]),
    ),
  }),
);
console.log(
  `sample: ${events.length} events, ${receipt.writer} receipt, ${receipt.report.keptSentences}/${receipt.report.checkedSentences} sentences kept`,
);
