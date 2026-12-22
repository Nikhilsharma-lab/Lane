"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/arc/button/button";
import { guardrailSchema, expectedImpactDraftSchema, type PlanImpactDraft } from "@/lib/request-impact";
import type { RequestType } from "@/lib/request-constants";
import {
  changeMetricUnit,
  measurementPlanSchema,
  measurementRequestTypeIssue,
  measurementUnitOptions,
} from "@/lib/request-measurement";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import {
  measurementEditorValue,
  measurementEditorChanges,
  editorMetricLabel,
  editorUnitOptions,
  shownPlanMetrics,
  type EditorPlan,
  type EditorPrimary,
  type EditorGuardrail,
} from "@/lib/request-measurement-editor";
import { MetricPopup } from "./metric-popup";
import { useMetricLibrary, type MetricLibrary } from "./use-metric-library";
import styles from "./measurement-plan-fields.module.css";
import { passFailDetails } from "@/lib/pass-fail-check";
import type { Metric } from "./measurement-plan-fields-controls";
import { MeasurementPlanFieldsPrimary } from "./measurement-plan-fields-primary";
import { MeasurementPlanFieldsMeasurement } from "./measurement-plan-fields-measurement";
import { MeasurementPlanFieldsGuardrails } from "./measurement-plan-fields-guardrails";

/** All saved formats use this one renderer and its controls. */
export function MeasurementPlanFields<T extends PlanImpactDraft>({
  value,
  onChange,
  orgId,
  ...props
}: {
  value: T;
  onChange: (value: T) => void;
  requestType: RequestType | null;
  disabled?: boolean;
  submitted?: boolean;
  layout?: "cards" | "plain";
  /** The workspace whose Metrics library the pickers offer (#198). */
  orgId?: string;
  onBusyChange?: (busy: boolean) => void;
}) {
  const source = JSON.stringify(expectedImpactDraftSchema.parse(value));
  const [editor, setEditor] = useState(() => ({
    source,
    plan: measurementEditorValue(value),
    startedBeforeLibrary: false,
  }));
  if (editor.source !== source) setEditor({ source, plan: measurementEditorValue(value), startedBeforeLibrary: false });
  const recovery = value.kind !== "measurement" ? value.guardrailEdit : undefined;
  const legacy = value.kind !== "measurement";
  const library = useMetricLibrary(orgId, value);
  // An older plan shows (and, once changed, saves) its metrics as the library's definitions (#198). Nothing is
  // written until the person changes something, so opening an older Request never rewrites it. Once the person is
  // in these fields before the library has answered, the plan stays as they have it when the answer lands.
  const shown = shownPlanMetrics(editor.plan, legacy ? null : library, editor.startedBeforeLibrary);
  const waiting = library.status !== "ready";
  return (
    <>
      <MeasurementFields
        value={shown.plan}
        legacy={legacy}
        library={library}
        unresolved={shown.unresolved}
        onFocus={() => {
          if (waiting && !editor.startedBeforeLibrary) setEditor({ ...editor, startedBeforeLibrary: true });
        }}
        onChange={(change) => {
          const next = shownPlanMetrics(change, legacy ? null : library, editor.startedBeforeLibrary).plan;
          const converted = measurementEditorChanges(next, value);
          const saved = { ...converted, ...(recovery ? { guardrailEdit: recovery } : {}) } as T;
          // Keep in-progress picker choices (e.g. a custom metric before it has a
          // name) even when the older saved format cannot encode that UI state.
          setEditor({
            source: JSON.stringify(expectedImpactDraftSchema.parse(saved)),
            plan: next,
            startedBeforeLibrary: editor.startedBeforeLibrary || waiting,
          });
          onChange(saved);
        }}
        {...props}
      />
      {recovery && value.kind !== "measurement" && (
        <div>
          <p>Finish or cancel the guardrail changes restored from your draft.</p>
          <Button
            type="button"
            variant="secondary"
            disabled={props.disabled || !guardrailSchema.safeParse(value.guardrail).success}
            onClick={() => {
              const next = { ...value };
              if (next.kind === "measurement") return;
              delete next.guardrailEdit;
              onChange(next);
            }}
          >
            Keep guardrail changes
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={props.disabled}
            onClick={() => {
              const next = { ...value };
              if (next.kind === "measurement") return;
              delete next.guardrailEdit;
              if (recovery.previous) next.guardrail = recovery.previous;
              else delete next.guardrail;
              onChange(next);
            }}
          >
            Cancel guardrail
          </Button>
        </div>
      )}
    </>
  );
}

