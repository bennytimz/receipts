import { describe, expect, it } from 'vitest';
import type { Draft, Sentence } from '../shared/domain.ts';
import { failureRate, verifyDraft } from '../shared/verify.ts';
import { plainDraft } from '../shared/writer.ts';
import { samPack } from './helpers.ts';

const pack = samPack();
const empty = (): Draft => ({ opening: [], built: [], fixed: [], helped: [], learned: [], closing: [] });
const one = (s: Sentence, section: keyof Draft = 'helped') => ({ ...empty(), [section]: [s] });
const fact = (id: string) => pack.facts.find((f) => f.id === id)!;
const item = (prefix: string) => pack.items.find((i) => i.id.startsWith(prefix))!;
const check = (s: Sentence, opts = {}) => verifyDraft(one(s), pack, opts);

describe('verifier', () => {
  it('keeps a true sentence with a matching count', () => {
    const r = check({
      text: `I reviewed ${fact('f-reviews').value} pull requests.`,
      evidence_ids: ['f-reviews'],
      claims: [{ type: 'count', value: fact('f-reviews').value }],
    });
    expect(r.report.removed).toEqual([]);
    expect(r.draft.helped).toHaveLength(1);
  });

  it('cuts a sentence that cites an invented evidence id', () => {
    const r = check({ text: 'I rebuilt the billing system.', evidence_ids: ['b99'], claims: [] });
    expect(r.report.removed[0]?.reasons).toContain('receipt b99 doesn’t exist');
  });

  it('cuts a sentence with no citation at all', () => {
    const r = check({ text: 'I was a great teammate.', evidence_ids: [], claims: [] });
    expect(r.report.removed[0]?.reasons).toContain('no receipt cited');
  });

  it('cuts a wrong declared count', () => {
    const n = fact('f-reviews').value + 12;
    const r = check({
      text: `I reviewed ${n} pull requests.`,
      evidence_ids: ['f-reviews'],
      claims: [{ type: 'count', value: n }],
    });
    expect(r.report.removed[0]?.reasons.join()).toMatch(`the number ${n}`);
  });

  it('cuts an undeclared number in the text', () => {
    const r = check({
      text: 'I cut deploy time by 40% across the team.',
      evidence_ids: [item('b').id],
      claims: [],
    });
    expect(r.report.removed[0]?.reasons.join()).toMatch('the number 40 has no receipt');
  });

  it('accepts a number that is a declared string with a comma', () => {
    const v = fact('f-contributions').value;
    const r = check(
      {
        text: `I made ${v.toLocaleString('en-US')} contributions.`,
        evidence_ids: ['f-contributions'],
        claims: [{ type: 'count', value: v.toLocaleString('en-US') }],
      },
      {},
    );
    expect(r.report.removed).toEqual([]);
  });

  it('accepts a count equal to the number of cited items', () => {
    const ids = pack.items
      .filter((i) => i.bucket === 'built')
      .slice(0, 3)
      .map((i) => i.id);
    const r = check({
      text: 'I shipped 3 things in a row.',
      evidence_ids: ids,
      claims: [{ type: 'count', value: 3 }],
    });
    expect(r.report.removed).toEqual([]);
  });

  it('cuts a repo that is not in the cited evidence', () => {
    const b = item('b');
    const r = check({
      text: `I shipped “${b.title}”.`,
      evidence_ids: [b.id],
      claims: [{ type: 'repo', value: 'lumenhq/secret-project' }],
    });
    expect(r.report.removed[0]?.reasons.join()).toMatch('secret-project');
  });

  it('cuts a sentence that names an uncited repo in its text', () => {
    const b = pack.items.find((i) => i.repo === 'lumenhq/deploy-pipeline')!;
    const r = check({ text: `I improved payments-service a lot.`, evidence_ids: [b.id], claims: [] });
    expect(r.report.removed[0]?.reasons.join()).toMatch('mentions lumenhq/payments-service');
  });

  it('does not treat words inside a quoted title as repo mentions', () => {
    const b = pack.items.find((i) => /CLI/.test(i.title))!;
    const r = check({ text: `I shipped “${b.title}”.`, evidence_ids: [b.id], claims: [] });
    expect(r.report.removed).toEqual([]);
  });

  it('cuts a person who is not in the cited evidence', () => {
    const r = check({
      text: 'I mentored @ghost-user every week.',
      evidence_ids: ['f-top-person'],
      claims: [{ type: 'person', value: 'ghost-user' }],
    });
    expect(r.report.removed[0]?.reasons.join()).toMatch('@ghost-user');
  });

  it('accepts the person a fact is about', () => {
    const p = fact('f-top-person');
    const r = check({
      text: `I reviewed most for @${p.people![0]}: ${p.value} pull requests.`,
      evidence_ids: ['f-top-person'],
      claims: [
        { type: 'person', value: p.people![0]! },
        { type: 'count', value: p.value },
      ],
    });
    expect(r.report.removed).toEqual([]);
  });

  it('cuts a month that nothing cited happened in', () => {
    const b = pack.items.find((i) => i.date.startsWith('2026-02'))!;
    const r = check({
      text: `In October I shipped “${b.title}”.`,
      evidence_ids: [b.id],
      claims: [{ type: 'date', value: '2026-10' }],
    });
    expect(r.report.removed[0]?.reasons.join()).toMatch('October');
  });

  it('cuts a wrong exact date', () => {
    const b = item('b');
    const r = check({
      text: `I shipped “${b.title}”.`,
      evidence_ids: [b.id],
      claims: [{ type: 'date', value: '2026-01-01' }],
    });
    expect(r.report.removed[0]?.reasons.join()).toMatch('2026-01-01');
  });

  it('cuts evidence that belongs to another user', () => {
    const b = item('b');
    const r = check(
      { text: `I shipped “${b.title}”.`, evidence_ids: [b.id], claims: [] },
      { ownsEvent: () => false },
    );
    expect(r.report.removed[0]?.reasons.join()).toMatch('isn’t yours');
  });

  it('rejects a non-numeric count claim', () => {
    const r = check({
      text: 'I reviewed many pull requests.',
      evidence_ids: ['f-reviews'],
      claims: [{ type: 'count', value: 'many' }],
    });
    expect(r.report.removed[0]?.reasons.join()).toMatch('not a number');
  });

  it('reports what it checked', () => {
    const r = verifyDraft(plainDraft(pack), pack);
    expect(r.report.checkedSentences).toBeGreaterThan(8);
    expect(r.report.keptSentences).toBe(r.report.checkedSentences);
    expect(failureRate(r.report)).toBe(0);
  });

  it('allows the year itself without a claim', () => {
    const v = fact('f-contributions').value;
    const r = check({
      text: `In 2026 I made ${v} contributions.`,
      evidence_ids: ['f-contributions'],
      claims: [{ type: 'count', value: v }],
    });
    expect(r.report.removed).toEqual([]);
  });

  it('rejects a different year', () => {
    const r = check({ text: 'Back in 2019 I started this.', evidence_ids: ['f-contributions'], claims: [] });
    expect(r.report.removed[0]?.reasons.join()).toMatch('2019');
  });
});
