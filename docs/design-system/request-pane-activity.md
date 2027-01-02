# The Request's Activity: the stream, your step and the comment box

The reading column's last part (spec #715, #721), on the Request page and in both previews: one "Activity" section,
then the comment box. It replaced the Journey's outline, its "Requester:" line, its "Release and handover history"
fold and the Activity timeline's day groups. [The composition page](request-pane-composition.md) holds the rest of
the pane.

## The stream

`RequestActivity` (`request-activity.tsx`) draws Arc `CommentThread` with its Lane `events` rows
([the adaptation](arc-sources/log-touch-targets.md)): what happened, oldest first, as quiet rows among the comments
by time. Each row is its icon in the avatars' column, who, the words and `LocalTime` (B5), then its facts under it.
`request-activity-model.ts` words them, from the saved Request in the first render and from the journey's read once
it arrives (it follows the live Request, B1); a name only the read brings is held one name wide.

| Row                                              | Facts under it                                                                                                                                                                                                 |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ‹filer› requested this                           | A Follow-up Request's reason, as prose                                                                                                                                                                         |
| ‹reviewer› said it looks good / raised a concern | The concern's text; only after pickup, while the Reviewers section has gone                                                                                                                                    |
| ‹assignee› picked it up                          | The current assignee names it (decision 5)                                                                                                                                                                     |
| ‹assignee› marked it Done                        | Drawn only while the Done time is saved (Reopen clears it)                                                                                                                                                     |
| Release recorded / Release corrected by ‹name›   | A correction's reason; Released, Audience, Due; Evidence (links open in a new tab, B21); the value before release; a fixed window; while Measuring, the last one says the due date won't close it (decision 6) |
| Handed over by ‹name›                            | The reason; "‹from› → ‹to›"; Released, Audience, Due; Evidence                                                                                                                                                 |
| Incorrect release voided by ‹name›               | The reason; the voided release's Released, Audience, Due and Evidence                                                                                                                                          |
| closed it with the result / without a result     | A measured close's evidence and observed window (the result itself sits beside the Goal, #719)                                                                                                                 |
| corrected the ‹field›                            | The corrected value and the correction, then "Reason: …"                                                                                                                                                       |

The release history's rows keep its old list's words (`historyLine`, now `HISTORY` in the model) and, as that list
did, each keeps its reason, audience and evidence. Steps that haven't happened have no row. There are no day groups.
Written reasons stop at `--lane-prose-width`; the
rows' own lines keep the column's width. "requested this" names whoever filed it: a handover is its own row, so the
current Requester isn't written back into the past. Comments keep the thread's rows, `readOnly`, mentions, links in a
new tab, "Sending…" while posting and failure recovery (`usePendingComments`).

## Your step

After the stream, the current step's actions (`JourneyStepActions`, `currentStep()` in `request-timeline-model.ts`):
only what the reader can take now, every one plain (the bar's slot holds the one filled copy), never greyed and with
no instruction for someone else. Today's split holds (decision 8): Reopen on Done (B32) and Create follow-up Request
on Measuring and Closed (#563) are visible buttons; More holds Close without a result, Correct release, Hand over and
Void incorrect release, last and apart (B36). Whoever may mark it Done gets a plain Mark Done here (the lifecycle
button, with its #280 guard; decision 4). While a move waits on its read the step offers nothing (B1, C2-4), and
before the read arrives the server's outline holds the buttons at their size (#295). A Viewer gets none.

The forms stay the Journey popup (`JourneyStepForm`); focus goes back to the button on Cancel and to the Activity
heading after a save. The bar's Record release, Close Request and Close without a result scroll the column to the
step's own button and press it (`jumpTo`, #699); the meta line's "‹n› comments" and the comment box's Escape go to
`#activity-heading`.

## The comment box

`CommentForm` in `CommentDock`, after the section, for anyone in the workspace, Viewers too (#661):

- **640px and wider:** the wrapper (`.activity`) adds no box, so the box is sticky to the whole column: pinned to the
  column's foot while the brief scrolls, covering the column's bottom padding. At exactly 640 (Lane's phone width, where
  the page scrolls) it is pinned to the screen's foot the same way.
- **Below 640px** (the window, a media query): the wrapper is a box, so the box is sticky inside Activity, out of the
  way while the brief is read and at the screen's foot once Activity is in view. At 640px and below the column draws
  no scroll box (the page scrolls), or the box would stick to a box that never scrolls.
- **Focused on a phone** it rides above the keyboard: `useKeyboardInset` sets `--keyboard-inset`, the box's `bottom`.

The page's and the preview's skeletons hold the heading, two rows, a comment and the pinned box (B27,
`ActivitySkeleton`).

## Check before accepting

`request-activity-first-render.test.ts` covers the rows by stage, oldest first, with comments by time, the facts, a
reviewer's answer after pickup and the step's actions; `request-timeline-model-steps.test.ts` and
`request-timeline-model-reopen-and-live.test.ts` the step. `e2e/request-activity-column.spec.ts` measures the pinned
and sticky box and the keyboard; `e2e/request-journey-current.spec.ts` follows the moves with no reload.
