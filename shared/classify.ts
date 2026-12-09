// Rule-based sorting of events into the four buckets. Cheap, explainable and
// right most of the time; only low-confidence events are offered to the AI.
import type { Classification, ClassifiedEvent, YearEvent } from './domain.ts';

const FIX =
  /\b(fix(e[sd])?|bug|hotfix|flak(y|e)|incident|revert|crash|regression|patch|leak|timeout|outage|broken|error|retry|race|deadlock|oom|rollback|sev\d?|postmortem|stabili[sz]e|harden)\b/i;
const HELP =
  /\b(docs?|documentation|readme|guide|onboarding|mentor(ing)?|runbook|faq|typo|tutorial|walkthrough|playbook|template|example|contributing|handbook|pairing)\b/i;
const LEARN =
  /\b(spike|prototype|explore|exploration|poc|proof of concept|experiment|learn(ing)?|try(ing)? out|first .* in|hello world|rfc)\b/i;
const BUILD =
  /\b(feat(ure)?|add(s|ed)?|launch(es|ed)?|implement(s|ed)?|introduce[sd]?|support|new|build|ship(s|ped)?|create[sd]?|enable[sd]?|release|v\d|api|endpoint|dashboard|page|flow)\b/i;
const MAINTAIN =
  /\b(refactor|cleanup|clean up|perf(ormance)?|speed up|faster|optimi[sz]e|upgrade|bump|migrate|deprecate|remove|lint|ci)\b/i;
/** Conventional-commit prefix ("feat(api)!: …"): the author's own label, so it wins. */
const CONVENTIONAL = /^\s*([a-z]+)(\([^)]*\))?!?:/i;
const MAINTENANCE_TYPES = new Set([
  'chore',
  'refactor',
  'perf',
  'ci',
  'build',
  'style',
  'test',
  'tests',
  'revert',
]);
const BUG_LABEL = /bug|incident|regression|defect|sev/i;
const DOC_LABEL = /doc|good first issue|help wanted|question/i;

/** Languages first used by the user this year, keyed to the date first seen. */
export type LanguageFirstSeen = Map<string, string>;

export interface ClassifyContext {
  /** Languages the user had already used before this year started. */
  knownLanguages: Set<string>;
  /** First date (ISO) each language appears in this year's events. */
  firstSeen: LanguageFirstSeen;
}

/** Event kinds where the user actually wrote code in the repo's language. */
export const WRITES_CODE = new Set<YearEvent['kind']>(['pr_authored', 'pr_merged', 'commit_batch']);

