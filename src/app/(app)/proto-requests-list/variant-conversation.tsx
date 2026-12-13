"use client";
// PROTOTYPE (#597), throwaway. Direction 2, "Conversation", after Arc Pro's Support conversation: the Request is a
// thread. The Requester's filing is the first message, comments follow it in one reading column, and a composer sits at
// the foot that takes dropped files. The list is narrow and grouped by Lane's statuses. Axis: talking it through.
import { useRef, useState, type DragEvent } from "react";
import Link from "@/components/link";
import { ArrowLeft, ChevronDown, ChevronRight, FileText, Folder, Layers, Paperclip, X } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { ShortcutKbd } from "@/components/arc/shortcut-recorder/shortcut-recorder";
import { PageStrip } from "@/components/shell/page-strip";
import { StatusGlyph } from "@/components/requests/status-glyph";
import { PriorityGlyph } from "@/components/requests/row-presentation";
import { ProjectMarker } from "@/components/projects/project-marker";
import { REQUEST_PRIORITY_LABELS } from "@/lib/request-constants";
import type { JourneyStatus } from "@/lib/request-journey";
import {
  JOURNEY,
  goalLine,
  problemOf,
  rowFocus,
  useDetail,
  useListKeys,
  useProtoList,
  useStubs,
  when,
  type Item,
  type ProtoProps,
} from "./shared";
import styles from "./variant-conversation.module.css";

