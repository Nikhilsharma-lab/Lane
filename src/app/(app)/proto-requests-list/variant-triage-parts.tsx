"use client";
// PROTOTYPE (#597), throwaway. Triage's rows, its side panel and the remembered pane choice, split out of
// variant-triage.tsx for the token budget.
import { useSyncExternalStore } from "react";
import { ChevronDown, ChevronUp, CircleDashed } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Badge } from "@/components/arc/badge/badge";
import { StatusGlyph } from "@/components/requests/status-glyph";
import { PriorityGlyph } from "@/components/requests/row-presentation";
import { ProjectMarker } from "@/components/projects/project-marker";
import { REQUEST_PRIORITY_LABELS, REQUEST_TYPE_LABELS } from "@/lib/request-constants";
import { codeOf, rowFocus, when, type Item, type useProtoList } from "./shared";
import styles from "./variant-triage.module.css";

type List = ReturnType<typeof useProtoList>;

// Which panes are open, remembered in this browser: "11" is preview and side panel both open.
const PANES_KEY = "proto-597-triage-panes";
const paneListeners = new Set<() => void>();
const subscribePanes = (listener: () => void) => {
  paneListeners.add(listener);
  return () => {
    paneListeners.delete(listener);
  };
};
export function usePanes() {
  const raw = useSyncExternalStore(
    subscribePanes,
    () => localStorage.getItem(PANES_KEY) ?? "11",
    () => "11",
  );
  const preview = raw[0] !== "0";
  const panel = raw[1] !== "0";
  const set = (next: { preview?: boolean; panel?: boolean }) => {
    localStorage.setItem(PANES_KEY, `${Number(next.preview ?? preview)}${Number(next.panel ?? panel)}`);
    for (const listener of paneListeners) listener();
  };
  return { preview, panel, set };
}

// Below 900px Triage shows one pane at a time, so the preview can't be folded away there.
const DESKTOP = "(min-width: 900px)";
export function useDesktop() {
  return useSyncExternalStore(
    (listener) => {
      const query = matchMedia(DESKTOP);
      query.addEventListener("change", listener);
      return () => query.removeEventListener("change", listener);
    },
    () => matchMedia(DESKTOP).matches,
    () => true,
  );
}

type RowProps = { item: Item; list: List; onOpen: () => void; checked: boolean; pickedBy?: string };

const rowState = ({ item, list, checked }: RowProps) => ({
  "data-active": item.key === list.selected?.key || undefined,
  "data-checked": checked || undefined,
  "data-depth": item.depth || undefined,
  style: { "--depth": item.depth } as React.CSSProperties,
  "aria-label": `${item.code}, ${item.row.title}, ${item.journey.label}${checked ? ", selected" : ""}`,
  "aria-expanded": item.followUps ? !item.folded : undefined,
  ...rowFocus(list, item),
});

function Pills({ item, list }: { item: Item; list: List }) {
  return (
    <>
      {item.followUpOf && <Badge size="sm">Follow-up of {item.followUpOf}</Badge>}
      {item.followUps > 0 && (
        <button
          type="button"
          tabIndex={-1}
          className={styles.foldPill}
          onClick={(event) => {
            event.stopPropagation();
            list.toggleFold(item.key);
          }}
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
    </>
  );
}

function Owner({ name }: { name?: string | null }) {
  return (
    <span className={styles.rowOwner} title={name ? `Picked up by ${name}` : "Nobody has picked it up"}>
      {name ? (
        <Avatar name={name} size="sm" aria-hidden="true" />
      ) : (
        <CircleDashed strokeWidth={1.75} className={styles.nobody} aria-hidden="true" />
      )}
    </span>
  );
}

export function TriageRow(props: RowProps) {
  const { item, list, onOpen, pickedBy } = props;
  const { row } = item;
  return (
    <div
      className={styles.row}
      role="option"
      {...rowState(props)}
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
          <Pills item={item} list={list} />
          <Owner name={pickedBy ?? row.assigneeName} />
        </span>
      </span>
    </div>
  );
}

/** With the preview folded away the list has the full width, so each Request fits on one line. */
export function WideRow(props: RowProps) {
  const { item, list, onOpen, pickedBy } = props;
  const { row } = item;
  return (
    <div
      className={`${styles.row} ${styles.wide}`}
      role="option"
      {...rowState(props)}
      onClick={(event) => {
        list.setSelectedKey(item.key);
        if (event.detail > 0) onOpen();
      }}
    >
      <span className={styles.glyph} title={REQUEST_PRIORITY_LABELS[row.priority ?? "none"]}>
        {row.priority && row.priority !== "none" && <PriorityGlyph priority={row.priority} />}
      </span>
      <span className={styles.rowCode}>{item.code}</span>
      <span className={styles.glyph} title={item.journey.label}>
        <StatusGlyph status={item.journey.status} />
      </span>
      <span className={styles.wideTitle}>{row.title}</span>
      <span className={styles.widePills}>
        <Pills item={item} list={list} />
      </span>
      <span className={`${styles.metaText} ${styles.wideProject}`}>
        {row.projectId && (
          <>
            <ProjectMarker projectId={row.projectId} />
            <span className={styles.ellipsis}>{row.projectName}</span>
          </>
        )}
      </span>
      <span className={`${styles.metaText} ${styles.wideRequester}`}>
        <span className={styles.ellipsis}>{row.creatorName ?? "Former member"}</span>
      </span>
      <Owner name={pickedBy ?? row.assigneeName} />
      <span className={styles.rowTime}>{when(row.createdAt)}</span>
    </div>
  );
}

export function ContextPanel({ item, list, pickedBy }: { item: Item; list: List; pickedBy?: string }) {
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
