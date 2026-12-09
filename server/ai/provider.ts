// Where words come from. In production, Netlify AI Gateway (Anthropic API
// shape, credentials injected by Netlify). Locally and in tests, recorded
// fixtures with the same interface, so development costs nothing.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { PRICING } from '../../shared/caps.ts';
import type { EvidencePack } from '../../shared/domain.ts';
import { plainDraft } from '../../shared/writer.ts';

export interface CompletionRequest {
  system: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  maxTokens: number;
  /** Local context for the fixture provider; never sent to a model. */
  pack?: EvidencePack;
}

export interface Completion {
  text: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface AiProvider {
  name: 'gateway' | 'fixture';
  complete(req: CompletionRequest): Promise<Completion>;
}

export class AiError extends Error {}

export function gatewayProvider(model: string = PRICING.model): AiProvider {
  return {
    name: 'gateway',
    async complete(req) {
      const base = process.env.ANTHROPIC_BASE_URL;
      const key = process.env.ANTHROPIC_API_KEY;
      if (!base || !key) throw new AiError('AI Gateway is not configured');
      const res = await fetch(`${base.replace(/\/$/, '')}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({
          model,
          max_tokens: req.maxTokens,
          temperature: 0.4,
          system: req.system,
          messages: req.messages,
        }),
        signal: AbortSignal.timeout(60_000),
      });
      if (!res.ok) throw new AiError(`AI Gateway answered ${res.status}`);
      const body = (await res.json()) as {
        content?: { type: string; text?: string }[];
        usage?: { input_tokens?: number; output_tokens?: number };
        model?: string;
      };
      return {
        text: (body.content ?? []).map((c) => c.text ?? '').join(''),
        inputTokens: body.usage?.input_tokens ?? 0,
        outputTokens: body.usage?.output_tokens ?? 0,
        model: body.model ?? model,
      };
    },
  };
}

const FIXTURES = path.resolve(import.meta.dirname, '../../fixtures/ai');

export const fixtureKey = (req: CompletionRequest) =>
  crypto
    .createHash('sha256')
    .update(JSON.stringify([req.system, req.messages]))
    .digest('hex')
    .slice(0, 16);

/**
 * Replays recorded completions. When no recording matches, it plays a
 * well-behaved model that also slips in one unsupported claim, so the
 * verifier always has something to catch in development.
 */
export function fixtureProvider(): AiProvider {
  return {
    name: 'fixture',
    async complete(req) {
      const file = path.join(FIXTURES, `${fixtureKey(req)}.json`);
      if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')) as Completion;
      const user = req.messages.map((m) => m.content).join('\n');
      const pack = req.pack;
      if (!pack) return { text: 'not json', inputTokens: 100, outputTokens: 5, model: 'fixture' };
      const draft = plainDraft(pack);
      const reviews = pack.facts.find((f) => f.id === 'f-reviews');
      if (reviews) {
        draft.helped.push({
          text: `I reviewed ${reviews.value + 12} pull requests across the whole company.`,
          evidence_ids: ['f-reviews'],
          claims: [{ type: 'count', value: reviews.value + 12 }],
        });
      }
      const text = JSON.stringify(draft);
      return {
        text,
        inputTokens: Math.round(user.length / 4),
        outputTokens: Math.round(text.length / 4),
        model: 'fixture',
      };
    },
  };
}

/** Saves real completions as fixtures, and counts them against the dev budget. */
export function recordingProvider(inner: AiProvider, budget = 25): AiProvider {
  const ledger = path.resolve('.dev-data/ai-calls.json');
  return {
    name: inner.name,
    async complete(req) {
      fs.mkdirSync(path.dirname(ledger), { recursive: true });
      const calls = fs.existsSync(ledger) ? (JSON.parse(fs.readFileSync(ledger, 'utf8')) as unknown[]) : [];
      if (calls.length >= budget)
        throw new AiError(`Development AI budget of ${budget} real calls is used up`);
      const out = await inner.complete(req);
      calls.push({
        at: new Date().toISOString(),
        model: out.model,
        inputTokens: out.inputTokens,
        outputTokens: out.outputTokens,
      });
      fs.writeFileSync(ledger, JSON.stringify(calls, null, 2));
      fs.mkdirSync(FIXTURES, { recursive: true });
      fs.writeFileSync(path.join(FIXTURES, `${fixtureKey(req)}.json`), JSON.stringify(out, null, 2));
      return out;
    },
  };
}

/** AI_MODE: gateway (production default), fixture (local default), record (real calls, saved). */
export function providerFromEnv(env = process.env): AiProvider {
  const mode =
    env.AI_MODE ??
    (env.NETLIFY_DEV === 'true' || env.VITEST || !env.ANTHROPIC_BASE_URL ? 'fixture' : 'gateway');
  if (mode === 'gateway') return gatewayProvider();
  if (mode === 'record') return recordingProvider(gatewayProvider());
  return fixtureProvider();
}
