# Learning without surveillance (§9)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 9. Learning without surveillance

**Confirmed target — 2026-10-06:** Lane shows the goal versus the actual result for each Request and cumulative
quarterly/yearly product outcomes. This is a foundation, not an optional generic analytics idea. Learning
is attached to Requests and shared product results; no person-level effectiveness score is authorized.

Reporting requirements for the bounded design:

- Derive reports from the same Request expectations, releases and outcomes; no second reporting form.
- Preserve the submitted goal and each agreed revision. Never rewrite a goal after seeing results.
- Compare the same metric definition, unit, audience and measurement window. Keep absolute change,
  percentage-point change and relative percent change distinguishable.
- Aggregate only compatible, non-overlapping results. Do not add different metrics, percentages or the
  same shared result attributed independently to several Requests into one invented total-impact score.
- Show measured results, still-due/not-yet-measured work and exception outcomes distinctly. Exclude
  exceptions from measured-impact totals without excluding them from the report's coverage.
- Show evidence, limitations and related Requests when contributions cannot be isolated. A before/after
  change alone is not proof that a specific Request caused it.
- **Quarter/year basis, approved 2026-10-23 (GitHub #151):** totals group by the release date (UTC), and a Request
  with no release date is never counted in any period. A total is made only where metric, unit, audience and window
  match exactly. Percentages are never summed, and Verified results are counted as good or bad, never summed.
  Operational work and closed-without-result Requests are never in a total. A shared result is counted once.
  Built on the integration branch; not yet shipped.
  **Metrics library match, approved 2026-10-25 (#195, #201):** "metric and unit match exactly" now means the same
  resolved Metric definition (a merged one counts as the one it was merged into; an archived one still counts), with the
  same audience (platform included) and window; the unit comes from the definition. Two definitions with the same name
  never add up. Totals and the Impact page show each definition's current name, and workspace search finds Requests by
  their definition names. Pass/fail checks and any metric the library can't place keep a line per saved name and unit,
  never shared with a definition's. This closes the name-text risk recorded in #151. Integration branch only.
  **Outcome report, approved 2026-10-25 (#195, #208):** the Impact page has two tabs, My work (unchanged) and Outcome
  report; By project and Whole org are merged into the report. The report covers one month, quarter or year (the
  current quarter until another is picked), lists only work Released in it by UTC release date, and shows an "up to
  date as of" date, At a glance counts (shipped, measured, still due, closed without a result), totals for quarters
  and years only (never months), a section per current Project then "No Project" with each Request's problem,
  goal, result with guardrails or result due date, latest Corrections marked "corrected" and Follow-ups, and
  Closed without a result by reason. Released operational work is listed with its reason. Work never Released is in
  no period, except work closed without a result before release (below). Everyone except Guests sees it; nobody is
  named, grouped or ranked. Integration branch only.
  **Corrections count in totals, decided 2026-10-26 (review of #195; supersedes "Totals use values as recorded at
  closing; Corrections are shown, not summed"):** when a result is corrected after closing, quarter/year totals and
  the Outcome report use the corrected value, marked "corrected"; the original stays visible on the Request. A
  Correction of the actual result therefore records a structured value beside its text (a number for a numeric metric,
  passed or not for a Pass/fail check; migration 0053). Older text-only Corrections keep counting the closing value.
  Corrections stay protected and append-only.
  **Closed without a result before any Release, decided 2026-10-26:** it appears in the Outcome report under "Closed
  without a result" (and its At a glance count) in the period it was closed (UTC). It is never counted as shipped or
  in any total.
  **No release for No measurable impact, decided 2026-11-12 (#309):** a Request whose Goal is No measurable impact
  has no measurement window, so Record release isn't offered (the Done step says why) and the server refuses to record
  or correct one. Mark Done asks no "Is it live?" for it and keeps the toast's Undo. Its Requester closes it as Closed
  without a result, "Can’t be measured" chosen and the Goal's reason shown, so it appears under "Closed without a
  result" as above. Releasing operational work without a window stays an open decision (it needs a migration).
  Integration branch only.
  **What we learned, Quarter note and printing, approved 2026-10-25 (#195, #209):** both closing forms (with a
  measured result, and Closed without a result) have an optional one-line What we learned box (up to 280 characters),
  stored with the closure (migration 0043). After closing it changes only by a Correction ("What we learned"); the
  Request page keeps the original beside the Correction, and the report shows the latest wording marked "corrected".
  A Quarter note is plain text (web addresses become links, up to 4,000 characters), one per workspace per quarter
  (`quarter_notes`), written or edited by Admins only (the server refuses everyone else) at any time once the quarter
  has begun; saving it empty removes it, and an edit over someone else's newer one is refused. It shows its last
  editor and edit time at the end of a quarter's report; a year shows all four quarters, a month none. Print and save
  as PDF print the report alone, light on paper, with its title, period and as-of date; there is no public link and no
  export file. Integration branch only.
- Support team learning from positive, neutral and negative outcomes; beating easy forecasts is not a
  valid standalone effectiveness score. Existing privacy/access boundaries apply to summaries too.

Other candidate signals, still requiring separate approval:

- Distribution of measured, inconclusive, unavailable, and not-launched outcomes.
- Recurring problem themes.
- Time spent by a Request in broad lifecycle states only when it cannot be used to rank people.

Permanently prohibited:

- Accuracy, speed, throughput, or effectiveness scores per person.
- PM, designer, or developer comparisons.
- Individual cycle-time rankings.
- Activity, presence, keystroke, or “last active” monitoring.
- Manager-facing views that expose an individual's behavioural history as performance evidence.

> **2026-10-23 amendment (GitHub #151, approved by Nikhil):** teammate lists and manager views of an individual's
> Requests and results are approved ("I need teammate lists and manager views."). They show no per-person totals,
> scores or rankings, and they remain guest-excluded. The prohibition above keeps what it protects: no per-person
> scores, rankings, hit rates, averages or totals.

The phrase “designer effectiveness” or “PM effectiveness” must be interpreted as the effectiveness of the
supported process and resulting product decisions, never an employee score.
The confirmed amendment/follow-up record supports accountability for decisions; counts alone must never be
presented as evidence of an individual's performance or used to rank PMs, Designers or Developers.

---
