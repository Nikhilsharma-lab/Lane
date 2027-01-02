# The Request side panel

Part of [Request pane composition](request-pane-composition.md): the side panel beside the reading column, on the
Request page and in the Requests list's preview (spec #715, #689 "Two subjects", built in #720).

## Its contents

The panel (`detail-side-panel.tsx`) is read by `loadRequestSidePanel` under `seeable`: the page reads it in
its render, the preview in `GET /api/requests/[id]`'s payload. Docked and in its popup it holds the same content:

- **This Request** (a quiet h2): Priority, Assignee, Project and Labels (`DetailProperties`), each its glyph and
  text: the priority glyph, the avatar or the list's dashed circle, the Project's dot or folder, each label's dot
  and name (no Badge). Empty values are words in `--text-secondary`: "No priority", "No one yet", "No Project",
  "None". No Status, due tag or Submitted: the meta line says the stage and its countdown, the card the filing day.
  Priority is the one value it changes: a ghost Arc `Select` trigger (`RequestPriorityPicker quiet`) that looks like
  the value and fills on hover, keyboard focus and while open, while Open for whoever can change the Request
  (B33), text after and for a Viewer.
- **The follow-up tree** (`role="group"`, named "Follow-ups", no visible heading, no connector lines): the Original
  Request, "‹code› This Request" (`aria-current`, not a link), then every direct follow-up, oldest first, uncapped,
  each level `--space-5` in. Only when there is one. It is the one place follow-ups are listed; the Journey's list
  went. Each row, after Arc's Other conversations: the title on one line, cut short, then code · status glyph and
  word · the day it was filed (`RequestRef.createdAt`, a column of the read's existing selects).
- After a rule, **the Requester's card**: avatar, name, then "‹profile label› · Requested ‹day›", or "Filed by
  ‹name›, ‹day›" once `requesterOf` is someone other than `createdBy` (a handover). "Former member" as before; no
  email. Then **Their other Requests**, the five most recent the reader may see without this one's follow-ups or
  Original Request (#698), or "First Request from ‹first name›" ("this person" for a former member).

## Folding and widths

- From a window of 1080px the panel docks beside the column (320px, its own scroll, one rule at its edge) on the page.
  Beside the Requests list's preview (`dockPanel`) it docks only where the preview's reading column keeps 420px
  (#691, #720; it replaced the 2026-12-16 clause): a list area of at least 1141px, the 420px floor plus the 360px
  list, the 320px panel and the preview's 41px of padding (`PANEL_DOCKS_FROM` in `list-panes.ts`). With the default
  256px sidebar that is a 1417 window and wider; 1366 and 1280 open it in the popup with the preview kept, and a
  folded sidebar at 1280 docks. Measured in Chromium, 1440 leaves the list 1164px and the docked preview a 443px
  column.
  The list stays 312 to 360px either way. ] and the toggle fold it. The fold is kept in `localStorage` under `lane:request-side-panel` (`side-panel-fold.ts`, read through `useSyncExternalStore`, "open" on the server),
  shared by the page and the list. Nothing else goes in `localStorage` without a decision (the list's preview fold
  is the spec's own).
- Below 1080px, and always in the Inbox's preview, the toggle opens the same panel in
  `@/components/popup/adaptive-dialog` (centred from 640px, a bottom sheet below), loaded lazily on the toggle's first
  press or focus. The Properties drawer is retired.
