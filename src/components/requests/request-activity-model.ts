/**
 * Spec #715 (#721): what the Activity stream says happened, oldest first. One quiet row per saved event: who requested
 * it, who picked it up and marked it Done (the current assignee: Lane keeps when, not who, decision 5), each release,
 * handover, void and correction from the release history with its facts, the close with its evidence, each closure
 * correction, and each reviewer's answer once the work is picked up. Steps that haven't happened have no row. Pure and
 * client-safe: the server's first render and the journey's read draw the same rows.
 */
import { plannedDay } from "@/lib/dates";
import { passFailText, resultValueText } from "@/lib/result-phrasing";
import { CORRECTION_FIELD_OPTIONS } from "@/lib/request-outcome-options";
import type { ClosureCorrection, OutcomeClosure, OutcomeException } from "@/lib/request-outcome";
import type { ReleaseEvent, ReleaseFact } from "@/lib/request-release";
import { resultValue } from "./result-value";
import { DUE_DATE_LINE, fixedWindowLine, observedLine } from "./request-timeline-model";

/** A reviewer's saved answer, read with the Request once the work is picked up (the Reviewers section has gone). */
export type ReviewAnswer = { name: string; kind: "looks_good" | "concern"; at: string; reason: string };

export type ActivityFacts = {
  requestedBy: string;
  requestedAt: string;
  /** A Follow-up Request's reason, given as it was created (#720 took the Journey's Follow-ups list away). */
  followUpReason: string | null;
  /** The current assignee, who names the pickup and Done rows. */
  assigneeName: string | null;
  pickedUpAt: string | null;
  doneAt: string | null;
  history: Pick<ReleaseEvent, "revision" | "at" | "actorId" | "input" | "release" | "previousOwnerId" | "ownerId">[];
  /** The current release, none once voided or closed. */
  release: ReleaseFact | null;
  closure:
    | Pick<OutcomeClosure, "kind" | "actorId" | "closedAt" | "evidence" | "observedFrom" | "observedTo" | "primary">
    | Pick<OutcomeException, "kind" | "actorId" | "closedAt">
    | null;
  corrections: ClosureCorrection[];
  reviewAnswers: ReviewAnswer[];
  /** A person's name, or null while the journey's read hasn't brought it: the row holds its place. */
  name: (id: string) => string | null;
  /** The day planned days are read against. */
  now: Date;
};

/** A line under a row: a written reason (prose, at the measure), a quiet fact, or the evidence with its links (B21). */
export type ActivityLine =
  | { kind: "prose"; text: string }
  | { kind: "fact"; text: string }
  | { kind: "evidence"; text: string };
/** A row's words: text, and the people it names, each held until their name is known. */
export type ActivityWords = (string | { person: string | null })[];
export type ActivityIcon =
  | "requested"
  | "picked"
  | "done"
  | "release"
  | "handover"
  | "void"
  | "closed"
  | "correction"
  | "looksGood"
  | "concern";

export type ActivityEvent = {
  id: string;
  at: string;
  icon: ActivityIcon;
  /** Who did it: a name, held (`{ person: null }`), or nobody to name. */
  actor: { person: string | null } | null;
  words: ActivityWords;
  detail: ActivityLine[];
};

const prose = (text: string): ActivityLine => ({ kind: "prose", text });
const fact = (text: string): ActivityLine => ({ kind: "fact", text });

function releaseWords(event: ActivityFacts["history"][number], facts: ActivityFacts): ActivityWords {
  if (event.input.kind === "transfer") {
    const to = { person: facts.name(event.ownerId) };
    return event.previousOwnerId === event.actorId
      ? ["handed it over to ", to]
      : ["handed it over from ", { person: facts.name(event.previousOwnerId) }, " to ", to];
  }
  if (event.input.kind === "void") return ["voided an incorrect release"];
  return [event.input.kind === "correct" ? "corrected the release" : "recorded the release"];
}

/** Decision 6: a release row carries its facts; the last one, while Measuring, says the due date won't close it. */
function releaseDetail(event: ActivityFacts["history"][number], facts: ActivityFacts, latest: boolean): ActivityLine[] {
  const lines: ActivityLine[] = "reason" in event.input ? [prose(event.input.reason)] : [];
  const shown = event.release;
  if (!shown || event.input.kind === "void" || event.input.kind === "transfer") return lines;
  const day = (value: string) => plannedDay(value, { now: facts.now });
  lines.push(fact(`Released: ${day(shown.exposureDate)}. Audience: ${shown.audience}. Due: ${day(shown.dueDate)}.`), {
    kind: "evidence",
    text: shown.evidence,
  });
  const before = event.input.valueBeforeRelease;
  if (before) lines.push(fact(`Value before release: ${resultValue(before.value, before.unit)}.`));
  if (shown.windowKind === "fixed") lines.push(fact(fixedWindowLine(shown, facts.now)));
  if (latest && facts.release && !facts.closure) lines.push(fact(DUE_DATE_LINE));
  return lines;
}

