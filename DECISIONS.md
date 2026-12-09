# Decisions

Each entry: what was decided, and why. Newest at the bottom of each section.

## Product

- **Four piles: Built, Fixed, Helped, Learned.** They map onto how people write self-reviews, and "Helped" makes
  glue work (reviews, unblocking, docs) countable. Reviews are grouped per person, so "you helped 9 people" is a
  fact, not a flourish.
- **First person, plain words.** The receipt reads as the user's own review ("I reviewed 61 pull requests"),
  so it can be pasted into a review form as is.
- **Every sentence cites evidence; anything unprovable is cut, visibly.** The verification report with
  struck-through claims is the product's signature, not a debug view.
- **Edits are trusted and marked, not re-verified.** It's the user's review. Edited lines keep their receipts and
  carry a small mark.
- **Sample year: Sam Okafor, platform engineer, fictional company "lumenhq".** Hand-written titles, generated
  around them deterministically: 259 events, 61 reviews, 9 people helped, Rust picked up in May. No real people.
- **Today's Receipt asks about yesterday.** "What did you do today" is hard at 9 a.m.; yesterday is done. Notes
  are stored as events so the receipt can cite them.
- **Twelve months, not calendar year.** GitHub's contributions API covers up to a year at a time.

## Stack

- **Vite + React (via Preact compat) + TypeScript strict, TanStack Router and Query, CSS modules.** Preact compat
  cut landing JS from 138 KB to 54 KB gzipped with no code changes. TanStack Query loads with the first data page.
- **Netlify Server (Hono) for `/api/*` and `/auth/*`.** A long-running process makes SSE progress and in-memory
  job state simple. Pinned to `scale.max: 1` so jobs, rate limits and caches stay coherent; durable state (the
  sync cursor) lives in Postgres.
- **Netlify Database + Drizzle; PGlite locally and in tests.** Same schema and migrations everywhere, zero cost
  locally. Migrations live in `netlify/database/migrations/` and are applied by Netlify on deploy.
- **`drizzle-orm/node-postgres` with our own `pg.Pool` (idle timeout 5 s)** rather than the `netlify-db` adapter,
  so every query can be metered and idle connections close quickly, letting the database sleep.
- **Zod at every boundary, but never in the browser.** Schemas for the AI boundary live in `shared/schema.ts`;
  the shared domain module has plain types only.
- **Only erasable TypeScript syntax** (`erasableSyntaxOnly`). Netlify Server runs sources with Node's type
  stripping, which rejects parameter properties and enums.
- **Self-hosted, subset fonts:** Newsreader (static instances), IBM Plex Sans and Mono. 88 KB in total, and only
  three files are preloaded.

## GitHub

- **GitHub App, not OAuth App.** Fine-grained, read-only permissions, and private repos only where the user
  installs it. Created through the App Manifest flow (`scripts/github-app-manifest.mjs`).
- **Permissions:** metadata, contents, pull requests, issues (all read) and emails (read). The manifest key for
  email is `emails`; `email_addresses` was rejected by GitHub.
- **No webhooks.** `hook_attributes.active: false`. Syncs are pulled on demand.
- **OAuth with state and PKCE (S256)**, the state and verifier in a signed, httpOnly, 10-minute cookie scoped to
  `/auth`. Expiring user tokens with refresh.
- **One GraphQL `contributionsCollection`, four phases, 50 per page, cursor saved after every page.** Resume is
  a property of the data, not of the process. Commits are grouped per repository per week (stable ids).
- **Rate limits:** read headers and GraphQL cost, back off with full jitter, and hand waits over a minute back to
  the user ("we saved our place").

## AI

- **Model: claude-haiku-5-5 through Netlify AI Gateway.** The cheapest model that reliably returns the strict JSON
  shape; at $0.10/$0.50 per 1M tokens a typical draft is about 0.16 credits.
- **Evidence pack with stable ids, under 8k tokens (about 3k in practice).** Titles, counts, dates and people.
  Never code, diffs or bodies.
