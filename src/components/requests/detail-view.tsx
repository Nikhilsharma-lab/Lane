import type { ReactNode } from "react";
import { ExternalLink, FileText, Image as ImageIcon, Link as LinkIcon } from "lucide-react";
import type { RequestPriority, RequestType } from "@/lib/request-constants";
import type { ExpectedImpact, IncompleteMeasurement } from "@/lib/request-impact";
import type { SavedDesignReview } from "@/lib/request-design-link";
import { RequestDesignLink, isFigmaLink } from "./request-design-link";
import { ExpectedImpactSummary } from "./expected-impact-summary";
import { formatAttachmentSize } from "@/lib/request-attachments";
import { DetailConversation } from "./detail-conversation";
import { LocalTime } from "./local-time";
import { DetailRequestProvider, type DetailViewer } from "./detail-context";
import { DetailProperties, DetailStateLine } from "./detail-properties";
import { DetailStrip } from "./detail-strip";
import { RequestPaneTabs, RequestPanePanel } from "./request-pane-tabs";
import { RequestPaneHeader } from "./request-pane-header";
import { RequestTitle, ShownTitle } from "./request-title";
import detailStyles from "./detail.module.css";
import styles from "./requests.module.css";
import { SectionHeading } from "./section-heading";
import { FoldedText } from "./folded-text";
import { LinkedText } from "@/components/linked-text";
import type { PickupBlock } from "@/lib/guest-submission";
import type { AnsweredReviews } from "@/lib/review-reset";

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
  /** The journey as the saved Request and its reader draw it, decided on the server: shown until the journey's reads arrive (#295). */
  journeyOutline?: import("@/components/requests/request-timeline-model").JourneyOutline;
  /** The Request this one follows up, if any: the journey holds its "Follow-up of" line while it loads (#295). */
  followUpOf?: string | null;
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
  /** The Member who took a Guest submission on (#212): its Requester. Null otherwise. */
  takenOnBy: string | null;
  /** A Guest submission's state and people (#212); null for any other Request. Optional only for older fixtures. */
  guestSubmission?: import("@/lib/guest-submission").GuestSubmissionView | null;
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
 * Plan item 2.5: Request detail. One 44px strip, a reading column and a
 * property panel. The column holds labelled regions with stable ids, in
 * order: problem, expected-impact, files, design and conversation.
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
  isGuest,
  viewer,
  orgId,
  returnHref = "/",
  lifecycleActions,
  pickupBlocked,
  commentForm,
  attachmentAction,
  currentValues,
  editRequest,
  requestPanels,
  relatedRequests,
  guestSubmission,
  prd,
  peekStrip,
}: {
  request: RequestDetail;
  comments: RequestComment[];
  attachments: RequestAttachment[];
  isGuest: boolean;
  /** Who is reading: Pick up names them as Assignee and a posted comment shows their name in the same frame. */
  viewer: DetailViewer;
  orgId: string;
  returnHref?: string;
  lifecycleActions?: ReactNode;
  /** #591: why Pick up is greyed, under the title. */
  pickupBlocked?: ReactNode;
  commentForm: ReactNode;
  attachmentAction: (attachment: RequestAttachment) => ReactNode;
  currentValues?: ReactNode;
  editRequest?: ReactNode;
  requestPanels?: ReactNode;
  relatedRequests?: ReactNode;
  /** #212: the Guest submission notice, after the problem. */
  guestSubmission?: ReactNode;
  /** #532: the "PRD or brief" section, under the goal summary. */
  prd?: ReactNode;
  /** Plan item 2.12: the list's peek. Its strip replaces the page's, the title is the panel's h2 (the list keeps the page's h1), and arrival moves no focus. */
  peekStrip?: (slots: { action?: ReactNode; editAction?: ReactNode }) => ReactNode;
}) {
  const problem = request.reframedProblem ?? request.description;
  const context = [
    { label: "Users", value: request.affectedPeople },
    { label: "Desired change", value: request.desiredChange },
    { label: "Supporting information", value: request.observedEvidence },
    { label: "Open questions", value: request.uncertainty },
  ].filter((item): item is { label: string; value: string } => Boolean(item.value));
  const supportingLink = isFigmaLink(request.usefulLink) ? null : request.usefulLink;
  const Title = peekStrip ? "h2" : "h1";
  const action = isGuest || viewer.readOnly ? undefined : lifecycleActions;
  return (
    <DetailRequestProvider request={request} viewer={viewer} orgId={orgId} isGuest={isGuest} arrival={!peekStrip}>
      <RequestPaneTabs key={request.id}>
        <section
          aria-label={`Request detail: ${request.title}`}
          className={detailStyles.root}
          data-detail=""
          data-detail-peek={peekStrip ? "" : undefined}
          data-request-id={request.id}
        >
          {peekStrip ? (
            peekStrip({ action, editAction: editRequest })
          ) : (
            <DetailStrip returnHref={returnHref} editAction={editRequest} action={action} />
          )}
          <div
            className={`${detailStyles.body} ${peekStrip ? detailStyles.peekBody : "px-5 py-6 md:px-8"}`}
            data-detail-body=""
          >
            {peekStrip && <RequestPaneHeader comments={comments} />}
            <div className={detailStyles.layout}>
              <div className={detailStyles.main} data-detail-main="">
                {!peekStrip && (
                  <header className={detailStyles.titleBlock} data-detail-title="">
                    <RequestTitle as={Title} className={detailStyles.title}>
                      <ShownTitle saved={request.title} />
                    </RequestTitle>
                    <DetailStateLine />
                  </header>
                )}
                {!isGuest && !viewer.readOnly && pickupBlocked}
                <RequestPanePanel value="overview">
                  <section id="problem" aria-labelledby="problem-heading" className={detailStyles.section}>
                    <SectionHeading level={2} id="problem-heading" className={detailStyles.blockHeading}>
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
                  {guestSubmission}
                  {(request.expectedImpact ?? request.measurementDraft) && (
                    <ExpectedImpactSummary
                      id="expected-impact"
                      impact={(request.expectedImpact ?? request.measurementDraft)!}
                      metricNames={request.metricNames}
                    />
                  )}
                  {request.noMeasurableImpactReason && (
                    <section
                      id="no-measurable-impact"
                      aria-labelledby="no-measurable-impact-heading"
                      className={detailStyles.section}
                    >
                      <SectionHeading level={2} id="no-measurable-impact-heading">
                        No measurable impact
                      </SectionHeading>
                      <p className="whitespace-pre-wrap break-words">{request.noMeasurableImpactReason}</p>
                    </section>
                  )}
                  {prd}
                  {currentValues}
                  {!peekStrip && requestPanels}
                  {!peekStrip && relatedRequests}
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
                  {peekStrip && relatedRequests}
                </RequestPanePanel>
                {peekStrip && requestPanels}
                <RequestPanePanel value="conversation">
                  <DetailConversation comments={comments}>{commentForm}</DetailConversation>
                </RequestPanePanel>
              </div>
              <aside id="properties" aria-label="Properties" className={detailStyles.panel} data-detail-panel="">
                <DetailProperties />
              </aside>
            </div>
          </div>
        </section>
      </RequestPaneTabs>
    </DetailRequestProvider>
  );
}
