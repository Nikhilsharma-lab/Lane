"use client";
// PROTOTYPE (#597), throwaway. Direction 1, "Triage", after Arc Pro's Inbox triage: a queue you work one Request at a
// time. Three panes: two-line rows; the open Request with a stepper and its one next action; the Requester's context
// beside it. Axis: deciding and moving work on, not reading.
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/link";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Folder,
  Layers,
  ListFilter,
  PanelRight,
  PanelRightClose,
  PanelRightOpen,
  X,
} from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { PageStrip } from "@/components/shell/page-strip";
import { StatusGlyph } from "@/components/requests/status-glyph";
import { PriorityGlyph } from "@/components/requests/row-presentation";
import { ProjectMarker } from "@/components/projects/project-marker";
import { REQUEST_PRIORITY_LABELS } from "@/lib/request-constants";
import {
  STATUS_VIEWS,
  goalLine,
  problemOf,
  statusWords,
  useDetail,
  useListKeys,
  useProtoList,
  useStubs,
  when,
  type Item,
  type ProtoProps,
} from "./shared";
import styles from "./variant-triage.module.css";
import { ContextPanel, TriageRow, WideRow, useDesktop, usePanes } from "./variant-triage-parts";

export function TriageVariant(props: ProtoProps) {
  const list = useProtoList(props);
  const stubs = useStubs();
  const router = useRouter();
  const [reading, setReading] = useState(false);
  const panes = usePanes();
  const desktop = useDesktop();
  // The preview folds away only where there's room for the list alone; the side panel goes with it.
  const wide = desktop && !panes.preview;
  const panel = panes.panel;
  const keys = useListKeys(list, list.items, { onEscape: () => setReading(false) });
  const togglePreview = (fromList?: boolean) => {
    panes.set({ preview: !panes.preview });
    // The rows remount in their other layout, so focus goes back to the selected one.
    if (fromList && list.selected) keys.focusKey(list.selected.key);
  };
  const onListKeyDown = (event: React.KeyboardEvent) => {
    const typing = (event.target as HTMLElement).closest("input, textarea, [role=menu]");
    if (event.key === " " && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      if (desktop) togglePreview(true);
      else setReading(true);
      return;
    }
    keys.onKeyDown(event);
  };
  const openRow = (id: string) => (wide ? router.push(`/requests/${id}`) : setReading(true));
  const previewLabel = wide ? "Show preview" : "Hide preview";
  const index = list.items.findIndex((item) => item.key === list.selected?.key);
  const step = (delta: number) => {
    const next = list.items[index + delta];
    if (next) list.setSelectedKey(next.key);
  };
  const canMove = props.role === "admin" || props.role === "member";
  const views = [
    { label: "All Requests", onSelect: () => list.applyView(null) },
    ...list.savedViews.map((view) => ({
      label: view.name,
      icon: list.openView?.id === view.id ? <Check strokeWidth={1.75} /> : undefined,
      onSelect: () => list.applyView(view),
    })),
  ];

  return (
    <div className={styles.root} data-preview-table>
      <PageStrip
        title={list.openView?.name ?? "Requests"}
        heading
        tools={
          <DropdownMenu
            label={list.openView ? list.openView.name : "Views"}
            icon={<Layers strokeWidth={1.75} />}
            items={views}
          />
        }
      />
      <div
        className={styles.page}
        data-reading={reading || undefined}
        data-panel={(panel && !wide) || undefined}
        data-wide={wide || undefined}
      >
        <section className={styles.list} aria-label="Requests">
          <div className={styles.toolbar}>
            {list.checked.size > 0 ? (
              <>
                <span className={styles.bulkCount}>{list.checked.size} selected</span>
                <Button variant="ghost" size="sm" aria-label="Clear selection" onClick={list.clearChecked}>
                  <X strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </>
            ) : (
              <SearchField
                label="Search Requests"
                hideLabel
                placeholder="Search"
                value={list.query}
                onValueChange={list.setQuery}
                className={styles.search}
              />
            )}
            <Tooltip content={`${previewLabel} (Space)`}>
              <Button
                variant="ghost"
                size="sm"
                className={styles.previewToggle}
                aria-label={previewLabel}
                aria-pressed={!wide}
                onClick={() => togglePreview()}
              >
                {wide ? (
                  <PanelRightOpen strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <PanelRightClose strokeWidth={1.75} aria-hidden="true" />
                )}
              </Button>
            </Tooltip>
          </div>
          <div className={styles.filters}>
            <DropdownMenu
              label={`${statusWords(list.status)} · ${list.counts[list.status] ?? list.items.length}`}
              icon={<ListFilter strokeWidth={1.75} />}
              items={STATUS_VIEWS.map((view) => ({
                label: `${statusWords(view)} (${list.counts[view]})`,
                icon: view === "all" ? <CircleDashed strokeWidth={1.75} /> : <StatusGlyph status={view as never} />,
                onSelect: () => list.setStatus(view),
              }))}
            />
            <DropdownMenu
              label={
                list.project === "all"
                  ? "Any Project"
                  : list.project === "none"
                    ? "No Project"
                    : (list.projects.find((p) => p.id === list.project)?.name ?? "Project")
              }
              icon={<Folder strokeWidth={1.75} />}
              items={[
                { label: "Any Project", onSelect: () => list.setProject("all") },
                { label: "No Project", onSelect: () => list.setProject("none") },
                ...list.projects.map((p) => ({
                  label: p.name,
                  icon: <ProjectMarker projectId={p.id} />,
                  onSelect: () => list.setProject(p.id),
                })),
              ]}
            />
          </div>
          <div
            ref={keys.setContainer}
            className={styles.scroller}
            role="listbox"
            aria-label="Requests"
            data-proto-list
            onKeyDown={onListKeyDown}
          >
            {list.items.map((item) => {
              const Row = wide ? WideRow : TriageRow;
              return (
                <Row
                  key={item.key}
                  item={item}
                  list={list}
                  onOpen={() => openRow(item.row.id)}
                  checked={list.checked.has(item.row.id)}
                  pickedBy={stubs.pickedUp[item.row.id]}
                />
              );
            })}
            {list.items.length === 0 && (
              <div className={styles.empty}>
                <p className={styles.emptyTitle}>
                  {list.query ? `No Requests match “${list.query.trim()}”` : "Nothing here right now"}
                </p>
                <Button variant="secondary" size="sm" onClick={() => list.applyView(null)}>
                  Show all Requests
                </Button>
              </div>
            )}
          </div>
        </section>

        {!wide && (
          <Reader
            {...props}
            item={list.selected}
            position={`${index + 1} of ${list.items.length}`}
            onStep={step}
            canStep={[index > 0, index < list.items.length - 1]}
            onBack={() => setReading(false)}
            panel={panel}
            onPanel={() => panes.set({ panel: !panel })}
            stubs={stubs}
            canMove={canMove}
            nextId={list.items[index + 1]?.row.id}
          />
        )}

        {!wide && panel && list.selected && (
          <ContextPanel item={list.selected} list={list} pickedBy={stubs.pickedUp[list.selected.row.id]} />
        )}
      </div>
    </div>
  );
}

