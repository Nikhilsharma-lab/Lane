"use client";
import { changeAttempt, type ChangeAttempt } from "./change-attempt";
import { useCallback, useEffect, useRef, useState } from "react";
import { useOptimisticAction } from "./use-optimistic-action";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { offerUndo } from "./undo-toast";
import { reviewerKey as keyOf, reviewStateOf } from "@/lib/request-reviewer-rules";
import * as actions from "@/app/(app)/requests/[id]/reviewer-actions";
import { useReportReviewState } from "./pickup-confirmation";
import { withAnswer, withReviewerBack, withReviewersAdded, withoutReviewer } from "./reviewer-changes";
import { focusWithoutScroll } from "@/components/popup/focus";
import type { ReviewAnswer } from "./review-answer-form";
import type { ReviewsView } from "@/lib/data/request-reviews";
import { readRequestPart } from "./request-part-read";
export type View = ReviewsView;
export type Reviewer = View["reviewers"][number];
type Kind = "addReviewers" | "removeReviewer" | "answerReview" | "restoreReviewer";

const LOAD_FAILED = "Couldn’t load reviews. Try again.";
/** Through its read route (decision 8.15), so a save pressed as the page opens never waits on it. */
const readReviews = (requestId: string, orgId: string) =>
  readRequestPart<View>(requestId, "reviews", orgId, LOAD_FAILED);

/** A reviewer's row, found by id, for focus after a change. */
export const rowControl = (id: string, selector: string) =>
  document.querySelector<HTMLElement>(`#reviewers [data-reviewer-id="${id}"] ${selector}`);

