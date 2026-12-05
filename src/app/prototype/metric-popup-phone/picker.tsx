"use client";
// PROTOTYPE (#505), throwaway: the metric popup's three views (the list, Add, a Standard metric) for the phone shapes
// B, C and D. A is the #495 popup unchanged (../add-metric/picker.tsx). Every view fills a pane that keeps one
// height whatever is typed and ends at the top of the on-screen keyboard (--kb, set by keyboard.tsx).

import { useState } from "react";
import { ChartNoAxesColumnIncreasing } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import type { MetricLibrary } from "@/components/requests/use-metric-library";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import plan from "@/components/requests/measurement-plan-fields.module.css";
import { OnePageGuide } from "../add-metric/guides";
import { List } from "../add-metric/picker";
import { StandardView } from "../add-metric/standard-view";
import type { Standard } from "../add-metric/standards";
import s from "./phone.module.css";

type View = { kind: "list" } | { kind: "add"; name: string } | { kind: "standard"; standard: Standard };
export type Look = { searchAt: "top" | "bottom"; focusSearch: boolean; pinActions: boolean };
export type Slot = "primary" | "guardrail";

export function usePicker(slot: Slot) {
  const [view, setView] = useState<View>({ kind: "list" });
  const [query, setQuery] = useState("");
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const back = () => {
    setView({ kind: "list" });
    setSubtitle(null);
  };
  const title =
    view.kind === "standard"
      ? view.standard.name
      : view.kind === "add"
        ? (subtitle ?? "Add a metric")
        : slot === "guardrail"
          ? "Choose a guardrail metric"
          : "Choose a metric";
  const description =
    view.kind === "list"
      ? "From your workspace’s Metrics library."
      : "Saved to your Metrics library and chosen for this Request.";
  const reset = () => {
    back();
    setQuery("");
  };
  return { view, setView, query, setQuery, setSubtitle, back, reset, title, description };
}
export type Picker = ReturnType<typeof usePicker>;

export function PickerBody({
  p,
  library,
  selectedId,
  look,
  onPick,
  log,
}: {
  p: Picker;
  library: MetricLibrary;
  selectedId: string | null;
  look: Look;
  onPick: (metric: MetricChoice) => void;
  log: (line: string) => void;
}) {
  if (p.view.kind === "list")
    return (
      <div className={s.pane} data-phone-picker="">
        <List
          library={library}
          selectedId={selectedId}
          query={p.query}
          onQuery={p.setQuery}
          onPick={onPick}
          searchAt={look.searchAt}
          focusSearch={look.focusSearch}
          onAdd={(name) => {
            p.setView({ kind: "add", name });
            log(`add “${name}”`);
          }}
          onStandard={(standard) => {
            p.setView({ kind: "standard", standard });
            log(`standard: ${standard.name}`);
          }}
        />
      </div>
    );
  return (
    <div className={s.pane} data-view="form" data-phone-picker="">
      <div className={s.formScroll} data-pin={look.pinActions || undefined}>
        {p.view.kind === "add" ? (
          <OnePageGuide
            initialName={p.view.name}
            library={library}
            host="request"
            onPicked={onPick}
            onCancel={p.back}
          />
        ) : (
          <StandardView
            standard={p.view.standard}
            library={library}
            host="request"
            onPicked={onPick}
            onBack={p.back}
            onCancel={p.back}
          />
        )}
      </div>
    </div>
  );
}

/** The form's field: a button that names the chosen metric. */
export function MetricField({
  slot,
  selected,
  onOpen,
}: {
  slot: Slot;
  selected: MetricChoice | null;
  onOpen: () => void;
}) {
  return (
    <div className={plan.field}>
      <Button
        id={`field-${slot}`}
        type="button"
        size="sm"
        variant="secondary"
        className={plan.compactButton}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        <ChartNoAxesColumnIncreasing className={plan.icon} aria-hidden="true" />
        <span className={plan.triggerText}>{selected?.name ?? "Choose a metric"}</span>
      </Button>
    </div>
  );
}

/** Taps on the prototype's own bar and keyboard never count as a press outside a popup. */
export const keepOpen = (event: { target: EventTarget | null; preventDefault: () => void }) => {
  if ((event.target as Element | null)?.closest?.("[data-proto-chrome]")) event.preventDefault();
};

/** When opening shows the list rather than the keyboard, focus lands on the list. */
export const focusList = (event: Event) => {
  event.preventDefault();
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>("[data-phone-picker] [role=listbox]")?.focus({ preventScroll: true }),
  );
};

/** B and D: the picker as a second sheet over the form's, one height whatever is typed. */
export function SheetPicker({
  slot,
  selected,
  library,
  look,
  onPick,
  log,
}: {
  slot: Slot;
  selected: MetricChoice | null;
  library: MetricLibrary;
  look: Look;
  onPick: (metric: MetricChoice) => void;
  log: (line: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const p = usePicker(slot);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) p.reset();
      }}
    >
      <MetricField slot={slot} selected={selected} onOpen={() => setOpen(true)} />
      <DialogContent
        title={p.title}
        description={p.description}
        layout="composer"
        sheetClassName={s.secondSheet}
        onOpenAutoFocus={look.focusSearch ? undefined : focusList}
        onPointerDownOutside={keepOpen}
        onInteractOutside={keepOpen}
        onEscapeKeyDown={(event) => {
          if (p.view.kind === "list") return;
          event.preventDefault();
          p.back();
        }}
      >
        <PickerBody
          p={p}
          library={library}
          selectedId={selected?.id ?? null}
          look={look}
          log={log}
          onPick={(metric) => {
            onPick(metric);
            log(`picked ${metric.name}`);
            setOpen(false);
            p.reset();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
