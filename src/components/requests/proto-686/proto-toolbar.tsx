"use client";
// PROTOTYPE (#686), throwaway: the list's toolbar in three directions beside today's, and the direction picker.
// A fork of tasks/data-table-toolbar.tsx: the same filters, menus and Display switches, laid out per direction.
// Lives on prototype/686-requests-list only. Never merge. NOT THE FINAL UI.
import { useRef, type ComponentProps, type ReactNode } from "react";
import { ChartNoAxesColumn, ChevronDown, Columns2, Funnel, ListFilter, SlidersHorizontal, Type } from "lucide-react";
import { SearchField } from "@/components/arc/search-field/search-field";
import { FilterMenu, FilterToolbar, type FilterChip } from "@/components/arc/filter-toolbar/filter-toolbar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import { ChipGroup } from "@/components/arc/chip-group/chip-group";
import { Select } from "@/components/arc/select/select";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Tabs, TabsList, TabsTrigger } from "@/components/arc/tabs/tabs";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { KeyCap } from "@/components/keyboard/key-caps";
import { useSharedWorkspaceProjects } from "@/components/projects/workspace-projects-provider";
import { ProjectMarker } from "@/components/projects/project-marker";
import { useWorkspaceLabels } from "../workspace-labels";
import { addedFilters } from "../added-filters";
import { LabelDot } from "../request-labels";
import {
  REQUEST_STATUS_FILTERS,
  REQUEST_STATUS_FILTER_LABELS,
  isRequestStatusFilter,
  type RequestStatusFilter,
} from "@/lib/request-workspace";
import { REQUEST_TITLE_FILTER_MAX } from "@/lib/saved-view-rules";
import { matchesStatusView, type RequestGrouping, type RequestOrdering } from "@/lib/request-overview";
import { DataTableToolbar } from "../tasks/data-table-toolbar";
import { StatusViewIcon } from "../tasks/status-view-icon";
import rowStyles from "../request-rows.module.css";
import styles from "../tasks/data-table-toolbar.module.css";
import { matchCountText } from "../request-row-label";
import { useDueNow } from "../due-tag";
import own from "./proto-toolbar.module.css";
import { Proto686Picker } from "./picker";
import { useProto686 } from "./variant";

type ToolbarProps = ComponentProps<typeof DataTableToolbar>;
const TITLE_FILTER_LABEL = "Filter by title";

export function ProtoToolbar(props: ToolbarProps) {
  const variant = useProto686();
  return (
    <>
      {variant === 1 ? <DataTableToolbar {...props} /> : <VariantToolbar {...props} variant={variant} />}
      <Proto686Picker />
    </>
  );
}

