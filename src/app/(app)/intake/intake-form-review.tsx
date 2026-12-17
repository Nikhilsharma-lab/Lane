"use client";

import { RequestLabels } from "@/components/requests/request-labels";
import { requestLabelKeys } from "@/lib/request-labels";
import { Fragment, type ComponentProps, type Dispatch, type RefObject, type SetStateAction } from "react";
import { InfoIcon, LightbulbIcon } from "lucide-react";

import { Alert } from "@/components/arc/alert/alert";
import { Textarea } from "@/components/arc/textarea/textarea";
import type { TriageResult } from "@/lib/ai/triage";
import { DESCRIPTION_MAX, type RequestInput } from "@/lib/request-schema";
import { cn } from "@/lib/utils";
import type { FramingChange } from "@/lib/request-framing";
import type { useWorkspaceProjects } from "@/components/requests/request-property-pickers";
import { reviewerSummary, type ReviewerChoice } from "@/components/requests/request-reviewers-picker";
import { REQUEST_PRIORITY_LABELS } from "@/lib/request-constants";
import { expectedImpactSchema } from "@/lib/request-impact";
import { ExpectedImpactSummary } from "@/components/requests/expected-impact-summary";
import { RequestReviewSupportingDetails } from "@/components/requests/request-review-supporting-details";

import styles from "./intake-form.module.css";

import type { QueuedAttachment } from "./intake-uploads";
import { withoutPrdFile } from "./prd-file-choice";
import type { GateFailure } from "./gate-failure";
import { SignInAgain } from "./sign-in-again";
import { OFFLINE_LINE } from "@/lib/failure-messages";
import { Skeleton } from "@/components/arc/skeleton/skeleton";
import { Placeholder } from "@/components/loading/placeholder";
import type RequestEditor from "./intake-form";
import { reframeCoaching, reveal } from "./intake-form-model";
import { EarlierDraftDetails, FirstRunHint, IntakeNotice } from "./intake-form-notices";

export function IntakeFormChecking({
  headingRef,
  creating,
  showSlowCue,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  creating: boolean;
  showSlowCue: boolean;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        {/* Focus reads the status with the heading: a live region inserted
            with its text is often not announced, and focus would win. */}
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-medium"
          data-composer-autofocus=""
          aria-describedby="intake-checking-status"
        >
          Review Request
        </h2>
        <p id="intake-checking-status" role="status" className="text-sm text-muted-foreground">
          {creating
            ? "Saving changes…"
            : showSlowCue
              ? "Still checking. It’s taking longer than usual."
              : "Checking whether this describes a problem…"}
        </p>
      </div>
      <Placeholder>
        <div aria-hidden="true" className="space-y-6">
          <Skeleton lines={2} />
          <Skeleton lines={4} />
          <div className="border-t pt-5">
            <Skeleton lines={3} />
          </div>
        </div>
      </Placeholder>
    </div>
  );
}

