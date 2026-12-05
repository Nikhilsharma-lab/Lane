"use client";
// PROTOTYPE (#495), throwaway: the metric popup decided in #492, with the Standard metrics from #494 listed under the
// workspace's own (Members and Admins only), and the Add view chosen in the bar. Add and a Standard metric both
// replace the list in the same popup; Back or Escape returns to it with the search kept.

import { useEffect, useId, useRef, useState } from "react";
import { ChartNoAxesColumnIncreasing, Check, Plus } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { SearchField } from "@/components/arc/search-field/search-field";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { GuidedMetricForm } from "@/components/metrics/guided-metric-form";
import { activeMetricNamed, inlineAddName, metricPickerOptions } from "@/components/requests/measurement-metric-picker";
import type { MetricLibrary } from "@/components/requests/use-metric-library";
import { metricUnitName, type MetricChoice } from "@/lib/metric-definition-rules";
import plan from "@/components/requests/measurement-plan-fields.module.css";
import proto from "../metric-picker/prototype.module.css";
import { OnePageGuide, SentenceGuide, StartFromStandard } from "./guides";
import type { AddProps } from "./shared";
import { StandardView } from "./standard-view";
import { standardsMatching, type Standard } from "./standards";
import s from "./add-metric.module.css";

export const VARIANTS = {
  A: "Today: two-step guide",
  B: "One page, defaults filled in",
  C: "Fill in the sentence",
  D: "Start from a Standard metric",
} as const;
export type Variant = keyof typeof VARIANTS;

/** Today's guide (A) behind the same props as the others; it keeps its typed arrows. */
function TodayGuide({ initialName, library, onPicked, onCancel }: AddProps) {
  return (
    <GuidedMetricForm
      initialName={initialName}
      submitLabel="Add metric"
      onCancel={onCancel}
      onSubmit={async (values) => {
        const known = activeMetricNamed(library.metrics, values.name);
        const result = known ? { ok: true as const, metric: known } : await library.add(values);
        if ("metric" in result) onPicked(result.metric);
        return { ok: true as const };
      }}
    />
  );
}

export function AddView({
  variant,
  icons,
  onView,
  ...props
}: AddProps & { variant: Variant; icons: boolean; onView?: (title: string | null) => void }) {
  if (variant === "A") return <TodayGuide {...props} />;
  if (variant === "B") return <OnePageGuide {...props} icons={icons} />;
  if (variant === "C") return <SentenceGuide {...props} />;
  return <StartFromStandard {...props} icons={icons} onView={onView} />;
}

type View = { kind: "list" } | { kind: "add"; name: string } | { kind: "standard"; standard: Standard };

