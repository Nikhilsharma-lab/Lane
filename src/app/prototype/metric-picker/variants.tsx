"use client";
// PROTOTYPE (#492), throwaway: four shapes for choosing a metric (primary or guardrail) in the Request form.
//   A  Today: the dropdown inside the form's scroll area (the real MeasurementMetricPicker, unchanged).
//   B  Popup over the Request form: Lane's popup (a bottom sheet under 640px), the list fills it.
//   C  Inline list: the list opens in the form itself, so the form is the only scroll area.
//   D  Side panel: a panel slides over the right of the Request form, as tall as the form.
// B, C and D share one list (metric-list.tsx) so they differ only in where it opens.

import { createContext, useContext, useRef, useState } from "react";
import { ChartNoAxesColumnIncreasing, ChevronDown } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { Drawer, DrawerContent } from "@/components/arc/drawer/drawer";
import { MeasurementMetricPicker } from "@/components/requests/measurement-metric-picker";
import type { MetricLibrary } from "@/components/requests/use-metric-library";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import plan from "@/components/requests/measurement-plan-fields.module.css";
import { AddMetric, MetricList } from "./metric-list";
import s from "./prototype.module.css";

export const VARIANTS = {
  A: "Today: dropdown in the form",
  B: "Popup over the form",
  C: "Inline list in the form",
  D: "Side panel over the form",
} as const;
export type Variant = keyof typeof VARIANTS;
export type AddMode = "replace" | "stack";

/** What every variant gets from the prototype: the composer to anchor a side panel in, and how B adds. */
export const Frame = createContext<{ composer: HTMLElement | null; addMode: AddMode; log: (line: string) => void }>({
  composer: null,
  addMode: "replace",
  log: () => {},
});

export type PickerProps = {
  id: string;
  selected: MetricChoice | null;
  guardrail: boolean;
  library: MetricLibrary;
  onPick: (metric: MetricChoice) => void;
};

const title = (guardrail: boolean) => (guardrail ? "Choose a guardrail metric" : "Choose a metric");

function Trigger({
  selected,
  guardrail,
  expanded,
  ...props
}: { selected: MetricChoice | null; guardrail: boolean; expanded?: boolean } & React.ComponentProps<typeof Button>) {
  return (
    <Button
      type="button"
      size="sm"
      variant="secondary"
      className={plan.compactButton}
      aria-label={guardrail ? "Guardrail metric" : "Metric"}
      aria-haspopup="dialog"
      aria-expanded={expanded}
      {...props}
    >
      <ChartNoAxesColumnIncreasing className={plan.icon} aria-hidden="true" />
      <span className={plan.triggerText}>{selected?.name ?? "Choose a metric"}</span>
      {expanded !== undefined && <ChevronDown className={plan.icon} data-open={expanded} aria-hidden="true" />}
    </Button>
  );
}

export function TodayPicker({ id, selected, guardrail, library, onPick }: PickerProps) {
  return (
    <MeasurementMetricPicker
      id={id}
      label={selected?.name ?? null}
      selectedId={selected?.id ?? null}
      passFailSelected={false}
      guardrail={guardrail}
      library={library}
      onPick={(choice) => choice !== "check" && onPick(choice)}
    />
  );
}

