// The Year Receipt: a long thermal-paper receipt. It prints line by line,
// every kept sentence carries a numbered receipt marker that opens its
// evidence, and the totals sit at the bottom like a till receipt.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { BUCKET_LABEL, SECTIONS, type Section, type VerifiedDraft } from '../../shared/domain.ts';
import type { Person, ReceiptView } from '../../shared/views.ts';
import { nf } from '../lib/format.ts';
import { reducedMotion, soundOn } from '../lib/prefs.ts';
import { tick } from '../lib/printer.ts';
import { useCountUp } from '../lib/useCountUp.ts';
import { EvidenceList, Popover, evidenceStyles } from './Evidence.tsx';
import s from './Receipt.module.css';

const BUCKET_SECTIONS = ['built', 'fixed', 'helped', 'learned'] as const;

interface Props {
  receipt: ReceiptView;
  person: Person;
  sample?: boolean;
  /** Animate the print. Off for repeat views and reduced motion. */
  print?: boolean;
  editing?: boolean;
  onDraftChange?: (draft: VerifiedDraft) => void;
}

function Check() {
  return (
    <svg className={s.check} viewBox="0 0 16 16" aria-hidden>
      <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="m4.8 8.3 2.1 2.1 4.3-4.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Total({ value, label, run }: { value: number; label: string; run: boolean }) {
  const v = useCountUp(value, run, 1100);
  return (
    <span>
      <strong>{nf.format(v)}</strong> {label}
    </span>
  );
}

export function Receipt({ receipt, person, sample, print = true, editing, onDraftChange }: Props) {
  const [open, setOpen] = useState<{
    key: string;
    el: HTMLElement;
    ids: string[];
    n: number;
    pinned: boolean;
  } | null>(null);
  const animate = print && !reducedMotion();
  const [printed, setPrinted] = useState(!animate);
  const paperRef = useRef<HTMLDivElement>(null);

  const bucketCount = (b: string) => receipt.facts.find((f) => f.id === `f-${b}`)?.value ?? 0;
  const kept = SECTIONS.reduce((n, sec) => n + receipt.draft[sec].length, 0);

  // Number every sentence in reading order, and give each printed row an index for its delay.
  const layout = useMemo(() => {
    let n = 0;
    let row = 4;
    const rows: Record<Section, { n: number; row: number }[]> = {
      opening: [],
      built: [],
      fixed: [],
      helped: [],
      learned: [],
      closing: [],
    };
    const headingRow: Partial<Record<Section, number>> = {};
    for (const sec of SECTIONS) {
      if (sec !== 'opening' && sec !== 'closing') headingRow[sec] = row++;
      for (let k = 0; k < receipt.draft[sec].length; k++) rows[sec].push({ n: ++n, row: row++ });
    }
    return { rows, headingRow, end: row };
  }, [receipt.draft]);

  useEffect(() => {
    if (!animate) return;
    const timers: number[] = [];
    if (soundOn())
      for (let i = 0; i < layout.end; i++) timers.push(window.setTimeout(() => tick(), 650 + i * 95));
    timers.push(window.setTimeout(() => setPrinted(true), 650 + layout.end * 95));
    return () => timers.forEach(clearTimeout);
  }, [animate, layout.end]);

  const edit = (sec: Section, k: number, text: string) => {
    const draft = Object.fromEntries(
      SECTIONS.map((x) => [x, receipt.draft[x].map((y) => ({ ...y }))]),
    ) as VerifiedDraft;
    const target = draft[sec][k];
    if (target) {
      target.text = text;
      target.edited = true;
    }
    onDraftChange?.(draft);
  };

  const sentence = (sec: Section, k: number) => {
    const x = receipt.draft[sec][k];
    const meta = layout.rows[sec][k];
    if (!x || !meta) return null;
    const key = `${sec}-${k}`;
    return (
      <p key={key} className={s.line} style={{ '--i': meta.row } as CSSProperties}>
        {x.edited ? <span className={s.edited} title="Edited by you, not re-checked" /> : <Check />}
        {editing ? (
          <textarea
            className={s.editor}
            defaultValue={x.text}
            aria-label={`Edit line ${meta.n}`}
            onBlur={(e) =>
              e.target.value.trim() && e.target.value.trim() !== x.text && edit(sec, k, e.target.value.trim())
            }
          />
        ) : (
          <>
            {x.text}
            <button
              type="button"
              className={s.marker}
              aria-expanded={open?.key === key}
              aria-label={`Receipt ${meta.n}: show the proof for this line (${x.evidenceIds.length} record${x.evidenceIds.length === 1 ? '' : 's'})`}
              onClick={(e) =>
                // A click pins a popover that hovering opened; a second click closes it.
                setOpen(
                  open?.key === key && open.pinned
                    ? null
                    : { key, el: e.currentTarget, ids: x.evidenceIds, n: meta.n, pinned: true },
                )
              }
              onMouseEnter={(e) => {
                if (matchMedia('(hover: hover)').matches && !open)
                  setOpen({ key, el: e.currentTarget, ids: x.evidenceIds, n: meta.n, pinned: false });
              }}
            >
              {meta.n}
            </button>
          </>
        )}
      </p>
    );
  };

  const printedOn = new Date(receipt.generatedAt).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div
      className={`${s.stage} ${animate ? `${s.feed} ${s.printing}` : ''}`}
      data-printed={printed || undefined}
    >
      <div className={s.slot} aria-hidden />
      <div
        ref={paperRef}
        className={s.paper}
        role="document"
        aria-label={`${person.name ?? person.login}’s Year Receipt, ${receipt.year}`}
      >
        <div className={`${s.center} ${s.reveal}`} style={{ '--i': 0 } as CSSProperties}>
          <div className={s.brand}>Receipts</div>
          <div className={s.caps}>Year in review · {receipt.year}</div>
        </div>
        <div className={`${s.center} ${s.reveal}`} style={{ '--i': 1, marginTop: '0.9rem' } as CSSProperties}>
          <div className={s.caps}>
            {person.name ?? `@${person.login}`}
            {person.role ? ` · ${person.role}` : ''}
          </div>
          <div className={`${s.muted}`} style={{ fontSize: '0.78rem' }}>
            Printed {printedOn} ·{' '}
            {receipt.writer === 'ai'
              ? 'Drafted with AI, checked line by line'
              : 'Written by the plain writer'}{' '}
            · {kept} line
            {kept === 1 ? '' : 's'} verified
          </div>
        </div>
        <hr className={`${s.dash} ${s.reveal}`} style={{ '--i': 2 } as CSSProperties} />

        {receipt.draft.opening.map((_, k) => sentence('opening', k))}

        {BUCKET_SECTIONS.map((sec) => (
          <section key={sec} className={s.section} aria-label={BUCKET_LABEL[sec]}>
            <h3 className={s.heading} style={{ '--i': layout.headingRow[sec] } as CSSProperties}>
              <span>{BUCKET_LABEL[sec]}</span>
              <span className={s.leader} aria-hidden />
              <span>{nf.format(bucketCount(sec))}</span>
            </h3>
            {receipt.draft[sec].length ? (
              receipt.draft[sec].map((_, k) => sentence(sec, k))
            ) : (
              <p
                className={`${s.line} ${s.empty}`}
                style={{ '--i': layout.headingRow[sec] } as CSSProperties}
              >
                Nothing here this year, and that’s fine.
              </p>
            )}
          </section>
        ))}

        {receipt.draft.closing.length > 0 && (
          <hr className={`${s.dash} ${s.reveal}`} style={{ '--i': layout.end - 1 } as CSSProperties} />
        )}
        {receipt.draft.closing.map((_, k) => sentence('closing', k))}

        <hr className={`${s.double} ${s.reveal}`} style={{ '--i': layout.end } as CSSProperties} />
        <div
          className={`${s.totals} ${s.reveal}`}
          style={{ '--i': layout.end } as CSSProperties}
          aria-live="off"
        >
          <Total value={receipt.totals.contributions} label="CONTRIBUTIONS" run={printed} /> ·{' '}
          <Total value={receipt.totals.reviews} label="REVIEWS" run={printed} /> ·{' '}
          <Total value={receipt.totals.people} label="PEOPLE HELPED" run={printed} />
        </div>
        <hr className={`${s.double} ${s.reveal}`} style={{ '--i': layout.end } as CSSProperties} />
        <div className={s.center}>
          <span className={s.stampMark} style={{ '--i': layout.end + 1 } as CSSProperties}>
            Verified · {receipt.year}
          </span>
          <div
            className={`${s.caps} ${s.muted} ${s.reveal}`}
            style={{ '--i': layout.end + 2 } as CSSProperties}
          >
            Thank you for your work
          </div>
          <div
            className={`${s.barcode} ${s.reveal}`}
            style={{ '--i': layout.end + 2 } as CSSProperties}
            aria-hidden
          />
        </div>
      </div>

      {open &&
        createPortal(
          <Popover anchor={open.el} onClose={() => setOpen(null)} label={`Proof for line ${open.n}`}>
            <div className={evidenceStyles.popHead}>
              <span>Receipt {open.n}</span>
              <span>✓ checked</span>
            </div>
            <EvidenceList ids={open.ids} facts={receipt.facts} items={receipt.items} sample={sample} />
          </Popover>,
          document.body,
        )}
    </div>
  );
}
