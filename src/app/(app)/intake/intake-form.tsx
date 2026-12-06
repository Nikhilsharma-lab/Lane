"use client";

import { requestLabelKeys } from "@/lib/request-labels";
import { useStableRouter } from "@/components/shell/stable-router";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";

import { Alert } from "@/components/arc/alert/alert";
import { savedFraming, storedShape } from "@/lib/request-framing";
import { IntakeNavigationGuard, type RegisterIntakeCloseAttempt } from "@/components/requests/intake-navigation-guard";
import type { TriageResult } from "@/lib/ai/triage";
import { clearIntakeDraft, intakeDraftScope, readIntakeDraft, writeIntakeDraft } from "@/lib/intake-draft";
import { validateAttachmentMetadata, validateAttachmentSelection } from "@/lib/request-attachments";
import { problemFramingSchema, requestSchema, newRequestSchemaFor, type RequestInput } from "@/lib/request-schema";
import { cn } from "@/lib/utils";
import type { OverviewRequest } from "@/lib/request-overview";
import { WORKSPACE_SWITCH_EVENT } from "@/lib/workspace-switch-guard";
import { clearUnfinishedUploads, readUnfinishedUploads, writeUnfinishedUploads } from "@/lib/unfinished-uploads";
import { usePendingMutationWriter } from "@/components/requests/pending-mutations-provider";
import { openShellSurface } from "@/components/shell/shell-openers";
import { requestCreatedToast } from "@/components/requests/request-created-toast";
import { useWorkspaceProjects } from "@/components/requests/request-property-pickers";
import type { ReviewerChoice } from "@/components/requests/request-reviewers-picker";
import { hasGuardrailEdits, type ExpectedImpactDraft } from "@/lib/request-impact";
import { createEmptyMeasurementPlan } from "@/lib/request-measurement";

import type { RequestDetail } from "@/components/requests/detail-view";
import {
  editChangesContent,
  requestEditValues,
  requestEditSnapshot,
  requestEditSourceSchema,
} from "@/lib/request-edit";
import { framingChanges } from "@/lib/request-framing";
import { reviewResetWarning } from "@/lib/review-reset";
import { EMPTY_METRIC_IMPACT } from "@/lib/request-impact";
import { saveNewIntake, saveEditedIntake } from "./intake-save";
import { useOptimisticAction, useServerRefresh } from "@/components/requests/use-optimistic-action";

import styles from "./intake-form.module.css";

import { discardAttachmentUpload, finalizeAttachmentUpload, prepareAttachmentUpload } from "./attachment-actions";
import { runTriage, type IntakeFailure, type SaveResponse, type TriageResponse } from "./actions";
import { composerDraft, restoredComposer, reviewedRequestId } from "./intake-session";
import { createIntakeSession, type QueuedAttachment } from "./intake-uploads";
import { uploadToSignedUrl } from "./intake-uploads-signed-url";
import { gateFailureNotice, thrownGateFailure, type GateFailure } from "./gate-failure";
import { TEXT_KEPT, isOfflineError } from "@/lib/failure-messages";
import { isOffline } from "@/lib/connection-status";
import { callAction } from "@/lib/action-call";
import { KeyCap } from "@/components/keyboard/key-caps";
import {
  earlierDraftFields,
  emptyRequest,
  hasText,
  parseExpectedImpact,
  shownFields,
  type Stage,
} from "./intake-form-model";
import { ComposerOfflineLine } from "./intake-form-notices";
import { IntakeFormCompose } from "./intake-form-compose";
import { IntakeFormChecking, IntakeFormReview } from "./intake-form-review";
import { IntakeFormFilesChecking, IntakeFormLostFiles, IntakeFormUploads } from "./intake-form-files";
import { IntakeFormComposeFooter, IntakeFormReviewFooter } from "./intake-form-footer";

/** #280: an Edit Request save the dialog runs once it has closed, so Save closes at once. `compose` says which step
 * the save was made from; `clearDraft` drops the kept draft once the save lands. */
export type BackgroundSave = { run: () => Promise<SaveResponse>; compose: boolean; clearDraft: () => void };
/** #280: why the dialog's background save was refused; the editor reopens on the step it was made from and says so. */
export type RefusedSave = { failure: IntakeFailure | null; compose: boolean };

