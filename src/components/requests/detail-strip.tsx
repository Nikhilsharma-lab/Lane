"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Ellipsis, Hash, Link2 } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu, type DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { PageStrip } from "@/components/shell/page-strip";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { requestListHref } from "@/lib/request-workspace";
import { CopyButton } from "./copy-button";
import { DetailBackLink } from "./detail-back-link";
import { useDetailRequest } from "./detail-context";
import { DetailNextStep } from "./detail-next-step";
import { DetailSequence, useDetailSequence } from "./detail-sequence";
import { SidePanelToggle } from "./detail-side-panel";
import { SubscribeButton, useSubscription, type Subscription } from "./subscribe-button";
import { useRequestListContext } from "./list-view-state";
import { requestLink, useCopy } from "./use-copy";
import styles from "./detail.module.css";

/**
 * At 640px and below Subscribe and the copy and sequence tools fold into one menu. #696: Edit Request and Delete too,
 * so the bar keeps room for the Request's code. Their items press the bar's own buttons, which stay in the page
 * unseen, so each opens its one dialog.
 */
function PhoneOverflow({
  subscription,
  editable,
}: {
  subscription: Subscription;
  /** The bar holds Edit Request and Delete: this person can change the Request. */
  editable: boolean;
}) {
  const { request, code } = useDetailRequest();
  const { position, go } = useDetailSequence(request.id);
  const copy = useCopy();
  const press = (name: string) => () =>
    document.querySelector<HTMLElement>(`[data-detail-bar-edit] [aria-label="${name}"]`)?.click();
  const items: DropdownItem[] = [
    ...(editable ? [{ label: "Edit Request", onSelect: press("Edit Request") }] : []),
    {
      label: subscription.subscribed ? "Unsubscribe" : "Subscribe",
      separatorBefore: editable,
      onSelect: subscription.toggle,
    },
    {
      label: "Copy link",
      separatorBefore: true,
      onSelect: () => {
        void copy(requestLink(request.id), "Link copied.");
      },
    },
    ...(code
      ? [
          {
            label: "Copy code",
            onSelect: () => {
              void copy(code, `${code} copied.`);
            },
          },
        ]
      : []),
    ...(position?.previousId
      ? [
          {
            label: "Previous Request",
            separatorBefore: true,
            onSelect: () => {
              go("previous");
            },
          },
        ]
      : []),
    ...(position?.nextId
      ? [
          {
            label: "Next Request",
            separatorBefore: !position.previousId,
            onSelect: () => {
              go("next");
            },
          },
        ]
      : []),
    ...(editable ? [{ label: "Delete Request", separatorBefore: true, onSelect: press("Delete Request") }] : []),
  ];
  return (
    <span className={styles.phoneOnly}>
      <DropdownMenu
        label="More actions"
        items={items}
        trigger={
          <Button variant="ghost" size="sm" morph="plain" className={styles.iconButton} aria-label="More actions">
            <Ellipsis strokeWidth={1.75} aria-hidden="true" />
          </Button>
        }
      />
    </span>
  );
}

/**
 * #635 (from Reader, #598): once the title's heading leaves the reading column's view, the bar shows the title. An
 * intersection observer on the heading, inside the column's own scroller.
 */
export function useTitleOutOfView() {
  const [out, setOut] = useState(false);
  useEffect(() => {
    const title = document.getElementById("request-title");
    if (!title || typeof IntersectionObserver === "undefined") return;
    const root = title.closest<HTMLElement>("[data-detail-body]");
    const observer = new IntersectionObserver(([entry]) => setOut(!entry.isIntersecting), { root, threshold: 0 });
    observer.observe(title);
    return () => observer.disconnect();
  }, []);
  return out;
}

/**
 * #635: the Request page's bar, after Inbox triage's open item: Back to Requests and the stepper, the trail ending in
 * the Request's code (and its title once that scrolls away), Copy link and Copy code, Subscribe (#621, every role),
 * Edit and Delete under today's rule, the one next step (an action or who it's waiting on) and the side panel toggle.
 * On phones the copy and stepper tools fold into More actions, as before, with Subscribe, Edit Request and Delete.
 */
export function DetailStrip({
  returnHref,
  action,
  editAction,
  sidePanel,
}: {
  returnHref: string;
  action?: ReactNode;
  editAction?: ReactNode;
  sidePanel: RequestSidePanelData | null;
}) {
  const { request, code, formsOpen } = useDetailRequest();
  const listContext = useRequestListContext();
  const titleOut = useTitleOutOfView();
  const subscription = useSubscription();
  // The Request's own Project keeps the list's status view; no Project, or one this person cannot see, leaves only the workspace.
  const parent =
    request.projectId && request.projectName
      ? { label: request.projectName, href: requestListHref(listContext?.status ?? "all", request.projectId) }
      : null;
  return (
    <PageStrip
      compactTrail
      parent={parent}
      title={code ?? "Request"}
      leading={
        <span className={styles.barStart}>
          <DetailBackLink href={returnHref} />
          <span className={styles.desktopTools}>
            <DetailSequence requestId={request.id} />
          </span>
        </span>
      }
      aside={
        titleOut ? (
          <span className={styles.barTitle} aria-hidden="true" data-detail-bar-title="">
            {request.title}
          </span>
        ) : undefined
      }
      tools={
        <>
          <span className={styles.desktopTools}>
            <CopyButton
              label="Copy link"
              value={() => requestLink(request.id)}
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
            <SubscribeButton subscription={subscription} />
          </span>
          {editAction && (
            <span className={styles.barEdit} data-detail-bar-edit="">
              {editAction}
            </span>
          )}
        </>
      }
      // A section form the person opened is the page's one filled button while it's open.
      action={formsOpen > 0 ? undefined : <DetailNextStep slot={action} people={sidePanel} />}
      overflow={
        <>
          <SidePanelToggle data={sidePanel} />
          <PhoneOverflow subscription={subscription} editable={Boolean(editAction)} />
        </>
      }
    />
  );
}
