"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { FieldError } from "@/components/forms/field-error";
import type { MetricDefinitionValues } from "@/components/metrics/metric-definition-form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/popup/adaptive-dialog";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import type { StandardMetric, StandardMetricAnswers } from "@/lib/standard-metrics";
import { PHONE_PANEL } from "@/lib/use-media-query";
import { MetricPopupList } from "./metric-popup-list";
import { activeMetricNamed } from "./metric-popup-options";
import type { MetricLibrary } from "./use-metric-library";
import plan from "./measurement-plan-fields.module.css";
import styles from "./metric-popup.module.css";

const StandardMetricForm = dynamic(
  () => import("@/components/metrics/standard-metric-form").then((module) => module.StandardMetricForm),
  { loading: () => <p role="status">Loading metric setup…</p> },
);
const GuidedMetricForm = dynamic(
  () => import("@/components/metrics/guided-metric-form").then((module) => module.GuidedMetricForm),
  { loading: () => <p role="status">Loading metric setup…</p> },
);

/**
 * Where focus rests on the list. On wider screens it's the search. On a phone (#505) the list opens with the keyboard
 * down so 5 or 6 metrics show, so focus rests on the popup itself; tapping the search raises the keyboard.
 */
function focusList(
  search: HTMLInputElement | null,
  popup: EventTarget | null = search?.closest('[role="dialog"]') ?? null,
) {
  if (!window.matchMedia(PHONE_PANEL).matches) search?.focus();
  else if (popup instanceof HTMLElement) popup.focus({ preventScroll: true });
}

/**
 * Choosing the main metric or a guardrail (#526, decided in #492): the form's field is a button naming the metric, and
 * it opens one popup over the Request form, nested over the composer as "Custom date range…" is. The popup has two
 * views: the list (metric-popup-list.tsx), and Add, which "Add 'X' to the Metrics library" swaps in. Cancel or Escape
 * in Add returns to the list with the search kept; picking or saving closes the popup; Escape or × on the list closes
 * it with nothing changed. Only Metric definitions are listed: the Pass/fail check is its own Goal card (#525). Add is the
 * one-page Add (#528); a name the library already has offers that metric ("Use this metric") in place of adding. A
 * Standard metric row (#529) swaps in a third view, its questions, which saves and offers the same way as Add.
 *
 * On a phone (#527, decided in #505) it is a second sheet over the form's sheet, one height in every view, ending at
 * the top of the on-screen keyboard (adaptive-dialog.tsx `fixedSheet`); its stylesheet hides the description, the
 * count line and the rows' second lines while the keyboard is up, and pins Add's actions. Back closes only this sheet.
 */
export function MetricPopup({
  id,
  label,
  selectedId,
  guardrail = false,
  disabled,
  error,
  library,
  onPick,
  onBusyChange,
}: {
  id: string;
  /** What the field shows: the selected metric's name, or nothing yet. */
  label: string | null;
  selectedId: string | null;
  guardrail?: boolean;
  disabled?: boolean;
  error?: string;
  library: MetricLibrary;
  onPick: (choice: MetricChoice) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  /** The name being added, while the Add view replaces the list. */
  const [adding, setAdding] = useState<string | null>(null);
  /** The Standard metric whose questions replace the list (#529). */
  const [standard, setStandard] = useState<StandardMetric | null>(null);
  const [pending, setPending] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const isAdding = adding !== null || standard !== null;

  // Back from Add, the list has focus again, the search's text as it was.
  useEffect(() => {
    if (open && !isAdding) focusList(search.current);
  }, [open, isAdding]);

  const backToList = () => {
    setAdding(null);
    setStandard(null);
  };
  const pick = (choice: MetricChoice) => {
    if (choice.id !== selectedId) onPick(choice);
    setOpen(false);
  };

  async function picked(saving: ReturnType<MetricLibrary["add"]>) {
    const result = await saving;
    if ("error" in result) return result;
    // Someone added the name meanwhile: the library now holds it, so the form offers it ("Use this metric").
    if (!result.existing) pick(result.metric);
    return { ok: true as const };
  }
  const addMetric = (values: MetricDefinitionValues) => picked(library.add(values));
  const addStandard = (answers: StandardMetricAnswers) => picked(library.addStandard(answers));
  /** Add and a Standard metric's questions save the same way, and offer a name the library already has. */
  const addProps = {
    existingNamed: (name: string) => activeMetricNamed(library.metrics, name),
    onUseExisting: pick,
    onCancel: backToList,
    onPendingChange: (busy: boolean) => {
      setPending(busy);
      onBusyChange?.(busy);
    },
  };

  return (
    <div className={plan.field}>
      <Dialog
        open={open}
        dismissible={!pending}
        onOpenChange={(next) => {
          // Each opening starts on the list with an empty search; closing leaves the views as they were while it fades.
          if (next) {
            setQuery("");
            backToList();
          }
          setOpen(next);
        }}
      >
        <DialogTrigger asChild>
          <Button
            role="combobox"
            id={id}
            aria-expanded={open}
            aria-controls={`${id}-popup`}
            type="button"
            size="sm"
            variant="secondary"
            className={plan.compactButton}
            disabled={disabled}
            aria-label={guardrail ? "Guardrail metric" : "Metric"}
            aria-invalid={!!error || undefined}
            aria-describedby={`${id}-value${error ? ` ${id}-error` : ""}`}
          >
            <ChartNoAxesColumnIncreasing className={plan.icon} aria-hidden="true" />
            <span id={`${id}-value`} className={plan.triggerText}>
              {label ?? "Choose a metric"}
            </span>
          </Button>
        </DialogTrigger>
        <DialogContent
          title={
            standard
              ? standard.name
              : isAdding
                ? "Add a metric"
                : guardrail
                  ? "Choose a guardrail metric"
                  : "Choose a metric"
          }
          description={
            isAdding
              ? "Saved to your Metrics library and chosen for this Request."
              : "From your workspace’s Metrics library."
          }
          id={`${id}-popup`}
          className={styles.popup}
          overlayClassName={styles.overlay}
          fixedSheet
          sheetClassName={styles.sheet}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focusList(search.current, event.target);
          }}
          // The composer underneath hears none of the popup's keys, and Escape closes only the popup.
          onKeyDown={(event) => event.stopPropagation()}
          onEscapeKeyDown={(event) => {
            event.stopPropagation();
            if (isAdding) {
              event.preventDefault();
              if (!pending) backToList();
            }
          }}
        >
          {standard ? (
            <div className={styles.add}>
              <StandardMetricForm metric={standard} {...addProps} onSubmit={addStandard} />
            </div>
          ) : adding !== null ? (
            <div className={styles.add}>
              <GuidedMetricForm initialName={adding} {...addProps} onSubmit={addMetric} />
            </div>
          ) : (
            <MetricPopupList
              library={library}
              query={query}
              onQueryChange={setQuery}
              selectedId={selectedId}
              guardrail={guardrail}
              searchRef={search}
              onPick={pick}
              onStandard={setStandard}
              onAdd={setAdding}
            />
          )}
        </DialogContent>
      </Dialog>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
