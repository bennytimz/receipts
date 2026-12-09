import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import type { ReceiptView } from '../../shared/views.ts';
import { Playground } from './ReceiptPage.tsx';
import a from './Article.module.css';

function Box({
  x,
  y,
  w,
  h = 64,
  title,
  sub,
  tone,
}: {
  x: number;
  y: number;
  w: number;
  h?: number;
  title: string;
  sub?: string;
  tone?: 'db' | 'ai' | 'ok';
}) {
  const stroke =
    tone === 'db'
      ? 'var(--helped)'
      : tone === 'ai'
        ? 'var(--learned)'
        : tone === 'ok'
          ? 'var(--verified)'
          : 'var(--ink)';
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={8}
        fill="var(--paper-raised)"
        stroke={stroke}
        strokeWidth={tone ? 2 : 1.2}
      />
      <text x={x + 14} y={y + 26} fontFamily="var(--sans)" fontSize="15" fontWeight={600} fill="var(--ink)">
        {title}
      </text>
      {sub && (
        <text x={x + 14} y={y + 47} fontFamily="var(--mono)" fontSize="11.5" fill="var(--muted)">
          {sub}
        </text>
      )}
    </g>
  );
}

function Arrow({ d, label, lx, ly }: { d: string; label?: string; lx?: number; ly?: number }) {
  return (
    <g>
      <path d={d} fill="none" stroke="var(--ink)" strokeWidth={1.3} markerEnd="url(#arrow)" />
      {label && (
        <text x={lx} y={ly} fontFamily="var(--mono)" fontSize="11" fill="var(--muted)">
          {label}
        </text>
      )}
    </g>
  );
}

export function Diagram() {
  return (
    <svg className={a.diagram} viewBox="0 0 980 520" role="img" aria-labelledby="diag-title diag-desc">
      <title id="diag-title">Receipts architecture</title>
      <desc id="diag-desc">
        GitHub feeds a resumable sync on Netlify Server, which stores events in Netlify Database. An evidence
        pack built from the database goes to Netlify AI Gateway or the plain writer; the verifier checks every
        sentence against the database before the receipt is saved.
      </desc>
      <defs>
        <marker
          id="arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0 10 5 0 10z" fill="var(--ink)" />
        </marker>
      </defs>
      <Box x={20} y={40} w={190} title="GitHub" sub="GraphQL, read-only" />
      <Box x={280} y={40} w={250} title="Sync · Netlify Server" sub="pages, cursor, backoff, SSE" />
      <Arrow d="M210 72h66" label="contributions" lx={214} ly={62} />

      <rect
        x={250}
        y={150}
        width={480}
        height={190}
        rx={12}
        fill="none"
        stroke="var(--helped)"
        strokeDasharray="5 5"
      />
      <text x={268} y={176} fontFamily="var(--mono)" fontSize="12" fill="var(--helped)" letterSpacing="1">
        NETLIFY DATABASE · POSTGRES
      </text>
      <Box x={268} y={192} w={140} h={56} title="events" sub="upsert on source_id" tone="db" />
      <Box x={420} y={192} w={140} h={56} title="classifications" sub="rule · ai" tone="db" />
      <Box x={572} y={192} w={140} h={56} title="sync_runs" sub="cursor, resume" tone="db" />
      <Box x={268} y={262} w={140} h={56} title="receipts" sub="draft + report" tone="db" />
      <Box x={420} y={262} w={140} h={56} title="daily_checkins" sub="kept + notes" tone="db" />
      <Box x={572} y={262} w={140} h={56} title="usage_ledger" sub="drives the caps" tone="db" />
      <Arrow d="M405 104v84" label="idempotent writes" lx={412} ly={150} />

      <Box x={20} y={400} w={190} title="Evidence pack" sub="facts + items, with ids" />
      <Arrow d="M300 340 210 412" />
      <Box x={280} y={400} w={210} title="AI Gateway" sub="claude-haiku-5-5 · JSON" tone="ai" />
      <Box x={280} y={470} w={210} h={40} title="or the plain writer" />
      <Arrow d="M210 432h66" />
      <Box x={560} y={400} w={190} title="Verifier" sub="ids · counts · repos · dates" tone="ok" />
      <Arrow d="M490 432h66" label="sentences + claims" lx={494} ly={422} />
      <Box x={790} y={400} w={170} title="Your receipt" sub="every line cited" />
      <Arrow d="M750 432h36" />
      <Arrow d="M655 400V322" label="checks against" lx={662} ly={372} />
      <Box x={790} y={40} w={170} title="Caps + kill switch" sub="ledger · Blobs" tone="ai" />
      <Arrow d="M790 90 C 760 160 740 230 716 268" />
    </svg>
  );
}

