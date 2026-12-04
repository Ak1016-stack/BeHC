# Market Cards Study

A non-commercial class research project on how people weigh news against prediction-market odds when both appear in a social-media-style slideshow ("market cards").

Participants swipe through a set of slides (news posts and market screenshots), then estimate the chance of an outcome. New sessions use two conditions:

| Condition | Shows |
| --- | --- |
| `full` | intro + news + market (news first or market first, randomized) |
| `news_only` | intro + news |

Saved sessions from the earlier three-condition pilot keep their original plan,
including any `market_only` assignments. Their answers and pending retries remain
compatible with the collector. New assignments and previews offer only the two
conditions above. Each participant sees every selected event in a shuffled order;
the two conditions alternate with a randomized starting condition. Six events
therefore give each participant three news-only and three full events.

Preview pages record nothing. The small-pilot mode saves responses into a separate
private Google Sheet through Apps Script, without participant accounts. The Google
collector is authorized and deployed, and its endpoint is configured in
`public/pilot-config.json`. Participants need the complete invitation link, including
its private fragment; the invitation key is not in this repository.
See [the pilot setup and limits](apps-script/README.md).

## Participant collection release

The participant release for 6 December 2026 uses the six selected events and the
`behc-approved-0cac6b71f096` content snapshot. Each participant receives three
news-only events and three news-plus-Kalshi events in shuffled event order, then
the optional survey. The final config pins the content hash and uses a fresh
`behc-study-2026-12-06` browser-storage namespace; pilot progress is kept separately.
Old `test_run` invitations are retired in production mode. Use the final shared
invitation without a test-run query to recruit participants.

