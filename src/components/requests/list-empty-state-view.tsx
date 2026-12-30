"use client";

import { EmptyState } from "@/components/arc/empty-state/empty-state";
import { Button } from "@/components/arc/button/button";
import buttonStyles from "@/components/arc/button/button.module.css";
import type { RequestStatusFilter } from "@/lib/request-workspace";
import { NewRequestLink } from "./new-request-link";
import { StatusViewIcon } from "./tasks/status-view-icon";
import type { ListEmptyLine } from "./list-empty-state";
import styles from "./list-empty-state-view.module.css";

/**
 * The list's empty line (list-empty-state.ts) in Arc's empty state: a status view's line carries its status glyph.
 * Spec #715 (#717): every icon draws the muted ink, never the success green.
 */
export function ListEmptyState({
  line,
  status,
  onClear,
}: {
  line: Exclude<ListEmptyLine, { kind: "welcome" }>;
  status: RequestStatusFilter;
  onClear: () => void;
}) {
  const action = line.newRequest ? (
    <NewRequestLink className={`${buttonStyles.button} ${buttonStyles.primary} ${buttonStyles.md}`}>
      New Request
    </NewRequestLink>
  ) : line.clearFilters ? (
    <Button variant="secondary" onClick={onClear}>
      Clear filters
    </Button>
  ) : undefined;
  return (
    <EmptyState
      className={styles.emptyLine}
      title={line.title}
      description={line.description}
      action={action}
      icon={
        line.kind === "status" ? <StatusViewIcon view={status} data-icon-size="2xl" strokeWidth={1.5} /> : undefined
      }
    />
  );
}
