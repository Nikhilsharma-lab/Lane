"use client";
// PROTOTYPE (#597), throwaway. The data every direction shares: the list's own rows, Lane's five statuses, its status
// views, Project filter, saved views and follow-up nesting, the preview's read, and in-memory stand-ins for saving.
// Layout is each variant's own; only the data lives here.
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import type { RequestDetailData } from "@/lib/data/requests";
import { rowBlockedTag, rowJourney, type OverviewRequest } from "@/lib/request-overview";
import { formatRequestCode } from "@/lib/request-code";
import { JOURNEY_STATUSES, type Journey, type JourneyStatus } from "@/lib/request-journey";
import { REQUEST_STATUS_FILTER_LABELS, type RequestStatusFilter } from "@/lib/request-workspace";
import type { SavedView } from "@/lib/saved-view-nav";
import { goalValueText } from "@/lib/result-phrasing";

export type ProtoRow = OverviewRequest;
export type ProtoProps = {
  rows: ProtoRow[];
  savedViews: SavedView[];
  orgId: string;
  viewerName: string;
  role: "admin" | "member" | "guest" | "viewer";
};

export type Item = {
  key: string;
  row: ProtoRow;
  depth: number;
  journey: Journey;
  code: string;
  /** The original's code, when this copy sits at its own place rather than under its original. */
  followUpOf: string | null;
  followUps: number;
  folded: boolean;
  blocked: string | null;
};

const RANK: Record<JourneyStatus, number> = { open: 0, in_progress: 1, done: 2, measuring: 3, closed: 4 };
export const STATUS_VIEWS: RequestStatusFilter[] = ["all", "open", "in_progress", "done", "measuring", "closed"];
export const statusWords = (filter: RequestStatusFilter) => REQUEST_STATUS_FILTER_LABELS[filter];
export const JOURNEY = JOURNEY_STATUSES;

export const codeOf = (row: ProtoRow) => (row.requestNumber ? formatRequestCode(row.requestNumber) : "LAN-?");

