# Spreadsheet-backed pilot

This is the small, known-participant version of the study. The frontend keeps its
current React/Vite hosting; Apps Script writes to a **separate private Google Sheet**.
Participants do not need accounts or edit/view access to that Sheet. It can be
downloaded as Excel for analysis. Never collect responses in the public content Sheet.

## Final collection preparation

The 6 December participant cohort is pinned to the reviewed, non-test release
`behc-approved-0cac6b71f096` and the content hash in `public/pilot-config.json`.
`COLLECTION_CONTENT_SHA256`, `COLLECTION_DATA_VERSION` and `COLLECTION_EVENT_IDS`
must match that release. The final server gate accepts the six selected events,
three `full` and three `news_only`; old pilot-version writes are rejected.
Production browser sessions use `behc-study-2026-12-06` rather than pilot storage.

Owner-only functions in `Code.gs` support the one-time, explicitly authorized
pilot cleanup. They are not HTTP routes:

1. Run `pauseFinalCollection()` to stop new submissions. Existing rows remain.
2. Publish the reviewed collector version through the same deployment and publish
   the approved frontend/content release. `configureFinalVerification()` permits
   prelaunch checks against the final release before cleanup.
3. After those checks, run `pauseFinalCollection()` again. Wait seven minutes for
   earlier executions to finish. Do not collect participant answers during this window.
4. Run `backupPilotForFinalCollection()`. It copies both tabs into a new private
   spreadsheet, verifies every copied value, and archives the collector properties
   (including private configuration and receipts). Keep this archive private.
5. Verify the archive's private sharing and row counts. Run
   `resetForFinalCollection()` only after that check. It refuses changed backups,
   changed pilot rows/receipts, wrong headers or an unpaused collector. It preserves
   headers and capacity, clears data cells, removes old filters, resets reservations
   and opens the pinned participant release. An interrupted reset stays closed and
   can resume; a completed reset cannot wipe newly collected records on a rerun.
6. Run `finalCollectionStatus()` and verify headers-only response tabs, row counters
   at 2, zero reservations, production mode and acceptance enabled. Use read-only
   checks after cleanup so the participant dataset starts empty.

The archive URL and operational evidence belong in the private handoff, never in
this public repository. The public health response reports readiness, collection
mode and the pinned content hash without revealing rows, invitation keys or ledger
values. The collection deadline remains 9 December at 00:00 UTC (04:00 Dubai).

## Current status

The Google collector is authorized and deployed; the response workbook was verified
as private to its owner. Its `/exec` URL is configured in `public/pilot-config.json`.
The invitation key remains in private Script Properties and in the invitation link.

Collector contention, migration and frontend retry tests pass, and the frontend builds with the GitHub Pages base
path. A local browser test with a mocked collector passed midpoint entry, failed-save
retry, refresh recovery with the identical submission, all four events, survey
decline, and completion without resubmission. A real anonymous API smoke test then
saved four event answers plus one survey, confirmed retry deduplication, rejected an
invalid invitation and verified `Access-Control-Allow-Origin: *` on both Google
response hops. Those artificial records have `client_build=deployment-smoke-test`;
exclude that marker from analysis. They are not participant observations.

Keep content frozen during recruitment. The online authoring Sheet is independent
of these private response tabs; only run content sync when intentionally publishing
the next content release, using the prepared current-event workbook/templates.

## Recreating or updating the deployment

1. Place `Code.gs` in the owner's Apps Script project. Run `setupPilot()` once.
   Google will request authorization to create/access Sheets. It creates a new
   private spreadsheet and the `Responses` and `Survey` tabs automatically.
2. Run `preparePilotV2()` to initialize row reservations. For an existing v1
   deployment, first update that same deployment to a new version (preserving
   its URL), let all v1 executions finish, then run `preparePilotV2()`. Until
   preparation completes, v2 returns a retryable maintenance response. This
   function indexes existing rows without changing them and is safe to rerun.
   Do not sort, insert, move or delete rows in the response tabs during collection;
   use a separate analysis copy or filter views. Stable row positions are required.
3. Deploy as a Web app, executing as the owner, accessible to **Anyone**. This
   exposes a submission endpoint, not the spreadsheet or a response-reading API.
   A Workspace administrator may disallow anonymous Apps Script web apps.
