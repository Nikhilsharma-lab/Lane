import type { ReactNode } from "react";
import { canChange } from "@/lib/request-access-rules";
import { canComment } from "@/lib/role-rules";
import { pickupRequester } from "@/lib/request-lifecycle";
import { CommentForm } from "@/app/(app)/requests/[id]/comment-form";
import { AttachmentDownload } from "@/app/(app)/requests/[id]/attachment-download";
import { LifecycleButtons, PickupBlockedAlert } from "@/app/(app)/requests/[id]/lifecycle-buttons";
import { EditRequest } from "@/app/(app)/requests/[id]/edit-request";
import { DeleteRequest } from "@/app/(app)/requests/[id]/delete-request";
import { closureLabel } from "@/lib/request-outcome";
import { hasPrd, sameAsParentPrd } from "@/lib/request-prd";
import { missingPrd } from "@/lib/request-pickup";
import { PrdLinkControl, PrdRemoveControl } from "@/app/(app)/requests/[id]/prd-link-control";
import { ParentPrdControl } from "@/app/(app)/requests/[id]/prd-reuse-control";
import { RequestPrdSection } from "./request-prd-section";
import { RequestTimeline } from "./request-timeline";
import { GuestSubmissionNotice } from "./guest-submission-notice";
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
 * for a guest, and the journey timeline (#134), so the peek shows exactly
 * what the page shows. Reviews never block pickup.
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
  isGuest: boolean;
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
  const { request, isGuest } = props;
  const pickupBlockedReason = request.pickupBlockedReason ?? null;
  // Whoever can edit the plan is told what to fix; anyone else is told who can (as in the list).
  const changes = canChange(
    { userId: currentUserId, role: readOnly ? "viewer" : isAdmin ? "admin" : "member" },
    request,
  );
  // #212: who filed a Guest submission and who took it on; the Member who took it on is asked for its prediction.
  const reader = {
    userId: currentUserId,
    role: readOnly
      ? ("viewer" as const)
      : isGuest
        ? ("guest" as const)
        : isAdmin
          ? ("admin" as const)
          : ("member" as const),
  };
  const guestSubmission = request.guestSubmission ? (
    <GuestSubmissionNotice
      requestId={request.id}
      orgId={orgId}
      revision={request.agreementRevision ?? 0}
      view={request.guestSubmission}
      reader={reader}
      hasPrediction={Boolean(request.expectedImpact || request.noMeasurableImpactReason)}
      writePrediction={
        request.status === "open" && changes
          ? {
              offered: (
                <EditRequest
                  key="offered"
                  request={request}
                  orgId={orgId}
                  draftOwnerId={currentUserId}
                  writePrediction={{ open: false }}
                />
              ),
              asked: (
                <EditRequest
                  key="asked"
                  request={request}
                  orgId={orgId}
                  draftOwnerId={currentUserId}
                  writePrediction={{ open: true }}
                />
              ),
            }
          : null
      }
    />
  ) : undefined;
  const requester = pickupRequester(
    {
      guestSubmission: request.guestSubmission?.state ?? null,
      creatorName: request.creatorName,
      takenOnByName: request.guestSubmission?.takenOnByName ?? null,
    },
    changes,
  );
  const closure = closureLabel(request);
  // #532: the PRD is the Requester's or an Admin's to change, only while Open (the database refuses a closure before
  // pickup); Open measured Requests need one.
  const open = request.status === "open";
  // #535: a Follow-up whose immediate parent has a PRD (an Iteration has no parent). Its Requester or an Admin may copy
  // it while Open with none; anyone reads "Same as ‹parent title›’s PRD" when the PRD is the parent's.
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
          <ParentPrdControl requestId={request.id} orgId={orgId} title={parentPrd.title} />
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
      requestPanels={
        <RequestTimeline
          key={request.id}
          request={request}
          orgId={orgId}
          isGuest={isGuest}
          readOnly={readOnly}
          reader={reader}
        />
      }
      relatedRequests={
        !isGuest && (
          <SameProblemSection
            key={`iterations-${request.id}`}
            requestId={request.id}
            requestNumber={request.requestNumber}
            orgId={orgId}
            canLink={!readOnly}
          />
        )
      }
      lifecycleActions={
        request.agreementBlocked ? (
          <a href="#journey">{closure ?? "Closed"}</a>
        ) : (
          <LifecycleButtons
            requestId={request.id}
            status={request.status}
            context={{ orgId }}
            isGuest={isGuest}
            pickupBlockedReason={pickupBlockedReason}
            pickupRequester={requester}
          />
        )
      }
      pickupBlocked={
        request.agreementBlocked ? null : (
          <PickupBlockedAlert
            status={request.status}
            pickupBlockedReason={pickupBlockedReason}
            pickupRequester={requester}
          />
        )
      }
      guestSubmission={guestSubmission}
      prd={prd}
      editRequest={
        request.status === "open" && changes ? (
          <>
            <EditRequest request={request} orgId={orgId} draftOwnerId={currentUserId} withoutPrediction={isGuest} />
            <DeleteRequest requestId={request.id} title={request.title} orgId={orgId} />
          </>
        ) : undefined
      }
      commentForm={canComment(reader.role) ? <CommentForm requestId={request.id} context={{ orgId }} /> : null}
      attachmentAction={(attachment) => (
        <AttachmentDownload attachmentId={attachment.id} fileName={attachment.fileName} context={{ orgId }} />
      )}
    />
  );
}