function MeasurementFields({
  value,
  onChange,
  requestType,
  disabled = false,
  submitted = false,
  layout = "cards",
  legacy,
  library,
  unresolved,
  onBusyChange,
  onFocus,
}: {
  value: EditorPlan;
  onChange: (value: EditorPlan) => void;
  onFocus: () => void;
  requestType: RequestType | null;
  disabled?: boolean;
  submitted?: boolean;
  legacy: boolean;
  layout?: "cards" | "plain";
  library: MetricLibrary;
  unresolved: string[];
  onBusyChange?: (busy: boolean) => void;
}) {
  const prefix = useId();
  const addRef = useRef<HTMLButtonElement>(null);
  const windowRef = useRef<HTMLButtonElement>(null);
  const openDatesAfterMenu = useRef(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const focusAfterAdd = useRef<string | null>(null);
  const focusAfterRemove = useRef(false);
  const [notice, setNotice] = useState("");
  const [guardrailRows, setGuardrailRows] = useState(() => ({
    keys: value.guardrails.map((_, index) => index),
    nextKey: value.guardrails.length,
  }));
  if (guardrailRows.keys.length !== value.guardrails.length) {
    // A restored/replaced draft can supply a different number of rows.
    setGuardrailRows({
      keys: value.guardrails.map((_, index) => guardrailRows.nextKey + index),
      nextKey: guardrailRows.nextKey + value.guardrails.length,
    });
  }
  useEffect(() => {
    if (focusAfterRemove.current) {
      addRef.current?.focus();
      focusAfterRemove.current = false;
    }
    if (!focusAfterAdd.current) return;
    document.getElementById(focusAfterAdd.current)?.focus();
    focusAfterAdd.current = null;
  });
  const parsed = measurementPlanSchema.safeParse(value);
  const issues = legacy || parsed.success ? [] : parsed.error.issues;
  const error = (path: string, edited = false) =>
    submitted || edited ? issues.find((issue) => issue.path.join(".") === path)?.message : undefined;
  const primary = value.primary;
  const checkDetails = passFailDetails(primary);
  const measurement = value.measurement;
  const primaryException = requestType === "new_feature" && primary.noBaseline;
  const typeIssue = measurementRequestTypeIssue(
    legacy ? { kind: "metric", noBaseline: primary.noBaseline, baseline: primary.current } : value,
    requestType,
  );
  const changePrimary = (next: Partial<EditorPrimary>) => onChange({ ...value, primary: { ...primary, ...next } });
  const changeGuardrail = (index: number, next: Partial<EditorGuardrail>) =>
    onChange({
      ...value,
      guardrails: value.guardrails.map((guardrail, position) =>
        position === index ? { ...guardrail, ...next } : guardrail,
      ),
    });
  // A library metric's unit is the definition's (#198); only the older Metric format keeps its own unit choice.
  const unitOptionsOf = (metric: Metric) =>
    legacy
      ? editorUnitOptions(metric)
      : measurementUnitOptions(metric.key).filter((option) => option.value === metric.unit);
  function changeUnit(metric: Metric, next: Metric["unit"], update: (metric: Metric) => void) {
    const conversion = ["seconds", "minutes"].includes(metric.unit) && ["seconds", "minutes"].includes(next);
    if (
      metric.unit !== next &&
      !conversion &&
      (metric.current !== null ||
        ("target" in metric && metric.target !== null) ||
        ("limit" in metric && metric.limit !== null))
    ) {
      setNotice("Unit changed. Enter numbers in the new unit.");
    }
    update(changeMetricUnit(metric, next));
  }
  function changeMeasurement(next: Partial<EditorPlan["measurement"]>) {
    onChange({ ...value, measurement: { ...measurement, ...next } });
  }
  const metricPicker = (metric: Metric, path: string, update: (choice: MetricChoice) => void, guardrail = false) => {
    const definition =
      metric.key === "definition" ? library.metrics.find((choice) => choice.id === metric.definitionId) : undefined;
    const label =
      metric.key === "definition"
        ? (definition?.name ?? (metric.name.trim() || null))
        : metric.key && metric.key !== "check"
          ? editorMetricLabel(metric)
          : null;
    return (
      <MetricPopup
        id={`${prefix}-${path}-key`}
        label={label}
        selectedId={metric.key === "definition" ? (metric.definitionId ?? null) : null}
        guardrail={guardrail}
        disabled={disabled}
        library={library}
        error={error(`${path}.key`) || error(`${path}.name`)}
        onPick={update}
        onBusyChange={onBusyChange}
      />
    );
  };

  return (
    <section
      id="intake-expected-impact"
      aria-label="Measurement plan"
      tabIndex={-1}
      className={styles.plan}
      data-layout={layout}
      onFocus={onFocus}
    >
      <fieldset disabled={disabled} className={styles.body}>
        <MeasurementPlanFieldsPrimary
          value={value}
          onChange={onChange}
          primary={primary}
          metricPicker={metricPicker}
          setNotice={setNotice}
          unresolved={unresolved}
          prefix={prefix}
          legacy={legacy}
          disabled={disabled}
          error={error}
          changePrimary={changePrimary}
          checkDetails={checkDetails}
          primaryException={primaryException}
          unitOptionsOf={unitOptionsOf}
          changeUnit={changeUnit}
          requestType={requestType}
          typeIssue={typeIssue}
        />

        <MeasurementPlanFieldsMeasurement
          value={value}
          onChange={onChange}
          measurement={measurement}
          prefix={prefix}
          legacy={legacy}
          disabled={disabled}
          error={error}
          changeMeasurement={changeMeasurement}
          openDatesAfterMenuRef={openDatesAfterMenu}
          datesOpen={datesOpen}
          setDatesOpen={setDatesOpen}
          windowRef={windowRef}
        />

        <MeasurementPlanFieldsGuardrails
          value={value}
          onChange={onChange}
          guardrailRows={guardrailRows}
          setGuardrailRows={setGuardrailRows}
          focusAfterRemove={focusAfterRemove}
          focusAfterAddRef={focusAfterAdd}
          addRef={addRef}
          metricPicker={metricPicker}
          changeGuardrail={changeGuardrail}
          prefix={prefix}
          legacy={legacy}
          disabled={disabled}
          error={error}
          unitOptionsOf={unitOptionsOf}
          changeUnit={changeUnit}
        />
        {notice && (
          <p className={styles.hint} role="status">
            {notice}
          </p>
        )}
      </fieldset>
    </section>
  );
}
