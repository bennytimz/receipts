// Settings that must change without a deploy. Netlify environment variables
// only reach a server on its next deploy, so the kill switch also lives in
// Netlify Blobs, re-read at most once a minute:
//   netlify blobs:set receipts config '{"aiEnabled":false}'
// The sample year's AI-written draft is kept there too (it can only be
// written after the first production deploy, when AI Gateway switches on).
import { z } from 'zod';

const Config = z.object({
  aiEnabled: z.boolean().optional(),
  /** false puts signed-in years to rest without waking the database. */
  dbEnabled: z.boolean().optional(),
  notice: z.string().max(200).optional(),
});
export type RuntimeConfig = z.infer<typeof Config>;

let cached: { value: RuntimeConfig; at: number } | null = null;
let sampleCached: { value: unknown; at: number } | null = null;

// On Netlify (Functions set NETLIFY_BLOBS_CONTEXT; Netlify Server may not, so
// the database URL counts as proof too). Never locally or in tests.
const blobsAvailable = () =>
  process.env.NETLIFY_DEV !== 'true' &&
  !process.env.VITEST &&
  !!(process.env.NETLIFY_BLOBS_CONTEXT || process.env.NETLIFY_DB_URL);

async function store() {
  const { getStore } = await import('@netlify/blobs');
  return getStore({ name: 'receipts', consistency: 'eventual' });
}

export async function runtimeConfig(): Promise<RuntimeConfig> {
  if (cached && Date.now() - cached.at < 60_000) return cached.value;
  let value: RuntimeConfig = {};
  if (blobsAvailable()) {
    try {
      const raw = await (await store()).get('config', { type: 'json' });
      const parsed = Config.safeParse(raw ?? {});
      if (parsed.success) value = parsed.data;
    } catch {
      value = cached?.value ?? {};
    }
  }
  cached = { value, at: Date.now() };
  return value;
}

/** The sample year's AI draft, if one has been published. */
export async function sampleDraft(): Promise<unknown> {
  if (sampleCached && Date.now() - sampleCached.at < 10 * 60_000) return sampleCached.value;
  let value: unknown = null;
  if (blobsAvailable()) {
    try {
      value = await (await store()).get('sample-draft', { type: 'json' });
    } catch {
      value = sampleCached?.value ?? null;
    }
  }
  sampleCached = { value, at: Date.now() };
  return value;
}
