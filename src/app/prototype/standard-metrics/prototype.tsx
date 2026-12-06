"use client";
// PROTOTYPE (#510), throwaway. Settings → Metrics with a "Standard metrics" section in three shapes (?variant=A|B|C),
// and the metric popup the switches change (?host=request). ?addlist=hide|keep says whether a switched-off Standard
// metric also leaves Settings' "Add metric" list. Switches live in memory and survive switching host or variant.

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { AppMotionFeatures } from "@/components/motion/app-motion-features";
import { SettingsBlock, SettingsGroup } from "@/components/settings/settings-group";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import plan from "@/components/requests/measurement-plan-fields.module.css";
import { LIBRARY_SIZES, useProtoLibrary, type LibrarySize } from "../metric-picker/library";
import proto from "../metric-picker/prototype.module.css";
import { AddView, MetricPopup } from "../add-metric/picker";
import { STANDARDS } from "../add-metric/standards";
import { HiddenStandards, type AddList } from "./hidden";
import { SECTIONS, SectionA, SectionB, SectionC, type Section } from "./sections";
import s from "./standard-metrics.module.css";

const VIEWS = { A: SectionA, B: SectionB, C: SectionC };

export function StandardMetricsPrototype() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const variant = (params.get("variant") ?? "A") as Section;
  const host = params.get("host") === "request" ? "request" : "settings";
  const addList: AddList = params.get("addlist") === "keep" ? "keep" : "hide";
  const size = (params.get("library") ?? "short") as LibrarySize;
  const canAdd = params.get("role") !== "viewer";
  const library = useProtoLibrary(size, canAdd);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [paused, setPaused] = useState(false);
  const [primary, setPrimary] = useState<MetricChoice | null>(null);
  const [events, setEvents] = useState<string[]>([]);
  const log = (line: string) => setEvents((list) => [line, ...list].slice(0, 6));
  // C's one switch hides them all without forgetting which ones were chosen underneath; A and B ignore it.
  const off = useMemo(
    () => (variant === "C" && paused ? new Set(STANDARDS.map((standard) => standard.key)) : chosen),
    [variant, paused, chosen],
  );
  const setShown = (key: string, shown: boolean) => {
    setChosen((current) => {
      const next = new Set(current);
      if (shown) next.delete(key);
      else next.add(key);
      return next;
    });
    log(`${shown ? "on" : "off"}: ${STANDARDS.find((standard) => standard.key === key)?.name}`);
  };
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    router.replace(`${pathname}?${next}`, { scroll: false });
  };
  const keys = Object.keys(SECTIONS) as Section[];
  const cycle = (by: number) => set("variant", keys[(keys.indexOf(variant) + by + keys.length) % keys.length]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, select, [contenteditable], [role=dialog], [role=switch], [role=checkbox]"))
        return;
      if (event.key === "ArrowLeft") cycle(-1);
      if (event.key === "ArrowRight") cycle(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const View = VIEWS[variant];

  return (
    <AppMotionFeatures>
      <HiddenStandards.Provider value={{ off, addList }}>
        {host === "settings" ? (
          <main className={s.page}>
            <header className={s.pageHead}>
              <h1>Metrics</h1>
              <p>Define each metric once so your team can reuse it on Requests.</p>
            </header>
            <SettingsGroup
              label="Metric definitions"
              labelId="metric-definitions"
              description="Pass/fail checks are chosen on each Request and aren’t part of the library."
            >
              <SettingsBlock>
                {canAdd && (
                  <div className={s.toolbar}>
                    <AddMetric library={library} log={log} />
                  </div>
                )}
                <ul className={s.library}>
                  {library.metrics.map((m) => (
                    <li key={m.id}>
                      <strong>{m.name}</strong> <span>{metricUnitName(m.unit)}</span>
                      {m.howCounted && <p>{m.howCounted}</p>}
                    </li>
                  ))}
                  {!library.metrics.length && <li>No metrics yet.</li>}
                </ul>
              </SettingsBlock>
            </SettingsGroup>
            {canAdd && <View off={chosen} setShown={setShown} paused={paused} setPaused={setPaused} />}
          </main>
        ) : (
          <main className={s.requestHost}>
            <p className={proto.note}>
              The New Request form’s primary metric. Open the popup to see which Standard metrics it lists.
            </p>
            <section className={plan.section} aria-label="Primary metric">
              <header className={plan.sectionHeader}>
                <h2>Primary metric</h2>
              </header>
              <MetricPopup
                library={library}
                variant="B"
                icons={false}
                selected={primary}
                guardrail={false}
                onPick={setPrimary}
                log={log}
              />
            </section>
          </main>
        )}
      </HiddenStandards.Provider>

      <details className={proto.readout} open>
        <summary>State</summary>
        {JSON.stringify(
          {
            host,
            variant,
            addList,
            canAdd,
            off: [...off].map((key) => STANDARDS.find((standard) => standard.key === key)?.name),
            paused: variant === "C" ? paused : undefined,
            library: library.metrics.length,
            primary: primary?.name ?? null,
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
        <span className={proto.barLabel}>{`${variant} · ${SECTIONS[variant]}`}</span>
        <button type="button" onClick={() => cycle(1)} aria-label="Next variant">
          →
        </button>
        <select aria-label="Where" value={host} onChange={(event) => set("host", event.target.value)}>
          <option value="settings">Settings → Metrics</option>
          <option value="request">Metric popup (Request form)</option>
        </select>
        <select aria-label="Add metric list" value={addList} onChange={(event) => set("addlist", event.target.value)}>
          <option value="hide">Add metric: hides switched-off</option>
          <option value="keep">Add metric: keeps all seven</option>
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
      </div>
    </AppMotionFeatures>
  );
}

/** Settings' "Add metric": the Standard metrics first, then "Describe your own" (#495, variant D). */
function AddMetric({ library, log }: { library: ReturnType<typeof useProtoLibrary>; log: (line: string) => void }) {
  const [open, setOpen] = useState(false);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSubtitle(null);
      }}
    >
      <Button type="button" size="sm" onClick={() => setOpen(true)}>
        <Plus data-icon-size="sm" aria-hidden="true" />
        Add metric
      </Button>
      <DialogContent
        className={s.chooseDialog}
        title={subtitle ?? "Add metric"}
        description="Define it once so your team can reuse it on Requests."
      >
        <AddView
          key={String(open)}
          variant="D"
          icons={false}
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
  );
}
