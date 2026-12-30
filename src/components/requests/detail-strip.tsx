"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import type { DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { PageStrip } from "@/components/shell/page-strip";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { requestListHref } from "@/lib/request-workspace";
import { DetailBackLink } from "./detail-back-link";
import { useDetailRequest } from "./detail-context";
import { HiddenEdit, MoreActions, menuIcon, subscribeItem, useMoreActions } from "./detail-more-actions";
import { DetailNextStep } from "./detail-next-step";
import { DetailSequence, useDetailSequence } from "./detail-sequence";
import { SidePanelToggle } from "./detail-side-panel";
import { SubscribeButton, useSubscription } from "./subscribe-button";
import { useRequestListContext } from "./list-view-state";
import styles from "./detail.module.css";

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

/** On a phone the bar folds the stepper into More actions (#696). */
function useSequenceItems(requestId: string): DropdownItem[] {
  const { position, go } = useDetailSequence(requestId);
  return [
    ...(position?.previousId
      ? [
          {
            label: "Previous Request",
            icon: menuIcon(ChevronUp),
            separatorBefore: true,
            onSelect: () => go("previous"),
          },
        ]
      : []),
    ...(position?.nextId
      ? [
          {
            label: "Next Request",
            icon: menuIcon(ChevronDown),
            separatorBefore: !position.previousId,
            onSelect: () => go("next"),
          },
        ]
      : []),
  ];
}

/**
 * #718 (spec #715): the Request page's bar, after Inbox triage's open item: Back to Requests and the stepper, the trail
 * ending in the Request's code (and its title once that scrolls away), Subscribe (#621, every role), one More actions
 * menu, the slot (only what this person can do, or whose step it is) and the side panel toggle. On a phone Subscribe
 * and the stepper fold into More actions (#696).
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
  const { items, afterClose } = useMoreActions({ editable: Boolean(editAction) });
  const sequence = useSequenceItems(request.id);
  // The Request's own Project keeps the list's status view; no Project, or one this person cannot see, leaves only the workspace.
  const parent =
    request.projectId && request.projectName
      ? { label: request.projectName, href: requestListHref(listContext?.status ?? "all", request.projectId) }
      : null;
  return (
    <>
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
              <SubscribeButton subscription={subscription} />
              <MoreActions items={items()} afterClose={afterClose} />
            </span>
            <span className={styles.phoneOnly}>
              <MoreActions items={items([subscribeItem(subscription), ...sequence])} afterClose={afterClose} />
            </span>
          </>
        }
        // A section form the person opened is the page's one filled button while it's open.
        action={formsOpen > 0 ? undefined : <DetailNextStep lifecycle={action} people={sidePanel} />}
        overflow={<SidePanelToggle data={sidePanel} />}
      />
      <HiddenEdit editAction={editAction} />
    </>
  );
}
