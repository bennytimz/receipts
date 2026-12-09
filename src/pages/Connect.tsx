import { Link, useSearch } from '@tanstack/react-router';
import s from './Pages.module.css';

const ERRORS: Record<string, string> = {
  denied: 'No problem: nothing was connected. You can try again whenever you like.',
  expired: 'That sign-in took a little too long. Please try again.',
  github: 'GitHub didn’t answer as expected. Please try again in a moment.',
  resting: 'Receipts has used its database budget for now. The sample year still works.',
  signed_out: 'Please connect GitHub to see your year.',
  not_configured: 'Sign-in isn’t set up on this copy of Receipts.',
};

export function Connect() {
  const search = useSearch({ strict: false }) as { error?: string; reason?: string };
  const message = ERRORS[search.error ?? search.reason ?? ''];
  return (
    <div className={`wrap ${s.narrow}`}>
      <p className="eyebrow">Connect GitHub</p>
      <h1 className={s.title}>Here’s exactly what Receipts can see.</h1>
      <p className={s.lede}>
        Receipts is a GitHub App with read-only access. It reads your activity to write your year, and nothing
        else.
      </p>
      {message && (
        <div className="notice" data-tone="warn" role="status" style={{ marginTop: '1.4rem' }}>
          <span>{message}</span>
        </div>
      )}
      <ul className={s.perms}>
        <li>
          <span>
            Pull requests and reviews
            <small>Titles, dates and who you reviewed, to count what you built and who you helped.</small>
          </span>
          <span className={s.ro}>Read-only</span>
        </li>
        <li>
          <span>
            Issues<small>The bugs you reported and closed.</small>
          </span>
          <span className={s.ro}>Read-only</span>
        </li>
        <li>
          <span>
            Repository basics and contents
            <small>Names, languages and commit counts. Never your code itself.</small>
          </span>
          <span className={s.ro}>Read-only</span>
        </li>
        <li>
          <span>
            Private repositories
            <small>Only the ones you choose when you install the app. They’re only ever shown to you.</small>
          </span>
          <span className={s.ro}>Your choice</span>
        </li>
      </ul>
      <p className={s.never}>
        Receipts can never push code, comment, open issues or change settings. Your token is encrypted and
        never leaves our server.
      </p>
      <div className={s.actions}>
        <a className="btn" href="/auth/login">
          Continue to GitHub <span aria-hidden>→</span>
        </a>
        <Link to="/sample" className="btn ghost">
          See the sample first
        </Link>
      </div>
    </div>
  );
}
