import type { ReactNode } from "react";
import { ExternalLink, FileText, Image as ImageIcon, Link as LinkIcon } from "lucide-react";
import type { RequestPriority, RequestType } from "@/lib/request-constants";
import type { ExpectedImpact, IncompleteMeasurement } from "@/lib/request-impact";
import type { SavedDesignReview } from "@/lib/request-design-link";
import { RequestDesignLink, isFigmaLink } from "./request-design-link";
import { ClosureWithoutResult, ExpectedImpactSummary } from "./expected-impact-summary";
import { formatAttachmentSize } from "@/lib/request-attachments";
import { LocalTime } from "./local-time";
import { DetailRequestProvider, type DetailViewer } from "./detail-context";
import { DetailMetaLine } from "./detail-properties";
import { DetailStrip } from "./detail-strip";
import { DetailNextStep, DetailWaitingLine } from "./detail-next-step";
import { DetailDefaultOrder } from "./detail-sequence";
import { DetailSidePanelDock, SidePanelToggle } from "./detail-side-panel";
import { RequestTitle, ShownTitle } from "./request-title";
import detailStyles from "./detail.module.css";
import styles from "./requests.module.css";
import { SectionHeading } from "./section-heading";
import { FoldedText } from "./folded-text";
import { LinkedText } from "@/components/linked-text";
import type { PickupBlock } from "@/lib/request-pickup";
import type { AnsweredReviews } from "@/lib/review-reset";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";

export type RequestStatus = "open" | "in_progress" | "done";

export type RequestDetail = {
  agreementRevision?: number;
  agreementBlocked?: boolean;
  /** Why it can't be picked up yet (measurementReadiness), from the loader. */
  pickupBlockedReason?: PickupBlock | null;
  /** Saved reviews: open concerns and the unanswered count (#77). Optional only for older fixtures. */
  reviewState?: import("@/lib/request-reviewer-rules").ReviewState | null;
  /** #280 (B9): the review answers an edit would clear (concerns by name), or null. */
  answeredReviews: AnsweredReviews | null;
  /** Each saved reviewer's shape, so the reviewers' loading state holds their rows (#295). Optional only for older fixtures. */
  reviewerOutline?: import("@/lib/request-reviewer-rules").ReviewerOutline[];
  /** The reader's step actions as the saved Request draws them, decided on the server: held until the journey's reads arrive (#295). */
  stepOutline?: import("@/components/requests/request-timeline-model").StepOutline;
  /** The Request this one follows up, if any. */
  followUpOf?: string | null;
  /** #721: the Activity stream's saved facts, so its rows are drawn in the first render. Optional only for older fixtures. */
  pickedUpAt?: string | null;
  doneAt?: string | null;
  closureCorrections?: import("@/lib/request-outcome").ClosureCorrection[];
  /** A Follow-up Request's reason, given as it was created: the stream's first row carries it. */
  followUpReason?: string | null;
  /** Each reviewer's answer, once the work is picked up (the Reviewers section shows them while Open). */
  reviewAnswers?: import("@/components/requests/request-activity-model").ReviewAnswer[];
  exceptionClosure?: import("@/lib/request-outcome").OutcomeException | null;
  outcomeClosure?: import("@/lib/request-outcome").OutcomeClosure | null;
  /** The release record: with the closures, what the one journey status reads from (#133). */
  releaseState?: import("@/lib/request-release").ReleaseState | null;
  designReviews?: SavedDesignReview[];
  id: string;
  /** Saved workspace-local number (LAN-n). NOT NULL, CHECK > 0 in the schema. */
  requestNumber: number;
  /** Saved triage signal. The overlay reads it to clear a confirmed priority patch. */
  priority: RequestPriority;
  title: string;
  description: string;
  affectedPeople: string | null;
  desiredChange: string | null;
  observedEvidence: string | null;
  uncertainty: string | null;
  usefulLink: string | null;
  /** The PRD as a link (#532), or null. Optional only for older fixtures. */
  prdUrl?: string | null;
  /** The PRD as a file (#533): its attachment row, and the name and size the page shows. Null otherwise. */
  prdAttachmentId?: string | null;
  prdFile?: import("@/lib/request-prd").PrdFile | null;
  /** A Follow-up's immediate parent when it has a PRD (#535): the reuse offer and the "Same as" label. */
  parentPrd?: import("@/lib/request-prd").ParentPrd | null;
  expectedImpact?: ExpectedImpact | null;
  measurementDraft?: IncompleteMeasurement | null;
  /** The current name of each Metric definition the prediction names, by reference (#198); the plan keeps the name copied at prediction time. */
  metricNames?: Record<string, string>;
  /** The "No measurable impact" choice and its reason (#153); set only with no measured plan. */
  noMeasurableImpactReason?: string | null;
  reframedProblem: string | null;
  extractedSolution: string | null;
  classification: "problem" | "solution" | "hybrid" | null;
  status: RequestStatus;
  assignedTo: string | null;
  createdBy: string;
  createdAt: Date;
  creatorName: string | null;
  assigneeName: string | null;
  projectId?: string | null;
  projectName?: string | null;
  labelKeys?: string[] | null;
  requestType?: RequestType | null;
  /** #621: whether the reader is subscribed, for the Subscribe button. Optional only for older fixtures. */
  subscribed?: boolean;
};

