"use client";

import type { ComponentProps, Dispatch, RefObject, SetStateAction } from "react";
import type {
  Control,
  FieldErrors,
  UseFormGetValues,
  UseFormRegister,
  UseFormSetFocus,
  UseFormSetValue,
} from "react-hook-form";

import { Alert } from "@/components/arc/alert/alert";
import { Textarea } from "@/components/arc/textarea/textarea";
import { IntakeAttachmentList } from "@/components/requests/intake-attachment-list";
import { MAX_ATTACHMENT_FILES } from "@/lib/request-attachments";
import { DESCRIPTION_MAX, TITLE_MAX, type RequestInput } from "@/lib/request-schema";
import type { useWorkspaceProjects } from "@/components/requests/request-property-pickers";
import type { ReviewerChoice } from "@/components/requests/request-reviewers-picker";
import type { ExpectedImpactDraft } from "@/lib/request-impact";
import type { GoalCard } from "@/lib/goal-cards";
import { PrdField } from "@/components/requests/prd-field";

import styles from "./intake-form.module.css";
import { LimitedTextarea } from "./limited-text";

import type { QueuedAttachment } from "./intake-uploads";
import type { GateNotice } from "./gate-failure";
import { SignInAgain } from "./sign-in-again";
import { FieldError } from "@/components/forms/field-error";
import type RequestEditor from "./intake-form";
import { earlierDraftFields, type Stage, type shownFields } from "./intake-form-model";
import { EarlierDraftDetails, FirstRunHint, IntakeNotice } from "./intake-form-notices";
import { IntakeFormProperties } from "./intake-form-properties";
import { IntakeFormGoal } from "./intake-form-goal";
import { withoutPrdFile } from "./prd-file-choice";
import { useIntakeFormPrd } from "./use-intake-form-prd";

