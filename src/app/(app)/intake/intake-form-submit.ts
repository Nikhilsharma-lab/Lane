"use client";

import type { ComponentProps, Dispatch, RefObject, SetStateAction } from "react";
import type { UseFormGetValues, UseFormHandleSubmit, UseFormSetError, UseFormSetFocus } from "react-hook-form";

import { requestLabelKeys } from "@/lib/request-labels";
import { savedFraming, storedShape } from "@/lib/request-framing";
import type { TriageResult } from "@/lib/ai/triage";
import { clearIntakeDraft, writeIntakeDraft } from "@/lib/intake-draft";
import { problemFramingSchema, type RequestInput } from "@/lib/request-schema";
import type { OverviewRequest } from "@/lib/request-overview";
import type { usePendingMutationWriter } from "@/components/requests/pending-mutations-provider";
import { openShellSurface } from "@/components/shell/shell-openers";
import type { useWorkspaceProjects } from "@/components/requests/request-property-pickers";
import type { ReviewerChoice } from "@/components/requests/request-reviewers-picker";
import { hasGuardrailEdits } from "@/lib/request-impact";
import type { requestEditValues } from "@/lib/request-edit";
import { saveNewIntake, saveEditedIntake } from "./intake-save";
import type { useOptimisticAction } from "@/components/requests/use-optimistic-action";

import { runTriage, type IntakeFailure, type TriageResponse } from "./actions";
import { reviewedRequestId } from "./intake-session";
import type { createIntakeSession, QueuedAttachment } from "./intake-uploads";
import { thrownGateFailure, type GateFailure } from "./gate-failure";
import { TEXT_KEPT, isOfflineError } from "@/lib/failure-messages";
import { isOffline } from "@/lib/connection-status";
import { callAction } from "@/lib/action-call";
import type RequestEditor from "./intake-form";
import { earlierDraftFields, type Stage } from "./intake-form-model";
import type { useIntakeFormDraft } from "./use-intake-form-draft";

type Props = ComponentProps<typeof RequestEditor>;

