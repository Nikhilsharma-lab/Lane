"use client";
import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRightLeft,
  CircleAlert,
  CircleCheck,
  CirclePlus,
  CircleSlash,
  Flag,
  PencilLine,
  Play,
  Rocket,
  ThumbsUp,
} from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { CommentThread } from "@/components/arc/comment-thread/comment-thread";
import threadStyles from "@/components/arc/comment-thread/comment-thread.module.css";
import { LinkedText } from "@/components/linked-text";
import { useKeyboardInset } from "@/components/popup/keyboard-inset";
import { Placeholder } from "@/components/loading/placeholder";
import { mentionSegments } from "@/lib/comment-mentions";
import type { RequestJourneyView } from "@/lib/data/request-journey";
import { FORMER_MEMBER, type JourneyAction } from "@/lib/request-journey";
import { useOptionalDetailRequest } from "./detail-context";
import type { RequestComment, RequestDetail } from "./detail-view";
import { JourneyStepActions } from "./journey-step-actions";
import { JourneyStepForm } from "./journey-step-form";
import { viewerToday } from "./journey-refresh";
import { LocalTime } from "./local-time";
import { usePendingComments } from "./pending-mutations-provider";
import {
  activityEvents,
  placeAmongComments,
  type ActivityEvent,
  type ActivityFacts,
  type ActivityIcon,
  type ActivityWords,
} from "./request-activity-model";
import { currentStep, liveJourney } from "./request-timeline-model";
import { SectionHeading } from "./section-heading";
import { useRequestTimelineViews } from "./use-request-timeline-views";
import detailStyles from "./detail.module.css";
import styles from "./request-activity.module.css";

export type Views = RequestJourneyView;

type Props = {
  request: RequestDetail;
  comments: RequestComment[];
  orgId: string;
  readOnly?: boolean;
  /** Mark Done, plain, for whoever may move the work (decision 4): the lifecycle button's own guard (#280) holds. */
  markDone?: ReactNode;
  /** The comment box (CommentForm), for anyone in the workspace, Viewers too (#661); null hides it. */
  commentForm: ReactNode;
};

/**
 * Spec #715 (#721): the Request's one story. The Activity section holds what happened as quiet rows among the
 * comments, oldest first, then the reader's own step (only what they can take now, each plain; the bar holds the
 * filled copy), its forms opening in the Journey popup. The comment box follows, pinned to the column's foot.
 */
export function RequestActivity(props: Props) {
  return <ActivitySection key={`${props.orgId}:${props.request.id}`} {...props} />;
}

const ICONS: Record<ActivityIcon, typeof Play> = {
  requested: CirclePlus,
  picked: Play,
  done: CircleCheck,
  release: Rocket,
  handover: ArrowRightLeft,
  void: CircleSlash,
  closed: Flag,
  correction: PencilLine,
  looksGood: ThumbsUp,
  concern: CircleAlert,
};

function Person({ person }: { person: string | null }) {
  return person === null ? (
    <span className={styles.held} data-pending="" />
  ) : (
    <span className={styles.actor}>{person}</span>
  );
}
function Words({ words }: { words: ActivityWords }) {
  return words.map((part, index) => (typeof part === "string" ? part : <Person key={index} person={part.person} />));
}

/** One thing that happened: its icon in the avatars' column, who and what and when, then its facts under it. */
function ActivityRow({ event }: { event: ActivityEvent }) {
  const Icon = ICONS[event.icon];
  return (
    <div className={styles.event} data-activity-event={event.icon}>
      <span className={styles.icon} aria-hidden="true">
        <Icon data-icon-size="sm" strokeWidth={1.75} />
      </span>
      <div className={styles.eventMain}>
        <p className={styles.line}>
          {event.actor && (
            <>
              <Person person={event.actor.person} />{" "}
            </>
          )}
          <Words words={event.words} /> · <LocalTime iso={event.at} day className={styles.time} />
        </p>
        {event.detail.map((line, index) => (
          <p key={index} className={`${styles.detail} ${line.kind === "prose" ? styles.prose : ""}`}>
            {line.kind === "evidence" ? (
              <>
                {/* #281 (B21): web addresses open in a new tab. */}
                Evidence: <LinkedText text={line.text} />
              </>
            ) : line.kind === "people" ? (
              <Words words={line.words} />
            ) : (
              line.text
            )}
          </p>
        ))}
      </div>
    </div>
  );
}

/**
 * #281 (B21): web addresses in a comment open in a new tab. Comments never fold. #623: each mention reads as the
 * person's current name, set apart from the text; a token for anyone who can't see the Request stays text.
 */
