"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import { Copy, CornerDownRight, Hash, Link2, Type } from "lucide-react";
import type { ContextMenuItem } from "@/components/arc/context-menu/context-menu";
import { rowJourney, type OverviewRequest } from "@/lib/request-overview";
import { formatRequestCode } from "@/lib/request-code";
import { type RequestPriority } from "@/lib/request-constants";
import { followUpAction, journeyFactsOf } from "@/lib/request-journey";
import type { WorkspacePermission } from "@/lib/auth-guard";
import {
  availableMove,
  pickupBlockedMessage,
  pickupRequester,
  type AvailableMove,
  type LifecycleMove,
} from "@/lib/request-lifecycle";
import { usePendingRows } from "./pending-mutations-provider";
import { useListAnnouncer } from "./list-announcer";
import { restoreRequestFocus, rowIndexOf } from "./list-focus";
import { useRequestMoves } from "./request-moves";
import { useListFollowUp } from "./list-follow-up-popup";
import type { GridKey } from "./request-grid-keys";
import { ACTION_LABELS } from "./request-timeline-model-step-actions";
import { useRequestNavigation } from "./request-navigation";
import { priorityOptions } from "./priority-options";
import { PriorityGlyph, RequestRowPresentation, StatusGlyph, type RequestIdentity } from "./row-presentation";
import { statuses } from "./tasks/statuses";
import { statusStepReason } from "./status-step-reason";

type Move = LifecycleMove;

/** Identities depend only on each row's code and priority, so a response that
 * only moved statuses keeps the same object and does not re-render every row. */
function useStableIdentities(rows: OverviewRequest[]) {
  const key = rows
    .map((request) => `${request.id}:${request.requestNumber || ""}:${request.priority ?? "none"}`)
    .join("|");
  return useMemo(
    () =>
      Object.fromEntries(
        key
          ? key.split("|").map((entry) => {
              const [id, number, priority] = entry.split(":");
              return [
                id,
                {
                  code: number ? formatRequestCode(Number(number)) : "",
                  priority: priority as RequestPriority,
                } satisfies RequestIdentity,
              ];
            })
          : [],
      ),
    [key],
  );
}

/** Supplies saved codes, saved priorities and guarded actions to Request rows.
 * Status moves only along the existing lifecycle (pick up, mark Done) through the
 * same actions as the detail page, plus the time-boxed undo of a Done move;
 * nothing here grants a guest more than today. Every move goes through the
 * pending-mutation overlay, so the row changes in the next frame (plan item 1.5). */
