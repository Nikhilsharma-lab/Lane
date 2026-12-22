"use client";
// PROTOTYPE (#687), throwaway: directions for the action bar the preview and the Request page share. Lives on
// prototype/687-action-bar only. Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt from
// Arc's components in the spec, and nothing is copied from here.
//
// In place, not on a /proto route: what the bar offers hangs on the live role, stage, Journey forms and pickup rules,
// which a fake route would only imitate. The real PeekStrip and DetailStrip each get one fenced mount block.
//
// Round 2 (Nikhil, 2026-12-22): Only what you can do, plus the owner line from Who has it when the step is someone
// else's. A pickup blocked on a PRD must catch the eye, so it's flagged in the list's warning signal (3), or offered
// as the fix to whoever can make it (4).
import { isValidElement, useId, type ReactElement, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CircleAlert, Ellipsis, Hash, Link2, Maximize2, Pencil, Trash2 } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu, type DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { PageStrip, type PageStripProps } from "@/components/shell/page-strip";
import { EditRequest } from "@/app/(app)/requests/[id]/edit-request";
import { DeleteRequest } from "@/app/(app)/requests/[id]/delete-request";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { plannedDay } from "@/lib/dates";
import { journeyFactsOf, journeyStatus, requesterOf } from "@/lib/request-journey";
import { releaseMeasurement } from "@/lib/request-release-facts";
import { requestDetailHref } from "@/lib/request-workspace";
import { useDetailRequest } from "../detail-context";
import { DetailNextStep } from "../detail-next-step";
import type { RequestDetail } from "../detail-view";
import { SubscribeButton, useSubscription } from "../subscribe-button";
import { useCopy } from "../use-copy";
import detailStyles from "../detail.module.css";
import { Proto687Picker } from "./picker";
import { useProto687 } from "./variant";
import styles from "./proto-bar.module.css";

type People = Pick<RequestSidePanelData, "requester" | "assigneeLeft"> | null;

/** The next step on the Journey, whose it is, and what stands in its way. */
type Step =
  | { kind: "closed" }
  | {
      kind: "step";
      verb: string;
      /** null: any Admin or Member (pickup). */
      ownerId: string | null;
      ownerName: string | null;
      mine: boolean;
      /** Pickup waits on a PRD or brief, which the Requester (or an Admin) adds. */
      needsPrd: boolean;
      /** The Requester's close waits on the due date. */
      opensOn: string | null;
    };

const firstName = (name: string | null) => name?.trim().split(/\s+/)[0] ?? null;

/** The step as today's waiting lines say it ("Waiting on ‹name› to mark it Done"). */
const PHRASES: Record<string, string> = {
  "Pick up": "pick it up",
  "Mark Done": "mark it Done",
  "Record release": "record the release",
  "Close Request": "close it",
  "Close without a result": "close it",
};

function stepOf(request: RequestDetail, viewer: { id: string; readOnly?: boolean }, people: People): Step {
  if (request.agreementBlocked) return { kind: "closed" };
  const { status } = journeyStatus(journeyFactsOf(request));
  const canAct = !viewer.readOnly;
  const assignee = request.assignedTo && !people?.assigneeLeft ? request.assigneeName?.trim() || null : null;
  const requesterId = requesterOf(request);
  const requester = people?.requester.former ? null : (people?.requester.name ?? request.creatorName);
  const base = { kind: "step" as const, needsPrd: false, opensOn: null };
  if (status === "open")
    return {
      ...base,
      verb: "Pick up",
      ownerId: null,
      ownerName: requester,
      mine: canAct,
      needsPrd: Boolean(request.pickupBlockedReason),
    };
  if (status === "in_progress")
    return {
      ...base,
      verb: "Mark Done",
      ownerId: request.assignedTo,
      ownerName: assignee,
      mine: canAct && request.assignedTo === viewer.id,
    };
  if (status === "done")
    return request.noMeasurableImpactReason
      ? {
          ...base,
          verb: "Close without a result",
          ownerId: requesterId,
          ownerName: requester,
          mine: canAct && requesterId === viewer.id,
        }
      : {
          ...base,
          verb: "Record release",
          ownerId: request.assignedTo,
          ownerName: assignee,
          mine: canAct && request.assignedTo === viewer.id,
        };
  if (status === "measuring") {
    const release = request.releaseState?.release ?? null;
    const measurement = releaseMeasurement(release, new Date());
    return {
      ...base,
      verb: "Close Request",
      ownerId: requesterId,
      ownerName: requester,
      mine: canAct && requesterId === viewer.id,
      opensOn: measurement && measurement.days > 0 && release ? plannedDay(release.dueDate) : null,
    };
  }
  return { kind: "closed" };
}