- **Strict JSON sentences with declared claims** (`count`, `repo`, `date`, `person`). The verifier checks the
  declared claims and also scans the text for undeclared numbers, @people, months and repo names.
- **Retry once** (invalid JSON, or more than 30% of sentences cut) with the failures listed; then fall back to
  the plain writer. The plain writer passes the same verifier and is a full product, not an error state.
- **Unclear events only go to the model**, one batch per sync, titles only, and only while well inside budget.
- **Development uses a fixture provider** that replays recorded responses, or produces the plain draft plus one
  deliberately invented sentence so the cut path is always exercised.
- **The sample's AI draft was meant to be generated once, after the deploy**, and stored in Blobs (`sample-draft`)
  and `fixtures/sample-ai-receipt.json` (`scripts/sample-ai-draft.ts`). On Dec 9 the gateway refused it from the
  build machine: `403 free_direct_disabled`, "Direct AI Gateway access is not available on the free tier". Only
  code running on Netlify can call it. A production route for this would need a second production deploy, which
  the budget forbids, and the price of a CLI draft deploy is not documented. So the sample ships with the plain
  writer's draft, which passes the same verifier; the AI path is shown with real users' drafts and the
  verifier playground. The live server picks up a Blobs `sample-draft` at any time, with no deploy.

## Costs and safety

- See `COSTS.md` for the numbers. The short version: one deploy, AI capped at 2 credits in total, database
  metered and capped at 4.5 credits, the sample is static.
- **Kill switches in Netlify Blobs**, re-read every minute, because environment variables only reach the server
  on the next deploy. `aiEnabled: false` forces the plain writer; `dbEnabled: false` rests signed-in years
  without waking the database.
- **Per-user limits block; global limits degrade.** Past a person's limit the button rests. Past the global AI
  budget, everyone still gets a verified receipt from the plain writer.
- **Same evidence never pays twice.** Drafts are cached by a SHA-256 of the evidence pack, and an unchanged year
  returns its last draft before caps are even consulted.
- **The repository is not linked to Netlify.** Deploys are manual (`netlify deploy --prod --build`); CI only
  checks.

## Security and privacy

- Tokens encrypted at rest with AES-256-GCM (`TOKEN_KEY`), never sent to the browser.
- Sessions are HMAC-signed, httpOnly, SameSite=Lax cookies. CSRF: double-submit token plus an Origin check.
- **At most one `Set-Cookie` per response.** `netlify dev`'s proxy kept only the last of several, which lost the
  session at sign-in; rather than bet production on a proxy detail, sign-in sets only the session, and the CSRF
  cookie follows on the next API call. The OAuth cookie is left to expire (its state is single-use).
- Logs carry ids, counts and error kinds; never repository names, titles or tokens. Error messages (which can
  quote titles) are logged only under `netlify dev`.
- "Delete everything" revokes the GitHub grant and deletes the user row; every table cascades from it. Usage
  ledger rows keep their credit amounts but lose the user id, so the budget stays honest.

## Local development

- `netlify dev` routes every non-static path to Netlify Server, ignoring its `path` config and running before
  the SPA rewrites. The server therefore serves the app shell for SPA routes **only when `NETLIFY_DEV` is set**;
  in production the CDN serves them.
- `netlify dev` doesn't hot-reload Netlify Server: restart it after server changes.
- `npm run dev:mock` runs everything against a local Mock GitHub (checks PKCE and state like GitHub), PGlite in
  `.dev-data/mock` and the fixture model. Playwright e2e runs against it.

## Design

- **"Editorial tool, with a receipt as the signature."** Paper, ink and rules; serif headings; mono only on the
  receipt and for numbers. Colour is meaning: green is verified, red is cut, yellow is highlight.
- The receipt prints line by line, stamps checks, strikes cut claims, and has an optional printer sound (off by
  default). Reduced motion turns all of it into a plain fade.
- Proof opens in a popover on hover (pointer devices) or tap; a click pins a hover-opened popover.
- Mobile: bottom navigation for Year, Receipt and Today; Today's Receipt is designed phone-first.

