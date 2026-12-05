"use client";
// PROTOTYPE (#505), throwaway. The New Request form as Lane's popup (a bottom sheet under 640px), with the metric popup
// in four phone shapes behind ?variant=. Options sit behind the bar at the top, out of the way of the sheets' bottoms
// and the keyboard. Nothing is saved.

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { loadBehaviour } from "@/components/popup/load-behaviour";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import intake from "@/app/(app)/intake/intake-form.module.css";
import plan from "@/components/requests/measurement-plan-fields.module.css";
import { LIBRARY_SIZES, useProtoLibrary, type LibrarySize } from "../metric-picker/library";
import { MetricPopup } from "../add-metric/picker";
import { SimKeyboard, useKeyboard } from "./keyboard";
import { MetricField, PickerBody, SheetPicker, focusList, keepOpen, usePicker, type Look, type Slot } from "./picker";
import s from "./phone.module.css";

export const VARIANTS = {
  A: "Sheet over the sheet, as built",
  B: "Second sheet, one height",
  C: "Inside the form’s sheet",
  D: "Second sheet, search at the bottom",
} as const;
type Variant = keyof typeof VARIANTS;

export function PhonePrototype() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const variant = (params.get("variant") ?? "A") as Variant;
  const size = (params.get("library") ?? "long") as LibrarySize;
  const canAdd = params.get("role") !== "viewer";
  const [touch, setTouch] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- prototype: a phone's own keyboard by default
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const keyboardMode = (params.get("keyboard") ?? (touch ? "real" : "sim")) as "sim" | "real";
  const look: Look = {
    searchAt: variant === "D" ? "bottom" : "top",
    focusSearch: params.get("opens") !== "list",
    pinActions: params.get("actions") !== "end",
  };
  const library = useProtoLibrary(size, canAdd);
  const keyboard = useKeyboard(keyboardMode);
  const [composer, setComposer] = useState(false);
  const [picked, setPicked] = useState<Record<Slot, MetricChoice | null>>({ primary: null, guardrail: null });
  const [picking, setPicking] = useState<Slot | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [options, setOptions] = useState(false);
  const log = (line: string) => setEvents((list) => [line, ...list].slice(0, 5));
  const inForm = usePicker(picking ?? "primary");
  // Lane's popup becomes the phone sheet only once its phone code has loaded; open the form after that.
  useEffect(() => {
    void loadBehaviour().then(() => setComposer(true));
  }, []);
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const keys = Object.keys(VARIANTS) as Variant[];
  const cycle = (by: number) => set("variant", keys[(keys.indexOf(variant) + by + keys.length) % keys.length]);
  const pick = (slot: Slot) => (metric: MetricChoice) => setPicked((now) => ({ ...now, [slot]: metric }));
  const leavePicking = () => {
    const slot = picking;
    setPicking(null);
    inForm.reset();
    requestAnimationFrame(() => document.getElementById(`field-${slot}`)?.focus());
  };

  const field = (slot: Slot) => {
    if (variant === "A")
      return (
        <MetricPopup
          selected={picked[slot]}
          guardrail={slot === "guardrail"}
          library={library}
          variant="B"
          icons={false}
          onPick={pick(slot)}
          log={log}
        />
      );
    if (variant === "C") return <MetricField slot={slot} selected={picked[slot]} onOpen={() => setPicking(slot)} />;
    return (
      <SheetPicker slot={slot} selected={picked[slot]} library={library} look={look} onPick={pick(slot)} log={log} />
    );
  };
  const inFormSlot = variant === "C" ? picking : null;

  return (
    <AppMotionFeatures>
      <main className={s.page}>
        <p>The New Request form opens by itself. Narrow the window under 640px, or open this page on a phone.</p>
        <Button type="button" onClick={() => setComposer(true)}>
          New Request
        </Button>
      </main>
      <Dialog open={composer} onOpenChange={setComposer}>
        <DialogContent
          title={inFormSlot ? inForm.title : "New Request"}
          description={inFormSlot ? inForm.description : undefined}
          layout="composer"
          onPointerDownOutside={keepOpen}
          onInteractOutside={keepOpen}
          onOpenAutoFocus={(event) => event.preventDefault()}
          onEscapeKeyDown={(event) => {
            if (!inFormSlot) return;
            event.preventDefault();
            if (inForm.view.kind === "list") leavePicking();
            else inForm.back();
          }}
        >
          {inFormSlot ? (
            <div className={s.inForm}>
              <div className={s.backRow}>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={inForm.view.kind === "list" ? leavePicking : inForm.back}
                >
                  <ChevronLeft data-icon-size="sm" aria-hidden="true" />
                  {inForm.view.kind === "list" ? "Request" : "Metrics"}
                </Button>
              </div>
              <PickerBody
                p={inForm}
                library={library}
                selectedId={picked[inFormSlot]?.id ?? null}
                look={look}
                log={log}
                onPick={(metric) => {
                  pick(inFormSlot)(metric);
                  log(`picked ${metric.name}`);
                  leavePicking();
                }}
              />
              {!look.focusSearch && inForm.view.kind === "list" && <FocusListOnMount />}
            </div>
          ) : (
            <RequestForm field={field} />
          )}
        </DialogContent>
      </Dialog>

      {keyboard.showSim && <SimKeyboard />}
      <div className={s.bar} role="toolbar" aria-label="Prototype switcher" data-proto-chrome="">
        <div className={s.barRow}>
          <button type="button" onClick={() => cycle(-1)} aria-label="Previous variant">
            ←
          </button>
          <span className={s.barLabel}>{`${variant} · ${VARIANTS[variant]}`}</span>
          <button type="button" onClick={() => cycle(1)} aria-label="Next variant">
            →
          </button>
          <button type="button" aria-expanded={options} onClick={() => setOptions((open) => !open)}>
            {options ? "Close" : "Options"}
          </button>
        </div>
        {options && (
          <div className={s.options}>
            <Chips
              label="Keyboard"
              value={keyboardMode}
              set={(v) => set("keyboard", v)}
              choices={{ sim: "Simulated", real: "This device’s" }}
            />
            <Chips
              label="Opens with"
              value={look.focusSearch ? "keyboard" : "list"}
              set={(v) => set("opens", v)}
              choices={{ keyboard: "Keyboard up", list: "List, keyboard down" }}
            />
            <Chips
              label="Add’s buttons"
              value={look.pinActions ? "pinned" : "end"}
              set={(v) => set("actions", v)}
              choices={{ pinned: "Pinned", end: "At the end" }}
            />
            <Chips label="Library" value={size} set={(v) => set("library", v)} choices={LIBRARY_SIZES} />
            <Chips
              label="Who"
              value={canAdd ? "member" : "viewer"}
              set={(v) => set("role", v)}
              choices={{ member: "Member", viewer: "Guest" }}
            />
            <pre className={s.readout}>
              {JSON.stringify(
                {
                  keyboardInset: keyboard.inset,
                  visualViewport: keyboard.viewport,
                  primary: picked.primary?.name ?? null,
                  guardrail: picked.guardrail?.name ?? null,
                  events,
                },
                null,
                2,
              )}
            </pre>
            <p className={s.hint}>
              A builds on Lane’s popup unchanged; A ignores “Opens with” and “Add’s buttons”. Type “Refunds per week” to
              reach Add.
            </p>
          </div>
        )}
      </div>
    </AppMotionFeatures>
  );
}