export function ConversationVariant(props: ProtoProps) {
  const list = useProtoList(props);
  const stubs = useStubs();
  const [reading, setReading] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<JourneyStatus>>(() => new Set(["closed"]));
  const groups = JOURNEY.map(({ status, label }) => {
    const rows = list.visibleRows.filter(
      (row) => list.items.find((item) => item.row.id === row.id)?.journey.status === status,
    );
    return { status, label, items: collapsed.has(status) ? [] : list.itemsFor(rows), count: rows.length };
  }).filter((group) => group.count > 0);
  const flat = groups.flatMap((group) => group.items);
  const keys = useListKeys(list, flat, { onEscape: () => setReading(false) });
  const index = flat.findIndex((item) => item.key === list.selected?.key);
  const toggleGroup = (status: JourneyStatus) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });

  return (
    <div className={styles.root} data-preview-table>
      <PageStrip
        title={list.openView?.name ?? "Requests"}
        heading
        tools={
          <>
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
            <DropdownMenu
              label={list.openView?.name ?? "Views"}
              icon={<Layers strokeWidth={1.75} />}
              items={[
                { label: "All Requests", onSelect: () => list.applyView(null) },
                ...list.savedViews.map((view) => ({ label: view.name, onSelect: () => list.applyView(view) })),
              ]}
            />
          </>
        }
      />
      <div className={styles.page} data-reading={reading || undefined}>
        <nav
          ref={keys.setContainer}
          className={styles.list}
          aria-label="Requests"
          data-proto-list
          onKeyDown={keys.onKeyDown}
        >
          {groups.map((group) => (
            <section key={group.status} className={styles.group} aria-label={group.label}>
              <button
                type="button"
                className={styles.groupHead}
                aria-expanded={!collapsed.has(group.status)}
                onClick={() => toggleGroup(group.status)}
              >
                {collapsed.has(group.status) ? (
                  <ChevronRight strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ChevronDown strokeWidth={1.75} aria-hidden="true" />
                )}
                <StatusGlyph status={group.status} />
                {group.label}
                <span className={styles.groupCount}>{group.count}</span>
              </button>
              <ul className={styles.rows} role="listbox" aria-label={group.label}>
                {group.items.map((item) => (
                  <li
                    key={item.key}
                    role="option"
                    className={styles.row}
                    data-active={item.key === list.selected?.key || undefined}
                    data-depth={item.depth || undefined}
                    style={{ "--depth": item.depth } as React.CSSProperties}
                    aria-expanded={item.followUps ? !item.folded : undefined}
                    {...rowFocus(list, item)}
                    onClick={(event) => (list.setSelectedKey(item.key), event.detail > 0 && setReading(true))}
                  >
                    <Avatar name={item.row.creatorName ?? "Former member"} size="sm" aria-hidden="true" />
                    <span className={styles.rowTitle}>{item.row.title}</span>
                    <span className={styles.rowCode}>{item.code}</span>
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
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {groups.length === 0 && <p className={styles.muted}>No Requests match these filters.</p>}
        </nav>
        <Thread
          {...props}
          item={list.selected}
          stubs={stubs}
          onBack={() => setReading(false)}
          nextId={flat[index + 1]?.row.id}
        />
      </div>
    </div>
  );
}

function Thread({
  orgId,
  viewerName,
  role,
  item,
  stubs,
  onBack,
  nextId,
}: ProtoProps & { item: Item | null; stubs: ReturnType<typeof useStubs>; onBack: () => void; nextId?: string }) {
  const state = useDetail(orgId, item?.row.id ?? null, nextId);
  const [draft, setDraft] = useState("");
  const [files, setFiles] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const depth = useRef(0);
  const fileRef = useRef<HTMLInputElement>(null);
  if (!item)
    return (
      <section className={styles.thread}>
        <p className={styles.muted}>No Request open.</p>
      </section>
    );
  const { row, journey } = item;
  const requester = row.creatorName ?? "Former member";
  const detail = state.status === "ready" ? state.detail : null;
  const comments = [
    ...(detail?.comments ?? []).map((c) => ({ ...c, files: [] as string[], local: false })),
    ...(stubs.comments[row.id] ?? []).map((c) => ({ ...c, local: true })),
  ];
  const canComment = role !== "viewer";
  const closed = journey.status === "closed";
  const send = () => {
    if (!draft.trim() && !files.length) return;
    stubs.addComment(row.id, { body: draft.trim(), authorName: viewerName, files });
    setDraft("");
    setFiles([]);
  };
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  const drop =
    canComment && !closed
      ? {
          onDragEnter: (event: DragEvent) => {
            if (hasFiles(event)) {
              depth.current += 1;
              setDragging(true);
            }
          },
          onDragOver: (event: DragEvent) => {
            if (hasFiles(event)) {
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
            }
          },
          onDragLeave: () => {
            depth.current = Math.max(0, depth.current - 1);
            if (!depth.current) setDragging(false);
          },
          onDrop: (event: DragEvent) => {
            event.preventDefault();
            depth.current = 0;
            setDragging(false);
            setFiles((current) => [...current, ...[...event.dataTransfer.files].map((file) => file.name)]);
          },
        }
      : {};

  return (
    <section className={styles.thread} aria-label={`${item.code} ${row.title}`} {...drop}>
      <div className={styles.scroller}>
        <div className={styles.column}>
          <Button variant="ghost" size="sm" className={styles.back} onClick={onBack}>
            <ArrowLeft strokeWidth={1.75} aria-hidden="true" />
            Requests
          </Button>
          <header className={styles.intro}>
            <h2 className={styles.subject}>{row.title}</h2>
            <p className={styles.introMeta}>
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
              {row.projectId && (
                <span className={styles.metaItem}>
                  <ProjectMarker projectId={row.projectId} />
                  {row.projectName}
                </span>
              )}
              <span>
                {(stubs.pickedUp[row.id] ?? row.assigneeName)
                  ? `Picked up by ${stubs.pickedUp[row.id] ?? row.assigneeName}`
                  : "Not picked up"}
              </span>
              <Link href={`/requests/${row.id}`} className={styles.link}>
                Open Request
              </Link>
            </p>
          </header>
          <ol className={styles.messages} aria-label="Conversation">
            <li className={styles.message}>
              <Avatar name={requester} size="sm" aria-hidden="true" />
              <div className={styles.messageBody}>
                <p className={styles.messageMeta}>
                  <span className={styles.author}>{requester}</span>
                  <span className={styles.muted}>filed this {when(row.createdAt)}</span>
                </p>
                {state.status === "loading" && (
                  <p className={styles.bubble} data-loading>
                    Loading the Request…
                  </p>
                )}
                {state.status === "error" && <p className={styles.bubble}>{state.message}</p>}
                {detail && (
                  <>
                    <p className={styles.bubble}>{problemOf(detail) || "No description."}</p>
                    <div className={styles.card}>
                      <span className={styles.cardLabel}>Goal</span>
                      <span>{goalLine(detail)}</span>
                    </div>
                    {detail.attachments.map((file) => (
                      <div key={file.id} className={styles.fileCard}>
                        <FileText strokeWidth={1.75} aria-hidden="true" />
                        <span className={styles.truncate}>{file.fileName}</span>
                      </div>
                    ))}
                  </>
                )}
              </div>
            </li>
            {(stubs.pickedUp[row.id] ?? row.assigneeName) && (
              <li className={styles.event}>
                <span>Picked up by {stubs.pickedUp[row.id] ?? row.assigneeName}</span>
              </li>
            )}
            {comments.map((comment, at) => {
              const grouped = at > 0 && comments[at - 1].authorName === comment.authorName;
              return (
                <li key={comment.id} className={styles.message} data-grouped={grouped || undefined}>
                  {grouped ? (
                    <span />
                  ) : (
                    <Avatar name={comment.authorName ?? "Former member"} size="sm" aria-hidden="true" />
                  )}
                  <div className={styles.messageBody}>
                    {!grouped && (
                      <p className={styles.messageMeta}>
                        <span className={styles.author}>{comment.authorName ?? "Former member"}</span>
                        <span className={styles.muted}>{when(comment.createdAt)}</span>
                      </p>
                    )}
                    {comment.body && <p className={styles.bubble}>{comment.body}</p>}
                    {comment.files.map((name) => (
                      <div key={name} className={styles.fileCard}>
                        <FileText strokeWidth={1.75} aria-hidden="true" />
                        <span className={styles.truncate}>{name}</span>
                      </div>
                    ))}
                    {comment.local && (
                      <span className={styles.muted}>Only in this tab. The prototype saves nothing.</span>
                    )}
                  </div>
                </li>
              );
            })}
            {journey.status === "measuring" && (
              <li className={styles.event}>
                <span>Released. Measuring the result</span>
              </li>
            )}
            {closed && (
              <li className={styles.event}>
                <span>{journey.label}</span>
              </li>
            )}
          </ol>
        </div>
      </div>
      <div className={styles.composerSlot}>
        {closed ? (
          <p className={styles.notice}>This Request is closed. Comments stay readable; closed Requests never reopen.</p>
        ) : !canComment ? (
          <p className={styles.notice}>Viewers read the conversation. Ask an Admin to change your role to comment.</p>
        ) : (
          <div className={styles.composer} data-dragging={dragging || undefined}>
            <label className={styles.srOnly} htmlFor={`comment-${row.id}`}>
              Comment on {item.code}
            </label>
            <textarea
              id={`comment-${row.id}`}
              className={styles.field}
              rows={2}
              value={draft}
              placeholder={`Comment on ${item.code}`}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  send();
                }
                if (event.key === "Escape") {
                  event.preventDefault();
                  event.currentTarget.blur();
                }
              }}
            />
            {files.length > 0 && (
              <div className={styles.chips}>
                {files.map((name, at) => (
                  <span key={`${name}-${at}`} className={styles.chip}>
                    <Paperclip strokeWidth={1.75} aria-hidden="true" />
                    <span className={styles.truncate}>{name}</span>
                    <button
                      type="button"
                      className={styles.chipRemove}
                      aria-label={`Remove ${name}`}
                      onClick={() => setFiles(files.filter((_, i) => i !== at))}
                    >
                      <X strokeWidth={2} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <div className={styles.composerBar}>
              <Tooltip content="Attach files">
                <Button variant="ghost" size="sm" aria-label="Attach files" onClick={() => fileRef.current?.click()}>
                  <Paperclip strokeWidth={1.75} aria-hidden="true" />
                </Button>
              </Tooltip>
              <input
                ref={fileRef}
                type="file"
                multiple
                className={styles.srOnly}
                tabIndex={-1}
                aria-hidden="true"
                onChange={(event) =>
                  setFiles((current) => [...current, ...[...(event.target.files ?? [])].map((file) => file.name)])
                }
              />
              <span className={styles.hint}>Files stay private to this workspace</span>
              <ShortcutKbd size="sm" aria-hidden="true">
                ⌘↵
              </ShortcutKbd>
              <Button variant="primary" size="sm" disabled={!draft.trim() && !files.length} onClick={send}>
                Comment
              </Button>
            </div>
            <div className={styles.dropHint} aria-hidden="true">
              <Paperclip strokeWidth={1.75} />
              Drop to attach to your comment
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
