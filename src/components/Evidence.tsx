// Evidence: the proof behind a line. Records render as GitHub-style cards;
// numbers render as ledger facts. Sample records open here, never a 404.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { EvidenceItem, Fact } from '../../shared/domain.ts';
import { KIND_LABEL, shortDate } from '../lib/format.ts';
import s from './Evidence.module.css';

const PATHS: Record<string, string> = {
  pr_merged:
    'M5 3.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm0 2.122a2.25 2.25 0 1 0-1.5 0v5.256a2.251 2.251 0 1 0 1.5 0Zm7.25 5.256V5.5A2.5 2.5 0 0 0 9.75 3H8.5V1.5L6 3.75 8.5 6V4.5h1.25a1 1 0 0 1 1 1v5.128a2.251 2.251 0 1 0 1.5 0Z',
  pr_authored:
    'M5 3.25a.75.75 0 1 1-1.5 0 .75.75 0 0 1 1.5 0Zm0 2.122a2.25 2.25 0 1 0-1.5 0v5.256a2.251 2.251 0 1 0 1.5 0Zm7.25 5.256V5.5A2.5 2.5 0 0 0 9.75 3H8.5V1.5L6 3.75 8.5 6V4.5h1.25a1 1 0 0 1 1 1v5.128a2.251 2.251 0 1 0 1.5 0Z',
  review_given:
    'M1.5 2.75A1.75 1.75 0 0 1 3.25 1h9.5c.97 0 1.75.78 1.75 1.75v7.5A1.75 1.75 0 0 1 12.75 12H8.06l-2.57 2.57A.75.75 0 0 1 4.25 14v-2h-1A1.75 1.75 0 0 1 1.5 10.25Zm9.03 2.47a.75.75 0 0 0-1.06-1.06L7 6.63 5.78 5.41a.75.75 0 0 0-1.06 1.06l1.75 1.75c.3.3.77.3 1.06 0Z',
  issue_opened:
    'M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0Zm0 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z',
  issue_closed:
    'M10.28 6.28a.75.75 0 0 0-1.06-1.06L7 7.44l-.97-.97a.75.75 0 0 0-1.06 1.06l1.5 1.5c.3.3.77.3 1.06 0ZM8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0Zm0 1.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13Z',
  commit_batch:
    'M11.93 8.5a4 4 0 0 1-7.86 0H.75a.75.75 0 0 1 0-1.5h3.32a4 4 0 0 1 7.86 0h3.32a.75.75 0 0 1 0 1.5Zm-1.43-.75a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z',
  note: 'M2 1.75C2 .78 2.78 0 3.75 0h6.59c.46 0 .9.18 1.23.51l2.92 2.92c.33.33.51.77.51 1.23v9.59A1.75 1.75 0 0 1 13.25 16h-9.5A1.75 1.75 0 0 1 2 14.25Zm3 5a.75.75 0 0 0 0 1.5h6a.75.75 0 0 0 0-1.5Zm0 3a.75.75 0 0 0 0 1.5h4a.75.75 0 0 0 0-1.5Z',
  lock: 'M4 4a4 4 0 0 1 8 0v2h.25c.97 0 1.75.78 1.75 1.75v5.5A1.75 1.75 0 0 1 12.25 15h-8.5A1.75 1.75 0 0 1 2 13.25v-5.5C2 6.78 2.78 6 3.75 6H4Zm6.5 2V4a2.5 2.5 0 0 0-5 0v2Z',
  repo: 'M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.71 1.71.75.75 0 0 1-1.07 1.05A2.5 2.5 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.71A2.5 2.5 0 0 1 4.5 9h8Z',
};

export function Icon({ name, label }: { name: string; label?: string }) {
  return (
    <svg
      className={s.icon}
      viewBox="0 0 16 16"
      fill="currentColor"
      role={label ? 'img' : undefined}
      aria-hidden={label ? undefined : true}
      aria-label={label}
    >
      <path d={PATHS[name] ?? PATHS.repo} />
    </svg>
  );
}

export function RecordCard({
  item,
  isPrivate,
  sample,
}: {
  item: Pick<EvidenceItem, 'kind' | 'title' | 'repo' | 'date' | 'people' | 'url' | 'count'>;
  isPrivate?: boolean;
  sample?: boolean;
}) {
  const label = KIND_LABEL[item.kind] ?? 'Record';
  return (
    <article className={s.card}>
      <div className={s.cardTop}>
        <Icon name={isPrivate ? 'lock' : 'repo'} label={isPrivate ? 'Private repository' : undefined} />
        <span className={s.repo}>{item.repo ?? 'Your notes'}</span>
      </div>
      <div className={s.cardBody}>
        <div className={s.title}>{item.title}</div>
        <div className={s.meta}>
          <span className={s.state} data-kind={item.kind}>
            <Icon name={item.kind} />
            {label}
          </span>
          <span className="mono">{shortDate(item.date)}</span>
          {item.people.length > 0 && <span>for @{item.people.join(', @')}</span>}
          {item.count && item.kind !== 'commit_batch' && item.count > 1 && <span>{item.count} in all</span>}
        </div>
        {item.url ? (
          <a className={s.link} href={item.url} target="_blank" rel="noreferrer noopener">
            Open on GitHub <span aria-hidden>↗</span>
          </a>
        ) : sample ? (
          <span className={s.sampleNote}>
            A sample record from Sam’s year. Yours link straight to GitHub.
          </span>
        ) : null}
      </div>
    </article>
  );
}

export function FactCard({ fact }: { fact: Fact }) {
  const about = [...(fact.people ?? []).slice(0, 4).map((p) => `@${p}`), ...(fact.repos ?? [])];
  return (
    <div className={s.fact}>
      <span className={s.factLabel}>{fact.label.replace(/\s*\(from [\d-]+\)/, '')}</span>
      <strong>{fact.value.toLocaleString('en-US')}</strong>
      <span className={s.factSub}>
        Counted from your records
        {about.length ? ` · ${about.join(', ')}${(fact.people?.length ?? 0) > 4 ? '…' : ''}` : ''}
        {fact.date ? ` · week of ${shortDate(fact.date)}` : ''}
      </span>
    </div>
  );
}

export function EvidenceList({
  ids,
  facts,
  items,
  sample,
}: {
  ids: string[];
  facts: Fact[];
  items: EvidenceItem[];
  sample?: boolean;
}) {
  return (
    <>
      {ids.map((id) => {
        const f = facts.find((x) => x.id === id);
        if (f) return <FactCard key={id} fact={f} />;
        const i = items.find((x) => x.id === id);
        return i ? <RecordCard key={id} item={i} sample={sample} /> : null;
      })}
    </>
  );
}

/** A small anchored, non-modal popover: Escape or a click outside closes it. */
export function Popover({
  anchor,
  onClose,
  children,
  label,
}: {
  anchor: HTMLElement;
  onClose: () => void;
  children: ReactNode;
  label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [pos, setPos] = useState({ top: 0, left: 0 });

  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const w = Math.min(380, window.innerWidth - 24);
      const left = Math.max(
        12,
        Math.min(r.left + window.scrollX - w / 2 + r.width / 2, window.scrollX + window.innerWidth - w - 12),
      );
      setPos({ top: r.bottom + window.scrollY + 8, left });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [anchor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        anchor.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [anchor, onClose]);

  return (
    <div
      ref={ref}
      id={id}
      className={s.pop}
      role="dialog"
      aria-label={label}
      style={{ top: pos.top, left: pos.left }}
    >
      {children}
    </div>
  );
}

export { s as evidenceStyles };
