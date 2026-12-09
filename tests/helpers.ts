import { classifyAll } from '../shared/classify.ts';
import type { EvidencePack, YearEvent } from '../shared/domain.ts';
import { buildPack } from '../shared/evidence.ts';
import { SAMPLE_USER, sampleEvents } from '../shared/sample-year.ts';

export function samPack(perBucket = 8): EvidencePack {
  const events = classifyAll(sampleEvents(), SAMPLE_USER.knownLanguages);
  return buildPack(events, { year: 2026, login: 'samokafor', timeZone: SAMPLE_USER.timeZone, perBucket });
}

export function ev(partial: Partial<YearEvent> & { id: string }): YearEvent {
  return {
    kind: 'pr_merged',
    repo: 'acme/app',
    repoPrivate: false,
    language: 'TypeScript',
    title: 'Add a thing',
    url: null,
    occurredAt: '2026-03-10T10:00:00Z',
    meta: {},
    ...partial,
  };
}
