// One set of hooks for both kinds of year. "sample" reads Sam's year, built at
// build time and loaded lazily; "live" reads the signed-in user's year from the
// API (Netlify Database). Screens never know the difference.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { VerifiedDraft } from '../../shared/domain.ts';
import type { ReceiptView, TimelineEvent, YearView } from '../../shared/views.ts';
import { api } from '../lib/api.ts';

export type Mode = 'sample' | 'live';

export interface Caps {
  allowed: boolean;
  writer?: 'ai' | 'plain';
  reason?: string;
  message?: string;
  draftsLeftThisYear?: number;
}

export interface TodayData {
  date: string;
  events: TimelineEvent[];
  checkin: { kept: string[]; note: string | null } | null;
}

interface SampleBundle {
  view: YearView;
  receipt: ReceiptView;
  today: TodayData;
}

const loadSample = () => import('../sample/sample.json').then((m) => m.default as unknown as SampleBundle);

const SAMPLE_EDITS = 'rcpt-sample-edits';
const SAMPLE_TODAY = 'rcpt-sample-today';

function readLocal<T>(key: string): T | null {
  try {
    const v = localStorage.getItem(key);
    return v ? (JSON.parse(v) as T) : null;
  } catch {
    return null;
  }
}

export function useYear(mode: Mode) {
  return useQuery({
    queryKey: ['year', mode],
    queryFn: async () => (mode === 'sample' ? (await loadSample()).view : api<YearView>('/api/year')),
    staleTime: mode === 'sample' ? Infinity : 60_000,
  });
}

export function useReceipt(mode: Mode) {
  return useQuery({
    queryKey: ['receipt', mode],
    queryFn: async (): Promise<{ receipt: ReceiptView | null; caps: Caps }> => {
      if (mode === 'live') return api('/api/receipt');
      const bundle = await loadSample();
      let receipt = bundle.receipt;
      // The sample's AI draft, published after deploy, replaces the plain one when present.
      try {
        const res = await fetch('/api/sample/draft');
        if (res.status === 200) receipt = (await res.json()) as ReceiptView;
      } catch {
        /* the built-in draft stands */
      }
      const edits = readLocal<VerifiedDraft>(SAMPLE_EDITS);
      return {
        receipt: edits ? { ...receipt, draft: edits } : receipt,
        caps: {
          allowed: false,
          reason: 'sample',
          message: 'This is Sam’s sample year. Connect GitHub to write your own.',
        },
      };
    },
    staleTime: mode === 'sample' ? Infinity : 30_000,
  });
}

export function useGenerate(mode: Mode) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ receipt: ReceiptView; caps: Caps }>('/api/receipt/generate', { method: 'POST' }),
    onSuccess: (data) => qc.setQueryData(['receipt', mode], data),
  });
}

export function useSaveDraft(mode: Mode) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ year, draft }: { year: number; draft: VerifiedDraft }) => {
      if (mode === 'sample') {
        localStorage.setItem(SAMPLE_EDITS, JSON.stringify(draft));
        return null;
      }
      return api<{ receipt: ReceiptView }>('/api/receipt', {
        method: 'PUT',
        body: JSON.stringify({ year, draft }),
      });
    },
    // Optimistic: the edit shows immediately; the server's copy follows.
    onMutate: ({ draft }) => {
      const prev = qc.getQueryData<{ receipt: ReceiptView | null; caps: Caps }>(['receipt', mode]);
      if (prev?.receipt) qc.setQueryData(['receipt', mode], { ...prev, receipt: { ...prev.receipt, draft } });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['receipt', mode], ctx.prev),
  });
}

export function useToday(mode: Mode) {
  return useQuery({
    queryKey: ['today', mode],
    queryFn: async (): Promise<TodayData> => {
      if (mode === 'live') return api('/api/today');
      const t = (await loadSample()).today;
      return { ...t, checkin: readLocal<TodayData['checkin']>(SAMPLE_TODAY) };
    },
    staleTime: 30_000,
  });
}

export function useSaveToday(mode: Mode) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { date: string; kept: string[]; note: string | null }) => {
      if (mode === 'sample') {
        localStorage.setItem(SAMPLE_TODAY, JSON.stringify({ kept: v.kept, note: v.note }));
        return { ok: true };
      }
      return api<{ ok: boolean }>('/api/today', { method: 'PUT', body: JSON.stringify(v) });
    },
    onMutate: (v) => {
      const prev = qc.getQueryData<TodayData>(['today', mode]);
      if (prev) qc.setQueryData(['today', mode], { ...prev, checkin: { kept: v.kept, note: v.note } });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['today', mode], ctx.prev),
    onSettled: () => {
      if (mode === 'live') void qc.invalidateQueries({ queryKey: ['year', 'live'] });
    },
  });
}

export interface Me {
  person: { login: string; name: string | null; avatarUrl: string | null };
  sync: {
    status: string;
    finishedAt: string | null;
    counts: Record<string, number>;
    error: string | null;
  } | null;
  installUrl: string;
}

export function useMe(enabled = true) {
  return useQuery({
    queryKey: ['me'],
    queryFn: () =>
      api<Me>(`/api/me?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`),
    enabled,
    retry: false,
    staleTime: 60_000,
  });
}
