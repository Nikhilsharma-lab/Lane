"use client";
// PROTOTYPE (#688), throwaway: the pieces every direction ranks. The cuts all three share live here: the Goal in one
// shape, the result once, the story told once, only your own Journey actions, zero comments said once.
import { useMemo, type ReactNode } from "react";
import { Check, CircleDot, CirclePlus, History, Play, Rocket } from "lucide-react";
import Link from "@/components/link";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import threadStyles from "@/components/arc/comment-thread/comment-thread.module.css";
import { LinkedText } from "@/components/linked-text";
import { mentionSegments } from "@/lib/comment-mentions";
import { formatRequestCode } from "@/lib/request-code";
import { guardrailComparisonPhrase } from "@/lib/guardrail-comparison";
import { journeyFactsOf, journeyStatus } from "@/lib/request-journey";
import { agreedResult, type AgreedResult } from "@/lib/request-outcome";
import { EXCEPTION_REASON_OPTIONS } from "@/lib/request-outcome-options";
import { goalValueText, passFailText, resultAgainstGoal } from "@/lib/result-phrasing";
import { plannedDay } from "@/lib/dates";
import { releaseMeasurement } from "@/lib/request-release-facts";
import { LocalTime } from "../local-time";
import { useDetailRequest } from "../detail-context";
import type { RequestComment, RequestDetail } from "../detail-view";
import { usePendingComments } from "../pending-mutations-provider";
import { resultValue } from "../result-value";
import type { Views } from "../request-timeline";
import type { ProtoJourney, StoryEvent } from "./journey";

/** The live Request's stage: Open, In progress, Done, Measuring, Closed. */
export function useStage() {
  const { request } = useDetailRequest();
  return journeyStatus(journeyFactsOf(request));
}

/** The agreed goal in the one shape every Request's goal takes, or null for a draft the closure form can't read. */
export function agreedOf(request: RequestDetail): AgreedResult | null {
  const impact = request.expectedImpact;
  if (!impact) return null;
  try {
    const agreed = agreedResult(impact);
    return agreed.form === "numeric" && agreed.target === null ? null : agreed;
  } catch {
    return null;
  }
}

/** "Reached 61%, 9 points short of the goal", "Passed", or "Closed without a result: Rolled back". */
export function resultLine(views: Views | null): string | null {
  const closure = views?.outcome.closure;
  if (!closure) return null;
  if (closure.kind === "exception")
    return `Closed without a result: ${EXCEPTION_REASON_OPTIONS.find((o) => o.value === closure.reasonCode)?.label ?? closure.reasonCode}`;
  const agreed = views.outcome.agreed;
  if (closure.primary.kind === "pass_fail") return passFailText(closure.primary.passed);
  return agreed
    ? resultAgainstGoal(closure.primary.actual, {
        unit: closure.primary.unit,
        baseline: agreed.baseline,
        target: agreed.target,
      })
    : `Reached ${resultValue(closure.primary.actual, closure.primary.unit)}`;
}

/** The goal's words: "Activation rate · 40% (from 31%)". */
const goalWords = (agreed: AgreedResult) => (agreed.form === "numeric" ? goalValueText(agreed) : agreed.label);

/**
 * RD7: one shape for every goal, in the body's size: the metric, then the goal; guardrails on one quiet line each.
 * `withResult` puts the result beside the goal (RD2) with what was learned under it. A draft the shape can't read keeps
 * today's block (`fallback`).
 */
export function ProtoGoal({
  request,
  views,
  fallback,
  withResult = false,
}: {
  request: RequestDetail;
  views: Views | null;
  fallback: ReactNode;
  withResult?: boolean;
}) {
  const agreed = agreedOf(request);
  if (!agreed) return <div className="proto688-goal-fallback">{fallback}</div>;
  const closure = views?.outcome.closure;
  const result = withResult ? resultLine(views) : null;
  const held = closure?.kind === "measured" ? closure.guardrails : null;
  return (
    <section id="expected-impact" aria-labelledby="expected-impact-heading" className="proto688-section">
      <h2 id="expected-impact-heading" className="proto688-heading">
        Goal
      </h2>
      <dl className="proto688-facts">
        <div>
          <dt>{agreed.form === "numeric" ? agreed.label : "Check"}</dt>
          <dd>{goalWords(agreed)}</dd>
        </div>
        {result && (
          <div data-result="">
            <dt>Result</dt>
            <dd>{result}</dd>
          </div>
        )}
        {agreed.guardrails.map((g, index) => {
          const actual = held?.[index];
          return (
            <div key={index} data-quiet="">
              <dt>Guardrail</dt>
              <dd>
                {g.metric} stays {guardrailComparisonPhrase[g.operator]} {resultValue(g.limit, g.unit)}
                {withResult &&
                  actual &&
                  ` · ${actual.held ? "held" : "breached"} at ${resultValue(actual.actual, actual.unit)}`}
              </dd>
            </div>
          );
        })}
      </dl>
      {withResult && closure?.learned && <Learned text={closure.learned} />}
    </section>
  );
}

