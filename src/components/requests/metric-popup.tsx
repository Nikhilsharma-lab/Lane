"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { FieldError } from "@/components/forms/field-error";
import type { MetricDefinitionValues } from "@/components/metrics/metric-definition-form";
import { Dialog, DialogContent, DialogTrigger } from "@/components/popup/adaptive-dialog";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import { PHONE_PANEL } from "@/lib/use-media-query";
import { MetricPopupList } from "./metric-popup-list";
import { activeMetricNamed } from "./metric-popup-options";
import type { MetricLibrary } from "./use-metric-library";
import plan from "./measurement-plan-fields.module.css";
import styles from "./metric-popup.module.css";

const GuidedMetricForm = dynamic(
  () => import("@/components/metrics/guided-metric-form").then((module) => module.GuidedMetricForm),
  { loading: () => <p role="status">Loading metric setup…</p> },
);

const ALREADY_THERE = "A metric with this name already exists. Review it below, or change the name.";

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
 * it with nothing changed. Only Metric definitions are listed: the Pass/fail check is its own Goal card (#525).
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
  const [offer, setOffer] = useState<MetricChoice | null>(null);
  const [pending, setPending] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const offerButton = useRef<HTMLButtonElement>(null);
  const isAdding = adding !== null;

  // Back from Add, the list has focus again, the search's text as it was.
  useEffect(() => {
    if (open && !isAdding) focusList(search.current);
  }, [open, isAdding]);
  useEffect(() => {
    if (offer) offerButton.current?.focus();
  }, [offer]);

  const backToList = () => {
    setAdding(null);
    setOffer(null);
  };
  const pick = (choice: MetricChoice) => {
    if (choice.id !== selectedId) onPick(choice);
    setOpen(false);
  };

  async function addMetric(values: MetricDefinitionValues) {
    const known = activeMetricNamed(library.metrics, values.name);
    if (known) {
      setOffer(known);
      return { error: ALREADY_THERE };
    }
    const result = await library.add(values);
    if ("error" in result) return result;
    if (result.existing) {
      setOffer(result.metric);
      return { error: ALREADY_THERE };
    }
    pick(result.metric);
    return { ok: true as const };
  }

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
          title={isAdding ? "Add a metric" : guardrail ? "Choose a guardrail metric" : "Choose a metric"}
          description={
            isAdding
              ? "It joins the Metrics library and is picked for this Request."
              : "From your workspace’s Metrics library."
          }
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
          {isAdding ? (
            <div className={styles.add}>
              <GuidedMetricForm
                initialName={adding}
                onCancel={backToList}
                onSubmit={addMetric}
                onPendingChange={(busy) => {
                  setPending(busy);
                  onBusyChange?.(busy);
                }}
              />
              {offer && (
                <div className={styles.offer}>
                  <p>
                    {offer.name} · {metricUnitName(offer.unit)}
                  </p>
                  {offer.howCounted && <p>{offer.howCounted}</p>}
                  <Button ref={offerButton} type="button" disabled={pending} onClick={() => pick(offer)}>
                    Use this metric
                  </Button>
                </div>
              )}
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
              onAdd={(name) => {
                setAdding(name);
                setOffer(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
