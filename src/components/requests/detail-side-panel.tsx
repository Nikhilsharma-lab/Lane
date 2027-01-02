"use client";

import Link from "@/components/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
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
import { firstName } from "@/lib/name-rules";
import { requesterOf } from "@/lib/request-release-facts";
import { useDetailRequest } from "./detail-context";
import { DetailProperties } from "./detail-properties";
import { LocalTime } from "./local-time";
import { detailCommand } from "./request-detail-keys";
import { SectionHeading } from "./section-heading";
import { StatusGlyph } from "./status-glyph";
import { PANEL_DOCKS, usePanelDocks } from "./side-panel-dock";
import { useSidePanelFolded } from "./side-panel-fold";
import detailStyles from "./detail.module.css";
import styles from "./detail-side-panel.module.css";

/** The panel's name, Arc ScreenShell's default: its aside, its toggle and its popup say it. */
export const SIDE_PANEL_LABEL = "Details";

// Below the dock width the panel opens in Lane's popup, whose code stays out of the page's first load.
const popup = popupCode(() => import("./detail-side-panel-popup"));

const statusLabel = (ref: RequestRef) => JOURNEY_STATUSES.find((step) => step.status === ref.status)!.label;

/** A part of a row's quiet line, after the dot that sets it apart. */
function Part({ children }: { children: ReactNode }) {
  return (
    <>
      <span aria-hidden="true">·</span>
      {children}
    </>
  );
}

/** A Request in the panel, after Arc's Other conversations: its title on one line, cut short, then its code, status
 * and the day it was filed. `depth` places it in the follow-up tree. */
function RequestRow({ request, depth }: { request: RequestRef; depth?: number }) {
  return (
    <Link href={`/requests/${request.id}`} className={styles.request} data-tree-row={depth}>
      <span className={styles.requestTitle}>{request.title}</span>
      <span className={styles.requestMeta}>
        <span className={styles.code}>{formatRequestCode(request.requestNumber)}</span>
        <Part>
          <span className={styles.status}>
            <StatusGlyph status={request.status} />
            {statusLabel(request)}
          </span>
        </Part>
        <Part>
          <LocalTime iso={request.createdAt} day />
        </Part>
      </span>
    </Link>
  );
}

/**
 * #714 decision 6: the Request's place in its line of work, the one place its follow-ups are listed: the Original
 * Request, then This Request (current, not a link), then every direct follow-up beneath it, oldest first and uncapped.
 * Siblings and further generations are one Request away. No connector lines and no visible heading.
 */
function FollowUpTree({ data }: { data: RequestSidePanelData }) {
  const { request } = useDetailRequest();
  if (!data.followUpOf && !data.followUps.length) return null;
  const depth = data.followUpOf ? 1 : 0;
  return (
    <div role="group" aria-label="Follow-ups">
      <ul className={styles.rows}>
        {data.followUpOf && (
          <li>
            <RequestRow request={data.followUpOf} depth={0} />
          </li>
        )}
        <li>
          <p className={styles.current} data-tree-row={depth} aria-current="page">
            <span className={styles.code}>{formatRequestCode(request.requestNumber)}</span> This Request
          </p>
        </li>
        {data.followUps.map((followUp) => (
          <li key={followUp.id}>
            <RequestRow request={followUp} depth={depth + 1} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Who asked, after the rule: their avatar and name, then "‹profile label› · Requested ‹day›", or "Filed by ‹name›,
 * ‹day›" once it was handed over to someone else. No email: who may see one differs by role. Then their five most
 * recent other Requests the reader may see, without this one's follow-ups or Original Request (#698), or a line saying
 * it's their first.
 */
function Requester({ data }: { data: RequestSidePanelData }) {
  const { request } = useDetailRequest();
  const othersId = useId();
  const { requester, others } = data;
  const filed = <LocalTime iso={new Date(request.createdAt).toISOString()} day />;
  return (
    <div className={styles.person}>
      <div className={styles.card} data-detail-requester="">
        <Avatar name={requester.name} size="lg" aria-hidden="true" />
        <div className={styles.cardText}>
          <p className={styles.name}>{requester.name}</p>
          <p className={styles.cardLine}>
            {requesterOf(request) === request.createdBy ? (
              <>
                {requester.label && (
                  <>
                    {requester.label} <span aria-hidden="true">·</span>{" "}
                  </>
                )}
                Requested {filed}
              </>
            ) : (
              <>
                Filed by {request.creatorName ?? "Unknown member"}, {filed}
              </>
            )}
          </p>
        </div>
      </div>
      {others.length ? (
        <section className={styles.others} aria-labelledby={othersId}>
          <SectionHeading level={2} id={othersId} className={styles.heading}>
            Their other Requests
          </SectionHeading>
          <ul className={styles.rows}>
            {others.map((other) => (
              <li key={other.id}>
                <RequestRow request={other} />
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className={styles.first}>
          First Request from {requester.former ? "this person" : firstName(requester.name)}
        </p>
      )}
    </div>
  );
}

/**
 * Spec #715 (#689, "Two subjects"): the side panel, docked and in its popup. "This Request" first, with its four values
 * (editable as before, read-only for a Viewer) and its follow-up tree; then, after a rule, the Requester's card and
 * their other Requests.
 */
export function DetailSidePanel({ data, inSheet = false }: { data: RequestSidePanelData | null; inSheet?: boolean }) {
  const headingId = useId();
  return (
    <div className={styles.sidePanel} data-detail-side-panel="" data-in-sheet={inSheet ? "" : undefined}>
      <section className={styles.subject} aria-labelledby={headingId}>
        <SectionHeading level={2} id={headingId} className={styles.heading}>
          This Request
        </SectionHeading>
        <DetailProperties />
        {data && <FollowUpTree data={data} />}
      </section>
      {data && <Requester data={data} />}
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
      className={detailStyles.panel}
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
            {!popupOnly && <KeyCap className={detailStyles.kbd}>]</KeyCap>}
          </>
        }
      >
        <Button
          ref={button}
          type="button"
          variant="ghost"
          size="sm"
          morph="plain"
          className={detailStyles.iconButton}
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
