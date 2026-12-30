"use client";
import type { ReactNode } from "react";
import { Badge } from "@/components/arc/badge/badge";
import { requestLabelKeys, type LabelColour } from "@/lib/request-labels";
import type { RequestType } from "@/lib/request-constants";
import { useWorkspaceLabels } from "./workspace-labels";
import styles from "./request-labels.module.css";
export function LabelDot({ colour }: { colour: LabelColour }) {
  return <span className={styles.dot} data-colour={colour} aria-hidden="true" />;
}
export function useRequestLabels(request: { labelKeys?: string[] | null; requestType?: RequestType | null }) {
  const { labels } = useWorkspaceLabels();
  return requestLabelKeys(request).map(
    (id) => labels.find((label) => label.id === id) ?? { id, name: "Saved label", colour: "grey" as const },
  );
}
export function LabelBadge({
  children,
  icon,
  className,
}: {
  children: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <Badge
      data-label-tag=""
      size="sm"
      tone="neutral"
      icon={icon}
      className={[styles.badge, className].filter(Boolean).join(" ")}
    >
      <span className={styles.name}>{children}</span>
    </Badge>
  );
}
/** Every label as a chip with its dot and name. A Request row draws only the dots (request-properties.tsx). */
export function RequestLabels({
  request,
}: {
  request: { labelKeys?: string[] | null; requestType?: RequestType | null };
}) {
  const labels = useRequestLabels(request);
  return (
    <span className={styles.labels}>
      {labels.length ? (
        labels.map((label) => (
          <LabelBadge key={label.id} icon={<LabelDot colour={label.colour} />}>
            {label.name}
          </LabelBadge>
        ))
      ) : (
        <LabelBadge>No labels</LabelBadge>
      )}
    </span>
  );
}
