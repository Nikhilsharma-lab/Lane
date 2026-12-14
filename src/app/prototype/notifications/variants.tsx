"use client";
// PROTOTYPE (#616), throwaway. Three shapes for Settings → Notifications, all on the same Where and How much.
// 1 Two questions: two radio lists, every option explained in full.
// 2 Rows: Linear-style rows with a menu on the right, short hints, and an "Always" group.
// 3 Examples: two switches, then real-looking Inbox items each saying whether it leaves Lane.

import { Badge } from "@/components/arc/badge/badge";
import { RadioGroup } from "@/components/arc/radio-group/radio-group";
import SegmentedControl from "@/components/arc/segmented-control/segmented-control";
import { Select } from "@/components/arc/select/select";
import { SettingsBlock, SettingsGroup, SettingsRow } from "@/components/settings/settings-group";
import settings from "@/components/settings/settings.module.css";
import {
  HOW_MUCH_LABELS,
  SLACK_GONE,
  WHERE_LABELS,
  examplesFor,
  leavesLane,
  shownWhere,
  whereOptions,
  type HowMuch,
  type VariantProps,
  type Where,
} from "./state";
import s from "./prototype.module.css";

const ALWAYS =
  "Your Inbox always shows everything, whatever you choose here. Sign-in codes and invitations always send.";

function SlackGone({ choice, scenario }: VariantProps) {
  if (choice.where !== "slack" || scenario.slack) return null;
  return <p className={settings.note}>{SLACK_GONE}</p>;
}

// ── 1 Two questions ────────────────────────────────────────────────────────────────────────────────────────────────

export function TwoQuestions({ choice, scenario }: VariantProps) {
  const where = shownWhere(choice.where, scenario);
  const whereText: Record<Where, string> = {
    email: `One email with everything new, a few minutes after it happens. Anything you’ve already seen in Lane is left out. Sent to ${scenario.email}.`,
    slack: `A Slack message from Lane as soon as it happens. If Slack can’t find ${scenario.email}, it comes by email instead.`,
    off: "Lane sends you nothing about Requests, not even when a result is due. Your Inbox still shows everything.",
  };
  const howText: Record<HowMuch, string> = {
    needs: scenario.viewer
      ? "Comments that mention you. As a Viewer, nothing waits on you to act."
      : "Things only you can act on, like a review asked of you or a result that’s due, and comments that mention you.",
    all: scenario.viewer
      ? "Also every comment and change on Requests you’re subscribed to."
      : "Also every comment and change on Requests you’re subscribed to. You’re subscribed to Requests you file, pick up, review or comment on.",
  };
  return (
    <>
      {scenario.several && (
        <p className={settings.note}>
          These settings are for {scenario.workspace} only. Each workspace you’re in has its own.
        </p>
      )}
      <SettingsGroup>
        <SettingsBlock className={s.fill}>
          <RadioGroup
            label="Send notifications by"
            value={where}
            onValueChange={(value) => choice.setWhere(value as Where)}
            options={whereOptions(scenario).map((value) => ({
              value,
              label: WHERE_LABELS[value],
              description: whereText[value],
            }))}
          />
          <SlackGone choice={choice} scenario={scenario} />
        </SettingsBlock>
      </SettingsGroup>
      {where !== "off" && (
        <SettingsGroup>
          <SettingsBlock className={s.fill}>
            <RadioGroup
              label="What to send"
              value={choice.howMuch}
              onValueChange={(value) => choice.setHowMuch(value as HowMuch)}
              options={(["needs", "all"] as const).map((value) => ({
                value,
                label: HOW_MUCH_LABELS[value],
                description: howText[value],
              }))}
            />
          </SettingsBlock>
        </SettingsGroup>
      )}
      <p className={settings.note}>{ALWAYS} Saved as soon as you choose.</p>
    </>
  );
}

