"use client";

import { useRef, type RefObject } from "react";
import { SearchField } from "@/components/arc/search-field/search-field";
import { FilterMenu, FilterToolbar, type FilterChip } from "@/components/arc/filter-toolbar/filter-toolbar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import { Select } from "@/components/arc/select/select";
import { Button } from "@/components/arc/button/button";
import { ChartNoAxesColumn, Columns2, ListFilter, SlidersHorizontal, Type } from "lucide-react";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { KeyCap } from "@/components/keyboard/key-caps";
import { useSharedWorkspaceProjects } from "@/components/projects/workspace-projects-provider";
import { ProjectMarker } from "@/components/projects/project-marker";
import { useWorkspaceLabels } from "../workspace-labels";
import { addedFilters } from "../added-filters";
import { LabelDot } from "../request-labels";
import { REQUEST_STATUS_FILTERS, REQUEST_STATUS_FILTER_LABELS } from "@/lib/request-workspace";
import { REQUEST_TITLE_FILTER_MAX } from "@/lib/saved-view-rules";
import {
  type FinishedCounts,
  type OverviewRequest,
  type RequestGrouping,
  type RequestOrdering,
} from "@/lib/request-overview";
import type { RequestStatusFilter } from "@/lib/request-workspace";
import type { RequestColumn } from "./columns";
import { StatusViewIcon } from "./status-view-icon";
import { DisplayProperties } from "./display-properties";
import rowStyles from "../request-rows.module.css";
import styles from "./data-table-toolbar.module.css";
import { StatusMenu } from "./status-menu";
import { statusViewCounts } from "../list-view-model";
import { matchCountText } from "../request-row-label";
import { useDueNow } from "../due-tag";

// A214: not a magnifier, which means workspace search; spec #715 (#717): a letter, so it reads apart from Add filter's
// lines. list-focus.ts finds the button by this name.
const TITLE_FILTER_LABEL = "Filter by title";

