"use client";
// Adapted from licensed Arc Pro search-results (https://uiarc.dev).
// Arc Pro source is licensed for Lane, not for redistribution outside this app.

import { useState, type RefObject } from "react";
import { AnimatePresence, LayoutGroup, m, useReducedMotion } from "motion/react";
import { Clock, Search, SearchX, SlidersHorizontal, X } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { BottomSheet } from "@/components/arc/bottom-sheet/bottom-sheet";
import { Button } from "@/components/arc/button/button";
import { DateRangePicker } from "@/components/date-range-picker-lazy";
import { Dialog, DialogContent } from "@/components/arc/dialog/dialog";
import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { FilterToolbar } from "@/components/arc/filter-toolbar/filter-toolbar";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Skeleton } from "@/components/arc/skeleton/skeleton";

import type { SearchSort, WorkspaceSearchFilters } from "@/lib/workspace-search";
import { SidebarExpandButton } from "./sidebar-controls";
import styles from "./workspace-search-pane.module.css";
import { Placeholder } from "@/components/loading/placeholder";
import { KeyCap } from "@/components/keyboard/key-caps";
import { countLabel, dayKey, isApple, SORTS, type Data } from "./workspace-search-results-model";
import { Preview, RecentQuery, ResultRow } from "./workspace-search-results-rows";
import { Facets } from "./workspace-search-results-facets";
import { useWorkspaceSearchResultsView } from "./use-workspace-search-results-view";
import { DATE_LOCALE } from "@/lib/dates";