function correctionDetail(correction: ClosureCorrection, closure: ActivityFacts["closure"]): ActivityLine[] {
  const unit = closure?.kind === "measured" && closure.primary.kind === "numeric" ? closure.primary.unit : "";
  const value = correction.value
    ? `${correction.value.kind === "numeric" ? resultValueText(correction.value.actual, unit) : passFailText(correction.value.passed)}. `
    : "";
  return [prose(`${value}${correction.correction}`), prose(`Reason: ${correction.reason}.`)];
}

export function activityEvents(facts: ActivityFacts): ActivityEvent[] {
  const assignee = facts.assigneeName ? { person: facts.assigneeName } : null;
  const lastRelease = facts.history.findLast(
    (event) => event.release && (event.input.kind === "release" || event.input.kind === "correct"),
  );
  const events: ActivityEvent[] = [
    {
      id: "requested",
      at: facts.requestedAt,
      icon: "requested",
      actor: { person: facts.requestedBy },
      words: ["requested this"],
      detail: facts.followUpReason ? [prose(facts.followUpReason)] : [],
    },
    ...facts.reviewAnswers.map((answer, index) => ({
      id: `review-${index}`,
      at: answer.at,
      icon: answer.kind === "concern" ? ("concern" as const) : ("looksGood" as const),
      actor: { person: answer.name },
      words: [answer.kind === "concern" ? "raised a concern" : "said it looks good"],
      detail: answer.kind === "concern" && answer.reason ? [prose(answer.reason)] : [],
    })),
    ...(facts.pickedUpAt
      ? [
          {
            id: "picked",
            at: facts.pickedUpAt,
            icon: "picked" as const,
            actor: assignee,
            words: [assignee ? "picked it up" : "Picked up"],
            detail: [],
          },
        ]
      : []),
    // Reopen clears the Done time, so a Done row is drawn only while it is saved (decision 5).
    ...(facts.doneAt
      ? [
          {
            id: "done",
            at: facts.doneAt,
            icon: "done" as const,
            actor: assignee,
            words: [assignee ? "marked it Done" : "Marked Done"],
            detail: [],
          },
        ]
      : []),
    ...facts.history.map((event) => ({
      id: `release-${event.revision}`,
      at: event.at,
      icon:
        event.input.kind === "transfer"
          ? ("handover" as const)
          : event.input.kind === "void"
            ? ("void" as const)
            : ("release" as const),
      actor: { person: facts.name(event.actorId) },
      words: releaseWords(event, facts),
      detail: releaseDetail(event, facts, event === lastRelease),
    })),
    ...(facts.closure
      ? [
          {
            id: "closed",
            at: facts.closure.closedAt,
            icon: "closed" as const,
            actor: { person: facts.name(facts.closure.actorId) },
            words: [facts.closure.kind === "measured" ? "closed it with the result" : "closed it without a result"],
            detail:
              facts.closure.kind === "measured"
                ? [
                    { kind: "evidence" as const, text: facts.closure.evidence },
                    fact(observedLine(facts.closure, facts.now)),
                  ]
                : [],
          },
        ]
      : []),
    ...facts.corrections.map((correction) => ({
      id: `correction-${correction.operationId}`,
      at: correction.at,
      icon: "correction" as const,
      actor: { person: facts.name(correction.actorId) },
      words: [
        `corrected the ${(CORRECTION_FIELD_OPTIONS.find((option) => option.value === correction.field)?.label ?? correction.field).toLowerCase()}`,
      ],
      detail: correctionDetail(correction, facts.closure),
    })),
  ];
  // Oldest first; events saved at the same moment keep the order above.
  return events
    .map((event, index) => ({ event, index, time: Date.parse(event.at) }))
    .sort((a, b) => a.time - b.time || a.index - b.index)
    .map(({ event }) => event);
}

/** Where each event sits among the comments, oldest first: before the first comment made after it, or after the last. */
export function placeAmongComments<Comment extends { id: string; at: number }>(
  events: ActivityEvent[],
  comments: readonly Comment[],
): { event: ActivityEvent; before: string | null }[] {
  return events.map((event) => {
    const time = Date.parse(event.at);
    return { event, before: comments.find((comment) => comment.at > time)?.id ?? null };
  });
}