function CommentText({ text, names }: { text: string; names: Readonly<Record<string, string>> }) {
  return mentionSegments(text, names).map((segment, index) =>
    segment.kind === "mention" ? (
      <span key={index} className={threadStyles.mention}>
        @{segment.name}
      </span>
    ) : (
      <LinkedText key={index} text={segment.text} />
    ),
  );
}

/** Only mention tokens are set apart: an "@" typed before a name, without picking the person, stays text. */
const NO_NAME_MATCHING: never[] = [];

/**
 * Plan item 2.5: the server's comments, then the viewer's pending ones from the layout-level overlay. A posted comment
 * shows in the same frame with "Sending…", keeps its place under its server id once addComment confirms it, and is
 * replaced by the server's copy (same id, so no remount) when the revalidated render lists it. A failure removes it and
 * the form restores the text. The rows of what happened sit among them by time, through Arc CommentThread's rows.
 */
function ActivityStream({
  requestId,
  comments,
  events,
}: {
  requestId: string;
  comments: RequestComment[];
  events: ActivityEvent[];
}) {
  const detail = useOptionalDetailRequest();
  const shown = usePendingComments(requestId, comments);
  const renderText = useMemo(() => {
    const names = Object.assign({}, ...comments.map((comment) => comment.mentions ?? {})) as Record<string, string>;
    return (text: string) => <CommentText text={text} names={names} />;
  }, [comments]);
  const threadComments = useMemo(
    () =>
      shown.map((comment) => ({
        id: comment.id,
        author: { id: comment.id, name: comment.authorName ?? "Unknown member" },
        body: comment.body,
        createdAt:
          "pending" in comment && comment.pending === "sending"
            ? "Sending…"
            : new Date(comment.createdAt).toISOString(),
      })),
    [shown],
  );
  const rows = useMemo(() => {
    // A comment on its way has no saved time yet: it is the newest.
    const times = shown.map((comment) => ({
      id: comment.id,
      at: "pending" in comment ? Number.POSITIVE_INFINITY : new Date(comment.createdAt).getTime(),
    }));
    return placeAmongComments(events, times).map(({ event, before }) => ({
      id: event.id,
      before,
      node: <ActivityRow event={event} />,
    }));
  }, [events, shown]);
  return (
    <CommentThread
      className={detailStyles.thread}
      comments={threadComments}
      events={rows}
      currentUser={detail?.viewer ?? { id: "", name: "" }}
      readOnly
      composer={null}
      renderTimestamp={(comment) =>
        comment.createdAt === "Sending…" ? comment.createdAt : <LocalTime iso={comment.createdAt} />
      }
      renderText={renderText}
      people={NO_NAME_MATCHING}
      labels={{ thread: "Request activity", list: "What happened and what was said", empty: "No comments yet." }}
    />
  );
}

/**
 * The comment box at the column's foot (story 75), or at 640px and below, at the screen's foot once Activity is in
 * view (story 76). Focused on a phone, it rides above the keyboard, as the bottom sheets do (story 77).
 */
function CommentDock({ children }: { children: ReactNode }) {
  const [focused, setFocused] = useState(false);
  useKeyboardInset(focused);
  return (
    <div
      className={styles.dock}
      data-comment-dock=""
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      {children}
    </div>
  );
}

/** The stream's facts: the journey's read once it is here (it follows the live Request, B1), the saved Request before. */
type SavedFacts = Pick<ActivityFacts, "pickedUpAt" | "doneAt" | "history" | "release" | "closure" | "corrections">;

/** What happened, from the journey's read once it is here (it follows the live Request, B1), the saved Request before. */
function savedFacts(request: RequestDetail, views: Views | null): SavedFacts {
  if (views)
    return {
      pickedUpAt: views.release.pickedUpAt,
      doneAt: views.release.doneAt,
      history: views.release.history,
      release: views.release.release,
      closure: views.outcome.closure,
      corrections: views.outcome.corrections,
    };
  return {
    pickedUpAt: request.pickedUpAt ?? null,
    doneAt: request.doneAt ?? null,
    history: request.releaseState?.history ?? [],
    release: request.releaseState?.release ?? null,
    closure: request.outcomeClosure ?? request.exceptionClosure ?? null,
    corrections: request.closureCorrections ?? [],
  };
}