// ── 2 Rows ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export function Rows({ choice, scenario }: VariantProps) {
  const where = shownWhere(choice.where, scenario);
  const whereHint: Record<Where, string> = {
    email: `Email to ${scenario.email}, a few minutes after something happens.`,
    slack: "A Slack message from Lane, as soon as something happens.",
    off: "Nothing. Your Inbox still shows everything.",
  };
  const howHint: Record<HowMuch, string> = {
    needs: scenario.viewer
      ? "Comments that mention you."
      : "Reviews asked of you, Concerns, releases to record, results due, and mentions.",
    all: "Also every comment and change on Requests you’re subscribed to.",
  };
  return (
    <>
      <SettingsGroup>
        {scenario.several && (
          <SettingsRow
            label="Workspace"
            hint="These settings are for this workspace only."
            control={<span className={s.workspaceValue}>{scenario.workspace}</span>}
          />
        )}
        <SettingsRow
          label="Send by"
          hint={whereHint[where]}
          control={
            <div className={s.rowSelect}>
              <Select
                label="Send by"
                value={where}
                onValueChange={(value) => choice.setWhere(value as Where)}
                options={whereOptions(scenario).map((value) => ({ value, label: WHERE_LABELS[value] }))}
              />
            </div>
          }
        >
          <SlackGone choice={choice} scenario={scenario} />
        </SettingsRow>
        {where !== "off" && (
          <SettingsRow
            label="What to send"
            hint={howHint[choice.howMuch]}
            control={
              <div className={s.rowSelect}>
                <Select
                  label="What to send"
                  value={choice.howMuch}
                  onValueChange={(value) => choice.setHowMuch(value as HowMuch)}
                  options={(["needs", "all"] as const).map((value) => ({ value, label: HOW_MUCH_LABELS[value] }))}
                />
              </div>
            }
          />
        )}
      </SettingsGroup>
      <SettingsGroup label="Always" labelId="notifications-always">
        <SettingsRow
          label="Inbox"
          hint="Everything shows here, whatever you choose above."
          control={<Badge>Always on</Badge>}
        />
        <SettingsRow
          label="Sign-in codes and invitations"
          hint={`Emailed to ${scenario.email}, even with notifications off.`}
          control={<Badge>Always sent</Badge>}
        />
      </SettingsGroup>
    </>
  );
}

// ── 3 Examples ─────────────────────────────────────────────────────────────────────────────────────────────────────

export function Examples({ choice, scenario }: VariantProps) {
  const where = shownWhere(choice.where, scenario);
  const timing: Record<Where, string> = {
    email: "Sent in one email a few minutes after it happens. Anything you read in Lane first is left out.",
    slack: "Sent as a Slack message from Lane as soon as it happens.",
    off: "Nothing leaves Lane. Everything still shows in your Inbox.",
  };
  const sentAs = where === "slack" ? "Slack DM" : "Email";
  return (
    <>
      <SettingsGroup>
        <SettingsBlock className={s.controls}>
          {scenario.several && <p className={settings.note}>For {scenario.workspace} only.</p>}
          <div className={s.control}>
            <span className={s.controlLabel}>Send by</span>
            <SegmentedControl
              label="Send by"
              value={where}
              onValueChange={(value) => choice.setWhere(value as Where)}
              options={whereOptions(scenario).map((value) => ({ value, label: WHERE_LABELS[value] }))}
            />
          </div>
          {where !== "off" && (
            <div className={s.control}>
              <span className={s.controlLabel}>Send</span>
              <SegmentedControl
                label="What to send"
                value={choice.howMuch}
                onValueChange={(value) => choice.setHowMuch(value as HowMuch)}
                options={(["needs", "all"] as const).map((value) => ({ value, label: HOW_MUCH_LABELS[value] }))}
              />
            </div>
          )}
          <SlackGone choice={choice} scenario={scenario} />
        </SettingsBlock>
      </SettingsGroup>
      <SettingsGroup label="What reaches you" labelId="notifications-examples" description={timing[where]}>
        <ul className={s.examples} aria-label="Example Inbox items">
          {examplesFor(scenario).map((example) => {
            const sent = leavesLane(example, where, choice.howMuch);
            return (
              <li key={`${example.what}-${example.request}`} className={s.example}>
                <p>
                  {example.who && <strong>{example.who} </strong>}
                  {example.what} <span className={s.request}>{example.request}</span>
                </p>
                <Badge tone={sent ? "info" : "neutral"}>{sent ? sentAs : "Inbox only"}</Badge>
              </li>
            );
          })}
          <li className={s.example}>
            <p>Your sign-in code, or an invitation to a workspace</p>
            <Badge tone="info">Email, always</Badge>
          </li>
        </ul>
      </SettingsGroup>
      <p className={settings.note}>Saved as soon as you choose.</p>
    </>
  );
}

export const VARIANTS = [
  { name: "Two questions", View: TwoQuestions },
  { name: "Rows", View: Rows },
  { name: "Examples", View: Examples },
];
