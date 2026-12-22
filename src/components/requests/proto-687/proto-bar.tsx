"use client";
// PROTOTYPE (#687), throwaway: three directions for the action bar the preview and the Request page share. Lives on
// prototype/687-action-bar only. Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt from
// Arc's components in the spec, and nothing is copied from here.
//
// In place, not on a /proto route: what the bar offers hangs on the live role, stage, Journey forms and pickup rules,
// which a fake route would only imitate. The real PeekStrip and DetailStrip each get one fenced mount block.
import { isValidElement, useId, type MouseEvent, type ReactElement, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Ellipsis, Hash, Link2, Maximize2, Pencil, Trash2 } from "lucide-react";
import Link from "@/components/link";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu, type DropdownItem } from "@/components/arc/dropdown-menu/dropdown-menu";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import buttonStyles from "@/components/arc/button/button.module.css";
import { PageStrip, type PageStripProps } from "@/components/shell/page-strip";
import { EditRequest } from "@/app/(app)/requests/[id]/edit-request";
import { DeleteRequest } from "@/app/(app)/requests/[id]/delete-request";
import type { RequestSidePanelData } from "@/lib/data/request-side-panel";
import { plannedDay } from "@/lib/dates";
import { journeyFactsOf, journeyStatus, requesterOf } from "@/lib/request-journey";
import { releaseMeasurement } from "@/lib/request-release-facts";
import { closureLabel } from "@/lib/request-outcome";
import { requestDetailHref } from "@/lib/request-workspace";
import { CopyButton } from "../copy-button";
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

