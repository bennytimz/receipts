import { Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { BUCKET_LABEL } from '../../shared/domain.ts';
import { ErrorState } from '../components/States.tsx';
import { useSaveToday, useToday, type Mode } from '../data/hooks.ts';
import { KIND_LABEL, longDate, repoName } from '../lib/format.ts';
import s from './Pages.module.css';

function TodayPage({ mode }: { mode: Mode }) {
  const q = useToday(mode);
  const save = useSaveToday(mode);
  const [kept, setKept] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [saved, setSaved] = useState(false);
  const base = mode === 'sample' ? '/sample' : '/app';

  useEffect(() => {
    if (q.data?.checkin) {
      setKept(q.data.checkin.kept);
      setNote(q.data.checkin.note ?? '');
    }
  }, [q.data?.checkin]);

  if (q.isPending)
    return (
      <div className={`wrap ${s.narrow}`} aria-busy="true">
        <div className="skeleton" style={{ height: 40, width: '70%' }} />
        {[0, 1, 2].map((k) => (
          <div key={k} className="skeleton" style={{ height: 70, marginTop: 12 }} />
        ))}
      </div>
    );
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  const { date, events } = q.data;
  const toggle = (id: string) => {
    setSaved(false);
    setKept((k) => (k.includes(id) ? k.filter((x) => x !== id) : [...k, id]));
  };

  return (
    <div className={`wrap ${s.narrow}`}>
      <p className="eyebrow">Today’s Receipt{mode === 'sample' ? ' · Sample' : ''}</p>
      <h1 className={s.title}>Yesterday, {longDate(date)}</h1>
      <p className={s.lede}>
        Thirty seconds: tap what mattered, add a line if you like. It all goes into next December’s receipt.
      </p>

      {events.length ? (
        <ul className={s.tickets} aria-label="Yesterday’s activity">
          {events.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className={s.ticket}
                aria-pressed={kept.includes(e.id)}
                onClick={() => toggle(e.id)}
              >
                <span className={s.box} aria-hidden>
                  <svg width="14" height="14" viewBox="0 0 16 16">
                    <path
                      d="m3.5 8.5 3 3 6-6.5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                <span>
                  <span className={s.tTitle}>
                    {e.kind === 'review_given' ? `Reviewed “${e.title}”` : e.title}
                  </span>
                  <span className={s.tMeta}>
                    <span>{KIND_LABEL[e.kind]}</span>
                    {e.repo && <span>{repoName(e.repo)}</span>}
                    {e.people[0] && <span>for @{e.people[0]}</span>}
                    <span className="chip" data-bucket={e.bucket}>
                      {BUCKET_LABEL[e.bucket]}
                    </span>
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="notice" style={{ marginTop: '1.6rem' }}>
          <span>
            Nothing on GitHub yesterday. Quiet days count too: some of the best work never makes a pull
            request. Add a line below.
          </span>
        </div>
      )}

      <form
        className={s.note}
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ date, kept, note: note.trim() || null }, { onSuccess: () => setSaved(true) });
        }}
      >
        <label htmlFor="note">One line about yesterday (optional)</label>
        <input
          id="note"
          value={note}
          maxLength={200}
          placeholder="Unblocked the payments team"
          onChange={(e) => (setSaved(false), setNote(e.target.value))}
        />
        <p className={s.hint}>Notes become evidence too, so your receipt can quote you.</p>
        <div className={s.actions}>
          <button className="btn" type="submit" disabled={save.isPending}>
            {save.isPending ? 'Saving…' : kept.length ? `Keep ${kept.length} for my year` : 'Save'}
          </button>
          {saved && (
            <span className={s.saved} role="status">
              Kept. See you tomorrow.
            </span>
          )}
          {save.isError && (
            <span role="alert" style={{ color: 'var(--stamp)' }}>
              That didn’t save. Try again?
            </span>
          )}
        </div>
      </form>
      <p style={{ marginTop: '2.4rem', color: 'var(--muted)', fontSize: '0.92rem' }}>
        Kept items rank higher when your Year Receipt is written.{' '}
        <Link to={`${base}/receipt`}>See the receipt</Link>
      </p>
    </div>
  );
}

export const SampleToday = () => <TodayPage mode="sample" />;
export const LiveToday = () => <TodayPage mode="live" />;
