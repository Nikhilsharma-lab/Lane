"use client";
import { useEffect, useState } from "react";
import { Timeline, type TimelineEvent } from "@/components/arc/timeline/timeline";
import { Check, CirclePlus, Play, History } from "lucide-react";
import { DATE_LOCALE } from "@/lib/dates";
import { useInBrowser } from "./local-time";
import { FORMER_MEMBER } from "@/lib/request-journey";
import type { ReleaseEvent } from "@/lib/request-release";
import type { RequestDetail } from "./detail-view";
import { EvidenceLine } from "./journey-step-details";
import detailStyles from "./detail.module.css";
import styles from "./request-timeline.module.css";
import { SectionHeading } from "./section-heading";
import type { Views } from "./request-timeline";

export function historyLine(event: Pick<ReleaseEvent, "input">) {
  switch (event.input.kind) {
    case "transfer":
      return "Handed over";
    case "void":
      return "Incorrect release voided";
    case "correct":
      return "Release corrected";
    default:
      return "Release recorded";
  }
}

export function RequestActivity({ request, views: { release, outcome } }: { request: RequestDetail; views: Views }) {
  const [now, setNow] = useState(() => new Date(request.createdAt).getTime());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, []);
  const inBrowser = useInBrowser();
  const names = { ...release.names, ...outcome.names };
  const events: TimelineEvent[] = [
    {
      id: "created",
      at: new Date(request.createdAt).toISOString(),
      actor: request.creatorName ?? FORMER_MEMBER,
      title: "created the Request",
      icon: <CirclePlus data-icon-size="sm" />,
    },
    ...(release.pickedUpAt
      ? [{ id: "picked-up", at: release.pickedUpAt, title: "Work started", icon: <Play data-icon-size="sm" /> }]
      : []),
    ...(release.doneAt
      ? [
          {
            id: "done",
            at: release.doneAt,
            title: "Marked Done",
            icon: <Check data-icon-size="sm" />,
            tone: "success" as const,
          },
        ]
      : []),
    ...release.history.map((event) => ({
      id: `release-${event.revision}`,
      at: event.at,
      actor: names[event.actorId] ?? FORMER_MEMBER,
      title: historyLine(event).toLowerCase(),
      icon: <History data-icon-size="sm" />,
      detail: (
        <div className={styles.facts}>
          {/* #719: a written reason is prose and stops at the measure; the row's own line keeps the column's width. */}
          {"reason" in event.input && <p className={detailStyles.prose}>{event.input.reason}</p>}
          {event.release && (
            <p>
              Audience: {event.release.audience}. <EvidenceLine evidence={event.release.evidence} />
            </p>
          )}
        </div>
      ),
    })),
    ...(outcome.closure
      ? [{ id: "closed", at: outcome.closure.closedAt, title: "Request closed", icon: <Check data-icon-size="sm" /> }]
      : []),
  ];
  return (
    <section id="request-activity" aria-labelledby="request-activity-heading" className={styles.timeline}>
      <SectionHeading level={2} id="request-activity-heading" tabIndex={-1} className={detailStyles.sectionHeading}>
        Activity
      </SectionHeading>
      <Timeline
        events={events}
        now={now}
        label="Recorded Request activity"
        timeZone={inBrowser ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC"}
        locale={DATE_LOCALE}
        scrollToNew={false}
      />
    </section>
  );
}