export function MetricPopup({
  selected,
  guardrail,
  library,
  variant,
  icons,
  onPick,
  log,
}: {
  selected: MetricChoice | null;
  guardrail: boolean;
  library: MetricLibrary;
  variant: Variant;
  icons: boolean;
  onPick: (metric: MetricChoice) => void;
  log: (line: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>({ kind: "list" });
  const [query, setQuery] = useState("");
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const back = () => {
    setView({ kind: "list" });
    setSubtitle(null);
  };
  const finish = (metric: MetricChoice) => {
    onPick(metric);
    log(`picked ${metric.name}`);
    setOpen(false);
    back();
    setQuery("");
  };
  const title =
    view.kind === "standard"
      ? view.standard.name
      : view.kind === "add"
        ? (subtitle ?? "Add a metric")
        : guardrail
          ? "Choose a guardrail metric"
          : "Choose a metric";
  return (
    <div className={plan.field}>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) back();
        }}
      >
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className={plan.compactButton}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
        >
          <ChartNoAxesColumnIncreasing className={plan.icon} aria-hidden="true" />
          <span className={plan.triggerText}>{selected?.name ?? "Choose a metric"}</span>
        </Button>
        <DialogContent
          title={title}
          description={
            view.kind === "list"
              ? "From your workspace’s Metrics library."
              : "Saved to your Metrics library and chosen for this Request."
          }
          className={proto.popup}
          overlayClassName={proto.nestedOverlay}
          onEscapeKeyDown={(event) => {
            if (view.kind !== "list") {
              event.preventDefault();
              back();
            }
          }}
        >
          {view.kind === "list" && (
            <List
              library={library}
              selectedId={selected?.id ?? null}
              query={query}
              onQuery={setQuery}
              onPick={finish}
              onAdd={(name) => {
                setView({ kind: "add", name });
                log(`add “${name}” (${variant})`);
              }}
              onStandard={(standard) => {
                setView({ kind: "standard", standard });
                log(`standard: ${standard.name}`);
              }}
            />
          )}
          {view.kind === "add" && (
            <div className={s.scroll}>
              <AddView
                variant={variant}
                icons={icons}
                host="request"
                initialName={view.name}
                library={library}
                onPicked={finish}
                onCancel={back}
                onView={setSubtitle}
              />
            </div>
          )}
          {view.kind === "standard" && (
            <div className={s.scroll}>
              <StandardView
                standard={view.standard}
                library={library}
                host="request"
                onPicked={finish}
                onBack={back}
                onCancel={back}
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function List({
  library,
  selectedId,
  query,
  onQuery,
  onPick,
  onAdd,
  onStandard,
  searchAt = "top",
  focusSearch = true,
}: {
  /** #505: where the search sits on a phone, and whether opening puts the cursor (and the keyboard) in it. */
  searchAt?: "top" | "bottom";
  focusSearch?: boolean;
  library: MetricLibrary;
  selectedId: string | null;
  query: string;
  onQuery: (query: string) => void;
  onPick: (metric: MetricChoice) => void;
  onAdd: (name: string) => void;
  onStandard: (standard: Standard) => void;
}) {
  const own = metricPickerOptions(library.metrics, query, selectedId);
  const standards = library.canAddMetrics ? standardsMatching(query) : [];
  const addName = library.canAddMetrics ? inlineAddName(library.metrics, query) : null;
  const keys = [...own.map((m) => m.id), ...standards.map((x) => `std:${x.key}`), ...(addName ? ["add"] : [])];
  const [active, setActive] = useState<string | null>(null);
  const current = active && keys.includes(active) ? active : (keys[0] ?? null);
  const id = useId();
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.querySelector(`[data-key="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);
  const choose = (key: string | null) => {
    if (key === "add" && addName) return onAdd(addName);
    const standard = standards.find((x) => `std:${x.key}` === key);
    if (standard) return onStandard(standard);
    const metric = own.find((m) => m.id === key);
    if (metric) onPick(metric);
  };
  const row = (key: string, name: string, detail: string | null, unit: string | null, icon: React.ReactNode) => (
    <li
      key={key}
      id={`${id}-${key}`}
      data-key={key}
      role="option"
      aria-selected={key === selectedId}
      data-active={key === current || undefined}
      className={proto.option}
      onPointerMove={() => setActive(key)}
      // #505: a tap on a row leaves the cursor (and a phone's keyboard) in the search, so nothing moves under the tap.
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => choose(key)}
    >
      {icon}
      <span className={proto.optionMain}>
        <span className={proto.optionName}>{name}</span>
        {detail && <span className={proto.optionHow}>{detail}</span>}
      </span>
      <span className={proto.optionUnit}>{unit}</span>
    </li>
  );
  const blank = <Check className={proto.check} aria-hidden="true" />;
  const search = (
    <div className={searchAt === "bottom" ? s.searchBottom : proto.listSearch}>
      <SearchField
        label="Search metrics"
        hideLabel
        placeholder="Search metrics…"
        autoFocus={focusSearch}
        value={query}
        onValueChange={(value) => {
          onQuery(value);
          setActive(null);
        }}
        role="combobox"
        aria-expanded="true"
        aria-controls={id}
        aria-activedescendant={current ? `${id}-${current}` : undefined}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const at = current ? keys.indexOf(current) : -1;
            const next = Math.min(keys.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)));
            setActive(keys[next] ?? null);
          } else if (event.key === "Enter") {
            event.preventDefault();
            choose(current);
          }
        }}
      />
    </div>
  );
  const options = (
    <ul
      ref={list}
      id={id}
      role="listbox"
      aria-label="Metrics"
      tabIndex={focusSearch ? undefined : -1}
      className={proto.options}
    >
      {own.length > 0 && (
        <li role="presentation" className={s.group}>
          Your Metrics library
        </li>
      )}
      {own.map((m) =>
        row(
          m.id,
          m.name,
          m.howCounted,
          metricUnitName(m.unit),
          <Check className={proto.check} data-selected={m.id === selectedId} aria-hidden="true" />,
        ),
      )}
      {standards.length > 0 && (
        <li role="presentation" className={s.group}>
          Standard metrics<span className={s.groupNote}>Answer one question to add</span>
        </li>
      )}
      {standards.map((x) =>
        row(`std:${x.key}`, x.name, x.blurb, x.unit === "time" ? "Time" : metricUnitName(x.unit), blank),
      )}
      {addName &&
        row(
          "add",
          `Add “${addName}” to the Metrics library`,
          null,
          null,
          <Plus className={proto.check} data-selected="true" aria-hidden="true" />,
        )}
    </ul>
  );
  const empty = !keys.length && (
    <p className={proto.empty} role="status">
      {query.trim() ? `Nothing is called “${query.trim()}”.` : "The Metrics library has no metrics yet."}
      {!library.canAddMetrics && " A Member or Admin can add it to the Metrics library."}
    </p>
  );
  // #505: with the search at the bottom, the rows sit on top of it, so a short filtered list stays by the thumb.
  if (searchAt === "bottom")
    return (
      <div className={proto.list} data-scroll="own">
        <div className={s.anchor}>
          {options}
          {empty}
        </div>
        {search}
      </div>
    );
  return (
    <div className={proto.list} data-scroll="own">
      {search}
      {options}
      {empty}
      <div className={proto.listFooter}>
        <span>{`${library.metrics.length} in the Metrics library`}</span>
      </div>
    </div>
  );
}
