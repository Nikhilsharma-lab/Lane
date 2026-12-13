"use client";
// PROTOTYPE (#597), throwaway. Direction 1, "Triage", after Arc Pro's Inbox triage: a queue you work one Request at a
// time. Three panes: two-line rows; the open Request with a stepper and its one next action; the Requester's context
// beside it. Axis: deciding and moving work on, not reading.
import { useState } from "react";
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
  X,
} from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { PageStrip } from "@/components/shell/page-strip";
import { StatusGlyph } from "@/components/requests/status-glyph";
import { PriorityGlyph } from "@/components/requests/row-presentation";
import { ProjectMarker } from "@/components/projects/project-marker";
import { REQUEST_PRIORITY_LABELS, REQUEST_TYPE_LABELS } from "@/lib/request-constants";
import {
  STATUS_VIEWS,
  codeOf,
  goalLine,
  problemOf,
  rowFocus,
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

export function TriageVariant(props: ProtoProps) {
  const list = useProtoList(props);
  const stubs = useStubs();
  const [reading, setReading] = useState(false);
  const [panel, setPanel] = useState(true);
  const keys = useListKeys(list, list.items, { onEscape: () => setReading(false) });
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
      <div className={styles.page} data-reading={reading || undefined} data-panel={panel || undefined}>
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
            onKeyDown={keys.onKeyDown}
          >
            {list.items.map((item) => (
              <TriageRow
                key={item.key}
                item={item}
                list={list}
                onOpen={() => setReading(true)}
                checked={list.checked.has(item.row.id)}
                pickedBy={stubs.pickedUp[item.row.id]}
              />
            ))}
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

        <Reader
          {...props}
          item={list.selected}
          position={`${index + 1} of ${list.items.length}`}
          onStep={step}
          canStep={[index > 0, index < list.items.length - 1]}
          onBack={() => setReading(false)}
          panel={panel}
          onPanel={() => setPanel((open) => !open)}
          stubs={stubs}
          canMove={canMove}
          nextId={list.items[index + 1]?.row.id}
        />

        {panel && list.selected && (
          <ContextPanel item={list.selected} list={list} pickedBy={stubs.pickedUp[list.selected.row.id]} />
        )}
      </div>
    </div>
  );
}

