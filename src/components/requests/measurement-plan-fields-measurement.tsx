"use client";

import { plannedDay } from "@/lib/dates";
import type { Dispatch, RefObject, SetStateAction } from "react";
import { CalendarDays, Check, Monitor, Users } from "lucide-react";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { IMPACT_SOURCE_MAX } from "@/lib/request-impact";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { MeasurementDateDialog } from "./measurement-date-dialog";
import { preloadDateRangePicker } from "@/components/date-range-picker-lazy";
import { MEASUREMENT_SCOPE_NAME_MAX } from "@/lib/request-measurement";
import type { EditorPlan } from "@/lib/request-measurement-editor";
import styles from "./measurement-plan-fields.module.css";
import { FieldError } from "@/components/forms/field-error";
import { AUDIENCE_LABELS } from "@/lib/measurement-audience";
import { CompactSelect, SectionHeader } from "./measurement-plan-fields-controls";

const audiences = [
  ...Object.entries(AUDIENCE_LABELS).map(([value, label]) => ({ value, label })),
  { value: "custom", label: "Add custom audience…" },
];
const platforms = [
  { value: "all", label: "All platforms" },
  { value: "web", label: "Web" },
  { value: "ios", label: "iOS" },
  { value: "android", label: "Android" },
  { value: "custom", label: "Add custom platform…" },
];
const windows = [7, 14, 30, 90].map((days) => ({ value: String(days), label: `${days} days after release` }));

