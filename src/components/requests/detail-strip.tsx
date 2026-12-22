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
import { useCopy } from "./use-copy";
import styles from "./detail.module.css";
// PROTO-687 BEGIN: the action bar prototype (prototype/687-action-bar only; never merge).
import { ProtoBar } from "./proto-687/proto-bar";
import { Proto687Picker } from "./proto-687/picker";
import { useProto687 } from "./proto-687/variant";
// PROTO-687 END

/** The canonical link the row menu also copies, read at the press: the origin is a browser-only value. */
const requestLink = (id: string) => new URL(`/requests/${id}`, window.location.origin).href;

/** At 640px and below Subscribe and the copy and sequence tools fold into one menu. */
function PhoneOverflow({ subscription }: { subscription: Subscription }) {
  const { request, code } = useDetailRequest();
  const { position, go } = useDetailSequence(request.id);
  const copy = useCopy();
  const items: DropdownItem[] = [
    {
      label: subscription.subscribed ? "Unsubscribe" : "Subscribe",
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
 * On phones the copy and stepper tools fold into More actions, as before, and Subscribe with them.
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
  // PROTO-687 BEGIN: directions 2–4 draw the prototype's bar; Baseline (1) and production draw today's.
  const proto687 = useProto687();
  if (proto687 > 1)
    return (
      <ProtoBar
        where="page"
        parent={parent}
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
        action={action}
        canEdit={Boolean(editAction)}
        panelToggle={<SidePanelToggle data={sidePanel} />}
        people={sidePanel}
      />
    );
  // PROTO-687 END
  return (
    <>
      {/* PROTO-687 BEGIN */}
      <Proto687Picker />
      {/* PROTO-687 END */}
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
            {editAction}
          </>
        }
        // A section form the person opened is the page's one filled button while it's open.
        action={formsOpen > 0 ? undefined : <DetailNextStep slot={action} people={sidePanel} />}
        overflow={
          <>
            <SidePanelToggle data={sidePanel} />
            <PhoneOverflow subscription={subscription} />
          </>
        }
      />
    </>
  );
}