function TriageRow({
  item,
  list,
  onOpen,
  checked,
  pickedBy,
}: {
  item: Item;
  list: ReturnType<typeof useProtoList>;
  onOpen: () => void;
  checked: boolean;
  pickedBy?: string;
}) {
  const { row } = item;
  const assignee = pickedBy ?? row.assigneeName;
  return (
    <div
      className={styles.row}
      role="option"
      data-active={item.key === list.selected?.key || undefined}
      data-checked={checked || undefined}
      data-depth={item.depth || undefined}
      style={{ "--depth": item.depth } as React.CSSProperties}
      aria-label={`${item.code}, ${row.title}, ${item.journey.label}${checked ? ", selected" : ""}`}
      aria-expanded={item.followUps ? !item.folded : undefined}
      {...rowFocus(list, item)}
      onClick={(event) => {
        list.setSelectedKey(item.key);
        if (event.detail > 0) onOpen();
      }}
    >
      <span className={styles.rowFace}>
        <Avatar name={row.creatorName ?? "Former member"} size="sm" aria-hidden="true" />
      </span>
      <span className={styles.rowMain}>
        <span className={styles.rowTop}>
          <span className={styles.rowName}>{row.creatorName ?? "Former member"}</span>
          <span className={styles.rowCode}>{item.code}</span>
          <span className={styles.rowTime}>{when(row.createdAt)}</span>
        </span>
        <span className={styles.rowTitle}>{row.title}</span>
        <span className={styles.rowMeta}>
          <span className={styles.metaText}>
            <StatusGlyph status={item.journey.status} />
            {item.journey.label}
          </span>
          {row.priority && row.priority !== "none" && (
            <span className={styles.glyph} title={REQUEST_PRIORITY_LABELS[row.priority]}>
              <PriorityGlyph priority={row.priority} />
            </span>
          )}
          {row.projectId && (
            <span className={styles.metaText}>
              <ProjectMarker projectId={row.projectId} />
              <span className={styles.ellipsis}>{row.projectName}</span>
            </span>
          )}
          {item.followUpOf && <Badge size="sm">Follow-up of {item.followUpOf}</Badge>}
          {item.followUps > 0 && (
            <button
              type="button"
              tabIndex={-1}
              className={styles.foldPill}
              onClick={(event) => (event.stopPropagation(), list.toggleFold(item.key))}
            >
              {item.followUps} {item.followUps === 1 ? "follow-up" : "follow-ups"}
              {item.folded ? (
                <ChevronDown strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ChevronUp strokeWidth={1.75} aria-hidden="true" />
              )}
            </button>
          )}
          {item.blocked && (
            <Badge size="sm" tone="warning">
              {item.blocked}
            </Badge>
          )}
          <span className={styles.rowOwner} title={assignee ? `Picked up by ${assignee}` : "Nobody has picked it up"}>
            {assignee ? (
              <Avatar name={assignee} size="sm" aria-hidden="true" />
            ) : (
              <CircleDashed strokeWidth={1.75} className={styles.nobody} aria-hidden="true" />
            )}
          </span>
        </span>
      </span>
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

function ContextPanel({
  item,
  list,
  pickedBy,
}: {
  item: Item;
  list: ReturnType<typeof useProtoList>;
  pickedBy?: string;
}) {
  const { row } = item;
  const requester = row.creatorName ?? "Former member";
  const original = row.followUpOf ? list.byId.get(row.followUpOf) : undefined;
  const followUps = [...list.byId.values()].filter((other) => other.followUpOf === row.id);
  const theirs = [...list.byId.values()]
    .filter((other) => other.creatorName === row.creatorName && other.id !== row.id)
    .slice(0, 5);
  const jump = (id: string) => {
    const target =
      list.items.find((each) => each.row.id === id && each.depth === 0) ??
      list.items.find((each) => each.row.id === id);
    if (target) list.setSelectedKey(target.key);
    else list.applyView(null);
  };
  return (
    <aside className={styles.panel} aria-label="Details">
      <div className={styles.profile}>
        <Avatar name={requester} size="lg" aria-hidden="true" />
        <div className={styles.profileText}>
          <p className={styles.profileName}>{requester}</p>
          <p className={styles.muted}>Requester</p>
        </div>
      </div>
      <dl className={styles.facts}>
        <dt>Status</dt>
        <dd>{item.journey.label}</dd>
        <dt>Picked up by</dt>
        <dd>{pickedBy ?? row.assigneeName ?? "Nobody yet"}</dd>
        <dt>Priority</dt>
        <dd>{REQUEST_PRIORITY_LABELS[row.priority ?? "none"]}</dd>
        <dt>Project</dt>
        <dd>{row.projectName ?? "No Project"}</dd>
        <dt>Type</dt>
        <dd>{row.requestType ? REQUEST_TYPE_LABELS[row.requestType] : "Not set"}</dd>
        <dt>Filed</dt>
        <dd>
          {new Date(row.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
        </dd>
      </dl>
      {(original || followUps.length > 0) && (
        <section className={styles.panelBlock} aria-label="Follow-ups">
          <h3 className={styles.blockTitle}>{original ? "Follows up" : "Follow-ups"}</h3>
          <ul className={styles.history}>
            {(original ? [original] : followUps).map((other) => (
              <li key={other.id}>
                <button type="button" className={styles.historyRow} onClick={() => jump(other.id)}>
                  <span className={styles.historyTitle}>{other.title}</span>
                  <span className={styles.muted}>{codeOf(other)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className={styles.panelBlock} aria-label={`Other Requests from ${requester}`}>
        <h3 className={styles.blockTitle}>Other Requests from {requester.split(" ")[0]}</h3>
        {theirs.length ? (
          <ul className={styles.history}>
            {theirs.map((other) => (
              <li key={other.id}>
                <button type="button" className={styles.historyRow} onClick={() => jump(other.id)}>
                  <span className={styles.historyTitle}>{other.title}</span>
                  <span className={styles.muted}>
                    {codeOf(other)}, {when(other.createdAt)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.muted}>This is their first Request.</p>
        )}
      </section>
    </aside>
  );
}