/** The stream's facts. Names only the journey's read brings are held until it is here. */
function activityFacts(request: RequestDetail, views: Views | null, live: RequestDetail, clock: number): ActivityFacts {
  const names = views ? { ...views.release.names, ...views.outcome.names } : null;
  return {
    requestedBy: request.creatorName || FORMER_MEMBER,
    requestedAt: new Date(request.createdAt).toISOString(),
    followUpReason: request.followUpReason ?? null,
    assigneeName: live.assigneeName,
    ...savedFacts(request, views),
    reviewAnswers: request.reviewAnswers ?? [],
    name: (id) => (names ? (names[id] ?? FORMER_MEMBER) : null),
    now: new Date(`${viewerToday(new Date(clock))}T00:00:00Z`),
  };
}

/** A button the journey's reads will show, held at its size: Arc's own button, unseen, on the skeleton's fill. */
const HeldButton = ({ label }: { label: string }) => (
  <span className={styles.heldButton}>
    <Button variant="secondary" disabled tabIndex={-1}>
      {label}
    </Button>
  </span>
);

function ActivitySection({ request, comments, orgId, readOnly = false, markDone, commentForm }: Props) {
  const detail = useOptionalDetailRequest();
  const requestId = request.id;
  // B1: the live Request, as the bar and the properties show it (the server row with any move still on its way).
  const live = detail?.request.id === requestId ? detail.request : request;
  const revision = request.agreementRevision ?? 0;
  const { views, error, mode, setMode, closedHere, setClosedHere, clock, heading, toast, moves, refresh } =
    useRequestTimelineViews({ request, requestId, orgId, live, revision });
  const events = activityEvents(activityFacts(request, views, live, clock));

  function saved() {
    // A close shows as Closed at once, and says so (C2-4).
    if (mode === "close" || mode === "closeWithoutResult") {
      setClosedHere({ withoutResult: mode === "closeWithoutResult" });
      toast({
        type: "success",
        title: "Request closed",
        description: `${detail?.name ?? "This Request"} is ${mode === "close" ? "Closed" : "Closed without a result"}.`,
      });
    }
    setMode(null);
    void refresh.saved(() => heading.current?.focus());
  }
  function reopen() {
    // The Done step's buttons go; Activity keeps focus.
    heading.current?.focus();
    void moves.reopen({ id: requestId, name: detail?.name ?? request.title });
  }
  function openForm(action: JourneyAction) {
    refresh.openForm();
    setMode(action);
  }

  const step =
    views &&
    currentStep({
      ...liveJourney(
        { journey: views.release.journey, workStatus: views.release.workStatus, release: views.release.release },
        { status: live.status, closed: closedHere },
      ),
      readOnly,
      actions: views.release.actions,
      hasAgreedResult: Boolean(views.outcome.agreed),
      noMeasurableImpact: Boolean(views.release.noMeasurableImpactReason),
      doneAt: views.release.doneAt,
      clock: new Date(clock),
    });
  const outline = request.stepOutline;
  const held = !views && outline && outline.actions.length + outline.more.length > 0;
  const tryAgain = (
    <Button
      variant="secondary"
      onClick={() => {
        void refresh.reload();
      }}
    >
      Try again
    </Button>
  );

  return (
    <div className={styles.activity} data-activity="">
      <section id="activity" aria-labelledby="activity-heading" className={styles.section}>
        <SectionHeading
          level={2}
          id="activity-heading"
          tabIndex={-1}
          ref={heading}
          className={detailStyles.sectionHeading}
        >
          Activity
        </SectionHeading>
        {!views && !error && (
          <p role="status" className="sr-only">
            Loading activity…
          </p>
        )}
        <ActivityStream requestId={requestId} comments={comments} events={events} />
        {error && <p role="alert">{error}</p>}
        {(error || views?.rosterUnavailable) && <div className={styles.step}>{tryAgain}</div>}
        <div className={styles.step} data-activity-step="">
          {markDone}
          {step && <JourneyStepActions step={step} onOpen={openForm} onReopen={reopen} />}
          {held && (
            <Placeholder>
              <ul className={styles.actions} aria-hidden="true" data-pending="actions">
                {outline.actions.map((action) => (
                  <li key={action.action}>
                    <HeldButton label={action.label} />
                  </li>
                ))}
                {outline.more.length > 0 && (
                  <li>
                    <HeldButton label="More" />
                  </li>
                )}
              </ul>
            </Placeholder>
          )}
        </div>
        {views && (
          <JourneyStepForm
            mode={mode}
            request={request}
            step={step}
            views={views}
            form={{
              requestId,
              orgId,
              revision: views.release.revision,
              onSaved: saved,
              onCancel: () => {
                setMode(null);
                void refresh.closeForm();
              },
            }}
          />
        )}
      </section>
      {commentForm && <CommentDock>{commentForm}</CommentDock>}
    </div>
  );
}
