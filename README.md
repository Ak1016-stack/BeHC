# Market Cards Study

A non-commercial class research project on how people weigh news against prediction-market odds when both appear in a social-media-style slideshow ("market cards").

Participants swipe through a set of slides (news posts and market screenshots), then estimate the chance of an outcome. Each set is shown in one of three conditions:

| Condition | Shows |
| --- | --- |
| `full` | intro + news + market (news first or market first, randomized) |
| `news_only` | intro + news |
| `market_only` | intro + market |

Preview pages record nothing. The small-pilot mode saves responses into a separate
private Google Sheet through Apps Script, without participant accounts. The Google
collector is authorized and deployed, and its endpoint is configured in
`public/pilot-config.json`. Participants need the complete invitation link, including
its private fragment; the invitation key is not in this repository.
See [the pilot setup and limits](apps-script/README.md).

## How it fits together

1. **Author** content in the Google Sheet (tabs `Sets` and `Slides`, same columns as `templates/*.csv`). Final images go in `public/images/`; `image_url` is the path inside `public/`, e.g. `images/mi-sen-market.png`.
2. **Export** the Sheet to the frozen data file the site reads:
   ```
   npm run export                                   # from templates/*.csv
   SETS_CSV=<url> SLIDES_CSV=<url> npm run export   # from the Sheet's "Publish to web" CSV links
   npm run export:production                        # refuses to run if any is_synthetic row remains
   ```
   This validates every row and writes `public/data/stories-v1.json`. `true_outcome` is removed.
   Or, with no setup: in GitHub, open **Actions → Sync from Sheet → Run workflow**. It downloads the [content Sheet](https://docs.google.com/spreadsheets/d/1seqmtg6GO1451-OnxkHJHwiwEuGk5pUrtP_mkNQQD88/edit), validates it, commits the data file if anything changed and redeploys the site. Tick "production" for the live study. The Sheet must stay viewable by anyone with the link.
3. **Commit** the data file. Each commit is a versioned snapshot of exactly what participants saw.
4. **Deploy**: pushing to `main` builds and publishes to GitHub Pages (`.github/workflows/deploy.yml`). The same repo deploys on Vercel with no changes; Vercel ignores the workflow and serves at `/`.

## Schema

**Sets** (one row per set): `set_id`, `title`, `intro_text`, `question_text`, `target_option`, `domain`, `true_outcome` (analysis only, never published), `active`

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
- `?preview=SET_ID&condition=full|news_only|market_only&order=news_first|market_first` — one set in one condition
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
