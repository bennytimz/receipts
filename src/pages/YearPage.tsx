import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { BUCKETS, BUCKET_BLURB, BUCKET_LABEL, MONTHS, type Bucket } from '../../shared/domain.ts';
import type { TimelineEvent, YearView } from '../../shared/views.ts';
import { Icon, RecordCard } from '../components/Evidence.tsx';
import { ErrorState } from '../components/States.tsx';
import { useYear, type Mode } from '../data/hooks.ts';
import { ago, nf, plural, repoName, shortDate } from '../lib/format.ts';
import { useCountUp } from '../lib/useCountUp.ts';
import s from './YearPage.module.css';

const COLOR: Record<Bucket, string> = {
  built: 'var(--built)',
  fixed: 'var(--fixed)',
  helped: 'var(--helped)',
  learned: 'var(--learned)',
};
const c = (b: Bucket) => ({ '--c': COLOR[b] }) as CSSProperties;

function Total({ value, label }: { value: number; label: string }) {
  const v = useCountUp(value);
  return (
    <div className={s.total}>
      <div className={s.totalNum}>{nf.format(v)}</div>
      <div className={s.totalLabel}>{label}</div>
    </div>
  );
}

function Preview({ event, sample, onClose }: { event: TimelineEvent; sample: boolean; onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      back?.focus?.();
    };
  }, [onClose]);
  return (
    <div className={s.drawer} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={s.drawerPanel} role="dialog" aria-modal="true" aria-label="Evidence preview">
        <div className={s.drawerHead}>
          <span className="eyebrow">Evidence</span>
          <button ref={close} className="btn small ghost" onClick={onClose}>
            Close <span className="kbd">Esc</span>
          </button>
        </div>
        <RecordCard item={{ ...event, count: event.count }} isPrivate={event.private} sample={sample} />
        <p className={s.why}>
          <span className="chip" data-bucket={event.bucket}>
            {BUCKET_LABEL[event.bucket]}
          </span>{' '}
          {event.reason}.
        </p>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="wrap" aria-busy="true" aria-label="Loading your year">
      <div className={s.head}>
        <div style={{ width: '100%' }}>
          <div className="skeleton" style={{ height: 44, width: '55%' }} />
          <div className="skeleton" style={{ height: 22, width: '40%', marginTop: 14 }} />
        </div>
      </div>
      <div className={s.totals}>
        {[0, 1, 2, 3].map((k) => (
          <div key={k} className={s.total}>
            <div className="skeleton" style={{ height: 36, width: '60%' }} />
          </div>
        ))}
      </div>
      <div className={s.piles} style={{ marginTop: '3rem' }}>
        {[0, 1, 2, 3].map((k) => (
          <div key={k} className="skeleton" style={{ height: 230 }} />
        ))}
      </div>
    </div>
  );
}

