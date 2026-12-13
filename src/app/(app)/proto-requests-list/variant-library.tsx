"use client";
// PROTOTYPE (#597), throwaway. Direction 3, "Library", after Arc Pro's Help center: the list is a library you search
// and browse, grouped by status or by Project like collections, and the preview is a reading layout (crumb bar, large
// title, byline, a lede, sections) with "On this page" and details beside it. Axis: finding and reading.
import { useState } from "react";
import { Check, Layers } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { SearchField } from "@/components/arc/search-field/search-field";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { PageStrip } from "@/components/shell/page-strip";
import { StatusGlyph } from "@/components/requests/status-glyph";
import { PriorityGlyph } from "@/components/requests/row-presentation";
import { ProjectMarker } from "@/components/projects/project-marker";
import { REQUEST_PRIORITY_LABELS } from "@/lib/request-constants";
import {
  JOURNEY,
  STATUS_VIEWS,
  rowFocus,
  statusWords,
  useDetail,
  useListKeys,
  useProtoList,
  when,
  type Item,
  type ProtoProps,
} from "./shared";
import styles from "./variant-library.module.css";
import { Reader } from "./variant-library-reader";

function Highlight({ text, query }: { text: string; query: string }) {
  const words = query.trim();
  const at = words ? text.toLowerCase().indexOf(words.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className={styles.mark}>{text.slice(at, at + words.length)}</mark>
      {text.slice(at + words.length)}
    </>
  );
}

