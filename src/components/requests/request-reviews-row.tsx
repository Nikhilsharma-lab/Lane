"use client";
import { Button } from "@/components/arc/button/button";
import { isPendingReviewer } from "./reviewer-changes";
import styles from "./request-timeline.module.css";
import type { Reviewer, useRequestReviews, View } from "./use-request-reviews";

type Reviews = ReturnType<typeof useRequestReviews>;

function reviewStatusLabel(reviewer: Reviewer, open: boolean) {
  if (reviewer.decision?.kind === "looks_good") return "Looks good";
  if (reviewer.decision?.kind === "concern") return "Raised a concern";
  if (!open) return "No answer before pickup";
  return "Waiting";
}

export function RequestReviewsRow({
  view,
  reviewer,
  ahead,
  held,
  busy,
  setAnswering,
  setAnswerOpen,
  looksGood,
  remove,
}: {
  view: View;
  reviewer: Reviewer;
  ahead: { onPointerEnter: () => void; onFocus: () => void };
  held: true | undefined;
  busy: boolean;
  setAnswering: Reviews["setAnswering"];
  setAnswerOpen: Reviews["setAnswerOpen"];
  looksGood: Reviews["looksGood"];
  remove: Reviews["remove"];
}) {
  const decision = reviewer.decision;
  const pending = isPendingReviewer(reviewer);
  return (
    <li
      key={reviewer.id}
      data-reviewer-id={reviewer.id}
      data-pending={pending ? "" : undefined}
      className={reviewer.active ? styles.reviewer : `${styles.reviewer} ${styles.inactive}`}
    >
      <span>{reviewer.name}</span>
      <span className={styles.role}>{reviewer.active ? reviewer.role : "No longer in the workspace"}</span>
      <span className={decision?.kind === "concern" ? styles.warning : styles.muted}>
        {reviewStatusLabel(reviewer, view.open)}
      </span>
      <span className={styles.controls}>
        {reviewer.canAnswer &&
          (decision ? (
            <Button
              variant="secondary"
              data-review-answer=""
              aria-disabled={held}
              {...ahead}
              onClick={() => {
                if (busy) return;
                setAnswering({
                  id: reviewer.id,
                  changing: true,
                  initial: { kind: decision.kind, reason: decision.reason },
                  error: "",
                });
                setAnswerOpen(true);
              }}
            >
              Change answer
            </Button>
          ) : (
            <>
              {/* #279 (B13): secondary, so the strip's Pick up stays the one main button. */}
              <Button
                variant="secondary"
                aria-disabled={held}
                onClick={() => {
                  if (!busy) looksGood(reviewer);
                }}
              >
                Looks good
              </Button>
              <Button
                variant="secondary"
                data-review-answer=""
                aria-disabled={held}
                {...ahead}
                onClick={() => {
                  if (busy) return;
                  setAnswering({
                    id: reviewer.id,
                    changing: false,
                    initial: { kind: "concern", reason: "" },
                    error: "",
                  });
                  setAnswerOpen(true);
                }}
              >
                Raise a concern
              </Button>
            </>
          ))}
        {view.canRemove && (
          <Button
            variant="ghost"
            disabled={pending}
            aria-disabled={held}
            aria-label={`Remove ${reviewer.name}`}
            onClick={() => {
              if (!busy) void remove(reviewer);
            }}
          >
            Remove
          </Button>
        )}
      </span>
      {reviewer.note && <p className={`${styles.reason} ${styles.muted}`}>Asked: {reviewer.note}</p>}
      {decision?.kind === "concern" && <p className={styles.reason}>Concern: {decision.reason}</p>}
    </li>
  );
}