/** The licensed block's count movement follows the direction of a real result change. */
function CountRoll({ value }: { value: number }) {
  const reduced = useReducedMotion();
  const [state, setState] = useState({ value, direction: 1 });
  if (state.value !== value) setState({ value, direction: value > state.value ? 1 : -1 });
  return (
    <span className={styles.roll}>
      <AnimatePresence mode="popLayout" initial={false} custom={state.direction}>
        <m.span
          key={value}
          custom={state.direction}
          variants={{
            enter: (d: number) => ({ y: reduced ? 0 : `${d * 0.7}em`, opacity: 0 }),
            center: { y: 0, opacity: 1 },
            exit: (d: number) => ({ y: reduced ? 0 : `${d * -0.7}em`, opacity: 0 }),
          }}
          initial="enter"
          animate="center"
          exit="exit"
          transition={reduced ? { duration: 0 } : motionTokens.spring.smooth}
        >
          {value}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

export type Props = {
  active: boolean;
  rootRef: RefObject<HTMLElement | null>;
  inputRef: RefObject<HTMLInputElement | null>;
  /** What the list shows: the current query's results, instant local matches, or the last results kept while typing. */
  draft: string;
  data: Data | null;
  /** The last server answer, for facet counts. */
  facets: Data | null;
  /** True when `data` is the server's answer for the current query. */
  settled: boolean;
  loading: "search" | "requests" | "projects" | null;
  failure?: string;
  filters: WorkspaceSearchFilters;
  sort: SearchSort;
  maxLength: number;
  timeZone?: string;
  onEdit: (value: string) => void;
  onSubmit: (query?: string) => Promise<void>;
  onClose: () => void;
  onLoadMore: (category: "requests" | "projects") => void;
  onRetry: () => unknown;
  onOpen: (href: string) => void;
  onFiltersChange: (filters: WorkspaceSearchFilters) => void;
  onSortChange: (sort: SearchSort) => void;
  onNavigate?: (href: string) => void;
};

export function WorkspaceSearchResults({
  active,
  rootRef,
  inputRef,
  draft,
  data,
  facets,
  settled,
  loading,
  failure,
  filters,
  sort,
  maxLength,
  timeZone,
  onEdit,
  onSubmit,
  onClose,
  onLoadMore,
  onRetry,
  onOpen,
  onFiltersChange,
  onSortChange,
  onNavigate,
}: Props) {
  const {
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
  } = useWorkspaceSearchResultsView({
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
  });
  const summary = data ? (
    <>
      <CountRoll value={total} /> {total === 1 ? "result" : "results"}
    </>
  ) : loading === "search" ? (
    "Searching"
  ) : (
    "Search your workspace"
  );
  const announcement =
    settled && data && !busy
      ? `${countLabel(total)} for ${data.query}`
      : loading === "search" && !data
        ? `Searching for ${draft}`
        : "";

  return (
    <section
      ref={rootRef}
      className={styles.root}
      hidden={!active}
      aria-label="Workspace search"
      onKeyDown={(event) => {
        if (event.defaultPrevented || event.nativeEvent.isComposing || previewOpen || filtersOpen || datesOpen) return;
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          onClose();
        }
        if (event.key === "/" && !(event.target instanceof HTMLInputElement)) {
          event.preventDefault();
          inputRef.current?.focus();
        }
      }}
    >
      <h1 className={styles.srOnly}>Workspace search</h1>
      <header className={styles.top}>
        <SidebarExpandButton />
        <div className={styles.queryWrap}>
          <form
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <SearchField
              ref={inputRef}
              label="Search workspace"
              hideLabel
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showMenu}
              aria-controls={showMenu ? `${uid}-suggestions` : undefined}
              aria-activedescendant={showMenu && menuIndex >= 0 ? `${uid}-suggestion-${menuIndex}` : undefined}
              placeholder="Search Requests and Projects"
              value={draft}
              maxLength={maxLength}
              autoComplete="off"
              spellCheck={false}
              onValueChange={(value) => {
                onEdit(value);
                setMenuIndex(-1);
                setMenuOpen(true);
              }}
              onKeyDown={inputKey}
              onFocus={() => setMenuOpen(true)}
              onBlur={() => setMenuOpen(false)}
            />
          </form>
          <AnimatePresence>
            {showMenu ? (
              <m.div
                className={styles.menu}
                initial={reduced ? { opacity: 0 } : { opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={reduced ? { duration: 0 } : motionTokens.spring.smooth}
              >
                <span className={styles.menuLabel}>Recent searches</span>
                <ul id={`${uid}-suggestions`} role="listbox" aria-label="Recent searches">
                  {suggestions.map((query, index) => (
                    <li
                      key={query}
                      id={`${uid}-suggestion-${index}`}
                      role="option"
                      aria-selected={index === menuIndex}
                      className={styles.menuRow}
                      onMouseDown={(event) => event.preventDefault()}
                      onMouseMove={() => setMenuIndex(index)}
                      onClick={() => submit(query)}
                    >
                      <Clock aria-hidden="true" />
                      <RecentQuery query={query} pattern={draftPattern} />
                    </li>
                  ))}
                </ul>
              </m.div>
            ) : null}
          </AnimatePresence>
        </div>
        <BottomSheet
          title="Search filters"
          open={filtersOpen && active}
          onOpenChange={setFiltersOpen}
          detents={[0.9]}
          trigger={
            <Button variant="secondary" size="sm" className={styles.mobileFilters}>
              <SlidersHorizontal aria-hidden="true" />
              Filters{filterCount ? ` (${filterCount})` : ""}
            </Button>
          }
        >
          <Facets {...facetProps} />
          <div className={styles.sheetFooter}>
            <Button variant="secondary" size="sm" onClick={clearFilters} disabled={!filterCount}>
              Clear filters
            </Button>
            <Button size="sm" onClick={() => setFiltersOpen(false)}>
              Show results
            </Button>
          </div>
        </BottomSheet>
        <Button variant="ghost" size="sm" aria-label="Close search" onClick={onClose}>
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className={styles.body}>
        <aside className={styles.sidebar} aria-label="Search filters">
          <div className={styles.facetsHead}>
            <h2>Filters</h2>
            {filterCount ? (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                Clear all
              </Button>
            ) : null}
          </div>
          <Facets {...facetProps} />
        </aside>
        <section ref={scrollRef} aria-label="Search results" className={styles.results}>
          <div className={styles.mainHead} data-query={draft.trim() ? "" : undefined}>
            <p className={styles.summary}>{summary}</p>
            <SegmentedControl
              label="Sort results"
              options={SORTS}
              value={sort}
              onValueChange={(value) => onSortChange(value as SearchSort)}
            />
          </div>
          <p role="status" className={styles.srOnly}>
            {announcement}
          </p>
          <AnimatePresence initial={false}>
            {chips.length ? (
              <m.div
                className={styles.chipsFrame}
                initial={reduced ? false : { height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={reduced ? { duration: 0 } : motionTokens.spring.smooth}
              >
                <FilterToolbar filters={chips} onRemove={removeChip} onClearAll={clearFilters} announce={false} />
              </m.div>
            ) : null}
          </AnimatePresence>
          {failure ? (
            <div className={styles.error}>
              <Alert tone="danger" title="Search unavailable">
                {failure}
              </Alert>
              <Button
                variant="secondary"
                size="sm"
                data-search-retry=""
                onClick={() => {
                  onRetry();
                }}
              >
                Retry search
              </Button>
            </div>
          ) : null}
          {loading === "search" && !data ? (
            <Placeholder>
              <div className={styles.loading}>
                {[0, 1, 2, 3].map((index) => (
                  <Skeleton key={index} label="Searching workspace" className={styles.skeletonRow} lines={3} />
                ))}
              </div>
            </Placeholder>
          ) : matches.length ? (
            <m.div
              key={resultKey}
              className={styles.groups}
              initial={reduced ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={fade}
            >
              <LayoutGroup id={`${uid}-cursor-${resultKey}-${shownQuery}`}>
                <ul
                  ref={listRef}
                  className={styles.list}
                  role="listbox"
                  tabIndex={0}
                  aria-label="Search matches"
                  aria-busy={busy}
                  aria-activedescendant={selected ? `${uid}-${selected.item.id}` : undefined}
                  onKeyDown={listKey}
                  onFocus={() => setListFocused(true)}
                  onBlur={() => setListFocused(false)}
                >
                  {matches.map((result) => (
                    <ResultRow
                      key={`${result.kind}-${result.item.id}`}
                      result={result}
                      optionId={`${uid}-${result.item.id}`}
                      pattern={pattern}
                      selected={selected?.item.id === result.item.id}
                      reduced={Boolean(reduced)}
                      timeZone={timeZone}
                      onPick={openPreview}
                    />
                  ))}
                </ul>
              </LayoutGroup>
              <div className={styles.more}>
                {settled
                  ? (["requests", "projects"] as const).map((kind) =>
                      category !== (kind === "requests" ? "projects" : "requests") && data?.[kind].hasMore ? (
                        <Button
                          key={kind}
                          variant="ghost"
                          size="sm"
                          disabled={loading !== null}
                          loading={loading === kind}
                          data-load-more={kind}
                          onClick={requestMore}
                        >
                          Load more {kind === "requests" ? "Requests" : "Projects"}
                        </Button>
                      ) : null,
                    )
                  : null}
              </div>
              <p className={styles.keys} aria-hidden="true">
                <KeyCap>↑</KeyCap>
                <KeyCap>↓</KeyCap> move <KeyCap>↵</KeyCap> preview <KeyCap>{isApple() ? "⌘" : "Ctrl"}</KeyCap>
                <KeyCap>↵</KeyCap> open <KeyCap>/</KeyCap> search
              </p>
            </m.div>
          ) : !failure ? (
            <div className={styles.empty} aria-busy={data ? busy : undefined}>
              <EmptyState
                icon={data ? <SearchX data-icon-size="2xl" /> : <Search data-icon-size="2xl" />}
                title={data ? "No results found" : "Find a Request or Project"}
                description={
                  data ? "Try another word or check the spelling." : "Search by Request code, title or description."
                }
                action={
                  filterCount ? (
                    <Button size="sm" variant="secondary" onClick={clearFilters}>
                      Clear filters
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : null}
        </section>
        <aside className={styles.preview} aria-label="Result preview">
          <AnimatePresence mode="wait" initial={false}>
            {selected ? (
              <m.div
                key={selected.item.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={fade}
              >
                <Preview result={selected} pattern={pattern} timeZone={timeZone} onNavigate={onNavigate} />
              </m.div>
            ) : loading ? (
              <p key="searching" className={styles.previewEmpty}>
                Searching
              </p>
            ) : null}
          </AnimatePresence>
        </aside>
      </div>
      <BottomSheet
        title="Result preview"
        open={previewOpen && active}
        onOpenChange={setPreviewOpen}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (active) listRef.current?.focus();
        }}
        detents={[0.9]}
      >
        {selected ? <Preview result={selected} pattern={pattern} timeZone={timeZone} onNavigate={onNavigate} /> : null}
      </BottomSheet>
      <Dialog open={datesOpen && active} onOpenChange={setDatesOpen}>
        <DialogContent
          title="Created date"
          className={styles.dateDialog}
          overlayClassName={styles.dateOverlay}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (active) dateTrigger.current?.focus();
          }}
        >
          <DateRangePicker
            embedded
            locale={DATE_LOCALE}
            value={range}
            label="Created date range"
            months={1}
            onCancel={() => setDatesOpen(false)}
            onChange={(value) => {
              applyFilters({ ...filters, createdFrom: dayKey(value.start), createdTo: dayKey(value.end) });
              setDatesOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </section>
  );
}
