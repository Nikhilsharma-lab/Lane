// Who and what Copperline has: its made-up people, Projects, labels and Metrics library, and the clock every
// seeded date is counted from. Ids are made once per run, so the Requests can refer to them before anything is written.

import { randomUUID } from "node:crypto";

const DAY = 86_400_000;

// Time: every date is counted back from now, so a later run is as believable as today's.

export const now = Date.now();
/** `days` ago at `hour` UTC, never later than now. */
export const at = (days: number, hour = 10) => {
  const day = new Date(now - days * DAY);
  day.setUTCHours(hour, (days * 17) % 60, 0, 0);
  return new Date(Math.min(day.getTime(), now - 60_000));
};
export const dayOf = (date: Date) => date.toISOString().slice(0, 10);

// ---------------------------------------------------------------------------------------------------------------
// People

type Role = "admin" | "member" | "guest" | "viewer";
type Label = "pm" | "designer" | "developer";
export const PEOPLE = {
  priya: { name: "Priya Raman", label: "pm", role: "admin" },
  hannah: { name: "Hannah Weiss", label: "pm", role: "member" },
  daniel: { name: "Daniel Okafor", label: "designer", role: "member" },
  mei: { name: "Mei Tanaka", label: "designer", role: "member" },
  lucas: { name: "Lucas Ferreira", label: "developer", role: "member" },
  ana: { name: "Ana Lima", label: "developer", role: "member" },
  omar: { name: "Omar Haddad", label: "pm", role: "guest" },
  sofia: { name: "Sofia Marin", label: "pm", role: "viewer" },
} satisfies Record<string, { name: string; label: Label; role: Role }>;
export type Person = keyof typeof PEOPLE;
export const personId = Object.fromEntries(Object.keys(PEOPLE).map((key) => [key, randomUUID()])) as Record<
  Person,
  string
>;
export const emailOf = (key: Person) => `${PEOPLE[key].name.toLowerCase().replace(" ", ".")}@copperline.example`;

// ---------------------------------------------------------------------------------------------------------------
// Projects, labels and the Metrics library

export const PROJECTS = {
  invoicing: { name: "Invoicing", description: "Creating, sending and chasing invoices, and getting suppliers paid." },
  approvals: {
    name: "Approvals",
    description: "How spend and invoices get approved: by whom, under which rules, how fast.",
  },
  reporting: { name: "Reporting", description: "Spend reports, exports and the month-end close." },
  onboarding: { name: "Onboarding and trials", description: "From sign-up to the first paid month." },
};
export type Project = keyof typeof PROJECTS;
export const projectId = Object.fromEntries(Object.keys(PROJECTS).map((key) => [key, randomUUID()])) as Record<
  Project,
  string
>;

export const LABELS = {
  enterprise: { name: "Enterprise", colour: "purple" },
  escalation: { name: "Customer escalation", colour: "red" },
  accessibility: { name: "Accessibility", colour: "green" },
  quickWin: { name: "Quick win", colour: "yellow" },
};
export type LabelKey = keyof typeof LABELS;
export const labelId = Object.fromEntries(Object.keys(LABELS).map((key) => [key, randomUUID()])) as Record<
  LabelKey,
  string
>;

type Unit = "percent" | "count" | "seconds" | "minutes";
export const METRICS = {
  trial: {
    name: "Trial-to-paid conversion",
    unit: "percent",
    how: "Share of trial workspaces that start a paid plan within 14 days of the trial ending.",
  },
  waiting: {
    name: "Invoices waiting over 3 days",
    unit: "percent",
    how: "Share of submitted invoices with no approver decision 72 hours after submission, per week.",
  },
  setup: {
    name: "Setup completion rate",
    unit: "percent",
    how: "Share of new workspaces that connect a bank feed and invite a teammate within 7 days of sign-up.",
  },
  exports: {
    name: "Report export success rate",
    unit: "percent",
    how: "Share of report exports that finish and download, from the export service logs.",
  },
  tickets: {
    name: "Billing support tickets",
    unit: "count",
    how: "Help desk tickets tagged billing or invoices, per week.",
  },
  approvers: {
    name: "Weekly active approvers",
    unit: "count",
    how: "People who approve or reject at least one item in a week.",
  },
  onTime: {
    name: "Invoices paid by due date",
    unit: "percent",
    how: "Share of invoices marked paid on or before their due date, per month.",
  },
  team: {
    name: "Workspaces with 3+ active members",
    unit: "percent",
    how: "Share of new workspaces with three or more people active in their first 14 days.",
  },
  bulk: {
    name: "Bulk edit adoption",
    unit: "percent",
    how: "Share of finance admins who use bulk edit at least once a month.",
  },
} satisfies Record<string, { name: string; unit: Unit; how: string }>;
export type Metric = keyof typeof METRICS;
export const metricId = Object.fromEntries(Object.keys(METRICS).map((key) => [key, randomUUID()])) as Record<
  Metric,
  string
>;
