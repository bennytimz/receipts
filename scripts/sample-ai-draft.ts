// Writes the sample year's AI draft, once, through Netlify AI Gateway.
// Run it after the first production deploy (AI Gateway activates then), via
// netlify so the gateway variables are injected:
//
//   netlify dev:exec npx tsx scripts/sample-ai-draft.ts
//
// Every real call is counted in .dev-data/ai-calls.json (hard ceiling 25).
// Output: fixtures/sample-ai-receipt.json (committed; used by the next build)
// and .dev-data/sample-draft.json (the ReceiptView to upload to Blobs, so the
// live site shows it without a redeploy):
//
//   netlify blobs:set receipts sample-draft --input .dev-data/sample-draft.json
import fs from 'node:fs';
import { classifyAll } from '../shared/classify.ts';
import { buildPack } from '../shared/evidence.ts';
import { SAMPLE_USER, sampleEvents } from '../shared/sample-year.ts';
import { totalsOf, type ReceiptView } from '../shared/views.ts';
import { draftWithAi, extractJson } from '../server/ai/drafter.ts';
import { gatewayProvider, recordingProvider, type AiProvider } from '../server/ai/provider.ts';

if (!process.env.ANTHROPIC_BASE_URL) {
  console.error('AI Gateway variables are missing. Run this through `netlify dev:exec`.');
  process.exit(1);
}

const events = classifyAll(sampleEvents(), SAMPLE_USER.knownLanguages);
const pack = buildPack(events, {
  year: SAMPLE_USER.year,
  login: SAMPLE_USER.login,
  timeZone: SAMPLE_USER.timeZone,
  perBucket: 6,
});

// Keep the raw text of each answer, so the accepted draft can be re-verified at build time.
const answers: string[] = [];
const inner = recordingProvider(gatewayProvider(), 25);
const provider: AiProvider = {
  name: inner.name,
  async complete(req) {
    const out = await inner.complete(req);
    answers.push(out.text);
    return out;
  },
};

const result = await draftWithAi(pack, provider);
console.log(
  `writer=${result.writer} model=${result.model} attempts=${result.attempts} tokens=${result.inputTokens}+${result.outputTokens} credits≈${result.credits.toFixed(3)} kept=${result.report.keptSentences}/${result.report.checkedSentences} removed=${result.report.removed.length}${result.fallback ? ` fallback=${result.fallback}` : ''}`,
);
if (result.writer !== 'ai') {
  console.error('The model’s draft was not accepted; nothing written.');
  process.exit(1);
}

const generatedAt = new Date().toISOString();
const raw = extractJson(answers.at(-1) ?? '');
fs.mkdirSync('fixtures', { recursive: true });
fs.writeFileSync(
  'fixtures/sample-ai-receipt.json',
  `${JSON.stringify({ raw, model: result.model, generatedAt }, null, 2)}\n`,
);

const receipt: ReceiptView = {
  year: SAMPLE_USER.year,
  draft: result.draft,
  report: result.report,
  writer: 'ai',
  model: result.model,
  generatedAt,
  version: 1,
  facts: pack.facts,
  items: pack.items,
  totals: totalsOf(pack),
};
fs.mkdirSync('.dev-data', { recursive: true });
fs.writeFileSync('.dev-data/sample-draft.json', JSON.stringify(receipt));
console.log('wrote fixtures/sample-ai-receipt.json and .dev-data/sample-draft.json');
for (const r of result.report.removed) console.log(`  cut: ${r.text}  (${r.reasons.join('; ')})`);
