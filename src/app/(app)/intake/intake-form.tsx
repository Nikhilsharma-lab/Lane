"use client";

import { useStableRouter } from "@/components/shell/stable-router";
import { useCallback, useEffect, useEffectEvent, useId, useRef, useState, useSyncExternalStore } from "react";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";

import { Alert } from "@/components/arc/alert/alert";
import { IntakeNavigationGuard, type RegisterIntakeCloseAttempt } from "@/components/requests/intake-navigation-guard";
import type { TriageResult } from "@/lib/ai/triage";
import { intakeDraftScope, writeIntakeDraft } from "@/lib/intake-draft";
import type { RequestInput } from "@/lib/request-schema";
import { cn } from "@/lib/utils";
import type { OverviewRequest } from "@/lib/request-overview";
import { WORKSPACE_SWITCH_EVENT } from "@/lib/workspace-switch-guard";
import { usePendingMutationWriter } from "@/components/requests/pending-mutations-provider";
import { useWorkspaceProjects } from "@/components/requests/request-property-pickers";
import type { ReviewerChoice } from "@/components/requests/request-reviewers-picker";
import { hasGuardrailEdits } from "@/lib/request-impact";

import type { RequestDetail } from "@/components/requests/detail-view";
import { requestEditValues, requestEditSnapshot } from "@/lib/request-edit";
import { framingChanges } from "@/lib/request-framing";
import { reviewResetWarning } from "@/lib/review-reset";
import { EMPTY_METRIC_IMPACT } from "@/lib/request-impact";
import { useOptimisticAction, useServerRefresh } from "@/components/requests/use-optimistic-action";

import styles from "./intake-form.module.css";

import type { IntakeFailure, SaveResponse } from "./actions";
import type { QueuedAttachment } from "./intake-uploads";
import { gateFailureNotice, type GateFailure } from "./gate-failure";
import { KeyCap } from "@/components/keyboard/key-caps";
import { emptyRequest, type Stage } from "./intake-form-model";
import { ComposerOfflineLine } from "./intake-form-notices";
import { IntakeFormCompose } from "./intake-form-compose";
import { IntakeFormChecking, IntakeFormReview } from "./intake-form-review";
import { IntakeFormFilesChecking, IntakeFormLostFiles, IntakeFormUploads } from "./intake-form-files";
import { IntakeFormComposeFooter, IntakeFormReviewFooter } from "./intake-form-footer";
import { useIntakeFormSession } from "./use-intake-form-session";
import { useIntakeFormFields } from "./use-intake-form-fields";
import { useIntakeFormDraft } from "./use-intake-form-draft";
import { useIntakeFormFocus } from "./use-intake-form-focus";
import { useIntakeFormLeaveGuard } from "./use-intake-form-leave-guard";
import { createIntakeFormSubmit } from "./intake-form-submit";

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
  const {
    session,
    uploadState,
    createdRequestId,
    attachments,
    lostUploads,
    mutationBusy,
    stage,
    addFiles,
    removeQueuedFile,
    openLostRequest,
    dismissLostUploads,
    retryAttachments,
    retryFailedFiles,
    removeFailedFile,
    continueWithoutFailedFiles,
    onProjectBusyChange,
    onMetricBusyChange,
  } = useIntakeFormSession({
    draftScope,
    context,
    formStage,
    setStage,
    queuedAttachments,
    editing,
    refresh,
    onCreated,
    createdRow,
    toast,
    router,
    onBusyChange,
    projectInFlightRef: projectInFlight,
    metricInFlightRef: metricInFlight,
    validationInFlight,
    onCancelCheckChange,
    focusAfterCompose,
    setFileFailure,
    setAttachments,
    setProjectBusy,
    setMetricBusy,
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
    errors,
    isSubmitted,
    descriptionUnchanged,
    hasLink,
    valuesChangeContent,
    changeExpectedImpact,
    chooseImpact,
    currentValues,
    finishLink,
  } = useIntakeFormFields({
    editing,
    withoutPrediction,
    initialValues,
    original,
    draftEditedRef: draftEdited,
    setLinkOpen,
  });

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

  const { currentDraft, preserveDraftForSignIn } = useIntakeFormDraft({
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
    projectDefaultAppliedRef: projectDefaultApplied,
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

  useIntakeFormFocus({
    active,
    draftReady,
    focusOnShowRef: focusOnShow,
    stage,
    headingRef,
    focusAfterComposeRef: focusAfterCompose,
    composeFormRef,
    setFocus,
    submitRef,
    failureRef,
    failure,
    reviewFailureRef,
  });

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

  useIntakeFormLeaveGuard({ active, stage, hasPendingUploads });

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

  // oxlint-disable-next-line react/refs -- the factory reads no ref while rendering; its functions run on events
  const { checkFraming, onConfirm, submitForReview } = createIntakeFormSubmit({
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
  });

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
