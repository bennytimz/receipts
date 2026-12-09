import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { ErrorState } from '../components/States.tsx';
import { api } from '../lib/api.ts';
import { nf } from '../lib/format.ts';
import s from './Pages.module.css';

interface PrivacyData {
  counts: { events: number; repos: number; receipts: number; checkins: number; syncRuns: number };
  token: { encrypted: boolean; expiresAt: string | null; refreshable: boolean } | null;
}

export function Privacy() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: ['privacy'],
    queryFn: () => api<PrivacyData>('/api/privacy'),
    retry: false,
  });
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(t);
  }, [armed]);

  const del = useMutation({
    mutationFn: () => api('/api/me', { method: 'DELETE' }),
    onSuccess: () => {
      qc.clear();
      void navigate({ to: '/', search: { deleted: 1 } as never });
    },
  });
  const disconnect = useMutation({
    mutationFn: () => api('/api/disconnect', { method: 'POST' }),
    onSuccess: () => void q.refetch(),
  });
  const signOut = useMutation({
    mutationFn: () => api('/api/logout', { method: 'POST' }),
    onSuccess: () => {
      qc.clear();
      void navigate({ to: '/' });
    },
  });

  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const c = q.data?.counts;
  const rows: [string, string, number | undefined][] = [
    [
      'Activity',
      'Titles, dates, links and repo names of your pull requests, reviews, issues and weekly commit counts. Never code.',
      c?.events,
    ],
    ['Repositories', 'Name, owner, language, and whether it’s private.', c?.repos],
    ['Receipts', 'Your drafts, edits, and their verification reports.', c?.receipts],
    ['Check-ins', 'What you kept each day, and your notes.', c?.checkins],
    ['Imports', 'When we synced, and where we got to.', c?.syncRuns],
  ];

  return (
    <div className={`wrap ${s.narrow}`}>
      <p className="eyebrow">Privacy</p>
      <h1 className={s.title}>Exactly what we keep, and how to delete it.</h1>
      <p className={s.lede}>
        Everything lives in one Postgres database (Netlify Database). Only you can see it. Here it is,
        counted.
      </p>
      <table className={s.table}>
        <thead>
          <tr>
            <th scope="col">What</th>
            <th scope="col">Why and what’s in it</th>
            <th scope="col" style={{ textAlign: 'right' }}>
              Rows
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([what, why, n]) => (
            <tr key={what}>
              <th scope="row">{what}</th>
              <td>{why}</td>
              <td className={s.n}>{n === undefined ? <span className="skeleton">00</span> : nf.format(n)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section className={s.org} aria-labelledby="token">
        <h2 id="token">Your GitHub token</h2>
        <p style={{ color: 'var(--ink-2)' }}>
          {q.data?.token
            ? 'Stored encrypted with AES-256-GCM, with a key that lives only in our server’s environment. It never reaches your browser, and it can only read.'
            : 'Not stored: GitHub is disconnected. Your year stays until you delete it.'}
        </p>
        <p style={{ marginTop: '0.6rem', color: 'var(--ink-2)' }}>
          Private repository names and titles are shown only to you, and never written to our logs.
        </p>
        {q.data?.token && (
          <p className={s.actions} style={{ marginTop: '1rem' }}>
            <button
              className="btn ghost small"
              disabled={disconnect.isPending}
              onClick={() => disconnect.mutate()}
            >
              {disconnect.isPending ? 'Disconnecting…' : 'Disconnect GitHub'}
            </button>
            <span className={s.hint} style={{ marginTop: 0 }}>
              Revokes our access on GitHub and deletes the token. Keeps your year.
            </span>
          </p>
        )}
      </section>

      <section className={s.danger} aria-labelledby="delete">
        <h2 id="delete">Delete everything</h2>
        <p style={{ color: 'var(--ink-2)' }}>
          Removes your account and every row above, in one go, and disconnects GitHub. There’s no undo.
        </p>
        <p className={s.actions}>
          {armed ? (
            <>
              <button className="btn danger" disabled={del.isPending} onClick={() => del.mutate()} autoFocus>
                {del.isPending ? 'Deleting…' : 'Yes, delete it all'}
              </button>
              <button className="btn ghost" onClick={() => setArmed(false)}>
                Keep my data
              </button>
            </>
          ) : (
            <button
              className="btn ghost"
              style={{ color: 'var(--stamp)', borderColor: 'var(--stamp)' }}
              onClick={() => setArmed(true)}
            >
              Delete everything
            </button>
          )}
        </p>
        {del.isError && (
          <p role="alert" style={{ color: 'var(--stamp)', marginTop: '0.6rem' }}>
            That didn’t work. Please try again.
          </p>
        )}
      </section>
      <p style={{ marginTop: '2rem', display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <button className="btn ghost small" onClick={() => signOut.mutate()}>
          Sign out
        </button>
        <Link to="/engineering">How your data is protected</Link>
      </p>
    </div>
  );
}
