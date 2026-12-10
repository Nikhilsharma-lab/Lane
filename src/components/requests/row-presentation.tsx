"use client";

import { createContext, useContext } from "react";
import styles from "./row-presentation.module.css";
import type { ContextMenuItem } from "@/components/arc/context-menu/context-menu";
import type { OverviewRequest } from "@/lib/request-overview";
import type { RequestPriority } from "@/lib/request-constants";
import type { GridKey } from "./request-grid-keys";

export type { RequestPriority };
export type RequestIdentity = { code: string; priority: RequestPriority };

/** Optional presentation boundary. Production supplies saved codes, saved
 * priorities and guarded actions through RequestRowActions; the Linear review
 * stories supply fixture identities and in-memory actions. */
export const RequestRowPresentation = createContext<{
  identities: Record<string, RequestIdentity>;
  /** #565: `rowKey` names the copy of the Request the menu opened on (#564: a Request may show twice). */
  menuItems: (request: OverviewRequest, rowKey: GridKey) => ContextMenuItem[];
} | null>(null);
export const useRequestRowPresentation = () => useContext(RequestRowPresentation);

export function PriorityGlyph({ priority }: { priority: RequestPriority }) {
  if (priority === "urgent")
    return (
      <svg className={styles.priority} data-priority={priority} data-ui-icon viewBox="0 0 16 16" aria-hidden="true">
        <rect x="1" y="1" width="14" height="14" rx="3" fill="currentColor" />
        <path d="M8 4v5m0 2v1" stroke="var(--surface)" strokeWidth="1.6" />
      </svg>
    );
  // #240 decision 6 (A213): a faint dashed line, the same at every status, so it never reads as a "more" button.
  if (priority === "none")
    return (
      <svg className={styles.priority} data-priority={priority} data-ui-icon viewBox="0 0 16 16" aria-hidden="true">
        <path d="M1.5 8h13" stroke="currentColor" strokeWidth="1.25" strokeDasharray="3 2" />
      </svg>
    );
  const level = { low: 1, medium: 2, high: 3 }[priority];
  return (
    <svg className={styles.priority} data-priority={priority} data-ui-icon viewBox="0 0 16 16" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <rect
          key={index}
          x={1.5 + index * 5}
          y={8 - index * 3}
          width="3"
          height={6 + index * 3}
          rx="1"
          fill="currentColor"
          opacity={index < level ? 1 : 0.4}
        />
      ))}
    </svg>
  );
}

export { StatusGlyph } from "./status-glyph";
