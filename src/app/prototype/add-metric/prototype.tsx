"use client";
// PROTOTYPE (#495), throwaway. Two hosts for the same Add metric flow: the metric popup over the New Request form
// (?host=request) and Settings → Metrics (?host=settings). The bar switches the Add view (?variant=A|B|C|D), the
// library's size, the role, and how the step-1 examples avoid typed arrows (?examples=words|icon). Nothing is saved.

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import dialog from "@/components/arc/dialog/dialog.module.css";
import intake from "@/app/(app)/intake/intake-form.module.css";
import plan from "@/components/requests/measurement-plan-fields.module.css";
import { LIBRARY_SIZES, useProtoLibrary, type LibrarySize } from "../metric-picker/library";
import proto from "../metric-picker/prototype.module.css";
import { AddView, MetricPopup, VARIANTS, type Variant } from "./picker";
import s from "./add-metric.module.css";

export function AddMetricPrototype() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const variant = (params.get("variant") ?? "B") as Variant;
  const host = params.get("host") === "settings" ? "settings" : "request";
  const size = (params.get("library") ?? "empty") as LibrarySize;
  const icons = params.get("examples") === "icon";
  const canAdd = params.get("role") !== "viewer";
  const library = useProtoLibrary(size, canAdd);
  const [primary, setPrimary] = useState<MetricChoice | null>(null);
  const [guardrail, setGuardrail] = useState<MetricChoice | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const [wide, setWide] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- prototype: the readout opens on wide screens only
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
      if ((event.target as HTMLElement).closest("input, textarea, select, [contenteditable], [role=dialog]")) return;
      if (event.key === "ArrowLeft") cycle(-1);
      if (event.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const picker = { library, variant, icons, log };

  return (
    <AppMotionFeatures>
      {host === "request" ? (
        <>
          <div className={dialog.overlay} />
          <div className={dialog.content} data-layout="composer" role="dialog" aria-label="New Request">
            <div className={dialog.header}>
              <h2 className={dialog.title}>New Request</h2>
              <button type="button" className={dialog.close} aria-label="Close dialog">
                <X strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>
            <div className={dialog.body}>
              <div className={`${intake.composer} ${intake.dialog}`}>
                <div className={intake.scroll}>
                  <div className={proto.form}>
                    <Input
                      label="Title"
                      hideLabel
                      className={intake.title}
                      defaultValue="Make checkout errors easier to recover from"
                    />
                    <p className={proto.note}>Goal: Metric (the Goal cards from #491 sit here).</p>
                    <section className={plan.section} aria-label="Primary metric">
                      <header className={plan.sectionHeader}>
                        <h2>Primary metric</h2>
                      </header>
                      <MetricPopup {...picker} selected={primary} guardrail={false} onPick={setPrimary} />
                    </section>
                    <section className={plan.section} aria-label="Guardrail">
                      <header className={plan.sectionHeader}>
                        <h2>
                          Guardrail<span className={plan.optional}>Optional</span>
                        </h2>
                      </header>
                      <MetricPopup {...picker} selected={guardrail} guardrail onPick={setGuardrail} />
                    </section>
                  </div>
                </div>
                <div className={intake.footer}>
                  <div className={proto.footerActions}>
                    <Button type="button" variant="ghost">
                      Cancel
                    </Button>
                    <Button type="button">Review Request</Button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </>
      ) : (
        <SettingsMetrics {...picker} />
      )}

      <details className={proto.readout} open={wide}>
        <summary>State</summary>
        {JSON.stringify(
          {
            host,
            variant,
            examples: icons ? "icon" : "words",
            library: library.metrics.map((m) => `${m.name} (${metricUnitName(m.unit)})`).slice(-4),
            size: library.metrics.length,
            canAdd,
            primary: primary?.name ?? null,
            guardrail: guardrail?.name ?? null,
            events,
          },
          null,
          2,
        )}
      </details>
      <div className={proto.bar} role="toolbar" aria-label="Prototype switcher">
        <button type="button" onClick={() => cycle(-1)} aria-label="Previous variant">
          ←
        </button>
        <span className={proto.barLabel}>{`${variant} · ${VARIANTS[variant]}`}</span>
        <button type="button" onClick={() => cycle(1)} aria-label="Next variant">
          →
        </button>
        <select
          className={proto.wideOnly}
          aria-label="Where"
          value={host}
          onChange={(event) => set("host", event.target.value)}
        >
          <option value="request">In the Request form</option>
          <option value="settings">In Settings → Metrics</option>
        </select>
        <select
          className={proto.wideOnly}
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
          className={proto.wideOnly}
          aria-label="Who"
          value={canAdd ? "member" : "viewer"}
          onChange={(event) => set("role", event.target.value)}
        >
          <option value="member">Member</option>
          <option value="viewer">Guest</option>
        </select>
        <select
          className={proto.wideOnly}
          aria-label="Examples"
          value={icons ? "icon" : "words"}
          onChange={(event) => set("examples", event.target.value)}
        >
          <option value="words">Examples: in words</option>
          <option value="icon">Examples: arrow icon</option>
        </select>
      </div>
    </AppMotionFeatures>
  );
}

function SettingsMetrics({
  library,
  variant,
  icons,
  log,
}: {
  library: ReturnType<typeof useProtoLibrary>;
  variant: Variant;
  icons: boolean;
  log: (line: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  return (
    <main className={s.settings}>
      <header className={s.settingsHeader}>
        <div>
          <h1>Metrics</h1>
          <p>Define each metric once so your team can reuse it on Requests.</p>
        </div>
        <Dialog
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setSubtitle(null);
          }}
        >
          <Button type="button" onClick={() => setOpen(true)}>
            <Plus data-icon-size="sm" aria-hidden="true" />
            Add metric
          </Button>
          <DialogContent
            className={s.settingsDialog}
            title={subtitle ?? "Add metric"}
            description="Define it once so your team can reuse it on Requests."
          >
            <AddView
              key={String(open)}
              variant={variant}
              icons={icons}
              host="settings"
              initialName=""
              library={library}
              onView={setSubtitle}
              onPicked={(metric) => {
                log(`added ${metric.name}`);
                setOpen(false);
              }}
              onCancel={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      </header>
      <ul className={s.settingsList}>
        {library.metrics.map((m) => (
          <li key={m.id}>
            <strong>{m.name}</strong> <span>{metricUnitName(m.unit)}</span>
            {m.howCounted && <p>{m.howCounted}</p>}
          </li>
        ))}
        {!library.metrics.length && <li>No metrics yet.</li>}
      </ul>
    </main>
  );
}
