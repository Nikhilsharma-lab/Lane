"use client";
// PROTOTYPE (#492), throwaway. A stand-in for the New Request composer at its real size, with its own scroll area,
// the three Goal cards decided in #491, and the picker variant chosen in the bar. Nothing is saved.

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, CalendarDays, Monitor, Plus, Users, X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Textarea } from "@/components/arc/textarea/textarea";
import { RadioCards } from "@/components/arc/radio-cards/radio-cards";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import type { MetricChoice } from "@/lib/metric-definition-rules";
import dialog from "@/components/arc/dialog/dialog.module.css";
import intake from "@/app/(app)/intake/intake-form.module.css";
import plan from "@/components/requests/measurement-plan-fields.module.css";
import { LIBRARY_SIZES, useProtoLibrary, type LibrarySize } from "./library";
import { Frame, PICKERS, VARIANTS, type AddMode, type Variant } from "./variants";
import s from "./prototype.module.css";

const GOALS = [
  {
    value: "metric",
    label: "Metric",
    description:
      "A number that should move after release, such as sign-up rate. Pick it from the Metrics library and say where it should end up.",
  },
  {
    value: "check",
    label: "Pass/fail check",
    description: "A yes-or-no result someone can confirm after release, such as “keyboard users can finish checkout”.",
  },
  {
    value: "none",
    label: "No measurable impact",
    description:
      "Nothing to measure after release, such as a design bug, an asset, a copy change or design debt. Say why; it’s left out of every total.",
  },
];

