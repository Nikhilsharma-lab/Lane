"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AnimatePresence } from "motion/react";
import { useRequestNavigation } from "@/components/requests/request-navigation";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { useListAnnouncer } from "@/components/requests/list-announcer";
import { RequestPeek, preloadRequestPeek, usePeekAvailable, type PeekViewer } from "@/components/requests/request-peek";
import { RequestPeekLoadAhead, useListLoadAhead } from "@/components/requests/request-peek-load-ahead";
import { failureToast, useOptimisticAction, type FailureDetail } from "@/components/requests/use-optimistic-action";
import { SESSION_CHANGED, SESSION_ENDED } from "@/lib/failure-messages";
import { inboxNeedsYou } from "@/components/shell/inbox-count";
import {
  begin,
  beginAllRead,
  confirm,
  initialReadState,
  isAllReadPending,
  isPending,
  pendingIds,
  receiveCount,
  receiveList,
  rollback,
  shownItems,
  shownUnread,
  type ReadState,
} from "@/components/shell/notification-read-state";
import { requestDetailHref } from "@/lib/request-workspace";
import { afterPageLoad } from "@/lib/after-page-load";
import { useStableRouter } from "@/components/shell/stable-router";
import {
  markAllNotificationsRead,
  markNotificationRead,
  markNotificationUnread,
} from "@/app/(app)/notifications/actions";
import type { InboxItem, NeedsYouInboxItem } from "./inbox-item";
import { useInBrowser } from "@/components/requests/local-time";
import { refreshedItems, withOpenedRead } from "./inbox-list";
import { InboxView, inboxRowButton } from "./inbox-view";

/**
 * A115 on phones (fix round 3): with no preview, an item opens its Request page, and its rows are buttons, not links,
 * so Next never read that page's skeleton ahead and a tap on a slow connection kept the Inbox on screen until the
 * page answered. As Lane's links do (src/components/link.tsx), once the page has loaded and is idle, each row on
 * screen reads its Request's skeleton ahead, once. A tap before that read has landed shows the skeleton the server
 * drew with the Inbox (fix round 5, `requestLoading`).
 */
function useReadAheadOnScreen(active: boolean, rows: number) {
  const router = useStableRouter();
  const read = useRef(new Set<string>());
  useEffect(() => {
    if (!active) return;
    let observer: IntersectionObserver | undefined;
    const cancel = afterPageLoad(() => {
      observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          const href = (entry.target as HTMLElement).dataset.requestHref;
          if (!entry.isIntersecting || !href || read.current.has(href)) continue;
          read.current.add(href);
          router.prefetch(href);
        }
      });
      for (const row of document.querySelectorAll<HTMLElement>("[data-request-href]")) observer.observe(row);
    });
    return () => {
      cancel();
      observer?.disconnect();
    };
  }, [active, rows, router]);
}

const LOAD_FAILED = "Your Inbox couldn’t be loaded. Try again.";

/** #284: the open item is the address's `?item=`, so coming back to the Inbox reopens it (page.tsx keeps it listed). */
const keepOpen = (id: string | null) =>
  window.history.replaceState(null, "", id ? `?item=${encodeURIComponent(id)}` : location.pathname);
const focusItem = (id: string) =>
  requestAnimationFrame(() => document.querySelector<HTMLElement>(inboxRowButton(id))?.focus());

function read(path: string, orgId: string, controller: AbortController) {
  return fetch(`${path}?${new URLSearchParams({ org: orgId })}`, {
    signal: controller.signal,
    headers: { accept: "application/json" },
    credentials: "same-origin",
  });
}
function replace(slot: { current: AbortController | null }) {
  slot.current?.abort();
  const controller = new AbortController();
  slot.current = controller;
  return controller;
}