function Reader({
  orgId,
  viewerName,
  item,
  position,
  onStep,
  canStep,
  onBack,
  panel,
  onPanel,
  stubs,
  canMove,
  nextId,
}: ProtoProps & {
  item: Item | null;
  position: string;
  onStep: (delta: number) => void;
  canStep: [boolean, boolean];
  onBack: () => void;
  panel: boolean;
  onPanel: () => void;
  stubs: ReturnType<typeof useStubs>;
  canMove: boolean;
  nextId?: string;
}) {
  const state = useDetail(orgId, item?.row.id ?? null, nextId);
  if (!item)
    return (
      <section className={styles.reader} aria-label="Request">
        <div className={styles.noReader}>
          <p className={styles.emptyTitle}>No Request open</p>
          <p className={styles.muted}>Pick one from the list to read it here.</p>
        </div>
      </section>
    );
  const { row, journey } = item;
  const pickedBy = stubs.pickedUp[row.id] ?? row.assigneeName;
  const comments = state.status === "ready" ? state.detail.comments : [];
  const local = stubs.comments[row.id] ?? [];
  return (
    <section className={styles.reader} aria-label={`${item.code} ${row.title}`}>
      <div className={styles.toolbar}>
        <Button variant="ghost" size="sm" className={styles.back} aria-label="Back to Requests" onClick={onBack}>
          <ArrowLeft strokeWidth={1.75} aria-hidden="true" />
        </Button>
        <span className={styles.stepper}>
          <Tooltip content="Previous (K)">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Previous Request"
              disabled={!canStep[0]}
              onClick={() => onStep(-1)}
            >
              <ChevronUp strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </Tooltip>
          <Tooltip content="Next (J)">
            <Button
              variant="ghost"
              size="sm"
              aria-label="Next Request"
              disabled={!canStep[1]}
              onClick={() => onStep(1)}
            >
              <ChevronDown strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </Tooltip>
          <span className={styles.position}>{position}</span>
        </span>
        <span className={styles.readerActions}>
          <Link href={`/requests/${row.id}`} className={styles.textLink}>
            Open Request
          </Link>
          {journey.status === "open" && !pickedBy && canMove && (
            <Button
              variant="primary"
              size="sm"
              disabled={Boolean(row.pickupBlockedReason) || Boolean(item.blocked)}
              onClick={() => stubs.pickUp(row.id, viewerName)}
            >
              Pick up
            </Button>
          )}
          <Tooltip content={panel ? "Hide details" : "Show details"}>
            <Button
              variant="ghost"
              size="sm"
              aria-label={panel ? "Hide details" : "Show details"}
              aria-pressed={panel}
              onClick={onPanel}
            >
              <PanelRight strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </Tooltip>
        </span>
      </div>
      <div className={styles.readerScroll}>
        <header className={styles.subject}>
          <h2 className={styles.subjectTitle}>{row.title}</h2>
          <p className={styles.subjectMeta}>
            <span>{item.code}</span>
            <span className={styles.metaItem}>
              <StatusGlyph status={journey.status} />
              {journey.label}
            </span>
            {row.priority && row.priority !== "none" && (
              <span className={styles.metaItem}>
                <PriorityGlyph priority={row.priority} />
                {REQUEST_PRIORITY_LABELS[row.priority]}
              </span>
            )}
            <span>Filed {when(row.createdAt)}</span>
          </p>
        </header>
        {(row.pickupBlockedReason || item.blocked) && journey.status === "open" && (
          <Alert
            tone="warning"
            title={row.pickupBlockedReason?.reason ?? item.blocked ?? "Can’t be picked up yet"}
            className={styles.alert}
          />
        )}
        {stubs.pickedUp[row.id] && (
          <p className={styles.stubNote}>Picked up by you in this tab only. The prototype saves nothing.</p>
        )}
        {state.status === "loading" && <p className={styles.muted}>Loading the Request…</p>}
        {state.status === "error" && <p className={styles.muted}>{state.message}</p>}
        {state.status === "ready" && (
          <>
            <section className={styles.block} aria-label="Problem">
              <h3 className={styles.blockTitle}>Problem</h3>
              <p className={styles.prose}>{problemOf(state.detail) || "No description."}</p>
            </section>
            <section className={styles.block} aria-label="Goal">
              <h3 className={styles.blockTitle}>Goal</h3>
              <p className={styles.prose}>{goalLine(state.detail)}</p>
            </section>
            <section className={styles.block} aria-label="Comments">
              <h3 className={styles.blockTitle}>
                Comments <span className={styles.count}>{comments.length + local.length}</span>
              </h3>
              {comments.length + local.length === 0 ? (
                <p className={styles.muted}>No comments yet.</p>
              ) : (
                <ol className={styles.comments}>
                  {[...comments, ...local].slice(-3).map((comment) => (
                    <li key={comment.id} className={styles.comment}>
                      <Avatar name={comment.authorName ?? "Former member"} size="sm" aria-hidden="true" />
                      <div>
                        <p className={styles.commentHead}>
                          <span className={styles.commentName}>{comment.authorName ?? "Former member"}</span>
                          <span className={styles.muted}>{when(comment.createdAt)}</span>
                        </p>
                        <p className={styles.prose}>{comment.body}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {comments.length > 3 && (
                <Link href={`/requests/${row.id}`} className={styles.textLink}>
                  See all {comments.length} comments on the Request page
                </Link>
              )}
            </section>
          </>
        )}
      </div>
    </section>
  );
}