/** The real lifecycle slot (LifecycleButtons) the bar was handed, unwrapped from the preview's DetailNextStep. */
function rawSlot(action: ReactNode): ReactNode {
  if (isValidElement(action) && action.type === DetailNextStep)
    return (action as ReactElement<{ slot?: ReactNode }>).props.slot;
  return action;
}

const requestLink = (id: string) => new URL(`/requests/${id}`, window.location.origin).href;

/** Edit and Delete keep their own dialogs; a menu item presses their hidden triggers. */
function useHiddenTriggers(canEdit: boolean) {
  const { request, orgId, viewer } = useDetailRequest();
  const id = useId();
  const press = (which: string) => () =>
    document.getElementById(`${id}-${which}`)?.querySelector<HTMLButtonElement>("button")?.click();
  const nodes = canEdit ? (
    <span className={styles.hidden}>
      <span id={`${id}-edit`}>
        <EditRequest request={request} orgId={orgId} draftOwnerId={viewer.id} />
      </span>
      <span id={`${id}-delete`}>
        <DeleteRequest requestId={request.id} title={request.title} orgId={orgId} />
      </span>
    </span>
  ) : null;
  return { nodes, edit: press("edit"), remove: press("delete") };
}

/** Opens the PRD section's own Add control, as the bar's journey jumps open the Journey's forms. */
function addPrd() {
  const section = document.getElementById("prd");
  section?.scrollIntoView({ block: "center" });
  document.getElementById("prd-button")?.click();
}

export type ProtoBarProps = {
  where: "preview" | "page";
  leading: ReactNode;
  parent?: PageStripProps["parent"];
  aside?: ReactNode;
  /** The lifecycle slot as the bar was handed it (raw on the page, wrapped in DetailNextStep in the preview). */
  action?: ReactNode;
  /** Whether Edit and Delete are this person's (today's rule: an Open Request's creator or an Admin). */
  canEdit: boolean;
  panelToggle: ReactNode;
  people: People;
};

export function ProtoBar(props: ProtoBarProps) {
  const variant = useProto687();
  return (
    <>
      {variant === 2 ? <Bar {...props} slot="primary" /> : <Bar {...props} slot={variant === 4 ? "fix" : "flag"} />}
      <Proto687Picker />
    </>
  );
}

/**
 * Every direction's bar: the stepper and the code, Subscribe, one More menu for every tool (Delete last and apart),
 * and the slot. "primary" (2): a filled button only when the step is yours and open now, else nothing. "flag" (3):
 * that, or whose step it is, or what it waits on. "fix" (4): as 3, but whoever can add the missing PRD gets the button.
 */
