// The plain writer: a template-and-rules writer that turns an evidence pack
// into a Year Receipt with the same citations as the AI draft. Free, always
// available, and it runs through the same verifier.
import { monthName, type Draft, type EvidenceItem, type EvidencePack, type Sentence } from './domain.ts';
import { factValue } from './evidence.ts';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const shortRepo = (r: string | null) => (r ? (r.split('/')[1] ?? r) : null);

function quote(title: string): string {
  const t = title.replace(/^(feat|fix|docs|chore|refactor|perf|test)(\([^)]*\))?:\s*/i, '').trim();
  return `“${t.charAt(0).toUpperCase()}${t.slice(1)}”`;
}

function itemSentence(i: EvidenceItem, verb: string): Sentence {
  const where = i.repo ? ` in ${shortRepo(i.repo)}` : '';
  const when = ` in ${monthName(i.date)}`;
  return {
    text: `${verb} ${quote(i.title)}${where}${when}.`,
    evidence_ids: [i.id],
    claims: [
      ...(i.repo ? [{ type: 'repo' as const, value: i.repo }] : []),
      { type: 'date', value: i.date.slice(0, 7) },
    ],
  };
}

function itemsOf(pack: EvidencePack, bucket: EvidenceItem['bucket']) {
  return pack.items.filter((i) => i.bucket === bucket);
}

function count(text: string, ids: string[], ...values: number[]): Sentence {
  return { text, evidence_ids: ids, claims: values.map((v) => ({ type: 'count' as const, value: v })) };
}

export function plainDraft(pack: EvidencePack): Draft {
  const v = (id: string) => factValue(pack, id) ?? 0;
  const draft: Draft = { opening: [], built: [], fixed: [], helped: [], learned: [], closing: [] };

  const contributions = v('f-contributions');
  const repos = v('f-repos');
  if (contributions > 0) {
    draft.opening.push(
      count(
        `In ${pack.year} I made ${plural(contributions, 'contribution')} across ${plural(repos, 'repository', 'repositories')}.`,
        ['f-contributions', 'f-repos'],
        contributions,
        repos,
      ),
    );
  }

  // Built
  const built = itemsOf(pack, 'built');
  const merged = v('f-merged');
  if (merged > 0)
    draft.built.push(
      count(
        `I opened ${plural(v('f-prs'), 'pull request')}, and ${merged} of them were merged.`,
        ['f-prs', 'f-merged'],
        v('f-prs'),
        merged,
      ),
    );
  for (const i of [...built]
    .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
    .slice(0, 3)
    .sort((a, b) => a.date.localeCompare(b.date)))
    draft.built.push(i.kind === 'commit_batch' ? commitSentence(i) : itemSentence(i, 'I shipped'));

  // Fixed
  const fixed = itemsOf(pack, 'fixed');
  if (v('f-fixed') > 0)
    draft.fixed.push(
      count(
        `I worked on ${plural(v('f-fixed'), 'fix', 'fixes')} that kept things running.`,
        ['f-fixed'],
        v('f-fixed'),
      ),
    );
  const isFix = (i: EvidenceItem) =>
    /\b(fix|hotfix|bug|incident|flaky|leak|timeout|race|crash)/i.test(i.title) ? 1 : 0;
  for (const i of [...fixed]
    .sort((a, b) => isFix(b) - isFix(a))
    .slice(0, 3)
    .sort((a, b) => a.date.localeCompare(b.date)))
    draft.fixed.push(
      itemSentence(i, isFix(i) ? (i.kind.startsWith('issue') ? 'I tracked down' : 'I landed') : 'I improved'),
    );

  // Helped
  const reviews = v('f-reviews');
  if (reviews > 0)
    draft.helped.push(
      count(
        `I reviewed ${plural(reviews, 'pull request')}. That’s ${reviews} times I made someone’s code better.`,
        ['f-reviews'],
        reviews,
      ),
    );
  const people = v('f-people');
  if (people > 1)
    draft.helped.push(
      count(`My reviews helped ${people} different people ship their work.`, ['f-people'], people),
    );
  const topPerson = pack.highlights.topPersonReviewed;
  if (topPerson && topPerson.reviews > 1)
    draft.helped.push({
      text: `I reviewed most often for @${topPerson.login}: ${plural(topPerson.reviews, 'pull request')}.`,
      evidence_ids: ['f-top-person'],
      claims: [
        { type: 'person', value: topPerson.login },
        { type: 'count', value: topPerson.reviews },
      ],
    });
  for (const i of itemsOf(pack, 'helped')
    .filter((i) => i.kind !== 'review_given')
    .slice(-2))
    draft.helped.push(i.kind === 'note' ? noteSentence(i) : itemSentence(i, 'I wrote'));

  // Learned
  for (const l of pack.highlights.newLanguages.slice(0, 3)) {
    const item = pack.items.find((i) => i.bucket === 'learned' && i.date === l.firstDate);
    if (!item) continue;
    draft.learned.push({
      text: `I picked up ${l.language} this year, starting in ${monthName(l.firstDate)}${l.repo ? ` with ${shortRepo(l.repo)}` : ''}.`,
      evidence_ids: [item.id],
      claims: [
        { type: 'date', value: l.firstDate.slice(0, 7) },
        ...(l.repo ? [{ type: 'repo' as const, value: l.repo }] : []),
      ],
    });
  }
  for (const i of itemsOf(pack, 'learned')
    .filter((i) => i.kind !== 'commit_batch')
    .slice(0, 2))
    draft.learned.push(itemSentence(i, 'I dug into'));
  if (v('f-languages') > 1)
    draft.learned.push(
      count(`All told, I worked in ${v('f-languages')} languages.`, ['f-languages'], v('f-languages')),
    );

  // Closing
  const week = pack.highlights.busiestWeek;
  if (week)
    draft.closing.push(
      count(
        `My busiest week came in ${monthName(week.start)}, with ${plural(week.count, 'contribution')} in seven days.`,
        ['f-busiest-week'],
        week.count,
      ),
    );
  return draft;
}

function commitSentence(i: EvidenceItem): Sentence {
  const n = i.count ?? 0;
  return {
    text: `I pushed ${plural(n, 'commit')} to ${shortRepo(i.repo)} in ${monthName(i.date)}.`,
    evidence_ids: [i.id],
    claims: [
      { type: 'count', value: n },
      { type: 'date', value: i.date.slice(0, 7) },
      ...(i.repo ? [{ type: 'repo' as const, value: i.repo }] : []),
    ],
  };
}

function noteSentence(i: EvidenceItem): Sentence {
  return {
    text: `In ${monthName(i.date)}, in my own words: ${quote(i.title)}.`,
    evidence_ids: [i.id],
    claims: [{ type: 'date', value: i.date }],
  };
}
