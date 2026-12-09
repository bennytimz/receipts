// Grounded drafting. The model sees only the evidence pack, writes strict
// JSON in which every sentence cites evidence ids and declares its claims,
// and the server verifies every sentence. Invalid JSON, or more than 30% of
// sentences cut, earns one corrective retry; after that the plain writer
// takes over.
import { aiCredits } from '../../shared/caps.ts';
import { DraftSchema } from '../../shared/schema.ts';
import {
  type Draft,
  type EvidencePack,
  type VerificationReport,
  type VerifiedDraft,
} from '../../shared/domain.ts';
import { failureRate, verifyDraft, type VerifyOptions } from '../../shared/verify.ts';
import { plainDraft } from '../../shared/writer.ts';
import type { AiProvider, CompletionRequest } from './provider.ts';

export const SYSTEM_PROMPT = `You write an engineer's year-end self-review, in their voice (first person), from evidence only.

Style: warm, plain English a non-engineer understands, specific, quietly confident. No hype, no exclamation marks, no emoji, no jargon without a short explanation. Short sentences. Name real titles and repos from the evidence. Vary sentence openings.

Rules you must follow:
1. Use ONLY the evidence given. Never invent projects, impact, percentages, durations, people or numbers.
2. Every sentence cites 1-4 evidence ids (facts "f-..." or items like "b1", "h3") in "evidence_ids".
3. Any number you write must be the exact value of a cited fact, or the count of a cited item. Declare it in "claims" as {"type":"count","value":N}.
4. Declare every repo ({"type":"repo"}), month or date ({"type":"date","value":"YYYY-MM"}) and person ({"type":"person","value":"login"}) you mention; each must appear in what that sentence cites.
5. Sections: opening (1-2 sentences), built, fixed, helped, learned (2-4 sentences each, fewer if evidence is thin; [] if none), closing (1 sentence).
6. "helped" matters most: reviews, docs, mentoring and unblocking people are real work. Give it care.

Reply with JSON only, no prose and no code fences:
{"opening":[S],"built":[S],"fixed":[S],"helped":[S],"learned":[S],"closing":[S]}
where S = {"text": string, "evidence_ids": string[], "claims": [{"type": "count"|"repo"|"date"|"person", "value": string|number}]}`;

/** The evidence pack in a compact, token-cheap form. */
export function packForPrompt(pack: EvidencePack): string {
  const facts = pack.facts
    .filter((f) => f.value > 0)
    .map((f) => {
      const about = [...(f.people ?? []).slice(0, 12).map((p) => `@${p}`), ...(f.repos ?? []), f.date ?? '']
        .filter(Boolean)
        .join(' ');
      return `${f.id} = ${f.value} (${f.label}${about ? `; ${about}` : ''})`;
    });
  const items = pack.items.map((i) =>
    [
      i.id,
      i.bucket,
      i.date,
      i.repo ?? '-',
      i.title,
      i.people.length ? i.people.map((p) => `@${p}`).join(' ') : '-',
      i.count ?? '-',
    ].join(' | '),
  );
  const langs = pack.highlights.newLanguages.map(
    (l) => `${l.language} (first used ${l.firstDate}${l.repo ? ` in ${l.repo}` : ''})`,
  );
  return [
    `Year: ${pack.year}. Engineer: @${pack.login}.`,
    'FACTS (id = value):',
    ...facts,
    'ITEMS (id | bucket | date | repo | title | people | count):',
    ...items,
    langs.length ? `New languages this year: ${langs.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function extractJson(text: string): unknown {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('no JSON object');
  return JSON.parse(text.slice(start, end + 1));
}

export interface DraftResult {
  draft: VerifiedDraft;
  report: VerificationReport;
  writer: 'ai' | 'plain';
  model: string | null;
  inputTokens: number;
  outputTokens: number;
  credits: number;
  attempts: number;
  /** Why the plain writer was used, when it was. */
  fallback?: string;
}

export function plainResult(pack: EvidencePack, opts: VerifyOptions = {}, fallback?: string): DraftResult {
  const { draft, report } = verifyDraft(plainDraft(pack), pack, opts);
  return {
    draft,
    report,
    writer: 'plain',
    model: null,
    inputTokens: 0,
    outputTokens: 0,
    credits: 0,
    attempts: 0,
    ...(fallback ? { fallback } : {}),
  };
}

export async function draftWithAi(
  pack: EvidencePack,
  provider: AiProvider,
  opts: VerifyOptions = {},
): Promise<DraftResult> {
  const req: CompletionRequest = {
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: 'user',
        content: `Write my ${pack.year} year-end review from this evidence.\n\n${packForPrompt(pack)}`,
      },
    ],
    maxTokens: 2_500,
    pack,
  };
  let inputTokens = 0;
  let outputTokens = 0;
  let model: string | null = null;
  let last: { draft: VerifiedDraft; report: VerificationReport } | null = null;

  for (let attempt = 1; attempt <= 2; attempt++) {
    let out;
    try {
      out = await provider.complete(req);
    } catch (err) {
      return {
        ...plainResult(pack, opts, `The AI writer was unavailable (${(err as Error).message}).`),
        inputTokens,
        outputTokens,
        credits: aiCredits(inputTokens, outputTokens),
        attempts: attempt,
      };
    }
    inputTokens += out.inputTokens;
    outputTokens += out.outputTokens;
    model = out.model;
    let parsed: Draft | null = null;
    let problem = '';
    try {
      const r = DraftSchema.safeParse(extractJson(out.text));
      if (r.success) parsed = r.data;
      else
        problem = `Your JSON did not match the schema: ${r.error.issues
          .slice(0, 3)
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ')}`;
    } catch {
      problem = 'Your reply was not valid JSON.';
    }
    if (parsed) {
      const verified = verifyDraft(parsed, pack, opts);
      last = verified;
      if (failureRate(verified.report) <= 0.3) {
        return {
          ...verified,
          writer: 'ai',
          model,
          inputTokens,
          outputTokens,
          credits: aiCredits(inputTokens, outputTokens),
          attempts: attempt,
        };
      }
      problem = `These sentences failed verification and were cut:\n${verified.report.removed
        .slice(0, 8)
        .map((r) => `- "${r.text}": ${r.reasons.join('; ')}`)
        .join('\n')}\nRewrite the whole review. Only state what the cited evidence supports.`;
    }
    req.messages = [
      ...req.messages.slice(0, 1),
      { role: 'assistant', content: out.text.slice(0, 6_000) },
      { role: 'user', content: problem },
    ];
  }
  const credits = aiCredits(inputTokens, outputTokens);
  // Two failed attempts: the plain writer is always right.
  void last;
  return {
    ...plainResult(
      pack,
      opts,
      'The AI draft did not pass verification twice, so the plain writer stepped in.',
    ),
    inputTokens,
    outputTokens,
    credits,
    model,
    attempts: 2,
  };
}