function Bar({
  where,
  leading,
  parent,
  aside,
  action,
  canEdit,
  panelToggle,
  people,
  slot,
}: ProtoBarProps & { slot: "primary" | "flag" | "fix" }) {
  const { request, code, viewer, formsOpen } = useDetailRequest();
  const router = useRouter();
  const copy = useCopy();
  const subscription = useSubscription();
  const hidden = useHiddenTriggers(canEdit);
  const step = stepOf(request, viewer, people);
  const items: DropdownItem[] = [
    { label: "Copy link", icon: <Link2 />, onSelect: () => void copy(requestLink(request.id), "Link copied.") },
    ...(code
      ? [{ label: `Copy code ${code}`, icon: <Hash />, onSelect: () => void copy(code, `${code} copied.`) }]
      : []),
    ...(where === "preview"
      ? [
          {
            label: "Open full page",
            icon: <Maximize2 />,
            onSelect: () => router.push(requestDetailHref(request.id, "all")),
          },
        ]
      : []),
    ...(canEdit
      ? [
          { label: "Edit Request", icon: <Pencil />, separatorBefore: true, onSelect: hidden.edit },
          {
            label: "Delete Request",
            icon: <Trash2 />,
            destructive: true,
            separatorBefore: true,
            onSelect: hidden.remove,
          },
        ]
      : []),
  ];
  const slotted =
    slot === "primary" ? (
      <Primary step={step} slot={rawSlot(action)} people={people} />
    ) : (
      <Holder
        step={step}
        slot={rawSlot(action)}
        people={people}
        viewerId={viewer.id}
        canFix={slot === "fix" && canEdit}
      />
    );
  return (
    <>
      <PageStrip
        compactTrail={where === "page"}
        parent={parent}
        title={code ?? "Request"}
        leading={leading}
        aside={aside}
        tools={
          <span className={styles.tools}>
            <span className={styles.wideOnly}>
              <SubscribeButton subscription={subscription} />
            </span>
            <MoreMenu items={items} />
          </span>
        }
        action={formsOpen > 0 ? undefined : slotted}
        overflow={panelToggle}
      />
      {hidden.nodes}
    </>
  );
}

function MoreMenu({ items }: { items: DropdownItem[] }) {
  return (
    <DropdownMenu
      label="More actions"
      items={items}
      trigger={
        <Button variant="ghost" size="sm" morph="plain" className={detailStyles.iconButton} aria-label="More actions">
          <Ellipsis strokeWidth={1.75} aria-hidden="true" />
        </Button>
      }
    />
  );
}

/** 2: the one primary for a step that is this person's and can be taken now; nothing otherwise. */
function Primary({ step, slot, people }: { step: Step; slot: ReactNode; people: People }) {
  if (step.kind !== "step" || !step.mine || step.needsPrd || step.opensOn) return null;
  return <DetailNextStep slot={slot} people={people} />;
}

/** 3 and 4: the primary when it's yours, else whose step it is, or what it waits on. Closed says nothing. */
function Holder({
  step,
  slot,
  people,
  viewerId,
  canFix,
}: {
  step: Step;
  slot: ReactNode;
  people: People;
  viewerId: string;
  canFix: boolean;
}) {
  if (step.kind === "closed") return null;
  // The blocker is a problem, so it takes the list's warning signal: the same icon and ink as the row's "Needs a PRD".
  if (step.needsPrd) {
    if (canFix)
      return (
        <Button variant="secondary" size="sm" onClick={addPrd} className={styles.fix}>
          <CircleAlert strokeWidth={1.75} aria-hidden="true" />
          Add PRD<span className={styles.wideOnly}> or brief</span>
        </Button>
      );
    const from = firstName(step.ownerName);
    const line = from ? `Needs a PRD or brief from ${from}` : "Needs a PRD or brief";
    return (
      <p className={`${styles.holder} ${styles.warning}`} title={`${line} before pickup`}>
        <CircleAlert strokeWidth={1.75} aria-hidden="true" />
        <span className={styles.verb}>{line}</span>
      </p>
    );
  }
  // Waiting on a date is no problem: the quiet ink, with the due icon.
  if (step.opensOn && step.mine)
    return (
      <p className={styles.holder} title={`Close opens on ${step.opensOn}`}>
        <CalendarClock strokeWidth={1.75} aria-hidden="true" />
        <span className={styles.verb}>Close opens on {step.opensOn}</span>
      </p>
    );
  if (step.mine) return <DetailNextStep slot={slot} people={people} />;
  const theirs = step.ownerId !== null && step.ownerId !== viewerId;
  const who = theirs ? (firstName(step.ownerName) ?? "Someone") : null;
  const phrase = PHRASES[step.verb] ?? step.verb;
  const line = who ? `to ${phrase}` : `Waiting for someone to ${phrase}`;
  return (
    <p className={styles.holder} title={who && step.ownerName ? `${step.ownerName} ${line}` : line}>
      {who && step.ownerName && <Avatar name={step.ownerName} size="sm" aria-hidden="true" className={styles.avatar} />}
      {who && <span className={styles.who}>{who}</span>}
      <span className={styles.verb}>{line}</span>
    </p>
  );
}
