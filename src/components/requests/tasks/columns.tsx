"use client";

import Link from "@/components/link";
import type { ComponentProps, ReactNode } from "react";
import type { OverviewRequest } from "@/lib/request-overview";
import { requestDetailHref } from "@/lib/request-workspace";
import { RequestProperty, requesterOf } from "../request-properties";
import { useIntentPrefetch } from "../use-intent-prefetch";
import styles from "../request-rows.module.css";

/**
 * Plan item 1.11: the Link keeps Next's default viewport prefetch (the only
 * prefetch phones get). On top of it, a full router.prefetch starts after a
 * short hover and on pointerdown, so the detail is often loaded before the
 * click lands. Keyboard focus rests on the row, which prefetches itself (plan
 * item 2.4). staleTimes (next.config.ts) keeps it fresh for 30 s.
 */
export function RequestTitleLink({
  href,
  onPointerEnter,
  onPointerLeave,
  onPointerDown,
  onFocus,
  ...props
}: ComponentProps<typeof Link> & { href: string }) {
  const prefetch = useIntentPrefetch(href);
  return (
    <Link
      href={href}
      {...props}
      onPointerEnter={(event) => {
        onPointerEnter?.(event);
        if (event.pointerType !== "touch") prefetch.schedule();
      }}
      onPointerLeave={(event) => {
        onPointerLeave?.(event);
        prefetch.cancel();
      }}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        prefetch.now();
      }}
      onFocus={(event) => {
        onFocus?.(event);
        prefetch.now();
      }}
    />
  );
}

/** The row's title link. `copy`: the row key of a second copy of the Request (#564), so its id stays unique. A one-line
 * row's title ends in "…" and shows whole on hover; a Triage row's runs to two lines with no tooltip (spec #715): the
 * preview shows it whole and the row's name reads it whole. */
export function requestTitle(row: OverviewRequest, { copy, tooltip }: { copy?: string; tooltip: boolean }) {
  return (
    <RequestTitleLink
      id={copy ? `request-${copy}` : `request-${row.id}`}
      href={requestDetailHref(row.id, "all")}
      title={tooltip ? row.title : undefined}
      className={styles.title}
      tabIndex={-1}
      data-request-title=""
    >
      {row.title}
    </RequestTitleLink>
  );
}

export type RequestColumn = {
  key: string;
  label: string;
  value: (row: OverviewRequest) => string;
  /** `copy`: the row key of a second copy of the Request (#564), so the ids it renders stay unique. */
  render: (row: OverviewRequest, copy?: string) => ReactNode;
};
export const columns: RequestColumn[] = [
  // Canonical /requests/[id] (plan item 1.7): the list context to return to lives in the layout's list view state.
  // Plan item 2.4: the row is the list's one tab stop, so its title and properties leave the Tab order.
  // Enter opens through the title (data-request-title); the properties' values are in the row's name.
  {
    key: "title",
    label: "Request",
    value: (row) => row.title,
    render: (row, copy) => requestTitle(row, { copy, tooltip: true }),
  },
  {
    key: "status",
    label: "Status",
    value: (row) => row.status,
    render: (row) => <RequestProperty request={row} property="status" tabIndex={-1} />,
  },
  {
    key: "project",
    label: "Project",
    value: (row) => row.projectName ?? "",
    render: (row) => <RequestProperty request={row} property="project" tabIndex={-1} />,
  },
  {
    key: "pickedUpBy",
    label: "Assignee",
    value: (row) => row.assigneeName ?? "",
    render: (row) => <RequestProperty request={row} property="pickedUpBy" tabIndex={-1} />,
  },
  {
    key: "createdAt",
    label: "Submitted",
    value: (row) => row.createdAt,
    render: (row) => <RequestProperty request={row} property="createdAt" tabIndex={-1} />,
  },
  {
    key: "requestType",
    label: "Labels",
    value: (row) => row.requestType ?? "",
    render: (row) => <RequestProperty request={row} property="requestType" tabIndex={-1} />,
  },
  // Spec #715: one "Requester" switch, off by default, in place of "Submitted by". It names who the Request is for, as
  // the side panel's card does, on both row layouts.
  {
    key: "requester",
    label: "Requester",
    value: (row) => requesterOf(row),
    render: (row) => <RequestProperty request={row} property="requester" tabIndex={-1} />,
  },
];