export function Learned({ text }: { text: string }) {
  return (
    <div className="proto688-learned">
      <h3 className="proto688-subheading">What we learned</h3>
      <p>
        <LinkedText text={text} />
      </p>
    </div>
  );
}

/** Measuring's one line, the countdown folded in: "Measuring until 25 Dec · due in 3 days", or the overdue warning. */
export function measuringUntil(views: Views | null) {
  const release = views?.release.release;
  if (!release) return null;
  const measurement = releaseMeasurement(release, new Date());
  const words = measurement ? measurement.label.charAt(0).toLowerCase() + measurement.label.slice(1) : null;
  return measurement && measurement.days < 0
    ? `Result ${words}`
    : `Measuring until ${plannedDay(release.dueDate)}${words ? ` · ${words}` : ""}`;
}

const EVENT_ICON: Record<StoryEvent["kind"], ReactNode> = {
  requested: <CirclePlus aria-hidden="true" />,
  picked: <Play aria-hidden="true" />,
  done: <Check aria-hidden="true" />,
  release: <Rocket aria-hidden="true" />,
  closed: <CircleDot aria-hidden="true" />,
};

/** RD1: one quiet line per thing that happened, Arc Inbox triage's `.event`: "Daniel picked it up · 14 Dec". */
export function StoryRow({ event }: { event: StoryEvent }) {
  return (
    <li className="proto688-event" data-kind={event.kind}>
      <span className="proto688-event-icon">{EVENT_ICON[event.kind] ?? <History aria-hidden="true" />}</span>
      <p>
        {event.actor && <span className="proto688-who">{event.actor} </span>}
        {event.text}
        <span className="proto688-when">
          {" · "}
          <LocalTime iso={event.at} day />
        </span>
        {event.detail && <span className="proto688-event-detail">{event.detail}</span>}
      </p>
    </li>
  );
}

/** A comment's text: web addresses open in a new tab, mentions read as names (as DetailConversation draws them). */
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

export type ShownComment = { id: string; at: string; sending: boolean; author: string; body: string };

/** The server's comments with this person's pending ones, as the Conversation shows them. */
export function useShownComments(comments: RequestComment[]) {
  const { request } = useDetailRequest();
  const shown = usePendingComments(request.id, comments);
  const names = useMemo(
    () => Object.assign({}, ...comments.map((comment) => comment.mentions ?? {})) as Record<string, string>,
    [comments],
  );
  const list: ShownComment[] = shown.map((comment) => ({
    id: comment.id,
    at: comment.createdAt.toISOString(),
    sending: "pending" in comment && comment.pending === "sending",
    author: comment.authorName ?? "Unknown member",
    body: comment.body,
  }));
  return { list, names };
}

export function CommentItem({ comment, names }: { comment: ShownComment; names: Record<string, string> }) {
  return (
    <li className="proto688-comment">
      <Avatar name={comment.author} size="sm" aria-hidden="true" />
      <div className="proto688-comment-body">
        <p className="proto688-comment-meta">
          <span className="proto688-who">{comment.author}</span>
          <span className="proto688-when">{comment.sending ? "Sending…" : <LocalTime iso={comment.at} />}</span>
        </p>
        <div className="proto688-comment-text">
          <CommentText text={comment.body} names={names} />
        </div>
      </div>
    </li>
  );
}

/**
 * The current step, as the bar's jumps find it (`#journey [data-journey-action]`): the Measuring countdown once,
 * this person's own actions (never a greyed one, never an instruction for someone else), and the open form.
 */
export function CurrentStep({ journey, children }: { journey: ProtoJourney; children?: ReactNode }) {
  const { current, actions, form, error, reload, views } = journey;
  return (
    <div id="journey" className="proto688-current">
      <span id="journey-heading" tabIndex={-1} className="sr-only">
        Journey
      </span>
      {error && (
        <p role="alert" className="proto688-error">
          {error}{" "}
          <Button variant="secondary" size="sm" onClick={reload}>
            Try again
          </Button>
        </p>
      )}
      {!views && !error && (
        <p role="status" className="sr-only">
          Loading journey…
        </p>
      )}
      {children}
      {actions}
      {form}
    </div>
  );
}

/** "Follow-up of LAN-3 …": one line, kept where it is today's (the side panel prototype decides the lists). */
export function FollowUpOf({ views }: { views: Views | null }) {
  const of = views?.outcome.followUpOf;
  if (!of) return null;
  return (
    <>
      Follow-up of{" "}
      <Link href={`/requests/${of.id}`}>
        {formatRequestCode(of.requestNumber)} {of.title}
      </Link>
    </>
  );
}

/** The Journey's Follow-ups list as today's (RD5 is the side panel prototype's to decide). */
export function FollowUps({ views }: { views: Views | null }) {
  const list = views?.outcome.followUps ?? [];
  if (!list.length) return null;
  return (
    <section aria-labelledby="proto688-followups" className="proto688-section">
      <h2 id="proto688-followups" className="proto688-heading">
        Follow-ups
      </h2>
      <ul className="proto688-links">
        {list.map((f) => (
          <li key={f.id}>
            <Link href={`/requests/${f.id}`}>
              {formatRequestCode(f.requestNumber)} {f.title}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
