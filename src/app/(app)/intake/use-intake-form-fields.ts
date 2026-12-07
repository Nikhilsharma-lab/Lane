"use client";

import {
  useCallback,
  useMemo,
  useRef,
  type ComponentProps,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";

import { requestSchema, newRequestSchemaFor, type RequestInput } from "@/lib/request-schema";
import type { ExpectedImpactDraft } from "@/lib/request-impact";
import { createEmptyMeasurementPlan } from "@/lib/request-measurement";
import { editChangesContent, requestEditSourceSchema, type requestEditValues } from "@/lib/request-edit";

import type RequestEditor from "./intake-form";
import { hasText, parseExpectedImpact, shownFields } from "./intake-form-model";

type Props = ComponentProps<typeof RequestEditor>;

export function useIntakeFormFields({
  editing,
  withoutPrediction,
  initialValues,
  original,
  draftEditedRef,
  setLinkOpen,
}: {
  editing: Props["editing"];
  withoutPrediction: boolean;
  initialValues: RequestInput;
  original: ReturnType<typeof requestEditValues> | null;
  draftEditedRef: RefObject<boolean>;
  setLinkOpen: Dispatch<SetStateAction<boolean>>;
}) {
  const {
    control,
    register,
    handleSubmit,
    getValues,
    reset,
    setError,
    setFocus,
    setValue,
    subscribe,
    trigger,
    formState: { errors, isSubmitted },
  } = useForm<RequestInput, unknown, RequestInput>({
    // A Guest's new Request is checked without a prediction (#212).
    resolver: zodResolver(
      (editing ? requestEditSourceSchema : newRequestSchemaFor(withoutPrediction)) as typeof requestSchema,
    ),
    defaultValues: initialValues,
  });

  // Typing in the title and description renders nothing: both fields are uncontrolled, and the
  // form watches only the values it shows (the properties row, the earlier-draft details, the
  // measurement editor's own value). A whole-form watch would hand out a fresh clone of every
  // value on each keystroke and render the entire composer with it. The draft is persisted on
  // every change through the render-free subscription below.
  const [affectedPeople, desiredChange, observedEvidence, uncertainty, projectId, requestType, priority, labelKeys] =
    useWatch({ control, name: shownFields });
  // #280 (B8): only a changed description is checked again; a new title keeps the saved judgement and framing.
  const descriptionUnchanged = useWatch({
    control,
    name: "description",
    compute: (description) => Boolean(editing && original && description?.trim() === original.description),
  });
  const hasLink = useWatch({ control, name: "usefulLink", compute: hasText });
  // #280 (B9): an edit that changes the Request's content clears every review answer; the footer says whose.
  const valuesChangeContent = useWatch({
    control,
    compute: (values) => Boolean(editing && original && editChangesContent(values, original, original)),
  });
  // Expected impact keeps its identity until its content changes, so the measurement editor can
  // skip every render its own value did not cause.
  const expectedImpact = useWatch({ control, name: "expectedImpact", compute: parseExpectedImpact });
  const changeExpectedImpact = useCallback(
    (value: ExpectedImpactDraft) => {
      draftEditedRef.current = true;
      setValue("expectedImpact", value, { shouldDirty: true, shouldValidate: isSubmitted });
    },
    [isSubmitted, setValue],
  );
  // Choosing "No measurable impact" keeps the measured plan typed so far; switching back restores it (#153).
  const measuredPlanBeforeChoice = useRef<ExpectedImpactDraft | null>(null);
  const chooseImpact = useCallback(
    (choice: "measure" | "none") => {
      const current = getValues("expectedImpact");
      if (choice === "none") {
        if (current?.kind === "no_measurable_impact") return;
        if (current) measuredPlanBeforeChoice.current = parseExpectedImpact(current);
        changeExpectedImpact({ kind: "no_measurable_impact", reason: "" });
        return;
      }
      if (current?.kind !== "no_measurable_impact") return;
      changeExpectedImpact(measuredPlanBeforeChoice.current ?? createEmptyMeasurementPlan());
    },
    [changeExpectedImpact, getValues],
  );
  const currentValues = useMemo(
    () => ({
      affectedPeople: affectedPeople ?? "",
      desiredChange: desiredChange ?? "",
      observedEvidence: observedEvidence ?? "",
      uncertainty: uncertainty ?? "",
      projectId: projectId ?? null,
      requestType: requestType ?? null,
      labelKeys,
      priority: priority ?? "none",
      expectedImpact,
    }),
    [
      affectedPeople,
      desiredChange,
      observedEvidence,
      uncertainty,
      projectId,
      requestType,
      priority,
      labelKeys,
      expectedImpact,
    ],
  );

  async function finishLink() {
    if (await trigger("usefulLink")) setLinkOpen(false);
    else setFocus("usefulLink");
  }
  return {
    control,
    register,
    handleSubmit,
    getValues,
    reset,
    setError,
    setFocus,
    setValue,
    subscribe,
    errors,
    isSubmitted,
    descriptionUnchanged,
    hasLink,
    valuesChangeContent,
    changeExpectedImpact,
    chooseImpact,
    currentValues,
    finishLink,
  };
}
