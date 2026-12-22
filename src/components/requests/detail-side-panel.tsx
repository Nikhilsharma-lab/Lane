"use client";

import Link from "@/components/link";
import { useEffect, useRef, useState } from "react";
import { PanelRight } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { KeyCap } from "@/components/keyboard/key-caps";
import { couldNotOpen, popupCode, usePopupCode } from "@/components/popup/lazy-popup";
import type { RequestRef, RequestSidePanelData } from "@/lib/data/request-side-panel";
import { isShown, isTypingTarget, overlayOpen } from "@/lib/keyboard-guards";
import { formatRequestCode } from "@/lib/request-code";
import { JOURNEY_STATUSES } from "@/lib/request-journey";
import { DetailProperties } from "./detail-properties";
import { detailCommand } from "./request-detail-keys";
import { SectionHeading } from "./section-heading";
import { StatusGlyph } from "./status-glyph";
import { PANEL_DOCKS, usePanelDocks } from "./side-panel-dock";
import { useSidePanelFolded } from "./side-panel-fold";
import styles from "./detail.module.css";
// PROTO-689 BEGIN
import { Proto689Panel } from "./proto-689/panel";
import { PROTO_689_ON } from "./proto-689/variant";
// PROTO-689 END

/** The panel's name, Arc ScreenShell's default: its aside, its toggle and its popup say it. */
export const SIDE_PANEL_LABEL = "Details";

// Below the dock width the panel opens in Lane's popup, whose code stays out of the page's first load.
const popup = popupCode(() => import("./detail-side-panel-popup"));

const statusLabel = (ref: RequestRef) => JOURNEY_STATUSES.find((step) => step.status === ref.status)!.label;

function RequestLink({ request }: { request: RequestRef }) {
  return (
    <Link href={`/requests/${request.id}`} className={styles.panelRequest}>
      <span className={styles.panelRequestTitle}>
        <span className={styles.panelCode}>{formatRequestCode(request.requestNumber)}</span> {request.title}
      </span>
      <span className={styles.panelRequestMeta}>
        <StatusGlyph status={request.status} />
        {statusLabel(request)}
      </span>
    </Link>
  );
}

function RequestList({ heading, requests }: { heading: string; requests: RequestRef[] }) {
  if (!requests.length) return null;
  return (
    <section className={styles.panelBlock} aria-label={heading}>
      <SectionHeading level={2} className={styles.panelHeading}>
        {heading}
      </SectionHeading>
      <ul className={styles.panelRequests}>
        {requests.map((request) => (
          <li key={request.id}>
            <RequestLink request={request} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * #635: the side panel, after Inbox triage's customer panel: the Requester's card, the Request's properties (editable
 * as before, read-only for a Viewer), its follow-ups or the Request it follows up, and the Requester's other Requests.
 * No email on the card: who may see one differs by role.
 */
export function DetailSidePanel({ data, inSheet = false }: { data: RequestSidePanelData | null; inSheet?: boolean }) {
  // PROTO-689 BEGIN: the side panel's directions (never merge). Baseline is today's, its five Other Requests.
  if (PROTO_689_ON) {
    const today = data && { ...data, others: data.others.slice(0, 5) };
    return <Proto689Panel data={data} baseline={<DetailSidePanelToday data={today} inSheet={inSheet} />} />;
  }
  return <DetailSidePanelToday data={data} inSheet={inSheet} />;
}

function DetailSidePanelToday({ data, inSheet = false }: { data: RequestSidePanelData | null; inSheet?: boolean }) {
  const requester = data?.requester;
  // PROTO-689 END
  return (
    <div className={styles.sidePanel} data-detail-side-panel="">
      {requester && (
        <div className={styles.requesterCard} data-detail-requester="">
          <Avatar name={requester.name} size="lg" aria-hidden="true" />
          <div className={styles.requesterText}>
            <p className={styles.requesterName}>{requester.name}</p>
            {requester.label && <p className={styles.requesterLabel}>{requester.label}</p>}
          </div>
        </div>
      )}
      <DetailProperties inSheet={inSheet} />
      {data?.followUpOf && <RequestList heading="Follow-up of" requests={[data.followUpOf]} />}
      {data && <RequestList heading="Follow-ups" requests={data.followUps} />}
      {data && <RequestList heading="Other Requests" requests={data.others} />}
    </div>
  );
}

/** The docked panel beside the reading column, from a 1080px window; folded with ] or the toggle. */
export function DetailSidePanelDock({ data }: { data: RequestSidePanelData | null }) {
  const [folded] = useSidePanelFolded();
  if (folded) return null;
  return (
    <aside
      id="properties"
      aria-label={SIDE_PANEL_LABEL}
      className={styles.panel}
      data-detail-panel=""
      data-detail-dock=""
    >
      <DetailSidePanel data={data} />
    </aside>
  );
}

/**
 * The bar's panel toggle, and ] anywhere on the page. From a 1080px window it folds the docked panel, and the fold is
 * remembered (side-panel-fold.ts); below that it opens the panel in Lane's popup (a bottom sheet on phones). The
 * preview (`popupOnly`) always opens the popup: its column is too narrow to dock (#636 makes it a third pane).
 */
export function SidePanelToggle({
  data,
  popupOnly = false,
}: {
  data: RequestSidePanelData | null;
  popupOnly?: boolean;
}) {
  const [folded, setFolded] = useSidePanelFolded();
  const docks = usePanelDocks() && !popupOnly;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const sheet = usePopupCode(popup, open, () => couldNotOpen("side-panel", setOpen));
  // The popup gives way once the window grows to the dock width, as Arc's sheet does.
  if (docks && open) setOpen(false);

  const toggle = () => {
    if (!popupOnly && window.matchMedia(PANEL_DOCKS).matches) {
      // Folding the panel that holds focus hands it to the toggle.
      if (!folded && document.activeElement?.closest("[data-detail-dock]")) button.current?.focus();
      setFolded(!folded);
    } else setOpen(true);
  };
  const run = useRef(toggle);
  useEffect(() => {
    run.current = toggle;
  });

  useEffect(() => {
    if (popupOnly) return;
    function onKeyDown(event: KeyboardEvent) {
      // Its own Request view: a page the router keeps hidden after Back holds another one (#636).
      if (overlayOpen() || !isShown(button.current?.closest("[data-detail]") ?? null)) return;
      if (detailCommand(event, isTypingTarget(event.target)) !== "panel") return;
      event.preventDefault();
      run.current();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [popupOnly]);

  const label = docks
    ? `${folded ? "Show" : "Hide"} ${SIDE_PANEL_LABEL.toLowerCase()}`
    : `Show ${SIDE_PANEL_LABEL.toLowerCase()}`;
  return (
    <>
      <Tooltip
        morph="plain"
        side="bottom"
        content={
          <>
            {label}
            {!popupOnly && <KeyCap className={styles.kbd}>]</KeyCap>}
          </>
        }
      >
        <Button
          ref={button}
          type="button"
          variant="ghost"
          size="sm"
          morph="plain"
          className={styles.iconButton}
          aria-label={label}
          aria-pressed={docks ? !folded : undefined}
          aria-haspopup={docks ? undefined : "dialog"}
          aria-expanded={docks ? undefined : open}
          data-detail-panel-toggle=""
          onPointerDown={popup.preload}
          onFocus={popup.preload}
          onClick={toggle}
        >
          <PanelRight strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </Tooltip>
      {sheet && (
        <sheet.DetailSidePanelPopup
          open={open}
          onOpenChange={setOpen}
          returnFocus={() => button.current?.focus({ preventScroll: true })}
          data={data}
        />
      )}
    </>
  );
}
