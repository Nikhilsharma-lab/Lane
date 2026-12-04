# Research: how other tools let non-analysts define metrics (#493)

Question: how do Amplitude, Mixpanel, Statsig, GrowthBook, Eppo and PostHog let someone with no analytics background
(a first-week PM, a product designer) define a metric? Templates, plain-language setup, starter sets, how ratio, count
and duration are explained, "higher or lower is better", and what is left out of the beginner path. Then: what Lane's
"Add metric" flow could adopt.

Read on 4 December 2026. Sources are official docs, and for PostHog and GrowthBook the open-source product code on
the default branch (the words a user sees). Quotes from code are verbatim. Docs pages were read through a fetch tool that condenses them, so a short quote from a doc may differ by a word; follow the link before quoting one onward. Where a doc and the code disagree, the code wins and the note says so.
Vendor words such as "custom metric" and "KPI" appear only inside quotes; Lane's words are Metric definition and
Metrics library (`GLOSSARY.md`).

## Short answer

None of the six has a beginner path for _defining_ a metric. Every one of them asks for an event, a fact table or SQL
first. The beginner path they build is _picking_ a metric someone else defined, from a shared, described and often
verified library. Where they do help a newcomer define one, it is with a one-line "Useful for…" description per type,
a worked example list, and a goal direction that defaults to "increase". Everything statistical sits behind "Advanced".

Lane's guide already does more plain-language work than any of them: it asks the question in the user's words and
writes the "how it's counted" line for them. What Lane could adopt is mostly around the guide: example definitions to
start from, a direction word on the definition, and a stronger "pick, don't define" path.

## Tool by tool

### Amplitude