export function IntakeFormCompose({
  formId,
  composeFormRef,
  checking,
  draftEditedRef,
  projectBusy,
  metricBusy,
  submitForReview,
  addFiles,
  restoredDraft,
  control,
  errors,
  stage,
  setFocus,
  register,
  guided,
  context,
  currentValues,
  setValue,
  projects,
  onProjectBusyChange,
  getValues,
  offerReviewers,
  reviewers,
  draftOwnerId,
  reviewersError,
  setReviewers,
  setReviewersError,
  reviewQuestion,
  setReviewQuestion,
  linkOpen,
  setLinkOpen,
  hasLink,
  finishLink,
  attachFilesButtonRef,
  fileInputRef,
  withoutPrediction,
  editing,
  chooseGoal,
  isSubmitted,
  changeExpectedImpact,
  active,
  onMetricBusyChange,
  savedProblem,
  problemFieldRef,
  framingError,
  setSavedProblem,
  setFramingError,
  savedSolution,
  solutionFieldRef,
  setSavedSolution,
  previousProblem,
  fileFailure,
  attachments,
  setAttachments,
  removeQueuedFile,
  gateNotice,
  failureRef,
  preserveDraftForSignIn,
}: {
  formId: string;
  composeFormRef: RefObject<HTMLFormElement | null>;
  checking: boolean;
  draftEditedRef: RefObject<boolean>;
  projectBusy: boolean;
  metricBusy: boolean;
  submitForReview: () => void;
  addFiles: (files: File[]) => void;
  restoredDraft: boolean;
  control: Control<RequestInput>;
  errors: FieldErrors<RequestInput>;
  stage: Stage;
  setFocus: UseFormSetFocus<RequestInput>;
  register: UseFormRegister<RequestInput>;
  guided: boolean;
  context: { orgId: string };
  currentValues: Pick<RequestInput, (typeof shownFields)[number]> & { expectedImpact: ExpectedImpactDraft | null };
  setValue: UseFormSetValue<RequestInput>;
  projects: ReturnType<typeof useWorkspaceProjects>;
  onProjectBusyChange: (value: boolean) => void;
  getValues: UseFormGetValues<RequestInput>;
  offerReviewers: boolean;
  reviewers: ReviewerChoice[];
  draftOwnerId: string;
  reviewersError: string | null;
  setReviewers: Dispatch<SetStateAction<ReviewerChoice[]>>;
  setReviewersError: Dispatch<SetStateAction<string | null>>;
  reviewQuestion: string;
  setReviewQuestion: Dispatch<SetStateAction<string>>;
  linkOpen: boolean;
  setLinkOpen: Dispatch<SetStateAction<boolean>>;
  hasLink: boolean;
  finishLink: () => Promise<void>;
  attachFilesButtonRef: RefObject<HTMLButtonElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  withoutPrediction: boolean;
  editing: ComponentProps<typeof RequestEditor>["editing"];
  chooseGoal: (card: GoalCard) => void;
  isSubmitted: boolean;
  changeExpectedImpact: (value: ExpectedImpactDraft) => void;
  active: boolean;
  onMetricBusyChange: (value: boolean) => void;
  savedProblem: string | null;
  problemFieldRef: RefObject<HTMLTextAreaElement | null>;
  framingError: { field: "reframedProblem" | "extractedSolution"; message: string } | null;
  setSavedProblem: Dispatch<SetStateAction<string | null>>;
  setFramingError: Dispatch<SetStateAction<{ field: "reframedProblem" | "extractedSolution"; message: string } | null>>;
  savedSolution: string | null;
  solutionFieldRef: RefObject<HTMLTextAreaElement | null>;
  setSavedSolution: Dispatch<SetStateAction<string | null>>;
  previousProblem: string;
  fileFailure: string | null;
  attachments: QueuedAttachment[];
  setAttachments: Dispatch<SetStateAction<QueuedAttachment[]>>;
  removeQueuedFile: (key: string) => void;
  gateNotice: GateNotice | null;
  failureRef: RefObject<HTMLDivElement | null>;
  preserveDraftForSignIn: () => void;
}) {
  const { prd, prdReuse } = useIntakeFormPrd({
    control,
    setValue,
    isSubmitted,
    draftEditedRef,
    attachments,
    setAttachments,
    editing,
  });
  // #533: the PRD file waits with the attachments but is never one of them.
  const ordinaryAttachments = withoutPrdFile(attachments);
  const notice = gateNotice && (
    <div ref={failureRef}>
      <Alert tone={gateNotice.tone} title={gateNotice.title}>
        <span>{gateNotice.body}</span>
        {gateNotice.signIn && (
          <>
            {" "}
            <SignInAgain onLeave={preserveDraftForSignIn} />
          </>
        )}
      </Alert>
    </div>
  );
  return (
    <form
      id={formId}
      ref={composeFormRef}
      tabIndex={-1}
      aria-label="Request details"
      hidden={checking}
      noValidate
      onChangeCapture={() => {
        draftEditedRef.current = true;
      }}
      aria-busy={checking || projectBusy || metricBusy || undefined}
      onSubmit={(event) => {
        event.preventDefault();
        submitForReview();
      }}
      onDragOver={(event) => {
        if (checking || !event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (checking || !event.dataTransfer.files.length) return;
        event.preventDefault();
        addFiles(Array.from(event.dataTransfer.files));
      }}
      className={styles.form}
    >
      {restoredDraft && (
        <IntakeNotice attention>
          Your text and links were restored. Choose any files again before creating the Request.
        </IntakeNotice>
      )}
      <div className={styles.context}>
        <div className="space-y-2">
          <LimitedTextarea
            control={control}
            limit={TITLE_MAX}
            rows={1}
            label="Request title"
            hideLabel
            appearance="plain"
            id="intake-title"
            placeholder="Request title"
            readOnly={checking}
            className={styles.title}
            error={errors.title?.message}
            data-composer-autofocus={stage === "compose" ? "" : undefined}
            onKeyDown={(event) => {
              // Enter moves to the description; only Cmd/Ctrl+Enter submits.
              if (
                event.key !== "Enter" ||
                event.metaKey ||
                event.ctrlKey ||
                event.altKey ||
                event.shiftKey ||
                event.nativeEvent.isComposing
              )
                return;
              event.preventDefault();
              setFocus("description");
            }}
            {...register("title")}
          />
          <LimitedTextarea
            control={control}
            limit={DESCRIPTION_MAX}
            label="Description"
            hideLabel
            appearance="plain"
            id="intake-description"
            placeholder="Add a description…"
            rows={3}
            readOnly={checking}
            className={styles.description}
            error={errors.description?.message}
            {...register("description")}
          />
          {gateNotice?.atDescription && notice}
          {guided && (
            <FirstRunHint>
              Describe the problem people have, not the fix. Lane checks the framing when you review.
            </FirstRunHint>
          )}
        </div>

        <IntakeFormProperties
          context={context}
          currentValues={currentValues}
          draftEditedRef={draftEditedRef}
          setValue={setValue}
          checking={checking}
          projects={projects}
          onProjectBusyChange={onProjectBusyChange}
          errors={errors}
          getValues={getValues}
          projectBusy={projectBusy}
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
          setFocus={setFocus}
          register={register}
          finishLink={finishLink}
          attachFilesButtonRef={attachFilesButtonRef}
          fileInputRef={fileInputRef}
          addFiles={addFiles}
        />
        <FieldError id="intake-project-error">{errors.projectId?.message}</FieldError>
        <FieldError id="intake-request-type-error">{errors.requestType?.message}</FieldError>
        <FieldError id="intake-reviewers-error">{offerReviewers && reviewersError}</FieldError>
        {guided && offerReviewers && (
          <FirstRunHint>
            Reviewers are optional: the teammates you add answer Looks good or Raise a concern before work starts.
          </FirstRunHint>
        )}
        {withoutPrediction && (
          <p className="text-sm text-muted-foreground" data-guest-prediction-note>
            {editing
              ? "The Member who takes this on sets its goal."
              : "A Member takes this on and sets its goal. You’ll get an email when they do."}
          </p>
        )}
      </div>
      {!withoutPrediction && (
        <IntakeFormGoal
          guided={guided}
          checking={checking}
          metricBusy={metricBusy}
          currentValues={currentValues}
          chooseGoal={chooseGoal}
          isSubmitted={isSubmitted}
          changeExpectedImpact={changeExpectedImpact}
          errors={errors}
          editing={editing}
          active={active}
          context={context}
          onMetricBusyChange={onMetricBusyChange}
          prd={prd}
          prdReuse={prdReuse}
        />
      )}
      {/* #532: a Guest's form has the same field in the same spot, without the hint. */}
      {withoutPrediction && <PrdField hint={false} error={errors.prdUrl?.message} disabled={checking} {...prd} />}
      {editing && savedProblem !== null && (
        <Textarea
          ref={problemFieldRef}
          label="Problem to solve"
          value={savedProblem}
          maxLength={DESCRIPTION_MAX}
          readOnly={checking}
          error={framingError?.field === "reframedProblem" ? framingError.message : undefined}
          onChange={(event) => {
            setSavedProblem(event.target.value);
            setFramingError(null);
          }}
        />
      )}
      {editing && savedSolution !== null && (
        <Textarea
          ref={solutionFieldRef}
          label="Suggested change"
          value={savedSolution}
          maxLength={DESCRIPTION_MAX}
          readOnly={checking}
          error={framingError?.field === "extractedSolution" ? framingError.message : undefined}
          onChange={(event) => {
            setSavedSolution(event.target.value);
            setFramingError(null);
          }}
        />
      )}
      <EarlierDraftDetails
        values={currentValues}
        error={earlierDraftFields.map(({ name }) => errors[name]?.message).find(Boolean)}
      />
      {previousProblem && (
        <section aria-label="Problem from your earlier review" className="space-y-2 border-t pt-4">
          <h2 className="text-sm font-medium">Problem from your earlier review</h2>
          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{previousProblem}</p>
        </section>
      )}

      {fileFailure && <IntakeNotice error>{fileFailure}</IntakeNotice>}
      <IntakeAttachmentList
        items={ordinaryAttachments}
        mode="queued"
        disabled={checking}
        onRemove={(item) => removeQueuedFile(item.key)}
        emptyFocusRef={attachFilesButtonRef}
      />
      {ordinaryAttachments.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Up to {MAX_ATTACHMENT_FILES} files, 10 MB each and 25 MB together. Files upload after saving. Choose them
          again if you reload.
        </p>
      )}
      {gateNotice && !gateNotice.atDescription && notice}
    </form>
  );
}