export function useRequestReviews({
  requestId,
  orgId,
  revision,
  deferred,
}: {
  requestId: string;
  orgId: string;
  revision?: number;
  deferred: boolean;
}) {
  const runAction = useOptimisticAction();
  const toasts = useToastStack();
  const [view, setShown] = useState<View | null>(null);
  // The list as shown, read by changes and Undo after the render that made them.
  const shown = useRef<View | null>(null);
  const setView = useCallback((next: View | null) => {
    shown.current = next;
    setShown(next);
  }, []);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The answer popup: whose answer, and whether it changes one already given.
  const [answering, setAnswering] = useState<{
    id: string;
    changing: boolean;
    initial: ReviewAnswer;
    error: string;
  } | null>(null);
  const [answerOpen, setAnswerOpen] = useState(false);
  const retry = useRef<ChangeAttempt | null>(null);
  const running = useRef(false);
  // Each change counts up, so a read that a later change overtook never undoes what that change shows.
  const changes = useRef(0);
  const addButton = useRef<HTMLButtonElement>(null);
  const reportReviewState = useReportReviewState();
  // #77: pickup confirms from what this panel last read, which is newer than the
  // page's or the preview's loaded copy once a reviewer is added, removed or answers.
  useEffect(() => {
    if (!view) return;
    reportReviewState(view.requestId, reviewStateOf(view.reviewers.map((r) => ({ ...r, counts: r.active }))));
    return () => reportReviewState(view.requestId, undefined);
  }, [reportReviewState, view]);

  const applyView = useCallback(
    (result: View | { error: string }) => {
      if ("error" in result) {
        setError(result.error || "Couldn’t load reviews.");
        return;
      }
      setError("");
      setView(result);
    },
    [setView],
  );
  const load = useCallback(async () => {
    const at = changes.current;
    const current = () => at === changes.current && !running.current;
    try {
      const result = await readReviews(requestId, orgId);
      if (current()) applyView(result);
    } catch {
      if (current()) setError(LOAD_FAILED);
    }
  }, [applyView, requestId, orgId]);
  useEffect(() => {
    if (deferred) return;
    let active = true;
    // A change made while this read was out shows what it did; the read that change makes comes after it.
    const at = changes.current;
    const current = () => active && at === changes.current && !running.current;
    void readReviews(requestId, orgId)
      .then((result) => {
        if (current()) applyView(result);
      })
      .catch(() => {
        if (current()) setError(LOAD_FAILED);
      });
    return () => {
      active = false;
    };
  }, [applyView, requestId, orgId, revision, deferred]);

  /**
   * Shows `show`'s list at once and sends the change. A refusal puts back the list as it was and says why: inline, or
   * through `onRefused`. A saved change reads the list again, quietly, for the server's own rows.
   */
  async function change(
    kind: Kind,
    input: unknown,
    show: (view: View) => View,
    onRefused?: (message: string) => void,
  ): Promise<{ revision: number } | null> {
    const before = shown.current;
    if (!before || running.current) return null;
    running.current = true;
    changes.current += 1;
    setBusy(true);
    setError("");
    setView(show(before));
    const refused = (message: string) => {
      setView(before);
      if (onRefused) onRefused(message);
      else setError(message);
    };
    const { operationId } = (retry.current = changeAttempt(retry.current, { kind, input }, before.revision));
    try {
      const outcome = await runAction({
        id: requestId,
        waitForPending: true,
        refreshOnError: false,
        run: () => actions[kind]({ orgId, requestId, expectedRevision: before.revision, operationId }, input),
        onError: (message, { thrown, offline }) =>
          refused(thrown && !offline ? "Couldn’t confirm the change. Try again." : message),
      });
      if (outcome.status === "skipped") refused("Couldn’t confirm the change. Try again.");
      if (outcome.status !== "success" || !("success" in outcome.value)) return null;
      retry.current = null;
      const saved = { revision: outcome.value.revision };
      if (shown.current) setView({ ...shown.current, revision: saved.revision });
      void load();
      return saved;
    } catch {
      refused("Couldn’t confirm the change. Try again.");
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function add(people: { nominee: { kind: "member"; userId: string }; name: string }[], note: string) {
    void change("addReviewers", { nominees: people.map((p) => p.nominee), note }, (v) =>
      withReviewersAdded(
        v,
        people.map((p) => ({ key: keyOf(p.nominee), name: p.name })),
        note,
      ),
    );
  }

  async function remove(reviewer: Reviewer) {
    const current = shown.current;
    if (!current) return;
    const { removed } = withoutReviewer(current, reviewer.id);
    if (!removed) return;
    // The row is going, so focus goes to the section's heading.
    focusWithoutScroll(document.getElementById("reviewers-heading"));
    const saved = await change(
      "removeReviewer",
      { reviewerId: reviewer.id },
      (v) => withoutReviewer(v, reviewer.id).shown,
    );
    if (!saved) return;
    // Undo: the same entry back in its place (restoreReviewer), only if nothing changed since.
    const name = removed.entry.name;
    offerUndo(
      toasts,
      `reviewer-removed:${reviewer.id}`,
      { title: "Reviewer removed", description: `${reviewer.name} is no longer asked to review.` },
      {
        undoing: { title: "Putting reviewer back", description: `${name} is going back on the list.` },
        undone: { title: "Reviewer back", description: `${name} is asked to review again, as before.` },
        run: async (failed) =>
          Boolean(
            await change(
              "restoreReviewer",
              { reviewerId: removed.entry.id },
              (v) => withReviewerBack(v, removed),
              failed,
            ),
          ),
      },
    );
  }

  function answer(reviewer: Reviewer, given: ReviewAnswer, changing: boolean) {
    void change(
      "answerReview",
      { reviewerId: reviewer.id, ...given },
      (v) => withAnswer(v, reviewer.id, given),
      (message) => {
        // Refused: the popup comes back with their words and why.
        if (given.kind === "concern" || changing) {
          setAnswering({ id: reviewer.id, changing, initial: given, error: message });
          setAnswerOpen(true);
        } else setError(message);
      },
    );
  }

  function looksGood(reviewer: Reviewer) {
    answer(reviewer, { kind: "looks_good", reason: "" }, false);
    // The answer buttons give way to Change answer, which takes focus.
    requestAnimationFrame(() => focusWithoutScroll(rowControl(reviewer.id, "[data-review-answer]")));
  }

  return {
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
  };
}