4. Put the deployment's `/exec` URL into `public/pilot-config.json`. Keep the
   Script Properties' `INVITE_KEY` out of source control and public config.
5. Share the hosted frontend URL with `#study=INVITE_KEY` appended, only with the
   intended pilot participants. The invitation is a bearer write capability;
   anyone who receives/forwards it can submit. It never permits reading responses.
6. Test one complete session in a fresh browser: confirm four Responses rows and
   one Survey row in the private Sheet. Test a lost acknowledgement and retry.
   Confirm ContentService redirects work in the actual deployed browser/CORS path.
   Do not use `fetch(..., {mode:'no-cors'})`: its opaque result cannot confirm a save.

The owner may need to approve Google's permission screen. Coding and deployment
can be handled by the implementer, but authorization cannot be promised away.

## What is recorded

`Responses`: one row per participant/event, with random participant ID, unique
submission ID, server timestamp, content version and SHA-256, build identifier,
event ID, condition, block order, event position, assigned and entered slide IDs,
probability, familiarity, timing/slider metrics, interaction events, full assignment
plan and consent version/time. Blank block order means a single-source condition.

`Survey`: one row per participant, with submission/version/consent metadata, explicit
submitted/declined status and optional age band, gender, nationality, residence,
education, field, English comfort, news frequency, market experience and numerical
comfort. No name or email is requested. Blank item = skipped; Prefer not to answer
is retained as a distinct answer. Survey decline still completes the study.

## Basic protections and limits

- Response spreadsheet stays private; the endpoint has no response-reading route.
- An unguessable shared invitation is required; no Google credentials are shipped.
- Server validates sizes, types, ranges, assignment consistency and allowed options.
- Spreadsheet-formula text is escaped. A short ScriptLock reserves a unique row
  in Script Properties. All normal Sheets reads/writes happen outside that lock.
  Overlapping identical requests write the same values to the same row; confirmed
  retries return immediately. Conflicting repeats are rejected. A stalled Sheets
  request cannot block other participants from reserving rows.
- The browser retries transient saves with bounded backoff and the identical
  submission ID/payload. It advances only after a matching acknowledgement.
  A failed save remains available for manual retry after refresh.
- Answers are locally persisted before sending. The next event appears only after
  a matching server acknowledgement. Refresh retains pending answers and events.
- One completed session is remembered in the same browser. Clearing storage or
  changing browsers can permit another participation; this does not verify identity.
- Assignment/conditions come from the frontend in this pilot. It is not a
  tamper-resistant experiment, a bot-resistant public service, or guaranteed
  one-person-one-submission. This matches a small trusted recruitment group.
- Apps Script/Sheets quotas apply. The collector caps the receipt ledger at
  1,000 answer/survey records total (about 200 complete four-event sessions),
  reserving headroom below the Script Properties storage quota. Both tabs are
  preallocated to `MAX_ROWS` (10,000 by default). Do not delete receipt properties
  or reset counters during collection. This is a small-pilot design; use a database
  before expanding it. The invitation does not prevent quota exhaustion if abused.
- Set Script Property `ACCEPTING=false` to close collection. Rotate `INVITE_KEY`
  if the link leaks. Do not rotate it during an active participant session.
- Raw optional survey answers remain on the participant's device while unfinished;
  drafts are cleared on completion. Decide retention/access policy before recruiting.

The supplied current event release includes the **9 December 2026 Fed decision**.
The client config and collector's `CLOSES_AT` stop new forecasts at 9 December
00:00 UTC, allowing survey completion/retry acknowledgements for saved answers.
Close recruitment by 8 December UTC and replace that event for later recruitment.
Update both deadlines when publishing a replacement content release.
Keep the frozen content JSON and market assets with the code commit used for the
pilot; do not change them while participants are mid-session.

Use `?researcher=preview` for the gallery and existing preview links for no-save
testing. These controls are deliberately not an authentication boundary in the pilot.
After activation, the plain participant URL shows consent instead of the gallery.

## Development

`npm test` runs collector unit tests. `npm run build` checks the app build.
The broader database/authentication proposal remains a later upgrade, not a
dependency for this pilot.

## Publishing content from the shared Sheet

