# Receipts

**Your year, with proof.** Receipts reads a year of your GitHub activity, sorts it into four piles
(Built, Fixed, Helped, Learned) and writes your year-end review. Every sentence carries a receipt: the
exact records that back it up. A verifier on the server checks each line against your records in Netlify
Database and cuts anything it can't prove.

**Live:** https://receipts-year.netlify.app · **Sample year, no sign-in:**
https://receipts-year.netlify.app/sample

![Try to sneak one past: the verifier cuts "I reviewed 90 pull requests" and keeps "I reviewed 61"](docs/sneak-one-past.gif)

_Try to sneak one past, on every receipt page: claim 90 reviews and the verifier cuts the line, because
the number doesn't match the record it cites. Say the true 61 and it stays._

Built for Netlify Unwrapped, week 2: Year in review.

## What it does

- **Read-only GitHub import.** A GitHub App with read-only access imports 12 months of pull requests,
  reviews, issues and commits. The sync is resumable: if GitHub fails mid-way it saves its place, and records
  it can't read (a deleted repository, a hidden node) are skipped and counted, not fatal.
- **Four piles.** Rules sort every event into Built, Fixed, Helped or Learned, with a plain-English
  reason. Conventional-commit prefixes (`feat:`, `fix:`, `docs:`) are trusted first.
- **Year Receipt.** A review written only from your evidence. Every sentence links to the records it
  cites, and a verification report shows what was checked and what was cut.
- **Today's Receipt.** A daily check-in of what you kept from the day.
- **Export.** Copy as plain text, download Markdown with a footnote per receipt, or print to PDF.
- **Privacy.** A page listing exactly what's stored, with row counts, plus disconnect and a delete-everything
  button that removes your rows from every table in one transaction (usage-ledger cost entries stay,
  unlinked from you, so the caps hold).

## Who writes the receipt today

Every receipt on the live site is written by the **plain writer** (`shared/writer.ts`): templates filled
only from your evidence pack. It goes through the same verifier as anything else.

AI drafting through **Netlify AI Gateway** (`server/ai/drafter.ts`, `server/ai/provider.ts`) is designed
and wired in behind the same verifier: strict JSON, every sentence verified, one corrective retry, then
the plain writer. **It is switched off in production.** The live gateway call answered 400 because the
request sends a `temperature` the chosen model doesn't accept. The fix needs a deploy, and the project has
no deploys left in its budget, so the kill switch stays on (see [DECISIONS.md](DECISIONS.md)). Some page
copy, such as the landing page, still describes AI drafting.

## How the verifier works

`shared/verify.ts` (`verifyDraft`) runs on the server for every draft, and in your browser for the
"Try to sneak one past" playground.

1. **Evidence pack** (`shared/evidence.ts`, `buildPack`): the server counts your year from the database
   into facts (`f-reviews = 61`) and top items per pile, each with a stable id.
2. **Sentences cite evidence.** Each sentence is `{ text, evidence_ids[], claims[] }`.
3. **Verify every sentence.** Cited ids must exist and belong to you; every number must equal a cited fact
   or a count from the cited records; every repo, date and person must appear in what the sentence cites.
   Numbers, @people, months and repo names found in the text but not declared are checked too.
4. **Cut and report.** Failing sentences are removed and listed with the reason.

## Built on Netlify

- **Netlify Database** (Postgres) holds everything: `users`, `github_tokens` (encrypted with AES-256-GCM),
  `repos`, `events`, `classifications`, `receipts` (draft plus verification report), `daily_checkins`,
  `sync_runs` and `usage_ledger`. The schema is in `server/db/schema.ts` (Drizzle), and migrations are in
  `netlify/database/migrations/`. Locally the same schema runs on PGlite.
- **Netlify Server** (`netlify/server/index.ts` → `server/app.ts`, Hono) serves the API, OAuth and the
  resumable sync over server-sent events.
- **Netlify Blobs** holds the runtime kill switches, re-read every minute:
  `netlify blobs:set receipts config '{"aiEnabled":false}'`.
- **Netlify AI Gateway:** wired in, switched off (see above).

Read the long version at [/engineering](https://receipts-year.netlify.app/engineering). Costs and caps are
in [COSTS.md](COSTS.md), and every decision is in [DECISIONS.md](DECISIONS.md).

## Run it locally

Needs Node 24+. Local development costs nothing: PGlite stands in for Netlify Database, recorded fixture
answers stand in for the AI, and a mock GitHub stands in for the real one.

```sh
npm install
cp .env.example .env          # fill SESSION_SECRET and TOKEN_KEY (32 random bytes, base64)
npm run build                 # builds the sample year, then the app
npm run dev:mock -- --fresh   # mock GitHub on :8890 + netlify dev on http://localhost:8888
```

Sign in as the mock user "Sam Okafor" at http://localhost:8888. To match production, where AI drafting
is off, run `AI_ENABLED=false npm run dev:mock -- --fresh`.

| Command               | What it does                                                  |
| --------------------- | ------------------------------------------------------------- |
| `npm run typecheck`   | TypeScript, strict                                            |
| `npm run lint`        | ESLint                                                        |
| `npm test`            | Vitest: verifier, classifier, caps, crypto, database, GitHub  |
| `npm run e2e`         | Playwright against `dev:mock` (starts it if it isn't running) |
| `npm run budget`      | First visit under 400 KB, landing JS under 90 KB gzipped      |
| `npm run db:generate` | Drizzle migrations from `server/db/schema.ts`                 |

The GitHub tests replay anonymised real responses from `tests/fixtures/github-real.json`
(`scripts/capture-github.ts` records them, replacing names, titles, ids, URLs, logins and labels).

## Project layout

```
src/            React (Preact compat) app: pages, components, TanStack Router and Query
shared/         Code used on both sides: classify, evidence, verify, writer, caps
server/         Hono app, GitHub sync, database client and store, AI drafter (off)
netlify/        Netlify Server entry and database migrations
scripts/        Sample year, mock GitHub, budget, screenshots, video footage
e2e/, tests/    Playwright and Vitest
video/          Remotion edit, narration and mix for the demo videos
```

## Videos

Made with Remotion and edge-tts from local footage recorded with AI switched off, matching production
(`scripts/footage.mjs`, `video/voice.py`, `video/mix.py`). The rendered files aren't committed:
`video/out/receipts-youtube.mp4` (2:40) and `video/out/receipts-x-30s.mp4` (30 s).
