# Submission: Netlify Unwrapped, week 2

| Field        | Answer                                |
| ------------ | ------------------------------------- |
| Name         | Ayomide Oluwadare                     |
| Email        | oluwadare1803@gmail.com               |
| App          | Receipts                              |
| Theme        | Year in review                        |
| Primitive    | Netlify Database                      |
| Live URL     | https://receipts-year.netlify.app     |
| Netlify team | bennytimz                             |
| Code URL     | https://github.com/bennytimz/receipts |
| Test login   |                                       |
| X / Twitter  | @your-handle                          |
| LinkedIn     | linkedin.com/in/your-handle           |
| Bluesky      | @your-handle.bsky.social              |

No test login is needed. The sample year at https://receipts-year.netlify.app/sample shows everything
without signing in, and any GitHub account can connect read-only.

## What it is

Receipts turns a year of GitHub activity into a year-end review where every sentence comes with a
receipt. It imports 12 months of pull requests, reviews, issues and commits through a read-only GitHub
App, sorts them into Built, Fixed, Helped and Learned, and writes your Year Receipt. Tap any line to see
the records behind it. A server-side verifier checks every sentence and cuts anything the records don't
support. You can test it yourself on every receipt page with "Try to sneak one past": claim 90 reviews
and the line is cut, say the true 61 and it stays.

## How it uses the primitive

Netlify Database is the source of truth the whole app checks against. It stores your imported events,
their classifications, repos, the resumable sync's progress, encrypted GitHub tokens, daily check-ins,
every receipt with its verification report, and the usage ledger that the cost caps read. Nine tables in
all, with Drizzle migrations applied on deploy.

The verifier doesn't trust prose. It builds an evidence pack from the database (facts like
`f-reviews = 61`, each item with a stable id), and every sentence must cite ids that exist in the
database and belong to you. Every number, repo, date and person in the sentence must match those
records. Delete everything removes your rows from every table in one transaction (the usage ledger keeps
its cost entries, unlinked from you, so the caps still hold).

**AI drafting is wired in but switched off.** Drafting through Netlify AI Gateway sits behind the same
verifier, but a request bug (a `temperature` the model rejects) surfaced after the last deploy, so it
is turned off with a live kill switch in Netlify Blobs. Every receipt on the live site is written by the
plain writer and checked against Netlify Database. The landing page copy still mentions AI drafting.
That copy describes the design, not what runs today.

## Videos

- YouTube (2:40): `video/out/receipts-youtube.mp4`
- X (30 s): `video/out/receipts-x-30s.mp4`
- Primitive diagram: `submission/primitive.png`