export function MeasurementPlanFieldsMeasurement({
  value,
  onChange,
  measurement,
  prefix,
  legacy,
  disabled,
  error,
  changeMeasurement,
  openDatesAfterMenuRef,
  datesOpen,
  setDatesOpen,
  windowRef,
}: {
  value: EditorPlan;
  onChange: (value: EditorPlan) => void;
  measurement: EditorPlan["measurement"];
  prefix: string;
  legacy: boolean;
  disabled: boolean;
  error: (path: string, edited?: boolean) => string | undefined;
  changeMeasurement: (next: Partial<EditorPlan["measurement"]>) => void;
  openDatesAfterMenuRef: RefObject<boolean>;
  datesOpen: boolean;
  setDatesOpen: Dispatch<SetStateAction<boolean>>;
  windowRef: RefObject<HTMLButtonElement | null>;
}) {
  const windowLabel = measurement.exactDates
    ? measurement.startDate && measurement.endDate
      ? `${plannedDay(measurement.startDate)} to ${plannedDay(measurement.endDate)}`
      : "Custom date range"
    : // The default 30-day window names itself like any other (critique 2.3); only a missing window reads as the placeholder.
      legacy
      ? measurement.windowDays === null
        ? "Measurement dates"
        : `${measurement.windowDays} days after release`
      : (windows.find((option) => option.value === String(measurement.windowDays))?.label ?? "Measurement dates");
  return (
    <section className={styles.section} aria-label="Measurement">
      <SectionHeader title="Who, where and when to measure" />
      <div className={styles.measurementPills}>
        <CompactSelect
          id={`${prefix}-audience`}
          label="Audience"
          placeholder="Audience"
          hideLabel
          value={measurement.audience}
          options={audiences}
          disabled={disabled}
          selectedLabel={
            measurement.audience === "custom" ? measurement.audienceName?.trim() || "Custom audience" : undefined
          }
          icon={<Users className={styles.icon} aria-hidden="true" />}
          onChange={(audience) => changeMeasurement({ audience: audience as typeof measurement.audience })}
        />
        <CompactSelect
          id={`${prefix}-platform`}
          label="Platform"
          placeholder="Platform"
          hideLabel
          value={measurement.platform}
          options={platforms}
          disabled={disabled}
          selectedLabel={
            measurement.platform === "custom" ? measurement.platformName?.trim() || "Custom platform" : undefined
          }
          icon={<Monitor className={styles.icon} aria-hidden="true" />}
          onChange={(platform) => changeMeasurement({ platform: platform as typeof measurement.platform })}
        />
        <DropdownMenu
          label="Measurement window"
          onContentKeyDown={(event) => event.stopPropagation()}
          onCloseAutoFocus={(event) => {
            if (!openDatesAfterMenuRef.current) return;
            event.preventDefault();
            openDatesAfterMenuRef.current = false;
            setDatesOpen(true);
          }}
          trigger={
            <Button
              ref={windowRef}
              id={`${prefix}-window`}
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              className={styles.compactButton}
              aria-label="Measurement window"
              aria-describedby={`${prefix}-window-value`}
              title={windowLabel}
              onPointerEnter={preloadDateRangePicker}
              onFocus={preloadDateRangePicker}
            >
              <span className={styles.triggerContent}>
                <CalendarDays className={styles.icon} aria-hidden="true" />
                <span id={`${prefix}-window-value`} className={styles.triggerText}>
                  {windowLabel}
                </span>
              </span>
            </Button>
          }
          items={[
            ...(legacy &&
            measurement.windowDays !== null &&
            !windows.some((option) => Number(option.value) === measurement.windowDays)
              ? [
                  ...windows,
                  { value: String(measurement.windowDays), label: `${measurement.windowDays} days after release` },
                ]
              : windows
            ).map((option) => ({
              label: option.label,
              icon: <CalendarDays className={styles.icon} aria-hidden="true" />,
              checked: !measurement.exactDates && option.value === String(measurement.windowDays),
              trailingIcon: (
                <Check
                  className={styles.menuCheck}
                  data-selected={!measurement.exactDates && option.value === String(measurement.windowDays)}
                  aria-hidden="true"
                />
              ),
              onSelect: () =>
                changeMeasurement({
                  windowDays: Number(option.value) as typeof measurement.windowDays,
                  exactDates: false,
                }),
            })),
            {
              label: "Custom date range…",
              separatorBefore: true,
              checked: measurement.exactDates,
              icon: <CalendarDays className={styles.icon} aria-hidden="true" />,
              trailingIcon: (
                <Check className={styles.menuCheck} data-selected={measurement.exactDates} aria-hidden="true" />
              ),
              onSelect: () => {
                openDatesAfterMenuRef.current = true;
              },
            },
          ]}
        />
      </div>
      {legacy && (
        <Input
          label="Evidence source"
          value={value.evidenceSource ?? ""}
          maxLength={IMPACT_SOURCE_MAX}
          disabled={disabled}
          onChange={(event) => onChange({ ...value, evidenceSource: event.target.value })}
        />
      )}
      {(measurement.audience === "custom" || measurement.platform === "custom") && (
        <div className={styles.twoColumns}>
          {measurement.audience === "custom" && (
            <Input
              label="Custom audience"
              value={measurement.audienceName ?? ""}
              maxLength={MEASUREMENT_SCOPE_NAME_MAX}
              disabled={disabled}
              error={error("measurement.audienceName")}
              onChange={(event) => changeMeasurement({ audienceName: event.target.value })}
            />
          )}
          {measurement.platform === "custom" && (
            <Input
              label="Custom platform"
              value={measurement.platformName ?? ""}
              maxLength={MEASUREMENT_SCOPE_NAME_MAX}
              disabled={disabled}
              error={error("measurement.platformName")}
              onChange={(event) => changeMeasurement({ platformName: event.target.value })}
            />
          )}
        </div>
      )}
      <FieldError>{error("measurement.startDate") || error("measurement.endDate")}</FieldError>
      <MeasurementDateDialog
        open={datesOpen}
        onOpenChange={setDatesOpen}
        startDate={measurement.startDate}
        endDate={measurement.endDate}
        returnFocusRef={windowRef}
        onApply={(startDate, endDate) => {
          changeMeasurement({ exactDates: true, startDate, endDate });
          setDatesOpen(false);
        }}
      />
    </section>
  );
}
