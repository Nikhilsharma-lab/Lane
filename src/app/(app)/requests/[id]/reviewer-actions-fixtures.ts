import { randomUUID } from "node:crypto";
export const users = [
  "agreement_owner",
  "agreement_design",
  "agreement_dev",
  "agreement_other",
  "agreement_guest",
  "agreement_viewer",
];
export const orgId = "org_agreement";
export const [owner, designer, developer, other, guest, viewer] = users;
/** Everyone's role to start with; a person without a member row has left the workspace. */
export const roles = Object.fromEntries(
  users.map((id) => [id, id === guest ? "guest" : id === viewer ? "viewer" : "member"]),
);
export const member = (userId: string) => ({ kind: "member", userId });
export const contextFor = (requestId: string, expectedRevision: number) => ({
  orgId,
  requestId,
  expectedRevision,
  operationId: randomUUID(),
});
