// Zod schemas for the AI boundary. Kept apart from domain.ts so the browser
// bundle never pulls in Zod.
import { z } from 'zod';
import type { Draft } from './domain.ts';

export const ClaimSchema = z.object({
  type: z.enum(['count', 'repo', 'date', 'person']),
  value: z.union([z.string().min(1).max(120), z.number()]),
});

export const SentenceSchema = z.object({
  text: z.string().min(1).max(400),
  evidence_ids: z.array(z.string().max(40)).max(8),
  claims: z.array(ClaimSchema).max(8).default([]),
});

export const DraftSchema: z.ZodType<Draft, unknown> = z.object({
  opening: z.array(SentenceSchema).max(3),
  built: z.array(SentenceSchema).max(6),
  fixed: z.array(SentenceSchema).max(6),
  helped: z.array(SentenceSchema).max(6),
  learned: z.array(SentenceSchema).max(6),
  closing: z.array(SentenceSchema).max(2),
});