/** What the preview's bar holds from the shared view (#635, #718): the slot, Edit and Delete (for More actions), and the panel toggle. */
export type PeekBarSlots = { action?: ReactNode; editAction?: ReactNode; panelToggle?: ReactNode };

export type RequestComment = {
  id: string;
  body: string;
  createdAt: Date;
  authorName: string | null;
  /** #623: the current name of each person the body mentions who can see the Request, by id. Other tokens show as text. */
  mentions?: Record<string, string>;
};

export type RequestAttachment = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: Date | null;
};

/**
 * Plan item 2.5, rebuilt for #635 in the Inbox layout (after Arc Pro Inbox triage's open item): one bar, one reading
 * column and the side panel. The column holds, in order (spec #715): the title and its meta line (the stage, the
 * comment count, Follow-up of; the bar's lines under it on phones), Problem, the Goal (with the Result once Closed), No
 * measurable impact, the PRD, the Reviewers while Open, the rest of the record, Files, the design link, Iterations, then
 * Activity: the stream, the reader's step and the comment box (#721). The page and the preview are this one component at two widths: the preview passes
 * its own bar (`peekStrip`) and opens the side panel in the popup.
 * Design reviews happen in Figma; Lane only exposes the saved design reference.
 *
 * A server component: the attachment action stays a render prop, and the
 * times are phrased here so the client islands never disagree with the
 * server about "3h ago".
 */
