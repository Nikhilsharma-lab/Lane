"use client";

import { StandardMetricSwitches } from "@/components/metrics/standard-metric-switches";
import type { StandardMetricKey } from "@/lib/standard-metrics";
import { setStandardMetricSwitch } from "./standard-metric-switch-actions";

/** #531: the page's "Standard metrics" group, saving each switch for the signed-in person in this workspace. */
export function StandardMetricSwitchesForm({
  orgId,
  switchedOff,
}: {
  orgId: string;
  switchedOff: StandardMetricKey[];
}) {
  return (
    <StandardMetricSwitches
      switchedOff={switchedOff}
      onSwitch={(key, on) => setStandardMetricSwitch({ key, on }, { orgId })}
    />
  );
}