export function buildContext(events: YearEvent[], knownLanguages: Iterable<string> = []): ClassifyContext {
  const firstSeen: LanguageFirstSeen = new Map();
  const sorted = [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
  for (const e of sorted) {
    if (e.language && WRITES_CODE.has(e.kind) && !firstSeen.has(e.language))
      firstSeen.set(e.language, e.occurredAt);
  }
  return { knownLanguages: new Set(knownLanguages), firstSeen };
}

function rule(bucket: Classification['bucket'], confidence: number, reason: string): Classification {
  return { bucket, confidence, method: 'rule', reason };
}

/** True when this event is the first time the user worked in its language this year. */
function isFirstInNewLanguage(e: YearEvent, ctx: ClassifyContext): boolean {
  if (!e.language || ctx.knownLanguages.has(e.language)) return false;
  return ctx.firstSeen.get(e.language) === e.occurredAt;
}

const NINETY_DAYS = 90 * 86_400_000;

/** Work in a language the user started this year, within its first ninety days. */
function isEarlyInNewLanguage(e: YearEvent, ctx: ClassifyContext): boolean {
  if (!e.language || ctx.knownLanguages.has(e.language)) return false;
  const first = ctx.firstSeen.get(e.language);
  return !!first && Date.parse(e.occurredAt) - Date.parse(first) < NINETY_DAYS;
}

export function classify(e: YearEvent, ctx: ClassifyContext): Classification {
  const text = `${e.title} ${(e.meta.labels ?? []).join(' ')}`;
  const labels = (e.meta.labels ?? []).join(' ');

  switch (e.kind) {
    case 'review_given':
      return rule('helped', 0.95, 'You reviewed a teammate’s pull request');
    case 'note':
      if (/unblock|help|pair|mentor|review|onboard|answer|support|explain/i.test(text))
        return rule('helped', 0.8, 'Your note is about helping someone');
      if (FIX.test(text)) return rule('fixed', 0.7, 'Your note mentions a fix');
      if (LEARN.test(text)) return rule('learned', 0.7, 'Your note mentions learning');
      return rule('built', 0.5, 'A note in your own words');
    case 'commit_batch':
      if (isFirstInNewLanguage(e, ctx))
        return rule('learned', 0.75, `Your first ${e.language} work this year`);
      if (isEarlyInNewLanguage(e, ctx))
        return rule('learned', 0.65, `Your early months writing ${e.language}`);
      return rule('built', 0.55, 'Commits pushed to a repository');
    case 'issue_opened':
    case 'issue_closed':
      if (BUG_LABEL.test(labels) || FIX.test(e.title))
        return rule(
          'fixed',
          0.85,
          e.kind === 'issue_closed' ? 'A bug report you closed' : 'A bug you reported',
        );
      if (DOC_LABEL.test(labels) || HELP.test(e.title))
        return rule('helped', 0.7, 'An issue about docs or helping others');
      if (LEARN.test(e.title)) return rule('learned', 0.6, 'An issue about exploring something new');
      return rule('built', 0.45, 'An issue proposing work');
    case 'pr_authored':
    case 'pr_merged': {
      const type = CONVENTIONAL.exec(e.title)?.[1]?.toLowerCase();
      if (type === 'fix' || type === 'hotfix') return rule('fixed', 0.9, 'Marked as a fix (fix:)');
      if (type === 'docs' || type === 'doc') return rule('helped', 0.85, 'Docs that help others (docs:)');
      if (type === 'feat' || type === 'feature') {
        if (isFirstInNewLanguage(e, ctx))
          return rule('learned', 0.75, `Your first ${e.language} work this year`);
        return rule('built', 0.9, 'Marked as a feature (feat:)');
      }
      if (type && MAINTENANCE_TYPES.has(type))
        return rule('fixed', 0.65, `Maintenance that keeps things running (${type}:)`);
      if (BUG_LABEL.test(labels)) return rule('fixed', 0.9, 'Labelled as a bug fix');
      if (/doc/i.test(labels)) return rule('helped', 0.85, 'Docs that help others');
      if (FIX.test(text)) return rule('fixed', 0.85, 'The title describes a fix');
      if (HELP.test(text)) return rule('helped', 0.8, 'Docs or guidance that help others');
      if (LEARN.test(text)) return rule('learned', 0.75, 'An exploration or prototype');
      if (isFirstInNewLanguage(e, ctx))
        return rule('learned', 0.7, `Your first ${e.language} work this year`);
      if (BUILD.test(text)) return rule('built', 0.8, 'The title describes something new');
      if (MAINTAIN.test(text)) return rule('fixed', 0.6, 'Maintenance that keeps things running');
      return rule('built', 0.4, 'A pull request you wrote');
    }
  }
}

export function classifyAll(events: YearEvent[], knownLanguages: Iterable<string> = []): ClassifiedEvent[] {
  const ctx = buildContext(events, knownLanguages);
  return events.map((e) => ({ ...e, ...classify(e, ctx) }));
}

/** Events the rules are unsure about: the only ones worth an AI opinion. */
export function unclear(events: ClassifiedEvent[], threshold = 0.5): ClassifiedEvent[] {
  return events.filter((e) => e.method === 'rule' && e.confidence < threshold && e.kind !== 'note');
}