This fork requires `pilot_approved=TRUE` and an active event in the authoring
Sheet's Sets tab. Set `active=FALSE` to exclude an approved event, then sync and
publish the selected events. The active flag also controls Armaan's export. Shared immutable image URLs
allow both apps to use the four pilot market images without copying code upstream.
This fork resolves those URLs to verified local immutable files during export.

Run **Sync from Sheet** in Ak1016-stack/BeHC. Review the candidate preview and full
commit SHA in the run summary, then run **Publish approved content** with that SHA.
The publish workflow accepts only the latest content-only candidate, reruns checks,
and deploys this fork. Draft edits never publish automatically. If automatic PR
creation is disabled in GitHub, the workflow-based publish path still works without
changing repository security settings or adding a token.

The app loads a saved participant's original `data/releases/<content-sha>.json`.
Archived snapshots and their images are immutable and checked before deployments.
A content update does not reset participation, change pending submission IDs or
rewrite saved responses. Content/build hashes in response rows identify the release
and code seen by each participant. The collector and its private spreadsheet do not
need redeployment for ordinary approved content changes (maximum 24 events).
The existing December 9 cutoff still applies until both deadline settings change.

New participant assignments use `news_only` or `full` (news plus Kalshi), balanced
within each session. The existing `condition` column records which was shown.
Saved three-condition sessions and pending requests keep their original plan;
the collector still accepts their legacy `market_only` answers and surveys.


For a group test, the Sync from Sheet workflow has a `team_test` option. This
permits missing source links but labels the snapshot `behc-team-test-*`; normal
publishing continues to require sources. Filter test content versions out of the
main analysis. A link with `?test_run=<new-run-id>` starts a separate local test
session without erasing any earlier session or answers. Reopening that same run
retains its progress. The collector supports up to 24 events per assignment.

## Slide viewing times

The original first 25 response columns remain in place. New answer rows append:

| Column | Value |
| --- | --- |
| `viewing_timing_version` | Summary schema, currently `viewing-v1` |
| `viewing_timing_method` | `foreground-v1`, `legacy-elapsed-v1`, `mixed` or `unavailable` |
| `total_slide_view_ms` | Total measured time across assigned slides, including introduction |
| `news_slide_view_ms` | Time on news/post slides |
| `market_slide_view_ms` | Time on prediction-market slides |
| `intro_slide_view_ms` | Time on the introduction |
| `per_slide_view_json` | One entry per assigned slide: ID, kind, durations and visit count |
| `slide_view_visits` | Total visits; returning to a slide adds a visit |
| `viewing_timing_status` | `complete`, `partial`, `legacy` or `unavailable` |

Durations are integer milliseconds; divide by 1,000 for seconds. New timers measure
selected-slide time while the tab is visible and its window focused. Both swiping
and arrow navigation count. Time with an enlarged market image remains allocated
to its slide. Hidden/unfocused time and the later answer screen are excluded.
Pausing and returning to the same slide does not create a new visit.

Five-second checkpoints replace the active segment in local progress. Refresh and
ordinary navigation flush the current segment. An abrupt browser/OS termination
can lose the last checkpoint interval; an unclosed checkpoint is labeled partial.
A compact summary retains totals if detailed raw events exceed the upload budget.
This measures exposure time, not verified attention or reading.

Rollout: run `prepareViewingMetrics()` as owner before updating the existing web
app deployment. Then run `backfillViewingMetrics()` to summarize existing rows.
Backfill fills only missing timing summaries and preserves original answers,
submission IDs and payload fingerprints. Earlier logs cannot reveal hidden-tab
time retroactively: their totals are explicitly labeled `legacy-elapsed-v1`.
Records without usable logs have blank totals, rather than invented zero times.
Do not compare legacy elapsed time with new foreground time without accounting for
`viewing_timing_method` and `viewing_timing_status`.

The browser and collector share the same summary implementation. After changing
`src/viewing-summary.js`, run `node scripts/sync-viewing-summary.mjs`; a parity test
checks the generated Apps Script block before deployment.

Survey rows also append whole-session totals for the same participant and content
version: `total_slide_view_ms`, news/market/introduction totals, timing method,
`timed_event_count` and timing status. These totals sum the already-saved event
answers; the survey itself is excluded. This gives both per-event and overall
viewing time without requiring the analyst to parse the raw interaction log.
The first 22 survey columns and all existing survey answers remain in place.
