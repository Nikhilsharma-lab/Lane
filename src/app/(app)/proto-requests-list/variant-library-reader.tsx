"use client";
// PROTOTYPE (#597), throwaway. Library's reader: crumb bar, large title, byline, the problem as a lede, the Request's
// sections, and "On this page" with details beside it (Arc Pro Help center's reader and article panel).
import { useEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { ArrowLeft, Check, Clock, Copy } from "lucide-react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { StatusGlyph } from "@/components/requests/status-glyph";
import { ProjectMarker } from "@/components/projects/project-marker";
import { REQUEST_PRIORITY_LABELS, REQUEST_TYPE_LABELS } from "@/lib/request-constants";
import { goalLine, problemOf, useDetail, when, type Detail, type Item, type ProtoProps } from "./shared";
import styles from "./variant-library.module.css";

const SECTIONS = [
  ["problem", "The problem"],
  ["change", "What should change"],
  ["people", "Who it affects"],
  ["evidence", "What we’ve seen"],
  ["unknowns", "What we don’t know yet"],
  ["goal", "Goal"],
  ["files", "Files and links"],
  ["comments", "Comments"],
] as const;

function sectionText(detail: Detail, id: (typeof SECTIONS)[number][0]): string | null {
  const r = detail.request;
  if (id === "problem") return problemOf(detail) || null;
  if (id === "change") return r.desiredChange || null;
  if (id === "people") return r.affectedPeople || null;
  if (id === "evidence") return r.observedEvidence || null;
  if (id === "unknowns") return r.uncertainty || null;
  if (id === "goal") return goalLine(detail);
  return null;
}

export function Reader({
  orgId,
  item,
  onBack,
  nextId,
  onProject,
}: ProtoProps & { item: Item | null; onBack: () => void; nextId?: string; onProject: (id: string | null) => void }) {
  const state = useDetail(orgId, item?.row.id ?? null, nextId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string>("problem");
  const [copied, setCopied] = useState(false);
  useEffect(() => scrollRef.current?.scrollTo({ top: 0 }), [item?.row.id]);
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || state.status !== "ready") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const top = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive((top.target as HTMLElement).dataset.section!);
      },
      { root, rootMargin: "0px 0px -70% 0px" },
    );
    root.querySelectorAll("[data-section]").forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [state.status, item?.row.id]);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);
  if (!item)
    return (
      <div className={styles.readerPane}>
        <p className={styles.readerEmpty}>Pick a Request to read it here.</p>
      </div>
    );
  const { row, journey } = item;
  const detail = state.status === "ready" ? state.detail : null;
  const present = detail
    ? SECTIONS.filter(([id]) =>
        id === "files"
          ? detail.attachments.length > 0 || Boolean(detail.request.usefulLink)
          : id === "comments"
            ? true
            : sectionText(detail, id),
      )
    : [];
  const jump = (id: string) =>
    scrollRef.current?.querySelector(`[data-section="${id}"]`)?.scrollIntoView({ block: "start" });

  return (
    <div className={styles.readerPane}>
      <div className={styles.readerBar}>
        <Button variant="ghost" size="sm" className={styles.back} aria-label="Back to Requests" onClick={onBack}>
          <ArrowLeft strokeWidth={1.75} aria-hidden="true" />
        </Button>
        <button
          type="button"
          className={styles.crumbChip}
          onClick={() => onProject(row.projectId ?? null)}
          title={`Show ${row.projectName ?? "No Project"}`}
        >
          <ProjectMarker projectId={row.projectId} />
          <span className={styles.ellipsis}>{row.projectName ?? "No Project"}</span>
        </button>
        <span className={styles.statusTag}>
          <StatusGlyph status={journey.status} />
          {journey.label}
        </span>
        <span className={styles.spacer} />
        <Button
          variant="ghost"
          size="sm"
          aria-label={copied ? "Link copied" : "Copy link"}
          onClick={() => {
            void navigator.clipboard?.writeText(`${location.origin}/requests/${row.id}`).catch(() => undefined);
            setCopied(true);
          }}
        >
          {copied ? <Check strokeWidth={1.75} aria-hidden="true" /> : <Copy strokeWidth={1.75} aria-hidden="true" />}
        </Button>
        <Link href={`/requests/${row.id}`} className={styles.openLink}>
          Open Request
        </Link>
      </div>
      <div className={styles.readerBody}>
        <div ref={scrollRef} className={styles.readerScroll}>
          <article className={styles.article}>
            <p className={styles.code}>{item.code}</p>
            <h2 className={styles.title}>{row.title}</h2>
            <p className={styles.byline}>
              <span className={styles.inline}>
                <Avatar name={row.creatorName ?? "Former member"} size="sm" aria-hidden="true" />
                {row.creatorName ?? "Former member"}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Filed{" "}
                {new Date(row.createdAt).toLocaleDateString("en-GB", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </span>
              <span aria-hidden="true">·</span>
              <span className={styles.inline}>
                <Clock strokeWidth={1.75} aria-hidden="true" />
                {row.assigneeName ? `Picked up by ${row.assigneeName}` : "Not picked up"}
              </span>
            </p>
            {state.status === "loading" && <p className={styles.muted}>Loading the Request…</p>}
            {state.status === "error" && <p className={styles.muted}>{state.message}</p>}
            {detail &&
              present.map(([id, heading]) => (
                <section key={id} className={styles.section} data-section={id} aria-labelledby={`sec-${id}`}>
                  {id === "problem" ? (
                    <>
                      <h3 id={`sec-${id}`} className={styles.srOnly}>
                        {heading}
                      </h3>
                      <p className={styles.lede}>{sectionText(detail, id)}</p>
                    </>
                  ) : (
                    <>
                      <h3 id={`sec-${id}`} className={styles.sectionHead}>
                        {heading}
                      </h3>
                      {id === "files" ? (
                        <ul className={styles.files}>
                          {detail.attachments.map((file) => (
                            <li key={file.id}>{file.fileName}</li>
                          ))}
                          {detail.request.usefulLink && (
                            <li>
                              <a href={detail.request.usefulLink} target="_blank" rel="noreferrer">
                                {detail.request.usefulLink}
                              </a>
                            </li>
                          )}
                        </ul>
                      ) : id === "comments" ? (
                        detail.comments.length === 0 ? (
                          <p className={styles.muted}>No comments yet. Comment on the Request page.</p>
                        ) : (
                          <ol className={styles.comments}>
                            {detail.comments.map((comment) => (
                              <li key={comment.id}>
                                <p className={styles.commentHead}>
                                  <span className={styles.commentName}>{comment.authorName ?? "Former member"}</span>
                                  <span className={styles.muted}>{when(comment.createdAt)}</span>
                                </p>
                                <p className={styles.prose}>{comment.body}</p>
                              </li>
                            ))}
                          </ol>
                        )
                      ) : (
                        <p className={styles.prose}>{sectionText(detail, id)}</p>
                      )}
                    </>
                  )}
                </section>
              ))}
          </article>
        </div>
        <aside className={styles.panel} aria-label="About this Request">
          {present.length > 1 && (
            <section className={styles.panelSection}>
              <h3 className={styles.panelTitle}>On this page</h3>
              <ul className={styles.toc}>
                {present.map(([id, heading]) => (
                  <li key={id}>
                    <button
                      type="button"
                      aria-current={active === id ? "location" : undefined}
                      onClick={() => jump(id)}
                    >
                      {heading}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section className={styles.panelSection}>
            <h3 className={styles.panelTitle}>Details</h3>
            <dl className={styles.facts}>
              <dt>Priority</dt>
              <dd>{REQUEST_PRIORITY_LABELS[row.priority ?? "none"]}</dd>
              <dt>Type</dt>
              <dd>{row.requestType ? REQUEST_TYPE_LABELS[row.requestType] : "Not set"}</dd>
              <dt>Picked up by</dt>
              <dd>{row.assigneeName ?? "Nobody yet"}</dd>
              {item.followUpOf && (
                <>
                  <dt>Follows up</dt>
                  <dd>{item.followUpOf}</dd>
                </>
              )}
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
