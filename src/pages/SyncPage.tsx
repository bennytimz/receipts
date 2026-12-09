import { Link, useNavigate } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorState } from '../components/States.tsx';
import { useMe } from '../data/hooks.ts';
import { api, ApiError } from '../lib/api.ts';
import { nf } from '../lib/format.ts';
import { useCountUp } from '../lib/useCountUp.ts';
import s from './Pages.module.css';

interface Progress {
  phase: 'prs' | 'reviews' | 'issues' | 'commits' | 'sorting' | 'done';
  counts: { prs: number; reviews: number; issues: number; commits: number; repos: number; skipped?: number };
  restricted?: number;
  message: string;
}

const STEPS: { key: Progress['phase']; label: string; count?: keyof Progress['counts'] }[] = [
  { key: 'prs', label: 'Pull requests', count: 'prs' },
  { key: 'reviews', label: 'Reviews you gave', count: 'reviews' },
  { key: 'issues', label: 'Issues', count: 'issues' },
  { key: 'commits', label: 'Commits', count: 'commits' },
  { key: 'sorting', label: 'Sorting into four piles' },
];
const ORDER = STEPS.map((x) => x.key);

function Num({ n }: { n: number }) {
  return <>{nf.format(useCountUp(n, true, 500))}</>;
}

export function SyncPage() {
  const me = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [done, setDone] = useState(false);
  const started = useRef(false);
  const restart = useRef<() => Promise<void>>(async () => undefined);
  const installs = useQuery({
    queryKey: ['installations'],
    queryFn: () =>
      api<{ installations: { login: string; type: string }[]; installUrl: string }>('/api/installations'),
    enabled: me.isSuccess,
    staleTime: 60_000,
  });

  const start = useCallback(
    async (force = false) => {
      setError(null);
      setDone(false);
      try {
        const res = await api<{
          progress: Progress;
          finished: boolean;
          error: { error: string; message: string } | null;
        }>('/api/sync', {
          method: 'POST',
          body: JSON.stringify({ force }),
        });
        setProgress(res.progress);
        if (res.error) return setError({ code: res.error.error, message: res.error.message });
        if (res.finished) return setDone(true);
        const es = new EventSource('/api/sync/stream');
        es.addEventListener('progress', (e) => setProgress(JSON.parse((e as MessageEvent).data) as Progress));
        es.addEventListener('done', (e) => {
          setProgress(JSON.parse((e as MessageEvent).data) as Progress);
          setDone(true);
          es.close();
          void qc.invalidateQueries({ queryKey: ['year', 'live'] });
          void qc.invalidateQueries({ queryKey: ['me'] });
        });
        let over = false;
        es.addEventListener('done', () => (over = true));
        es.addEventListener('error', (e) => {
          const data = (e as MessageEvent).data as string | undefined;
          es.close();
          if (data) {
            over = true;
            const x = JSON.parse(data) as { error: string; message: string };
            setError({ code: x.error, message: x.message });
          } else if (!over) {
            // The connection dropped mid-sync: re-attach to the same job.
            setTimeout(() => void restart.current(), 1500);
          }
        });
      } catch (err) {
        const x = err instanceof ApiError ? err : null;
        if (x?.code === 'signed_out')
          void navigate({ to: '/connect', search: { reason: 'signed_out' } as never });
        else setError({ code: x?.code ?? 'error', message: x?.message ?? 'Something went wrong.' });
      }
    },
    [navigate, qc],
  );

  useEffect(() => {
    restart.current = () => start();
  }, [start]);

  useEffect(() => {
    if (started.current || !me.isSuccess) return;
    started.current = true;
    void start(me.data.sync?.status === 'done');
  }, [me.isSuccess, me.data, start]);

  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => void navigate({ to: '/app' }), 2200);
    return () => clearTimeout(t);
  }, [done, navigate]);

  if (me.isError) return <ErrorState error={me.error} />;
  const phase = done ? 'done' : (progress?.phase ?? 'prs');
  const idx = phase === 'done' ? ORDER.length : ORDER.indexOf(phase);
  const c = progress?.counts ?? { prs: 0, reviews: 0, issues: 0, commits: 0, repos: 0 };
  const name = me.data?.person.name?.split(' ')[0] ?? me.data?.person.login;

  return (
    <div className={`wrap ${s.narrow}`}>
      <p className="eyebrow">Gathering your year</p>
      <h1 className={s.title}>
        {done
          ? `All gathered${name ? `, ${name}` : ''}.`
          : `Reading the last twelve months${name ? `, ${name}` : ''}…`}
      </h1>
      <p className={s.counter} aria-live="polite" aria-atomic="true">
        {phase === 'prs' && !c.prs ? (
          'Opening your year…'
        ) : (
          <>
            Found <Num n={c.prs} /> pull requests · <Num n={c.reviews} /> reviews
            {idx >= 2 && (
              <>
                {' '}
                · <Num n={c.issues} /> issues
              </>
            )}
            {idx >= 3 && (
              <>
                {' '}
                · <Num n={c.commits} /> commits
              </>
            )}
            {done ? '.' : '…'}
          </>
        )}
      </p>
      <ol className={s.steps}>
        {STEPS.map((step, k) => (
          <li key={step.key} data-state={k < idx ? 'done' : k === idx ? 'active' : 'todo'}>
            <span className={s.dot} aria-hidden />
            <span>{step.label}</span>
            <span className={s.num}>{step.count ? nf.format(c[step.count] ?? 0) : k < idx ? '✓' : ''}</span>
          </li>
        ))}
      </ol>

      {error && (
        <div
          className="notice"
          data-tone={error.code === 'rate_limited' ? 'warn' : 'error'}
          role="alert"
          style={{ marginTop: '1.4rem', display: 'block' }}
        >
          <p>{error.message}</p>
          <p style={{ marginTop: '0.8rem', display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            {error.code === 'auth' ? (
              <a className="btn small" href="/auth/login">
                Connect GitHub again
              </a>
            ) : (
              <button className="btn small" onClick={() => void start()}>
                Pick up where we left off
              </button>
            )}
            <Link to="/app" className="btn small ghost">
              See what we have so far
            </Link>
          </p>
        </div>
      )}

      {done && (!!c.skipped || !!progress?.restricted) && (
        <p className={s.hint} style={{ marginTop: '1rem' }}>
          {c.skipped
            ? `${nf.format(c.skipped)} record${c.skipped === 1 ? '' : 's'} couldn’t be read (a deleted repository, or one Receipts can’t see), so ${c.skipped === 1 ? 'it was' : 'they were'} left out. `
            : ''}
          {progress?.restricted
            ? `GitHub also counted ${nf.format(progress.restricted)} private contribution${progress.restricted === 1 ? '' : 's'} without details: install Receipts on that organization to include them.`
            : ''}
        </p>
      )}

      {done && (
        <p className={s.actions}>
          <Link to="/app" className="btn">
            See your year <span aria-hidden>→</span>
          </Link>
        </p>
      )}

      <section className={s.org} aria-labelledby="org-title">
        <h2 id="org-title">Work in an organization’s private repos?</h2>
        <p style={{ color: 'var(--ink-2)' }}>
          GitHub only shows us an organization’s private work if Receipts is installed there. Add your
          organization and sync again.
        </p>
        {installs.data && installs.data.installations.length > 0 && (
          <p style={{ marginTop: '0.6rem', fontSize: '0.92rem' }}>
            Installed on:{' '}
            <span className="mono">{installs.data.installations.map((i) => i.login).join(', ')}</span>
          </p>
        )}
        <p className={s.actions} style={{ marginTop: '1rem' }}>
          <a className="btn ghost small" href={me.data?.installUrl ?? '#'}>
            Add an organization
          </a>
          {done && (
            <button className="btn ghost small" onClick={() => void start(true)}>
              Sync again
            </button>
          )}
        </p>
        <p className={s.hint}>
          Some organizations need an admin to approve new apps. If yours does, GitHub will ask them, and your
          work appears once they say yes.
        </p>
      </section>
    </div>
  );
}
