# Current Requests scope (§10)

Part of `REQUIREMENTS.md`, which lists every part. Its scope rule applies here: only **Approved — current** is build authority.

## 10. Functional requirements for the current Requests scope

### Authentication and onboarding

- Email confirmation returns the person to the correct Lane environment and continuation point.
- Authentication failures expose a recoverable, specific state.
- **Approved 2026-09-24:** sign up → create or join a workspace → choose a PM / Designer / Developer
  functional label → enter Requests. The label remains editable and grants no permissions.
- **Accounts on Better Auth (#333 and #346; increment 5, #383; in production since 2026-12-04):** people sign in with a
  password, an emailed code or Google, on Lane's own forms. Signing up confirms the email with a code, and that
  confirmation signs the person in. A password reset emails a code, signs the person in and signs out their other
  devices. Sessions last 7 days and are refreshed while in use. Settings → Profile has the person's name, password,
  Google connection and their own signed-in devices; the email is read-only there (`DEFERRED.md`).
- After sign-in Lane opens the workspace the person last used, else their oldest remaining one. **Membership
  required:** a session with no workspace cannot access Requests or save Lane's onboarding label, and lands on
  `/onboarding`, which lists the pending invitations for the person's verified email and offers to create a
  workspace. Anyone can create a workspace, with no limit; its creator is its Admin.
- The role step follows a person's first workspace, created or joined. Someone who closes it stays Designer and
  changes it in Settings → Profile. Lane adds no invite step after creating a workspace.
- `/invite/[id]` opens an invitation, signed in or out. Invitation acceptance handles signed-out, wrong-account,
  expired, revoked, accepted, and workspace-limit branches.
- **First run (#195 item 6, #217, 2026-10-25, on the integration branch):** after the onboarding above, the
  workspace's first person (its creator) gets a first-run guide on the Requests list (the empty workspace's
  welcome) and on New Request: one step at a time it explains the problem framing, a goal from the Metrics
  library, Reviewers, the Free Requests left, and Release and Result due (Lane brings them back when the result is
  due), then files a first real Request; a composer opened from the guide explains each part as it goes. An Admin
  can invite teammates from it as Reviewers (Members) or Viewers, through Lane's Members action (this supersedes the
  "no invite step" line above for the first run only). People who join later get a short first run that shows their Inbox. Anyone can
  skip it and find it again under "First-run guide" in the account menu. Progress (steps read, skipped, finished) is
  kept per person per workspace (`first_run_progress`, migration 0050) and the guide reopens at the step the person
  left on: going Back marks that step and the ones after it unread (#276, A220, decided 2026-11-08; no migration).
  No demo workspace or sample data is created.
  A creator who had already filed a Request before this shipped starts with the guide finished.

### Requests and Intake

- A solution-shaped Intake cannot be saved without a confirmed problem reframe.
- Gate timeout and failure preserve the person's input and provide recovery.
- Attachments remain private and workspace-scoped.
- The board provides empty, loading, populated, filtered, and failure states.
- Request detail provides Open, In Progress, Done, loading, forbidden, and not-found states.
- Comments expose empty, posting, posted, and failed states without duplicate feedback.
- **Saved views (#195 item 8, #219, 2026-10-25, on the integration branch):** anyone in the workspace, Viewers
  included, saves the Requests list's current filters (status view, Project and title filter; the title filter
  joined in Build 4, #270, per #240 decision 11) under a name from the list's page strip ("Save view"). Their views are listed under "Your views" in the
  sidebar; opening one applies its filters through the normal list, so it shows what the list shows. While a view
  is open the list is titled with its name and offers "Save changes to view" once its filters change, "Save as new
  view", "Rename view" and "Delete view". Views are personal (migration 0052, `saved_views`: owner, workspace, name,
  filters): only the owner sees or changes them, names are unique per person ignoring case, and nothing is shared
  or published. Workspace search text, ordering, grouping and columns are not saved. Saving, renaming and deleting
  a view show at once, in the list and in "Your views", and go back with a message if the server refuses (#276).
- **Request page in the Inbox layout (#598, spec #631, approved 2026-12-14; built in #635):** a sticky bar holds
  Back to Requests, the stepper ("29 of 32", J/K, previous or next disabled at the ends), Subscribe or Unsubscribe
  (#621, every role), one More actions menu, the slot and the side panel toggle (]). Since #718 the bar is spec
  #715's (the **Bar** bullet below): More actions holds Copy link, Copy code, Open full page (the preview's), then
  Edit Request and Delete Request for the Requester or an Admin while Open; the slot holds only what the reader can
  do, or whose step it is, and never a greyed button.
  Opened from a link or after a reload, the stepper steps through the list's default order (the Requests the reader
  may see, grouped by status, newest first). Once
  the title scrolls away, the bar shows it. One reading column follows: the title, the meta line (built in #719:
  the stage with the Measuring countdown, or Status and Priority where the panel isn't docked; a comment count when
  there are comments; Follow-up of), Problem, the Goal in one shape (the Result beside it once Closed), No measurable
  impact, the PRD by its domain, the Reviewers while Open, the rest of today's record, Files, the design link,
  Iterations of this problem, then Activity (built in #721): one oldest-first stream of what happened (who requested
  it, pickup and Done by the current assignee, each release, handover, void and correction with its facts, the close,
  each closure correction, and after pickup each reviewer's answer) among the comments, then the reader's own step's
  actions, plain, and the comment box, pinned to the column's foot (sticky inside Activity on a phone). The "Can’t pick
  up yet" Alert is gone (#719): the bar says what pickup waits on, and the PRD or Goal section what is missing. The side panel (built in #720) starts with "This Request": Priority, Assignee,
  Project and Labels as glyph and text, empty ones in words ("No priority", "No one yet", "No Project", "None"), with
  Priority a quiet menu while Open for whoever can change the Request and text for a Viewer; no Status, due tag or
  Submitted. Then its follow-up tree, the only place follow-ups are listed: the Original Request, This Request, and
  every direct follow-up. After a rule, the Requester's card (avatar, name, "‹profile label› · Requested ‹day›" or
  "Filed by ‹name›, ‹day›" after a handover; no email; "Former member" once they've left), then their five most recent
  other Requests the reader may see, or "First Request from ‹first name›". It docks at a window of 1080px or more and
  opens in Lane's popup below that; on the list it docks only where the preview's reading column keeps at least
  420px (a list area of 1161px: 1440 docks, 1366 and 1280 don't), and otherwise opens in the popup while the preview
  stays (spec #715, replacing Nikhil's 2026-12-16 rule). Its fold is remembered per browser and shared with the list. Esc goes back to the list after closing any
  open form. Every action and saved fact stays reachable, and no route is added; spec #715 (below) replaces this
  paragraph's bar, column and panel as its tickets ship.
- **Requests list in the Triage layout (#597, spec #631, approved 2026-12-14; built in #636):** each row puts the
  title first, as spec #715's rows (below) say, built in #716. Beside the list, the preview shows the
  focused Request in the Request page's component, with the same side panel beside it: the first Request on arrival
  (or the one the person came back from), and the next one as J/K or ↓/↑ move. A click previews and Enter opens the
  page. The preview's bar carries the stepper (each Request counted once, in the current filters and order, over
  the rows loaded so far), the one next action, Open full page, Subscribe or Unsubscribe and the panel toggle. Space folds the preview away,
  giving the list the full width with today's one-line rows and columns (the side panel folds with it, and a click
  opens the page); ] folds the side panel alone. Both folds are remembered per browser. Esc clears checked rows and no
  longer closes the preview. With the list's area at 680px or narrower, the list stands alone and opening goes to the
  page; at 440px rows hide secondary labels and the Project. Saved views, filters, Display, nesting, selection, bulk
  actions and the other list keys work as today, and the list summary takes the preview's place while open. The Inbox
  shows the same Request view beside its own list.
- **The Requests list and Request view polished (map #673, spec #715, approved 2026-12-23; to be built in #716 to
  #721):**
  - **Rows (built in #716):** each row puts the title first, on up to two lines, then cut (read whole by screen readers, shown whole
    in the preview), with the age beside it. A quiet second line holds the status and priority glyphs, the code, the
    Project, label dots, Follow-up of and the follow-ups fold as quiet text, blocked, concerns and due as words in the
    warning ink, and the assignee's avatar (a dashed circle when nobody is assigned). With the preview folded,
    one-line rows take the same choices. One "Requester" Display switch, off by default, acts on both layouts and
    replaces "Submitted by". Priority draws in one colour, Urgent in red.
  - **Toolbar (built in #717):** the status filter is one menu button at every width, with the view's full name and
    its count; its menu lists every view with its count within the shown Project, exact past the newest 50 finished
    Requests. The toolbar's other buttons are borderless icons. Group headers are the name and a bare count, and the
    list's empty lines draw a quiet icon, never the success green.
  - **Bar:** the preview's and the page's bar holds the stepper, the code, Subscribe, More actions (Copy link, Copy
    code, Open full page, Edit Request, then Delete Request last) and one slot. The slot holds your step's button,
    "Add PRD or brief" for whoever can add one while pickup waits on it, "Needs a PRD or brief from ‹name›" for
    everyone else ("Finish the goal" and "Needs a goal from ‹name›" when it waits on the goal, the PRD first),
    "Close opens on ‹date›", or whose step it is. It holds nothing once Closed, and never a greyed button. A Viewer
    reads whose step it is like anyone else. Built in #718.
  - **Column:** the title, a meta line (the stage with the Measuring countdown, a comment count when there are
    comments, Follow-up of), Problem, the Goal with the result beside it once Closed, the PRD, Reviewers while
    Open, Files, the design link, Iterations, then one oldest-first Activity stream. The stream holds what happened
    (reviewers' answers included) among the comments, then your step's actions and the comment box. The "Can’t pick
    up yet" Alert, the Journey outline and the separate Activity timeline go. Built in #719 and #721.
  - **Side panel:** "This Request" (Priority, Assignee, Project, Labels; no Status, Submitted or due tag), the
    follow-up tree (the Original Request, this Request, every direct follow-up; the only place follow-ups are listed),
    then the Requester's card and their five most recent other Requests, or "First Request from ‹name›". On the list
    the panel docks beside the preview only where the preview's reading column keeps at least 420px.
  - **Unchanged:** the list stays 312 to 360px, and the Request page keeps its 1080px rule. Nothing adds a table,
    route, AI call, cron job or `localStorage` key.

### Talking to Lane

- **Bug reports (#595, #599, #606, spec #631, approved 2026-12-14; built in #637 to #640, switched on in #641):** a
  Bug report is a message to Lane's operator about Lane itself going wrong (`GLOSSARY.md`). It is never a Request,
  and the reporter's workspace never sees it. Product copy never says "feedback", "ticket" or "issue".
  - **Who:** every active member, in all three roles, through the "Report a bug" row at the foot of the sidebar or the
    Announcement bar's action. Both open Lane's one popup.
  - **What is sent:** "What went wrong?" (required, 1 to 5,000 characters) and up to three optional screenshots (PNG,
    JPG or WebP, 10 MB each), pasted, dropped or picked. Under "Sent with your report" the popup shows what goes with
    it: the page path (no query string or hash), the workspace, the reporter's name and email, the browser and Lane's
    build. The server takes identity, workspace, build and environment from the session and its own environment, and
    the browser from the request's user-agent; only the page path comes from the browser.
  - **Where it goes:** an issue in the private `Nikhilsharma-lab/lane-bug-reports` repo, never Lane's public repo or
    the workspace. Its title is "Bug report: " plus the first line (about 60 characters, `@` and `#` neutralised). Its
    body lists the report ID and the facts above, with the text in a fenced code block. It is labelled `bug-report`,
    plus `staging` from Lane Staging. Screenshots stay in the private `request-attachments` bucket under
    `bug-reports/<report-id>/`, linked from the issue. A report that becomes Lane work is a new `bug` issue in Lane
    without the reporter's name, email or workspace. Local runs file nothing.
  - **After sending:** the popup closes and a toast thanks the reporter, with no report ID and no promised reply. A
    failure keeps the text and screenshots, shows an Alert and turns Send into Try again.
  - **Limits:** 5 reports per person per hour, on a sliding window. The limit fails open: when Upstash is missing or
    down, the report sends and the server logs one line.
  - **The switch:** reports are off until `LANE_BUG_REPORTS` is `1` and `LANE_GITHUB_ISSUES_TOKEN` is set. While off,
    the row and the bar's action are hidden (the bar keeps its beta note) and the server refuses, so a stale page files
    nothing. The privacy policy's lines about reports are live in production before the switch goes on there. On in
    both since #641: Lane Staging from 2026-12-18, production from 2026-12-23.
  - **Retention:** a report closes when its Lane fix merges. A script Nikhil runs monthly (no cron job) deletes closed
    reports closed more than 60 days ago with their screenshots (so each goes within 90 days of closing, as the privacy
    policy says), and screenshot folders older than a day with no issue.
    Deleting an account deletes the person's reports and screenshots.
  - No table, route, AI call or cron job is added; the two calls are Server Actions. A reporter's list of past reports
    and a "fixed" email are deferred (`DEFERRED.md`, REPORTER FOLLOW-UP).