export function LibraryVariant(props: ProtoProps) {
  const list = useProtoList(props);
  const [grouping, setGrouping] = useState<"status" | "project">("status");
  const [reading, setReading] = useState(false);
  const groups =
    grouping === "status"
      ? JOURNEY.map(({ status, label }) => ({
          id: status,
          name: label,
          icon: <StatusGlyph status={status} />,
          rows: list.visibleRows.filter((row) =>
            list.items.some((item) => item.row.id === row.id && item.journey.status === status),
          ),
        }))
      : [
          ...list.projects.map((p) => ({
            id: p.id,
            name: p.name,
            icon: <ProjectMarker projectId={p.id} />,
            rows: list.visibleRows.filter((row) => row.projectId === p.id),
          })),
          {
            id: "none",
            name: "No Project",
            icon: <ProjectMarker projectId={null} />,
            rows: list.visibleRows.filter((row) => !row.projectId),
          },
        ];
  const shown = groups
    .filter((group) => group.rows.length)
    .map((group) => ({ ...group, items: list.itemsFor(group.rows) }));
  const flat = shown.flatMap((group) => group.items);
  const keys = useListKeys(list, flat, { onEscape: () => setReading(false) });
  const index = flat.findIndex((item) => item.key === list.selected?.key);

  return (
    <div className={styles.root} data-preview-table>
      <PageStrip
        title={list.openView?.name ?? "Requests"}
        heading
        tools={
          <DropdownMenu
            label={list.openView?.name ?? "Views"}
            icon={<Layers strokeWidth={1.75} />}
            items={[
              { label: "All Requests", onSelect: () => list.applyView(null) },
              ...list.savedViews.map((view) => ({
                label: view.name,
                icon: list.openView?.id === view.id ? <Check strokeWidth={1.75} /> : undefined,
                onSelect: () => list.applyView(view),
              })),
            ]}
          />
        }
      />
      <div className={styles.split} data-reading={reading || undefined}>
        <div className={styles.listPane}>
          <div className={styles.searchBar}>
            <SearchField
              label="Search Requests"
              hideLabel
              placeholder="Search by title, LAN code, Requester or Project"
              value={list.query}
              onValueChange={list.setQuery}
            />
            <div className={styles.listTools}>
              <SegmentedControl
                label="Group by"
                value={grouping}
                onValueChange={(value) => setGrouping(value as "status" | "project")}
                options={[
                  { value: "status", label: "Status" },
                  { value: "project", label: "Project" },
                ]}
              />
              <DropdownMenu
                label={statusWords(list.status)}
                items={STATUS_VIEWS.map((view) => ({
                  label: `${statusWords(view)} (${list.counts[view]})`,
                  icon: list.status === view ? <Check strokeWidth={1.75} /> : undefined,
                  onSelect: () => list.setStatus(view),
                }))}
              />
              {grouping === "status" && (
                <DropdownMenu
                  label={
                    list.project === "all"
                      ? "Any Project"
                      : list.project === "none"
                        ? "No Project"
                        : (list.projects.find((p) => p.id === list.project)?.name ?? "Project")
                  }
                  items={[
                    { label: "Any Project", onSelect: () => list.setProject("all") },
                    { label: "No Project", onSelect: () => list.setProject("none") },
                    ...list.projects.map((p) => ({ label: p.name, onSelect: () => list.setProject(p.id) })),
                  ]}
                />
              )}
            </div>
            {list.query && (
              <p className={styles.resultCount} role="status">
                {list.visibleRows.length} {list.visibleRows.length === 1 ? "Request matches" : "Requests match"}
              </p>
            )}
          </div>
          <div ref={keys.setContainer} className={styles.listScroll} data-proto-list onKeyDown={keys.onKeyDown}>
            {shown.map((group) => (
              <section key={group.id} className={styles.group} aria-labelledby={`lib-${group.id}`}>
                <h3 id={`lib-${group.id}`} className={styles.groupHead}>
                  {group.icon}
                  {group.name}
                  <span className={styles.groupCount}>{group.rows.length}</span>
                </h3>
                <ul role="listbox" aria-labelledby={`lib-${group.id}`} className={styles.rows}>
                  {group.items.map((item) => (
                    <li
                      key={item.key}
                      role="option"
                      className={styles.row}
                      data-depth={item.depth || undefined}
                      style={{ "--depth": item.depth } as React.CSSProperties}
                      aria-expanded={item.followUps ? !item.folded : undefined}
                      {...rowFocus(list, item)}
                      onClick={(event) => (list.setSelectedKey(item.key), event.detail > 0 && setReading(true))}
                    >
                      <span className={styles.rowMain}>
                        <span className={styles.rowTitle}>
                          <Highlight text={item.row.title} query={list.query} />
                        </span>
                        <span className={styles.rowMeta}>
                          <span>
                            <Highlight text={item.code} query={list.query} />
                          </span>
                          <span aria-hidden="true">·</span>
                          {grouping === "project" && (
                            <>
                              <span className={styles.inline}>
                                <StatusGlyph status={item.journey.status} />
                                {item.journey.label}
                              </span>
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span>
                            <Highlight text={item.row.creatorName ?? "Former member"} query={list.query} />
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{when(item.row.createdAt)}</span>
                        </span>
                        {(item.followUpOf || item.followUps > 0 || item.blocked) && (
                          <span className={styles.rowPills}>
                            {item.followUpOf && <Badge size="sm">Follow-up of {item.followUpOf}</Badge>}
                            {item.followUps > 0 && (
                              <Badge size="sm">
                                {item.followUps} {item.followUps === 1 ? "follow-up" : "follow-ups"}
                              </Badge>
                            )}
                            {item.blocked && (
                              <Badge size="sm" tone="warning">
                                {item.blocked}
                              </Badge>
                            )}
                          </span>
                        )}
                      </span>
                      <span className={styles.rowSide}>
                        {item.row.priority && item.row.priority !== "none" && (
                          <span title={REQUEST_PRIORITY_LABELS[item.row.priority]}>
                            <PriorityGlyph priority={item.row.priority} />
                          </span>
                        )}
                        {item.row.assigneeName && (
                          <Avatar
                            name={item.row.assigneeName}
                            size="sm"
                            aria-label={`Picked up by ${item.row.assigneeName}`}
                          />
                        )}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            {shown.length === 0 && (
              <div className={styles.empty}>
                <p className={styles.emptyTitle}>
                  {list.query ? `Nothing matches “${list.query.trim()}”` : "No Requests here"}
                </p>
                <p className={styles.muted}>Try a title word, a LAN code or a Requester’s name.</p>
                <Button variant="secondary" size="sm" onClick={() => list.applyView(null)}>
                  Show all Requests
                </Button>
              </div>
            )}
          </div>
        </div>
        <Reader
          {...props}
          item={list.selected}
          onBack={() => setReading(false)}
          nextId={flat[index + 1]?.row.id}
          onProject={(id) => (setGrouping("status"), list.setProject(id ?? "none"))}
        />
      </div>
    </div>
  );
}
