"use client";
import { callAction } from "@/lib/action-call";
import { useEffect, useRef, useState } from "react";
import { readRequestJourney } from "@/app/(app)/requests/[id]/journey-actions";
import type { JourneyAction } from "@/lib/request-journey";
import { reopenEndsAt } from "@/lib/reopen-window";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { useListAnnouncer } from "./list-announcer";
import { usePendingMutationWriter } from "./pending-mutations-provider";
import { useRequestMoves } from "./request-moves";
import type { RequestDetail } from "./detail-view";
import { createJourneyRefresh, watchJourneyDate } from "./journey-refresh";
import type { Views } from "./request-timeline";

const LOAD_FAILED = "Couldn’t load the journey. Try again.";

/** One shared projection through the explicit session-recovery path. */
async function readViews(requestId: string, orgId: string): Promise<Views | { error: string }> {
  try {
    return await callAction(() => readRequestJourney(requestId, { orgId }));
  } catch {
    return { error: LOAD_FAILED };
  }
}

export function useRequestTimelineViews({
  request,
  requestId,
  orgId,
  live,
  revision,
}: {
  request: RequestDetail;
  requestId: string;
  orgId: string;
  live: RequestDetail;
  revision: number;
}) {
  const [views, setViews] = useState<Views | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<JourneyAction | null>(null);
  // C2-4: a close this page saved, shown as Closed until the reads bring the closure back.
  const [closedHere, setClosedHere] = useState<{ withoutResult: boolean } | null>(null);
  // The viewer's clock as of the latest read, and when Reopen's minutes end: the day and Reopen are read against it.
  const [clock, setClock] = useState(() => new Date(request.createdAt).getTime());
  const heading = useRef<HTMLHeadingElement>(null);
  const { toast } = useToastStack();
  const moves = useRequestMoves({ orgId, announce: useListAnnouncer() });
  const overlay = usePendingMutationWriter();
  const [refresh] = useState(() =>
    createJourneyRefresh({
      read: () => readViews(requestId, orgId),
      show: (next) => {
        if ("error" in next) setError(next.error);
        else {
          setViews(next);
          setError("");
          setClock(Date.now());
        }
      },
    }),
  );
  useEffect(() => {
    refresh.activate();
    return () => refresh.dispose();
  }, [refresh]);
  // Pickup, Done and Reopen change status without changing the journey revision. Read again whenever the shown status
  // moves, once the move has answered (so the read sees it), in the same lifetime, deferred while a form is open.
  // The server row catching up with that status afterwards reads nothing more (reloadFor).
  const liveStatus = live.status;
  const serverStatus = request.status;
  useEffect(() => {
    const key = `${revision}:${liveStatus}`;
    // Nothing on its way: read now, as the page loads.
    if (liveStatus === serverStatus || !overlay) {
      void refresh.reloadFor(key);
      return;
    }
    let current = true;
    void overlay.settled(requestId).then(() => {
      if (current) void refresh.reloadFor(key);
    });
    return () => {
      current = false;
    };
  }, [refresh, overlay, requestId, revision, serverStatus, liveStatus]);
  const today = views?.release.today;
  useEffect(() => {
    if (today)
      return watchJourneyDate(today, () => {
        void refresh.reload();
      });
  }, [today, refresh]);
  // Reopen hides itself when its minutes end, without a reload.
  const doneAt = views?.release.doneAt ?? null;
  useEffect(() => {
    if (!doneAt || reopenEndsAt(doneAt) <= clock) return;
    const timer = window.setTimeout(() => setClock(Date.now()), reopenEndsAt(doneAt) - Date.now());
    return () => window.clearTimeout(timer);
  }, [doneAt, clock]);
  return { views, error, mode, setMode, closedHere, setClosedHere, clock, heading, toast, moves, refresh };
}
