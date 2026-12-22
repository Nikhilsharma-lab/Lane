"use client";

import Link from "@/components/link";
import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { Hash, Inbox, Link2, Maximize2, MoreHorizontal } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import buttonStyles from "@/components/arc/button/button.module.css";
import { PageStrip } from "@/components/shell/page-strip";
import { requestDetailHref } from "@/lib/request-workspace";
import { CopyButton } from "./copy-button";
import { useCopy } from "./use-copy";
import { useDetailRequest } from "./detail-context";
import type { RequestDetail } from "./detail-view";
import { usePendingMutations } from "./pending-mutations-provider";
import { RequestDetailPane } from "./request-detail-pane";
import { SubscribeButton, useSubscription } from "./subscribe-button";
export { preloadSameProblemView } from "./same-problem-section";
import { peekEntry, peekKey, readForPreview, subscribePeek } from "./request-peek-memory";
import type { RequestPeekProps } from "./request-peek";
import detailStyles from "./detail.module.css";
import styles from "./request-peek.module.css";
import { PreviewFrame, RequestPeekSkeleton, previewLeading } from "./request-peek-skeleton";
import { PreviewHeadings } from "./section-heading";
// PROTO-687 BEGIN: the action bar prototype (prototype/687-action-bar only; never merge).
import { ProtoBar } from "./proto-687/proto-bar";
import { useProto687 } from "./proto-687/variant";
import { Proto687Picker } from "./proto-687/picker";
// PROTO-687 END

/**
 * The preview's bar (#635): its code, copy, Open full page, Subscribe (#621), Edit Request, the one next step and the
 * panel toggle.
 */