const loadSample = () =>
  import('../sample/sample.json').then((m) => (m.default as unknown as { receipt: ReceiptView }).receipt);

export function Engineering() {
  const sample = useQuery({ queryKey: ['sample-receipt-eng'], queryFn: loadSample, staleTime: Infinity });
  return (
    <article className={`wrap ${a.article}`}>
      <p className="eyebrow">Engineering notes</p>
      <h1>How Receipts writes a year it can prove</h1>
      <p className={a.lede}>
        Receipts turns a year of GitHub activity into a self-review where every sentence links to its
        evidence. The interesting part isn’t the writing. It’s refusing to write anything that can’t be backed
        up, while staying inside a small, fixed budget.
      </p>
      <nav className={a.toc} aria-label="On this page">
        <strong>On this page</strong>
        <ol>
          <li>
            <a href="#architecture">Architecture</a>
          </li>
          <li>
            <a href="#data">Data model</a>
          </li>
          <li>
            <a href="#sync">Sync</a>
          </li>
          <li>
            <a href="#verify">The verification pipeline</a>
          </li>
          <li>
            <a href="#costs">Cost controls</a>
          </li>
          <li>
            <a href="#privacy">Privacy and security</a>
          </li>
          <li>
            <a href="#tradeoffs">Trade-offs</a>
          </li>
        </ol>
      </nav>

      <h2 id="architecture">Architecture</h2>
      <figure className={`${a.figure}`}>
        <Diagram />
        <figcaption>
          One Netlify Server process, one Postgres database, one model behind a gateway, and a verifier
          between the model and you.
        </figcaption>
      </figure>
      <p>
        The front end is a Vite, React and TypeScript single-page app, served from Netlify’s CDN. The API is a
        small <a href="https://hono.dev">Hono</a> app running on <strong>Netlify Server</strong>, which claims
        only <code>/api/*</code> and <code>/auth/*</code>. It’s a long-running process, so it can hold a sync
        job, stream its progress over Server-Sent Events, and keep a ten-minute cache of each signed-in year.
      </p>
      <p>
        <strong>Netlify Database</strong> is the core: every event, classification, receipt, check-in and sync
        cursor lives in Postgres, accessed through Drizzle ORM. Locally and in tests the same schema runs on
        PGlite, an embedded Postgres, so development never touches (or bills) the real database.
      </p>

      <h2 id="data">Data model</h2>
      <table className={`${a.table} ${a.plain}`}>
        <thead>
          <tr>
            <th>Table</th>
            <th>Holds</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              <code>users</code>
            </td>
            <td>GitHub id, login, name, avatar, time zone. Every other table cascades from here.</td>
          </tr>
          <tr>
            <td>
              <code>github_tokens</code>
            </td>
            <td>Access and refresh tokens, AES-256-GCM encrypted, with expiry.</td>
          </tr>
          <tr>
            <td>
              <code>repos</code>
            </td>
            <td>Owner, name, visibility, primary language. Unique per user.</td>
          </tr>
          <tr>
            <td>
              <code>events</code>
            </td>
            <td>
              Pull requests, reviews, issues, weekly commit batches and notes. A unique{' '}
              <code>(user_id, source_id)</code> makes imports idempotent.
            </td>
          </tr>
          <tr>
            <td>
              <code>classifications</code>
            </td>
            <td>Bucket, confidence, method (rule or AI) and a plain-English reason.</td>
          </tr>
          <tr>
            <td>
              <code>sync_runs</code>
            </td>
            <td>Status, counts, error, and the cursor that lets a run resume.</td>
          </tr>
          <tr>
            <td>
              <code>receipts</code>
            </td>
            <td>
              The verified draft with the evidence it cites, tokens, cost estimate, evidence hash,
              verification report.
            </td>
          </tr>
          <tr>
            <td>
              <code>daily_checkins</code>
            </td>
            <td>What you kept from yesterday, and your note (stored as an event, so it’s evidence too).</td>
          </tr>
          <tr>
            <td>
              <code>usage_ledger</code>
            </td>
            <td>Estimated credits for AI calls and database compute. The caps read it.</td>
          </tr>
        </tbody>
      </table>
      <p>
        Migrations are generated by drizzle-kit into Netlify’s migrations folder and applied by Netlify on
        deploy. A migration is never edited after it ships.
      </p>

      <h2 id="sync">Sync: resumable, idempotent, polite</h2>
      <p>
        One GitHub GraphQL <code>contributionsCollection</code> covers the year. The importer walks it in four
        phases (pull requests, reviews, issues, commits), fifty records a page. After every page it upserts
        events on <code>(user_id, source_id)</code> and saves <code>{'{ phase, after }'}</code> to{' '}
        <code>sync_runs</code>.
      </p>
      <ul>
        <li>
          <strong>Resume.</strong> If the process restarts mid-sync, the run is still <code>running</code>{' '}
          with its cursor; the next request picks up at that page. A test kills a sync after two pages and
          checks the resumed run never re-reads them.
        </li>
        <li>
          <strong>Idempotent.</strong> Importing the same year twice changes nothing. Commits are grouped per
          repository per week, with stable ids.
        </li>
        <li>
          <strong>Rate limits.</strong> The client reads <code>x-ratelimit-*</code> headers and GraphQL’s{' '}
          <code>rateLimit</code> cost, backs off with full jitter, and hands long waits back to the user as
          “we saved our place”.
        </li>
        <li>
          <strong>Streaming.</strong> Progress (“Found 184 pull requests · 61 reviews…”) is pushed over SSE as
          each page lands.
        </li>
      </ul>

      <h2 id="verify">The verification pipeline</h2>
      <p>
        This is the part we’re proudest of. Writing happens in five steps, and the model only ever sees step
        two.
      </p>
      <ol>
        <li>
          <strong>Evidence pack.</strong> Before any AI is involved, the server counts the year from the
          database (facts like <code>f-reviews = 61</code>) and picks the top items per bucket, each with a
          stable id like <code>h3</code>. Under 3,000 tokens; never code or diffs.
        </li>
        <li>
          <strong>Strict JSON.</strong> The model writes sections of sentences, each shaped as{' '}
          <code>{'{ text, evidence_ids[], claims: [{ type, value }] }'}</code>.
        </li>
        <li>
          <strong>Verify every sentence.</strong> Every cited id must exist and belong to you. Every number
          must equal a cited fact or a count from the cited records. Every repo, date and person must appear
          in what the sentence cites. Numbers, @people, month names and repo names found in the text but not
          declared are checked too.
        </li>
        <li>
          <strong>Cut and report.</strong> Failing sentences are removed and listed in the verification report
          with the reason (“the number 73 doesn’t match the records it cites”).
        </li>
        <li>
          <strong>Retry or fall back.</strong> If the JSON is invalid, or more than 30% of sentences fail, the
          model gets one corrective retry listing what failed. After that, the plain writer takes over.
        </li>
      </ol>
      <pre>
        <code>{`{ "text": "I reviewed 61 pull requests. That’s 61 times I made someone’s code better.",
  "evidence_ids": ["f-reviews"],
  "claims": [{ "type": "count", "value": 61 }] }          ✓ kept

{ "text": "I reviewed 73 pull requests across the whole company.",
  "evidence_ids": ["f-reviews"],
  "claims": [{ "type": "count", "value": 73 }] }          ✕ cut`}</code>
      </pre>
      <p>
        The verifier is plain TypeScript with no dependencies, so the same code runs on the server and right
        here. Try it against Sam’s sample year:
      </p>
      {sample.data ? (
        <Playground receipt={sample.data} />
      ) : (
        <div className="skeleton" style={{ height: 260 }} />
      )}
      <p style={{ marginTop: '1rem' }}>
        The <strong>plain writer</strong> is the fallback and a product in its own right: a template-and-rules
        writer that produces the same structure, cites the same evidence, and passes the same verifier. It
        costs nothing and is always available.
      </p>

      <h2 id="costs">Cost controls</h2>
      <p>
        Receipts runs on a small, shared budget, so every metered thing has a ceiling. The numbers come from
        Netlify’s published prices: AI Gateway bills 180 credits per US dollar of model usage, and Netlify
        Database bills 10 credits per compute-unit hour, including the five idle minutes before it sleeps.
      </p>
      <table className={a.table}>
        <thead>
          <tr>
            <th>Control</th>
            <th>Limit</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Model: claude-haiku-5-5 ($0.10 in, $0.50 out per 1M tokens)</td>
            <td>≈0.74 credits worst case per draft, retry included</td>
          </tr>
          <tr>
            <td>Drafts per person</td>
            <td>1 a day, 3 a year</td>
          </tr>
          <tr>
            <td>AI classification of unclear events</td>
            <td>1 batch per sync, titles only</td>
          </tr>
          <tr>
            <td>Global AI budget (from the usage ledger)</td>
            <td>1.2 a day, 2 total</td>
          </tr>
          <tr>
            <td>Database compute, metered from the outside</td>
            <td>4.5 credits, then “resting”</td>
          </tr>
          <tr>
            <td>Drafts cached by evidence hash</td>
            <td>never twice</td>
          </tr>
        </tbody>
      </table>
      <ul>
        <li>
          <strong>Kill switch.</strong> <code>AI_ENABLED=false</code> forces the plain writer. Because
          environment changes only reach a server on its next deploy, the same switch also lives in Netlify
          Blobs and is re-read every minute, so it flips with one command and no deploy.
        </li>
        <li>
          <strong>Sample year for free.</strong> Sam’s year, receipt and all, is built at build time. Viewing
          it never touches the database or the model.
        </li>
        <li>
          <strong>A database that sleeps.</strong> Idle connections close after five seconds; reads for a
          signed-in year are cached in memory; the meter writes its estimate to the ledger only while the
          database is already awake.
        </li>
        <li>
          <strong>Development costs nothing.</strong> PGlite and a recorded-fixture model locally; real AI
          calls are capped at 25 in total and logged.
        </li>
      </ul>

      <h2 id="privacy">Privacy and security</h2>
      <ul>
        <li>
          GitHub App with read-only permissions; OAuth with <code>state</code> and PKCE (S256).
        </li>
        <li>
          Tokens encrypted at rest with AES-256-GCM; the key lives only in the server environment; tokens
          never reach the browser.
        </li>
        <li>
          Signed, httpOnly, SameSite=Lax session cookies; a double-submit CSRF token plus an Origin check on
          every mutation.
        </li>
        <li>
          CSP, HSTS, nosniff, a strict referrer policy, and per-route rate limits on sign-in, sync and
          generation.
        </li>
        <li>Logs carry ids and counts only: never repository names, titles or tokens.</li>
        <li>
          “Delete everything” revokes the GitHub grant and deletes the user row; every table cascades from it.
          A test proves nothing of yours survives, and nobody else’s is touched.
        </li>
      </ul>

      <h2 id="tradeoffs">Trade-offs</h2>
      <ul>
        <li>
          <strong>Netlify Server over Functions.</strong> A long-running process makes streaming progress and
          in-process job state simple. The cost: in-memory state is per instance, so the server is pinned to
          one instance, and durable state (the cursor) lives in Postgres.
        </li>
        <li>
          <strong>Rules first, AI second.</strong> Rules sort most events for free and explain themselves.
          Only low-confidence titles go to the model, in one small batch.
        </li>
        <li>
          <strong>Strictness over fluency.</strong> The verifier will sometimes cut a sentence a human would
          accept. We’d rather a shorter, true receipt.
        </li>
        <li>
          <strong>Twelve months, not forever.</strong> GitHub’s contributions API covers a year at a time,
          which is exactly what a year-end review needs.
        </li>
        <li>
          <strong>Edits are trusted, and marked.</strong> You can rewrite any line. Edited lines keep their
          receipts and show a small mark, because they’re your words now, not ours.
        </li>
      </ul>
      <p style={{ marginTop: '2.4rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <Link to="/sample/receipt" className="btn">
          See a verified receipt
        </Link>
        <a className="btn ghost" href="https://github.com/bennytimz/receipts">
          Read the source
        </a>
      </p>
    </article>
  );
}