export function DataTableToolbar({
  controls = true,
  data,
  finishedCounts,
  filter,
  title,
  project,
  projectAdded,
  requestType,
  matchCount,
  columns,
  columnVisibility,
  ordering,
  grouping,
  onOrderingChange,
  onGroupingChange,
  onFilterChange,
  onStatusChange,
  onVisibilityChange,
  onClear,
  summaryOpen,
  onSummaryChange,
  summaryTrigger,
  previewFolded,
  onPreviewFoldChange,
}: {
  /** False in an empty workspace (plan item 2.1): the row keeps its height with nothing to filter, so the first Request's controls fill it without moving the list. */
  controls?: boolean;
  /** #636: the preview's fold, where the list is wide enough for one; undefined offers no button. */
  previewFolded?: boolean;
  onPreviewFoldChange?: () => void;
  summaryOpen?: boolean;
  onSummaryChange?: (open: boolean) => void;
  summaryTrigger?: RefObject<HTMLButtonElement | null>;
  data: OverviewRequest[];
  /** A212, #717: the server's count of every finished Request, the workspace's and each Project's. */
  finishedCounts?: FinishedCounts;
  filter: RequestStatusFilter;
  title: string;
  project: string;
  projectAdded?: boolean;
  requestType: string;
  matchCount: number;
  columns: RequestColumn[];
  columnVisibility: Record<string, boolean>;
  ordering: RequestOrdering;
  grouping: RequestGrouping;
  onOrderingChange: (value: RequestOrdering) => void;
  onGroupingChange: (value: RequestGrouping) => void;
  onFilterChange: (id: string, value: string) => void;
  onStatusChange: (value: RequestStatusFilter) => void;
  onVisibilityChange: (value: Record<string, boolean>) => void;
  onClear: () => void;
}) {
  const { labels } = useWorkspaceLabels();
  const requestTypeOptions = [
    { value: "none", label: "No labels", icon: <span /> },
    ...labels.map((label) => ({ value: label.id, label: label.name, icon: <LabelDot colour={label.colour} /> })),
  ];
  const titleInput = useRef<HTMLInputElement>(null);
  // A215: on the whole list Add filter offers the Projects too; a Project page's Project is the page, so it offers none there.
  const projects = [...useSharedWorkspaceProjects().projects].sort((a, b) => a.name.localeCompare(b.name));
  // Arc FilterMenu returns the option's label, so "No Project" must not be a Project's own name.
  let noProject = "No Project";
  while (projects.some((item) => item.name === noProject))
    noProject = noProject === "No Project" ? "Requests without a Project" : `${noProject} (unassigned)`;
  // #133: the five journey statuses and Due soon or overdue, counted the way the list filters them, within the shown
  // Project (spec #715, #717): the status menu's counts, and Add filter's Status beside the summary.
  // The rows' due clock: it turns over at UTC midnight, the only moment time alone changes a due count.
  const now = useDueNow();
  const counts = statusViewCounts(project, data, finishedCounts, now);
  const statusHint = (view: RequestStatusFilter) => (summaryOpen !== undefined ? counts[view] : undefined);
  const fields = [
    {
      id: "status",
      label: "Status",
      options: REQUEST_STATUS_FILTERS.filter((value) => value !== "all").map((value) => ({
        value,
        label: REQUEST_STATUS_FILTER_LABELS[value],
        hint: statusHint(value),
        icon: <StatusViewIcon view={value} aria-hidden="true" />,
      })),
    },
    ...(project === "all" || projectAdded
      ? [
          {
            id: "project",
            label: "Project",
            options: [
              { value: "none", label: noProject, icon: <ProjectMarker projectId={null} /> },
              ...projects.map((item) => ({
                value: item.id,
                label: item.name,
                icon: <ProjectMarker projectId={item.id} />,
                hint: summaryOpen !== undefined ? data.filter((row) => row.projectId === item.id).length : undefined,
              })),
            ],
          },
        ]
      : []),
    { id: "requestType", label: "Labels", options: requestTypeOptions },
  ];
  const values: Record<string, string> = {
    status: filter === "all" ? "" : filter,
    project: project === "all" ? "" : project,
    requestType,
    title,
  };
  const chipOf = (id: string): FilterChip => {
    const field = fields.find((item) => item.id === id);
    return {
      id,
      label: field?.label ?? "Title",
      value: field?.options.find((option) => option.value === values[id])?.label ?? values[id],
    };
  };
  // The Add filter menu marks each field's current value, the status menu's included.
  const active = fields.filter((field) => values[field.id]).map((field) => chipOf(field.id));
  // #240 decision 10 (A215): chips, and the match bar, only for filters the person added (added-filters.ts).
  const displayedChips = addedFilters({ title, project, projectAdded, requestType }).map(chipOf);
  const addFilter = (chip: FilterChip) => {
    const field = fields.find((item) => item.id === chip.id);
    const value = field?.options.find((option) => option.label === chip.value)?.value ?? "";
    if (chip.id === "status") onStatusChange(value as RequestStatusFilter);
    else onFilterChange(chip.id, value);
  };
  if (!controls)
    return (
      <div className={styles.toolbarStack}>
        <div data-slot="requests-toolbar" className={styles.toolbar} />
      </div>
    );
  return (
    <div className={styles.toolbarStack}>
      <div data-slot="requests-toolbar" className={styles.toolbar}>
        <div className={styles.status}>
          <StatusMenu filter={filter} counts={counts} onStatusChange={onStatusChange} />
        </div>
        <div className={styles.actions}>
          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className={styles.iconButton}
                data-active={title ? "" : undefined}
                data-title-filter=""
                aria-label={TITLE_FILTER_LABEL}
                title={TITLE_FILTER_LABEL}
              >
                <Type aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              aria-label={TITLE_FILTER_LABEL}
              className={styles.searchPanel}
              onOpenAutoFocus={(event) => {
                event.preventDefault();
                titleInput.current?.focus();
              }}
            >
              <SearchField
                ref={titleInput}
                label={TITLE_FILTER_LABEL}
                icon={<Type data-icon-size="lg" aria-hidden="true" />}
                placeholder="Filter by title…"
                value={title}
                maxLength={REQUEST_TITLE_FILTER_MAX}
                onValueChange={(value) => onFilterChange("title", value)}
              />
            </PopoverContent>
          </Popover>
          <FilterMenu
            presentation="popover"
            triggerVariant="ghost"
            fields={fields}
            active={active}
            onSelect={addFilter}
            triggerIcon={<ListFilter aria-hidden="true" />}
          />
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" size="sm" className={styles.iconButton} aria-label="Display" title="Display">
                <SlidersHorizontal aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" aria-label="Display Requests">
              <div className={rowStyles.displayPanel}>
                <Select
                  label="Group by"
                  value={grouping}
                  onValueChange={(value) => onGroupingChange(value as RequestGrouping)}
                  options={[
                    { value: "none", label: "No grouping" },
                    { value: "status", label: "Status" },
                    { value: "project", label: "Project" },
                    { value: "assignee", label: "Assignee" },
                  ]}
                />
                <Select
                  label="Order by"
                  value={ordering}
                  onValueChange={(value) => onOrderingChange(value as RequestOrdering)}
                  options={[
                    { value: "newest", label: "Newest first" },
                    { value: "oldest", label: "Oldest first" },
                    { value: "title", label: "Title A–Z" },
                    { value: "title_desc", label: "Title Z–A" },
                    { value: "status", label: "Status" },
                  ]}
                />
                <DisplayProperties
                  columns={columns}
                  columnVisibility={columnVisibility}
                  onVisibilityChange={onVisibilityChange}
                />
              </div>
            </PopoverContent>
          </Popover>
          {/* Spec #715 (#717): a divider between the list's own tools and the panes'. */}
          {(previewFolded !== undefined || summaryOpen !== undefined) && (
            <span className={styles.toolbarDivider} aria-hidden="true" />
          )}
          {/* #636: the preview's own button, beside Space. Offered only while the list is wide enough for it. */}
          {previewFolded !== undefined && (
            <Tooltip
              morph="plain"
              side="bottom"
              content={
                <>
                  {previewFolded ? "Show preview" : "Hide preview"}
                  <KeyCap className={styles.kbd}>Space</KeyCap>
                </>
              }
            >
              <Button
                variant="ghost"
                size="sm"
                className={styles.iconButton}
                data-active={!previewFolded || undefined}
                aria-label={previewFolded ? "Show preview" : "Hide preview"}
                aria-pressed={!previewFolded}
                data-preview-toggle=""
                onClick={onPreviewFoldChange}
              >
                <Columns2 aria-hidden="true" />
              </Button>
            </Tooltip>
          )}
          {summaryOpen !== undefined && (
            <Button
              ref={summaryTrigger}
              variant="ghost"
              size="sm"
              className={styles.iconButton}
              data-active={summaryOpen || undefined}
              aria-label={summaryOpen ? "Close list summary" : "Open list summary"}
              title={summaryOpen ? "Close list summary" : "Open list summary"}
              aria-expanded={summaryOpen}
              onClick={() => onSummaryChange?.(!summaryOpen)}
            >
              <ChartNoAxesColumn aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
      {/* Plan item 2.4: the list announces chip changes and the count in its one region, debounced, so neither speaks here. */}
      {displayedChips.length > 0 && (
        <div className={styles.activeFilters}>
          <FilterToolbar
            announce={false}
            filters={displayedChips}
            onRemove={(id) => onFilterChange(id, "")}
            onClearAll={onClear}
          >
            {/* Counts every matching row while a filter is added. */}
            <span className={styles.matchCount}>{matchCountText(matchCount)}</span>
          </FilterToolbar>
        </div>
      )}
    </div>
  );
}
