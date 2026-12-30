"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { PageStrip } from "@/components/shell/page-strip";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { requestListHref } from "@/lib/request-workspace";
import { BarHiddenControls, BarMoreActions, useHiddenByBar } from "./bar-more-actions";
import { DetailBackLink } from "./detail-back-link";
import { useDetailRequest } from "./detail-context";
import { DetailNextStep } from "./detail-next-step";
import { DetailSequence } from "./detail-sequence";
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

/**
 * #635, #718 (spec #715): the Request page's bar, after Inbox triage's open item. Back to Requests and the stepper, the
 * trail ending in the Request's code (and its title once that scrolls away), Subscribe (#621, every role), one More
 * actions menu, the one slot (your step's button, the fix for a blocked pickup, or whose step it is) and the side
 * panel toggle. More actions holds Copy link, Copy code, and Edit and Delete under today's rule; on phones Subscribe
 * and the stepper fold into it too (#696).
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
  const controls = useRef<HTMLSpanElement>(null);
  const subscribe = useRef<HTMLSpanElement>(null);
  const sequence = useRef<HTMLSpanElement>(null);
  const subscribeFolded = useHiddenByBar(subscribe);
  const sequenceFolded = useHiddenByBar(sequence);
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
          <span ref={sequence} className={styles.desktopTools}>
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
          <span ref={subscribe} className={styles.barSubscribe}>
            <SubscribeButton subscription={subscription} />
          </span>
          <BarMoreActions
            controls={controls}
            editable={Boolean(editAction)}
            subscription={subscription}
            subscribeFolded={subscribeFolded}
            sequenceFolded={sequenceFolded}
          />
          {editAction && <BarHiddenControls ref={controls}>{editAction}</BarHiddenControls>}
        </>
      }
      // A section form the person opened is the page's one filled button while it's open.
      action={formsOpen > 0 ? undefined : <DetailNextStep slot={action} people={sidePanel} />}
      overflow={<SidePanelToggle data={sidePanel} />}
    />
  );
}