function FocusListOnMount() {
  useEffect(() => focusList(new Event("open")), []);
  return null;
}

function Chips<T extends string>({
  label,
  value,
  set,
  choices,
}: {
  label: string;
  value: T;
  set: (value: T) => void;
  choices: Record<T, string>;
}) {
  return (
    <div className={s.chips}>
      <span>{label}</span>
      {(Object.keys(choices) as T[]).map((key) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => set(key)}>
          {choices[key]}
        </button>
      ))}
    </div>
  );
}

/** A stand-in for the New Request form at its real length, so the form's own sheet scrolls as it does. */
function RequestForm({ field }: { field: (slot: Slot) => ReactNode }) {
  return (
    <div className={`${intake.composer} ${intake.dialog}`}>
      <div className={intake.scroll}>
        <div className={s.form}>
          <Input
            label="Title"
            hideLabel
            className={intake.title}
            defaultValue="Make checkout errors easier to recover from"
          />
          <p className={s.note}>
            People who hit a payment error mostly give up. Show what went wrong and keep their cart. (The description
            field.)
          </p>
          <p className={s.note}>Goal: Metric (the three Goal cards sit here).</p>
          <section className={plan.section} aria-label="Primary metric">
            <header className={plan.sectionHeader}>
              <h2>Primary metric</h2>
            </header>
            {field("primary")}
          </section>
          <section className={plan.section} aria-label="Guardrail">
            <header className={plan.sectionHeader}>
              <h2>
                Guardrail<span className={plan.optional}>Optional</span>
              </h2>
            </header>
            {field("guardrail")}
          </section>
          <p className={s.note}>PRD or brief (a file or a link) sits here.</p>
        </div>
      </div>
      <div className={intake.footer}>
        <div className={s.footerActions}>
          <Button type="button" variant="ghost">
            Cancel
          </Button>
          <Button type="button">Review Request</Button>
        </div>
      </div>
    </div>
  );
}
