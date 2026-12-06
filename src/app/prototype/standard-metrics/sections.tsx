"use client";
// PROTOTYPE (#510), throwaway: three shapes for the "Standard metrics" section of Settings → Metrics (#494, point 7).
// Each person, per workspace, chooses which Standard metrics their metric popup shows. All on to start.

import { useState } from "react";
import { Button } from "@/components/arc/button/button";
import { Checkbox } from "@/components/arc/checkbox/checkbox";
import { Switch } from "@/components/arc/switch/switch";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { SettingsBlock, SettingsGroup, SettingsRow, SettingsRowList } from "@/components/settings/settings-group";
import { STANDARDS } from "../add-metric/standards";
import s from "./standard-metrics.module.css";

export const SECTIONS = {
  A: "A row per Standard metric",
  B: "One row, choose in a popup",
  C: "One switch, then which ones",
} as const;
export type Section = keyof typeof SECTIONS;

export type SectionProps = {
  off: ReadonlySet<string>;
  setShown: (key: string, shown: boolean) => void;
  /** C only: the one switch for all of them, which keeps each one's choice underneath. */
  paused: boolean;
  setPaused: (paused: boolean) => void;
};

const ONLY_YOU = "Only you see these choices.";

function Rows({ off, setShown }: Pick<SectionProps, "off" | "setShown">) {
  return (
    <SettingsRowList label="Standard metrics">
      {STANDARDS.map((standard) => (
        <SettingsRow
          key={standard.key}
          as="li"
          label={standard.name}
          hint={standard.blurb}
          control={
            <Switch
              aria-label={standard.name}
              checked={!off.has(standard.key)}
              onCheckedChange={(on) => setShown(standard.key, on)}
            />
          }
        />
      ))}
    </SettingsRowList>
  );
}

/** A: its own group under the library, one row and switch for each, the way other Settings lists read. */
export function SectionA({ off, setShown }: SectionProps) {
  return (
    <SettingsGroup
      label="Standard metrics"
      labelId="standard-metrics"
      description={`Shown under your Metrics library when you choose a metric on a Request. ${ONLY_YOU}`}
    >
      <Rows off={off} setShown={setShown} />
    </SettingsGroup>
  );
}

/** B: one row with a count; the seven switches wait behind "Choose", so the page stays about the library. */
export function SectionB({ off, setShown }: SectionProps) {
  const [open, setOpen] = useState(false);
  const shown = STANDARDS.length - STANDARDS.filter((standard) => off.has(standard.key)).length;
  return (
    <SettingsGroup>
      <SettingsRow
        label="Standard metrics"
        hint={`${shown} of ${STANDARDS.length} shown when you choose a metric on a Request. ${ONLY_YOU}`}
        control={
          <Dialog open={open} onOpenChange={setOpen}>
            <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)}>
              Choose
            </Button>
            <DialogContent
              title="Standard metrics"
              description={`Which ones your metric popup shows under your Metrics library. ${ONLY_YOU}`}
              className={s.chooseDialog}
            >
              <div className={s.chooseBody}>
                <SettingsGroup>
                  <Rows off={off} setShown={setShown} />
                </SettingsGroup>
                <div className={s.chooseActions}>
                  <Button type="button" onClick={() => setOpen(false)}>
                    Done
                  </Button>
                </div>
              </div>
            </DialogContent>
          </Dialog>
        }
      />
    </SettingsGroup>
  );
}

/** C: one switch turns them all off for this person; under it, a compact checklist of which ones. */
export function SectionC({ off, setShown, paused, setPaused }: SectionProps) {
  return (
    <SettingsGroup>
      <SettingsRow
        label="Show Standard metrics when you choose a metric"
        hint={`Seven common metrics, each one question away from your Metrics library. ${ONLY_YOU}`}
        control={
          <Switch aria-label="Show Standard metrics" checked={!paused} onCheckedChange={(on) => setPaused(!on)} />
        }
      />
      {!paused && (
        <SettingsBlock>
          <fieldset className={s.checklist}>
            <legend>Which ones</legend>
            <div className={s.checks}>
              {STANDARDS.map((standard) => (
                <Checkbox
                  key={standard.key}
                  label={standard.name}
                  checked={!off.has(standard.key)}
                  onCheckedChange={(on) => setShown(standard.key, on === true)}
                />
              ))}
            </div>
          </fieldset>
        </SettingsBlock>
      )}
    </SettingsGroup>
  );
}
