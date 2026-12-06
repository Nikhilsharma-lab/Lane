"use client";

import { useEffect, type ComponentProps, type Dispatch, type RefObject, type SetStateAction } from "react";
import type { UseFormGetValues, UseFormReset, UseFormSetError, UseFormSetValue } from "react-hook-form";

import type { TriageResult } from "@/lib/ai/triage";
import { clearIntakeDraft, readIntakeDraft, writeIntakeDraft } from "@/lib/intake-draft";
import type { RequestInput } from "@/lib/request-schema";
import type { useWorkspaceProjects } from "@/components/requests/request-property-pickers";
import type { ReviewerChoice } from "@/components/requests/request-reviewers-picker";
import { TEXT_KEPT } from "@/lib/failure-messages";

import { composerDraft, restoredComposer } from "./intake-session";
import type { createIntakeSession, QueuedAttachment } from "./intake-uploads";
import type { GateFailure } from "./gate-failure";
import type RequestEditor from "./intake-form";
import type { RefusedSave } from "./intake-form";
import type { Stage } from "./intake-form-model";
import type { useIntakeFormFields } from "./use-intake-form-fields";

type Props = ComponentProps<typeof RequestEditor>;

export function useIntakeFormDraft({
  snapshot,
  draftScope,
  session,
  keepsBackup,
  reset,
  setSource,
  setReviewers,
  setReviewQuestion,
  setFailure,
  setProblemError,
  setRestoredDraft,
  setPreviousProblem,
  setPreviousProblemSource,
  setSavedProblem,
  setSavedSolution,
  setTriage,
  setToken,
  setEditedProblem,
  setStage,
  refusedOnOpen,
  setError,
  focusAfterCompose,
  setDraftReady,
  draftReady,
  active,
  initialProjectId,
  projectDefaultAppliedRef,
  restoredDraft,
  draftEdited,
  stage,
  attachments,
  currentValues,
  projects,
  setValue,
  offerReviewers,
  reviewers,
  reviewQuestion,
  triage,
  token,
  editedProblem,
  source,
  getValues,
  previousProblem,
  previousProblemSource,
  editing,
  savedProblem,
  savedSolution,
}: {
  snapshot: string | null;
  draftScope: string;
  session: ReturnType<typeof createIntakeSession>;
  keepsBackup: boolean;
  reset: UseFormReset<RequestInput>;
  setSource: Dispatch<SetStateAction<RequestInput | null>>;
  setReviewers: Dispatch<SetStateAction<ReviewerChoice[]>>;
  setReviewQuestion: Dispatch<SetStateAction<string>>;
  setFailure: Dispatch<SetStateAction<GateFailure | null>>;
  setProblemError: Dispatch<SetStateAction<string | null>>;
  setRestoredDraft: Dispatch<SetStateAction<boolean>>;
  setPreviousProblem: Dispatch<SetStateAction<string>>;
  setPreviousProblemSource: Dispatch<SetStateAction<Pick<RequestInput, "title" | "description"> | null>>;
  setSavedProblem: Dispatch<SetStateAction<string | null>>;
  setSavedSolution: Dispatch<SetStateAction<string | null>>;
  setTriage: Dispatch<SetStateAction<TriageResult | null>>;
  setToken: Dispatch<SetStateAction<string | null>>;
  setEditedProblem: Dispatch<SetStateAction<string>>;
  setStage: Dispatch<SetStateAction<Stage>>;
  refusedOnOpen: RefusedSave | null;
  setError: UseFormSetError<RequestInput>;
  focusAfterCompose: RefObject<"title" | "submit" | "none">;
  setDraftReady: Dispatch<SetStateAction<boolean>>;
  draftReady: boolean;
  active: boolean;
  initialProjectId: string | null;
  projectDefaultAppliedRef: RefObject<boolean>;
  restoredDraft: boolean;
  draftEdited: RefObject<boolean>;
  stage: Stage;
  attachments: QueuedAttachment[];
  currentValues: ReturnType<typeof useIntakeFormFields>["currentValues"];
  projects: ReturnType<typeof useWorkspaceProjects>;
  setValue: UseFormSetValue<RequestInput>;
  offerReviewers: boolean;
  reviewers: ReviewerChoice[];
  reviewQuestion: string;
  triage: TriageResult | null;
  token: string | null;
  editedProblem: string;
  source: RequestInput | null;
  getValues: UseFormGetValues<RequestInput>;
  previousProblem: string;
  previousProblemSource: Pick<RequestInput, "title" | "description"> | null;
  editing: Props["editing"];
  savedProblem: string | null;
  savedSolution: string | null;
}) {
  useEffect(() => {
    // A record of interrupted uploads comes before any draft: its Request
    // exists. Only a record an earlier document left means a reload.
    // An edit draft can only be restored against the exact saved version it
    // started from; never replay stale content over a newer Request.
    if (snapshot !== null) {
      const baseKey = `lane:edit-base:${draftScope}`;
      try {
        if (window.sessionStorage.getItem(baseKey) !== snapshot) clearIntakeDraft(window.sessionStorage, draftScope);
        window.sessionStorage.setItem(baseKey, snapshot);
      } catch {
        clearIntakeDraft(window.sessionStorage, draftScope);
      }
    }
    const lost = session.recoveryRecord();
    const draft = lost || keepsBackup ? null : readIntakeDraft(window.sessionStorage, draftScope);
    const restoreTimer = window.setTimeout(() => {
      if (lost) {
        void session.recover();
      } else if (draft) {
        // intake-session.ts decides what a draft restores.
        const restored = restoredComposer(draft);
        reset(restored.source);
        setSource(restored.source);
        setReviewers(restored.reviewers);
        setReviewQuestion(restored.reviewQuestion);
        setFailure(null);
        setProblemError(null);
        setRestoredDraft(true);
        setPreviousProblem(restored.previousProblem);
        setPreviousProblemSource(restored.previousProblemSource);
        if (snapshot !== null && restored.framing) {
          setSavedProblem(restored.framing.reframedProblem);
          setSavedSolution(restored.framing.extractedSolution);
        }
        if (restored.review) {
          setTriage(restored.review.triage);
          setToken(restored.review.token);
          setEditedProblem(restored.review.editedProblem);
          setStage("framing");
        } else {
          setStage("compose");
        }
      }

      // #280: the dialog reopened after its save was refused: say why, on the step the save was made from.
      if (refusedOnOpen) {
        const failure = refusedOnOpen.failure ?? {
          code: "save_failed" as const,
          message: `Your changes couldn’t be saved. ${TEXT_KEPT} Try again.`,
        };
        setRestoredDraft(false);
        const field = failure.code === "validation" ? failure.field : undefined;
        if (field === "editedProblemText") setProblemError(failure.message);
        else if (field && field !== "reviewers") setError(field, { type: "server", message: failure.message });
        else setFailure(failure);
        if (refusedOnOpen.compose) focusAfterCompose.current = "submit";
      }
      setDraftReady(true);
    }, 0);

    return () => {
      window.clearTimeout(restoreTimer);
    };
  }, [draftScope, keepsBackup, refusedOnOpen, reset, session, setError, snapshot]);

  useEffect(() => {
    if (!draftReady || !active || !initialProjectId || projectDefaultAppliedRef.current) return;
    if (
      restoredDraft ||
      draftEdited.current ||
      stage !== "compose" ||
      attachments.length > 0 ||
      currentValues.projectId
    ) {
      projectDefaultAppliedRef.current = true;
      return;
    }
    // This list came through the workspace/guest guard. Never trust a Project
    // from the URL or overwrite a draft while its options are still loading.
    if (!projects.projects.some((project) => project.id === initialProjectId)) return;
    projectDefaultAppliedRef.current = true;
    setValue("projectId", initialProjectId);
  }, [
    active,
    attachments.length,
    currentValues.projectId,
    draftReady,
    initialProjectId,
    projects.projects,
    restoredDraft,
    setValue,
    stage,
  ]);

  // #78: reviewer picks and their question are restored with the draft, like Project, Labels and Priority.
  const reviewersDraft = offerReviewers ? { people: reviewers, question: reviewQuestion } : undefined;
  /** The draft for the composer as it stands (intake-session.ts). */
  const currentDraft = () =>
    composerDraft({
      stage,
      triage,
      token,
      editedProblem,
      source,
      values: getValues(),
      previousProblem,
      previousProblemSource,
      reviewers: reviewersDraft,
      framing: editing ? { reframedProblem: savedProblem, extractedSolution: savedSolution } : undefined,
    });

  function preserveDraftForSignIn() {
    session.persistDraft(() => writeIntakeDraft(window.sessionStorage, draftScope, currentDraft()));
  }
  return {
    currentDraft,
    preserveDraftForSignIn,
  };
}
