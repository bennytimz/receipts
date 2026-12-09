# Costs

Receipts shares the `bennytimz` Netlify team (Free plan, 300 credits a month, hard limit) with two other
live sites. About **43 credits** are left until the reset on **Jan 2, 2027**. If the team runs out, every site on
it is paused, so Receipts must never be the reason.

**Receipts budget: one production deploy (15) plus at most 10 credits of usage = 25 credits.**
That leaves about 18 credits of headroom for the other two sites.

## Prices used

| Item                              | Price                                    | Source                    |
| --------------------------------- | ---------------------------------------- | ------------------------- |
| Production deploy                 | 15 credits                               | Netlify pricing (credits) |
| Deploy previews, branch deploys   | 0                                        | Netlify pricing (credits) |
| Bandwidth                         | 20 credits per GB                        | Netlify pricing (credits) |
| Web requests                      | 2 credits per 10,000                     | Netlify pricing (credits) |
| Netlify Database compute          | 10 credits per compute-unit hour, min 1  | Netlify Database docs     |
| Netlify Database idle tail        | 5 minutes awake (billed) before sleeping | Netlify Database docs     |
| AI Gateway                        | 180 credits per US dollar of model usage | AI Gateway docs           |
| claude-haiku-5-5 via AI Gateway   | $0.10 in, $0.50 out per 1M tokens        | AI Gateway pricing table  |
| Netlify Server compute            | 3 credits per GB-hour                    | Netlify Server docs       |
| Netlify Server, older accounts    | free until Jan 7, 2027                   | Netlify Server docs       |
| Blobs (kill switch, sample draft) | storage free at this size                | Netlify pricing (credits) |

So one AI draft costs:

- **typical** (3,000 tokens in, 1,200 out): (0.0003 + 0.0006) × 180 = **0.16 credits**
- **worst case** (8,000 in, 2,500 out, plus one retry): 2 × (0.0008 + 0.00125) × 180 = **0.74 credits**

One database wake (a sign-in, a sync and a draft, say 2 minutes of queries, then the 5-minute idle tail) costs
7/60 × 10 = **about 1.2 credits**; a short wake costs at least 5/60 × 10 = **0.83 credits**.

## Worst-case estimate (Dec 12 to Jan 2)

| Line                                                            | Worst case | Controlled by                                                                            |
| --------------------------------------------------------------- | ---------- | ---------------------------------------------------------------------------------------- |
| One production deploy                                           | 15.0       | Exactly one deploy (a second only for a production-breaking bug).                        |
| AI drafts and classification, all users                         | 2.0        | `CAP_AI_CREDITS_TOTAL=2` in the usage ledger; every draft reserves its worst case first. |
| Real AI calls from the build machine (sample draft, smoke test) | 1.5        | At most 4 calls, logged in `.dev-data/ai-calls.json` (hard ceiling 25).                  |
| Netlify Database compute (sign-ins, syncs, drafts)              | 4.5        | `DB_CREDITS_CAP=4.5`: the server meters awake time and answers "resting" past it.        |
| Migrations on deploy (one wake)                                 | 0.5        | One migration, applied once.                                                             |
| Bandwidth: first visit ≈ 143 KB, sample ≈ 90 KB more            | 1.2        | ≈ 3,000 visits of ≈ 200 KB = 0.6 GB. Static, compressed, fonts subset, assets cached.    |
| Web requests                                                    | 0.3        | ≈ 15,000 requests.                                                                       |
| Netlify Server compute (if not free)                            | 0          | Free for this account until Jan 7, 2027; `size: small`, `scale.max: 1`, scales to zero.  |
| **Usage total**                                                 | **10.0**   |                                                                                          |
| **Receipts total**                                              | **25.0**   | ≈ 18 credits left for once-around and moonlight-night.                                   |

## Caps, set from the table

| Cap                           | Value                                                                            | Where                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Drafts per person             | 1/day, 3/yr                                                                      | `CAP_USER_DRAFTS_PER_DAY`, `CAP_USER_DRAFTS_PER_YEAR`                   |
| AI credits, everyone, per day | 1.2                                                                              | `CAP_AI_CREDITS_PER_DAY` (about 3 typical drafts a day)                 |
| AI credits, everyone, total   | 2.0                                                                              | `CAP_AI_CREDITS_TOTAL` (about 7 typical drafts before the plain writer) |
| Database compute              | 4.5                                                                              | `DB_CREDITS_CAP` (about 4 to 5 signed-in sessions)                      |
| AI classification             | 1 batch per sync, only while well inside the budget                              | `mayClassify`                                                           |
| Same evidence, same draft     | never paid twice                                                                 | drafts are cached by evidence hash                                      |
| Kill switch                   | `AI_ENABLED=false`, or Blobs `config` → `{"aiEnabled":false}` (no deploy needed) | `server/runtime-config.ts`                                              |

Past any AI cap, people still get a verified receipt from the plain writer, at no cost. Past the database cap,
sign-in says Receipts is resting; the sample year, which never touches the database or the model, keeps working.

## What costs nothing

- The landing page, `/sample`, `/why` and `/engineering` are static. The sample year is computed at build time.
- Local development and tests: PGlite (embedded Postgres) and a fixture model. `npm run dev:mock` runs the whole
  signed-in journey against a local Mock GitHub.
- CI runs on GitHub Actions and never deploys. The repository is not linked to Netlify.

## If something goes wrong

1. Turn the AI off without a deploy: `netlify blobs:set receipts config '{"aiEnabled":false}'`.
2. Put the database to rest: `netlify blobs:set receipts config '{"aiEnabled":false,"dbEnabled":false}'`.
3. Check usage: Netlify team → Usage & billing. Compare with `select kind, sum(credits) from usage_ledger group by kind`.