export function PeekStrip({
  action,
  editAction,
  panelToggle,
  onClose,
  stepper,
  onOpenFullPage,
}: {
  action?: ReactNode;
  editAction?: ReactNode;
  panelToggle?: ReactNode;
  onClose?: () => void;
  stepper?: ReactNode;
  onOpenFullPage: RequestPeekProps["onOpenFullPage"];
}) {
  const { request, code, formsOpen } = useDetailRequest();
  const copy = useCopy();
  const subscription = useSubscription();
  // PROTO-687 BEGIN: directions 2–4 draw the prototype's bar; Baseline (1) and production draw today's.
  const proto687 = useProto687();
  if (proto687 > 1)
    return (
      <ProtoBar
        where="preview"
        leading={previewLeading(stepper, onClose)}
        action={action}
        canEdit={Boolean(editAction)}
        panelToggle={panelToggle}
        people={null}
        onOpenFullPage={onOpenFullPage}
      />
    );
  // PROTO-687 END
  return (
    <>
      {/* PROTO-687 BEGIN */}
      <Proto687Picker />
      {/* PROTO-687 END */}
      <PageStrip
        title={code ?? "Request"}
        leading={previewLeading(stepper, onClose)}
        tools={
          <>
            <span className={detailStyles.desktopTools}>
              <span className={styles.copyTools}>
                <CopyButton
                  label="Copy link"
                  value={() => new URL(`/requests/${request.id}`, window.location.origin).href}
                  copied="Link copied."
                  icon={<Link2 strokeWidth={1.75} aria-hidden="true" />}
                />
                {code && (
                  <CopyButton
                    label={`Copy code ${code}`}
                    value={code}
                    copied={`${code} copied.`}
                    icon={<Hash strokeWidth={1.75} aria-hidden="true" />}
                  />
                )}
              </span>
              <span className={styles.compactCopy}>
                <DropdownMenu
                  label="Copy Request"
                  trigger={
                    <Button
                      variant="ghost"
                      size="sm"
                      morph="plain"
                      className={detailStyles.iconButton}
                      aria-label="Copy Request"
                    >
                      <MoreHorizontal aria-hidden="true" />
                    </Button>
                  }
                  items={[
                    {
                      label: "Copy link",
                      icon: <Link2 />,
                      onSelect: () => {
                        void copy(new URL(`/requests/${request.id}`, window.location.origin).href, "Link copied.");
                      },
                    },
                    ...(code
                      ? [
                          {
                            label: `Copy code ${code}`,
                            icon: <Hash />,
                            onSelect: () => {
                              void copy(code, `${code} copied.`);
                            },
                          },
                        ]
                      : []),
                  ]}
                />
              </span>
              <Tooltip morph="plain" side="bottom" content="Open full page">
                <Link
                  href={requestDetailHref(request.id, "all")}
                  onClick={onOpenFullPage}
                  aria-label="Open full page"
                  className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.sm} ${detailStyles.iconButton}`}
                  data-request-peek-open=""
                >
                  <Maximize2 strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </Tooltip>
              <SubscribeButton subscription={subscription} />
            </span>
            {editAction}
          </>
        }
        action={formsOpen > 0 ? undefined : action}
        overflow={panelToggle}
      />
    </>
  );
}

/**
 * Plan item 2.12: the preview's content, the Request page's own pane. It reads
 * the Request on open and after each change: when the list's server row for it
 * is replaced (an action revalidated the list, or Edit Request refreshed it),
 * and when a comment the person posted is saved but not yet read back (comments
 * revalidate only the Request page). Until a fresh read lands, the moves,
 * priority, title, Project and labels come from the list's server row, so the
 * preview never shows an older state than the row beside it.
 */
export function RequestPeekContent({
  requestId,
  serverRow,
  orgId,
  viewer,
  onClose,
  stepper,
  dockPanel = false,
  onOpenFullPage,
}: RequestPeekProps) {
  const key = peekKey({ orgId, viewerId: viewer.id, requestId });
  const entry = useSyncExternalStore(
    subscribePeek,
    () => peekEntry(key),
    () => undefined,
  );
  const overlay = usePendingMutations();
  const [retry, setRetry] = useState(0);
  const detail = entry?.status === "ready" ? entry.detail : null;
  // A comment addComment confirmed that this copy does not list yet: read once more.
  const unsyncedComment = Boolean(
    detail &&
      overlay
        ?.commentsFor(requestId, detail.comments)
        .some((comment) => "pending" in comment && comment.pending === "sent"),
  );

  // #258: the first read since this Request opened, which waits on a read ahead in flight instead of
  // reading again. (A new Request remounts this, so any change after opening reads a fresh copy.)
  const [openedWith] = useState(serverRow);
  const opening = serverRow === openedWith && !unsyncedComment && retry === 0;

  useEffect(() => {
    const controller = new AbortController();
    readForPreview({ orgId, viewerId: viewer.id, requestId }, controller.signal, { opening });
    return () => controller.abort();
  }, [opening, orgId, viewer.id, requestId, serverRow, unsyncedComment, retry]);

  const request = useMemo(() => {
    if (!detail) return null;
    if (!serverRow) return detail.request;
    // The row's saved fields too, so Edit Request's refresh shows its new title, Project and labels at once.
    const merged: RequestDetail = {
      ...detail.request,
      status: serverRow.status,
      assigneeName: serverRow.assigneeName,
      title: serverRow.title,
      reframedProblem: serverRow.reframedProblem,
    };
    if (serverRow.projectId !== undefined) {
      merged.projectId = serverRow.projectId;
      merged.projectName = serverRow.projectName ?? null;
    }
    if (serverRow.labelKeys !== undefined) merged.labelKeys = serverRow.labelKeys;
    if (serverRow.requestType !== undefined) merged.requestType = serverRow.requestType;
    if (serverRow.priority !== undefined) merged.priority = serverRow.priority;
    if (serverRow.assignedTo !== undefined) merged.assignedTo = serverRow.assignedTo;
    if (serverRow.reviewState !== undefined) merged.reviewState = serverRow.reviewState;
    // #133: the journey facts too, so the peek's status and due tag read the same as the row's.
    if (serverRow.releaseState !== undefined) merged.releaseState = serverRow.releaseState;
    if (serverRow.outcomeClosure !== undefined)
      merged.outcomeClosure = serverRow.outcomeClosure as RequestDetail["outcomeClosure"];
    if (serverRow.exceptionClosure !== undefined)
      merged.exceptionClosure = serverRow.exceptionClosure as RequestDetail["exceptionClosure"];
    return merged;
  }, [detail, serverRow]);

  if (!entry) return <RequestPeekSkeleton onClose={onClose} leading={stepper} />;
  if (entry.status !== "ready" || !request || !detail) {
    const unavailable = entry.status === "unavailable";
    return (
      <section className={detailStyles.root}>
        <PreviewFrame>
          <PageStrip
            leading={previewLeading(stepper, onClose)}
            title={unavailable ? "Request unavailable" : "Request preview"}
          />
        </PreviewFrame>
        <div className={styles.state}>
          {unavailable ? (
            // The page's own words: a missing Request and one this person may not see read the same.
            <EmptyState
              icon={<Inbox />}
              title="This Request can’t be opened"
              description="It couldn’t be found or is not available in this workspace."
            />
          ) : (
            <EmptyState
              icon={<Inbox />}
              title="This Request couldn’t be loaded"
              description={entry.status === "error" ? entry.message : "Try again."}
              action={
                <Button variant="secondary" size="sm" onClick={() => setRetry((count) => count + 1)}>
                  Try again
                </Button>
              }
            />
          )}
        </div>
      </section>
    );
  }

  // The title is the panel's h2, so its sections are h3 (page-quality 2.12).
  return (
    <PreviewFrame>
      <PreviewHeadings>
        <RequestDetailPane
          request={request}
          comments={detail.comments}
          attachments={detail.attachments}
          returnHref="/"
          orgId={orgId}
          currentUserId={viewer.id}
          viewerName={viewer.name}
          isAdmin={viewer.isAdmin}
          readOnly={viewer.readOnly}
          sidePanel={detail.sidePanel ?? null}
          dockPanel={dockPanel}
          peekStrip={(slots) => (
            <PeekStrip {...slots} onClose={onClose} stepper={stepper} onOpenFullPage={onOpenFullPage} />
          )}
        />
      </PreviewHeadings>
    </PreviewFrame>
  );
}