export function useProtoList({ rows, savedViews }: Pick<ProtoProps, "rows" | "savedViews">) {
  const [status, setStatus] = useState<RequestStatusFilter>("all");
  const [project, setProject] = useState("all");
  const [viewId, setViewId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const byId = useMemo(() => new Map(rows.map((row) => [row.id, row])), [rows]);
  const childrenOf = useMemo(() => {
    const map = new Map<string, ProtoRow[]>();
    for (const row of rows) if (row.followUpOf) map.set(row.followUpOf, [...(map.get(row.followUpOf) ?? []), row]);
    return map;
  }, [rows]);
  const journeys = useMemo(() => new Map(rows.map((row) => [row.id, rowJourney(row)])), [rows]);

  const projects = useMemo(() => {
    const seen = new Map<string, string>();
    for (const row of rows) if (row.projectId && row.projectName) seen.set(row.projectId, row.projectName);
    return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  const matchesProject = useCallback(
    (row: ProtoRow) => project === "all" || (project === "none" ? !row.projectId : row.projectId === project),
    [project],
  );
  const matchesQuery = useCallback(
    (row: ProtoRow) => {
      const words = query.trim().toLowerCase();
      if (!words) return true;
      return [row.title, codeOf(row), row.creatorName ?? "", row.projectName ?? ""].some((text) =>
        text.toLowerCase().includes(words),
      );
    },
    [query],
  );
  const matchesStatus = useCallback(
    (row: ProtoRow, view: RequestStatusFilter) => {
      const journey = journeys.get(row.id)!;
      if (view === "all") return true;
      if (view === "waiting") return row.guestSubmission === "waiting";
      if (view === "due") return journey.status === "measuring";
      return journey.status === view;
    },
    [journeys],
  );

  const counts = useMemo(() => {
    const scoped = rows.filter((row) => matchesProject(row) && matchesQuery(row));
    return Object.fromEntries(
      STATUS_VIEWS.map((view) => [view, scoped.filter((row) => matchesStatus(row, view)).length]),
    );
  }, [rows, matchesProject, matchesQuery, matchesStatus]);

  const visibleRows = useMemo(
    () =>
      rows
        .filter((row) => matchesStatus(row, status) && matchesProject(row) && matchesQuery(row))
        .sort(
          (a, b) =>
            RANK[journeys.get(a.id)!.status] - RANK[journeys.get(b.id)!.status] ||
            b.createdAt.localeCompare(a.createdAt),
        ),
    [rows, status, matchesStatus, matchesProject, matchesQuery, journeys],
  );

  /** Lane's nesting (#553): a follow-up sits at its own place with "Follow-up of LAN-n", and again under its original. */
  const itemsFor = useCallback(
    (list: ProtoRow[]): Item[] => {
      const out: Item[] = [];
      const walk = (row: ProtoRow, depth: number, parentKey: string, seen: Set<string>) => {
        const key = `${parentKey}/${row.id}`;
        const kids = (childrenOf.get(row.id) ?? []).filter((kid) => !seen.has(kid.id));
        const original = row.followUpOf ? byId.get(row.followUpOf) : undefined;
        out.push({
          key,
          row,
          depth,
          journey: journeys.get(row.id)!,
          code: codeOf(row),
          followUpOf: depth === 0 && original ? codeOf(original) : null,
          followUps: kids.length,
          folded: folded.has(key),
          blocked: rowBlockedTag(row)?.label ?? null,
        });
        if (!folded.has(key)) for (const kid of kids) walk(kid, depth + 1, key, new Set([...seen, row.id]));
      };
      for (const row of list) walk(row, 0, "r", new Set());
      return out;
    },
    [childrenOf, byId, journeys, folded],
  );
  const items = useMemo(() => itemsFor(visibleRows), [itemsFor, visibleRows]);

  const selected = items.find((item) => item.key === selectedKey) ?? items[0] ?? null;
  const openView = savedViews.find((view) => view.id === viewId) ?? null;
  const applyView = (view: SavedView | null) => {
    setViewId(view?.id ?? null);
    setStatus((view?.filters.status as RequestStatusFilter) ?? "all");
    setProject(view?.filters.project ?? "all");
    setQuery(view?.filters.title ?? "");
  };
  const toggleFold = (key: string, open?: boolean) =>
    setFolded((current) => {
      const next = new Set(current);
      if (open ?? next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const toggleCheck = (id: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return {
    status,
    setStatus: (value: RequestStatusFilter) => (setViewId(null), setStatus(value)),
    project,
    setProject: (value: string) => (setViewId(null), setProject(value)),
    query,
    setQuery,
    projects,
    counts,
    visibleRows,
    items,
    itemsFor,
    selected,
    setSelectedKey,
    savedViews,
    openView,
    applyView,
    toggleFold,
    checked,
    toggleCheck,
    clearChecked: () => setChecked(new Set()),
    byId,
  };
}
export type ProtoList = ReturnType<typeof useProtoList>;

/**
 * Lane's list keys on the focused list: J/K and ↓/↑ move, Home/End, → unfolds and ← folds follow-ups (or steps to the
 * original), Enter opens the Request page, X checks, Escape clears the checks. Focus follows the selected row.
 */
export function useListKeys(list: ProtoList, items: Item[], { onEscape }: { onEscape?: () => void } = {}) {
  const router = useRouter();
  const containerRef = useRef<HTMLElement | null>(null);
  const setContainer = useCallback((node: HTMLElement | null) => {
    containerRef.current = node;
  }, []);
  const focusKey = (key: string) =>
    requestAnimationFrame(() =>
      containerRef.current?.querySelector<HTMLElement>(`[data-proto-row="${CSS.escape(key)}"]`)?.focus(),
    );
  const move = (delta: number) => {
    const index = Math.max(
      0,
      items.findIndex((item) => item.key === list.selected?.key),
    );
    const next = items[Math.min(items.length - 1, Math.max(0, index + delta))];
    if (!next) return;
    list.setSelectedKey(next.key);
    focusKey(next.key);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if ((event.target as HTMLElement).closest("input, textarea, [contenteditable], [role=menu]")) return;
    const item = list.selected;
    const run = (fn: () => void) => (event.preventDefault(), event.stopPropagation(), fn());
    switch (event.key) {
      case "j":
      case "ArrowDown":
        return run(() => move(1));
      case "k":
      case "ArrowUp":
        return run(() => move(-1));
      case "Home":
        return run(() => move(-items.length));
      case "End":
        return run(() => move(items.length));
      case "Enter":
        return item && run(() => router.push(`/requests/${item.row.id}`));
      case "x":
        return item && run(() => list.toggleCheck(item.row.id));
      case "ArrowRight":
        return item && item.followUps > 0 && run(() => list.toggleFold(item.key, true));
      case "ArrowLeft":
        if (!item) return;
        if (item.followUps > 0 && !item.folded) return run(() => list.toggleFold(item.key, false));
        if (item.depth > 0) {
          const parent = item.key.slice(0, item.key.lastIndexOf("/"));
          return run(() => (list.setSelectedKey(parent), focusKey(parent)));
        }
        return;
      case "Escape":
        if (list.checked.size) return run(list.clearChecked);
        return onEscape && run(onEscape);
    }
  };
  return { setContainer, onKeyDown, focusKey };
}

/** A row's roving tab stop: only the selected row is in the tab order. */
export const rowFocus = (list: ProtoList, item: Item) => ({
  "data-proto-row": item.key,
  tabIndex: item.key === list.selected?.key ? 0 : -1,
  "aria-selected": item.key === list.selected?.key,
  onFocus: () => list.setSelectedKey(item.key),
});

export type Detail = RequestDetailData;
type DetailState = { status: "loading" } | { status: "ready"; detail: Detail } | { status: "error"; message: string };
const cache = new Map<string, Detail>();

/** The preview's read, as the list's peek reads it: GET /api/requests/[id]?org=, cached, with the next row read ahead. */
export function useDetail(orgId: string, id: string | null, nextId?: string | null): DetailState {
  const [read, setRead] = useState<{ id: string; state: DetailState } | null>(null);
  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const fetchOne = (target: string) =>
      fetch(`/api/requests/${target}?org=${encodeURIComponent(orgId)}`, { signal: controller.signal }).then(
        async (response) => {
          const body = await response.json();
          if (!response.ok) throw new Error(body.error ?? "This Request couldn’t be loaded. Try again.");
          cache.set(target, body);
          return body as Detail;
        },
      );
    if (!cache.has(id))
      fetchOne(id)
        .then((detail) => setRead({ id, state: { status: "ready", detail } }))
        .catch((error: Error) => {
          if (error.name !== "AbortError") setRead({ id, state: { status: "error", message: error.message } });
        });
    if (nextId && !cache.has(nextId)) fetchOne(nextId).catch(() => undefined);
    return () => controller.abort();
  }, [orgId, id, nextId]);
  const hit = id ? cache.get(id) : undefined;
  if (hit) return { status: "ready", detail: hit };
  return read && read.id === id ? read.state : { status: "loading" };
}

type Goal = {
  primary?: { name?: string; key?: string; unit?: string; current?: number | null; target?: number | null };
};
/** The Request's goal in the list's words: "Conversion rate: 80% (from 62%)", or "No goal set". */
export function goalLine(detail: Detail): string {
  const goal = detail.request.expectedImpact as Goal | null;
  const primary = goal?.primary;
  if (!primary) return "No goal set";
  const name = primary.name || (primary.key ? primary.key[0].toUpperCase() + primary.key.slice(1) : "Metric");
  try {
    const value = goalValueText({
      unit: primary.unit as never,
      baseline: primary.current ?? null,
      target: primary.target ?? null,
    } as never);
    return `${name}: ${value}`;
  } catch {
    return name;
  }
}

export const problemOf = (detail: Detail) => detail.request.reframedProblem || detail.request.description || "";

const DAY = 86_400_000;
export function when(iso: string | Date, now = Date.now()) {
  const at = new Date(iso).getTime();
  const days = Math.floor((now - at) / DAY);
  if (days < 1) {
    const hours = Math.floor((now - at) / 3_600_000);
    return hours < 1 ? "Just now" : `${hours}h ago`;
  }
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export type LocalComment = { id: string; body: string; authorName: string; createdAt: string; files: string[] };

/** Stand-ins for saving: picks up and comments live in this tab only, and say so. */
export function useStubs() {
  const [comments, setComments] = useState<Record<string, LocalComment[]>>({});
  const [pickedUp, setPickedUp] = useState<Record<string, string>>({});
  return {
    comments,
    addComment: (requestId: string, comment: Omit<LocalComment, "id" | "createdAt">) =>
      setComments((current) => ({
        ...current,
        [requestId]: [
          ...(current[requestId] ?? []),
          { ...comment, id: `local-${Date.now()}`, createdAt: new Date().toISOString() },
        ],
      })),
    pickedUp,
    pickUp: (requestId: string, name: string) => setPickedUp((current) => ({ ...current, [requestId]: name })),
  };
}
export type Stubs = ReturnType<typeof useStubs>;