export function IntakeFormReview({
  creating,
  headingRef,
  triage,
  guided,
  restoredDraft,
  source,
  offerReviewers,
  reviewers,
  projects,
  savedFramingChanges,
  problemRef,
  editedProblem,
  setEditedProblem,
  problemError,
  setProblemError,
  attachments,
  failure,
  reviewFailureRef,
  editing,
  preserveDraftForSignIn,
}: {
  creating: boolean;
  headingRef: RefObject<HTMLHeadingElement | null>;
  triage: TriageResult;
  guided: boolean;
  restoredDraft: boolean;
  source: RequestInput;
  offerReviewers: boolean;
  reviewers: ReviewerChoice[];
  projects: ReturnType<typeof useWorkspaceProjects>;
  savedFramingChanges: FramingChange[];
  problemRef: RefObject<HTMLTextAreaElement | null>;
  editedProblem: string;
  setEditedProblem: Dispatch<SetStateAction<string>>;
  problemError: string | null;
  setProblemError: Dispatch<SetStateAction<string | null>>;
  attachments: QueuedAttachment[];
  failure: GateFailure | null;
  reviewFailureRef: RefObject<HTMLDivElement | null>;
  editing: ComponentProps<typeof RequestEditor>["editing"];
  preserveDraftForSignIn: () => void;
}) {
  const coaching = triage.classification === "problem" ? null : reframeCoaching[triage.classification];
  return (
    <div className={cn(reveal, "space-y-6")} aria-busy={creating || undefined}>
      <header className="space-y-2">
        {/* Focus reads the coaching with the heading: a live region arriving with the review would lose to focus. */}
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-medium"
          data-composer-autofocus=""
          aria-describedby={coaching ? "intake-review-coaching" : undefined}
        >
          Review Request
        </h2>
        {coaching && (
          <Alert id="intake-review-coaching" role="note" tone={coaching.tone} title={coaching.title}>
            {editing ? coaching.editBody : coaching.body}
          </Alert>
        )}
        {guided && (
          <FirstRunHint>
            {triage.classification === "problem"
              ? "Lane’s AI read this as a problem, not a fix, so your words stay as they are."
              : "Lane’s AI read this as a fix."}
          </FirstRunHint>
        )}
        {restoredDraft && (
          <IntakeNotice attention>
            Your review was restored. Text and links are still here. Choose any files again before creating the Request.
          </IntakeNotice>
        )}
      </header>

      <div className="space-y-1">
        <h3 className="break-words text-lg font-medium">{source.title}</h3>
        {requestLabelKeys(source).length > 0 && <RequestLabels request={source} />}
        {/* #285 (C21): each value on the line under the title says what it is. */}
        {(source.projectId || (source.priority && source.priority !== "none")) && (
          <p className="text-sm text-muted-foreground" data-review-properties="">
            {[
              source.priority && source.priority !== "none"
                ? `Priority: ${REQUEST_PRIORITY_LABELS[source.priority]}`
                : null,
              source.projectId
                ? `Project: ${projects.projects.find((project) => project.id === source.projectId)?.name ?? "Selected Project"}`
                : null,
            ]
              .filter((part): part is string => part !== null)
              .map((part, index) => (
                <Fragment key={part}>
                  {index > 0 && " · "}
                  <span>{part}</span>
                </Fragment>
              ))}
          </p>
        )}
        {offerReviewers && reviewers.length > 0 && (
          <p
            className="text-sm text-muted-foreground"
            aria-label={`Reviewers: ${reviewers.map((person) => person.name).join(", ")}`}
          >
            Reviewers:{" "}
            <span title={reviewers.map((person) => person.name).join(", ")}>
              {reviewers.length > 3 ? reviewerSummary(reviewers) : reviewers.map((person) => person.name).join(", ")}
            </span>
          </p>
        )}
      </div>

      {savedFramingChanges.length > 0 && (
        <section aria-labelledby="framing-changes-heading" className={styles.framingChanges} data-framing-changes="">
          <h3 id="framing-changes-heading" className="text-sm font-medium">
            What saving will change
          </h3>
          <p className="text-sm text-muted-foreground">
            The new description was checked again. Saving replaces what this Request says now.
          </p>
          <dl className={styles.framingChangeList}>
            {savedFramingChanges.map((change) => (
              <div key={change.label} className={styles.framingChange}>
                <dt className="text-sm font-medium">{change.label}</dt>
                <dd>
                  <span className={styles.framingChangeWhen}>Before</span>
                  <span className="whitespace-pre-wrap break-words">{change.before}</span>
                </dd>
                <dd>
                  <span className={styles.framingChangeWhen}>After</span>
                  {change.after === null ? (
                    <span className="text-muted-foreground">Removed</span>
                  ) : (
                    <span className="whitespace-pre-wrap break-words">{change.after}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {triage.classification === "problem" ? (
        // #285 (C7): the typed title heads the review, and the problem it keeps is labelled as the Request's page labels it.
        <section aria-labelledby="review-problem-heading" className="space-y-2">
          <h3 id="review-problem-heading" className="text-sm font-medium">
            Problem to solve
          </h3>
          <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{source.description}</p>
        </section>
      ) : (
        <div className="space-y-5">
          <section aria-label="Problem to solve" className="min-w-0">
            <Textarea
              label="Problem to solve"
              id="problem-framing"
              ref={problemRef}
              value={editedProblem}
              onChange={(event) => {
                setEditedProblem(event.target.value);
                if (problemError) setProblemError(null);
              }}
              rows={3}
              maxLength={DESCRIPTION_MAX}
              readOnly={creating}
              error={problemError ?? undefined}
              className="min-h-24 resize-y text-sm leading-relaxed"
            />
            {/* #285 (C21): a note about saving, set apart from the field so it doesn't read as part of it. */}
            <p className={styles.note}>
              <InfoIcon data-icon-size="sm" aria-hidden="true" />
              <span>Your original description will also be saved.</span>
            </p>
          </section>

          <aside aria-labelledby="source-request-heading" className="min-w-0 space-y-2">
            <h2 id="source-request-heading" className={cn("text-sm font-medium", "text-muted-foreground")}>
              Your original Request
            </h2>
            <p className={cn("text-sm leading-relaxed", "mt-2 whitespace-pre-wrap break-words text-muted-foreground")}>
              {source.description}
            </p>

            {triage.classification === "hybrid" && triage.extractedSolution && (
              <div className="mt-5 border-t pt-5">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <LightbulbIcon aria-hidden="true" />
                  <h3 className={cn("text-sm font-medium")}>Suggested change</h3>
                </div>
                <p className={cn("text-sm leading-relaxed", "mt-2 break-words text-muted-foreground")}>
                  {triage.extractedSolution}
                </p>
              </div>
            )}
          </aside>
        </div>
      )}

      <EarlierDraftDetails values={source} />
      {expectedImpactSchema.safeParse(source.expectedImpact).success && (
        <div className="border-t pt-5">
          <ExpectedImpactSummary impact={expectedImpactSchema.parse(source.expectedImpact)} />
        </div>
      )}
      <RequestReviewSupportingDetails relatedLink={source.usefulLink} files={withoutPrdFile(attachments)} />

      {failure?.code === "offline" && (
        // #285 (C1): one cause, one message, on the review step as on Review Request.
        <div ref={reviewFailureRef}>
          <Alert tone="warning" title={OFFLINE_LINE}>
            {failure.message}
          </Alert>
        </div>
      )}
      {failure && failure.code !== "offline" && (
        <div ref={reviewFailureRef}>
          <IntakeNotice error title={editing ? "Changes not saved" : "Request not created"}>
            <span>{failure.message}</span>
            {failure.code === "session_expired" && (
              <>
                {" "}
                <SignInAgain onLeave={preserveDraftForSignIn} />
              </>
            )}
          </IntakeNotice>
        </div>
      )}
    </div>
  );
}
