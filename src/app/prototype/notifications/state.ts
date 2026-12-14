// PROTOTYPE (#616), throwaway. The choice the variants share, and the people and Requests they show.

export type Where = "email" | "slack" | "off";
export type HowMuch = "needs" | "all";

export type Scenario = {
  slack: boolean;
  /** In more than one workspace: the page names this one. */
  several: boolean;
  viewer: boolean;
  email: string;
  workspace: string;
};

export type Choice = {
  where: Where;
  howMuch: HowMuch;
  setWhere: (where: Where) => void;
  setHowMuch: (howMuch: HowMuch) => void;
};

export type VariantProps = { choice: Choice; scenario: Scenario };

// Worst content: the longest address and workspace name a real person might have.
export const EMAIL = "priyanka.raghunathan-oconnell@acme-design-studio.co.uk";
export const WORKSPACE = "Acme Design Systems & Research (EMEA)";

/** Slack DM chosen while Slack isn't connected shows as Email, with a note saying so (as today). */
export function shownWhere(where: Where, scenario: Scenario): Where {
  return where === "slack" && !scenario.slack ? "email" : where;
}

export const SLACK_GONE =
  "You chose Slack DM, but Slack isn’t connected to this workspace now, so notifications come by email.";

export const WHERE_LABELS: Record<Where, string> = { email: "Email", slack: "Slack DM", off: "Off" };
export const HOW_MUCH_LABELS: Record<HowMuch, string> = {
  needs: "Needs you and mentions",
  all: "All activity",
};

export function whereOptions(scenario: Scenario) {
  return (["email", "slack", "off"] as const).filter((where) => where !== "slack" || scenario.slack);
}

/** Example Inbox items, from the most to the least urgent. `tier` is what How much must allow for it to leave Lane. */
export type Example = {
  who: string;
  what: string;
  request: string;
  tier: "needs" | "mention" | "all";
};

export const EXAMPLES: Example[] = [
  {
    who: "Maya Okafor",
    what: "asked you to review",
    request: "Checkout redesign for the enterprise annual billing upgrade path",
    tier: "needs",
  },
  { who: "", what: "A result is due on", request: "Onboarding checklist for new workspaces", tier: "needs" },
  { who: "Sam Lee", what: "mentioned you on", request: "Search filters keep resetting", tier: "mention" },
  { who: "Dev Patel", what: "commented on", request: "Search filters keep resetting", tier: "all" },
  { who: "Dev Patel", what: "picked up", request: "Pricing page shows the wrong currency", tier: "all" },
  { who: "Maya Okafor", what: "closed", request: "Mobile nav overflow", tier: "all" },
];

/** Viewers are never asked to act, so no Needs-you example reaches them at all. */
export function examplesFor(scenario: Scenario) {
  return scenario.viewer ? EXAMPLES.filter((example) => example.tier !== "needs") : EXAMPLES;
}

export function leavesLane(example: Example, where: Where, howMuch: HowMuch) {
  if (where === "off") return false;
  return example.tier !== "all" || howMuch === "all";
}