function VariantToolbar({
  variant,
  controls = true,
  data,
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
}: ToolbarProps & { variant: number }) {
  const { labels } = useWorkspaceLabels();
  const requestTypeOptions = [
    { value: "none", label: "No labels", icon: <span /> },
    ...labels.map((label) => ({ value: label.id, label: label.name, icon: <LabelDot colour={label.colour} /> })),
  ];
  const titleInput = useRef<HTMLInputElement>(null);
  const projects = [...useSharedWorkspaceProjects().projects].sort((a, b) => a.name.localeCompare(b.name));
  let noProject = "No Project";
  while (projects.some((item) => item.name === noProject))
    noProject = noProject === "No Project" ? "Requests without a Project" : `${noProject} (unassigned)`;
  const now = useDueNow();
  // Every direction counts each status view where it names it.
  // Counted within the Project the list shows, if it shows one.
  const inProject = data.filter((row) =>
    project === "all" ? true : project === "none" ? !row.projectId : row.projectId === project,
  );
  const countOf = (view: RequestStatusFilter) => inProject.filter((row) => matchesStatusView(row, view, now)).length;
  const fields = [
    {
      id: "status",
      label: "Status",
      options: REQUEST_STATUS_FILTERS.filter((value) => value !== "all").map((value) => ({
        value,
        label: REQUEST_STATUS_FILTER_LABELS[value],
        hint: countOf(value),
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
                hint: data.filter((row) => row.projectId === item.id).length,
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
  const active = fields.filter((field) => values[field.id]).map((field) => chipOf(field.id));
  const displayedChips = addedFilters({ title, project, projectAdded, requestType }).map(chipOf);
  const addFilter = (chip: FilterChip) => {
    const field = fields.find((item) => item.id === chip.id);
    const value = field?.options.find((option) => option.label === chip.value)?.value ?? "";
    if (chip.id === "status") onStatusChange(value as RequestStatusFilter);
    else onFilterChange(chip.id, value);
  };
  const choose = (value: string) => {
    if (isRequestStatusFilter(value) && value !== filter) onStatusChange(value);
  };

  if (!controls)
    return (
      <div className={styles.toolbarStack}>
        <div data-slot="requests-toolbar" className={styles.toolbar} />
      </div>
    );

  const titleField = (icon: ReactNode) => (
    <SearchField
      ref={titleInput}
      label={TITLE_FILTER_LABEL}
      icon={icon}
      placeholder="Filter by title…"
      value={title}
      maxLength={REQUEST_TITLE_FILTER_MAX}
      onValueChange={(value) => onFilterChange("title", value)}
    />
  );
  const addFilterMenu = (
    <FilterMenu
      presentation="popover"
      fields={fields}
      active={active}
      onSelect={addFilter}
      triggerIcon={<ListFilter aria-hidden="true" />}
    />
  );
  const summaryButton = (inMenu: boolean) =>
    summaryOpen !== undefined && (
      <Button
        ref={summaryTrigger}
        variant={inMenu ? "secondary" : "ghost"}
        size="sm"
        className={inMenu ? undefined : styles.iconButton}
        data-active={summaryOpen || undefined}
        aria-label={inMenu ? undefined : summaryOpen ? "Close list summary" : "Open list summary"}
        aria-expanded={summaryOpen}
        onClick={() => onSummaryChange?.(!summaryOpen)}
      >
        {inMenu ? summaryOpen ? "Close list summary" : "Open list summary" : <ChartNoAxesColumn aria-hidden="true" />}
      </Button>
    );
  // Inbox always names the Requester, so its Display offers no switch for it.
  const propertyColumns = columns.filter(
    (item) => item.key !== "title" && !(variant === 3 && item.key === "submittedBy"),
  );
  const displayPanel = (extra?: ReactNode, top?: ReactNode) => (
    <div className={rowStyles.displayPanel}>
      {top}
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
      <div>
        <p className={rowStyles.displayLabel}>Properties</p>
        {/* L3: in these directions "Submitted by" shows or hides the Requester the row names. */}
        <ChipGroup
          label="Visible properties"
          options={propertyColumns.map((item) => ({
            value: item.key,
            label: item.key === "submittedBy" ? "Requester" : item.label,
          }))}
          value={propertyColumns.filter((item) => columnVisibility[item.key] !== false).map((item) => item.key)}
          onValueChange={(next) =>
            onVisibilityChange(
              Object.fromEntries(
                columns.map((item) => [
                  item.key,
                  item.key === "title" ||
                    next.includes(item.key) ||
                    (!propertyColumns.includes(item) && columnVisibility[item.key] !== false),
                ]),
              ),
            )
          }
        />
      </div>
      {extra}
    </div>
  );
  const display = (label: string, trigger: ReactNode, panel: ReactNode) => (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" aria-label={label}>
        {panel}
      </PopoverContent>
    </Popover>
  );
  const previewToggle = previewFolded !== undefined && (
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
  );
  const chips = displayedChips.length > 0 && (
    <div className={styles.activeFilters}>
      <FilterToolbar
        announce={false}
        filters={displayedChips}
        onRemove={(id) => onFilterChange(id, "")}
        onClearAll={onClear}
      >
        <span className={styles.matchCount}>{matchCountText(matchCount)}</span>
      </FilterToolbar>
    </div>
  );
  const current = REQUEST_STATUS_FILTER_LABELS[filter];

  if (variant === 2) {
    // Title first (D6): the status view is one menu button at every width, its full name and count never cut (L7).
    // D7: borderless icon buttons, each with a glyph of its own: a letter for the title, lines for Add filter, sliders
    // for Display, two columns for the preview, a chart for the summary.
    return (
      <div className={styles.toolbarStack} data-proto-toolbar={variant}>
        <div data-slot="requests-toolbar" className={`${styles.toolbar} ${own.toolbar}`}>
          <DropdownMenu
            label={`Status view: ${current}`}
            trigger={
              <Button variant="ghost" size="sm" className={own.viewButton} aria-label={`Status view: ${current}`}>
                <StatusViewIcon view={filter} aria-hidden="true" />
                <span className={own.viewName}>{current}</span>
                <span className={own.viewCount}>{countOf(filter)}</span>
                <ChevronDown aria-hidden="true" className={own.chevron} />
              </Button>
            }
            items={REQUEST_STATUS_FILTERS.map((view) => ({
              label: REQUEST_STATUS_FILTER_LABELS[view],
              icon: <StatusViewIcon view={view} />,
              checked: view === filter,
              trailingIcon: <span className={own.menuCount}>{countOf(view)}</span>,
              onSelect: () => choose(view),
            }))}
          />
          <div className={own.actions}>
            {display(
              TITLE_FILTER_LABEL,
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
              </Button>,
              <div className={own.titlePanel}>{titleField(<Type data-icon-size="lg" aria-hidden="true" />)}</div>,
            )}
            <span className={own.ghostFilter}>{addFilterMenu}</span>
            {display(
              "Display Requests",
              <Button variant="ghost" size="sm" className={styles.iconButton} aria-label="Display" title="Display">
                <SlidersHorizontal aria-hidden="true" />
              </Button>,
              displayPanel(),
            )}
            <span className={own.divider} aria-hidden="true" />
            {previewToggle}
            {summaryButton(false)}
          </div>
        </div>
        {chips}
      </div>
    );
  }

  if (variant === 3) {
    // Inbox, after Arc's Inbox triage (D6, D7): a title field takes the toolbar, then Add filter and Display; the list
    // summary moves into Display, so one panel icon is left. Below, the busiest views as a segmented control with
    // counts; the rest stay in Add filter → Status, and a view chosen there joins the control while it is on.
    const segments: RequestStatusFilter[] = ["all", "open", "in_progress", "due"];
    if (!segments.includes(filter)) segments.splice(3, 0, filter);
    const short = (view: RequestStatusFilter) => (view === "due" ? "Due soon" : REQUEST_STATUS_FILTER_LABELS[view]);
    return (
      <div className={styles.toolbarStack} data-proto-toolbar={variant}>
        <div data-slot="requests-toolbar" className={`${styles.toolbar} ${own.toolbar}`}>
          <div className={own.search}>{titleField(<Funnel data-icon-size="lg" aria-hidden="true" />)}</div>
          <span className={own.ghostFilter}>{addFilterMenu}</span>
          {display(
            "Display Requests",
            <Button variant="ghost" size="sm" className={styles.iconButton} aria-label="Display" title="Display">
              <SlidersHorizontal aria-hidden="true" />
            </Button>,
            displayPanel(summaryButton(true)),
          )}
          {previewToggle}
        </div>
        <div className={own.segments}>
          <SegmentedControl
            label="Status view"
            value={filter}
            onValueChange={choose}
            options={segments.map((view) => ({
              value: view,
              label: short(view),
              accessory: <span className={own.segmentCount}>{countOf(view)}</span>,
            }))}
          />
        </div>
        {chips}
      </div>
    );
  }

  // Ledger (D6): every status view is always a tab with its count; on a narrow list the tabs scroll, never fold.
  // D7: one View button holds the title field, grouping, order, properties and the summary; Add filter beside it.
  return (
    <div className={styles.toolbarStack} data-proto-toolbar={variant}>
      <div data-slot="requests-toolbar" className={`${styles.toolbar} ${own.toolbar} ${own.ledgerBar}`}>
        <Tabs value={filter} onValueChange={choose} className={own.tabs}>
          <TabsList aria-label="Status view">
            {REQUEST_STATUS_FILTERS.map((view) => (
              <TabsTrigger key={view} value={view} data-value={view}>
                {REQUEST_STATUS_FILTER_LABELS[view]}
                <span className={own.segmentCount}>{countOf(view)}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className={own.actions}>
          <span className={own.ghostFilter}>{addFilterMenu}</span>
          {display(
            "View",
            <Button
              variant="ghost"
              size="sm"
              className={styles.iconButton}
              data-active={title ? "" : undefined}
              aria-label="View"
              title="View"
            >
              <SlidersHorizontal aria-hidden="true" />
            </Button>,
            displayPanel(summaryButton(true), titleField(<Type data-icon-size="lg" aria-hidden="true" />)),
          )}
          {previewToggle}
        </div>
      </div>
      {chips}
    </div>
  );
}
