"use client";
// PROTOTYPE (#688), throwaway: the Journey's one read, as every direction draws it. A copy of RequestTimeline's wiring
// (same read, same forms, same Reopen), pulled apart so a direction can place the events, the current step and the
// form where it ranks them. Never merge; the build makes this from the real component.
import type { ReactNode } from "react";
import { useDetailRequest } from "../detail-context";
import type { RequestDetail } from "../detail-view";
import { canChange } from "@/lib/request-access-rules";
import { roleOfFlags } from "@/lib/role-rules";
import { FORMER_MEMBER, type JourneyAction } from "@/lib/request-journey";
import { RequestReviews } from "../request-reviews";
import { JourneyStepForm } from "../journey-step-form";
import { JourneyStepActions } from "../journey-step-actions";
import { liveJourney, timelineSteps, type StepAction, type TimelineStep } from "../request-timeline-model";
import { viewerToday } from "../journey-refresh";
import { historyLine } from "../request-timeline-activity";
import { useRequestTimelineViews } from "../use-request-timeline-views";
import type { Views } from "../request-timeline";

/** One thing that happened, once: who, what and when. `kind` lets a direction pick an icon. */
export type StoryEvent = {
  id: string;
  at: string;
  kind: "requested" | "picked" | "done" | "release" | "closed";
  actor: string | null;
  text: string;
  /** Under the line, quiet: a release's audience, a handover's reason. */
  detail?: string;
};

export type ProtoJourney = {
  views: Views | null;
  error: string;
  reload: () => void;
  steps: TimelineStep[];
  current: TimelineStep | null;
  events: StoryEvent[];
  /** The current step's actions this person can take now. Never a greyed one, never someone else's. */
  actions: ReactNode;
  /** The open form (Record release, Close Request…), or null. */
  form: ReactNode;
  reviews: ReactNode;
  name: (id: string) => string;
};

export function useProtoJourney(request: RequestDetail): ProtoJourney {
  const detail = useDetailRequest();
  const { viewer, orgId } = detail;
  const readOnly = Boolean(viewer.readOnly);
  const reader = { userId: viewer.id, role: roleOfFlags({ readOnly, isAdmin: viewer.isAdmin }) };
  const live = detail.request.id === request.id ? detail.request : request;
  const revision = request.agreementRevision ?? 0;
  const { views, error, mode, setMode, closedHere, setClosedHere, clock, heading, toast, moves, refresh } =
    useRequestTimelineViews({ request, requestId: request.id, orgId, live, revision });
  const open = live.status === "open";

  const reviews = (
    <RequestReviews
      requestId={request.id}
      orgId={orgId}
      revision={revision}
      deferred={!views}
      expected={{
        reviewers: request.reviewerOutline ?? [],
        open,
        canAdd: open && !readOnly,
        canRemove: open && canChange(reader, request),
      }}
    />
  );

  const reload = () => void refresh.reload();
  if (!views)
    return {
      views,
      error,
      reload,
      steps: [],
      current: null,
      events: [],
      actions: null,
      form: null,
      reviews,
      name: (id) => id,
    };

  const { release, outcome } = views;
  const names = { ...release.names, ...outcome.names };
  const name = (id: string) => names[id] ?? FORMER_MEMBER;
  const steps = timelineSteps({
    ...liveJourney(
      { journey: release.journey, workStatus: release.workStatus, release: release.release },
      { status: live.status, closed: closedHere },
    ),
    readOnly,
    audience: release.audience,
    requesterName: release.requesterName,
    requestedBy: request.creatorName || FORMER_MEMBER,
    requestedAt: new Date(request.createdAt).toISOString(),
    assigneeName: live.assigneeName,
    pickedUpAt: release.pickedUpAt,
    doneAt: release.doneAt,
    release: release.release,
    releaseHistory: release.history,
    closure: outcome.closure,
    names,
    hasAgreedResult: Boolean(outcome.agreed),
    noMeasurableImpact: Boolean(release.noMeasurableImpactReason),
    actions: release.actions,
    now: new Date(`${viewerToday(new Date(clock))}T00:00:00Z`),
    clock: new Date(clock),
  });
  const current = steps.find((step) => step.state === "current") ?? null;

  function saved() {
    if (mode === "close" || mode === "closeWithoutResult") {
      setClosedHere({ withoutResult: mode === "closeWithoutResult" });
      toast({ type: "success", title: "Request closed", description: `${detail.name ?? "This Request"} is Closed.` });
    }
    setMode(null);
    void refresh.saved(() => heading.current?.focus());
  }
  const run = (action: StepAction) => {
    if (action === "reopen") return void moves.reopen({ id: request.id, name: detail.name ?? request.title });
    refresh.openForm();
    setMode(action as JourneyAction);
  };

  // RD6: only what this person can do now. A refused action, and its instruction, never shows.
  // RD6: only what this person can do now; a refused action, and its instruction, never shows. The rarer ones stay
  // behind More, as today. The bar holds the one filled button, so the column's copy of it is plain.
  const own = (list: TimelineStep["actions"]) =>
    list.filter((action) => action.available).map((action) => ({ ...action, emphasis: "secondary" as const }));
  const actions =
    current && own(current.actions).length + own(current.more).length > 0 ? (
      <JourneyStepActions
        step={{ label: current.label, actions: own(current.actions), more: own(current.more) }}
        headingId={`journey-${current.status}`}
        onOpen={(action) => run(action)}
        onReopen={() => run("reopen")}
      />
    ) : null;

  const form = (
    <JourneyStepForm
      mode={mode}
      request={request}
      steps={steps}
      views={views}
      form={{
        requestId: request.id,
        orgId,
        revision: release.revision,
        onSaved: () => void saved(),
        onCancel: () => {
          setMode(null);
          void refresh.closeForm();
        },
      }}
    />
  );

  const events: StoryEvent[] = [
    {
      id: "requested",
      at: new Date(request.createdAt).toISOString(),
      kind: "requested" as const,
      actor: request.creatorName ?? FORMER_MEMBER,
      text: "requested this",
    },
    ...(release.pickedUpAt
      ? [
          {
            id: "picked",
            at: release.pickedUpAt,
            kind: "picked" as const,
            actor: live.assigneeName,
            text: live.assigneeName ? "picked it up" : "Picked up",
          },
        ]
      : []),
    ...(release.doneAt
      ? [
          {
            id: "done",
            at: release.doneAt,
            kind: "done" as const,
            actor: live.assigneeName,
            text: "marked it Done",
          },
        ]
      : []),
    ...release.history.map((event) => ({
      id: `release-${event.revision}`,
      at: event.at,
      kind: "release" as const,
      actor: name(event.actorId),
      text:
        event.input.kind === "release" && event.release
          ? `released it to ${event.release.audience}`
          : historyLine(event).toLowerCase(),
      detail: "reason" in event.input ? event.input.reason : undefined,
    })),
    ...(outcome.closure
      ? [
          {
            id: "closed",
            at: outcome.closure.closedAt,
            kind: "closed" as const,
            actor: name(outcome.closure.actorId),
            text: outcome.closure.kind === "measured" ? "closed it with the result" : "closed it without a result",
          },
        ]
      : []),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return { views, error, reload, steps, current, events, actions, form, reviews, name };
}