function Year({ view, mode }: { view: YearView; mode: Mode }) {
  const [preview, setPreview] = useState<TimelineEvent | null>(null);
  const [month, setMonth] = useState<number | null>(null);
  const [bucket, setBucket] = useState<Bucket | null>(null);
  const sample = mode === 'sample';
  const base = sample ? '/sample' : '/app';
  const v = (id: string) => view.pack.facts.find((f) => f.id === id)?.value ?? 0;
  const first = view.person.name?.split(' ')[0] ?? `@${view.person.login}`;
  const hl = view.pack.highlights;

  const byBucket = useMemo(() => {
    const m = new Map<Bucket, TimelineEvent[]>();
    for (const b of BUCKETS)
      m.set(
        b,
        view.events.filter((e) => e.bucket === b),
      );
    return m;
  }, [view.events]);

  const monthTotals = MONTHS.map((_, i) => BUCKETS.reduce((n, b) => n + (view.pack.months[b][i] ?? 0), 0));
  const max = Math.max(1, ...monthTotals);
  const shown = view.events.filter(
    (e) =>
      (month === null || Number(e.date.slice(5, 7)) - 1 === month) &&
      (bucket === null || e.bucket === bucket),
  );
  const grouped = MONTHS.map((name, i) => ({
    name,
    i,
    events: shown.filter((e) => Number(e.date.slice(5, 7)) - 1 === i).reverse(),
  }))
    .filter((g) => g.events.length)
    .reverse();

  if (!view.events.length) {
    return (
      <div className="wrap">
        <div className={s.empty}>
          <p className="eyebrow">Your {view.year}</p>
          <h1 className={s.title} style={{ marginTop: '0.8rem' }}>
            A fresh page.
          </h1>
          <p className={s.sub}>
            We didn’t find any activity for @{view.person.login} this year yet. If your work lives in an
            organization’s private repositories, add the organization and we’ll look again.
          </p>
          <p style={{ marginTop: '1.5rem', display: 'flex', gap: '0.7rem', flexWrap: 'wrap' }}>
            <Link to="/app/sync" className="btn">
              Add an organization
            </Link>
            <Link to="/app/today" className="btn ghost">
              Start with Today’s Receipt
            </Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="wrap">
      <div className={s.head}>
        <div>
          <p className="eyebrow">{sample ? 'Sample year' : `Synced ${ago(view.lastSyncedAt)}`}</p>
          <h1 className={s.title} style={{ marginTop: '0.6rem' }}>
            {view.person.name ? `${view.person.name}’s ${view.year}` : `Your ${view.year}`}
          </h1>
          <p className={s.sub}>
            {view.person.role ? `${view.person.role}. ` : ''}
            {plural(view.events.length, 'thing')} from the year, sorted into four piles.
          </p>
        </div>
        <div className={s.headActions}>
          {!sample && (
            <Link to="/app/sync" className="btn ghost small">
              Sync again
            </Link>
          )}
          <Link to={`${base}/receipt`} className="btn">
            {sample ? 'Read Sam’s Year Receipt' : 'Your Year Receipt'} <span aria-hidden>→</span>
          </Link>
        </div>
      </div>

      <div className={s.totals}>
        <Total value={v('f-contributions')} label="contributions" />
        <Total value={v('f-merged')} label="pull requests merged" />
        <Total value={v('f-reviews')} label="reviews given" />
        <Total value={v('f-people')} label="people helped" />
      </div>

      {!sample && view.restricted > 0 && (
        <div className="notice" data-tone="warn" style={{ marginTop: '1.2rem' }}>
          <span>
            GitHub counted {plural(view.restricted, 'private contribution')} it didn’t show us. They live in
            repositories Receipts isn’t installed on. <Link to="/app/sync">Add an organization</Link>
          </span>
        </div>
      )}

      <h2 className={s.sectionTitle}>
        Four piles <small>Tap anything to see its proof</small>
      </h2>
      <div className={s.piles}>
        {BUCKETS.map((b) => {
          const months = view.pack.months[b];
          const m = Math.max(1, ...months);
          const items = view.pack.items
            .filter((i) => i.bucket === b)
            .slice(-3)
            .reverse();
          return (
            <section key={b} className={s.pile} style={c(b)} aria-labelledby={`pile-${b}`}>
              <div className={s.pileHead}>
                <h3 id={`pile-${b}`} className={s.pileName}>
                  {BUCKET_LABEL[b]}
                </h3>
                <span className={s.pileCount}>{byBucket.get(b)?.length ?? 0}</span>
              </div>
              <p className={s.pileBlurb}>{BUCKET_BLURB[b]}</p>
              <div
                className={s.spark}
                role="img"
                aria-label={`${BUCKET_LABEL[b]} by month, busiest in ${MONTHS[months.indexOf(m)]}`}
              >
                {months.map((n, i) => (
                  <span key={i} style={{ height: `${(n / m) * 100}%`, animationDelay: `${i * 30}ms` }} />
                ))}
              </div>
              <ul className={s.pileItems}>
                {items.map((i) => {
                  const ev = view.events.find((e) => e.id === i.eventIds[i.eventIds.length - 1]) ?? null;
                  return (
                    <li key={i.id}>
                      <button
                        type="button"
                        onClick={() =>
                          ev && setPreview({ ...ev, title: i.title, people: i.people, count: i.count })
                        }
                      >
                        <span className={s.itemDate}>{shortDate(i.date)}</span>
                        <span className={s.itemTitle}>{i.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              <button
                type="button"
                className="btn small ghost"
                style={{ justifySelf: 'start' }}
                onClick={() => {
                  setBucket(b);
                  setMonth(null);
                  document.getElementById('timeline')?.scrollIntoView({ behavior: 'smooth' });
                }}
              >
                See all {BUCKET_LABEL[b].toLowerCase()}
              </button>
            </section>
          );
        })}
      </div>

      <h2 className={s.sectionTitle}>Highlights</h2>
      <div className={s.highlights}>
        {hl.busiestWeek && (
          <div className={s.hl}>
            <span className={s.hlLabel}>Busiest week</span>
            <span className={s.hlValue}>Week of {shortDate(hl.busiestWeek.start)}</span>
            <span className={s.hlNote}>{plural(hl.busiestWeek.count, 'contribution')} in seven days.</span>
          </div>
        )}
        {hl.topRepoHelped && (
          <div className={s.hl}>
            <span className={s.hlLabel}>The repo you helped most</span>
            <span className={s.hlValue}>{repoName(hl.topRepoHelped.repo)}</span>
            <span className={s.hlNote}>{plural(hl.topRepoHelped.reviews, 'review')} there.</span>
          </div>
        )}
        {hl.topPersonReviewed && (
          <div className={s.hl}>
            <span className={s.hlLabel}>The person you reviewed most</span>
            <span className={s.hlValue}>@{hl.topPersonReviewed.login}</span>
            <span className={s.hlNote}>
              {plural(hl.topPersonReviewed.reviews, 'pull request')} made better.
            </span>
          </div>
        )}
        <div className={s.hl}>
          <span className={s.hlLabel}>{hl.newLanguages.length ? 'Something new' : 'Across'}</span>
          <span className={s.hlValue}>
            {hl.newLanguages.length
              ? hl.newLanguages.map((l) => l.language).join(', ')
              : plural(v('f-repos'), 'repo')}
          </span>
          <span className={s.hlNote}>
            {hl.newLanguages[0]
              ? `First written in ${MONTHS[Number(hl.newLanguages[0].firstDate.slice(5, 7)) - 1]}.`
              : `In ${plural(v('f-languages'), 'language')}.`}
          </span>
        </div>
      </div>
      {v('f-reviews') > 0 && (
        <p className={s.warm}>
          {sample ? `${first} reviewed` : 'You reviewed'} {plural(v('f-reviews'), 'pull request')}. That’s{' '}
          {v('f-reviews')} times {sample ? first : 'you'} made someone’s code better.
        </p>
      )}

      <h2 className={s.sectionTitle} id="timeline">
        Month by month <small>Tap a month to filter</small>
      </h2>
      <div className={s.chart} role="group" aria-label="Activity per month, by pile">
        {MONTHS.map((name, i) => (
          <button
            key={name}
            type="button"
            className={s.col}
            aria-pressed={month === i}
            aria-label={`${name}: ${monthTotals[i]} things. ${BUCKETS.map((b) => `${BUCKET_LABEL[b]} ${view.pack.months[b][i]}`).join(', ')}`}
            onClick={() => setMonth(month === i ? null : i)}
          >
            {BUCKETS.map((b) => (
              <span
                key={b}
                className={s.seg}
                style={{
                  ...c(b),
                  height: `${((view.pack.months[b][i] ?? 0) / max) * 100}%`,
                  animationDelay: `${i * 40}ms`,
                }}
              />
            ))}
          </button>
        ))}
      </div>
      <div className={s.months} aria-hidden>
        {MONTHS.map((m) => (
          <span key={m}>{m.slice(0, 3)}</span>
        ))}
      </div>
      <div className={s.legend}>
        {BUCKETS.map((b) => (
          <span key={b} style={c(b)}>
            {BUCKET_LABEL[b]}
          </span>
        ))}
        <span style={{ '--c': 'transparent' } as CSSProperties}>Commits count once per commit</span>
      </div>

      <div style={{ marginTop: '2rem' }}>
        {(month !== null || bucket !== null) && (
          <div className={s.filterNote} role="status">
            <span>
              Showing {bucket ? BUCKET_LABEL[bucket].toLowerCase() : 'everything'}
              {month !== null ? ` in ${MONTHS[month]}` : ''}: {plural(shown.length, 'thing')}.
            </span>
            <button className="btn small ghost" onClick={() => (setMonth(null), setBucket(null))}>
              Show all
            </button>
          </div>
        )}
        {grouped.map((g, k) => (
          <details key={g.name} className={s.month} open={k < 2 || month !== null}>
            <summary>
              {g.name} <small>{plural(g.events.length, 'thing')}</small>
            </summary>
            <ul className={s.rows}>
              {g.events.map((e) => (
                <li key={e.id}>
                  <button type="button" className={s.row} onClick={() => setPreview(e)}>
                    <span className={s.itemDate}>{shortDate(e.date)}</span>
                    <span className={s.chipCell}>
                      <span className="chip" data-bucket={e.bucket}>
                        {BUCKET_LABEL[e.bucket]}
                      </span>
                    </span>
                    <span className={s.itemTitle}>
                      {e.kind === 'review_given' ? `Reviewed “${e.title}”` : e.title}
                    </span>
                    <span className={s.rowRepo}>
                      {e.private && <Icon name="lock" label="Private repository" />} {repoName(e.repo)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>

      {preview && <Preview event={preview} sample={sample} onClose={() => setPreview(null)} />}
    </div>
  );
}

function YearPage({ mode }: { mode: Mode }) {
  const q = useYear(mode);
  const navigate = useNavigate();
  useEffect(() => {
    if (mode === 'live' && q.data && !q.data.events.length && !q.data.lastSyncedAt)
      void navigate({ to: '/app/sync' });
  }, [mode, q.data, navigate]);
  if (q.isPending) return <Skeleton />;
  if (q.isError) return <ErrorState error={q.error} retry={() => void q.refetch()} />;
  return <Year view={q.data} mode={mode} />;
}

export const SampleYear = () => <YearPage mode="sample" />;
export const LiveYear = () => <YearPage mode="live" />;
