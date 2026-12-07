"use client";

import { useRef, useState } from "react";
import { Switch } from "@/components/arc/switch/switch";
import { SettingsGroup, SettingsRow, SettingsRowFailure } from "@/components/settings/settings-group";
import { callAction } from "@/lib/action-call";
import { thrownMessage } from "@/lib/failure-messages";
import { STANDARD_METRICS, type StandardMetric, type StandardMetricKey } from "@/lib/standard-metrics";

type SaveSwitch = (key: StandardMetricKey, on: boolean) => Promise<{ ok: true } | { error: string }>;

const FAILED = "The switch couldn’t be saved. Try again.";

/**
 * #531 (#510, variant A): Settings → Metrics' "Standard metrics" group for a Member or Admin. One row per Standard
 * metric, in the popup's order, with the popup's line as its hint and a switch named after it, all on until this
 * person switches one off. A switch saves as soon as it flips, with no Save, and changes only this person's metric
 * popup in this workspace. The switch's position is the confirmation; a failure puts it back and says so on the row,
 * with Try again. On a phone the switch sits under the hint, as every Settings row's control does.
 */
export function StandardMetricSwitches({
  switchedOff,
  onSwitch,
}: {
  switchedOff: readonly StandardMetricKey[];
  onSwitch: SaveSwitch;
}) {
  const [off, setOff] = useState(() => new Set(switchedOff));
  const [failed, setFailed] = useState<Partial<Record<StandardMetricKey, { on: boolean; message: string }>>>({});
  const confirmed = useRef(new Set(switchedOff));
  // Each switch's latest flip owns its row: an earlier answer that comes back later changes nothing.
  const turns = useRef<Partial<Record<StandardMetricKey, number>>>({});

  const show = (key: StandardMetricKey, on: boolean) =>
    setOff((current) => {
      const next = new Set(current);
      if (on) next.delete(key);
      else next.add(key);
      return next;
    });

  async function flip(key: StandardMetricKey, on: boolean) {
    const mine = (turns.current[key] ?? 0) + 1;
    turns.current[key] = mine;
    show(key, on);
    setFailed((current) => ({ ...current, [key]: undefined }));
    let message: string | null = null;
    try {
      const result = await callAction(() => onSwitch(key, on));
      if ("error" in result) message = result.error || FAILED;
    } catch (thrown) {
      message = thrownMessage(thrown, FAILED);
    }
    if (turns.current[key] !== mine) return;
    if (message === null) {
      if (on) confirmed.current.delete(key);
      else confirmed.current.add(key);
      return;
    }
    show(key, !confirmed.current.has(key));
    setFailed((current) => ({ ...current, [key]: { on, message } }));
  }

  const row = (metric: StandardMetric) => {
    const failure = failed[metric.key];
    return (
      <SettingsRow
        key={metric.key}
        label={metric.name}
        hint={metric.line}
        control={
          <Switch
            aria-label={metric.name}
            checked={!off.has(metric.key)}
            onCheckedChange={(on) => void flip(metric.key, on)}
          />
        }
      >
        {failure && (
          <SettingsRowFailure
            title={`Couldn’t switch ${metric.name} ${failure.on ? "on" : "off"}`}
            onRetry={() => void flip(metric.key, failure.on)}
          >
            {failure.message}
          </SettingsRowFailure>
        )}
      </SettingsRow>
    );
  };

  return (
    <SettingsGroup
      label="Standard metrics"
      labelId="standard-metrics"
      description="Shown under your Metrics library when you choose a metric on a Request. Only you see these choices."
    >
      {STANDARD_METRICS.map(row)}
    </SettingsGroup>
  );
}
