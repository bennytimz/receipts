import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CAPS,
  DRAFT_WORST_CREDITS,
  DbMeter,
  aiCredits,
  dbCredits,
  decideDraft,
  mayClassify,
  parseCaps,
} from '../shared/caps.ts';

const fresh = { userDraftsToday: 0, userDraftsThisYear: 0, globalCreditsToday: 0, globalCreditsTotal: 0 };

describe('caps', () => {
  it('prices claude-haiku-5-5 at 18 and 90 credits per million tokens', () => {
    expect(aiCredits(1_000_000, 0)).toBeCloseTo(18);
    expect(aiCredits(0, 1_000_000)).toBeCloseTo(90);
  });
  it('allows an AI draft for a fresh user', () =>
    expect(decideDraft(DEFAULT_CAPS, fresh)).toEqual({ allowed: true, writer: 'ai' }));
  it('stops a second draft on the same day', () => {
    const d = decideDraft(DEFAULT_CAPS, { ...fresh, userDraftsToday: 1, userDraftsThisYear: 1 });
    expect(d).toMatchObject({ allowed: false, reason: 'user_daily' });
  });
  it('stops a fourth draft in a year', () => {
    expect(decideDraft(DEFAULT_CAPS, { ...fresh, userDraftsThisYear: 3 })).toMatchObject({
      allowed: false,
      reason: 'user_yearly',
    });
  });
  it('falls back to the plain writer when the global day is spent', () => {
    const d = decideDraft(DEFAULT_CAPS, { ...fresh, globalCreditsToday: DEFAULT_CAPS.globalDailyCredits });
    expect(d).toMatchObject({ allowed: true, writer: 'plain', reason: 'global_daily' });
  });
  it('falls back when the total budget would be exceeded', () => {
    const d = decideDraft(DEFAULT_CAPS, {
      ...fresh,
      globalCreditsTotal: DEFAULT_CAPS.globalTotalCredits - DRAFT_WORST_CREDITS / 2,
    });
    expect(d).toMatchObject({ writer: 'plain', reason: 'global_total' });
  });
  it('honours the kill switch', () => {
    expect(decideDraft(parseCaps({ AI_ENABLED: 'false' }), fresh)).toMatchObject({
      writer: 'plain',
      reason: 'disabled',
    });
  });
  it('reads caps from the environment with safe defaults', () => {
    expect(parseCaps({ CAP_AI_CREDITS_TOTAL: '1.5', CAP_USER_DRAFTS_PER_DAY: 'oops' })).toMatchObject({
      globalTotalCredits: 1.5,
      userDraftsPerDay: 1,
    });
  });
  it('allows classification only well inside the budget', () => {
    expect(mayClassify(DEFAULT_CAPS, { globalCreditsToday: 0, globalCreditsTotal: 0 })).toBe(true);
    expect(
      mayClassify(DEFAULT_CAPS, {
        globalCreditsToday: 0,
        globalCreditsTotal: DEFAULT_CAPS.globalTotalCredits,
      }),
    ).toBe(false);
  });
});

describe('database meter', () => {
  it('bills a lone query as a wake plus the idle tail', () => {
    const m = new DbMeter(5 * 60_000);
    m.record(0, 1_000);
    expect(m.minutes).toBeCloseTo(1_000 / 60_000 + 5);
    expect(m.wakes).toBe(1);
  });
  it('merges queries while the database is awake', () => {
    const m = new DbMeter(5 * 60_000);
    m.record(0, 0);
    m.record(60_000, 60_000);
    expect(m.minutes).toBeCloseTo(6);
    expect(m.wakes).toBe(1);
  });
  it('counts a new wake after the database sleeps', () => {
    const m = new DbMeter(5 * 60_000);
    m.record(0, 0);
    m.record(10 * 60_000, 10 * 60_000);
    expect(m.minutes).toBeCloseTo(10);
    expect(m.wakes).toBe(2);
  });
  it('converts minutes to credits at 10 per hour', () => expect(dbCredits(30)).toBeCloseTo(5));
  it('hands out unflushed minutes once', () => {
    const m = new DbMeter(60_000);
    m.record(0, 0);
    expect(m.takeUnflushedMinutes()).toBeCloseTo(1);
    expect(m.takeUnflushedMinutes()).toBe(0);
  });
});
