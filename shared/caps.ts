// Spending guards. Numbers come from COSTS.md; every limit is pure logic so
// it can be tested without a database, a clock or a model.

export const PRICING = {
  model: 'claude-haiku-5-5',
  /** USD per 1M tokens, from Netlify's AI Gateway pricing table. */
  inputPerM: 0.1,
  outputPerM: 0.5,
  creditsPerUsd: 180,
  /** Netlify Database: credits per compute-unit hour, at the minimum of 1 unit. */
  dbCreditsPerHour: 10,
  /** The database sleeps after this much idle time, and bills for it. */
  dbIdleMinutes: 5,
} as const;

export function aiCredits(inputTokens: number, outputTokens: number): number {
  const usd = (inputTokens * PRICING.inputPerM + outputTokens * PRICING.outputPerM) / 1_000_000;
  return usd * PRICING.creditsPerUsd;
}

/** Worst case for one draft: 8k tokens in, 2.5k out, and one retry. */
export const DRAFT_WORST_CREDITS = 2 * aiCredits(8_000, 2_500);
/** Worst case for one classification batch: 3k in, 1k out. */
export const CLASSIFY_WORST_CREDITS = aiCredits(3_000, 1_000);

export interface CapConfig {
  aiEnabled: boolean;
  userDraftsPerDay: number;
  userDraftsPerYear: number;
  /** Estimated AI credits allowed per UTC day, for everyone together. */
  globalDailyCredits: number;
  /** Estimated AI credits allowed in total until the budget resets. */
  globalTotalCredits: number;
}

export const DEFAULT_CAPS: CapConfig = {
  aiEnabled: true,
  userDraftsPerDay: 1,
  userDraftsPerYear: 3,
  globalDailyCredits: 1.2,
  globalTotalCredits: 2,
};

export interface AiUsage {
  userDraftsToday: number;
  userDraftsThisYear: number;
  globalCreditsToday: number;
  globalCreditsTotal: number;
}

export type CapReason = 'disabled' | 'user_daily' | 'user_yearly' | 'global_daily' | 'global_total';

export type CapDecision =
  | { allowed: true; writer: 'ai' }
  | { allowed: true; writer: 'plain'; reason: CapReason; message: string }
  | { allowed: false; reason: CapReason; message: string };

export const CAP_MESSAGES: Record<CapReason, string> = {
  disabled: 'Our writing elf is resting — here’s your receipt in plain form.',
  global_daily: 'Our writing elf is resting — here’s your receipt in plain form.',
  global_total: 'Our writing elf is resting — here’s your receipt in plain form.',
  user_daily: 'You’ve had today’s fresh draft. Edit this one, or come back tomorrow for another.',
  user_yearly: 'You’ve used this year’s three drafts. Your receipt is yours to edit from here.',
};

/**
 * May this user get a new draft, and from which writer?
 * Per-user limits stop generation outright; global limits fall back to the
 * plain writer, which is free.
 */
export function decideDraft(cfg: CapConfig, usage: AiUsage): CapDecision {
  if (usage.userDraftsThisYear >= cfg.userDraftsPerYear)
    return { allowed: false, reason: 'user_yearly', message: CAP_MESSAGES.user_yearly };
  if (usage.userDraftsToday >= cfg.userDraftsPerDay)
    return { allowed: false, reason: 'user_daily', message: CAP_MESSAGES.user_daily };
  const plain = (reason: CapReason): CapDecision => ({
    allowed: true,
    writer: 'plain',
    reason,
    message: CAP_MESSAGES[reason],
  });
  if (!cfg.aiEnabled) return plain('disabled');
  if (usage.globalCreditsTotal + DRAFT_WORST_CREDITS > cfg.globalTotalCredits) return plain('global_total');
  if (usage.globalCreditsToday + DRAFT_WORST_CREDITS > cfg.globalDailyCredits) return plain('global_daily');
  return { allowed: true, writer: 'ai' };
}

/** AI classification is a nicety: allowed only while well inside the budget. */
export function mayClassify(
  cfg: CapConfig,
  usage: Pick<AiUsage, 'globalCreditsToday' | 'globalCreditsTotal'>,
): boolean {
  return (
    cfg.aiEnabled &&
    usage.globalCreditsTotal + CLASSIFY_WORST_CREDITS + DRAFT_WORST_CREDITS <= cfg.globalTotalCredits &&
    usage.globalCreditsToday + CLASSIFY_WORST_CREDITS <= cfg.globalDailyCredits
  );
}

export function parseCaps(env: Record<string, string | undefined>): CapConfig {
  const num = (k: string, d: number) => {
    const v = Number(env[k]);
    return Number.isFinite(v) && env[k] !== undefined && env[k] !== '' ? v : d;
  };
  return {
    aiEnabled: (env.AI_ENABLED ?? 'true').toLowerCase() !== 'false',
    userDraftsPerDay: num('CAP_USER_DRAFTS_PER_DAY', DEFAULT_CAPS.userDraftsPerDay),
    userDraftsPerYear: num('CAP_USER_DRAFTS_PER_YEAR', DEFAULT_CAPS.userDraftsPerYear),
    globalDailyCredits: num('CAP_AI_CREDITS_PER_DAY', DEFAULT_CAPS.globalDailyCredits),
    globalTotalCredits: num('CAP_AI_CREDITS_TOTAL', DEFAULT_CAPS.globalTotalCredits),
  };
}

// ---------------------------------------------------------------- database meter

/**
 * Estimates Netlify Database compute from the outside. The database bills
 * while awake, and stays awake for `idleMinutes` after the last query, so
 * the meter tracks the union of [query start, query end + idle].
 */
export class DbMeter {
  private awakeUntil = Number.NEGATIVE_INFINITY;
  private totalMs = 0;
  private unflushedMs = 0;
  wakes = 0;

  private readonly idleMs: number;
  constructor(idleMs = PRICING.dbIdleMinutes * 60_000) {
    this.idleMs = idleMs;
  }

  record(start: number, end: number): void {
    const until = end + this.idleMs;
    let added: number;
    if (start > this.awakeUntil) {
      added = until - start;
      this.wakes++;
    } else added = Math.max(0, until - this.awakeUntil);
    this.awakeUntil = Math.max(this.awakeUntil, until);
    this.totalMs += added;
    this.unflushedMs += added;
  }

  isAwake(now: number): boolean {
    return now < this.awakeUntil;
  }

  get minutes(): number {
    return this.totalMs / 60_000;
  }

  /** Minutes not yet written to the usage ledger; resets the counter. */
  takeUnflushedMinutes(): number {
    const m = this.unflushedMs / 60_000;
    this.unflushedMs = 0;
    return m;
  }
}

export function dbCredits(minutes: number): number {
  return (minutes / 60) * PRICING.dbCreditsPerHour;
}