export function RequestRowActions({
  requests,
  context,
  isGuest,
  readOnly = false,
  role,
  children,
}: {
  requests: OverviewRequest[];
  context: { orgId: string };
  isGuest: boolean;
  /** The reader's workspace role, for the follow-up rule (#565). */
  role: WorkspacePermission;
  /** A Viewer (#210): the row menu only copies. */
  readOnly?: boolean;
  children: ReactNode;
}) {
  // Plan item 2.4: optimistic changes speak in the list's one region when the patch begins.
  const announce = useListAnnouncer();
  const { deferFocus, previewFollows } = useRequestNavigation();
  const { orgId } = context;

  // Codes and priorities read through the overlay, so a priority change shows at once.
  const rows = usePendingRows(requests);
  const identities = useStableIdentities(rows);

  // A status change regroups the row and can replace its DOM. Keep the person
  // on the moved Request's row, which follows it into its new group (plan
  // item 2.4). When the view no longer shows it (a status filter, another
  // page), focus the row that took its place and say where it went. The preview follows focus (#636), and its
  // following the moved row is the move's own doing, not the person going elsewhere (previewFollows).
  const restoreFocus = useCallback(
    (id: string, name: string) => {
      const index = rowIndexOf(id);
      previewFollows(id);
      deferFocus(() => {
        const restored = restoreRequestFocus(id, { index });
        if (restored !== "row" && restored !== "none") announce(`${name} left this view.`, { key: "row-left" });
      });
    },
    [announce, deferFocus, previewFollows],
  );

  // Plan item 2.5: the moves, their toasts and their copy live in request-moves.ts, shared with Request detail.
  const moves = useRequestMoves({ orgId, announce, afterMove: restoreFocus });
  const { copy, setPriority: setRequestPriority } = moves;
  const startMove = moves.move;
  const move = useCallback(
    (request: OverviewRequest, kind: Move) => {
      // A row's menu acts on its row: closing, it hands focus back there and the preview follows, which is this
      // move's own doing, so it doesn't cancel the move (request-navigation.ts).
      previewFollows(request.id);
      void startMove(
        { id: request.id, name: identities[request.id]?.code || request.title, reviewState: request.reviewState },
        kind,
      );
    },
    [identities, previewFollows, startMove],
  );
  const setPriority = useCallback(
    (request: OverviewRequest, priority: RequestPriority) => {
      void setRequestPriority(request.id, priority);
    },
    [setRequestPriority],
  );

  // #565: Create follow-up Request opens the Journey's popup over the list, and the list stays.
  const followUp = useListFollowUp({ orgId, rows });
  const startFollowUp = followUp.start;
  // #556: in its own section, by the Journey's one rule, and left out (not greyed) where it doesn't apply. The list
  // loads only for an active member, so its reader is one. A row still sending has no code to name it by yet.
  const followUpItems = useCallback(
    (request: OverviewRequest, rowKey: GridKey): ContextMenuItem[] => {
      const { requestNumber } = request;
      if (requestNumber === undefined || !followUpAction(journeyFactsOf(request), { role, active: true }).allowed)
        return [];
      return [
        {
          id: "follow-up",
          label: ACTION_LABELS.followUp,
          icon: <CornerDownRight />,
          separatorBefore: true,
          onSelect: () => startFollowUp({ ...request, requestNumber }, rowKey),
        },
      ];
    },
    [role, startFollowUp],
  );

  // One stable builder: it changes only with identities or the guest flag, and
  // memoised rows call it only when they re-render (plan item 1.14).
  const menuItems = useMemo(() => {
    // The five journey statuses (#133); only the lifecycle's next move is ever selectable. A greyed one says why (A228).
    function statusItems(
      request: OverviewRequest,
      next: AvailableMove | null,
      reason: string | undefined,
    ): ContextMenuItem[] {
      const journey = rowJourney(request);
      return statuses.map((status) => {
        const current = journey.status === status.value;
        const transition = next?.to === status.value ? next : undefined;
        return {
          id: status.value,
          label: current
            ? journey.label
            : !transition
              ? status.label
              : `${status.label} (${transition.label.toLowerCase()})`,
          icon: <StatusGlyph status={status.value} />,
          checked: current,
          disabled: !transition || Boolean(reason),
          description: transition ? reason : statusStepReason(journey.status, status.value),
          onSelect: transition && !reason ? () => move(request, transition.move) : undefined,
        };
      });
    }

    function priorityItems(request: OverviewRequest, current: RequestPriority): ContextMenuItem[] {
      return priorityOptions.map(({ value: priority, label, icon }) => ({
        id: priority,
        label,
        icon,
        checked: current === priority,
        onSelect: current === priority ? undefined : () => setPriority(request, priority),
      }));
    }

    return (request: OverviewRequest, rowKey: GridKey): ContextMenuItem[] => {
      const identity = identities[request.id] ?? { code: "", priority: request.priority ?? "none" };
      // The one shared rule (plan item 2.4): the row, the bulk bar and detail offer the same move,
      // and a pickup that isn't ready shows why instead of failing on the server.
      const copyItem: ContextMenuItem = {
        id: "copy",
        label: "Copy",
        separatorBefore: !readOnly,
        icon: <Copy />,
        children: [
          ...(identity.code
            ? [{ id: "code", label: "Copy code", icon: <Hash />, onSelect: () => void copy(identity.code, "Code") }]
            : []),
          { id: "title", label: "Copy title", icon: <Type />, onSelect: () => void copy(request.title, "Title") },
          {
            id: "link",
            label: "Copy link",
            icon: <Link2 />,
            onSelect: () => void copy(new URL(`/requests/${request.id}`, window.location.origin).href, "Link"),
          },
        ],
      };
      if (readOnly) return [copyItem];
      const next = availableMove(request, { isGuest });
      const reason = next?.blockedReason
        ? pickupBlockedMessage(
            next.blockedReason,
            pickupRequester(
              { guestSubmission: request.guestSubmission ?? null, creatorName: request.creatorName },
              Boolean(request.canEdit),
            ),
          )
        : undefined;
      return [
        // The lifecycle verb sits at the top; the Status submenu keeps the full picture.
        ...(next
          ? [
              {
                id: "lifecycle",
                label: next.label,
                icon: <StatusGlyph status={next.to} />,
                disabled: Boolean(reason),
                description: reason,
                onSelect: reason ? undefined : () => move(request, next.move),
              },
            ]
          : []),
        {
          id: "status",
          label: "Status",
          separatorBefore: Boolean(next),
          icon: <StatusGlyph status={rowJourney(request).status} />,
          children: statusItems(request, next, reason),
        },
        // As the row's glyph: priority changes only while the Request is Open and this person can change it (A213).
        ...(request.canEdit
          ? [
              {
                id: "priority",
                label: "Priority",
                icon: <PriorityGlyph priority={identity.priority} />,
                children: priorityItems(request, identity.priority),
              },
            ]
          : []),
        ...followUpItems(request, rowKey),
        copyItem,
      ];
    };
  }, [copy, followUpItems, identities, isGuest, move, readOnly, setPriority]);

  const presentation = useMemo(() => ({ identities, menuItems }), [identities, menuItems]);

  return (
    <RequestRowPresentation value={presentation}>
      {children}
      {followUp.popup}
    </RequestRowPresentation>
  );
}