- Experiment goals: "Add metric" picks from a drop-down, or "Create a custom metric". The goal says the metric
  "should" or "should not" Increase or Decrease, by a percentage. Direction lives on the experiment's goal, not on
  the metric. [Define your experiment's goals](https://amplitude.com/docs/feature-experiment/workflow/define-goals)
- Types offered (listed, not explained): unique conversions, event totals, formula, funnel conversions, return on
  retention, sum of property value, average of property value. Same page.
- Newcomer advice on that page, in prose: pick one user action the change directly affects; don't default to revenue
  if the change doesn't touch revenue, because it may be several funnel steps away. Example success metrics
  (conversion, engagement, revenue, retention) and guardrails (performance, quality, business health) are named, but
  not shipped as templates. Same page.
- Metrics library: Create Metric asks for a name, a "short description", a type, events and key properties. Types are
  grouped by everyday name (Revenue, Sessions, Time Spent, Retention) with examples such as "bounce rate" and "time
  spent per user". [Metrics](https://amplitude.com/docs/analytics/metrics)
- Starter set: Out-of-the-box Product Analytics ships four fixed views (Product Overview, Onboarding, Feature
  Engagement, Retention). The user chooses only an "active" event (default `[Amplitude] Any Active Event`), intervals
  and up to five funnel events. Feature adoption is explained as "the percentage of active users that engaged with
  the feature". [Out-of-the-box Product Analytics](https://amplitude.com/docs/analytics/product-analytics)

### Mixpanel

- Saved Metrics: "standardized definitions for your organization's KPIs". Saving prompts for a name and description.
  Viewers "Can use this metric in analysis, but cannot modify the saved definition". Only Admins and Owners can add a
  Verified badge. Picking one is a search by name.
  [Saved Metrics and Behaviors](https://docs.mixpanel.com/docs/features/saved-metrics-and-behaviors)
- Experiments: primary metrics come from saved metrics or the query panel. Types are explained by what they count:
  total events ("how often an action happens"), rate metrics (share of users who did something, "did/didn't
  convert"), value metrics (sum or average of a property), formula metrics (such as revenue per user). No goal
  direction setting is documented; results colour by "target direction".
  [Experiments](https://docs.mixpanel.com/docs/experiments)
- Board templates ("make it simple for anyone to get answers"): Company KPI, Lifecycle Cohort Analysis, Feature
  Launch, AI Company KPI. Each asks only for a few named events, such as "Sign Up" and "Value Moment", then builds the
  board. [Templates](https://docs.mixpanel.com/docs/boards/templates)
- Metric Trees: "Build with AI" drafts a tree from a business name, URL and plain-language instructions. Mixpanel
  calls it "a first draft, not a final answer"; the AI doesn't read your data. Owners can be set only on saved
  metrics. [Metric Tree](https://docs.mixpanel.com/docs/metric_tree)

### Statsig

- Starter set with no setup: an `event_count` metric for every logged event ("Counts the number of events triggered
  on a given day") and user accounting metrics such as DAU.
  [Auto-generated events](https://docs.statsig.com/metrics/raw-event-metrics)
- Creating one: Metrics Catalog → Create, then a type, each with a one-line description. Ratio is the clearest:
  "Rates (e.g. cart conversion rate, purchase rate), Normalized Values (e.g. sessions per user, items per cart)". A
  "View Output Preview" shows the last 7 days before saving. Statsig advises tracking a ratio's numerator and
  denominator as metrics of their own, "since ratios can be misleading".
  [Creating Custom Metrics](https://docs.statsig.com/metrics/create)
- Direction: "By default, Statsig assumes increases to a metric value are good". Decrease suits "page load times and
  most performance metrics". It is set after creation, on the metric's page.
  [Metric Directionality](https://docs.statsig.com/metrics/directionality)
- Warehouse examples are offered to copy: "Use them as templates".
  [Metric examples](https://docs.statsig.com/statsig-warehouse-native/configuration/metric-examples)

### GrowthBook

- Built on Fact Tables (SQL written once by a data person, many metrics on top). The in-product type tooltip, in the
  form's code: Proportion "calculate[s] a simple conversion rate"; Mean "the average value of a numeric column"; Ratio
  divides "two different numeric columns"; Quantile "the value at a specific percentile".
  [FactMetricModal.tsx](https://github.com/growthbook/growthbook/blob/main/packages/front-end/components/FactTables/FactMetricModal.tsx)
- The older types had the plainest one-liners of any tool: Binomial "A simple yes/no conversion" (Created Account),
  Count "Sums conversion values per user" (Pages per Visit), Duration "How much time something takes" (Time on Site),
  Revenue "The revenue gained/lost". [Legacy metrics](https://docs.growthbook.io/app/metrics/legacy)
- Direction: a "Metric Goal" select, "Increase the metric value" (default) or "Decrease the metric value", in the main
  form (code above). The docs place it under Advanced Settings and cite "Bounce Rate"; decrease flips "Chance to Win"
  and the red/green colours. [Metrics](https://docs.growthbook.io/app/metrics)
- Left out: "Show Advanced Settings" hides target MDE, regression adjustment, capping and min/max percent change (same
  file). Retention and Quantile are paid features.
- Worked examples: a page of named metrics by table shape, e.g. "Percent of users who submit a form" (Proportion),
  "Checkout completion rate" (Ratio), "Users Without Orders" (goal set to decrease).
  [Metric examples](https://docs.growthbook.io/app/metrics/examples)

### Eppo

- A metric "combine[s] a fact and an aggregation". Facts come from SQL, so a data person sets them up first.
  [Metrics](https://docs.geteppo.com/data-management/metrics/)
- Aggregations are named in plain verbs: Sum, Count, Unique Entities, Conversion (did it happen within X days),
  Retention (still active X days later), Threshold (reached a set amount). Display is "as a number or as a
  percentage". [Simple metric](https://docs.geteppo.com/data-management/metrics/simple-metric/)
- Direction lives on the fact and is inherited: "support tickets or model timeouts should have desired change set to
  'Decreasing'". It decides whether a significant change shows green or red.
  [Fact SQL](https://docs.geteppo.com/data-management/definitions/fact-sql/)
- A metric can be set to join every experiment automatically, and a guardrail cutoff shows a warning when crossed.
  [Metrics](https://docs.geteppo.com/data-management/metrics/)

### PostHog

- "Choose metric source": "Single-use" ("Create a new metric specific to this experiment") or "Shared" ("Use a
  pre-configured metric that can be reused across experiments"). The same modal warns: "Each additional metric is
  another result to interpret. Make sure each has a clear hypothesis."
  [MetricSourceModal.tsx](https://github.com/PostHog/posthog/blob/master/products/experiments/frontend/modals/MetricSourceModal/MetricSourceModal.tsx)
- Each type is a radio with a "Useful for…" line: Funnel "Useful for measuring conversion rates"; Mean "Useful for
  measuring count of clicks, revenue or other numeric values"; Ratio "Useful when you want to use a different
  denominator than users exposed to the experiment"; Percentile "Useful for measuring latency and other durations".
  Ratio fields are labelled "Numerator (what you're measuring)" and "Denominator (what you're dividing by)".
  [ExperimentMetricForm.tsx](https://github.com/PostHog/posthog/blob/master/frontend/src/scenes/experiments/ExperimentMetricForm.tsx)
- Direction: a "Goal" select, Increase (default) or Decrease, with one helper line: "For example, conversion rates
  should increase, while bounce rates should decrease." Same file. (The public docs don't mention it yet.)
- Templates: named metric templates with a direction baked in, e.g. Cost and Latency (goal Decrease), Eval pass rate
  (ratio), each with a one-line description.
  [llm_metric_templates.py](https://github.com/PostHog/posthog/blob/master/products/experiments/backend/llm_metric_templates.py)
- Left out: Percentile appears only behind a flag; outlier handling and conversion windows are optional extras.
  [Experiment metrics](https://posthog.com/docs/experiments/metrics)

## Across the six

| Question                   | What the tools do                                                                                                                                                                                                                 |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Who defines                | A data person writes events, facts or SQL. Everyone else picks from a shared list (Mixpanel Saved Metrics, PostHog Shared, Eppo, Statsig catalogue).                                                                              |
| Trust                      | Name plus description everywhere. Mixpanel adds Verified (admins only) and owners. Amplitude shows "Used by".                                                                                                                     |
| Starter set                | Statsig auto-generates event counts and DAU. Amplitude ships fixed product-health views. Mixpanel templates ask for two to four named events.                                                                                     |
| Templates                  | Example lists to copy (GrowthBook, Statsig warehouse) and a few named templates with direction set (PostHog). None of the pages read offers a "start from this definition" picker for general product work.                       |
| Explaining types           | One line per type, an everyday example, and "Useful for…". Ratio is always explained as part ÷ whole with a named example (conversion rate, items per cart).                                                                      |
| Duration                   | Rarely its own type: GrowthBook's legacy "Duration", PostHog's Percentile "for latency and other durations", Amplitude's "Time Spent".                                                                                            |
| Higher or lower is better  | Default "increase" everywhere it exists. Two words (Increase/Decrease) plus one example of each (bounce rate, page load, support tickets). On the metric (GrowthBook, PostHog, Statsig), the fact (Eppo) or the goal (Amplitude). |
| Left out of the first path | Detectable effect, variance reduction, outlier capping, percentiles, windows, ID types. Collapsed, gated, or set by an admin.                                                                                                     |
| AI                         | Mixpanel drafts a metric tree from plain language, labelled "a first draft". None of the pages read drafts a single metric definition.                                                                                            |

## Patterns Lane's "Add metric" flow could adopt

Lane's Metrics library never holds numbers and tracks no events, so the event, SQL and statistics layers the tools
hide don't exist here at all. What carries over is the language and the shape of the choice. Today's guide
(`src/components/metrics/guided-metric.ts`, `guided-metric-form.tsx`) asks one of four questions, then writes the
"how it's counted" line from the answers.

1. **Keep the question-first step; it is ahead of the field.** Every tool opens on a type name (Proportion, Mean,
   Ratio). Lane opens on "Of those who start, how many finish?". The tools' best copy is a one-line "Useful for…" with
   an everyday example; Lane's four options already have that shape.
2. **Offer a few Metric definitions to start from.** GrowthBook, Statsig and PostHog all give named examples to copy
   ("Checkout completion rate", "Users Without Orders", Cost, Latency). A short list of filled-in guides (for example
   checkout completion, error rate, time to finish) that open step 2 pre-answered would teach by example. They would
   land in the Metrics library as ordinary Metric definitions, never pre-seeded.
3. **Say which way is better, in two words.** Increase or Decrease, default Increase, with one example of each
   ("completion should go up, error rate should go down"), is the common form. Lane sets direction today through the
   goal's end value and the guardrail's comparison, as Amplitude does on its goal. A direction word on the Metric
   definition is only worth adding if the goal and guardrail forms would use it to pre-fill or to word a result; that
   is a product decision for #490, not a finding.
4. **Make picking the main path and defining the second one.** In every tool a newcomer mostly _picks_ a described
   metric from a shared list. Lane's equivalent is choosing from the Metrics library on a goal or guardrail, with
   "Add metric" as the fallback. Search by name, the "how it's counted" line, and where it is used (Amplitude's "Used
   by") are what make picking trustworthy.
5. **Show the definition before saving.** Statsig's "View Output Preview" and Lane's "Your team will measure" preview
   do the same job. Keep it.
6. **Explain a share as part ÷ whole, out loud.** PostHog labels "Numerator (what you're measuring)" and "Denominator
   (what you're dividing by)"; Statsig warns ratios mislead without both parts. Lane's share step already asks for the
   part and the whole; the preview could keep naming both.
7. **Leave out what Lane can't act on.** The tools hide windows, capping and percentiles behind "Advanced". Lane has no
   data to apply them to, so they should stay out entirely; the one window Lane asks for ("Finish within how long of
   starting?") is part of the definition, not a statistic.
8. **Not worth copying:** verified badges and owners (Mixpanel) assume someone whose job is to approve metrics, which Lane has not decided on; AI
   drafting (Mixpanel) would write a definition nobody on the team agreed to; auto-generated starter sets (Statsig,
   Amplitude) need tracked events, which Lane never has.
