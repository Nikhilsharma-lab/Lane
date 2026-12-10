"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { useStableRouter } from "@/components/shell/stable-router";
import type { OverviewRequest } from "@/lib/request-overview";
import { requestDetailHref } from "@/lib/request-workspace";
import { JourneyPopup } from "./journey-step-form";
import { shownRowOf } from "./list-focus";
import { followUpHidden, landFollowUp, type CreatedFollowUp } from "./list-follow-up";
import { listViewHref, useListViewSnapshot, useSetRequestListView } from "./list-view-state";
import { followUpCreatedToast } from "./request-created-toast";
import type { GridKey } from "./request-grid-keys";

type Target = { request: OverviewRequest & { requestNumber: number }; rowKey: GridKey };

/**
 * #565: "Create follow-up Request" from a row's menu. The Journey's follow-up popup opens over the list, naming the
 * row's Request; Cancel, Escape and the × give focus back to that row. Created, the person stays on the list: once the
 * new follow-up reaches the list (the action's response carries it) and the popup has closed, its copy nested under
 * the row they right-clicked takes focus and the toast offers Open Request; when filters hide it, the toast offers
 * Show it instead, and the row keeps focus.
 */
export function useListFollowUp({ orgId, rows }: { orgId: string; rows: OverviewRequest[] }) {
  const [target, setTarget] = useState<Target | null>(null);
  const [open, setOpen] = useState(false);
  const setView = useSetRequestListView();
  const snapshot = useListViewSnapshot();
  const router = useStableRouter();
  const { toast } = useToastStack();
  const latestRows = useRef(rows);
  useLayoutEffect(() => {
    latestRows.current = rows;
  });
  // The toast outlives the list: Show it from another page goes back to the list in the view that shows it.
  const onList = useRef(true);
  useEffect(() => {
    onList.current = true;
    return () => {
      onList.current = false;
    };
  }, []);
  // The follow-up created, until it lands. It lands once it is in the list's rows and the popup has closed: while
  // the popup is there, it holds focus, and its close hands focus back.
  const pending = useRef<{ id: string; rowKey: GridKey; closed: boolean } | null>(null);

  const land = useCallback(
    (followUp: CreatedFollowUp) => {
      const view = snapshot?.();
      if (!view) return;
      const loaded = latestRows.current;
      const href = requestDetailHref(followUp.created.id, view.status, view.project);
      const onOpen = () => router.push(href);
      if (!followUpHidden(view, followUp.created)) {
        setView((previous) => landFollowUp(previous, followUp, loaded));
        toast(followUpCreatedToast({ onOpen }));
        return;
      }
      // Filters are never cleared silently: Show it widens only the ones that hide it.
      toast(
        followUpCreatedToast({
          hidden: true,
          onOpen,
          onShow: () => {
            setView((previous) => landFollowUp(previous, followUp, loaded));
            if (!onList.current) router.push(listViewHref(landFollowUp(snapshot?.() ?? view, followUp, loaded)));
          },
        }),
      );
    },
    [router, setView, snapshot, toast],
  );
  const landWhenReady = useCallback(() => {
    const waiting = pending.current;
    const created = waiting?.closed && latestRows.current.find((row) => row.id === waiting.id);
    if (!waiting || !created) return;
    pending.current = null;
    land({ created, rowKey: waiting.rowKey });
  }, [land]);
  useEffect(() => {
    landWhenReady();
  }, [rows, landWhenReady]);

  const start = useCallback((request: Target["request"], rowKey: GridKey) => {
    pending.current = null;
    setTarget({ request, rowKey });
    setOpen(true);
  }, []);

  const popup = target && (
    <JourneyPopup
      action={open ? "followUp" : null}
      open={open}
      request={target.request}
      onCancel={() => setOpen(false)}
      returnFocus={() => shownRowOf(target.rowKey)}
      // Created: the row keeps focus until the follow-up lands, which moves it there.
      focusAfterSave={() => {
        if (pending.current) {
          pending.current.closed = true;
          landWhenReady();
        }
        return shownRowOf(target.rowKey);
      }}
      retry={() => setOpen(true)}
    >
      {(code, _action, saved) => (
        <code.FollowUpJourneyForm
          key={target.rowKey}
          // A follow-up never revises its original (createFollowUpRequest saves with `revises: false`), so the list,
          // which doesn't read the revision, has none to send.
          form={{ requestId: target.request.id, orgId, revision: 0, onCancel: () => setOpen(false) }}
          onCreated={(id) => {
            saved();
            pending.current = { id, rowKey: target.rowKey, closed: false };
            setOpen(false);
          }}
        />
      )}
    </JourneyPopup>
  );

  return { start, popup };
}
