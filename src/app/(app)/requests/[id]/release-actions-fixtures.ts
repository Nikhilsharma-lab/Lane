import { randomUUID } from "node:crypto";
export const roles = {
  release_owner: "member",
  release_pm: "member",
  release_designer: "member",
  release_developer: "member",
  release_admin: "admin",
  release_next: "member",
};
export const orgId = "org_release";
export const context = (requestId: string, expectedRevision = 0) => ({
  orgId,
  requestId,
  expectedRevision,
  operationId: randomUUID(),
});
export const release = {
  kind: "release",
  exposureDate: "2026-10-21",
  evidence: "Full audience rollout confirmed in release log",
  audienceConfirmed: true,
  valueBeforeRelease: { value: 50, unit: "%" },
};