export function PopupPicker({ selected, guardrail, library, onPick }: PickerProps) {
  const { addMode, log } = useContext(Frame);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const finish = (metric: MetricChoice) => {
    onPick(metric);
    setAdding(null);
    setOpen(false);
  };
  const replacing = adding !== null && addMode === "replace";
  return (
    <div className={plan.field}>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setAdding(null);
          log(next ? `popup opened (${guardrail ? "guardrail" : "primary"})` : "popup closed");
        }}
      >
        <Trigger selected={selected} guardrail={guardrail} onClick={() => setOpen(true)} />
        <DialogContent
          title={replacing ? "Add a metric" : title(guardrail)}
          description={
            replacing
              ? "It joins the Metrics library and is picked for this Request."
              : "From your workspace’s Metrics library."
          }
          className={s.popup}
          overlayClassName={s.nestedOverlay}
          onEscapeKeyDown={(event) => {
            if (replacing) {
              event.preventDefault();
              setAdding(null);
            }
          }}
        >
          {replacing ? (
            <AddMetric name={adding} library={library} onPicked={finish} onCancel={() => setAdding(null)} />
          ) : (
            <MetricList
              library={library}
              selectedId={selected?.id ?? null}
              guardrail={guardrail}
              scroll="own"
              onPick={finish}
              onAdd={setAdding}
            />
          )}
        </DialogContent>
      </Dialog>
      {addMode === "stack" && (
        <Dialog open={adding !== null} onOpenChange={(next) => !next && setAdding(null)}>
          <DialogContent
            title="Add a metric"
            description="It joins the Metrics library and is picked for this Request."
            className={s.stacked}
            overlayClassName={s.stackedOverlay}
          >
            {adding !== null && (
              <AddMetric name={adding} library={library} onPicked={finish} onCancel={() => setAdding(null)} />
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

export function InlinePicker({ selected, guardrail, library, onPick }: PickerProps) {
  const { log } = useContext(Frame);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    setAdding(null);
    trigger.current?.focus();
  };
  return (
    <div className={`${plan.field} ${s.inlineField}`}>
      <Trigger
        ref={trigger}
        selected={selected}
        guardrail={guardrail}
        expanded={open}
        onClick={() => {
          if (open) return close();
          setOpen(true);
          log(`inline list opened (${guardrail ? "guardrail" : "primary"})`);
          requestAnimationFrame(() => trigger.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
        }}
      />
      {open && (
        <div className={s.inline} role="group" aria-label={adding ? "Add a metric" : title(guardrail)}>
          {adding !== null ? (
            <AddMetric
              name={adding}
              library={library}
              onPicked={(metric) => {
                onPick(metric);
                close();
              }}
              onCancel={() => setAdding(null)}
            />
          ) : (
            <MetricList
              library={library}
              selectedId={selected?.id ?? null}
              guardrail={guardrail}
              scroll="form"
              firstRows={8}
              onEscape={close}
              onPick={(metric) => {
                onPick(metric);
                close();
              }}
              onAdd={setAdding}
            />
          )}
        </div>
      )}
    </div>
  );
}

export function SidePanelPicker({ selected, guardrail, library, onPick }: PickerProps) {
  const { composer, log } = useContext(Frame);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const finish = (metric: MetricChoice) => {
    onPick(metric);
    setAdding(null);
    setOpen(false);
  };
  return (
    <div className={plan.field}>
      <Drawer
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setAdding(null);
          log(next ? `side panel opened (${guardrail ? "guardrail" : "primary"})` : "side panel closed");
        }}
      >
        <Trigger selected={selected} guardrail={guardrail} onClick={() => setOpen(true)} />
        <DrawerContent
          side="right"
          container={composer}
          title={adding !== null ? "Add a metric" : title(guardrail)}
          description={
            adding !== null
              ? "It joins the Metrics library and is picked for this Request."
              : "From your workspace’s Metrics library."
          }
          className={s.side}
          onEscapeKeyDown={(event) => {
            if (adding !== null) {
              event.preventDefault();
              setAdding(null);
            }
          }}
        >
          {adding !== null ? (
            <AddMetric name={adding} library={library} onPicked={finish} onCancel={() => setAdding(null)} />
          ) : (
            <MetricList
              library={library}
              selectedId={selected?.id ?? null}
              guardrail={guardrail}
              scroll="own"
              onPick={finish}
              onAdd={setAdding}
            />
          )}
        </DrawerContent>
      </Drawer>
    </div>
  );
}

export const PICKERS: Record<Variant, (props: PickerProps) => React.ReactNode> = {
  A: TodayPicker,
  B: PopupPicker,
  C: InlinePicker,
  D: SidePanelPicker,
};
