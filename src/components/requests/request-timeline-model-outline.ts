import { JOURNEY_STATUSES } from "@/lib/request-journey";
import { valueBeforeReleaseFor } from "@/lib/request-release-facts";
import type { ReleaseFact } from "@/lib/request-release";
import {
  CLOSED_NEXT,
  DUE_DATE_LINE,
  OPEN_NEXT,
  ORDER,
  doneNext,
  evidenceLine,
  fixedWindowLine,
  inProgressNext,
  learnedLine,
  observedLine,
  stepLabel,
  stepStates,
  stoppedAt,
  withoutResultLine,
  type JourneyOutline,
  type OutlineInput,
  type OutlineLine,
} from "./request-timeline-model";
import { stepActions } from "./request-timeline-model-step-actions";

/** The saved release facts under the Measuring step, as the timeline words them; null holds the value before release. */
function measuringFacts(fact: ReleaseFact, hasValueBefore: boolean, isCurrent: boolean, now: Date): OutlineLine[] {
  return [
    evidenceLine(fact.evidence),
    ...(hasValueBefore ? [null] : []),
    ...(fact.windowKind === "fixed" ? [fixedWindowLine(fact, now)] : []),
    ...(isCurrent ? [DUE_DATE_LINE] : []),
  ];
}

export function journeyOutline(input: OutlineInput): JourneyOutline {
  const states = stepStates(input);
  const release = input.releaseState?.release ?? input.closure?.release ?? null;
  const now = input.now ?? new Date();
  return {
    steps: JOURNEY_STATUSES.map(({ status, label }, index) => {
      const state = states[index];
      const isCurrent = state === "current";
      const reached = isCurrent || state === "finished";
      const happened: OutlineLine[] = [];
      const after: OutlineLine[] = [];
      if (status === "open") {
        happened.push([`Requested by ${input.requestedBy} on `, { at: input.requestedAt }, "."]);
        if (isCurrent) after.push(OPEN_NEXT);
      }
      if (status === "in_progress" && reached) {
        happened.push(null);
        if (isCurrent) after.push(inProgressNext(input.assigneeName));
      }
      // When it was marked Done arrives with the reads.
      if (status === "done" && reached) {
        happened.push(null);
        if (isCurrent) after.push(doneNext(input.audience, input.noMeasurableImpact));
      }
      if (status === "measuring" && reached && release) {
        happened.push(null);
        after.push(
          ...measuringFacts(
            release,
            valueBeforeReleaseFor(input.releaseState, input.releaseState?.release ?? null) !== null,
            isCurrent,
            now,
          ),
        );
        // The countdown follows the reader's clock, and what is next names the Requester.
        if (isCurrent) after.push(null, null);
      }
      if (status === "closed" && isCurrent && input.closure) {
        const closure = input.closure;
        // Who closed it is a name the reads bring.
        if (closure.kind === "measured") {
          happened.push(null);
          // The expected and actual results, and each guardrail, are worded against the agreed prediction the reads bring.
          after.push(
            null,
            null,
            ...closure.guardrails.map(() => null),
            evidenceLine(closure.evidence),
            observedLine(closure, now),
          );
        } else {
          happened.push(withoutResultLine(ORDER.indexOf(stoppedAt(input)), closure.reasonCode), null);
          if (closure.reason) after.push(closure.reason);
        }
        if (closure.learned) after.push(learnedLine(closure.learned));
        after.push(CLOSED_NEXT);
      }
      return {
        status,
        label: stepLabel(input.journey, status, label),
        state,
        happened,
        reviews: status === "open",
        after,
        ...(isCurrent && input.actions
          ? stepActions({ ...input, actions: input.actions }, status)
          : { actions: [], more: [] }),
      };
    }),
    history: !!input.releaseState?.history.length,
  };
}
