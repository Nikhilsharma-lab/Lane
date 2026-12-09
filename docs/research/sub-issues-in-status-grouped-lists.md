# How trackers show sub-issues in a list grouped by status

Research for issue #554 (map #553). Planning only: no app code was changed.
Researched 2026-12-09 against commit `86725f8`.

Trackers checked: **Linear** (docs, changelog, public GraphQL schema) and **GitHub Projects** (docs,
changelog, the staff-run preview discussion). **Jira** was checked too, but its official docs say nothing
about this, so it appears only as a low-trust footnote. Screen reader behaviour comes from the W3C ARIA
specs, because neither tracker documents it.

Each claim is marked:

- **Stated**: a first-party source says it, and the source is cited.
- **Inferred**: my reading of what the stated facts imply.
- **Reported**: users describe it in a first-party forum, but the vendor's docs don't state it.

I could not sign in to Linear or a GitHub Project, so nothing here was observed in the product.

## Short answer

| Question | Linear | GitHub Projects |
|---|---|---|
| Own status group, under parent, or both? | Flat by default: every issue sits in its own status group. With **Nested sub-issues** on, sub-issues sit "beneath their parents instead" (stated). The docs don't say which group a sub-issue goes in when its status differs from the parent's. | First shipped as **both**: under the parent and again as its own row (reported, confirmed by staff). Since 2026-03-05, items are "deduplicated in most cases" (stated), so a sub-issue now shows **under its parent only**. |
| Parent on the sub-issue's row | A view setting `showParents`: "Whether to show parent issues for sub-issues" (stated, API). The docs' row-property list has no parent property. | An optional **Parent issue** column, plus a **Sub-issue progress** column on parents (stated). |
| Indent, collapse, toggle | A per-view display option, Nested sub-issues, in list layout only. The API has three modes: `none`, `showAll`, `showMatching` (stated). Collapsing isn't documented. | **Show hierarchy** in the View menu, on by default for new views since GA (stated). Expand and collapse, with the state saved between visits (stated). |
| Chains several levels deep | Multi-level nesting exists. The API reads one level at a time (stated). No depth limit is documented. | Up to 8 levels, expandable and collapsible at each level (stated). Up to 100 sub-issues per parent (stated). |
| Parent filtered out | `showMatching` vs `showAll` decides which sub-issues show under a parent (stated). The docs don't say what happens when the parent fails the filter. | Sub-issues showed under a parent even when they failed the filter (reported). Deduplication then **hid sub-issues whose parent was outside the view** (reported, several users). |
| Parent the viewer can't see | The API returns `parent: null` "if … the parent is inaccessible", and `children` lists only sub-issues "that you can access" (stated). | Not documented. |
| Screen reader | Not documented. | "multiple accessibility improvements" (stated), with no detail. |

## Linear

