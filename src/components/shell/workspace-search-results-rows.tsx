"use client";
// Adapted from licensed Arc Pro search-results (https://uiarc.dev).
// Arc Pro source is licensed for Lane, not for redistribution outside this app.

import { Fragment, memo, useLayoutEffect, useRef, useState } from "react";
import Link from "@/components/link";
import { isSameTabRequestLink } from "@/components/requests/request-navigation";
import { m } from "motion/react";
import { Link2 } from "lucide-react";
import { Badge } from "@/components/arc/badge/badge";
import buttonStyles from "@/components/arc/button/button.module.css";
import { motionTokens } from "@/components/arc/lib/motion-tokens";
import { Tooltip } from "@/components/arc/tooltip/tooltip";
import { CopyButton } from "@/components/requests/copy-button";
import { LocalTime } from "@/components/requests/local-time";
import { RequestLabels } from "@/components/requests/request-labels";
import { ProjectMarker } from "@/components/projects/project-marker";
import { statusOf } from "@/components/requests/tasks/statuses";
import styles from "./workspace-search-pane.module.css";
import { codeOf, hrefOf, nameOf, resultStatus, snippetOf, titleOf, type Match } from "./workspace-search-results-model";

function Highlight({ text, pattern }: { text: string; pattern: RegExp | null }) {
  if (!pattern) return text;
  return (
    <>
      {text.split(pattern).map((part, index) =>
        index % 2 ? (
          <mark key={index} className={styles.mark}>
            {part}
          </mark>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}

const Preview = memo(function Preview({
  result,
  pattern,
  timeZone,
  onNavigate,
}: {
  result: Match;
  pattern: RegExp | null;
  timeZone?: string;
  onNavigate?: (href: string) => void;
}) {
  const item = result.item;
  const status = result.kind === "request" ? resultStatus(result.item) : null;
  const snippet = snippetOf(result);
  return (
    <article className={styles.previewCard} aria-label={`Preview of ${titleOf(result)}`}>
      <div className={styles.previewHead}>
        <Lead result={result} />
        <div>
          <h2 className={styles.previewTitle}>
            <Highlight text={titleOf(result)} pattern={pattern} />
          </h2>
          <p className={styles.previewMeta}>{result.kind === "request" ? (codeOf(result) ?? "Request") : "Project"}</p>
        </div>
      </div>
      <div className={styles.previewBody}>
        {snippet ? (
          <p>
            <Highlight text={snippet} pattern={pattern} />
          </p>
        ) : null}
      </div>
      <dl className={styles.facts}>
        {status ? (
          <div>
            <dt>Status</dt>
            <dd>
              <Badge tone={status.tone} size="sm">
                {status.label}
              </Badge>
            </dd>
          </div>
        ) : null}
        {result.kind === "request" ? (
          <>
            <div>
              <dt>Project</dt>
              <dd>{result.item.projectName ?? "No Project"}</dd>
            </div>
            <div>
              <dt>Labels</dt>
              <dd>
                <RequestLabels request={result.item} />
              </dd>
            </div>
          </>
        ) : null}
        {item.createdAt ? (
          <div>
            <dt>Created</dt>
            <dd>
              <LocalTime iso={item.createdAt} timeZone={timeZone} time />
            </dd>
          </div>
        ) : null}
      </dl>
      <div className={styles.previewActions}>
        <Link
          href={hrefOf(result)}
          className={`${buttonStyles.button} ${buttonStyles.primary} ${buttonStyles.sm}`}
          onClick={(event) => {
            if (onNavigate && isSameTabRequestLink(event)) {
              event.preventDefault();
              onNavigate(hrefOf(result));
            }
          }}
        >
          Open {result.kind === "request" ? "Request" : "Project"}
        </Link>
        <CopyButton
          label="Copy link"
          copied="Link copied."
          value={() => new URL(hrefOf(result), window.location.origin).href}
          icon={<Link2 aria-hidden="true" />}
        />
      </div>
    </article>
  );
});

function Lead({ result }: { result: Match }) {
  if (result.kind === "project")
    return (
      <span className={styles.lead}>
        <ProjectMarker projectId={result.item.id} />
      </span>
    );
  const Icon = statusOf(result.item.status).icon;
  return <Icon className={styles.lead} data-status={result.item.status} aria-hidden="true" />;
}

type RowProps = {
  result: Match;
  optionId: string;
  pattern: RegExp | null;
  selected: boolean;
  reduced: boolean;
  timeZone?: string;
  onPick: (result: Match) => void;
};

/**
 * Plan item 2.8: a memoised row. Typing re-renders the field, not the rows: a
 * row renders again only when its result, the shown results' query or the
 * selection changes. The list owns focus (aria-activedescendant); rows never take it.
 */
const ResultRow = memo(function ResultRow({
  result,
  optionId,
  pattern,
  selected,
  reduced,
  timeZone,
  onPick,
}: RowProps) {
  const code = codeOf(result);
  const snippet = snippetOf(result);
  return (
    <li
      id={optionId}
      role="option"
      aria-selected={selected}
      aria-label={nameOf(result)}
      data-search-result={result.item.id}
      className={styles.result}
      onClick={() => onPick(result)}
    >
      {selected ? (
        <m.span
          layoutId="cursor"
          className={styles.cursor}
          aria-hidden="true"
          transition={reduced ? { duration: 0 } : motionTokens.spring.smooth}
        />
      ) : null}
      <Lead result={result} />
      <span className={styles.content}>
        <span className={styles.title}>
          <Highlight text={titleOf(result)} pattern={pattern} />
        </span>
        <span className={styles.metadata}>
          {result.kind === "request" ? (
            <>
              {code ? <Highlight text={code} pattern={pattern} /> : "Request"}
              <span>·</span>
              {resultStatus(result.item).label}
              <span>·</span>
              {result.item.projectName ?? "No Project"}
            </>
          ) : (
            "Project"
          )}
        </span>
        {snippet ? (
          <span className={styles.snippet}>
            <Highlight text={snippet} pattern={pattern} />
          </span>
        ) : null}
        {result.item.createdAt ? (
          <LocalTime className={styles.metadata} iso={result.item.createdAt} timeZone={timeZone} />
        ) : null}
      </span>
    </li>
  );
});

/**
 * A24: a recent search on one line, cut with "…". Where a mouse can hover, a cut one shows its full text in Arc's
 * tooltip; on touch screens it wraps instead (polish bar: cut text is never tooltip-only on phones).
 */
function RecentQuery({ query, pattern }: { query: string; pattern: RegExp | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node) setCut(node.scrollWidth > node.clientWidth);
  }, [query]);
  const text = (
    <span ref={ref} data-recent-query="">
      <Highlight text={query} pattern={pattern} />
    </span>
  );
  return cut ? (
    <Tooltip content={query} morph="plain">
      {text}
    </Tooltip>
  ) : (
    text
  );
}

export { Preview, ResultRow, RecentQuery };
