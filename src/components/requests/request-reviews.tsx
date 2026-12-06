"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/arc/button/button";
import { MAX_REVIEWERS, type ReviewerOutline } from "@/lib/request-reviewer-rules";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { couldNotOpen, popupCode, usePopupCode } from "@/components/popup/lazy-popup";
import styles from "./request-timeline.module.css";
import { Placeholder } from "@/components/loading/placeholder";
import { SectionHeading } from "./section-heading";
import { afterPageLoad } from "@/lib/after-page-load";
import { rowControl, useRequestReviews } from "./use-request-reviews";
import { OPTIONAL_LINE, RequestReviewsPlaceholder } from "./request-reviews-placeholder";
import { RequestReviewsRow } from "./request-reviews-row";

// The answer popup's form loads when it first opens, or a moment earlier, when the pointer or focus reaches an answer
// button.
const answerCode = popupCode(() => import("./review-answer-form"));
// Add reviewer's popover loads when the pointer or focus reaches Add reviewer, or once the page is idle
// (after-page-load.ts), never as the panel mounts: that would add its code to a Request preview's first opening (#259).
const addCode = popupCode(() => import("./add-reviewer-popover"));

/**
 * The timeline's Open step: reviews (#134).
 * Optional reviewers look at an Open Request before work starts. Each answers
 * Looks good or raises a concern with a reason. Reviews never block pickup;
 * once work starts the list is a read-only record.
 *
 * #279: every change shows at once and goes back if the server refuses: adding (an Arc popover), removing (with Undo
 * for 10 seconds, which puts the reviewer back exactly as they were), Looks good and Raise a concern (in the Journey
 * popup). Once answered, a reviewer's one button reads Change answer.
 */
export function RequestReviews({
  requestId,
  orgId,
  isGuest,
  revision,
  expected,
  deferred = false,
}: {
  requestId: string;
  orgId: string;
  isGuest: boolean;
  revision?: number;
  /** What the Request already says about its reviewers and this reader, so the loading state holds their shape (#295). */
  expected?: { reviewers: ReviewerOutline[]; open: boolean; canAdd: boolean; canRemove: boolean };
  /** Holds the read back while true. Next sends server reads one at a time, so the journey's own reads go first (#295). */
  deferred?: boolean;
}) {
  const {
    view,
    error,
    busy,
    answering,
    setAnswering,
    answerOpen,
    setAnswerOpen,
    addButton,
    load,
    add,
    remove,
    answer,
    looksGood,
  } = useRequestReviews({ requestId, orgId, revision, deferred });

  // While a change is on its way the buttons wait (it is sent against the list's revision) but keep focus, so focus
  // can rest on the button a change just showed.
  const held = busy || undefined;
  const answerForm = usePopupCode(answerCode, answerOpen, () => couldNotOpen("review-answer", setAnswerOpen));
  const [addPressed, setAddPressed] = useState(false);
  useEffect(() => (isGuest ? undefined : afterPageLoad(addCode.preload)), [isGuest]);
  const addPopover = usePopupCode(addCode, addPressed, () => couldNotOpen("add-reviewer", setAddPressed), {
    ahead: true,
  });
  const answeringReviewer = answering && view?.reviewers.find((r) => r.id === answering.id);

  if (!view && error)
    return (
      <section id="reviewers" aria-label="Reviewers" className={styles.reviews}>
        <SectionHeading level={4}>Reviewers</SectionHeading>
        <p role="alert">{error}</p>
        <Button
          variant="secondary"
          onClick={() => {
            void load();
          }}
        >
          Try again
        </Button>
      </section>
    );
  // #295: laid out as the list will be (Add reviewer's height, the Optional line, a row per saved reviewer), so the
  // journey keeps its height when the reviewers arrive.
  if (!view) return <RequestReviewsPlaceholder expected={expected} />;

  return (
    <section id="reviewers" aria-labelledby="reviewers-heading" className={styles.reviews}>
      <div className={styles.header}>
        <SectionHeading level={4} id="reviewers-heading" tabIndex={-1}>
          Reviewers
        </SectionHeading>
        {view.canAdd &&
          !isGuest &&
          (addPopover ? (
            <addPopover.AddReviewerPopover
              orgId={orgId}
              unavailable={view.unavailable}
              canInvite={view.canInvite}
              slots={MAX_REVIEWERS - view.reviewers.length}
              onAdd={add}
              triggerRef={addButton}
              className={styles.end}
              defaultOpen={addPressed}
            />
          ) : (
            <Button
              variant="ghost"
              className={styles.end}
              onPointerEnter={addCode.preload}
              onFocus={addCode.preload}
              onClick={() => setAddPressed(true)}
            >
              Add reviewer
            </Button>
          ))}
      </div>
      {view.open && <p className={styles.muted}>{OPTIONAL_LINE}</p>}

      {view.reviewers.length ? (
        <ul className={styles.reviewerList}>
          {view.reviewers.map((reviewer) => {
            const ahead = { onPointerEnter: answerCode.preload, onFocus: answerCode.preload };
            return (
              <RequestReviewsRow
                key={reviewer.id}
                view={view}
                reviewer={reviewer}
                ahead={ahead}
                held={held}
                busy={busy}
                setAnswering={setAnswering}
                setAnswerOpen={setAnswerOpen}
                looksGood={looksGood}
                remove={remove}
              />
            );
          })}
        </ul>
      ) : (
        <p className={styles.muted}>{view.open ? "No reviewers yet." : "No reviewers."}</p>
      )}
      {error && <p role="alert">{error}</p>}
      {/* #279: Raise a concern and Change answer open in the Journey popup (Lane's adaptive popup). */}
      <Dialog guardTypedText open={answerOpen} onOpenChange={setAnswerOpen}>
        {answering && (
          <DialogContent
            title={answering.changing ? "Change answer" : "Raise a concern"}
            aria-describedby={undefined}
            returnFocus={() =>
              rowControl(answering.id, "[data-review-answer]") ?? document.getElementById("reviewers-heading")
            }
          >
            {answerForm ? (
              <answerForm.ReviewAnswerForm
                key={`${answering.id}:${answering.changing}:${answering.error}`}
                changing={answering.changing}
                initial={answering.initial}
                error={answering.error}
                onCancel={() => setAnswerOpen(false)}
                onAnswer={(given) => {
                  setAnswerOpen(false);
                  if (answeringReviewer) answer(answeringReviewer, given, answering.changing);
                }}
              />
            ) : (
              <Placeholder label="Loading form" lines={2} />
            )}
          </DialogContent>
        )}
      </Dialog>
    </section>
  );
}
