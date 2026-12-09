import { describe, expect, it } from 'vitest';
import { draftWithAi, packForPrompt } from '../server/ai/drafter.ts';
import { fixtureProvider, type AiProvider, type Completion } from '../server/ai/provider.ts';
import { plainDraft } from '../shared/writer.ts';
import { samPack } from './helpers.ts';

const pack = samPack(6);

function scripted(...replies: string[]): AiProvider & { calls: number } {
  const p = {
    name: 'fixture' as const,
    calls: 0,
    async complete(): Promise<Completion> {
      const text = replies[Math.min(p.calls, replies.length - 1)] ?? '';
      p.calls++;
      return { text, inputTokens: 5_000, outputTokens: 1_000, model: 'test' };
    },
  };
  return p;
}

describe('AI drafter', () => {
  it('keeps the prompt under the 8k-token budget', () => {
    expect(packForPrompt(pack).length / 4).toBeLessThan(3_000);
  });

  it('keeps a good draft and cuts the invented claim (fixture model)', async () => {
    const r = await draftWithAi(pack, fixtureProvider());
    expect(r.writer).toBe('ai');
    expect(r.report.removed).toHaveLength(1);
    expect(r.report.removed[0]?.text).toMatch(/73 pull requests/);
    expect(r.attempts).toBe(1);
  });

  it('retries once when the reply is not JSON, then succeeds', async () => {
    const p = scripted('Sure! Here is your review…', JSON.stringify(plainDraft(pack)));
    const r = await draftWithAi(pack, p);
    expect(p.calls).toBe(2);
    expect(r.writer).toBe('ai');
    expect(r.inputTokens).toBe(10_000);
  });

  it('retries when more than 30% of sentences fail, then falls back to the plain writer', async () => {
    const bad = JSON.stringify({
      opening: [
        { text: 'I did 999 things.', evidence_ids: ['f-prs'], claims: [{ type: 'count', value: 999 }] },
      ],
      built: [],
      fixed: [],
      helped: [],
      learned: [],
      closing: [],
    });
    const p = scripted(bad, bad);
    const r = await draftWithAi(pack, p);
    expect(p.calls).toBe(2);
    expect(r.writer).toBe('plain');
    expect(r.fallback).toMatch(/plain writer/);
    expect(r.credits).toBeGreaterThan(0);
  });

  it('falls back when the provider is down', async () => {
    const down: AiProvider = {
      name: 'gateway',
      complete: async () => {
        throw new Error('503');
      },
    };
    const r = await draftWithAi(pack, down);
    expect(r.writer).toBe('plain');
    expect(r.report.removed).toEqual([]);
  });
});
