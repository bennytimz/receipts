// Designed states shared by the signed-in pages: signed out, resting
// (budget reached), GitHub trouble, and plain errors.
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, type ReactNode } from 'react';
import { ApiError } from '../lib/api.ts';

export function ErrorState({ error, retry }: { error: unknown; retry?: () => void }) {
  const navigate = useNavigate();
  const e = error instanceof ApiError ? error : null;
  useEffect(() => {
    if (e?.code === 'signed_out')
      void navigate({ to: '/connect', search: { reason: 'signed_out' } as never });
  }, [e, navigate]);
  if (e?.code === 'signed_out') return null;
  if (e?.code === 'resting')
    return (
      <Box title="Receipts is resting" tone="warn">
        <p>{e.message}</p>
        <p style={{ marginTop: '1rem' }}>
          <Link to="/sample" className="btn small">
            See the sample year
          </Link>
        </p>
      </Box>
    );
  return (
    <Box title={e?.code === 'offline' ? 'You’re offline' : 'That didn’t work'} tone="error">
      <p>{e?.message ?? 'Something went wrong on our side. Your data is safe.'}</p>
      {retry && (
        <p style={{ marginTop: '1rem' }}>
          <button className="btn small ghost" onClick={retry}>
            Try again
          </button>
        </p>
      )}
    </Box>
  );
}

export function Box({
  title,
  tone,
  children,
}: {
  title: string;
  tone?: 'warn' | 'error' | 'ok';
  children: ReactNode;
}) {
  return (
    <div className="wrap" style={{ maxWidth: 640, paddingBlock: '4rem' }}>
      <div
        className="notice"
        data-tone={tone}
        role={tone === 'error' ? 'alert' : 'status'}
        style={{ display: 'block', padding: '1.4rem 1.5rem' }}
      >
        <h2 style={{ fontSize: 'var(--step-2)', marginBottom: '0.6rem' }}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
