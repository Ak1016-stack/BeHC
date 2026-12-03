# Spreadsheet-backed pilot

This is the small, known-participant version of the study. The frontend keeps its
current React/Vite hosting; Apps Script writes to a **separate private Google Sheet**.
Participants do not need accounts or edit/view access to that Sheet. It can be
downloaded as Excel for analysis. Never collect responses in the public content Sheet.

## Current status

The application and collector code are implemented locally. Collector unit tests
cover validation, duplicate retries, formula escaping, closed collection and the
survey's saved-answer requirement. The frontend production build passes. A local
browser test with a mocked collector also passed midpoint entry, failed-save retry,
refresh recovery with the exact same submission, all four events, survey decline,
and completion without resubmission.
**Google authorization, deployment and a real cross-origin save are not verified.**
`public/pilot-config.json` deliberately has an empty endpoint, so live collection
is disabled. No response Sheet has been created and no response data collected.

## One-time activation (normally performed by the implementer)

1. Place `Code.gs` in the owner's Apps Script project. Run `setupPilot()` once.
   Google will request authorization to create/access Sheets. It creates a new
   private spreadsheet and the `Responses` and `Survey` tabs automatically.
2. Deploy as a Web app, executing as the owner, accessible to **Anyone**. This
   exposes a submission endpoint, not the spreadsheet or a response-reading API.
   A Workspace administrator may disallow anonymous Apps Script web apps.
3. Put the deployment's `/exec` URL into `public/pilot-config.json`. Keep the
   Script Properties' `INVITE_KEY` out of source control and public config.
4. Share the hosted frontend URL with `#study=INVITE_KEY` appended, only with the
   intended pilot participants. The invitation is a bearer write capability;
   anyone who receives/forwards it can submit. It never permits reading responses.
5. Test one complete session in a fresh browser: confirm four Responses rows and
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
- Spreadsheet-formula text is escaped. A ScriptLock serializes duplicate checks
  and writes. Exact retries return an acknowledgement without appending again;
  conflicting repeats are rejected.
- Answers are locally persisted before sending. The next event appears only after
  a matching server acknowledgement. Refresh retains pending answers and events.
- One completed session is remembered in the same browser. Clearing storage or
  changing browsers can permit another participation; this does not verify identity.
- Assignment/conditions come from the frontend in this pilot. It is not a
  tamper-resistant experiment, a bot-resistant public service, or guaranteed
  one-person-one-submission. This matches a small trusted recruitment group.
- Apps Script/Sheets quotas apply. The collector caps each tab at 10,000 rows;
  the invitation does not prevent quota exhaustion if forwarded or abused.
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
