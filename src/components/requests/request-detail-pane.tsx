import type { ReactNode } from "react";
import { canChange } from "@/lib/request-access-rules";
import { canComment, roleOfFlags } from "@/lib/role-rules";
import { CommentForm } from "@/app/(app)/requests/[id]/comment-form";
import { AttachmentDownload } from "@/app/(app)/requests/[id]/attachment-download";
import { LifecycleButtons } from "@/app/(app)/requests/[id]/lifecycle-buttons";
import { EditRequest } from "@/app/(app)/requests/[id]/edit-request";
import { DeleteRequest } from "@/app/(app)/requests/[id]/delete-request";
import { hasPrd, sameAsParentPrd } from "@/lib/request-prd";
import { missingPrd } from "@/lib/request-pickup";
import { PrdLinkControl, PrdRemoveControl } from "@/app/(app)/requests/[id]/prd-link-control";
import { OriginalPrdControl } from "@/app/(app)/requests/[id]/prd-reuse-control";
import { RequestPrdSection } from "./request-prd-section";
import { RequestActivity } from "./request-activity";
import { OpenReviewers } from "./request-reviews";
import { SameProblemSection } from "./same-problem-section";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import {
  RequestDetailView,
  type PeekBarSlots,
  type RequestAttachment,
  type RequestComment,
  type RequestDetail,
} from "./detail-view";

/**
 * Plan items 2.5 and 2.12: one Request's detail with its islands, shared by
 * the Request page (a server render) and the list's peek (a client render,
 * loaded on demand). Both apply the same rules: pickup readiness, Edit and
 * Delete only for an Open Request's creator or an admin, no lifecycle action
 * for a Viewer, and the Activity stream with the reader's step (#721), so the
 * peek shows exactly what the page shows. Reviews never block pickup.
 */
export function RequestDetailPane({
  orgId,
  currentUserId,
  viewerName,
  isAdmin,
  readOnly = false,
  peekStrip,
  sidePanel = null,
  defaultOrder,
  dockPanel = false,
  ...props
}: {
  request: RequestDetail;
  comments: RequestComment[];
  attachments: RequestAttachment[];
  returnHref: string;
  orgId: string;
  currentUserId: string;
  viewerName: string;
  isAdmin: boolean;
  /** A Viewer (#210): the Request reads in full, with the comment box (#661), and no move, edit, delete or journey step. */
  readOnly?: boolean;
  /** The peek's bar, in place of the page's (plan item 2.12). */
  peekStrip?: (slots: PeekBarSlots) => ReactNode;
  /** #635: the side panel's read (loadRequestSidePanel); the preview gets it with the Request. */
  sidePanel?: RequestSidePanelData | null;
  /** #636: the preview docks its side panel beside it (the Requests list); the page always does. */
  dockPanel?: boolean;
  /** #635: the list's default order for the page's stepper, streamed (loadDefaultRequestOrder). */
  defaultOrder?: Promise<string[]>;
}) {
  const { request } = props;
  const pickupBlockedReason = request.pickupBlockedReason ?? null;
  const reader = { userId: currentUserId, role: roleOfFlags({ readOnly, isAdmin }) };
  const changes = canChange(reader, request);
  // #532: the PRD is the Requester's or an Admin's to change, only while Open (the database refuses a closure before
  // pickup); Open measured Requests need one.
  const open = request.status === "open";
  // #535: a Follow-up whose Original Request has a PRD (an Iteration follows up nothing). Its Requester or an Admin may
  // copy it while Open with none ("Use LAN-3’s PRD", #719); anyone reads "Same as ‹Original Request's title›’s PRD"
  // when the PRD is the Original Request's.
  const parentPrd = request.parentPrd ?? null;
  const sameAs = sameAsParentPrd({ prdUrl: request.prdUrl ?? null, file: request.prdFile ?? null }, parentPrd);
  const prd = (
    <RequestPrdSection
      prdUrl={request.prdUrl ?? null}
      file={request.prdFile}
      download={
        request.prdFile && (
          <AttachmentDownload
            attachmentId={request.prdFile.id}
            fileName={request.prdFile.fileName}
            context={{ orgId }}
          />
        )
      }
      // The saved goal decides, as the list's badge and pickup do (#534); an unsaved draft doesn't.
      needed={
        open &&
        missingPrd({
          expectedImpact: request.expectedImpact,
          prdUrl: request.prdUrl ?? null,
          prdAttachmentId: request.prdAttachmentId ?? null,
        })
      }
      control={
        open && changes ? (
          <PrdLinkControl
            requestId={request.id}
            orgId={orgId}
            value={request.prdUrl ?? ""}
            fileName={request.prdFile?.fileName ?? null}
          />
        ) : null
      }
      remove={open && changes ? <PrdRemoveControl requestId={request.id} orgId={orgId} /> : null}
      offer={
        open && changes && !hasPrd(request) && parentPrd ? (
          <OriginalPrdControl requestId={request.id} orgId={orgId} requestNumber={parentPrd.requestNumber} />
        ) : null
      }
      sameAs={sameAs ? parentPrd : null}
    />
  );
  return (
    <RequestDetailView
      {...props}
      orgId={orgId}
      viewer={{ id: currentUserId, name: viewerName, isAdmin, readOnly }}
      peekStrip={peekStrip}
      sidePanel={sidePanel}
      defaultOrder={defaultOrder}
      dockPanel={dockPanel}
      reviewers={
        <OpenReviewers
          key={`reviewers-${request.id}`}
          requestId={request.id}
          orgId={orgId}
          revision={request.agreementRevision ?? 0}
          status={request.status}
          expected={{
            reviewers: request.reviewerOutline ?? [],
            open,
            canAdd: open && !readOnly,
            canRemove: open && changes,
          }}
        />
      }
      activity={
        <RequestActivity
          key={request.id}
          request={request}
          comments={props.comments}
          orgId={orgId}
          readOnly={readOnly}
          markDone={
            readOnly || request.agreementBlocked ? undefined : (
              <LifecycleButtons
                key="mark-done"
                requestId={request.id}
                status={request.status}
                context={{ orgId }}
                stepAction
              />
            )
          }
          // Anyone in the workspace comments, Viewers too (#661).
          commentForm={
            canComment(reader.role) ? (
              <CommentForm key="comment-form" requestId={request.id} context={{ orgId }} />
            ) : null
          }
        />
      }
      relatedRequests={
        <SameProblemSection
          key={`iterations-${request.id}`}
          requestId={request.id}
          requestNumber={request.requestNumber}
          orgId={orgId}
          canLink={!readOnly}
        />
      }
      // #718: a Closed Request's slot is empty (nextStep), so the "Closed" link is gone.
      lifecycleActions={
        request.agreementBlocked ? undefined : (
          <LifecycleButtons
            requestId={request.id}
            status={request.status}
            context={{ orgId }}
            pickupBlockedReason={pickupBlockedReason}
          />
        )
      }
      prd={prd}
      editRequest={
        request.status === "open" && changes ? (
          <>
            <EditRequest request={request} orgId={orgId} draftOwnerId={currentUserId} />
            <DeleteRequest requestId={request.id} title={request.title} orgId={orgId} />
          </>
        ) : undefined
      }
      attachmentAction={(attachment) => (
        <AttachmentDownload attachmentId={attachment.id} fileName={attachment.fileName} context={{ orgId }} />
      )}
    />
  );
}
