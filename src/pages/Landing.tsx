import { Link } from '@tanstack/react-router';
import { useEffect, useState, type CSSProperties } from 'react';
import landing from '../sample/landing.json';
import { nf } from '../lib/format.ts';
import { reducedMotion } from '../lib/prefs.ts';
import { useCountUp } from '../lib/useCountUp.ts';
import r from '../components/Receipt.module.css';
import s from './Landing.module.css';

function Shield() {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
      <path d="M10 2.5 3.5 5v4.6c0 4 2.7 6.9 6.5 8 3.8-1.1 6.5-4 6.5-8V5Z" strokeLinejoin="round" />
      <path d="m7 10 2 2 4-4.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg className={r.check} viewBox="0 0 16 16" aria-hidden>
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

/** A real excerpt of Sam's receipt, printing as the page opens. */
function LiveReceipt() {
  const animate = !reducedMotion();
  const [done, setDone] = useState(!animate);
  const rows = landing.lines.length + 6;
  useEffect(() => {
    if (!animate) return;
    const t = setTimeout(() => setDone(true), 650 + rows * 95);
    return () => clearTimeout(t);
  }, [animate, rows]);
  const c = useCountUp(landing.totals.contributions, done, 1000);
  const v = useCountUp(landing.totals.reviews, done, 1000);
  const p = useCountUp(landing.totals.people, done, 1000);
  const i = (n: number) => ({ '--i': n }) as CSSProperties;
  return (
    <div className={`${r.stage} ${animate ? `${r.feed} ${r.printing}` : ''}`}>
      <div className={r.slot} aria-hidden />
      <div
        className={r.paper}
        role="img"
        aria-label={`A sample Year Receipt for ${landing.name}: ${landing.totals.contributions} contributions, ${landing.totals.reviews} reviews, ${landing.totals.people} people helped.`}
      >
        <div className={`${r.center} ${r.reveal}`} style={i(0)}>
          <div className={r.brand}>Receipts</div>
          <div className={r.caps}>Year in review · 2026</div>
        </div>
        <div className={`${r.center} ${r.caps} ${r.reveal}`} style={{ ...i(1), marginTop: '0.8rem' }}>
          {landing.name} · {landing.role}
        </div>
        <hr className={`${r.dash} ${r.reveal}`} style={i(2)} />
        {landing.lines.map((l, k) => (
          <p key={k} className={r.line} style={i(3 + k)}>
            <Check />
            {l.text}
            <span className={r.marker} aria-hidden style={{ cursor: 'default' }}>
              {k + 1}
            </span>
          </p>
        ))}
        <hr className={`${r.double} ${r.reveal}`} style={i(rows - 2)} />
        <div className={`${r.totals} ${r.reveal}`} style={i(rows - 2)}>
          <strong>{nf.format(c)}</strong> CONTRIBUTIONS · <strong>{v}</strong> REVIEWS · <strong>{p}</strong>{' '}
          PEOPLE HELPED
        </div>
        <hr className={`${r.double} ${r.reveal}`} style={i(rows - 2)} />
        <div className={r.center}>
          <span className={r.stampMark} style={i(rows - 1)}>
            Verified · 2026
          </span>
        </div>
      </div>
    </div>
  );
}

export function Landing() {
  return (
    <>
      <section className={`wrap ${s.hero}`}>
        <div>
          <p className="eyebrow">Year in review · 2026</p>
          <h1 className={s.title}>
            Forgot what you did this year? <em>Receipts remembers.</em>
          </h1>
          <p className={s.lede}>
            Connect GitHub and get your year written up, with proof for every line, ready for your review.
          </p>
          <div className={s.ctas}>
            <Link to="/sample" className="btn">
              See a sample year <span aria-hidden>→</span>
            </Link>
            <Link to="/connect" className="btn ghost">
              Connect GitHub
            </Link>
          </div>
          <p className={s.promise}>
            <Shield />
            <span>
              Read-only access. Private work stays yours. Delete everything, any time, in one click.
            </span>
          </p>
        </div>
        <div className={s.receiptCol}>
          <LiveReceipt />
          <p className={s.caption}>
            A real excerpt from Sam’s sample year. Every number is counted, every line is checked.{' '}
            <Link to="/sample/receipt">Read the whole receipt</Link>
          </p>
        </div>
      </section>

      <section className={`wrap ${s.section}`} aria-labelledby="how">
        <div className={s.sectionHead}>
          <h2 id="how" className={s.h2}>
            How it works
          </h2>
          <p className={s.sub}>Three steps, about a minute, and no blank document.</p>
        </div>
        <ol className={s.steps}>
          <li className={s.step}>
            <span className={s.stepNum}>01</span>
            <h3 className={s.stepTitle}>Connect GitHub</h3>
            <p>Read-only access, including the private repositories you choose. We can’t change a thing.</p>
          </li>
          <li className={s.step}>
            <span className={s.stepNum}>02</span>
            <h3 className={s.stepTitle}>We gather your year</h3>
            <p>
              Pull requests, reviews, issues and commits, sorted into four piles: what you built, fixed,
              helped with and learned.
            </p>
          </li>
          <li className={s.step}>
            <span className={s.stepNum}>03</span>
            <h3 className={s.stepTitle}>You get your receipt</h3>
            <p>
              A year-end review in your voice. Every line links to its proof, and anything we can’t prove is
              cut.
            </p>
          </li>
        </ol>
      </section>

      <section className={`wrap ${s.section}`} aria-labelledby="glue">
        <div className={s.glue}>
          <blockquote className={s.quote} id="glue">
            The work we forget first is the work that helped other people:{' '}
            <mark>the reviews, the fixes nobody asked for, the teammate we unblocked</mark>. Receipts counts
            it.
          </blockquote>
          <div className={s.statCard}>
            <div className={s.statNum}>{landing.totals.reviews}</div>
            <p style={{ marginTop: '0.8rem', fontSize: 'var(--step-1)', lineHeight: 1.4 }}>
              Sam reviewed {landing.totals.reviews} pull requests this year. That’s {landing.totals.reviews}{' '}
              times Sam made someone’s code better.
            </p>
            <p style={{ marginTop: '0.8rem' }}>
              <Link to="/why">Why “glue work” matters</Link>
            </p>
          </div>
        </div>
      </section>

      <section className={`wrap ${s.section}`} aria-labelledby="proof">
        <div className={s.sectionHead}>
          <h2 id="proof" className={s.h2}>
            No receipt, no claim.
          </h2>
          <p className={s.sub}>
            An AI drafts your review. Then our server checks every sentence against your records, and cuts
            what it can’t prove.
          </p>
        </div>
        <div className={s.cut}>
          <div className={`${s.cutLine} ${s.good}`}>
            I reviewed 61 pull requests. That’s 61 times I made someone’s code better.
            <span className={s.why}>✓ Kept: 61 matches the reviews in your records.</span>
          </div>
          <div className={`${s.cutLine} ${s.bad}`}>
            <s>I reviewed 73 pull requests across the whole company.</s>
            <span className={s.why}>✕ Cut: the number 73 doesn’t match the records it cites.</span>
          </div>
        </div>
        <p style={{ marginTop: '1.4rem' }}>
          <Link to="/engineering">How the verifier works</Link>
        </p>
      </section>

      <section className={`wrap ${s.section}`} aria-labelledby="privacy">
        <h2 id="privacy" className={`${s.h2}`} style={{ marginBottom: '2rem' }}>
          A short privacy promise
        </h2>
        <div className={s.privacy}>
          <div>
            <h3>Read-only</h3>
            <p>Receipts can read your activity. It can never write, push, comment or change settings.</p>
          </div>
          <div>
            <h3>Locked away</h3>
            <p>
              Your GitHub token is encrypted, never leaves our server, and private repo names never appear in
              our logs.
            </p>
          </div>
          <div>
            <h3>Yours to delete</h3>
            <p>One button deletes every row we hold about you, and disconnects GitHub.</p>
          </div>
        </div>
      </section>

      <section className={`wrap ${s.section}`}>
        <div className={s.closing}>
          <h2 className={s.h2}>Your year, with receipts.</h2>
          <div className={s.ctas} style={{ marginTop: 0 }}>
            <Link to="/sample" className="btn">
              See a sample year <span aria-hidden>→</span>
            </Link>
            <Link to="/connect" className="btn ghost">
              Connect GitHub
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
