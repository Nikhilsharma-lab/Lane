"use client";
// Adapted from licensed Arc Pro search-results (https://uiarc.dev).
// Arc Pro source is licensed for Lane, not for redistribution outside this app.

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { useReducedMotion } from "motion/react";
import type { DateRange } from "@/components/date-range-picker-lazy";
import type { FilterChip } from "@/components/arc/filter-toolbar/filter-toolbar";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { useIntentPrefetch } from "@/components/requests/use-intent-prefetch";
import { plannedDay } from "@/lib/dates";
import { statusOf } from "@/components/requests/tasks/statuses";
import type { WorkspaceSearchFilters } from "@/lib/workspace-search";
import { highlightPattern, hrefOf, type Category, type Match } from "./workspace-search-results-model";
import { useLabelOptions } from "./use-workspace-search-results-labels";
import type { Props } from "./workspace-search-results";

export function useWorkspaceSearchResultsView({
  active,
  rootRef,
  inputRef,
  draft,
  data,
  facets,
  settled,
  loading,
  filters,
  sort,
  onSubmit,
  onLoadMore,
  onOpen,
  onFiltersChange,
}: Pick<
  Props,
  | "active"
  | "rootRef"
  | "inputRef"
  | "draft"
  | "data"
  | "facets"
  | "settled"
  | "loading"
  | "filters"
  | "sort"
  | "onSubmit"
  | "onLoadMore"
  | "onOpen"
  | "onFiltersChange"
>) {
  const TYPES = useLabelOptions();
  const uid = useId();
  const reduced = useReducedMotion();
  const dateTrigger = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const scrollRef = useRef<HTMLElement>(null);
  const [category, setCategory] = useState<Category>("all");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [wide, setWide] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuIndex, setMenuIndex] = useState(-1);
  const lastQuery = useRef("");
  const loadMoreFocus = useRef<{ kind: "requests" | "projects"; from: number } | null>(null);
  // The latest filter callback, so the memoised facets get stable handlers.
  const latest = useRef({ filters, onFiltersChange });
  useLayoutEffect(() => {
    latest.current = { filters, onFiltersChange };
  });
  const [wasActive, setWasActive] = useState(active);
  if (wasActive !== active) {
    setWasActive(active);
    if (!active) {
      setPreviewOpen(false);
      setFiltersOpen(false);
      setDatesOpen(false);
      setMenuOpen(false);
    }
  }
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= 1120));
    observer.observe(root);
    return () => observer.disconnect();
  }, [rootRef]);
  const settledQuery = settled ? (data?.query ?? "") : "";
  useEffect(() => {
    if (!settledQuery || settledQuery === lastQuery.current) return;
    lastQuery.current = settledQuery;
    setRecent((previous) =>
      [settledQuery, ...previous.filter((query) => query.toLowerCase() !== settledQuery.toLowerCase())].slice(0, 5),
    );
  }, [settledQuery]);

  const matches = useMemo<Match[]>(
    () =>
      data
        ? [
            ...(category !== "projects" ? data.requests.items.map((item) => ({ kind: "request" as const, item })) : []),
            ...(category !== "requests" ? data.projects.items.map((item) => ({ kind: "project" as const, item })) : []),
          ]
        : [],
    [data, category],
  );
  const shownQuery = data?.query ?? "";
  const pattern = useMemo(() => highlightPattern(shownQuery), [shownQuery]);
  const draftPattern = useMemo(() => highlightPattern(draft), [draft]);
  const selected = matches.find((result) => result.item.id === activeId) ?? matches[0] ?? null;
  const selectedIndex = selected ? matches.indexOf(selected) : -1;
  // #230 item 11 (#239): a Request result highlighted on purpose (picked, moved to, or the list's cursor while the list
  // has focus) loads its page ahead, as ⌘K does, so opening it lands at once. The first result shown while typing is not
  // a highlight. The intent pause means moving fast through results starts at most one load.
  const [listFocused, setListFocused] = useState(false);
  const highlighted =
    selected?.kind === "request" && (listFocused || selected.item.id === activeId) ? hrefOf(selected) : "";
  const loadAhead = useIntentPrefetch(highlighted);
  useEffect(() => {
    if (!highlighted || !active) return;
    loadAhead.schedule();
    return loadAhead.cancel;
  }, [highlighted, active, loadAhead]);
  const total = data ? (category === "all" ? data.requests.total + data.projects.total : data[category].total) : 0;
  const busy = loading !== null;
  const suggestions = recent.filter(
    (query) =>
      query.toLowerCase().includes(draft.trim().toLowerCase()) && query.toLowerCase() !== draft.trim().toLowerCase(),
  );
  const showMenu = menuOpen && suggestions.length > 0;
  const chips: FilterChip[] = [
    ...(category === "all"
      ? []
      : [{ id: "category", label: "Search in", value: category === "requests" ? "Requests" : "Projects" }]),
    ...(filters.statuses ?? []).map((value) => ({
      id: `status:${value}`,
      label: "Status",
      value: statusOf(value).label,
    })),
    ...(filters.types ?? []).map((value) => ({
      id: `type:${value}`,
      label: "Labels",
      value: TYPES.find((type) => type.value === value)?.label ?? "Saved label",
    })),
    ...(filters.createdFrom
      ? [
          {
            id: "dates",
            label: "Created",
            value: `${plannedDay(filters.createdFrom)} to ${plannedDay(filters.createdTo!)}`,
          },
        ]
      : []),
  ];
  const filterCount = chips.length;
  // Plan item 2.8: the results fade in when filters or sort change, never per keystroke.
  const resultKey = `${sort}|${chips.map((chip) => chip.id + chip.value).join(",")}`;
  const fade = {
    duration: reduced ? 0 : motionTokens.duration.standard,
    ease: [...motionTokens.ease.enter] as [number, number, number, number],
  };
  const range: DateRange | null =
    filters.createdFrom && filters.createdTo
      ? { start: new Date(`${filters.createdFrom}T00:00:00`), end: new Date(`${filters.createdTo}T00:00:00`) }
      : null;

  // A last page that removed the focused Load more button hands focus to the list, on its first new result.
  useLayoutEffect(() => {
    const pending = loadMoreFocus.current;
    if (!pending || loading === pending.kind) return;
    loadMoreFocus.current = null;
    const next = data?.[pending.kind];
    if (!next || next.hasMore || (document.activeElement && document.activeElement !== document.body)) return;
    const first = next.items[pending.from];
    if (!first) return;
    setActiveId(first.id);
    listRef.current?.focus({ preventScroll: true });
    document.getElementById(`${uid}-${first.id}`)?.scrollIntoView({ block: "nearest" });
  }, [data, loading, uid]);

  const applyFilters = useCallback((next: WorkspaceSearchFilters) => {
    setActiveId(null);
    latest.current.onFiltersChange(next);
  }, []);
  const chooseCategory = useCallback((value: Category) => {
    setCategory(value);
    setActiveId(null);
  }, []);
  const openDates = useCallback(() => {
    dateTrigger.current = document.activeElement as HTMLElement;
    setDatesOpen(true);
  }, []);
  function clearFilters() {
    setCategory("all");
    applyFilters({});
  }
  function requestMore(event: MouseEvent<HTMLButtonElement>) {
    const kind = event.currentTarget.dataset.loadMore === "projects" ? "projects" : "requests";
    loadMoreFocus.current = { kind, from: data?.[kind].items.length ?? 0 };
    onLoadMore(kind);
  }
  function removeChip(id: string) {
    if (id === "category") return setCategory("all");
    if (id === "dates") return applyFilters({ ...filters, createdFrom: undefined, createdTo: undefined });
    const [kind, value] = id.split(":");
    applyFilters(
      kind === "status"
        ? { ...filters, statuses: filters.statuses?.filter((item) => item !== value) }
        : { ...filters, types: filters.types?.filter((item) => item !== value) },
    );
  }
  function submit(query = draft.trim()) {
    setMenuOpen(false);
    setMenuIndex(-1);
    setActiveId(null);
    scrollRef.current?.scrollTo({ top: 0 });
    void onSubmit(query);
  }
  const openPreview = useCallback(
    (result: Match) => {
      setActiveId(result.item.id);
      listRef.current?.focus({ preventScroll: true });
      if (!wide) setPreviewOpen(true);
    },
    [wide],
  );
  function moveTo(index: number) {
    const result = matches[Math.max(0, Math.min(matches.length - 1, index))];
    if (!result) return;
    setActiveId(result.item.id);
    document.getElementById(`${uid}-${result.item.id}`)?.scrollIntoView({ block: "nearest" });
  }
  function inputKey(event: KeyboardEvent<HTMLInputElement>) {
    // Safari ends a composition before the Enter that commits it (isComposing is false, keyCode 229): that Enter never searches or opens a code.
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (showMenu) setMenuIndex((index) => (index + 1) % suggestions.length);
      else if (matches.length) {
        listRef.current?.focus({ preventScroll: true });
        if (selected) document.getElementById(`${uid}-${selected.item.id}`)?.scrollIntoView({ block: "nearest" });
      }
    } else if (event.key === "ArrowUp" && showMenu) {
      event.preventDefault();
      setMenuIndex((index) => (index <= 0 ? suggestions.length - 1 : index - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      submit(showMenu && menuIndex >= 0 ? suggestions[menuIndex] : draft.trim());
    } else if (event.key === "Escape" && showMenu) {
      event.preventDefault();
      event.stopPropagation();
      setMenuOpen(false);
    }
  }
  function listKey(event: KeyboardEvent<HTMLUListElement>) {
    if (event.key === "ArrowDown" || event.key === "j") {
      event.preventDefault();
      moveTo(selectedIndex + 1);
    } else if (event.key === "ArrowUp" || event.key === "k") {
      event.preventDefault();
      if (selectedIndex <= 0) inputRef.current?.focus();
      else moveTo(selectedIndex - 1);
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      moveTo(event.key === "Home" ? 0 : matches.length - 1);
    }
    // Decision 1 (2026-10-20): Cmd or Ctrl+Enter opens the focused result; Enter and Space preview it.
    else if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      if (selected) onOpen(hrefOf(selected));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (selected) openPreview(selected);
    } else if (event.key === "Escape" || event.key === "/") {
      event.preventDefault();
      event.stopPropagation();
      inputRef.current?.focus();
    }
  }
  const facetProps = {
    data: facets,
    filters,
    category,
    onCategory: chooseCategory,
    onChange: applyFilters,
    onDates: openDates,
  };
  return {
    uid,
    reduced,
    dateTrigger,
    listRef,
    scrollRef,
    category,
    filtersOpen,
    setFiltersOpen,
    previewOpen,
    setPreviewOpen,
    datesOpen,
    setDatesOpen,
    setMenuOpen,
    menuIndex,
    setMenuIndex,
    matches,
    shownQuery,
    pattern,
    draftPattern,
    selected,
    setListFocused,
    total,
    busy,
    suggestions,
    showMenu,
    chips,
    filterCount,
    resultKey,
    fade,
    range,
    applyFilters,
    clearFilters,
    requestMore,
    removeChip,
    submit,
    openPreview,
    inputKey,
    listKey,
    facetProps,
  };
}