export function MetricPickerPrototype() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const variant = (params.get("variant") ?? "B") as Variant;
  const size = (params.get("library") ?? "long") as LibrarySize;
  const addMode = (params.get("add") ?? "replace") as AddMode;
  const canAdd = params.get("role") !== "viewer";
  const library = useProtoLibrary(size, canAdd);
  const Picker = PICKERS[variant] ?? PICKERS.B;

  const [goal, setGoal] = useState("metric");
  const [primary, setPrimary] = useState<MetricChoice | null>(null);
  const [guardrails, setGuardrails] = useState<{ key: number; metric: MetricChoice | null }[]>([]);
  const [composer, setComposer] = useState<HTMLElement | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [wide, setWide] = useState(false);
  useEffect(() => setWide(window.innerWidth > 1100), []);
  const log = (line: string) => setEvents((list) => [line, ...list].slice(0, 6));

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const keys = Object.keys(VARIANTS) as Variant[];
  const cycle = (by: number) => set("variant", keys[(keys.indexOf(variant) + by + keys.length) % keys.length]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, [contenteditable], [role=radiogroup], [role=dialog]")) return;
      if (event.key === "ArrowLeft") cycle(-1);
      if (event.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const measured = goal === "metric" || goal === "check";
  return (
    <AppMotionFeatures>
      <Frame.Provider value={{ composer, addMode, log }}>
        <div className={dialog.overlay} />
        <div ref={setComposer} className={dialog.content} data-layout="composer" role="dialog" aria-label="New Request">
          <div className={dialog.header}>
            <h2 className={dialog.title}>New Request</h2>
            <button type="button" className={dialog.close} aria-label="Close dialog">
              <X strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <div className={dialog.body}>
            <div className={`${intake.composer} ${intake.dialog}`}>
              <div className={intake.scroll}>
                <div className={s.form}>
                  <Input
                    label="Title"
                    hideLabel
                    className={intake.title}
                    defaultValue="Make checkout errors easier to recover from"
                  />
                  <Textarea
                    label="Description"
                    hideLabel
                    className={intake.description}
                    rows={3}
                    defaultValue={
                      "People who mistype a card number lose everything they entered and start over. Support hears about it weekly."
                    }
                  />
                  <div className={s.goal}>
                    <h2 className={s.goalTitle}>Goal</h2>
                    <RadioCards layout="list" options={GOALS} value={goal} onValueChange={setGoal} aria-label="Goal" />
                  </div>
                  {measured && (
                    <Input
                      label="PRD or brief"
                      description="Needed before this can be picked up. A file or a link."
                      placeholder="Paste a link"
                    />
                  )}
                  {goal === "metric" && (
                    <section className={plan.plan} aria-label="Request measurement">
                      <div className={plan.body}>
                        <section className={`${plan.section} ${plan.primarySection}`} aria-label="Primary metric">
                          <div className={plan.primaryHeader}>
                            <header className={plan.sectionHeader}>
                              <h2>Primary metric</h2>
                            </header>
                            <div className={plan.metricRow}>
                              <Picker
                                id="primary"
                                selected={primary}
                                guardrail={false}
                                library={library}
                                onPick={(metric) => {
                                  setPrimary(metric);
                                  log(`primary → ${metric.name}`);
                                }}
                              />
                            </div>
                          </div>
                          {primary && (
                            <div className={s.values}>
                              <Input label="Current value" placeholder="—" />
                              <ArrowRight data-icon-size="md" aria-hidden="true" className={s.arrow} />
                              <Input label="Goal after release (optional)" placeholder="—" />
                            </div>
                          )}
                        </section>
                        <section className={plan.section} aria-label="Measurement">
                          <header className={plan.sectionHeader}>
                            <h2>Define measurement</h2>
                          </header>
                          <div className={plan.measurementPills}>
                            <Button type="button" size="sm" variant="secondary" className={plan.compactButton}>
                              <Users className={plan.icon} aria-hidden="true" />
                              All users
                            </Button>
                            <Button type="button" size="sm" variant="secondary" className={plan.compactButton}>
                              <Monitor className={plan.icon} aria-hidden="true" />
                              All platforms
                            </Button>
                            <Button type="button" size="sm" variant="secondary" className={plan.compactButton}>
                              <CalendarDays className={plan.icon} aria-hidden="true" />
                              30 days after release
                            </Button>
                          </div>
                        </section>
                        {guardrails.map((row, index) => (
                          <section key={row.key} className={plan.section} aria-label={`Guardrail ${index + 1}`}>
                            <header className={plan.sectionHeader}>
                              <h2>
                                Guardrail<span className={plan.optional}>Optional</span>
                              </h2>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setGuardrails((list) => list.filter((item) => item.key !== row.key))}
                              >
                                Remove
                              </Button>
                            </header>
                            <div className={plan.guardrailControls}>
                              <Picker
                                id={`guardrail-${row.key}`}
                                selected={row.metric}
                                guardrail
                                library={library}
                                onPick={(metric) => {
                                  setGuardrails((list) =>
                                    list.map((item) => (item.key === row.key ? { ...item, metric } : item)),
                                  );
                                  log(`guardrail ${index + 1} → ${metric.name}`);
                                }}
                              />
                            </div>
                          </section>
                        ))}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className={plan.addGuardrail}
                          disabled={guardrails.length >= 3}
                          onClick={() => setGuardrails((list) => [...list, { key: Date.now(), metric: null }])}
                        >
                          <Plus className={plan.icon} aria-hidden="true" />
                          {guardrails.length ? "Add another guardrail" : "Add guardrail"}
                        </Button>
                      </div>
                    </section>
                  )}
                  {goal !== "metric" && (
                    <p className={s.note}>
                      The metric picker shows only under Metric. Pick Metric to try the variants.
                    </p>
                  )}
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
          </div>
        </div>

        <details className={s.readout} open={wide}>
          <summary>State</summary>
          {JSON.stringify(
            {
              variant,
              library: `${library.metrics.length} metrics`,
              addMode,
              canAdd,
              goal,
              primary: primary?.name ?? null,
              guardrails: guardrails.map((row) => row.metric?.name ?? null),
              events,
            },
            null,
            2,
          )}
        </details>
        <div className={s.bar} role="toolbar" aria-label="Prototype switcher">
          <button type="button" onClick={() => cycle(-1)} aria-label="Previous variant">
            ←
          </button>
          <span className={s.barLabel}>{`${variant} · ${VARIANTS[variant]}`}</span>
          <button type="button" onClick={() => cycle(1)} aria-label="Next variant">
            →
          </button>
          <select
            className={s.wideOnly}
            aria-label="Library"
            value={size}
            onChange={(event) => set("library", event.target.value)}
          >
            {Object.entries(LIBRARY_SIZES).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            className={s.wideOnly}
            aria-label="Who is filing"
            value={canAdd ? "member" : "viewer"}
            onChange={(event) => set("role", event.target.value)}
          >
            <option value="member">Member (can add)</option>
            <option value="viewer">Guest (can’t add)</option>
          </select>
          {variant === "B" && (
            <select
              className={s.wideOnly}
              aria-label="Add a metric opens"
              value={addMode}
              onChange={(event) => set("add", event.target.value)}
            >
              <option value="replace">Add: replaces the list</option>
              <option value="stack">Add: a second popup</option>
            </select>
          )}
        </div>
      </Frame.Provider>
    </AppMotionFeatures>
  );
}
