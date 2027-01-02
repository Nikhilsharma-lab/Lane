"use client";
import { useRouter } from "next/navigation";
import type { JourneyAction } from "@/lib/request-journey";
import { ReleaseForm } from "./release-form";
import {
  ClosureCorrectionForm,
  CloseWithoutResultForm,
  FollowUpForm,
  HandoverForm,
  MeasuredCloseForm,
  VoidReleaseForm,
  type FormProps,
} from "./request-timeline-forms";
import type { RequestJourneyView } from "@/lib/data/request-journey";
import { FocusOnArrival } from "./focus-on-arrival";

/**
 * #277: what a Journey popup holds, loaded the first time one opens (journey-step-form.tsx), so the forms, their
 * checks and the date picker stay out of the Request page's first load. Each form keeps its own server call and ends
 * in its own named button.
 */
export function JourneyForm({
  action,
  views: { release, outcome },
  form,
}: {
  action: JourneyAction;
  views: RequestJourneyView;
  form: FormProps;
}) {
  const router = useRouter();
  const { closure, agreed } = outcome;
  const body = (() => {
    switch (action) {
      case "release":
        return <ReleaseForm {...form} read={release} />;
      case "correctRelease":
        return release.release && <ReleaseForm {...form} read={release} correcting />;
      case "voidRelease":
        return <VoidReleaseForm {...form} />;
      case "close":
        return agreed && <MeasuredCloseForm {...form} agreed={agreed} release={release.release} />;
      case "closeWithoutResult":
        return <CloseWithoutResultForm {...form} noMeasurableImpactReason={outcome.noMeasurableImpactReason} />;
      case "correctClosure":
        return (
          closure && (
            <ClosureCorrectionForm
              {...form}
              closureKind={closure.kind}
              hasGuardrails={closure.kind === "measured" && closure.guardrails.length > 0}
              result={
                closure.kind === "measured"
                  ? closure.primary.kind === "numeric"
                    ? { kind: "numeric", unit: closure.primary.unit }
                    : { kind: "pass_fail" }
                  : null
              }
            />
          )
        );
      case "followUp":
        return <FollowUpForm {...form} onCreated={(id) => router.push(`/requests/${id}`)} />;
      case "handover":
        return <HandoverForm {...form} people={release.people} />;
    }
  })();
  // The popup may have opened before this code arrived, so it couldn't focus a field yet.
  return <FocusOnArrival>{body}</FocusOnArrival>;
}

/**
 * #565: the follow-up form on its own, for the Requests list's row menu, which reads no Journey. The list decides
 * where a created follow-up goes (it stays on the list); the Request page's JourneyForm opens the new Request.
 */
export function FollowUpJourneyForm({
  form,
  onCreated,
}: {
  form: Omit<FormProps, "onSaved">;
  onCreated: (followUpId: string) => void;
}) {
  return (
    <FocusOnArrival>
      <FollowUpForm {...form} onCreated={onCreated} />
    </FocusOnArrival>
  );
}