/** Not a hook: RequestEditor calls it once per render, and it hands back the submit path's functions (#478). */
export function createIntakeFormSubmit({
  session,
  setLinkOpen,
  setRestoredDraft,
  setFailure,
  setProblemError,
  previousProblemSource,
  setSource,
  setShowSlowCue,
  editing,
  context,
  setError,
  focusAfterCompose,
  setStage,
  setTriage,
  setToken,
  editedProblem,
  setPreviousProblem,
  setEditedProblem,
  previousProblem,
  setPreviousProblemSource,
  projects,
  createdRow,
  pendingWriter,
  source,
  triage,
  token,
  problemRef,
  original,
  snapshot,
  attachments,
  initialValues,
  savedProblem,
  savedSolution,
  draftScope,
  currentDraft,
  optimistic,
  onCreated,
  offerReviewers,
  reviewers,
  reviewQuestion,
  focusOnShow,
  setReviewersError,
  setFocus,
  active,
  checking,
  projectInFlight,
  metricInFlight,
  getValues,
  composeFormRef,
  validationInFlight,
  handleSubmit,
  setFramingError,
  problemFieldRef,
  solutionFieldRef,
}: {
  session: ReturnType<typeof createIntakeSession>;
  setLinkOpen: Dispatch<SetStateAction<boolean>>;
  setRestoredDraft: Dispatch<SetStateAction<boolean>>;
  setFailure: Dispatch<SetStateAction<GateFailure | null>>;
  setProblemError: Dispatch<SetStateAction<string | null>>;
  previousProblemSource: Pick<RequestInput, "title" | "description"> | null;
  setSource: Dispatch<SetStateAction<RequestInput | null>>;
  setShowSlowCue: Dispatch<SetStateAction<boolean>>;
  editing: Props["editing"];
  context: { orgId: string };
  setError: UseFormSetError<RequestInput>;
  focusAfterCompose: RefObject<"title" | "submit" | "none">;
  setStage: Dispatch<SetStateAction<Stage>>;
  setTriage: Dispatch<SetStateAction<TriageResult | null>>;
  setToken: Dispatch<SetStateAction<string | null>>;
  editedProblem: string;
  setPreviousProblem: Dispatch<SetStateAction<string>>;
  setEditedProblem: Dispatch<SetStateAction<string>>;
  previousProblem: string;
  setPreviousProblemSource: Dispatch<SetStateAction<Pick<RequestInput, "title" | "description"> | null>>;
  projects: ReturnType<typeof useWorkspaceProjects>;
  createdRow: RefObject<OverviewRequest | null>;
  pendingWriter: ReturnType<typeof usePendingMutationWriter>;
  source: RequestInput | null;
  triage: TriageResult | null;
  token: string | null;
  problemRef: RefObject<HTMLTextAreaElement | null>;
  original: ReturnType<typeof requestEditValues> | null;
  snapshot: string | null;
  attachments: QueuedAttachment[];
  initialValues: RequestInput;
  savedProblem: string | null;
  savedSolution: string | null;
  draftScope: string;
  currentDraft: ReturnType<typeof useIntakeFormDraft>["currentDraft"];
  optimistic: ReturnType<typeof useOptimisticAction>;
  onCreated: Props["onCreated"];
  offerReviewers: boolean;
  reviewers: ReviewerChoice[];
  reviewQuestion: string;
  focusOnShow: RefObject<(() => void) | null>;
  setReviewersError: Dispatch<SetStateAction<string | null>>;
  setFocus: UseFormSetFocus<RequestInput>;
  active: boolean;
  checking: boolean;
  projectInFlight: RefObject<boolean>;
  metricInFlight: RefObject<boolean>;
  getValues: UseFormGetValues<RequestInput>;
  composeFormRef: RefObject<HTMLFormElement | null>;
  validationInFlight: RefObject<boolean>;
  handleSubmit: UseFormHandleSubmit<RequestInput, RequestInput>;
  setFramingError: Dispatch<SetStateAction<{ field: "reframedProblem" | "extractedSolution"; message: string } | null>>;
  problemFieldRef: RefObject<HTMLTextAreaElement | null>;
  solutionFieldRef: RefObject<HTMLTextAreaElement | null>;
}) {
  async function checkFraming(data: RequestInput) {
    if (session.getSnapshot().busy) return;
    setLinkOpen(false);
    setRestoredDraft(false);
    setFailure(null);
    setProblemError(null);
    const keepEarlierProblem =
      previousProblemSource?.title === data.title && previousProblemSource?.description === data.description;
    setSource(data);
    setShowSlowCue(false);
    await session.check({
      run: () => callAction(() => (editing ? runTriage(data, context, editing.request.id) : runTriage(data, context))),
      receive: (result: TriageResponse) => {
        if (!result.success) {
          if (result.error.code === "unclear") {
            // The gate refused text nobody could read: its notice says why, and focus goes to the words to change.
            setFailure(result.error);
            focusAfterCompose.current = "none";
            setStage("compose");
            const focusTimeout = window.setTimeout(
              session.guard(() => setFocus("description")),
              0,
            );
            return () => window.clearTimeout(focusTimeout);
          }
          if (result.error.code === "validation" && result.error.field) {
            if (result.error.field === "editedProblemText" || result.error.field === "reviewers") {
              setFailure(result.error);
            } else {
              setError(result.error.field, {
                type: "server",
                message: result.error.message,
              });
              if (result.error.field === "usefulLink") setLinkOpen(true);
              focusAfterCompose.current = "none";
              setStage("compose");
              const field = result.error.field;
              // Optional controls may have just expanded. Wait for their render
              // before moving focus to the rejected field.
              const focusTimeout = window.setTimeout(
                session.guard(() => focusRequestField(field)),
                0,
              );
              return () => window.clearTimeout(focusTimeout);
            }
          } else {
            setFailure(result.error);
          }
          focusAfterCompose.current = "submit";
          setStage("compose");
          return;
        }

        setTriage(result.triage);
        setToken(result.token);
        if (result.triage.classification === "problem") {
          // A fresh classification can change. Keep earlier user wording
          // recoverable, without submitting it as the new Request's framing.
          if (editedProblem) setPreviousProblem(editedProblem);
          setEditedProblem("");
        } else {
          const nextProblem =
            keepEarlierProblem && (editedProblem || previousProblem)
              ? editedProblem || previousProblem
              : (result.triage.reframedProblem ?? "");
          setEditedProblem(nextProblem);
          setPreviousProblem(nextProblem);
          setPreviousProblemSource({ title: data.title, description: data.description });
        }
        setStage("framing");
      },
      failed: (thrown) => {
        setFailure(thrownGateFailure(!isOfflineError(thrown) && !isOffline()));
        focusAfterCompose.current = "submit";
        setStage("compose");
      },
    });
  }

  /** The saved row joins the list's Open group through the overlay at once,
   * before any upload (plan item 2.3). No router refresh: the
   * save already revalidated the list. */
  function showCreatedInList(created: OverviewRequest | undefined) {
    if (!created) return;
    const row = {
      ...created,
      canEdit: true,
      projectName: projects.projects.find((project) => project.id === created.projectId)?.name ?? created.projectName,
    };
    createdRow.current = row;
    pendingWriter?.insert(row);
  }

  async function onConfirm(unchangedSource?: RequestInput) {
    const savingSource = unchangedSource ?? source;
    if (session.getSnapshot().busy || !savingSource || (!unchangedSource && (!triage || !token))) return;
    if (unchangedSource) setSource(unchangedSource);

    if (!unchangedSource && triage?.classification !== "problem") {
      const parsed = problemFramingSchema.safeParse(editedProblem);
      if (!parsed.success) {
        setProblemError(parsed.error.issues[0].message);
        problemRef.current?.focus();
        return;
      }
      setEditedProblem(parsed.data);
    }

    setRestoredDraft(false);
    setFailure(null);
    setProblemError(null);

    // #280: with no files to upload, the dialog closes at once and runs the save; the draft kept here reopens it,
    // everything typed included, if the server refuses.
    if (editing?.saveInBackground && original && snapshot && !attachments.length) {
      const compose = Boolean(unchangedSource);
      const input = {
        requestId: editing.request.id,
        source: savingSource,
        original,
        initialImpact: initialValues.expectedImpact,
        noMeasurableImpactReason: editing.request.noMeasurableImpactReason ?? null,
        unchanged: compose,
        savedProblem,
        savedSolution,
        snapshot,
        token,
        triage,
        editedProblem,
      };
      const patch = {
        kind: "edit" as const,
        title: savingSource.title,
        projectId: savingSource.projectId ?? null,
        projectName: projects.projects.find((project) => project.id === savingSource.projectId)?.name ?? null,
        labelKeys: requestLabelKeys(savingSource),
      };
      session.persistDraft(() => writeIntakeDraft(window.sessionStorage, draftScope, currentDraft()));
      editing.saveInBackground({
        compose,
        run: () => saveEditedIntake(input, context, optimistic, patch),
        clearDraft: () => clearIntakeDraft(window.sessionStorage, draftScope),
      });
      return;
    }

    // #286: with no files to upload, Create closes the composer at once. The list shows the Request, sending, under
    // the id its signed review gave it, so the row keeps its place when the saved one, with its number, replaces it.
    // A save that doesn't land reopens the composer with everything typed and says why. Offline, Create answers in
    // place (#285, C1); with files, the visible upload step stays.
    const sendingId = !editing && !attachments.length && onCreated && !isOffline() ? reviewedRequestId(token) : null;
    let answered = false;
    if (sendingId) {
      pendingWriter?.insert(sendingRow(sendingId, savingSource));
      onCreated?.(sendingId, { open: false, sending: true });
    }
    const reopen = () => {
      if (!sendingId) return;
      pendingWriter?.withdraw(sendingId);
      openShellSurface("composer");
    };
    await session.save({
      title: savingSource.title,
      attachments,
      run: () =>
        editing && original && snapshot
          ? saveEditedIntake(
              {
                requestId: editing.request.id,
                source: savingSource,
                original,
                initialImpact: initialValues.expectedImpact,
                noMeasurableImpactReason: editing.request.noMeasurableImpactReason ?? null,
                unchanged: Boolean(unchangedSource),
                savedProblem,
                savedSolution,
                snapshot,
                token,
                triage,
                editedProblem,
              },
              context,
              optimistic,
            )
          : saveNewIntake({ token, triage, editedProblem, offerReviewers, reviewers, reviewQuestion }, context),
      saved: (result) => {
        answered = true;
        showCreatedInList(result.created);
      },
      failed: (failure, thrown) => {
        answered = true;
        showSaveFailure(failure, thrown, Boolean(unchangedSource), Boolean(sendingId));
        reopen();
      },
    });
    // The save stopped before it was sent (another form's unfinished files): the composer says so.
    if (!answered) reopen();
  }

  /** #286: the Request as the list shows it while it sends: its typed title, Open, with no number yet. */
  function sendingRow(id: string, data: RequestInput): OverviewRequest {
    return {
      id,
      sending: true,
      title: data.title,
      reframedProblem: triage?.classification === "problem" ? null : editedProblem.trim(),
      status: "open",
      createdAt: new Date().toISOString(),
      creatorName: null,
      assigneeName: null,
      assignedTo: null,
      projectId: data.projectId ?? null,
      projectName: projects.projects.find((project) => project.id === data.projectId)?.name ?? null,
      requestType: data.requestType ?? null,
      labelKeys: requestLabelKeys(data),
      priority: data.priority ?? "none",
    };
  }

  /** A save that didn't land: the field it names, or the message on the step it was made from (`compose`). `closed`:
   * the composer closed at Create (#286), so the field takes focus once it shows again. */
  function showSaveFailure(failure: IntakeFailure | null, thrown: unknown, compose: boolean, closed = false) {
    const focusSoon = (focus: () => void) => {
      if (closed) focusOnShow.current = focus;
      else window.setTimeout(session.guard(focus), 0);
    };
    // #286: a connection lost while the save was on its way reads as offline too.
    if (!failure && (isOfflineError(thrown) || isOffline())) {
      // #260 (C1): offline says so; nothing was sent and the text stays.
      setFailure(thrownGateFailure(false));
      setStage(compose ? "compose" : "framing");
      return;
    }
    const message = editing
      ? `Your changes couldn’t be saved. ${TEXT_KEPT} Try again.`
      : `Your Request couldn’t be created. ${TEXT_KEPT} Try again.`;
    const result = { error: failure ?? { code: "save_failed" as const, message, field: undefined } };
    if (
      result.error.code === "validation" &&
      (result.error.field === "projectId" ||
        result.error.field === "requestType" ||
        result.error.field === "expectedImpact")
    ) {
      const field = result.error.field;
      setError(field, { type: "server", message: result.error.message });
      focusAfterCompose.current = "none";
      setStage("compose");
      focusSoon(() => focusRequestField(field));
      return;
    }
    if (result.error.field === "reviewers") {
      // Nothing was created: back to the compose step, where the picker shows why.
      setReviewersError(result.error.message);
      focusAfterCompose.current = "none";
      setStage("compose");
      focusSoon(() => document.getElementById("intake-reviewers")?.focus());
      return;
    }
    if (result.error.code === "validation" && result.error.field === "editedProblemText") {
      setProblemError(result.error.message);
      focusSoon(() => problemRef.current?.focus());
      return;
    } else {
      setFailure(result.error);
    }
    setStage(compose ? "compose" : "framing");
  }

  /** A failed submit focuses the shared measurement controls, or the Goal cards while none is chosen. */
  function revealImpact() {
    const section = document.getElementById("intake-expected-impact");
    (
      section?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      section?.querySelector<HTMLElement>('[role="combobox"]') ??
      section ??
      document.querySelector<HTMLElement>('#intake-goal-cards [role="radio"][tabindex="0"]')
    )?.focus();
  }

  function focusRequestField(field: keyof RequestInput) {
    if (field === "projectId") document.getElementById("intake-project")?.focus();
    else if (field === "requestType") document.getElementById("intake-request-labels")?.focus();
    else if (field === "priority") document.getElementById("intake-priority")?.focus();
    else if (field === "expectedImpact") revealImpact();
    else if (earlierDraftFields.some(({ name }) => name === field))
      document.getElementById("intake-earlier-details")?.focus();
    else setFocus(field);
  }

  function submitForReview() {
    if (
      !active ||
      checking ||
      projectInFlight.current ||
      metricInFlight.current ||
      hasGuardrailEdits(getValues("expectedImpact"))
    )
      return;
    const invalidNumber = [
      ...(composeFormRef.current?.querySelectorAll<HTMLInputElement>('input[type="number"]') ?? []),
    ].find((input) => !input.disabled && (input.validity.badInput || input.validity.customError));
    if (invalidNumber) {
      invalidNumber.focus();
      invalidNumber.reportValidity();
      return;
    }
    if (validationInFlight.current || session.getSnapshot().busy) return;
    validationInFlight.current = true;
    session.syncBusy();
    void handleSubmit(
      session.guard((data) => {
        if (original && editing && data.description.trim() === original.description) {
          // An unchanged description keeps its judgement, so its framing can be reworded but not emptied.
          const framing = savedFraming(
            storedShape({
              classification: editing.request.classification,
              reframedProblem: original.reframedProblem,
              extractedSolution: original.extractedSolution,
            }),
            { reframedProblem: savedProblem, extractedSolution: savedSolution },
          );
          if (!framing.ok) {
            setFramingError(framing);
            (framing.field === "reframedProblem" ? problemFieldRef : solutionFieldRef).current?.focus();
            return;
          }
          void onConfirm(data);
        } else void checkFraming(data);
      }),
      session.guard((fieldErrors) => {
        const firstField = Object.keys(fieldErrors)[0] as keyof RequestInput | undefined;
        if (!firstField) return;
        if (firstField !== "title" && firstField !== "description") {
          if (firstField === "usefulLink") setLinkOpen(true);
          focusRequestField(firstField);
        }
      }),
    )().finally(() => {
      validationInFlight.current = false;
      session.syncBusy();
    });
  }
  return {
    checkFraming,
    onConfirm,
    submitForReview,
  };
}
