# Lane — coding standards

Read during review. These are judgement calls; a rule a linter can check belongs in `oxlint.config.mts`
or `pnpm design:check` instead. Also binding: the working rules in `AGENTS.md`, the vocabulary in
`GLOSSARY.md`, and `DESIGN.md` with `docs/design-system/theme-file.md` for UI.

## Email

- **Subjects and From names are fixed strings.** Names, workspace names and any other text a person typed
  go in the body only. Mail from Lane's verified domain lends its authority to the subject line, so an
  inviter-chosen workspace name there reads as Lane speaking (#358 review).

## React state

- **A state updater only computes the next value from the current one.** React replays queued updaters (in
  StrictMode, and while an earlier transition is still pending), so anything with identity (a DOM node, a
  subscription, an id) is made once, outside the updater, and passed in. An updater that made the composer's host
  div made a new one on every replay; the form remounted into each until React stopped it (#552).

## Adapters

- **The adapter that produces a result format owns its parsing.** When a caller needs to classify an
  adapter's result (Resend's `resend_<status>` reasons, for example), the adapter exports the predicate
  and every caller uses it. Then the format changes in one place (#358 review: the refusal check was
  written twice).

## Rules with an ID

- **A diff that removes or reverses a rule carrying an ID finds everything else that names it.** Lane tags rules in
  comments and test titles (`A126`, `B29`, `#269`). Search `e2e/`, `src/` and `docs/` for the ID: a spec step that
  still asserts the old behaviour, or a doc that still states it, changes in the same diff. #708 reversed A126's
  trail order and left the `frame-sidebar-menus` step "A126: …" asserting it.
