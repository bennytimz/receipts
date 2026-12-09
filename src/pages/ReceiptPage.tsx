import { Link, useSearch } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { MONTHS, type Claim, type VerificationReport } from '../../shared/domain.ts';
import type { ReceiptView } from '../../shared/views.ts';
import { verifyDraft } from '../../shared/verify.ts';
import { Receipt } from '../components/Receipt.tsx';
import r from '../components/Receipt.module.css';
import { ErrorState } from '../components/States.tsx';
import { useGenerate, useReceipt, useSaveDraft, useYear, type Caps, type Mode } from '../data/hooks.ts';
import { ApiError } from '../lib/api.ts';
import { plainText, toMarkdown } from '../lib/export.ts';
import { nf } from '../lib/format.ts';
import { setSound, useSound } from '../lib/prefs.ts';
import s from './ReceiptPage.module.css';

const printedOnce = new Set<string>();

export function Report({
  report,
  writer,
  model,
}: {
  report: VerificationReport;
  writer: string;
  model: string | null;
}) {
  return (
    <section className={s.panel} aria-labelledby="report-title">
      <h2 id="report-title">Verification report</h2>
      <dl className={s.stats}>
        <div>
          <dt>Sentences checked</dt>
          <dd>{report.checkedSentences}</dd>
        </div>
        <div>
          <dt>Kept</dt>
          <dd style={{ color: 'var(--verified)' }}>{report.keptSentences}</dd>
        </div>
        <div>
          <dt>Claims checked</dt>
          <dd>{report.checkedClaims}</dd>
        </div>
        <div>
          <dt>Receipts cited</dt>
          <dd>{report.citations}</dd>
        </div>
      </dl>
      {report.removed.length ? (
        <>
          <p style={{ marginBottom: '0.8rem' }}>
            <strong style={{ color: 'var(--stamp)' }}>
              {report.removed.length} claim{report.removed.length === 1 ? '' : 's'} removed:
            </strong>{' '}
            no receipt found.
          </p>
          <ul className={s.removed}>
            {report.removed.map((x, k) => (
              <li key={k}>
                <span className={s.struck} style={{ '--d': `${300 + k * 250}ms` } as CSSProperties}>
                  {x.text}
                </span>
                {x.reasons.map((why) => (
                  <span key={why} className={s.reason}>
                    {why}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>Nothing needed cutting: every sentence matched its records.</p>
      )}
      <p style={{ marginTop: '1rem', fontSize: '0.88rem', color: 'var(--muted)' }}>
        {writer === 'ai'
          ? `Drafted by ${model ?? 'an AI model'} through Netlify AI Gateway, from your evidence only. Our server then checked every id, number, repo, date and person.`
          : 'Written by the plain writer, from templates and your evidence. It is checked by the same verifier.'}{' '}
        <Link to="/engineering">How checking works</Link>
      </p>
    </section>
  );
}

/** Try to sneak a claim past the verifier. It runs right here, in your browser. */
export function Playground({ receipt }: { receipt: ReceiptView }) {
  const options = receipt.facts.filter((f) => f.value > 0).slice(0, 12);
  const [cite, setCite] = useState(options.find((f) => f.id === 'f-reviews')?.id ?? options[0]?.id ?? '');
  const fact = receipt.facts.find((f) => f.id === cite);
  const [text, setText] = useState(fact ? `I reviewed ${fact.value + 12} pull requests this year.` : '');
  const result = useMemo(() => {
    if (!text.trim()) return null;
    const claims: Claim[] = [
      ...(text.match(/\d[\d,]*/g) ?? [])
        .filter((n) => Number(n.replace(/,/g, '')) !== receipt.year)
        .map((n) => ({ type: 'count' as const, value: n })),
      ...(text.match(/@[\w-]+/g) ?? []).map((p) => ({ type: 'person' as const, value: p.slice(1) })),
      ...MONTHS.filter((m) => text.includes(m)).map((m) => ({ type: 'date' as const, value: m })),
    ];
    const pack = {
      year: receipt.year,
      login: '',
      facts: receipt.facts,
      items: receipt.items,
      highlights: { busiestWeek: null, topRepoHelped: null, topPersonReviewed: null, newLanguages: [] },
      months: { built: [], fixed: [], helped: [], learned: [] },
    };
    const empty = { opening: [], built: [], fixed: [], helped: [], learned: [], closing: [] };
    return verifyDraft({ ...empty, helped: [{ text, evidence_ids: [cite], claims }] }, pack).report;
  }, [text, cite, receipt]);

  return (
    <section className={`${s.panel} ${s.playground}`} aria-labelledby="pg-title">
      <h2 id="pg-title">Try to sneak one past</h2>
      <p style={{ fontSize: '0.92rem', color: 'var(--ink-2)' }}>
        Write a line about this year, pick the record it cites, and watch the verifier decide. It runs in your
        browser.
      </p>
      <label className={s.label} htmlFor="pg-cite">
        It cites
      </label>
      <select id="pg-cite" value={cite} onChange={(e) => setCite(e.target.value)}>
        {options.map((f) => (
          <option key={f.id} value={f.id}>
            {f.label.replace(/\s*\(from [\d-]+\)/, '')} ({nf.format(f.value)})
          </option>
        ))}
      </select>
      <label className={s.label} htmlFor="pg-text">
        Your line
      </label>
      <textarea id="pg-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} />
      {result && (
        <div className={s.verdict} data-ok={result.removed.length === 0} role="status" aria-live="polite">
          {result.removed.length === 0 ? (
            <>✓ Kept. The records back this up.</>
          ) : (
            <>✕ Cut: {result.removed[0]?.reasons.join('; ')}.</>
          )}
        </div>
      )}
    </section>
  );
}

function Writing() {
  const steps = [
    'Gathering your evidence',
    'Drafting in your voice',
    'Checking every line against your records',
    'Printing',
  ];
  const [on, setOn] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setOn((x) => Math.min(steps.length - 1, x + 1)), 2600);
    return () => clearInterval(t);
  }, [steps.length]);
  return (
    <div className={r.stage}>
      <div className={r.slot} aria-hidden />
      <div className={r.paper} aria-busy="true">
        <div className={r.center}>
          <div className={r.brand}>Receipts</div>
          <div className={r.caps}>Writing your year…</div>
        </div>
        <hr className={r.dash} />
        <ul className={s.writing} role="status" aria-live="polite">
          {steps.map((x, k) => (
            <li key={x} data-on={k <= on}>
              {k < on ? '✓' : k === on ? '›' : '·'} {x}
            </li>
          ))}
        </ul>
        {[70, 92, 60, 85, 74].map((w, k) => (
          <div key={k} className="skeleton" style={{ height: 14, width: `${w}%`, marginTop: 14 }} />
        ))}
      </div>
    </div>
  );
}

function ExportMenu({
  receipt,
  person,
  initiallyOpen,
}: {
  receipt: ReceiptView;
  person: { name: string | null; login: string; avatarUrl: string | null };
  initiallyOpen: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [toast, setToast] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2200);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', esc);
    ref.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus();
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const copy = async () => {
    await navigator.clipboard.writeText(plainText(receipt));
    setToast('Copied. Paste it into your review.');
    setOpen(false);
  };
  const download = () => {
    const blob = new Blob([toMarkdown(receipt, person)], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `receipts-${receipt.year}-${person.login}.md`;
    a.click();
    URL.revokeObjectURL(a.href);
    setToast('Downloaded as Markdown, with footnotes.');
    setOpen(false);
  };
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button className="btn" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        Export
      </button>
      {open && (
        <div className={s.menu} role="menu" aria-label="Export">
          <button role="menuitem" onClick={() => void copy()}>
            Copy to clipboard<small>Plain text for your review form</small>
          </button>
          <button role="menuitem" onClick={download}>
            Download Markdown<small>With a footnote for every receipt</small>
          </button>
          <button
            role="menuitem"
            onClick={() => {
              setOpen(false);
              setTimeout(() => window.print(), 50);
            }}
          >
            Print or save as PDF<small>Typeset as one long receipt</small>
          </button>
        </div>
      )}
      {toast && (
        <div className={s.toast} role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function ReceiptPage({ mode }: { mode: Mode }) {
  const year = useYear(mode);
  const q = useReceipt(mode);
  const gen = useGenerate(mode);
  const save = useSaveDraft(mode);
  const sound = useSound();
  const [editing, setEditing] = useState(false);
  const search = useSearch({ strict: false }) as { export?: number };
  const sample = mode === 'sample';

  if (q.isPending || year.isPending)
    return (
      <div className={`wrap ${s.layout}`}>
        <Writing />
      </div>
    );
  if (q.isError || year.isError)
    return <ErrorState error={q.error ?? year.error} retry={() => void q.refetch()} />;

  const receipt = gen.data?.receipt ?? q.data.receipt;
  const caps: Caps = gen.data?.caps ?? q.data.caps;
  const person = year.data.person;
  const key = `${mode}-${receipt?.generatedAt}`;
  const shouldPrint = !printedOnce.has(key);
  if (receipt) printedOnce.add(key);
  const genError = gen.error instanceof ApiError ? gen.error : null;

  return (
    <div className={`wrap ${s.layout}`}>
      <div className={s.head}>
        <div>
          <p className="eyebrow">{sample ? 'Sample · Sam Okafor' : 'Your Year Receipt'}</p>
          <h1 className={s.title} style={{ marginTop: '0.5rem' }}>
            {sample ? 'Sam’s year, with receipts' : 'Your year, with receipts'}
          </h1>
        </div>
        {receipt && (
          <div className={s.toolbar}>
            <button
              className="btn ghost small"
              aria-pressed={sound}
              onClick={() => setSound(!sound)}
              title="A soft printer sound while the receipt prints"
            >
              Sound {sound ? 'on' : 'off'}
            </button>
            <button className="btn ghost" aria-pressed={editing} onClick={() => setEditing(!editing)}>
              {editing ? 'Done editing' : 'Edit'}
            </button>
            {!sample && (
              <button
                className="btn ghost"
                disabled={!caps.allowed || gen.isPending}
                onClick={() => gen.mutate()}
                title={caps.allowed ? 'Write a fresh draft (one a day, three a year)' : caps.message}
              >
                {gen.isPending ? 'Writing…' : 'Write a fresh draft'}
              </button>
            )}
            <ExportMenu receipt={receipt} person={person} initiallyOpen={!!search.export} />
          </div>
        )}
      </div>

      <div>
        {gen.isPending ? (
          <Writing />
        ) : receipt ? (
          <>
            {editing && (
              <div className="notice" style={{ marginBottom: '1rem' }}>
                <span>
                  Change any line. Edited lines keep their receipts but are marked as yours, not re-checked.
                </span>
              </div>
            )}
            <Receipt
              receipt={receipt}
              person={person}
              sample={sample}
              print={shouldPrint}
              editing={editing}
              onDraftChange={(draft) => save.mutate({ year: receipt.year, draft })}
            />
          </>
        ) : (
          <div className={r.stage}>
            <div className={r.slot} aria-hidden />
            <div className={r.paper}>
              <div className={r.center}>
                <div className={r.brand}>Receipts</div>
                <div className={r.caps}>Ready to print</div>
              </div>
              <hr className={r.dash} />
              <p style={{ fontFamily: 'var(--sans)' }}>
                Your year is gathered and sorted. Shall we write it up?
              </p>
              <p
                style={{
                  fontFamily: 'var(--sans)',
                  marginTop: '0.6rem',
                  color: 'var(--r-muted)',
                  fontSize: '0.9rem',
                }}
              >
                Takes about twenty seconds. Every line will link to its proof. You get three fresh drafts a
                year, and can edit freely.
              </p>
              <p style={{ marginTop: '1.2rem' }}>
                <button className="btn" onClick={() => gen.mutate()} disabled={!caps.allowed}>
                  Write my Year Receipt
                </button>
              </p>
            </div>
          </div>
        )}
        {genError && (
          <div
            className="notice"
            data-tone={genError.code === 'capped' ? 'warn' : 'error'}
            role="alert"
            style={{ marginTop: '1rem' }}
          >
            <span>{genError.message}</span>
          </div>
        )}
        {receipt && (gen.data?.receipt.notice ?? receipt.notice) && (
          <div className="notice" data-tone="warn" role="status" style={{ marginTop: '1rem' }}>
            <span>{gen.data?.receipt.notice ?? receipt.notice}</span>
          </div>
        )}
      </div>

      <aside className={s.side} aria-label="About this receipt">
        {receipt && <Report report={receipt.report} writer={receipt.writer} model={receipt.model} />}
        {!sample && caps && (
          <p style={{ fontSize: '0.9rem', color: 'var(--muted)' }}>
            {caps.allowed
              ? `${caps.draftsLeftThisYear ?? 3} fresh draft${caps.draftsLeftThisYear === 1 ? '' : 's'} left this year.`
              : caps.message}
          </p>
        )}
        {receipt && <Playground receipt={receipt} />}
        {sample && (
          <div className={s.panel}>
            <h2>Want your own?</h2>
            <p style={{ marginBottom: '1rem', color: 'var(--ink-2)' }}>
              Connect GitHub, read-only. You’ll have yours in about a minute.
            </p>
            <Link to="/connect" className="btn">
              Connect GitHub
            </Link>
          </div>
        )}
      </aside>
    </div>
  );
}

export const SampleReceipt = () => <ReceiptPage mode="sample" />;
export const LiveReceipt = () => <ReceiptPage mode="live" />;
