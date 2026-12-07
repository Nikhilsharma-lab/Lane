import { randomUUID } from "node:crypto";
import { vi } from "vitest";
export const roles = {
  outcome_owner: "member",
  outcome_pm: "member",
  outcome_designer: "member",
  outcome_developer: "member",
  outcome_admin: "admin",
  outcome_next: "member",
};
export const orgId = "org_outcome";
export const context = (requestId: string, expectedRevision: number) => ({
  orgId,
  requestId,
  expectedRevision,
  operationId: randomUUID(),
});
export const conversion = {
  kind: "measurement",
  version: 2,
  primary: { key: "conversion", name: "", unit: "percent", current: 50, target: 80, noBaseline: false, check: "" },
  measurement: { audience: "all", platform: "all", windowDays: 7, exactDates: false, startDate: "", endDate: "" },
  guardrails: [
    { key: "error", name: "", unit: "percent", current: 2, noBaseline: false, operator: "at_most", limit: 3 },
  ],
};
export const measured = {
  kind: "measured",
  primary: { kind: "numeric", actual: 62 },
  guardrails: [2.5],
  evidence: "Analytics dashboard export, 21–28 October",
  observedFrom: "2026-10-21",
  observedTo: "2026-10-28",
};
export async function at(iso: string) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
}