export type InboxScreenProps = {
  orgId: string;
  /** The page's server read of what needs the person, newest first. */
  initialNeedsYou: NeedsYouInboxItem[];
  /** False for someone who is never asked to act (a Viewer). */
  showNeedsYou: boolean;
  /** The page's server read: unread items, newest first. */
  initialItems: InboxItem[];
  /** Every unread For-your-information item, beyond the rows the page shows. */
  initialUnread: number;
  viewer: PeekViewer;
  /**
   * The Request page's loading frame, drawn on the server. Where there is no preview, a tapped item shows it at once,
   * as a preview's skeleton does: a slow connection may not have read the Request's own loading frame ahead yet.
   */
  requestLoading: ReactNode;
  /** #284: the empty Inbox and the strip's link to Settings → Notifications, drawn on the server (inbox-empty.tsx). */
  allClear: ReactNode;
  delivery?: ReactNode;
};

/**
 * #204 / #205: the Inbox page's adapter. Needs-you items have no read state: a re-read replaces them, and they
 * leave once the thing is done. For your information keeps the bell's old read-state machine (notification-read-state.ts): a mark
 * read, unread or all read shows on the row, the count and the bell in the same frame and rolls back with a
 * toast on failure. Opening an item marks it read and shows its Request beside the list (where the preview is
 * available; elsewhere the Request's page opens). A window focus re-reads the list and the count; items read
 * on this visit stay in place until the next one (inbox-list.ts).
 */