export function RequestDetailView({
  request,
  comments,
  attachments,
  viewer,
  orgId,
  returnHref = "/",
  lifecycleActions,
  attachmentAction,
  currentValues,
  editRequest,
  reviewers,
  activity,
  relatedRequests,
  prd,
  sidePanel,
  defaultOrder,
  dockPanel = false,
  peekStrip,
}: {
  request: RequestDetail;
  comments: RequestComment[];
  attachments: RequestAttachment[];
  /** Who is reading: Pick up names them as Assignee and a posted comment shows their name in the same frame. */
  viewer: DetailViewer;
  orgId: string;
  returnHref?: string;
  /** Pick up and Mark Done (LifecycleButtons), for the bar's slot when the step is the reader's. */
  lifecycleActions?: ReactNode;
  attachmentAction: (attachment: RequestAttachment) => ReactNode;
  currentValues?: ReactNode;
  editRequest?: ReactNode;
  /** #721: the Reviewers, after the PRD, while Open only. */
  reviewers?: ReactNode;
  /** #721: the Activity section (the stream, the reader's step) and the comment box, the column's last part. */
  activity?: ReactNode;
  relatedRequests?: ReactNode;
  /** #532: the "PRD or brief" section, under the goal summary. */
  prd?: ReactNode;
  /** #635: the side panel's read: the Requester's card, follow-ups and their other Requests. */
  sidePanel?: RequestSidePanelData | null;
  /** #636: the preview docks its side panel beside its column, as the page does (the Requests list, its third pane); otherwise (the Inbox) the toggle opens the popup. */
  dockPanel?: boolean;
  /** #635: the list's default order, streamed in for the stepper when there is no list sequence (the page only). */
  defaultOrder?: Promise<string[]>;
  /** Plan item 2.12: the list's peek. Its bar replaces the page's, the title is the panel's h2 (the list keeps the page's h1), and arrival moves no focus. */
  peekStrip?: (slots: PeekBarSlots) => ReactNode;
}) {
  const problem = request.reframedProblem ?? request.description;
  const goal = request.expectedImpact ?? request.measurementDraft;
  const context = [
    { label: "Users", value: request.affectedPeople },
    { label: "Desired change", value: request.desiredChange },
    { label: "Supporting information", value: request.observedEvidence },
    { label: "Open questions", value: request.uncertainty },
  ].filter((item): item is { label: string; value: string } => Boolean(item.value));
  const supportingLink = isFigmaLink(request.usefulLink) ? null : request.usefulLink;
  const Title = peekStrip ? "h2" : "h1";
  const action = viewer.readOnly ? undefined : lifecycleActions;
  const panelData = sidePanel ?? null;
  return (
    <DetailRequestProvider request={request} viewer={viewer} orgId={orgId} arrival={!peekStrip}>
      <DetailDefaultOrder order={defaultOrder}>
        <section
          aria-label={`Request detail: ${request.title}`}
          className={detailStyles.root}
          data-detail=""
          data-detail-peek={peekStrip ? "" : undefined}
          data-request-id={request.id}
        >
          {peekStrip ? (
            peekStrip({
              action: <DetailNextStep lifecycle={action} people={panelData} />,
              editAction: editRequest,
              panelToggle: <SidePanelToggle data={panelData} popupOnly={!dockPanel} />,
            })
          ) : (
            <DetailStrip returnHref={returnHref} editAction={editRequest} action={action} sidePanel={panelData} />
          )}
          <div className={detailStyles.frame}>
            <div
              className={`${detailStyles.body} ${peekStrip ? detailStyles.peekBody : detailStyles.pageBody}`}
              data-detail-body=""
            >
              <div className={detailStyles.main} data-detail-main="">
                <header className={detailStyles.titleBlock} data-detail-title="">
                  <RequestTitle as={Title} className={detailStyles.title}>
                    <ShownTitle saved={request.title} />
                  </RequestTitle>
                  <DetailMetaLine comments={comments} followUpOf={panelData?.followUpOf ?? null} />
                  <DetailWaitingLine people={panelData} />
                </header>
                <section id="problem" aria-labelledby="problem-heading" className={detailStyles.section}>
                  <SectionHeading level={2} id="problem-heading" className={detailStyles.sectionHeading}>
                    Problem to solve
                  </SectionHeading>
                  <FoldedText className={detailStyles.description}>
                    <LinkedText text={problem} />
                  </FoldedText>
                  {supportingLink && (
                    <a href={supportingLink} target="_blank" rel="noopener noreferrer" className={styles.fileRow}>
                      <LinkIcon aria-hidden="true" />
                      <span className="min-w-0 flex-1 break-all text-sm">
                        {supportingLink}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </span>
                      <ExternalLink aria-hidden="true" />
                    </a>
                  )}
                  {request.reframedProblem && (
                    <details className={detailStyles.disclosure}>
                      <summary>
                        <SectionHeading level={3}>Original Request</SectionHeading>
                      </summary>
                      <div className={detailStyles.disclosureBody}>
                        <p className={detailStyles.secondaryText}>
                          <LinkedText text={request.description} />
                        </p>
                      </div>
                    </details>
                  )}
                  {request.extractedSolution && (
                    <div className={detailStyles.block}>
                      <SectionHeading level={3} className={detailStyles.blockHeading}>
                        Suggested change
                      </SectionHeading>
                      <p className={detailStyles.secondaryText}>
                        <LinkedText text={request.extractedSolution} />
                      </p>
                    </div>
                  )}
                  {context.length > 0 && (
                    <dl className={detailStyles.context}>
                      {context.map((item) => (
                        <div key={item.label}>
                          <dt>{item.label}</dt>
                          <dd>
                            <LinkedText text={item.value} />
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </section>
                {goal && (
                  <ExpectedImpactSummary
                    id="expected-impact"
                    impact={goal}
                    metricNames={request.metricNames}
                    closure={request.outcomeClosure ?? request.exceptionClosure ?? null}
                  />
                )}
                {request.noMeasurableImpactReason && (
                  <section
                    id="no-measurable-impact"
                    aria-labelledby="no-measurable-impact-heading"
                    className={detailStyles.section}
                  >
                    <SectionHeading level={2} id="no-measurable-impact-heading" className={detailStyles.sectionHeading}>
                      No measurable impact
                    </SectionHeading>
                    <p className={`${detailStyles.prose} whitespace-pre-wrap break-words`}>
                      {request.noMeasurableImpactReason}
                    </p>
                    {!goal && request.exceptionClosure && <ClosureWithoutResult closure={request.exceptionClosure} />}
                  </section>
                )}
                {prd}
                {reviewers}
                {currentValues}
                {attachments.length > 0 && (
                  <section id="files" aria-labelledby="files-heading" className={detailStyles.section}>
                    <div className={detailStyles.sectionHeader}>
                      <SectionHeading level={2} id="files-heading" className={detailStyles.sectionHeading}>
                        Files
                      </SectionHeading>
                      <span className={detailStyles.sectionCount}>{attachments.length}</span>
                    </div>
                    <ul aria-label="Request files" className={detailStyles.files}>
                      {attachments.map((attachment) => (
                        <li key={attachment.id} className={styles.fileRow}>
                          {attachment.mimeType.startsWith("image/") ? (
                            <ImageIcon aria-hidden="true" />
                          ) : (
                            <FileText aria-hidden="true" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className={detailStyles.fileName}>{attachment.fileName}</p>
                            <p className={detailStyles.fileMeta}>
                              {formatAttachmentSize(attachment.sizeBytes)} · Added{" "}
                              {attachment.uploadedAt ? (
                                <LocalTime iso={new Date(attachment.uploadedAt).toISOString()} />
                              ) : (
                                "just now"
                              )}
                            </p>
                          </div>
                          {attachmentAction(attachment)}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                <RequestDesignLink relatedLink={request.usefulLink} reviews={request.designReviews} />
                {relatedRequests}
                {activity}
              </div>
            </div>
            {(!peekStrip || dockPanel) && <DetailSidePanelDock data={panelData} />}
          </div>
        </section>
      </DetailDefaultOrder>
    </DetailRequestProvider>
  );
}