The collector pins the same content hash, version, six event IDs and two-condition
allocation. A private pilot archive precedes clearing the response tabs and their
row-reservation ledger. The owner maintenance reset refuses to wipe the final
collection a second time. [Preparation procedure](apps-script/README.md#final-collection-preparation).
The existing cutoff remains 9 December 2026 at 00:00 UTC (04:00 Dubai).

## Independent architecture review

The repository contains the frontend, collector source, content release tooling,
tests and deployment workflows. Audit the deployed Apps Script project's settings,
Script Properties and active deployment separately, alongside the shared content
Sheet and private response Sheet. Those Google resources require their own access;
GitHub collaborator access does not grant it.

| Component | Entry points |
| --- | --- |
| Assignments and exact slide exposure | [`src/data.js`](src/data.js), [`src/releases.js`](src/releases.js) |
| Consent, saved progress, answer retries and survey | [`src/pilot.js`](src/pilot.js), [`PilotSession.jsx`](src/components/PilotSession.jsx) |
| Slide timing and summary calculations | [`src/slide-timer.js`](src/slide-timer.js), [`src/viewing-summary.js`](src/viewing-summary.js), [`Carousel.jsx`](src/components/Carousel.jsx) |
| Validation, row reservations, deduplication and Sheets writes | [`apps-script/Code.gs`](apps-script/Code.gs), [collector documentation](apps-script/README.md) |
| Sheet selection, frozen releases and publication | [`scripts/content-lib.mjs`](scripts/content-lib.mjs), [`scripts/export.mjs`](scripts/export.mjs), [workflows](.github/workflows) |
| Regression checks | [`tests/`](tests/), `npm test`, `npm run validate:releases`, `npm run build` |

Propose frontend, collector and cosmetic changes through feature branches and PRs
to this fork. Merging frontend changes deploys GitHub Pages. Merging collector
source does **not** update the Google deployment: after review, publish a new
Apps Script version through the existing deployment to retain its endpoint.
Test collector changes against a separate project and response Sheet. Script
Properties are shared runtime state, and editing response rows acts on live data;
neither is protected by a GitHub PR. Use filter views or an analysis copy rather
than sorting, inserting or deleting collector rows. Keep invitation keys, property
values and participant records out of commits and public audit reports.

## How it fits together

This fork hosts the collecting pilot. Armaan’s repository remains the independent
preview baseline. Pull useful changes from Armaan into this fork; do not push pilot
code or response configuration upstream.

1. Author events in the [shared content Sheet](https://docs.google.com/spreadsheets/d/1seqmtg6GO1451-OnxkHJHwiwEuGk5pUrtP_mkNQQD88/edit), using `Sets` and `Slides`.
2. In `Sets`, set **`pilot_approved=TRUE`** for the events approved for this fork.
   Blank/FALSE means draft. Set **`active=FALSE`** to exclude an approved event;
   choose the final six by keeping only those six active. Our fork requires both
   approval and active status; `active` also controls Armaan’s existing export.
   Our four market images use public immutable
   URLs that both apps can display, without copying collecting code upstream. Approve 1–24 events total;
   each participant sees all active, approved events in randomized conditions/order.
3. Add referenced images to this fork’s `public/images/` before syncing. To share
   an image with Armaan’s app, use its published `https://ak1016-stack.github.io/BeHC/images/releases/<sha256>.<extension>`
   URL in the Sheet. This fork verifies and resolves its own immutable URLs locally.
   Other remote images must first be saved locally.
4. In **this fork’s Actions → Sync from Sheet → Run workflow**, prepare a release.
   The workflow validates only active, approved events, copies their images to immutable
   paths, tests collection compatibility and creates `content/approved-sheet`.
   Its run summary includes the exact commit and a no-save candidate preview.
5. Review the preview. Publish through **Actions → Publish approved content** with
   that full reviewed commit SHA, or merge the content PR when GitHub permits the
   workflow to create one. Publication refuses stale candidates or code changes.
   No repository permission expansion or personal token is required.
6. New participants receive the published release. Existing participants resume
   their archived release with the same pending answers, assignment and content
   hash. Older snapshots and referenced images must remain in the repository.

Locally, `npm run export:approved` reads `templates/*.csv`. Set `SETS_CSV` and
`SLIDES_CSV` to the shared CSV URLs to use live authoring data. The output is a
versioned snapshot, not a runtime spreadsheet connection. `true_outcome` is never
published. Run `npm test`, `npm run validate:releases` and `npm run build` before
publishing. A missing approval column, missing approved image or more than 24
approved events stops the export without replacing the live snapshot.

The current pilot cutoff remains **9 December 2026, 00:00 UTC**. Extending
recruitment requires updating both `public/pilot-config.json` and the collector’s
`CLOSES_AT` Script Property. Changing approved events does not extend recruitment.

## Schema

**Sets** (one row per set): `set_id`, `title`, `intro_text`, `question_text`, `target_option`, `domain`, `true_outcome` (analysis only, never published), `active`, `pilot_approved` (this fork only)

**Slides** (one row per slide): `slide_id`, `set_id`, `slide_order`, `is_market`, `author_name`, `handle`, `outlet`, `body_text`, `image_url`, `source_url`, `shown_probability`, `as_of`, `is_synthetic`

- A set may have several market slides; the first by `slide_order` is the main market the question refers to, and it needs `shown_probability`.
- Non-market slides show whichever fields are filled.
- Real content must be quoted verbatim with a `source_url`. Sample content uses fictional names and is marked `is_synthetic = TRUE`; it shows a SAMPLE badge and is blocked from production builds.

## What is collected per set

One answer screen after each carousel: the estimate (0–100% slider, handle hidden until deliberate interaction), then familiarity on a 1–5 star scale (1 = nothing, 5 = a lot; tap to choose, then use Save and continue), asked retrospectively ("Before seeing these slides, how much did you know about this?"). Confidence is not asked. The following behavioral measures are recorded directly and should not be treated as validated confidence scores:

- time to first touch and time to submit on the answer screen
- slider adjustments after the first touch, total distance moved, direction reversals
- time on each slide, back swipes, market-image enlargements, and the slide on screen when continuing

## Pages

- `/` — gallery of all sets with links to every condition
- `?preview=SET_ID&condition=full|news_only&order=news_first|market_first` — one set in one condition
- `?session=preview&seed=N` — a whole participant session with randomized order and conditions, not recorded

## Local development

```
npm install
npm run dev
```

## Responsible use

- No money, prizes, betting or links to trading are part of the study.
- Market screenshots and news quotes are shown for non-commercial research, with sources.
- Participant responses are never committed to this repository.


For a group test, the Sync from Sheet workflow has a `team_test` option. This
permits missing source links but labels the snapshot `behc-team-test-*`; normal
publishing continues to require sources. Filter test content versions out of the
main analysis. A link with `?test_run=<new-run-id>` starts a separate local test
session without erasing any earlier session or answers. Reopening that same run
retains its progress. The collector supports up to 24 events per assignment.