## Pre-flight checklist (before the one production deploy)

- [ ] `netlify status` shows the linked site is **receipts-year** (id `96c11db2-…`), not once-around or
      moonlight-night. Abort otherwise.
- [ ] `netlify api getSite` for receipts-year shows **no repo and no build provider**.
- [ ] Production env vars set (secret, production context): `SESSION_SECRET`, `TOKEN_KEY` (fresh values, not the
      local ones), `GITHUB_CLIENT_SECRET`; plain: `GITHUB_APP_ID`, `GITHUB_APP_SLUG`, `GITHUB_CLIENT_ID`,
      `AI_ENABLED=true`, caps, `DB_CREDITS_CAP=4.5`.
- [ ] GitHub App callback URL is `https://receipts-year.netlify.app/auth/callback`; setup URL the same.
- [ ] `npm run typecheck && npm run lint && npm test && npm run build && npm run budget` all pass.
- [ ] `npm run e2e` passes against `npm run dev:mock`.
- [ ] Migration folder holds exactly the one checked-in migration.
- [ ] `netlify.toml` build command and publish dir are right; Netlify Server entry is `netlify/server/index.ts`.
- [ ] Nothing in `dist/` or the server bundle contains a secret (`grep` for the local key values).
- [ ] After the deploy: `/`, `/sample`, `/api/health` return 200 logged out; site visitor access is public.

## Smoke-test fix (9 Dec): real GitHub data

- **What failed.** The production sync stopped in the reviews phase with `bad_response`. GitHub answers with _partial_ data when a token can't see some nodes (a private repo, a deleted one): the node is `null` and an error names its path. We treated any error, and any null, as fatal. Separately, the commits query declared `$after` without using it, which GitHub rejects outright, so the sync would have stopped again at commits.
- **Now.** Errors whose paths sit inside a list (a node) keep the rest of the page; query-level errors still fail loudly. Every field GitHub documents as nullable is optional, and nodes that can't be used are skipped and counted (`skipped`), shown after the sync. Logs carry error types, Zod codes and index-free paths only, never names or titles.
- **Commits** are read in four Monday-aligned windows of ≤98 days, because GitHub caps one repository's commit days at 100 per page and has no cursor there. Incremental syncs start on a Monday, so a week's count is never overwritten by part of a week.
- **Classification.** A conventional-commit prefix (`feat:`, `fix:`, `docs:`, `chore:`…) is the author's own label, so it wins over words in the title ("retry" no longer makes a feature a fix).
- **Tests.** `tests/fixtures/github-real.json` is one live account's responses with names, titles, ids, URLs, logins and labels replaced (`scripts/capture-github.ts`); hand-built cases cover ghosts, deleted repos, nulled nodes and empty windows.
- **Verified locally against real GitHub with the App's user token** (no Netlify credits): full sync, Year page, plain-writer receipt (15/15 lines kept), copy and Markdown export, delete everything (every table empty).

## AI drafting switched off in production (9 Dec)

- **Cause.** The live gateway call answered 400 because the request sends `temperature: 0.4`, which Claude Haiku 5.5 rejects (it accepts only the default). The model id itself is on Netlify's allowed list. It never showed locally: local runs use fixture answers, and the free plan refuses gateway calls from outside Netlify.
- **Decision.** No further deploys and no credit purchase. The Blobs kill switch (`receipts/config` = `{"aiEnabled":false}`) is on, so every receipt comes from the plain writer, checked by the same verifier. Undo with `netlify blobs:delete receipts config` after a deploy that fixes the request.
- **The fix, not deployed:** drop `temperature`, send `thinking: {type: "disabled"}` (so thinking can't eat the 2,500-token limit), show plain-writer notes in a neutral tone, and log the gateway's status and error type.
- **What visitors see:** the sample year is untouched. Signed in, a fresh draft prints a fully verified plain receipt with an amber "writing elf is resting" note.