/** The next step on the Journey, whose it is, and whether it can be taken now. */
export type Step =
  | { kind: "closed"; label: string }
  | {
      kind: "step";
      verb: string;
      /** null: any Admin or Member (pickup). */
      ownerId: string | null;
      ownerName: string | null;
      mine: boolean;
      /** Why it can't be taken yet, in a few words; null when it can. */
      notYet: string | null;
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

/** A step that can't be taken yet, in the words the bug fix approved for the bar ("Close opens on ‹date›"). */
const notYetLine = (step: { verb: string; notYet: string | null }) =>
  step.verb === "Pick up" ? "Pick up needs a PRD or brief" : `Close ${step.notYet}`;

export function stepOf(request: RequestDetail, viewer: { id: string; readOnly?: boolean }, people: People): Step {
  if (request.agreementBlocked) return { kind: "closed", label: closureLabel(request) ?? "Closed" };
  const { status } = journeyStatus(journeyFactsOf(request));
  const canAct = !viewer.readOnly;
  const assignee = request.assignedTo && !people?.assigneeLeft ? request.assigneeName?.trim() || null : null;
  const requesterId = requesterOf(request);
  const requester = people?.requester.former ? null : (people?.requester.name ?? request.creatorName);
  if (status === "open")
    return {
      kind: "step",
      verb: "Pick up",
      ownerId: null,
      ownerName: null,
      mine: canAct,
      notYet: request.pickupBlockedReason ? "needs a PRD or brief" : null,
    };
  if (status === "in_progress")
    return {
      kind: "step",
      verb: "Mark Done",
      ownerId: request.assignedTo,
      ownerName: assignee,
      mine: canAct && request.assignedTo === viewer.id,
      notYet: null,
    };
  if (status === "done")
    return request.noMeasurableImpactReason
      ? {
          kind: "step",
          verb: "Close without a result",
          ownerId: requesterId,
          ownerName: requester,
          mine: canAct && requesterId === viewer.id,
          notYet: null,
        }
      : {
          kind: "step",
          verb: "Record release",
          ownerId: request.assignedTo,
          ownerName: assignee,
          mine: canAct && request.assignedTo === viewer.id,
          notYet: null,
        };
  if (status === "measuring") {
    const release = request.releaseState?.release ?? null;
    const measurement = releaseMeasurement(release, new Date());
    return {
      kind: "step",
      verb: "Close Request",
      ownerId: requesterId,
      ownerName: requester,
      mine: canAct && requesterId === viewer.id,
      notYet: measurement && measurement.days > 0 && release ? `opens on ${plannedDay(release.dueDate)}` : null,
    };
  }
  return { kind: "closed", label: "Closed" };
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
  onOpenFullPage?: (event: MouseEvent<HTMLAnchorElement>) => void;
};

/** The one primary for a step that is this person's and can be taken now; null otherwise. */
function Primary({ step, slot, people }: { step: Step; slot: ReactNode; people: People }) {
  if (step.kind !== "step" || !step.mine || step.notYet) return null;
  return <DetailNextStep slot={slot} people={people} />;
}

function OpenFullPage({ onOpenFullPage }: { onOpenFullPage: ProtoBarProps["onOpenFullPage"] }) {
  const { request } = useDetailRequest();
  return (
    <Tooltip morph="plain" side="bottom" content="Open full page">
      <Link
        href={requestDetailHref(request.id, "all")}
        onClick={onOpenFullPage}
        aria-label="Open full page"
        className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.sm} ${detailStyles.iconButton}`}
      >
        <Maximize2 strokeWidth={1.75} aria-hidden="true" />
      </Link>
    </Tooltip>
  );
}

function MoreMenu({ items, label = "More actions" }: { items: DropdownItem[]; label?: string }) {
  return (
    <DropdownMenu
      label={label}
      items={items}
      trigger={
        <Button variant="ghost" size="sm" morph="plain" className={detailStyles.iconButton} aria-label={label}>
          <Ellipsis strokeWidth={1.75} aria-hidden="true" />
        </Button>
      }
    />
  );
}

export function ProtoBar(props: ProtoBarProps) {
  const variant = useProto687();
  const bar =
    variant === 2 ? <OnlyWhatYouCanDo {...props} /> : variant === 3 ? <WhoHasIt {...props} /> : <NavOnly {...props} />;
  return (
    <>
      {bar}
      <Proto687Picker />
    </>
  );
}

/**
 * 2 · Only what you can do (Arc's open item, followed): the stepper and the code, Subscribe, one More menu for every
 * tool, and a primary only when the step is yours and open now. Nothing else: no waiting line, no greyed button, no
 * Viewer sentence, no "Closed". Who it waits on is left to the column.
 */
function OnlyWhatYouCanDo({ where, leading, parent, aside, action, canEdit, panelToggle, people }: ProtoBarProps) {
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
        action={formsOpen > 0 ? undefined : <Primary step={step} slot={rawSlot(action)} people={people} />}
        overflow={panelToggle}
      />
      {hidden.nodes}
    </>
  );
}

/**
 * 3 · Who has it: the bar names the step's owner to everyone, as Arc's Assign names the owner. Yours and open: the
 * primary. Someone else's: their avatar, their first name and the step. Not yet: when it opens. Closed: a quiet
 * button to the result. Copy link, Subscribe and Edit stay out; Copy code and Delete fold into More, away from the
 * primary.
 */
function WhoHasIt({
  where,
  leading,
  parent,
  aside,
  action,
  canEdit,
  panelToggle,
  people,
  onOpenFullPage,
}: ProtoBarProps) {
  const { request, code, viewer, formsOpen } = useDetailRequest();
  const copy = useCopy();
  const subscription = useSubscription();
  const hidden = useHiddenTriggers(canEdit);
  const step = stepOf(request, viewer, people);
  const items: DropdownItem[] = [
    ...(code
      ? [{ label: `Copy code ${code}`, icon: <Hash />, onSelect: () => void copy(code, `${code} copied.`) }]
      : []),
    ...(canEdit
      ? [
          {
            label: "Delete Request",
            icon: <Trash2 />,
            destructive: true,
            separatorBefore: Boolean(code),
            onSelect: hidden.remove,
          },
        ]
      : []),
  ];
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
              <CopyButton
                label="Copy link"
                value={() => requestLink(request.id)}
                copied="Link copied."
                icon={<Link2 strokeWidth={1.75} aria-hidden="true" />}
              />
              {where === "preview" && <OpenFullPage onOpenFullPage={onOpenFullPage} />}
              <SubscribeButton subscription={subscription} />
            </span>
            {canEdit && (
              <Tooltip morph="plain" side="bottom" content="Edit Request">
                <Button
                  variant="ghost"
                  size="sm"
                  morph="plain"
                  className={detailStyles.iconButton}
                  aria-label="Edit Request"
                  onClick={hidden.edit}
                >
                  <Pencil strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </Tooltip>
            )}
            {items.length > 0 && <MoreMenu items={items} />}
          </span>
        }
        action={
          formsOpen > 0 ? undefined : <Holder step={step} slot={rawSlot(action)} people={people} viewerId={viewer.id} />
        }
        overflow={panelToggle}
      />
      {hidden.nodes}
    </>
  );
}

function Holder({ step, slot, people, viewerId }: { step: Step; slot: ReactNode; people: People; viewerId: string }) {
  if (step.kind === "closed")
    return (
      <a href="#journey" className={`${buttonStyles.button} ${buttonStyles.ghost} ${buttonStyles.sm} ${styles.closed}`}>
        <Check strokeWidth={1.75} aria-hidden="true" />
        {step.label}
      </a>
    );
  if (step.mine && !step.notYet) return <DetailNextStep slot={slot} people={people} />;
  const theirs = step.ownerId !== null && step.ownerId !== viewerId;
  const who = theirs ? (firstName(step.ownerName) ?? "Someone") : null;
  // Nobody holds an Open Request yet (a Viewer's case): say so rather than name no one.
  const line = step.notYet
    ? notYetLine(step)
    : who
      ? `to ${PHRASES[step.verb] ?? step.verb}`
      : `Waiting for someone to ${PHRASES[step.verb] ?? step.verb}`;
  return (
    <p className={styles.holder} title={step.ownerName ? `${step.ownerName}: ${line}` : line}>
      {who && step.ownerName && <Avatar name={step.ownerName} size="sm" aria-hidden="true" className={styles.avatar} />}
      {who && <span className={styles.who}>{who}</span>}
      <span className={styles.verb}>{line}</span>
    </p>
  );
}

/**
 * 4 · Under the title: the bar is only for getting around (back, the stepper, the code, Copy link, Subscribe, the
 * panel). The Request's own actions sit with its title, in the column, where the title row's CSS hides today's
 * waiting line. See ProtoTitleActions.
 */
function NavOnly({ where, leading, parent, aside, panelToggle, onOpenFullPage }: ProtoBarProps) {
  const { request, code } = useDetailRequest();
  const subscription = useSubscription();
  return (
    <PageStrip
      compactTrail={where === "page"}
      parent={parent}
      title={code ?? "Request"}
      leading={leading}
      aside={aside}
      tools={
        <span className={styles.tools}>
          <CopyButton
            label="Copy link"
            value={() => requestLink(request.id)}
            copied="Link copied."
            icon={<Link2 strokeWidth={1.75} aria-hidden="true" />}
          />
          {where === "preview" && <OpenFullPage onOpenFullPage={onOpenFullPage} />}
          <SubscribeButton subscription={subscription} />
        </span>
      }
      overflow={panelToggle}
    />
  );
}

/** 4 · Under the title: the row under the title and its state line. Renders nothing in the other directions. */
export function ProtoTitleActions({
  action,
  canEdit,
  people,
}: {
  action?: ReactNode;
  canEdit: boolean;
  people: People;
}) {
  const variant = useProto687();
  const { request, code, viewer, formsOpen } = useDetailRequest();
  const copy = useCopy();
  const hidden = useHiddenTriggers(canEdit);
  if (variant !== 4) return null;
  const step = stepOf(request, viewer, people);
  const items: DropdownItem[] = [
    ...(code
      ? [{ label: `Copy code ${code}`, icon: <Hash />, onSelect: () => void copy(code, `${code} copied.`) }]
      : []),
    ...(canEdit
      ? [
          {
            label: "Delete Request",
            icon: <Trash2 />,
            destructive: true,
            separatorBefore: Boolean(code),
            onSelect: hidden.remove,
          },
        ]
      : []),
  ];
  // A Viewer, and a Closed Request, get no row: there's nothing to do here, and the column already says so.
  if (viewer.readOnly || step.kind === "closed") return null;
  const mine = step.mine && !step.notYet;
  const line = step.notYet
    ? `${notYetLine(step)}.`
    : step.ownerId && !step.mine
      ? `Waiting on ${step.ownerName ?? "someone"} to ${PHRASES[step.verb] ?? step.verb}.`
      : null;
  return (
    <div className={styles.titleActions} data-proto-687-actions="">
      {mine && formsOpen === 0 && <DetailNextStep slot={action} people={people} />}
      {line && <p className={styles.titleLine}>{line}</p>}
      {canEdit && (
        <Button variant="secondary" size="sm" onClick={hidden.edit}>
          Edit
        </Button>
      )}
      {items.length > 0 && <MoreMenu items={items} label="More Request actions" />}
      {hidden.nodes}
    </div>
  );
}