export default function RequestEditor({
  context,
  draftOwnerId,
  active = true,
  onCreated,
  onBusyChange,
  onCancelCheckChange,
  registerCloseAttempt,
  initialProjectId = null,
  editing,
  canAddReviewers = false,
  withoutPrediction = false,
  guided = false,
  keepsBackup = false,
}: {
  /** #217: opened from the first-run guide, so each step says what it is for as the person goes. */
  guided?: boolean;
  /** #285 (spec story 29): after Discard, start empty and leave the tab's draft as the backup until something is typed. */
  keepsBackup?: boolean;
  context: { orgId: string };
  draftOwnerId: string;
  active?: boolean;
  /** The Request exists and the composer is done. `open` asks to go to it now; `created` is its list row. #286:
   * `sending` closes the composer while the save runs; the composer stays this draft's until it lands. */
  onCreated?: (requestId: string, options: { open: boolean; created?: OverviewRequest; sending?: boolean }) => void;
  onBusyChange?: (busy: boolean) => void;
  /** Decision 2026-10-21 (critique 2.3): a way to abandon the problem check while it runs, null otherwise. The composer's X and Esc use it. */
  onCancelCheckChange?: (cancel: (() => void) | null) => void;
  registerCloseAttempt?: RegisterIntakeCloseAttempt;
  initialProjectId?: string | null;
  /** `saveLabel` names the save button when the edit has one purpose ("Save goal", #261); else "Save changes".
   * `backLabel` names the review step's way back ("Back to editing", #280). With `saveInBackground` a save with no
   * files to upload is handed to the dialog, which closes at once; `refused` is that save's refusal on reopening. */
  editing?: {
    request: RequestDetail;
    onSaved: () => void;
    saveLabel?: string;
    backLabel?: string;
    saveInBackground?: (save: BackgroundSave) => void;
    refused?: RefusedSave | null;
  };
  /** #78: non-guests can ask people to review while creating. Not offered when editing. */
  canAddReviewers?: boolean;
  /** #212: a Guest's Request has no prediction (Expected impact); the Member who takes it on writes it. */
  withoutPrediction?: boolean;
}) {
  // The closed composer stays mounted: a URL change must not re-render it (#296).
  const router = useStableRouter();
  const optimistic = useOptimisticAction();
  const refresh = useServerRefresh();
  const [original] = useState(() => (editing ? requestEditValues(editing.request) : null));
  const [snapshot] = useState(() => (editing ? requestEditSnapshot(editing.request) : null));
  const [initialValues] = useState<RequestInput>(() =>
    original
      ? { ...original, expectedImpact: original.expectedImpact ?? { ...EMPTY_METRIC_IMPACT, unit: "" } }
      : emptyRequest,
  );
  const [refusedOnOpen] = useState(() => editing?.refused ?? null);
  const [savedProblem, setSavedProblem] = useState(original?.reframedProblem ?? null);
  const [savedSolution, setSavedSolution] = useState(original?.extractedSolution ?? null);
  const [framingError, setFramingError] = useState<{
    field: "reframedProblem" | "extractedSolution";
    message: string;
  } | null>(null);
  const problemFieldRef = useRef<HTMLTextAreaElement>(null);
  const solutionFieldRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToastStack();
  const [formStage, setStage] = useState<Stage>("compose");
  const [linkOpen, setLinkOpen] = useState(false);
  const projects = useWorkspaceProjects();
  const [triage, setTriage] = useState<TriageResult | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [source, setSource] = useState<RequestInput | null>(null);
  const [editedProblem, setEditedProblem] = useState("");
  const [problemError, setProblemError] = useState<string | null>(null);
  const [failure, setFailure] = useState<GateFailure | null>(null);
  const [fileFailure, setFileFailure] = useState<string | null>(null);
  const [showSlowCue, setShowSlowCue] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [restoredDraft, setRestoredDraft] = useState(false);
  const [queuedAttachments, setAttachments] = useState<QueuedAttachment[]>([]);
  const [reviewers, setReviewers] = useState<ReviewerChoice[]>([]);
  const [reviewQuestion, setReviewQuestion] = useState("");
  const [reviewersError, setReviewersError] = useState<string | null>(null);
  const offerReviewers = canAddReviewers && !editing;
  // The saved row, handed to the composer so the list shows it at once.
  const createdRow = useRef<OverviewRequest | null>(null);
  const pendingWriter = usePendingMutationWriter();
  const [projectBusy, setProjectBusy] = useState(false);
  const projectInFlight = useRef(false);
  const [metricBusy, setMetricBusy] = useState(false);
  const metricInFlight = useRef(false);
  const projectDefaultApplied = useRef(false);
  const draftEdited = useRef(false);
  const validationInFlight = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const failureRef = useRef<HTMLDivElement>(null);
  // #260 (C1): the review step's failure is brought into view, so a Create that didn't save never looks like nothing happened.
  const reviewFailureRef = useRef<HTMLDivElement>(null);
  // Where focus goes when the compose step shows again: the title by default,
  // the primary button after a gate failure, nowhere when a field takes it.
  const focusAfterCompose = useRef<"title" | "submit" | "none">("title");
  // #286: a save refused after Create closed the composer names a field to go to once the composer shows again.
  const focusOnShow = useRef<(() => void) | null>(null);
  const formId = useId();
  const problemRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const composeFormRef = useRef<HTMLFormElement>(null);
  const attachFilesButtonRef = useRef<HTMLButtonElement>(null);
  const [previousProblem, setPreviousProblem] = useState("");
  const [previousProblemSource, setPreviousProblemSource] = useState<Pick<
    RequestInput,
    "title" | "description"
  > | null>(null);
  const draftScope = intakeDraftScope(draftOwnerId, context.orgId) + (editing ? `:edit:${editing.request.id}` : "");
  // One owner for this keyed form. Hiding the retained portal does not detach it.
  const [session] = useState(() =>
    createIntakeSession({
      scope: draftScope,
      prepare: (input) => callAction(() => prepareAttachmentUpload(input, context)),
      finalize: (input) => callAction(() => finalizeAttachmentUpload(input, context)),
      discard: (input) => callAction(() => discardAttachmentUpload(input, context)),
      put: uploadToSignedUrl,
      record: {
        read: () => readUnfinishedUploads(window.sessionStorage, draftScope),
        write: (record) => writeUnfinishedUploads(window.sessionStorage, draftScope, record),
        clear: () => clearUnfinishedUploads(window.sessionStorage, draftScope),
      },
      clearDraft: () => clearIntakeDraft(window.sessionStorage, draftScope),
    }),
  );
  const uploadState = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const createdRequestId = uploadState.requestId;
  const attachments = createdRequestId ? uploadState.files : queuedAttachments;
  const lostUploads = uploadState.lost;
  const mutationBusy = uploadState.busy;
  const stage: Stage =
    uploadState.phase === "idle"
      ? formStage
      : uploadState.phase === "saving"
        ? "creating"
        : uploadState.phase === "recovery"
          ? "attachment_recovery"
          : uploadState.phase === "reconciling"
            ? "uploads_checking"
            : uploadState.phase === "lost"
              ? "uploads_lost"
              : uploadState.phase;
  function finishCreatedRequest(requestId: string, { open = false }: { open?: boolean } = {}) {
    setStage("complete");
    if (editing) {
      editing.onSaved();
      refresh();
      return;
    }
    if (onCreated) {
      onCreated(requestId, { open, created: createdRow.current?.id === requestId ? createdRow.current : undefined });
      return;
    }
    if (!open) toast(requestCreatedToast({}));
    router.push(`/requests/${requestId}`);
  }

  const presentation = useEffectEvent(() => ({
    busy: (value: boolean) =>
      onBusyChange?.(value || projectInFlight.current || metricInFlight.current || validationInFlight.current),
    finish: (id: string, options?: { open?: boolean }) => finishCreatedRequest(id, options),
    cancelCheck: (cancel: (() => boolean) | null) =>
      onCancelCheckChange?.(
        cancel
          ? () => {
              if (!cancel()) return;
              focusAfterCompose.current = "submit";
              setStage("compose");
            }
          : null,
      ),
  }));
  useLayoutEffect(() => {
    session.attach(presentation());
    return () => {
      void session.detach();
    };
  }, [session]);
  useLayoutEffect(() => {
    session.bind(presentation());
    session.syncBusy();
  });

  const {
    control,
    register,
    handleSubmit,
    getValues,
    reset,
    setError,
    setFocus,
    setValue,
    subscribe,
    trigger,
    formState: { errors, isSubmitted },
  } = useForm<RequestInput, unknown, RequestInput>({
    // A Guest's new Request is checked without a prediction (#212).
    resolver: zodResolver(
      (editing ? requestEditSourceSchema : newRequestSchemaFor(withoutPrediction)) as typeof requestSchema,
    ),
    defaultValues: initialValues,
  });

  // Typing in the title and description renders nothing: both fields are uncontrolled, and the
  // form watches only the values it shows (the properties row, the earlier-draft details, the
  // measurement editor's own value). A whole-form watch would hand out a fresh clone of every
  // value on each keystroke and render the entire composer with it. The draft is persisted on
  // every change through the render-free subscription below.
  const [affectedPeople, desiredChange, observedEvidence, uncertainty, projectId, requestType, priority, labelKeys] =
    useWatch({ control, name: shownFields });
  // #280 (B8): only a changed description is checked again; a new title keeps the saved judgement and framing.
  const descriptionUnchanged = useWatch({
    control,
    name: "description",
    compute: (description) => Boolean(editing && original && description?.trim() === original.description),
  });
  const hasLink = useWatch({ control, name: "usefulLink", compute: hasText });
  // #280 (B9): an edit that changes the Request's content clears every review answer; the footer says whose.
  const valuesChangeContent = useWatch({
    control,
    compute: (values) => Boolean(editing && original && editChangesContent(values, original, original)),
  });
  // Expected impact keeps its identity until its content changes, so the measurement editor can
  // skip every render its own value did not cause.
  const expectedImpact = useWatch({ control, name: "expectedImpact", compute: parseExpectedImpact });
  const changeExpectedImpact = useCallback(
    (value: ExpectedImpactDraft) => {
      draftEdited.current = true;
      setValue("expectedImpact", value, { shouldDirty: true, shouldValidate: isSubmitted });
    },
    [isSubmitted, setValue],
  );
  // Choosing "No measurable impact" keeps the measured plan typed so far; switching back restores it (#153).
  const measuredPlanBeforeChoice = useRef<ExpectedImpactDraft | null>(null);
  const chooseImpact = useCallback(
    (choice: "measure" | "none") => {
      const current = getValues("expectedImpact");
      if (choice === "none") {
        if (current?.kind === "no_measurable_impact") return;
        if (current) measuredPlanBeforeChoice.current = parseExpectedImpact(current);
        changeExpectedImpact({ kind: "no_measurable_impact", reason: "" });
        return;
      }
      if (current?.kind !== "no_measurable_impact") return;
      changeExpectedImpact(measuredPlanBeforeChoice.current ?? createEmptyMeasurementPlan());
    },
    [changeExpectedImpact, getValues],
  );
  const currentValues = useMemo(
    () => ({
      affectedPeople: affectedPeople ?? "",
      desiredChange: desiredChange ?? "",
      observedEvidence: observedEvidence ?? "",
      uncertainty: uncertainty ?? "",
      projectId: projectId ?? null,
      requestType: requestType ?? null,
      labelKeys,
      priority: priority ?? "none",
      expectedImpact,
    }),
    [
      affectedPeople,
      desiredChange,
      observedEvidence,
      uncertainty,
      projectId,
      requestType,
      priority,
      labelKeys,
      expectedImpact,
    ],
  );

  const checking = stage === "checking";
  const creating = stage === "creating";
  // The shortcut hint names the platform's key. The server knows no platform,
  // so the hint renders only on the client, to the left of a right-aligned
  // button: its arrival moves nothing.
  const shortcutHint = useSyncExternalStore(
    useCallback(() => () => {}, []),
    () => (/Mac|iPhone|iPad|iPod/.test(`${navigator.platform} ${navigator.userAgent}`) ? "⌘ Enter" : "Ctrl Enter"),
    () => null,
  );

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
    if (!draftReady || !active || !initialProjectId || projectDefaultApplied.current) return;
    if (
      restoredDraft ||
      draftEdited.current ||
      stage !== "compose" ||
      attachments.length > 0 ||
      currentValues.projectId
    ) {
      projectDefaultApplied.current = true;
      return;
    }
    // This list came through the workspace/guest guard. Never trust a Project
    // from the URL or overwrite a draft while its options are still loading.
    if (!projects.projects.some((project) => project.id === initialProjectId)) return;
    projectDefaultApplied.current = true;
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
  const persistDraft = useEffectEvent(() => {
    if (
      !draftReady ||
      (keepsBackup && !draftEdited.current) ||
      session.getSnapshot().requestId ||
      stage === "uploads_checking" ||
      stage === "uploads_lost"
    )
      return true;
    try {
      return session.persistDraft(() => writeIntakeDraft(window.sessionStorage, draftScope, currentDraft()));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    persistDraft();
  }, [
    draftReady,
    draftScope,
    editedProblem,
    source,
    stage,
    token,
    triage,
    previousProblem,
    previousProblemSource,
    reviewers,
    reviewQuestion,
    savedProblem,
    savedSolution,
  ]);
  // Every value change, keystrokes included, without a render of the form.
  useEffect(
    () =>
      subscribe({
        formState: { values: true },
        callback: () => {
          persistDraft();
        },
      }),
    [subscribe],
  );

  useEffect(() => {
    if (!active || !draftReady) return;
    const focusField = focusOnShow.current;
    focusOnShow.current = null;
    if (focusField) {
      focusField();
      return;
    }
    if (stage !== "compose") {
      headingRef.current?.focus();
      return;
    }
    const target = focusAfterCompose.current;
    focusAfterCompose.current = "title";
    if (target === "title") {
      if (window.matchMedia("(pointer: coarse)").matches) composeFormRef.current?.focus({ preventScroll: true });
      else setFocus("title");
    } else if (target === "submit") {
      submitRef.current?.focus();
      failureRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [active, draftReady, setFocus, stage]);

  useEffect(() => {
    if (active && failure && stage === "framing") reviewFailureRef.current?.scrollIntoView({ block: "nearest" });
  }, [active, failure, stage]);

  useEffect(() => {
    if (!checking) return;
    const timer = window.setTimeout(() => setShowSlowCue(true), 5_000);
    return () => window.clearTimeout(timer);
  }, [checking]);

  const hasPendingUploads =
    Boolean(createdRequestId) && attachments.some((attachment) => attachment.status !== "uploaded");

  const busy =
    stage !== "complete" &&
    (checking || creating || stage === "uploading" || mutationBusy || projectBusy || metricBusy);

  const blocksWorkspaceSwitch =
    stage !== "complete" && (busy || attachments.some((attachment) => attachment.status !== "uploaded"));
  useEffect(() => {
    if (stage === "complete") return;
    // A workspace switch reloads the document, including a closed composer's
    // in-memory File objects. Text drafts already have workspace-scoped storage.
    const blockSwitch = (event: Event) => {
      if (blocksWorkspaceSwitch || !persistDraft()) event.preventDefault();
    };
    window.addEventListener(WORKSPACE_SWITCH_EVENT, blockSwitch);
    return () => window.removeEventListener(WORKSPACE_SWITCH_EVENT, blockSwitch);
  }, [blocksWorkspaceSwitch, stage]);

  useEffect(() => {
    if (active || stage === "complete" || !hasPendingUploads) return;
    // The hidden composer retains File objects across in-app navigation, but a
    // full reload would still discard unfinished uploads and their retry state.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [active, hasPendingUploads, stage]);

  // A restored draft is announced here, once: this region is always mounted,
  // so its new text is read, and the visible notice is not a live region.
  const liveStatus =
    restoredDraft && !checking && !creating
      ? "Your unsaved Request was restored."
      : stage === "framing" && triage
        ? "Your Request is ready to review."
        : creating
          ? editing
            ? "Saving changes."
            : "Creating the Request."
          : stage === "uploading"
            ? "Uploading Request files."
            : "";

  function addFiles(files: File[]) {
    setFileFailure(null);
    const next = files.map((file) => ({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    }));

    for (const metadata of next) {
      const validation = validateAttachmentMetadata(metadata);
      if (!validation.valid) {
        setFileFailure(validation.message);
        return;
      }
    }

    const selection = validateAttachmentSelection([
      ...attachments.map((attachment) => ({
        fileName: attachment.file.name,
        mimeType: attachment.file.type,
        sizeBytes: attachment.file.size,
      })),
      ...next,
    ]);
    if (!selection.valid) {
      setFileFailure(selection.message);
      return;
    }

    setAttachments((current) => [
      ...current,
      ...files.map((file) => ({
        key: crypto.randomUUID(),
        file,
        status: "queued" as const,
        progress: 0,
        attachmentId: null,
        error: null,
      })),
    ]);
  }

  function removeQueuedFile(key: string) {
    setAttachments((current) => current.filter((attachment) => attachment.key !== key));
    setFileFailure(null);
  }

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

  function openLostRequest() {
    session.openLost();
  }
  function dismissLostUploads() {
    session.dismissLost();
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

  async function retryAttachments(failed: QueuedAttachment[]) {
    await session.retry(failed.map((file) => file.key));
  }
  async function retryFailedFiles() {
    await session.retry();
  }
  async function removeFailedFile(attachment: QueuedAttachment) {
    await session.remove(attachment.key);
  }
  async function continueWithoutFailedFiles() {
    await session.continueWithout();
  }

  function preserveDraftForSignIn() {
    session.persistDraft(() => writeIntakeDraft(window.sessionStorage, draftScope, currentDraft()));
  }

  // One handler for both steps: Cmd/Ctrl+Enter is the primary action wherever
  // focus is in the composer, including its portalled property menus.
  function onComposerKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!active || event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.defaultPrevented) return;
    if (stage === "compose") {
      event.preventDefault();
      submitForReview();
    } else if (stage === "framing") {
      event.preventDefault();
      if (failure?.code === "review_expired" && source) void checkFraming(source);
      else void onConfirm();
    }
  }

  const composing = stage === "compose" || checking;
  const framingReworded =
    Boolean(original) &&
    ((savedProblem ?? "").trim() !== (original?.reframedProblem ?? "").trim() ||
      (savedSolution ?? "").trim() !== (original?.extractedSolution ?? "").trim());
  // Incomplete guardrails and recovered pending changes must be resolved first.
  const guardrailEditing = hasGuardrailEdits(currentValues.expectedImpact);
  const reviewing = stage === "framing" || creating;
  // A review step follows a changed description, which is always a change of content.
  const resetNote =
    editing && (reviewing || valuesChangeContent || framingReworded)
      ? reviewResetWarning(editing.request.answeredReviews)
      : null;
  // #280: what the re-check does to the framing saved before it.
  const savedFramingChanges =
    editing && original && triage
      ? framingChanges(original, {
          classification: triage.classification,
          reframedProblem: editedProblem,
          extractedSolution: triage.extractedSolution,
        })
      : [];
  // Compose shows gate failures; review-step failures keep their own alert.
  const gateNotice = composing && failure ? gateFailureNotice(failure) : null;
  const shortcut = shortcutHint && <KeyCap className={styles.shortcut}>{shortcutHint}</KeyCap>;

  function onProjectBusyChange(value: boolean) {
    projectInFlight.current = value;
    setProjectBusy(value);
    session.syncBusy();
  }

  function onMetricBusyChange(value: boolean) {
    metricInFlight.current = value;
    setMetricBusy(value);
    session.syncBusy();
  }

  async function finishLink() {
    if (await trigger("usefulLink")) setLinkOpen(false);
    else setFocus("usefulLink");
  }

  /** A failed submit focuses the shared measurement controls. */
  function revealImpact() {
    const section = document.getElementById("intake-expected-impact");
    (
      section?.querySelector<HTMLElement>('[aria-invalid="true"]') ??
      section?.querySelector<HTMLElement>('[role="combobox"]') ??
      section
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

  return (
    <div className={cn(styles.composer, styles.dialog)} onKeyDown={onComposerKeyDown}>
      {active && stage !== "complete" && (creating || hasPendingUploads) && (
        <IntakeNavigationGuard
          creating={creating}
          onLeave={() => {
            void session.leave();
          }}
          registerCloseAttempt={stage === "uploading" ? registerCloseAttempt : undefined}
        />
      )}
      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {active ? liveStatus : ""}
      </p>
      <div className={styles.scroll}>
        {active && <ComposerOfflineLine />}
        {uploadState.error && <Alert tone="danger" title={uploadState.error} />}
        {composing && (
          <IntakeFormCompose
            formId={formId}
            composeFormRef={composeFormRef}
            checking={checking}
            draftEditedRef={draftEdited}
            projectBusy={projectBusy}
            metricBusy={metricBusy}
            submitForReview={submitForReview}
            addFiles={addFiles}
            restoredDraft={restoredDraft}
            control={control}
            errors={errors}
            stage={stage}
            setFocus={setFocus}
            register={register}
            guided={guided}
            context={context}
            currentValues={currentValues}
            setValue={setValue}
            projects={projects}
            onProjectBusyChange={onProjectBusyChange}
            getValues={getValues}
            offerReviewers={offerReviewers}
            reviewers={reviewers}
            draftOwnerId={draftOwnerId}
            reviewersError={reviewersError}
            setReviewers={setReviewers}
            setReviewersError={setReviewersError}
            reviewQuestion={reviewQuestion}
            setReviewQuestion={setReviewQuestion}
            linkOpen={linkOpen}
            setLinkOpen={setLinkOpen}
            hasLink={hasLink}
            finishLink={finishLink}
            attachFilesButtonRef={attachFilesButtonRef}
            fileInputRef={fileInputRef}
            withoutPrediction={withoutPrediction}
            editing={editing}
            chooseImpact={chooseImpact}
            isSubmitted={isSubmitted}
            changeExpectedImpact={changeExpectedImpact}
            active={active}
            onMetricBusyChange={onMetricBusyChange}
            savedProblem={savedProblem}
            problemFieldRef={problemFieldRef}
            framingError={framingError}
            setSavedProblem={setSavedProblem}
            setFramingError={setFramingError}
            savedSolution={savedSolution}
            solutionFieldRef={solutionFieldRef}
            setSavedSolution={setSavedSolution}
            previousProblem={previousProblem}
            fileFailure={fileFailure}
            attachments={attachments}
            removeQueuedFile={removeQueuedFile}
            gateNotice={gateNotice}
            failureRef={failureRef}
            preserveDraftForSignIn={preserveDraftForSignIn}
          />
        )}
        {(checking || (creating && !triage)) && (
          // Plan item 2.3: the gate acknowledges within a frame with the review
          // step's shape. The compose form above stays mounted but hidden, so
          // its values, number text, disclosure state and files survive a failure.
          <IntakeFormChecking headingRef={headingRef} creating={creating} showSlowCue={showSlowCue} />
        )}
        {reviewing && triage && source && (
          // Plan item 2.3: one ordered list of blocks, then the
          // footer. The alignment increment's block will slot in before the footer.
          <IntakeFormReview
            creating={creating}
            headingRef={headingRef}
            triage={triage}
            guided={guided}
            restoredDraft={restoredDraft}
            source={source}
            offerReviewers={offerReviewers}
            reviewers={reviewers}
            projects={projects}
            savedFramingChanges={savedFramingChanges}
            problemRef={problemRef}
            editedProblem={editedProblem}
            setEditedProblem={setEditedProblem}
            problemError={problemError}
            setProblemError={setProblemError}
            attachments={attachments}
            failure={failure}
            reviewFailureRef={reviewFailureRef}
            editing={editing}
            preserveDraftForSignIn={preserveDraftForSignIn}
          />
        )}

        {(stage === "uploading" || stage === "attachment_recovery") && createdRequestId && (
          <IntakeFormUploads
            stage={stage}
            headingRef={headingRef}
            hasPendingUploads={hasPendingUploads}
            attachments={attachments}
            mutationBusy={mutationBusy}
            retryAttachments={retryAttachments}
            removeFailedFile={removeFailedFile}
            retryFailedFiles={retryFailedFiles}
            continueWithoutFailedFiles={continueWithoutFailedFiles}
            session={session}
          />
        )}
        {stage === "uploads_checking" && (
          // Plan item 2.3 (S3): which files were lost is known once each
          // reservation is checked, so no list shows before then.
          <IntakeFormFilesChecking />
        )}
        {stage === "uploads_lost" && lostUploads && (
          <IntakeFormLostFiles
            headingRef={headingRef}
            lostUploads={lostUploads}
            openLostRequest={openLostRequest}
            session={session}
            mutationBusy={mutationBusy}
            dismissLostUploads={dismissLostUploads}
          />
        )}
      </div>
      {composing && (
        <IntakeFormComposeFooter
          descriptionUnchanged={descriptionUnchanged}
          resetNote={resetNote}
          guardrailEditing={guardrailEditing}
          checking={checking}
          shortcut={shortcut}
          submitRef={submitRef}
          formId={formId}
          projectBusy={projectBusy}
          metricBusy={metricBusy}
          editing={editing}
        />
      )}
      {reviewing && triage && source && (
        <IntakeFormReviewFooter
          resetNote={resetNote}
          setFailure={setFailure}
          setStage={setStage}
          creating={creating}
          editing={editing}
          shortcut={shortcut}
          failure={failure}
          source={source}
          checkFraming={checkFraming}
          onConfirm={onConfirm}
        />
      )}
    </div>
  );
}