export function InboxScreen({
  orgId,
  initialNeedsYou,
  showNeedsYou,
  initialItems,
  initialUnread,
  viewer,
  requestLoading,
  allClear,
  delivery,
}: InboxScreenProps) {
  const navigation = useRequestNavigation();
  // #284: the address's open item. Read in the browser only; it shows only once the preview is offered, after hydration.
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(location.search).get("item"),
  );
  // #284 (C5): mounted in the browser, not hydrated: the Inbox is shown again in this tab (Back, or a move here), maybe
  // from a copy older than opening that item, which read it. It re-reads at once (below).
  const live = useInBrowser();
  const shownAgain = useRef(live);
  const [state, setState] = useState<ReadState<InboxItem>>(() => {
    const shown =
      live && selectedId
        ? withOpenedRead(initialItems, initialUnread, selectedId, new Date().toISOString())
        : { items: initialItems, unread: initialUnread };
    return receiveList(initialReadState<InboxItem>(shown.unread), shown.items, 0);
  });
  const [needsYou, setNeedsYou] = useState(initialNeedsYou);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  // Fix round 5 (A115 on phones): a Request's page is on its way; the Inbox gives way to its skeleton until it lands.
  const [openingRequest, setOpeningRequest] = useState(false);
  const latest = useRef(state);
  useLayoutEffect(() => {
    latest.current = state;
  });
  const tokens = useRef(0);
  const countRequest = useRef<AbortController | null>(null);
  const listRequest = useRef<AbortController | null>(null);
  const optimistic = useOptimisticAction();
  const { toast } = useToastStack();
  const announce = useListAnnouncer();
  const peekAvailable = usePeekAvailable();

  const items = useMemo(() => shownItems(state), [state]);
  const unread = shownUnread(state);
  const pending = useMemo(() => pendingIds(state), [state]);

  // The bell counts Needs-you items. It shows this page's while it is open, and reads its own again once the page closes.
  useEffect(() => {
    inboxNeedsYou.set(needsYou.length);
  }, [needsYou.length]);
  useEffect(() => () => inboxNeedsYou.set(null), []);
  useEffect(
    () => () => {
      countRequest.current?.abort();
      listRequest.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (peekAvailable) preloadRequestPeek();
  }, [peekAvailable]);
  useReadAheadOnScreen(!peekAvailable, items.length + needsYou.length);
  // Back or forward before the Request arrives cancels the move, and the Inbox is back with focus on the item.
  useEffect(() => {
    if (!openingRequest) return;
    const back = () => {
      setOpeningRequest(false);
      if (selectedId) focusItem(selectedId);
    };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, [openingRequest, selectedId]);
  /** An item's Request opens in the preview where one is offered, else on its own page. */
  const openItem = (id: string, requestId: string) => {
    setSelectedId(id);
    if (!peekAvailable) {
      if (navigation.open(requestDetailHref(requestId, "all"))) setOpeningRequest(true);
      return;
    }
    navigation.previewChanged(requestId);
    if (!selectedId) announce("Preview open. Esc closes it.", { key: "preview" });
  };

  const refreshCount = useCallback(async () => {
    const controller = replace(countRequest);
    const startedAt = performance.now();
    try {
      const response = await read("/api/notifications/unread", orgId, controller);
      const body = response.ok ? await response.json() : null;
      if (!controller.signal.aborted && typeof body?.unread === "number")
        setState((current) => receiveCount(current, body.unread, startedAt));
    } catch {
      // Keep the last known count; a failed refresh must not imply zero unread.
    }
  }, [orgId]);

  const refreshList = useCallback(async () => {
    const controller = replace(listRequest);
    const startedAt = performance.now();
    setReading(true);
    try {
      const response = await read("/api/notifications", orgId, controller);
      const body = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok || !Array.isArray(body?.forYourInformation) || !Array.isArray(body?.needsYou)) {
        const expired = (response.status === 401 || response.status === 403) && typeof body?.error === "string";
        // #260: Lane's own words, never the response's text.
        setError(expired ? (response.status === 401 ? SESSION_ENDED : SESSION_CHANGED) : LOAD_FAILED);
        setSessionExpired(expired);
        return;
      }
      setState((current) =>
        receiveList(current, refreshedItems(shownItems(current), body.forYourInformation as InboxItem[]), startedAt),
      );
      setNeedsYou(body.needsYou as NeedsYouInboxItem[]);
      setError(null);
      setSessionExpired(false);
    } catch {
      if (!controller.signal.aborted) {
        setError(LOAD_FAILED);
        setSessionExpired(false);
      }
    } finally {
      if (!controller.signal.aborted) setReading(false);
    }
  }, [orgId]);

  // Decision 8.15: a window focus or a tab becoming visible re-reads the list and the count.
  const onWindowFocus = useEffectEvent(() => {
    void refreshList();
    void refreshCount();
  });
  // #284: shown again, the page re-reads at once (a page the server drew for this load is fresh), and the address's
  // open item opens again, with focus.
  const opened = useRef(selectedId);
  useLayoutEffect(() => {
    if (shownAgain.current) onWindowFocus();
    if (opened.current) focusItem(opened.current);
  }, []);
  useEffect(() => {
    const onFocus = () => onWindowFocus();
    const onVisibility = () => {
      if (document.visibilityState === "visible") onWindowFocus();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  // #260: the shared failure toast with Try again, which runs `retry` (the same change from the start). A
  // refusal reads as the session changing: the actions answer { error: "Not found" } when it no longer matches.
  const failed = useCallback(
    (retry: () => void) =>
      (message: string, { thrown, offline }: FailureDetail) => {
        toast(failureToast(thrown ? message : SESSION_CHANGED, { offline, retry: async () => retry() }));
      },
    [toast],
  );

  /** Adds the row's patch, or null while an earlier one on the row is unconfirmed. */
  const beginRead = (item: InboxItem, readAt: string | null) => {
    if (isPending(latest.current, item.id)) return null;
    const token = ++tokens.current;
    setState((current) => begin(current, item.id, readAt, token) ?? current);
    return token;
  };
  const runRead = (item: InboxItem, readAt: string | null, token: number) => {
    void optimistic({
      id: item.id,
      run: () => (readAt ? markNotificationRead : markNotificationUnread)(item.id, { orgId }),
      refreshOnError: false,
      onError: failed(() => {
        const next = beginRead(item, readAt);
        if (next !== null) runRead(item, readAt, next);
      }),
    }).then((outcome) => {
      if (outcome.status === "success") {
        const at = performance.now();
        setState((current) => confirm(current, token, at));
      } else {
        setState((current) => rollback(current, token));
      }
      void refreshCount();
    });
  };

  const handleToggleRead = (item: InboxItem) => {
    const readAt = item.readAt ? null : new Date().toISOString();
    const token = beginRead(item, readAt);
    if (token === null) return;
    announce(readAt ? "Marked read." : "Marked unread.", { key: "inbox" });
    runRead(item, readAt, token);
  };

  const handleSelect = (item: InboxItem) => {
    if (peekAvailable && selectedId === item.id) {
      closePreview();
      return;
    }
    // Opening an item reads it. The patch and the opening happen now; the action follows.
    const readAt = new Date().toISOString();
    const token = item.readAt === null ? beginRead(item, readAt) : null;
    keepOpen(item.id);
    if (item.type === "invite_accepted") navigation.open("/settings/members");
    else if (item.requestId) openItem(item.id, item.requestId);
    if (token !== null) runRead(item, readAt, token);
  };

  // A Needs-you item clears itself once the thing is done, so opening it changes nothing but the preview.
  const handleSelectNeedsYou = (item: NeedsYouInboxItem) => {
    if (peekAvailable && selectedId === item.key) {
      closePreview();
      return;
    }
    keepOpen(item.key);
    openItem(item.key, item.requestId);
  };

  const closePreview = () => {
    const id = selectedId;
    navigation.previewChanged(null);
    setSelectedId(null);
    keepOpen(null);
    if (!id) return;
    announce("Preview closed.", { key: "preview" });
    navigation.deferFocus(() =>
      document.querySelector<HTMLElement>(inboxRowButton(id))?.focus({ preventScroll: true }),
    );
  };

  const handleMarkAllRead = () => {
    if (isAllReadPending(latest.current)) return;
    const token = ++tokens.current;
    setState((current) => beginAllRead(current, new Date().toISOString(), token) ?? current);
    announce("Everything in your Inbox is marked read.", { key: "inbox" });
    void optimistic({
      id: "inbox:all",
      run: () => markAllNotificationsRead({ orgId }),
      refreshOnError: false,
      onError: failed(() => handleMarkAllRead()),
    }).then((outcome) => {
      if (outcome.status === "success") {
        const at = performance.now();
        setState((current) => confirm(current, token, at));
      } else {
        setState((current) => rollback(current, token));
      }
      void refreshCount();
    });
  };

  const selectedItem = items.find((item) => item.id === selectedId) ?? needsYou.find((item) => item.key === selectedId);
  const selectedRequest = selectedItem?.requestId ?? null;
  const previewId = peekAvailable ? selectedRequest : null;
  // Also cover a disappearing item or viewport change; an unchanged preview does not cancel work.
  useLayoutEffect(() => {
    navigation.previewChanged(previewId);
  }, [navigation, previewId]);

  // #258: resting on an item reads its Request into the preview's memory before it opens (not by focus while
  // the preview is open, as on the Requests list).
  const loadAhead = useListLoadAhead(orgId, viewer.id, { offered: peekAvailable, previewOpen: previewId !== null });

  if (openingRequest) return requestLoading;
  return (
    <RequestPeekLoadAhead value={loadAhead}>
      <InboxView
        needsYou={needsYou}
        showNeedsYou={showNeedsYou}
        allClear={allClear}
        delivery={delivery}
        items={items}
        unread={unread}
        selectedId={previewId ? selectedId : null}
        preview={
          <AnimatePresence initial={false}>
            {previewId && (
              <RequestPeek
                key="request-peek"
                requestId={previewId}
                serverRow={null}
                requestNumber={selectedItem?.requestNumber}
                orgId={orgId}
                viewer={viewer}
                onClose={closePreview}
                onOpenFullPage={(event) => {
                  navigation.followLink(event, requestDetailHref(previewId, "all"));
                }}
              />
            )}
          </AnimatePresence>
        }
        previewOpen={previewId !== null}
        reading={reading}
        pendingIds={pending}
        allReadPending={isAllReadPending(state)}
        error={error}
        sessionExpired={sessionExpired}
        onSelect={handleSelect}
        onSelectNeedsYou={handleSelectNeedsYou}
        onToggleRead={handleToggleRead}
        onMarkAllRead={handleMarkAllRead}
        onRetry={() => {
          setError(null);
          void refreshList();
        }}
      />
    </RequestPeekLoadAhead>
  );
}
