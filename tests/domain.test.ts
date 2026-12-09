import { describe, expect, it } from 'vitest';
import { buildContext, classify, classifyAll, unclear } from '../shared/classify.ts';
import { buildPack, packHash } from '../shared/evidence.ts';
import { plainDraft } from '../shared/writer.ts';
import { verifyDraft } from '../shared/verify.ts';
import { SAMPLE_USER, sampleEvents } from '../shared/sample-year.ts';
import { ev, samPack } from './helpers.ts';

const ctx = buildContext([], ['TypeScript']);

describe('classifier rules', () => {
  it('puts reviews in Helped', () =>
    expect(classify(ev({ id: 'r', kind: 'review_given' }), ctx).bucket).toBe('helped'));
  it('puts bug fixes in Fixed', () =>
    expect(classify(ev({ id: 'a', title: 'Fix crash on empty cart' }), ctx).bucket).toBe('fixed'));
  it('trusts a bug label over the title', () =>
    expect(classify(ev({ id: 'a', title: 'Cart changes', meta: { labels: ['bug'] } }), ctx).bucket).toBe(
      'fixed',
    ));
  it('puts docs in Helped', () =>
    expect(classify(ev({ id: 'a', title: 'Write the onboarding guide' }), ctx).bucket).toBe('helped'));
  it('puts features in Built', () =>
    expect(classify(ev({ id: 'a', title: 'Add dark mode to settings' }), ctx).bucket).toBe('built'));
  it('puts spikes in Learned', () =>
    expect(classify(ev({ id: 'a', title: 'Spike: try out WebGPU' }), ctx).bucket).toBe('learned'));
  it('treats first work in a new language as Learned', () => {
    const events = [ev({ id: 'x', kind: 'commit_batch', language: 'Rust', meta: { commits: 3 } })];
    expect(classifyAll(events, ['TypeScript'])[0]?.bucket).toBe('learned');
  });
  it('flags vague titles as unclear for the AI', () => {
    const all = classifyAll([ev({ id: 'v', title: 'Updates' })], ['TypeScript']);
    expect(unclear(all).map((e) => e.id)).toEqual(['v']);
  });
  // Real titles from a live sync: the conventional-commit prefix is the author's intent.
  it('trusts a feat: prefix over fix-sounding words', () =>
    expect(
      classify(
        ev({ id: 'c1', title: 'feat(client): exponential backoff retry for transient 5xx errors' }),
        ctx,
      ).bucket,
    ).toBe('built'));
  it('trusts a feat: prefix over a docs label', () =>
    expect(
      classify(
        ev({
          id: 'c2',
          title: 'feat(dexscreener): add action provider',
          meta: { labels: ['documentation'] },
        }),
        ctx,
      ).bucket,
    ).toBe('built'));
  it('maps fix:, docs: and chore: prefixes', () => {
    expect(classify(ev({ id: 'c3', title: 'fix(flop): fail closed on errors' }), ctx).bucket).toBe('fixed');
    expect(classify(ev({ id: 'c4', title: 'docs: add TIP-1034 page' }), ctx).bucket).toBe('helped');
    expect(classify(ev({ id: 'c5', title: 'chore(deps): bump vite' }), ctx).bucket).toBe('fixed');
  });
  it('still counts a first feat: in a new language as Learned', () => {
    const events = [ev({ id: 'c6', title: 'feat(skills): add a skill', language: 'Python' })];
    expect(classifyAll(events, ['TypeScript'])[0]?.bucket).toBe('learned');
  });
  it('sorts notes about helping into Helped', () =>
    expect(
      classify(ev({ id: 'n', kind: 'note', repo: null, title: 'Unblocked the payments team' }), ctx).bucket,
    ).toBe('helped'));
});

describe('evidence pack', () => {
  const pack = samPack();
  const v = (id: string) => pack.facts.find((f) => f.id === id)?.value;

  it('counts Sam’s year exactly', () => {
    expect(v('f-reviews')).toBe(61);
    expect(v('f-people')).toBe(9);
    expect(v('f-repos')).toBe(9);
  });
  it('gives every item a stable, bucket-prefixed id', () => {
    expect(new Set(pack.items.map((i) => i.id)).size).toBe(pack.items.length);
    for (const i of pack.items)
      expect(i.id[0]).toBe({ built: 'b', fixed: 'x', helped: 'h', learned: 'l' }[i.bucket]);
  });
  it('groups reviews by the person helped', () => {
    const lena = pack.items.find((i) => i.kind === 'review_given' && i.people.includes('lena-k'));
    expect(lena?.count).toBe(14);
  });
  it('finds highlights', () => {
    expect(pack.highlights.topPersonReviewed?.login).toBe('lena-k');
    expect(pack.highlights.newLanguages.map((l) => l.language)).toContain('Rust');
    expect(pack.highlights.busiestWeek?.start.startsWith('2026-03')).toBe(true);
  });
  it('ignores events outside the year', () => {
    const events = classifyAll([ev({ id: 'old', occurredAt: '2025-12-31T10:00:00Z' }), ev({ id: 'new' })]);
    const p = buildPack(events, { year: 2026, login: 'x' });
    expect(p.facts.find((f) => f.id === 'f-prs')?.value).toBe(1);
  });
  it('hashes identically for identical evidence', async () => {
    expect(await packHash(samPack())).toBe(await packHash(samPack()));
  });
  it('ranks kept items higher', () => {
    const events = classifyAll(sampleEvents(), SAMPLE_USER.knownLanguages);
    const quiet = events.find((e) => e.bucket === 'fixed' && e.kind === 'issue_closed')!;
    const p = buildPack(events, { year: 2026, login: 's', perBucket: 3, kept: new Set([quiet.id]) });
    expect(p.items.some((i) => i.eventIds.includes(quiet.id))).toBe(true);
  });
});

describe('plain writer', () => {
  const pack = samPack();
  const draft = plainDraft(pack);
  it('writes every section that has evidence', () => {
    for (const s of ['opening', 'built', 'fixed', 'helped', 'learned', 'closing'] as const)
      expect(draft[s].length).toBeGreaterThan(0);
  });
  it('passes its own verifier with nothing cut', () => {
    expect(verifyDraft(draft, pack).report.removed).toEqual([]);
  });
  it('writes in the first person and in plain language', () => {
    expect(draft.helped[0]?.text).toMatch(
      /^I reviewed 61 pull requests\. That’s 61 times I made someone’s code better\.$/,
    );
  });
  it('handles an empty year', () => {
    const p = buildPack([], { year: 2026, login: 'new' });
    const d = plainDraft(p);
    expect(verifyDraft(d, p).report.removed).toEqual([]);
    expect(d.opening).toEqual([]);
  });
});
