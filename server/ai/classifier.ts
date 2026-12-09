// A second opinion for events the rules are unsure about: one small batch per
// sync at most, titles only, never code.
import { z } from 'zod';
import { BUCKETS, type Bucket, type ClassifiedEvent } from '../../shared/domain.ts';
import { extractJson } from './drafter.ts';
import type { AiProvider } from './provider.ts';

const MAX_BATCH = 40;

const Answer = z.record(z.string(), z.enum(BUCKETS));

export async function classifyUnclear(
  events: ClassifiedEvent[],
  provider: AiProvider,
): Promise<{ decisions: Map<string, Bucket>; inputTokens: number; outputTokens: number }> {
  const batch = events.slice(0, MAX_BATCH);
  const decisions = new Map<string, Bucket>();
  if (!batch.length || provider.name === 'fixture') return { decisions, inputTokens: 0, outputTokens: 0 };
  const lines = batch.map((e, i) => `${i + 1}. [${e.kind}] ${e.title.slice(0, 120)}`);
  const out = await provider.complete({
    system:
      'Sort each work item into one bucket: built (features, launches), fixed (bugs, reliability, maintenance), helped (reviews, docs, mentoring, unblocking others), learned (exploring new tech). Reply with JSON only: {"1":"built",...}.',
    messages: [{ role: 'user', content: lines.join('\n') }],
    maxTokens: 600,
  });
  try {
    const parsed = Answer.parse(extractJson(out.text));
    for (const [k, bucket] of Object.entries(parsed)) {
      const e = batch[Number(k) - 1];
      if (e) decisions.set(e.id, bucket);
    }
  } catch {
    // A bad answer changes nothing: the rules' buckets stand.
  }
  return { decisions, inputTokens: out.inputTokens, outputTokens: out.outputTokens };
}