Sources: [Display options](https://linear.app/docs/display-options),
[Parent and sub-issues](https://linear.app/docs/parent-and-sub-issues),
[changelog 2026-02-05, "Nested sub-issues"](https://linear.app/changelog/2026-02-05-linear-mcp-for-product-management#nested-sub-issues),
public GraphQL schema [`packages/sdk/src/schema.graphql`](https://github.com/linear/linear/blob/master/packages/sdk/src/schema.graphql)
at `linear/linear@c63e12e`.

### Placement

- **Stated:** Sub-issues toggle: "Toggle this setting on to show sub-issues in the list or off to only show
  parent issues and issues without sub-issues." (Display options › Sub-issues)
- **Stated:** "Parent issue grouping and sub-grouping are available only in board layout. In list layout, use
  Nested sub-issues to display sub-issues beneath their parents instead." (Display options › Grouping)
- **Stated:** Changelog 2026-02-05: "Issue lists can now show sub-issues as a nested hierarchy. Turn on this
  display option from any issue list view."
- **Stated (API):** `ViewPreferencesValues.issueNesting`: "How sub-issues appear in the hierarchy: none displays
  issues without nesting, showAll includes all sub-issues, and showMatching includes only sub-issues matching
  the view's filters. This controls presentation rather than changing parent relationships."
- **Stated (API):** grouping values include `workflowState` (status) and `rootIssue`. Status grouping and
  nesting are separate settings in the API.
- **Inferred:** "beneath their parents *instead*" means a nested sub-issue moves under its parent and no longer
  appears on its own. No source says which status group holds it when its status differs from the parent's.
  The most likely reading is the parent's group, because a sub-issue can't sit under its parent in two groups at once.
  I couldn't verify this.

### Parent on the row

- **Stated (API):** `ViewPreferencesValues.showParents`: "Whether to show parent issues for sub-issues."
- **Stated:** the Display properties list (ID, Status, Assignee, Priority, …) has no parent property and no
  sub-issue count.
- **Inferred:** `showParents` most likely shows a parent as context when only its sub-issues match the view.
  The other possibility is a parent label on a flat sub-issue row. The docs don't say which.

### Depth, collapsing

- **Stated (API):** `Issue.children`: "The issue's direct sub-issues that you can access. Use each child's
  children field to read deeper levels of the hierarchy; this connection does not flatten the full tree."
  So sub-issues can have their own sub-issues.
- Not documented: a depth limit, how far the list indents, and any per-row collapse.

### Hidden or filtered parents

- **Stated (API):** `Issue.parent`: "The parent issue. Null if this is a top-level issue or the parent is
  inaccessible." A sub-issue whose parent the viewer can't access reads like a top-level issue.
- **Stated:** "You can also use Filters to show only top-level (parent) issues, issues with sub-issues, or only
  sub-issues." (Parent and sub-issues)
- **Inferred:** because an inaccessible parent comes back as `null`, the sub-issue most likely shows flat, with
  no marker. That matches the map's decision. The docs don't describe the UI for this case.

## GitHub Projects

Sources: changelogs [2026-01-15 preview](https://github.blog/changelog/2026-01-15-hierarchy-view-now-available-in-github-projects/),
[2026-02-19](https://github.blog/changelog/2026-02-19-github-projects-import-items-based-on-a-query-and-hierarchy-view-improvements),
[2026-03-05](https://github.blog/changelog/2026-03-05-hierarchy-view-improvements-and-file-uploads-in-issue-forms/),
[2026-03-19 GA](https://github.blog/changelog/2026-03-19-hierarchy-view-in-github-projects-is-now-generally-available/);
docs [Adding sub-issues](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/adding-sub-issues),
[Parent issue and sub-issue progress fields](https://docs.github.com/en/issues/planning-and-tracking-with-projects/understanding-fields/about-parent-issue-and-sub-issue-progress-fields);
preview discussion [community#184225](https://github.com/orgs/community/discussions/184225) (read through the
GraphQL API; staff posts by `ebndev`, `evi-liu`).

### Placement

- **Stated:** "Group, slice, sort, and filter while preserving hierarchy." (2026-01-15). The changelog doesn't
  say which group a sub-issue goes in when its status differs from the parent's.
- **Reported, then confirmed by staff:** at preview, "the same sub issues are duplicated again at the parent level"
  (justinrobots, 2026-01-19). Cleve-machine (2026-01-26) put it as "they then appear in two places: under the
  parent item, and again as their own row item". Staff replied: "We are currently working on de-duplicating the
  items by default" (evi-liu, 2026-02-02).
- **Stated:** "Items that appear in multiple places in the hierarchy are now deduplicated in most cases"
  (2026-03-05).
- **Reported (pushback):** some teams wanted the duplicates back. "We actually liked having the duplicate
  issues … now, to get at the children, we have to go looking for the parent issue under whoever has it
  assigned" (aikenka, 2026-03-05). They asked for the old behaviour as an option, and more users agreed
  (ScrappyXII, 2026-03-27). As of this research, no staff reply announces such an option.

### Parent on the row

- **Stated:** "You can enable the "Parent issue" field to see which parent issues the issues in your project
  belong to." The field can also be used to group items. "You can enable the "Sub-issue progress" field to see
  how many sub-issues have been completed."

### Toggle, collapse, depth

- **Stated:** "open the **View** menu and turn on **Show hierarchy**" (2026-01-15). "hierarchy view is enabled
  by default for all new project views" (2026-03-19). Table layout only. Board layout isn't supported, and users
  have asked for it.
- **Stated:** "Expand and collapse sub-issues up to eight levels deep." The expand and collapse state "is now
  saved so the hierarchy stays the way you left it" (2026-03-05). Sub-issues: "up to 100 sub-issues per parent"
  and "up to eight levels of nested sub-issues" (Adding sub-issues).

### Filtered or hidden parents

- **Reported:** "with hierarchy on, the view will include sub-issues even whether or not they match the filter"
  (pedro-vbai, 2026-03-12). Several users report that `-status:Done`-style filters don't remove nested sub-issues.
- **Stated:** a separate filter syntax for sub-issues, `sub-issues.is:open` (2026-03-05). "When sub-issues are
  added to a filtered view, we now attempt to automatically apply matching filters" (2026-03-19).
- **Reported (failure mode):** after deduplication, sub-issues whose **parent was filtered out disappeared**.
  One user saw this with a `-label:Epic` filter: "the de-duplication helpfully removed all the children"
  (Andrew-Wiseman, 2026-03-06). Another wrote "now only tickets without parents will show" in milestone views
  where the parent wasn't in the view (ScrappyXII, 2026-03-16).
- Not documented: what a viewer sees when the parent is in a repository they can't access.

## Jira (low trust, not used for conclusions)

Atlassian's [Organize your list](https://support.atlassian.com/jira-software-cloud/docs/organize-the-list-view)
lists Status as a grouping, but says nothing about child work items. Community threads describe children nested
under the parent's group and missing from their own status group. None of those answers is from Atlassian staff
that I could confirm.

## Screen readers

Neither tracker documents what a screen reader announces for a nested row. The W3C patterns are the primary source:

- **Stated:** [ARIA 1.2 `aria-level`](https://www.w3.org/TR/wai-aria-1.2/#aria-level): "Defines the
  hierarchical level of an element within a structure", applied "to nested grids … The value for aria-level is
  an integer greater than or equal to 1. Levels increase with depth." ARIA 1.2's change log: "Allow aria-posinset
  and aria-setsize on row when used in a treegrid."
- **Stated:** [APG Treegrid pattern](https://www.w3.org/WAI/ARIA/apg/patterns/treegrid/): "Each parent row has
  the aria-expanded state set on either the row element or on a cell contained in the row." It is false when
  the child rows are hidden. "Rows that do not control display of child rows do not have the aria-expanded
  attribute." Right Arrow on a collapsed row expands it. Left Arrow on an expanded row collapses it.
- **Lane today (read from the code):** list rows are `role="row"` with `aria-level` set to 2 under a status
  group header (`src/components/requests/request-row.tsx:36,146`), and focus code already looks for
  `[role="treegrid"]` (`src/components/requests/list-focus.ts:66`).
- **Inferred:** with the same pattern, a Follow-up Request row would be `aria-level` 3, with
  `aria-posinset`/`aria-setsize` among its Original Request's follow-ups. The Original Request's row gets
  `aria-expanded` only if its follow-ups can be collapsed. A screen reader would then announce something like
  "level 3, 1 of 2". The exact wording depends on the screen reader. Not tested.

## What this means for Lane

- Both trackers make nesting **a view setting**, not a fixed shape. Linear's is off by default. GitHub's is on
  by default for new views.
- Both now show a nested item **under its parent and not also in its own place**. GitHub tried "both" first,
  and users found it noisy. When it removed the duplicates, a different group of users lost sub-issues they had
  been finding by their own status or owner. Neither tracker documents which status group a nested item goes
  in when its status differs from the parent's. The prototype has to answer that.
- GitHub's worst problem was **hiding a sub-issue because its parent was hidden**. The map's rule (Original
  Request hidden → follow-up shows flat with no marker) avoids it. It also matches Linear's API, where an
  inaccessible parent reads as `null`.
- Depth: GitHub stops at 8 levels. Linear documents no limit. A chain of follow-ups is rarely deep, so the
  prototype only needs to settle how the second and later levels indent.
